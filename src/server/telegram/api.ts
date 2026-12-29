/**
 * Talking to Telegram (Bot API over HTTPS, no library needed). Only the few calls the bot uses.
 *
 * The bot logic gets a TelegramApi object instead of calling fetch itself, so tests can pass a
 * fake one that just records what would have been sent.
 * The token is part of the URL Telegram gives every bot: never log it.
 */
import "server-only";

export interface InlineButton {
  text: string;
  callback_data: string;
}

export interface TelegramApi {
  sendMessage(chatId: number, text: string, buttons?: InlineButton[][]): Promise<{ message_id: number }>;
  /** Replace a message's text (and its buttons; none = remove them). */
  editMessage(chatId: number, messageId: number, text: string, buttons?: InlineButton[][]): Promise<void>;
  /** Stop the little clock on a pressed button; `text` shows as a short toast. */
  answerCallback(callbackId: string, text?: string): Promise<void>;
  /** Send a file, optionally with a caption (HTML, at most 1024 characters) and buttons under it. */
  sendDocument(
    chatId: number,
    file: { name: string; bytes: Buffer; mimeType: string },
    caption?: string,
    buttons?: InlineButton[][],
  ): Promise<{ message_id: number }>;
  /** Replace the caption of a message with a file (and its buttons; none = remove them). */
  editCaption(chatId: number, messageId: number, caption: string, buttons?: InlineButton[][]): Promise<void>;
  sendChatAction(chatId: number, action: "typing" | "upload_document"): Promise<void>;
}

export class TelegramError extends Error {
  constructor(method: string, description: string) {
    super(`Telegram ${method} failed: ${description}`);
    this.name = "TelegramError";
  }
}

/** Every message is sent as HTML: escape what people typed. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function createTelegramApi(token: string, fetchFn: typeof fetch = fetch): TelegramApi {
  const base = `https://api.telegram.org/bot${token}`;

  async function call<T>(method: string, body: Record<string, unknown> | FormData): Promise<T> {
    const response = await fetchFn(`${base}/${method}`, {
      method: "POST",
      ...(body instanceof FormData
        ? { body }
        : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
      signal: AbortSignal.timeout(30_000),
    });
    const json = (await response.json().catch(() => null)) as { ok: boolean; result?: T; description?: string } | null;
    if (!json?.ok) throw new TelegramError(method, json?.description ?? `HTTP ${response.status}`);
    return json.result as T;
  }

  const markup = (buttons?: InlineButton[][]) => ({ reply_markup: { inline_keyboard: buttons ?? [] } });

  return {
    sendMessage: (chatId, text, buttons) =>
      call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...(buttons ? markup(buttons) : {}) }),
    editMessage: async (chatId, messageId, text, buttons) => {
      await call("editMessageText", { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...markup(buttons) });
    },
    answerCallback: async (callbackId, text) => {
      await call("answerCallbackQuery", { callback_query_id: callbackId, ...(text ? { text } : {}) });
    },
    sendDocument: (chatId, file, caption, buttons) => {
      const form = new FormData();
      form.set("chat_id", String(chatId));
      if (caption) {
        form.set("caption", caption);
        form.set("parse_mode", "HTML");
      }
      if (buttons) form.set("reply_markup", JSON.stringify(markup(buttons).reply_markup));
      form.set("document", new Blob([new Uint8Array(file.bytes)], { type: file.mimeType }), file.name);
      return call("sendDocument", form);
    },
    editCaption: async (chatId, messageId, caption, buttons) => {
      await call("editMessageCaption", { chat_id: chatId, message_id: messageId, caption, parse_mode: "HTML", ...markup(buttons) });
    },
    sendChatAction: async (chatId, action) => {
      await call("sendChatAction", { chat_id: chatId, action });
    },
  };
}

/** The parts of a Telegram update the bot reads. https://core.telegram.org/bots/api#update */
export interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  username?: string;
}
export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: { id: number; type: "private" | "group" | "supergroup" | "channel" };
  text?: string;
  /** Text under a file. */
  caption?: string;
  /** Set when the message carries a file (our bill PDFs). */
  document?: { file_name?: string };
  /** The message this one answers (when someone uses Telegram's "Reply"). */
  reply_to_message?: TelegramMessage;
  /** The buttons under a message (ours carry "<action>:<billId>"). */
  reply_markup?: { inline_keyboard?: InlineButton[][] };
}
export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: { id: string; from: TelegramUser; message?: TelegramMessage; data?: string };
}
