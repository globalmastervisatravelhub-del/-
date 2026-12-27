import { bigint, boolean, float, index, int, mysqlEnum, mysqlTable, text, timestamp, unique, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  /** Current Manus team role, separate from this site's role. */
  teamRole: varchar("teamRole", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  status: mysqlEnum("status", ["active", "suspended"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** Virtual-points wallet — one row per user. Points only, never real money. */
export const wallets = mysqlTable("wallets", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  balance: int("balance").notNull().default(1000),
  lastRefillDate: varchar("lastRefillDate", { length: 10 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Wallet = typeof wallets.$inferSelect;

/** Append-only virtual wallet ledger. Wallet balance is a cached projection; every change is recorded here. */
export const walletLedger = mysqlTable("wallet_ledger", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  entryType: mysqlEnum("entryType", ["DEBIT", "CREDIT", "BONUS", "ADJUSTMENT", "LOCK", "UNLOCK"]).notNull(),
  amountPoints: int("amountPoints").notNull(),
  balanceAfter: int("balanceAfter").notNull(),
  reference: varchar("reference", { length: 96 }).notNull(),
  note: varchar("note", { length: 240 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type WalletLedgerEntry = typeof walletLedger.$inferSelect;

/** Every settled game round. */
export const gameRounds = mysqlTable("game_rounds", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  game: varchar("game", { length: 32 }).notNull(),
  stake: int("stake").notNull(),
  payout: int("payout").notNull().default(0),
  detail: text("detail"),
  /** Optional client-supplied idempotency key; duplicate retries cannot create a second round. */
  roundKey: varchar("roundKey", { length: 128 }).unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type GameRound = typeof gameRounds.$inferSelect;

/** Open blackjack hand, persisted so an interrupted hand can be resumed. */
export const blackjackHands = mysqlTable("blackjack_hands", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  stake: int("stake").notNull(),
  profitFactor: float("profitFactor").notNull().default(1),
  playerCards: text("playerCards").notNull(),
  dealerCards: text("dealerCards").notNull(),
  deck: text("deck").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type BlackjackHand = typeof blackjackHands.$inferSelect;

/** Single global public settings row; ID 1 is managed by the settings service. */
export const arcadeSettings = mysqlTable("arcade_settings", {
  id: int("id").primaryKey(),
  settingsJson: text("settingsJson").notNull(),
  updatedBy: int("updatedBy").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ArcadeSettingsRecord = typeof arcadeSettings.$inferSelect;

/**
 * Manual TrxID deposit/withdraw REVIEW requests (virtual points only).
 * No payment provider, personal number, PIN/OTP or document data is stored.
 * `trxId` is globally unique (normalized) so a reference can never be reused.
 * Balance changes happen only when an admin approves (see server/payments).
 */
export const paymentRequests = mysqlTable("payment_requests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  type: mysqlEnum("type", ["DEPOSIT", "WITHDRAW"]).notNull(),
  channel: mysqlEnum("channel", ["BKASH", "NAGAD", "ROCKET", "BANK", "CARD", "OTHER"]).notNull(),
  amountPoints: int("amountPoints").notNull(),
  trxId: varchar("trxId", { length: 32 }).notNull().unique(),
  note: varchar("note", { length: 200 }),
  /** Withdrawals reserve points at submission; rejection reverses the hold atomically. */
  fundsLocked: int("fundsLocked").default(0).notNull(),
  status: mysqlEnum("status", ["PENDING", "APPROVED", "REJECTED"]).default("PENDING").notNull(),
  reviewedBy: int("reviewedBy"),
  reviewedAt: timestamp("reviewedAt"),
  reviewNote: varchar("reviewNote", { length: 200 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PaymentRequest = typeof paymentRequests.$inferSelect;
export type InsertPaymentRequest = typeof paymentRequests.$inferInsert;

/** Append-only ledger: one row per APPROVED request, written in the same transaction as the wallet delta. */
export const paymentLedger = mysqlTable("payment_ledger", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  paymentRequestId: int("paymentRequestId").notNull().unique(),
  entryType: mysqlEnum("entryType", ["CREDIT", "DEBIT"]).notNull(),
  amountPoints: int("amountPoints").notNull(),
  balanceAfter: int("balanceAfter").notNull(),
  trxId: varchar("trxId", { length: 32 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type PaymentLedgerEntry = typeof paymentLedger.$inferSelect;

/** Immutable audit trail of every admin review decision. */
export const paymentAuditLog = mysqlTable("payment_audit_log", {
  id: int("id").autoincrement().primaryKey(),
  paymentRequestId: int("paymentRequestId").notNull(),
  actorUserId: int("actorUserId").notNull(),
  action: mysqlEnum("action", ["PAYMENT_APPROVED", "PAYMENT_REJECTED"]).notNull(),
  trxId: varchar("trxId", { length: 32 }).notNull(),
  amountPoints: int("amountPoints").notNull(),
  note: varchar("note", { length: 200 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type PaymentAuditEntry = typeof paymentAuditLog.$inferSelect;

/** Better Auth user records. Credential passwords are stored only in the account table by Better Auth. */
export const authUser = mysqlTable("auth_user", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  username: varchar("username", { length: 255 }).unique(),
  displayUsername: text("display_username"),
  role: varchar("role", { length: 16 }).default("USER").notNull(),
});

export const authSession = mysqlTable("auth_session", {
  id: varchar("id", { length: 36 }).primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: varchar("token", { length: 255 }).notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: varchar("user_id", { length: 36 }).notNull().references(() => authUser.id, { onDelete: "cascade" }),
}, (table) => [index("auth_session_user_idx").on(table.userId)]);

export const authAccount = mysqlTable("auth_account", {
  id: varchar("id", { length: 36 }).primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: varchar("user_id", { length: 36 }).notNull().references(() => authUser.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (table) => [index("auth_account_user_idx").on(table.userId)]);

export const authVerification = mysqlTable("auth_verification", {
  id: varchar("id", { length: 36 }).primaryKey(),
  identifier: varchar("identifier", { length: 255 }).notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (table) => [index("auth_verification_identifier_idx").on(table.identifier)]);

/** Database-backed Better Auth rate limit storage. */
export const authRateLimit = mysqlTable("auth_rate_limit", {
  id: varchar("id", { length: 36 }).primaryKey(),
  key: varchar("key", { length: 255 }).notNull().unique(),
  count: int("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/** Server-owned failed credential sign-in counter. It contains no password, PIN or OTP. */
export const authLoginControls = mysqlTable("auth_login_controls", {
  id: int("id").autoincrement().primaryKey(),
  identifier: varchar("identifier", { length: 255 }).notNull().unique(),
  failedAttempts: int("failed_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until"),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

/** Owner identity binding. The binding has no credential material and cannot be supplied by a client. */
export const adminIdentityBindings = mysqlTable("admin_identity_bindings", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  username: varchar("username", { length: 255 }).notNull(),
  role: mysqlEnum("role", ["ADMIN"]).default("ADMIN").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [unique("admin_identity_email_username_uq").on(table.email, table.username)]);
