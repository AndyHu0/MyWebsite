import type { DimensionKey, EtfCategory } from "../types/etf";
import {
  DEFAULT_ETF_FILTER,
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

export function FilterPanel({
  filter,
  onChange,
  matchedCount,
  totalCount,
}: FilterPanelProps) {
  const toggleRequireGood = (dim: DimensionKey) => {
    const exists = filter.requireGood.includes(dim);
    const nextRequireGood = exists
      ? filter.requireGood.filter((d) => d !== dim)
      : [...filter.requireGood, dim];
    onChange({ ...filter, requireGood: nextRequireGood });
  };

  const resetDisabled = isDefaultFilter(filter);

  return (
    <section className="filter-panel" aria-label="量化條件即時篩選器">
      <div className="filter-top-row">
        <div className="search-field">
          <span className="search-field-icon">
            <SearchIcon size={16} />
          </span>
          <input
            type="search"
            className="search-input"
            placeholder="搜尋代號、名稱或追蹤指數（例：0050、高股息、美債）"
            value={filter.query}
            onChange={(e) => onChange({ ...filter, query: e.target.value })}
            aria-label="搜尋台股 ETF"
          />
        </div>

        <div className="category-tabs" role="group" aria-label="ETF 分類篩選">
          {CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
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
      </div>

      <div className="sliders-grid">
        <label className="slider-group">
          <div className="slider-header">
            <span className="slider-label">總費用率上限</span>
            <span className="slider-value tabular-nums">
              ≤ {filter.maxExpenseRatio.toFixed(2)}%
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
          <div className="slider-bounds tabular-nums">
            <span>0.10%</span>
            <span>1.50%</span>
          </div>
        </label>

        <label className="slider-group">
          <div className="slider-header">
            <span className="slider-label">最低年化殖利率</span>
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
          <div className="slider-bounds tabular-nums">
            <span>0.0%</span>
            <span>12.0%</span>
          </div>
        </label>

        <label className="slider-group">
          <div className="slider-header">
            <span className="slider-label">最小基金規模</span>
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
          <div className="slider-bounds tabular-nums">
            <span>0 億</span>
            <span>3,000 億</span>
          </div>
        </label>

        <label className="slider-group">
          <div className="slider-header">
            <span className="slider-label">最大年化波動度</span>
            <span className="slider-value tabular-nums">
              ≤ {filter.maxVolatility.toFixed(0)}%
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
          <div className="slider-bounds tabular-nums">
            <span>5%</span>
            <span>35%</span>
          </div>
        </label>
      </div>

      <div className="filter-bottom-row">
        <div className="good-toggles" role="group" aria-label="燈號快速篩選">
          <span className="filter-inline-label">
            <SlidersIcon
              size={14}
              style={{ verticalAlign: "-2px", marginRight: 4 }}
            />
            只看綠燈：
          </span>
          {GOOD_DIMENSION_TOGGLES.map((item) => {
            const active = filter.requireGood.includes(item.key);
            return (
              <button
                key={item.key}
                type="button"
                className={`chip-btn ${active ? "active" : ""}`}
                onClick={() => toggleRequireGood(item.key)}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="filter-meta-actions">
          <span className="match-counter tabular-nums">
            符合條件 <strong>{matchedCount}</strong> / {totalCount} 檔
          </span>

          <select
            className="sort-select"
            value={filter.sortBy}
            onChange={(e) =>
              onChange({ ...filter, sortBy: e.target.value as SortOption })
            }
            aria-label="排序方式"
          >
            <option value="ticker">排序：依代號</option>
            <option value="expense_asc">排序：費用率由低到高</option>
            <option value="yield_desc">排序：殖利率由高到低</option>
            <option value="aum_desc">排序：規模由大到小</option>
            <option value="return_desc">排序：近一年報酬由高到低</option>
          </select>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={resetDisabled}
            onClick={() => onChange(DEFAULT_ETF_FILTER)}
          >
            重設條件
          </button>
        </div>
      </div>
    </section>
  );
}
