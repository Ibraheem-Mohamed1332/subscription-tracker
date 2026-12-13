import "dotenv/config";
import { EnvSchema } from "../schemas/env.schema.js";

export const env = EnvSchema.parse(process.env);
