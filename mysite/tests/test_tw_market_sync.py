from datetime import date
from decimal import Decimal
from io import StringIO
from unittest.mock import MagicMock, patch

import requests
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from mysite.models import ETF, PriceRecord
from mysite.services.tw_market_sync import (
    SyncError,
    TPEX_DAILY_CLOSE_URL,
    TWSE_STOCK_DAY_ALL_URL,
    fetch_tpex_etfs,
    fetch_twse_etfs,
    infer_category,
    infer_issuer,
    parse_decimal,
    parse_roc_date,
    sync_all_tw_etfs,
)


def _sample_twse_payload():
    return [
        {
            "Date": "1151215",
            "Code": "2330",
            "Name": "台積電",
            "TradeVolume": "35000000",
            "ClosingPrice": "1080.00",
            "Change": "+15.00",
        },
        {
            "Date": "1151215",
            "Code": "0050",
            "Name": "元大台灣50",
            "TradeVolume": "24567890",
            "ClosingPrice": "201.50",
            "Change": "+2.50",
        },
        {
            "Date": "1151215",
            "Code": "00631L",
            "Name": "元大台灣50正2",
            "TradeVolume": "8123456",
            "ClosingPrice": "248.10",
            "Change": "X0.00",
        },
        {
            "Date": "1151215",
            "Code": "00999",
            "Name": "測試停牌ETF",
            "TradeVolume": "0",
            "ClosingPrice": "--",
            "Change": "---",
        },
    ]


def _sample_tpex_payload():
    return [
        {
            "Date": "1151216",
            "SecuritiesCompanyCode": "3293",
            "CompanyName": "鈊象",
            "Close": "920.00",
            "Change": "-5.00",
            "TradingShares": "1500000",
        },
        {
            "Date": "1151216",
            "SecuritiesCompanyCode": "00679B",
            "CompanyName": "元大美債20年",
            "Close": "29.64",
            "Change": "-0.3600",
            "TradingShares": "56789100",
        },
        {
            "Date": "1151216",
            "SecuritiesCompanyCode": "00937B",
            "CompanyName": "群益ESG投等債20+",
            "Close": "16.12",
            "Change": "+0.31",
            "TradingShares": "42000000",
        },
    ]


class TwMarketSyncHelpersTests(TestCase):
    def test_parse_roc_date(self):
        self.assertEqual(parse_roc_date("1151215"), date(2026, 12, 15))
        self.assertEqual(parse_roc_date("1151216"), date(2026, 12, 16))
        self.assertEqual(parse_roc_date("115/12/16"), date(2026, 12, 16))
        self.assertEqual(parse_roc_date("115-01-05"), date(2026, 1, 5))
        self.assertEqual(parse_roc_date("991231"), date(2010, 12, 31))
        self.assertIsNone(parse_roc_date(""))
        self.assertIsNone(parse_roc_date("invalid"))
        self.assertIsNone(parse_roc_date("1151332"))
        self.assertIsNone(parse_roc_date(None))  # type: ignore[arg-type]

    def test_parse_decimal(self):
        self.assertEqual(parse_decimal("X0.00"), Decimal("0.00"))
        self.assertEqual(parse_decimal("+0.31"), Decimal("0.31"))
        self.assertEqual(parse_decimal("-0.3600"), Decimal("-0.36"))
        self.assertEqual(parse_decimal("1,234.56"), Decimal("1234.56"))
        self.assertEqual(parse_decimal(" 201.5 "), Decimal("201.50"))
        self.assertIsNone(parse_decimal("--"))
        self.assertIsNone(parse_decimal("---"))
        self.assertIsNone(parse_decimal(""))
        self.assertIsNone(parse_decimal(None))
        self.assertIsNone(parse_decimal("N/A"))

    def test_infer_category(self):
        self.assertEqual(infer_category("00679B", "元大美債20年"), ETF.Category.BOND)
        self.assertEqual(infer_category("00937B", "群益ESG投等債20+"), ETF.Category.BOND)
        self.assertEqual(infer_category("00878", "國泰永續高股息"), ETF.Category.DIVIDEND)
        self.assertEqual(infer_category("00919", "群益台灣精選高息"), ETF.Category.DIVIDEND)
        self.assertEqual(infer_category("0050", "元大台灣50"), ETF.Category.MARKET)
        self.assertEqual(infer_category("006208", "富邦台50"), ETF.Category.MARKET)
        self.assertEqual(infer_category("00922", "國泰台灣領袖50"), ETF.Category.MARKET)
        self.assertEqual(infer_category("00891", "中信關鍵半導體"), ETF.Category.THEME)

    def test_infer_issuer(self):
        self.assertEqual(infer_issuer("元大台灣50"), "元大投信")
        self.assertEqual(infer_issuer("國泰永續高股息"), "國泰投信")
        self.assertEqual(infer_issuer("富邦台50"), "富邦投信")
        self.assertEqual(infer_issuer("群益台灣精選高息"), "群益投信")
        self.assertEqual(infer_issuer("中信關鍵半導體"), "中國信託投信")
        self.assertEqual(infer_issuer("第一金工業30"), "第一金投信")
        self.assertEqual(infer_issuer("保德信市值動能50"), "保德信投信")
        self.assertEqual(infer_issuer("期元大S&P石油"), "元大投信")
        self.assertEqual(infer_issuer("主動野村臺灣優選"), "野村投信")
        self.assertEqual(infer_issuer("未知發行商ETF"), "台灣投信")


class TwMarketSyncServiceTests(TestCase):
    def _create_curated_0050(self):
        return ETF.objects.create(
            ticker="0050",
            name="元大台灣50",
            category=ETF.Category.MARKET,
            exchange=ETF.Exchange.TWSE,
            issuer="元大投信",
            tracking_index="臺灣50指數",
            dividend_frequency=ETF.DividendFrequency.SEMIANNUAL,
            expense_ratio=Decimal("0.43"),
            dividend_yield=Decimal("3.10"),
            annual_return_1y=Decimal("28.50"),
            volatility_1y=Decimal("18.60"),
            aum_billion=Decimal("4350.00"),
            avg_daily_volume=14800,
            institutional_net_buy_5d=12450,
            above_ma20=True,
            macro_outlook=ETF.MacroOutlook.FAVORABLE,
            macro_summary="人工撰寫總經短評",
            latest_price=Decimal("195.50"),
            previous_close=Decimal("194.00"),
            price_source=ETF.PriceSource.DEMO,
            summary="人工撰寫摘要",
            overview_md="## 人工撰寫完整介紹",
            analyst_note="人工分析師短評",
        )

    def _build_mock_session(self):
        mock_session = MagicMock()

        def get_side_effect(url, **kwargs):
            resp = MagicMock()
            resp.status_code = 200
            if url == TWSE_STOCK_DAY_ALL_URL:
                resp.json.return_value = _sample_twse_payload()
            elif url == TPEX_DAILY_CLOSE_URL:
                resp.json.return_value = _sample_tpex_payload()
            else:
                raise AssertionError(f"Unexpected URL: {url}")
            return resp

        mock_session.get.side_effect = get_side_effect
        return mock_session

    def test_sync_all_tw_etfs_creates_new_and_preserves_curated(self):
        curated = self._create_curated_0050()
        mock_session = self._build_mock_session()

        result = sync_all_tw_etfs(session=mock_session)

        # 0050 updated; 00631L, 00679B, 00937B created; 00999 skipped; 2330 & 3293 filtered out
        self.assertEqual(
            result,
            {"created": 3, "updated": 1, "skipped": 1, "total": 5},
        )
        self.assertFalse(ETF.objects.filter(ticker="2330").exists())
        self.assertFalse(ETF.objects.filter(ticker="3293").exists())
        self.assertFalse(ETF.objects.filter(ticker="00999").exists())

        # Existing curated 0050 preserves curated metadata while updating live price fields
        curated.refresh_from_db()
        self.assertEqual(curated.latest_price, Decimal("201.50"))
        self.assertEqual(curated.previous_close, Decimal("199.00"))
        self.assertEqual(curated.avg_daily_volume, 24567)
        self.assertEqual(curated.price_source, ETF.PriceSource.LIVE)
        self.assertIsNotNone(curated.price_updated_at)
        self.assertEqual(curated.expense_ratio, Decimal("0.43"))
        self.assertEqual(curated.dividend_yield, Decimal("3.10"))
        self.assertEqual(curated.annual_return_1y, Decimal("28.50"))
        self.assertEqual(curated.volatility_1y, Decimal("18.60"))
        self.assertEqual(curated.aum_billion, Decimal("4350.00"))
        self.assertEqual(curated.institutional_net_buy_5d, 12450)
        self.assertEqual(curated.macro_outlook, ETF.MacroOutlook.FAVORABLE)
        self.assertEqual(curated.macro_summary, "人工撰寫總經短評")
        self.assertEqual(curated.overview_md, "## 人工撰寫完整介紹")
        self.assertEqual(curated.analyst_note, "人工分析師短評")

        # Newly created leveraged ETF (00631L) with X0.00 change
        etf_00631l = ETF.objects.get(ticker="00631L")
        self.assertEqual(etf_00631l.exchange, ETF.Exchange.TWSE)
        self.assertEqual(etf_00631l.issuer, "元大投信")
        self.assertEqual(etf_00631l.dividend_frequency, ETF.DividendFrequency.NONE)
        self.assertEqual(etf_00631l.latest_price, Decimal("248.10"))
        self.assertEqual(etf_00631l.previous_close, Decimal("248.10"))
        self.assertEqual(etf_00631l.avg_daily_volume, 8123)
        self.assertEqual(etf_00631l.price_source, ETF.PriceSource.LIVE)

        # Newly created TPEx bond ETF (00679B)
        etf_00679b = ETF.objects.get(ticker="00679B")
        self.assertEqual(etf_00679b.exchange, ETF.Exchange.TPEX)
        self.assertEqual(etf_00679b.category, ETF.Category.BOND)
        self.assertEqual(etf_00679b.issuer, "元大投信")
        self.assertEqual(etf_00679b.dividend_frequency, ETF.DividendFrequency.QUARTERLY)
        self.assertEqual(etf_00679b.latest_price, Decimal("29.64"))
        self.assertEqual(etf_00679b.previous_close, Decimal("30.00"))
        self.assertEqual(etf_00679b.avg_daily_volume, 56789)

        # Live PriceRecords upserted
        rec_0050 = PriceRecord.objects.get(etf=curated, trade_date=date(2026, 12, 15))
        self.assertEqual(rec_0050.close_price, Decimal("201.50"))
        self.assertEqual(rec_0050.adj_close_price, Decimal("201.50"))
        self.assertEqual(rec_0050.volume, 24567)
        self.assertFalse(rec_0050.is_demo)

        rec_00679b = PriceRecord.objects.get(
            etf=etf_00679b, trade_date=date(2026, 12, 16)
        )
        self.assertEqual(rec_00679b.close_price, Decimal("29.64"))
        self.assertEqual(rec_00679b.volume, 56789)
        self.assertFalse(rec_00679b.is_demo)

    def test_fetch_network_and_http_errors_raise_sync_error(self):
        mock_session = MagicMock()
        mock_session.get.side_effect = requests.Timeout("timed out")
        with self.assertRaises(SyncError):
            fetch_twse_etfs(session=mock_session)

        mock_session.get.side_effect = requests.ConnectionError("connection refused")
        with self.assertRaises(SyncError):
            fetch_tpex_etfs(session=mock_session)

        mock_resp = MagicMock()
        mock_resp.status_code = 502
        mock_session.get.side_effect = None
        mock_session.get.return_value = mock_resp
        with self.assertRaises(SyncError):
            fetch_twse_etfs(session=mock_session)

        mock_resp.status_code = 200
        mock_resp.json.side_effect = ValueError("malformed json")
        with self.assertRaises(SyncError):
            fetch_tpex_etfs(session=mock_session)

        mock_resp.json.side_effect = None
        mock_resp.json.return_value = {"unexpected": "dict"}
        with self.assertRaises(SyncError):
            fetch_twse_etfs(session=mock_session)

    @patch("mysite.management.commands.sync_tw_etfs.sync_all_tw_etfs")
    def test_management_command_outputs_summary_and_handles_error(self, mock_sync):
        mock_sync.return_value = {
            "created": 10,
            "updated": 5,
            "skipped": 1,
            "total": 16,
        }
        out = StringIO()
        call_command("sync_tw_etfs", stdout=out)
        output = out.getvalue()
        self.assertIn("created=10", output)
        self.assertIn("updated=5", output)
        self.assertIn("skipped=1", output)
        self.assertIn("total=16", output)

        mock_sync.side_effect = SyncError("upstream down")
        with self.assertRaises(CommandError):
            call_command("sync_tw_etfs")
