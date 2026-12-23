import time

import requests
from django.core.management.base import BaseCommand, CommandError

from mysite.models import ETF
from mysite.services.market_data import (
    ALLOWED_RANGES,
    DEFAULT_RANGE,
    MarketDataError,
    update_single_etf,
)


class Command(BaseCommand):
    help = "Fetch latest market prices and historical daily closes (default 3y) from Yahoo Finance for Taiwan ETFs."

    def add_arguments(self, parser):
        parser.add_argument(
            "--ticker",
            type=str,
            help="Optional single ETF ticker to update (e.g. 0050 or 00679B).",
        )
        parser.add_argument(
            "--range",
            dest="range",
            type=str,
            choices=ALLOWED_RANGES,
            default=DEFAULT_RANGE,
            help=f"Historical chart range to fetch (default: {DEFAULT_RANGE}).",
        )
        parser.add_argument(
            "--top",
            type=int,
            default=None,
            help="Optional limit to top N most actively traded ETFs by avg_daily_volume & aum_billion.",
        )

    def handle(self, *args, **options):
        ticker_arg = options.get("ticker")
        range_str = options.get("range") or DEFAULT_RANGE
        top_arg = options.get("top")

        if top_arg is not None and top_arg <= 0:
            raise CommandError("--top 必須為大於 0 的整數。")

        queryset = ETF.objects.all()
        if ticker_arg:
            ticker_upper = ticker_arg.strip().upper()
            queryset = queryset.filter(ticker__iexact=ticker_upper)
            if not queryset.exists():
                raise CommandError(f"找不到代號為 {ticker_upper} 的 ETF。")
        elif top_arg is not None:
            queryset = queryset.order_by("-avg_daily_volume", "-aum_billion", "ticker")[:top_arg]

        etfs = list(queryset)
        success_count = 0
        fail_count = 0

        with requests.Session() as session:
            for idx, etf in enumerate(etfs):
                try:
                    upserted = update_single_etf(
                        etf, session=session, range_str=range_str
                    )
                    success_count += 1
                    self.stdout.write(
                        self.style.SUCCESS(
                            f"[{etf.ticker}] Updated {upserted} records ({range_str}, "
                            f"latest={etf.latest_price}, prev={etf.previous_close})."
                        )
                    )
                except MarketDataError as exc:
                    fail_count += 1
                    self.stderr.write(
                        self.style.ERROR(
                            f"[{etf.ticker}] Failed ({etf.yahoo_symbol}): {exc}"
                        )
                    )

                if idx < len(etfs) - 1:
                    time.sleep(0.3)

        self.stdout.write(
            f"Finished updating ETF prices: {success_count} succeeded, {fail_count} failed."
        )
