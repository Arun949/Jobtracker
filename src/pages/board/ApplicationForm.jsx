import { useRef, useState } from "react";
import { Paperclip, Plus, X } from "lucide-react";
import { COLUMNS, Dialog, DialogHead } from "../../ui/parts";
import { PRESET_TAGS } from "./helpers";
import { Tag } from "./Card";

const ATTACHMENT_LABELS = ["Resume", "Cover Letter", "Other Document"];

function Field({ label, full, textarea, ...input }) {
    return (
        <label className={`field${full ? " full" : ""}`}>
            <span className="label">{label}</span>
            {textarea ? <textarea className="input" rows={3} {...input} /> : <input className="input" {...input} />}
        </label>
    );
}

/* Add or edit an application */
export default function ApplicationForm({ form, setForm, onSave, onClose, isEdit, saving, attachmentSlots, setAttachmentSlots, jobLinks, setJobLinks }) {
    const f = key => e => setForm(p => ({ ...p, [key]: e.target.value }));
    const fileInputs = useRef({});
    const [customTag, setCustomTag] = useState("");
    const tags = form.tags || [];

    const addTag = (label) => {
        if (!label.trim() || tags.includes(label.trim())) return;
        setForm(p => ({ ...p, tags: [...(p.tags || []), label.trim()] }));
    };
    const removeTag = (label) => setForm(p => ({ ...p, tags: (p.tags || []).filter(t => t !== label) }));
    const addCustomTag = () => { addTag(customTag); setCustomTag(""); };

    const patchSlot = (i, change) => setAttachmentSlots(prev => prev.map((s, idx) => idx === i ? { ...s, ...change } : s));
    const addSlot = () => {
        const used = attachmentSlots.map(s => s.label);
        const label = ATTACHMENT_LABELS.find(l => !used.includes(l)) || "Other Document";
        setAttachmentSlots(prev => [...prev, { label, existingUrl: "", file: null }]);
    };
    const without = (i) => (prev) => prev.filter((_, idx) => idx !== i);

    const title = isEdit ? "Edit application" : "Add application";
    return (
        <Dialog label={title} onClose={onClose}>
            <form noValidate onSubmit={e => { e.preventDefault(); if (form.company.trim() && form.role.trim() && !saving) onSave(); }}>
                <DialogHead title={title} onClose={onClose} />
                <div className="dialog-body">
                    <div className="form-grid">
                        <Field label="Company" value={form.company} onChange={f("company")} placeholder="e.g. Airbus" autoFocus={!isEdit} required />
                        <Field label="Role" value={form.role} onChange={f("role")} placeholder="e.g. Data Engineer Intern" required />
                        <label className="field">
                            <span className="label">Status</span>
                            <select className="input" value={form.status} onChange={f("status")}>
                                {COLUMNS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                            </select>
                        </label>
                        <Field label="Deadline" type="date" value={form.deadline} onChange={f("deadline")} />
                        <Field label="Location" value={form.location} onChange={f("location")} placeholder="Paris, France" />
                        <Field label="Salary or stipend" value={form.salary} onChange={f("salary")} placeholder="1200€/mo" />

                        <div className="field full">
                            <div className="field-head">
                                <span className="label">Job links</span>
                                <button type="button" className="btn quiet sm" onClick={() => setJobLinks(prev => [...prev, ""])}><Plus size={14} />Add link</button>
                            </div>
                            {jobLinks.map((link, i) => (
                                <div key={i} className="row">
                                    <input className="input" type="url" value={link} aria-label={`Job link ${i + 1}`} placeholder="https://linkedin.com/jobs/…"
                                        onChange={e => setJobLinks(prev => prev.map((l, idx) => idx === i ? e.target.value : l))} />
                                    {jobLinks.length > 1 && <button type="button" className="icon-btn del" aria-label="Remove link" onClick={() => setJobLinks(without(i))}><X size={16} /></button>}
                                </div>
                            ))}
                        </div>

                        <div className="field full">
                            <div className="field-head">
                                <span className="label">Documents <span className="faint" style={{ fontWeight: 400 }}>PDF or Word, up to 3</span></span>
                                {attachmentSlots.length < 3 && <button type="button" className="btn quiet sm" onClick={addSlot}><Plus size={14} />Add document</button>}
                            </div>
                            {attachmentSlots.map((slot, i) => (
                                <div key={i} className="file-row">
                                    <select className="input" value={slot.label} aria-label="Document type" onChange={e => patchSlot(i, { label: e.target.value })}>
                                        {ATTACHMENT_LABELS.map(l => <option key={l} value={l}>{l}</option>)}
                                    </select>
                                    <input ref={el => { fileInputs.current[i] = el; }} type="file" accept=".pdf,.doc,.docx" style={{ display: "none" }}
                                        onChange={e => e.target.files?.[0] && patchSlot(i, { file: e.target.files[0], existingUrl: "" })} />
                                    <button type="button" className="input file-pick grow" onClick={() => fileInputs.current[i]?.click()}>
                                        <Paperclip size={15} />
                                        <span className={`truncate${slot.file || slot.existingUrl ? "" : " faint"}`}>
                                            {slot.file ? slot.file.name : slot.existingUrl ? "Saved. Click to replace" : "Choose a file"}
                                        </span>
                                    </button>
                                    {attachmentSlots.length > 1 && <button type="button" className="icon-btn del" aria-label="Remove document" onClick={() => setAttachmentSlots(without(i))}><X size={16} /></button>}
                                </div>
                            ))}
                        </div>

                        <div className="field full">
                            <span className="label">Tags</span>
                            <div className="row wrap" style={{ gap: 6 }}>
                                {tags.map(tag => (
                                    <button key={tag} type="button" style={{ border: 0, background: "none", padding: 0, maxWidth: "100%" }} aria-label={`Remove tag ${tag}`} onClick={() => removeTag(tag)}><Tag label={tag}><X size={12} /></Tag></button>
                                ))}
                                {PRESET_TAGS.filter(p => !tags.includes(p.label)).map(p => (
                                    <button key={p.label} type="button" className="tag tag-pick" onClick={() => addTag(p.label)}><Plus size={12} />{p.label}</button>
                                ))}
                            </div>
                            <div className="row">
                                <input className="input" placeholder="Your own tag" aria-label="Your own tag" value={customTag} onChange={e => setCustomTag(e.target.value)}
                                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addCustomTag(); } }} />
                                <button type="button" className="btn" onClick={addCustomTag} disabled={!customTag.trim()}>Add tag</button>
                            </div>
                        </div>

                        <Field label="Notes" full textarea value={form.notes} onChange={f("notes")} placeholder="Contacts, interview prep, anything to remember" />
                    </div>
                </div>
                <div className="dialog-foot">
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn primary" disabled={!form.company.trim() || !form.role.trim() || saving}>
                        {saving ? "Saving…" : isEdit ? "Save changes" : "Add application"}
                    </button>
                </div>
            </form>
        </Dialog>
    );
}
