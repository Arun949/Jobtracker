/* Everything that talks to Google, plus turning a raw Gmail message into plain text. */

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";
const MAX_IDS = 2000;
const MAX_TEXT = 8000;

export class GoogleError extends Error {
    constructor(status, reason) {
        super(`Google answered ${status} ${reason || ""}`.trim());
        this.status = status;
        this.reason = reason;
    }
}

/* Only emails that look like recruitment are ever opened. English, German and French wording,
   plus the senders used by common hiring systems. Job-alert newsletters are left out. */
const LEAVE_OUT = [
    "-in:sent -in:drafts -in:chats",
    "-from:(jobalerts-noreply@linkedin.com OR jobs-listings@linkedin.com OR alert@indeed.com OR jobalert.indeed.com OR noreply@glassdoor.com)",
].join(" ");
export const SEARCH = [
    LEAVE_OUT,
    "{" + [
        'subject:(application OR applying OR applied OR interview OR assessment OR "coding challenge" OR candidate OR candidacy OR recruiting OR recruitment OR "job offer")',
        "subject:(bewerbung OR vorstellungsgespräch OR bewerbungsgespräch OR absage OR stellenangebot OR werkstudent OR praktikum)",
        "subject:(candidature OR candidatures OR postulé OR recrutement OR entretien OR embauche OR alternance)",
        '"thank you for applying"', '"thank you for your application"', '"your application for"', '"your application to"',
        '"ihre bewerbung"', '"deine bewerbung"',
        '"votre candidature"', '"ta candidature"',
        // Polite rejections often never say "application"
        '"thank you for your interest in"', '"not the right fit"', '"best in your search"', '"other candidates"', '"not to move forward"',
        '"für ihr interesse"', '"für dein interesse"', '"anderen bewerber"',
        '"suite favorable"', '"retenu votre profil"', '"retenir votre profil"',
        "from:(recrutement OR recruitment OR recruiting)",
        "from:(greenhouse.io OR greenhouse-mail.io OR lever.co OR ashbyhq.com OR myworkday.com OR smartrecruiters.com OR personio.de OR personio.com OR workable.com OR workablemail.com OR recruitee.com OR teamtailor-mail.com OR successfactors.com OR icims.com OR softgarden.io OR inbound.ycombinator.com OR workatastartup.com OR bamboohr.com OR breezy.hr OR jobvite.com OR join.com OR welcomekit.co OR taleez.com OR flatchr.io)",
    ].join(" ") + "}",
].join(" ");

/* Searches for emails that name a company the person applied to, whatever the email says.
   Adverts and social updates are left out, and long lists are split so no search gets too long. */
export function companySearches(companies) {
    const names = [...new Set(companies.map(c => String(c || "").replace(/["{}()\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60)))].filter(n => n.length > 2).slice(0, 100);
    const searches = [];
    for (let i = 0; i < names.length; i += 20) {
        searches.push(`${LEAVE_OUT} -category:promotions -category:social {${names.slice(i, i + 20).map(n => `subject:"${n}" from:"${n}"`).join(" ")}}`);
    }
    return searches;
}

export function authUrl({ clientId, redirectUri, state }) {
    const q = new URLSearchParams({
        client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: GMAIL_SCOPE,
        access_type: "offline", prompt: "consent", state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenRequest(fetch, fields) {
    const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams(fields) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new GoogleError(res.status, body.error);
    return body;
}

export const exchangeCode = (fetch, { clientId, clientSecret, redirectUri, code }) =>
    tokenRequest(fetch, { client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code, grant_type: "authorization_code" });

export const refreshAccess = (fetch, { clientId, clientSecret, refreshToken }) =>
    tokenRequest(fetch, { client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" });

export const revoke = (fetch, token) =>
    fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token }) });

async function gmailGet(fetch, token, path) {
    const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new GoogleError(res.status, body.error?.errors?.[0]?.reason || body.error?.status);
    }
    return res.json();
}

export const getAddress = async (fetch, token) => (await gmailGet(fetch, token, "/profile")).emailAddress;

/* Ids of matching emails: recruitment emails first, then others from companies they applied to. Newest first in each. */
export async function findEmails(fetch, token, since, companies = []) {
    const window = since ? `after:${Math.floor(since.getTime() / 1000)}` : "newer_than:90d";
    const found = await Promise.all([SEARCH, ...companySearches(companies)].map(search => findIds(fetch, token, `${search} ${window}`)));
    return [...new Set(found.flat())];
}

async function findIds(fetch, token, search) {
    const ids = [];
    let pageToken = "";
    do {
        const q = new URLSearchParams({ q: search, maxResults: "500" });
        if (pageToken) q.set("pageToken", pageToken);
        const page = await gmailGet(fetch, token, `/messages?${q}`);
        ids.push(...(page.messages || []).map(m => m.id));
        pageToken = page.nextPageToken;
    } while (pageToken && ids.length < MAX_IDS);
    return ids;
}

export async function getEmail(fetch, token, id) {
    return parseMessage(await gmailGet(fetch, token, `/messages/${encodeURIComponent(id)}?format=full`));
}

const header = (part, name) => part.headers?.find(h => h.name.toLowerCase() === name)?.value || "";

function decodePart(part) {
    const bin = atob(part.body.data.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    const charset = /charset="?([\w-]+)/i.exec(header(part, "content-type"))?.[1] || "utf-8";
    try { return new TextDecoder(charset).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", hellip: "…" };
const codePoint = (n) => { try { return String.fromCodePoint(n); } catch { return ""; } };
const decodeEntities = (s) => s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => codePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name] ?? m);

export const htmlToText = (html) => decodeEntities(html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<a\b[^>]*?href=["']?(https?:[^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi, (_, url, label) => url.length <= 200 ? `${label} (${url}) ` : label)
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " "));

export function parseMessage(msg) {
    const found = { "text/plain": [], "text/html": [] };
    const walk = (part) => {
        if (!part.filename && part.body?.data && found[part.mimeType]) found[part.mimeType].push(decodePart(part));
        part.parts?.forEach(walk);
    };
    walk(msg.payload || {});

    const plain = found["text/plain"].join("\n");
    const raw = plain.trim().length > 60 || !found["text/html"].length ? plain : htmlToText(found["text/html"].join("\n"));
    const text = raw.replace(/\r/g, "").replace(/[\u200b-\u200d\u2060\ufeff\u00ad\u034f]/g, "").replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return {
        id: msg.id,
        subject: header(msg.payload || {}, "subject"),
        from: header(msg.payload || {}, "from"),
        receivedAt: new Date(Number(msg.internalDate)).toISOString(),
        text: text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) + "\n[The rest of this long email was left out]" : text,
    };
}
