import { Banknote, Clock, ExternalLink, FileText, MapPin, Pencil, StickyNote, Trash2 } from "lucide-react";
import { openAttachment } from "../../utils/attachments";
import { CompanyLogo } from "../../ui/parts";
import { attachmentsOf, daysLeft, formatDate, namesOf, safeLinksOf, tagColor } from "./helpers";

export const Tag = ({ label, children }) => <span className="tag"><span className="dot" style={{ "--c": tagColor(label) }} /><span className="truncate">{label}</span>{children}</span>;

export function AttachmentTag({ att, onError }) {
    return (
        <button type="button" className="tag" onClick={async e => { e.stopPropagation(); const err = await openAttachment(att.url); if (err) onError(err); }}>
            <FileText size={13} />{att.label}
        </button>
    );
}

export function Deadline({ deadline }) {
    const days = daysLeft(deadline);
    const text = days < 0 ? "Deadline passed" : days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : days <= 7 ? `${days} days left` : `Due ${formatDate(deadline, true)}`;
    const kind = days < 0 ? "" : days <= 1 ? " bad" : days <= 7 ? " warn" : "";
    return <span className={`tag${kind}`} title={`Deadline ${formatDate(deadline)}`}><Clock size={13} />{text}</span>;
}

/* One application on the board */
export default function Card({ card, onEdit, onDelete, onDragStart, onDragEnd, dragging, selectMode, selected, onToggleSelect, onView, onError }) {
    const attachments = attachmentsOf(card);
    const links = safeLinksOf(card);
    const { title, sub } = namesOf(card);
    const open = () => (selectMode ? onToggleSelect(card.id) : onView(card));

    return (
        <article className={`job${dragging ? " dragging" : ""}${selected ? " selected" : ""}`}
            draggable={!selectMode} onDragStart={() => onDragStart(card.id)} onDragEnd={onDragEnd} onClick={open}>
            <div className="job-top">
                {selectMode
                    ? <input type="checkbox" checked={!!selected} aria-label={`Select ${card.company}`} onChange={() => onToggleSelect(card.id)} onClick={e => e.stopPropagation()} style={{ marginTop: 8 }} />
                    : null}
                <CompanyLogo name={card.company} links={links} size={36} />
                <div className="job-title">
                    <div className="job-open" role="button" tabIndex={0} title={title}
                        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}>{title}</div>
                    <div className="job-role truncate" title={sub}>{sub}</div>
                </div>
                {!selectMode && (
                    <div className="job-actions">
                        <button type="button" className="icon-btn sm" title="Edit" aria-label={`Edit ${card.company}`} onClick={e => { e.stopPropagation(); onEdit(card); }}><Pencil size={14} /></button>
                        <button type="button" className="icon-btn sm del" title="Delete" aria-label={`Delete ${card.company}`} onClick={e => { e.stopPropagation(); onDelete(card); }}><Trash2 size={14} /></button>
                    </div>
                )}
            </div>

            {(card.location || card.salary) && (
                <div className="job-meta">
                    {card.location && <span><MapPin size={13} /><span className="truncate">{card.location}</span></span>}
                    {card.salary && <span><Banknote size={13} /><span className="truncate">{card.salary}</span></span>}
                </div>
            )}

            {(card.deadline || card.tags?.length > 0) && (
                <div className="job-tags">
                    {card.deadline && <Deadline deadline={card.deadline} />}
                    {card.tags?.map((tag, i) => <Tag key={i} label={tag} />)}
                </div>
            )}

            {(card.created_at || card.notes || attachments.length > 0 || links.length > 0) && (
                <div className="job-foot">
                    <span>{card.created_at && `Added ${formatDate(card.created_at, true)}`}</span>
                    <span className="job-extras">
                        {card.notes && <span title={card.notes}><StickyNote size={14} aria-label="Has notes" /></span>}
                        {attachments.map((att, i) => (
                            <button key={i} type="button" title={`Open ${att.label}`} aria-label={`Open ${att.label}`} onClick={async e => { e.stopPropagation(); const err = await openAttachment(att.url); if (err) onError(err); }}><FileText size={14} /></button>
                        ))}
                        {links.map((link, i) => (
                            <a key={i} href={link} target="_blank" rel="noopener noreferrer" title="Open job link" aria-label={`Open job link${links.length > 1 ? ` ${i + 1}` : ""}`} onClick={e => e.stopPropagation()}><ExternalLink size={14} /></a>
                        ))}
                    </span>
                </div>
            )}
        </article>
    );
}
