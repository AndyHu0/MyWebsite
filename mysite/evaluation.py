from decimal import Decimal

LEVEL_LABELS = {
    "good": "優良",
    "moderate": "適中",
    "caution": "留意",
}

COST_GOOD_MAX = Decimal("0.35")
COST_MODERATE_MAX = Decimal("0.65")

DIVIDEND_GOOD_MIN = Decimal("5.00")
DIVIDEND_MODERATE_MIN = Decimal("2.50")

PERF_GOOD_RET_1 = Decimal("10.00")
PERF_GOOD_VOL_1 = Decimal("20.00")
PERF_GOOD_RET_2 = Decimal("15.00")
PERF_GOOD_VOL_2 = Decimal("25.00")
PERF_MOD_RET_MIN = Decimal("0.00")
PERF_MOD_VOL_MAX = Decimal("28.00")

LIQ_GOOD_AUM = Decimal("300.00")
LIQ_GOOD_VOL = 3000
LIQ_MOD_AUM = Decimal("50.00")
LIQ_MOD_VOL = 500

EVALUATION_CRITERIA = {
    "cost": {
        "key": "cost",
        "title": "費用效率",
        "metric": "內扣總費用率 (%)",
        "good": "≤ 0.35%",
        "moderate": "0.36% ~ 0.65%",
        "caution": "> 0.65%",
        "rule_text": "優良 ≤ 0.35% ｜ 適中 0.36%~0.65% ｜ 留意 > 0.65%",
    },
    "dividend": {
        "key": "dividend",
        "title": "配息能力",
        "metric": "近一年年化殖利率 (%)",
        "good": "≥ 5.00%",
        "moderate": "2.50% ~ 4.99%",
        "caution": "< 2.50%",
        "rule_text": "優良 ≥ 5.00% ｜ 適中 2.50%~4.99% ｜ 留意 < 2.50%",
    },
    "performance": {
        "key": "performance",
        "title": "績效與波動",
        "metric": "近一年報酬率 (%) 與年化波動度 (%)",
        "good": "報酬 ≥ 10% 且波動 ≤ 20%，或報酬 ≥ 15% 且波動 ≤ 25%",
        "moderate": "未達優良，但報酬 ≥ 0% 且波動 ≤ 28%",
        "caution": "報酬 < 0% 或波動 > 28%",
        "rule_text": "優良：報酬≥10%且波動≤20%（或≥15%且≤25%）｜ 適中：報酬≥0%且波動≤28% ｜ 留意：報酬<0%或波動>28%",
    },
    "liquidity": {
        "key": "liquidity",
        "title": "規模與流動性",
        "metric": "基金規模 (億元) 與日均成交量 (張)",
        "good": "規模 ≥ 300 億且日均量 ≥ 3,000 張",
        "moderate": "規模 ≥ 50 億且日均量 ≥ 500 張",
        "caution": "規模 < 50 億或日均量 < 500 張",
        "rule_text": "優良：規模≥300億且日均量≥3,000張 ｜ 適中：規模≥50億且日均量≥500張 ｜ 留意：規模<50億或日均量<500張",
    },
}


def _evaluate_cost(expense_ratio: Decimal) -> dict:
    metric_text = f"{expense_ratio:.2f}%"
    if expense_ratio <= COST_GOOD_MAX:
        level = "good"
        reason = f"內扣總費用率 {metric_text} 低於或等於 0.35%，長期持有成本具明顯優勢。"
    elif expense_ratio <= COST_MODERATE_MAX:
        level = "moderate"
        reason = f"內扣總費用率 {metric_text} 落於 0.36% ~ 0.65% 市場常見區間，費用負擔適中。"
    else:
        level = "caution"
        reason = f"內扣總費用率 {metric_text} 高於 0.65%，長期複利扣損較明顯，需留意策略效益。"
    return {
        "key": "cost",
        "title": EVALUATION_CRITERIA["cost"]["title"],
        "level": level,
        "label": LEVEL_LABELS[level],
        "metric_text": metric_text,
        "rule_text": EVALUATION_CRITERIA["cost"]["rule_text"],
        "reason": reason,
    }


def _evaluate_dividend(dividend_yield: Decimal) -> dict:
    metric_text = f"{dividend_yield:.2f}%"
    if dividend_yield >= DIVIDEND_GOOD_MIN:
        level = "good"
        reason = f"近一年年化殖利率 {metric_text} 達 5.00% 以上，現金流配息能力突出。"
    elif dividend_yield >= DIVIDEND_MODERATE_MIN:
        level = "moderate"
        reason = f"近一年年化殖利率 {metric_text} 介於 2.50% ~ 4.99%，屬穩健配息水準。"
    else:
        level = "caution"
        reason = f"近一年年化殖利率 {metric_text} 低於 2.50%，若以領息為主要目標需特別留意。"
    return {
        "key": "dividend",
        "title": EVALUATION_CRITERIA["dividend"]["title"],
        "level": level,
        "label": LEVEL_LABELS[level],
        "metric_text": metric_text,
        "rule_text": EVALUATION_CRITERIA["dividend"]["rule_text"],
        "reason": reason,
    }


def _evaluate_performance(annual_return_1y: Decimal, volatility_1y: Decimal) -> dict:
    ret_sign = "+" if annual_return_1y > 0 else ""
    metric_text = f"報酬 {ret_sign}{annual_return_1y:.2f}% / 波動 {volatility_1y:.2f}%"
    if (
        annual_return_1y >= PERF_GOOD_RET_1 and volatility_1y <= PERF_GOOD_VOL_1
    ) or (
        annual_return_1y >= PERF_GOOD_RET_2 and volatility_1y <= PERF_GOOD_VOL_2
    ):
        level = "good"
        reason = f"近一年報酬 {ret_sign}{annual_return_1y:.2f}% 且年化波動 {volatility_1y:.2f}%，風險與報酬平衡表現優良。"
    elif annual_return_1y >= PERF_MOD_RET_MIN and volatility_1y <= PERF_MOD_VOL_MAX:
        level = "moderate"
        reason = f"近一年維持正報酬（{ret_sign}{annual_return_1y:.2f}%）且波動 {volatility_1y:.2f}% 在可控區間，表現適中。"
    else:
        level = "caution"
        if annual_return_1y < PERF_MOD_RET_MIN and volatility_1y > PERF_MOD_VOL_MAX:
            reason = f"近一年報酬為負（{annual_return_1y:.2f}%）且年化波動超過 28%（{volatility_1y:.2f}%），短期風險較高。"
        elif annual_return_1y < PERF_MOD_RET_MIN:
            reason = f"近一年報酬為負（{annual_return_1y:.2f}%），須留意淨值回檔與市場環境變化。"
        else:
            reason = f"年化波動度達 {volatility_1y:.2f}%（高於 28%），價格震盪幅度較大。"
    return {
        "key": "performance",
        "title": EVALUATION_CRITERIA["performance"]["title"],
        "level": level,
        "label": LEVEL_LABELS[level],
        "metric_text": metric_text,
        "rule_text": EVALUATION_CRITERIA["performance"]["rule_text"],
        "reason": reason,
    }


def _evaluate_liquidity(aum_billion: Decimal, avg_daily_volume: int) -> dict:
    metric_text = f"規模 {aum_billion:,.0f} 億 / 日均 {avg_daily_volume:,} 張"
    if aum_billion >= LIQ_GOOD_AUM and avg_daily_volume >= LIQ_GOOD_VOL:
        level = "good"
        reason = f"基金規模達 {aum_billion:,.0f} 億元、日均量 {avg_daily_volume:,} 張，買賣價差小且下市風險極低。"
    elif aum_billion >= LIQ_MOD_AUM and avg_daily_volume >= LIQ_MOD_VOL:
        level = "moderate"
        reason = f"基金規模 {aum_billion:,.0f} 億元、日均量 {avg_daily_volume:,} 張，一般投資人進出流動性適中。"
    else:
        level = "caution"
        reason = f"基金規模（{aum_billion:,.0f} 億）低於 50 億或日均量（{avg_daily_volume:,} 張）低於 500 張，須留意流動性與折溢價風險。"
    return {
        "key": "liquidity",
        "title": EVALUATION_CRITERIA["liquidity"]["title"],
        "level": level,
        "label": LEVEL_LABELS[level],
        "metric_text": metric_text,
        "rule_text": EVALUATION_CRITERIA["liquidity"]["rule_text"],
        "reason": reason,
    }


def evaluate_etf(etf) -> dict[str, dict]:
    """Evaluate a Taiwan ETF across 4 independent dimensions without computing a total score."""
    return {
        "cost": _evaluate_cost(etf.expense_ratio),
        "dividend": _evaluate_dividend(etf.dividend_yield),
        "performance": _evaluate_performance(etf.annual_return_1y, etf.volatility_1y),
        "liquidity": _evaluate_liquidity(etf.aum_billion, etf.avg_daily_volume),
    }
