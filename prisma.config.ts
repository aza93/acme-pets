import "dotenv/config";
import { defineConfig, env } from "prisma/config";

// Datasource: DATABASE_URL for runtime queries (pooled), DIRECT_URL for migrations.
// On Vercel with Supabase, DATABASE_URL points to the PgBouncer (port 6543) and
// DIRECT_URL points to the direct Postgres connection (port 5432). Migrations
// MUST use the direct connection — running them through PgBouncer hangs.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DIRECT_URL"),
  },
});
