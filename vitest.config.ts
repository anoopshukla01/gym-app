import { defineConfig } from "vitest/config";
import { loadEnvFile } from "node:process";
try { loadEnvFile(".env.local"); } catch {}
export default defineConfig({ test: { include: ["tests/**/*.test.ts"], testTimeout: 30000, hookTimeout: 30000 } });
