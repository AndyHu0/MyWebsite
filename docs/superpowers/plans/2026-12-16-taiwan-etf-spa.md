# 台股 ETF 介紹與比較網站（前後端分離 SPA）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 將現有 `mblog` 網站完整轉型為專注於台股 ETF 的前後端分離 SPA（Django JSON API ＋ React/Vite/TypeScript/Chart.js），具備四大面向三級燈號判定、即時量化篩選滑桿、單檔 3 個月走勢圖、2–4 檔並排含息還原走勢疊圖，以及伺服器排程報價更新指令。

**Architecture:** Django 5.2.18（SQLite）提供唯讀 `/api/etfs/`、`/api/etfs/<ticker>/`、`/api/etfs/compare/` JSON API、`nh3` 安全 Markdown 渲染、純 `requests` Yahoo Finance 排程更新指令，以及本機 `runserver` 用的 SPA fallback；`frontend/` 使用 React 19 + TypeScript + Vite + Chart.js 實作「溫暖的一頁紙」人文暖色設計系統，建置後的 `frontend/dist/` 納入 Git 供 GCP `e2-micro` 直接以 Nginx 靜態供應。

**Tech Stack:** Python 3.12, Django 5.2.18, Markdown 3.11.2, nh3 0.3.7, requests, SQLite, Node.js 26, React 19, TypeScript, Vite, react-router-dom, Chart.js, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-taiwan-etf-spa-design.md`

## Global Constraints

- 僅收錄台股 ETF（全台幣計價），初始內建 8 檔：`0050`、`006208`、`0056`、`00878`、`00919`、`00713`、`00679B`、`00881`。
- 四大面向（`cost` 費用效率、`dividend` 配息能力、`performance` 績效與波動、`liquidity` 規模與流動性）採三級燈號（`good` 優良 / `moderate` 適中 / `caution` 留意），**嚴禁出現總分或綜合排名欄位**。
- 網頁端不提供任何對外觸發報價更新的按鈕；僅能透過 `python manage.py update_etf_prices` 更新。
- 不安裝 `pandas`、`numpy` 或 `yfinance`（保護 GCP `e2-micro` 1 GB RAM）。
- `overview_md` 必須先經 `Markdown` + `nh3` 白名單清理後才輸出為 `overview_html`。
- 前端視覺嚴格遵守「溫暖的一頁紙」色票：`#FAF9F5` 紙底、`#EFE9DE` 柔米面、`#141413` 墨黑文字、`#CC785C` 陶土橙主按鈕（`8px` 圓角）、`#181715` 深色圖表展示面板、襯線 400 字重標題、台股紅漲綠跌、`tabular-nums`。
- 全站頁尾固定顯示免責聲明：「本網站資料與燈號判定僅供物件導向程式設計課程教學與研究參考，不構成任何投資建議。」

## Review Focus

- `seed_etfs` 重複執行或於實盤更新後再執行時，絕不可覆蓋 `price_source="live"` 的真實報價或塞入示範 `PriceRecord`。
- `update_etf_prices` 首次抓到實盤資料時，必須清除該 ETF 的 `is_demo=True` 紀錄，避免休市日示範點與實盤日期混雜導致走勢圖鋸齒異常。
- `/api/etfs/compare/` 面對重複代號（如 `0050,0050`）、少於 2 檔、超過 4 檔、大小寫不同（`00679b`）或無共同交易日時，必須安全處理（標準化大寫去重、驗證數量、回傳明確 400 或安全對齊）。
- `PriceRecord.adj_close_price` 若外部回傳缺值或 `0` 時，必須回退至 `close_price` 並避免除以零錯誤。
- Django SPA fallback 不可攔截 `/api/...`（應回 404 JSON，不應回 `index.html`）或 `/admin/...`。

---

### Task 1: Backend Models, Migration, Admin & Seeder

**Files:**
- Modify: `mysite/models.py`
- Modify: `mysite/admin.py`
- Create: `mysite/migrations/0002_etf_pricerecord_delete_post.py` (via `makemigrations`)
- Create: `mysite/management/commands/seed_etfs.py`
- Delete: `mysite/management/commands/seed_posts.py`
- Test: `mysite/tests/test_models.py` (replace old `mysite/tests.py` with `mysite/tests/` package)

**Interfaces:**
- Produces:
  - `ETF` model (`ticker`, `name`, `category`, `exchange`, `issuer`, `tracking_index`, `dividend_frequency`, `expense_ratio`, `dividend_yield`, `annual_return_1y`, `volatility_1y`, `aum_billion`, `avg_daily_volume`, `latest_price`, `previous_close`, `price_updated_at`, `price_source`, `summary`, `overview_md`, `analyst_note`; properties `price_change`, `price_change_pct`, `yahoo_symbol`)
  - `PriceRecord` model (`etf`, `trade_date`, `close_price`, `adj_close_price`, `volume`, `is_demo`)
  - `python manage.py seed_etfs` command

- [ ] **Step 1: Write failing model & seeder tests in `mysite/tests/test_models.py`**
  - Test `ETF.yahoo_symbol` returns `0050.TW` for `TWSE` and `00679B.TWO` for `TPEX`.
  - Test `ETF.price_change` and `ETF.price_change_pct` calculation and `None` handling when `previous_close` is missing/zero.
  - Test `PriceRecord` uniqueness constraint on `(etf, trade_date)`.
  - Test `call_command("seed_etfs")` creates all 8 required tickers (`0050`, `006208`, `0056`, `00878`, `00919`, `00713`, `00679B`, `00881`) with >= 55 demo `PriceRecord` rows each, and re-running after switching one ETF to `price_source="live"` does NOT overwrite its live price or inject demo records.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `.venv\Scripts\python.exe manage.py test mysite.tests.test_models`
  - Expected: FAIL (`ImportError` for `ETF` / `PriceRecord`)
- [ ] **Step 3: Implement `ETF`, `PriceRecord` in `mysite/models.py`, `ETFAdmin` in `mysite/admin.py`, generate migration, and implement `seed_etfs.py`**
  - Remove `Post` model & `seed_posts.py`; generate migration with `makemigrations mysite` and apply `migrate`.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `.venv\Scripts\python.exe manage.py test mysite.tests.test_models -v 2`
  - Expected: PASS

---

### Task 2: 4-Dimension 3-Tier Evaluation Engine (`mysite/evaluation.py`)

**Files:**
- Create: `mysite/evaluation.py`
- Test: `mysite/tests/test_evaluation.py`

**Interfaces:**
- Consumes: `ETF` model instance from Task 1
- Produces:
  - `EVALUATION_CRITERIA: dict` (透明公開四大面向門檻文字)
  - `evaluate_etf(etf: ETF) -> dict[str, dict]` 回傳 `cost`、`dividend`、`performance`、`liquidity` 四個鍵，各含 `key`, `title`, `level` (`"good" | "moderate" | "caution"`), `label` (`"優良" | "適中" | "留意"`), `metric_text`, `rule_text`, `reason`（絕不包含 `total_score` 或 `rank`）

- [ ] **Step 1: Write failing unit tests in `mysite/tests/test_evaluation.py`**
  - Test exact boundary values for all 4 dimensions:
    - `cost`: `0.35` -> `good`, `0.36` -> `moderate`, `0.65` -> `moderate`, `0.66` -> `caution`
    - `dividend`: `5.00` -> `good`, `4.99` -> `moderate`, `2.50` -> `moderate`, `2.49` -> `caution`
    - `performance`: `(10.0, 20.0)` -> `good`, `(15.0, 25.0)` -> `good`, `(5.0, 22.0)` -> `moderate`, `(-0.1, 12.0)` -> `caution`, `(12.0, 28.1)` -> `caution`
    - `liquidity`: `(300, 3000)` -> `good`, `(50, 500)` -> `moderate`, `(49.9, 1000)` -> `caution`, `(100, 499)` -> `caution`
  - Assert output keys are strictly `{"cost", "dividend", "performance", "liquidity"}` and no `score`/`total` key exists.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `.venv\Scripts\python.exe manage.py test mysite.tests.test_evaluation`
- [ ] **Step 3: Implement `mysite/evaluation.py`**
- [ ] **Step 4: Run tests to verify pass**
  - Run: `.venv\Scripts\python.exe manage.py test mysite.tests.test_evaluation -v 2`
  - Expected: PASS

---

### Task 3: Market Price Updater Service & `update_etf_prices` Command

**Files:**
- Modify: `requirements.txt` (add `requests`)
- Create: `mysite/services/__init__.py`
- Create: `mysite/services/market_data.py`
- Create: `mysite/management/commands/update_etf_prices.py`
- Test: `mysite/tests/test_market_data.py`

**Interfaces:**
- Consumes: `ETF`, `PriceRecord` from Task 1
- Produces:
  - `MarketDataError(Exception)`
  - `fetch_yahoo_chart(symbol: str) -> dict`
  - `parse_yahoo_chart(payload: dict) -> tuple[list[dict], Decimal | None, Decimal | None]`
  - `update_single_etf(etf: ETF) -> int`
  - `python manage.py update_etf_prices [--ticker 0050]`

- [ ] **Step 1: Install `requests` into `.venv` and update `requirements.txt`**
- [ ] **Step 2: Write failing offline mock tests in `mysite/tests/test_market_data.py`**
  - Test parsing valid Yahoo v8 chart JSON with `close`, `adjclose`, `volume`, and missing `adjclose` fallback to `close`.
  - Test `update_single_etf` purges existing `is_demo=True` rows, writes live `PriceRecord` rows (`is_demo=False`), preserves older live rows, and sets `price_source="live"`, `latest_price`, `previous_close`, `price_updated_at`.
  - Test timeout, connection error, HTTP error, and malformed JSON raise `MarketDataError`.
  - Test `call_command("update_etf_prices")` continues updating remaining ETFs when one ETF fails.
- [ ] **Step 3: Run tests to verify failure**
- [ ] **Step 4: Implement `mysite/services/market_data.py` and `update_etf_prices.py`**
- [ ] **Step 5: Run tests to verify pass**
  - Run: `.venv\Scripts\python.exe manage.py test mysite.tests.test_market_data -v 2`
  - Expected: PASS

---

### Task 4: Read-Only JSON API & Standalone SPA Fallback

**Files:**
- Modify: `mysite/views.py`
- Modify: `mysite/urls.py`
- Modify: `mblog/urls.py`
- Delete obsolete blog templates (`templates/base.html`, `templates/mysite/*.html`) & old `static/mysite/*`
- Test: `mysite/tests/test_api.py`

**Interfaces:**
- Consumes: `ETF`, `PriceRecord` (Task 1), `evaluate_etf`, `EVALUATION_CRITERIA` (Task 2), `render_markdown` (`mysite/templatetags/markdown_extras.py`)
- Produces:
  - `GET /api/etfs/` -> `{"etfs": [...], "criteria": {...}, "last_updated_at": str | null}`
  - `GET /api/etfs/<ticker>/` -> `{"etf": {...}, "overview_html": str, "analyst_note": str, "price_history": [{"date", "close", "adj_close", "volume"}, ...], "criteria": {...}}`
  - `GET /api/etfs/compare/?tickers=0050,00878` -> `{"etfs": [...], "highlights": {...}, "normalized_series": [{"ticker", "name", "points": [{"date", "pct"}]}], "common_dates": [...]}`
  - Catch-all SPA fallback view serving `frontend/dist/index.html` & `frontend/dist/assets/*` for non-`/api/` & non-`/admin/` paths.

- [ ] **Step 1: Write failing API & security tests in `mysite/tests/test_api.py`**
  - Test `GET /api/etfs/` returns 200 JSON with `etfs`, `criteria`, `last_updated_at`; rejects `POST` (405).
  - Test `GET /api/etfs/0050/` returns 200 with sanitized `overview_html` (verify `<script>`, `onerror`, `javascript:` stripped) and `price_history`; nonexistent ticker returns 404 JSON.
  - Test `GET /api/etfs/compare/?tickers=0050,00878` returns 200 with `highlights` and `normalized_series` starting at `0.0` using `adj_close_price`; test case-insensitivity (`00679b`), deduplication (`0050,0050` -> 400 because < 2 unique), > 4 tickers -> 400, missing ticker -> 400.
  - Test unknown `/api/unknown/` returns 404 JSON (not HTML).
- [ ] **Step 2: Run tests to verify failure**
- [ ] **Step 3: Implement JSON API views, URL routing, and SPA fallback; remove obsolete blog templates**
- [ ] **Step 4: Run full backend test suite**
  - Run: `.venv\Scripts\python.exe manage.py check && .venv\Scripts\python.exe manage.py test -v 2`
  - Expected: All backend tests PASS

---

### Task 5: Frontend React + TypeScript + Vite SPA ("溫暖的一頁紙" Theme & Quantitative Sliders)

**Files:**
- Create: `frontend/package.json`, `frontend/vite.config.ts`, `frontend/tsconfig.json`, `frontend/index.html`
- Create: `frontend/src/styles/theme.css`, `frontend/src/styles/app.css`
- Create: `frontend/src/types/etf.ts`
- Create: `frontend/src/api/etfApi.ts`
- Create: `frontend/src/utils/filterEtfs.ts`
- Create: `frontend/src/utils/filterEtfs.test.ts`
- Create: `frontend/src/components/Icons.tsx` (custom terracotta/ink inline SVGs)
- Create: `frontend/src/components/BadgeLevel.tsx`
- Create: `frontend/src/components/PriceChart.tsx` (Chart.js inside `#181715` dark showcase panel)
- Create: `frontend/src/components/CompareChart.tsx` (Chart.js normalized % overlay inside `#181715` dark showcase panel)
- Create: `frontend/src/components/FilterPanel.tsx` (real-time quantitative filter sliders)
- Create: `frontend/src/pages/OverviewPage.tsx`
- Create: `frontend/src/pages/DetailPage.tsx`
- Create: `frontend/src/pages/ComparePage.tsx`
- Create: `frontend/src/App.tsx`, `frontend/src/main.tsx`
- Output: `frontend/dist/` (via `npm run build`)

**Interfaces:**
- Consumes: JSON API endpoints from Task 4 (`/api/etfs/`, `/api/etfs/<ticker>/`, `/api/etfs/compare/?tickers=...`)
- Produces: Built static SPA in `frontend/dist/`

- [ ] **Step 1: Initialize `frontend/` with Vite + React + TypeScript + `react-router-dom` + `chart.js` + `vitest`**
- [ ] **Step 2: Write unit tests in `frontend/src/utils/filterEtfs.test.ts`**
  - Test filtering by expense ratio ceiling, min dividend yield, min AUM, max volatility, category, dimension `good` toggles, search query (ticker/name/index), and sorting options.
- [ ] **Step 3: Implement `filterEtfs.ts` and verify tests pass (`npm test`)**
- [ ] **Step 4: Implement "溫暖的一頁紙" design system (`theme.css`, `app.css`), API client, SVG icons, Chart.js dark showcase components, and 3 pages (`OverviewPage`, `DetailPage`, `ComparePage`)**
- [ ] **Step 5: Run TypeScript check, Vitest, and production build**
  - Run: `npm test` and `npm run build` inside `frontend/`
  - Expected: All tests PASS and `frontend/dist/index.html` built cleanly

---

### Task 6: Integration Verification, Deployment Guide Update & Final Commit

**Files:**
- Modify: `docs/superpowers/specs/2026-12-16-taiwan-etf-spa-design.md` (mark status Approved/Implemented)
- Modify: `mblog_deployment_guide.md` or add `DEPLOY_GCP.md` with updated Nginx SPA + `/api/` config and `crontab` line for `update_etf_prices`

- [ ] **Step 1: Run `seed_etfs`, full backend tests, and frontend tests**
- [ ] **Step 2: Start standalone Django `runserver` and verify HTTP 200/400/404 across `/`, `/etf/0050`, `/compare`, `/api/etfs/`, `/api/etfs/0050/`, `/api/etfs/compare/?tickers=0050,00878`, `/api/not-found/`, and `/admin/login/`**
- [ ] **Step 3: Commit all changes cleanly to Git (`main`)**
