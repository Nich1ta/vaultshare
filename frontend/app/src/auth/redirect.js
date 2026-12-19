/*
 * Where to go after logging in or signing up: back to the page that asked
 * for a login (a folder, a group, an invite link), or to the vault. Only
 * paths inside the app are accepted, so a crafted state can never send the
 * user to another website (open redirect).
 */
const AUTH_PAGES = ["/login", "/signup", "/recover"];

export function returnTarget(from) {
  const internal =
    typeof from?.pathname === "string" &&
    from.pathname.startsWith("/") &&
    !from.pathname.startsWith("//") &&
    !AUTH_PAGES.includes(from.pathname);
  if (!internal) return { to: "/vault", state: undefined };
  return { to: `${from.pathname}${from.search || ""}`, state: from.state };
}
