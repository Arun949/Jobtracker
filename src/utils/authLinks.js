// Links in JobTrack's emails (reset password, sign in) come back with their result after the "#".

/** What the address says about an email link: a password reset, a dead link, or nothing. */
export function readAuthLink(hash = "") {
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    if (params.get("error") || params.get("error_code")) {
        const expired = params.get("error_code") === "otp_expired";
        return {
            recovery: false,
            error: expired
                ? "That link has expired or was already used. Ask for a new one below."
                : "That link didn't work. Ask for a new one below.",
        };
    }
    return { recovery: params.get("type") === "recovery" && params.has("access_token"), error: "" };
}

/** Plain words for the ways sending a reset email can fail. */
export function resetEmailError(err) {
    if (err?.code === "over_email_send_rate_limit" || err?.status === 429)
        return "Too many emails were asked for. Wait a while, then try again.";
    if (err?.code === "email_address_not_authorized" || err?.status >= 500)
        return "JobTrack couldn't send the email. Tell the person who shared JobTrack with you.";
    return err?.message || "Something went wrong. Please try again.";
}
