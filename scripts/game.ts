import { z } from "zod";
import { fail, organizerRpc, requireEnv } from "./env.ts";

const created = z.object({ code: z.string(), host_token: z.string() });

async function create(packId: string | undefined, code: string | undefined): Promise<void> {
  if (!packId) fail("Usage: npm run game:create -- <pack-id> [6-digit code]");
  const { rpc, passcode } = organizerRpc();
  const appUrl = requireEnv("APP_URL");
  const result = await rpc("create_game", { p_passcode: passcode, p_pack_id: packId, p_code: code ?? null });
  if (result.kind !== "ok") fail(result.kind === "rejected" ? result.message : result.reason);
  const game = created.parse(result.data);
  console.log(`Game code: ${game.code}`);
  console.log(`Players join at: ${appUrl}/?code=${game.code}`);
  console.log(`Projector (keep private): ${appUrl}/host#token=${game.host_token}`);
}

async function remove(code: string | undefined): Promise<void> {
  if (!code) fail("Usage: npm run game:delete -- <6-digit code>");
  const { rpc, passcode } = organizerRpc();
  const result = await rpc("delete_game", { p_passcode: passcode, p_code: code });
  if (result.kind !== "ok") fail(result.kind === "rejected" ? result.message : result.reason);
  console.log(result.data === true ? `Deleted game ${code}` : `No game with code ${code}`);
}

const [command, ...args] = process.argv.slice(2);
if (command === "create") await create(args[0], args[1]);
else if (command === "delete") await remove(args[0]);
else fail("Usage: node scripts/game.ts create <pack-id> [code] | delete <code>");
