from decimal import Decimal
import json
from unittest.mock import MagicMock, patch

import requests
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase, override_settings

from mysite.models import ETF
from mysite.services.ai_advisor import (
    is_leveraged_or_inverse,
    select_candidate_etfs,
)


def _mock_gemini_http_response(structured_obj: dict, status_code: int = 200):
    resp = MagicMock()
    resp.status_code = status_code
    resp.json.return_value = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": json.dumps(structured_obj, ensure_ascii=False),
                        }
                    ]
                }
            }
        ]
    }
    return resp


class AiAdvisorServiceAndAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_etfs")

    def setUp(self):
        cache.clear()

    def _sample_qa_payload(self):
        return {
            "mode": "qa",
            "profile": {
                "experience": "beginner",
                "goal": "balanced",
                "risk_level": "moderate",
                "funding_mode": "dca",
                "initial_amount": 0,
                "monthly_amount": 10_000,
                "years": 10,
                "reinvest_dividends": True,
                "extra_note": "我是大學生想穩健累積第一桶金",
            },
            "qa_transcript": [
                {
                    "question_id": "experience",
                    "question": "你目前對 ETF 投資的熟悉程度？",
                    "answer_value": "beginner",
                    "answer_label": "完全新手，還沒買過",
                },
                {
                    "question_id": "goal",
                    "question": "這次投入資金最主要的目標？",
                    "answer_value": "balanced",
                    "answer_label": "成長與領息／防禦兼顧",
                },
            ],
        }

    @override_settings(GEMINI_API_KEY="secret-test-key-123", GEMINI_MODEL="gemini-2.5-flash")
    def test_ai_status_never_exposes_api_key(self):
        resp = self.client.get("/api/ai/status/")
        self.assertEqual(resp.status_code, 200)
        body_text = resp.content.decode("utf-8")
        self.assertNotIn("secret-test-key-123", body_text)
        data = resp.json()
        self.assertTrue(data["configured"])
        self.assertEqual(data["model"], "gemini-2.5-flash")

    def test_candidate_selector_excludes_leveraged_and_inverse_etfs(self):
        # Review Focus #4: leveraged/inverse/futures ETFs with high volume must never enter beginner pool
        risky_specs = [
            ("00632R", "元大台灣50反1", ETF.Category.MARKET),
            ("00631L", "元大台灣50正2", ETF.Category.MARKET),
            ("00680L", "元大美債20正2", ETF.Category.BOND),
            ("00642U", "期元大S&P石油", ETF.Category.THEME),
        ]
        for tk, name, cat in risky_specs:
            etf = ETF.objects.create(
                ticker=tk,
                name=name,
                category=cat,
                exchange=ETF.Exchange.TWSE,
                issuer="元大投信",
                tracking_index="槓桿/反向指數",
                dividend_frequency=ETF.DividendFrequency.NONE,
                expense_ratio=Decimal("0.99"),
                dividend_yield=Decimal("0.00"),
                annual_return_1y=Decimal("40.00"),
                volatility_1y=Decimal("42.00"),
                aum_billion=Decimal("900.00"),
                avg_daily_volume=250_000,
                latest_price=Decimal("20.00"),
                previous_close=Decimal("19.80"),
                price_source=ETF.PriceSource.LIVE,
                summary="高風險交易型商品",
                overview_md="測試",
            )
            self.assertTrue(is_leveraged_or_inverse(etf))

        candidates = select_candidate_etfs()
        candidate_tickers = {e.ticker for e in candidates}
        for tk, _, _ in risky_specs:
            self.assertNotIn(tk, candidate_tickers)
        self.assertIn("0050", candidate_tickers)
        self.assertIn("006208", candidate_tickers)

    @override_settings(GEMINI_API_KEY="secret-key-xyz", GEMINI_MODEL="gemini-2.5-flash")
    @patch("mysite.services.ai_advisor.requests.Session.post")
    def test_recommend_qa_calls_gemini_via_header_and_repairs_hallucinated_ticker(
        self, mock_post
    ):
        # Review Focus #4: Gemini returns one valid ticker (006208) + one fabricated ticker (00999X)
        gemini_json = {
            "profile_summary": "投資新手，每月 10,000 元定期定額 10 年，追求成長與穩健兼顧。",
            "strategy_title": "低費用市值核心＋高息平衡配置",
            "recommended_etfs": [
                {
                    "ticker": "006208",
                    "weight_pct": 60,
                    "role": "核心成長",
                    "reason": "內扣費用率僅 0.24%，適合長期複利累積。",
                },
                {
                    "ticker": "00999X",
                    "weight_pct": 40,
                    "role": "虛構標的",
                    "reason": "測試防幻覺修正。",
                },
            ],
            "buying_method": {
                "approach_summary": "透過券商每月定期定額扣款，維持長期紀律。",
                "steps": [
                    "開立台股證券戶並設定每月固定扣款日。",
                    "依參考比例分配每月預算投入兩檔 ETF。",
                    "每半年檢視一次配置比例，不因短期漲跌停扣。",
                ],
                "pacing_tip": "若遇到市場修正可維持原定額扣款以平均成本。",
            },
            "expected_outcome": {
                "summary": "長期定期定額有助平滑波動，實際成果仍取決於市場週期。",
                "milestones": [
                    "前 3 年以累積股數與建立習慣為主。",
                    "第 5 年後複利與股息再投入效果逐漸顯著。",
                ],
            },
            "risk_reminders": [
                "台股權值股集中於半導體產業，景氣循環期仍有 15%～25% 回檔可能。",
                "本試算與解析僅供教學參考，不保證未來報酬。",
            ],
        }
        mock_post.return_value = _mock_gemini_http_response(gemini_json)

        resp = self.client.post(
            "/api/ai/recommend/",
            data=json.dumps(self._sample_qa_payload()),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        # Verify API key passed ONLY via x-goog-api-key header, never in URL
        called_url = mock_post.call_args.args[0]
        called_headers = mock_post.call_args.kwargs.get("headers", {})
        self.assertNotIn("key=", called_url)
        self.assertEqual(called_headers.get("x-goog-api-key"), "secret-key-xyz")
        self.assertNotIn("secret-key-xyz", resp.content.decode("utf-8"))

        # Verify hallucinated 00999X repaired and all returned tickers exist in DB
        self.assertEqual(data["source"], "gemini")
        self.assertTrue(data["auto_apply_simulation"])
        returned_tickers = [item["ticker"] for item in data["recommended_etfs"]]
        self.assertIn("006208", returned_tickers)
        self.assertNotIn("00999X", returned_tickers)
        self.assertEqual(len(returned_tickers), 2)
        for tk in returned_tickers:
            self.assertTrue(ETF.objects.filter(ticker=tk).exists())

        total_weight = sum(item["weight_pct"] for item in data["recommended_etfs"])
        self.assertEqual(total_weight, 100)
        self.assertIsNotNone(data["simulation_preview"]["combined_portfolio"])
        self.assertEqual(
            data["simulation_preview"]["combined_portfolio"]["total_invested"],
            1_200_000,
        )

    @override_settings(GEMINI_API_KEY="")
    def test_recommend_analyze_simulation_preserves_user_tickers_without_auto_apply(self):
        payload = {
            "mode": "analyze_simulation",
            "simulation": {
                "tickers": ["0050", "00679B"],
                "mode": "historical",
                "invest_type": "dca",
                "initial_amount": 0,
                "monthly_amount": 5_000,
                "years": 3,
                "reinvest_dividends": True,
            },
        }
        resp = self.client.post(
            "/api/ai/recommend/",
            data=json.dumps(payload),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["mode"], "analyze_simulation")
        self.assertFalse(data["auto_apply_simulation"])
        self.assertEqual(
            [item["ticker"] for item in data["recommended_etfs"]],
            ["0050", "00679B"],
        )
        self.assertEqual(data["simulation_preview"]["mode"], "historical")

    def test_recommend_fallback_on_missing_key_timeout_and_bad_json(self):
        # 1. Missing API key
        with override_settings(GEMINI_API_KEY=""):
            resp_empty = self.client.post(
                "/api/ai/recommend/",
                data=json.dumps(self._sample_qa_payload()),
                content_type="application/json",
            )
            self.assertEqual(resp_empty.status_code, 200)
            d1 = resp_empty.json()
            self.assertEqual(d1["source"], "fallback")
            self.assertGreaterEqual(len(d1["recommended_etfs"]), 2)
            self.assertTrue(d1["buying_method"]["steps"])
            self.assertTrue(d1["risk_reminders"])
            self.assertIsNotNone(d1["simulation_preview"])

        # 2. Upstream timeout
        cache.clear()
        with override_settings(GEMINI_API_KEY="k"), patch(
            "mysite.services.ai_advisor.requests.Session.post",
            side_effect=requests.Timeout("timeout"),
        ):
            resp_to = self.client.post(
                "/api/ai/recommend/",
                data=json.dumps(self._sample_qa_payload()),
                content_type="application/json",
            )
            self.assertEqual(resp_to.status_code, 200)
            self.assertEqual(resp_to.json()["source"], "fallback")

        # 3. Upstream HTTP 429 & malformed JSON
        cache.clear()
        bad_resp = MagicMock()
        bad_resp.status_code = 429
        bad_resp.json.return_value = {"error": {"message": "quota exceeded"}}
        with override_settings(GEMINI_API_KEY="k"), patch(
            "mysite.services.ai_advisor.requests.Session.post",
            return_value=bad_resp,
        ):
            resp_429 = self.client.post(
                "/api/ai/recommend/",
                data=json.dumps(self._sample_qa_payload()),
                content_type="application/json",
            )
            self.assertEqual(resp_429.status_code, 200)
            self.assertEqual(resp_429.json()["source"], "fallback")

    @override_settings(GEMINI_API_KEY="k")
    @patch("mysite.services.ai_advisor.requests.Session.post")
    def test_followup_endpoint_success_fallback_and_validation(self, mock_post):
        # Empty question -> 400
        resp_empty = self.client.post(
            "/api/ai/followup/",
            data=json.dumps({"question": "   "}),
            content_type="application/json",
        )
        self.assertEqual(resp_empty.status_code, 400)

        # Overlong >300 chars -> 400
        resp_long = self.client.post(
            "/api/ai/followup/",
            data=json.dumps({"question": "問" * 301}),
            content_type="application/json",
        )
        self.assertEqual(resp_long.status_code, 400)

        # Valid Gemini response
        mock_post.return_value = _mock_gemini_http_response(
            {
                "answer": "預算減半時仍可維持原本比例，透過券商零股定期定額即可執行。",
                "key_points": [
                    "大多數台股券商定期定額最低 NT$1,000 起。",
                    "維持原比例更能保持風險分散效果。",
                ],
            }
        )
        resp_ok = self.client.post(
            "/api/ai/followup/",
            data=json.dumps(
                {
                    "question": "如果每月預算減半怎麼調整？",
                    "recommendation_summary": "006208 (60%) + 00878 (40%)",
                    "history": [],
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(resp_ok.status_code, 200)
        d_ok = resp_ok.json()
        self.assertEqual(d_ok["source"], "gemini")
        self.assertIn("定期定額", d_ok["answer"])
        self.assertEqual(len(d_ok["key_points"]), 2)

        # Fallback when API key unset
        cache.clear()
        with override_settings(GEMINI_API_KEY=""):
            resp_fb = self.client.post(
                "/api/ai/followup/",
                data=json.dumps(
                    {
                        "question": "除息前後進場有差嗎？",
                        "recommendation_summary": "006208 + 00878",
                    }
                ),
                content_type="application/json",
            )
            self.assertEqual(resp_fb.status_code, 200)
            self.assertEqual(resp_fb.json()["source"], "fallback")
            self.assertTrue(resp_fb.json()["answer"])

    @override_settings(GEMINI_API_KEY="", AI_RATE_LIMIT_PER_10MIN=2)
    def test_ai_rate_limit_returns_429(self):
        payload = json.dumps(self._sample_qa_payload())
        r1 = self.client.post("/api/ai/recommend/", data=payload, content_type="application/json")
        r2 = self.client.post("/api/ai/recommend/", data=payload, content_type="application/json")
        r3 = self.client.post("/api/ai/recommend/", data=payload, content_type="application/json")
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r3.status_code, 429)
        self.assertIn("error", r3.json())
