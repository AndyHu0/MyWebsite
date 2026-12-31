import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchEtfs } from "../api/etfApi";
import { BookmarkIcon, CalculatorIcon, CompareIcon } from "../components/Icons";
import { ReportView } from "../components/ReportView";
import type { EtfItem } from "../types/etf";
import { formatDateTime, formatPrice, formatSignedPct, formatTwd, getTaiwanTrendClass } from "../utils/format";
import { ETF_COLORS } from "../utils/portfolio";
import { deleteReport, dividendLabel, loadReports, modeLabel, type Report } from "../utils/reports";
import { useFavorites } from "../utils/useFavorites";
import "../styles/my.css";

function Favorites() {
  const { favorites, storageError, toggleFavorite } = useFavorites();
  const [items, setItems] = useState<EtfItem[]>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const hasFavorites = favorites.size > 0;
  useEffect(() => {
    if (!hasFavorites) return;
    const controller = new AbortController();
    setError(false);
    fetchEtfs(controller.signal)
      .then(res => setItems(res.etfs))
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [hasFavorites, retry]);

  const byTicker = new Map(items?.map(e => [e.ticker, e]));
  if (!hasFavorites) return (
    <div className="my-empty">
      <BookmarkIcon size={34} />
      <h2>把感興趣的 ETF 放在一起</h2>
      <p>在 ETF 探索點選星號，就能在這裡查看價格和漲跌幅。</p>
      <Link to="/etfs" className="btn btn-primary">探索 ETF</Link>
    </div>
  );
  if (error) return <p role="alert">無法取得最新資料。 <button className="btn btn-secondary" onClick={() => setRetry(n => n+1)}>重試</button></p>;
  if (!items) return <p role="status">載入收藏中…</p>;
  return (
    <div className="my-favorites">
      {storageError && <p role="alert">瀏覽器無法儲存這次收藏變更。</p>}
      {[...favorites].map(ticker => {
        const etf = byTicker.get(ticker);
        return (
          <div className="my-quote" key={ticker}>
            {etf ? <>
              <div>
                <Link to={"/etf/" + ticker}><b>{ticker}</b> {etf.name}</Link>
                <small>{etf.price_source_label} · {formatDateTime(etf.price_updated_at)}</small>
              </div>
              <div><b>{formatPrice(etf.latest_price)}</b>
                <span className={getTaiwanTrendClass(etf.price_change_pct)}> {formatSignedPct(etf.price_change_pct)}</span>
              </div>
              <Link className="btn btn-secondary btn-sm" to={"/planner?tickers=" + ticker}>帶入試算</Link>
            </> : <span>{ticker} 目前無可用資料</span>}
            <button className="btn btn-ghost btn-sm" aria-label={"取消收藏 " + ticker}
              onClick={() => toggleFavorite(ticker)}>取消收藏</button>
          </div>
        );
      })}
    </div>
  );
}

function Comparison({ reports, onClear }: {reports: Report[]; onClear: () => void}) {
  const rows: [string, (r: Report) => string][] = [
    ["類型", modeLabel],
    ["投入配置", r => r.funds.map(f => f.ticker + " " + r.plan.weights[f.ticker] + "%").join("、")],
    ["單筆投入", r => formatTwd(r.plan.initialAmount)],
    ["每月投入", r => formatTwd(r.plan.monthlyAmount)],
    ["配息", r => dividendLabel(r.plan)],
    ["累積本金", r => formatTwd(r.invested)],
    ["期末資產", r => formatTwd(r.end)],
    ["累積報酬", r => formatSignedPct(r.rate)],
    ["今日購買力", r => formatTwd(r.purchasingPower)],
    ["壓力情境期末", r => formatTwd(r.stressEnd)],
    ["最大回撤", r => formatSignedPct(r.drawdown)],
    ["計算依據", r => r.note],
  ];
  return (
    <section className="my-compare">
      <div className="my-row"><h2>規劃比較</h2>
        <button className="btn btn-ghost" onClick={onClear}>清除選取</button>
      </div>
      <p>各欄保留儲存時的試算結果。請先核對本金、期間與計算假設，再比較期末資產。</p>
      <table>
        <thead><tr><th scope="col">項目</th>{reports.map(r => <th key={r.id} scope="col">{r.name}</th>)}</tr></thead>
        <tbody>{rows.map(([title, value]) => (
          <tr key={title}><th scope="row">{title}</th>{reports.map(r => <td key={r.id}>{value(r)}</td>)}</tr>
        ))}</tbody>
      </table>
    </section>
  );
}

function SavedPlans({ reports, refresh }: { reports: Report[]; refresh: () => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [removing, setRemoving] = useState("");
  const [error, setError] = useState("");
  const chosen = reports.filter(r => selected.includes(r.id));

  if (!reports.length) return (
    <div className="my-empty">
      <BookmarkIcon size={36} />
      <h2>儲存第一份投資規劃</h2>
      <p>在試算或問答結果選擇「儲存規劃」，就能回來比較情境、重新試算或下載報告。</p>
      <Link to="/planner?tab=simulator" className="btn btn-primary"><CalculatorIcon />開始試算</Link>
    </div>
  );
  return (
    <>
      {reports.length > 1 && (
        <div className="my-compare-hint" role="status">
          <CompareIcon size={18} />
          {chosen.length === 2 ? "已選取兩份規劃" : chosen.length ? "再選一份規劃即可比較" : "勾選兩份規劃，並排比較投入與結果。"}
        </div>
      )}
      {chosen.length === 2 && <Comparison reports={chosen} onClear={() => setSelected([])} />}
      {error && <p role="alert">{error}</p>}
      <div className="saved-grid">
        {reports.map(r => (
          <article className="saved-card" key={r.id}>
            <div className="my-row">
              <span className="report-mode">{modeLabel(r)}</span>
              {reports.length > 1 && <label className="my-check">
                <input type="checkbox" checked={selected.includes(r.id)} aria-label={"比較 " + r.name}
                  disabled={chosen.length === 2 && !selected.includes(r.id)}
                  onChange={e => setSelected(e.target.checked ? [...selected, r.id] : selected.filter(id => id !== r.id))} />
                比較
              </label>}
            </div>
            <h2><Link to={"/my/" + r.id}>{r.name}</Link></h2>
            <small>儲存於 {formatDateTime(r.savedAt)}</small>
            <div className="saved-metrics">
              <div>累積本金<b>{formatTwd(r.invested)}</b></div>
              <div>期末資產<b>{formatTwd(r.end)}</b></div>
              <div>累積報酬<b className={getTaiwanTrendClass(r.rate)}>{formatSignedPct(r.rate)}</b></div>
            </div>
            <div className="saved-bar" aria-hidden="true">{r.funds.map((f,i) => (
              <span key={f.ticker} style={{width:r.plan.weights[f.ticker]+"%", background:ETF_COLORS[i]}} />
            ))}</div>
            <div className="saved-legend">{r.funds.map((f,i) => (
              <span key={f.ticker}><i style={{background:ETF_COLORS[i]}} />{f.ticker} {r.plan.weights[f.ticker]}%</span>
            ))}</div>
            {removing === r.id ? (
              <div className="my-actions">
                <span>確定刪除這份報告？</span>
                <button className="btn btn-secondary btn-sm" onClick={() => setRemoving("")}>取消</button>
                <button className="btn btn-ghost btn-sm my-delete" onClick={() => {
                  try {
                    deleteReport(r.id);
                    setSelected(selected.filter(id => id !== r.id));
                    setRemoving("");
                    setError("");
                    refresh();
                  } catch { setError("無法刪除，請檢查瀏覽器的儲存權限。"); }
                }}>確認刪除</button>
              </div>
            ) : (
              <div className="my-actions">
                <Link className="btn btn-primary btn-sm" to={"/my/" + r.id}>查看報告</Link>
                <Link className="btn btn-secondary btn-sm" to={"/planner?report=" + r.id}>重新試算</Link>
                <button className="btn btn-ghost btn-sm my-delete" aria-label={"刪除 " + r.name} onClick={() => setRemoving(r.id)}>刪除</button>
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

export default function MyPage() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const showFavorites = search.get("view") === "favorites";
  const [{reports, skipped, blocked}, setLibrary] = useState(loadReports);
  useEffect(() => {
    const sync = () => setLibrary(loadReports());
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [id]);

  if (id) {
    const report = reports.find(r => r.id === id);
    return report ? <ReportView report={report} /> : (
      <div className="my-empty"><h2>此瀏覽器找不到這份報告</h2>
        <p>請使用原本儲存規劃的瀏覽器，並確認網站資料仍在。</p>
        <Link className="btn btn-primary" to="/my">回到我的投資</Link>
      </div>
    );
  }
  return (
    <div className="my-page tabular-nums">
      <div className="my-row">
        <header className="page-header-clean">
          <h1>我的投資</h1>
          <p>規劃與收藏只存在此瀏覽器。清除網站資料前，請先匯出需要的報告。</p>
        </header>
        <Link to={showFavorites ? "/etfs" : "/planner?tab=simulator"} className="btn btn-primary">
          {showFavorites ? "探索 ETF →" : "＋ 新增規劃"}
        </Link>
      </div>
      <nav className="planner-primary-tabs" aria-label="個人化中心">
        <Link to="/my" className={"planner-primary-tab" + (!showFavorites ? " active" : "")}
          aria-current={!showFavorites ? "page" : undefined}>我的規劃（{reports.length}）</Link>
        <Link to="/my?view=favorites" className={"planner-primary-tab" + (showFavorites ? " active" : "")}
          aria-current={showFavorites ? "page" : undefined}>收藏 ETF</Link>
      </nav>
      {blocked && <p role="alert">瀏覽器已封鎖本機儲存，無法讀取規劃與收藏。</p>}
      {skipped > 0 && <p role="status">有 {skipped} 份規劃的資料不完整，已略過。</p>}
      {showFavorites ? <Favorites /> : !blocked && <SavedPlans reports={reports} refresh={() => setLibrary(loadReports())} />}
    </div>
  );
}
