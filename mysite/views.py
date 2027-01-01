import json

from django.conf import settings
from django.db.models import Max, Prefetch, Q
from django.http import HttpResponse, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST
from django.views.static import serve

from mysite.evaluation import EVALUATION_CRITERIA, evaluate_etf
from mysite.models import MIN_HISTORY_ROWS, ETF, PriceRecord
from mysite.services.ai_advisor import (
    AiAdvisorError,
    answer_followup,
    get_ai_status,
    recommend_etfs,
)
from mysite.services.market_data import refresh_etf_if_stale
from mysite.services.simulator import SimulationError, run_simulation
from mysite.templatetags.markdown_extras import render_markdown

MAX_JSON_BODY_BYTES = 32_768


def _json_response(data: dict, status: int = 200) -> JsonResponse:
    return JsonResponse(
        data,
        status=status,
        json_dumps_params={"ensure_ascii": False},
    )


def _parse_json_body(request, max_bytes: int = MAX_JSON_BODY_BYTES):
    content_type = (request.content_type or "").split(";")[0].strip().lower()
    if content_type != "application/json":
        return None, _json_response(
            {"error": "請求必須使用 Content-Type: application/json。"}, status=415
        )
    raw_body = request.body or b""
    if len(raw_body) > max_bytes:
        return None, _json_response({"error": "請求內容過大，請縮減資料後再試。"}, status=413)
    if not raw_body.strip():
        return {}, None
    try:
        parsed = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, _json_response({"error": "JSON 格式無效，請確認請求內容。"}, status=400)
    if not isinstance(parsed, dict):
        return None, _json_response({"error": "請求內容須為 JSON 物件。"}, status=400)
    return parsed, None


def _select_clean_price_records(records):
    """Avoid stitching synthetic demo rows with a single live sync row into a price cliff."""
    all_rows = list(records)
    live_rows = [r for r in all_rows if not r.is_demo]
    demo_rows = [r for r in all_rows if r.is_demo]
    if len(live_rows) >= MIN_HISTORY_ROWS:
        return live_rows
    if len(demo_rows) >= 2:
        return demo_rows
    return live_rows or demo_rows


def _dec_to_float(value) -> float | None:
    return float(value) if value is not None else None


def _serialize_etf(etf: ETF) -> dict:
    data = {
        "ticker": etf.ticker,
        "name": etf.name,
        "category": etf.category,
        "category_label": etf.get_category_display(),
        "exchange": etf.exchange,
        "exchange_label": etf.get_exchange_display(),
        "issuer": etf.issuer,
        "tracking_index": etf.tracking_index,
        "dividend_frequency": etf.dividend_frequency,
        "dividend_frequency_label": etf.get_dividend_frequency_display(),
        "expense_ratio": float(etf.expense_ratio),
        "dividend_yield": float(etf.dividend_yield),
        "annual_return_1y": float(etf.annual_return_1y),
        "volatility_1y": float(etf.volatility_1y),
        "aum_billion": float(etf.aum_billion),
        "avg_daily_volume": int(etf.avg_daily_volume),
        "institutional_net_buy_5d": int(etf.institutional_net_buy_5d),
        "above_ma20": bool(etf.above_ma20),
        "macro_outlook": etf.macro_outlook,
        "macro_outlook_label": etf.get_macro_outlook_display(),
        "macro_summary": etf.macro_summary,
        "latest_price": _dec_to_float(etf.latest_price),
        "previous_close": _dec_to_float(etf.previous_close),
        "price_change": _dec_to_float(etf.price_change),
        "price_change_pct": _dec_to_float(etf.price_change_pct),
        "price_updated_at": (
            etf.price_updated_at.isoformat() if etf.price_updated_at else None
        ),
        "price_source": etf.price_source,
        "price_source_label": etf.get_price_source_display(),
        "summary": etf.summary,
        "analyst_note": etf.analyst_note,
        "evaluation": evaluate_etf(etf),
    }
    if hasattr(etf, "recent_prices"):
        data["recent_closes"] = [
            {"date": row.trade_date.isoformat(), "close": float(row.close_price)}
            for row in reversed(etf.recent_prices)
        ]
    return data


@require_GET
def api_etf_list(request):
    queryset = ETF.objects.filter(is_visible=True)

    category = (request.GET.get("category") or "").strip()
    if category:
        queryset = queryset.filter(category=category)

    query = (request.GET.get("q") or "").strip()
    if query:
        queryset = queryset.filter(
            Q(ticker__icontains=query)
            | Q(name__icontains=query)
            | Q(tracking_index__icontains=query)
            | Q(issuer__icontains=query)
        )

    # A sliced prefetch limits the result to 20 rows per fund in one query.
    # Only chart records that match the source of the displayed quote.
    if request.GET.get("include") == "trend":
        prices = (
            PriceRecord.objects.filter(
                Q(is_demo=True, etf__price_source=ETF.PriceSource.DEMO)
                | Q(is_demo=False, etf__price_source=ETF.PriceSource.LIVE),
                close_price__gt=0,
            )
            .only("etf_id", "trade_date", "close_price")
            .order_by("-trade_date")[:20]
        )
        queryset = queryset.prefetch_related(
            Prefetch("price_records", queryset=prices, to_attr="recent_prices")
        )

    last_updated = queryset.aggregate(last=Max("price_updated_at"))["last"]
    return _json_response(
        {
            "etfs": [_serialize_etf(etf) for etf in queryset],
            "criteria": EVALUATION_CRITERIA,
            "last_updated_at": last_updated.isoformat() if last_updated else None,
        }
    )


@require_GET
def api_etf_detail(request, ticker: str):
    normalized = ticker.strip().upper()
    etf = ETF.objects.filter(is_visible=True, ticker__iexact=normalized).first()
    if etf is None:
        return _json_response({"error": "找不到指定的 ETF"}, status=404)

    if refresh_etf_if_stale(etf):
        etf.refresh_from_db()

    records = _select_clean_price_records(etf.price_records.all())
    price_history = [
        {
            "date": record.trade_date.isoformat(),
            "close": float(record.close_price),
            "adj_close": float(
                record.adj_close_price
                if record.adj_close_price and record.adj_close_price > 0
                else record.close_price
            ),
            "volume": int(record.volume),
        }
        for record in records
    ]

    return _json_response(
        {
            "etf": _serialize_etf(etf),
            "overview_html": str(render_markdown(etf.overview_md)),
            "analyst_note": etf.analyst_note,
            "price_history": price_history,
            "history_is_demo": bool(records) and records[0].is_demo,
            "criteria": EVALUATION_CRITERIA,
        }
    )


def _winning_tickers(etfs: list[ETF], getter, *, choose_max: bool) -> list[str]:
    values = [(etf.ticker, getter(etf)) for etf in etfs]
    target = max(v for _, v in values) if choose_max else min(v for _, v in values)
    return [ticker for ticker, val in values if val == target]


@require_GET
def api_etf_compare(request):
    raw_tickers = request.GET.get("tickers", "")
    seen: set[str] = set()
    unique_tickers: list[str] = []
    for part in raw_tickers.split(","):
        cleaned = part.strip().upper()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            unique_tickers.append(cleaned)

    if len(unique_tickers) < 2 or len(unique_tickers) > 4:
        return _json_response(
            {"error": "請選擇 2 至 4 檔不重複的台股 ETF 進行比較"},
            status=400,
        )

    etf_map = {
        etf.ticker.upper(): etf
        for etf in ETF.objects.filter(
            is_visible=True, ticker__in=unique_tickers
        ).prefetch_related("price_records")
    }
    missing = [t for t in unique_tickers if t not in etf_map]
    if missing:
        return _json_response(
            {"error": f"找不到以下 ETF 代號：{', '.join(missing)}"},
            status=400,
        )

    etfs = [etf_map[t] for t in unique_tickers]

    highlights = {
        "lowest_expense": _winning_tickers(
            etfs, lambda e: e.expense_ratio, choose_max=False
        ),
        "highest_yield": _winning_tickers(
            etfs, lambda e: e.dividend_yield, choose_max=True
        ),
        "highest_return": _winning_tickers(
            etfs, lambda e: e.annual_return_1y, choose_max=True
        ),
        "lowest_volatility": _winning_tickers(
            etfs, lambda e: e.volatility_1y, choose_max=False
        ),
        "largest_aum": _winning_tickers(
            etfs, lambda e: e.aum_billion, choose_max=True
        ),
        "highest_volume": _winning_tickers(
            etfs, lambda e: e.avg_daily_volume, choose_max=True
        ),
    }

    demo_tickers = set()
    price_maps: dict[str, dict] = {}
    for etf in etfs:
        mapping = {}
        records = _select_clean_price_records(etf.price_records.all())
        if records and records[0].is_demo:
            demo_tickers.add(etf.ticker)
        for record in records:
            effective = (
                record.adj_close_price
                if record.adj_close_price and record.adj_close_price > 0
                else record.close_price
            )
            if effective and effective > 0:
                mapping[record.trade_date] = float(effective)
        price_maps[etf.ticker] = mapping

    common_date_set = set.intersection(
        *(set(price_maps[etf.ticker].keys()) for etf in etfs)
    )
    common_dates = sorted(common_date_set)

    normalized_series = []
    for etf in etfs:
        points = []
        if common_dates:
            base = price_maps[etf.ticker][common_dates[0]]
            if base > 0:
                for d in common_dates:
                    val = price_maps[etf.ticker][d]
                    pct = round((val - base) / base * 100.0, 2)
                    points.append({"date": d.isoformat(), "pct": pct})
        normalized_series.append(
            {
                "ticker": etf.ticker,
                "name": etf.name,
                "is_demo": etf.ticker in demo_tickers,
                "points": points,
            }
        )

    return _json_response(
        {
            "etfs": [_serialize_etf(etf) for etf in etfs],
            "highlights": highlights,
            "normalized_series": normalized_series,
            "common_dates": [d.isoformat() for d in common_dates],
        }
    )


def _get_client_ip(request) -> str:
    remote_addr = (request.META.get("REMOTE_ADDR") or "unknown").strip()
    # Only trust reverse-proxy headers when the direct peer is a local loopback proxy (e.g. Nginx)
    if remote_addr in ("127.0.0.1", "::1"):
        real_ip = (request.META.get("HTTP_X_REAL_IP") or "").strip()
        if real_ip:
            return real_ip
        forwarded = (request.META.get("HTTP_X_FORWARDED_FOR") or "").strip()
        if forwarded:
            # Rightmost hop is appended by the trusted proxy; leftmost entries are client-spoofable
            hops = [h.strip() for h in forwarded.split(",") if h.strip()]
            if hops:
                return hops[-1]
    return remote_addr


@csrf_exempt
@require_POST
def api_simulate(request):
    payload, error_resp = _parse_json_body(request)
    if error_resp is not None:
        return error_resp
    try:
        result = run_simulation(payload)
    except SimulationError as exc:
        return _json_response({"error": str(exc)}, status=exc.status_code)
    return _json_response(result)


@require_GET
def api_ai_status(request):
    return _json_response(get_ai_status())


@csrf_exempt
@require_POST
def api_ai_recommend(request):
    payload, error_resp = _parse_json_body(request)
    if error_resp is not None:
        return error_resp
    try:
        result = recommend_etfs(payload, client_ip=_get_client_ip(request))
    except AiAdvisorError as exc:
        return _json_response({"error": str(exc)}, status=exc.status_code)
    return _json_response(result)


@csrf_exempt
@require_POST
def api_ai_followup(request):
    payload, error_resp = _parse_json_body(request)
    if error_resp is not None:
        return error_resp
    try:
        result = answer_followup(payload, client_ip=_get_client_ip(request))
    except AiAdvisorError as exc:
        return _json_response({"error": str(exc)}, status=exc.status_code)
    return _json_response(result)


def api_not_found(request):
    return _json_response({"error": "找不到指定的 API 端點"}, status=404)


def spa_asset(request, path: str):
    assets_root = settings.BASE_DIR / "frontend" / "dist" / "assets"
    return serve(request, path, document_root=str(assets_root))


def spa_index(request):
    index_path = settings.BASE_DIR / "frontend" / "dist" / "index.html"
    if not index_path.is_file():
        return HttpResponse(
            "Frontend SPA is not built yet. Run `npm run build` inside `frontend/`.",
            status=503,
            content_type="text/plain; charset=utf-8",
        )
    return HttpResponse(
        index_path.read_text(encoding="utf-8"),
        content_type="text/html; charset=utf-8",
    )
