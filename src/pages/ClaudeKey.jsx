import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { SecretInput } from "../ui/parts";

const Out = ({ href, children }) => <a className="btn sm" href={href} target="_blank" rel="noreferrer">{children}<ExternalLink size={13} aria-hidden="true" /></a>;

/* ── How to get a key, for someone who has never made one ── */
function KeyGuide() {
    return (
        <>
            <ol className="guide">
                <li>
                    <strong>Create a Claude Console account</strong>
                    <p>This is separate from the Claude chat app. Sign up with your email or Google.</p>
                    <Out href="https://platform.claude.com/">Open Claude Console</Out>
                </li>
                <li>
                    <strong>Add a little credit</strong>
                    <p>On the Billing page, click “Buy credits” and choose a small amount. Leave auto-reload off, so you never pay more than you add.</p>
                    <Out href="https://platform.claude.com/spending/billing">Open Billing</Out>
                </li>
                <li>
                    <strong>Create your key</strong>
                    <p>On the API keys page, click “Create key” and name it JobTrack. If it asks how you want to connect, choose “Somewhere else”.</p>
                    <Out href="https://platform.claude.com/keys/api-keys">Open API keys</Out>
                </li>
                <li>
                    <strong>Copy the key and paste it below</strong>
                    <p>It starts with sk-ant- and is shown only once. If you lose it, create a new one.</p>
                </li>
            </ol>
            <details className="help">
                <summary>What does it cost, and is my key safe?</summary>
                <ul className="points">
                    <li>Most emails cost less than one cent to read. Each email is read once.</li>
                    <li>A Claude Pro subscription doesn't include API credit, so you need to add some even if you have one.</li>
                    <li>JobTrack stores your key encrypted, uses it only to read your job emails, and never shows it again.</li>
                    <li>You can remove the key here, or delete it in the Claude Console, at any time.</li>
                    <li>Never send your key to anyone in a message or a screenshot.</li>
                </ul>
            </details>
        </>
    );
}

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
                    <KeyGuide />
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
