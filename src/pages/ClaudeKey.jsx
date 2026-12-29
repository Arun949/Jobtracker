import { useState } from "react";
import { SecretInput } from "../ui/parts";

/* ── The Claude key that reads this person's emails ──
   `onChange` reloads the page's status and shows what happened: this panel moves once a key is added. */
export default function ClaudeKeyPanel({ status, busy, callAgent, onChange }) {
    const { keyHint, shared } = status;
    const [editing, setEditing] = useState(false);
    const [key, setKey] = useState("");
    const [message, setMessage] = useState(null);
    const [working, setWorking] = useState(false);
    const off = busy || working;
    const open = editing || (!keyHint && !shared);

    const run = async (fn, done) => {
        setWorking(true); setMessage(null);
        try { await fn(); setEditing(false); await onChange(done); }
        catch (e) { setMessage({ kind: "bad", text: e.message }); }
        setWorking(false);
    };
    const save = (e) => {
        e.preventDefault();
        run(async () => { await callAgent("saveKey", { key }); setKey(""); }, "Your key works and is saved.");
    };

    return (
        <section className="panel block">
            <div>
                <h2>{open && !keyHint ? "Add your Claude API key" : "Claude API key"}</h2>
                <p className="muted">Claude reads your job emails and works out what they say. {shared && !keyHint ? "You're using JobTrack's own key, so you don't need to add one." : "This is charged to your own Claude account."}</p>
            </div>
            {message && <div className={`notice ${message.kind}`} role="status">{message.text}</div>}
            {open ? (
                <>
                    <ol className="points">
                        <li>Open the <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">Claude Console</a>, create an account and add a little credit. A Claude.ai subscription doesn't include API credit.</li>
                        <li>Create an API key called JobTrack, and set a low monthly spend limit.</li>
                        <li>Paste the key here. JobTrack stores it encrypted and never shows it again.</li>
                    </ol>
                    <form className="row wrap" onSubmit={save}>
                        <div className="grow" style={{ minWidth: 220 }}><SecretInput label="Claude API key" required placeholder="sk-ant-…" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} /></div>
                        <button className="btn primary" disabled={off || !key.trim()}>{working ? "Checking…" : "Save key"}</button>
                        {editing && <button type="button" className="btn" disabled={off} onClick={() => { setEditing(false); setKey(""); setMessage(null); }}>Cancel</button>}
                    </form>
                </>
            ) : (
                <div className="row wrap small">
                    <span className="muted grow">{keyHint ? `Your key ending in ${keyHint}` : "JobTrack's key"}</span>
                    <button className="btn sm" disabled={off} onClick={() => { setEditing(true); setMessage(null); }}>{keyHint ? "Replace" : "Use my own key"}</button>
                    {keyHint && <button className="btn sm" disabled={off} onClick={() => run(() => callAgent("removeKey"), "Your key is deleted from JobTrack. You can also delete it in the Claude Console.")}>Remove</button>}
                </div>
            )}
        </section>
    );
}
