import { MapPin } from "lucide-react";
import { COLUMNS, CompanyLogo } from "../../ui/parts";
import { Deadline } from "./Card";
import { formatDate, linksOf, namesOf } from "./helpers";
import Steps from "./Steps";

/* Every application in one list, each with its progress */
export default function List({ cards, emptyText, selectMode, selectedIds, onToggleSelect, onView, onMove }) {
    if (cards.length === 0) return <p className="column-empty">{emptyText}</p>;
    return (
        <ul className="list">
            {cards.map(card => {
                const { title, sub } = namesOf(card);
                const selected = selectedIds.has(card.id);
                const open = () => (selectMode ? onToggleSelect(card.id) : onView(card));
                return (
                    <li key={card.id} className={`job list-row${selected ? " selected" : ""}`} onClick={open}>
                        <div className="list-main">
                            {selectMode && <input type="checkbox" checked={selected} aria-label={`Select ${card.company}`} onChange={() => onToggleSelect(card.id)} onClick={e => e.stopPropagation()} />}
                            <CompanyLogo name={card.company} links={linksOf(card)} size={40} />
                            <div className="grow">
                                <div className="job-open truncate" role="button" tabIndex={0} title={title}
                                    onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}>{title}</div>
                                <div className="job-role truncate">{sub}</div>
                            </div>
                        </div>
                        <div className="list-info">
                            {card.location && <span className="row truncate" style={{ gap: 5 }}><MapPin size={13} /><span className="truncate">{card.location}</span></span>}
                            {card.deadline ? <span><Deadline deadline={card.deadline} /></span> : card.created_at && <span className="faint">Added {formatDate(card.created_at, true)}</span>}
                        </div>
                        <Steps card={card} />
                        <select className="input select" aria-label={`Status of ${card.company}`} value={card.status} disabled={selectMode} onClick={e => e.stopPropagation()} onChange={e => onMove(card, e.target.value)}>
                            {COLUMNS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                        </select>
                    </li>
                );
            })}
        </ul>
    );
}
