/* Turns what the email agent found into changes to the board. Pure functions, no network. */
import { firstLetter, normalizeUrl } from "./links.js";

const RANK = { saved: 0, applied: 1, interview: 2, offer: 3 };

const plain = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss");
const LEGAL = /\b(gmbh|ag|se|kg|kgaa|ug|ev|inc|llc|ltd|limited|corp|corporation|plc|bv|nv|sa|sas|srl|spa|co|company|group|gruppe|holding|deutschland|germany)\b/g;
export const companyKey = (s) => {
    const all = plain(s).replace(/&/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return all.replace(LEGAL, " ").replace(/\s+/g, " ").trim() || all;
};

const ROLE_NOISE = new Set(["m", "w", "f", "d", "x", "div", "in", "innen", "and", "und", "for", "fur", "the", "of", "a", "at", "im", "der", "die", "das", "als", "im", "bereich", "all", "genders"]);
const roleWords = (s) => new Set(plain(s).split(/[^\p{L}\p{N}+#]+/u).filter(w => w && !ROLE_NOISE.has(w)));
export function sameRole(a, b) {
    const [x, y] = [roleWords(a), roleWords(b)];
    if (!x.size || !y.size) return false;
    const shared = [...x].filter(w => y.has(w)).length;
    return shared / (x.size + y.size - shared) >= 0.5 || (shared >= 2 && shared === Math.min(x.size, y.size));
}

/* Which card is this email about? `unsure` = ask the user to check. */
export function matchCard(found, cards) {
    const key = companyKey(found.company);
    const sameCompany = cards.filter(c => companyKey(c.company) === key);
    if (sameCompany.length === 0) {
        // "Siemens" and "Siemens Healthineers" may or may not be the same employer.
        const near = cards.some(c => { const k = companyKey(c.company); return k.startsWith(key + " ") || key.startsWith(k + " "); });
        return { card: null, unsure: near };
    }
    if (!found.role) {
        const newest = [...sameCompany].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0];
        return { card: newest, unsure: sameCompany.length > 1 };
    }
    const exact = sameCompany.filter(c => plain(c.role).trim() === plain(found.role).trim());
    if (exact.length) return { card: exact[0], unsure: exact.length > 1 };
    const similar = sameCompany.filter(c => sameRole(c.role, found.role));
    if (similar.length) return { card: similar[0], unsure: similar.length > 1 };
    return { card: null, unsure: true }; // same employer, different job title
}

/* Several emails about one application (confirmation, interview, rejection) become one item to review. */
export function groupSuggestions(suggestions, cards) {
    const groups = [];
    const byDate = [...suggestions].sort((a, b) => new Date(a.received_at) - new Date(b.received_at));
    // Emails that name the role go first, so those that don't can join the right one.
    for (const s of [...byDate.filter(x => x.role), ...byDate.filter(x => !x.role)]) {
        const { card, unsure } = matchCard(s, cards);
        let group, joinedBlind = false;
        if (card) group = groups.find(g => g.cardId === card.id);
        else {
            const sameCompany = groups.filter(g => !g.cardId && companyKey(g.company) === companyKey(s.company));
            group = s.role ? sameCompany.find(g => sameRole(g.role, s.role) || plain(g.role) === plain(s.role)) : sameCompany.at(-1);
            joinedBlind = !s.role && sameCompany.length > 1;
        }
        if (!group) {
            group = { key: s.id, cardId: card?.id || null, company: s.company, role: s.role || "", unsure: false, emails: [] };
            groups.push(group);
        }
        group.emails.push(s);
        group.unsure ||= unsure || joinedBlind;
    }
    for (const g of groups) g.emails.sort((a, b) => new Date(a.received_at) - new Date(b.received_at));
    return groups.sort((a, b) => new Date(b.emails.at(-1).received_at) - new Date(a.emails.at(-1).received_at));
}

/* Old emails must not undo newer news: a card only moves forward, unless the email is newer. */
function movesTo(current, lastChange, email) {
    if (!email.status || email.status === current) return false;
    const newer = new Date(email.received_at) > new Date(lastChange || 0);
    if (email.status === "rejected") return current !== "offer" || newer;
    if (current === "rejected") return newer;
    return RANK[email.status] > (RANK[current] ?? 0);
}

const later = (a, b) => (new Date(a) > new Date(b || 0) ? new Date(a) : new Date(b)).toISOString();
const noteLine = (e) => `[Email ${e.received_at.slice(0, 10)}] ${e.note}`;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/* What accepting a group does: `payload` for the database, or null when the board is already up to date.
   `edits` holds anything the user changed by hand: { company, role, status }. */
export function planChange(group, card, edits = {}) {
    const emails = group.emails;
    const deadline = emails.map(e => e.deadline).filter(d => d && d >= today()).at(-1) || null;
    const link = emails.map(e => normalizeUrl(e.job_link)).filter(Boolean).at(-1) || null;
    const location = emails.map(e => e.location).filter(Boolean).at(-1) || null;
    const notes = emails.filter(e => e.note).map(noteLine);

    let status = card ? card.status : null;
    let history = card ? (card.status_history?.length ? card.status_history : [{ status: card.status, changed_at: card.created_at }]) : [];
    let lastChange = card ? history.at(-1).changed_at : null;
    const move = (to, at) => {
        status = to;
        lastChange = card ? later(at, lastChange) : new Date(at).toISOString();
        history = [...history, { status: to, changed_at: lastChange }];
    };
    for (const e of emails) if (status === null ? e.status : movesTo(status, lastChange, e)) move(e.status, e.received_at);
    if (status === null) move("applied", emails[0].received_at); // e.g. only a test invitation was found
    if (edits.status && edits.status !== status) move(edits.status, new Date());

    if (!card) {
        const company = (edits.company ?? group.company).trim() || group.company;
        return {
            from: null, to: status,
            payload: {
                company, role: (edits.role ?? group.role).trim() || "Unknown role",
                location, deadline, salary: null, notes: notes.join("\n") || null, status,
                attachments: [], job_links: link ? [link] : [], resume_url: null, job_link: link, tags: [],
                status_history: history, logo: firstLetter(company),
                created_at: new Date(emails[0].received_at).toISOString(),
            },
        };
    }

    const payload = {};
    if (status !== card.status) Object.assign(payload, { status, status_history: history });
    if (deadline && deadline !== card.deadline && (!card.deadline || card.deadline < today())) payload.deadline = deadline;
    if (location && !card.location) payload.location = location;
    if (link && !card.job_link && !card.job_links?.length) Object.assign(payload, { job_link: link, job_links: [link] });
    const fresh = notes.filter(n => !(card.notes || "").includes(n));
    if (fresh.length) payload.notes = [card.notes, ...fresh].filter(Boolean).join("\n");
    return { from: card.status, to: status, payload: Object.keys(payload).length ? payload : null };
}
