/* Decides which resume or cover letter belongs to which application, from the file names.
   Works with names like "Name_Resume_SAP_Junior_ML_Engineer.pdf". Pure functions, no network. */
import { attachmentsOf } from "../pages/board/helpers.js";
import { companyKey, sameRole } from "./emailAgent.js";

export const KINDS = ["Resume", "Cover Letter"];
const DAY = 24 * 60 * 60 * 1000;
const BEFORE = 30 * DAY, AFTER = 3 * DAY; // a file is made shortly before (or just after) applying
const GUESS_BEFORE = 2 * DAY, GUESS_AFTER = DAY; // stricter when the company name gives no help
const MAX_GUESSES = 3;

/* Letters that don't lose their accent on their own, so that "Samsøe" finds "Samsoe" */
const LETTERS = { ø: "o", æ: "ae", œ: "oe", ł: "l", đ: "d" };
const spell = (s) => String(s ?? "").replace(/[øæœłđ]/gi, c => LETTERS[c.toLowerCase()]);
const keyOf = (company) => companyKey(spell(company)).replace(/ /g, "");

const COVER = new Set(["cover", "letter", "coverletter", "lettre", "motivation", "anschreiben", "motivationsschreiben"]);
const RESUME = new Set(["resume", "cv", "lebenslauf"]);
const LANGUAGE = new Set(["fr", "en", "de", "eng", "french", "english", "german"]);
const LONG = { ml: "machine learning", ai: "artificial intelligence", ia: "artificial intelligence", jr: "junior", sr: "senior" };
const inFull = (role) => spell(role).replace(/[\p{L}\p{N}]+/gu, w => LONG[w.toLowerCase()] ?? w);

/* What a file name says: its kind (if stated) and the words after "Resume" or "Cover Letter" */
export function readName(name) {
    const words = spell(name).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
        .replace(/\.[a-z]+$/, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const last = words.findLastIndex(w => COVER.has(w) || RESUME.has(w));
    const kind = words.some(w => COVER.has(w)) ? "Cover Letter" : words.some(w => RESUME.has(w)) ? "Resume" : null;
    const after = words.slice(last + 1).filter(w => !LANGUAGE.has(w));
    return last >= 0 && after.length ? { kind, words: after, anywhere: false } : { kind, words, anywhere: true };
}

/* The words left once the company is taken out, or null when the file isn't for this company */
function withoutCompany({ words, anywhere }, key) {
    if (!key) return null;
    for (let start = 0; start < (anywhere ? words.length : 1); start++) {
        let joined = "";
        for (let end = start; end < words.length && joined.length < key.length; end++) {
            joined += words[end];
            if (joined === key) return words.slice(end + 1).join(" ");
        }
    }
    return null;
}

const appliedAt = (card) => new Date(card.status_history?.find(h => h.status === "applied")?.changed_at || card.created_at).getTime();
const isRecent = (file, card) => file.modified >= appliedAt(card) - BEFORE && file.modified <= appliedAt(card) + AFTER;
const isRole = (rest, card) => sameRole(inFull(rest), inFull(card.role));

/* What to remember, so a document the user removed or turned down isn't offered again */
export const memoryKey = (card, kind, file) => `${card.id}|${kind}|${file.name}`;

/* A file saved to any job isn't suggested for another one */
export const savedKey = (kind, file) => `saved|${kind}|${file.name}`;

/* Files that name a company not on the board, but were made for a similar job at about the same time.
   People apply to "Nord Security" with a resume called "Saily". */
function guessFor(card, kind, strays, remembered) {
    const applied = appliedAt(card);
    const near = strays.filter(({ file }) => file.modified >= applied - GUESS_BEFORE && file.modified <= applied + GUESS_AFTER);
    const about = new Set(readName(`${card.company} ${inFull(card.role)}`).words);
    const fits = ({ words }) => {
        const full = readName(inFull(words.join(" "))).words;
        const shared = full.filter(w => about.has(w)).length;
        return shared === full.length || (shared >= 2 && isRole(words.join(" "), card)); // "Engineer" alone says little
    };
    const resumes = near.filter(f => f.kind === "Resume" && fits(f));
    // A cover letter often names only the company, so it may also follow a resume that fits.
    const follows = ({ words }) => resumes.some(r => words.every((w, i) => r.words[i] === w));
    return near
        .filter(f => f.kind === kind && !remembered.has(savedKey(kind, f.file)) && (fits(f) || (kind === "Cover Letter" && follows(f))))
        .sort((a, b) => Math.abs(a.file.modified - applied) - Math.abs(b.file.modified - applied))
        .slice(0, MAX_GUESSES).map(f => f.file);
}

/* files: [{ name, modified, kind }], where kind is that of the folder it is in.
   Returns `save` (certain) and `ask` (the user has to choose; `guess` = the company name didn't match). */
export function matchDocuments(cards, files, remembered = new Set()) {
    const keys = [...new Set(cards.map(c => keyOf(c.company)))].sort((a, b) => b.length - a.length);
    const strays = []; // files for a company that isn't on the board
    const read = files.map(file => {
        const name = readName(file.name);
        // The longest name wins: a file for "Airbus Helicopters" isn't for "Airbus".
        const key = keys.find(k => withoutCompany(name, k) !== null);
        const kind = name.kind || file.kind;
        if (key) return { file, kind, key, rest: withoutCompany(name, key) };
        if (!name.anywhere) strays.push({ file, kind, words: name.words });
        return null;
    }).filter(Boolean);

    const save = [], ask = [];
    for (const card of cards) {
        if (card.status === "saved") continue; // not applied yet
        const others = cards.filter(c => c !== card && c.status !== "saved" && keyOf(c.company) === keyOf(card.company));
        for (const kind of KINDS) {
            if (attachmentsOf(card).some(a => a.label === kind)) continue;
            const options = read
                .filter(f => f.kind === kind && f.key === keyOf(card.company))
                .map(f => ({ ...f, role: isRole(f.rest, card), recent: isRecent(f.file, card) }))
                .filter(f => f.role || (f.recent && !others.some(c => isRole(f.rest, c))))
                .sort((a, b) => b.file.modified - a.file.modified);
            // Remembered: already saved once, or turned down
            if (options.some(f => remembered.has(memoryKey(card, kind, f.file)))) continue;
            if (!options.length) {
                const guesses = guessFor(card, kind, strays, remembered);
                // Turned down once is enough: don't keep asking about this job.
                if (guesses.length && !files.some(f => remembered.has(memoryKey(card, kind, f)))) ask.push({ card, kind, files: guesses, guess: true });
                continue;
            }

            const named = options.filter(f => f.role && f.recent);
            const [best] = named.length ? named : options;
            const contested = others.some(c => named.length ? isRole(best.rest, c) : isRecent(best.file, c));
            const sure = best.recent && !contested && (named.length > 0 || options.length === 1);
            if (sure) save.push({ card, kind, file: best.file });
            else ask.push({ card, kind, files: options.map(f => f.file) });
        }
    }
    return { save, ask };
}
