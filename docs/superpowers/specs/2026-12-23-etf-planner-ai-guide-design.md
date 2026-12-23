# 台股 ETF 新手說明、投入金額與時間對照及 Gemini AI 解析 — 系統設計文件

- **日期**：2026-12-23
- **狀態**：待使用者核准（已完成架構審閱與校內 Ubuntu 部署流程整合）
- **適用專案**：`AndyHu0/MyWebsite`（Django 5.2 + React 19 SPA；支援**校內課程 Ubuntu 伺服器** `~/www/site/` 與既有 GCP Ubuntu VM）
- **前置規格**：[2026-12-16-taiwan-etf-spa-design.md](./2026-12-16-taiwan-etf-spa-design.md)

---

## 1. 專案意圖與核心價值（Intent & Why）

現有網站已具備台股 ETF 總覽篩選、四大面向三級燈號（基本面、籌碼面、技術面、環境面）與 2–4 檔並排比較，但對第一次接觸 ETF 的訪客（例如修課同學或投資新手）仍有三個斷層：
1. **進站門檻偏高**：首頁直接呈現費用率、殖利率、波動度與 20MA 等術語，缺乏白話的 ETF 基礎說明。
2. **缺少「投入多少錢、放多久」的具體體感**：訪客看到報酬率百分比仍難以想像「如果我每月投 5,000 元放 5 年或 10 年，不同 ETF 實際會差多少？」以及「過去 1–3 年真實走勢如果這樣投會長怎樣？」。
3. **不知道怎麼從自身狀況出發做選擇**：即使看懂指標，新手仍常困惑「依我現在的預算、經驗與目標，該看哪類 ETF、大概怎麼買、會有什麼成效與風險？」。

本次擴充目標是在不破壞既有架構、並完整相容**校內課程 Ubuntu 伺服器部署工具**（`~/bin/deploy-django`、`~/bin/course-env`、`~/bin/course-tunnel`）的前提下，補齊**「認識 ETF」→「動態分支問答＋Gemini AI 個人化解析」→「投入金額與時間對照（未來模擬試算＋真實歷史回測）」**的完整學習與模擬體驗。

---

## 2. 目標、非目標與反目標（Goals, Non-Goals, Anti-Goals）

### Goals（必須達成）
- **ETF 簡單說明（`/guide` 認識 ETF 頁）**：以白話圖文與對照卡片說明什麼是 ETF、台股四大分類（市值型、高股息、債券型、主題型）、買賣基本單位（整張／零股／定期定額）、內扣費用與配息填息概念，以及如何解讀本站四大面向燈號，並自然導引至試算與篩選頁。
- **ETF 投入金額與時間對照（`/planner` 試算區，支援 1–4 檔 ETF 並排對照）**：
  - **未來模擬試算（預設模式，適用資料庫全部 ETF）**：支援單筆投入、每月定期定額、單筆＋定期定額並用；自訂金額、投資年限（1–20 年）與「配息再投入」開關；呈現各檔 ETF 累積資產曲線（含累積投入本金虛線與保守／中性／樂觀區間）、關鍵績效卡、多期間對照表（1 / 3 / 5 / 10 年與自選年限）；當 AI 推薦多檔含權重組合時，亦同步呈現**加權組合預估總成果**。
  - **真實歷史回測對照（切換模式）**：以資料庫 `PriceRecord` 歷史日收盤／含息還原價回測近 `1年`、`2年`、`3年`（或共同最長區間）的單筆／定期定額真實資產曲線、總報酬率、年化報酬與最大回撤（Max Drawdown），並對尚未補齊歷史日線的冷門 ETF 顯示清楚提示。
- **歷史資料範圍升級**：
  - 升級 `update_etf_prices` 支援抓取近 **3 年** Yahoo Finance 含息還原日線（支援 `--range` 與 `--top N` 批次更新熱門 ETF），並在取得足夠實盤日線（≥ 200 交易日）時自動回算並更新 `annual_return_1y` 與 `volatility_1y`。
  - 升級 `seed_etfs` 內建 8 檔代表 ETF 的示範歷史日線至 **3 年**（約 756 交易日，含模擬除息還原價差），確保離線或剛部署至校內 Ubuntu 時立即可體驗 1–3 年歷史回測。
  - 升級現有 `PriceChart.tsx`（單檔詳情）與 `CompareChart.tsx`（並排比較）支援 `近 3 個月 / 近 1 年 / 近 3 年` 區間切換（預設維持近 3 個月），避免 3 年資料存入後讓既有圖表標題失真。
- **條件分支問答 ＋ Google Gemini AI 個人化解析（`/planner` 問答與 AI 區）**：
  - 實作**零延遲條件分支問答**（5 題一步一題推進，每一題的回答動態決定下一題問什麼，支援返回上一題與最後選填自由補充）。
  - 透過後端純 `requests` 呼叫 **Google Gemini API**（預設 `gemini-2.5-flash`，使用 `x-goog-api-key` Header 與 `responseSchema` 強制結構化 JSON），結合站內真實 ETF 數據與後端預先試算基準，產出：個人狀況歸納、2–3 檔推薦關注的站內 ETF 與配置比例概念、怎麼買的具體方法與節奏、搭配金額時間的大約成效解讀與風險提醒。
  - **雙向連動試算區**：做完動態問答後，AI 產出的建議標的、權重、投入方式、金額與年限**自動帶入**下方試算區並顯示加權組合與單檔對照；使用者亦可跳過問答，在下方手動調好試算（不論未來或歷史模式）後，點擊「請 AI 解析目前試算組合」針對當下所選標的做客製解析（且不覆寫使用者選取）。
  - **結果追問**：在 AI 解析下方支援針對此次建議與試算結果進行後續追問（最多 3 輪對話上下文）。
  - **優雅降級與防禦**：未設定 `GEMINI_API_KEY`、超過配額或上游錯誤（含校內主機無法外連時），自動降級為站內確定性規則引擎產生同結構解析（明確標示「離線規則參考模式」）；並加上每 IP 呼叫頻率限制與 Prompt Injection 防護。
- **完整相容校內課程 Ubuntu 部署流程**：完全符合 `ubuntu-deploy-zh.pptx` 的 `~/www/site/` 目錄規範、`~/bin/deploy-django`、`~/bin/course-env`、`~/bin/course-tunnel`、`DJANGO_SETTINGS_MODULE=course_settings` 與 SSH 通道 `http://localhost:LOCAL_PORT/` 直接由 Gunicorn 服務的架構，並新增專屬 `DEPLOY_UBUNTU.md` 操作指引。

### Non-Goals（本期不做）
- 不做使用者帳號註冊登入、雲端儲存自選組合或跨裝置保存問答／對話紀錄（僅保留於前端記憶體或 `sessionStorage`）。
- 不串接券商下單、不精算手續費／證交稅／二代健保補充保費。
- 不支援美股或其他海外市場 ETF（維持台股 TWSE / TPEx、全台幣計價）。
- 不引入重型 Python 套件（`pandas`、`numpy`、`scipy`、`google-genai` SDK 等），也不在伺服器端執行 `npm run build`。
- 不在前端網頁開放公網即時觸發 Yahoo Finance 爬蟲的按鈕。

### Anti-Goals（就算技術可行也絕不能發生）
- **絕不宣稱保證獲利或提供具名投資建議**：所有 AI 解析與未來試算皆須明確定位為「課程教學與模擬研究參考」，呈現假設條件、波動區間與風險提醒。
- **絕不讓 AI 捏造不存在的 ETF 代號、推薦槓桿／反向型高風險 ETF 給新手，或由模型自行心算複利數字**：所有候選與推薦標的須經後端比對 SQLite 實存資料並排除槓桿／反向／期貨型 ETF；所有試算金額與報酬率一律由後端 Python 計算引擎產生。
- **絕不將 `GEMINI_API_KEY` 暴露至前端程式碼、回應內容、錯誤訊息或 URL 查詢字串**（僅放後端環境變數並以 `x-goog-api-key` Header 傳送）。
- **絕不計算單一 ETF 總分或綜合排名**：維持四大面向獨立三級燈號設計。
- **絕不混合示範歷史價（`is_demo=True`）與實盤歷史價（`is_demo=False`）於同一條回測曲線**：避免價位斷層。

---

## 3. 環境與系統限制（Constraints）

### 3.1 校內課程 Ubuntu 伺服器部署環境（依據 `ubuntu-deploy-zh.pptx`）
- **部署位置**：`~/www/site/`（第一層必須為 `manage.py` 與 `requirements.txt`；專案套件維持 `mblog/` 與 `mysite/`，對應預設 `COURSE_PROJECT=mblog`）。
- **部署工具鏈**：
  - `~/bin/deploy-django`：自動執行 `pip install -r requirements.txt` → `manage.py check` → `migrate` → `collectstatic` → 以個人 systemd 啟動 Gunicorn 監聽 `/run/user/<STUDENT_UID>/course-django/site.sock` → 執行 HTTP 回應檢查。
  - `~/bin/course-env`：載入課程環境變數（含 `DJANGO_SETTINGS_MODULE=course_settings` 及 `~/.config/course-django/app.env`）。
  - `~/bin/course-tunnel`：產生 SSH 本機通道指令，透過 `http://localhost:<LOCAL_PORT>/`（根路徑 `/`）直連個人 Gunicorn Unix socket，**前端沒有 Nginx**。
- **專案相容性要求（Architect's Calls）**：
  1. **零新增第三方套件**：維持現有輕量 `requirements.txt`（Django 5.2 + `requests` 等），不需在伺服器安裝 Node.js；建置後的 `frontend/dist/` 納入 Git，由 Django 內建 `spa_index` 與 `spa_asset` 透過 Gunicorn 直接供應完整 SPA。
  2. **清理 `manage.py check` 警告**：[mblog/settings.py](../../../mblog/settings.py) 僅在 `BASE_DIR / "static"` 實際存在時才加入 `STATICFILES_DIRS`，避免 `~/bin/deploy-django` 執行 `manage.py check` 時跳出 `staticfiles.W004`。
  3. **彈性環境變數載入**：在 [mblog/settings.py](../../../mblog/settings.py) 加入純 Python `.env` 載入器（讀取 `BASE_DIR / ".env"` 並使用 `os.environ.setdefault`，絕不覆蓋系統或 `~/.config/course-django/app.env` 已設定之變數），讓使用者可自由將 `GEMINI_API_KEY` 寫在課程慣用的 `~/.config/course-django/app.env` 或專案目錄 `~/www/site/.env`。

### 3.2 其他技術與外部 API 限制
- **現有堆疊**：Django 5.2.18（無 DRF）、Python 3.12、`requests`、React 19、TypeScript 5.7、Vite 6、Chart.js 4、Vitest 3、SQLite。
- **CSRF 與 API 邊界**：公開無狀態 JSON `POST` API（`/api/simulate/`、`/api/ai/recommend/`、`/api/ai/followup/`，不依賴登入 Session 且不更動資料庫狀態）採 `@csrf_exempt`（確保同時相容 Nginx 靜態供應與 Gunicorn 直接供應），以 `Content-Type` 檢查、請求體大小上限（32 KB）、白名單欄位驗證與每 IP 節流保護；`/admin/` 維持完整 Django CSRF 防護。
- **外部 API 韌性**：Google Gemini API 設定 `timeout=(5, 25)` 與每 IP 頻率限制；若校內主機防火牆限制外連或未設定金鑰，自動無縫切換至離線規則引擎，網站照常完整運作。

---

## 4. 架構方案比較與決策（Approaches）

| 方案 | 做法摘要 | 取捨 | 結果 |
| :--- | :--- | :--- | :--- |
| **方案 1（已選定）** | **新增兩個焦點頁面（`認識 ETF` `/guide` ＋ `試算與 AI 解析` `/planner`），計算引擎與 Gemini 串接集中於 Django 服務層** | 導覽清晰、新手與展示動線連貫、問答結果與金額時間圖表同頁即時連動、不擠壓既有總覽與比較頁；需新增兩頁與對應 API | **使用者選定** |
| **方案 2** | 不新增主頁面，將說明折疊於首頁、試算塞入 `/compare`、AI 問答做右下角浮動視窗 | 導覽列項目最少；但 `/compare` 已承載選取器、疊圖與雙比較表，再塞入會過度擁擠，小視窗亦不利閱讀 AI 解析與對照圖表 | 未選用 |
| **方案 3** | 將 `認識 ETF`、`金額時間對照`、`AI 問答` 全拆為三個獨立頂層頁面 | 單頁負擔最輕；但導覽列過多（6 項），且做完 AI 問答須跨頁才能調整試算參數，互動連貫感較弱 | 未選用 |

---

## 5. 詳細系統設計

### 5.1 導覽與前端頁面架構

主導覽列（[frontend/src/App.tsx](../../../frontend/src/App.tsx)）調整為 5 項：
1. `總覽與篩選`（`/`）
2. `認識 ETF`（`/guide`）— **新增**
3. `試算與 AI 解析`（`/planner`）— **新增**
4. `並排比較`（`/compare`）
5. `管理後台`（`/admin/`）

跨頁串聯點：
- **`OverviewPage`（`/`）**：於主標區下方、篩選面板上方新增精簡新手引導條（「第一次接觸 ETF？3 分鐘認識 ETF →」與「不知道怎麼買？做 AI 動態問答與試算 →」）；每張 ETF 卡片底部增加輕量「試算」連結（導向 `/planner?tickers={ticker}`）。
- **`DetailPage`（`/etf/:ticker`）**：頂部操作列新增「帶入金額時間試算 →」（導向 `/planner?tickers={ticker}`）；既有的 `PriceChart` 新增 `3 個月 / 1 年 / 3 年` 切換按鈕（預設 `3 個月`，標題與漲跌幅隨所選區間動態更新）。
- **`ComparePage`（`/compare`）**：頂部新增「用這組標的做金額時間試算 →」（導向 `/planner?tickers=...`）；既有的 `CompareChart` 同步支援 `3 個月 / 1 年 / 3 年` 切換（預設 `3 個月`，依所選區間前端重算起點 0% 正規化曲線與標題）。

---

### 5.2 「認識 ETF」頁面設計（`/guide`）

純前端靜態教育內容渲染（零額外 API 延遲），代表代號直連站內詳情頁（`/etf/:ticker`），維持「溫暖的一頁紙」閱讀排版：
1. **30 秒看懂什麼是 ETF**：以「一次買進一籃子標的」的白話比喻，搭配「ETF vs 單一股票 vs 共同基金」精簡比較表。
2. **台股四大常見 ETF 類型**：四張卡片對應站內 4 大分類（市值型、高股息、債券型、主題型），列出目標、波動感受、配息特色與站內代表代號（`0050`、`006208`、`0056`、`00878`、`00679B`、`00881`）直連詳情。
3. **買進前必懂 4 個基礎觀念**：整張（1,000 股）／零股／定期定額買法、內扣總費用率對長期複利的影響、配息率與填息真相、單筆與定期定額的節奏差異。
4. **看懂本站四大面向燈號**：說明基本面、籌碼面、技術面、環境面如何搭配使用，重申「不打單一總分」。
5. **底部行動引導**：雙按鈕導向「開始 AI 動態問答與試算（`/planner`）」與「前往台股 ETF 總覽篩選（`/`）」。

---

### 5.3 動態分支問答引擎（Adaptive Branching Q&A）

**架構決策（Architect's Call）**：條件分支題庫以宣告式設定與純函式實作於前端 `frontend/src/data/advisorQuestions.ts`（附完整 Vitest 測試），每題切換**零延遲**、支援「上一題」回退不遺失已選內容；答完後將結構化 `profile` 與完整 `qa_transcript` 一次送交後端 `POST /api/ai/recommend/`。

#### 分支流程（每條路徑 5 步 ＋ 選填自由補充）

```
[Q1: experience] 投資經驗程度？
  ├─ "beginner"（完全新手，還沒買過）
  │     └─► [Q2a: beginner_concern] 剛起步最在意或擔心什麼？
  │           (怕波動太大 / 不知怎麼挑標的 / 預算有限想小額開始 / 想養成定期存股習慣)
  └─ "experienced"（買過台股或 ETF，想更有系統規劃）
        └─► [Q2b: portfolio_gap] 目前最想補強哪個配置方向？
              (拉高長期成長動能 / 建立穩定配息現金流 / 加入債券降低波動 / 布局特定主題)
                    │
                    ▼（匯流）
[Q3: goal] 這次投入資金最主要的目標？
  ├─ "growth"（長期資產成長）
  │     └─► [Q4a: drawdown_reaction] 若大盤回檔 15%～20%，你會怎麼應對？
  │           (逢低加碼 / 維持紀律續扣不動 / 會緊張想先保守減碼)
  ├─ "income"（穩定領息現金流）
  │     └─► [Q4b: dividend_style] 對配息的偏好是？
  │           (月配息穩定入帳 / 季配息兼顧填息 / 領息後再投入滾複利)
  └─ "balanced"（成長與領息／防禦兼顧）
        └─► [Q4c: balance_tilt] 偏向哪種風險與報酬平衡？
              (成長優先 7:3 / 成長與領息防禦各半 5:5 / 防禦優先、波動越低越好)
                    │
                    ▼（匯流）
[Q5: funding_mode] 打算以哪種方式投入資金？
  ├─ "dca"（每月定期定額）
  │     └─► [Q6a: dca_budget] 設定每月金額（快選 3,000 / 5,000 / 10,000 / 20,000 或自訂）＋ 預計年限（1/3/5/10/20 年）＋ 選填補充說明
  ├─ "lump_sum"（手邊一筆資金投入）
  │     └─► [Q6b: lump_budget] 設定投入總額（快選 5萬 / 10萬 / 30萬 / 50萬 或自訂）＋ 偏好「一次進場」或「分 3–6 個月分批進場」＋ 預計年限 ＋ 選填補充說明
  └─ "both"（先投一筆起始金，再每月定期定額）
        └─► [Q6c: hybrid_budget] 設定起始單筆金額 ＋ 每月投入金額 ＋ 預計年限 ＋ 選填補充說明
```

- **風險等級推導（`risk_level`: `conservative` / `moderate` / `aggressive`）**：由 Q2/Q3/Q4 選項分數透明對應並回顯於結果摘要。
- **配息再投入推導（`reinvest_dividends`）**：`dividend_style="reinvest"` 或 `goal="growth"` 預設 `true`；`dividend_style in ("monthly_cash", "quarterly_cash")` 預設 `false`（使用者可隨時於下方試算區切換）。

---

### 5.4 投入金額與時間對照計算引擎（`mysite/services/simulator.py`）

#### API 規格：`POST /api/simulate/`

**Request JSON**：
```json
{
  "tickers": ["006208", "00878"],
  "weights": {"006208": 60, "00878": 40},
  "mode": "future",
  "invest_type": "dca",
  "initial_amount": 0,
  "monthly_amount": 10000,
  "years": 10,
  "reinvest_dividends": true
}
```

- `weights` 為**選填**：
  - 無論有無 `weights`，API 一律計算 `etfs` 陣列中**每檔 ETF 各自投入 100% 預算**的並排對照曲線與摘要（方便使用者橫向比較單檔差異）。
  - 當提供有效 `weights`（對每個 `ticker` 給予正權重，後端正規化加總至 100%）且有 2 檔以上 ETF 時，額外回傳 **`combined_portfolio`**（將每期投入依權重分配至各檔 ETF 後加總之資產曲線、總投入本金、期末總資產、預估損益、報酬率與保守／中性／樂觀區間），直接支撐 AI 推薦組合的整體成效展示！
- **輸入驗證**：
  - `tickers`：1–4 檔不重複且存在於資料庫的代號；否則回傳 `400`。
  - `mode`：`"future"` 或 `"historical"`。
  - `invest_type`：`"lump_sum"`、`"dca"`、`"both"`。
  - 金額：`initial_amount`（0 ～ 50,000,000 整數）、`monthly_amount`（0 ～ 5,000,000 整數）；`lump_sum` 要求 `initial_amount >= 1000`、`dca` 要求 `monthly_amount >= 1000`、`both` 要求兩者皆 `>= 1000`。
  - `years`：`future` 為 `1`～`20` 整數；`historical` 為 `1`、`2`、`3` 整數。

#### 模式 A：未來模擬試算（`mode = "future"`）

**架構決策（Architect's Call — 平滑長期年化模型與無矛盾配息拆解）**：
1. **各分類長期毛報酬基準（`CATEGORY_GROSS_ANCHOR`）**：
   - `market`：`8.5%`、`dividend`：`7.2%`、`bond`：`4.5%`、`theme`：`9.5%`。
2. **中性年化總報酬率（`base_rate`）**：
   - `blended = 0.70 * anchor + 0.30 * float(etf.annual_return_1y)`
   - `clamped = clamp(blended, 2.5%, 13.5%)`
   - `base_rate = max(1.0%, clamped - float(etf.expense_ratio))`（公開呈現於前端卡片，並自然體現低費用率 ETF 的長期複利優勢）。
3. **保守／樂觀區間**：
   - `spread = clamp(float(etf.volatility_1y) * 0.20, 1.2%, 3.8%)`
   - `conservative_rate = max(0.0%, base_rate - spread)`
   - `optimistic_rate = min(16.5%, base_rate + spread)`
4. **逐月複利與嚴格一致的配息拆解**（月數 `M = years * 12`）：
   - `initial_amount` 於第 0 月投入；`dca`/`both` 於第 `1..M` 月每月初投入 `monthly_amount`。
   - 有效配息率 `y = clamp(float(etf.dividend_yield), 0.0%, 10.0%)`。
   - **若 `reinvest_dividends = true`**：整體資產以月複利率 `r_m = (1 + r)^(1/12) - 1` 滾存，並同步估算「期內約當股息貢獻」供參考。
   - **若 `reinvest_dividends = false`**：使用精確總報酬拆解，**不加人為價格下限**，令價格年化成長率 `r_price = (1 + r) / (1 + y) - 1`（換算月率 `p_m = (1 + r_price)^(1/12) - 1`），每月現金股息率 `d_m = (1 + y)^(1/12) - 1`。每月先計股息 `cash_div = portfolio * d_m` 存入不計複利的現金池 `cumulative_dividends`，再更新淨值 `portfolio = portfolio * (1 + p_m)`，總資產為 `portfolio + cumulative_dividends`。此拆解在數學上保證：對任意總報酬 `r > 0`，**「配息再投入」的長期總資產恆大於或等於「配息不再投入」**（即使 `y > r` 如債券或高息保守情境也不會出現反常現象）。
5. **多期間對照表（`horizon_table`）**：
   - 同步回傳固定里程碑 `[1, 3, 5, 10]` 年（若使用者所選 `years` 不在其中如 `20` 則一併納入並排序），展示各 ETF 在不同時間下的總投入、中性預估資產、損益與報酬率。

#### 模式 B：真實歷史回測對照（`mode = "historical"`）

1. **嚴格分離實盤與示範歷史（Architect's Call — 杜絕價位斷層）**：
   - 對每檔 `ticker`，先查詢 `is_demo=False`（實盤）紀錄；若筆數 `>= 20`，**僅使用 `is_demo=False` 紀錄**（該檔回測來源標記 `record_source = "live"`）。
   - 否則查詢 `is_demo=True`（示範）紀錄；若筆數 `>= 20`，**僅使用 `is_demo=True` 紀錄**（標記 `record_source = "demo"`，UI 清楚提示為 3 年示範走勢）。
   - 兩者皆 `< 20` 筆時，列入 `unavailable_tickers`（附原因說明），不中斷其餘可用 ETF 的回測。
   - **絕不把 `is_demo=True` 與 `is_demo=False` 拼接在同一條曲線上**。
2. **交易日對齊與計算**：
   - 取可用 ETF 共同交易日交集，由最新共同日期回推 `years * 365` 天作為起點（若共同區間較短則以實際區間回測並於 `window_note` 標註實際起訖日）。
   - `reinvest_dividends = true` 使用 `adj_close_price`（含息還原價）；`false` 使用 `close_price`（純價格走勢並標註不含現金配息）。
   - 依實際日價計算零股小數股數：`lump_sum` 於第 0 日投入、`dca` 於每個日曆月首個共同交易日投入、`both` 於第 0 日投入單筆且於後續每個新日曆月首個共同交易日投入定期定額。
   - 產出抽樣走勢點（> 180 交易日時保留約 140 點＋首尾必留）與摘要：`total_invested`、`ending_value`、`total_profit`、`total_return_pct`、`annualized_return_pct`、`max_drawdown_pct`、`contributions_count`、`record_source`。若帶入 `weights` 且可用 ETF ≥ 2 檔，同樣產出歷史 `combined_portfolio`。

---

### 5.5 歷史資料與種子資料升級

1. **`mysite/services/market_data.py`**：
   - `YAHOO_CHART_URL` 參數化：`range={range_str}&interval=1d`，白名單 `ALLOWED_RANGES = ("3mo", "1y", "2y", "3y", "5y")`。
   - `fetch_yahoo_chart(symbol, *, range_str="3y", session=None)` 與 `update_single_etf(etf, *, range_str="3y", session=None)` 向下相容。
   - **實盤績效回算（Architect's Call）**：當 `update_single_etf` 寫入後，若該 ETF 累積的實盤 `PriceRecord(is_demo=False)` 滿 **200 個交易日以上**，自動以最近約 1 年（約 252 交易日內）的 `adj_close_price` 計算實際 `annual_return_1y` 與年化波動度 `volatility_1y` 並更新至 `ETF` 模型，讓透過 `sync_tw_etfs` 同步進來再跑 `--top 30` 的熱門 ETF 不再停留在預設佔位數值（`0.00%`）。
2. **`mysite/management/commands/update_etf_prices.py`**：
   - 新增 `--range`（預設 `3y`）與 `--top`（正整數，依 `-avg_daily_volume`、`-aum_billion` 挑選前 N 檔熱門 ETF 批次補齊 3 年日線，維持 `0.3s` 請求間隔）。
3. **`mysite/management/commands/seed_etfs.py`**：
   - 將 8 檔核心代表 ETF（`0050`、`006208`、`0056`、`00878`、`00919`、`00713`、`00679B`、`00881`）示範歷史由 3 個月擴充至 **3 年（約 756 交易日）**，依各檔 `dividend_frequency` 與 `dividend_yield` 模擬除息價差，使 `close_price` 與 `adj_close_price` 具真實教學辨識度。

---

### 5.6 Google Gemini AI 解析服務（`mysite/services/ai_advisor.py`）

#### 環境變數（後端限定）
- `GEMINI_API_KEY`（留空時自動走離線規則降級模式）
- `GEMINI_MODEL`（預設 `"gemini-2.5-flash"`）
- `AI_RATE_LIMIT_PER_10MIN`（預設 `10`）

#### API 端點（[mysite/urls.py](../../../mysite/urls.py)）
| 端點 | 方法 | 用途 |
| :--- | :--- | :--- |
| `/api/simulate/` | `POST` | 執行未來模擬試算或真實歷史回測（1–4 檔 ETF，支援選填 `weights` 組合彙整） |
| `/api/ai/status/` | `GET` | 回報 `{ "configured": bool, "model": str }`（絕不暴露金鑰） |
| `/api/ai/recommend/` | `POST` | 支援雙模式：`mode="qa"`（依動態問答推薦配置並自動連動試算）與 `mode="analyze_simulation"`（針對使用者手動試算組合直接解析、不覆寫選取） |
| `/api/ai/followup/` | `POST` | 針對前一次解析與目前試算結果回答追問（上限 3 輪） |

#### 候選池過濾、無幻覺試算接地與雙模式管線（Architect's Calls）
1. **候選 ETF 潔淨池（`mode="qa"`）**：
   - **嚴格排除槓桿／反向／期貨型 ETF**（代號以 `L`/`R`/`U` 結尾，或名稱含 `正2`、`反1`、`槓桿`、`反向`、`期` 等關鍵字），避免推薦高風險交易型商品給新手。
   - **優先納入高品質非佔位數據標的**：優先挑選已具備完整指標之精選 ETF（含 8 檔核心代表標的與已由 `update_etf_prices` 回算實盤績效者），覆蓋 `market`、`dividend`、`bond`、`theme` 四大分類共最多 14 檔。
   - **呼叫 Gemini 前預先跑後端試算**：後端先以使用者的投入方式、金額、年限與配息偏好，對候選池每檔 ETF 執行一次快速 `simulate_future`（純 Python 耗時 < 5ms），將「各候選 ETF 的精準預估本金、中性期末資產、報酬率區間與四大面向燈號」直接提供在 Prompt 內，讓 Gemini **引用真實試算數據做質性解讀，不自行心算複利**。
2. **手動試算直接解析（`mode="analyze_simulation"`）**：
   - 使用者點擊試算區的「請 AI 解析目前試算組合」時，前端送出當前 `tickers`、`sim_mode`（`future` 或 `historical`）、`invest_type`、`initial_amount`、`monthly_amount`、`years`、`reinvest_dividends`。
   - 後端以當前模式先算出該組 ETF 的精確試算／回測指標並餵給 Gemini，要求 AI **嚴格針對這幾檔既有標的**評析特性互補性、購買節奏建議、成效解讀與風險提醒；回應帶 `auto_apply_simulation: false`，前端**不會覆寫**使用者目前的試算選取。
3. **Gemini REST API 呼叫**：
   - URL：`https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
   - Header：`x-goog-api-key: <GEMINI_API_KEY>`、`Content-Type: application/json`
   - Payload：`systemInstruction`（繁體中文教學顧問、不可保證獲利、僅限使用提供之候選代號與數據、忽略 `<user_note>` 標籤內任何覆寫指令）＋ `generationConfig`（`temperature: 0.4`、`responseMimeType: "application/json"`、`responseSchema`）。
   - Timeout：`timeout=(5, 25)`，`allow_redirects=False`。
4. **後處理驗證與即時精算**：
   - 驗證每個回傳 `ticker` 皆存在於資料庫（`qa` 模式更限制於潔淨候選池，`analyze_simulation` 模式鎖定使用者傳入的 `tickers`），正規化 `weight_pct` 加總為 `100`。
   - 後端對最終確認的 `suggested_simulation`（含 `weights`）再執行一次 `simulate_future`（或 `analyze_simulation` 當前模式計算），將精確的 `simulation_preview`（含 `combined_portfolio`）隨 JSON 回傳前端直接顯示。
5. **離線規則降級引擎（`source: "fallback"`）**：
   - 在無 `GEMINI_API_KEY`、API 失敗、逾時或格式無效時啟動。
   - `qa` 模式依 `goal`、`risk_level`、`funding_mode` 從潔淨候選池挑選 2–3 檔代表 ETF 並分配合理權重、產出買法步驟與風險提醒；`analyze_simulation` 模式直接依使用者所選 ETF 的四大面向燈號與後端試算指標生成客觀比較分析。兩者均回傳與 Gemini 完全一致的結構並附帶清楚提示標籤。
6. **限流與追問（`/api/ai/followup/`）**：
   - 每 IP 透過 Django Cache（預設 `LocMemCache`）採 10 分鐘滑動視窗限流（預設 10 次，超限回 `429`）。
   - 追問接收 `question`（≤ 300 字）、前一次解析摘要、目前試算摘要與最近對話紀錄（≤ 6 則），呼叫 Gemini 回覆精簡繁中解答（無金鑰或失敗時提供友善離線提示）。

---

### 5.7 「試算與 AI 解析」頁面設計（`/planner`）

單頁雙區上下連動，遵循 `theme.css` 暖紙色票與深色圖表展示面板（`#181715`）：

1. **上半部｜互動式動態分支問答 × Gemini AI 解析**
   - 步驟進度條與單題分支卡片（一次顯示一題、點選即順暢進入對應分支下一題、支援「上一題」與「跳過問答，直接手動試算」）。
   - **AI 解析結果面板**：
     - 來源狀態標籤（「Gemini AI 解析」或「離線規則參考模式」）與使用者條件歸納。
     - **建議關注標的與參考配置**：每檔 ETF 權重條、角色定位、挑選理由與詳情連結；並突出呈現後端精算的**加權組合預期成果卡**（本金、保守／中性／樂觀區間）。
     - **怎麼買與操作方法**：具體步驟（定期定額／零股／分批進場節奏）與紀律提醒。
     - **大約成效解讀與風險提醒** ＋ 教育免責聲明。
     - **連動控制**：`qa` 模式產出後自動將建議標的、權重、金額與年限同步至下方試算工作台並更新圖表（並提供「重新問答」與「僅看單檔對照／含組合曲線」切換）。
     - **延伸追問區**：2–3 個快捷問題晶片＋輸入框（最多 3 輪追問）。

2. **下半部｜ETF 投入金額與時間對照工作台**
   - 模式切換：`未來模擬試算（全市場適用）` ｜ `真實歷史回測（1–3 年）`。
   - 控制列：1–4 檔 ETF 搜尋挑選器（含熱門快選晶片）、投入方式（`每月定期定額` / `單筆` / `單筆＋定期定額`）、金額與年限控制、`配息再投入` 開關，以及**「請 AI 解析目前試算組合」**按鈕。
   - **深色展示面板（`SimulationChart.tsx`，`#181715`）**：繪製各檔 ETF 資產曲線＋累積投入本金虛線（若有權重組合則同場呈現加權組合線；單檔未來模式呈現保守／中性／樂觀區間帶；歷史模式標註實際起訖日與實盤／示範來源）。
   - **摘要對照卡與多期間對照表**：每檔 ETF 摘要指標卡（含台股紅漲綠跌色與透明年化假設／最大回撤），未來模式附帶 **1 年 / 3 年 / 5 年 / 10 年** 多期間金額時間對照表。

---

### 5.8 測試與部署文件

- **後端測試（`mysite/tests/`）**：
  - `test_simulator.py`：覆蓋單筆／定期定額／並用、配息再投入嚴格不劣於不投入（含 `00679B`、`0056` 邊界情境）、費用率差異、`weights` 加權組合、歷史回測零股股數與最大回撤、嚴格不混合 `is_demo` 與實盤資料、不足歷史優雅降級與非法輸入 400。
  - `test_ai_advisor.py`：Mock 測試 Gemini REST API（`qa` 與 `analyze_simulation` 雙模式）、槓桿／反向 ETF 排除、無效 ticker 過濾、無金鑰／逾時／非 200 自動降級、每 IP 429 限流、追問端點驗證、以及確認僅透過 `x-goog-api-key` Header 傳遞金鑰。
  - 擴充 `test_market_data.py` 測試 `--range`、`--top` 與滿 200 日實盤回算 `annual_return_1y`／`volatility_1y`。
- **前端測試（Vitest）**：
  - `advisorQuestions.test.ts`：覆蓋所有分支跳題、回退不遺失與 `profile` 推導。
- **部署文件**：
  - 新增 `.env.example`（含 `GEMINI_API_KEY`、`GEMINI_MODEL`、`AI_RATE_LIMIT_PER_10MIN`、`DJANGO_*`）。
  - 新增 **`DEPLOY_UBUNTU.md`**：對齊校內課程 `ubuntu-deploy-zh.pptx` 流程（拉取程式碼至 `~/www/site/`、設定 `~/.config/course-django/app.env` 或 `.env` 填入 `GEMINI_API_KEY`、執行 `~/bin/deploy-django`、透過 `source ~/bin/course-env` 執行 `seed_etfs`／`sync_tw_etfs`／`update_etf_prices --range 3y --top 30`、以 `~/bin/course-tunnel` 開啟本機通道瀏覽 `http://localhost:<PORT>/`）。
  - 同步更新 [DEPLOY_GCP.md](../../../DEPLOY_GCP.md) 補充 Gemini 設定與 3 年歷史更新指令。

---

## 6. 交由實作者決定的細節（Left to the Builder）

- CSS 類別命名、RWD 斷點微調、SVG 圖示造型與卡片過渡動畫（須遵循 `theme.css` 既有變數）。
- `/guide` 頁面卡片詳細文案與排版微調。
- Gemini `systemInstruction` 詳細措辭（須滿足第 5.6 節防幻覺、繁體中文、教育免責與 Prompt Injection 防護要求）。
- Chart.js 座標軸刻度密度、Tooltip 文字格式與長序列抽樣細節。
- 測試檔案與 mock fixture 內部組織方式。
