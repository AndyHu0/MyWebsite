import { Chart } from "chart.js";

Chart.defaults.font.family = '"IBM Plex Sans", "Noto Sans TC", sans-serif';

// Colours come from the tokens in theme.css so one palette drives CSS and canvas.
const styles = getComputedStyle(document.documentElement);
const token = (name: string) => styles.getPropertyValue(name).trim();

const ink = token("--ink-primary");
const accent = token("--accent");

export const CHART = {
  ink,
  accent,
  accentFill: `${accent}2e`,
  accentFade: `${accent}00`,
  muted: token("--ink-muted"),
  grid: token("--border-subtle"),
  zero: token("--border-strong"),
  principal: "#7d8288",
  stress: "#b4630a",
  series: [accent, "#00857a", "#b4630a", "#8a3ba0"],
  tooltip: {
    backgroundColor: ink,
    titleColor: "#ffffff",
    bodyColor: "#ffffff",
    borderColor: ink,
  },
};
