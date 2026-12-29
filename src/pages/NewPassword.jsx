import { useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useAuth } from "../AuthContext";
import { BrandMark, SecretInput } from "../ui/parts";

/* Shown after someone opens the reset link from their email */
export default function NewPassword() {
  const { user, updatePassword, finishRecovery, signOut } = useAuth();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password !== again) { setError("The two passwords don't match."); return; }
    setLoading(true); setError("");
    const { error: err } = await updatePassword(password);
    setLoading(false);
    if (err) setError(err.message);
    else setDone(true);
  };

  return (
    <div className="auth">
      <main className="auth-main">
        <div className="brand"><BrandMark />JobTrack</div>

        <div className="auth-form">
          <div>
            <h1>{done ? "Password changed" : "Choose a new password"}</h1>
            <p className="muted break" style={{ marginTop: 4 }}>For {user.email}</p>
          </div>

          {error && <div className="notice bad" role="alert"><CircleAlert size={16} /><span className="break">{error}</span></div>}

          {done ? (
            <>
              <div className="notice good" role="status"><CircleCheck size={16} />Use your new password next time you sign in.</div>
              <button type="button" className="btn primary" onClick={finishRecovery}>Go to my board</button>
            </>
          ) : (
            <form onSubmit={handleSubmit}>
              {/* Lets password managers save the new password against the right account */}
              <input type="email" value={user.email} autoComplete="username" readOnly hidden />
              <label className="field"><span className="label">New password</span>
                <SecretInput label="New password" required minLength={6} placeholder="At least 6 characters" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" />
              </label>
              <label className="field"><span className="label">New password again</span>
                <SecretInput label="New password again" required minLength={6} value={again} onChange={e => setAgain(e.target.value)} autoComplete="new-password" />
              </label>
              <button className="btn primary" type="submit" disabled={loading}>{loading ? "Please wait…" : "Save new password"}</button>
              <button type="button" className="btn quiet" onClick={signOut} disabled={loading}>Cancel and sign out</button>
            </form>
          )}
        </div>

        <p className="faint small"><a href="/about.html">About</a> · <a href="/privacy.html">Privacy</a></p>
      </main>
    </div>
  );
}
