import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { fetchEtfs } from "../api/etfApi";
import { SlidersIcon, SparklesIcon } from "../components/Icons";
import type { EtfCategory, EtfItem } from "../types/etf";

const BASICS = [
  {
    title: "什麼是 ETF？",
    body: "就像一次買進「配好的一籃子股票或債券」，不用押注單一公司，開證券戶就能像股票一樣隨時買賣。",
  },
  {
    title: "小額也能開始",
    body: "不必一次湊齊一整張（1,000 股）；透過盤中零股或券商每月定期定額（NT$1,000 起），就能穩步累積資產。",
  },
  {
    title: "看懂成本與總報酬",
    body: "內扣費用率會長期影響複利，而配息不是額外送的利息，挑選時應同時看「含息總報酬」與填息能力。",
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
    summary: "跟著台股前 50 大權值龍頭長期成長，適合當作核心資產。",
  },
  {
    key: "dividend",
    title: "高股息",
    summary: "主打定期配息與現金流，適合重視穩定入帳感受的族群。",
  },
  {
    key: "bond",
    title: "債券型",
    summary: "布局美國公債或投資級債，常與股票搭配降低整體淨值起伏。",
  },
  {
    key: "theme",
    title: "主題型",
    summary: "聚焦半導體、5G 等單一產業趨勢，成長彈性高但波動也較大。",
  },
];

export function GuidePage() {
  const [visibleEtfs, setVisibleEtfs] = useState<EtfItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetchEtfs(controller.signal)
      .then((res) => setVisibleEtfs(res.etfs))
      .catch(() => {});
    return () => controller.abort();
  }, []);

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
        <h1 className="landing-title">輕鬆看懂台股 ETF</h1>
        <p className="landing-lead">
          先用 2 分鐘搞懂 ETF 是什麼與常見類型，再透過動態問答、投入金額與時間對照，找到適合自己的研究方向。
        </p>
        <div className="landing-actions">
          <Link to="/planner" className="btn btn-primary btn-lg">
            <SparklesIcon size={17} />
            開始 AI 問答與金額試算
          </Link>
          <Link to="/etfs" className="btn btn-secondary btn-lg">
            <SlidersIcon size={17} />
            瀏覽全部台股 ETF
          </Link>
        </div>
      </section>

      <section className="clean-section" aria-label="ETF 核心觀念">
        <h2 className="clean-section-title">三個必懂基礎觀念</h2>
        <div className="basics-grid">
          {BASICS.map((item) => (
            <article key={item.title} className="clean-card">
              <h3>{item.title}</h3>
              <p>{item.body}</p>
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

      <section className="guide-cta-banner" aria-label="下一步行動">
        <div>
          <h2>準備好實際試算看看了嗎？</h2>
          <p>
            回答幾個簡單問題讓 AI 結合你的預算與年限給出模擬規劃，或直接挑 2～4 檔 ETF 並排對照。
          </p>
        </div>
        <div className="guide-cta-actions">
          <Link to="/planner" className="btn btn-primary">
            <SparklesIcon size={16} />
            前往試算與 AI 解析
          </Link>
          <Link to="/etfs" className="btn btn-secondary">
            查看全市場清單
          </Link>
        </div>
      </section>
    </div>
  );
}
