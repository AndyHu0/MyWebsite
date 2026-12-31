import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { fetchEtfs } from "../api/etfApi";
import { BookOpenIcon, CalculatorIcon, ChartIcon, SlidersIcon, SparklesIcon } from "../components/Icons";
import { QuickPlan } from "../components/QuickPlan";
import { formatDateTime, formatPrice, formatSignedPct, formatVolume, getTaiwanTrendClass } from "../utils/format";
import "../styles/guide.css";
import type { EtfCategory, EtfItem } from "../types/etf";

const BASICS = [
  {
    title: "什麼是 ETF？",
    Icon: BookOpenIcon,
    body: "ETF 是在交易所買賣的基金。一筆交易就可以持有一籃子股票或債券，但仍會隨市場漲跌。",
    question: "買兩檔就能分散風險嗎？",
    answer: "先比較追蹤指數和前十大持股。兩檔基金如果都集中在同一批公司，分散效果可能有限。",
  },
  {
    title: "小額也能開始",
    Icon: CalculatorIcon,
    body: "不必一次買一整張。可以用零股或定期定額分批投入，最低金額和手續費依券商規定。",
    question: "怎麼抓每月預算？",
    answer: "從每月收入扣掉生活費、還款和緊急預備金，再用剩下能長期投入的金額試算。定期投入仍可能虧損。",
  },
  {
    title: "看懂成本與總報酬",
    Icon: ChartIcon,
    body: "配息來自基金資產。比較績效時，把價格變動和配息一起算，也要留意長期內扣費用。",
    question: "有配息也可能虧錢嗎？",
    answer: "假設以 100 元買入，領了 5 元配息後市價剩 90 元，合計只有 95 元。未計稅費，總報酬率為 −5%。",
  },
];

const CATEGORIES: Array<{
  key: EtfCategory;
  title: string;
  summary: string;
}> = [
  {
    key: "market",
    title: "市值型",
    summary: "依公司市值分配權重。看看最大幾家公司的占比，了解是否過度集中。",
  },
  {
    key: "dividend",
    title: "高股息",
    summary: "著重股息和現金流。配息金額可能變動，記得同時比較含息總報酬。",
  },
  {
    key: "bond",
    title: "債券型",
    summary: "投資一籃子債券。留意到期年限、信用評級與匯率，利率上升時債券價格可能下跌。",
  },
  {
    key: "theme",
    title: "主題型",
    summary: "聚焦半導體、5G 等特定主題。產業景氣改變時，價格波動可能較大。",
  },
];

export function GuidePage() {
  const [visibleEtfs, setVisibleEtfs] = useState<EtfItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchEtfs(controller.signal)
      .then(({ etfs }) => {
        if (controller.signal.aborted) return;
        setVisibleEtfs(etfs);
        setStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [attempt]);

  const popular = useMemo(() => visibleEtfs
    .filter(etf => etf.avg_daily_volume > 0)
    .sort((a, b) => b.avg_daily_volume - a.avg_daily_volume || a.ticker.localeCompare(b.ticker))
    .slice(0, 3), [visibleEtfs]);

  const examplesByCategory = useMemo(() => {
    const map: Record<EtfCategory, EtfItem[]> = {
      market: [],
      dividend: [],
      bond: [],
      theme: [],
    };
    const sorted = [...visibleEtfs].sort(
      (a, b) => b.aum_billion - a.aum_billion || b.avg_daily_volume - a.avg_daily_volume
    );
    for (const etf of sorted) {
      if (map[etf.category] && map[etf.category].length < 3) {
        map[etf.category].push(etf);
      }
    }
    return map;
  }, [visibleEtfs]);

  return (
    <div className="guide-page">
      <section className="landing-hero">
        <div className="landing-kicker"><BookOpenIcon size={17} /> 2 分鐘入門</div>
        <h1 className="landing-title">輕鬆看懂<span>台股 ETF</span></h1>
        <p className="landing-lead">
          用每月預算試算複利，認識常見的 ETF 類型，練習比較報酬、成本與風險。
        </p>
        <div className="landing-actions">
          <a href="#quick-plan" className="btn btn-primary btn-lg">
            <CalculatorIcon size={17} />
            試算每月投入
          </a>
          <Link to="/etfs" className="btn btn-secondary btn-lg">
            <SlidersIcon size={17} />
            探索 ETF
          </Link>
        </div>
      </section>

      <QuickPlan />

      <section className="clean-section" aria-label="ETF 核心觀念">
        <h2 className="clean-section-title">三個必懂基礎觀念</h2>
        <div className="basics-grid">
          {BASICS.map((item) => (
            <article key={item.title} className="clean-card">
              <span className="concept-icon"><item.Icon size={23} /></span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
              <details>
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            </article>
          ))}
        </div>
      </section>

      <section className="clean-section" aria-label="台股四大 ETF 類型">
        <h2 className="clean-section-title">台股四大常見類型</h2>
        <div className="category-clean-grid">
          {CATEGORIES.map((cat) => {
            const examples = examplesByCategory[cat.key];
            return (
              <article key={cat.key} className="clean-card">
                <h3>{cat.title}</h3>
                <p>{cat.summary}</p>
                {examples.length > 0 && (
                  <div className="guide-examples">
                    {examples.map((ex) => (
                      <Link
                        key={ex.ticker}
                        to={`/etf/${encodeURIComponent(ex.ticker)}`}
                        className="guide-ticker-link tabular-nums"
                      >
                        <strong>{ex.ticker}</strong> {ex.name}
                      </Link>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="clean-section" aria-labelledby="popular-title">
        <div className="popular-heading">
          <h2 id="popular-title" className="clean-section-title">熱門 ETF 一覽</h2>
          <Link to="/etfs">查看全部 →</Link>
        </div>
        <p className="popular-note">依站內日均成交量列出前 3 檔。成交量反映交易熱度，無法預測未來報酬。</p>
        {status === "loading" && <p role="status">正在載入 ETF 資料…</p>}
        {status === "error" && (
          <div className="popular-error" role="alert">
            無法取得 ETF 資料，仍可使用複利試算。
            <button className="btn btn-secondary" type="button" onClick={() => {
              setStatus("loading");
              setAttempt(n => n + 1);
            }}>重新載入</button>
          </div>
        )}
        {status === "ready" && popular.length === 0 && <p>目前沒有可供排行的成交量資料。</p>}
        <div className="popular-grid">
          {popular.map((etf, index) => (
            <Link key={etf.ticker} to={`/etf/${encodeURIComponent(etf.ticker)}`} className="popular-card">
              <div className="popular-name">
                <span>0{index + 1}</span>
                <strong>{etf.ticker} {etf.name}</strong>
                <span aria-hidden="true">→</span>
              </div>
              <div className="popular-quote">
                <strong>{formatPrice(etf.latest_price)}</strong>
                <span className={getTaiwanTrendClass(etf.price_change_pct)}>
                  {formatSignedPct(etf.price_change_pct)}
                </span>
              </div>
              <div>{etf.category_label} · 日均成交 {formatVolume(etf.avg_daily_volume)}</div>
              <small>{etf.price_source_label} · {formatDateTime(etf.price_updated_at)}</small>
            </Link>
          ))}
        </div>
      </section>

      <section className="guide-cta-banner" aria-label="下一步行動">
        <div>
          <h2>下一步，挑選想研究的 ETF</h2>
          <p>
            還沒有方向，可以先回答幾個投資偏好問題。已有候選名單，選 2～4 檔並排比較費用率、波動與含息走勢。
          </p>
        </div>
        <div className="guide-cta-actions">
          <Link to="/planner" className="btn btn-primary">
            <SparklesIcon size={16} />
            開始規劃問答
          </Link>
          <Link to="/etfs" className="btn btn-secondary">
            挑選 ETF 比較
          </Link>
        </div>
      </section>
    </div>
  );
}
