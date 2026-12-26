import { normalizeUrl } from "./links.js";

/* Company logos: a company name is looked up once to find its website, and the
   website's icon is shown. When we aren't sure of the match there is no logo. */

const SEARCH = "https://autocomplete.clearbit.com/v1/companies/suggest?query=";
const STORE = "jt-logos";
const RETRY_AFTER = 7 * 86400000; // look again after a week when nothing was found
const LEGAL = ["gmbh", "ag", "se", "kg", "kgaa", "co", "ug", "ev", "inc", "ltd", "llc", "plc", "corp", "corporation", "company"];
const EXTRA = [...LEGAL, "group", "gruppe", "holding", "deutschland", "germany", "international"];
const LETTERS = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/* "Müller Holding GmbH & Co. KG" → ["mueller"] */
function words(name, endings = EXTRA) {
    const list = String(name ?? "").toLowerCase().replace(/[äöüß]/g, l => LETTERS[l]).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .split(/[^a-z0-9]+/).filter(Boolean);
    while (list.length > 1 && endings.includes(list.at(-1))) list.pop();
    return list;
}
export const companyKey = (name) => words(name).join("");

/* "careers.siemens-energy.co.uk" → "siemensenergy" */
function siteName(host) {
    const parts = host.toLowerCase().split(".");
    const ending = parts.length > 2 && parts.at(-1).length === 2 && ["co", "com", "org", "net", "ac"].includes(parts.at(-2)) ? 2 : 1;
    return (parts.at(-ending - 1) || "").replace(/-/g, "");
}

/* The company's own website, if one of the job links is on it */
export function domainFromLinks(name, links) {
    const key = companyKey(name);
    if (key.length < 3) return null;
    for (const link of links) {
        const url = normalizeUrl(link);
        if (!url) continue;
        const host = new URL(url).hostname, site = siteName(host);
        if (site.length >= 3 && (site.startsWith(key) || key.startsWith(site))) return host.split(".").slice(-(host.match(/\.(co|com|org|net|ac)\.[a-z]{2}$/) ? 3 : 2)).join(".");
    }
    return null;
}

/* Websites that could be this company's, best first. Both the name and the website have to fit,
   or the name exactly; otherwise it is left out. */
export function matchDomains(name, results) {
    const key = companyKey(name), full = words(name, LEGAL).join("");
    if (key.length < 2) return [];
    const score = ({ name: found, domain }) => {
        const other = companyKey(found), site = siteName(domain), sameSite = site === key || site === full;
        if (!(other === key || (sameSite && other.startsWith(key)))) return 0;
        return (sameSite ? 10 : 0) + (other === key ? 4 : 0) + (domain.endsWith(".com") ? 2 : domain.endsWith(".de") ? 1 : 0);
    };
    return results.filter(r => r?.domain).map(r => [score(r), r.domain]).filter(([s]) => s > 0)
        .sort((a, b) => b[0] - a[0]).slice(0, 4).map(([, domain]) => domain);
}

const read = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
const pending = new Map();

/* What we already know: a list of websites to try, or undefined when not looked up yet */
export function knownDomains(name) {
    const hit = read()[companyKey(name)];
    return Array.isArray(hit?.d) && (hit.d.length > 0 || Date.now() - hit.t < RETRY_AFTER) ? hit.d : undefined;
}

async function search(text) {
    // "no-store": answers are tied to the website that asked, so a browser's stored copy from another one gets blocked.
    // We remember the result ourselves.
    const res = await fetch(SEARCH + encodeURIComponent(text), { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
    if (!res.ok) throw new Error(`Logo search answered ${res.status}`);
    return res.json();
}

export function findDomains(name) {
    const key = companyKey(name);
    if (!key) return Promise.resolve([]);
    if (!pending.has(key)) {
        const lookUp = async () => {
            const long = words(name, LEGAL).join(" "), short = words(name).join(" ");
            let d = matchDomains(name, await search(long));
            if (d.length === 0 && short !== long) d = matchDomains(name, await search(short));
            try { localStorage.setItem(STORE, JSON.stringify({ ...read(), [key]: { d, t: Date.now() } })); } catch { /* storage full or blocked */ }
            return d;
        };
        // Offline or blocked: the letter stays, and we try again next time
        pending.set(key, lookUp().catch(() => { pending.delete(key); return []; }));
    }
    return pending.get(key);
}

/* Called on sign-out, so company names don't stay on a shared computer */
export function forgetLogos() { pending.clear(); try { localStorage.removeItem(STORE); } catch { /* blocked */ } }

export const logoUrl = (domain) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
