from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import math
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.db import transaction
from django.db.utils import OperationalError, ProgrammingError
from django.utils import timezone
import requests

from mysite.models import MIN_HISTORY_ROWS, AISettings, ETF, PriceRecord

ALLOWED_RANGES = ("5d", "3mo", "1y", "2y", "3y", "5y")
DEFAULT_RANGE = "3y"
YAHOO_CHART_URL = (
    "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range={range_str}&interval=1d"
)
REQUEST_TIMEOUT = (5, 15)
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)
TAIPEI_TZ = ZoneInfo("Asia/Taipei")


class MarketDataError(Exception):
    """Raised when fetching or parsing external market data fails."""


def _to_decimal(value) -> Decimal | None:
    if value is None:
        return None
    try:
        dec = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return None
    if not dec.is_finite() or dec <= 0:
        return None
    return dec.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def fetch_yahoo_chart(
    symbol: str,
    session: requests.Session | None = None,
    *,
    range_str: str = DEFAULT_RANGE,
) -> dict:
    """Fetch daily chart JSON from Yahoo Finance v8 chart endpoint."""
    if range_str not in ALLOWED_RANGES:
        raise MarketDataError(
            f"Unsupported range '{range_str}' (allowed: {', '.join(ALLOWED_RANGES)})"
        )
    url = YAHOO_CHART_URL.format(symbol=symbol, range_str=range_str)
    sess = session or requests.Session()
    try:
        response = sess.get(
            url,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "application/json",
            },
            timeout=REQUEST_TIMEOUT,
            allow_redirects=False,
        )
    except requests.RequestException as exc:
        raise MarketDataError(f"Network error fetching {symbol}: {exc}") from exc

    if response.status_code != 200:
        raise MarketDataError(
            f"Unexpected HTTP {response.status_code} fetching {symbol}"
        )

    try:
        payload = response.json()
    except ValueError as exc:
        raise MarketDataError(f"Invalid JSON payload for {symbol}: {exc}") from exc

    if not isinstance(payload, dict):
        raise MarketDataError(f"Unexpected payload type for {symbol}")
    return payload


def parse_yahoo_chart(
    payload: dict,
) -> tuple[list[dict], Decimal | None, Decimal | None]:
    """Parse Yahoo v8 chart JSON into (records, latest_price, previous_close)."""
    if not isinstance(payload, dict):
        raise MarketDataError("Malformed chart payload: expected JSON object")

    chart = payload.get("chart")
    if not isinstance(chart, dict):
        raise MarketDataError("Malformed chart payload: missing 'chart' object")

    if chart.get("error"):
        raise MarketDataError(f"Yahoo Finance API error: {chart['error']}")

    results = chart.get("result")
    if not isinstance(results, list) or not results:
        raise MarketDataError("Malformed chart payload: empty 'result' list")

    result = results[0]
    if not isinstance(result, dict):
        raise MarketDataError("Malformed chart payload: invalid result entry")

    meta = result.get("meta") if isinstance(result.get("meta"), dict) else {}
    timestamps = result.get("timestamp")
    indicators = result.get("indicators")
    if not isinstance(timestamps, list) or not isinstance(indicators, dict):
        raise MarketDataError("Malformed chart payload: missing timestamp or indicators")

    quotes = indicators.get("quote")
    if not isinstance(quotes, list) or not quotes or not isinstance(quotes[0], dict):
        raise MarketDataError("Malformed chart payload: missing quote series")

    closes = quotes[0].get("close") or []
    volumes = quotes[0].get("volume") or []

    adj_list = []
    adj_indicators = indicators.get("adjclose")
    if (
        isinstance(adj_indicators, list)
        and adj_indicators
        and isinstance(adj_indicators[0], dict)
    ):
        adj_list = adj_indicators[0].get("adjclose") or []

    by_date: dict = {}
    for idx, ts in enumerate(timestamps):
        if ts is None or idx >= len(closes):
            continue
        close_dec = _to_decimal(closes[idx])
        if close_dec is None:
            continue

        raw_adj = adj_list[idx] if idx < len(adj_list) else None
        adj_dec = _to_decimal(raw_adj) or close_dec

        raw_vol = volumes[idx] if idx < len(volumes) else 0
        try:
            vol_shares = int(raw_vol) if raw_vol is not None else 0
        except (ValueError, TypeError):
            vol_shares = 0
        vol_lots = max(0, vol_shares // 1000)

        try:
            trade_date = datetime.fromtimestamp(int(ts), tz=TAIPEI_TZ).date()
        except (ValueError, TypeError, OSError):
            continue

        by_date[trade_date] = {
            "trade_date": trade_date,
            "close_price": close_dec,
            "adj_close_price": adj_dec,
            "volume": vol_lots,
        }

    records = [by_date[d] for d in sorted(by_date.keys())]
    if not records:
        raise MarketDataError("No valid daily close records found in chart payload")

    latest_price = _to_decimal(meta.get("regularMarketPrice")) or records[-1]["close_price"]
    if len(records) >= 2:
        previous_close = records[-2]["close_price"]
    else:
        previous_close = _to_decimal(meta.get("previousClose"))

    return records, latest_price, previous_close


def _compute_trailing_1y_metrics(
    live_adj_closes: list[Decimal],
) -> tuple[Decimal, Decimal] | None:
    """Compute (annual_return_1y_pct, volatility_1y_pct) from >=200 daily adj closes."""
    if len(live_adj_closes) < 200:
        return None
    window = [float(p) for p in live_adj_closes[-252:] if p and p > 0]
    if len(window) < 200 or window[0] <= 0:
        return None

    raw_return_pct = ((window[-1] / window[0]) - 1.0) * 100.0
    clamped_return = max(-99.99, min(999.99, raw_return_pct))

    daily_returns = [
        (window[i] - window[i - 1]) / window[i - 1]
        for i in range(1, len(window))
        if window[i - 1] > 0
    ]
    if len(daily_returns) < 2:
        return None
    mean_r = sum(daily_returns) / len(daily_returns)
    variance = sum((r - mean_r) ** 2 for r in daily_returns) / (len(daily_returns) - 1)
    ann_vol_pct = math.sqrt(max(0.0, variance)) * math.sqrt(252.0) * 100.0
    clamped_vol = max(0.0, min(200.0, ann_vol_pct))

    ret_dec = Decimal(str(round(clamped_return, 2))).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    vol_dec = Decimal(str(round(clamped_vol, 2))).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    return ret_dec, vol_dec


def update_single_etf(
    etf: ETF,
    session: requests.Session | None = None,
    *,
    range_str: str = DEFAULT_RANGE,
) -> int:
    """Fetch live prices for one ETF, purge demo rows, upsert live rows, and update metadata."""
    # A 5-day refresh must not replace years of history with a handful of rows.
    if (
        range_str == "5d"
        and etf.price_records.filter(is_demo=False).count() < MIN_HISTORY_ROWS
    ):
        range_str = DEFAULT_RANGE
    if range_str == DEFAULT_RANGE:
        payload = fetch_yahoo_chart(etf.yahoo_symbol, session=session)
    else:
        payload = fetch_yahoo_chart(
            etf.yahoo_symbol, session=session, range_str=range_str
        )
    records, latest_price, previous_close = parse_yahoo_chart(payload)

    with transaction.atomic():
        PriceRecord.objects.filter(etf=etf, is_demo=True).delete()
        for row in records:
            PriceRecord.objects.update_or_create(
                etf=etf,
                trade_date=row["trade_date"],
                defaults={
                    "close_price": row["close_price"],
                    "adj_close_price": row["adj_close_price"],
                    "volume": row["volume"],
                    "is_demo": False,
                },
            )
        etf.latest_price = latest_price
        etf.previous_close = previous_close
        etf.price_updated_at = timezone.now()
        etf.price_source = ETF.PriceSource.LIVE
        update_fields = [
            "latest_price",
            "previous_close",
            "price_updated_at",
            "price_source",
        ]
        recent_closes = list(
            PriceRecord.objects.filter(etf=etf)
            .order_by("-trade_date")
            .values_list("close_price", flat=True)[:20]
        )
        if len(recent_closes) >= 20 and etf.latest_price is not None:
            ma20 = sum(recent_closes, Decimal("0")) / Decimal(len(recent_closes))
            etf.above_ma20 = etf.latest_price >= ma20
            update_fields.append("above_ma20")

        live_adj_closes = list(
            PriceRecord.objects.filter(etf=etf, is_demo=False)
            .order_by("trade_date")
            .values_list("adj_close_price", flat=True)
        )
        metrics_1y = _compute_trailing_1y_metrics(live_adj_closes)
        if metrics_1y is not None:
            etf.annual_return_1y, etf.volatility_1y = metrics_1y
            update_fields.extend(["annual_return_1y", "volatility_1y"])

        etf.save(update_fields=update_fields)

    return len(records)


def refresh_etf_if_stale(etf: ETF, session: requests.Session | None = None) -> bool:
    """Safely auto-refresh a single ETF's live quote via lightweight 5d fetch when stale."""
    auto_enabled = True
    cooldown_minutes = 15
    try:
        cfg = AISettings.objects.filter(pk=1).first()
        if cfg is not None:
            auto_enabled = bool(cfg.auto_refresh_quotes)
            cooldown_minutes = max(1, min(1440, int(cfg.quote_refresh_minutes or 15)))
    except (OperationalError, ProgrammingError):
        pass

    if not auto_enabled:
        return False

    now = timezone.now()
    if etf.price_updated_at is not None and (
        now - etf.price_updated_at < timedelta(minutes=cooldown_minutes)
    ):
        return False

    lock_key = f"quote_cd:{etf.ticker.upper()}"
    if not cache.add(lock_key, 1, timeout=cooldown_minutes * 60):
        return False

    try:
        update_single_etf(etf, session=session, range_str="5d")
        return True
    except MarketDataError:
        return False
