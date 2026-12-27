# Better Auth implementation notes

Official sources consulted on 2026-12-27:

- Installation: https://better-auth.com/docs/installation
- Drizzle adapter: https://better-auth.com/docs/adapters/drizzle
- Express integration: https://better-auth.com/docs/integrations/express
- Database schema: https://better-auth.com/docs/concepts/database
- Username plugin: https://better-auth.com/docs/plugins/username
- Rate limit: https://better-auth.com/docs/concepts/rate-limit
- Hooks: https://better-auth.com/docs/concepts/hooks
- 2FA: https://better-auth.com/docs/plugins/2fa

Relevant decisions: use `betterAuth` with `@better-auth/drizzle-adapter` and a MySQL provider; mount the Better Auth Node handler at `/api/auth/*` before body parsing; use `emailAndPassword: { enabled: true }` and the `username()` plugin; enable database-backed rate limiting with stricter custom rules for `/sign-in/email` and `/sign-in/username`. Better Auth stores credential passwords in its account table using its own password hashing and uses an HttpOnly session cookie. The 2FA plugin's documented lockout counter applies to repeated failed 2FA verification, not automatically to password sign-in, so this app uses a server-owned failed-password counter/lockout field and a Better Auth before hook for credential sign-in. No plaintext password, OTP, phone number, document, receipt or QR data is stored.
