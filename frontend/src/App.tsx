import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import {
  HomeIcon,
  ProfileIcon,
  ExternalLinkIcon,
  SlidersIcon,
  SparklesIcon,
} from "./components/Icons";
import { RouterLink, useMediaQuery } from "./components/Glass";
import { DetailPage } from "./pages/DetailPage";
import { GuidePage } from "./pages/GuidePage";
import { TabBar } from "glisse";

const OverviewPage = lazy(() => import("./pages/OverviewPage").then(m => ({ default: m.OverviewPage })));
const PlannerPage = lazy(() => import("./pages/PlannerPage").then(m => ({ default: m.PlannerPage })));
const MyPage = lazy(() => import("./pages/MyPage"));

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

function CompareRedirect() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set("view", "compare");
  return <Navigate to={`/etfs?${params.toString()}`} replace />;
}

function SiteHeader({ compareCount }: { compareCount: number }) {
  const { pathname } = useLocation();
  // Phones get an iOS-style bottom bar with icons; wider screens stay text only.
  const icons = useMediaQuery("(max-width: 720px)");
  const active =
    pathname === "/" ? "home"
    : pathname === "/etfs" || pathname.startsWith("/etf/") ? "etfs"
    : pathname === "/planner" ? "planner"
    : pathname === "/my" || pathname.startsWith("/my/") ? "my"
    : null;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <header className="site-header">
      <Link to="/" className="brand-link">
        台股 ETF 指南
      </Link>
      <TabBar
        className="site-nav"
        aria-label="主導覽列"
        link={RouterLink}
        value={active}
        items={[
          { value: "home", href: "/", label: "首頁", icon: icons ? <HomeIcon /> : undefined },
          {
            value: "etfs",
            href: "/etfs",
            icon: icons ? <SlidersIcon /> : undefined,
            label: (
              <>
                ETF 探索
                {compareCount > 0 && (
                  <span className="nav-count-pill" aria-label={`已選 ${compareCount} 檔比較`}>
                    {compareCount}
                  </span>
                )}
              </>
            ),
          },
          { value: "planner", href: "/planner", label: "投資規劃", icon: icons ? <SparklesIcon /> : undefined },
          { value: "my", href: "/my", label: "我的投資", icon: icons ? <ProfileIcon /> : undefined },
        ]}
      />
    </header>
  );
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

  return (
    <BrowserRouter>
      <div className="app-shell">
        <SiteHeader compareCount={selectedTickers.length} />

        <main className="main-container">
          <Suspense fallback={<p role="status">載入中…</p>}>
            <Routes>
              <Route path="/" element={<GuidePage />} />
              <Route path="/guide" element={<Navigate to="/" replace />} />
              <Route
                path="/etfs"
                element={
                  <OverviewPage
                    selectedTickers={selectedTickers}
                    onToggleCompare={handleToggleCompare}
                    onSetSelectedTickers={setSelectedTickers}
                    onClearCompare={handleClearCompare}
                  />
                }
              />
              <Route path="/my/:id?" element={<MyPage />} />
              <Route path="/planner" element={<PlannerPage />} />
              <Route
                path="/etf/:ticker"
                element={
                  <DetailPage
                    selectedTickers={selectedTickers}
                    onToggleCompare={handleToggleCompare}
                  />
                }
              />
              <Route path="/compare" element={<CompareRedirect />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>

        <footer className="site-footer">
          <div className="site-footer-inner">
            <span>
              本網站資料與試算結果僅供課程教學與研究參考，不構成投資建議・全台幣計價（紅漲綠跌），四大面向獨立呈現不打單一總分。
            </span>
            <a href="/admin/">管理後台 <ExternalLinkIcon size={14} /></a>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
}

export default App;
