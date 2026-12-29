from decimal import Decimal, ROUND_HALF_UP

from django.db import models


class ETF(models.Model):
    class Category(models.TextChoices):
        MARKET = "market", "市值型"
        DIVIDEND = "dividend", "高股息"
        BOND = "bond", "債券型"
        THEME = "theme", "主題型"

    class Exchange(models.TextChoices):
        TWSE = "TWSE", "上市 (.TW)"
        TPEX = "TPEX", "上櫃 (.TWO)"

    class DividendFrequency(models.TextChoices):
        MONTHLY = "monthly", "月配"
        QUARTERLY = "quarterly", "季配"
        SEMIANNUAL = "semiannual", "半年配"
        ANNUAL = "annual", "年配"
        NONE = "none", "不配息"

    class PriceSource(models.TextChoices):
        DEMO = "demo", "示範資料"
        LIVE = "live", "實盤報價"

    class MacroOutlook(models.TextChoices):
        FAVORABLE = "favorable", "順風"
        NEUTRAL = "neutral", "中性"
        HEADWIND = "headwind", "逆風"

    ticker = models.CharField("代號", max_length=12, unique=True)
    name = models.CharField("名稱", max_length=100)
    category = models.CharField("分類", max_length=20, choices=Category.choices)
    exchange = models.CharField("掛牌市場", max_length=10, choices=Exchange.choices)
    issuer = models.CharField("發行投信", max_length=60)
    tracking_index = models.CharField("追蹤指數", max_length=120)
    dividend_frequency = models.CharField(
        "配息頻率", max_length=20, choices=DividendFrequency.choices
    )
    expense_ratio = models.DecimalField(
        "內扣總費用率 (%)", max_digits=5, decimal_places=2
    )
    dividend_yield = models.DecimalField(
        "近一年年化殖利率 (%)", max_digits=5, decimal_places=2
    )
    annual_return_1y = models.DecimalField(
        "近一年參考報酬率 (%)", max_digits=6, decimal_places=2
    )
    volatility_1y = models.DecimalField(
        "近一年年化波動度 (%)", max_digits=5, decimal_places=2
    )
    aum_billion = models.DecimalField(
        "基金規模 (億元)", max_digits=8, decimal_places=2
    )
    avg_daily_volume = models.PositiveIntegerField("日均成交量 (張)")
    institutional_net_buy_5d = models.IntegerField("近 5 日三大法人買賣超 (張)", default=0)
    above_ma20 = models.BooleanField("站上 20 日月線", default=True)
    macro_outlook = models.CharField(
        "環境面展望",
        max_length=12,
        choices=MacroOutlook.choices,
        default=MacroOutlook.NEUTRAL,
    )
    macro_summary = models.CharField(
        "總經與產業環境簡評", max_length=200, default="", blank=True
    )
    latest_price = models.DecimalField(
        "最新市場價 (台幣)", max_digits=8, decimal_places=2, null=True, blank=True
    )
    previous_close = models.DecimalField(
        "前日收盤價 (台幣)", max_digits=8, decimal_places=2, null=True, blank=True
    )
    price_updated_at = models.DateTimeField("報價更新時間", null=True, blank=True)
    price_source = models.CharField(
        "報價來源",
        max_length=10,
        choices=PriceSource.choices,
        default=PriceSource.DEMO,
    )
    summary = models.CharField("一句話特色摘要", max_length=240)
    overview_md = models.TextField("基礎介紹 (Markdown)")
    analyst_note = models.TextField("四大面向人工短評", blank=True)
    is_visible = models.BooleanField(
        "前台顯示",
        default=True,
        db_index=True,
        help_text="取消勾選後，此檔 ETF 將不會出現在前台總覽、詳情、比較、試算與 AI 推薦中。",
    )

    class Meta:
        ordering = ("ticker",)
        verbose_name = "台股 ETF"
        verbose_name_plural = "台股 ETF"

    def __str__(self):
        return f"{self.ticker} {self.name}"

    @property
    def yahoo_symbol(self) -> str:
        suffix = ".TWO" if self.exchange == self.Exchange.TPEX else ".TW"
        return f"{self.ticker}{suffix}"

    @property
    def price_change(self) -> Decimal | None:
        if self.latest_price is None or self.previous_close is None:
            return None
        return (self.latest_price - self.previous_close).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )

    @property
    def price_change_pct(self) -> Decimal | None:
        if (
            self.latest_price is None
            or self.previous_close is None
            or self.previous_close == 0
        ):
            return None
        pct = (self.latest_price - self.previous_close) / self.previous_close * Decimal("100")
        return pct.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


class PriceRecord(models.Model):
    etf = models.ForeignKey(
        ETF, on_delete=models.CASCADE, related_name="price_records"
    )
    trade_date = models.DateField("交易日期")
    close_price = models.DecimalField("收盤價 (台幣)", max_digits=8, decimal_places=2)
    adj_close_price = models.DecimalField(
        "含息還原收盤價 (台幣)", max_digits=8, decimal_places=2
    )
    volume = models.PositiveBigIntegerField("成交量 (張)", default=0)
    is_demo = models.BooleanField("示範資料", default=False)

    class Meta:
        ordering = ("trade_date",)
        constraints = [
            models.UniqueConstraint(
                fields=["etf", "trade_date"], name="uniq_etf_trade_date"
            )
        ]
        verbose_name = "歷史收盤價"
        verbose_name_plural = "歷史收盤價"

    def __str__(self):
        return f"{self.etf.ticker} @ {self.trade_date}: {self.close_price}"


class AISettings(models.Model):
    api_base_url = models.CharField(
        "AI API 端點網址（Base URL）",
        max_length=300,
        blank=True,
        default="",
        help_text=(
            "支援任何 OpenAI 相容端點（例如 Groq: https://api.groq.com/openai/v1、"
            "GitHub Models: https://models.github.ai/inference、"
            "OpenRouter: https://openrouter.ai/api/v1、"
            "OpenAI: https://api.openai.com/v1、"
            "本地 Ollama: http://127.0.0.1:11434/v1）或 Google 端點。"
            "留空時系統會自動依金鑰格式判別。"
        ),
    )
    gemini_api_key = models.CharField(
        "AI API Key",
        max_length=255,
        blank=True,
        default="",
        help_text="輸入任何支援之 AI 服務金鑰即覆蓋；留空儲存會保留原本已儲存的金鑰（本地端點如 Ollama 可留空）。",
    )
    gemini_model = models.CharField(
        "AI 模型名稱",
        max_length=80,
        blank=True,
        default="",
        help_text="選填：填入對應服務之模型名稱（如 llama-3.3-70b-versatile、gpt-4o-mini、qwen2.5:7b 等）；留空則使用預設值。",
    )
    rate_limit_per_10min = models.PositiveIntegerField(
        "每 10 分鐘每 IP 限流次數",
        default=10,
        help_text="限制單一 IP 每 10 分鐘呼叫 AI 解析與追問的總次數（至少 1 次）。",
    )
    auto_refresh_quotes = models.BooleanField(
        "開啟前台自動即時更新報價",
        default=True,
        help_text="勾選後，訪客開啟單檔 ETF 詳情頁若報價超過冷卻時間，後端會自動向 Yahoo Finance 拉取最新盤中／收盤價。",
    )
    quote_refresh_minutes = models.PositiveIntegerField(
        "即時報價自動更新冷卻（分鐘）",
        default=15,
        help_text="同一檔 ETF 在此分鐘數內最多向外部抓取一次（預設 15 分鐘，防止被報價源限流）。",
    )
    updated_at = models.DateTimeField("最後更新時間", auto_now=True)

    class Meta:
        verbose_name = "AI 服務設定"
        verbose_name_plural = "AI 服務設定"

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls) -> "AISettings":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    @property
    def masked_api_key(self) -> str:
        key = (self.gemini_api_key or "").strip()
        if not key:
            base = (self.api_base_url or "").strip().lower()
            if base.startswith(("http://127.0.0.1", "http://localhost")):
                return "使用本地端點（免金鑰）"
            return "未設定（改用環境變數或離線規則參考模式）"
        if len(key) <= 6:
            return "已設定（****）"
        return f"已設定（{key[:4]}••••{key[-4:]}）"

    def __str__(self):
        return "AI 服務設定"
