import time

import requests
from django.core.management.base import BaseCommand, CommandError

from mysite.models import ETF
from mysite.services.market_data import MarketDataError, update_single_etf


class Command(BaseCommand):
    help = "Fetch latest market prices and 3-month daily closes from Yahoo Finance for Taiwan ETFs."

    def add_arguments(self, parser):
        parser.add_argument(
            "--ticker",
            type=str,
            help="Optional single ETF ticker to update (e.g. 0050 or 00679B).",
        )

    def handle(self, *args, **options):
        ticker_arg = options.get("ticker")
        queryset = ETF.objects.all()
        if ticker_arg:
            ticker_upper = ticker_arg.strip().upper()
            queryset = queryset.filter(ticker__iexact=ticker_upper)
            if not queryset.exists():
                raise CommandError(f"找不到代號為 {ticker_upper} 的 ETF。")

        etfs = list(queryset)
        success_count = 0
        fail_count = 0

        with requests.Session() as session:
            for idx, etf in enumerate(etfs):
                try:
                    upserted = update_single_etf(etf, session=session)
                    success_count += 1
                    self.stdout.write(
                        self.style.SUCCESS(
                            f"[{etf.ticker}] Updated {upserted} records "
                            f"(latest={etf.latest_price}, prev={etf.previous_close})."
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
