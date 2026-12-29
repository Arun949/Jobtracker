import { useState } from "react";
import { CircleAlert, MailCheck } from "lucide-react";
import { useAuth } from "../AuthContext";
import { BrandMark, Dot, statusLabel } from "../ui/parts";

/* A small picture of the board, with blank lines where a person's own jobs would be */
const DEMO = [["saved", [70, 52]], ["applied", [84, 60, 74]], ["interview", [66]], ["offer", [78]]];
const Demo = () => (
  <div className="demo" aria-hidden="true">
    {DEMO.map(([status, widths]) => (
      <div key={status} className="column">
        <div className="column-head"><Dot status={status} />{statusLabel(status)} <span className="count">{widths.length}</span></div>
        {widths.map((w, i) => (
          <div key={i} className="job">
            <div className="row" style={{ gap: 10 }}>
              <span className="avatar" style={{ "--c": `var(--${status})`, width: 30, height: 30 }} />
              <div className="grow" style={{ display: "grid", gap: 7 }}><div className="line" style={{ width: `${w}%`, background: "var(--line-strong)" }} /><div className="line" style={{ width: `${w + 14}%` }} /></div>
            </div>
          </div>
        ))}
      </div>
    ))}
  </div>
);

export default function AuthPage() {
  const { signIn, signUp, signInWithMagicLink, signInWithGoogle } = useAuth();

  const [mode, setMode] = useState("signin"); // "signin" | "signup"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const reset = () => { setError(""); setSuccess(""); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); reset();

    const { data, error: err } = mode === "signin"
      ? await signIn(email, password)
      : await signUp(email, password, name);

    setLoading(false);
    if (err) {
      setError(err.message);
    } else if (mode === "signup" && !data.session) {
      // No session yet means this project requires email confirmation.
      // Otherwise the user is already signed in and goes straight to the board.
      setSuccess("Check your email to confirm your account, then sign in.");
      setMode("signin");
    }
    // on sign-in success, AuthContext updates user → App re-renders to BoardPage
  };

  const handleMagicLink = async () => {
    if (!email) { setError("Enter your email first."); return; }
    setLoading(true); reset();
    const { error: err } = await signInWithMagicLink(email);
    setLoading(false);
    if (err) setError(err.message);
    else setSuccess("We sent you a sign-in link. Check your inbox.");
  };

  const handleGoogleSignIn = async () => {
    reset();
    const { error: err } = await signInWithGoogle();
    if (err) setError(err.message);
    // on success, Supabase redirects to Google then back — no local state change needed here
  };

  const isSignIn = mode === "signin";

  return (
    <div className="auth">
      <main className="auth-main">
        <div className="brand"><BrandMark />JobTrack</div>

        <div className="auth-form">
          <div>
            <h1>{isSignIn ? "Welcome back" : "Create your account"}</h1>
            <p className="muted" style={{ marginTop: 4 }}>
              {isSignIn ? "New to JobTrack? " : "Already have an account? "}
              <button type="button" className="text-btn" onClick={() => { setMode(isSignIn ? "signup" : "signin"); reset(); }}>
                {isSignIn ? "Create an account" : "Sign in"}
              </button>
            </p>
          </div>

          {error && <div className="notice bad" role="alert"><CircleAlert size={16} /><span className="break">{error}</span></div>}
          {success && <div className="notice good" role="status"><MailCheck size={16} />{success}</div>}

          <form onSubmit={handleSubmit}>
            {!isSignIn && (
              <label className="field"><span className="label">Full name</span>
                <input className="input" type="text" required value={name} onChange={e => setName(e.target.value)} autoComplete="name" />
              </label>
            )}
            <label className="field"><span className="label">Email</span>
              <input className="input" type="email" required placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
            </label>
            <label className="field"><span className="label">Password</span>
              <input className="input" type="password" required placeholder={isSignIn ? "" : "At least 6 characters"} value={password} onChange={e => setPassword(e.target.value)}
                minLength={6} autoComplete={isSignIn ? "current-password" : "new-password"} />
            </label>
            <button className="btn primary" type="submit" disabled={loading}>{loading ? "Please wait…" : isSignIn ? "Sign in" : "Create account"}</button>
            {isSignIn && <button type="button" className="btn quiet" onClick={handleMagicLink} disabled={loading}>Email me a sign-in link</button>}
          </form>
          {/* Kept for people whose account was made with Google; new accounts use a password */}
          {isSignIn && <p className="muted small">Joined with Google? <button type="button" className="text-btn" onClick={handleGoogleSignIn} disabled={loading}>Sign in with Google</button></p>}
        </div>

        <p className="faint small"><a href="/about.html">About</a> · <a href="/privacy.html">Privacy</a></p>
      </main>

      <aside className="auth-side">
        <div>
          <h2>Know where every application <em>stands.</em></h2>
          <p>Keep your jobs, deadlines and documents on one board, from the day you save them to the day you hear back.</p>
        </div>
        <div className="demo-frame" aria-hidden="true"><div className="demo-title">My job tracker</div><Demo /></div>
      </aside>
    </div>
  );
}
