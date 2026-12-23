from django import forms
from django.contrib import admin
from django.http import HttpResponseRedirect
from django.urls import reverse

from .models import AISettings, ETF, PriceRecord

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
    actions = ("make_visible", "make_hidden")
    inlines = [PriceRecordInline]

    @admin.action(description="上架至前台顯示（設為可觀看）")
    def make_visible(self, request, queryset):
        updated = queryset.update(is_visible=True)
        self.message_user(request, f"已將 {updated} 檔 ETF 設為前台可觀看。")

    @admin.action(description="從前台隱藏（設為不可觀看）")
    def make_hidden(self, request, queryset):
        updated = queryset.update(is_visible=False)
        self.message_user(request, f"已將 {updated} 檔 ETF 從前台隱藏。")


class AISettingsAdminForm(forms.ModelForm):
    gemini_api_key = forms.CharField(
        label="Google Gemini API Key",
        required=False,
        widget=forms.PasswordInput(
            render_value=False,
            attrs={
                "placeholder": "貼上新的 Gemini API Key（留空則保留目前設定）",
                "autocomplete": "new-password",
                "style": "width: 36em; max-width: 100%;",
            },
        ),
        help_text="基於安全考量不會顯示明文金鑰。輸入新金鑰即覆蓋；留空直接儲存將保留原本已存的金鑰。",
    )
    clear_api_key = forms.BooleanField(
        label="清除已儲存的 Gemini API Key",
        required=False,
        help_text="勾選並儲存後會清空資料庫中儲存的金鑰。",
    )

    class Meta:
        model = AISettings
        fields = ("gemini_api_key", "gemini_model", "rate_limit_per_10min")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._existing_api_key = (
            (self.instance.gemini_api_key or "").strip()
            if self.instance and self.instance.pk
            else ""
        )

    def clean_rate_limit_per_10min(self):
        val = self.cleaned_data.get("rate_limit_per_10min")
        if val is None or val < 1:
            raise forms.ValidationError("每 10 分鐘限流次數至少須為 1。")
        return val

    def clean_gemini_model(self):
        val = (self.cleaned_data.get("gemini_model") or "").strip()
        return val or "gemini-2.5-flash"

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
        "gemini_model",
        "rate_limit_per_10min",
        "updated_at",
    )
    readonly_fields = ("key_status", "updated_at")
    fields = (
        "key_status",
        "gemini_api_key",
        "clear_api_key",
        "gemini_model",
        "rate_limit_per_10min",
        "updated_at",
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
