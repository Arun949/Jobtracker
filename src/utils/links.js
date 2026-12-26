/* Turn what a user typed into a safe http(s) link, or null if it isn't one.
   "linkedin.com/jobs/1" → "https://linkedin.com/jobs/1"
   Anything with another scheme (javascript:, data:, file:…) is refused. */
export function normalizeUrl(value) {
    const s = String(value ?? "").trim();
    if (!s || /\s/.test(s)) return null;
    const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/:]+\.[^/:]+:\d+/.test(s); // "site.com:8080" has a port, not a scheme
    if (hasScheme && !/^https?:\/\//i.test(s)) return null;
    try {
        const url = new URL(hasScheme ? s : `https://${s.replace(/^\/+/, "")}`);
        return url.hostname.includes(".") || url.hostname === "localhost" ? url.href : null;
    } catch {
        return null;
    }
}

/* First visible character of a company name — safe for leading spaces and emoji. */
export const firstLetter = (name) => ([...String(name ?? "").trim()][0] || "?").toUpperCase();
