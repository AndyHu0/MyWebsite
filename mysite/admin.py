from django.contrib import admin

from .models import ETF, PriceRecord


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
    search_fields = ("ticker", "name", "issuer", "tracking_index", "macro_summary")
    list_filter = (
        "category",
        "exchange",
        "dividend_frequency",
        "above_ma20",
        "macro_outlook",
        "price_source",
    )
    inlines = [PriceRecordInline]
