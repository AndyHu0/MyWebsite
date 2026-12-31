from datetime import date, timedelta
from decimal import Decimal
import json

from django.core.management import call_command
from django.test import TestCase

from mysite.models import ETF, PriceRecord
from mysite.services.simulator import (
    SimulationError,
    run_simulation,
    simulate_future,
    simulate_historical,
)


class SimulatorServiceAndAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_etfs")

    def test_future_simulation_lump_sum_dca_and_both_totals(self):
        etf = ETF.objects.get(ticker="0050")

        res_lump = simulate_future(
            [etf],
            invest_type="lump_sum",
            initial_amount=100_000,
            monthly_amount=0,
            years=10,
            reinvest_dividends=True,
        )
        s_lump = res_lump["summaries"][0]
        self.assertEqual(s_lump["total_invested"], 100_000)
        self.assertLessEqual(s_lump["ending_value_conservative"], s_lump["ending_value_base"])
        self.assertLessEqual(s_lump["ending_value_base"], s_lump["ending_value_optimistic"])
        self.assertGreater(s_lump["ending_value_base"], 100_000)

        res_dca = simulate_future(
            [etf],
            invest_type="dca",
            initial_amount=0,
            monthly_amount=10_000,
            years=5,
            reinvest_dividends=True,
        )
        self.assertEqual(res_dca["summaries"][0]["total_invested"], 600_000)

        res_both = simulate_future(
            [etf],
            invest_type="both",
            initial_amount=50_000,
            monthly_amount=5_000,
            years=20,
            reinvest_dividends=True,
        )
        self.assertEqual(res_both["summaries"][0]["total_invested"], 50_000 + 5_000 * 240)
        milestone_years = [row["years"] for row in res_both["horizon_table"]]
        self.assertEqual(milestone_years, [1, 3, 5, 10, 20])

    def test_positive_return_reinvestment_for_high_yield_and_bond_etfs(self):
        # Keep both the base and conservative rates positive, independently of market data.
        for ticker in ("00679B", "0056", "00919", "00713"):
            etf = ETF.objects.get(ticker=ticker)
            res_reinv = simulate_future(
                [etf],
                invest_type="dca",
                initial_amount=0,
                monthly_amount=10_000,
                years=10,
                annual_return_pct=4,
                reinvest_dividends=True,
            )["summaries"][0]
            res_cash = simulate_future(
                [etf],
                invest_type="dca",
                initial_amount=0,
                monthly_amount=10_000,
                years=10,
                annual_return_pct=4,
                reinvest_dividends=False,
            )["summaries"][0]

            with self.subTest(ticker=ticker):
                self.assertGreaterEqual(
                    res_reinv["ending_value_base"], res_cash["ending_value_base"]
                )
                self.assertGreaterEqual(
                    res_reinv["ending_value_conservative"],
                    res_cash["ending_value_conservative"],
                )
                self.assertGreater(res_cash["cumulative_dividends"], 0)

    def test_cash_dividends_avoid_subsequent_negative_returns(self):
        payload = {"tickers": ["00679B"], "monthly_amount": 10000, "annual_return_pct": -5}
        reinvest = run_simulation(payload)["summaries"][0]
        cash = run_simulation({**payload, "reinvest_dividends": False})["summaries"][0]
        self.assertLess(reinvest["ending_value_base"], cash["ending_value_base"])
        self.assertLess(cash["ending_value_base"], cash["total_invested"])

    def test_future_lower_expense_ratio_outperforms_higher_expense_peer(self):
        e_0050 = ETF.objects.get(ticker="0050")
        e_006208 = ETF.objects.get(ticker="006208")
        res = simulate_future(
            [e_0050, e_006208],
            invest_type="dca",
            initial_amount=0,
            monthly_amount=10_000,
            years=10,
            reinvest_dividends=True,
        )
        by_ticker = {s["ticker"]: s for s in res["summaries"]}
        self.assertGreater(
            by_ticker["006208"]["assumed_annual_return_pct"],
            by_ticker["0050"]["assumed_annual_return_pct"],
        )
        self.assertGreater(
            by_ticker["006208"]["ending_value_base"],
            by_ticker["0050"]["ending_value_base"],
        )

    def test_future_weighted_combined_portfolio(self):
        e1 = ETF.objects.get(ticker="006208")
        e2 = ETF.objects.get(ticker="00878")
        res = simulate_future(
            [e1, e2],
            invest_type="dca",
            initial_amount=0,
            monthly_amount=10_000,
            years=10,
            reinvest_dividends=True,
            weights={"006208": 60, "00878": 40},
        )
        combined = res["combined_portfolio"]
        self.assertIsNotNone(combined)
        self.assertEqual(combined["total_invested"], 1_200_000)
        by_ticker = {s["ticker"]: s for s in res["summaries"]}
        expected_base = round(
            0.6 * by_ticker["006208"]["ending_value_base"]
            + 0.4 * by_ticker["00878"]["ending_value_base"]
        )
        self.assertAlmostEqual(combined["ending_value_base"], expected_base, delta=5)
        self.assertGreater(len(combined["points"]), 10)

    def test_historical_backtest_exact_dca_and_max_drawdown(self):
        etf = ETF.objects.create(
            ticker="00991",
            name="測試回測ETF",
            category=ETF.Category.MARKET,
            exchange=ETF.Exchange.TWSE,
            issuer="測試投信",
            tracking_index="測試指數",
            dividend_frequency=ETF.DividendFrequency.ANNUAL,
            expense_ratio=Decimal("0.30"),
            dividend_yield=Decimal("2.00"),
            annual_return_1y=Decimal("10.00"),
            volatility_1y=Decimal("15.00"),
            aum_billion=Decimal("500.00"),
            avg_daily_volume=5000,
            latest_price=Decimal("120.00"),
            previous_close=Decimal("118.00"),
            price_source=ETF.PriceSource.LIVE,
            summary="測試",
            overview_md="測試",
        )
        # 25 trading days starting Jan 19 2026: 10 Jan weekdays @ 100, 10 Feb weekdays @ 80, 5 Feb weekdays @ 120
        start = date(2026, 1, 19)
        prices = [100] * 10 + [80] * 10 + [120] * 5
        d = start
        idx = 0
        while idx < len(prices):
            if d.weekday() < 5:
                PriceRecord.objects.create(
                    etf=etf,
                    trade_date=d,
                    close_price=Decimal(str(prices[idx])),
                    adj_close_price=Decimal(str(prices[idx])),
                    volume=1000,
                    is_demo=False,
                )
                idx += 1
            d += timedelta(days=1)

        res = simulate_historical(
            [etf],
            invest_type="dca",
            initial_amount=0,
            monthly_amount=10_000,
            years=1,
            reinvest_dividends=True,
        )
        self.assertEqual(res["unavailable_tickers"], [])
        summary = res["summaries"][0]
        # 2 calendar months (Jan & Feb): 10000/100=100 shares in Jan, 10000/80=125 shares in Feb -> 225 shares * 120 = 27000
        self.assertEqual(summary["total_invested"], 20_000)
        self.assertEqual(summary["contributions_count"], 2)
        self.assertAlmostEqual(summary["ending_value"], 27_000, delta=5)
        self.assertLess(summary["max_drawdown_pct"], -15.0)
        self.assertEqual(summary["record_source"], "live")

    def test_historical_backtest_never_mixes_demo_and_live_records(self):
        # Review Focus #2: 30 demo rows at 100 + 2 live rows at 250 must NOT mix into a price cliff
        etf = ETF.objects.create(
            ticker="00992",
            name="測試混合隔離ETF",
            category=ETF.Category.MARKET,
            exchange=ETF.Exchange.TWSE,
            issuer="測試投信",
            tracking_index="測試指數",
            dividend_frequency=ETF.DividendFrequency.ANNUAL,
            expense_ratio=Decimal("0.30"),
            dividend_yield=Decimal("2.00"),
            annual_return_1y=Decimal("10.00"),
            volatility_1y=Decimal("15.00"),
            aum_billion=Decimal("500.00"),
            avg_daily_volume=5000,
            latest_price=Decimal("250.00"),
            previous_close=Decimal("248.00"),
            price_source=ETF.PriceSource.LIVE,
            summary="測試",
            overview_md="測試",
        )
        base = date(2026, 9, 1)
        for i in range(30):
            PriceRecord.objects.create(
                etf=etf,
                trade_date=base + timedelta(days=i),
                close_price=Decimal("100.00"),
                adj_close_price=Decimal("100.00"),
                volume=1000,
                is_demo=True,
            )
        # 2 live rows simulating sync_tw_etfs without update_etf_prices
        for i in range(2):
            PriceRecord.objects.create(
                etf=etf,
                trade_date=base + timedelta(days=40 + i),
                close_price=Decimal("250.00"),
                adj_close_price=Decimal("250.00"),
                volume=1000,
                is_demo=False,
            )

        res_demo = simulate_historical(
            [etf],
            invest_type="lump_sum",
            initial_amount=100_000,
            monthly_amount=0,
            years=1,
            reinvest_dividends=True,
        )
        s_demo = res_demo["summaries"][0]
        self.assertEqual(s_demo["record_source"], "demo")
        self.assertEqual(s_demo["ending_value"], 100_000)

        # Once 25 live rows exist, strictly uses live rows only
        for i in range(2, 25):
            PriceRecord.objects.create(
                etf=etf,
                trade_date=base + timedelta(days=40 + i),
                close_price=Decimal("250.00"),
                adj_close_price=Decimal("250.00"),
                volume=1000,
                is_demo=False,
            )
        res_live = simulate_historical(
            [etf],
            invest_type="lump_sum",
            initial_amount=100_000,
            monthly_amount=0,
            years=1,
            reinvest_dividends=True,
        )
        self.assertEqual(res_live["summaries"][0]["record_source"], "live")

    def test_historical_unavailable_ticker_handled_gracefully(self):
        short_etf = ETF.objects.create(
            ticker="00993",
            name="資料不足ETF",
            category=ETF.Category.THEME,
            exchange=ETF.Exchange.TWSE,
            issuer="測試投信",
            tracking_index="測試",
            dividend_frequency=ETF.DividendFrequency.NONE,
            expense_ratio=Decimal("0.45"),
            dividend_yield=Decimal("0.00"),
            annual_return_1y=Decimal("0.00"),
            volatility_1y=Decimal("15.00"),
            aum_billion=Decimal("50.00"),
            avg_daily_volume=200,
            latest_price=Decimal("15.00"),
            previous_close=Decimal("15.00"),
            price_source=ETF.PriceSource.LIVE,
            summary="測試",
            overview_md="測試",
        )
        PriceRecord.objects.create(
            etf=short_etf,
            trade_date=date(2026, 12, 15),
            close_price=Decimal("15.00"),
            adj_close_price=Decimal("15.00"),
            volume=200,
            is_demo=False,
        )

        res = run_simulation(
            {
                "tickers": ["0050", "00993"],
                "mode": "historical",
                "invest_type": "dca",
                "initial_amount": 0,
                "monthly_amount": 10_000,
                "years": 3,
                "reinvest_dividends": True,
            }
        )
        self.assertEqual([s["ticker"] for s in res["summaries"]], ["0050"])
        self.assertEqual(len(res["unavailable_tickers"]), 1)
        self.assertEqual(res["unavailable_tickers"][0]["ticker"], "00993")

    def test_api_simulate_validation_rejects_booleans_bad_json_and_oversized_body(self):
        # Review Focus #1: reject booleans as ints, bad JSON, GET, oversized body >32KB, invalid tickers
        self.assertEqual(self.client.get("/api/simulate/").status_code, 405)

        bad_payloads = [
            {
                "tickers": ["0050"],
                "mode": "future",
                "invest_type": "lump_sum",
                "initial_amount": True,
                "monthly_amount": 0,
                "years": 5,
            },
            {
                "tickers": ["0050"],
                "mode": "future",
                "invest_type": "dca",
                "initial_amount": 0,
                "monthly_amount": 5000,
                "years": True,
            },
            {
                "tickers": ["0050", "006208", "0056", "00878", "00919"],
                "mode": "future",
                "invest_type": "dca",
                "initial_amount": 0,
                "monthly_amount": 5000,
                "years": 5,
            },
            {
                "tickers": ["9999"],
                "mode": "future",
                "invest_type": "dca",
                "initial_amount": 0,
                "monthly_amount": 5000,
                "years": 5,
            },
        ]
        for payload in bad_payloads:
            with self.subTest(payload=payload):
                resp = self.client.post(
                    "/api/simulate/",
                    data=json.dumps(payload),
                    content_type="application/json",
                )
                self.assertEqual(resp.status_code, 400)

        bad_json_resp = self.client.post(
            "/api/simulate/",
            data="{broken json",
            content_type="application/json",
        )
        self.assertEqual(bad_json_resp.status_code, 400)

        oversized_resp = self.client.post(
            "/api/simulate/",
            data=" " * 40_000,
            content_type="application/json",
        )
        self.assertEqual(oversized_resp.status_code, 413)

        ok_resp = self.client.post(
            "/api/simulate/",
            data=json.dumps(
                {
                    "tickers": ["0050", "00878"],
                    "mode": "future",
                    "invest_type": "dca",
                    "initial_amount": 0,
                    "monthly_amount": 10_000,
                    "years": 5,
                    "reinvest_dividends": True,
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(ok_resp.status_code, 200)
        data = ok_resp.json()
        self.assertEqual(data["mode"], "future")
        self.assertEqual(len(data["summaries"]), 2)

    def test_negative_net_return_inflation_and_shock_are_independent(self):
        data = run_simulation({
            "tickers": ["0050", "00878"], "weights": {"0050": 70, "00878": 30},
            "years": 2, "invest_type": "lump_sum", "initial_amount": 100000,
            "annual_return_pct": -10, "inflation_pct": 5, "shock_pct": 30, "shock_year": 2,
        })
        for result in [*data["summaries"], data["combined_portfolio"]]:
            self.assertEqual(result["ending_value_base"], 81000)
            self.assertEqual(result["ending_value_stressed"], 56700)
            self.assertEqual(result["purchasing_power"], round(81000 / 1.05 ** 2))
            self.assertEqual(result["stressed_purchasing_power"], round(56700 / 1.05 ** 2))
        points = data["combined_portfolio"]["points"]
        self.assertEqual(points[23]["stressed_value"], points[23]["base_value"])
        self.assertEqual(points[24]["stressed_value"], 56700)

    def test_shock_excludes_new_deposits_and_cash_already_paid_out(self):
        payload = {
            "tickers": ["0050"], "monthly_amount": 1000, "years": 2,
            "annual_return_pct": 0, "shock_pct": 50, "shock_year": 1,
        }
        result = run_simulation(payload)["summaries"][0]
        self.assertEqual(result["ending_value_base"], 24000)
        self.assertEqual(result["ending_value_stressed"], 18000)
        cash = run_simulation({**payload, "years": 1, "reinvest_dividends": False})["summaries"][0]
        self.assertAlmostEqual(cash["ending_value_stressed"], 6000 + cash["cumulative_dividends"] / 2, delta=1)

    def test_invalid_projection_settings_rejected(self):
        for key, value in [
            ("annual_return_pct", -31), ("annual_return_pct", True),
            ("annual_return_pct", float("nan")), ("inflation_pct", 11),
            ("shock_pct", -5), ("shock_pct", 81), ("shock_year", 4),
        ]:
            with self.subTest(key=key, value=value), self.assertRaises(SimulationError):
                run_simulation({"tickers": ["0050"], "monthly_amount": 1000, "years": 3, key: value})

    def test_missing_history_does_not_change_allocations(self):
        PriceRecord.objects.filter(etf__ticker="0050").delete()
        result = run_simulation({
            "tickers": ["0050", "00878", "0056"], "mode": "historical",
            "weights": {"0050": 50, "00878": 25, "0056": 25},
            "monthly_amount": 1000, "years": 1,
        })
        self.assertIsNone(result["combined_portfolio"])
        self.assertEqual(len(result["summaries"]), 2)
