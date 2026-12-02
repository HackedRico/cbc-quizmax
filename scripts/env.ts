import { existsSync } from "node:fs";
import { createRpc, type Rpc } from "../web/src/lib/rpc.ts";

const ENV_FILE = ".env.local";

export function requireEnv(name: string): string {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} in ${ENV_FILE}, see .env.example`);
  return value;
}

export function organizerRpc(): { rpc: Rpc; passcode: string } {
  const rpc = createRpc({ url: requireEnv("VITE_SUPABASE_URL"), key: requireEnv("VITE_SUPABASE_PUBLISHABLE_KEY") });
  return { rpc, passcode: requireEnv("ORGANIZER_PASSCODE") };
}

export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
