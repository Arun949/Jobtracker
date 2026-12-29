import test from "node:test";
import assert from "node:assert/strict";
import { codeError, readAuthLink, resetEmailError } from "../src/utils/authLinks.js";

test("a reset link is recognised", () => {
    assert.deepEqual(readAuthLink("#access_token=a&refresh_token=b&type=recovery"), { recovery: true, code: null, error: "" });
});

test("JobTrack's own links hand over their code", () => {
    assert.deepEqual(readAuthLink("#token_hash=abc&type=recovery"), { recovery: true, code: { token_hash: "abc", type: "recovery" }, error: "" });
    assert.deepEqual(readAuthLink("#token_hash=abc&type=email"), { recovery: false, code: { token_hash: "abc", type: "email" }, error: "" });
});

test("codes of any other kind are left alone", () => {
    for (const hash of ["#token_hash=abc", "#token_hash=abc&type=email_change", "#token_hash=&type=recovery"])
        assert.deepEqual(readAuthLink(hash), { recovery: false, code: null, error: "" });
});

test("a refused code is explained", () => {
    assert.match(codeError({ code: "otp_expired", status: 403 }), /expired or was already used/);
    assert.match(codeError({ status: 429 }), /Wait a minute/);
    assert.match(codeError(new Error("network")), /didn't work/);
});

test("other links and plain addresses are not resets", () => {
    for (const hash of [undefined, "", "#", "#access_token=a&type=magiclink", "#access_token=a", "#type=recovery"])
        assert.deepEqual(readAuthLink(hash), { recovery: false, code: null, error: "" });
});

test("a dead link says so, and never opens the new password screen", () => {
    const expired = readAuthLink("#error=access_denied&error_code=otp_expired&error_description=x&sb=");
    assert.equal(expired.recovery, false);
    assert.match(expired.error, /expired or was already used/);
    const other = readAuthLink("#error=server_error&type=recovery&access_token=a");
    assert.equal(other.recovery, false);
    assert.match(other.error, /didn't work/);
});

test("email failures are explained in plain words", () => {
    assert.match(resetEmailError({ status: 429, message: "x" }), /Too many/);
    assert.match(resetEmailError({ code: "over_email_send_rate_limit" }), /Too many/);
    assert.match(resetEmailError({ code: "email_address_not_authorized", status: 400 }), /couldn't send/);
    assert.match(resetEmailError({ status: 500, message: "Error sending recovery email" }), /couldn't send/);
    assert.equal(resetEmailError({ status: 400, message: "Bad email" }), "Bad email");
});
