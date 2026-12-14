import assert from "node:assert/strict";
import { test } from "node:test";
import { DeviceRegisterRequestSchema } from "../../schemas/device.schema.js";
import type { DeviceRecord } from "./devices.repository.js";
import {
  DeviceService,
  DeviceServiceError,
  type DeviceRepositoryPort,
} from "./devices.service.js";

const userId = "10000000-0000-4000-8000-000000000001";
const deviceId = "20000000-0000-4000-8000-000000000001";

function createDevice(): DeviceRecord {
  return {
    id: "30000000-0000-4000-8000-000000000001",
    user_id: userId,
    device_id: deviceId,
    platform: "android",
    is_active: true,
    last_seen_at: new Date("2026-12-14T00:00:00.000Z"),
    invalidated_at: null,
  };
}

test("device registration schema requires Android and a push token", () => {
  assert.equal(DeviceRegisterRequestSchema.safeParse({
    device_id: deviceId,
    platform: "android",
    push_token: "unit-test-token",
  }).success, true);
  assert.equal(DeviceRegisterRequestSchema.safeParse({
    device_id: deviceId,
    platform: "ios",
    push_token: "unit-test-token",
  }).success, false);
});

test("device service returns sanitized records and maps duplicate push tokens", async () => {
  const device = createDevice();
  const repository: DeviceRepositoryPort = {
    async listForUser() {
      return [device];
    },
    async upsert() {
      return device;
    },
    async deactivate() {
      return true;
    },
  };
  const service = new DeviceService(repository);

  const listed = await service.list(userId);
  assert.equal(listed.data[0]?.device_id, deviceId);
  assert.equal("push_token" in (listed.data[0] ?? {}), false);

  const registered = await service.register(userId, {
    device_id: deviceId,
    platform: "android",
    push_token: "unit-test-token",
  });
  assert.equal(registered.id, device.id);

  const conflictRepository: DeviceRepositoryPort = {
    ...repository,
    async upsert() {
      throw { code: "23505" };
    },
  };
  await assert.rejects(
    new DeviceService(conflictRepository).register(userId, {
      device_id: deviceId,
      platform: "android",
      push_token: "unit-test-token",
    }),
    (error: unknown) =>
      error instanceof DeviceServiceError &&
      error.statusCode === 409 &&
      error.code === "STATE_CONFLICT",
  );
});

test("device service returns uniform not-found for a missing owned device", async () => {
  const repository: DeviceRepositoryPort = {
    async listForUser() {
      return [];
    },
    async upsert() {
      return createDevice();
    },
    async deactivate() {
      return false;
    },
  };
  await assert.rejects(
    new DeviceService(repository).remove(userId, deviceId),
    (error: unknown) =>
      error instanceof DeviceServiceError &&
      error.statusCode === 404 &&
      error.code === "RESOURCE_NOT_FOUND",
  );
});
