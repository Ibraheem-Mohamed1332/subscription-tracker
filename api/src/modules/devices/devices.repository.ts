import type { QueryResultRow } from "pg";
import { pool } from "../../db/pool.js";
import type { DeviceRegisterRequestSchema } from "../../schemas/device.schema.js";
import type { z } from "zod";

export type DeviceRegisterInput = z.infer<typeof DeviceRegisterRequestSchema>;

export interface DeviceRecord extends QueryResultRow {
  id: string;
  user_id: string;
  device_id: string;
  platform: "android";
  is_active: boolean;
  last_seen_at: Date | null;
  invalidated_at: Date | null;
}

const deviceColumns = `id, user_id, device_id, platform, is_active,
  last_seen_at, invalidated_at`;

export class DeviceRepository {
  async listForUser(userId: string): Promise<DeviceRecord[]> {
    const result = await pool.query<DeviceRecord>(
      `SELECT ${deviceColumns}
       FROM device_tokens
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC`,
      [userId],
    );
    return result.rows;
  }

  async upsert(userId: string, input: DeviceRegisterInput): Promise<DeviceRecord> {
    const result = await pool.query<DeviceRecord>(
      `INSERT INTO device_tokens
        (user_id, device_id, platform, push_token, is_active, last_seen_at)
       VALUES ($1, $2, $3, $4, TRUE, NOW())
       ON CONFLICT (user_id, device_id)
       DO UPDATE SET
         platform = EXCLUDED.platform,
         push_token = EXCLUDED.push_token,
         is_active = TRUE,
         last_seen_at = NOW(),
         invalidated_at = NULL
       RETURNING ${deviceColumns}`,
      [userId, input.device_id, input.platform, input.push_token],
    );
    const device = result.rows[0];
    if (!device) {
      throw new Error("Device upsert returned no row");
    }
    return device;
  }

  async deactivate(userId: string, deviceId: string): Promise<boolean> {
    const result = await pool.query(
      `UPDATE device_tokens
       SET is_active = FALSE, invalidated_at = COALESCE(invalidated_at, NOW())
       WHERE user_id = $1 AND device_id = $2`,
      [userId, deviceId],
    );
    return result.rowCount === 1;
  }
}

export const deviceRepository = new DeviceRepository();
