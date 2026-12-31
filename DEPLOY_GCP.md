# 台股 ETF 評析與比較 SPA — GCP `e2-micro` 更新部署指引

因為建置後的前端靜態檔 `frontend/dist/` 已直接納入 Git，GCP `e2-micro`（1 GB RAM）**不需要**安裝 Node.js，只要在 SSH 依序執行以下兩段指令即可完成升級上線。

---

## 1. 拉取新版程式、設定 Gemini 金鑰、執行遷移與初始化資料

正式環境務必關閉除錯模式並設定固定的 `DJANGO_SECRET_KEY`（可用 `python3 -c "import secrets; print(secrets.token_urlsafe(50))"` 產生）。在 `~/mblog/.env` 中補充 Google Gemini API 設定（未設時會自動使用離線規則參考模式，詳見 `.env.example`）：

```ini
DJANGO_DEBUG=False
DJANGO_SECRET_KEY=請換成一長串隨機字串
GEMINI_API_KEY=你的_Google_Gemini_API_Key
GEMINI_MODEL=gemini-2.5-flash
AI_RATE_LIMIT_PER_10MIN=10
```

接著依序執行更新：

```bash
cd ~/mblog
git pull
source .venv/bin/activate
python -m pip install -r requirements.txt gunicorn
set -a; source ~/mblog/.env; set +a
python manage.py migrate
python manage.py seed_etfs
python manage.py sync_tw_etfs
python manage.py update_etf_prices --range 3y --top 30
python manage.py collectstatic --noinput
sudo systemctl restart mblog
```

*(若想為特定 ETF 補齊近 3 年完整 Yahoo Finance 歷史走勢，可執行 `python manage.py update_etf_prices --ticker 0050 --range 3y`。若要部署於校內課程 Ubuntu 伺服器，請改參閱 [DEPLOY_UBUNTU.md](./DEPLOY_UBUNTU.md)。)*

---

## 2. 更新 Nginx 設定（供應 SPA 前端＋代理 `/api/` 與 `/admin/`）

```bash
USER_NAME=$(whoami)
VM_IP=$(curl -s -H "Metadata-Flavor: Google" http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip)

chmod o+rx "/home/${USER_NAME}" "/home/${USER_NAME}/mblog" "/home/${USER_NAME}/mblog/frontend" "/home/${USER_NAME}/mblog/frontend/dist"

sudo tee /etc/nginx/sites-available/mblog > /dev/null <<EOF
server {
    listen 80;
    server_name ${VM_IP};

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location /admin/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location /static/ {
        alias /home/${USER_NAME}/mblog/staticfiles/;
    }

    location / {
        root /home/${USER_NAME}/mblog/frontend/dist;
        try_files \$uri \$uri/ /index.html;
    }
}
EOF

sudo nginx -t && sudo systemctl reload nginx
echo "=== 更新完成！請開啟 http://${VM_IP}/ ==="
```

---

## 3. 設定每日收盤後自動更新報價（`crontab`）

執行 `crontab -e`（首次選 `1` nano），在最下方加入一行（台北時間週一至週五 14:10，若伺服器為 UTC 時區請改為 `10 6 * * 1-5`）：

```cron
10 6 * * 1-5 cd /home/<USER>/mblog && set -a && . ./.env && set +a && /home/<USER>/mblog/.venv/bin/python manage.py sync_tw_etfs >> /home/<USER>/mblog/update_prices.log 2>&1
```

*(將 `<USER>` 換成 `whoami` 顯示的帳號名稱。)*
