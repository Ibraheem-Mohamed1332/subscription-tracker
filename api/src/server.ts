import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { pool } from "./db/pool.js";
import { errorHandler } from "./middleware/error-handler.js";
import { authRateLimit, mutationRateLimit } from "./middleware/rate-limit.js";
import { requestIdMiddleware } from "./middleware/request-id.js";
import { requireAuth } from "./middleware/require-auth.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { subscriptionRoutes } from "./modules/subscriptions/subscriptions.routes.js";
import { deviceRoutes } from "./modules/devices/devices.routes.js";
import { reminderRoutes } from "./modules/reminders/reminders.routes.js";
import { dashboardRoutes } from "./modules/dashboard/dashboard.routes.js";
import { presetRoutes } from "./modules/presets/presets.routes.js";
import { lifecycleService } from "./modules/lifecycle/lifecycle.service.js";
import { env } from "./config/env.js";

export const app = express();

app.use(requestIdMiddleware);
app.use(express.json());

const healthHandler: express.RequestHandler = async (_request, response) => {
  try {
    await pool.query("SELECT 1");
    response.status(200).json({
      status: "ok",
      timestamp: new Date().toISOString(),
    });
  } catch {
    response.status(503).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Service unavailable.",
        details: [],
        request_id: typeof response.locals.requestId === "string"
          ? response.locals.requestId
          : randomUUID(),
      },
    });
  }
};

app.get("/api/v1/health", healthHandler);
app.get("/health", healthHandler);
app.use("/api/v1", mutationRateLimit);
app.use("/api/v1/presets", presetRoutes);
app.use("/api/v1/auth", authRateLimit, authRoutes);
app.use("/api/v1/subscriptions", requireAuth, subscriptionRoutes);
app.use("/api/v1/devices", requireAuth, deviceRoutes);
app.use("/api/v1/reminders", requireAuth, reminderRoutes);
app.use("/api/v1/dashboard", requireAuth, dashboardRoutes);
app.use((_request, response) => {
  response.status(404).json({
    error: {
      code: "RESOURCE_NOT_FOUND",
      message: "Route not found.",
      details: [],
      request_id: typeof response.locals.requestId === "string"
        ? response.locals.requestId
        : randomUUID(),
    },
  });
});
app.use(errorHandler);

export function startServer(): void {
  const server = app.listen(env.PORT, () => {
    console.log(
      `server is running on PORT: http://localhost:${env.PORT} (mode:${env.NODE_ENV})`,
    );
    void runLifecycleTickSafe();
  });

  let lifecycleTimer: NodeJS.Timeout | null = null;
  let lifecycleRunning = false;

  async function runLifecycleTickSafe(): Promise<void> {
    if (lifecycleRunning) {
      return;
    }
    lifecycleRunning = true;
    try {
      const result = await lifecycleService.runLifecycleTick(new Date());
      console.log(
        `lifecycle tick: trials_converted=${result.trialsConverted} renewals_advanced=${result.renewalsAdvanced} reminders_created=${result.remindersCreated} errors=${result.errors}`,
      );
    } catch (error) {
      console.error(
        `lifecycle tick error: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      lifecycleRunning = false;
    }
  }

  const TICK_INTERVAL_MS = 5 * 60 * 1000;
  lifecycleTimer = setInterval(runLifecycleTickSafe, TICK_INTERVAL_MS);

  const shutdown = async (): Promise<void> => {
    if (lifecycleTimer) {
      clearInterval(lifecycleTimer);
      lifecycleTimer = null;
    }
    server.close();
    await pool.end();
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer();
}
