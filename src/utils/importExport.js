import { normalizeUrl } from "./links.js";

/* ─── CSV ─── */
export function detectDelimiter(text) {
    // Count candidates in the header line only, ignoring anything in quotes.
    const counts = { ",": 0, ";": 0, "\t": 0 };
    let inQuotes = false;
    for (const c of text) {
        if (c === '"') inQuotes = !inQuotes;
        else if (!inQuotes && (c === "\n" || c === "\r")) break;
        else if (!inQuotes && c in counts) counts[c]++;
    }
    return Object.keys(counts).reduce((best, d) => (counts[d] > counts[best] ? d : best), ",");
}

export function parseCSVText(raw) {
    const text = raw.replace(/^\uFEFF/, "");
    const delimiter = detectDelimiter(text);
    const rows = [];
    let row = [], field = "", inQuotes = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inQuotes) {
            if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false; }
            else field += c;
        } else if (c === '"') inQuotes = true;
        else if (c === delimiter) { row.push(field); field = ""; }
        else if (c === "\n" || c === "\r") {
            if (c === "\r" && text[i + 1] === "\n") i++;
            row.push(field); rows.push(row); row = []; field = "";
        } else field += c;
    }
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(v => v.trim() !== ""));
}

/* ─── DATES ─── */
const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:[ T,].*)?$/;

const toISODate = (y, m, d) => {
    const date = new Date(Date.UTC(y, m - 1, d));
    const real = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
    return real ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : "";
};

/* "05/08/2027" is 5 August or May 8. Look for a date in the same file that settles
   it (one part above 12); otherwise assume day/month, which is how the app shows dates. */
export function detectDateOrder(values) {
    let dmy = 0, mdy = 0, found = 0;
    values.forEach(v => {
        const m = typeof v === "string" && v.trim().match(NUMERIC_DATE);
        if (!m) return;
        found++;
        if (+m[1] > 12) dmy++;
        else if (+m[2] > 12) mdy++;
    });
    return { order: mdy > 0 && dmy === 0 ? "mdy" : "dmy", ambiguous: found > 0 && (dmy > 0) === (mdy > 0) };
}

/* Returns "YYYY-MM-DD", or "" when the value isn't a real date. */
export function normalizeImportDate(v, order = "dmy") {
    if (!v) return "";
    // Date objects from parsed Excel cells are built in UTC — read them back with UTC getters.
    if (v instanceof Date) return isNaN(v) ? "" : toISODate(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
    const s = String(v).trim();
    const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/);
    if (iso) return toISODate(+iso[1], +iso[2], +iso[3]);
    const num = s.match(NUMERIC_DATE);
    if (num) {
        const a = +num[1], b = +num[2], year = num[3].length === 2 ? 2000 + +num[3] : +num[3];
        const monthFirst = b > 12 || (order === "mdy" && a <= 12);
        return monthFirst ? toISODate(year, a, b) : toISODate(year, b, a);
    }
    // Written-out months, e.g. "15 Aug 2026". Parsed in local time, so read back with local getters.
    if (!/[a-z]{3}/i.test(s) || !/\d{4}/.test(s)) return "";
    const d = new Date(s);
    return isNaN(d) ? "" : toISODate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/* ─── STATUS ─── */
const STATUS_ALIASES = {
    saved: ["saved", "wishlist", "bookmarked", "to apply", "not applied", "interested"],
    applied: ["applied", "submitted", "application sent", "pending", "in review", "under review"],
    interview: ["interview", "interviews", "interviewing", "interviewed", "phone screen", "screening", "in progress"],
    offer: ["offer", "offers", "offered", "offer received", "accepted", "hired"],
    rejected: ["rejected", "rejection", "declined", "refused", "not selected", "no response", "closed"],
};

/* Returns a column id, or null when the text isn't recognised. */
export function normalizeImportStatus(v) {
    const s = cellStr(v).toLowerCase();
    if (!s) return "saved";
    return Object.keys(STATUS_ALIASES).find(id => STATUS_ALIASES[id].includes(s)) || null;
}

/* ─── ROWS ─── */
const IMPORT_FIELD_ALIASES = {
    company: ["company", "company name", "employer"],
    role: ["role", "position", "job title", "title"],
    location: ["location", "city"],
    status: ["status"],
    deadline: ["deadline", "application deadline", "due date"],
    salary: ["salary", "salary / stipend", "salary/stipend", "stipend"],
    job_link: ["job link", "link", "url", "job url"],
    job_links: ["job links", "links"],
    tags: ["tags", "labels"],
    attachments: ["attachments", "documents"],
    notes: ["notes", "note", "comments"],
    resume: ["resume", "resume link", "resume url", "cv"],
    date_applied: ["date applied", "applied date", "date added", "added"],
};

const cellStr = (v) => (v === undefined || v === null ? "" : String(v).trim());
const jobKey = (company, role) => `${company.trim().toLowerCase()}|${role.trim().toLowerCase()}`;

export function resolveImportColumns(headerRow) {
    const norm = headerRow.map(h => String(h ?? "").trim().toLowerCase());
    const find = (aliases) => { const idx = norm.findIndex(h => aliases.includes(h)); return idx === -1 ? null : idx; };
    return Object.fromEntries(Object.entries(IMPORT_FIELD_ALIASES).map(([field, aliases]) => [field, find(aliases)]));
}

/* "Resume: https://…; Cover Letter: https://…" → [{ label, url }] */
const parseAttachments = (text) =>
    [...text.matchAll(/([^:;]+):\s*(https?:\/\/[^\s;]+)/g)].map(m => ({ label: m[1].trim(), url: m[2] }));

/* Turns a parsed sheet into preview rows. Nothing is changed silently: anything that
   can't be read is listed in the row's _warnings. Returns null without Company/Role columns. */
export function buildImportRows({ headerRow, dataRows, cards, dateOrder }) {
    const cols = resolveImportColumns(headerRow);
    if (cols.company === null || cols.role === null) return null;
    const raw = (row, field) => (cols[field] === null ? "" : row[cols[field]]);

    const detected = detectDateOrder(dataRows.flatMap(r => [raw(r, "deadline"), raw(r, "date_applied")]));
    const order = dateOrder || detected.order;
    const existingKeys = new Set(cards.map(c => jobKey(c.company, c.role)));
    const seenInFile = new Set();

    const rows = dataRows.map((row, i) => {
        const text = (field) => cellStr(raw(row, field));
        const company = text("company"), role = text("role");
        if (!company || !role) return null;

        const warnings = [];
        const date = (field, label) => {
            const value = normalizeImportDate(raw(row, field), order);
            if (!value && text(field)) warnings.push(`${label} "${text(field)}" isn't a date I can read — left empty`);
            return value;
        };
        const link = (value) => {
            const url = normalizeUrl(value);
            if (!url && value) warnings.push(`Link "${value}" isn't a web address — left out`);
            return url;
        };

        const status = normalizeImportStatus(raw(row, "status"));
        if (!status) warnings.push(`Status "${text("status")}" isn't one of the columns — set to Saved`);

        const links = [text("job_link"), ...text("job_links").split(/;\s*(?=\S+\.)/)].filter(Boolean).map(link).filter(Boolean);
        const attachments = parseAttachments(text("attachments"));
        const resume = text("resume").includes("://") ? link(text("resume")) : null;
        if (resume && !attachments.some(a => a.url === resume)) attachments.unshift({ label: "Resume", url: resume });

        const key = jobKey(company, role);
        const dup = existingKeys.has(key) ? "Already exists" : seenInFile.has(key) ? "Repeated in file" : null;
        seenInFile.add(key);

        return {
            _rowId: i, _dup: dup, _include: !dup, _warnings: warnings,
            company, role,
            location: text("location"),
            status: status || "saved",
            deadline: date("deadline", "Deadline"),
            salary: text("salary"),
            job_links: [...new Set(links)],
            tags: [...new Set(text("tags").split(";").map(t => t.trim()).filter(Boolean))],
            attachments,
            notes: text("notes"),
            dateApplied: date("date_applied", "Date applied"),
        };
    }).filter(Boolean);

    return { rows, skipped: dataRows.length - rows.length, dateOrder: order, ambiguousDates: detected.ambiguous };
}

/* ─── EXPORT ─── */
export function cardsToCSV(cards) {
    const headers = ["Company", "Role", "Location", "Status", "Deadline", "Salary", "Job Link", "Job Links", "Tags", "Attachments", "Notes", "Date Added"];
    const localDate = (iso) => {
        const d = new Date(iso);
        return toISODate(d.getFullYear(), d.getMonth() + 1, d.getDate());
    };
    const rows = cards.map(c => {
        const links = c.job_links?.length > 0 ? c.job_links : c.job_link ? [c.job_link] : [];
        const atts = c.attachments?.length > 0 ? c.attachments : c.resume_url ? [{ label: "Resume", url: c.resume_url }] : [];
        return [
            c.company, c.role, c.location, c.status, c.deadline, c.salary,
            links[0], links.join("; "),
            (c.tags || []).join("; "),
            atts.map(a => `${a.label}: ${a.url}`).join("; "),
            c.notes,
            c.created_at ? localDate(c.created_at) : "",
        ];
    });
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    return [headers, ...rows].map(r => r.map(esc).join(",")).join("\n");
}
