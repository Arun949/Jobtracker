// JobTrack email agent: runs on Supabase, so the Google and Claude keys never reach the browser.
// Secrets to set (Supabase → Edge Functions → Secrets):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ANTHROPIC_API_KEY
// Optional: APP_URL — comma-separated site addresses allowed to use it.
import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import { createClient } from "npm:@supabase/supabase-js@2.98.0";
import { createHandler } from "./handler.js";

const env = Deno.env.toObject();

Deno.serve(createHandler({
    env,
    db: createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }),
    claude: env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 40_000 }) : null,
    fetch,
}));
