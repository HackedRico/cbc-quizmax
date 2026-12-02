import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { fail, organizerRpc } from "./env.ts";
import { type Pack, packSchema } from "./pack-schema.ts";

const PACK_DIRS = ["packs", "packs/private"];

function packFiles(): string[] {
  return PACK_DIRS.flatMap((dir) => {
    try {
      return readdirSync(dir).filter((name) => name.endsWith(".json")).map((name) => join(dir, name));
    } catch {
      return [];
    }
  });
}

function readPack(file: string): Pack {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(`${file}: not valid JSON (${error instanceof Error ? error.message : String(error)})`);
  }
  const parsed = packSchema.safeParse(raw);
  if (!parsed.success) fail(`${file}:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

function check(files: string[]): void {
  for (const file of files) {
    const pack = readPack(file);
    const answers = pack.questions.map((q) => "ABCD"[q.answer]).join("");
    console.log(`ok  ${file}  "${pack.title}"  ${pack.questions.length} questions  answers ${answers}`);
  }
}

async function load(files: string[]): Promise<void> {
  const { rpc, passcode } = organizerRpc();
  for (const file of files) {
    const pack = readPack(file);
    const result = await rpc("load_pack", { p_passcode: passcode, p_pack: pack });
    if (result.kind !== "ok") fail(`${file}: ${result.kind === "rejected" ? result.message : result.reason}`);
    console.log(`loaded ${pack.id} from ${file}`);
  }
}

const [command, ...args] = process.argv.slice(2);
const files = args.length > 0 ? args : packFiles();
if (command === "check") check(files);
else if (command === "load") await load(files);
else fail("Usage: node scripts/packs.ts check|load [pack.json ...]");
