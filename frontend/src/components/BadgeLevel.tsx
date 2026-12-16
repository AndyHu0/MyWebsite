import type { EvaluationLevel } from "../types/etf";

interface BadgeLevelProps {
  level: EvaluationLevel;
  label: string;
}

export function BadgeLevel({ level, label }: BadgeLevelProps) {
  return (
    <span className={`eval-badge eval-badge--${level}`}>
      <span className="eval-badge-dot" aria-hidden="true" />
      {label}
    </span>
  );
}
