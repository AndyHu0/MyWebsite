import { useEffect, useRef } from "react";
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
  type ChartDataset,
} from "chart.js";
import { ETF_COLORS } from "../utils/portfolio";
import type { SimulationResponse } from "../types/etf";
import { formatCompactTwd, formatTwd } from "../utils/format";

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

interface SimulationChartProps {
  data: SimulationResponse;
  showCombined: boolean;
}

export function SimulationChart({ data, showCombined }: SimulationChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const hasSeries = data.series.length > 0 && data.series[0].points.length > 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasSeries) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const labels = data.series[0].points.map((p) => p.label);
    const principalData = data.series[0].points.map((p) => p.invested_principal);
    const datasets: ChartDataset<"line", (number | null)[]>[] = [];

    if (data.mode === "future") {
      if (showCombined && data.combined_portfolio) {
        const combPts = data.combined_portfolio.points;
        datasets.push({
          label: "整體配置（基準）",
          data: combPts.map((p) => p.base_value),
          borderColor: "#FAF9F5",
          backgroundColor: "#FAF9F5",
          borderWidth: 2.8,
          tension: 0.2,
          pointRadius: 0,
          pointHoverRadius: 5,
        });
      }

      if (data.params.shock_pct && (showCombined || !data.combined_portfolio)) {
        const points = (data.combined_portfolio ?? data.series[0]).points;
        datasets.push({
          label: "壓力情境（跌 " + data.params.shock_pct + "%）",
          data: points.map(p => p.stressed_value),
          borderColor: "#ffc266",
          backgroundColor: "#ffc266",
          borderDash: [6, 4],
          borderWidth: 2.6,
          tension: 0,
          pointRadius: 0,
          pointHoverRadius: 5,
        });
      }

      data.series.forEach((s, idx) => {
        const color = ETF_COLORS[idx % ETF_COLORS.length];
        datasets.push({
          label: `${s.ticker} ${s.name}`,
          data: s.points.map((p) => p.base_value),
          borderColor: color,
          backgroundColor: color,
          borderWidth: showCombined && data.combined_portfolio ? 1.8 : 2.4,
          tension: 0.2,
          pointRadius: 0,
          pointHoverRadius: 5,
        });
      });

      // When inspecting a single ETF, plot conservative & optimistic envelope lines
      if (data.series.length === 1) {
        const single = data.series[0];
        datasets.push({
          label: `${single.ticker} 樂觀預估`,
          data: single.points.map((p) => p.optimistic_value),
          borderColor: "rgba(217, 168, 91, 0.72)",
          backgroundColor: "rgba(217, 168, 91, 0.08)",
          borderWidth: 1.5,
          borderDash: [4, 4],
          tension: 0.2,
          pointRadius: 0,
          pointHoverRadius: 4,
        });
        datasets.push({
          label: `${single.ticker} 保守預估`,
          data: single.points.map((p) => p.conservative_value),
          borderColor: "rgba(127, 169, 155, 0.72)",
          backgroundColor: "rgba(127, 169, 155, 0.08)",
          borderWidth: 1.5,
          borderDash: [4, 4],
          tension: 0.2,
          pointRadius: 0,
          pointHoverRadius: 4,
        });
      }
    } else {
      if (showCombined && data.combined_portfolio) {
        datasets.push({
          label: "整體配置（回測）",
          data: data.combined_portfolio.points.map((p) => p.market_value),
          borderColor: "#FAF9F5",
          backgroundColor: "#FAF9F5",
          borderWidth: 2.8,
          tension: 0.16,
          pointRadius: 0,
          pointHoverRadius: 5,
        });
      }
      data.series.forEach((s, idx) => {
        const color = ETF_COLORS[idx % ETF_COLORS.length];
        datasets.push({
          label: `${s.ticker} ${s.name}`,
          data: s.points.map((p) => p.market_value),
          borderColor: color,
          backgroundColor: color,
          borderWidth: showCombined && data.combined_portfolio ? 1.8 : 2.3,
          tension: 0.16,
          pointRadius: 0,
          pointHoverRadius: 5,
        });
      });
    }

    datasets.push({
      label: "累積投入本金",
      data: principalData,
      borderColor: "#8E887D",
      backgroundColor: "#8E887D",
      borderWidth: 1.7,
      borderDash: [6, 4],
      tension: 0,
      pointRadius: 0,
      pointHoverRadius: 4,
    });

    const chart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets,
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
              padding: 14,
              font: { size: 12 },
            },
          },
          tooltip: {
            backgroundColor: "#23211E",
            titleColor: "#FAF9F5",
            bodyColor: "#E6DFD3",
            borderColor: "#3D3A34",
            borderWidth: 1,
            padding: 11,
            callbacks: {
              label(context) {
                const value = context.parsed.y;
                if (value === null || value === undefined) {
                  return "";
                }
                return ` ${context.dataset.label}：${formatTwd(value)}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { color: "#2E2C28" },
            ticks: {
              color: "#B6B0A4",
              maxTicksLimit: 8,
              font: { size: 11 },
            },
          },
          y: {
            grid: { color: "#2E2C28" },
            ticks: {
              color: "#B6B0A4",
              font: { size: 11 },
              callback(value) {
                return formatCompactTwd(Number(value));
              },
            },
          },
        },
      },
    });

    return () => {
      chart.destroy();
    };
  }, [data, hasSeries, showCombined]);

  return (
    <section
      className="dark-chart-panel"
      aria-label={
        data.mode === "future"
          ? "ETF 未來投入金額與時間資產成長對照圖"
          : "ETF 歷史投入回測資產走勢圖"
      }
    >
      <div className="dark-chart-header">
        <div>
          <h3 className="dark-chart-title">
            {data.mode === "future"
              ? `未來 ${data.params.years} 年投入金額與資產成長曲線`
              : `近 ${data.params.years} 年歷史投入回測曲線`}
          </h3>
          <p className="dark-chart-subtitle tabular-nums">{data.window_note}</p>
        </div>
      </div>

      {!hasSeries ? (
        <p className="dark-chart-subtitle">
          所選標的在目前模式下沒有可繪製的走勢曲線，請調整標的或切換至「未來模擬試算」。
        </p>
      ) : (
        <div className="chart-canvas-wrap chart-canvas-wrap--tall">
          <canvas ref={canvasRef} />
        </div>
      )}
    </section>
  );
}
