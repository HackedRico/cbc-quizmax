import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const ENV_FILE = ".env.local";

function existingPasscode(): string | null {
  if (!existsSync(ENV_FILE)) return null;
  const line = readFileSync(ENV_FILE, "utf8").split("\n").find((l) => l.startsWith("ORGANIZER_PASSCODE="));
  return line?.slice("ORGANIZER_PASSCODE=".length).trim() || null;
}

let passcode = existingPasscode();
if (!passcode) {
  passcode = randomBytes(24).toString("base64url");
  appendFileSync(ENV_FILE, `ORGANIZER_PASSCODE=${passcode}\n`);
  console.log(`Wrote a new ORGANIZER_PASSCODE to ${ENV_FILE}.`);
}

const hash = createHash("sha256").update(passcode).digest("hex");
console.log("Run this once in the Supabase SQL editor:\n");
console.log(
  `insert into quiz.organizer (passcode_hash) values ('${hash}')\n  on conflict (id) do update set passcode_hash = excluded.passcode_hash;`,
);
