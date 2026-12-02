import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { ORGANIZER_PASSCODE_MIN_LENGTH } from "../web/src/lib/contract.ts";

const ENV_FILE = ".env.local";
const KEY = "ORGANIZER_PASSCODE=";

const lines = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8").split("\n").filter((line) => line !== "") : [];
const current = lines.find((line) => line.startsWith(KEY))?.slice(KEY.length).trim() ?? "";

let passcode = current;
if (passcode.length < ORGANIZER_PASSCODE_MIN_LENGTH || !/^[A-Za-z0-9_-]+$/.test(passcode)) {
  passcode = randomBytes(24).toString("base64url");
  const kept = lines.filter((line) => !line.startsWith(KEY));
  writeFileSync(ENV_FILE, [...kept, `${KEY}${passcode}`, ""].join("\n"));
  chmodSync(ENV_FILE, 0o600);
  console.log(`Wrote a new ORGANIZER_PASSCODE to ${ENV_FILE}.`);
}

const hash = createHash("sha256").update(passcode).digest("hex");
console.log("Run this once in the Supabase SQL editor:\n");
console.log(
  `insert into quiz.organizer (passcode_hash) values ('${hash}')\n  on conflict (id) do update set passcode_hash = excluded.passcode_hash;`,
);
