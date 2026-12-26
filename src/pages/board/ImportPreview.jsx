import { TriangleAlert } from "lucide-react";
import { Dialog, DialogHead, statusLabel } from "../../ui/parts";
import { formatDate } from "./helpers";

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/* Check what a spreadsheet will add before adding it */
export default function ImportPreview({ rows, skipped, dates, onSwitchDates, onToggle, onSetAllDup, onConfirm, onCancel, importing }) {
    const dupCount = rows.filter(r => r._dup).length;
    const includeCount = rows.filter(r => r._include).length;
    const warningCount = rows.filter(r => r._warnings.length > 0).length;
    const summary = [
        `${count(rows.length, "job")} found`,
        dupCount > 0 && count(dupCount, "possible duplicate"),
        skipped > 0 && `${count(skipped, "row")} skipped (no company or role)`,
    ].filter(Boolean).join(" · ");

    return (
        <Dialog label="Import jobs" onClose={onCancel}>
            <DialogHead title="Import jobs" sub={summary} onClose={onCancel} />
            <div className="dialog-body" style={{ display: "grid", gap: 12, alignContent: "start" }}>
                {dupCount > 0 && (
                    <div className="row wrap">
                        <button type="button" className="btn sm" onClick={() => onSetAllDup(true)}>Include {dupCount === 1 ? "the duplicate" : `all ${dupCount} duplicates`}</button>
                        <button type="button" className="btn sm" onClick={() => onSetAllDup(false)}>Leave duplicates out</button>
                    </div>
                )}
                {dates.ambiguous && (
                    <div className="row wrap small muted">
                        <span>Dates like 05/08/2027 are read as <strong>{dates.order === "dmy" ? "day/month" : "month/day"}</strong>.</span>
                        <button type="button" className="text-btn" onClick={onSwitchDates}>Use {dates.order === "dmy" ? "month/day" : "day/month"} instead</button>
                    </div>
                )}
                {warningCount > 0 && <div className="notice warn"><TriangleAlert size={16} />{count(warningCount, "row")} {warningCount === 1 ? "has" : "have"} something that couldn't be read. See the list.</div>}
                <div className="import-list">
                    {rows.map(r => (
                        <label key={r._rowId} className="import-row">
                            <input type="checkbox" checked={r._include} onChange={() => onToggle(r._rowId)} />
                            <div className="grow">
                                <div className="truncate"><strong style={{ fontWeight: 600 }}>{r.company}</strong> <span className="muted">{r.role}</span></div>
                                <div className="small faint">
                                    {[statusLabel(r.status), r.location, r.deadline && `due ${formatDate(r.deadline)}`, r.dateApplied && `applied ${formatDate(r.dateApplied)}`, r.attachments.length > 0 && count(r.attachments.length, "document")].filter(Boolean).join(" · ")}
                                </div>
                                {r._warnings.map((w, i) => <div key={i} className="small" style={{ color: "var(--warn)" }}>{w}</div>)}
                            </div>
                            {r._dup && <span className="tag warn">{r._dup}</span>}
                        </label>
                    ))}
                </div>
            </div>
            <div className="dialog-foot">
                <button type="button" className="btn" onClick={onCancel}>Cancel</button>
                <button type="button" className="btn primary" onClick={onConfirm} disabled={importing || includeCount === 0}>{importing ? "Importing…" : `Import ${count(includeCount, "job")}`}</button>
            </div>
        </Dialog>
    );
}
