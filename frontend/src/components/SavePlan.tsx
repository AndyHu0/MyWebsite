import { useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { SimulationResponse } from "../types/etf";
import { makeReport, reportTitle, saveReport } from "../utils/reports";
import { BookmarkIcon } from "./Icons";
import { Button, Modal } from "glisse";

export function SavePlan({ data, disabled }: { data: SimulationResponse; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const formId = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  if (data.unavailable_tickers.length || !data.summaries.length ||
      (data.params.tickers.length > 1 && !data.combined_portfolio)) return null;
  return (
    <>
      <Button type="button" size="md" disabled={disabled}
        onClick={() => {
          setError("");
          setName(reportTitle(data));
          setOpen(true);
        }}>
        <BookmarkIcon />儲存規劃
      </Button>
      <Modal className="save-dialog" open={open} onOpenChange={setOpen} title="儲存投資規劃"
        footer={<>
          <Button size="lg" onClick={() => setOpen(false)}>取消</Button>
          <Button type="submit" form={formId} variant="filled" size="lg" disabled={!name.trim() || disabled}>儲存並查看報告</Button>
        </>}>
        <form id={formId} onSubmit={e => {
          e.preventDefault();
          try {
            const report = makeReport(data, name);
            saveReport(report);
            setOpen(false);
            navigate("/my/" + report.id);
          } catch (err) {
            setError(err instanceof Error ? err.message : "無法儲存規劃。");
          }
        }}>
          <label>規劃名稱
            <input type="text" maxLength={60} required autoComplete="off"
              value={name} onChange={e => setName(e.target.value)} onFocus={e => e.target.select()} />
          </label>
          <p>試算條件與結果只會存在此瀏覽器，使用同一瀏覽器的人也能查看。清除網站資料後，規劃將一併移除。</p>
          {error && <p role="alert">{error}</p>}
        </form>
      </Modal>
    </>
  );
}
