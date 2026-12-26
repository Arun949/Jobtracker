import { Pencil, Trash2 } from "lucide-react";
import { normalizeUrl } from "../../utils/links";
import { COLUMNS, CompanyLogo, Dialog, DialogHead, Dot, statusLabel } from "../../ui/parts";
import { attachmentsOf, formatDate, linksOf, namesOf } from "./helpers";
import { AttachmentTag, Tag } from "./Card";
import Steps from "./Steps";

/* Side panel with everything about one application */
export default function Detail({ card, onMove, onEdit, onDelete, onClose, onError }) {
    const attachments = attachmentsOf(card);
    const links = linksOf(card);
    const { title, sub } = namesOf(card);
    return (
        <Dialog label={`${card.company}, ${card.role}`} onClose={onClose} side>
            <DialogHead title={title} sub={sub} icon={<CompanyLogo name={card.company} links={links} size={44} />} onClose={onClose} />
            <div className="dialog-body detail">
                <Steps card={card} />
                <label className="field">
                    <span className="label">Status</span>
                    <select className="input select" value={card.status} onChange={e => onMove(card, e.target.value)}>
                        {COLUMNS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                </label>
                <dl className="facts">
                    <div><dt>Deadline</dt><dd>{formatDate(card.deadline)}</dd></div>
                    <div><dt>Location</dt><dd>{card.location || "—"}</dd></div>
                    <div><dt>Salary or stipend</dt><dd>{card.salary || "—"}</dd></div>
                    <div><dt>Date added</dt><dd>{formatDate(card.created_at)}</dd></div>
                </dl>
                {card.tags?.length > 0 && <section><h3>Tags</h3><div className="job-tags">{card.tags.map((t, i) => <Tag key={i} label={t} />)}</div></section>}
                {links.length > 0 && (
                    <section><h3>Job links</h3>
                        {links.map((l, i) => {
                            const href = normalizeUrl(l);
                            return href ? <a key={i} href={href} target="_blank" rel="noopener noreferrer" className="break">{l}</a> : <span key={i} className="muted break">{l}</span>;
                        })}
                    </section>
                )}
                {attachments.length > 0 && <section><h3>Documents</h3><div className="job-tags">{attachments.map((a, i) => <AttachmentTag key={i} att={a} onError={onError} />)}</div></section>}
                {card.notes && <section><h3>Notes</h3><p className="muted break" style={{ whiteSpace: "pre-wrap" }}>{card.notes}</p></section>}
                {card.status_history?.length > 0 && (
                    <section><h3>History</h3>
                        <ul className="timeline">
                            {card.status_history.map((h, i) => <li key={i}><Dot status={h.status} />{statusLabel(h.status)}<time>{formatDate(h.changed_at)}</time></li>)}
                        </ul>
                    </section>
                )}
            </div>
            <div className="dialog-foot">
                <button type="button" className="btn" onClick={onDelete} style={{ marginRight: "auto" }}><Trash2 size={15} />Delete</button>
                <button type="button" className="btn primary" onClick={onEdit}><Pencil size={15} />Edit</button>
            </div>
        </Dialog>
    );
}
