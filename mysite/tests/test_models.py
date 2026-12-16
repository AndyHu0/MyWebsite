from datetime import date
from decimal import Decimal

from django.core.management import call_command
from django.db import IntegrityError
from django.test import TestCase
from django.utils import timezone

from mysite.models import ETF, PriceRecord


class ETFModelTests(TestCase):
    def _create_etf(self, **overrides):
        defaults = {
            "ticker": "0050",
            "name": "元大台灣50",
            "category": ETF.Category.MARKET,
            "exchange": ETF.Exchange.TWSE,
            "issuer": "元大投信",
            "tracking_index": "臺灣50指數",
            "dividend_frequency": ETF.DividendFrequency.SEMIANNUAL,
            "expense_ratio": Decimal("0.43"),
            "dividend_yield": Decimal("3.20"),
            "annual_return_1y": Decimal("28.50"),
            "volatility_1y": Decimal("18.40"),
            "aum_billion": Decimal("4200.00"),
            "avg_daily_volume": 15000,
            "latest_price": Decimal("195.50"),
            "previous_close": Decimal("193.10"),
            "summary": "追蹤台灣市值前50大上市公司",
            "overview_md": "## 簡介\n\n台灣最具代表性的市值型 ETF。",
        }
        defaults.update(overrides)
        return ETF.objects.create(**defaults)

    def test_yahoo_symbol_twse_and_tpex(self):
        etf_twse = self._create_etf(ticker="0050", exchange=ETF.Exchange.TWSE)
        etf_tpex = self._create_etf(
            ticker="00679B",
            name="元大美債20年",
            category=ETF.Category.BOND,
            exchange=ETF.Exchange.TPEX,
        )
        self.assertEqual(etf_twse.yahoo_symbol, "0050.TW")
        self.assertEqual(etf_tpex.yahoo_symbol, "00679B.TWO")

    def test_price_change_and_pct(self):
        etf = self._create_etf(
            latest_price=Decimal("200.00"),
            previous_close=Decimal("195.00"),
        )
        self.assertEqual(etf.price_change, Decimal("5.00"))
        self.assertAlmostEqual(float(etf.price_change_pct), 2.56, places=2)

    def test_price_change_none_when_missing_or_zero(self):
        etf_missing = self._create_etf(
            ticker="0051",
            latest_price=Decimal("100.00"),
            previous_close=None,
        )
        self.assertIsNone(etf_missing.price_change)
        self.assertIsNone(etf_missing.price_change_pct)

        etf_zero = self._create_etf(
            ticker="0052",
            latest_price=Decimal("100.00"),
            previous_close=Decimal("0.00"),
        )
        self.assertEqual(etf_zero.price_change, Decimal("100.00"))
        self.assertIsNone(etf_zero.price_change_pct)

    def test_new_evaluation_fields_defaults_and_display(self):
        etf = self._create_etf(ticker="0053")
        self.assertEqual(etf.institutional_net_buy_5d, 0)
        self.assertTrue(etf.above_ma20)
        self.assertEqual(etf.macro_outlook, ETF.MacroOutlook.NEUTRAL)
        self.assertEqual(etf.get_macro_outlook_display(), "中性")
        self.assertEqual(etf.macro_summary, "")

        etf_fav = self._create_etf(
            ticker="0054",
            institutional_net_buy_5d=-2500,
            above_ma20=False,
            macro_outlook=ETF.MacroOutlook.HEADWIND,
            macro_summary="利率上行造成短線逆風",
        )
        self.assertEqual(etf_fav.institutional_net_buy_5d, -2500)
        self.assertFalse(etf_fav.above_ma20)
        self.assertEqual(etf_fav.get_macro_outlook_display(), "逆風")
        self.assertEqual(etf_fav.macro_summary, "利率上行造成短線逆風")

    def test_price_record_unique_constraint(self):
        etf = self._create_etf()
        PriceRecord.objects.create(
            etf=etf,
            trade_date=date(2026, 12, 1),
            close_price=Decimal("195.50"),
            adj_close_price=Decimal("195.50"),
            volume=12000,
            is_demo=True,
        )
        with self.assertRaises(IntegrityError):
            PriceRecord.objects.create(
                etf=etf,
                trade_date=date(2026, 12, 1),
                close_price=Decimal("196.00"),
                adj_close_price=Decimal("196.00"),
                volume=13000,
                is_demo=True,
            )


class SeedETFsCommandTests(TestCase):
    EXPECTED_TICKERS = {
        "0050",
        "006208",
        "0056",
        "00878",
        "00919",
        "00713",
        "00679B",
        "00881",
    }

    def test_seed_etfs_creates_all_8_with_demo_records(self):
        call_command("seed_etfs")
        tickers = set(ETF.objects.values_list("ticker", flat=True))
        self.assertEqual(tickers, self.EXPECTED_TICKERS)
        for etf in ETF.objects.all():
            self.assertEqual(etf.price_source, ETF.PriceSource.DEMO)
            records = etf.price_records.filter(is_demo=True)
            self.assertGreaterEqual(records.count(), 55)
            self.assertIsNotNone(etf.latest_price)
            self.assertIsNotNone(etf.previous_close)
            self.assertIn(
                etf.macro_outlook,
                {
                    ETF.MacroOutlook.FAVORABLE,
                    ETF.MacroOutlook.NEUTRAL,
                    ETF.MacroOutlook.HEADWIND,
                },
            )
            self.assertTrue(etf.macro_summary.strip())

        outlooks = set(ETF.objects.values_list("macro_outlook", flat=True))
        self.assertEqual(
            outlooks,
            {
                ETF.MacroOutlook.FAVORABLE,
                ETF.MacroOutlook.NEUTRAL,
                ETF.MacroOutlook.HEADWIND,
            },
        )
        above_flags = set(ETF.objects.values_list("above_ma20", flat=True))
        self.assertEqual(above_flags, {True, False})
        net_buys = list(ETF.objects.values_list("institutional_net_buy_5d", flat=True))
        self.assertTrue(any(v > 0 for v in net_buys))
        self.assertTrue(any(v < 0 for v in net_buys))

    def test_seed_etfs_updates_new_fields_on_existing_demo_etf(self):
        call_command("seed_etfs")
        etf_0050 = ETF.objects.get(ticker="0050")
        etf_0050.institutional_net_buy_5d = 0
        etf_0050.above_ma20 = False
        etf_0050.macro_outlook = ETF.MacroOutlook.NEUTRAL
        etf_0050.macro_summary = ""
        etf_0050.save()

        call_command("seed_etfs")
        etf_0050.refresh_from_db()
        self.assertGreater(etf_0050.institutional_net_buy_5d, 0)
        self.assertTrue(etf_0050.above_ma20)
        self.assertEqual(etf_0050.macro_outlook, ETF.MacroOutlook.FAVORABLE)
        self.assertTrue(etf_0050.macro_summary.strip())

    def test_seed_etfs_idempotent_and_protects_live_etf(self):
        call_command("seed_etfs")
        etf_0050 = ETF.objects.get(ticker="0050")
        etf_0050.price_records.all().delete()
        live_date = date(2026, 12, 15)
        PriceRecord.objects.create(
            etf=etf_0050,
            trade_date=live_date,
            close_price=Decimal("210.50"),
            adj_close_price=Decimal("210.50"),
            volume=22000,
            is_demo=False,
        )
        etf_0050.latest_price = Decimal("210.50")
        etf_0050.previous_close = Decimal("209.00")
        etf_0050.price_updated_at = timezone.now()
        etf_0050.price_source = ETF.PriceSource.LIVE
        etf_0050.save()

        # Re-run seed_etfs
        call_command("seed_etfs")

        etf_0050.refresh_from_db()
        self.assertEqual(etf_0050.price_source, ETF.PriceSource.LIVE)
        self.assertEqual(etf_0050.latest_price, Decimal("210.50"))
        self.assertEqual(etf_0050.price_records.filter(is_demo=True).count(), 0)
        self.assertEqual(etf_0050.price_records.filter(is_demo=False).count(), 1)
        self.assertEqual(ETF.objects.count(), 8)
