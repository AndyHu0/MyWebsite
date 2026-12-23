import math
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.core.management.base import BaseCommand
from django.utils import timezone

from mysite.models import ETF, PriceRecord

SEED_ETFS = [
    {
        "ticker": "0050",
        "name": "元大台灣50",
        "category": ETF.Category.MARKET,
        "exchange": ETF.Exchange.TWSE,
        "issuer": "元大投信",
        "tracking_index": "臺灣50指數",
        "dividend_frequency": ETF.DividendFrequency.SEMIANNUAL,
        "expense_ratio": Decimal("0.43"),
        "dividend_yield": Decimal("3.10"),
        "annual_return_1y": Decimal("28.50"),
        "volatility_1y": Decimal("18.60"),
        "aum_billion": Decimal("4350.00"),
        "avg_daily_volume": 14800,
        "institutional_net_buy_5d": 12450,
        "above_ma20": True,
        "macro_outlook": ETF.MacroOutlook.FAVORABLE,
        "macro_summary": "AI 伺服器與先進製程需求暢旺，台股權值龍頭獲利動能強勁，總經出口數據維持擴張。",
        "base_price": Decimal("195.50"),
        "drift_3m": 0.082,
        "wave_amp": 0.022,
        "seed_offset": 11,
        "summary": "台灣首檔且最具代表性的大型市值型 ETF，一次買進台股市值前 50 大企業。",
        "overview_md": (
            "## 選股邏輯與追蹤指數\n\n"
            "**元大台灣50（0050）** 追蹤由臺灣證券交易所與富時指數公司合編的「臺灣50指數」，"
            "涵蓋台灣市值最大的前 50 家上市公司，按自由流通市值加權並每季審核成分股。\n\n"
            "## 適合投資族群\n\n"
            "- 希望長期參與台灣整體經濟與科技龍頭成長的投資人\n"
            "- 偏好定期定額、資產核心配置（Core Holding）的新手與上班族\n\n"
            "## 投資注意事項\n\n"
            "- 單一權值股（台積電）占比高，走勢與半導體產業景氣高度相關。\n"
            "- 配息頻率為半年配，殖利率並非主打重點，報酬主要來自長期資本利得。"
        ),
        "analyst_note": "台股大盤最經典指標，規模與流動性極佳；費用率屬於市場適中區間，若追求更低內扣可與 006208 並排比較。",
    },
    {
        "ticker": "006208",
        "name": "富邦台50",
        "category": ETF.Category.MARKET,
        "exchange": ETF.Exchange.TWSE,
        "issuer": "富邦投信",
        "tracking_index": "臺灣50指數",
        "dividend_frequency": ETF.DividendFrequency.SEMIANNUAL,
        "expense_ratio": Decimal("0.24"),
        "dividend_yield": Decimal("2.95"),
        "annual_return_1y": Decimal("29.10"),
        "volatility_1y": Decimal("18.50"),
        "aum_billion": Decimal("1820.00"),
        "avg_daily_volume": 9200,
        "institutional_net_buy_5d": 6820,
        "above_ma20": True,
        "macro_outlook": ETF.MacroOutlook.FAVORABLE,
        "macro_summary": "半導體供應鏈景氣處於上升循環，外資回補台股大型權值股，整體產業環境偏多。",
        "base_price": Decimal("112.40"),
        "drift_3m": 0.085,
        "wave_amp": 0.021,
        "seed_offset": 23,
        "summary": "與 0050 追蹤相同臺灣50指數，以更低的內扣總費用率與較親民股價受到長線存股族青睞。",
        "overview_md": (
            "## 選股邏輯與追蹤指數\n\n"
            "**富邦台50（006208）** 同樣追蹤「臺灣50指數」，成分股結構與權重配置與 0050 幾乎一致，"
            "完整反映台股前 50 大權值股的表現。\n\n"
            "## 適合投資族群\n\n"
            "- 重視長期複利與極致低費用率的市值型投資人\n"
            "- 預算有限、希望單張入手門檻較低的小資定期定額族\n\n"
            "## 投資注意事項\n\n"
            "- 雖然單價較 0050 低，但實際報酬率取決於淨值漲幅與費用率，兩者風險屬性相同。\n"
            "- 同樣高度集中於電子與半導體權值股，空頭時期回檔幅度需有心理準備。"
        ),
        "analyst_note": "費用效率達到優良水準（0.24%），與 0050 相比具備明顯長期成本優勢，規模與流動性亦已站穩千億等級。",
    },
    {
        "ticker": "0056",
        "name": "元大高股息",
        "category": ETF.Category.DIVIDEND,
        "exchange": ETF.Exchange.TWSE,
        "issuer": "元大投信",
        "tracking_index": "臺灣高股息指數",
        "dividend_frequency": ETF.DividendFrequency.QUARTERLY,
        "expense_ratio": Decimal("0.62"),
        "dividend_yield": Decimal("8.20"),
        "annual_return_1y": Decimal("14.80"),
        "volatility_1y": Decimal("16.40"),
        "aum_billion": Decimal("3680.00"),
        "avg_daily_volume": 38500,
        "institutional_net_buy_5d": -8420,
        "above_ma20": False,
        "macro_outlook": ETF.MacroOutlook.NEUTRAL,
        "macro_summary": "台股企業現金股利配發穩健，但高息成分股評價面處於區間震盪，景氣呈現溫和輪動。",
        "base_price": Decimal("37.85"),
        "drift_3m": 0.026,
        "wave_amp": 0.019,
        "seed_offset": 37,
        "summary": "台灣歷史最悠久的高股息 ETF，採預測未來一年現金股利殖利率挑選 50 檔成分股，季配息。",
        "overview_md": (
            "## 選股邏輯與追蹤指數\n\n"
            "**元大高股息（0056）** 追蹤「臺灣高股息指數」，從臺灣50與臺灣中型100指數成分股中，"
            "挑選「預測未來一年現金股利殖利率最高」的 50 檔股票，目前已改為季配息並納入收益平準金機制。\n\n"
            "## 適合投資族群\n\n"
            "- 重視穩定現金流與長期配息紀錄的退休族或領息族\n"
            "- 希望以一檔標的分散布局多產業高息股的投資人\n\n"
            "## 投資注意事項\n\n"
            "- 成分股換股周轉率較高，內扣費用率高於純市值型 ETF。\n"
            "- 高配息不等於高總報酬，須留意除息後是否能順利填息。"
        ),
        "analyst_note": "配息能力、績效波動與規模流動性皆達優良標準；唯內扣費用率 0.62% 偏近適中區間上緣，適合重視現金流者。",
    },
    {
        "ticker": "00878",
        "name": "國泰永續高股息",
        "category": ETF.Category.DIVIDEND,
        "exchange": ETF.Exchange.TWSE,
        "issuer": "國泰投信",
        "tracking_index": "MSCI臺灣ESG永續高股息精選30指數",
        "dividend_frequency": ETF.DividendFrequency.QUARTERLY,
        "expense_ratio": Decimal("0.42"),
        "dividend_yield": Decimal("7.60"),
        "annual_return_1y": Decimal("16.20"),
        "volatility_1y": Decimal("14.80"),
        "aum_billion": Decimal("3520.00"),
        "avg_daily_volume": 62000,
        "institutional_net_buy_5d": 15300,
        "above_ma20": True,
        "macro_outlook": ETF.MacroOutlook.NEUTRAL,
        "macro_summary": "金融股獲利受惠利差與投資收益支撐，AI PC 換機潮溫和發酵，整體環境中性偏穩。",
        "base_price": Decimal("22.45"),
        "drift_3m": 0.034,
        "wave_amp": 0.016,
        "seed_offset": 49,
        "summary": "結合 MSCI ESG 評級與過去三年平均殖利率，產業涵蓋金融與電腦周邊，波動較溫和的季配高息人氣王。",
        "overview_md": (
            "## 選股邏輯與追蹤指數\n\n"
            "**國泰永續高股息（00878）** 追蹤「MSCI臺灣ESG永續高股息精選30指數」，"
            "以過去 3 年歷史股利發放紀錄與 MSCI ESG 評級作為篩選核心，挑選 30 檔兼具永續經營與穩健配息的企業。\n\n"
            "## 適合投資族群\n\n"
            "- 希望波動較低、現金流穩定的存股新手與穩健型投資人\n"
            "- 偏好金融股與大型電子代工股平衡配置的領息族群\n\n"
            "## 投資注意事項\n\n"
            "- 選股偏重歷史殖利率，在強勢多頭行情中漲幅可能落後市值型 ETF。\n"
            "- 需觀察配息組成中資本利得與股利所得的比例變化。"
        ),
        "analyst_note": "受益人數與成交量名列前茅，波動度在台股高股息中相對溫和；費用率 0.42% 屬高股息族群中較親民水準。",
    },
    {
        "ticker": "00919",
        "name": "群益台灣精選高息",
        "category": ETF.Category.DIVIDEND,
        "exchange": ETF.Exchange.TWSE,
        "issuer": "群益投信",
        "tracking_index": "臺灣精選高息指數",
        "dividend_frequency": ETF.DividendFrequency.QUARTERLY,
        "expense_ratio": Decimal("0.48"),
        "dividend_yield": Decimal("10.10"),
        "annual_return_1y": Decimal("18.40"),
        "volatility_1y": Decimal("17.90"),
        "aum_billion": Decimal("2950.00"),
        "avg_daily_volume": 74000,
        "institutional_net_buy_5d": -12600,
        "above_ma20": True,
        "macro_outlook": ETF.MacroOutlook.NEUTRAL,
        "macro_summary": "航運與電子通路獲利具景氣循環特性，短線受全球運價與庫存調整牽動，環境維持中性。",
        "base_price": Decimal("23.60"),
        "drift_3m": 0.041,
        "wave_amp": 0.023,
        "seed_offset": 61,
        "summary": "以「精準卡位已宣告股利」與「預估高息」兩階段換股策略聞名，主打高殖利率季配息。",
        "overview_md": (
            "## 選股邏輯與追蹤指數\n\n"
            "**群益台灣精選高息（00919）** 追蹤「臺灣精選高息指數」，每年 5 月與 12 月定期調整成分股："
            "5 月依據企業已正式宣告的現金股利精準選股，12 月則以前三季 EPS 成長率預估隔年高息潛力股。\n\n"
            "## 適合投資族群\n\n"
            "- 追求較高季配息現金流、願意承受中高波動的投資人\n"
            "- 善用多檔不同月份配息 ETF 組合月月配的投資族群\n\n"
            "## 投資注意事項\n\n"
            "- 景氣循環股（如航運、半導體通路）權重偶有偏高，景氣反轉時波動較大。\n"
            "- 高殖利率需搭配填息表現與總報酬率綜合評估。"
        ),
        "analyst_note": "殖利率表現突出且日均量極高；規模接近 3,000 億大關，進出場流動性無虞，費用率落於適中範圍。",
    },
    {
        "ticker": "00713",
        "name": "元大台灣高息低波",
        "category": ETF.Category.DIVIDEND,
        "exchange": ETF.Exchange.TWSE,
        "issuer": "元大投信",
        "tracking_index": "臺灣指數公司特選高股息低波動指數",
        "dividend_frequency": ETF.DividendFrequency.QUARTERLY,
        "expense_ratio": Decimal("0.68"),
        "dividend_yield": Decimal("8.80"),
        "annual_return_1y": Decimal("15.90"),
        "volatility_1y": Decimal("11.90"),
        "aum_billion": Decimal("1180.00"),
        "avg_daily_volume": 12400,
        "institutional_net_buy_5d": 4150,
        "above_ma20": True,
        "macro_outlook": ETF.MacroOutlook.NEUTRAL,
        "macro_summary": "內需電信、食品與金控防禦性佳，在市場震盪期具避風港效益，總經環境中性穩健。",
        "base_price": Decimal("55.20"),
        "drift_3m": 0.029,
        "wave_amp": 0.012,
        "seed_offset": 73,
        "summary": "納入基本面獲利能力與低波動因子，透過最小變異數最佳化權重，以抗跌跟漲特性著稱。",
        "overview_md": (
            "## 選股邏輯與追蹤指數\n\n"
            "**元大台灣高息低波（00713）** 不只看殖利率，還結合營運穩定度、權益報酬率（ROE）、"
            "本益比與股價波動度，最後透過「最小變異數」模型配置 50 檔低相關性成分股。\n\n"
            "## 適合投資族群\n\n"
            "- 在意資產最大回檔（Drawdown）、偏好防禦型高息策略的保守至穩健投資人\n"
            "- 希望與科技權值股互補、降低整體投資組合波動的投資人\n\n"
            "## 投資注意事項\n\n"
            "- 因每年兩次較大幅度的因子再平衡，周轉率與內扣總費用率偏高（> 0.65%）。\n"
            "- 大多頭急漲階段漲幅常低於純科技或市值型 ETF。"
        ),
        "analyst_note": "波動度僅 11.9% 為股票型 ETF 中罕見的低波防禦代表；唯內扣費用率 0.68% 落於「留意」等級，需評估費用與防禦效益的取捨。",
    },
    {
        "ticker": "00679B",
        "name": "元大美債20年",
        "category": ETF.Category.BOND,
        "exchange": ETF.Exchange.TPEX,
        "issuer": "元大投信",
        "tracking_index": "ICE美國政府20+年期債券指數",
        "dividend_frequency": ETF.DividendFrequency.QUARTERLY,
        "expense_ratio": Decimal("0.20"),
        "dividend_yield": Decimal("4.45"),
        "annual_return_1y": Decimal("-2.40"),
        "volatility_1y": Decimal("14.20"),
        "aum_billion": Decimal("2890.00"),
        "avg_daily_volume": 56000,
        "institutional_net_buy_5d": -28500,
        "above_ma20": False,
        "macro_outlook": ETF.MacroOutlook.HEADWIND,
        "macro_summary": "美國通膨黏性與財政赤字推升長天期美債殖利率，加上美元匯率波動，短線處於逆風。",
        "base_price": Decimal("29.40"),
        "drift_3m": -0.028,
        "wave_amp": 0.017,
        "seed_offset": 85,
        "summary": "上櫃規模最大的長天期美國公債 ETF，低費用且具股債避險功能，但對美國利率與匯率敏感度高。",
        "overview_md": (
            "## 選股邏輯與追蹤指數\n\n"
            "**元大美債20年（00679B）** 於台灣櫃買中心（TPEx，代碼 `.TWO`）掛牌，"
            "追蹤「ICE美國政府20+年期債券指數」，全數投資到期日 20 年以上的美國財政部公債。\n\n"
            "## 適合投資族群\n\n"
            "- 希望建立股債配置、平衡股市震盪風險的資產配置型投資人\n"
            "- 關注美國聯準會（Fed）利率循環、佈局債息與降息資本利得者\n\n"
            "## 投資注意事項\n\n"
            "- 長天期債券存續期間（Duration）約 16–17 年，殖利率上升時價格跌幅顯著。\n"
            "- 本 ETF 以新台幣計價但底層資產為美元公債，須承擔新台幣兌美元匯率波動與折溢價風險。"
        ),
        "analyst_note": "內扣費用率僅 0.20%（優良）且流動性極佳；近期受美債殖利率反彈影響，近一年績效為負（留意），適合作為資產配置避險部位。",
    },
    {
        "ticker": "00881",
        "name": "國泰台灣5G+",
        "category": ETF.Category.THEME,
        "exchange": ETF.Exchange.TWSE,
        "issuer": "國泰投信",
        "tracking_index": "臺灣5G+通訊指數",
        "dividend_frequency": ETF.DividendFrequency.SEMIANNUAL,
        "expense_ratio": Decimal("0.55"),
        "dividend_yield": Decimal("5.40"),
        "annual_return_1y": Decimal("32.40"),
        "volatility_1y": Decimal("24.60"),
        "aum_billion": Decimal("540.00"),
        "avg_daily_volume": 16200,
        "institutional_net_buy_5d": 5380,
        "above_ma20": True,
        "macro_outlook": ETF.MacroOutlook.FAVORABLE,
        "macro_summary": "AI 基礎建設、高速網通與 5G 升級潮持續推升台灣硬體供應鏈訂單，產業環境順風。",
        "base_price": Decimal("24.85"),
        "drift_3m": 0.098,
        "wave_amp": 0.031,
        "seed_offset": 97,
        "summary": "聚焦台灣 5G、AI 伺服器與半導體供應鏈的 30 檔科技龍頭股，具高成長彈性與半年配息。",
        "overview_md": (
            "## 選股邏輯與追蹤指數\n\n"
            "**國泰台灣5G+（00881）** 追蹤「臺灣5G+通訊指數」，篩選 5G 相關營收占比高、"
            "具獲利能力且流動性佳的 30 檔台灣科技龍頭（涵蓋台積電、聯發科、鴻海、廣達等 AI 與通訊供應鏈）。\n\n"
            "## 適合投資族群\n\n"
            "- 看好台灣半導體、AI 硬體與通訊產業長期爆發力的成長型投資人\n"
            "- 能承受單一產業較高波動、作為衛星配置（Satellite）加碼科技股者\n\n"
            "## 投資注意事項\n\n"
            "- 幾乎 100% 集中於科技與電子族群，產業分散度低，年化波動度接近 25%。\n"
            "- 景氣下行或科技股修正期間回檔速度快，不宜當作短期緊急備用金停泊工具。"
        ),
        "analyst_note": "受惠 AI 與半導體景氣，近一年報酬達 +32.4%（且波動 <= 25%，績效面向達優良）；屬主題型衛星配置，建議控管部位比重。",
    },
]


def _recent_trading_days(count: int = 756, end_date: date | None = None) -> list[date]:
    """Generate `count` recent weekday dates (~3 years) ending on or before `end_date`."""
    cursor = end_date or timezone.localdate()
    days: list[date] = []
    while len(days) < count:
        if cursor.weekday() < 5:
            days.append(cursor)
        cursor -= timedelta(days=1)
    days.reverse()
    return days


def _generate_demo_series(
    trading_days: list[date],
    end_price: Decimal,
    drift_3m: float,
    wave_amp: float,
    seed_offset: int,
    avg_daily_volume: int,
    annual_return_1y: Decimal = Decimal("8.00"),
    dividend_yield: Decimal = Decimal("3.00"),
) -> list[dict]:
    """Deterministically generate realistic 3-year demo price records ending at `end_price`."""
    n = len(trading_days)
    years_span = max(0.25, n / 252.0)

    # Blend 1Y reference return toward a realistic 3Y compound trajectory
    raw_ann = max(-0.08, min(0.22, float(annual_return_1y) / 100.0 * 0.65 + drift_3m * 0.45))
    eff_yield = max(0.0, min(0.11, float(dividend_yield) / 100.0))
    # Price-only annual drift excludes cash dividend yield so close vs adj_close diverges naturally
    price_ann = max(-0.08, (1.0 + raw_ann) / (1.0 + eff_yield) - 1.0)

    end_val = float(end_price)
    start_price = end_val / ((1.0 + price_ann) ** years_span)
    scaled_wave = min(0.12, max(0.025, wave_amp * 2.2))

    rows: list[dict] = []
    for idx, trade_date in enumerate(trading_days):
        progress = idx / max(n - 1, 1)
        years_elapsed = progress * years_span
        years_remaining = max(0.0, years_span - years_elapsed)

        if idx == n - 1:
            close_val = end_val
            adj_val = end_val
        else:
            trend = start_price * ((1.0 + price_ann) ** years_elapsed)
            # Smooth multi-frequency oscillation decaying at the endpoint to hit end_price cleanly
            taper = math.sin(progress * math.pi) ** 0.45 if progress > 0 else 0.0
            wave = (
                math.sin((idx + seed_offset) * 0.045) * scaled_wave * 0.55
                + math.cos((idx + seed_offset * 3) * 0.11) * scaled_wave * 0.30
                + math.sin((idx + seed_offset * 7) * 0.27) * scaled_wave * 0.15
            ) * (0.35 + 0.65 * taper)
            close_val = max(1.0, trend * (1.0 + wave))
            adj_val = max(1.0, close_val / ((1.0 + eff_yield) ** years_remaining))

        close_dec = Decimal(str(round(close_val, 2))).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        adj_dec = Decimal(str(round(adj_val, 2))).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        vol_factor = 0.78 + 0.44 * abs(math.sin((idx + seed_offset) * 0.53))
        volume = max(100, int(round(avg_daily_volume * vol_factor)))
        rows.append(
            {
                "trade_date": trade_date,
                "close_price": close_dec,
                "adj_close_price": adj_dec,
                "volume": volume,
            }
        )
    return rows


class Command(BaseCommand):
    help = "Idempotently seed 8 representative Taiwan ETFs with 3 years (~756 trading days) of demo prices."

    def handle(self, *args, **options):
        trading_days = _recent_trading_days(count=756)
        now = timezone.now()
        created_count = 0
        updated_count = 0
        skipped_live_count = 0

        for spec in SEED_ETFS:
            ticker = spec["ticker"]
            base_price = spec["base_price"]
            series = _generate_demo_series(
                trading_days=trading_days,
                end_price=base_price,
                drift_3m=spec["drift_3m"],
                wave_amp=spec["wave_amp"],
                seed_offset=spec["seed_offset"],
                avg_daily_volume=spec["avg_daily_volume"],
                annual_return_1y=spec["annual_return_1y"],
                dividend_yield=spec["dividend_yield"],
            )
            latest_price = series[-1]["close_price"]
            previous_close = series[-2]["close_price"]

            metadata_fields = {
                "name": spec["name"],
                "category": spec["category"],
                "exchange": spec["exchange"],
                "issuer": spec["issuer"],
                "tracking_index": spec["tracking_index"],
                "dividend_frequency": spec["dividend_frequency"],
                "expense_ratio": spec["expense_ratio"],
                "dividend_yield": spec["dividend_yield"],
                "annual_return_1y": spec["annual_return_1y"],
                "volatility_1y": spec["volatility_1y"],
                "aum_billion": spec["aum_billion"],
                "avg_daily_volume": spec["avg_daily_volume"],
                "institutional_net_buy_5d": spec["institutional_net_buy_5d"],
                "above_ma20": spec["above_ma20"],
                "macro_outlook": spec["macro_outlook"],
                "macro_summary": spec["macro_summary"],
                "summary": spec["summary"],
                "overview_md": spec["overview_md"],
                "analyst_note": spec["analyst_note"],
            }

            existing = ETF.objects.filter(ticker=ticker).first()
            if existing is not None and existing.price_source == ETF.PriceSource.LIVE:
                skipped_live_count += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"Skipped live ETF {ticker} (preserving live prices and records)."
                    )
                )
                continue

            if existing is None:
                etf = ETF.objects.create(
                    ticker=ticker,
                    latest_price=latest_price,
                    previous_close=previous_close,
                    price_updated_at=now,
                    price_source=ETF.PriceSource.DEMO,
                    **metadata_fields,
                )
                created_count += 1
            else:
                for field, value in metadata_fields.items():
                    setattr(existing, field, value)
                existing.latest_price = latest_price
                existing.previous_close = previous_close
                existing.price_updated_at = now
                existing.price_source = ETF.PriceSource.DEMO
                existing.save()
                etf = existing
                updated_count += 1

            # Replace demo rows cleanly for demo-source ETFs
            PriceRecord.objects.filter(etf=etf, is_demo=True).delete()
            PriceRecord.objects.bulk_create(
                [
                    PriceRecord(
                        etf=etf,
                        trade_date=row["trade_date"],
                        close_price=row["close_price"],
                        adj_close_price=row["adj_close_price"],
                        volume=row["volume"],
                        is_demo=True,
                    )
                    for row in series
                ]
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"Seed complete: {created_count} created, {updated_count} updated, "
                f"{skipped_live_count} live ETFs preserved."
            )
        )
