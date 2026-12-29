// Links in JobTrack's emails (reset password, sign in) carry their details after the "#",
// which browsers never send to a server.
//   #token_hash=…&type=…     JobTrack's own links: a one-time code still to be checked
//   #access_token=…&type=…   links that went through Supabase first, already checked
//   #error=…                 links Supabase turned down

const EXPIRED = "That link has expired or was already used. Ask for a new one below.";
const BROKEN = "That link didn't work. Ask for a new one below.";
const CODE_TYPES = ["recovery", "email"]; // reset password, sign in

/** What the address says about an email link: a password reset, a code to check, a dead link, or nothing. */
export function readAuthLink(hash = "") {
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    if (params.get("error") || params.get("error_code")) {
        return { recovery: false, code: null, error: params.get("error_code") === "otp_expired" ? EXPIRED : BROKEN };
    }
    const type = params.get("type"), token_hash = params.get("token_hash");
    const code = token_hash && CODE_TYPES.includes(type) ? { token_hash, type } : null;
    return { recovery: type === "recovery" && (!!code || params.has("access_token")), code, error: "" };
}

/** Plain words for a one-time code that Supabase turned down. */
export function codeError(err) {
    if (err?.code === "otp_expired") return EXPIRED;
    if (err?.status === 429) return "Too many tries. Wait a minute, then open the link again.";
    return BROKEN;
}

/** Plain words for the ways sending a reset email can fail. */
export function resetEmailError(err) {
    if (err?.code === "over_email_send_rate_limit" || err?.status === 429)
        return "Too many emails were asked for. Wait a while, then try again.";
    if (err?.code === "email_address_not_authorized" || err?.status >= 500)
        return "JobTrack couldn't send the email. Tell the person who shared JobTrack with you.";
    return err?.message || "Something went wrong. Please try again.";
}
