import type { z } from "zod";
import {
  DeviceResponseSchema,
  type DeviceRegisterRequestSchema,
} from "../../schemas/device.schema.js";
import {
  deviceRepository,
  type DeviceRecord,
} from "./devices.repository.js";

type DeviceRegisterInput = z.infer<typeof DeviceRegisterRequestSchema>;
type DeviceResponse = z.infer<typeof DeviceResponseSchema>;

export interface DeviceRepositoryPort {
  listForUser(userId: string): Promise<DeviceRecord[]>;
  upsert(userId: string, input: DeviceRegisterInput): Promise<DeviceRecord>;
  deactivate(userId: string, deviceId: string): Promise<boolean>;
}

export class DeviceServiceError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DeviceServiceError";
  }
}

export class DeviceService {
  constructor(private readonly repository: DeviceRepositoryPort = deviceRepository) {}

  async list(userId: string): Promise<{ data: DeviceResponse[] }> {
    const records = await this.repository.listForUser(userId);
    return { data: records.map(toDeviceResponse) };
  }

  async register(userId: string, input: DeviceRegisterInput): Promise<DeviceResponse> {
    try {
      return toDeviceResponse(await this.repository.upsert(userId, input));
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DeviceServiceError(
          409,
          "STATE_CONFLICT",
          "Push token is already registered to another device.",
        );
      }
      throw error;
    }
  }

  async remove(userId: string, deviceId: string): Promise<void> {
    if (!(await this.repository.deactivate(userId, deviceId))) {
      throw new DeviceServiceError(404, "RESOURCE_NOT_FOUND", "Resource not found.");
    }
  }
}

function toDeviceResponse(record: DeviceRecord): DeviceResponse {
  return {
    id: record.id,
    device_id: record.device_id,
    platform: record.platform,
    is_active: record.is_active,
    last_seen_at: record.last_seen_at?.toISOString() ?? null,
    invalidated_at: record.invalidated_at?.toISOString() ?? null,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505";
}

export const deviceService = new DeviceService();
