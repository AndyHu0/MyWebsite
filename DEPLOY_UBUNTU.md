# 台股 ETF 評析、投入金額時間對照與 Gemini AI 解析 — 校內 Ubuntu 伺服器部署指引

本指引完全對應課程投影片 `ubuntu-deploy-zh.pptx` 的部署流程（`~/www/site/`、`~/bin/deploy-django`、`~/bin/course-env`、`~/bin/course-tunnel`）。

> **免安裝 Node.js**：前端建置產物 `frontend/dist/` 已納入 Git，並由 Django 內建路由直接透過個人 Gunicorn 供應完整 SPA，不需要另外設定 Nginx。

---

## 1. 透過校內 VPN 以 SSH 登入課程 Ubuntu 伺服器（終端機 A）

將 `LOGIN` 換成自己的小寫學號，`SERVER_IP` 換成教師提供的伺服器位址：

```bash
ssh LOGIN@SERVER_IP
```

確認家目錄具備課程工具（`~/bin/deploy-django`、`~/bin/course-env`、`~/bin/course-tunnel`）：

```bash
whoami
cat ~/COURSE-DJANGO.txt
```

---

## 2. 將本專案部署至 `~/www/site/`

### 首次部署（以 Git 取得專案）

```bash
mkdir -p ~/www
git clone https://github.com/AndyHu0/MyWebsite.git ~/www/site
cd ~/www/site
ls manage.py requirements.txt
```

> 若 `~/www/site` 原本已存在舊版 `mblog` 檔案，可先備份再重新 clone：
> `mv ~/www/site ~/www/site.bak && git clone https://github.com/AndyHu0/MyWebsite.git ~/www/site`

### 後續更新程式

```bash
cd ~/www/site
git pull
```

確認專案第一層確實包含 `manage.py`、`requirements.txt` 與 `mblog/`（對應課程預設 `COURSE_PROJECT=mblog`）。

---

## 3. 設定 Google Gemini API Key（選填；未設仍可運作）

支援三種方式設定金鑰，**優先順序為：管理後台 `/admin/` ＞ 環境變數（`app.env`／`.env`）**：

### 方式 A（最推薦，免 SSH 改檔、免重啟）：直接登入管理後台填入
完成步驟 5 的 `createsuperuser` 後，透過瀏覽器開啟 `http://localhost:<LOCAL_PORT>/admin/` 登入 → 點選左側 **「AI 服務設定」** → 貼上你的 Google Gemini API Key 按「儲存」即立刻生效並永久保留於該主機資料庫（金鑰介面具密碼遮罩且不會隨 Git 上傳）。

### 方式 B：寫入課程設定檔 `~/.config/course-django/app.env`

```bash
nano ~/.config/course-django/app.env
```

確認包含（將金鑰換成自己於 Google AI Studio 申請的 API Key）：

```ini
COURSE_PROJECT=mblog
DJANGO_SETTINGS_MODULE=course_settings
DJANGO_SECRET_KEY=請換成一長串隨機字串
DJANGO_DEBUG=False
GEMINI_API_KEY=你的_Google_Gemini_API_Key
GEMINI_MODEL=gemini-2.5-flash
AI_RATE_LIMIT_PER_10MIN=10
```

### 方式 C：寫入專案根目錄 `.env`

```bash
cd ~/www/site
cp .env.example .env
nano .env
```

*(若尚未申請金鑰、或校內主機防火牆限制連線外部 API，網站會自動切換為「離線規則參考模式」，動態分支問答與試算連動仍可完整展示。)*

---

## 4. 建立虛擬環境並執行課程部署工具

```bash
cd ~/www/site
python3 -m venv .venv
source .venv/bin/activate
~/bin/deploy-django
```

`~/bin/deploy-django` 會依序執行 `pip install -r requirements.txt`、`manage.py check`、`migrate`、`collectstatic`，並以個人 systemd 啟動 Gunicorn 監聽個人 Unix socket。看到 **「Gunicorn 已回應 HTTP」** 即部署成功。

---

## 5. 初始化台股 ETF 資料與管理員帳號

啟用 `.venv` 並載入 `~/bin/course-env`，讓管理指令與線上網站共用相同設定：

```bash
cd ~/www/site
source .venv/bin/activate
source ~/bin/course-env
python manage.py check
python manage.py seed_etfs
```

* `seed_etfs` 會立即建立 8 檔具代表性的台股 ETF 與**近 3 年示範歷史日線**（離線環境也能完整體驗 1～3 年歷史回測）。
* 若校內主機可連外網，接著可同步全市場台股 ETF 並補齊前 30 檔熱門標的之 3 年真實歷史日線：

```bash
python manage.py sync_tw_etfs
python manage.py update_etf_prices --range 3y --top 30
```

建立 Django 後台管理員帳號（首次部署）：

```bash
python manage.py createsuperuser
```

---

## 6. 開啟 SSH 通道並於瀏覽器檢查網站（終端機 B）

1. 在 Ubuntu（終端機 A）產生個人 SSH 通道指令：

```bash
~/bin/course-tunnel
```

2. 在自己電腦另開一個 **全新終端機 B**（保持校內 VPN 連線），貼上 `ssh -NT ...` 整行指令並輸入 Ubuntu 密碼、保持視窗開啟。
   *(若出現 `Address already in use`，在終端機 A 改執行 `~/bin/course-tunnel <下一個埠號>` 再重連。)*
3. 在本機瀏覽器開啟對應網址檢查各頁面：
   * 認識 ETF（首頁）：`http://localhost:<LOCAL_PORT>/`
   * 試算與 AI 解析：`http://localhost:<LOCAL_PORT>/planner`
   * ETF 總覽與篩選：`http://localhost:<LOCAL_PORT>/etfs`
   * 並排比較：`http://localhost:<LOCAL_PORT>/compare`
   * 管理後台（含 AI 服務設定、一鍵測試 Gemini 連線與即時同步報價）：`http://localhost:<LOCAL_PORT>/admin/`

---

## 7. 即時更新與每日定時自動同步（選配）

* **單檔自動即時更新**：已預設啟用（可於 `/admin/` →「AI 服務設定」調整開關與冷卻分鐘數）；訪客點開單檔 ETF 詳情時，若該檔報價超過 15 分鐘未更新會自動抓取 Yahoo Finance 最新盤中／收盤價。
* **後台手動一鍵同步**：登入 `/admin/mysite/etf/` 後可點右上角「同步全市場最新報價（TWSE / TPEx）」，或勾選 ETF 使用動作「立即抓取已勾選 ETF 最新報價與 3 年走勢」。
* **每日收盤後定時排程（`crontab -e`）**：

```cron
15 14 * * 1-5 bash -c 'cd ~/www/site && source .venv/bin/activate && source ~/bin/course-env && python manage.py sync_tw_etfs && python manage.py update_etf_prices --range 3y --top 30' >> $HOME/www/site/update_prices.log 2>&1
```
