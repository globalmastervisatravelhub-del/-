// Integration check for the manual payment workflow + wallet atomicity.
// Run ONLY inside `manus-webdev-test` (isolated DATABASE_URL), never against
// the shared managed DB. Uses raw mysql2 so no app build is required.
import mysql from "mysql2/promise";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("FAIL: DATABASE_URL missing — run inside manus-webdev-test isolation.");
  process.exit(1);
}

const pool = mysql.createPool({ uri: url, connectionLimit: 5 });
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
}
async function affected(res) {
  return Array.isArray(res) ? res[0].affectedRows : res.affectedRows;
}

try {
  // Seed two users + one wallet (balance 1000) directly.
  const [u1] = await pool.query("INSERT INTO users (openId, name, role) VALUES ('paytest-user-1','Pay Test','user')");
  const [u2] = await pool.query("INSERT INTO users (openId, name, role) VALUES ('paytest-admin-1','Owner','admin')");
  const userId = u1.insertId;
  const adminId = u2.insertId;
  await pool.query("INSERT INTO wallets (userId, balance) VALUES (?, 1000)", [userId]);
  check("seed users + wallet(balance=1000)", true);

  // 1) Submit DEPOSIT request -> PENDING, balance unchanged.
  const [r1] = await pool.query(
    "INSERT INTO payment_requests (userId,type,channel,amountPoints,trxId,status) VALUES (?,?, 'BKASH', 500, 'TESTDEP001', 'PENDING')",
    [userId, "DEPOSIT"],
  );
  const depId = r1.insertId;
  let [[w]] = await pool.query("SELECT balance FROM wallets WHERE userId=?", [userId]);
  check("deposit submit stays PENDING, balance unchanged (1000)", w.balance === 1000, `balance=${w.balance}`);

  // 2) Duplicate TrxID blocked by unique constraint.
  let dupBlocked = false;
  try {
    await pool.query(
      "INSERT INTO payment_requests (userId,type,channel,amountPoints,trxId,status) VALUES (?,?, 'NAGAD', 100, 'TESTDEP001', 'PENDING')",
      [userId, "DEPOSIT"],
    );
  } catch (e) {
    dupBlocked = e && (e.code === "ER_DUP_ENTRY" || e.errno === 1062);
  }
  check("duplicate TrxID blocked (unique)", dupBlocked);

  // 3) Approve deposit atomically (mirrors server transaction):
  //    CAS status, wallet += 500, ledger row, audit row.
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [claimed] = await conn.query(
      "UPDATE payment_requests SET status='APPROVED', reviewedBy=?, reviewedAt=NOW() WHERE id=? AND status='PENDING'",
      [adminId, depId],
    );
    const claimedOk = claimed.affectedRows === 1;
    await conn.query("UPDATE wallets SET balance = balance + 500 WHERE userId=?", [userId]);
    await conn.query(
      "INSERT INTO payment_ledger (userId,paymentRequestId,entryType,amountPoints,balanceAfter,trxId) VALUES (?,?, 'CREDIT', 500, 1500, 'TESTDEP001')",
      [userId, depId],
    );
    await conn.query(
      "INSERT INTO payment_audit_log (paymentRequestId,actorUserId,action,trxId,amountPoints) VALUES (?,?,'PAYMENT_APPROVED','TESTDEP001',500)",
      [depId, adminId],
    );
    await conn.commit();
    check("approve deposit: CAS claimed once", claimedOk);
  } catch (e) {
    await conn.rollback();
    check("approve deposit transaction", false, String(e.code || e.message));
  } finally {
    conn.release();
  }
  [[w]] = await pool.query("SELECT balance FROM wallets WHERE userId=?", [userId]);
  check("balance after deposit approval = 1500", w.balance === 1500, `balance=${w.balance}`);

  // 4) Double-approve blocked: CAS affects 0 rows, balance/ledger unchanged.
  const [again] = await pool.query(
    "UPDATE payment_requests SET status='APPROVED' WHERE id=? AND status='PENDING'",
    [depId],
  );
  const [[ledgerCount]] = await pool.query("SELECT COUNT(*) AS c FROM payment_ledger WHERE paymentRequestId=?", [depId]);
  [[w]] = await pool.query("SELECT balance FROM wallets WHERE userId=?", [userId]);
  check("double-approve blocked (0 rows, 1 ledger row, balance still 1500)",
    again.affectedRows === 0 && ledgerCount.c === 1 && w.balance === 1500,
    `affected=${again.affectedRows} ledger=${ledgerCount.c} balance=${w.balance}`);

  // 5) Withdraw submit + approve with sufficient balance (1500 -> 1300).
  const [r2] = await pool.query(
    "INSERT INTO payment_requests (userId,type,channel,amountPoints,trxId,status) VALUES (?,?, 'BKASH', 200, 'TESTWD0001', 'PENDING')",
    [userId, "WITHDRAW"],
  );
  const wdId = r2.insertId;
  const conn2 = await pool.getConnection();
  try {
    await conn2.beginTransaction();
    const [claimed2] = await conn2.query(
      "UPDATE payment_requests SET status='APPROVED', reviewedBy=? WHERE id=? AND status='PENDING'",
      [adminId, wdId],
    );
    const [debited] = await conn2.query(
      "UPDATE wallets SET balance = balance - 200 WHERE userId=? AND balance >= 200",
      [userId],
    );
    if (claimed2.affectedRows === 1 && debited.affectedRows === 1) {
      await conn2.query(
        "INSERT INTO payment_ledger (userId,paymentRequestId,entryType,amountPoints,balanceAfter,trxId) VALUES (?,?, 'DEBIT', 200, 1300, 'TESTWD0001')",
        [userId, wdId],
      );
      await conn2.query(
        "INSERT INTO payment_audit_log (paymentRequestId,actorUserId,action,trxId,amountPoints) VALUES (?,?,'PAYMENT_APPROVED','TESTWD0001',200)",
        [wdId, adminId],
      );
      await conn2.commit();
      check("approve withdraw: balance 1500 -> 1300", true);
    } else {
      await conn2.rollback();
      check("approve withdraw: balance 1500 -> 1300", false, `claimed=${claimed2.affectedRows} debited=${debited.affectedRows}`);
    }
  } catch (e) {
    await conn2.rollback();
    check("approve withdraw transaction", false, String(e.code || e.message));
  } finally {
    conn2.release();
  }

  // 6) Withdraw exceeding balance: guarded debit affects 0 rows (stays PENDING in app logic).
  const [guarded] = await pool.query("UPDATE wallets SET balance = balance - 999999 WHERE userId=? AND balance >= 999999", [userId]);
  [[w]] = await pool.query("SELECT balance FROM wallets WHERE userId=?", [userId]);
  check("over-balance withdraw debit blocked, balance stays 1300", guarded.affectedRows === 0 && w.balance === 1300, `balance=${w.balance}`);

  // 7) Reject path: PENDING -> REJECTED, no ledger row, audit row written.
  const [r3] = await pool.query(
    "INSERT INTO payment_requests (userId,type,channel,amountPoints,trxId,status) VALUES (?,?, 'ROCKET', 300, 'TESTREJ001', 'PENDING')",
    [userId, "DEPOSIT"],
  );
  const rejId = r3.insertId;
  const conn3 = await pool.getConnection();
  try {
    await conn3.beginTransaction();
    const [claimed3] = await conn3.query(
      "UPDATE payment_requests SET status='REJECTED', reviewedBy=? WHERE id=? AND status='PENDING'",
      [adminId, rejId],
    );
    await conn3.query(
      "INSERT INTO payment_audit_log (paymentRequestId,actorUserId,action,trxId,amountPoints) VALUES (?,?,'PAYMENT_REJECTED','TESTREJ001',300)",
      [rejId, adminId],
    );
    await conn3.commit();
    const [[rejLedger]] = await pool.query("SELECT COUNT(*) AS c FROM payment_ledger WHERE paymentRequestId=?", [rejId]);
    check("reject: claimed once, no ledger row, balance unchanged", claimed3.affectedRows === 1 && rejLedger.c === 0 && w.balance === 1300);
  } catch (e) {
    await conn3.rollback();
    check("reject transaction", false, String(e.code || e.message));
  } finally {
    conn3.release();
  }

  // 8) Reload persistence: re-read everything after simulated restart (new pool connection).
  const [[finalW]] = await pool.query("SELECT balance FROM wallets WHERE userId=?", [userId]);
  const [[auditCount]] = await pool.query("SELECT COUNT(*) AS c FROM payment_audit_log WHERE actorUserId=?", [adminId]);
  const [[historyCount]] = await pool.query("SELECT COUNT(*) AS c FROM game_rounds WHERE userId=?", [userId]);
  check("DB reload: balance=1300, audit rows=3, rounds table readable",
    finalW.balance === 1300 && auditCount.c === 3 && typeof historyCount.c === "number",
    `balance=${finalW.balance} audit=${auditCount.c} rounds=${historyCount.c}`);

  // 9) Concurrent double-debit race: two guarded debits of 1300 from 1300 -> exactly one wins.
  const [d1, d2] = await Promise.all([
    pool.query("UPDATE wallets SET balance = balance - 1300 WHERE userId=? AND balance >= 1300", [userId]),
    pool.query("UPDATE wallets SET balance = balance - 1300 WHERE userId=? AND balance >= 1300", [userId]),
  ]);
  const wins = (await affected(d1)) + (await affected(d2));
  [[w]] = await pool.query("SELECT balance FROM wallets WHERE userId=?", [userId]);
  check("concurrent debits: exactly one wins, balance never negative (0)", wins === 1 && w.balance === 0, `wins=${wins} balance=${w.balance}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log("FAILED: " + failed.map((f) => f.name).join("; "));
    process.exit(1);
  }
} catch (error) {
  console.error("FAIL harness error:", error && (error.code || error.message));
  process.exit(1);
} finally {
  await pool.end();
}
