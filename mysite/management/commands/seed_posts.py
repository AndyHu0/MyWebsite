from django.core.management.base import BaseCommand

from mysite.models import Post

SAMPLE_POSTS = [
    {
        "title": "第一篇文章",
        "slug": "hello-django",
        "body": (
            "這篇文章記錄了 Django 的學習過程。\n\n"
            "從一個 Post 模型開始，把資料庫中的內容呈現在網頁上，每一篇文章都有自己的網址。"
        ),
    },
    {
        "title": "我的學習筆記",
        "slug": "learning-notes",
        "body": (
            "本課使用 Django 5.2 LTS、SQLite 與 Bootstrap 5.3.8 建立動態部落格。\n\n"
            "Model 負責資料結構與查詢、Template 負責畫面呈現、View 負責處理請求與回應。"
        ),
    },
    {
        "title": "換行與清單",
        "slug": "text-layout",
        "body": (
            "這篇文章用來測試段落換行與項目清單：\n\n"
            "- 建立專案與虛擬環境\n"
            "- 定義 Post 模型與套用 migration\n"
            "- 透過後台新增、修改與刪除文章"
        ),
    },
    {
        "title": "圖片與連結",
        "slug": "images-and-links",
        "body": (
            "這篇文章用來測試外部連結與圖片說明：\n\n"
            "參考文件：[Django 5.2 官方文件](https://docs.djangoproject.com/en/5.2/)\n\n"
            "> 使用外部圖片時，請確認來源為可直接回傳圖片的 HTTPS 網址，並留意圖片授權與 alt 替代文字。"
        ),
    },
    {
        "title": "Markdown 練習",
        "slug": "markdown-demo",
        "body": (
            "## 學習筆記\n\n"
            "這是一段 **粗體**。\n\n"
            "[Django](https://www.djangoproject.com/)\n\n"
            "- 建立專案\n"
            "- 定義模型\n"
            "- 輸出模板\n\n"
            "```python\n"
            "print(\"Hello, Django!\")\n"
            "```\n"
        ),
    },
]


class Command(BaseCommand):
    help = "建立簡報第 29 頁的 5 篇測試文章（已存在的 slug 會自動跳過）。"

    def handle(self, *args, **options):
        created_count = 0
        for item in SAMPLE_POSTS:
            _, created = Post.objects.get_or_create(
                slug=item["slug"],
                defaults={"title": item["title"], "body": item["body"]},
            )
            if created:
                created_count += 1
        self.stdout.write(
            self.style.SUCCESS(
                f"完成範例文章建立：新增 {created_count} 篇，目前共有 {Post.objects.count()} 篇文章。"
            )
        )
