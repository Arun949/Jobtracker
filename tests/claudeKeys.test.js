import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../supabase/functions/email-agent/handler.js";

const SITE = "https://jobs.example", KEY = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz-WXYZ";
const b64 = (s) => Buffer.from(s).toString("base64url");

/* A tiny stand-in for the database, Google and Claude. Users sign in with their id as the token. */
function setup({ admins = [], invited = [], claudeError = {}, shared = true } = {}) {
    const tables = {
        claude_keys: [], gmail_connections: [], email_agent_seen: [], email_suggestions: [], internship_cards: [],
        profiles: ["ann", "bob", "boss"].map(id => ({ id, is_admin: admins.includes(id) })),
        email_agent_access: invited.map(user_id => ({ user_id, monthly_limit: 500 })),
    };
    const from = (name) => {
        const where = []; let op = "select", value;
        const run = () => {
            const rows = tables[name].filter(r => where.every(f => f(r)));
            if (op === "upsert") for (const v of [].concat(value)) { tables[name] = tables[name].filter(r => r.user_id !== v.user_id || (v.gmail_id && r.gmail_id !== v.gmail_id)); tables[name].push({ ...v }); }
            if (op === "update") rows.forEach(r => Object.assign(r, value));
            if (op === "delete") tables[name] = tables[name].filter(r => !rows.includes(r));
            return { data: rows, error: null, count: rows.length };
        };
        const q = {
            select: () => q, neq: () => q, gte: () => q,
            eq: (k, v) => (where.push(r => r[k] === v), q), in: (k, v) => (where.push(r => v.includes(r[k])), q),
            upsert: (v) => (op = "upsert", value = v, q), update: (v) => (op = "update", value = v, q), delete: () => (op = "delete", q),
            maybeSingle: async () => { const r = run(); return { ...r, data: r.data[0] || null }; },
            then: (a, b) => Promise.resolve(run()).then(a, b),
        };
        return q;
    };
    const db = {
        from,
        auth: { getUser: async (id) => ({ data: { user: tables.profiles.some(p => p.id === id) ? { id } : null } }) },
        rpc: async (_, { p_user, p_ids }) => {
            const fresh = p_ids.filter(id => !tables.email_agent_seen.some(s => s.user_id === p_user && s.gmail_id === id && s.state === "done"));
            fresh.forEach(gmail_id => { if (!tables.email_agent_seen.some(s => s.user_id === p_user && s.gmail_id === gmail_id)) tables.email_agent_seen.push({ user_id: p_user, gmail_id, state: "reading" }); });
            return { data: { claimed: fresh.map(id => ({ id, attempts: 1 })), waiting: 0, elsewhere: 0, used: fresh.length }, error: null };
        },
    };
    const used = []; // which key read an email
    const fake = (key) => ({
        models: { retrieve: async () => { if (claudeError.check) throw claudeError.check; } },
        messages: { create: async () => {
            used.push(key);
            if (claudeError.read) throw claudeError.read;
            return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ about_application: true, company: "SAP", status: "applied" }) }] };
        } },
    });
    const searches = []; // what Gmail was asked for
    const google = async (url) => (url.includes("/messages?") && searches.push(new URL(url).searchParams.get("q")), Response.json(
        url.includes("/token") ? { access_token: "a", refresh_token: "r", scope: "https://www.googleapis.com/auth/gmail.readonly" }
            : url.includes("/profile") ? { emailAddress: "me@gmail.com" }
            : url.includes("/messages?") ? { messages: [{ id: "m1" }] }
            : { id: "m1", internalDate: "1797000000000", payload: { mimeType: "text/plain", headers: [], body: { data: b64("Thank you for applying") } } }));
    const handle = createHandler({ env: { APP_URL: SITE, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" }, db, claude: shared ? fake("site") : null, newClaude: fake, fetch: google });
    const ask = async (user, action, extra) => {
        const res = await handle(new Request("https://fn.example", { method: "POST", headers: { origin: SITE, authorization: `Bearer ${user}` }, body: JSON.stringify({ action, ...extra }) }));
        return { status: res.status, ...(await res.json()) };
    };
    return { ask, tables, used, searches };
}

test("a new person adds their own key, and only that key reads their emails", async () => {
    const { ask, tables, used } = setup();
    assert.deepEqual((({ keyHint, shared, limit }) => ({ keyHint, shared, limit }))(await ask("ann", "status")), { keyHint: null, shared: false, limit: null });
    await ask("ann", "finish", { code: "c" });
    assert.equal((await ask("ann", "sync")).code, "no_key");
    assert.deepEqual(used, []); // the site's credit was never touched
    assert.deepEqual(await ask("ann", "saveKey", { key: ` ${KEY}\n` }), { status: 200, keyHint: "WXYZ" });
    assert.equal((await ask("ann", "sync")).found, 1);
    assert.deepEqual(used, [KEY]);
    const status = await ask("ann", "status");
    assert.equal(status.keyHint, "WXYZ");
    assert.ok(!JSON.stringify(status).includes("sk-ant")); // the key is never sent back
    assert.ok(!JSON.stringify(tables).includes(KEY.slice(0, -4))); // nor stored readable
});

test("one person's key is never used for, or shown to, another", async () => {
    const { ask, tables, used } = setup();
    await ask("ann", "saveKey", { key: KEY });
    await ask("bob", "finish", { code: "c" });
    assert.equal((await ask("bob", "status")).keyHint, null);
    assert.equal((await ask("bob", "sync")).code, "no_key");
    // Even a row copied to someone else can't be opened
    tables.claude_keys.push({ ...tables.claude_keys[0], user_id: "bob" });
    assert.equal((await ask("bob", "sync")).code, "claude_key");
    assert.deepEqual(used, []);
    await ask("bob", "removeKey");
    assert.deepEqual(tables.claude_keys.map(k => k.user_id), ["ann"]);
});

test("admins and invited people keep using the site's key, unless they add their own", async () => {
    const { ask, used } = setup({ admins: ["boss"], invited: ["bob"] });
    for (const [who, limit] of [["boss", 1000], ["bob", 500]]) {
        const s = await ask(who, "status");
        assert.deepEqual([s.shared, s.limit], [true, limit]);
        await ask(who, "finish", { code: "c" });
        await ask(who, "sync");
    }
    assert.deepEqual(used, ["site", "site"]);
    await ask("bob", "saveKey", { key: KEY });
    assert.equal((await ask("bob", "status")).limit, 1000);
    await ask("bob", "removeKey");
    assert.equal((await ask("bob", "status")).shared, true);
});

test("without a site key, everyone needs their own", async () => {
    const { ask } = setup({ admins: ["boss"], shared: false });
    assert.deepEqual([(await ask("boss", "status")).shared, (await ask("boss", "status")).limit], [false, null]);
});

test("a wrong key is refused and not stored", async () => {
    const bad = setup({ claudeError: { check: Object.assign(new Error(), { status: 401 }) } });
    assert.match((await bad.ask("ann", "saveKey", { key: KEY })).message, /didn't accept/);
    const down = setup({ claudeError: { check: Object.assign(new Error(), { status: 529 }) } });
    assert.equal((await down.ask("ann", "saveKey", { key: KEY })).code, "busy");
    assert.match((await setup().ask("ann", "saveKey", { key: "hello" })).message, /sk-ant-/);
    assert.equal(bad.tables.claude_keys.length + down.tables.claude_keys.length, 0);
});

test("problems with someone's own key are theirs to fix", async () => {
    for (const [status, code] of [[401, "claude_key"], [400, "claude_credit"]]) {
        const { ask, tables } = setup({ claudeError: { read: Object.assign(new Error(), { status }) } });
        await ask("ann", "saveKey", { key: KEY }); await ask("ann", "finish", { code: "c" });
        const r = await ask("ann", "sync");
        assert.equal(r.code, code);
        assert.match(r.message, /your claude/i);
        assert.equal(tables.email_agent_seen[0].state, "retry"); // read again after the fix
    }
});

test("signed-out visitors get nothing", async () => {
    assert.equal((await setup().ask("stranger", "saveKey", { key: KEY })).status, 401);
});

test("a sync also looks for companies on this person's board, and emails from the last month", async () => {
    const { ask, tables, used, searches } = setup({ admins: ["boss"] });
    tables.internship_cards.push(
        { user_id: "boss", company: "Armature", status: "applied" },
        { user_id: "boss", company: "Closed Ltd", status: "rejected" },
        { user_id: "ann", company: "Private GmbH", status: "applied" });
    await ask("boss", "finish", { code: "c" });
    assert.equal((await ask("boss", "sync")).found, 1);
    const all = searches.join(" ");
    assert.ok(all.includes('subject:"Armature" from:"Armature"'));
    assert.ok(!all.includes("Closed") && !all.includes("Private"));
    assert.equal(used.length, 1); // found by both searches, read once

    const last = new Date(tables.gmail_connections[0].last_synced_at);
    await ask("boss", "sync");
    const after = Number(/after:(\d+)/.exec(searches.at(-1))[1]) * 1000;
    assert.equal(Math.round((last - after) / 864e5), 30);
    assert.equal(used.length, 1); // not paid for twice
});
