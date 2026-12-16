from django.db import IntegrityError
from django.test import TestCase
from django.urls import reverse

from .models import Post
from .templatetags.markdown_extras import render_markdown


class PostAndBlogTests(TestCase):
    def test_homepage_empty_list(self):
        response = self.client.get(reverse("mysite:home"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "目前還沒有文章。")

    def test_homepage_with_posts_and_autoescape(self):
        Post.objects.create(
            title="第一篇文章",
            slug="hello-django",
            body="<script>alert(1)</script> Django 學習筆記",
        )
        response = self.client.get(reverse("mysite:home"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "第一篇文章")
        self.assertContains(
            response, reverse("mysite:post-detail", kwargs={"slug": "hello-django"})
        )
        self.assertNotContains(response, "<script>alert(1)</script>")
        self.assertContains(response, "&lt;script&gt;")

    def test_post_detail_200_and_404(self):
        Post.objects.create(
            title="Markdown 練習",
            slug="markdown-demo",
            body="## 學習筆記\n\n- 建立專案\n- 定義模型\n\n```python\nprint('Hello, Django!')\n```",
        )
        ok_resp = self.client.get(
            reverse("mysite:post-detail", kwargs={"slug": "markdown-demo"})
        )
        self.assertEqual(ok_resp.status_code, 200)
        self.assertContains(ok_resp, "<h2>學習筆記</h2>", html=True)
        self.assertContains(ok_resp, "<li>建立專案</li>", html=True)
        self.assertContains(ok_resp, "<pre><code")

        not_found = self.client.get(
            reverse("mysite:post-detail", kwargs={"slug": "does-not-exist"})
        )
        self.assertEqual(not_found.status_code, 404)

    def test_duplicate_slug_not_allowed(self):
        Post.objects.create(title="文章一", slug="same-slug", body="內容一")
        with self.assertRaises(IntegrityError):
            Post.objects.create(title="文章二", slug="same-slug", body="內容二")

    def test_markdown_sanitizes_dangerous_input(self):
        payload = (
            "## 標題\n\n"
            "<script>alert('xss')</script>\n"
            "<img src='https://example.com/a.jpg' onerror='alert(1)' alt='pic'>\n"
            "[bad](javascript:alert(1))\n"
            "[Django](https://www.djangoproject.com/)\n"
        )
        output = str(render_markdown(payload))
        self.assertIn("<h2>標題</h2>", output)
        self.assertNotIn("<script", output)
        self.assertNotIn("onerror", output)
        self.assertNotIn("javascript:", output)
        self.assertIn('href="https://www.djangoproject.com/"', output)
        self.assertIn("nofollow", output)
        self.assertIn("noopener", output)
        self.assertIn("noreferrer", output)
