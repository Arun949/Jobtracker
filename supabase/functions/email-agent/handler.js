/* The agent's requests: status, saveKey, removeKey, connect, finish, sync, disconnect.
   Everything it needs is passed in, so the tests can run it without real accounts. */
import { authUrl, exchangeCode, findEmails, getAddress, getEmail, GMAIL_SCOPE, GoogleError, refreshAccess, revoke } from "./gmail.js";
import { checkKey, readEmail } from "./reader.js";

const DEFAULT_APP_URL = "https://internshiptracker-seven.vercel.app";
const BATCH = 8;              // emails per request; the page asks again until none are left
const MAX_ATTEMPTS = 3;       // give up on an email that keeps failing
const ADMIN_LIMIT = 1000;     // emails a month for admins, who need no invitation
const OWN_KEY_LIMIT = 1000;   // emails a month with someone's own key, so a mistake can't run up a big bill
const LOOK_BACK = 30;         // days searched again on every sync
const DAY = 24 * 60 * 60 * 1000;

/* An error whose message is safe and useful to show to the user. */
class AgentError extends Error {
    constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/* ── Gmail tokens and Claude keys are stored encrypted, with a key made from the Google client secret ── */
async function tokenKey(secret) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: new TextEncoder().encode("jobtrack-gmail-token") },
        base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const toB64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function encryptToken(secret, userId, token) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(userId) }, await tokenKey(secret), new TextEncoder().encode(token));
    return `${toB64(iv)}.${toB64(new Uint8Array(data))}`;
}
export async function decryptToken(secret, userId, stored) {
    const [iv, data] = stored.split(".").map(fromB64);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(userId) }, await tokenKey(secret), data));
}

/* Database calls: throw instead of returning an error */
const ok = async (query) => {
    const { data, error } = await query;
    if (error) throw new Error(`Database: ${error.message}`);
    return data;
};

/* A Claude key is tied to its owner and its purpose, so it can't be swapped with a Gmail token */
const keyOwner = (userId) => `claude-key:${userId}`;

/* A problem with the Claude account itself, which would hit every email the same way */
function accountProblem(err, own) {
    if (err?.status === 401 || err?.status === 403) return { code: "claude_key", message: own ? "Your Claude API key isn't working any more. Add a new one, then sync again." : "The Claude API key isn't working. The site owner needs to check it." };
    if (err?.status === 400 || err?.status === 402) return { code: "claude_credit", message: own ? "Claude refused the request. Check the credit balance and spend limit in your Claude Console." : "Claude refused the request. The site owner should check the credit balance and spend limit." };
    if (err?.status === 429 || err?.status >= 500) return { code: "busy", message: "Claude is busy right now." };
    return null;
}

export function createHandler({ env, db, claude: sharedClaude, newClaude, fetch }) {
    const origins = (env.APP_URL || DEFAULT_APP_URL).split(",").map(s => s.trim().replace(/\/+$/, ""));
    const google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
    const ready = Boolean(google.clientId && google.clientSecret);

    async function signedInUser(req) {
        const token = /^Bearer (.+)$/i.exec(req.headers.get("authorization") || "")?.[1];
        const { data } = token ? await db.auth.getUser(token) : {};
        if (!data?.user) throw new AgentError(401, "signed_out", "Please sign in again.");
        return data.user;
    }

    /* Emails a month this person may have read with the site's own Claude key; null = not invited */
    async function sharedLimit(userId) {
        if (!sharedClaude) return null;
        const access = await ok(db.from("email_agent_access").select("monthly_limit").eq("user_id", userId).maybeSingle());
        if (access) return access.monthly_limit;
        const profile = await ok(db.from("profiles").select("is_admin").eq("id", userId).maybeSingle());
        return profile?.is_admin ? ADMIN_LIMIT : null;
    }

    /* Which Claude key reads this person's emails: their own if they added one, else the site's if they're invited */
    async function claudeAccess(userId) {
        const [own, shared] = await Promise.all([
            ok(db.from("claude_keys").select("encrypted_key, hint").eq("user_id", userId).maybeSingle()),
            sharedLimit(userId),
        ]);
        return { own, shared: shared !== null, limit: own ? OWN_KEY_LIMIT : shared };
    }
    async function claudeFor(userId, { own, shared }) {
        if (!own) {
            if (!shared) throw new AgentError(400, "no_key", "Add your Claude API key first.");
            return sharedClaude;
        }
        const key = await decryptToken(google.clientSecret, keyOwner(userId), own.encrypted_key).catch(() => null);
        if (!key) throw new AgentError(400, "claude_key", "Your Claude API key can't be read any more. Please add it again.");
        return newClaude(key);
    }

    /* Companies still expected to answer. Only widens the search, so a problem here doesn't stop a sync. */
    const openCompanies = (userId) => ok(db.from("internship_cards").select("company").eq("user_id", userId).in("status", ["applied", "interview", "offer"]))
        .then(cards => cards.map(c => c.company), err => { console.error("Couldn't read the board:", err.message); return []; });

    const connection = (userId) => ok(db.from("gmail_connections").select("*").eq("user_id", userId).maybeSingle());

    const actions = {
        async status({ user, access }) {
            const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
            const [conn, seen] = await Promise.all([
                connection(user.id),
                db.from("email_agent_seen").select("gmail_id", { count: "exact", head: true })
                    .eq("user_id", user.id).neq("state", "retry").gte("claimed_at", monthStart.toISOString()),
            ]);
            return {
                gmail: conn?.gmail_address || null,
                needsReconnect: conn?.needs_reconnect || false,
                lastSyncedAt: conn?.last_synced_at || null,
                used: seen.count || 0, limit: access.limit,
                keyHint: access.own?.hint || null, // the last four characters; the key itself is never sent back
                shared: access.shared,
            };
        },

        async saveKey({ user, body }) {
            const key = String(body.key || "").trim();
            if (!/^sk-ant-[\w-]{20,300}$/.test(key)) throw new AgentError(400, "bad_key", "That doesn't look like a Claude API key. It starts with sk-ant-.");
            await checkKey(newClaude(key)).catch(err => {
                if (err?.status === 401 || err?.status === 403) throw new AgentError(400, "bad_key", "Claude didn't accept that key. Check that you copied all of it and that it's still active.");
                console.error("Couldn't check a Claude key:", err?.status || "", err?.name);
                throw new AgentError(502, "busy", "Couldn't check the key with Claude just now. Please try again in a minute.");
            });
            const hint = key.slice(-4);
            await ok(db.from("claude_keys").upsert({ user_id: user.id, encrypted_key: await encryptToken(google.clientSecret, keyOwner(user.id), key), hint, created_at: new Date().toISOString() }));
            return { keyHint: hint };
        },

        async removeKey({ user }) {
            await ok(db.from("claude_keys").delete().eq("user_id", user.id));
            return {};
        },

        async connect({ body, redirectUri }) {
            if (!/^[\w-]{20,}$/.test(body.state || "")) throw new AgentError(400, "bad_request", "Please try connecting again.");
            return { url: authUrl({ clientId: google.clientId, redirectUri, state: body.state }) };
        },

        async finish({ user, body, redirectUri }) {
            const tokens = await exchangeCode(fetch, { ...google, redirectUri, code: String(body.code || "") }).catch(err => {
                console.error("Gmail connect failed:", err.message);
                throw new AgentError(400, "connect_failed", "Google didn't accept the connection. Please try again.");
            });
            if (!tokens.scope?.split(" ").includes(GMAIL_SCOPE) || !tokens.refresh_token) {
                throw new AgentError(400, "no_permission", "Gmail access wasn't granted. Connect again and tick the box that lets JobTrack view your email.");
            }
            const address = await getAddress(fetch, tokens.access_token);
            const previous = await connection(user.id);
            await ok(db.from("gmail_connections").upsert({
                user_id: user.id,
                gmail_address: address,
                refresh_token: await encryptToken(google.clientSecret, user.id, tokens.refresh_token),
                needs_reconnect: false,
                last_synced_at: previous?.gmail_address === address ? previous.last_synced_at : null,
            }));
            return { gmail: address };
        },

        async disconnect({ user }) {
            const conn = await connection(user.id);
            if (!conn) return {};
            await ok(db.from("gmail_connections").delete().eq("user_id", user.id));
            // Our copy is gone either way; also ask Google to cancel the permission.
            await decryptToken(google.clientSecret, user.id, conn.refresh_token).then(t => revoke(fetch, t)).catch(() => {});
            return {};
        },

        async sync({ user, access }) {
            const startedAt = new Date();
            const { limit } = access;
            const claude = await claudeFor(user.id, access);
            const conn = await connection(user.id);
            if (!conn) throw new AgentError(400, "not_connected", "Connect Gmail first.");

            const mustReconnect = async () => {
                await ok(db.from("gmail_connections").update({ needs_reconnect: true }).eq("user_id", user.id));
                return new AgentError(400, "reconnect", "Gmail access has expired. Please connect Gmail again.");
            };
            const refreshToken = await decryptToken(google.clientSecret, user.id, conn.refresh_token).catch(() => null);
            if (!refreshToken) throw await mustReconnect();
            const granted = await refreshAccess(fetch, { ...google, refreshToken }).catch(async err => {
                throw err.reason === "invalid_grant" ? await mustReconnect() : err;
            });
            const token = granted.access_token;

            // Look back further than the last sync: a job added since may have older emails. Emails already read aren't read again.
            const since = conn.last_synced_at ? new Date(new Date(conn.last_synced_at) - LOOK_BACK * DAY) : null;
            const ids = await findEmails(fetch, token, since, await openCompanies(user.id));
            const { claimed, waiting, elsewhere, used } = await ok(db.rpc("claim_emails", { p_user: user.id, p_ids: ids, p_batch: BATCH, p_limit: limit }));

            const results = await Promise.all(claimed.map(async ({ id, attempts }) => {
                try {
                    const email = await getEmail(fetch, token, id);
                    return { id, suggestion: await readEmail(claude, email) };
                } catch (err) {
                    if (err instanceof GoogleError) return err.status === 404 ? { id, suggestion: null } : { id, attempts, failed: true };
                    const problem = accountProblem(err, Boolean(access.own));
                    console.error("Couldn't read an email:", err.status || "", err.name, problem?.code || "");
                    return { id, attempts, failed: true, problem };
                }
            }));

            const mark = (list, change) => list.length
                ? ok(db.from("email_agent_seen").update(change).eq("user_id", user.id).in("gmail_id", list.map(r => r.id)))
                : null;
            const read = results.filter(r => !r.failed);
            const found = read.filter(r => r.suggestion).map(r => ({ ...r.suggestion, user_id: user.id }));
            // Save what was found before ticking the emails off, so nothing can be lost in between.
            if (found.length) await ok(db.from("email_suggestions").upsert(found, { onConflict: "user_id,gmail_id", ignoreDuplicates: true }));
            await mark(read, { state: "done" });

            // An account problem isn't the email's fault, so it doesn't use up one of its attempts.
            const failed = results.filter(r => r.failed);
            for (const r of failed.filter(f => f.problem)) await mark([r], { state: "retry", attempts: Math.max(0, r.attempts - 1) });
            await mark(failed.filter(r => !r.problem && r.attempts >= MAX_ATTEMPTS), { state: "done" });
            const again = failed.filter(r => !r.problem && r.attempts < MAX_ATTEMPTS);
            await mark(again, { state: "retry" });

            const problem = failed.find(r => r.problem)?.problem;
            if (problem && problem.code !== "busy") throw new AgentError(502, problem.code, problem.message);

            const left = waiting + again.length + failed.filter(r => r.problem).length;
            const limitReached = left > 0 && claimed.length < BATCH && used >= limit;
            // Only call it complete if no other tab is still reading: its emails could yet need another try.
            if (left === 0 && elsewhere === 0) await ok(db.from("gmail_connections").update({ last_synced_at: startedAt.toISOString() }).eq("user_id", user.id));
            return { read: read.length, found: found.length, left, limitReached, busy: Boolean(problem), used, limit };
        },
    };

    return async function handle(req) {
        const origin = req.headers.get("origin") || "";
        const cors = {
            "Access-Control-Allow-Origin": origins.includes(origin) ? origin : origins[0],
            "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            Vary: "Origin",
        };
        const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
        if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

        try {
            if (!origins.includes(origin)) throw new AgentError(403, "wrong_site", "This site isn't allowed to use the email agent.");
            const user = await signedInUser(req);
            const body = await req.json().catch(() => ({}));
            const action = Object.hasOwn(actions, body.action) ? actions[body.action] : null;
            if (!action) throw new AgentError(400, "bad_request", "Unknown request.");
            if (!ready) throw new AgentError(503, "not_set_up", "The email agent isn't set up yet. The Google keys are still missing.");
            const access = await claudeAccess(user.id);
            return reply(200, await action({ user, access, body, redirectUri: `${origin}/gmail-callback.html` }));
        } catch (err) {
            if (err instanceof AgentError) return reply(err.status, { code: err.code, message: err.message });
            console.error("Email agent error:", err.message);
            return reply(500, { code: "error", message: "Something went wrong. Please try again in a minute." });
        }
    };
}
