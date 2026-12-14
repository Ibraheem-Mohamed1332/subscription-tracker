import type { z } from "zod";
import {
  PresetListQuerySchema,
  PresetListResponseSchema,
} from "../../schemas/preset.schema.js";
import { presetRepository, type PresetRepository } from "./presets.repository.js";

type PresetListFilters = z.infer<typeof PresetListQuerySchema>;

export class PresetService {
  constructor(private readonly repository: Pick<PresetRepository, "list"> = presetRepository) {}

  async list(filters: PresetListFilters) {
    const data = await this.repository.list(filters);
    return PresetListResponseSchema.parse({ data });
  }
}

export const presetService = new PresetService();
