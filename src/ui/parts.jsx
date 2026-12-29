import { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { CircleAlert, CircleCheck, Eye, EyeOff, X } from "lucide-react";
import { firstLetter } from "../utils/links";
import { domainFromLinks, findDomains, knownDomains, logoUrl } from "../utils/logos";

/* ── Statuses: the one place that names and colours them ── */
export const COLUMNS = [
    { id: "saved", label: "Saved" },
    { id: "applied", label: "Applied" },
    { id: "interview", label: "Interview" },
    { id: "offer", label: "Offer" },
    { id: "rejected", label: "Rejected" },
];
export const statusLabel = (id) => COLUMNS.find(c => c.id === id)?.label || id;

export const Dot = ({ status, ...rest }) => <span className="dot" style={{ "--c": `var(--${status})` }} {...rest} />;
export const Status = ({ status }) => <span className="status"><Dot status={status} />{statusLabel(status)}</span>;

const AVATAR_COLORS = ["#3f63c9", "#1f7a8c", "#9a5a1f", "#2f7d53", "#a8405c", "#6d4bb0", "#475a6e", "#7a6a1c"];
export function Avatar({ name, size = 32 }) {
    const color = AVATAR_COLORS[(String(name || "").trim().charCodeAt(0) || 0) % AVATAR_COLORS.length];
    return <span className="avatar" aria-hidden="true" style={{ "--c": color, width: size, height: size, fontSize: Math.round(size * 0.44) }}>{firstLetter(name)}</span>;
}

/* A company's logo, or its first letter until (or unless) a logo is found */
export function CompanyLogo({ name, links = [], size }) {
    // A job link on the company's own site is the surest; after that, a search by name
    const own = domainFromLinks(name, links);
    const [found, setFound] = useState(() => knownDomains(name));
    const [at, setAt] = useState(0); // which website we're trying
    useEffect(() => { setFound(knownDomains(name)); setAt(0); }, [name, own]);
    const mustSearch = !found && (!own || at > 0);
    useEffect(() => {
        if (!mustSearch) return;
        let current = true;
        findDomains(name).then(d => { if (current) setFound(d); });
        return () => { current = false; };
    }, [name, mustSearch]);
    const site = [...new Set([own, ...(found || [])])].filter(Boolean)[at];
    if (!site) return <Avatar name={name} size={size} />;
    const next = () => setAt(n => n + 1);
    return (
        <span className="logo" style={{ width: size, height: size }}>
            {/* Google answers with a tiny globe when a website has no icon */}
            <img key={site} src={logoUrl(site)} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer"
                onLoad={e => { if (e.currentTarget.naturalWidth <= 16) next(); }} onError={next} />
        </span>
    );
}

/* A hidden text box with an eye button to check what was typed. `label` names the box for screen readers. */
export function SecretInput({ label, ...rest }) {
    const [shown, setShown] = useState(false);
    const Icon = shown ? EyeOff : Eye;
    const action = `${shown ? "Hide" : "Show"} ${label}`;
    return (
        <span className="secret">
            <input {...rest} className="input" type={shown ? "text" : "password"} aria-label={label} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <button type="button" className="icon-btn" aria-label={action} title={action} onClick={() => setShown(s => !s)}><Icon size={17} /></button>
        </span>
    );
}

export const BrandMark = ({ size = 26 }) => (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#25565f" />
        <g fill="#fff"><rect x="7" y="8" width="5" height="16" rx="1.5" /><rect x="13.5" y="8" width="5" height="11" rx="1.5" fill="#7fd0e8" /><rect x="20" y="8" width="5" height="6.5" rx="1.5" /></g>
    </svg>
);

/* ── Dialog: a window in the middle ──
   Escape is handled by the page, so only the top-most window closes. */
export function Dialog({ label, onClose, top, narrow, children }) {
    const box = useRef(null);
    useEffect(() => {
        const before = document.activeElement;
        if (!box.current.contains(before)) box.current.focus();
        return () => before?.focus?.();
    }, []);
    const keepTabInside = (e) => {
        if (e.key !== "Tab") return;
        const items = [...box.current.querySelectorAll("a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea")].filter(el => el.offsetParent);
        if (items.length === 0) return;
        const [first, last] = [items[0], items.at(-1)];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    return ReactDOM.createPortal(
        <div className={`scrim${top ? " top" : ""}`} onMouseDown={e => e.target === e.currentTarget && onClose?.()}>
            <div ref={box} className={`dialog${narrow ? " narrow" : ""}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onKeyDown={keepTabInside}>
                {children}
            </div>
        </div>,
        document.body
    );
}

export function DialogHead({ title, sub, icon, onClose }) {
    return (
        <div className="dialog-head">
            {icon}
            <div className="grow"><h2 className="break">{title}</h2>{sub && <p className="muted small break">{sub}</p>}</div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
    );
}

export function Confirm({ title, children, action, danger, cancel = "Cancel", onConfirm, onCancel, busy }) {
    return (
        <Dialog label={title} onClose={onCancel} top narrow>
            <div className="confirm">
                <h2>{title}</h2>
                <p className="muted break">{children}</p>
                <div className="row">
                    <button type="button" className="btn" onClick={onCancel}>{cancel}</button>
                    <button type="button" className={`btn ${danger ? "danger" : "primary"}`} onClick={onConfirm} disabled={busy}>{action}</button>
                </div>
            </div>
        </Dialog>
    );
}

/* ── Drop-down menu ── */
export function Menu({ button, label, className = "btn", items, header }) {
    const [open, setOpen] = useState(false);
    const root = useRef(null);
    useEffect(() => {
        if (!open) return;
        const away = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
        document.addEventListener("mousedown", away);
        return () => document.removeEventListener("mousedown", away);
    }, [open]);
    const onKeyDown = (e) => {
        if (!open) return;
        if (e.key === "Escape") { e.stopPropagation(); setOpen(false); root.current.querySelector("button").focus(); }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const all = [...root.current.querySelectorAll(".menu-item")];
            const at = all.indexOf(document.activeElement);
            all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length].focus();
        }
    };
    return (
        <div className="menu" ref={root} onKeyDown={onKeyDown}>
            <button type="button" className={className} aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen(o => !o)}>{button}</button>
            {open && (
                <div className="menu-list" role="menu">
                    {header}
                    {items.map(({ icon: Icon, text, onClick }) => (
                        <button key={text} type="button" role="menuitem" className="menu-item" onClick={() => { setOpen(false); onClick(); }}><Icon size={16} />{text}</button>
                    ))}
                </div>
            )}
        </div>
    );
}

export function Toast({ message, kind, onDone, actionLabel, onAction }) {
    // Keep the latest callback in a ref so re-renders don't restart the timer.
    const done = useRef(onDone);
    done.current = onDone;
    useEffect(() => { const t = setTimeout(() => done.current(), actionLabel ? 6000 : 4000); return () => clearTimeout(t); }, [actionLabel]);
    const Icon = kind === "error" ? CircleAlert : CircleCheck;
    return (
        <div className={`toast ${kind}`} role={kind === "error" ? "alert" : "status"}>
            <Icon size={18} />
            <span className="grow break">{message}</span>
            {actionLabel && <button type="button" onClick={() => { onAction(); onDone(); }}>{actionLabel}</button>}
        </div>
    );
}
