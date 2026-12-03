import { existsSync } from "node:fs";
import { ORGANIZER_PASSCODE_MIN_LENGTH, packListSchema } from "../web/src/lib/contract.ts";
import { createRpc } from "../web/src/lib/rpc.ts";
import { fail } from "./env.ts";

const ENV_FILE = ".env.local";
const MIN_NODE = { major: 22, minor: 18 };
const SUPABASE_HOST = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;

function ok(message: string): void {
  console.log(`ok    ${message}`);
}

function stop(problem: string, fix: string): never {
  fail(`FAIL  ${problem}\n      Next: ${fix}`);
}

function env(name: string, placeholder?: string): string {
  const value = process.env[name]?.trim() ?? "";
  if (value === "" || (placeholder !== undefined && value.includes(placeholder))) stop(`${name} is not set in ${ENV_FILE}`, `set it, see docs/setup.md`);
  return value;
}

const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
if (major < MIN_NODE.major || (major === MIN_NODE.major && minor < MIN_NODE.minor)) {
  stop(`Node ${process.versions.node} is older than ${MIN_NODE.major}.${MIN_NODE.minor}`, "install Node 22.18 or later");
}
ok(`Node ${process.versions.node}`);

if (!existsSync("node_modules")) stop("dependencies are not installed", "`npm ci`");
ok("dependencies installed");

if (!existsSync(ENV_FILE)) stop(`${ENV_FILE} is missing`, "`cp .env.example .env.local`");
process.loadEnvFile(ENV_FILE);

const url = env("VITE_SUPABASE_URL", "your-project-ref").replace(/\/$/, "");
if (!SUPABASE_HOST.test(url)) {
  stop("VITE_SUPABASE_URL is not https://<ref>.supabase.co", "use the project URL; the CSP in vercel.json allows only *.supabase.co");
}
const key = env("VITE_SUPABASE_PUBLISHABLE_KEY", "your_key");
ok(`Supabase values set for ${url}`);

const passcode = process.env.ORGANIZER_PASSCODE?.trim() ?? "";
if (passcode.length < ORGANIZER_PASSCODE_MIN_LENGTH) stop("ORGANIZER_PASSCODE is missing or a placeholder", "`npm run passcode`");
ok("organizer passcode set");

const appUrl = env("APP_URL");
ok(`APP_URL is ${appUrl}`);

const result = await createRpc({ url, key })("organizer_packs", { p_passcode: passcode });
if (result.kind === "offline") stop(`Supabase did not answer (${result.reason})`, "check the URL, the publishable key, and that the project is not paused");
if (result.kind === "rejected" && result.code === "PGRST202") {
  stop("the database has no quiz functions", "apply every file in supabase/migrations in filename order");
}
if (result.kind === "rejected" && result.code === "QZ401") {
  stop("the database does not know this passcode", "run the insert that `npm run passcode` prints, once, in the Supabase SQL editor");
}
if (result.kind === "rejected") stop(`organizer_packs was rejected: ${result.code} ${result.message}`, "see docs/setup.md");
ok("migrations applied and passcode hash matches");

const packs = packListSchema.safeParse(result.data);
if (!packs.success) stop("organizer_packs returned an unexpected shape", "check that every migration ran");
if (packs.data.length === 0) {
  console.log("note  no packs loaded yet; `npm run packs:load -- packs/sample.json` loads the sample");
} else {
  ok(`${packs.data.length} pack(s) loaded: ${packs.data.map((pack) => pack.id).join(", ")}`);
}
