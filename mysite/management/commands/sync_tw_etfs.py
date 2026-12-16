from django.core.management.base import BaseCommand, CommandError

from mysite.services.tw_market_sync import SyncError, sync_all_tw_etfs


class Command(BaseCommand):
    help = "Sync all listed (TWSE) and OTC (TPEx) Taiwan ETFs from official OpenAPI endpoints."

    def handle(self, *args, **options):
        try:
            result = sync_all_tw_etfs()
        except SyncError as exc:
            raise CommandError(f"同步台股 ETF 失敗：{exc}") from exc

        self.stdout.write(
            self.style.SUCCESS(
                "Taiwan ETF sync complete: "
                f"created={result['created']}, "
                f"updated={result['updated']}, "
                f"skipped={result['skipped']}, "
                f"total={result['total']}."
            )
        )
