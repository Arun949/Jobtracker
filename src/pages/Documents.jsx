import { useCallback, useEffect, useState } from "react";
import { Folder, TriangleAlert } from "lucide-react";
import { supabase } from "../supabaseClient";
import { KINDS, matchDocuments, memoryKey, savedKey } from "../utils/documents";
import { canUseFolders, chooseFolder, forgetFolder, listDocuments, mayRead, savedFolder } from "../utils/folders";
import { attachmentsOf, namesOf } from "./board/helpers";

const FOLDER_LABEL = { Resume: "Resumes", "Cover Letter": "Cover letters" };
const throwing = async (query) => { const { data, error } = await query; if (error) throw new Error(error.message); return data; };

/* Documents already saved or turned down, so they aren't offered twice */
const memoryName = (userId) => `jt-documents-${userId}`;
const recall = (userId) => { try { return new Set(JSON.parse(localStorage.getItem(memoryName(userId))) || []); } catch { return new Set(); } };
const remember = (userId, keys) => { try { localStorage.setItem(memoryName(userId), JSON.stringify([...recall(userId), ...keys])); } catch { /* storage is full or off */ } };

async function saveDocument(userId, { card, kind, file }) {
    // Use the card as it is right now; it may have changed in another tab.
    const [now] = await throwing(supabase.from("internship_cards").select("*").eq("id", card.id));
    const current = now ? attachmentsOf(now) : [];
    if (!now || current.some(a => a.label === kind)) return false;
    const bucket = supabase.storage.from("resumes");
    const path = `${userId}-${kind.replace(/\s+/g, "-").toLowerCase()}-${crypto.randomUUID()}.${file.name.split(".").pop().toLowerCase()}`;
    const { error } = await bucket.upload(path, file.file);
    if (error) throw new Error(`Couldn't save ${file.name}: ${error.message}`);
    const url = bucket.getPublicUrl(path).data.publicUrl;
    await throwing(supabase.from("internship_cards").update({
        attachments: [...current, { label: kind, url }],
        ...(kind === "Resume" && { resume_url: url }),
    }).eq("id", card.id));
    remember(userId, [memoryKey(card, kind, file), savedKey(kind, file)]);
    return true;
}

/* "Saved 3 documents for SAP and Dataiku." */
function describe(saved) {
    if (!saved.length) return "";
    const names = [...new Set(saved.map(s => s.card.company))];
    const who = names.length > 3 ? `${names.length} companies` : new Intl.ListFormat("en-GB").format(names);
    return `Saved ${saved.length} document${saved.length === 1 ? "" : "s"} for ${who}.`;
}

export function useDocuments(userId) {
    const [folders, setFolders] = useState({});
    const [asking, setAsking] = useState([]);
    const [blocked, setBlocked] = useState(false); // Chrome wants the user to allow the folders again

    useEffect(() => {
        if (!canUseFolders()) return;
        Promise.all(KINDS.map(async kind => [kind, await savedFolder(userId, kind)]))
            .then(found => setFolders(Object.fromEntries(found.filter(([, f]) => f)))).catch(() => {});
    }, [userId]);

    /* Call this straight from a click, before anything slow. Returns the folders that can be read. */
    const unlock = useCallback(async (chosen = folders) => {
        const open = {};
        for (const [kind, folder] of Object.entries(chosen)) if (await mayRead(folder, true)) open[kind] = folder;
        setBlocked(Object.keys(open).length < Object.keys(chosen).length);
        return open;
    }, [folders]);

    /* Look in the folders and save what clearly belongs to a job on the board. Returns a sentence about it. */
    const collect = useCallback(async (open) => {
        if (!Object.keys(open).length) return "";
        const files = [];
        for (const [kind, folder] of Object.entries(open)) {
            try { files.push(...await listDocuments(folder, kind)); }
            catch { throw new Error(`Couldn't read the folder "${folder.name}". If you moved or renamed it, choose it again.`); }
        }
        const cards = await throwing(supabase.from("internship_cards").select("*").eq("user_id", userId));
        const { save, ask } = matchDocuments(cards, files, recall(userId));
        setAsking(ask);
        const saved = [];
        for (const item of save) if (await saveDocument(userId, item)) saved.push(item);
        return describe(saved);
    }, [userId]);

    const choose = async (kind) => {
        const folder = await chooseFolder(userId, kind);
        if (!folder) return null;
        const next = { ...folders, [kind]: folder };
        setFolders(next);
        return next;
    };
    const forget = async (kind) => {
        await forgetFolder(userId, kind);
        setFolders(({ [kind]: _, ...rest }) => rest);
        setAsking(list => list.filter(a => a.kind !== kind));
    };
    const answer = async (item, file) => {
        if (file) await saveDocument(userId, { ...item, file });
        else remember(userId, item.files.map(f => memoryKey(item.card, item.kind, f)));
        // A file that was just saved is no longer a guess for other jobs
        setAsking(list => list.filter(a => a !== item)
            .map(a => a.guess && file ? { ...a, files: a.files.filter(f => f.name !== file.name) } : a).filter(a => a.files.length));
        return file ? describe([item]) : "Skipped.";
    };

    return { folders, asking, blocked, unlock, collect, choose, forget, answer };
}

/* ── One document JobTrack isn't sure about ── */
function Question({ item, busy, onAnswer }) {
    const [name, setName] = useState(item.files[0].name);
    const file = item.files.find(f => f.name === name) || item.files[0];
    const { title, sub } = namesOf(item.card);
    return (
        <li className="review">
            <div>
                <div className="review-title">{title} · {sub}</div>
                <div className="muted small">{item.guess ? `No ${item.kind.toLowerCase()} names this company, but the job title and date fit. Is it one of these?` : `Which ${item.kind.toLowerCase()} did you send?`}</div>
            </div>
            <select className="input" aria-label={`${item.kind} for ${item.card.company}`} value={file.name} onChange={e => setName(e.target.value)}>
                {item.files.map(f => <option key={f.name} value={f.name}>{f.name}</option>)}
            </select>
            <div className="row wrap">
                <button className="btn primary sm" disabled={busy} onClick={() => onAnswer(item, file)}>Save</button>
                <button className="btn sm" disabled={busy} onClick={() => onAnswer(item, null)}>None of these</button>
            </div>
        </li>
    );
}

export function DocumentsPanel({ documents, busy }) {
    const { folders, asking, blocked, unlock, collect, choose, forget, answer } = documents;
    const [message, setMessage] = useState(null);
    const [working, setWorking] = useState(false);
    const off = busy || working;
    useEffect(() => { if (busy) setMessage(null); }, [busy]); // Sync and Accept report at the top instead

    const run = async (fn) => {
        setWorking(true); setMessage(null);
        try { const text = await fn(); if (text) setMessage({ kind: "good", text }); } catch (e) { setMessage({ kind: "bad", text: e.message }); }
        setWorking(false);
    };
    const look = async (chosen) => {
        const open = await unlock(chosen);
        return Object.keys(open).length ? await collect(open) || "No new documents to save." : "";
    };

    return (
        <section className="panel block">
            <div>
                <h2>Resumes and cover letters</h2>
                <p className="muted">When you sync, JobTrack looks in these folders and saves each file to the job it was made for. Put the company in the file name, like Resume_SAP_Data_Engineer.pdf.</p>
            </div>
            {message && <div className={`notice ${message.kind}`} role="status">{message.text}</div>}
            {!canUseFolders() ? <div className="notice">This works in Chrome or Edge on a computer. Documents already saved open on any device.</div> : (
                <>
                    {blocked && !message && <div className="notice warn"><TriangleAlert size={16} />Chrome needs your permission to read these folders again. Click Check folders, then Allow.</div>}
                    <div className="people">
                        {KINDS.map(kind => (
                            <div key={kind} className="row wrap">
                                <span className="grow" style={{ overflowWrap: "anywhere" }}>
                                    {FOLDER_LABEL[kind]}
                                    <span className="muted small" style={{ display: "flex", alignItems: "center", gap: 6 }}>{folders[kind] ? <><Folder size={13} />{folders[kind].name}</> : "No folder chosen"}</span>
                                </span>
                                <button className="btn sm" aria-label={`${folders[kind] ? "Change" : "Choose"} the folder for ${FOLDER_LABEL[kind].toLowerCase()}`} disabled={off}
                                    onClick={() => run(async () => { const next = await choose(kind); return next ? look(next) : ""; })}>{folders[kind] ? "Change" : "Choose folder"}</button>
                                {folders[kind] && <button className="btn sm" aria-label={`Stop using the folder for ${FOLDER_LABEL[kind].toLowerCase()}`} disabled={off} onClick={() => run(() => forget(kind))}>Remove</button>}
                            </div>
                        ))}
                    </div>
                    {asking.length > 0 && <ul className="review-list">{asking.map(item => <Question key={`${item.card.id}-${item.kind}`} item={item} busy={off} onAnswer={(i, f) => run(() => answer(i, f))} />)}</ul>}
                    {Object.keys(folders).length > 0 && <div><button className="btn" disabled={off} onClick={() => run(() => look())}>{working ? "Checking…" : "Check folders"}</button></div>}
                </>
            )}
        </section>
    );
}
