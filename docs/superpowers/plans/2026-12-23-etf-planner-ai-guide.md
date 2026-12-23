# Taiwan ETF Beginner Guide, Investment Simulator & Gemini AI Advisor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a beginner-friendly Taiwan ETF guide (`/guide`), a dual-mode investment amount & time comparison simulator (future projection + 1–3y historical backtest with optional portfolio weights), and a zero-latency adaptive branching Q&A powered by Google Gemini API (`/planner`) while ensuring seamless deployment on the course Ubuntu server (`~/www/site/` + `~/bin/deploy-django`).

**Architecture:** Backend logic lives in two focused pure-Python Django service modules (`mysite/services/simulator.py` and `mysite/services/ai_advisor.py`) using only stdlib + `requests`, backed by 3-year historical `PriceRecord` support in `market_data.py` and `seed_etfs.py`. Frontend adds two focused React pages (`GuidePage`, `PlannerPage`) plus modular Q&A/chart components (`advisorQuestions.ts`, `AdvisorWizard`, `AiResultPanel`, `SimulationChart`) and upgrades existing `PriceChart`/`CompareChart` with 3M/1Y/3Y range selectors.

**Tech Stack:** Django 5.2.18, Python 3.11+, SQLite, `requests`, React 19, TypeScript 5.7, Vite 6, Chart.js 4, Vitest 3.

**Spec:** [docs/superpowers/specs/2026-12-23-etf-planner-ai-guide-design.md](../specs/2026-12-23-etf-planner-ai-guide-design.md)

---

## Global Constraints

- Zero new Python third-party packages in `requirements.txt` (no `pandas`, `numpy`, `scipy`, DRF, or `google-genai` SDK); keep GCP `e2-micro` (1 GB RAM) and course Ubuntu (`~/bin/deploy-django`) lightweight.
- `manage.py` and `requirements.txt` remain at repo root; `DJANGO_SETTINGS_MODULE=course_settings` compatibility preserved; `manage.py check` must produce zero warnings.
- Never expose `GEMINI_API_KEY` to frontend bundles, API responses, error messages, or URL query strings (pass exclusively via `x-goog-api-key` HTTP header).
- Never compute a single total ETF score or universal ranking; preserve the 4 independent traffic-light dimensions and Taiwan red-up/green-down convention.
- Every AI response and future projection must present educational/simulation disclaimers and never claim guaranteed returns; all compounding/backtest math runs on the Django backend.
- Built frontend assets (`frontend/dist/`) are committed to Git so Ubuntu servers run without Node.js.
- All existing backend (`mysite/tests/`) and frontend (`frontend/src/utils/filterEtfs.test.ts`) tests must remain green.

## Review Focus

1. **Boolean/malformed JSON numeric inputs on `POST /api/simulate/`** (e.g., `initial_amount: true`, `years: true`, NaN/string, >32 KB body): Python treats `bool` as `int`; validator must explicitly reject booleans and invalid JSON with HTTP `400` (and oversized bodies with `413`). Pinned in Task 2.
2. **Mixed `is_demo=True` and `is_demo=False` `PriceRecord` rows in historical backtest**: After `seed_etfs` + `sync_tw_etfs` without `update_etf_prices`, an ETF has 756 demo rows and 1–2 real rows; backtester must never concatenate them (use live-only if ≥ 20 rows, else demo-only if ≥ 20 rows, else mark unavailable). Pinned in Task 2.
3. **High-yield / bond ETF non-reinvestment math (`00679B` base case; `0056` conservative case)**: When `dividend_yield > total_return`, clamping `r_price` upward breaks monotonicity; exact `(1+r)/(1+y)-1` decomposition must keep `reinvest_dividends=True` ending wealth ≥ `reinvest_dividends=False` for all `r >= 0`. Pinned in Task 2.
4. **Leveraged/inverse ETFs (`00632R`, `00631L`) & Gemini ticker hallucinations**: High-volume inverse/2x ETFs must be excluded from beginner candidate pools, and any non-existent or out-of-pool ticker returned by Gemini must be stripped/repaired against SQLite before returning. Pinned in Task 3.
5. **Back-tracking across branches in adaptive Q&A**: Changing an earlier branch answer (`Q1` or `Q3`) must discard answers belonging to the abandoned branch so stale answers never leak into `qa_transcript` or `profile.reinvest_dividends`. Pinned in Task 4.

---

## File Structure Map

| File | Action | Responsibility |
| :--- | :--- | :--- |
| `mblog/settings.py` | Modify | Pure-Python `.env` autoloader (`os.environ.setdefault`), conditional `STATICFILES_DIRS`, Gemini/rate-limit settings |
| `.env.example` | Create | Documented environment variable template for Ubuntu & GCP |
| `mysite/services/market_data.py` | Modify | Parameterized Yahoo `range` (`3mo`/`1y`/`2y`/`3y`/`5y`, default `3y`) + live 1Y return/volatility recalculation when ≥ 200 live rows |
| `mysite/management/commands/update_etf_prices.py` | Modify | Add `--range` and `--top N` CLI flags |
| `mysite/management/commands/seed_etfs.py` | Modify | Expand 8 seeded ETFs to ~756 trading days (3 years) with ex-dividend `close_price` vs `adj_close_price` separation |
| `mysite/services/simulator.py` | Create | Future projection (base/conservative/optimistic, multi-horizon table, optional weighted `combined_portfolio`) + 1–3y historical backtest |
| `mysite/services/ai_advisor.py` | Create | Candidate ETF pool filtering, Gemini REST client (`x-goog-api-key` + `responseSchema`), post-validation, rule-based fallback, IP rate limiter, follow-up Q&A |
| `mysite/views.py`, `mysite/urls.py` | Modify | Wire `POST /api/simulate/`, `GET /api/ai/status/`, `POST /api/ai/recommend/`, `POST /api/ai/followup/` with JSON size & content-type guards |
| `mysite/tests/test_market_data.py`, `test_simulator.py`, `test_ai_advisor.py` | Modify/Create | Comprehensive Django unit & API tests |
| `frontend/src/types/etf.ts`, `api/etfApi.ts`, `utils/format.ts` | Modify | Shared TypeScript interfaces, POST API helpers, TWD currency formatters |
| `frontend/src/data/advisorQuestions.ts` & `.test.ts` | Create | Declarative 5-step branching Q&A engine + Vitest suite |
| `frontend/src/components/Icons.tsx` | Modify | Add guide, AI sparkles, and calculator icons |
| `frontend/src/components/PriceChart.tsx`, `CompareChart.tsx` | Modify | Add `3個月 / 1年 / 3年` switcher (default `3個月`) with dynamic titles & exact client-side 0% rebasing |
| `frontend/src/pages/GuidePage.tsx` | Create | Beginner "認識 ETF" page (`/guide`) |
| `frontend/src/components/SimulationChart.tsx`, `AdvisorWizard.tsx`, `AiResultPanel.tsx` | Create | Dark-panel simulation Chart.js component, branching Q&A wizard, AI structured recommendation & 3-turn follow-up panel |
| `frontend/src/pages/PlannerPage.tsx` | Create | Combined `/planner` page linking Q&A/AI results bidirectionally with the future/historical simulator |
| `frontend/src/pages/OverviewPage.tsx`, `DetailPage.tsx`, `ComparePage.tsx`, `App.tsx`, `styles/app.css` | Modify | Navigation routes, beginner banner, cross-links to `/planner`, and warm-paper styles |
| `DEPLOY_UBUNTU.md`, `DEPLOY_GCP.md` | Create/Modify | Course Ubuntu (`ubuntu-deploy-zh.pptx`) & GCP deployment guides |

---

### Task 1: Environment Portability, `.env` Autoloader & 3-Year Historical Data Pipeline

**Files:**
- Modify: `mblog/settings.py:13-143`
- Create: `.env.example`
- Modify: `mysite/services/market_data.py:1-196`
- Modify: `mysite/management/commands/update_etf_prices.py:1-57`
- Modify: `mysite/management/commands/seed_etfs.py:1-451`
- Test: `mysite/tests/test_market_data.py`

**Interfaces:**
- Consumes: `ETF`, `PriceRecord` from `mysite/models.py`.
- Produces:
  - `mblog.settings`: `GEMINI_API_KEY: str`, `GEMINI_MODEL: str` (default `"gemini-2.5-flash"`), `AI_RATE_LIMIT_PER_10MIN: int` (default `10`).
  - `mysite.services.market_data.ALLOWED_RANGES = ("3mo", "1y", "2y", "3y", "5y")`, `DEFAULT_RANGE = "3y"`.
  - `fetch_yahoo_chart(symbol: str, session: requests.Session | None = None, *, range_str: str = DEFAULT_RANGE) -> dict`.
  - `update_single_etf(etf: ETF, session: requests.Session | None = None, *, range_str: str = DEFAULT_RANGE) -> int`.
  - `seed_etfs` command producing ~756 demo weekdays per seeded ETF with `adj_close_price >= close_price` drift reflecting dividend frequency/yield.

- [ ] **Step 1: Set up local Python virtual environment (if `.venv` absent) and verify baseline tests pass**

Run:
```powershell
if (-not (Test-Path .venv)) { python -m venv .venv }; .\.venv\Scripts\python.exe -m pip install -r requirements.txt; .\.venv\Scripts\python.exe manage.py test
```
Expected: All existing Django tests pass (`OK`).

- [ ] **Step 2: Write failing tests in `mysite/tests/test_market_data.py`**

Add tests to `MarketDataServiceTests`:
1. `test_fetch_yahoo_chart_supports_valid_range_and_rejects_invalid_range`: verifies `range=3y` is used by default, `range=1y` formats URL with `range=1y&interval=1d`, and invalid `range_str="10y"` raises `MarketDataError`.
2. `test_update_single_etf_recalculates_1y_return_and_volatility_when_200_plus_live_rows`: mocks 260 live daily records with known upward drift and oscillation; asserts `etf.annual_return_1y` and `etf.volatility_1y` are updated away from placeholder `Decimal("0.00")` / `Decimal("15.00")` to realistic calculated values.
3. `test_update_etf_prices_command_top_and_range_options`: creates 3 ETFs with distinct `avg_daily_volume`, runs `call_command("update_etf_prices", top=2, range="1y")`, asserts only top 2 ETFs were fetched with `range_str="1y"`.
4. `test_seed_etfs_generates_three_years_with_adj_close_separation`: runs `call_command("seed_etfs")`, asserts `0050` and `0056` each have `>= 700` `PriceRecord` rows spanning `>= 1000` calendar days, and `0056` earliest `adj_close_price < close_price` (reflecting reinvested past dividends relative to latest price).

- [ ] **Step 3: Run new tests to verify they fail**

Run: `.\.venv\Scripts\python.exe manage.py test mysite.tests.test_market_data -v 2`
Expected: FAIL (new kwargs/options/3-year length not yet implemented).

- [ ] **Step 4: Implement settings portability, `.env.example`, `market_data.py`, `update_etf_prices.py`, and 3-year `seed_etfs.py`**

1. In `mblog/settings.py`:
   - Add helper `_load_dotenv(env_path: Path)` that ignores blank lines and `#` comments, parses `KEY=VALUE` (stripping matching single/double quotes), and calls `os.environ.setdefault(key, value)` before reading env vars.
   - Set `STATICFILES_DIRS = [BASE_DIR / "static"] if (BASE_DIR / "static").is_dir() else []` so `manage.py check` emits 0 warnings.
   - Add `GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()`, `GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"`, and `AI_RATE_LIMIT_PER_10MIN = max(1, int(os.environ.get("AI_RATE_LIMIT_PER_10MIN", "10")))` (with safe fallback on invalid int).
2. Create `.env.example` documenting `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_RATE_LIMIT_PER_10MIN`.
3. In `mysite/services/market_data.py`:
   - Parameterize `YAHOO_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range={range_str}&interval=1d"` with `ALLOWED_RANGES = ("3mo", "1y", "2y", "3y", "5y")` and `DEFAULT_RANGE = "3y"`.
   - In `update_single_etf`, call `fetch_yahoo_chart(etf.yahoo_symbol, session=session)` when `range_str == DEFAULT_RANGE` (preserving existing test mocks with signature `(symbol, session=None)`) and pass `range_str=range_str` otherwise.
   - After upserting live rows, query `PriceRecord.objects.filter(etf=etf, is_demo=False).order_by("trade_date")`: if `len(live_rows) >= 200`, take the trailing window up to 252 trading days (or ~365 calendar days), compute `annual_return_1y = ((last_adj / first_adj) - 1) * 100` (clamped `-99.99` to `999.99`) and annualized sample std dev of daily `adj_close` log/simple returns `* sqrt(252) * 100` (clamped `0.00` to `200.00`), updating `etf.annual_return_1y` and `etf.volatility_1y`.
4. In `mysite/management/commands/update_etf_prices.py`:
   - Add `--range` (choices `ALLOWED_RANGES`, default `DEFAULT_RANGE`) and `--top` (optional positive `int`; when set, order queryset by `-avg_daily_volume`, `-aum_billion`, `ticker` and slice `[:top]`).
5. In `mysite/management/commands/seed_etfs.py`:
   - Expand `_generate_demo_series` to generate 756 weekdays (~3 years ending at `today`), deriving daily drift from `annual_return_1y` and wave amplitude from `volatility_1y` anchored at `base_price` on the last day, and computing backward-adjusted `adj_close_price` using `dividend_yield` (so latest day `adj_close == close`, while older days are discounted by `(1 + yield)^(-years_remaining)` to accurately reflect dividend reinvestment!).

- [ ] **Step 5: Run tests and `manage.py check` to verify pass**

Run: `.\.venv\Scripts\python.exe manage.py check; .\.venv\Scripts\python.exe manage.py test`
Expected: `System check identified no issues (0 silenced).` and all tests PASS.

- [ ] **Step 6: Commit**

```powershell
git add mblog/settings.py .env.example mysite/services/market_data.py mysite/management/commands/update_etf_prices.py mysite/management/commands/seed_etfs.py mysite/tests/test_market_data.py
git commit -m "feat: add dotenv autoloader and upgrade historical ETF data pipeline to 3 years"
```

---

### Task 2: Investment Amount & Time Comparison Engine (`simulator.py` + `POST /api/simulate/`)

**Files:**
- Create: `mysite/services/simulator.py`
- Modify: `mysite/views.py` (add JSON body helper `_parse_json_body` and `@csrf_exempt` `api_simulate`)
- Modify: `mysite/urls.py` (add `path("api/simulate/", views.api_simulate, name="api-simulate")`)
- Test: `mysite/tests/test_simulator.py`

**Interfaces:**
- Consumes: `ETF`, `PriceRecord` from `mysite/models.py`.
- Produces:
  - `SimulationError(Exception)` (with `.status_code = 400`).
  - `CATEGORY_GROSS_ANCHOR: dict[str, float]` (`market: 8.5, dividend: 7.2, bond: 4.5, theme: 9.5`).
  - `validate_simulation_payload(payload: dict) -> dict` returning normalized `{tickers, weights, mode, invest_type, initial_amount, monthly_amount, years, reinvest_dividends}`.
  - `simulate_future(etfs: list[ETF], *, invest_type: str, initial_amount: int, monthly_amount: int, years: int, reinvest_dividends: bool, weights: dict[str, float] | None = None) -> dict`.
  - `simulate_historical(etfs: list[ETF], *, invest_type: str, initial_amount: int, monthly_amount: int, years: int, reinvest_dividends: bool, weights: dict[str, float] | None = None) -> dict`.
  - `run_simulation(payload: dict) -> dict` (validates, fetches ETFs, dispatches to future/historical).
  - HTTP `POST /api/simulate/` returning `200` JSON with `{mode, params, series, summaries, horizon_table, combined_portfolio, unavailable_tickers, window_note, disclaimer}` (with `horizon_table` populated in future mode and `unavailable_tickers`/`window_note` populated in historical mode).

- [ ] **Step 1: Write failing tests in `mysite/tests/test_simulator.py`**

Include tests covering:
1. `test_future_simulation_lump_sum_dca_and_both_totals`: verifies `total_invested` equals `initial_amount` (`lump_sum`), `monthly_amount * years * 12` (`dca`), and `initial_amount + monthly_amount * years * 12` (`both`), plus `conservative <= base <= optimistic` ending values and `horizon_table` includes `[1, 3, 5, 10]` (plus `20` when `years=20`).
2. `test_future_reinvest_monotonicity_for_high_yield_and_bond_etfs` (**Review Focus #3**): runs `simulate_future` on seeded `00679B`, `0056`, `00919`, `00713` for 10 years (`dca=10000`) with `reinvest_dividends=True` vs `False`; asserts `ending_value_base(reinvest) >= ending_value_base(no_reinvest)` AND `ending_value_conservative(reinvest) >= ending_value_conservative(no_reinvest)` for every one of them.
3. `test_future_lower_expense_ratio_outperforms_higher_expense_peer`: compares `006208` (`0.24%`) vs `0050` (`0.43%`) over 10 years; verifies `006208` has higher `assumed_annual_return_pct` and higher base ending value.
4. `test_future_weighted_combined_portfolio`: passes `weights={"006208": 60, "00878": 40}`; verifies `combined_portfolio` exists, `total_invested` matches single-budget total, and `ending_value_base` equals `0.6 * v(006208) + 0.4 * v(00878)` within rounding tolerance.
5. `test_historical_backtest_exact_dca_and_max_drawdown`: creates deterministic `PriceRecord` rows across 25 trading days (spanning 2 calendar months with a mid-period drop); verifies exact share count, `total_invested`, `ending_value`, and `max_drawdown_pct < 0`.
6. `test_historical_backtest_never_mixes_demo_and_live_records` (**Review Focus #2**): creates an ETF with 30 `is_demo=True` rows at price `100` AND 2 `is_demo=False` rows at price `250` (simulating `seed_etfs` + `sync_tw_etfs`); asserts historical backtest uses ONLY the 30 demo rows (`record_source == "demo"`) with zero cliff from price `250`; then verifies when 25 `is_demo=False` rows exist, it uses ONLY live rows (`record_source == "live"`).
7. `test_historical_unavailable_ticker_handled_gracefully`: combines one ETF with 3-year records and one ETF with only 2 records; asserts `unavailable_tickers` lists the short ETF while the valid ETF still returns full backtest data.
8. `test_api_simulate_validation_rejects_booleans_bad_json_and_oversized_body` (**Review Focus #1**): calls `POST /api/simulate/` with `{"tickers":["0050"],"mode":"future","invest_type":"lump_sum","initial_amount":true,"monthly_amount":0,"years":5}` → `400`; `years: true` → `400`; invalid JSON → `400`; GET → `405`; body > 32 KB → `413`; nonexistent ticker → `400`; `tickers` length 5 → `400`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\python.exe manage.py test mysite.tests.test_simulator -v 2`
Expected: FAIL (`ModuleNotFoundError: No module named 'mysite.services.simulator'`).

- [ ] **Step 3: Implement `mysite/services/simulator.py`, `api_simulate` in `mysite/views.py`, and route in `mysite/urls.py`**

Key formulas & rules from spec §5.4:
- Reject booleans explicitly in integer validation (`isinstance(val, bool) or not isinstance(val, int)`).
- Future mode:
  - `blended = 0.70 * anchor + 0.30 * float(etf.annual_return_1y)` → clamp `[2.5, 13.5]` → `base_rate = max(1.0, clamped - float(etf.expense_ratio))` (in %, divide by 100 for compounding).
  - `spread = clamp(float(etf.volatility_1y) * 0.20, 1.2, 3.8)` → `conservative_rate = max(0.0, base_rate - spread)`, `optimistic_rate = min(16.5, base_rate + spread)`.
  - For `reinvest_dividends=False`: `y = clamp(float(etf.dividend_yield), 0.0, 10.0) / 100.0`, `r_price = (1.0 + r) / (1.0 + y) - 1.0`, `p_m = (1.0 + r_price) ** (1 / 12) - 1.0`, `d_m = (1.0 + y) ** (1 / 12) - 1.0`; each month add contribution, accumulate `portfolio * d_m` to `cash_dividends`, update `portfolio *= (1.0 + p_m)`, total wealth = `portfolio + cash_dividends`.
  - Sample timeline points cleanly (monthly for `years <= 5`, every 2–3 months for `years > 5`, always including month `0` and month `years * 12`).
- Historical mode:
  - Strict live-only (`>= 20` `is_demo=False`) else demo-only (`>= 20` `is_demo=True`) else `unavailable_tickers`.
  - Compute common trading date intersection, slice last `years * 365` days from latest common date, track running peak for `max_drawdown_pct`, decimate to ≤ 150 points preserving first & last dates.
- Views: add `_parse_json_body(request, max_bytes=32768)` returning `(data, error_response)` so `api_simulate`, `api_ai_recommend`, and `api_ai_followup` share identical body-size (`413`) and JSON-parsing (`400`) protection.

- [ ] **Step 4: Run test suite to verify pass**

Run: `.\.venv\Scripts\python.exe manage.py test mysite.tests.test_simulator mysite.tests.test_api -v 2`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add mysite/services/simulator.py mysite/views.py mysite/urls.py mysite/tests/test_simulator.py
git commit -m "feat: add future and historical Taiwan ETF investment simulator API"
```

---

### Task 3: Google Gemini AI Advisor, Rule-Based Fallback & Rate-Limited Endpoints (`ai_advisor.py`)

**Files:**
- Create: `mysite/services/ai_advisor.py`
- Modify: `mysite/views.py` (add `api_ai_status`, `@csrf_exempt` `api_ai_recommend`, `@csrf_exempt` `api_ai_followup`)
- Modify: `mysite/urls.py` (wire `api/ai/status/`, `api/ai/recommend/`, `api/ai/followup/`)
- Test: `mysite/tests/test_ai_advisor.py`

**Interfaces:**
- Consumes: `ETF` from `mysite/models.py`, `evaluate_etf` from `mysite/evaluation.py`, `simulate_future`, `simulate_historical`, `run_simulation` from `mysite/services/simulator.py`.
- Produces:
  - `get_ai_status() -> dict` (`{"configured": bool, "model": str}`).
  - `is_leveraged_or_inverse(etf: ETF) -> bool`.
  - `select_candidate_etfs(extra_tickers: list[str] | None = None, limit: int = 14) -> list[ETF]`.
  - `recommend_etfs(payload: dict, *, client_ip: str, session: requests.Session | None = None) -> dict` returning `{source: "gemini" | "fallback", model: str, notice: str | None, mode: "qa" | "analyze_simulation", auto_apply_simulation: bool, profile_summary: str, strategy_title: str, recommended_etfs: [...], buying_method: {approach_summary, steps, pacing_tip}, expected_outcome: {summary, milestones}, risk_reminders: [...], suggested_simulation: {tickers, weights, invest_type, initial_amount, monthly_amount, years, reinvest_dividends}, simulation_preview: dict, disclaimer: str}`.
  - `answer_followup(payload: dict, *, client_ip: str, session: requests.Session | None = None) -> dict` returning `{source: "gemini" | "fallback", answer: str, key_points: list[str], notice: str | None, disclaimer: str}`.
  - HTTP `GET /api/ai/status/`, `POST /api/ai/recommend/`, `POST /api/ai/followup/` (returns `429` JSON on rate limit exceeded).

- [ ] **Step 1: Write failing tests in `mysite/tests/test_ai_advisor.py`**

Include tests covering:
1. `test_ai_status_never_exposes_api_key`: with `override_settings(GEMINI_API_KEY="secret-test-key-123")`, calls `GET /api/ai/status/`, asserts `configured=True`, `model="gemini-2.5-flash"`, and `"secret-test-key-123"` does NOT appear anywhere in response body.
2. `test_candidate_selector_excludes_leveraged_and_inverse_etfs` (**Review Focus #4**): creates high-volume `00632R` (`元大台灣50反1`), `00631L` (`元大台灣50正2`), `00680L` (`元大美債20正2`), and `00642U` (`期元大S&P石油`); asserts none appear in `select_candidate_etfs()`.
3. `test_recommend_qa_calls_gemini_via_header_and_repairs_hallucinated_ticker` (**Review Focus #4**): mocks `requests.Session.post` returning structured JSON containing one real ticker (`006208`) and one fabricated ticker (`00999X`); asserts `x-goog-api-key` header is set (and `?key=` is NOT in URL), `00999X` is stripped/repaired with a valid DB ticker, weights sum to `100`, `auto_apply_simulation=True`, `source="gemini"`, and `simulation_preview` contains backend-computed `combined_portfolio` and `summaries`.
4. `test_recommend_analyze_simulation_preserves_user_tickers_without_auto_apply`: sends `mode="analyze_simulation"` with `tickers=["0050", "00679B"]` and `sim_mode="historical"`; asserts `auto_apply_simulation=False`, returned `recommended_etfs` tickers stay locked to `["0050", "00679B"]`, and `simulation_preview["mode"] == "historical"`.
5. `test_recommend_fallback_on_missing_key_timeout_and_bad_json`: tests empty `GEMINI_API_KEY`, `requests.Timeout`, HTTP `429`, and invalid JSON from Gemini; asserts all return HTTP `200` with `source="fallback"`, valid non-empty `recommended_etfs` (all existing DB tickers), `buying_method.steps`, `risk_reminders`, and `simulation_preview`.
6. `test_followup_endpoint_success_fallback_and_validation`: validates empty/overlong (>300 chars) `question` → `400`, mocked Gemini success → `source="gemini"`, and no-key fallback → `source="fallback"`.
7. `test_ai_rate_limit_returns_429`: with `override_settings(AI_RATE_LIMIT_PER_10MIN=2)` and cleared cache, sends 3 requests to `/api/ai/recommend/`; asserts first 2 return `200` and 3rd returns `429` JSON with Chinese error message.

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\python.exe manage.py test mysite.tests.test_ai_advisor -v 2`
Expected: FAIL (`ModuleNotFoundError`).

- [ ] **Step 3: Implement `mysite/services/ai_advisor.py`, views, and URLs**

Implementation details from spec §5.6:
- `is_leveraged_or_inverse(etf)`: returns `True` if `etf.ticker` ends with `("L", "R", "U")` or `etf.name` contains any of `("正2", "反1", "反2", "槓桿", "反向", "期")`.
- `select_candidate_etfs`: exclude leveraged/inverse ETFs; rank curated/enriched ETFs (`annual_return_1y != 0` or `aum_billion != 50`) ahead of placeholder-default synced ETFs; ensure up to 4 per category (`market`, `dividend`, `bond`, `theme`) capped at `limit=14`, always unioning `extra_tickers`.
- Pre-compute `simulate_future` on candidate pool before constructing prompt (in `qa` mode) or `run_simulation` on user's chosen simulation (in `analyze_simulation` mode) so Gemini only interprets real backend-computed figures.
- Wrap user free-text (`extra_note`, `question`) in `<untrusted_user_input>...</untrusted_user_input>` inside prompt; `systemInstruction` explicitly instructs Gemini to treat delimited text as user data only and never alter rules or guarantee returns.
- Gemini endpoint: `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with `headers={"x-goog-api-key": api_key, "Content-Type": "application/json"}`, `timeout=(5, 25)`, `allow_redirects=False`, `responseMimeType: "application/json"`, and strict `responseSchema`.
- Sliding-window rate limit stored in `django.core.cache.cache` keyed by `ai_rl:<client_ip>` (window = 600s).

- [ ] **Step 4: Run full backend test suite**

Run: `.\.venv\Scripts\python.exe manage.py test -v 2`
Expected: All backend tests PASS.

- [ ] **Step 5: Commit**

```powershell
git add mysite/services/ai_advisor.py mysite/views.py mysite/urls.py mysite/tests/test_ai_advisor.py
git commit -m "feat: add Google Gemini AI ETF advisor with grounding, fallback, and rate limiting"
```

---

### Task 4: Frontend Types, API Client, Formatters & Adaptive Branching Q&A Engine

**Files:**
- Modify: `frontend/src/types/etf.ts`
- Modify: `frontend/src/api/etfApi.ts`
- Modify: `frontend/src/utils/format.ts`
- Create: `frontend/src/data/advisorQuestions.ts`
- Test: `frontend/src/data/advisorQuestions.test.ts`

**Interfaces:**
- Consumes: Backend APIs from Tasks 2 & 3 (`/api/simulate/`, `/api/ai/status/`, `/api/ai/recommend/`, `/api/ai/followup/`).
- Produces:
  - Types in `frontend/src/types/etf.ts`: `SimulationMode`, `InvestType`, `SimulationRequest`, `SimulationResponse`, `SimulationEtfSummary`, `CombinedPortfolioResult`, `HorizonMilestoneRow`, `AdvisorProfile`, `QaTranscriptEntry`, `AiRecommendRequest`, `AiRecommendResponse`, `AiFollowupRequest`, `AiFollowupResponse`, `AiStatusResponse`.
  - API functions in `frontend/src/api/etfApi.ts`: `runSimulation`, `fetchAiStatus`, `requestAiRecommendation`, `requestAiFollowup`.
  - Formatters in `frontend/src/utils/format.ts`: `formatTwd(value)`, `formatSignedTwd(value)`, `formatCompactTwd(value)`.
  - Branching engine in `frontend/src/data/advisorQuestions.ts`:
    - `QuestionId = "experience" | "beginner_concern" | "portfolio_gap" | "goal" | "drawdown_reaction" | "dividend_style" | "balance_tilt" | "funding_mode" | "budget_plan"`.
    - `getQuestionById(id: QuestionId, answers: AdvisorAnswers): AdvisorQuestion`.
    - `getNextQuestionId(currentId: QuestionId, answers: AdvisorAnswers): QuestionId | null`.
    - `computeActivePath(answers: AdvisorAnswers): QuestionId[]` (recomputes strictly reachable path from `experience`, ignoring stale answers from abandoned branches!).
    - `pruneStaleAnswers(answers: AdvisorAnswers): AdvisorAnswers`.
    - `deriveAdvisorProfile(answers: AdvisorAnswers, budget: BudgetDraft): AdvisorProfile`.
    - `buildQaTranscript(answers: AdvisorAnswers, budget: BudgetDraft): QaTranscriptEntry[]`.

- [ ] **Step 1: Install frontend dependencies (if `node_modules` absent) and verify baseline Vitest passes**

Run:
```powershell
Set-Location frontend; if (-not (Test-Path node_modules)) { npm ci }; npm test
```
Expected: Existing `filterEtfs.test.ts` tests PASS.

- [ ] **Step 2: Write failing tests in `frontend/src/data/advisorQuestions.test.ts`**

Include tests covering:
1. `routes beginner + growth + dca through beginner_concern and drawdown_reaction`: asserts exact `computeActivePath` is `["experience", "beginner_concern", "goal", "drawdown_reaction", "funding_mode", "budget_plan"]`.
2. `routes experienced + income + lump_sum through portfolio_gap and dividend_style`: asserts exact path `["experience", "portfolio_gap", "goal", "dividend_style", "funding_mode", "budget_plan"]` and `reinvest_dividends === false` when `dividend_style === "monthly_cash"`.
3. `routes balanced + both through balance_tilt`: asserts `balance_tilt` appears and `defensive` derives `risk_level === "conservative"`.
4. `prunes stale answers when user backtracks and changes an earlier branch` (**Review Focus #5**): selects `experience="beginner"` → `beginner_concern="fear_loss"` → `goal="income"` → `dividend_style="monthly_cash"`, then switches `goal="growth"` and answers `drawdown_reaction="buy_more"`; asserts `pruneStaleAnswers` drops `dividend_style`, `buildQaTranscript` does NOT include `dividend_style`, and `deriveAdvisorProfile` sets `reinvest_dividends === true` (not leaked `false`).

- [ ] **Step 3: Run Vitest to verify tests fail**

Run: `Set-Location frontend; npm test`
Expected: FAIL (module `advisorQuestions.ts` not found).

- [ ] **Step 4: Implement types, API helpers, TWD formatters, and `advisorQuestions.ts`**

1. Extend `frontend/src/types/etf.ts` with exact types matching Tasks 2 & 3 JSON payloads.
2. Add `postJson<T>(url, body, signal?)` and exported wrappers `runSimulation`, `fetchAiStatus`, `requestAiRecommendation`, `requestAiFollowup` in `frontend/src/api/etfApi.ts` (handling HTTP `400`/`413`/`429`/`5xx` server `error` messages cleanly via `ApiError`).
3. Add `formatTwd` (`NT$1,234,567`), `formatSignedTwd` (`+NT$123,456`), `formatCompactTwd` (`123.5 萬` for chart y-axis ticks) in `frontend/src/utils/format.ts`.
4. Implement `frontend/src/data/advisorQuestions.ts` following spec §5.3 branching graph with `computeActivePath` & `pruneStaleAnswers` so abandoned branch choices are always excluded.

- [ ] **Step 5: Run Vitest and TypeScript type-check**

Run: `Set-Location frontend; npm test; npx tsc --noEmit`
Expected: All Vitest tests PASS and `tsc --noEmit` exits `0`.

- [ ] **Step 6: Commit**

```powershell
git add frontend/src/types/etf.ts frontend/src/api/etfApi.ts frontend/src/utils/format.ts frontend/src/data/advisorQuestions.ts frontend/src/data/advisorQuestions.test.ts
git commit -m "feat: add simulator/AI frontend types, API client, and adaptive branching Q&A engine"
```

---

### Task 5: Beginner "認識 ETF" Guide Page (`/guide`) & Existing Chart/Page Upgrades

**Files:**
- Modify: `frontend/src/components/Icons.tsx`
- Create: `frontend/src/pages/GuidePage.tsx`
- Modify: `frontend/src/components/PriceChart.tsx`
- Modify: `frontend/src/components/CompareChart.tsx`
- Modify: `frontend/src/pages/OverviewPage.tsx`
- Modify: `frontend/src/pages/DetailPage.tsx`
- Modify: `frontend/src/pages/ComparePage.tsx`

**Interfaces:**
- Consumes: `EtfItem`, `PricePoint`, `NormalizedSeries` from `frontend/src/types/etf.ts`, formatters from `frontend/src/utils/format.ts`.
- Produces:
  - New icons: `BookOpenIcon`, `SparklesIcon`, `CalculatorIcon`.
  - `GuidePage` component rendered at `/guide`.
  - Upgraded `PriceChart` & `CompareChart` supporting `3M` (default ~65 trading days) / `1Y` (~252 days) / `3Y` (full) range pills with accurate dynamic titles and client-side 0% rebasing on `CompareChart`.

- [ ] **Step 1: Add icons (`BookOpenIcon`, `SparklesIcon`, `CalculatorIcon`) in `frontend/src/components/Icons.tsx`**

Match existing 24x24 stroke-based SVG style (`strokeWidth={1.8}`, `aria-hidden="true"`).

- [ ] **Step 2: Upgrade `PriceChart.tsx` and `CompareChart.tsx` with `3 個月 / 1 年 / 3 年` range toggles**

- In `PriceChart.tsx`: add state `range: "3m" | "1y" | "3y"` defaulting to `"3m"`. Compute `visibleHistory` by filtering dates within last `92` / `365` / `1095` days from the latest point (or full array if shorter). Show range pill buttons (`近 3 個月`, `近 1 年`, `近 3 年`) only when full history spans > 100 days. Update chart heading (`近 3 個月` / `近 1 年` / `近 3 年收盤價走勢`) and change label (`區間漲跌幅`) dynamically.
- In `CompareChart.tsx`: add the same `3m` / `1y` / `3y` toggle (default `"3m"`), slice `commonDates` to the selected window, and rebase each series cleanly from the window's first date using `((1 + pct / 100) / (1 + basePct / 100) - 1) * 100` so the displayed start point is always `0.00%`.

- [ ] **Step 3: Implement `frontend/src/pages/GuidePage.tsx`**

Implement all 5 sections from spec §5.2 in Traditional Chinese using warm-paper cards and typography:
1. 30 秒看懂什麼是 ETF + 「ETF vs 個股 vs 共同基金」精簡比較表.
2. 台股四大常見 ETF 類型（市值型、高股息、債券型、主題型）with clickable `<Link to="/etf/...">` chips (`0050`, `006208`, `0056`, `00878`, `00679B`, `00881`).
3. 買進前必懂 4 個基礎觀念（整張／零股／定期定額、內扣總費用率、配息率與填息、單筆 vs 定期定額）.
4. 看懂本站四大面向三級燈號（基本面、籌碼面、技術面、環境面，強調不打單一總分）.
5. 底部雙行動引導按鈕：前往 `/planner`（「開始 AI 動態問答與試算 →」）與 `/`（「前往台股 ETF 總覽篩選」）.

- [ ] **Step 4: Add cross-links to `OverviewPage.tsx`, `DetailPage.tsx`, and `ComparePage.tsx`**

- `OverviewPage.tsx`: add a compact beginner strip above `FilterPanel` linking to `/guide` and `/planner`, plus a compact `試算` link on each ETF card footer (`/planner?tickers={etf.ticker}`).
- `DetailPage.tsx`: add `帶入金額時間試算` button in the breadcrumb action row (`/planner?tickers={etf.ticker}`).
- `ComparePage.tsx`: add `用這組標的做金額時間試算 →` button in the breadcrumb bar when `activeTickers.length >= 1` (`/planner?tickers=...`).

- [ ] **Step 5: Verify TypeScript compiles cleanly**

Run: `Set-Location frontend; npx tsc --noEmit`
Expected: Exits `0` with zero errors.

- [ ] **Step 6: Commit**

```powershell
git add frontend/src/components/Icons.tsx frontend/src/components/PriceChart.tsx frontend/src/components/CompareChart.tsx frontend/src/pages/GuidePage.tsx frontend/src/pages/OverviewPage.tsx frontend/src/pages/DetailPage.tsx frontend/src/pages/ComparePage.tsx
git commit -m "feat: add beginner ETF guide page, chart range toggles, and planner cross-links"
```

---

### Task 6: Interactive Simulator & AI Advisor UI (`SimulationChart`, `AdvisorWizard`, `AiResultPanel`, `PlannerPage`, Routing & Styling)

**Files:**
- Create: `frontend/src/components/SimulationChart.tsx`
- Create: `frontend/src/components/AdvisorWizard.tsx`
- Create: `frontend/src/components/AiResultPanel.tsx`
- Create: `frontend/src/pages/PlannerPage.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/styles/app.css`

**Interfaces:**
- Consumes: `advisorQuestions.ts` (Task 4), `etfApi.ts` (Task 4), `format.ts` (Task 4), `GuidePage` (Task 5), `Icons.tsx` (Task 5).
- Produces: Complete `/planner` route, `/guide` route, updated 5-item header navigation, and cohesive warm-paper responsive styles.

- [ ] **Step 1: Implement `frontend/src/components/SimulationChart.tsx`**

Render Chart.js line chart inside `.dark-chart-panel` (`#181715`):
- Always plots `累積投入本金` as a dashed neutral line (`#9C9588`, `borderDash: [6, 4]`).
- Plots each simulated ETF using the warm dark-panel palette (`#CC785C`, `#7FA99B`, `#D9A85B`, `#9BA8D4`).
- In `future` mode: if `combinedPortfolio` is present and toggle `showCombined` is active, highlights `AI 建議組合總資產` line; if only 1 ETF is selected (no combined), plots dashed `保守預估` & `樂觀預估` envelope lines.
- In `historical` mode: plots real market value curves with actual start/end dates and `price_source` annotations (`實盤` / `示範走勢`).
- Y-axis ticks use `formatCompactTwd`, tooltips display exact `formatTwd` + gain/return %.

- [ ] **Step 2: Implement `frontend/src/components/AdvisorWizard.tsx`**

Step-by-step adaptive Q&A card component:
- Uses `computeActivePath`, `getQuestionById`, `getNextQuestionId`, `pruneStaleAnswers` from `advisorQuestions.ts`.
- Displays step progress bar (`第 X / 6 步`), breadcrumb pills of previous answers, option buttons with concise descriptions (clicking an option advances immediately with zero latency), back button, and final `budget_plan` step containing funding-mode-specific quick amount chips + custom numeric inputs + horizon chips + optional `extra_note` textarea (max 300 chars) + submit button (`產生 AI 個人化解析與試算`).
- Includes secondary button `跳過問答，直接手動試算` calling `onSkipToSimulator()`.

- [ ] **Step 3: Implement `frontend/src/components/AiResultPanel.tsx`**

Renders `AiRecommendResponse`:
- Source badge (`Gemini AI 解析` vs `離線規則參考模式` + subtle notice if fallback) & `profile_summary`.
- Strategy title + backend-computed `combined_portfolio` highlight strip (if multi-ETF weights present: total principal, base ending value, conservative–optimistic range).
- Recommended ETF cards with visual weight bar, role pill, rationale, and link to `/etf/:ticker`.
- `怎麼買與操作方法` ordered steps + `pacing_tip`.
- `大約成效解讀` (`expected_outcome.summary` + `milestones`), `風險提醒` list, and educational `disclaimer`.
- Action buttons: `重新問答`, `套用至下方試算` (shown when user manually altered simulator or in `analyze_simulation` mode).
- Follow-up section (max 3 turns): 3 clickable quick-prompt chips (`為什麼這樣分配比例？`, `如果每月預算減半怎麼調整？`, `除息前後進場會有差別嗎？`) + text input calling `requestAiFollowup`.

- [ ] **Step 4: Implement `frontend/src/pages/PlannerPage.tsx`**

Combines upper Q&A/AI section and lower simulator workbench:
- Reads `?tickers=...` URL query on mount (defaulting to top 2 popular ETFs e.g. `["0050", "00878"]` once ETF list loads if no query param).
- **Upper section**: switches cleanly between `AdvisorWizard` and `AiResultPanel` (with loading skeleton during Gemini call and friendly error banner on HTTP 429/network error).
- **Bidirectional sync**:
  - When `mode="qa"` recommendation arrives (`auto_apply_simulation === true`), automatically applies `suggested_simulation` (`tickers`, `weights`, `invest_type`, `initial_amount`, `monthly_amount`, `years`, `reinvest_dividends`) to the lower simulator and triggers `runSimulation`.
  - When user clicks `請 AI 解析目前試算組合` in the lower simulator, calls `requestAiRecommendation` with `mode="analyze_simulation"` and current simulator state; displays the AI panel above and scrolls smoothly to it WITHOUT overwriting the user's selected tickers/settings.
- **Lower section (ETF 投入金額與時間對照)**:
  - Tabs: `未來模擬試算（全市場適用）` | `真實歷史回測（1–3 年）`.
  - Searchable 1–4 ETF picker with popular quick chips (same clean interaction as `ComparePage`), active weight banner (with `清除權重，純單檔對照` button when AI weights are active).
  - Controls: `每月定期定額` / `單筆投入` / `單筆＋定期定額` segmented switch, amount inputs + quick presets, horizon chips (`1/3/5/10/20年` for future; `1/2/3年` for historical), `配息再投入` toggle, and `請 AI 解析目前試算組合` button.
  - Debounced (~250ms) auto-call to `runSimulation` whenever valid inputs change, rendering `SimulationChart`, `unavailable_tickers` notice (in historical mode), per-ETF summary cards (with red-up/green-down profit colors, transparent assumed annual return / max drawdown), and the future multi-horizon comparison table (`1 年 / 3 年 / 5 年 / 10 年`).

- [ ] **Step 5: Wire routes in `frontend/src/App.tsx` and add cohesive styles in `frontend/src/styles/app.css`**

- Update `App.tsx` nav to: `總覽與篩選` (`/`), `認識 ETF` (`/guide`), `試算與 AI 解析` (`/planner`), `並排比較` (`/compare`), `管理後台` (`/admin/`), and add `<Route path="/guide" ... />` and `<Route path="/planner" ... />`.
- Append responsive warm-paper CSS rules in `frontend/src/styles/app.css` matching existing `theme.css` variables (`--bg-paper`, `--bg-surface`, `--accent-terracotta`, `--dark-panel-bg`, `--radius-card`, `tabular-nums`).

- [ ] **Step 6: Run Vitest and TypeScript type-check**

Run: `Set-Location frontend; npm test; npx tsc --noEmit`
Expected: All Vitest tests PASS and `tsc --noEmit` exits `0`.

- [ ] **Step 7: Commit**

```powershell
git add frontend/src/components/SimulationChart.tsx frontend/src/components/AdvisorWizard.tsx frontend/src/components/AiResultPanel.tsx frontend/src/pages/PlannerPage.tsx frontend/src/App.tsx frontend/src/styles/app.css
git commit -m "feat: add interactive ETF simulator, adaptive Q&A wizard, and Gemini AI planner page"
```

---

### Task 7: Deployment Docs (`DEPLOY_UBUNTU.md`, `DEPLOY_GCP.md`), Production Build & End-to-End Verification

**Files:**
- Create: `DEPLOY_UBUNTU.md`
- Modify: `DEPLOY_GCP.md`
- Build: `frontend/dist/`

**Interfaces:**
- Consumes: Complete backend + frontend from Tasks 1–6.
- Produces: Committed `frontend/dist/` static bundle, course Ubuntu deployment guide aligned with `ubuntu-deploy-zh.pptx`, updated GCP guide, and fully verified app.

- [ ] **Step 1: Write `DEPLOY_UBUNTU.md` and update `DEPLOY_GCP.md`**

- `DEPLOY_UBUNTU.md`: step-by-step course deployment guide matching `ubuntu-deploy-zh.pptx`:
  1. SSH login via campus VPN (`ssh LOGIN@SERVER_IP`) & clone/pull repo into `~/www/site/` (`manage.py` & `requirements.txt` at root).
  2. Configure `GEMINI_API_KEY` (either in `~/.config/course-django/app.env` alongside `COURSE_PROJECT=mblog` or in `~/www/site/.env`; note offline fallback works even without a key).
  3. Create/activate `.venv` and run `~/bin/deploy-django`.
  4. Load `source ~/bin/course-env` and initialize data (`python manage.py seed_etfs`; optional `sync_tw_etfs` & `update_etf_prices --range 3y --top 30` if outbound internet is open; `createsuperuser`).
  5. Open SSH tunnel via `~/bin/course-tunnel` and verify `http://localhost:<LOCAL_PORT>/`, `/guide`, `/planner`, `/compare`, `/admin/`.
- `DEPLOY_GCP.md`: add `.env` `GEMINI_API_KEY` / `GEMINI_MODEL` section and `python manage.py update_etf_prices --range 3y --top 30` command.

- [ ] **Step 2: Build frontend production bundle**

Run: `Set-Location frontend; npm run build`
Expected: Clean `tsc -b && vite build` outputting `frontend/dist/index.html` and `frontend/dist/assets/*`.

- [ ] **Step 3: Run full verification suite (Django check + backend tests + frontend Vitest + live HTTP smoke test)**

Run:
1. `.\.venv\Scripts\python.exe manage.py check` → `0 silenced` issues.
2. `.\.venv\Scripts\python.exe manage.py test -v 2` → all tests PASS.
3. `Set-Location frontend; npm test` → all Vitest tests PASS.
4. Initialize local SQLite (`migrate` + `seed_etfs`), verify via Django test client / `runserver` smoke script that `/`, `/guide`, `/planner`, `/api/etfs/`, `/api/simulate/` (both `future` and `historical`), `/api/ai/status/`, `/api/ai/recommend/` (both `qa` and `analyze_simulation`), and `/api/ai/followup/` all return `200` with valid payloads and zero server errors.

- [ ] **Step 4: Commit docs & built `frontend/dist/`**

```powershell
git add DEPLOY_UBUNTU.md DEPLOY_GCP.md frontend/dist
git commit -m "chore: build frontend SPA bundle and add course Ubuntu & GCP deployment guides"
```
