/**
 * Run the Telegram bot on your computer:   npm run telegram:poll
 *
 * Telegram can't reach localhost, so instead of a webhook this asks Telegram for new messages
 * (long polling) and hands each one to the same handleUpdate the live webhook uses.
 * Uses the database in .env.local – the TEST branch while we build. Stop it with Ctrl+C.
 *
 * Telegram refuses polling while a webhook is set. This script never removes a webhook on its
 * own (that would cut off the live site); it stops and tells you instead.
 */
import { createTelegramApi } from "@/server/telegram/api";
import { handleUpdate } from "@/server/telegram/bot";
import { telegramConfig } from "@/server/telegram/config";
import type { TelegramUpdate } from "@/server/telegram/api";

async function telegram<T>(token: string, method: string, body: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await response.json()) as { ok: boolean; result: T; description?: string };
  if (!json.ok) throw new Error(`${method}: ${json.description}`);
  return json.result;
}

async function main() {
  const { token, appUrl } = telegramConfig();
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is missing in .env.local");

  const me = await telegram<{ username: string }>(token, "getMe");
  const hook = await telegram<{ url: string }>(token, "getWebhookInfo");
  if (hook.url) {
    console.error(`This bot has a webhook set (${new URL(hook.url).host}), so polling won't work.`);
    console.error("If that is only a leftover test, remove it with:  npm run telegram:webhook -- delete");
    process.exit(1);
  }

  const api = createTelegramApi(token);
  console.log(`@${me.username} is listening. Send it a message in Telegram. Ctrl+C to stop.`);
  let offset = 0;
  for (;;) {
    let updates: TelegramUpdate[];
    try {
      updates = await telegram<TelegramUpdate[]>(token, "getUpdates", {
        offset,
        timeout: 30,
        allowed_updates: ["message", "callback_query"],
      });
    } catch (error) {
      console.error("Couldn't reach Telegram, trying again in 5 s:", (error as Error).message);
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    for (const update of updates) {
      offset = update.update_id + 1;
      const kind = update.callback_query ? `button ${update.callback_query.data?.split(":")[0]}` : "message";
      console.log(new Date().toLocaleTimeString("en-IN"), `update ${update.update_id}: ${kind}`);
      try {
        await handleUpdate(update, { api, appUrl });
      } catch (error) {
        console.error(`  failed:`, error instanceof Error ? error.message : error);
      }
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
