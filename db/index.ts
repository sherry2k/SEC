import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeonHttp } from "drizzle-orm/neon-http";
import { Pool } from "pg";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

// Vercel's serverless functions are short-lived, so on Vercel this stays on
// Neon's HTTP-based serverless driver — no persistent TCP connections to
// exhaust Neon's connection limit across cold starts. The self-hosted VPS
// deployment runs as one long-lived Node process instead, talking to a
// plain self-hosted Postgres instance that Neon's driver can't reach at all
// (it only speaks to Neon's own hosted Postgres over HTTP) — a standard
// connection pool is the right and only workable choice there. Vercel sets
// process.env.VERCEL automatically, so this picks the right driver without
// needing two separate files or a build-time flag.
//
// Both branches expose the same query-builder surface this app actually
// uses (select/insert/update/delete/returning — no db.transaction() calls
// anywhere in the codebase, which is the one place the two drivers
// meaningfully differ), so the node-postgres branch is cast to the
// neon-http type below. That keeps every existing call site compiling
// against one consistent type instead of an unhelpful union of two
// generically-parameterized classes, which is a type-checking nuisance, not
// a real behavioral difference at runtime.
export const db = (
  process.env.VERCEL
    ? drizzleNeonHttp(neon(process.env.DATABASE_URL!), { schema })
    : drizzlePg(new Pool({ connectionString: process.env.DATABASE_URL }), { schema })
) as ReturnType<typeof drizzleNeonHttp<typeof schema>>;
