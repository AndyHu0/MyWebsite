import { Link } from "react-router-dom";
import {
  BookOpenIcon,
  CalculatorIcon,
  SlidersIcon,
  SparklesIcon,
} from "../components/Icons";

const CATEGORY_CARDS = [
  {
    key: "market",
    title: "市值型 ETF",
    tagline: "跟著大盤與龍頭企業長期成長",
    risk: "波動度：中～中高",
    dividend: "配息特色：低至中等，報酬以資本利得為主",
    summary:
      "依照公司市值大小挑選台灣最具代表性的大型企業，隨著整體經濟與龍頭獲利向上，適合作為長期核心資產配置。",
    examples: [
      { ticker: "0050", name: "元大台灣50" },
      { ticker: "006208", name: "富邦台50" },
    ],
  },
  {
    key: "dividend",
    title: "高股息 ETF",
    tagline: "挑選高現金殖利率企業，建立定期現金流",
    risk: "波動度：中（低波款相對平緩）",
    dividend: "配息特色：季配或月配，殖利率較吸睛",
    summary:
      "以現金股利殖利率、獲利穩定度或低波動因子篩選成分股，適合重視定期領息或心理安定感的族群，需同時留意填息與內扣費用。",
    examples: [
      { ticker: "0056", name: "元大高股息" },
      { ticker: "00878", name: "國泰永續高股息" },
      { ticker: "00713", name: "元大台灣高息低波" },
    ],
  },
  {
    key: "bond",
    title: "債券型 ETF",
    tagline: "以美國公債或投資級債分散股市震盪",
    risk: "波動度：低～中（受美國利率與匯率影響）",
    dividend: "配息特色：季配／月配債息，相對規律",
    summary:
      "投資政府公債或大型企業債券，當股市面臨景氣衰退修正時常扮演防禦緩衝角色，適合與股票型 ETF 搭配做股債配置。",
    examples: [{ ticker: "00679B", name: "元大美債20年" }],
  },
  {
    key: "theme",
    title: "主題型 ETF",
    tagline: "集中布局半導體、AI 或特定產業趨勢",
    risk: "波動度：高（單一產業景氣循環明顯）",
    dividend: "配息特色：視成分股獲利而定",
    summary:
      "將資金聚焦在科技、5G、半導體等特定主題，多頭爆發力強但景氣反轉時回檔也快，通常建議作為小比例衛星部位搭配。",
    examples: [{ ticker: "00881", name: "國泰台灣5G+" }],
  },
];

const CORE_CONCEPTS = [
  {
    num: "01",
    title: "怎麼買？整張、零股與定期定額",
    body: "台股 1 張等於 1,000 股，若一張價格較高（例如 0050 約十多萬元），新手完全不需要一次準備這麼多錢：多數券商提供「盤中零股（最少 1 股）」以及「定期定額（每月最低 NT$1,000 起）」，用小額薪資就能穩步開始。",
  },
  {
    num: "02",
    title: "內扣總費用率：看不見但影響複利的成本",
    body: "ETF 每年會收取經理費與保管費（內扣總費用率），每天自動從基金淨值中微幅扣除、不會另外寄帳單。表面上 0.24% 與 0.65% 看似只差 0.4%，放 10～20 年在複利累積下會拉出明顯差距。",
  },
  {
    num: "03",
    title: "配息率 ≠ 保證獲利，關鍵在「填息」與總報酬",
    body: "除息當天股價會扣掉配發的現金股息（俗稱左手換右手），必須股價漲回除息前價位才算真正「填息」賺到錢。因此比較不同 ETF 時，本站走勢圖與歷史回測預設採用「含息還原收盤價」客觀衡量總報酬。",
  },
  {
    num: "04",
    title: "單筆進場 vs 定期定額的節奏差異",
    body: "單筆投入讓資金提早進入複利，但若剛好遇到大盤修正短期壓力較大；每月定期定額則能在價格低時買到更多股數、價格高時買較少，拉平持有成本，特別適合有固定收入與初學建立投資紀律。",
  },
];

const DIMENSION_GUIDE = [
  {
    title: "基本面",
    detail: "檢視「內扣總費用率」與「近一年年化殖利率」，衡量長期持有成本與配息效率。",
  },
  {
    title: "籌碼面",
    detail: "檢視「基金規模（億）」、「日均成交量（張）」與「近 5 日三大法人買賣超」，判斷流動性與折溢價風險。",
  },
  {
    title: "技術面",
    detail: "檢視是否「站上 20 日月線」、「近一年報酬率」與「年化波動度」，觀察中期趨勢與震盪大小。",
  },
  {
    title: "環境面",
    detail: "從總體經濟、利率與所屬產業景氣判斷目前偏向「順風 / 中性 / 逆風」。",
  },
];

export function GuidePage() {
  return (
    <div className="guide-page">
      <header className="editorial-hero">
        <div>
          <div className="hero-eyebrow">
            <BookOpenIcon size={14} />
            3 分鐘新手入門・認識台股 ETF
          </div>
          <h1 className="hero-title">第一次接觸 ETF？從這裡輕鬆看懂</h1>
          <p className="hero-lead">
            在進入複雜的篩選條件與報酬試算前，先用白話搞懂 ETF
            的運作原理、台灣市場常見的四大類型，以及買進前最該留意的四個基本觀念。
          </p>
        </div>

        <div className="hero-meta-box">
          <span>適合對象：剛開始認識投資的同學與新手</span>
          <span>閱讀時間：約 3 分鐘</span>
          <Link to="/planner" className="btn btn-primary btn-sm" style={{ marginTop: "0.35rem" }}>
            <SparklesIcon size={14} />
            直接體驗 AI 問答與金額試算 →
          </Link>
        </div>
      </header>

      <section className="guide-section" aria-label="什麼是 ETF">
        <h2 className="section-heading">一、30 秒看懂：什麼是 ETF？</h2>
        <p className="section-subcopy">
          ETF（Exchange Traded Fund，指數股票型基金）就像一個<strong>「已經幫你配好菜的一籃子菜籃」</strong>——買進 1 股 ETF，就等於同時分散持有數十家公司股票或債券，而且像一般股票一樣在台股開盤時間就能隨時買賣。
        </p>

        <div className="guide-table-wrap">
          <table className="guide-compare-table">
            <thead>
              <tr>
                <th>比較項目</th>
                <th>台股 ETF</th>
                <th>單一股票（個股）</th>
                <th>傳統主動共同基金</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>風險分散程度</th>
                <td><strong>高</strong>（一次持有數十檔成分股／債券）</td>
                <td>低（押注單一公司經營風險）</td>
                <td>高（由基金經理人主動分散選股）</td>
              </tr>
              <tr>
                <th>交易方式與門檻</th>
                <td>證券戶即時下單，支援零股與定期定額</td>
                <td>證券戶即時下單，需自行研究財報</td>
                <td>透過銀行／基金平台申贖，以當日淨值計價</td>
              </tr>
              <tr>
                <th>內扣總費用率</th>
                <td><strong>通常較低</strong>（約 0.2%～0.65%／年）</td>
                <td>無年內扣費用（僅交易手續費與證交稅）</td>
                <td>通常較高（約 1.2%～2.0%／年）</td>
              </tr>
              <tr>
                <th>透明程度</th>
                <td>每日公開成分股與權重，規則透明</td>
                <td>看個別公司財報與法說會</td>
                <td>通常每月或每季公布前十大持股</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="guide-section" aria-label="台股四大 ETF 類型">
        <h2 className="section-heading">二、台股常見的四大 ETF 類型</h2>
        <p className="section-subcopy">
          每種類型解決的財務需求不同，沒有「絕對最好的一檔」，點擊下方代表代號可直接查看站內完整報價與四大面向燈號。
        </p>

        <div className="guide-category-grid">
          {CATEGORY_CARDS.map((cat) => (
            <article key={cat.key} className="guide-card">
              <div className="guide-card-top">
                <h3>{cat.title}</h3>
                <span className="meta-pill">{cat.risk}</span>
              </div>
              <p className="guide-card-tagline">{cat.tagline}</p>
              <p className="guide-card-body">{cat.summary}</p>
              <div className="guide-card-note">{cat.dividend}</div>
              <div className="guide-examples">
                <span className="guide-examples-label">站內代表標的：</span>
                {cat.examples.map((ex) => (
                  <Link
                    key={ex.ticker}
                    to={`/etf/${encodeURIComponent(ex.ticker)}`}
                    className="guide-ticker-link tabular-nums"
                  >
                    <strong>{ex.ticker}</strong> {ex.name}
                  </Link>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="guide-section" aria-label="新手買進前必懂 4 個基本觀念">
        <h2 className="section-heading">三、買進前必懂的 4 個基本觀念</h2>
        <div className="guide-concepts-grid">
          {CORE_CONCEPTS.map((item) => (
            <article key={item.num} className="guide-concept-card">
              <span className="guide-concept-num tabular-nums">{item.num}</span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="guide-section" aria-label="如何看懂四大面向燈號">
        <h2 className="section-heading">四、怎麼看懂本站的「四大面向三級燈號」？</h2>
        <p className="section-subcopy">
          本站刻意<strong>不計算單一總分或排名</strong>，因為高股息與市值型目標本來就不同；每檔 ETF 會從四個面向各自獨立顯示「優良／適中／留意」與公開門檻：
        </p>
        <div className="guide-dimensions-grid">
          {DIMENSION_GUIDE.map((dim) => (
            <div key={dim.title} className="guide-dimension-item">
              <h3>{dim.title}</h3>
              <p>{dim.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="guide-cta-banner" aria-label="下一步行動">
        <div>
          <h2>看懂基礎了，接下來想怎麼開始？</h2>
          <p>
            可以透過 5 題動態問答讓 Gemini AI 依你的預算與目標產出模擬規劃，並直接對照不同金額與投入時間的資產變化；也可以回到總覽頁自由篩選全市場台股 ETF。
          </p>
        </div>
        <div className="guide-cta-actions">
          <Link to="/planner" className="btn btn-primary">
            <CalculatorIcon size={16} />
            前往試算與 AI 解析 →
          </Link>
          <Link to="/" className="btn btn-secondary">
            <SlidersIcon size={16} />
            瀏覽全部台股 ETF
          </Link>
        </div>
      </section>
    </div>
  );
}
