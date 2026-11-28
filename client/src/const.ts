export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
/** Send the visitor to the sign-in page, returning them here (or to /app) afterwards. */
export const startLogin = (next?: string) => {
  if (window.location.pathname === "/login") return;
  const here = window.location.pathname + window.location.search;
  const target = next ?? (window.location.pathname === "/" ? "/app" : here);
  window.location.href = `/login?next=${encodeURIComponent(target)}`;
};
