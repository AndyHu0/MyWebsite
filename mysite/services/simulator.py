from datetime import timedelta
import math
from typing import Any

from mysite.models import ETF, PriceRecord

CATEGORY_GROSS_ANCHOR: dict[str, float] = {
    ETF.Category.MARKET: 8.5,
    ETF.Category.DIVIDEND: 7.2,
    ETF.Category.BOND: 4.5,
    ETF.Category.THEME: 9.5,
}

SIMULATOR_DISCLAIMER = (
    "本試算結果係依站內公開數據與固定假設模型推估或歷史價格回測，僅供課程教學與研究參考，"
    "過去績效與模擬區間皆不代表未來報酬，不構成任何投資建議。"
)

MIN_HISTORICAL_DAYS = 20
MAX_HISTORICAL_POINTS = 140


class SimulationError(Exception):
    """Raised when simulation request validation or execution fails."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _as_strict_int(value: Any, field_name: str, min_val: int, max_val: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise SimulationError(f"{field_name} 必須為整數。")
    if value < min_val or value > max_val:
        raise SimulationError(f"{field_name} 須介於 {min_val:,} 至 {max_val:,} 之間。")
    return value


def validate_simulation_payload(payload: Any) -> dict[str, Any]:
    """Validate and normalize POST /api/simulate/ payload."""
    if not isinstance(payload, dict):
        raise SimulationError("請求格式錯誤，須為 JSON 物件。")

    raw_tickers = payload.get("tickers")
    if not isinstance(raw_tickers, list) or not raw_tickers:
        raise SimulationError("請至少選擇 1 檔台股 ETF。")

    tickers: list[str] = []
    seen: set[str] = set()
    for item in raw_tickers:
        if not isinstance(item, str):
            raise SimulationError("ETF 代號格式錯誤。")
        cleaned = item.strip().upper()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            tickers.append(cleaned)

    if len(tickers) < 1 or len(tickers) > 4:
        raise SimulationError("請選擇 1 至 4 檔不重複的台股 ETF。")

    mode = payload.get("mode", "future")
    if mode not in ("future", "historical"):
        raise SimulationError("試算模式必須為 future 或 historical。")

    invest_type = payload.get("invest_type", "dca")
    if invest_type not in ("lump_sum", "dca", "both"):
        raise SimulationError("投入方式必須為 lump_sum、dca 或 both。")

    initial_amount = _as_strict_int(
        payload.get("initial_amount", 0), "單筆投入金額", 0, 50_000_000
    )
    monthly_amount = _as_strict_int(
        payload.get("monthly_amount", 0), "每月定期定額金額", 0, 5_000_000
    )

    if invest_type == "lump_sum":
        if initial_amount < 1000:
            raise SimulationError("單筆投入金額至少需為 NT$1,000。")
        monthly_amount = 0
    elif invest_type == "dca":
        if monthly_amount < 1000:
            raise SimulationError("每月定期定額金額至少需為 NT$1,000。")
        initial_amount = 0
    else:
        if initial_amount < 1000 or monthly_amount < 1000:
            raise SimulationError("單筆＋定期定額模式下，單筆與每月金額皆至少需為 NT$1,000。")

    max_years = 20 if mode == "future" else 3
    default_years = 5 if mode == "future" else 3
    years = _as_strict_int(
        payload.get("years", default_years), "投資年限", 1, max_years
    )

    reinvest_raw = payload.get("reinvest_dividends", True)
    if not isinstance(reinvest_raw, bool):
        raise SimulationError("reinvest_dividends 必須為布林值。")

    weights: dict[str, float] | None = None
    raw_weights = payload.get("weights")
    if raw_weights is not None:
        if not isinstance(raw_weights, dict):
            raise SimulationError("weights 必須為物件格式。")
        parsed_weights: dict[str, float] = {}
        for k, v in raw_weights.items():
            if not isinstance(k, str):
                continue
            tk = k.strip().upper()
            if tk not in seen:
                continue
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                raise SimulationError(f"權重數值無效：{tk}")
            if v > 0:
                parsed_weights[tk] = float(v)
        if len(parsed_weights) == len(tickers) and len(tickers) >= 2:
            total_w = sum(parsed_weights.values())
            if total_w > 0:
                weights = {tk: parsed_weights[tk] / total_w for tk in tickers}

    return {
        "tickers": tickers,
        "weights": weights,
        "mode": mode,
        "invest_type": invest_type,
        "initial_amount": initial_amount,
        "monthly_amount": monthly_amount,
        "years": years,
        "reinvest_dividends": reinvest_raw,
    }


def _compute_future_rates(etf: ETF) -> tuple[float, float, float]:
    """Return (conservative_pct, base_pct, optimistic_pct) annualized total returns."""
    anchor = CATEGORY_GROSS_ANCHOR.get(etf.category, 7.5)
    blended = 0.70 * anchor + 0.30 * float(etf.annual_return_1y)
    clamped = _clamp(blended, 2.5, 13.5)
    base_pct = max(1.0, clamped - float(etf.expense_ratio))
    spread = _clamp(float(etf.volatility_1y) * 0.20, 1.2, 3.8)
    conservative_pct = max(0.0, base_pct - spread)
    optimistic_pct = min(16.5, base_pct + spread)
    return round(conservative_pct, 2), round(base_pct, 2), round(optimistic_pct, 2)


def _run_monthly_path(
    annual_rate_pct: float,
    dividend_yield_pct: float,
    *,
    invest_type: str,
    initial_amount: int,
    monthly_amount: int,
    months: int,
    reinvest_dividends: bool,
) -> list[dict[str, float]]:
    """Simulate exact monthly wealth progression for `0..months`."""
    r = max(0.0, annual_rate_pct) / 100.0
    y = _clamp(dividend_yield_pct, 0.0, 10.0) / 100.0

    r_m = (1.0 + r) ** (1.0 / 12.0) - 1.0
    d_m = (1.0 + y) ** (1.0 / 12.0) - 1.0
    r_price = (1.0 + r) / (1.0 + y) - 1.0
    p_m = (1.0 + r_price) ** (1.0 / 12.0) - 1.0

    start_principal = float(initial_amount) if invest_type in ("lump_sum", "both") else 0.0
    monthly_contrib = float(monthly_amount) if invest_type in ("dca", "both") else 0.0

    portfolio = start_principal
    principal = start_principal
    cumulative_dividends = 0.0

    timeline = [
        {
            "month": 0,
            "invested_principal": principal,
            "total_wealth": portfolio,
            "cumulative_dividends": 0.0,
        }
    ]

    for m in range(1, months + 1):
        if monthly_contrib > 0:
            portfolio += monthly_contrib
            principal += monthly_contrib

        if reinvest_dividends:
            # Exact total-return compounding; track implied dividend contribution for reference
            after_price = portfolio * (1.0 + p_m)
            implied_div = after_price * d_m
            portfolio = portfolio * (1.0 + r_m)
            cumulative_dividends += implied_div
            total_wealth = portfolio
        else:
            # Apply price factor first, then distribute cash dividend so (1+p_m)*(1+d_m) == (1+r_m)
            portfolio = portfolio * (1.0 + p_m)
            cash_div = portfolio * d_m
            cumulative_dividends += cash_div
            total_wealth = portfolio + cumulative_dividends

        timeline.append(
            {
                "month": m,
                "invested_principal": principal,
                "total_wealth": total_wealth,
                "cumulative_dividends": cumulative_dividends,
            }
        )

    return timeline


def _sample_months(total_months: int) -> list[int]:
    if total_months <= 60:
        step = 1
    elif total_months <= 120:
        step = 2
    else:
        step = 3
    indices = list(range(0, total_months + 1, step))
    if indices[-1] != total_months:
        indices.append(total_months)
    return indices


def _month_label(month: int) -> str:
    if month == 0:
        return "起始"
    if month % 12 == 0:
        return f"第 {month // 12} 年"
    years = month // 12
    rem = month % 12
    if years == 0:
        return f"第 {rem} 月"
    return f"第 {years} 年 {rem} 月"


def simulate_future(
    etfs: list[ETF],
    *,
    invest_type: str,
    initial_amount: int,
    monthly_amount: int,
    years: int,
    reinvest_dividends: bool,
    weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Run future projection simulation across 1-4 ETFs with optional weighted combination."""
    milestone_years = sorted({1, 3, 5, 10, years})
    max_horizon_months = max(milestone_years) * 12
    target_months = years * 12
    sampled_months = _sample_months(target_months)

    normalized_weights: dict[str, float] | None = None
    if weights and len(etfs) >= 2:
        raw = {e.ticker: float(weights.get(e.ticker, 0.0)) for e in etfs}
        total_w = sum(v for v in raw.values() if v > 0)
        if total_w > 0 and all(raw[e.ticker] > 0 for e in etfs):
            normalized_weights = {e.ticker: raw[e.ticker] / total_w for e in etfs}

    series: list[dict[str, Any]] = []
    summaries: list[dict[str, Any]] = []
    full_paths: dict[str, dict[str, list[dict[str, float]]]] = {}

    for etf in etfs:
        cons_pct, base_pct, opt_pct = _compute_future_rates(etf)
        yield_pct = float(etf.dividend_yield)

        path_cons = _run_monthly_path(
            cons_pct,
            yield_pct,
            invest_type=invest_type,
            initial_amount=initial_amount,
            monthly_amount=monthly_amount,
            months=max_horizon_months,
            reinvest_dividends=reinvest_dividends,
        )
        path_base = _run_monthly_path(
            base_pct,
            yield_pct,
            invest_type=invest_type,
            initial_amount=initial_amount,
            monthly_amount=monthly_amount,
            months=max_horizon_months,
            reinvest_dividends=reinvest_dividends,
        )
        path_opt = _run_monthly_path(
            opt_pct,
            yield_pct,
            invest_type=invest_type,
            initial_amount=initial_amount,
            monthly_amount=monthly_amount,
            months=max_horizon_months,
            reinvest_dividends=reinvest_dividends,
        )
        full_paths[etf.ticker] = {
            "conservative": path_cons,
            "base": path_base,
            "optimistic": path_opt,
        }

        points = [
            {
                "label": _month_label(m),
                "month": m,
                "invested_principal": round(path_base[m]["invested_principal"]),
                "base_value": round(path_base[m]["total_wealth"]),
                "conservative_value": round(path_cons[m]["total_wealth"]),
                "optimistic_value": round(path_opt[m]["total_wealth"]),
                "cumulative_dividends": round(path_base[m]["cumulative_dividends"]),
            }
            for m in sampled_months
        ]
        series.append(
            {
                "ticker": etf.ticker,
                "name": etf.name,
                "points": points,
            }
        )

        end_base = path_base[target_months]
        end_cons = path_cons[target_months]
        end_opt = path_opt[target_months]
        total_invested = round(end_base["invested_principal"])
        ending_base = round(end_base["total_wealth"])
        ending_cons = round(end_cons["total_wealth"])
        ending_opt = round(end_opt["total_wealth"])
        total_profit = ending_base - total_invested
        total_return_pct = (
            round(total_profit / total_invested * 100.0, 2) if total_invested > 0 else 0.0
        )

        summaries.append(
            {
                "ticker": etf.ticker,
                "name": etf.name,
                "category_label": etf.get_category_display(),
                "expense_ratio": float(etf.expense_ratio),
                "dividend_yield": yield_pct,
                "assumed_annual_return_pct": base_pct,
                "conservative_annual_return_pct": cons_pct,
                "optimistic_annual_return_pct": opt_pct,
                "total_invested": total_invested,
                "ending_value_base": ending_base,
                "ending_value_conservative": ending_cons,
                "ending_value_optimistic": ending_opt,
                "total_profit_base": total_profit,
                "total_return_pct_base": total_return_pct,
                "cumulative_dividends": round(end_base["cumulative_dividends"]),
            }
        )

    horizon_table = []
    for hy in milestone_years:
        hm = hy * 12
        first_tk = etfs[0].ticker
        principal_at_h = round(full_paths[first_tk]["base"][hm]["invested_principal"])
        row_items = []
        for etf in etfs:
            end_val = round(full_paths[etf.ticker]["base"][hm]["total_wealth"])
            profit = end_val - principal_at_h
            ret_pct = round(profit / principal_at_h * 100.0, 2) if principal_at_h > 0 else 0.0
            row_items.append(
                {
                    "ticker": etf.ticker,
                    "name": etf.name,
                    "ending_value_base": end_val,
                    "total_profit_base": profit,
                    "total_return_pct_base": ret_pct,
                }
            )
        horizon_table.append(
            {
                "years": hy,
                "total_invested": principal_at_h,
                "etfs": row_items,
            }
        )

    combined_portfolio = None
    if normalized_weights is not None:
        comb_points = []
        for m in sampled_months:
            principal_m = round(full_paths[etfs[0].ticker]["base"][m]["invested_principal"])
            base_m = round(
                sum(
                    full_paths[e.ticker]["base"][m]["total_wealth"]
                    * normalized_weights[e.ticker]
                    for e in etfs
                )
            )
            cons_m = round(
                sum(
                    full_paths[e.ticker]["conservative"][m]["total_wealth"]
                    * normalized_weights[e.ticker]
                    for e in etfs
                )
            )
            opt_m = round(
                sum(
                    full_paths[e.ticker]["optimistic"][m]["total_wealth"]
                    * normalized_weights[e.ticker]
                    for e in etfs
                )
            )
            comb_points.append(
                {
                    "label": _month_label(m),
                    "month": m,
                    "invested_principal": principal_m,
                    "base_value": base_m,
                    "conservative_value": cons_m,
                    "optimistic_value": opt_m,
                }
            )
        last_pt = comb_points[-1]
        c_inv = last_pt["invested_principal"]
        c_profit = last_pt["base_value"] - c_inv
        c_ret = round(c_profit / c_inv * 100.0, 2) if c_inv > 0 else 0.0
        combined_portfolio = {
            "weights": {
                tk: round(w * 100.0, 1) for tk, w in normalized_weights.items()
            },
            "total_invested": c_inv,
            "ending_value_base": last_pt["base_value"],
            "ending_value_conservative": last_pt["conservative_value"],
            "ending_value_optimistic": last_pt["optimistic_value"],
            "total_profit_base": c_profit,
            "total_return_pct_base": c_ret,
            "points": comb_points,
        }

    return {
        "mode": "future",
        "params": {
            "tickers": [e.ticker for e in etfs],
            "invest_type": invest_type,
            "initial_amount": initial_amount,
            "monthly_amount": monthly_amount,
            "years": years,
            "reinvest_dividends": reinvest_dividends,
            "weights": (
                {tk: round(w * 100.0, 1) for tk, w in normalized_weights.items()}
                if normalized_weights
                else None
            ),
        },
        "series": series,
        "summaries": summaries,
        "horizon_table": horizon_table,
        "combined_portfolio": combined_portfolio,
        "unavailable_tickers": [],
        "window_note": (
            f"以各 ETF 分類長期基準與近一年表現平滑推估（並扣除內扣費用率），模擬未來 {years} 年"
            + ("（含配息再投入）" if reinvest_dividends else "（配息採現金領出不複利）")
        ),
        "disclaimer": SIMULATOR_DISCLAIMER,
    }


def _load_clean_historical_records(etf: ETF) -> tuple[list[PriceRecord], str | None]:
    """Strictly separate live vs demo PriceRecords so a backtest never stitches a price cliff."""
    live_rows = list(
        PriceRecord.objects.filter(etf=etf, is_demo=False).order_by("trade_date")
    )
    if len(live_rows) >= MIN_HISTORICAL_DAYS:
        return live_rows, "live"

    demo_rows = list(
        PriceRecord.objects.filter(etf=etf, is_demo=True).order_by("trade_date")
    )
    if len(demo_rows) >= MIN_HISTORICAL_DAYS:
        return demo_rows, "demo"

    return [], None


def _decimate_indices(total: int, max_points: int = MAX_HISTORICAL_POINTS) -> list[int]:
    if total <= max_points:
        return list(range(total))
    step = (total - 1) / (max_points - 1)
    indices = sorted({round(i * step) for i in range(max_points)})
    if indices[0] != 0:
        indices.insert(0, 0)
    if indices[-1] != total - 1:
        indices.append(total - 1)
    return indices


def simulate_historical(
    etfs: list[ETF],
    *,
    invest_type: str,
    initial_amount: int,
    monthly_amount: int,
    years: int,
    reinvest_dividends: bool,
    weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Run historical backtest on real or demo PriceRecord series (never mixing both)."""
    available_etfs: list[ETF] = []
    price_maps: dict[str, dict] = {}
    source_by_ticker: dict[str, str] = {}
    unavailable_tickers: list[dict[str, str]] = []

    for etf in etfs:
        rows, rec_source = _load_clean_historical_records(etf)
        if not rows or rec_source is None:
            unavailable_tickers.append(
                {
                    "ticker": etf.ticker,
                    "name": etf.name,
                    "reason": "目前歷史日線不足 20 個交易日，尚未補齊多年歷史；可切換「未來模擬試算」或於伺服器執行 update_etf_prices 補齊。",
                }
            )
            continue

        mapping = {}
        for row in rows:
            effective = (
                row.adj_close_price
                if (reinvest_dividends and row.adj_close_price and row.adj_close_price > 0)
                else row.close_price
            )
            if effective and effective > 0:
                mapping[row.trade_date] = float(effective)

        if len(mapping) < MIN_HISTORICAL_DAYS:
            unavailable_tickers.append(
                {
                    "ticker": etf.ticker,
                    "name": etf.name,
                    "reason": "有效歷史收盤資料不足 20 筆。",
                }
            )
            continue

        available_etfs.append(etf)
        price_maps[etf.ticker] = mapping
        source_by_ticker[etf.ticker] = rec_source

    if not available_etfs:
        return {
            "mode": "historical",
            "params": {
                "tickers": [e.ticker for e in etfs],
                "invest_type": invest_type,
                "initial_amount": initial_amount,
                "monthly_amount": monthly_amount,
                "years": years,
                "reinvest_dividends": reinvest_dividends,
                "weights": None,
            },
            "series": [],
            "summaries": [],
            "horizon_table": [],
            "combined_portfolio": None,
            "unavailable_tickers": unavailable_tickers,
            "window_note": "所選 ETF 均無足夠的歷史日線資料進行回測，建議改用「未來模擬試算」或挑選熱門代表 ETF。",
            "disclaimer": SIMULATOR_DISCLAIMER,
        }

    common_date_set = set.intersection(
        *(set(price_maps[e.ticker].keys()) for e in available_etfs)
    )
    all_common_dates = sorted(common_date_set)
    if len(all_common_dates) < MIN_HISTORICAL_DAYS:
        return {
            "mode": "historical",
            "params": {
                "tickers": [e.ticker for e in etfs],
                "invest_type": invest_type,
                "initial_amount": initial_amount,
                "monthly_amount": monthly_amount,
                "years": years,
                "reinvest_dividends": reinvest_dividends,
                "weights": None,
            },
            "series": [],
            "summaries": [],
            "horizon_table": [],
            "combined_portfolio": None,
            "unavailable_tickers": unavailable_tickers,
            "window_note": "所選 ETF 的共同歷史交易日不足 20 天，無法對齊回測。",
            "disclaimer": SIMULATOR_DISCLAIMER,
        }

    latest_date = all_common_dates[-1]
    cutoff_date = latest_date - timedelta(days=years * 365)
    window_dates = [d for d in all_common_dates if d >= cutoff_date]
    if len(window_dates) < MIN_HISTORICAL_DAYS:
        window_dates = all_common_dates

    sample_idx = _decimate_indices(len(window_dates))
    actual_span_days = max(1, (window_dates[-1] - window_dates[0]).days)
    actual_years = actual_span_days / 365.25

    normalized_weights: dict[str, float] | None = None
    if weights and len(available_etfs) >= 2:
        raw = {e.ticker: float(weights.get(e.ticker, 0.0)) for e in available_etfs}
        total_w = sum(v for v in raw.values() if v > 0)
        if total_w > 0 and all(raw[e.ticker] > 0 for e in available_etfs):
            normalized_weights = {
                e.ticker: raw[e.ticker] / total_w for e in available_etfs
            }

    series: list[dict[str, Any]] = []
    summaries: list[dict[str, Any]] = []
    daily_curves: dict[str, list[dict[str, float]]] = {}

    for etf in available_etfs:
        pmap = price_maps[etf.ticker]
        shares = 0.0
        principal = 0.0
        contributions = 0
        peak_price = 0.0
        max_drawdown = 0.0
        last_month_key: tuple[int, int] | None = None
        curve: list[dict[str, float]] = []

        for idx, d in enumerate(window_dates):
            price = pmap[d]
            month_key = (d.year, d.month)

            if idx == 0:
                if invest_type in ("lump_sum", "both") and initial_amount > 0:
                    shares += initial_amount / price
                    principal += initial_amount
                    contributions += 1
                if invest_type == "dca" and monthly_amount > 0:
                    shares += monthly_amount / price
                    principal += monthly_amount
                    contributions += 1
                last_month_key = month_key
            elif month_key != last_month_key:
                if invest_type in ("dca", "both") and monthly_amount > 0:
                    shares += monthly_amount / price
                    principal += monthly_amount
                    contributions += 1
                last_month_key = month_key

            val = shares * price
            if price > peak_price:
                peak_price = price
            if peak_price > 0:
                dd = (price - peak_price) / peak_price * 100.0
                if dd < max_drawdown:
                    max_drawdown = dd

            ret_pct = ((val - principal) / principal * 100.0) if principal > 0 else 0.0
            curve.append(
                {
                    "invested_principal": principal,
                    "market_value": val,
                    "return_pct": ret_pct,
                }
            )

        daily_curves[etf.ticker] = curve
        sampled_points = [
            {
                "date": window_dates[i].isoformat(),
                "label": window_dates[i].isoformat(),
                "invested_principal": round(curve[i]["invested_principal"]),
                "market_value": round(curve[i]["market_value"]),
                "return_pct": round(curve[i]["return_pct"], 2),
            }
            for i in sample_idx
        ]
        series.append(
            {
                "ticker": etf.ticker,
                "name": etf.name,
                "record_source": source_by_ticker[etf.ticker],
                "points": sampled_points,
            }
        )

        end_inv = round(curve[-1]["invested_principal"])
        end_val = round(curve[-1]["market_value"])
        profit = end_val - end_inv
        total_ret_pct = round(profit / end_inv * 100.0, 2) if end_inv > 0 else 0.0
        if end_inv > 0 and end_val > 0 and actual_years >= 0.25:
            ann_ret = ((end_val / end_inv) ** (1.0 / actual_years) - 1.0) * 100.0
        else:
            ann_ret = total_ret_pct

        summaries.append(
            {
                "ticker": etf.ticker,
                "name": etf.name,
                "category_label": etf.get_category_display(),
                "record_source": source_by_ticker[etf.ticker],
                "record_source_label": (
                    "實盤歷史" if source_by_ticker[etf.ticker] == "live" else "示範歷史"
                ),
                "total_invested": end_inv,
                "ending_value": end_val,
                "total_profit": profit,
                "total_return_pct": total_ret_pct,
                "annualized_return_pct": round(ann_ret, 2),
                "max_drawdown_pct": round(max_drawdown, 2),
                "contributions_count": contributions,
                "start_date": window_dates[0].isoformat(),
                "end_date": window_dates[-1].isoformat(),
            }
        )

    combined_portfolio = None
    if normalized_weights is not None:
        comb_peak_idx = 0.0
        comb_max_dd = 0.0
        comb_full = []
        base_prices = {
            e.ticker: price_maps[e.ticker][window_dates[0]] for e in available_etfs
        }
        for i, d in enumerate(window_dates):
            inv_i = daily_curves[available_etfs[0].ticker][i]["invested_principal"]
            val_i = sum(
                daily_curves[e.ticker][i]["market_value"] * normalized_weights[e.ticker]
                for e in available_etfs
            )
            twr_idx = sum(
                (price_maps[e.ticker][d] / base_prices[e.ticker])
                * normalized_weights[e.ticker]
                for e in available_etfs
            )
            if twr_idx > comb_peak_idx:
                comb_peak_idx = twr_idx
            if comb_peak_idx > 0:
                dd = (twr_idx - comb_peak_idx) / comb_peak_idx * 100.0
                if dd < comb_max_dd:
                    comb_max_dd = dd
            comb_full.append((inv_i, val_i))

        comb_points = [
            {
                "date": window_dates[i].isoformat(),
                "label": window_dates[i].isoformat(),
                "invested_principal": round(comb_full[i][0]),
                "market_value": round(comb_full[i][1]),
            }
            for i in sample_idx
        ]
        c_inv = round(comb_full[-1][0])
        c_val = round(comb_full[-1][1])
        c_profit = c_val - c_inv
        c_ret = round(c_profit / c_inv * 100.0, 2) if c_inv > 0 else 0.0
        combined_portfolio = {
            "weights": {
                tk: round(w * 100.0, 1) for tk, w in normalized_weights.items()
            },
            "total_invested": c_inv,
            "ending_value": c_val,
            "total_profit": c_profit,
            "total_return_pct": c_ret,
            "max_drawdown_pct": round(comb_max_dd, 2),
            "points": comb_points,
        }

    has_demo = any(src == "demo" for src in source_by_ticker.values())
    price_basis = "含息還原收盤價（含配息再投入效果）" if reinvest_dividends else "純收盤價（不含現金配息）"
    source_note = "；部分標的目前使用內建 3 年示範歷史走勢" if has_demo else ""
    window_note = (
        f"歷史回測區間：{window_dates[0].isoformat()} ～ {window_dates[-1].isoformat()}"
        f"（共 {len(window_dates)} 個共同交易日，採用{price_basis}{source_note}）"
    )

    return {
        "mode": "historical",
        "params": {
            "tickers": [e.ticker for e in etfs],
            "invest_type": invest_type,
            "initial_amount": initial_amount,
            "monthly_amount": monthly_amount,
            "years": years,
            "reinvest_dividends": reinvest_dividends,
            "weights": (
                {tk: round(w * 100.0, 1) for tk, w in normalized_weights.items()}
                if normalized_weights
                else None
            ),
        },
        "series": series,
        "summaries": summaries,
        "horizon_table": [],
        "combined_portfolio": combined_portfolio,
        "unavailable_tickers": unavailable_tickers,
        "window_note": window_note,
        "disclaimer": SIMULATOR_DISCLAIMER,
    }


def run_simulation(payload: Any) -> dict[str, Any]:
    """Validate payload, load ETFs from DB, and dispatch future/historical simulation."""
    cleaned = validate_simulation_payload(payload)
    tickers = cleaned["tickers"]

    etf_map = {
        etf.ticker.upper(): etf
        for etf in ETF.objects.filter(is_visible=True, ticker__in=tickers)
    }
    missing = [t for t in tickers if t not in etf_map]
    if missing:
        raise SimulationError(f"找不到以下 ETF 代號：{', '.join(missing)}", status_code=400)

    etfs = [etf_map[t] for t in tickers]
    if cleaned["mode"] == "historical":
        return simulate_historical(
            etfs,
            invest_type=cleaned["invest_type"],
            initial_amount=cleaned["initial_amount"],
            monthly_amount=cleaned["monthly_amount"],
            years=cleaned["years"],
            reinvest_dividends=cleaned["reinvest_dividends"],
            weights=cleaned["weights"],
        )
    return simulate_future(
        etfs,
        invest_type=cleaned["invest_type"],
        initial_amount=cleaned["initial_amount"],
        monthly_amount=cleaned["monthly_amount"],
        years=cleaned["years"],
        reinvest_dividends=cleaned["reinvest_dividends"],
        weights=cleaned["weights"],
    )
