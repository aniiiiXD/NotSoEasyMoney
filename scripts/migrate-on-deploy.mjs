// Runs pending migrations during a production build on Vercel, against the
// database the deployed app will actually use. Skipped for previews and local builds.
if (process.env.VERCEL_ENV !== "production") {
  console.log("migrate-on-deploy: not a production build, skipping");
  process.exit(0);
}
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error("migrate-on-deploy: no database URL is set for production");
const parsed = new URL(url);
console.log(`migrate-on-deploy: database host ${parsed.hostname}, database ${parsed.pathname.slice(1)}`);
// Migrations take an advisory lock inside one transaction, which also works through the pooler,
// but prefer the direct endpoint when only the pooled URL is available.
parsed.hostname = parsed.hostname.replace("-pooler", "");
process.env.DATABASE_URL_UNPOOLED = parsed.toString();
await import("./migrate.mjs");
