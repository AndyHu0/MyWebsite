import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  CategoryScale, Chart, Filler, Legend, LinearScale,
  LineController, LineElement, PointElement, Tooltip,
} from "chart.js";
import { CHART } from "../utils/chartTheme";
import { FUTURE_YEAR_OPTIONS, monthlyProjection } from "../utils/compound";
import { formatCompactTwd, formatSignedPct, formatSignedTwd, formatTwd, getTaiwanTrendClass } from "../utils/format";
import { SegmentedControl, Slider } from "glisse";

Chart.register(CategoryScale, Filler, Legend, LinearScale, LineController, LineElement, PointElement, Tooltip);

function period(month: number) {
  if (!month) return "起點";
  const years = Math.floor(month / 12);
  return [years && `${years} 年`, month % 12 && `${month % 12} 個月`].filter(Boolean).join(" ");
}

export function QuickPlan() {
  const [monthly, setMonthly] = useState(5000);
  const [years, setYears] = useState(10);
  const [rate, setRate] = useState(5);
  const canvas = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart<"line", number[], string> | null>(null);
  const points = useMemo(() => monthlyProjection(monthly, years, rate), [monthly, years, rate]);
  const end = points[points.length - 1];
  const gain = end.balance - end.principal;
  // Total return over the principal put in, not an annualised rate.
  const totalReturnPct = (gain / end.principal) * 100;
  const statementYears = [...(years === 1 ? [0.5] : [1, 3, 5, 10].filter(n => n < years)), years];

  useEffect(() => {
    if (!canvas.current) return;
    const chart = new Chart<"line", number[], string>(canvas.current, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "累計本金", data: [],
            borderColor: CHART.principal, borderWidth: 2, borderDash: [5, 5],
          },
          {
            label: "預估資產", data: [],
            borderColor: CHART.accent, backgroundColor: CHART.accentFill, borderWidth: 3, fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        elements: { point: { radius: 0, hoverRadius: 4 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            displayColors: false,
            callbacks: { label: ctx => `${ctx.dataset.label}  ${formatTwd(ctx.parsed.y)}` },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              maxRotation: 0, color: CHART.muted, autoSkip: false,
              callback(_, i) {
                const intervals = this.chart.width < 420 ? 2 : 4;
                const step = (this.getLabels().length - 1) / intervals;
                return i % step === 0 ? period(i) : null;
              },
            },
          },
          y: {
            beginAtZero: true, border: { display: false }, grid: { color: CHART.grid },
            ticks: { maxTicksLimit: 5, color: CHART.muted, callback: n => formatCompactTwd(Number(n)) },
          },
        },
      },
    });
    chartRef.current = chart;
    return () => {
      chart.destroy();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.data.labels = points.map((_, i) => period(i));
    chart.data.datasets[0].data = points.map(p => p.principal);
    chart.data.datasets[1].data = points.map(p => p.balance);
    chart.update("none");
  }, [points]);

  return (
    <section id="quick-plan" className="clean-section" aria-labelledby="quick-title">
      <h2 className="clean-section-title" id="quick-title">每月投入，複利會帶來多少差別？</h2>
      <div className="quick-plan">
        <div className="quick-inputs">
          <label htmlFor="monthly-deposit">每月投入 <strong>{formatTwd(monthly)}</strong></label>
          <Slider id="monthly-deposit" min={1000} max={50000} step={1000}
            value={monthly} aria-valuetext={formatTwd(monthly)}
            onValueChange={value => setMonthly(value)} />
          <label htmlFor="annual-rate">假設年化報酬率 <strong>{rate}%</strong></label>
          <Slider id="annual-rate" min={-10} max={10} step={0.5}
            value={rate} aria-valuetext={`${rate}%`}
            onValueChange={value => setRate(value)} />
          <fieldset>
            <legend>投入年限</legend>
            <SegmentedControl
              className="quick-years"
              size="lg"
              aria-label="投入年限"
              value={String(years)}
              onValueChange={value => setYears(Number(value))}
              items={FUTURE_YEAR_OPTIONS.map(n => ({ value: String(n), label: `${n} 年` }))}
            />
          </fieldset>
          <p>假設每月初投入，報酬再投入，採費後報酬率，未計交易成本與個人稅負。總報酬率是損益除以累計本金，不是年化報酬率。把報酬率調到負值，觀察資產低於本金的情況。</p>
        </div>

        <div className="quick-result">
          <div className="quick-totals" aria-live="polite" aria-atomic="true">
            <div>{years} 年後預估資產<strong>{formatTwd(end.balance)}</strong></div>
            <div>累計本金<strong>{formatTwd(end.principal)}</strong></div>
            <div>預估損益<strong className={getTaiwanTrendClass(gain)}>{formatSignedTwd(gain)}</strong></div>
            <div>總報酬率<strong className={getTaiwanTrendClass(gain)}>{formatSignedPct(totalReturnPct)}</strong></div>
          </div>
          <div className="quick-chart">
            <canvas ref={canvas} role="img" aria-label={`每月投入 ${formatTwd(monthly)}，年化報酬率 ${rate}%，${years} 年後本金 ${formatTwd(end.principal)}，預估資產 ${formatTwd(end.balance)}`} />
          </div>
          <div className="quick-legend"><span>預估資產</span><span>累計本金</span></div>
        </div>

        <table className="passbook">
          <caption>試算明細</caption>
          <thead>
            <tr><th scope="col">期間</th><th scope="col">累計本金</th><th scope="col">預估損益</th><th scope="col">預估資產</th></tr>
          </thead>
          <tbody>
            {statementYears.map(n => {
              const row = points[n * 12];
              const diff = row.balance - row.principal;
              return (
                <tr key={n}>
                  <th scope="row">{period(n * 12)}</th>
                  <td>{formatTwd(row.principal)}</td>
                  <td className={getTaiwanTrendClass(diff)}>{formatSignedTwd(diff)}</td>
                  <td><span>{formatTwd(row.balance)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="quick-next">
          <p>帶入金額、年限與報酬率，接著可調整各檔配置，或切換為自動估算。</p>
          <Link className="btn btn-primary" to={`/planner?monthly=${monthly}&years=${years}&annual_return_pct=${rate}`}>
            帶入 ETF 試算 →
          </Link>
        </div>
      </div>
    </section>
  );
}
