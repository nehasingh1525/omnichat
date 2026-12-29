import { getDb, closeDb } from "./index.js";

const db = getDb();
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
  .all() as Array<{ name: string }>;
console.log("Database migrations applied. Tables:", tables.map((t) => t.name).join(", "));
closeDb();
