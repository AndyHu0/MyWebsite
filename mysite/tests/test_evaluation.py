from decimal import Decimal
from types import SimpleNamespace

from django.test import SimpleTestCase

from mysite.evaluation import EVALUATION_CRITERIA, evaluate_etf


def _make_etf(
    expense_ratio="0.30",
    dividend_yield="5.50",
    annual_return_1y="15.00",
    volatility_1y="18.00",
    aum_billion="500.00",
    avg_daily_volume=5000,
):
    return SimpleNamespace(
        expense_ratio=Decimal(str(expense_ratio)),
        dividend_yield=Decimal(str(dividend_yield)),
        annual_return_1y=Decimal(str(annual_return_1y)),
        volatility_1y=Decimal(str(volatility_1y)),
        aum_billion=Decimal(str(aum_billion)),
        avg_daily_volume=avg_daily_volume,
    )


class EvaluationEngineTests(SimpleTestCase):
    def test_output_structure_and_no_total_score_or_rank(self):
        result = evaluate_etf(_make_etf())
        self.assertEqual(
            set(result.keys()),
            {"cost", "dividend", "performance", "liquidity"},
        )
        self.assertEqual(
            set(EVALUATION_CRITERIA.keys()),
            {"cost", "dividend", "performance", "liquidity"},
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
        for key, item in result.items():
            self.assertEqual(set(item.keys()), expected_item_keys)
            self.assertEqual(item["key"], key)
            self.assertIn(item["level"], {"good", "moderate", "caution"})
            self.assertIn(item["label"], {"優良", "適中", "留意"})

    def test_cost_boundaries(self):
        cases = [
            ("0.20", "good", "優良"),
            ("0.35", "good", "優良"),
            ("0.36", "moderate", "適中"),
            ("0.65", "moderate", "適中"),
            ("0.66", "caution", "留意"),
            ("1.10", "caution", "留意"),
        ]
        for ratio, level, label in cases:
            with self.subTest(expense_ratio=ratio):
                res = evaluate_etf(_make_etf(expense_ratio=ratio))["cost"]
                self.assertEqual(res["level"], level)
                self.assertEqual(res["label"], label)

    def test_dividend_boundaries(self):
        cases = [
            ("8.20", "good", "優良"),
            ("5.00", "good", "優良"),
            ("4.99", "moderate", "適中"),
            ("2.50", "moderate", "適中"),
            ("2.49", "caution", "留意"),
            ("0.00", "caution", "留意"),
        ]
        for dy, level, label in cases:
            with self.subTest(dividend_yield=dy):
                res = evaluate_etf(_make_etf(dividend_yield=dy))["dividend"]
                self.assertEqual(res["level"], level)
                self.assertEqual(res["label"], label)

    def test_performance_boundaries(self):
        cases = [
            ("10.00", "20.00", "good", "優良"),
            ("15.00", "25.00", "good", "優良"),
            ("14.99", "20.01", "moderate", "適中"),
            ("5.00", "22.00", "moderate", "適中"),
            ("0.00", "28.00", "moderate", "適中"),
            ("-0.10", "12.00", "caution", "留意"),
            ("12.00", "28.10", "caution", "留意"),
            ("20.00", "28.01", "caution", "留意"),
        ]
        for ret, vol, level, label in cases:
            with self.subTest(annual_return_1y=ret, volatility_1y=vol):
                res = evaluate_etf(
                    _make_etf(annual_return_1y=ret, volatility_1y=vol)
                )["performance"]
                self.assertEqual(res["level"], level)
                self.assertEqual(res["label"], label)

    def test_liquidity_boundaries(self):
        cases = [
            ("300.00", 3000, "good", "優良"),
            ("1000.00", 2999, "moderate", "適中"),
            ("299.99", 5000, "moderate", "適中"),
            ("50.00", 500, "moderate", "適中"),
            ("49.90", 1000, "caution", "留意"),
            ("100.00", 499, "caution", "留意"),
        ]
        for aum, vol, level, label in cases:
            with self.subTest(aum_billion=aum, avg_daily_volume=vol):
                res = evaluate_etf(
                    _make_etf(aum_billion=aum, avg_daily_volume=vol)
                )["liquidity"]
                self.assertEqual(res["level"], level)
                self.assertEqual(res["label"], label)
