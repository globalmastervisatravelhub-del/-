// Safe seed: binds OWNER_ADMIN_EMAIL + OWNER_ADMIN_HANDLE to role ADMIN.
// No plaintext password is stored or accepted here. The owner creates the
// account through the normal sign-up flow (email + username + password,
// hashed by Better Auth); the database hook in server/_core/auth.ts then
// grants ADMIN only when BOTH values match this binding row.
// Usage:  DATABASE_URL=... node db/seed-admin.mjs
// Optional overrides: ADMIN_EMAIL=... ADMIN_HANDLE=...
import mysql from "mysql2/promise";

const email = (process.env.ADMIN_EMAIL ?? process.env.OWNER_ADMIN_EMAIL ?? "ayanahmedhasan9@gmail.com").trim().toLowerCase();
const username = (process.env.ADMIN_HANDLE ?? process.env.OWNER_ADMIN_HANDLE ?? "33228800A").trim().toLowerCase();
const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is required"); process.exit(1); }
if (!email || !username) { console.error("ADMIN_EMAIL and ADMIN_HANDLE are required"); process.exit(1); }

const conn = await mysql.createConnection(url);
await conn.query(
  "INSERT INTO `admin_identity_bindings` (`email`, `username`, `role`) VALUES (?, ?, 'ADMIN') ON DUPLICATE KEY UPDATE `role` = 'ADMIN'",
  [email, username]
);
const [rows] = await conn.query("SELECT `email`, `username`, `role` FROM `admin_identity_bindings` WHERE `email` = ? AND `username` = ?", [email, username]);
console.log("Admin binding ready:", rows[0]);
console.log("Next: sign up with this exact email + username in the app. Do NOT put any real password in this script, .env.example, logs, or ZIP.");
await conn.end();
