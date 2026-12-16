from decimal import Decimal
from types import SimpleNamespace

from django.test import SimpleTestCase

from mysite.evaluation import EVALUATION_CRITERIA, MACRO_OUTLOOK_LABELS, evaluate_etf


def _make_etf(
    expense_ratio="0.30",
    dividend_yield="5.50",
    annual_return_1y="15.00",
    volatility_1y="18.00",
    aum_billion="500.00",
    avg_daily_volume=5000,
    institutional_net_buy_5d=1200,
    above_ma20=True,
    macro_outlook="favorable",
    macro_summary="產業景氣順風，出口數據強勁。",
):
    return SimpleNamespace(
        expense_ratio=Decimal(str(expense_ratio)),
        dividend_yield=Decimal(str(dividend_yield)),
        annual_return_1y=Decimal(str(annual_return_1y)),
        volatility_1y=Decimal(str(volatility_1y)),
        aum_billion=Decimal(str(aum_billion)),
        avg_daily_volume=avg_daily_volume,
        institutional_net_buy_5d=institutional_net_buy_5d,
        above_ma20=above_ma20,
        macro_outlook=macro_outlook,
        macro_summary=macro_summary,
        get_macro_outlook_display=lambda: MACRO_OUTLOOK_LABELS[macro_outlook],
    )


class EvaluationEngineTests(SimpleTestCase):
    def test_output_structure_and_no_total_score_or_rank(self):
        result = evaluate_etf(_make_etf())
        self.assertEqual(
            set(result.keys()),
            {"fundamental", "chips", "technical", "macro"},
        )
        self.assertEqual(
            set(EVALUATION_CRITERIA.keys()),
            {"fundamental", "chips", "technical", "macro"},
        )
        for forbidden in ("total_score", "score", "rank", "total"):
            self.assertNotIn(forbidden, result)

        expected_item_keys = {
            "key",
            "title",
            "level",
            "label",
            "metric_text",
            "rule_text",
            "reason",
        }
        expected_titles = {
            "fundamental": "基本面",
            "chips": "籌碼面",
            "technical": "技術面",
            "macro": "環境面",
        }
        for key, item in result.items():
            self.assertEqual(set(item.keys()), expected_item_keys)
            self.assertEqual(item["key"], key)
            self.assertEqual(item["title"], expected_titles[key])
            self.assertIn(item["level"], {"good", "moderate", "caution"})
            self.assertIn(item["label"], {"優良", "適中", "留意"})

    def test_fundamental_boundaries(self):
        cases = [
            ("0.45", "4.50", "good", "優良"),
            ("0.35", "2.50", "good", "優良"),
            ("0.20", "4.45", "good", "優良"),
            ("0.46", "4.50", "moderate", "適中"),
            ("0.45", "4.49", "moderate", "適中"),
            ("0.36", "2.50", "moderate", "適中"),
            ("0.35", "2.49", "moderate", "適中"),
            ("0.65", "2.00", "moderate", "適中"),
            ("0.66", "8.00", "caution", "留意"),
            ("0.30", "1.99", "caution", "留意"),
            ("0.80", "1.50", "caution", "留意"),
        ]
        for exp, dy, level, label in cases:
            with self.subTest(expense_ratio=exp, dividend_yield=dy):
                res = evaluate_etf(
                    _make_etf(expense_ratio=exp, dividend_yield=dy)
                )["fundamental"]
                self.assertEqual(res["level"], level)
                self.assertEqual(res["label"], label)
                self.assertEqual(
                    res["metric_text"],
                    f"費用率 {Decimal(exp):.2f}% · 殖利率 {Decimal(dy):.2f}%",
                )

    def test_chips_boundaries(self):
        cases = [
            ("300.00", 3000, 0, "good", "優良"),
            ("300.00", 3000, 2500, "good", "優良"),
            ("300.00", 3000, -1, "moderate", "適中"),
            ("1000.00", 2999, 5000, "moderate", "適中"),
            ("299.99", 5000, 5000, "moderate", "適中"),
            ("50.00", 500, -10000, "moderate", "適中"),
            ("49.99", 1000, 5000, "caution", "留意"),
            ("100.00", 499, 5000, "caution", "留意"),
        ]
        for aum, vol, inst, level, label in cases:
            with self.subTest(
                aum_billion=aum, avg_daily_volume=vol, institutional_net_buy_5d=inst
            ):
                res = evaluate_etf(
                    _make_etf(
                        aum_billion=aum,
                        avg_daily_volume=vol,
                        institutional_net_buy_5d=inst,
                    )
                )["chips"]
                self.assertEqual(res["level"], level)
                self.assertEqual(res["label"], label)
                self.assertEqual(
                    res["metric_text"],
                    f"規模 {Decimal(aum):,.0f}億 · 法人5日 {inst:+,}張",
                )

    def test_technical_boundaries(self):
        cases = [
            (True, "8.00", "22.00", "good", "優良", "站上20MA"),
            (True, "28.50", "18.60", "good", "優良", "站上20MA"),
            (False, "15.00", "15.00", "moderate", "適中", "跌破20MA"),
            (True, "7.99", "18.00", "moderate", "適中", "站上20MA"),
            (True, "20.00", "22.01", "moderate", "適中", "站上20MA"),
            (False, "0.00", "28.00", "moderate", "適中", "跌破20MA"),
            (True, "-0.01", "12.00", "caution", "留意", "站上20MA"),
            (True, "12.00", "28.01", "caution", "留意", "站上20MA"),
            (False, "-5.00", "30.00", "caution", "留意", "跌破20MA"),
        ]
        for above, ret, vol, level, label, ma_prefix in cases:
            with self.subTest(
                above_ma20=above, annual_return_1y=ret, volatility_1y=vol
            ):
                res = evaluate_etf(
                    _make_etf(
                        above_ma20=above,
                        annual_return_1y=ret,
                        volatility_1y=vol,
                    )
                )["technical"]
                self.assertEqual(res["level"], level)
                self.assertEqual(res["label"], label)
                self.assertTrue(res["metric_text"].startswith(ma_prefix))

    def test_macro_boundaries_and_summary_fallback(self):
        cases = [
            ("favorable", "good", "優良", "順風", "半導體出口暢旺"),
            ("neutral", "moderate", "適中", "中性", "景氣溫和輪動"),
            ("headwind", "caution", "留意", "逆風", "美債殖利率上行承壓"),
        ]
        for outlook, level, label, metric_text, summary in cases:
            with self.subTest(macro_outlook=outlook, summary=summary):
                res = evaluate_etf(
                    _make_etf(macro_outlook=outlook, macro_summary=summary)
                )["macro"]
                self.assertEqual(res["level"], level)
                self.assertEqual(res["label"], label)
                self.assertEqual(res["metric_text"], metric_text)
                self.assertEqual(res["reason"], summary)

            with self.subTest(macro_outlook=outlook, summary="empty"):
                res_empty = evaluate_etf(
                    _make_etf(macro_outlook=outlook, macro_summary="")
                )["macro"]
                self.assertEqual(res_empty["level"], level)
                self.assertEqual(res_empty["metric_text"], metric_text)
                self.assertTrue(res_empty["reason"].strip())
