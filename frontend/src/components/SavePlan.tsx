import { useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { SimulationResponse } from "../types/etf";
import { makeReport, reportTitle, saveReport } from "../utils/reports";
import { BookmarkIcon } from "./Icons";

export function SavePlan({ data, disabled }: { data: SimulationResponse; disabled?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  if (data.unavailable_tickers.length || !data.summaries.length ||
      (data.params.tickers.length > 1 && !data.combined_portfolio)) return null;
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" disabled={disabled}
        onClick={() => {
          setError("");
          setName(reportTitle(data));
          dialog.current?.showModal();
        }}>
        <BookmarkIcon />儲存規劃
      </button>
      <dialog className="save-dialog" ref={dialog} aria-labelledby={titleId}>
        <form onSubmit={e => {
          e.preventDefault();
          try {
            const report = makeReport(data, name);
            saveReport(report);
            dialog.current?.close();
            navigate("/my/" + report.id);
          } catch (err) {
            setError(err instanceof Error ? err.message : "無法儲存規劃。");
          }
        }}>
          <h2 id={titleId}>儲存投資規劃</h2>
          <label>規劃名稱
            <input type="text" maxLength={60} required autoComplete="off"
              value={name} onChange={e => setName(e.target.value)} onFocus={e => e.target.select()} />
          </label>
          <p>試算條件與結果只會存在此瀏覽器，使用同一瀏覽器的人也能查看。清除網站資料後，規劃將一併移除。</p>
          {error && <p role="alert">{error}</p>}
          <div className="plan-actions">
            <button type="button" className="btn btn-secondary" onClick={() => dialog.current?.close()}>取消</button>
            <button type="submit" className="btn btn-primary" disabled={!name.trim() || disabled}>儲存並查看報告</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
