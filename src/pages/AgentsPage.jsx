import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabaseClient";
import { useAuth } from "../AuthContext";
import { groupSuggestions, planChange } from "../utils/emailAgent";

const STATUS = {
    saved: ["Saved", "#7c3aed", "#ede9fe"], applied: ["Applied", "#1d4ed8", "#dbeafe"], interview: ["Interview", "#b45309", "#fef3c7"],
    offer: ["Offer", "#065f46", "#d1fae5"], rejected: ["Rejected", "#9f1239", "#ffe4e6"],
};

const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Syne:wght@700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');
  .ag { --bg:#f0f2ff; --card:#fff; --text:#1e1b4b; --sec:#5b6078; --line:#e3e5f6; --soft:#f6f7ff; --accent:#635bff; --link:#4f46e5; --warn:#92400e; --warnbg:#fef3c7; --bad:#9f1239; --badbg:#ffe4e6; --good:#065f46; --goodbg:#d1fae5;
    min-height:100vh; background:var(--bg); color:var(--text); font-family:'Plus Jakarta Sans',sans-serif; font-size:14px; line-height:1.5; padding:28px 16px 64px; }
  [data-theme="dark"] .ag { --bg:#0d0d1a; --card:#1a1830; --text:#e8e6ff; --sec:#a3a8c3; --line:#2f2b55; --soft:#13111f; --link:#a5b4fc; --warn:#fcd34d; --warnbg:#3a2a0a; --bad:#fda4af; --badbg:#3f1220; --good:#6ee7b7; --goodbg:#0b3327; }
  .ag *, .ag *::before { box-sizing:border-box; margin:0; }
  .ag-wrap { max-width:820px; margin:0 auto; display:grid; gap:18px; }
  .ag-row { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .ag-row > .grow { flex:1; min-width:0; }
  .ag h1 { font-family:'Syne',sans-serif; font-size:26px; font-weight:800; }
  .ag h2 { font-size:17px; font-weight:700; }
  .ag-sec { color:var(--sec); }
  .ag-small { font-size:12.5px; }
  .ag-card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:18px; display:grid; gap:14px; }
  .ag-btn { font:600 13.5px 'Plus Jakarta Sans',sans-serif; border-radius:10px; padding:9px 15px; min-height:40px; cursor:pointer; border:1.5px solid var(--line); background:var(--card); color:var(--link); }
  .ag-btn:hover:not(:disabled) { background:var(--soft); }
  .ag-btn.main { background:var(--accent); border-color:var(--accent); color:#fff; }
  .ag-btn.main:hover:not(:disabled) { background:#5148f0; }
  .ag-btn:disabled { opacity:.55; cursor:default; }
  .ag :focus-visible { outline:3px solid #a5b4fc; outline-offset:2px; }
  .ag-msg { border-radius:10px; padding:10px 13px; background:var(--soft); }
  .ag-msg.warn { background:var(--warnbg); color:var(--warn); } .ag-msg.bad { background:var(--badbg); color:var(--bad); } .ag-msg.good { background:var(--goodbg); color:var(--good); }
  .ag-list { list-style:none; padding:0; display:grid; gap:12px; }
  .ag-item { border:1px solid var(--line); border-radius:12px; padding:14px; display:grid; gap:10px; }
  .ag-title { font-size:15px; font-weight:700; overflow-wrap:anywhere; }
  .ag-pill { font-size:12px; font-weight:700; border-radius:99px; padding:3px 10px; white-space:nowrap; }
  .ag-emails { padding-left:18px; color:var(--sec); display:grid; gap:3px; overflow-wrap:anywhere; }
  .ag a { color:var(--link); }
  .ag input, .ag select { font:500 14px 'Plus Jakarta Sans',sans-serif; color:var(--text); background:var(--soft); border:1.5px solid var(--line); border-radius:9px; padding:8px 10px; min-height:40px; width:100%; min-width:0; }
  .ag label { display:grid; gap:4px; font-size:12.5px; font-weight:600; color:var(--sec); }
  .ag-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:10px; }
  .ag-bar { height:6px; border-radius:9px; background:var(--line); overflow:hidden; } .ag-bar i { display:block; height:100%; background:var(--accent); transition:width .3s; }
`;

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
const shortDate = (iso) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });

function Pill({ status }) {
    const [label, color, bg] = STATUS[status];
    return <span className="ag-pill" style={{ color, background: bg }}>{label}</span>;
}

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
        <li className="ag-item">
            <div className="ag-row">
                <div className="grow">
                    <div className="ag-title">{card ? `${card.company} · ${card.role}` : `${edits.company ?? group.company} · ${(edits.role ?? group.role) || "Role not stated"}`}</div>
                    <div className="ag-sec ag-small">
                        {card ? "On your board" : "New job"}
                        {last.deadline && ` · Deadline ${shortDate(last.deadline + "T12:00:00")}`}
                    </div>
                </div>
                <div className="ag-row">
                    {card && plan.from !== plan.to && <><Pill status={plan.from} /><span aria-label="moves to">→</span></>}
                    <Pill status={plan.to} />
                </div>
            </div>

            <ul className="ag-emails ag-small">
                {group.emails.map(e => (
                    <li key={e.id}>
                        {shortDate(e.received_at)}: {e.note || e.subject || "No subject"}{" "}
                        <a href={`https://mail.google.com/mail/?authuser=${encodeURIComponent(gmail || "")}#all/${encodeURIComponent(e.gmail_id)}`} target="_blank" rel="noreferrer">Open email</a>
                    </li>
                ))}
            </ul>

            {extras.length > 0 && <div className="ag-sec ag-small">Also adds: {extras.join(", ")}</div>}
            {group.unsure && <div className="ag-msg warn ag-small">Please check which job this is about before accepting.</div>}

            {(editing || group.unsure) && (
                <div className="ag-fields">
                    <label>Job on your board
                        <select value={target} onChange={e => setTarget(e.target.value)}>
                            <option value="new">Add as a new job</option>
                            {[...cards].sort((a, b) => a.company.localeCompare(b.company)).map(c => <option key={c.id} value={c.id}>{c.company} · {c.role}</option>)}
                        </select>
                    </label>
                    {!card && <label>Company<input value={edits.company ?? group.company} onChange={set("company")} /></label>}
                    {!card && <label>Role<input value={edits.role ?? group.role} placeholder="Role not stated" onChange={set("role")} /></label>}
                    <label>Status
                        <select value={plan.to} onChange={set("status")}>{Object.entries(STATUS).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}</select>
                    </label>
                </div>
            )}

            <div className="ag-row">
                <button className="ag-btn main" disabled={busy} onClick={() => onAccept(group, card?.id || null, edits)}>{plan.payload ? "Accept" : "Already up to date, clear"}</button>
                {!group.unsure && !editing && <button className="ag-btn" disabled={busy} onClick={() => setEditing(true)}>Edit</button>}
                <button className="ag-btn" disabled={busy} onClick={() => onIgnore(group)}>Ignore</button>
            </div>
        </li>
    );
}

/* ── Admin: who may use the agent ── */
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
            setMessage({ kind: "good", text: `${person.email} can now use the email agent.` });
        });
    };

    return (
        <section className="ag-card">
            <div>
                <h2>People who can use it</h2>
                <p className="ag-sec">Their emails are read using your Claude credit, so only add people you know. Google allows fewer than 100.</p>
            </div>
            <form className="ag-row" onSubmit={add}>
                <div className="grow"><input type="email" required aria-label="Email of a JobTrack user" placeholder="friend@example.com" value={email} onChange={e => setEmail(e.target.value)} /></div>
                <button className="ag-btn main" disabled={busy}>Add person</button>
            </form>
            {message && <div className={`ag-msg ${message.kind}`} role="status">{message.text}</div>}
            {people.map(p => (
                <div key={p.user_id} className="ag-row">
                    <span className="grow" style={{ overflowWrap: "anywhere" }}>{p.email}</span>
                    <span className="ag-sec ag-small">{p.monthly_limit} emails a month</span>
                    <button className="ag-btn" disabled={busy} onClick={() => run(() => throwing(supabase.from("email_agent_access").delete().eq("user_id", p.user_id)))}>Remove</button>
                </div>
            ))}
        </section>
    );
}

export default function AgentsPage({ onBack }) {
    const { user, isAdmin } = useAuth();
    const userId = user.id;
    const [status, setStatus] = useState(null);
    const [message, setMessage] = useState(null);
    const [cards, setCards] = useState([]);
    const [suggestions, setSuggestions] = useState([]);
    const [progress, setProgress] = useState(null); // { read, total } while syncing
    const [busy, setBusy] = useState(false);
    const active = useRef(true);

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
        document.documentElement.setAttribute("data-theme", localStorage.getItem("jt-dark") === "1" ? "dark" : "light");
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

    const connect = async () => {
        setBusy(true); setMessage(null);
        try {
            const state = crypto.randomUUID();
            const { url } = await callAgent("connect", { state });
            sessionStorage.setItem("jt-gmail-state", state);
            window.location.assign(url);
        } catch (e) { fail(e); setBusy(false); }
    };

    const disconnect = async () => {
        setBusy(true); setMessage(null);
        try { await callAgent("disconnect"); await loadStatus(); setMessage({ kind: "good", text: "Gmail is disconnected, and JobTrack's access is deleted." }); } catch (e) { fail(e); }
        setBusy(false);
    };

    /* The server reads a few emails per request, so keep asking until none are left */
    const sync = async () => {
        setMessage(null); setProgress({ read: 0, total: null });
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
    const run = async (fn, done) => {
        setBusy(true); setMessage(null);
        try { await fn(); setMessage({ kind: "good", text: done }); } catch (e) { fail(e); }
        await loadReview().catch(fail);
        setBusy(false);
    };

    const working = busy || progress !== null;
    const connected = status?.gmail && !status.needsReconnect;

    return (
        <div className="ag">
            <style>{CSS}</style>
            <main className="ag-wrap">
                <div className="ag-row">
                    <div className="grow"><h1>Agents</h1><p className="ag-sec">Helpers that keep your board up to date.</p></div>
                    <button className="ag-btn" onClick={onBack}>← Back to board</button>
                </div>

                <section className="ag-card">
                    <div className="ag-row">
                        <div className="grow">
                            <h2>Email agent</h2>
                            <p className="ag-sec">Reads your recruitment emails and suggests updates. Nothing changes on your board until you accept it.</p>
                        </div>
                        {connected && <button className="ag-btn main" disabled={working} onClick={sync}>{progress ? "Syncing…" : "Sync"}</button>}
                    </div>

                    {message && <div className={`ag-msg ${message.kind}`} role="status">{message.text}</div>}
                    {progress && (
                        <div role="status">
                            <p className="ag-sec ag-small">{progress.total === null ? "Looking for recruitment emails…" : `Read ${progress.read} of ${progress.total} emails. Keep this page open.`}</p>
                            <div className="ag-bar"><i style={{ width: `${progress.total ? Math.round(100 * progress.read / progress.total) : 4}%` }} /></div>
                        </div>
                    )}

                    {!status && !message && <p className="ag-sec">Loading…</p>}
                    {status && !connected && (
                        <>
                            {status.needsReconnect && <div className="ag-msg warn">Access to {status.gmail} has expired. Connect it again to keep syncing.</div>}
                            <ul className="ag-emails">
                                <li>JobTrack can view your email but can't send, change or delete it.</li>
                                <li>It searches for job emails from the last 90 days. Their text is sent to Anthropic's Claude to be read.</li>
                                <li>JobTrack keeps the subject, sender and what was found, not the full email. <a href="/privacy.html" target="_blank" rel="noreferrer">Privacy policy</a></li>
                                <li>Google will say it hasn't verified this app. Choose Advanced, then continue, only if you trust the person who invited you.</li>
                            </ul>
                            <div><button className="ag-btn main" disabled={working} onClick={connect}>Connect Gmail</button></div>
                        </>
                    )}
                    {status?.gmail && (
                        <div className="ag-row ag-small">
                            <span className="ag-sec grow" style={{ overflowWrap: "anywhere" }}>
                                {status.gmail} · {status.lastSyncedAt ? `Last sync ${new Date(status.lastSyncedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "Not synced yet"} · {status.used} of {status.limit} emails this month
                            </span>
                            <button className="ag-btn" disabled={working} onClick={disconnect}>Disconnect</button>
                        </div>
                    )}
                </section>

                {groups.length > 0 && (
                    <section className="ag-card">
                        <div className="ag-row">
                            <h2 className="grow">{current.length ? `${plural(current.length, "update")} to review` : "Nothing new to review"}</h2>
                            {sure.length > 1 && (
                                <button className="ag-btn" disabled={working} onClick={() => run(async () => { for (const g of sure) await accept(g, g.cardId, {}); }, `Accepted ${plural(sure.length, "update")}.`)}>
                                    Accept {sure.length === current.length ? "all" : `the ${sure.length} clear ones`}
                                </button>
                            )}
                        </div>
                        <ul className="ag-list">
                            {current.map(g => (
                                <ReviewItem key={`${g.key}-${g.cardId}`} group={g} cards={cards} gmail={status?.gmail} busy={working}
                                    onAccept={(group, cardId, edits) => run(() => accept(group, cardId, edits), "Your board is updated.")}
                                    onIgnore={(group) => run(() => decide([group], "ignored"), "Ignored.")} />
                            ))}
                        </ul>
                        {nothingNew.length > 0 && (
                            <div className="ag-row">
                                <span className="ag-sec grow">{plural(nothingNew.length, "application")} already up to date on your board.</span>
                                <button className="ag-btn" disabled={working} onClick={() => run(() => decide(nothingNew, "accepted"), "Cleared.")}>Clear</button>
                            </div>
                        )}
                    </section>
                )}

                {isAdmin && <AccessManager userId={userId} />}
            </main>
        </div>
    );
}
