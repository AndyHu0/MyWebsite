import { useEffect, useMemo, useRef, useState } from "react";
import {
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import type { PricePoint } from "../types/etf";
import { InfoIcon } from "./Icons";
import { formatPrice, formatSignedPct } from "../utils/format";

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend,
  Filler
);

type ChartRange = "3m" | "1y" | "3y";

const RANGE_OPTIONS: Array<{ key: ChartRange; label: string; days: number }> = [
  { key: "3m", label: "近 3 個月", days: 92 },
  { key: "1y", label: "近 1 年", days: 365 },
  { key: "3y", label: "近 3 年", days: 1095 },
];

interface PriceChartProps {
  ticker: string;
  name: string;
  history: PricePoint[];
  priceSourceLabel: string;
}

function sliceByDays(history: PricePoint[], days: number): PricePoint[] {
  if (history.length < 2) {
    return history;
  }
  const latestMs = Date.parse(history[history.length - 1].date);
  if (Number.isNaN(latestMs)) {
    return history;
  }
  const cutoffMs = latestMs - days * 86_400_000;
  const sliced = history.filter((p) => Date.parse(p.date) >= cutoffMs);
  return sliced.length >= 2 ? sliced : history;
}

export function PriceChart({
  ticker,
  name,
  history,
  priceSourceLabel,
}: PriceChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [range, setRange] = useState<ChartRange>("3m");

  const spanDays = useMemo(() => {
    if (history.length < 2) {
      return 0;
    }
    const startMs = Date.parse(history[0].date);
    const endMs = Date.parse(history[history.length - 1].date);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      return 0;
    }
    return Math.round((endMs - startMs) / 86_400_000);
  }, [history]);

  const showRangeSwitcher = spanDays > 110;
  const activeOption =
    RANGE_OPTIONS.find((opt) => opt.key === range) ?? RANGE_OPTIONS[0];

  const visibleHistory = useMemo(
    () => (showRangeSwitcher ? sliceByDays(history, activeOption.days) : history),
    [history, showRangeSwitcher, activeOption.days]
  );

  const hasEnoughHistory = visibleHistory.length >= 2;
  const latestPoint = history.length > 0 ? history[history.length - 1] : null;

  const stats = useMemo(() => {
    if (visibleHistory.length < 2) {
      return null;
    }
    const closes = visibleHistory.map((p) => p.close);
    const high = Math.max(...closes);
    const low = Math.min(...closes);
    const first = closes[0];
    const last = closes[closes.length - 1];
    const changePct = first > 0 ? ((last - first) / first) * 100 : 0;
    return {
      high,
      low,
      changePct,
      startDate: visibleHistory[0].date,
      endDate: visibleHistory[visibleHistory.length - 1].date,
    };
  }, [visibleHistory]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || visibleHistory.length < 2) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const gradient = ctx.createLinearGradient(0, 0, 0, 300);
    gradient.addColorStop(0, "rgba(204, 120, 92, 0.28)");
    gradient.addColorStop(1, "rgba(204, 120, 92, 0.0)");

    const chart = new Chart(ctx, {
      type: "line",
      data: {
        labels: visibleHistory.map((p) => p.date),
        datasets: [
          {
            label: `${ticker} 收盤價 (TWD)`,
            data: visibleHistory.map((p) => p.close),
            borderColor: "#CC785C",
            backgroundColor: gradient,
            borderWidth: 2.2,
            fill: true,
            tension: 0.16,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: "#FAF9F5",
            pointHoverBorderColor: "#CC785C",
            pointHoverBorderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: "index",
          intersect: false,
        },
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            backgroundColor: "#23211E",
            titleColor: "#FAF9F5",
            bodyColor: "#E6DFD3",
            borderColor: "#3D3A34",
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label(context) {
                const value = context.parsed.y;
                if (value === null || value === undefined) {
                  return "";
                }
                return ` 收盤價：$${value.toFixed(2)} TWD`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: {
              color: "#2E2C28",
            },
            ticks: {
              color: "#B6B0A4",
              maxTicksLimit: 7,
              font: {
                size: 11,
              },
            },
          },
          y: {
            grid: {
              color: "#2E2C28",
            },
            ticks: {
              color: "#B6B0A4",
              font: {
                size: 11,
              },
              callback(value) {
                return `$${Number(value).toFixed(1)}`;
              },
            },
          },
        },
      },
    });

    return () => {
      chart.destroy();
    };
  }, [visibleHistory, ticker]);

  return (
    <section
      className="dark-chart-panel"
      aria-label={`${activeOption.label}收盤價走勢圖`}
    >
      <div className="dark-chart-header">
        <div>
          <h2 className="dark-chart-title">
            {ticker} {name} — {activeOption.label}收盤價走勢
          </h2>
          <p className="dark-chart-subtitle tabular-nums">
            {stats
              ? `資料區間：${stats.startDate} ～ ${stats.endDate}（${visibleHistory.length} 個交易日・${priceSourceLabel}）`
              : latestPoint
              ? `目前僅收錄最新交易日 ${latestPoint.date} 收盤價 ${formatPrice(latestPoint.close)}（${priceSourceLabel}）`
              : "尚無歷史價格資料"}
          </p>
        </div>

        <div className="dark-chart-right">
          {showRangeSwitcher && (
            <div className="dark-range-pills" role="group" aria-label="走勢區間切換">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className={`dark-range-pill ${range === opt.key ? "active" : ""}`}
                  onClick={() => setRange(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {stats ? (
            <div className="dark-chart-stats tabular-nums">
              <div className="dark-stat">
                <span className="dark-stat-label">區間最高</span>
                <span className="dark-stat-value">{formatPrice(stats.high)}</span>
              </div>
              <div className="dark-stat">
                <span className="dark-stat-label">區間最低</span>
                <span className="dark-stat-value">{formatPrice(stats.low)}</span>
              </div>
              <div className="dark-stat">
                <span className="dark-stat-label">區間漲跌幅</span>
                <span
                  className={`dark-stat-value ${
                    stats.changePct > 0
                      ? "dark-stat-value--up"
                      : stats.changePct < 0
                      ? "dark-stat-value--down"
                      : ""
                  }`}
                >
                  {formatSignedPct(stats.changePct)}
                </span>
              </div>
            </div>
          ) : latestPoint ? (
            <div className="dark-chart-stats tabular-nums">
              <div className="dark-stat">
                <span className="dark-stat-label">最新收盤價（{latestPoint.date}）</span>
                <span className="dark-stat-value">{formatPrice(latestPoint.close)}</span>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {!hasEnoughHistory ? (
        <div className="dark-chart-notice" role="status">
          <div className="dark-chart-notice-head">
            <InfoIcon size={16} />
            <span>尚未載入完整歷史走勢</span>
          </div>
          <p className="dark-chart-notice-body">
            {latestPoint
              ? `目前資料庫僅存有最新一個交易日（${latestPoint.date}）的收盤價紀錄，暫時無法繪製折線走勢圖。`
              : "目前資料庫尚未收錄此檔 ETF 的歷史收盤價紀錄，暫時無法繪製折線走勢圖。"}
            網站管理員可於伺服器執行以下排程指令，即可抓取並補齊近 3 年歷史報價：
          </p>
          <code className="dark-chart-notice-cmd">
            python manage.py update_etf_prices --ticker {ticker} --range 3y
          </code>
        </div>
      ) : (
        <div className="chart-canvas-wrap">
          <canvas ref={canvasRef} />
        </div>
      )}
    </section>
  );
}
