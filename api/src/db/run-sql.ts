import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

const target = process.argv[2];
if (target !== "migrations" && target !== "seed") {
  throw new Error("Usage: run-sql.ts <migrations|seed>");
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL must be set");
}

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const targetDirectory = path.join(currentDirectory, target);
const files = (await readdir(targetDirectory))
  .filter((file) => file.endsWith(".sql"))
  .sort((left, right) => left.localeCompare(right));
const pool = new Pool({ connectionString: databaseUrl });

try {
  for (const file of files) {
    const sql = await readFile(path.join(targetDirectory, file), "utf8");
    await pool.query(sql);
    console.log(`Executed ${target}/${file}`);
  }
} finally {
  await pool.end();
}
