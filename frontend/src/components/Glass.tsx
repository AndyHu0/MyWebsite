// Shared adapters between the app and glisse (Liquid Glass components).
import { forwardRef, useSyncExternalStore, type AnchorHTMLAttributes } from "react";
import { Link } from "react-router-dom";

/** glisse's TabBar passes `href` to its link component; react-router wants `to`. */
export const RouterLink = forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement>>(
  function RouterLink({ href = "/", ...props }, ref) {
    return <Link ref={ref} to={href} {...props} />;
  }
);

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches
  );
}
