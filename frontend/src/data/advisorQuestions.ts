import type {
  AdvisorProfile,
  InvestType,
  QaTranscriptEntry,
} from "../types/etf";

export type QuestionId =
  | "experience"
  | "beginner_concern"
  | "portfolio_gap"
  | "goal"
  | "drawdown_reaction"
  | "dividend_style"
  | "balance_tilt"
  | "funding_mode"
  | "budget_plan";

export interface QuestionOption {
  value: string;
  label: string;
  hint: string;
}

export interface AdvisorQuestion {
  id: QuestionId;
  eyebrow: string;
  title: string;
  subtitle: string;
  kind: "choice" | "budget";
  options?: QuestionOption[];
}

export interface AdvisorAnswers {
  experience?: "beginner" | "experienced";
  beginner_concern?:
    | "fear_loss"
    | "how_to_pick"
    | "small_budget"
    | "build_habit";
  portfolio_gap?: "growth_gap" | "income_gap" | "bond_hedge" | "theme_boost";
  goal?: "growth" | "income" | "balanced";
  drawdown_reaction?: "buy_more" | "hold_steady" | "reduce_risk";
  dividend_style?: "monthly_cash" | "quarterly_cash" | "reinvest";
  balance_tilt?: "growth_70" | "even_50" | "defensive";
  funding_mode?: InvestType;
}

export interface BudgetDraft {
  initialAmount: number;
  monthlyAmount: number;
  years: number;
  lumpPacing: "once" | "split_3_6m";
  extraNote: string;
}

export const DEFAULT_BUDGET_DRAFT: BudgetDraft = {
  initialAmount: 100_000,
  monthlyAmount: 10_000,
  years: 10,
  lumpPacing: "split_3_6m",
  extraNote: "",
};

export const PRESET_MONTHLY_AMOUNTS = [3_000, 5_000, 10_000, 20_000];
export const PRESET_LUMP_AMOUNTS = [50_000, 100_000, 300_000, 500_000];
export const PRESET_YEARS = [1, 3, 5, 10, 20];

export function getNextQuestionId(
  currentId: QuestionId,
  answers: AdvisorAnswers
): QuestionId | null {
  switch (currentId) {
    case "experience":
      return answers.experience === "experienced"
        ? "portfolio_gap"
        : "beginner_concern";
    case "beginner_concern":
    case "portfolio_gap":
      return "goal";
    case "goal":
      if (answers.goal === "growth") {
        return "drawdown_reaction";
      }
      if (answers.goal === "income") {
        return "dividend_style";
      }
      return "balance_tilt";
    case "drawdown_reaction":
    case "dividend_style":
    case "balance_tilt":
      return "funding_mode";
    case "funding_mode":
      return "budget_plan";
    case "budget_plan":
    default:
      return null;
  }
}

export function computeActivePath(answers: AdvisorAnswers): QuestionId[] {
  const path: QuestionId[] = ["experience"];
  let cursor: Exclude<QuestionId, "budget_plan"> = "experience";

  while (answers[cursor] !== undefined) {
    const next = getNextQuestionId(cursor, answers);
    if (!next) {
      break;
    }
    path.push(next);
    if (next === "budget_plan") {
      break;
    }
    cursor = next;
  }
  return path;
}

export function pruneStaleAnswers(answers: AdvisorAnswers): AdvisorAnswers {
  const active = new Set<QuestionId>(computeActivePath(answers));
  const cleaned: AdvisorAnswers = {};
  if (active.has("experience") && answers.experience) {
    cleaned.experience = answers.experience;
  }
  if (active.has("beginner_concern") && answers.beginner_concern) {
    cleaned.beginner_concern = answers.beginner_concern;
  }
  if (active.has("portfolio_gap") && answers.portfolio_gap) {
    cleaned.portfolio_gap = answers.portfolio_gap;
  }
  if (active.has("goal") && answers.goal) {
    cleaned.goal = answers.goal;
  }
  if (active.has("drawdown_reaction") && answers.drawdown_reaction) {
    cleaned.drawdown_reaction = answers.drawdown_reaction;
  }
  if (active.has("dividend_style") && answers.dividend_style) {
    cleaned.dividend_style = answers.dividend_style;
  }
  if (active.has("balance_tilt") && answers.balance_tilt) {
    cleaned.balance_tilt = answers.balance_tilt;
  }
  if (active.has("funding_mode") && answers.funding_mode) {
    cleaned.funding_mode = answers.funding_mode;
  }
  return cleaned;
}

export function getQuestionById(
  id: QuestionId,
  answers: AdvisorAnswers
): AdvisorQuestion {
  switch (id) {
    case "experience":
      return {
        id: "experience",
        eyebrow: "背景了解",
        title: "你目前對台股 ETF 投資的熟悉程度是？",
        subtitle: "會依照你的經驗自動調整接下來的提問角度與建議深度。",
        kind: "choice",
        options: [
          {
            value: "beginner",
            label: "完全新手，還沒買過 ETF",
            hint: "想從最基本觀念與簡單好上手的方法開始了解",
          },
          {
            value: "experienced",
            label: "買過台股或 ETF，想更有系統規劃",
            hint: "已有基本認知，想進一步檢視配置方向與效率",
          },
        ],
      };

    case "beginner_concern":
      return {
        id: "beginner_concern",
        eyebrow: "新手切入點",
        title: "剛開始接觸 ETF，你最在意或擔心的是哪一件事？",
        subtitle: "了解你的顧慮，AI 解析時會特別說明對應的應對方式。",
        kind: "choice",
        options: [
          {
            value: "fear_loss",
            label: "怕買在高點或虧太多睡不著",
            hint: "希望波動相對可控，並學會分批進場降低壓力",
          },
          {
            value: "how_to_pick",
            label: "台股 ETF 兩百多檔，不知道怎麼選",
            hint: "希望從具代表性、規模大且結構單純的標的看起",
          },
          {
            value: "small_budget",
            label: "預算有限，不知道小額能不能開始",
            hint: "想了解每月幾千元如何透過零股與定期定額累積",
          },
          {
            value: "build_habit",
            label: "想取代活存，養成無腦存股習慣",
            hint: "希望方法越簡單、越不需要每天盯盤越好",
          },
        ],
      };

    case "portfolio_gap":
      return {
        id: "portfolio_gap",
        eyebrow: "既有配置延伸",
        title: "這次規劃你最想補強目前投資組合的哪一塊？",
        subtitle: "協助定位核心與衛星角色，避免買進太多同質性過高的標的。",
        kind: "choice",
        options: [
          {
            value: "growth_gap",
            label: "拉高長期資本成長動能",
            hint: "著重低費用市值型核心，放大長期複利",
          },
          {
            value: "income_gap",
            label: "補強穩定的配息現金流",
            hint: "希望增加季配／高息部位，提升現金入帳感",
          },
          {
            value: "bond_hedge",
            label: "加入債券或低波標的降低震盪",
            hint: "平衡股票波動，強化整體組合抗跌能力",
          },
          {
            value: "theme_boost",
            label: "搭配台灣科技／半導體主題機會",
            hint: "願意承受較大波動，以小比例衛星部位追求爆發力",
          },
        ],
      };

    case "goal":
      return {
        id: "goal",
        eyebrow: "投資目標",
        title: "這筆資金投入台股 ETF，最主要的目標是？",
        subtitle: "不同目標對應的下一題與配置重心會完全不同。",
        kind: "choice",
        options: [
          {
            value: "growth",
            label: "長期資產成長（放著滾雪球）",
            hint: "不急著領現金，最看重 5–20 年後的總資產累積",
          },
          {
            value: "income",
            label: "穩定領息現金流（定期有感入帳）",
            hint: "希望透過配息貼補生活費或建立穩定被動現金流",
          },
          {
            value: "balanced",
            label: "成長與領息／防禦兼顧",
            hint: "希望兼顧資產增值與心理安定，不要起伏過於劇烈",
          },
        ],
      };

    case "drawdown_reaction":
      return {
        id: "drawdown_reaction",
        eyebrow: "成長型波動檢核",
        title: "若遇到股市景氣修正、帳面短線回檔 15%～20%，你比較可能怎麼做？",
        subtitle: "這題會決定成長核心與防禦緩衝的參考比例。",
        kind: "choice",
        options: [
          {
            value: "buy_more",
            label: "視為打折機會，持續扣款甚至分批加碼",
            hint: "能承受較高波動，願意拉高成長或主題部位",
          },
          {
            value: "hold_steady",
            label: "先抱著不動，照原定計畫繼續定期定額",
            hint: "能接受市場正常起伏，以大盤核心為主軸",
          },
          {
            value: "reduce_risk",
            label: "會很緊張睡不著，想先減碼或改放更穩的標的",
            hint: "適合適度搭配低波高息或債券型 ETF 緩衝震盪",
          },
        ],
      };

    case "dividend_style":
      return {
        id: "dividend_style",
        eyebrow: "領息策略細節",
        title: "對於領到的配息，你比較偏好哪種節奏與用法？",
        subtitle: "將直接連動下方試算的「配息再投入」開關與建議標的。",
        kind: "choice",
        options: [
          {
            value: "monthly_cash",
            label: "希望每個月或高頻率領現金花用",
            hint: "重視現金流即時感（試算預設配息現金領出）",
          },
          {
            value: "quarterly_cash",
            label: "季配息即可，更看重穩健填息與規模",
            hint: "兼顧配息品質與流動性（試算預設配息現金領出）",
          },
          {
            value: "reinvest",
            label: "短期用不到現金，領到股息想再買回滾複利",
            hint: "保留高息心理安全感，同時享受長期複利（試算預設再投入）",
          },
        ],
      };

    case "balance_tilt":
      return {
        id: "balance_tilt",
        eyebrow: "平衡比例偏好",
        title: "在「追求報酬」與「降低起伏」之間，你偏向哪個平衡點？",
        subtitle: "協助 AI 拿捏核心成長、高股息與債券部位的參考比例。",
        kind: "choice",
        options: [
          {
            value: "growth_70",
            label: "偏重成長（大約成長 7：防禦/領息 3）",
            hint: "長期仍以資產增值為主，小比例緩和波動",
          },
          {
            value: "even_50",
            label: "攻守各半（大約成長 5：領息/防禦 5）",
            hint: "同時享有大盤成長與定期現金流回饋",
          },
          {
            value: "defensive",
            label: "防禦優先（波動越低越好，納入債券緩衝）",
            hint: "寧可少賺一點，也希望淨值走勢溫和平穩",
          },
        ],
      };

    case "funding_mode":
      return {
        id: "funding_mode",
        eyebrow: "資金投入方式",
        title: "你打算用哪一種方式投入資金？",
        subtitle: "下一題將依你選擇的方式展開對應的金額與進場節奏設定。",
        kind: "choice",
        options: [
          {
            value: "dca",
            label: "每月定期定額（從薪水或生活費提撥）",
            hint: "固定每月投入，最容易養成紀律並分散進場成本",
          },
          {
            value: "lump_sum",
            label: "手邊有一筆閒置資金（單筆或分批進場）",
            hint: "規劃如何把現有存款有效配置進 ETF",
          },
          {
            value: "both",
            label: "先投一筆起始資金 ＋ 之後每月定期定額",
            hint: "雙軌並進，同時建立底倉並持續累積股數",
          },
        ],
      };

    case "budget_plan": {
      const mode = answers.funding_mode ?? "dca";
      if (mode === "lump_sum") {
        return {
          id: "budget_plan",
          eyebrow: "金額、年限與進場節奏",
          title: "設定你的單筆投入總額、進場方式與預計持有時間",
          subtitle: "送出後 Gemini AI 會結合這些數字與站內 ETF 數據產生個人化解析並自動繪製對照圖。",
          kind: "budget",
        };
      }
      if (mode === "both") {
        return {
          id: "budget_plan",
          eyebrow: "金額與時間設定",
          title: "設定你的起始單筆金額、每月定期定額與投資年限",
          subtitle: "送出後會即時產出 AI 建議買法並連動下方未來試算與歷史回測圖表。",
          kind: "budget",
        };
      }
      return {
        id: "budget_plan",
        eyebrow: "金額與時間設定",
        title: "設定你的每月定期定額預算與預計投資時間",
        subtitle: "送出後 Gemini AI 會結合金額與時間產出具體買法與預估成效解讀。",
        kind: "budget",
      };
    }
  }
}

export function deriveAdvisorProfile(
  rawAnswers: AdvisorAnswers,
  budget: BudgetDraft
): AdvisorProfile {
  const answers = pruneStaleAnswers(rawAnswers);
  const experience = answers.experience ?? "beginner";
  const goal = answers.goal ?? "balanced";
  const funding_mode: InvestType = answers.funding_mode ?? "dca";

  // Derive risk level transparently from active branch answers
  let riskScore = 0; // <0 conservative, 0 moderate, >0 aggressive
  if (answers.beginner_concern === "fear_loss") riskScore -= 1;
  if (answers.portfolio_gap === "bond_hedge") riskScore -= 1;
  if (answers.portfolio_gap === "growth_gap" || answers.portfolio_gap === "theme_boost") {
    riskScore += 1;
  }
  if (answers.drawdown_reaction === "buy_more") riskScore += 2;
  if (answers.drawdown_reaction === "reduce_risk") riskScore -= 2;
  if (answers.balance_tilt === "growth_70") riskScore += 1;
  if (answers.balance_tilt === "defensive") riskScore -= 2;
  if (goal === "income" && answers.dividend_style === "monthly_cash") {
    riskScore -= 1;
  }

  const risk_level: AdvisorProfile["risk_level"] =
    riskScore <= -1 ? "conservative" : riskScore >= 1 ? "aggressive" : "moderate";

  let reinvest_dividends = true;
  if (
    goal === "income" &&
    (answers.dividend_style === "monthly_cash" ||
      answers.dividend_style === "quarterly_cash")
  ) {
    reinvest_dividends = false;
  }

  const clampedYears = Math.max(1, Math.min(20, Math.round(budget.years || 5)));
  const initial_amount =
    funding_mode === "dca"
      ? 0
      : Math.max(1_000, Math.min(50_000_000, Math.round(budget.initialAmount || 100_000)));
  const monthly_amount =
    funding_mode === "lump_sum"
      ? 0
      : Math.max(1_000, Math.min(5_000_000, Math.round(budget.monthlyAmount || 10_000)));

  return {
    experience,
    goal,
    risk_level,
    funding_mode,
    lump_pacing: budget.lumpPacing,
    initial_amount,
    monthly_amount,
    years: clampedYears,
    reinvest_dividends,
    extra_note: (budget.extraNote || "").trim().slice(0, 300),
  };
}

export function buildQaTranscript(
  rawAnswers: AdvisorAnswers,
  budget: BudgetDraft
): QaTranscriptEntry[] {
  const answers = pruneStaleAnswers(rawAnswers);
  const path = computeActivePath(answers);
  const entries: QaTranscriptEntry[] = [];

  for (const qId of path) {
    const question = getQuestionById(qId, answers);
    if (qId === "budget_plan") {
      const profile = deriveAdvisorProfile(answers, budget);
      const summaryParts: string[] = [];
      if (profile.funding_mode === "lump_sum") {
        summaryParts.push(
          `單筆 NT$${profile.initial_amount.toLocaleString("zh-TW")}（${
            profile.lump_pacing === "split_3_6m" ? "分 3–6 個月分批進場" : "一次進場"
          }）`
        );
      } else if (profile.funding_mode === "dca") {
        summaryParts.push(
          `每月定期定額 NT$${profile.monthly_amount.toLocaleString("zh-TW")}`
        );
      } else {
        summaryParts.push(
          `起始 NT$${profile.initial_amount.toLocaleString("zh-TW")} ＋ 每月 NT$${profile.monthly_amount.toLocaleString("zh-TW")}`
        );
      }
      summaryParts.push(`預計 ${profile.years} 年`);
      entries.push({
        question_id: qId,
        question: question.title,
        answer_value: `${profile.funding_mode}:${profile.initial_amount}:${profile.monthly_amount}:${profile.years}`,
        answer_label: summaryParts.join("，"),
      });
      continue;
    }

    const ansVal = answers[qId];
    if (!ansVal || !question.options) {
      continue;
    }
    const opt = question.options.find((o) => o.value === ansVal);
    entries.push({
      question_id: qId,
      question: question.title,
      answer_value: ansVal,
      answer_label: opt ? opt.label : ansVal,
    });
  }

  return entries;
}
