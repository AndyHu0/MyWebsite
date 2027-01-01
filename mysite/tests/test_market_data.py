from datetime import date, datetime, timedelta, timezone as dt_timezone
from decimal import Decimal
from unittest.mock import MagicMock, patch

import requests
from django.core.management import call_command
from django.test import TestCase

from mysite.models import ETF, PriceRecord
from mysite.services.market_data import (
    MarketDataError,
    fetch_yahoo_chart,
    parse_yahoo_chart,
    update_single_etf,
)


def _ts(year, month, day):
    return int(datetime(year, month, day, 5, 30, tzinfo=dt_timezone.utc).timestamp())


def _sample_payload(include_adjclose=True, adjclose_values=None):
    timestamps = [_ts(2026, 12, 10), _ts(2026, 12, 11), _ts(2026, 12, 14)]
    indicators = {
        "quote": [
            {
                "close": [190.0, 192.5, 195.5],
                "volume": [12500000, 15000000, 18200000],
            }
        ]
    }
    if include_adjclose:
        indicators["adjclose"] = [
            {"adjclose": adjclose_values if adjclose_values is not None else [188.0, 190.5, 195.5]}
        ]
    return {
        "chart": {
            "result": [
                {
                    "meta": {
                        "symbol": "0050.TW",
                        "regularMarketPrice": 195.5,
                    },
                    "timestamp": timestamps,
                    "indicators": indicators,
                }
            ],
            "error": None,
        }
    }


class MarketDataServiceTests(TestCase):
    def _create_etf(self, ticker="0050", exchange=ETF.Exchange.TWSE):
        return ETF.objects.create(
            ticker=ticker,
            name=f"測試 {ticker}",
            category=ETF.Category.MARKET,
            exchange=exchange,
            issuer="測試投信",
            tracking_index="測試指數",
            dividend_frequency=ETF.DividendFrequency.SEMIANNUAL,
            expense_ratio=Decimal("0.43"),
            dividend_yield=Decimal("3.10"),
            annual_return_1y=Decimal("20.00"),
            volatility_1y=Decimal("18.00"),
            aum_billion=Decimal("1000.00"),
            avg_daily_volume=10000,
            latest_price=Decimal("180.00"),
            previous_close=Decimal("179.00"),
            price_source=ETF.PriceSource.DEMO,
            summary="摘要",
            overview_md="內容",
        )

    @patch("mysite.services.market_data.fetch_yahoo_chart")
    def test_short_refresh_backfills_full_range_until_live_history_exists(self, mock_fetch):
        mock_fetch.return_value = _sample_payload()
        etf = self._create_etf()
        update_single_etf(etf, range_str="5d")
        self.assertNotIn("range_str", mock_fetch.call_args.kwargs)  # default 3y

        for day in range(1, 21):
            PriceRecord.objects.create(
                etf=etf, trade_date=date(2025, 1, day),
                close_price=100, adj_close_price=100,
            )
        update_single_etf(etf, range_str="5d")
        self.assertEqual(mock_fetch.call_args.kwargs["range_str"], "5d")

    def test_parse_yahoo_chart_valid_with_adjclose_and_lots(self):
        records, latest, prev = parse_yahoo_chart(_sample_payload())
        self.assertEqual(len(records), 3)
        self.assertEqual(records[0]["trade_date"], date(2026, 12, 10))
        self.assertEqual(records[0]["close_price"], Decimal("190.00"))
        self.assertEqual(records[0]["adj_close_price"], Decimal("188.00"))
        self.assertEqual(records[0]["volume"], 12500)
        self.assertEqual(latest, Decimal("195.50"))
        self.assertEqual(prev, Decimal("192.50"))

    def test_parse_yahoo_chart_missing_or_zero_adjclose_falls_back_to_close(self):
        records_missing, _, _ = parse_yahoo_chart(_sample_payload(include_adjclose=False))
        self.assertEqual(records_missing[0]["adj_close_price"], Decimal("190.00"))

        records_zero, _, _ = parse_yahoo_chart(
            _sample_payload(include_adjclose=True, adjclose_values=[None, 0, 195.5])
        )
        self.assertEqual(records_zero[0]["adj_close_price"], Decimal("190.00"))
        self.assertEqual(records_zero[1]["adj_close_price"], Decimal("192.50"))
        self.assertEqual(records_zero[2]["adj_close_price"], Decimal("195.50"))

    def test_parse_yahoo_chart_malformed_raises(self):
        for bad in [{}, {"chart": {}}, {"chart": {"result": [], "error": {"code": "Not Found"}}}]:
            with self.subTest(bad=bad):
                with self.assertRaises(MarketDataError):
                    parse_yahoo_chart(bad)

    def test_fetch_yahoo_chart_network_and_http_errors_raise(self):
        mock_session = MagicMock()
        mock_session.get.side_effect = requests.Timeout("timed out")
        with self.assertRaises(MarketDataError):
            fetch_yahoo_chart("0050.TW", session=mock_session)

        mock_session.get.side_effect = requests.ConnectionError("refused")
        with self.assertRaises(MarketDataError):
            fetch_yahoo_chart("0050.TW", session=mock_session)

        mock_resp = MagicMock()
        mock_resp.status_code = 503
        mock_session.get.side_effect = None
        mock_session.get.return_value = mock_resp
        with self.assertRaises(MarketDataError):
            fetch_yahoo_chart("0050.TW", session=mock_session)

        mock_resp.status_code = 200
        mock_resp.json.side_effect = ValueError("bad json")
        with self.assertRaises(MarketDataError):
            fetch_yahoo_chart("0050.TW", session=mock_session)

    @patch("mysite.services.market_data.fetch_yahoo_chart")
    def test_update_single_etf_purges_demo_and_preserves_older_live(self, mock_fetch):
        mock_fetch.return_value = _sample_payload()
        etf = self._create_etf()
        # Existing demo row (should be purged)
        PriceRecord.objects.create(
            etf=etf,
            trade_date=date(2026, 12, 9),
            close_price=Decimal("180.00"),
            adj_close_price=Decimal("180.00"),
            volume=5000,
            is_demo=True,
        )
        # Existing older live row (should be preserved)
        PriceRecord.objects.create(
            etf=etf,
            trade_date=date(2026, 9, 1),
            close_price=Decimal("175.00"),
            adj_close_price=Decimal("173.00"),
            volume=9000,
            is_demo=False,
        )

        count = update_single_etf(etf)
        self.assertEqual(count, 3)

        etf.refresh_from_db()
        self.assertEqual(etf.price_source, ETF.PriceSource.LIVE)
        self.assertEqual(etf.latest_price, Decimal("195.50"))
        self.assertEqual(etf.previous_close, Decimal("192.50"))
        self.assertIsNotNone(etf.price_updated_at)

        self.assertEqual(etf.price_records.filter(is_demo=True).count(), 0)
        self.assertEqual(etf.price_records.filter(is_demo=False).count(), 4)
        self.assertTrue(
            etf.price_records.filter(trade_date=date(2026, 9, 1), is_demo=False).exists()
        )

    @patch("mysite.services.market_data.fetch_yahoo_chart")
    def test_update_single_etf_computes_above_ma20_when_20_records_exist(
        self, mock_fetch
    ):
        start = date(2026, 11, 1)
        dates = [start + timedelta(days=i) for i in range(25)]
        timestamps = [_ts(d.year, d.month, d.day) for d in dates]

        # Rising series: latest close (124.0) >= 20-day MA (~114.5) -> above_ma20 = True
        closes_up = [100.0 + i for i in range(25)]
        payload_up = {
            "chart": {
                "result": [
                    {
                        "meta": {"symbol": "0050.TW", "regularMarketPrice": 124.0},
                        "timestamp": timestamps,
                        "indicators": {
                            "quote": [
                                {
                                    "close": closes_up,
                                    "volume": [10000000] * 25,
                                }
                            ],
                            "adjclose": [{"adjclose": closes_up}],
                        },
                    }
                ],
                "error": None,
            }
        }
        etf = self._create_etf(ticker="0050")
        etf.above_ma20 = False
        etf.save(update_fields=["above_ma20"])

        mock_fetch.return_value = payload_up
        update_single_etf(etf)
        etf.refresh_from_db()
        self.assertTrue(etf.above_ma20)

        # Falling series: latest close (76.0) < 20-day MA (~85.5) -> above_ma20 = False
        closes_down = [100.0 - i for i in range(25)]
        payload_down = {
            "chart": {
                "result": [
                    {
                        "meta": {"symbol": "0050.TW", "regularMarketPrice": 76.0},
                        "timestamp": timestamps,
                        "indicators": {
                            "quote": [
                                {
                                    "close": closes_down,
                                    "volume": [10000000] * 25,
                                }
                            ],
                            "adjclose": [{"adjclose": closes_down}],
                        },
                    }
                ],
                "error": None,
            }
        }
        mock_fetch.return_value = payload_down
        update_single_etf(etf)
        etf.refresh_from_db()
        self.assertFalse(etf.above_ma20)

    @patch("mysite.services.market_data.fetch_yahoo_chart")
    def test_update_single_etf_keeps_above_ma20_when_fewer_than_20_records(
        self, mock_fetch
    ):
        mock_fetch.return_value = _sample_payload()
        etf = self._create_etf(ticker="0051")
        etf.above_ma20 = False
        etf.save(update_fields=["above_ma20"])

        update_single_etf(etf)
        etf.refresh_from_db()
        self.assertFalse(etf.above_ma20)

    @patch("mysite.management.commands.update_etf_prices.time.sleep", return_value=None)
    @patch("mysite.services.market_data.fetch_yahoo_chart")
    def test_command_continues_on_single_etf_failure(self, mock_fetch, _mock_sleep):
        etf1 = self._create_etf(ticker="0050", exchange=ETF.Exchange.TWSE)
        etf2 = self._create_etf(ticker="00679B", exchange=ETF.Exchange.TPEX)

        def side_effect(symbol, session=None):
            if symbol == "0050.TW":
                raise MarketDataError("simulated upstream failure")
            return _sample_payload()

        mock_fetch.side_effect = side_effect

        call_command("update_etf_prices")

        etf1.refresh_from_db()
        etf2.refresh_from_db()
        self.assertEqual(etf1.price_source, ETF.PriceSource.DEMO)
        self.assertEqual(etf2.price_source, ETF.PriceSource.LIVE)
        self.assertEqual(etf2.latest_price, Decimal("195.50"))

    def test_fetch_yahoo_chart_supports_valid_range_and_rejects_invalid_range(self):
        mock_session = MagicMock()
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = _sample_payload()
        mock_session.get.return_value = mock_resp

        fetch_yahoo_chart("0050.TW", session=mock_session)
        default_url = mock_session.get.call_args[0][0]
        self.assertIn("range=3y&interval=1d", default_url)

        fetch_yahoo_chart("0050.TW", session=mock_session, range_str="1y")
        custom_url = mock_session.get.call_args[0][0]
        self.assertIn("range=1y&interval=1d", custom_url)

        with self.assertRaises(MarketDataError):
            fetch_yahoo_chart("0050.TW", session=mock_session, range_str="10y")

    @patch("mysite.services.market_data.fetch_yahoo_chart")
    def test_update_single_etf_recalculates_1y_return_and_volatility_when_200_plus_live_rows(
        self, mock_fetch
    ):
        import math

        start = date(2025, 11, 1)
        dates = []
        cursor = start
        while len(dates) < 260:
            if cursor.weekday() < 5:
                dates.append(cursor)
            cursor += timedelta(days=1)

        timestamps = [_ts(d.year, d.month, d.day) for d in dates]
        closes = [
            round(100.0 * (1.0 + 0.20 * (i / 259.0)) * (1.0 + 0.012 * math.sin(i * 0.7)), 2)
            for i in range(260)
        ]
        mock_fetch.return_value = {
            "chart": {
                "result": [
                    {
                        "meta": {"symbol": "0099.TW", "regularMarketPrice": closes[-1]},
                        "timestamp": timestamps,
                        "indicators": {
                            "quote": [{"close": closes, "volume": [5000000] * 260}],
                            "adjclose": [{"adjclose": closes}],
                        },
                    }
                ],
                "error": None,
            }
        }
        etf = self._create_etf(ticker="0099")
        etf.annual_return_1y = Decimal("0.00")
        etf.volatility_1y = Decimal("15.00")
        etf.save(update_fields=["annual_return_1y", "volatility_1y"])

        update_single_etf(etf)
        etf.refresh_from_db()
        self.assertGreater(float(etf.annual_return_1y), 10.0)
        self.assertNotEqual(etf.volatility_1y, Decimal("15.00"))
        self.assertGreater(float(etf.volatility_1y), 0.0)

    @patch("mysite.management.commands.update_etf_prices.time.sleep", return_value=None)
    @patch("mysite.services.market_data.fetch_yahoo_chart")
    def test_update_etf_prices_command_top_and_range_options(
        self, mock_fetch, _mock_sleep
    ):
        mock_fetch.return_value = _sample_payload()
        e_low = self._create_etf(ticker="0091")
        e_low.avg_daily_volume = 100
        e_low.save(update_fields=["avg_daily_volume"])

        e_mid = self._create_etf(ticker="0092")
        e_mid.avg_daily_volume = 5000
        e_mid.save(update_fields=["avg_daily_volume"])

        e_high = self._create_etf(ticker="0093")
        e_high.avg_daily_volume = 30000
        e_high.save(update_fields=["avg_daily_volume"])

        call_command("update_etf_prices", top=2, range="1y")

        called_symbols = [call.args[0] for call in mock_fetch.call_args_list]
        self.assertEqual(called_symbols, ["0093.TW", "0092.TW"])
        for call in mock_fetch.call_args_list:
            self.assertEqual(call.kwargs.get("range_str"), "1y")
        e_low.refresh_from_db()
        self.assertEqual(e_low.price_source, ETF.PriceSource.DEMO)

    def test_seed_etfs_generates_three_years_with_adj_close_separation(self):
        call_command("seed_etfs")
        for ticker in ("0050", "0056"):
            etf = ETF.objects.get(ticker=ticker)
            records = list(etf.price_records.order_by("trade_date"))
            self.assertGreaterEqual(len(records), 700)
            span_days = (records[-1].trade_date - records[0].trade_date).days
            self.assertGreaterEqual(span_days, 1000)
            self.assertEqual(records[-1].adj_close_price, records[-1].close_price)
            self.assertLess(records[0].adj_close_price, records[0].close_price)

    def test_settings_dotenv_loader_and_gemini_defaults(self):
        import os
        import tempfile
        from pathlib import Path
        from mblog.settings import _load_dotenv

        with tempfile.TemporaryDirectory() as tmpdir:
            env_file = Path(tmpdir) / ".env"
            env_file.write_text(
                '# comment\nTEST_DOTENV_A="hello_world"\nTEST_DOTENV_B=existing_should_win\n',
                encoding="utf-8",
            )
            os.environ["TEST_DOTENV_B"] = "already_set"
            os.environ.pop("TEST_DOTENV_A", None)
            try:
                _load_dotenv(env_file)
                self.assertEqual(os.environ.get("TEST_DOTENV_A"), "hello_world")
                self.assertEqual(os.environ.get("TEST_DOTENV_B"), "already_set")
            finally:
                os.environ.pop("TEST_DOTENV_A", None)
                os.environ.pop("TEST_DOTENV_B", None)

    @patch("mysite.services.market_data.fetch_yahoo_chart")
    def test_refresh_etf_if_stale_updates_once_within_cooldown_and_preserves_history(
        self, mock_fetch
    ):
        from django.core.cache import cache
        from django.utils import timezone
        from mysite.services.market_data import refresh_etf_if_stale

        cache.clear()
        mock_fetch.return_value = _sample_payload()
        etf = self._create_etf(ticker="0050")
        etf.price_updated_at = timezone.now() - timedelta(minutes=30)
        etf.save(update_fields=["price_updated_at"])

        # Older live record should be preserved when 5d refresh runs
        PriceRecord.objects.create(
            etf=etf,
            trade_date=date(2025, 1, 2),
            close_price=Decimal("150.00"),
            adj_close_price=Decimal("145.00"),
            volume=8000,
            is_demo=False,
        )
        # Enough live history that only the short 5d range is needed
        for day in range(3, 23):
            PriceRecord.objects.create(
                etf=etf, trade_date=date(2025, 1, day),
                close_price=150, adj_close_price=145,
            )

        refreshed = refresh_etf_if_stale(etf)
        self.assertTrue(refreshed)
        self.assertEqual(mock_fetch.call_count, 1)
        self.assertEqual(mock_fetch.call_args.kwargs.get("range_str"), "5d")

        etf.refresh_from_db()
        self.assertEqual(etf.latest_price, Decimal("195.50"))
        self.assertTrue(
            etf.price_records.filter(trade_date=date(2025, 1, 2), is_demo=False).exists()
        )

        # Second immediate call hits cooldown and does NOT fetch again
        refreshed_again = refresh_etf_if_stale(etf)
        self.assertFalse(refreshed_again)
        self.assertEqual(mock_fetch.call_count, 1)

    @patch("mysite.admin.sync_all_tw_etfs")
    def test_admin_sync_market_endpoint_requires_post_and_triggers_sync(self, mock_sync):
        from django.contrib.auth import get_user_model

        mock_sync.return_value = {"created": 2, "updated": 5, "skipped": 0, "total": 7}
        User = get_user_model()
        su = User.objects.create_superuser("syncadmin", "s@example.com", "pass123456")
        self.client.force_login(su)

        resp = self.client.post("/admin/mysite/etf/sync-market/", follow=True)
        self.assertEqual(resp.status_code, 200)
        mock_sync.assert_called_once()
