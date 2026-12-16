from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

import requests
from django.db import transaction
from django.utils import timezone

from mysite.models import ETF, PriceRecord

TWSE_STOCK_DAY_ALL_URL = "https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL"
TPEX_DAILY_CLOSE_URL = (
    "https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes"
)
REQUEST_TIMEOUT = (5, 20)
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

_NULL_TOKENS = {"", "--", "---", "-", "N/A", "null", "None"}

_BOND_KEYWORDS = (
    "債",
    "公債",
    "美債",
    "公司債",
    "金融債",
    "投資級",
    "非投等",
    "國庫券",
    "國債",
)

_DIVIDEND_KEYWORDS = (
    "高股息",
    "高息",
    "股息",
    "息收",
    "優息",
    "息利",
    "配息",
    "股利",
    "存股",
)

_MARKET_TICKERS = {
    "0050",
    "0051",
    "0057",
    "006203",
    "006204",
    "006208",
    "00646",
    "00662",
    "00692",
    "00850",
    "00905",
    "00922",
    "00923",
}

_MARKET_KEYWORDS = (
    "台灣50",
    "臺灣50",
    "台50",
    "台灣100",
    "臺灣100",
    "中型100",
    "市值",
    "權值",
    "大盤",
    "領袖50",
    "台灣領袖",
    "公司治理",
    "S&P500",
    "S&P 500",
    "標普500",
    "道瓊",
    "那斯達克",
    "NASDAQ",
    "日經",
    "東證",
    "加權",
    "摩台",
)

_ISSUER_PREFIXES = (
    ("第一金", "第一金投信"),
    ("保德信", "保德信投信"),
    ("元大", "元大投信"),
    ("國泰", "國泰投信"),
    ("富邦", "富邦投信"),
    ("群益", "群益投信"),
    ("復華", "復華投信"),
    ("統一", "統一投信"),
    ("中信", "中國信託投信"),
    ("凱基", "凱基投信"),
    ("兆豐", "兆豐投信"),
    ("永豐", "永豐投信"),
    ("大華", "大華銀投信"),
    ("野村", "野村投信"),
    ("台新", "台新投信"),
    ("新光", "新光投信"),
    ("聯博", "聯博投信"),
    ("柏瑞", "柏瑞投信"),
    ("安聯", "安聯投信"),
    ("摩根", "摩根投信"),
    ("街口", "街口投信"),
)


class SyncError(Exception):
    """Raised when fetching or parsing Taiwan ETF market sync data fails."""


def parse_roc_date(roc_str: str) -> date | None:
    """Parse ROC date string like '1151216' or '115/12/16' into a Gregorian date."""
    if not isinstance(roc_str, str):
        return None
    cleaned = roc_str.strip()
    if not cleaned:
        return None

    try:
        if "/" in cleaned or "-" in cleaned:
            sep = "/" if "/" in cleaned else "-"
            parts = [p.strip() for p in cleaned.split(sep)]
            if len(parts) != 3 or not all(p.isdigit() for p in parts):
                return None
            roc_year, month, day = int(parts[0]), int(parts[1]), int(parts[2])
        elif cleaned.isdigit() and len(cleaned) in (6, 7):
            roc_year = int(cleaned[:-4])
            month = int(cleaned[-4:-2])
            day = int(cleaned[-2:])
        else:
            return None

        if roc_year <= 0:
            return None
        return date(roc_year + 1911, month, day)
    except ValueError:
        return None


def parse_decimal(val) -> Decimal | None:
    """Safely parse numeric strings (handling '', '--', '---', commas, '+', 'X' prefixes)."""
    if val is None:
        return None
    raw = str(val).strip()
    if raw in _NULL_TOKENS:
        return None

    raw = raw.replace(",", "")
    if raw and raw[0] in ("X", "x"):
        raw = raw[1:].strip()
    if not raw or raw in _NULL_TOKENS:
        return None

    try:
        dec = Decimal(raw)
    except (InvalidOperation, ValueError, TypeError):
        return None

    if not dec.is_finite():
        return None
    return dec.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _parse_lots(val) -> int:
    """Convert raw share count string to trading lots (1 lot = 1,000 shares)."""
    if val is None:
        return 0
    raw = str(val).strip().replace(",", "")
    if not raw or raw in _NULL_TOKENS:
        return 0
    try:
        shares = int(Decimal(raw))
    except (InvalidOperation, ValueError, TypeError):
        return 0
    return max(0, shares // 1000)


def infer_category(ticker: str, name: str) -> str:
    """Infer ETF category (bond / dividend / market / theme) from ticker and name."""
    t = (ticker or "").strip().upper()
    n = (name or "").strip()

    if t.endswith("B") or any(kw in n for kw in _BOND_KEYWORDS):
        return ETF.Category.BOND
    if any(kw in n for kw in _DIVIDEND_KEYWORDS):
        return ETF.Category.DIVIDEND
    if t in _MARKET_TICKERS or any(kw in n for kw in _MARKET_KEYWORDS):
        return ETF.Category.MARKET
    return ETF.Category.THEME


def infer_issuer(name: str) -> str:
    """Infer Taiwan asset management issuer name from ETF name prefix."""
    n = (name or "").strip()
    candidates = [n]
    for lead in ("主動", "期"):
        if n.startswith(lead):
            candidates.append(n[len(lead) :])

    for candidate in candidates:
        for prefix, issuer in _ISSUER_PREFIXES:
            if candidate.startswith(prefix):
                return issuer
    return "台灣投信"


def _fetch_json_list(
    url: str, source_name: str, session: requests.Session | None = None
) -> list[dict]:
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
        raise SyncError(f"Network error fetching {source_name}: {exc}") from exc

    if response.status_code != 200:
        raise SyncError(
            f"Unexpected HTTP {response.status_code} fetching {source_name}"
        )

    try:
        payload = response.json()
    except ValueError as exc:
        raise SyncError(f"Invalid JSON payload from {source_name}: {exc}") from exc

    if not isinstance(payload, list):
        raise SyncError(f"Unexpected payload type from {source_name}: expected list")

    return payload


def fetch_twse_etfs(session: requests.Session | None = None) -> list[dict]:
    """Fetch listed Taiwan ETFs (Code starting with '00') from TWSE OpenAPI."""
    rows = _fetch_json_list(TWSE_STOCK_DAY_ALL_URL, "TWSE", session=session)
    results = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        ticker = str(row.get("Code", "")).strip().upper()
        if not ticker.startswith("00"):
            continue
        results.append(
            {
                "ticker": ticker,
                "name": str(row.get("Name", "")).strip(),
                "exchange": ETF.Exchange.TWSE,
                "trade_date": parse_roc_date(str(row.get("Date", ""))),
                "close_price": parse_decimal(row.get("ClosingPrice")),
                "change": parse_decimal(row.get("Change")),
                "lots": _parse_lots(row.get("TradeVolume")),
            }
        )
    return results


def fetch_tpex_etfs(session: requests.Session | None = None) -> list[dict]:
    """Fetch OTC Taiwan ETFs (SecuritiesCompanyCode starting with '00') from TPEx OpenAPI."""
    rows = _fetch_json_list(TPEX_DAILY_CLOSE_URL, "TPEx", session=session)
    results = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        ticker = str(row.get("SecuritiesCompanyCode", "")).strip().upper()
        if not ticker.startswith("00"):
            continue
        results.append(
            {
                "ticker": ticker,
                "name": str(row.get("CompanyName", "")).strip(),
                "exchange": ETF.Exchange.TPEX,
                "trade_date": parse_roc_date(str(row.get("Date", ""))),
                "close_price": parse_decimal(row.get("Close")),
                "change": parse_decimal(row.get("Change")),
                "lots": _parse_lots(row.get("TradingShares")),
            }
        )
    return results


def _build_default_overview(
    ticker: str, name: str, issuer: str, exchange: str, category: str
) -> tuple[str, str]:
    exchange_label = dict(ETF.Exchange.choices).get(exchange, exchange)
    category_label = dict(ETF.Category.choices).get(category, category)
    summary = (
        f"{name}（{ticker}）由{issuer}發行，屬於{category_label}台股 ETF，"
        f"掛牌於{exchange_label}。"
    )[:240]
    overview_md = (
        "## 基本資料與追蹤標的\n\n"
        f"**{name}（{ticker}）** 為 **{issuer}** 發行之{category_label} ETF，"
        f"掛牌市場為 {exchange_label}。\n\n"
        "## 報價與資料來源\n\n"
        "- 每日收盤價與成交量由臺灣證券交易所（TWSE）與證券櫃檯買賣中心（TPEx）官方 OpenAPI 同步。\n"
        "- 費用率、殖利率、規模與總經展望等基本面指標目前為系統預設值，可於管理後台進一步補充。"
    )
    return summary, overview_md


def sync_all_tw_etfs(session: requests.Session | None = None) -> dict:
    """Sync all listed (TWSE) and OTC (TPEx) Taiwan ETFs into the database."""
    if session is not None:
        twse_rows = fetch_twse_etfs(session=session)
        tpex_rows = fetch_tpex_etfs(session=session)
    else:
        with requests.Session() as sess:
            twse_rows = fetch_twse_etfs(session=sess)
            tpex_rows = fetch_tpex_etfs(session=sess)

    all_rows = twse_rows + tpex_rows
    now = timezone.now()
    fallback_date = timezone.localdate()

    created = 0
    updated = 0
    skipped = 0

    with transaction.atomic():
        for row in all_rows:
            ticker = (row.get("ticker") or "").strip().upper()
            name = (row.get("name") or "").strip()
            close_price = row.get("close_price")
            change = row.get("change")
            lots = int(row.get("lots") or 0)
            trade_date = row.get("trade_date") or fallback_date
            exchange = row.get("exchange") or ETF.Exchange.TWSE

            if (
                not ticker.startswith("00")
                or len(ticker) > 12
                or not name
                or close_price is None
                or close_price <= 0
                or close_price >= Decimal("1000000")
            ):
                skipped += 1
                continue

            previous_close = None
            if change is not None:
                candidate_prev = (close_price - change).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                if Decimal("0") < candidate_prev < Decimal("1000000"):
                    previous_close = candidate_prev

            etf = ETF.objects.filter(ticker=ticker).first()
            if etf is not None:
                etf.latest_price = close_price
                etf.price_updated_at = now
                etf.price_source = ETF.PriceSource.LIVE
                update_fields = ["latest_price", "price_updated_at", "price_source"]
                if previous_close is not None:
                    etf.previous_close = previous_close
                    update_fields.append("previous_close")
                if lots > 0:
                    etf.avg_daily_volume = lots
                    update_fields.append("avg_daily_volume")
                etf.save(update_fields=update_fields)
                updated += 1
            else:
                category = infer_category(ticker, name)
                issuer = infer_issuer(name)
                dividend_frequency = (
                    ETF.DividendFrequency.NONE
                    if ("正2" in name or "反1" in name)
                    else ETF.DividendFrequency.QUARTERLY
                )
                summary, overview_md = _build_default_overview(
                    ticker, name, issuer, exchange, category
                )
                etf = ETF.objects.create(
                    ticker=ticker,
                    name=name[:100],
                    category=category,
                    exchange=exchange,
                    issuer=issuer[:60],
                    tracking_index=f"{name} 對應標的指數"[:120],
                    dividend_frequency=dividend_frequency,
                    expense_ratio=Decimal("0.45"),
                    dividend_yield=Decimal("3.00"),
                    annual_return_1y=Decimal("0.00"),
                    volatility_1y=Decimal("15.00"),
                    aum_billion=Decimal("50.00"),
                    avg_daily_volume=max(0, lots),
                    institutional_net_buy_5d=0,
                    above_ma20=True,
                    macro_outlook=ETF.MacroOutlook.NEUTRAL,
                    macro_summary=(
                        "由證交所／櫃買中心官方報價自動匯入，可於管理後台補充基本面與總經短評。"
                    ),
                    latest_price=close_price,
                    previous_close=previous_close,
                    price_updated_at=now,
                    price_source=ETF.PriceSource.LIVE,
                    summary=summary,
                    overview_md=overview_md,
                )
                created += 1

            PriceRecord.objects.update_or_create(
                etf=etf,
                trade_date=trade_date,
                defaults={
                    "close_price": close_price,
                    "adj_close_price": close_price,
                    "volume": max(0, lots),
                    "is_demo": False,
                },
            )

    return {
        "created": created,
        "updated": updated,
        "skipped": skipped,
        "total": created + updated + skipped,
    }
