from decimal import Decimal

LEVEL_LABELS = {
    "good": "優良",
    "moderate": "適中",
    "caution": "留意",
}

MACRO_OUTLOOK_LABELS = {
    "favorable": "順風",
    "neutral": "中性",
    "headwind": "逆風",
}

FUND_GOOD_EXP_1 = Decimal("0.45")
FUND_GOOD_YIELD_1 = Decimal("4.50")
FUND_GOOD_EXP_2 = Decimal("0.35")
FUND_GOOD_YIELD_2 = Decimal("2.50")
FUND_MOD_EXP_MAX = Decimal("0.65")
FUND_MOD_YIELD_MIN = Decimal("2.00")

CHIPS_GOOD_AUM = Decimal("300.00")
CHIPS_GOOD_VOL = 3000
CHIPS_GOOD_INST = 0
CHIPS_MOD_AUM = Decimal("50.00")
CHIPS_MOD_VOL = 500

TECH_GOOD_RET_MIN = Decimal("8.00")
TECH_GOOD_VOL_MAX = Decimal("22.00")
TECH_MOD_RET_MIN = Decimal("0.00")
TECH_MOD_VOL_MAX = Decimal("28.00")

EVALUATION_CRITERIA = {
    "fundamental": {
        "key": "fundamental",
        "title": "基本面",
        "metric": "內扣總費用率 (%) 與近一年年化殖利率 (%)",
        "good": "費用率 ≤ 0.45% 且殖利率 ≥ 4.50%，或費用率 ≤ 0.35% 且殖利率 ≥ 2.50%",
        "moderate": "未達優良，但費用率 ≤ 0.65% 且殖利率 ≥ 2.00%",
        "caution": "費用率 > 0.65% 或殖利率 < 2.00%",
        "rule_text": "優良：費用率≤0.45%且殖利率≥4.5%（或≤0.35%且≥2.5%）｜ 適中：費用率≤0.65%且殖利率≥2.0% ｜ 留意：費用率>0.65%或殖利率<2.0%",
    },
    "chips": {
        "key": "chips",
        "title": "籌碼面",
        "metric": "基金規模 (億元)、日均成交量 (張) 與近 5 日三大法人買賣超 (張)",
        "good": "規模 ≥ 300 億、日均量 ≥ 3,000 張且法人近 5 日買超 (≥ 0 張)",
        "moderate": "未達優良，但規模 ≥ 50 億且日均量 ≥ 500 張",
        "caution": "規模 < 50 億或日均量 < 500 張",
        "rule_text": "優良：規模≥300億、日均量≥3,000張且法人5日≥0張 ｜ 適中：規模≥50億且日均量≥500張 ｜ 留意：規模<50億或日均量<500張",
    },
    "technical": {
        "key": "technical",
        "title": "技術面",
        "metric": "20 日月線位置、近一年報酬率 (%) 與年化波動度 (%)",
        "good": "站上 20MA、近一年報酬 ≥ 8% 且年化波動 ≤ 22%",
        "moderate": "未達優良，但近一年報酬 ≥ 0% 且年化波動 ≤ 28%",
        "caution": "近一年報酬 < 0% 或年化波動 > 28%",
        "rule_text": "優良：站上20MA且1年報酬≥8%、波動≤22% ｜ 適中：1年報酬≥0%且波動≤28% ｜ 留意：1年報酬<0%或波動>28%",
    },
    "macro": {
        "key": "macro",
        "title": "環境面",
        "metric": "總經與所屬產業景氣展望",
        "good": "順風（產業與總經環境有利）",
        "moderate": "中性（景氣溫和或區間震盪）",
        "caution": "逆風（利率、匯率或產業景氣承壓）",
        "rule_text": "優良：順風 ｜ 適中：中性 ｜ 留意：逆風",
    },
}


def _evaluate_fundamental(expense_ratio: Decimal, dividend_yield: Decimal) -> dict:
    metric_text = f"費用率 {expense_ratio:.2f}% · 殖利率 {dividend_yield:.2f}%"
    if (
        expense_ratio <= FUND_GOOD_EXP_1 and dividend_yield >= FUND_GOOD_YIELD_1
    ) or (
        expense_ratio <= FUND_GOOD_EXP_2 and dividend_yield >= FUND_GOOD_YIELD_2
    ):
        level = "good"
        reason = (
            f"內扣費用率 {expense_ratio:.2f}% 控制得宜且年化殖利率達 {dividend_yield:.2f}%，"
            "長期持有成本與現金流基本面表現優良。"
        )
    elif expense_ratio <= FUND_MOD_EXP_MAX and dividend_yield >= FUND_MOD_YIELD_MIN:
        level = "moderate"
        reason = (
            f"費用率 {expense_ratio:.2f}% 與殖利率 {dividend_yield:.2f}% 落於市場常見穩健區間，"
            "整體基本面表現適中。"
        )
    else:
        level = "caution"
        if expense_ratio > FUND_MOD_EXP_MAX and dividend_yield < FUND_MOD_YIELD_MIN:
            reason = (
                f"內扣費用率達 {expense_ratio:.2f}%（高於 0.65%）且殖利率僅 {dividend_yield:.2f}%（低於 2.00%），"
                "基本面效率需特別留意。"
            )
        elif expense_ratio > FUND_MOD_EXP_MAX:
            reason = (
                f"內扣費用率達 {expense_ratio:.2f}%（高於 0.65%），長期複利扣損較高，"
                "需評估選股策略能否彌補成本。"
            )
        else:
            reason = (
                f"近一年年化殖利率僅 {dividend_yield:.2f}%（低於 2.00%），"
                "若重視配息現金流須留意殖利率水準。"
            )
    return {
        "key": "fundamental",
        "title": EVALUATION_CRITERIA["fundamental"]["title"],
        "level": level,
        "label": LEVEL_LABELS[level],
        "metric_text": metric_text,
        "rule_text": EVALUATION_CRITERIA["fundamental"]["rule_text"],
        "reason": reason,
    }


def _evaluate_chips(
    aum_billion: Decimal,
    avg_daily_volume: int,
    institutional_net_buy_5d: int,
) -> dict:
    metric_text = (
        f"規模 {aum_billion:,.0f}億 · 法人5日 {institutional_net_buy_5d:+,}張"
    )
    if (
        aum_billion >= CHIPS_GOOD_AUM
        and avg_daily_volume >= CHIPS_GOOD_VOL
        and institutional_net_buy_5d >= CHIPS_GOOD_INST
    ):
        level = "good"
        reason = (
            f"基金規模達 {aum_billion:,.0f} 億元、日均量 {avg_daily_volume:,} 張，"
            f"且三大法人近 5 日淨買超 {institutional_net_buy_5d:+,} 張，籌碼與流動性兼具。"
        )
    elif aum_billion >= CHIPS_MOD_AUM and avg_daily_volume >= CHIPS_MOD_VOL:
        level = "moderate"
        if institutional_net_buy_5d < CHIPS_GOOD_INST:
            reason = (
                f"規模（{aum_billion:,.0f} 億）與日均量（{avg_daily_volume:,} 張）充足，"
                f"但近 5 日三大法人賣超 {institutional_net_buy_5d:+,} 張，籌碼面暫列適中。"
            )
        else:
            reason = (
                f"基金規模 {aum_billion:,.0f} 億元、日均量 {avg_daily_volume:,} 張，"
                "一般投資人進出流動性與籌碼結構適中。"
            )
    else:
        level = "caution"
        reason = (
            f"基金規模（{aum_billion:,.0f} 億）低於 50 億或日均量（{avg_daily_volume:,} 張）低於 500 張，"
            "須留意流動性與折溢價風險。"
        )
    return {
        "key": "chips",
        "title": EVALUATION_CRITERIA["chips"]["title"],
        "level": level,
        "label": LEVEL_LABELS[level],
        "metric_text": metric_text,
        "rule_text": EVALUATION_CRITERIA["chips"]["rule_text"],
        "reason": reason,
    }


def _evaluate_technical(
    above_ma20: bool,
    annual_return_1y: Decimal,
    volatility_1y: Decimal,
) -> dict:
    ma_text = "站上" if above_ma20 else "跌破"
    metric_text = (
        f"{ma_text}20MA · 1年 {annual_return_1y:+.1f}% · 波動 {volatility_1y:.1f}%"
    )
    if (
        above_ma20
        and annual_return_1y >= TECH_GOOD_RET_MIN
        and volatility_1y <= TECH_GOOD_VOL_MAX
    ):
        level = "good"
        reason = (
            f"股價站上 20 日月線，近一年報酬 {annual_return_1y:+.1f}% 且年化波動 {volatility_1y:.1f}%，"
            "趨勢與風險報酬平衡表現優良。"
        )
    elif annual_return_1y >= TECH_MOD_RET_MIN and volatility_1y <= TECH_MOD_VOL_MAX:
        level = "moderate"
        if not above_ma20:
            reason = (
                f"近一年維持正報酬（{annual_return_1y:+.1f}%）且波動 {volatility_1y:.1f}% 可控，"
                "但短線跌破 20 日月線，技術面表現適中。"
            )
        else:
            reason = (
                f"近一年報酬 {annual_return_1y:+.1f}% 且年化波動 {volatility_1y:.1f}% 在可控區間，"
                "技術面動能表現適中。"
            )
    else:
        level = "caution"
        if annual_return_1y < TECH_MOD_RET_MIN and volatility_1y > TECH_MOD_VOL_MAX:
            reason = (
                f"近一年報酬為負（{annual_return_1y:+.1f}%）且年化波動超過 28%（{volatility_1y:.1f}%），"
                "技術面偏弱且短期震盪風險較高。"
            )
        elif annual_return_1y < TECH_MOD_RET_MIN:
            reason = (
                f"近一年報酬為負（{annual_return_1y:+.1f}%），"
                "須留意趨勢偏弱與淨值回檔風險。"
            )
        else:
            reason = (
                f"年化波動度達 {volatility_1y:.1f}%（高於 28%），"
                "價格震盪幅度偏大，進場節奏需謹慎控管。"
            )
    return {
        "key": "technical",
        "title": EVALUATION_CRITERIA["technical"]["title"],
        "level": level,
        "label": LEVEL_LABELS[level],
        "metric_text": metric_text,
        "rule_text": EVALUATION_CRITERIA["technical"]["rule_text"],
        "reason": reason,
    }


def _evaluate_macro(etf) -> dict:
    outlook = getattr(etf, "macro_outlook", "neutral")
    if callable(getattr(etf, "get_macro_outlook_display", None)):
        metric_text = etf.get_macro_outlook_display()
    else:
        metric_text = MACRO_OUTLOOK_LABELS.get(outlook, str(outlook))

    if outlook == "favorable":
        level = "good"
        default_reason = "所屬產業景氣與總體經濟趨勢偏向順風，有利成分股獲利成長。"
    elif outlook == "neutral":
        level = "moderate"
        default_reason = "總經與產業環境呈現中性輪動，尚無明顯單邊利多或系統性逆風。"
    else:
        level = "caution"
        default_reason = "受利率、匯率或產業景氣修正影響，總體環境短線面臨逆風壓力。"

    summary = (getattr(etf, "macro_summary", "") or "").strip()
    reason = summary if summary else default_reason

    return {
        "key": "macro",
        "title": EVALUATION_CRITERIA["macro"]["title"],
        "level": level,
        "label": LEVEL_LABELS[level],
        "metric_text": metric_text,
        "rule_text": EVALUATION_CRITERIA["macro"]["rule_text"],
        "reason": reason,
    }


def evaluate_etf(etf) -> dict[str, dict]:
    """Evaluate a Taiwan ETF across 4 independent dimensions without computing a total score."""
    return {
        "fundamental": _evaluate_fundamental(etf.expense_ratio, etf.dividend_yield),
        "chips": _evaluate_chips(
            etf.aum_billion,
            etf.avg_daily_volume,
            etf.institutional_net_buy_5d,
        ),
        "technical": _evaluate_technical(
            etf.above_ma20,
            etf.annual_return_1y,
            etf.volatility_1y,
        ),
        "macro": _evaluate_macro(etf),
    }
