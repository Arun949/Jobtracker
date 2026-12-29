# Email agent: setup

The email agent reads recruitment emails from Gmail and suggests updates to the board. It needs a one-time setup.
Never put the keys below in this repository or in a chat. They belong only in Supabase.

## 1. Google: allow JobTrack to read Gmail

In [Google Cloud](https://console.cloud.google.com):

1. Create a new project called `JobTrack`.
2. Open **APIs & Services → Library**, search for **Gmail API** and click **Enable**.
3. Open **Google Auth Platform** and click **Get started**. App name `JobTrack`, audience **External**.
4. Under **Data Access**, add the scope `https://www.googleapis.com/auth/gmail.readonly`.
5. Under **Clients**, create a client of type **Web application**. Add this **Authorised redirect URI**, exactly:

   ```
   https://jobtrack.arunkumaraluru.dev/gmail-callback.html
   ```

6. Keep the **Client ID** and **Client secret** open for step 3.
7. After the site with `about.html` and `privacy.html` is live, open **Branding** and fill in:
   - Application home page: `https://jobtrack.arunkumaraluru.dev/about.html`
   - Privacy policy link: `https://jobtrack.arunkumaraluru.dev/privacy.html`
   - Developer contact: your email address

   Don't upload a logo, because that starts Google's verification.
8. Under **Audience**, click **Publish app**. Until then, only people listed there as **Test users** can connect. You don't need to submit it for verification while fewer than 100 people you know use it. In "Testing" mode, everyone would have to reconnect Gmail every 7 days.

People will see "Google hasn't verified this app" when they connect. That is expected.

## 2. Claude: create a key

In the [Claude Console](https://platform.claude.com):

1. Create an API key called `JobTrack`.
2. Lower the monthly spend limit to $5.

## 3. Supabase: add the three keys

Open the project, then **Edge Functions → Secrets**, and add:

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | Client ID from step 1 |
| `GOOGLE_CLIENT_SECRET` | Client secret from step 1 |
| `ANTHROPIC_API_KEY` | Key from step 2 |

`ANTHROPIC_API_KEY` is only used for admins and people you invite. If the site ever moves to another address, also add `APP_URL` with the new address, and add the new redirect URI in Google.

## 4. Supabase: create the tables

Open **SQL Editor**, paste all of `schema_v9_email_agent.sql` and click **Run**. Then do the same with `schema_v10_claude_keys.sql`.
Run these before step 5: the server part needs the tables.
If Supabase shows "Potential issue detected", click **Run query** as well. Running the script twice is harmless.

## 5. Put the server part online

From this folder:

```bash
npx supabase login
```

```bash
npx supabase functions deploy email-agent --use-api --project-ref doqcbbkspkmbzmoagawd
```

## 6. Let other people use it

Anyone can create an account with an email and password. On the **Email agent** page they add their own Claude API key and connect their own Gmail, so it costs you nothing.
To pay for someone yourself, open **Email agent** as an admin and add them under **People who use your Claude credit** (500 emails a month each). Admins use your key too.

Google allows fewer than 100 people to connect Gmail while the app is unverified.

## If something goes wrong

| Message | What to do |
|---|---|
| The email agent isn't set up on the server yet | Check steps 3 and 5 |
| Your Claude API key isn't working any more | That person adds a new key on the Email agent page |
| Google shows `redirect_uri_mismatch` | The redirect URI in step 1 must match exactly |
| Gmail access has expired | Click **Connect Gmail** again |
| Claude refused the request | Add credit, or raise the spend limit, in the Claude Console |

## Password reset emails

"Forgot your password?" and "Email me a sign-in link" need a real email service. Supabase's built-in one only delivers to members of your Supabase organisation, so friends never get those emails.

1. Create a free account at [resend.com](https://resend.com). Under **Domains**, add `arunkumaraluru.dev` and copy the DNS records it shows into your domain's DNS settings. Wait until it says **Verified**.
2. Under **API Keys**, create a key with **Sending access** only.
3. In Supabase, open **Authentication → Emails → SMTP Settings**, turn on custom SMTP and fill in:

| Field | Value |
|---|---|
| Sender email | `jobtrack@arunkumaraluru.dev` |
| Sender name | `JobTrack` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | the key from step 2 |

4. In **Authentication → URL Configuration**, check that the Site URL is `https://jobtrack.arunkumaraluru.dev`.

### Email wording

In **Authentication → Emails → Templates**, replace the two emails below. They say who sent them and why, and link straight to JobTrack. Supabase's own versions are vague and link to `supabase.co`, which Gmail can mark as dangerous.

**Reset password.** Subject: `Choose a new JobTrack password`

```html
<p>Hello,</p>
<p>You asked to choose a new password for your JobTrack account ({{ .Email }}).</p>
<p><a href="https://jobtrack.arunkumaraluru.dev/#token_hash={{ .TokenHash }}&type=recovery">Choose a new password on jobtrack.arunkumaraluru.dev</a></p>
<p>The link works once and expires soon. If you didn't ask for this, ignore this email: your password stays the same.</p>
<p>JobTrack is a job application tracker made by Arunkumar Aluru.<br>https://arunkumaraluru.dev</p>
```

**Magic link.** Subject: `Your JobTrack sign-in link`

```html
<p>Hello,</p>
<p>You asked for a link to sign in to JobTrack as {{ .Email }}.</p>
<p><a href="https://jobtrack.arunkumaraluru.dev/#token_hash={{ .TokenHash }}&type=email">Sign in on jobtrack.arunkumaraluru.dev</a></p>
<p>The link works once and expires soon. If you didn't ask for this, ignore this email.</p>
<p>JobTrack is a job application tracker made by Arunkumar Aluru.<br>https://arunkumaraluru.dev</p>
```

Publish the website before changing these: older versions of JobTrack don't understand the new links.
