import express from "express";
import { Pool } from "pg";
import { env } from "./config/env.js";

const app = express();
const pool = new Pool({ connectionString: env.DATABASE_URL });

app.use(express.json());

app.get("/health", async (_request, response) => {
  try {
    await pool.query("SELECT 1");
    response.status(200).json({ status: "ok" });
  } catch {
    response.status(503).json({ status: "unavailable" });
  }
});

const server = app.listen(env.PORT);

const shutdown = async (): Promise<void> => {
  server.close();
  await pool.end();
};

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
