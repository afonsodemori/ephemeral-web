# Accounts: sign-in, users and admins

How people sign in, what is stored about them, bans and the admin role. Decisions and their reasons are in [decisions.md](../decisions.md).

## Auth

- nuxt-auth-utils, Google OAuth with scopes **`openid profile`** (no email). The account is identified by Google's `sub`, never by email. Google also sends the name, which is never read. One OAuth client per environment, since the redirect URIs differ (`<app URL>/auth/google`; [deployment.md](../deployment.md#google-oauth-clients)).
- Session: `{ user: { publicId, avatarUrl } }`, sealed cookie, host-only on the app host. The avatar URL lives only here, never in the DB. The internal `users.id` never reaches the browser.
- The header shows the avatar only; the account menu shows `Account <publicId>`, which users quote in privacy requests.
- The users row is upserted on login. Banned users (`banned_at` set) can't log in, and `requireUser()` checks the ban on every create or delete, because sealed sessions can't be revoked (403, `account_banned`).
- Admin: `isAdmin()` reads `NUXT_ADMIN_USERS` (`provider:id` entries, e.g. `google:1102…`). Admins:
  - are exempt from the create quota ([items.md](items.md#limits));
  - get longer expiry options, up to a year or never ([items.md](items.md#limits));
  - may choose a custom key from 1 character, where users need 6 ([items.md](items.md#keys));
  - may upload files, which only admins can do until #78 ([files.md](files.md#owner-decisions)).

## Data model

`users` (#54): `id` integer PK (AUTOINCREMENT, never reused, internal only), `public_id` (random base62, 10 chars, unique: the account number users and the operator see), `provider` (`google`), `provider_user_id` (text: Google's `sub`), unique (`provider`, `provider_user_id`), `created_at`, `last_login_at`, `banned_at`. No name, email or avatar.
