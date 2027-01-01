import { Chart } from "chart.js";

Chart.defaults.font.family = '"IBM Plex Sans", "Noto Sans TC", sans-serif';

export const CHART = {
  ink: "#162447",
  accent: "#2a43a8",
  accentFill: "rgba(42, 67, 168, 0.18)",
  accentFade: "rgba(42, 67, 168, 0)",
  muted: "#586580",
  grid: "#e3e8ea",
  zero: "#9aa7b0",
  principal: "#7d8899",
  stress: "#b4630a",
  series: ["#2a43a8", "#00857a", "#b4630a", "#8a3ba0"],
  tooltip: {
    backgroundColor: "#162447",
    titleColor: "#ffffff",
    bodyColor: "#e6eaf8",
    borderColor: "#162447",
  },
};
