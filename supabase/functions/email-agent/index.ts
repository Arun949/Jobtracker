// JobTrack email agent: runs on Supabase, so no key ever reaches the browser.
// Secrets to set (Supabase → Edge Functions → Secrets):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
//   ANTHROPIC_API_KEY — used for admins and invited people; everyone else adds their own in the app
// Optional: APP_URL — comma-separated site addresses allowed to use it.
import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import { createClient } from "npm:@supabase/supabase-js@2.98.0";
import { createHandler } from "./handler.js";

const env = Deno.env.toObject();
const newClaude = (apiKey: string) => new Anthropic({ apiKey, timeout: 40_000 });

Deno.serve(createHandler({
    env,
    db: createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }),
    claude: env.ANTHROPIC_API_KEY ? newClaude(env.ANTHROPIC_API_KEY) : null,
    newClaude,
    fetch,
}));
