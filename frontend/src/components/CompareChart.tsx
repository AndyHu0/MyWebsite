import { useEffect, useMemo, useRef, useState } from "react";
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

const SERIES_PALETTE = ["#76b5ff", "#59e6cc", "#ffca70", "#d5b0ff"];

type CompareRange = "3m" | "1y" | "3y";

const COMPARE_RANGES: Array<{ key: CompareRange; label: string; days: number }> = [
  { key: "3m", label: "近 3 個月", days: 92 },
  { key: "1y", label: "近 1 年", days: 365 },
  { key: "3y", label: "近 3 年", days: 1095 },
];

interface CompareChartProps {
  series: NormalizedSeries[];
  commonDates: string[];
}

export function CompareChart({ series, commonDates }: CompareChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [range, setRange] = useState<CompareRange>("3m");

  const spanDays = useMemo(() => {
    if (commonDates.length < 2) {
      return 0;
    }
    const startMs = Date.parse(commonDates[0]);
    const endMs = Date.parse(commonDates[commonDates.length - 1]);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      return 0;
    }
    return Math.round((endMs - startMs) / 86_400_000);
  }, [commonDates]);

  const showRangeSwitcher = spanDays > COMPARE_RANGES[0].days;
  const activeOption =
    COMPARE_RANGES.find((r) => r.key === range) ?? COMPARE_RANGES[0];

  const { visibleDates, rebasedSeries } = useMemo(() => {
    if (commonDates.length < 2) {
      return { visibleDates: [], rebasedSeries: [] };
    }
    let dates = commonDates;
    if (showRangeSwitcher) {
      const latestMs = Date.parse(commonDates[commonDates.length - 1]);
      const cutoffMs = latestMs - activeOption.days * 86_400_000;
      const sliced = commonDates.filter((d) => Date.parse(d) >= cutoffMs);
      if (sliced.length < 2) return { visibleDates: [], rebasedSeries: [] };
      dates = sliced;
    }

    const firstDate = dates[0];
    const rebased: NormalizedSeries[] = series.map((item) => {
      const pointMap = new Map(item.points.map((p) => [p.date, p.pct]));
      const basePct = pointMap.get(firstDate) ?? 0;
      const baseFactor = 1 + basePct / 100;
      const points = dates.map((d) => {
        const rawPct = pointMap.get(d);
        if (rawPct === undefined || baseFactor <= 0) {
          return { date: d, pct: 0 };
        }
        const rebasedPct = ((1 + rawPct / 100) / baseFactor - 1) * 100;
        return { date: d, pct: Math.round(rebasedPct * 100) / 100 };
      });
      return { ...item, points };
    });

    return { visibleDates: dates, rebasedSeries: rebased };
  }, [commonDates, series, showRangeSwitcher, activeOption.days]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || rebasedSeries.length === 0 || visibleDates.length === 0) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const chart = new Chart(ctx, {
      type: "line",
      data: {
        labels: visibleDates,
        datasets: rebasedSeries.map((item, idx) => {
          const color = SERIES_PALETTE[idx % SERIES_PALETTE.length];
          const pointMap = new Map(item.points.map((p) => [p.date, p.pct]));
          return {
            label: `${item.ticker} ${item.name}`,
            data: visibleDates.map((d) => pointMap.get(d) ?? null),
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
  }, [rebasedSeries, visibleDates]);

  const demo = series.filter(item => item.is_demo).map(item => item.ticker);
  const startDate = visibleDates[0];
  const endDate = visibleDates[visibleDates.length - 1];

  return (
    <section
      className="dark-chart-panel"
      aria-label={`${activeOption.label}含息還原正規化報酬率疊圖`}
    >
      <div className="dark-chart-header">
        <div>
          <h2 className="dark-chart-title">
            含息報酬率比較
          </h2>
          {demo.length > 0 && (
            <p className="demo-history">示範走勢 · {demo.join("、")}</p>
          )}
          <p className="dark-chart-subtitle tabular-nums">
            {visibleDates.length > 0
              ? `${startDate} 至 ${endDate} · ${visibleDates.length} 個共同交易日，以首日含息還原收盤價為基準`
              : "所選 ETF 尚無足夠的共同交易日資料可供疊圖。"}
          </p>
        </div>

        {showRangeSwitcher && (
          <div className="dark-range-pills" role="group" aria-label="比較區間切換">
            {COMPARE_RANGES.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`dark-range-pill ${range === opt.key ? "active" : ""}`}
                aria-pressed={range === opt.key}
                onClick={() => setRange(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {visibleDates.length > 0 && (
        <div className="chart-canvas-wrap">
          <canvas ref={canvasRef} role="img" aria-label="各檔 ETF 的累計含息報酬率走勢" />
        </div>
      )}
    </section>
  );
}
