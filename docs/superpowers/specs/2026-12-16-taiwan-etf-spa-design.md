# 台股 ETF 介紹與比較網站（前後端分離 SPA）設計文件

- **日期**：2026-12-16
- **狀態**：已完成實作與驗證
- **適用專案**：`Django_Website`（原 `mblog`，已部署於 GCP `e2-micro` Ubuntu 24.04 VM）

---

## 1. 專案意圖與核心價值（Intent & Why）

將現有的課程部落格 `mblog` 完整轉型為專注於 **台灣股市 ETF（全台幣計價）** 的介紹、市場價格追蹤與量化互動比較網站。

訪客不需要在多個財經網站與券商表格間來回切換，就能在同一個流暢的單頁應用（SPA）中：
1. 透過**即時條件篩選滑桿**（費用率上限、最低殖利率、最小規模、分類與燈號條件）零刷新篩選出符合需求的台股 ETF。
2. 以透明、可驗證的**四大面向三級燈號判定（優良 / 適中 / 留意）**快速看懂每檔 ETF 的特性與強弱項，且**刻意不計算單一總分**，避免誤導「只有一檔最強 ETF」的錯誤觀念。
3. 檢視單檔 ETF 的**最新市場報價、近 3 個月價格走勢圖**與基礎投資介紹，並勾選 **2–4 檔 ETF 並排比較**四大面向數據與正規化報酬率（%）走勢疊圖。

---

## 2. 目標、非目標與反目標（Goals, Non-Goals, Anti-Goals）

### Goals（必須達成）
- 整站轉型為純台股 ETF 網站（移除原本 `Post` 部落格文章與前台路由）。
- 內建 8 檔具代表性的台股 ETF 初始資料與近 3 個月範例日收盤資料（涵蓋市值型、高股息、債券型、主題型：`0050`、`006208`、`0056`、`00878`、`00919`、`00713`、`00679B`、`00881`），確保首次部署或離線環境立即有完整數據與圖表可看。
- 完整實作四大面向（**費用效率、配息能力、績效與波動、規模與流動性**）的三級燈號判定邏輯（**優良 / 適中 / 留意**），並公開每項門檻與實際數據。
- 提供純後端排程指令 `python manage.py update_etf_prices` 輕量更新市場報價與歷史收盤價，網頁端不暴露任何對外觸發更新的按鈕。
- 提供流暢的 React SPA 介面，核心互動為**零刷新條件篩選滑桿**、單檔詳情走勢圖，以及 **2–4 檔並排比較＋正規化走勢疊圖**。
- 維持安全邊界：ETF 基礎介紹採用 `Markdown` + `nh3` 白名單清理後輸出，全站標註「資料僅供教學與參考，非投資建議」。
- 能在現有 **GCP `e2-micro`（1 GB RAM）** 上穩定部署與運作。

### Non-Goals（本期不做）
- 不支援美股或其他海外市場 ETF（僅限台股 ETF，台幣計價）。
- 不提供即時盤中逐筆撮合／WebSocket 報價（僅追蹤最新市場價／每日收盤價與近 3 個月歷史走勢）。
- 不做一般訪客註冊登入、自選股雲端同步、投資試算器或投資組合權重模擬（留待未來擴充）。
- 不整合第 07 章 AI 問答功能。

### Anti-Goals（就算技術可行也絕不能發生）
- **絕不計算單一「總分」或「綜合排名」**：高股息與市值型 ETF 目標不同，強行加總會誤導訪客。
- **絕不在網頁端放公開「立即更新報價」按鈕**：避免公網爬蟲刷爆導致伺服器 IP 被報價源限流或消耗資源。
- **絕不在 `e2-micro`（1 GB RAM）安裝 `pandas`/`numpy` 或於伺服器端跑 `npm run build`**：避免記憶體不足（OOM）導致服務崩潰。
- **絕不將未清理的原始 HTML／Markdown 直接注入前端 DOM（XSS）**。

---

## 3. 環境與系統限制（Constraints）

- **主機規格**：GCP Compute Engine `e2-micro`（2 共用 vCPU、1 GB RAM、Ubuntu 24.04 LTS、Nginx + Gunicorn 2 workers + systemd）。
- **資料庫**：沿用本機 SQLite（`db.sqlite3`），單機讀多寫少，查詢快且免額外資料庫費用。
- **本機建置環境**：Windows 開發機已安裝 Python 3.12（`.venv`）、Django 5.2.18 LTS、Node.js `v26.13.1`、npm `11.20.0`。
- **外部報價特性**：台股上市 ETF（如 `0050`）與上櫃債券 ETF（如 `00679B`）分屬證交所（`.TW`）與櫃買中心（`.TWO`）；模型須紀錄市場別（`TWSE` / `TPEX`）以便組出正確查詢代碼。

---

## 4. 架構方案比較與決策（Approaches）

在設計討論中評估了三種實作方案：

| 方案 | 做法摘要 | 取捨 | 結果 |
| :--- | :--- | :--- | :--- |
| **方案 A** | 在現有 `mysite` 內重構，採 Django Template + Bootstrap 5.3.8 + Chart.js + 純 `requests` 報價 | 部署最簡、無需前端建置；但篩選與比較切換須透過 URL 參數整頁刷新，量化滑桿互動較不即時 | 未選用 |
| **方案 B** | 新建獨立 `etf` App 並安裝 `yfinance`（附帶 `pandas`/`numpy`） | 報價語法短；但重型依賴在 1 GB RAM 的 `e2-micro` 易 OOM 且例外控制較差 | 未選用 |
| **方案 C（已選用）** | **Django JSON API ＋ 前端 SPA（React + Vite + TypeScript + Chart.js）前後端分離架構** | 需維護前端建置產物與 Nginx 路由；但可提供**零刷新即時條件篩選滑桿、即時比較與互動圖表**，完全符合訪客量化互動需求 | **使用者選定** |

### 架構師工程決策（Architect's Calls）

以下技術細節由設計者依限制決定，供審閱確認：
1. **後端 API 不額外安裝 DRF**：直接使用 Django 5.2 內建 `JsonResponse` 與純 Python 序列化函式，維持零額外重型依賴、低記憶體佔用與極快啟動速度。
2. **報價抓取採用純 `requests` 呼叫 Yahoo Finance v8 Chart JSON 端點**（`https://query1.finance.yahoo.com/v8/finance/chart/{ticker}.{TW|TWO}?range=3mo&interval=1d`）：不需 `pandas`/`numpy`，單次請求同時取回最新價、前收價與近 3 個月每日收盤價，並搭配明確 `timeout=(5, 15)`、User-Agent 與錯誤處理。
3. **前端技術棧與視覺設計系統（「溫暖的一頁紙」人文暖色風）**：
   - React 19 + TypeScript + Vite + Chart.js（封裝輕量折線圖與正規化疊圖元件）+ 純 CSS 變數設計系統（RWD 支援手機與桌機）。
   - **官方核心色票**（依使用者指定之設計參考）：
     - 奶油紙主背景：`#FAF9F5`
     - 柔米次級表面／篩選區底色：`#EFE9DE`
     - 墨黑主文字：`#141413`（搭配暖灰次文字 `#5C5A54` 與細緻紙質格線／邊框 `#E3DDD1`）
     - 陶土橙（Terracotta）強調色：`#CC785C`（嚴格克制，只給主要按鈕、滑桿控制點與關鍵選中狀態；按鈕圓角統一 `8px`）
     - 深色展示面板：`#181715`（用於承載核心產品展示區：單檔 3 個月價格走勢圖與比較頁正規化報酬率疊圖面板）
   - **字體與排版**：標題採人文襯線字體（`Noto Serif TC` / `Georgia` / `serif`，字重 `400`），內文採清晰無襯線，所有價位、百分比與規模數值皆使用 `font-variant-numeric: tabular-nums` 對齊。
   - **三級燈號與台股漲跌色**（調和至暖色紙質低飽和度，不刺眼）：優良（沉穩綠 `#2D6A4F`）、適中（溫潤琥珀 `#9A6700`）、留意（暖磚紅 `#A63D2F`）；台股沿用紅漲綠跌慣例。
4. **GCP `e2-micro` 部署與本機執行方式**：
   - 前端原始碼放在專案根目錄 `frontend/`；建置後的純靜態檔輸出至 `frontend/dist/` 並**納入 Git 版控**（讓 `e2-micro` 沿用既有 `git pull` 流程即可更新前端，完全不需在 1 GB RAM 伺服器安裝 Node.js）。
   - Nginx 路由分工（生產環境）：
     - `/api/` → `proxy_pass http://127.0.0.1:8000`（Django API）
     - `/admin/` 與 `/static/` → Django Admin 與 `staticfiles/`
     - 其餘路徑 `/` → `root /home/<USER>/mblog/frontend/dist; try_files $uri $uri/ /index.html;`（SPA History Fallback）
   - 本機單獨執行相容性：Django 內建一個輕量 SPA fallback 檢視（於 `/api/` 與 `/admin/` 之後），當 `frontend/dist/index.html` 存在時直接提供建置後的前端頁面與資源，因此在本機只跑 `python manage.py runserver` 也能直接瀏覽完整網站；前端開發期則由 Vite Dev Server（`:5173`）透過 `vite.config.ts` proxy 轉發 `/api` 至 `:8000`，維持同源、無需額外 CORS 套件。
   - 本專案實作範圍涵蓋所有前後端程式碼、測試、建置產物與更新後的 Nginx / `crontab` 部署指令；實際連進 GCP VM 執行 `git pull` 與重載 Nginx 由使用者依指令操作。

---

## 5. 詳細系統設計

### 5.1 資料模型（`mysite/models.py`）

移除舊的 `Post` 模型（透過正式 Django migration `0002_...` 刪除 `Post` 並建立 `ETF`、`PriceRecord`）。

#### `ETF` 模型
| 欄位 | 型別與約束 | 說明 |
| :--- | :--- | :--- |
| `ticker` | `CharField(max_length=12, unique=True)` | 台股 ETF 代號（例：`0050`、`00679B`），URL 主識別鍵 |
| `name` | `CharField(max_length=100)` | ETF 中文名稱（例：`元大台灣50`） |
| `category` | `CharField(max_length=20, choices=...)` | 分類：`market`（市值型）、`dividend`（高股息）、`bond`（債券型）、`theme`（主題型） |
| `exchange` | `CharField(max_length=10, choices=...)` | 掛牌市場：`TWSE`（上市 `.TW`）、`TPEX`（上櫃 `.TWO`） |
| `issuer` | `CharField(max_length=60)` | 發行投信（例：`元大投信`、`國泰投信`） |
| `tracking_index` | `CharField(max_length=120)` | 追蹤指數名稱 |
| `dividend_frequency` | `CharField(max_length=20, choices=...)` | 配息頻率：`monthly`（月配）、`quarterly`（季配）、`semiannual`（半年配）、`annual`（年配）、`none`（不配息） |
| `expense_ratio` | `DecimalField(max_digits=5, decimal_places=2)` | 內扣總費用率（%，例：`0.43`） |
| `dividend_yield` | `DecimalField(max_digits=5, decimal_places=2)` | 近一年年化殖利率（%，例：`3.20`） |
| `annual_return_1y` | `DecimalField(max_digits=6, decimal_places=2)` | 近一年含息／參考報酬率（%，例：`28.50`） |
| `volatility_1y` | `DecimalField(max_digits=5, decimal_places=2)` | 近一年年化波動度（%，例：`18.40`） |
| `aum_billion` | `DecimalField(max_digits=8, decimal_places=2)` | 基金規模（新台幣億元，例：`4200.00`） |
| `avg_daily_volume` | `PositiveIntegerField()` | 日均成交量（張，例：`15000`） |
| `latest_price` | `DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)` | 最新市場／收盤價（台幣） |
| `previous_close` | `DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)` | 前一交易日收盤價（計算漲跌與漲跌幅 %） |
| `price_updated_at` | `DateTimeField(null=True, blank=True)` | 最後一次價格更新時間 |
| `price_source` | `CharField(max_length=10, choices=[("demo","示範資料"),("live","實盤報價")], default="demo")` | 標示目前價格與走勢屬於初始示範資料或已更新為 Yahoo Finance 實盤報價 |
| `summary` | `CharField(max_length=240)` | 一句話特色摘要（顯示於卡片與比較表） |
| `overview_md` | `TextField()` | Markdown 基礎介紹（選股邏輯、適合族群、注意事項），API 回傳前一律經 `Markdown` + `nh3` 白名單清理為安全 `overview_html` |
| `analyst_note` | `TextField(blank=True)` | 後台可選填的四大面向人工短評 |

- 預設排序：`Meta.ordering = ("ticker",)`。
- 衍生屬性：`price_change`（`latest_price - previous_close`）、`price_change_pct`（漲跌幅 %）。

#### `PriceRecord` 模型（近 3 個月歷史日收盤）
| 欄位 | 型別與約束 | 說明 |
| :--- | :--- | :--- |
| `etf` | `ForeignKey(ETF, on_delete=CASCADE, related_name="price_records")` | 所屬 ETF |
| `trade_date` | `DateField()` | 交易日期 |
| `close_price` | `DecimalField(max_digits=8, decimal_places=2)` | 收盤價（台幣，用於單檔 ETF 價格走勢圖） |
| `adj_close_price` | `DecimalField(max_digits=8, decimal_places=2)` | 含息還原收盤價（台幣，用於多檔比較頁的正規化報酬率疊圖，避免季配息 ETF 除息日視覺失真；示範資料預設同 `close_price`） |
| `volume` | `PositiveBigIntegerField(default=0)` | 當日成交量（張，整數） |
| `is_demo` | `BooleanField(default=False)` | 是否為種子示範紀錄；首次成功抓取實盤報價時會清除該 ETF 所有 `is_demo=True` 紀錄，避免與實盤日期混雜 |

- 唯一約束：`UniqueConstraint(fields=["etf", "trade_date"], name="uniq_etf_trade_date")`
- 預設排序：`Meta.ordering = ("trade_date",)`

---

### 5.2 四大面向三級燈號判定規則（`mysite/evaluation.py`）

每個面向獨立判定為三個等級，**絕不加總分數**：
- `good`：**優良**（綠燈）
- `moderate`：**適中**（黃燈）
- `caution`：**留意**（紅燈）

| 面向 | 指標欄位 | 優良（`good`） | 適中（`moderate`） | 留意（`caution`） |
| :--- | :--- | :--- | :--- | :--- |
| **1. 費用效率** (`cost`) | `expense_ratio`（%） | `<= 0.35%` | `0.36% ~ 0.65%` | `> 0.65%` |
| **2. 配息能力** (`dividend`) | `dividend_yield`（%） | `>= 5.00%` | `2.50% ~ 4.99%` | `< 2.50%` |
| **3. 績效與波動** (`performance`) | `annual_return_1y`（%）與 `volatility_1y`（%） | 報酬 `>= 10%` 且波動 `<= 20%`（或報酬 `>= 15%` 且波動 `<= 25%`） | 未達優良，但報酬 `>= 0%` 且波動 `<= 28%` | 報酬 `< 0%` 或波動 `> 28%` |
| **4. 規模與流動性** (`liquidity`) | `aum_billion`（億元）與 `avg_daily_volume`（張） | 規模 `>= 300 億` 且日均量 `>= 3,000 張` | 規模 `>= 50 億` 且日均量 `>= 500 張` | 規模 `< 50 億` 或日均量 `< 500 張` |

> **設計註記（Architect's Call）**：上述門檻係依台灣 ETF 市場常見區間設計（例如 006208 費用率 ~0.24% 為優良、0050 ~0.43% 為適中；高股息 ETF 殖利率 >= 5% 為優良、市值型 2.5%–4.99% 為適中；大型熱門 ETF 規模 >= 300 億為優良）。所有門檻常數集中定義於 `mysite/evaluation.py`，並透過 API 一併回傳 `rule_text` 與 `reason`，前端直接呈現判定依據，完全透明。

---

### 5.3 報價更新服務與排程指令（`mysite/services/market_data.py`）

- Management Command：`python manage.py update_etf_prices [--ticker 0050]`
- 請求來源：`https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=3mo&interval=1d`（`TWSE` 用 `{ticker}.TW`，`TPEX` 用 `{ticker}.TWO`）。
- 網路防禦：
  - 使用 `requests.Session`，明確設定 `timeout=(5, 15)`、`allow_redirects=False`、合法 `User-Agent`。
  - 逐檔抓取間隔 `0.3` 秒避免觸發限流；單檔失敗時記錄錯誤並繼續更新其他檔，不中斷整體排程。
  - 更新成功時：先刪除該 ETF 既有的 `is_demo=True` 示範價格紀錄，再以 `update_or_create` 寫入近 90 天實盤 `PriceRecord`（同時保存 `close` 與 `adjclose`，累積保留歷史不硬刪舊實盤資料），並更新 `ETF.latest_price`、`previous_close`、`price_updated_at` 與 `price_source="live"`。
- 伺服器排程（於 GCP `e2-micro` 上透過 `crontab -e` 設定，台北時間週一至週五 14:10 收盤後自動執行）：
  ```cron
  10 14 * * 1-5 cd /home/<USER>/mblog && set -a && . ./.env && set +a && /home/<USER>/mblog/.venv/bin/python manage.py update_etf_prices >> /home/<USER>/mblog/update_prices.log 2>&1
  ```
- 初始資料指令：`python manage.py seed_etfs`（冪等建立 8 檔台股 ETF 與約 60 個交易日的擬真近 3 個月歷史收盤曲線，若資料已存在則不覆蓋已更新的真實報價）。

---

### 5.4 後端 JSON API 規格（唯讀，供 SPA 呼叫）

所有 API 皆位於 `/api/` 下，只接受 `GET` 請求，回應 `application/json; charset=utf-8`：

1. **`GET /api/etfs/`**
   - 回傳全部台股 ETF 列表（含基本資訊、最新報價、漲跌幅、四大面向數值與三級燈號判定結果、各面向門檻說明 `criteria`、最近更新時間 `last_updated_at`）。
   - 支援可選查詢參數（`category`、`q`），但前端 SPA 會一次載入全清單（台股精選數十檔 JSON 僅數 KB），在瀏覽器端執行**零延遲條件篩選滑桿**！
2. **`GET /api/etfs/<ticker>/`**
   - 不存在回傳 `404` JSON `{"error": "找不到指定的 ETF"}`。
   - 回傳單檔 ETF 完整資訊、四大面向燈號與判定理由、已通過 `nh3` 清理的 `overview_html`、`analyst_note`，以及 `price_history: [{"date": "YYYY-MM-DD", "close": 195.5, "volume": 12000}, ...]`。
3. **`GET /api/etfs/compare/?tickers=0050,00878,0056`**
   - 驗證 `tickers` 數量為 2–4 檔且皆存在（格式不符回傳 `400` JSON）。
   - 回傳所選 ETF 完整欄位、四大面向燈號對照、各量化指標的**領先標記（`highlights`）**（例如最低費用率、最高殖利率、最高近一年報酬、最低波動度、最大規模、最高日均量），以及供疊圖使用的**正規化報酬率序列**（以共同起始日為 `0.00%` 計算每日累計漲跌幅 `%`）。

---

### 5.5 前端 SPA 頁面設計與量化互動體驗（`frontend/`）

#### 整體頁面佈局（文字草圖）

```text
+-------------------------------------------------------------------+
| [Logo] 台股 ETF 評析比較     [總覽與篩選]  [並排比較 (已選 2)]  [後台] |
+-------------------------------------------------------------------+
| 量化條件篩選器（即時滑桿，零刷新）                                    |
| 搜尋：[ 0050 / 高股息... ]   分類：[全部][市值型][高股息][債券][主題] |
| 費用率上限: [====o----] <= 0.60%   最低殖利率: [--o======] >= 3.0% |
| 最小規模:   [--o======] >= 50億    燈號篩選: [費用優良][配息優良]... |
| 符合條件：6 / 8 檔  [重設條件]                                      |
+-------------------------------------------------------------------+
| [ 0050 元大台灣50 ]   $195.50 (+1.24%)          [✓ 加入比較]        |
| 市值型 · 半年配 · 規模 4,200億                                       |
| 費用: [黃 適中 0.43%]  配息: [黃 適中 3.2%]                          |
| 績效: [綠 優良 +28.5%] 流動: [綠 優良 15,000張]                      |
|                                              [查看詳情與走勢 →]     |
+-------------------------------------------------------------------+
| 浮動比較列（已勾選 2~4 檔時出現）：[0050 ×] [00878 ×]  [開始並排比較 →] |
+-------------------------------------------------------------------+
```

#### 三大視圖（React Router Client-Side Routing）
1. **總覽與量化篩選頁（`/`）**：
   - 搜尋框（即時比對代號、名稱、追蹤指數）＋ 分類標籤（全部／市值型／高股息／債券型／主題型）。
   - **量化條件滑桿區**：
     - 總費用率上限滑桿（`0.10% ~ 1.50%`，步進 `0.05%`）
     - 最低年化殖利率滑桿（`0.0% ~ 12.0%`，步進 `0.5%`）
     - 最小基金規模滑桿（`0 ~ 3,000 億元`，步進 `50 億`）
     - 最大年化波動度滑桿（`5% ~ 35%`，步進 `1%`）
     - 四大面向燈號快速過濾器（可點選只看某面向為「優良」的 ETF）
     - 排序切換（依代號、費用率由低到高、殖利率由高到低、規模由大到小、近一年報酬由高到低）
   - 即時顯示「符合條件 X / Y 檔」與空結果提示（附一鍵重設按鈕）。
   - 每張 ETF 卡片顯示最新價格、漲跌與漲跌幅（台股慣例：**紅漲綠跌**！）、四大面向三級燈號標籤，以及「加入比較」勾選框（最多選 4 檔，底部出現浮動比較列）。
2. **單檔 ETF 詳情頁（`/etf/:ticker`）**：
   - 頂部行情卡：代號、名稱、市場別、發行投信、追蹤指數、最新收盤價、漲跌點與漲跌幅（紅漲綠跌）、資料更新時間。
   - **近 3 個月收盤價走勢圖（Chart.js）**：可滑鼠 hover 查看每日日期與收盤價，並顯示區間最高／最低與 3 個月區間漲跌幅。
   - **四大面向三級燈號判定區**：4 張卡片清楚列出每個面向的燈號（優良／適中／留意）、實際數值、判定門檻說明，以及後台人工短評。
   - **基礎介紹區**：渲染後端經 `nh3` 清理的安全 HTML（追蹤指數介紹、選股邏輯、適合投資人與風險提醒）。
   - 快速「加入比較」按鈕與返回清單連結。
3. **多檔並排比較頁（`/compare`）**：
   - 支援 URL 分享（`/compare?tickers=0050,00878`），頁面頂部可直接增減要比較的 ETF（2–4 檔）。
   - **近 3 個月正規化報酬率（%）疊圖（Chart.js）**：將所選 ETF 於共同起始日的基準設為 `0%`，讓不同股價（例如 195 元的 0050 與 22 元的 00878）能在同一張折線圖直觀比較走勢與波動幅度。
   - **四大面向燈號與細項數據對照表**：並排顯示每檔 ETF 的燈號、費用率、殖利率、配息頻率、近一年報酬、波動度、規模與日均成交量，並為每個單項指標高亮標示表現較佳者（不計算總分）。
   - 頁尾固定顯示免責聲明：「本網站資料與燈號判定僅供物件導向程式設計課程教學與研究參考，不構成任何投資建議。」

---

### 5.6 安全與測試策略

- **後端測試（`mysite/tests.py`）**：
  - `evaluation.py` 四大面向所有邊界值單元測試（確認優良／適中／留意三級切點正確，且不存在總分欄位）。
  - API 端點測試：`/api/etfs/`、`/api/etfs/<ticker>/`（200 與 404）、`/api/etfs/compare/`（2–4 檔正常、少於 2 檔或不存在代號回傳 400）、驗證拒絕非 `GET` 方法（405）。
  - XSS 防護測試：`overview_md` 夾帶 `<script>`、`onerror`、`javascript:` 在 API 回傳的 `overview_html` 中必須全數被 `nh3` 清除。
  - `market_data.py` 離線 mock 測試：模擬正常 `.TW`/`.TWO` JSON 回應、逾時、連線失敗、畸形 JSON，確認寫入 `PriceRecord` 與更新 `latest_price` 正確且單檔失敗不影響其他檔。
- **前端測試與建置驗證**：
  - `npm run build`（含 TypeScript 型別檢查 `tsc -b`）必須零錯誤通過。
  - 核心篩選邏輯抽成純 TypeScript 函式（`frontend/src/utils/filterEtfs.ts`），撰寫單元測試（Vitest 或 Node test runner）驗證滑桿篩選條件與邊界值。
- **端對端驗證**：啟動本機 Django + 前端開發／建置靜態服務，確認 API 與 SPA 所有路由正常運作。

---

## 6. 交由實作者決定的細節（Left to the Builder）

- 前端細部間距、Chart.js 工具提示格式與手機版卡片摺疊樣式（嚴格遵守第 4 節定義之「溫暖的一頁紙」色票與字體規範）。
- 初始 8 檔台股 ETF 的具體基礎介紹文案與近 60 個交易日的種子曲線產生邏輯（只要價格區間貼近台股常識並清楚標示為初始示範資料，待排程更新為實盤收盤價）。
- Vite dev proxy 設定檔細項與 Django 靜態檔整合腳本。
