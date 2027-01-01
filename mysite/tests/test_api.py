from datetime import date, timedelta
from decimal import Decimal
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase

from mysite.models import ETF, PriceRecord


class ETFAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_etfs")

    def test_etf_list_returns_200_json_and_rejects_post(self):
        resp = self.client.get("/api/etfs/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("application/json", resp["Content-Type"])
        data = resp.json()
        self.assertIn("etfs", data)
        self.assertIn("criteria", data)
        self.assertIn("last_updated_at", data)
        self.assertEqual(len(data["etfs"]), 8)

        first = data["etfs"][0]
        self.assertIsInstance(first["expense_ratio"], float)
        self.assertIsInstance(first["dividend_yield"], float)
        self.assertIsInstance(first["aum_billion"], float)
        self.assertIsInstance(first["avg_daily_volume"], int)
        self.assertIsInstance(first["institutional_net_buy_5d"], int)
        self.assertIsInstance(first["above_ma20"], bool)
        self.assertIn(first["macro_outlook"], {"favorable", "neutral", "headwind"})
        self.assertIn(first["macro_outlook_label"], {"順風", "中性", "逆風"})
        self.assertIsInstance(first["macro_summary"], str)
        self.assertEqual(
            set(first["evaluation"].keys()),
            {"fundamental", "chips", "technical", "macro"},
        )
        self.assertEqual(
            set(data["criteria"].keys()),
            {"fundamental", "chips", "technical", "macro"},
        )
        for forbidden in ("total_score", "score", "rank"):
            self.assertNotIn(forbidden, first)
            self.assertNotIn(forbidden, first["evaluation"])

        # Reject non-GET
        post_resp = self.client.post("/api/etfs/")
        self.assertEqual(post_resp.status_code, 405)

    def test_optional_trends_use_last_twenty_closes_in_order(self):
        self.assertNotIn("recent_closes", self.client.get("/api/etfs/").json()["etfs"][0])
        with self.assertNumQueries(3):
            items = self.client.get("/api/etfs/?include=trend").json()["etfs"]
        self.assertTrue(all(len(item["recent_closes"]) == 20 for item in items))
        prices = PriceRecord.objects.filter(etf__ticker=items[0]["ticker"], is_demo=True)
        expected = [
            {"date": row.trade_date.isoformat(), "close": float(row.close_price)}
            for row in prices.order_by("-trade_date")[:20]
        ]
        self.assertEqual(items[0]["recent_closes"], expected[::-1])

    def test_live_sparkline_never_falls_back_to_demo(self):
        etf = ETF.objects.get(ticker="0050")
        etf.price_source = ETF.PriceSource.LIVE
        etf.save(update_fields=["price_source"])
        PriceRecord.objects.create(
            etf=etf, trade_date=date(2099, 1, 1), close_price=130,
            adj_close_price=150, is_demo=False,
        )
        result = self.client.get("/api/etfs/?include=trend&q=0050").json()["etfs"]
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["recent_closes"], [{"date": "2099-01-01", "close": 130}])
        comparison = self.client.get("/api/etfs/compare/?tickers=0050,00878").json()
        self.assertTrue(comparison["normalized_series"][0]["is_demo"])

    def test_etf_list_optional_filters(self):
        resp = self.client.get("/api/etfs/?category=bond")
        self.assertEqual(resp.status_code, 200)
        tickers = [e["ticker"] for e in resp.json()["etfs"]]
        self.assertEqual(tickers, ["00679B"])

        resp_q = self.client.get("/api/etfs/?q=0050")
        self.assertEqual(resp_q.status_code, 200)
        tickers_q = [e["ticker"] for e in resp_q.json()["etfs"]]
        self.assertEqual(tickers_q, ["0050"])

    def test_etf_detail_returns_200_sanitized_html_and_404(self):
        etf = ETF.objects.get(ticker="0050")
        etf.overview_md = (
            "## 安全測試\n\n"
            "<script>alert('xss')</script>"
            '<img src="https://example.com/a.png" onerror="alert(1)" />'
            '[bad](javascript:alert(2))'
        )
        etf.save(update_fields=["overview_md"])

        resp = self.client.get("/api/etfs/0050/")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["etf"]["ticker"], "0050")
        self.assertEqual(
            set(data["etf"]["evaluation"].keys()),
            {"fundamental", "chips", "technical", "macro"},
        )
        self.assertIn("institutional_net_buy_5d", data["etf"])
        self.assertIn("above_ma20", data["etf"])
        self.assertIn("macro_outlook", data["etf"])
        self.assertIn("macro_outlook_label", data["etf"])
        self.assertIn("macro_summary", data["etf"])
        self.assertIn("overview_html", data)
        self.assertIn("price_history", data)
        self.assertIn("criteria", data)
        self.assertGreaterEqual(len(data["price_history"]), 55)

        html = data["overview_html"]
        self.assertNotIn("<script", html.lower())
        self.assertNotIn("onerror", html.lower())
        self.assertNotIn("javascript:", html.lower())

        # Case-insensitive lookup
        resp_lower = self.client.get("/api/etfs/00679b/")
        self.assertEqual(resp_lower.status_code, 200)
        self.assertEqual(resp_lower.json()["etf"]["ticker"], "00679B")

        # Nonexistent ticker -> 404 JSON
        resp_404 = self.client.get("/api/etfs/9999/")
        self.assertEqual(resp_404.status_code, 404)
        self.assertIn("application/json", resp_404["Content-Type"])
        self.assertIn("error", resp_404.json())

    def test_compare_valid_adj_close_normalization_and_highlights(self):
        # Set explicit adj_close_price on 0050 & 00878 for exact verification
        e1 = ETF.objects.get(ticker="0050")
        e2 = ETF.objects.get(ticker="00878")
        PriceRecord.objects.filter(etf__in=[e1, e2]).delete()
        d1, d2 = date(2026, 12, 10), date(2026, 12, 11)
        PriceRecord.objects.create(
            etf=e1,
            trade_date=d1,
            close_price=Decimal("200.00"),
            adj_close_price=Decimal("100.00"),
            volume=10000,
        )
        PriceRecord.objects.create(
            etf=e1,
            trade_date=d2,
            close_price=Decimal("200.00"),
            adj_close_price=Decimal("110.00"),
            volume=10000,
        )
        PriceRecord.objects.create(
            etf=e2,
            trade_date=d1,
            close_price=Decimal("20.00"),
            adj_close_price=Decimal("0.00"),  # fallback to close_price=20
            volume=20000,
        )
        PriceRecord.objects.create(
            etf=e2,
            trade_date=d2,
            close_price=Decimal("21.00"),
            adj_close_price=Decimal("21.00"),
            volume=20000,
        )

        resp = self.client.get("/api/etfs/compare/?tickers=0050,00878")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual([e["ticker"] for e in data["etfs"]], ["0050", "00878"])
        self.assertEqual(data["common_dates"], ["2026-12-10", "2026-12-11"])

        series = {s["ticker"]: s["points"] for s in data["normalized_series"]}
        self.assertEqual(series["0050"][0]["pct"], 0.0)
        self.assertEqual(series["0050"][1]["pct"], 10.0)
        self.assertEqual(series["00878"][0]["pct"], 0.0)
        self.assertEqual(series["00878"][1]["pct"], 5.0)

        highlights = data["highlights"]
        self.assertEqual(highlights["lowest_expense"], ["00878"])
        self.assertEqual(highlights["highest_yield"], ["00878"])
        self.assertEqual(highlights["highest_return"], ["0050"])
        self.assertEqual(highlights["lowest_volatility"], ["00878"])
        self.assertEqual(highlights["largest_aum"], ["0050"])
        self.assertEqual(highlights["highest_volume"], ["00878"])

    def test_compare_validation_edge_cases(self):
        # Case-insensitive works
        resp_ci = self.client.get("/api/etfs/compare/?tickers=00679b,0050")
        self.assertEqual(resp_ci.status_code, 200)
        self.assertEqual([e["ticker"] for e in resp_ci.json()["etfs"]], ["00679B", "0050"])

        # Duplicate -> fewer than 2 unique -> 400
        self.assertEqual(
            self.client.get("/api/etfs/compare/?tickers=0050,0050").status_code, 400
        )
        # Missing param or 1 ticker -> 400
        self.assertEqual(self.client.get("/api/etfs/compare/").status_code, 400)
        self.assertEqual(
            self.client.get("/api/etfs/compare/?tickers=0050").status_code, 400
        )
        # More than 4 tickers -> 400
        self.assertEqual(
            self.client.get(
                "/api/etfs/compare/?tickers=0050,006208,0056,00878,00919"
            ).status_code,
            400,
        )
        # Nonexistent ticker -> 400
        self.assertEqual(
            self.client.get("/api/etfs/compare/?tickers=0050,XXXX").status_code, 400
        )

    def test_unknown_api_endpoint_returns_404_json(self):
        resp = self.client.get("/api/unknown/endpoint/")
        self.assertEqual(resp.status_code, 404)
        self.assertIn("application/json", resp["Content-Type"])
        self.assertIn("error", resp.json())

    def test_demo_history_stays_until_enough_live_rows_accumulate(self):
        call_command("seed_etfs", verbosity=0)
        etf = ETF.objects.get(ticker="0050")
        etf.price_records.order_by("-trade_date").first().delete()
        latest = etf.price_records.order_by("-trade_date").first().trade_date
        for offset in (1, 2):
            PriceRecord.objects.create(
                etf=etf, trade_date=latest + timedelta(days=offset),
                close_price=150, adj_close_price=150,
            )
        with patch("mysite.views.refresh_etf_if_stale", return_value=False):
            detail = self.client.get("/api/etfs/0050/").json()
        self.assertGreater(len(detail["price_history"]), 700)
        self.assertTrue(detail["history_is_demo"])

    def test_detail_and_compare_do_not_mix_demo_and_single_live_sync_row(self):
        # Re-graded Important (Minor #2): seed_etfs (756 demo rows) + sync_tw_etfs (1 live row) must not stitch a cliff
        etf = ETF.objects.get(ticker="0050")
        PriceRecord.objects.create(
            etf=etf,
            trade_date=date(2027, 1, 5),
            close_price=Decimal("450.00"),
            adj_close_price=Decimal("450.00"),
            volume=15000,
            is_demo=False,
        )
        resp = self.client.get("/api/etfs/0050/")
        self.assertEqual(resp.status_code, 200)
        closes = [pt["close"] for pt in resp.json()["price_history"]]
        self.assertNotIn(450.0, closes)
        self.assertGreaterEqual(len(closes), 700)

    def test_hidden_etf_excluded_from_all_public_apis_and_ai_candidates(self):
        import json
        from django.contrib.auth import get_user_model
        from mysite.services.ai_advisor import select_candidate_etfs

        etf_0056 = ETF.objects.get(ticker="0056")
        etf_0056.is_visible = False
        etf_0056.save(update_fields=["is_visible"])

        # 1. Excluded from /api/etfs/
        list_tickers = [e["ticker"] for e in self.client.get("/api/etfs/").json()["etfs"]]
        self.assertNotIn("0056", list_tickers)
        self.assertEqual(len(list_tickers), 7)

        # 2. Detail returns 404
        self.assertEqual(self.client.get("/api/etfs/0056/").status_code, 404)

        # 3. Compare returns 400
        self.assertEqual(
            self.client.get("/api/etfs/compare/?tickers=0050,0056").status_code, 400
        )

        # 4. Simulator returns 400
        sim_resp = self.client.post(
            "/api/simulate/",
            data=json.dumps(
                {
                    "tickers": ["0056"],
                    "mode": "future",
                    "invest_type": "dca",
                    "initial_amount": 0,
                    "monthly_amount": 5000,
                    "years": 5,
                    "reinvest_dividends": True,
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(sim_resp.status_code, 400)

        # 5. Excluded from AI candidate pool
        candidate_tickers = {e.ticker for e in select_candidate_etfs()}
        self.assertNotIn("0056", candidate_tickers)

        # 6. Admin bulk action restores visibility
        User = get_user_model()
        su = User.objects.create_superuser("visadmin", "v@example.com", "pass123456")
        self.client.force_login(su)
        resp_action = self.client.post(
            "/admin/mysite/etf/",
            {
                "action": "make_visible",
                "_selected_action": [str(etf_0056.pk)],
            },
            follow=True,
        )
        self.assertEqual(resp_action.status_code, 200)
        etf_0056.refresh_from_db()
        self.assertTrue(etf_0056.is_visible)
        self.assertEqual(self.client.get("/api/etfs/0056/").status_code, 200)
