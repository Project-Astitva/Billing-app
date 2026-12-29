/**
 * POST /api/telegram/webhook – Telegram calls this for every message and button press (live site).
 *
 * Not behind the login (middleware.ts lets it through): instead, Telegram must send our secret in
 * the X-Telegram-Bot-Api-Secret-Token header. Without the right secret: 401, nothing else happens.
 * We always answer 200 once the secret is right, even if handling failed, so Telegram doesn't keep
 * re-sending the same update; the error is logged on the server.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createTelegramApi, type TelegramUpdate } from "@/server/telegram/api";
import { handleUpdate } from "@/server/telegram/bot";
import { telegramConfig } from "@/server/telegram/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameSecret(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const { token, webhookSecret, appUrl } = telegramConfig();
  if (!token || !webhookSecret) {
    return NextResponse.json({ error: "The Telegram bot is not set up" }, { status: 503 });
  }
  if (!sameSecret(request.headers.get("x-telegram-bot-api-secret-token"), webhookSecret)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  if (typeof update?.update_id !== "number") return NextResponse.json({ ok: true });

  try {
    await handleUpdate(update, { api: createTelegramApi(token), appUrl });
  } catch (error) {
    console.error("Telegram update", update.update_id, "failed:", error instanceof Error ? error.message : error);
  }
  return NextResponse.json({ ok: true });
}
