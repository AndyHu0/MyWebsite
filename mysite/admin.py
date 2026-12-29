import time

from django import forms
from django.contrib import admin, messages
from django.http import HttpResponseRedirect
from django.urls import path, reverse
from django.views.decorators.http import require_POST
import requests

from .models import AISettings, ETF, PriceRecord
from .services.ai_advisor import test_ai_connection
from .services.market_data import MarketDataError, update_single_etf
from .services.tw_market_sync import SyncError, sync_all_tw_etfs

admin.site.site_header = "台股 ETF 指南・管理後台"
admin.site.site_title = "台股 ETF 管理後台"
admin.site.index_title = "站台資料與 AI 設定"


class PriceRecordInline(admin.TabularInline):
    model = PriceRecord
    extra = 0
    fields = ("trade_date", "close_price", "adj_close_price", "volume", "is_demo")
    ordering = ("-trade_date",)


@admin.register(ETF)
class ETFAdmin(admin.ModelAdmin):
    list_display = (
        "ticker",
        "name",
        "is_visible",
        "category",
        "exchange",
        "latest_price",
        "expense_ratio",
        "dividend_yield",
        "aum_billion",
        "institutional_net_buy_5d",
        "above_ma20",
        "macro_outlook",
        "price_source",
        "price_updated_at",
    )
    list_editable = ("is_visible",)
    search_fields = ("ticker", "name", "issuer", "tracking_index", "macro_summary")
    list_filter = (
        "is_visible",
        "category",
        "exchange",
        "dividend_frequency",
        "above_ma20",
        "macro_outlook",
        "price_source",
    )
    actions = ("make_visible", "make_hidden", "refresh_selected_prices")
    inlines = [PriceRecordInline]

    def get_urls(self):
        custom = [
            path(
                "sync-market/",
                self.admin_site.admin_view(require_POST(self.sync_market_view)),
                name="mysite_etf_sync_market",
            ),
        ]
        return custom + super().get_urls()

    def sync_market_view(self, request):
        try:
            stats = sync_all_tw_etfs()
            self.message_user(
                request,
                f"全市場台股 ETF 同步完成：新增 {stats['created']} 檔、更新 {stats['updated']} 檔（共 {stats['total']} 筆）。",
                level=messages.SUCCESS,
            )
        except SyncError as exc:
            self.message_user(
                request, f"同步失敗：{exc}", level=messages.ERROR
            )
        return HttpResponseRedirect(reverse("admin:mysite_etf_changelist"))

    @admin.action(description="上架至前台顯示（設為可觀看）")
    def make_visible(self, request, queryset):
        updated = queryset.update(is_visible=True)
        self.message_user(request, f"已將 {updated} 檔 ETF 設為前台可觀看。")

    @admin.action(description="從前台隱藏（設為不可觀看）")
    def make_hidden(self, request, queryset):
        updated = queryset.update(is_visible=False)
        self.message_user(request, f"已將 {updated} 檔 ETF 從前台隱藏。")

    @admin.action(description="立即抓取已勾選 ETF 最新報價與 3 年走勢（每次最多 20 檔）")
    def refresh_selected_prices(self, request, queryset):
        targets = list(queryset[:20])
        ok = 0
        fail = 0
        with requests.Session() as sess:
            for idx, etf in enumerate(targets):
                try:
                    update_single_etf(etf, session=sess, range_str="3y")
                    ok += 1
                except MarketDataError:
                    fail += 1
                if idx < len(targets) - 1:
                    time.sleep(0.25)
        level = messages.SUCCESS if fail == 0 else messages.WARNING
        self.message_user(
            request,
            f"即時抓取完成：成功更新 {ok} 檔、失敗 {fail} 檔（每次上限 20 檔）。",
            level=level,
        )


class AISettingsAdminForm(forms.ModelForm):
    api_base_url = forms.CharField(
        label="AI API 端點網址（Base URL）",
        required=False,
        widget=forms.TextInput(
            attrs={
                "placeholder": "留空會自動判別；或填入任意 OpenAI 相容端點（如 https://api.groq.com/openai/v1）",
                "style": "width: 36em; max-width: 100%;",
            }
        ),
        help_text=(
            "支援任何 OpenAI 相容 API（Groq、GitHub Models、OpenRouter、OpenAI、DeepSeek、本地 Ollama）或 Google 端點。"
            "留空時會依金鑰格式自動判別。"
        ),
    )
    gemini_api_key = forms.CharField(
        label="AI API Key",
        required=False,
        widget=forms.PasswordInput(
            render_value=False,
            attrs={
                "placeholder": "貼上新的 AI API Key（留空則保留目前設定；本地 Ollama 免填）",
                "autocomplete": "new-password",
                "style": "width: 36em; max-width: 100%;",
            },
        ),
        help_text="基於安全考量不會顯示明文金鑰。輸入新金鑰即覆蓋；留空直接儲存將保留原本已存的金鑰。",
    )
    clear_api_key = forms.BooleanField(
        label="清除已儲存的 AI API Key",
        required=False,
        help_text="勾選並儲存後會清空資料庫中儲存的金鑰。",
    )

    class Meta:
        model = AISettings
        fields = (
            "api_base_url",
            "gemini_api_key",
            "gemini_model",
            "rate_limit_per_10min",
            "auto_refresh_quotes",
            "quote_refresh_minutes",
        )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._existing_api_key = (
            (self.instance.gemini_api_key or "").strip()
            if self.instance and self.instance.pk
            else ""
        )

    def clean_api_base_url(self):
        return (self.cleaned_data.get("api_base_url") or "").strip().rstrip("/")

    def clean_rate_limit_per_10min(self):
        val = self.cleaned_data.get("rate_limit_per_10min")
        if val is None or val < 1:
            raise forms.ValidationError("每 10 分鐘限流次數至少須為 1。")
        return val

    def clean_quote_refresh_minutes(self):
        val = self.cleaned_data.get("quote_refresh_minutes")
        if val is None or val < 1 or val > 1440:
            raise forms.ValidationError("自動更新冷卻時間須介於 1 至 1440 分鐘。")
        return val

    def clean_gemini_model(self):
        return (self.cleaned_data.get("gemini_model") or "").strip()

    def save(self, commit=True):
        instance = super().save(commit=False)
        if self.cleaned_data.get("clear_api_key"):
            instance.gemini_api_key = ""
        else:
            submitted = (self.cleaned_data.get("gemini_api_key") or "").strip()
            instance.gemini_api_key = submitted if submitted else self._existing_api_key
        if commit:
            instance.save()
        return instance


@admin.register(AISettings)
class AISettingsAdmin(admin.ModelAdmin):
    form = AISettingsAdminForm
    list_display = (
        "__str__",
        "key_status",
        "api_base_url",
        "rate_limit_per_10min",
        "auto_refresh_quotes",
        "updated_at",
    )
    readonly_fields = ("key_status", "updated_at")
    fields = (
        "key_status",
        "api_base_url",
        "gemini_api_key",
        "clear_api_key",
        "gemini_model",
        "rate_limit_per_10min",
        "auto_refresh_quotes",
        "quote_refresh_minutes",
        "updated_at",
    )

    def get_urls(self):
        custom = [
            path(
                "test-connection/",
                self.admin_site.admin_view(require_POST(self.test_connection_view)),
                name="mysite_aisettings_test_connection",
            ),
        ]
        return custom + super().get_urls()

    def test_connection_view(self, request):
        ok, msg, _ = test_ai_connection()
        self.message_user(
            request,
            msg,
            level=messages.SUCCESS if ok else messages.ERROR,
        )
        obj = AISettings.load()
        return HttpResponseRedirect(
            reverse("admin:mysite_aisettings_change", args=[obj.pk])
        )

    @admin.display(description="目前金鑰狀態")
    def key_status(self, obj: AISettings) -> str:
        return obj.masked_api_key

    def has_add_permission(self, request):
        return not AISettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False

    def changelist_view(self, request, extra_context=None):
        obj = AISettings.load()
        url = reverse("admin:mysite_aisettings_change", args=[obj.pk])
        return HttpResponseRedirect(url)
