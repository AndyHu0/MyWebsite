import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/theme.css";
import "./styles/app.css";
import App from "./App";
// After App, so these rules win over the page stylesheets it imports.
import "./styles/liquid-glass.css";
import { trackGlassLight } from "./utils/glassLight";

trackGlassLight();

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Root element #root not found");
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);
