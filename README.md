# app-feedback

Takes feedback from my apps over HTTPS and emails it to me through [Resend](https://resend.com). No website, no database, nothing stored.

Live at `https://app-feedback.romitraj.dev`.

## API

`POST /<app>` with a JSON body (at most 8 KB):

| Field                          | Required | Notes                                                               |
| ------------------------------ | -------- | ------------------------------------------------------------------- |
| `message`                      | yes      | Trimmed, 1 to 2,000 characters                                      |
| `appVersion`                   | yes      | Up to 100 characters                                                |
| `email`                        | no       | Becomes Reply-To if valid; shown in the body as not valid otherwise |
| `androidVersion`, `iosVersion` | no       | Device fields, up to 100 characters                                 |

Answers: `204` sent, `400` bad input, `404` unknown app or path, `413` body over 8 KB, `429` over the limit, `502` email failed.

Limits per app, in memory (reset on restart): 5 per IP per hour (IP from `CF-Connecting-IP`), 50 per rolling 24 hours.

## Adding an app

Add one line to `src/apps.ts`: the URL slug and the display name. The slug is also the Resend tag `app=<slug>`, so use only lowercase letters, digits and dashes. A new device field (for example `macosVersion`) goes in `devices` in `src/feedback.ts`.

## Running

Needs [Vite+](https://viteplus.dev) (`vp`), which provides Node and pnpm from `package.json`.

```sh
vp install
cp .env.example .env   # fill in the values
node --env-file=.env src/server.ts
```

Environment variables: `RESEND_API_KEY`, `FEEDBACK_FROM` (a sender address on a domain verified in Resend), `FEEDBACK_TO`, and optionally `PORT` (default 3000). The server refuses to start if one is missing or not valid.

Check everything (format, lint, types, tests): `pnpm verify`.

## Maintenance

- **Update:** `vp update --latest`, read the changelog of any major version jump, then `pnpm verify` and `pnpm audit`. pnpm skips releases younger than a day on purpose.
- **Node:** the version is pinned in `engines.node` in `package.json`; Vite+ and Railpack both read it.
- **Deploy:** pushing `main` deploys through Dokploy. Railpack builds from the repo; the start command is `node src/server.ts` (Node runs the TypeScript directly), set in `railpack.json`.
- **Check after deploy:** a `POST` to `/been-a-while` returns `204` and the email arrives. Logs only ever show startup and `send failed: <error name>`.
- **Dependabot** opens weekly update PRs and security alerts.
- **Feedback stops arriving:** check the Resend dashboard (Emails), the Dokploy logs for `send failed`, and Cloudflare Security Events for challenges or blocks on `app-feedback.romitraj.dev`. The app treats anything but `2xx` as not sent and keeps the user's text.
