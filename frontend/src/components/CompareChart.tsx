import { useEffect, useRef } from "react";
import {
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import type { NormalizedSeries } from "../types/etf";

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend
);

const SERIES_PALETTE = [
  "#CC785C", // Terracotta
  "#7FA99B", // Sage green
  "#D9A85B", // Warm ochre
  "#9BA8D4", // Muted slate blue
];

interface CompareChartProps {
  series: NormalizedSeries[];
  commonDates: string[];
}

export function CompareChart({ series, commonDates }: CompareChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || series.length === 0 || commonDates.length === 0) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const chart = new Chart(ctx, {
      type: "line",
      data: {
        labels: commonDates,
        datasets: series.map((item, idx) => {
          const color = SERIES_PALETTE[idx % SERIES_PALETTE.length];
          const pointMap = new Map(item.points.map((p) => [p.date, p.pct]));
          return {
            label: `${item.ticker} ${item.name}`,
            data: commonDates.map((d) => pointMap.get(d) ?? null),
            borderColor: color,
            backgroundColor: color,
            borderWidth: 2.3,
            tension: 0.16,
            pointRadius: 0,
            pointHoverRadius: 5,
            spanGaps: true,
          };
        }),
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
            position: "top",
            align: "start",
            labels: {
              color: "#FAF9F5",
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              padding: 16,
              font: {
                size: 12,
              },
            },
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
                const sign = value > 0 ? "+" : "";
                return ` ${context.dataset.label}：${sign}${value.toFixed(2)}%`;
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
              color(ctxScale) {
                return ctxScale.tick?.value === 0 ? "#57524A" : "#2E2C28";
              },
            },
            ticks: {
              color: "#B6B0A4",
              font: {
                size: 11,
              },
              callback(value) {
                const num = Number(value);
                const sign = num > 0 ? "+" : "";
                return `${sign}${num.toFixed(1)}%`;
              },
            },
          },
        },
      },
    });

    return () => {
      chart.destroy();
    };
  }, [series, commonDates]);

  const startDate = commonDates[0];
  const endDate = commonDates[commonDates.length - 1];

  return (
    <section
      className="dark-chart-panel"
      aria-label="近三個月含息還原正規化報酬率疊圖"
    >
      <div className="dark-chart-header">
        <div>
          <h2 className="dark-chart-title">
            近 3 個月含息還原正規化報酬率（%）疊圖
          </h2>
          <p className="dark-chart-subtitle tabular-nums">
            {commonDates.length > 0
              ? `以共同起始日 ${startDate} 為基準 0.00%，比較至 ${endDate}（共 ${commonDates.length} 個共同交易日，採含息還原收盤價）`
              : "所選 ETF 尚無足夠的共同交易日資料可供疊圖。"}
          </p>
        </div>
      </div>

      {commonDates.length === 0 ? (
        <p className="dark-chart-subtitle">無法繪製正規化疊圖。</p>
      ) : (
        <div className="chart-canvas-wrap">
          <canvas ref={canvasRef} />
        </div>
      )}
    </section>
  );
}
