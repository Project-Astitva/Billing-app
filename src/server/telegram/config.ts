/**
 * Telegram settings, from environment variables (.env.local on your computer, Amplify on the live site):
 *   TELEGRAM_BOT_TOKEN       from @BotFather. Secret: whoever has it controls the bot.
 *   TELEGRAM_WEBHOOK_SECRET  any long random text. Telegram sends it back on every webhook call,
 *                            so we know the call really comes from Telegram.
 *   APP_URL                  optional, e.g. https://billing.example.com, for links in bot messages.
 */
import "server-only";

export function telegramConfig() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || null;
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, "") || null;
  return { token, webhookSecret, appUrl };
}
