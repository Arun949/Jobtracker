import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, RefreshCw, TriangleAlert } from "lucide-react";
import { supabase } from "../supabaseClient";
import { useAuth } from "../AuthContext";
import { COLUMNS, Status } from "../ui/parts";
import { groupSuggestions, planChange } from "../utils/emailAgent";
import ClaudeKeyPanel from "./ClaudeKey";
import { DocumentsPanel, useDocuments } from "./Documents";

/* Ask the server function to do something. Throws an Error with a message fit to show. */
async function callAgent(action, extra = {}) {
    const { data, error } = await supabase.functions.invoke("email-agent", { body: { action, ...extra } });
    if (!error) return data;
    const body = await error.context?.json?.().catch(() => null);
    const err = new Error(body?.code ? body.message : "Couldn't reach the email agent. Check your connection and try again.");
    err.code = body?.code || (error.context?.status === 404 ? "not_set_up" : "offline");
    if (err.code === "not_set_up") err.message = "The email agent isn't set up on the server yet.";
    throw err;
}
const throwing = async (query) => { const { data, error } = await query; if (error) throw new Error(error.message); return data; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const shortDate = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/* ── One application to review ── */
function ReviewItem({ group, cards, gmail, busy, onAccept, onIgnore }) {
    const [target, setTarget] = useState(group.cardId || "new");
    const [edits, setEdits] = useState({});
    const [editing, setEditing] = useState(false);
    const card = cards.find(c => c.id === target) || null;
    const plan = planChange(group, card, edits);
    const last = group.emails.at(-1);
    const set = (k) => (e) => setEdits(p => ({ ...p, [k]: e.target.value }));
    const extras = card && plan.payload
        ? [plan.payload.deadline && `deadline ${plan.payload.deadline}`, plan.payload.notes && "a note", plan.payload.location && "location", plan.payload.job_link && "job link"].filter(Boolean)
        : [];

    return (
        <li className="review">
            <div className="row wrap">
                <div className="grow">
                    <div className="review-title">{card ? `${card.company} · ${card.role}` : `${edits.company ?? group.company} · ${(edits.role ?? group.role) || "Role not stated"}`}</div>
                    <div className="muted small">
                        {card ? "On your board" : "New job"}
                        {last.deadline && ` · Deadline ${shortDate(last.deadline + "T12:00:00")}`}
                    </div>
                </div>
                <div className="row wrap">
                    {card && plan.from !== plan.to && <><Status status={plan.from} /><ArrowRight size={14} aria-label="moves to" /></>}
                    <Status status={plan.to} />
                </div>
            </div>

            <ul className="points small">
                {group.emails.map(e => (
                    <li key={e.id}>
                        {shortDate(e.received_at)}: {e.note || e.subject || "No subject"}{" "}
                        <a href={`https://mail.google.com/mail/?authuser=${encodeURIComponent(gmail || "")}#all/${encodeURIComponent(e.gmail_id)}`} target="_blank" rel="noreferrer">Open email</a>
                    </li>
                ))}
            </ul>

            {extras.length > 0 && <div className="muted small">Also adds: {extras.join(", ")}</div>}
            {group.unsure && <div className="notice warn"><TriangleAlert size={16} />Please check which job this is about before accepting.</div>}

            {(editing || group.unsure) && (
                <div className="review-fields">
                    <label className="field"><span className="label">Job on your board</span>
                        <select className="input" value={target} onChange={e => setTarget(e.target.value)}>
                            <option value="new">Add as a new job</option>
                            {[...cards].sort((a, b) => a.company.localeCompare(b.company)).map(c => <option key={c.id} value={c.id}>{c.company} · {c.role}</option>)}
                        </select>
                    </label>
                    {!card && <label className="field"><span className="label">Company</span><input className="input" value={edits.company ?? group.company} onChange={set("company")} /></label>}
                    {!card && <label className="field"><span className="label">Role</span><input className="input" value={edits.role ?? group.role} placeholder="Role not stated" onChange={set("role")} /></label>}
                    <label className="field"><span className="label">Status</span>
                        <select className="input" value={plan.to} onChange={set("status")}>{COLUMNS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select>
                    </label>
                </div>
            )}

            <div className="row wrap">
                <button className="btn primary sm" disabled={busy} onClick={() => onAccept(group, card?.id || null, edits)}>{plan.payload ? "Accept" : "Already up to date, clear"}</button>
                {!group.unsure && !editing && <button className="btn sm" disabled={busy} onClick={() => setEditing(true)}>Edit</button>}
                <button className="btn sm" disabled={busy} onClick={() => onIgnore(group)}>Ignore</button>
            </div>
        </li>
    );
}

/* ── Admin: who may use the site's Claude key ── */
function AccessManager({ userId }) {
    const [people, setPeople] = useState([]);
    const [email, setEmail] = useState("");
    const [message, setMessage] = useState(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const rows = await throwing(supabase.from("email_agent_access").select("user_id, monthly_limit").order("created_at"));
        const profiles = rows.length ? await throwing(supabase.from("profiles").select("id, email").in("id", rows.map(r => r.user_id))) : [];
        setPeople(rows.map(r => ({ ...r, email: profiles.find(p => p.id === r.user_id)?.email || "Unknown" })));
    }, []);
    useEffect(() => { load().catch(e => setMessage({ kind: "bad", text: e.message })); }, [load]);

    const run = async (fn) => {
        setBusy(true); setMessage(null);
        try { await fn(); await load(); } catch (e) { setMessage({ kind: "bad", text: e.message }); }
        setBusy(false);
    };
    const add = (e) => {
        e.preventDefault();
        const wanted = email.trim().toLowerCase();
        run(async () => {
            const [person] = await throwing(supabase.from("profiles").select("id, email").eq("email", wanted).limit(1));
            if (!person) throw new Error(`${wanted} has no JobTrack account yet. Ask them to sign up first.`);
            if (person.id === userId) throw new Error("You're an admin, so you already have access.");
            await throwing(supabase.from("email_agent_access").upsert({ user_id: person.id }, { onConflict: "user_id", ignoreDuplicates: true }));
            setEmail("");
            setMessage({ kind: "good", text: `${person.email} can now use the email agent with your Claude credit.` });
        });
    };

    return (
        <section className="panel block">
            <div>
                <h2>People who use your Claude credit</h2>
                <p className="muted">Anyone with an account can use the email agent with their own Claude key. Add someone here only if you want to pay for theirs.</p>
            </div>
            <form className="row wrap" onSubmit={add}>
                <div className="grow"><input className="input" type="email" required aria-label="Email of a JobTrack user" placeholder="friend@example.com" value={email} onChange={e => setEmail(e.target.value)} /></div>
                <button className="btn primary" disabled={busy}>Add person</button>
            </form>
            {message && <div className={`notice ${message.kind}`} role="status">{message.text}</div>}
            {people.length > 0 && <div className="people">
            {people.map(p => (
                <div key={p.user_id} className="row wrap">
                    <span className="grow" style={{ overflowWrap: "anywhere" }}>{p.email}</span>
                    <span className="muted small">{p.monthly_limit} emails a month</span>
                    <button className="btn sm" disabled={busy} onClick={() => run(() => throwing(supabase.from("email_agent_access").delete().eq("user_id", p.user_id)))}>Remove</button>
                </div>
            ))}
            </div>}
        </section>
    );
}

export default function AgentsPage() {
    const { user, isAdmin } = useAuth();
    const userId = user.id;
    const [status, setStatus] = useState(null);
    const [message, setMessage] = useState(null);
    const [cards, setCards] = useState([]);
    const [suggestions, setSuggestions] = useState([]);
    const [progress, setProgress] = useState(null); // { read, total } while syncing
    const [busy, setBusy] = useState(false);
    const active = useRef(true);
    const documents = useDocuments(userId);

    const fail = (e) => setMessage({ kind: "bad", text: e.message });
    const loadStatus = useCallback(async () => setStatus(await callAgent("status")), []);
    const loadReview = useCallback(async () => {
        const [found, board] = await Promise.all([
            throwing(supabase.from("email_suggestions").select("*").eq("state", "pending").order("received_at")),
            throwing(supabase.from("internship_cards").select("*")),
        ]);
        setSuggestions(found); setCards(board);
    }, []);

    /* On opening: finish a Gmail connection if we just came back from Google, then load everything */
    useEffect(() => {
        active.current = true;
        const answer = sessionStorage.getItem("jt-gmail-callback");
        const expected = sessionStorage.getItem("jt-gmail-state");
        sessionStorage.removeItem("jt-gmail-callback");
        if (answer !== null) sessionStorage.removeItem("jt-gmail-state");
        (async () => {
            if (answer !== null) {
                const q = new URLSearchParams(answer);
                try {
                    if (q.get("error")) throw new Error("Gmail wasn't connected, because access wasn't allowed.");
                    if (!expected || q.get("state") !== expected || !q.get("code")) throw new Error("That Gmail connection couldn't be confirmed. Please connect again.");
                    const { gmail } = await callAgent("finish", { code: q.get("code") });
                    setMessage({ kind: "good", text: `${gmail} is connected. Click Sync to read your recruitment emails.` });
                } catch (e) { fail(e); }
            }
            await Promise.all([loadStatus(), loadReview()]).catch(fail);
        })();
        return () => { active.current = false; };
    }, [userId, loadStatus, loadReview]);

    const keyChanged = async (text) => { await loadStatus(); setMessage({ kind: "good", text }); };

    const connect = async () => {
        setBusy(true); setMessage(null);
        try {
            const state = crypto.randomUUID();
            const { url } = await callAgent("connect", { state });
            sessionStorage.setItem("jt-gmail-state", state);
            const google = new URL(url);
            google.searchParams.set("prompt", "select_account consent"); // always offer the list of Google accounts
            window.location.assign(google);
        } catch (e) { fail(e); setBusy(false); }
    };

    /* Pressing Back on Google's page can bring this one back exactly as it was left, button still off */
    useEffect(() => {
        const returned = (e) => {
            if (!e.persisted || !sessionStorage.getItem("jt-gmail-state")) return;
            sessionStorage.removeItem("jt-gmail-state");
            setBusy(false);
            setMessage({ kind: "bad", text: "Gmail isn't connected yet. If Google blocked that account, click Connect Gmail and choose another one. It doesn't have to match your JobTrack email." });
        };
        window.addEventListener("pageshow", returned);
        return () => window.removeEventListener("pageshow", returned);
    }, []);

    const disconnect = async () => {
        setBusy(true); setMessage(null);
        try { await callAgent("disconnect"); await loadStatus(); setMessage({ kind: "good", text: "Gmail is disconnected, and JobTrack's access is deleted." }); } catch (e) { fail(e); }
        setBusy(false);
    };

    /* Adds what happened to the documents to the message about the emails */
    const saveDocuments = async (open) => {
        try {
            const text = await documents.collect(open);
            if (text) setMessage(m => m ? { ...m, text: `${m.text} ${text}` } : { kind: "good", text });
        } catch (e) { setMessage(m => ({ kind: "bad", text: m ? `${m.text} ${e.message}` : e.message })); }
    };

    /* The server reads a few emails per request, so keep asking until none are left */
    const sync = async () => {
        setMessage(null); setProgress({ read: 0, total: null });
        const open = await documents.unlock(); // first, because Chrome only asks right after a click
        let read = 0, found = 0, waits = 0, stuck = 0;
        try {
            while (active.current) {
                const r = await callAgent("sync");
                read += r.read; found += r.found;
                setProgress({ read, total: read + r.left });
                if (r.left === 0) {
                    setMessage({ kind: "good", text: read === 0 ? "No new recruitment emails." : `Read ${plural(read, "email")}. ${found === 0 ? "None were" : found === 1 ? "1 was" : `${found} were`} about your applications.` });
                    break;
                }
                if (r.limitReached) { setMessage({ kind: "warn", text: `Read ${plural(read, "email")}. You've reached your limit of ${r.limit} emails this month, so ${r.left} were not read.` }); break; }
                if (r.busy) { if (++waits > 5) throw new Error(`Claude is busy. ${plural(r.left, "email")} left; click Sync again in a few minutes.`); await wait(15000); continue; }
                waits = 0;
                stuck = r.read ? 0 : stuck + 1;
                if (stuck > 3) throw new Error(`${plural(r.left, "email")} couldn't be read. Click Sync to try again later.`);
            }
        } catch (e) { fail(e); }
        if (!active.current) return;
        await saveDocuments(open);
        await Promise.all([loadStatus(), loadReview()]).catch(fail);
        setProgress(null);
    };

    const groups = useMemo(() => groupSuggestions(suggestions, cards), [suggestions, cards]);
    const current = groups.filter(g => g.unsure || planChange(g, cards.find(c => c.id === g.cardId) || null).payload);
    const nothingNew = groups.filter(g => !current.includes(g));
    const sure = current.filter(g => !g.unsure);

    const decide = (list, state) => throwing(supabase.from("email_suggestions").update({ state }).in("id", list.flatMap(g => g.emails.map(e => e.id))));
    const accept = async (group, cardId, edits) => {
        if (cardId) {
            // Use the card as it is right now; it may have changed in another tab.
            const [card] = await throwing(supabase.from("internship_cards").select("*").eq("id", cardId));
            if (!card) throw new Error("That job is no longer on your board. The list has been refreshed.");
            const { payload } = planChange(group, card, edits);
            if (payload) await throwing(supabase.from("internship_cards").update(payload).eq("id", cardId));
        } else {
            await throwing(supabase.from("internship_cards").insert([{ ...planChange(group, null, edits).payload, user_id: userId }]));
        }
        await decide([group], "accepted");
    };
    const run = async (fn, done, withDocuments = false) => {
        setBusy(true); setMessage(null);
        const open = withDocuments ? await documents.unlock() : {};
        try { await fn(); setMessage({ kind: "good", text: done }); } catch (e) { fail(e); }
        await saveDocuments(open);
        await loadReview().catch(fail);
        setBusy(false);
    };

    const working = busy || progress !== null;
    const connected = status?.gmail && !status.needsReconnect;
    const hasClaude = Boolean(status?.keyHint || status?.shared);

    return (
        <div className="page">
            <div className="page-head">
                <div className="grow"><h1>Email agent</h1><p>Reads your recruitment emails and suggests updates. Nothing changes on your board until you accept it.</p></div>
                {connected && hasClaude && <button className="btn primary" disabled={working} onClick={sync}><RefreshCw size={15} />{progress ? "Syncing…" : "Sync"}</button>}
            </div>

            {status && !hasClaude && <ClaudeKeyPanel status={status} busy={working} callAgent={callAgent} onChange={keyChanged} />}

            <section className="panel block">
                <h2>{connected ? "Gmail" : "Connect your Gmail"}</h2>
                {message && <div className={`notice ${message.kind}`} role="status">{message.text}</div>}
                {progress && (
                    <div role="status">
                        <p className="muted small">{progress.total === null ? "Looking for recruitment emails…" : `Read ${progress.read} of ${progress.total} emails. Keep this page open.`}</p>
                        <div className="progress"><i style={{ width: `${progress.total ? Math.round(100 * progress.read / progress.total) : 4}%` }} /></div>
                    </div>
                )}

                {!status && !message && <p className="muted">Loading…</p>}
                {status && !connected && (
                    <>
                        {status.needsReconnect && <div className="notice warn">Access to {status.gmail} has expired. Connect it again to keep syncing.</div>}
                        <ul className="points">
                            <li>JobTrack can view your email but can't send, change or delete it.</li>
                            <li>It searches for job emails from the last 90 days. Their text is sent to Anthropic's Claude to be read.</li>
                            <li>JobTrack keeps the subject, sender and what was found, not the full email. <a href="/privacy.html" target="_blank" rel="noreferrer">Privacy policy</a></li>
                            <li>Google will say it hasn't verified this app. Choose Advanced, then continue, only if you trust the person who runs JobTrack.</li>
                        </ul>
                        <div className="row wrap">
                            <button className="btn primary" disabled={working || !hasClaude} onClick={connect}>Connect Gmail</button>
                            {!hasClaude && <span className="muted small">Add your Claude API key first.</span>}
                        </div>
                    </>
                )}
                {status?.gmail && (
                    <div className="row wrap small">
                        <span className="muted grow" style={{ overflowWrap: "anywhere" }}>
                            {status.gmail} · {status.lastSyncedAt ? `Last sync ${new Date(status.lastSyncedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : "Not synced yet"}{status.limit !== null && ` · ${status.used} of ${status.limit} emails this month`}
                        </span>
                        <button className="btn sm" disabled={working} onClick={disconnect}>Disconnect</button>
                    </div>
                )}
            </section>

            {groups.length > 0 && (
                <section className="panel block">
                    <div className="row wrap">
                        <h2 className="grow">{current.length ? `${plural(current.length, "update")} to review` : "Nothing new to review"}</h2>
                        {sure.length > 1 && (
                            <button className="btn" disabled={working} onClick={() => run(async () => { for (const g of sure) await accept(g, g.cardId, {}); }, `Accepted ${plural(sure.length, "update")}.`, true)}>
                                Accept {sure.length === current.length ? "all" : `the ${sure.length} clear ones`}
                            </button>
                        )}
                    </div>
                    <ul className="review-list">
                        {current.map(g => (
                            <ReviewItem key={`${g.key}-${g.cardId}`} group={g} cards={cards} gmail={status?.gmail} busy={working}
                                onAccept={(group, cardId, edits) => run(() => accept(group, cardId, edits), "Your board is updated.", true)}
                                onIgnore={(group) => run(() => decide([group], "ignored"), "Ignored.")} />
                        ))}
                    </ul>
                    {nothingNew.length > 0 && (
                        <div className="row wrap">
                            <span className="muted grow">{plural(nothingNew.length, "application")} already up to date on your board.</span>
                            <button className="btn" disabled={working} onClick={() => run(() => decide(nothingNew, "accepted"), "Cleared.")}>Clear</button>
                        </div>
                    )}
                </section>
            )}

            <DocumentsPanel documents={documents} busy={working} />

            {status && hasClaude && <ClaudeKeyPanel status={status} busy={working} callAgent={callAgent} onChange={keyChanged} />}

            {isAdmin && <AccessManager userId={userId} />}
        </div>
    );
}
