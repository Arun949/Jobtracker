import { normalizeUrl } from "../../utils/links.js";

export const PRESET_TAGS = [
    { label: "Remote",    color: "#1f9d7a" },
    { label: "Hybrid",    color: "#3b7ddd" },
    { label: "On-site",   color: "#8b6fd0" },
    { label: "Dream Job", color: "#d19212" },
    { label: "Urgent",    color: "#d1435b" },
    { label: "Referral",  color: "#1b93ad" },
    { label: "Startup",   color: "#c0598f" },
    { label: "Part-time", color: "#7d9a2b" },
];
export const tagColor = (label) => PRESET_TAGS.find(p => p.label === label)?.color ?? "#7b8494";

/* "26 Dec 2026"; with `short`, this year's dates leave the year out */
export function formatDate(value, short = false) {
    if (!value) return "—";
    const d = new Date(value.length === 10 ? value + "T12:00:00" : value);
    const year = short && d.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year });
}
export function daysLeft(deadline) {
    if (!deadline) return null;
    const now = new Date(); now.setHours(0, 0, 0, 0);
    return Math.ceil((new Date(deadline + "T00:00:00") - now) / 86400000);
}

/* Older cards keep one document and one link in their own fields */
export const attachmentsOf = (card) =>
    card.attachments?.length > 0 ? card.attachments : card.resume_url ? [{ label: "Resume", url: card.resume_url }] : [];
/* What to call an application: the job first, or the company when the job isn't known */
export function namesOf({ role, company }) {
    return !role || /^unknown role$/i.test(role.trim()) ? { title: company, sub: "Role not set" } : { title: role, sub: company };
}
export const linksOf = (card) => card.job_links?.length > 0 ? card.job_links : card.job_link ? [card.job_link] : [];
export const safeLinksOf = (card) => linksOf(card).map(normalizeUrl).filter(Boolean);
