import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import { requestIdMiddleware } from "./request-id.js";
import { createTestRateLimiter } from "./rate-limit.js";

test("rate limiting returns the frozen error envelope and request ID", async () => {
  const app = express();
  app.use(requestIdMiddleware);
  app.use(createTestRateLimiter(1));
  app.get("/", (_request, response) => response.status(200).end());

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.once("listening", resolve);
  });

  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/`;

    assert.equal((await fetch(url)).status, 200);
    const limited = await fetch(url);
    assert.equal(limited.status, 429);

    const requestId = limited.headers.get("x-request-id");
    const body = await limited.json() as {
      error: {
        code: string;
        message: string;
        details: unknown[];
        request_id: string;
      };
    };
    assert.equal(body.error.code, "RATE_LIMITED");
    assert.equal(body.error.message, "Too many requests.");
    assert.deepEqual(body.error.details, []);
    assert.equal(body.error.request_id, requestId);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
