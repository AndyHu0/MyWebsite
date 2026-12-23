import { useCallback, useEffect, useState } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
} from "react-router-dom";
import {
  BookOpenIcon,
  BrandMarkIcon,
  CompareIcon,
  ExternalLinkIcon,
  SlidersIcon,
  SparklesIcon,
} from "./components/Icons";
import { ComparePage } from "./pages/ComparePage";
import { DetailPage } from "./pages/DetailPage";
import { GuidePage } from "./pages/GuidePage";
import { OverviewPage } from "./pages/OverviewPage";
import { PlannerPage } from "./pages/PlannerPage";

const STORAGE_KEY = "tw_etf_compare_tickers";

function loadInitialTickers(): string[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .filter((item): item is string => typeof item === "string")
        .slice(0, 4);
    }
  } catch {
    // Ignore storage read errors in restricted environments.
  }
  return [];
}

export function App() {
  const [selectedTickers, setSelectedTickers] =
    useState<string[]>(loadInitialTickers);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(selectedTickers)
      );
    } catch {
      // Ignore storage write errors.
    }
  }, [selectedTickers]);

  const handleToggleCompare = useCallback((ticker: string) => {
    setSelectedTickers((prev) => {
      if (prev.includes(ticker)) {
        return prev.filter((t) => t !== ticker);
      }
      if (prev.length >= 4) {
        return prev;
      }
      return [...prev, ticker];
    });
  }, []);

  const handleClearCompare = useCallback(() => {
    setSelectedTickers([]);
  }, []);

  const compareHref =
    selectedTickers.length >= 2
      ? `/compare?tickers=${encodeURIComponent(selectedTickers.join(","))}`
      : "/compare";

  return (
    <BrowserRouter>
      <div className="app-shell">
        <header className="site-header">
          <div className="site-header-inner">
            <Link to="/" className="brand-link">
              <span className="brand-mark">
                <BrandMarkIcon size={19} />
              </span>
              <span className="brand-text">
                <span className="brand-title">台股 ETF 評析比較</span>
                <span className="brand-subtitle">
                  TAIWAN ETF QUANTITATIVE GUIDE
                </span>
              </span>
            </Link>

            <nav className="site-nav" aria-label="主導覽列">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
              >
                <SlidersIcon size={15} />
                總覽與篩選
              </NavLink>

              <NavLink
                to="/guide"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
              >
                <BookOpenIcon size={15} />
                認識 ETF
              </NavLink>

              <NavLink
                to="/planner"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
              >
                <SparklesIcon size={15} />
                試算與 AI 解析
              </NavLink>

              <NavLink
                to={compareHref}
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
              >
                <CompareIcon size={15} />
                並排比較
                {selectedTickers.length > 0 && (
                  <span className="nav-count-pill tabular-nums">
                    {selectedTickers.length}
                  </span>
                )}
              </NavLink>

              <a
                href="/admin/"
                className="nav-link"
                rel="noopener noreferrer"
              >
                管理後台
                <ExternalLinkIcon size={13} />
              </a>
            </nav>
          </div>
        </header>

        <main className="main-container">
          <Routes>
            <Route
              path="/"
              element={
                <OverviewPage
                  selectedTickers={selectedTickers}
                  onToggleCompare={handleToggleCompare}
                  onClearCompare={handleClearCompare}
                />
              }
            />
            <Route
              path="/guide"
              element={<GuidePage />}
            />
            <Route
              path="/planner"
              element={<PlannerPage />}
            />
            <Route
              path="/etf/:ticker"
              element={
                <DetailPage
                  selectedTickers={selectedTickers}
                  onToggleCompare={handleToggleCompare}
                />
              }
            />
            <Route
              path="/compare"
              element={
                <ComparePage
                  selectedTickers={selectedTickers}
                  onSetSelectedTickers={setSelectedTickers}
                />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <footer className="site-footer">
          <div className="site-footer-inner">
            <div className="footer-disclaimer">
              本網站資料與燈號判定僅供物件導向程式設計課程教學與研究參考，不構成任何投資建議。
            </div>
            <div>
              所有報價均為新台幣（TWD）計價，漲跌色彩依台股慣例採紅漲綠跌；基本面、籌碼面、技術面、環境面四大面向三級燈號獨立呈現，不提供任何單一總分或綜合排名。
            </div>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
}

export default App;
