import { getDb } from "./client.js";

const ctx = getDb();
console.log(`[falconcloud/db] SQLite schema migrated and seeded at ${ctx.dbPath}`);
ctx.sqlite.close();
