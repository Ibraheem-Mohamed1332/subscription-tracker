import type { QueryResultRow } from "pg";
import type { z } from "zod";
import { pool } from "../../db/pool.js";
import type { PresetListQuerySchema } from "../../schemas/preset.schema.js";

export type PresetListFilters = z.infer<typeof PresetListQuerySchema>;

export interface PresetRecord extends QueryResultRow {
  id: string;
  slug: string;
  name: string;
  icon: string;
  category: string;
  cancel_url: string | null;
  last_verified_date: string | null;
}

export class PresetRepository {
  async list(filters: PresetListFilters): Promise<PresetRecord[]> {
    const values: unknown[] = [];
    const conditions = ["is_active = TRUE"];

    if (filters.category !== undefined) {
      values.push(filters.category);
      conditions.push(`LOWER(category) = LOWER($${values.length})`);
    }
    if (filters.search !== undefined) {
      values.push(`%${escapeLikePattern(filters.search)}%`);
      conditions.push(`name ILIKE $${values.length} ESCAPE chr(92)`);
    }

    values.push(filters.limit);
    const result = await pool.query<PresetRecord>(
      `SELECT id, slug, name, icon, category, cancel_url,
         last_verified_date::text AS last_verified_date
       FROM service_presets
       WHERE ${conditions.join(" AND ")}
       ORDER BY name ASC, id ASC
       LIMIT $${values.length}`,
      values,
    );
    return result.rows;
  }
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export const presetRepository = new PresetRepository();
