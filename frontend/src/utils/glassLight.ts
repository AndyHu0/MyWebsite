// Moves a soft highlight under the pointer across glass panels. One delegated
// listener, at most one style write per frame; the look lives in liquid-glass.css.
export const LIT_SELECTOR =
  ".etf-card, .clean-card, .quick-plan, .guide-cta-banner, .wizard-card, .wizard-option-btn, .dimension-card, .detail-quote-card, .sim-controls-card, .ai-etf-pick, .popular-card";

export function trackGlassLight(): () => void {
  let frame = 0;
  let last: PointerEvent | null = null;
  const paint = () => {
    frame = 0;
    const panel = (last?.target as Element | null)?.closest?.<HTMLElement>(LIT_SELECTOR);
    if (!panel || !last) return;
    const box = panel.getBoundingClientRect();
    panel.style.setProperty("--light-x", `${last.clientX - box.left}px`);
    panel.style.setProperty("--light-y", `${last.clientY - box.top}px`);
  };
  const onPointer = (event: PointerEvent) => {
    last = event;
    frame ||= requestAnimationFrame(paint);
  };
  document.addEventListener("pointermove", onPointer, { passive: true });
  document.addEventListener("pointerdown", onPointer, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener("pointermove", onPointer);
    document.removeEventListener("pointerdown", onPointer);
  };
}
