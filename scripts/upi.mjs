// Operator tool for manual UPI payments. Needs DATABASE_URL.
//   npm run upi -- list                 UTRs waiting for confirmation, and unmatched bank credits
//   npm run upi -- approve ORDER_ID     credit the order (only after checking your bank app)
//   npm run upi -- reject ORDER_ID
//   npm run upi -- users                recent account IDs (for UPI_ADMIN_USER_IDS)
import pg from "pg";

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required.");
const pool = new pg.Pool({ connectionString, max: 1 });
const [command, orderId] = process.argv.slice(2);
try {
  if (command === "list") {
    const waiting = await pool.query("SELECT order_id, amount, credits, upi_utr, utr_submitted_at FROM payment_orders WHERE provider = 'upi' AND status = 'authorized' AND upi_utr IS NOT NULL ORDER BY utr_submitted_at");
    console.log("Waiting for confirmation:");
    console.table(waiting.rows.map(r => ({ order: r.order_id, rupees: r.amount / 100, introductions: r.credits, utr: r.upi_utr, submitted: r.utr_submitted_at })));
    const credits = await pool.query("SELECT utr, amount, received_at FROM upi_credits WHERE order_id IS NULL ORDER BY received_at DESC LIMIT 20");
    console.log("Bank credits with no matching order:");
    console.table(credits.rows.map(r => ({ utr: r.utr, rupees: r.amount / 100, received: r.received_at })));
  } else if (command === "approve" || command === "reject") {
    if (!/^up[a-f0-9]{22}$/.test(orderId || "")) throw new Error("Give a valid order ID from `list`.");
    if (command === "approve") {
      const result = await pool.query("UPDATE payment_orders SET status = 'paid', payment_id = upi_utr, updated_at = now() WHERE order_id = $1 AND provider = 'upi' AND status = 'authorized' AND upi_utr IS NOT NULL RETURNING upi_utr", [orderId]);
      if (result.rowCount) await pool.query("UPDATE upi_credits SET order_id = $2 WHERE utr = $1 AND order_id IS NULL", [result.rows[0].upi_utr, orderId]);
      console.log(result.rowCount ? "Approved." : "Nothing to approve for that order.");
    } else {
      const result = await pool.query("UPDATE payment_orders SET status = 'failed', updated_at = now() WHERE order_id = $1 AND provider = 'upi' AND status IN ('created', 'authorized')", [orderId]);
      console.log(result.rowCount ? "Rejected." : "Nothing to reject for that order.");
    }
  } else if (command === "users") {
    const users = await pool.query("SELECT user_id, created_at FROM app_users ORDER BY created_at DESC LIMIT 20");
    console.table(users.rows);
  } else {
    console.log("Usage: npm run upi -- list | approve ORDER_ID | reject ORDER_ID | users");
  }
} finally {
  await pool.end();
}
