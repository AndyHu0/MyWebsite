import { useState } from "react";
import type { DimensionKey, EtfCategory } from "../types/etf";
import {
  DEFAULT_ETF_FILTER,
  SORT_OPTIONS,
  isDefaultFilter,
  type EtfFilterState,
  type SortOption,
} from "../utils/filterEtfs";
import { SearchIcon, SlidersIcon } from "./Icons";

interface FilterPanelProps {
  filter: EtfFilterState;
  onChange: (next: EtfFilterState) => void;
  matchedCount: number;
  totalCount: number;
  layout: "cards" | "table";
  onLayout: (layout: "cards" | "table") => void;
}

const CATEGORY_OPTIONS: { value: "all" | EtfCategory; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "market", label: "市值型" },
  { value: "dividend", label: "高股息" },
  { value: "bond", label: "債券型" },
  { value: "theme", label: "主題型" },
];

const GOOD_DIMENSION_TOGGLES: { key: DimensionKey; label: string }[] = [
  { key: "fundamental", label: "基本面優良" },
  { key: "chips", label: "籌碼面優良" },
  { key: "technical", label: "技術面優良" },
  { key: "macro", label: "環境面優良" },
];

function countAdvancedFilters(filter: EtfFilterState): number {
  let count = 0;
  if (filter.maxExpenseRatio !== DEFAULT_ETF_FILTER.maxExpenseRatio) count += 1;
  if (filter.minDividendYield !== DEFAULT_ETF_FILTER.minDividendYield) count += 1;
  if (filter.minAumBillion !== DEFAULT_ETF_FILTER.minAumBillion) count += 1;
  if (filter.maxVolatility !== DEFAULT_ETF_FILTER.maxVolatility) count += 1;
  count += filter.requireGood.length;
  return count;
}

export function FilterPanel({
  filter,
  onChange,
  matchedCount,
  totalCount,
  layout,
  onLayout,
}: FilterPanelProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const toggleRequireGood = (dim: DimensionKey) => {
    const exists = filter.requireGood.includes(dim);
    const nextRequireGood = exists
      ? filter.requireGood.filter((d) => d !== dim)
      : [...filter.requireGood, dim];
    onChange({ ...filter, requireGood: nextRequireGood });
  };

  const resetDisabled = isDefaultFilter(filter);
  const advancedCount = countAdvancedFilters(filter);

  return (
    <section className="filter-panel filter-panel--clean" aria-label="ETF 搜尋與篩選">
      <div className="filter-primary-row">
        <div className="search-field">
          <span className="search-field-icon">
            <SearchIcon size={16} />
          </span>
          <input
            type="search"
            className="search-input"
            placeholder="搜尋代號、名稱、指數或投信"
            value={filter.query}
            onChange={(e) => onChange({ ...filter, query: e.target.value })}
            aria-label="搜尋台股 ETF"
          />
        </div>

        <div className="category-tabs" role="group" aria-label="ETF 分類篩選">
          {CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              aria-pressed={filter.category === opt.value}
              type="button"
              className={`chip-btn ${
                filter.category === opt.value ? "active" : ""
              }`}
              onClick={() => onChange({ ...filter, category: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <button type="button" className={`chip-btn ${filter.favoritesOnly ? "active" : ""}`}
          aria-pressed={filter.favoritesOnly} onClick={() => onChange({ ...filter, favoritesOnly: !filter.favoritesOnly })}>
          <span aria-hidden="true">★</span> 收藏
        </button>
        <button
          type="button"
          className={`btn btn-secondary btn-sm ${showAdvanced ? "btn--active" : ""}`}
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((v) => !v)}
        >
          <SlidersIcon size={14} />
          進階篩選
          {advancedCount > 0 && (
            <span className="nav-count-pill tabular-nums">{advancedCount}</span>
          )}
        </button>
      </div>

      {showAdvanced && (
        <div className="filter-advanced-drawer">
          <div className="sliders-grid">
            <label className="slider-group">
              <div className="slider-header">
                <span className="slider-label">費用率上限</span>
                <span className="slider-value tabular-nums">
                  {filter.maxExpenseRatio === DEFAULT_ETF_FILTER.maxExpenseRatio ? "不限" : `≤ ${filter.maxExpenseRatio.toFixed(2)}%`}
                </span>
              </div>
              <input
                type="range"
                className="range-slider"
                min={0.1}
                max={1.5}
                step={0.05}
                value={filter.maxExpenseRatio}
                onChange={(e) =>
                  onChange({ ...filter, maxExpenseRatio: Number(e.target.value) })
                }
              />
            </label>

            <label className="slider-group">
              <div className="slider-header">
                <span className="slider-label">最低殖利率</span>
                <span className="slider-value tabular-nums">
                  ≥ {filter.minDividendYield.toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                className="range-slider"
                min={0}
                max={12}
                step={0.5}
                value={filter.minDividendYield}
                onChange={(e) =>
                  onChange({ ...filter, minDividendYield: Number(e.target.value) })
                }
              />
            </label>

            <label className="slider-group">
              <div className="slider-header">
                <span className="slider-label">最小規模</span>
                <span className="slider-value tabular-nums">
                  ≥ {filter.minAumBillion.toLocaleString("zh-TW")} 億
                </span>
              </div>
              <input
                type="range"
                className="range-slider"
                min={0}
                max={3000}
                step={50}
                value={filter.minAumBillion}
                onChange={(e) =>
                  onChange({ ...filter, minAumBillion: Number(e.target.value) })
                }
              />
            </label>

            <label className="slider-group">
              <div className="slider-header">
                <span className="slider-label">最大波動度</span>
                <span className="slider-value tabular-nums">
                  {filter.maxVolatility === DEFAULT_ETF_FILTER.maxVolatility ? "不限" : `≤ ${filter.maxVolatility}%`}
                </span>
              </div>
              <input
                type="range"
                className="range-slider"
                min={5}
                max={35}
                step={1}
                value={filter.maxVolatility}
                onChange={(e) =>
                  onChange({ ...filter, maxVolatility: Number(e.target.value) })
                }
              />
            </label>
          </div>

          <div className="good-toggles" role="group" aria-label="燈號篩選">
            <span className="filter-inline-label">只看優良燈號：</span>
            {GOOD_DIMENSION_TOGGLES.map((item) => {
              const active = filter.requireGood.includes(item.key);
              return (
                <button
                  key={item.key}
                  aria-pressed={active}
                  type="button"
                  className={`chip-btn ${active ? "active" : ""}`}
                  onClick={() => toggleRequireGood(item.key)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {!showAdvanced && advancedCount > 0 && (
        <div className="active-filters">
          {filter.maxExpenseRatio !== DEFAULT_ETF_FILTER.maxExpenseRatio &&
            <button type="button" onClick={() => onChange({ ...filter, maxExpenseRatio: DEFAULT_ETF_FILTER.maxExpenseRatio })}>費用率 ≤ {filter.maxExpenseRatio}% ×</button>}
          {filter.minDividendYield > 0 &&
            <button type="button" onClick={() => onChange({ ...filter, minDividendYield: 0 })}>殖利率 ≥ {filter.minDividendYield}% ×</button>}
          {filter.minAumBillion > 0 &&
            <button type="button" onClick={() => onChange({ ...filter, minAumBillion: 0 })}>規模 ≥ {filter.minAumBillion} 億 ×</button>}
          {filter.maxVolatility !== DEFAULT_ETF_FILTER.maxVolatility &&
            <button type="button" onClick={() => onChange({ ...filter, maxVolatility: DEFAULT_ETF_FILTER.maxVolatility })}>波動度 ≤ {filter.maxVolatility}% ×</button>}
          {GOOD_DIMENSION_TOGGLES.filter(item => filter.requireGood.includes(item.key)).map(item =>
            <button key={item.key} type="button" onClick={() => toggleRequireGood(item.key)}>{item.label} ×</button>
          )}
        </div>
      )}

      <div className="filter-toolbar-row">
        <div className="filter-status">
          <span className="match-counter tabular-nums" role="status">
            顯示 <strong>{matchedCount}</strong> / {totalCount} 檔
          </span>
          {!resetDisabled && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onChange(DEFAULT_ETF_FILTER)}
            >
              重設
            </button>
          )}
        </div>
        <div className="filter-meta-actions">
          <select
            className="sort-select"
            value={filter.sortBy}
            onChange={(e) =>
              onChange({ ...filter, sortBy: e.target.value as SortOption })
            }
            aria-label="排序方式"
          >
            {Object.entries(SORT_OPTIONS).map(([key, label]) =>
              <option key={key} value={key}>{label}</option>
            )}
          </select>

          <div className="layout-switch" role="group" aria-label="清單顯示方式">
            <button type="button" aria-pressed={layout === "cards"} onClick={() => onLayout("cards")}>
              <svg width="16" height="16" fill="currentColor" aria-hidden="true">
                <path d="M1 1h6v6H1zm8 0h6v6H9zM1 9h6v6H1zm8 0h6v6H9z" />
              </svg>
              卡片
            </button>
            <button type="button" aria-pressed={layout === "table"} onClick={() => onLayout("table")}>
              <svg width="16" height="16" stroke="currentColor" fill="none" aria-hidden="true">
                <path d="M1 2h14v12H1zM1 6h14M1 10h14M6 2v12" />
              </svg>
              表格
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
