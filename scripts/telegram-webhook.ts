/**
 * Point Telegram at the live site (done once, at deploy):
 *   npm run telegram:webhook -- set https://billing.example.com
 *   npm run telegram:webhook -- info
 *   npm run telegram:webhook -- delete      (needed before `npm run telegram:poll` works again)
 *
 * "set" registers https://<site>/api/telegram/webhook together with TELEGRAM_WEBHOOK_SECRET, so
 * Telegram includes the secret on every call and the site can refuse anyone else.
 */
const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();

async function telegram(method: string, body: Record<string, unknown> = {}) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await response.json()) as { ok: boolean; result: unknown; description?: string };
  if (!json.ok) throw new Error(`${method}: ${json.description}`);
  return json.result;
}

async function main() {
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is missing");
  const [command, site] = process.argv.slice(2);

  if (command === "set") {
    if (!secret || secret.length < 32 || !/^[A-Za-z0-9_-]+$/.test(secret)) {
      throw new Error("TELEGRAM_WEBHOOK_SECRET must be at least 32 characters of A-Z, a-z, 0-9, _ or -");
    }
    const url = new URL("/api/telegram/webhook", site);
    if (url.protocol !== "https:") throw new Error("The site address must start with https://");
    await telegram("setWebhook", {
      url: url.toString(),
      secret_token: secret,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: true,
    });
    console.log("Webhook set to", url.toString());
  } else if (command === "delete") {
    await telegram("deleteWebhook");
    console.log("Webhook removed. `npm run telegram:poll` works again.");
  } else if (command === "info") {
    const info = (await telegram("getWebhookInfo")) as { url: string; pending_update_count: number; last_error_message?: string };
    console.log(info.url ? `Webhook: ${info.url}` : "No webhook (polling mode)");
    console.log("Waiting updates:", info.pending_update_count);
    if (info.last_error_message) console.log("Last error:", info.last_error_message);
  } else {
    console.log("Use: set <https://site> | info | delete");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
