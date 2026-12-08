# Abuse reports

How anyone reports an item, and how the operator acts on it. The operator's SQL is in the runbook, [operations.md](../operations.md). Decisions and their reasons are in [decisions.md](../decisions.md).

## Abuse handling

`/report` (public) is the Report Abuse form, prefilled from `?key=`.

- Report form: honeypot field and an in-memory per-IP rate limit (5 per hour, then 429, `too_many_reports`). An invalid report answers 400, `report_invalid`, with the zod `issues` next to the code. The IP comes from `X-Real-IP`, which the reverse proxy sets to the visitor's address (restored from the CDN's header when there is one), with the socket address as fallback.

1. Anyone can report through `/report`. The report is stored in `reports`, and an email goes to `NUXT_ABUSE_NOTIFY_TO` through Resend's HTTP API (Nitro `$fetch`, no SDK). Without `NUXT_EMAIL_API_KEY`, the email is only logged (dev, tests) and `notified_at` stays null. Reports are deleted after 90 days by the hourly `reports:purge` task, as the Privacy Policy promises.
2. The operator acts with SQL on the VPS: set `items.disabled_at`, set `users.banned_at`. The runbook ([docs/operations.md](../operations.md)) holds the snippets.

## Data model

`reports` (#22): `id`, `item_key` (free text, not a FK), `reason`, `details`, `reporter_email` (optional), `created_at`, `notified_at`. No IP addresses are stored.
