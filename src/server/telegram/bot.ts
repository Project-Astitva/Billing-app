/**
 * The Telegram bot (PLAN.md §11). One function, handleUpdate, is called for every update – by the
 * webhook on the live site and by `npm run telegram:poll` on your computer.
 *
 *   A bill, one detail per line (send /bill for the form):
 *     Account : Project Cosmox
 *     Customer : Riya Desai
 *     Item Name : Photo shoot
 *     Quantity : 2
 *     Rate : 2500
 *     → find the saved customer (and items), save a DRAFT through the billing core
 *     → send the draft PDF to look over, with three buttons: Confirm · Edit · Cancel
 *   Reply to that PDF with only what changes ("Rate : 3000") → the same draft is updated, new PDF.
 *   Confirm → issue the bill (next number) and send the final PDF.
 *   Cancel  → delete the draft.
 *   /newcustomer with Name, Address, State… → save a new customer, ready for a bill.
 *   The short form still works too: "Bill for Shah Traders, website design, 10000 + 18% GST".
 *
 * Who may use it: only someone whose Telegram id the admin saved on their user, and who is active
 * and not deleted. They get exactly the permissions they have on the website, because every
 * action goes through the same billing core and masters (which also write the activity log,
 * source "telegram"). Everyone else gets NO reply at all – the bot stays silent – and the attempt
 * is logged ("Telegram: refused", with their Telegram id). Only private chats: groups are ignored.
 */
import "server-only";
import type { Customer, Item, User } from "@prisma/client";
import { ACCOUNT_INFO, accountUsesGst, type BillingAccount } from "@/lib/billing/accounts";
import { formatDisplayDate, fromDbDate, todayInIndia } from "@/lib/billing/dates";
import { gstTypeFor } from "@/lib/billing/gst";
import { formatINR } from "@/lib/billing/money";
import { stateName } from "@/lib/billing/states";
import { hasPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { parseBillMessage } from "@/lib/telegram/parse-bill";
import {
  BILL_FORM_HELP,
  BILL_TEMPLATE,
  CUSTOMER_FORM_HELP,
  CUSTOMER_TEMPLATE,
  looksLikeCustomer,
  looksLikeFields,
  missingForNewBill,
  parseBillForm,
  parseCustomerForm,
  type BillForm,
  type FormItem,
} from "@/lib/telegram/parse-form";
import { writeAudit } from "@/server/audit";
import { createDraft, deleteDraft, issueBill, updateDraft, type BillingContext, type BillWithItems, type DraftInputRaw } from "@/server/billing";
import { requireBillingPermission, visibleBillsWhere } from "@/server/billing/context";
import { UserError, ValidationError } from "@/server/errors";
import { createCustomer } from "@/server/masters/customers";
import { billPdf } from "@/server/pdf/bill-pdf";
import { escapeHtml as h, type InlineButton, type TelegramApi, type TelegramMessage, type TelegramUpdate, type TelegramUser } from "./api";

type LineInput = DraftInputRaw["lines"][number];

export interface BotDeps {
  api: TelegramApi;
  /** The website's address, for "edit it on the website" links. Optional. */
  appUrl?: string | null;
}

/** Callback data on the buttons: "<action>:<billId>" (Telegram allows 64 bytes). */
const CONFIRM = "c";
const EDIT = "e";
const CANCEL = "x";

/** A reply that is ready to send (HTML): a problem the person can fix, with the way to fix it. */
class BotReply extends Error {
  constructor(readonly html: string) {
    super(html.replace(/<[^>]+>/g, ""));
    this.name = "BotReply";
  }
}

const list = (lines: string[]) => lines.map((l) => `• ${h(l)}`).join("\n");
const pre = (text: string) => `<pre>${h(text)}</pre>`;

function who(from: TelegramUser): string {
  return `Telegram ${from.username ? "@" + from.username : from.first_name ?? ""} (${from.id})`.replace(/\s+\(/, " (");
}

/** Note the update id; false if we've already handled it. */
async function firstTimeSeen(updateId: number): Promise<boolean> {
  const { count } = await db.telegramUpdate.createMany({ data: [{ updateId: BigInt(updateId) }], skipDuplicates: true });
  return count === 1;
}

async function linkedUser(from: TelegramUser): Promise<User | null> {
  return db.user.findFirst({ where: { telegramUserId: String(from.id), deletedAt: null, isActive: true } });
}

async function logRejected(from: TelegramUser, reason: string, userId: string | null = null) {
  await writeAudit(db, { userId, source: "telegram", userAgent: who(from) }, {
    action: "telegram.rejected",
    after: { telegramUserId: String(from.id), username: from.username ?? null, reason },
  });
}

export async function handleUpdate(update: TelegramUpdate, deps: BotDeps): Promise<void> {
  if (!(await firstTimeSeen(update.update_id))) return;

  const callback = update.callback_query;
  const message = update.message ?? callback?.message;
  const from = update.message?.from ?? callback?.from;
  if (!from || from.is_bot || !message) return;
  const chatId = message.chat.id;

  if (message.chat.type !== "private") {
    await logRejected(from, `message in a ${message.chat.type} chat`);
    if (callback) await deps.api.answerCallback(callback.id);
    return;
  }

  const user = await linkedUser(from);
  if (!user) {
    // Not one of ours: no reply at all, only a note in the activity log (with their Telegram id,
    // so the admin can link them if they should have access).
    await logRejected(from, "Telegram id not linked to an active user");
    if (callback) await deps.api.answerCallback(callback.id);
    return;
  }
  if (user.mustChangePassword) {
    await logRejected(from, "must change password first", user.id);
    const text = "Please sign in on the website and set your new password first.";
    if (callback) await deps.api.answerCallback(callback.id, text);
    else await deps.api.sendMessage(chatId, text);
    return;
  }

  const ctx: BillingContext = {
    actor: { id: user.id, role: user.role, permissions: user.permissions },
    source: "telegram",
    ip: null,
    userAgent: who(from),
  };

  try {
    if (callback) {
      await handleButton(ctx, deps, {
        id: callback.id,
        data: callback.data ?? "",
        chatId,
        messageId: message.message_id,
        hasFile: !!message.document,
      });
    } else {
      await handleText(ctx, user, from, deps, message);
    }
  } catch (error) {
    if (error instanceof BotReply) {
      if (callback) await deps.api.answerCallback(callback.id, error.message.slice(0, 190));
      await deps.api.sendMessage(chatId, error.html);
      return;
    }
    if (!(error instanceof UserError)) throw error;
    // A problem the person can fix: tell them (the billing core already logged refusals).
    if (callback) await deps.api.answerCallback(callback.id, error.message.slice(0, 190));
    await deps.api.sendMessage(chatId, h(error.message));
  }
}

// ─── Messages ───

/** "/newcustomer …" → { command: "newcustomer", body: "…" }. "/new customer" counts too. */
function splitCommand(text: string): { command: string | null; body: string } {
  const [first, ...rest] = text.split(/\r?\n/);
  const match = /^\/([A-Za-z_]+)(?:@\w+)?\s*(.*)$/.exec(first.trim());
  if (!match) return { command: null, body: text };
  let command = match[1].toLowerCase().replace(/_/g, "");
  let tail = match[2];
  if (command === "new" && /^customer\b/i.test(tail)) {
    command = "newcustomer";
    tail = tail.replace(/^customer\b\s*/i, "");
  }
  return { command, body: [tail, ...rest].join("\n").trim() };
}

/** The draft a reply is about: our buttons under the replied-to message carry its id. */
function draftIdOf(message: TelegramMessage | undefined): string | null {
  const data = message?.reply_markup?.inline_keyboard?.flat().map((b) => b.callback_data) ?? [];
  const ours = data.find((d) => /^[cex]:/.test(d));
  return ours ? ours.slice(2) : null;
}

async function handleText(ctx: BillingContext, user: User, from: TelegramUser, deps: BotDeps, message: TelegramMessage) {
  const chatId = message.chat.id;
  const text = (message.text ?? "").trim();
  const { command, body } = splitCommand(text);

  if (command === "start" || command === "help") {
    await deps.api.sendMessage(chatId, helpText(user));
    return;
  }
  if (command === "id") {
    await deps.api.sendMessage(chatId, `Your Telegram ID: <code>${from.id}</code>`);
    return;
  }
  if (command === "bill" || command === "newbill") {
    if (body) return billFromForm(ctx, deps, chatId, body);
    await deps.api.sendMessage(chatId, billTemplateText());
    return;
  }
  if (command === "newcustomer" || command === "addcustomer" || command === "customer") {
    return customerFromForm(ctx, deps, chatId, body);
  }
  if (command) {
    await deps.api.sendMessage(chatId, "I don't know that command. Send /bill to make a bill, /newcustomer to add a customer, or /help.");
    return;
  }
  if (!text) {
    await deps.api.sendMessage(chatId, "I can only read text messages. Send /bill to see how to write a bill.");
    return;
  }

  const draftId = draftIdOf(message.reply_to_message);
  if (draftId && looksLikeFields(text)) return editDraftFromReply(ctx, deps, chatId, draftId, message.reply_to_message!, text);
  if (looksLikeCustomer(text)) return customerFromForm(ctx, deps, chatId, text);
  if (looksLikeFields(text)) return billFromForm(ctx, deps, chatId, text, message.reply_to_message);
  if (/\bbill\s+(?:for|to)\b/i.test(text.split(/\r?\n/)[0])) return billFromLine(ctx, deps, chatId, text);

  await deps.api.sendMessage(
    chatId,
    draftId
      ? "To change this draft, reply with only what changes, one per line, e.g.\n" + pre("Rate : 3000\nBill Date : 27/12/2026")
      : "I didn't understand that. Send /bill to see how to write a bill, or /newcustomer to add a customer.",
  );
}

function helpText(user: User): string {
  const canCreate = hasPermission(user, "bills.create");
  if (!canCreate) {
    return `Hello ${h(user.name)}! You don't have permission to create bills, so there isn't much I can do for you yet. Ask the admin.`;
  }
  return [
    `Hello ${h(user.name)}! I make bills for you.`,
    "",
    "<b>/bill</b> – the form for a new bill",
    "<b>/newcustomer</b> – add a customer",
    "",
    "I save every bill as a draft and send you its PDF to look over. Nothing gets a bill number until you press <b>Confirm and issue</b>.",
    "To change a draft, reply to its PDF with only what changes.",
  ].join("\n");
}

function billTemplateText(customerName?: string): string {
  const template = customerName ? BILL_TEMPLATE.replace("Customer : ", `Customer : ${customerName}`) : BILL_TEMPLATE;
  return [
    "Copy this (tap it), fill it in and send it to me:",
    pre(template),
    h(BILL_FORM_HELP),
    "",
    "Example:",
    pre("Account : Project Cosmox\nCustomer : Riya Desai\nItem Name : Photo shoot\nQuantity : 2\nRate : 2500"),
  ].join("\n");
}

// ─── A bill from the form ───

async function billFromForm(ctx: BillingContext, deps: BotDeps, chatId: number, text: string, replyTo?: TelegramMessage) {
  await requireBillingPermission(ctx, "bills.create", "create bills");
  const parsed = parseBillForm(text, todayInIndia());
  if (!parsed.ok) throw new BotReply(`Please fix this and send the bill again:\n${list(parsed.errors)}\n\nSend /bill to see the form.`);
  const form = parsed.form;

  const missing = missingForNewBill(form);
  if (missing.length) {
    // A reply to one of our PDFs whose buttons are gone: that bill can't be changed any more.
    if (replyTo?.document && form.items.length === 0 && !form.customer) {
      throw new BotReply("That bill isn't a draft any more, so it can't be changed. Reply to a draft that still has its <b>Confirm</b> button.");
    }
    throw new BotReply(`I need a few more details. Add these and send the bill again:\n${list(missing)}\n\nSend /bill to see the form.`);
  }

  void deps.api.sendChatAction(chatId, "typing").catch(() => {});
  const account = form.account!;
  const gst = accountUsesGst(account);
  const customer = await findCustomer(ctx, form.customer!);
  const lines = await toLines(form.items, gst, "form");

  const draft = await createDraft(ctx, {
    account,
    customerId: customer.id,
    date: form.date ?? null,
    dueDate: form.dueDate ?? null,
    placeOfSupplyCode: form.placeOfSupplyCode ?? null,
    gstType: gst ? (form.gstType ?? null) : null,
    notes: form.notes ?? null,
    lines,
  });
  await sendDraft(ctx, deps, chatId, draft, customer, "Draft bill", notesFor(draft, form));
}

/** Short notes under the draft: GST that was left out, or a GST choice that differs from the state. */
function notesFor(bill: BillWithItems, form?: BillForm): string[] {
  const notes: string[] = [];
  const label = ACCOUNT_INFO[bill.account].label;
  if (!accountUsesGst(bill.account)) {
    const gstWritten = form && (form.gstType || [form.defaults, ...form.items].some((i) => i.gstRate && Number(i.gstRate) > 0));
    if (gstWritten) notes.push(`${label} has no GST, so the GST lines were left out.`);
    return notes;
  }
  if (bill.gstType !== gstTypeFor(bill.placeOfSupplyCode)) {
    const state = stateName(bill.placeOfSupplyCode) ?? bill.placeOfSupplyCode;
    notes.push(
      bill.gstType === "intra"
        ? `GST is CGST + SGST (Same), although the place of supply is ${state}.`
        : `GST is IGST (Inter), although the place of supply is ${state}.`,
    );
  }
  return notes;
}

/** The old one-line format: "Bill for Shah Traders, website design, 10000 + 18% GST". */
async function billFromLine(ctx: BillingContext, deps: BotDeps, chatId: number, text: string) {
  await requireBillingPermission(ctx, "bills.create", "create bills");
  const parsed = parseBillMessage(text);
  if (!parsed.ok) {
    await deps.api.sendMessage(chatId, `${h(parsed.error)}\n\nOr send /bill for the form with one detail per line.`);
    return;
  }
  const { bill: request } = parsed;
  void deps.api.sendChatAction(chatId, "typing").catch(() => {});

  const customer = await findCustomer(ctx, request.customer);
  const gst = accountUsesGst(request.account);
  const lines = await toLines(request.lines, gst, "line");
  const draft = await createDraft(ctx, { account: request.account, customerId: customer.id, lines });
  await sendDraft(ctx, deps, chatId, draft, customer, "Draft bill", notesFor(draft));
}

/** The saved customer the person meant, or a reply that says what to do. */
async function findCustomer(ctx: BillingContext, query: string): Promise<Customer> {
  const q = query.replace(/\s+/g, " ").trim();
  const active = { deletedAt: null };

  if (/^[0-9A-Z]{15}$/i.test(q)) {
    const byGstin = await db.customer.findFirst({ where: { ...active, gstin: q.toUpperCase() } });
    if (byGstin) return byGstin;
  }
  const exact = await db.customer.findMany({ where: { ...active, name: { equals: q, mode: "insensitive" } }, take: 5 });
  if (exact.length === 1) return exact[0];
  const candidates = exact.length
    ? exact
    : await db.customer.findMany({ where: { ...active, name: { contains: q, mode: "insensitive" } }, orderBy: { name: "asc" }, take: 6 });
  if (candidates.length === 1) return candidates[0];
  if (candidates.length > 1) {
    const names = candidates.slice(0, 5).map((c) => `${c.name}${c.city ? ` (${c.city})` : ""}`);
    throw new BotReply(`More than one customer matches "${h(q)}". Send the bill again with the full name:\n${list(names)}`);
  }
  if (!hasPermission(ctx.actor, "masters.manage")) {
    throw new BotReply(`I couldn't find a saved customer called "${h(q)}". Ask someone who manages customers to add them, then send the bill again.`);
  }
  throw new BotReply(
    [
      `I couldn't find a saved customer called "${h(q)}". Add them first: copy this, fill it in and send it to me.`,
      pre(CUSTOMER_TEMPLATE.replace("Name : ", `Name : ${q}`)),
      h(CUSTOMER_FORM_HELP),
      "",
      "Then send the bill again.",
    ].join("\n"),
  );
}

/** A saved item with this name: exact match first, else the only one whose name contains it. */
async function findItem(name: string): Promise<Item | Item[] | null> {
  const active = { deletedAt: null };
  const exact = await db.item.findFirst({ where: { ...active, name: { equals: name, mode: "insensitive" } } });
  if (exact) return exact;
  const partial = await db.item.findMany({ where: { ...active, name: { contains: name, mode: "insensitive" } }, take: 6 });
  if (partial.length === 1) return partial[0];
  return partial.length > 1 ? partial : null;
}

/** One requested item: a name, and whatever was typed for it (null/undefined = take the saved item's). */
interface LineRequest {
  name?: string;
  qty?: string;
  unit?: string;
  ratePaise?: number | null;
  gstRate?: string | null;
  hsnSac?: string;
  discountPct?: string;
}

/** Every item → a bill line, or one reply listing every problem (so they can all be fixed at once). */
async function toLines(requests: LineRequest[], gst: boolean, style: "form" | "line"): Promise<LineInput[]> {
  const lines: LineInput[] = [];
  const problems: string[] = [];
  for (const [i, request] of requests.entries()) {
    const result = await toBillLine(request, gst, style);
    if (typeof result === "string") problems.push(requests.length > 1 ? `Item ${i + 1}: ${result}` : result);
    else lines.push(result);
  }
  if (problems.length) throw new BotReply(`Please fix this and send the bill again:\n${list(problems)}`);
  return lines;
}

async function toBillLine(line: LineRequest, gst: boolean, style: "form" | "line"): Promise<LineInput | string> {
  const name = line.name ?? "";
  const found = await findItem(name);
  const item = Array.isArray(found) ? null : found;

  if (Array.isArray(found) && line.ratePaise == null) {
    return `More than one saved item matches "${name}": ${found.slice(0, 5).map((i) => i.name).join(", ")}. Use the full name, or give the Rate.`;
  }
  const ratePaise = line.ratePaise ?? item?.ratePaise;
  if (ratePaise === undefined) {
    return style === "form"
      ? `There's no saved item called "${name}", so I need its Rate (e.g. Rate : 2500).`
      : `There's no saved item called "${name}", so I need the amount, e.g. "${name}, 10000 + 18% GST".`;
  }
  const gstRate = gst ? (line.gstRate ?? item?.gstRate.toString()) : "0";
  if (gstRate === undefined) {
    return style === "form"
      ? `How much GST on "${name}"? Add GST : 18% (or GST : 0% for none).`
      : `How much GST on "${name}"? Add it like "+ 18% GST" (or "no GST").`;
  }
  return {
    itemId: item?.id ?? null,
    name: item?.name ?? name,
    description: item?.description ?? null,
    hsnSac: line.hsnSac ?? item?.hsnSac ?? null,
    qty: line.qty ?? "1",
    unit: line.unit ?? item?.unit ?? "NOS",
    ratePaise,
    discountPct: line.discountPct ?? "0",
    gstRate,
  };
}

// ─── Changing a draft by replying to it ───

function hasAnyField(item: FormItem): boolean {
  return Object.values(item).some((v) => v !== undefined);
}

async function editDraftFromReply(ctx: BillingContext, deps: BotDeps, chatId: number, billId: string, replyTo: TelegramMessage, text: string) {
  await requireBillingPermission(ctx, "bills.edit", "edit draft bills");
  const parsed = parseBillForm(text, todayInIndia());
  if (!parsed.ok) throw new BotReply(`Please fix this and reply again:\n${list(parsed.errors)}`);
  const form = parsed.form;

  const bill = await db.bill.findFirst({
    where: { id: billId, deletedAt: null, ...visibleBillsWhere(ctx.actor) },
    include: { items: { orderBy: { position: "asc" } } },
  });
  if (!bill) throw new BotReply("That draft isn't there any more (it was deleted).");
  if (bill.status !== "draft") {
    throw new BotReply(`That bill is already issued as <b>${h(bill.number ?? "")}</b>, so it can't change. To correct it, cancel it on the website and make a new one.`);
  }

  void deps.api.sendChatAction(chatId, "typing").catch(() => {});
  const account: BillingAccount = form.account ?? bill.account;
  const gst = accountUsesGst(account);
  const customer = form.customer
    ? await findCustomer(ctx, form.customer)
    : bill.customerId
      ? await db.customer.findUnique({ where: { id: bill.customerId } })
      : null;

  // Items: written again with Item Name → they replace the old ones. Only Quantity/Rate/GST… →
  // those change on every item already on the draft.
  let lines: LineInput[];
  if (form.items.length) {
    lines = await toLines(form.items, gst, "form");
  } else {
    const change = form.defaults;
    lines = bill.items.map((l) => ({
      itemId: l.itemId,
      name: l.name,
      description: l.description,
      hsnSac: change.hsnSac ?? l.hsnSac,
      qty: change.qty ?? l.qty.toString(),
      unit: change.unit ?? l.unit,
      ratePaise: change.ratePaise ?? l.ratePaise,
      discountPct: change.discountPct ?? l.discountPct.toString(),
      gstRate: change.gstRate ?? l.gstRate.toString(),
    }));
    if (gst && !accountUsesGst(bill.account) && change.gstRate === undefined) {
      throw new BotReply(`${ACCOUNT_INFO[account].label} bills have GST: add the rate too, e.g.\n${pre(`Account : ${ACCOUNT_INFO[account].label}\nGST : 18%`)}`);
    }
    if (!hasAnyField(change) && !form.account && !form.customer && !form.date && !form.dueDate && !form.gstType && !form.placeOfSupplyCode && form.notes === undefined) {
      throw new BotReply("I didn't see anything to change. Reply with only what changes, e.g.\n" + pre("Rate : 3000"));
    }
  }

  // A new customer or place of supply → GST type is worked out again unless written.
  const placeChanged = !!form.customer || !!form.placeOfSupplyCode;
  const updated = await updateDraft(ctx, billId, {
    account,
    customerId: customer?.id ?? null,
    date: form.date ?? fromDbDate(bill.date),
    dueDate: form.dueDate ?? (bill.dueDate ? fromDbDate(bill.dueDate) : null),
    placeOfSupplyCode: form.placeOfSupplyCode ?? (form.customer ? null : bill.placeOfSupplyCode),
    gstType: gst ? (form.gstType ?? (placeChanged || !accountUsesGst(bill.account) ? null : bill.gstType)) : null,
    reverseCharge: bill.reverseCharge,
    terms: bill.terms,
    notes: form.notes ?? bill.notes,
    lines,
  });

  // The old PDF's buttons go away, so only the new one can be confirmed.
  const note = "<i>Changed – the updated draft is below.</i>";
  await (replyTo.document ? deps.api.editCaption(chatId, replyTo.message_id, note) : deps.api.editMessage(chatId, replyTo.message_id, note)).catch(() => {});
  await sendDraft(ctx, deps, chatId, updated, customer, "Draft bill (updated)", notesFor(updated, form));
}

// ─── Sending a draft ───

function buttonsFor(billId: string): InlineButton[][] {
  return [
    [{ text: "Confirm and issue", callback_data: `${CONFIRM}:${billId}` }],
    [
      { text: "Edit", callback_data: `${EDIT}:${billId}` },
      { text: "Cancel", callback_data: `${CANCEL}:${billId}` },
    ],
  ];
}

/** How long a caption looks to Telegram: tags don't count, &amp; counts as one character. */
function visibleLength(html: string): number {
  return html.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt);/g, "x").length;
}

/** The draft's PDF with the summary and buttons under it (or the summary alone without PDF access). */
async function sendDraft(
  ctx: BillingContext,
  deps: BotDeps,
  chatId: number,
  bill: BillWithItems,
  customer: { name: string; gstin: string | null } | null,
  heading: string,
  notes: string[],
) {
  const summary = [draftSummary(bill, customer, heading), ...(notes.length ? ["", ...notes.map((n) => `<i>${h(n)}</i>`)] : [])].join("\n");
  const buttons = buttonsFor(bill.id);
  const pdf = hasPermission(ctx.actor, "bills.download") ? await billPdfFor(ctx, deps, chatId, bill.id) : null;
  if (!pdf) {
    await deps.api.sendMessage(chatId, summary, buttons);
    return;
  }

  const fileName = `${(customer?.name ?? "Bill").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)} DRAFT.pdf`;
  let caption = summary;
  if (visibleLength(summary) > 1000) {
    // Too long for a caption (Telegram allows 1024): the summary goes first, a short caption under the PDF.
    await deps.api.sendMessage(chatId, summary);
    caption = `<b>${h(heading)}</b> · ${h(customer?.name ?? "")} · <b>${formatINR(bill.grandTotal)}</b>\nPress <b>Confirm and issue</b> when it looks right.`;
  }
  await deps.api.sendDocument(chatId, { name: fileName, bytes: pdf, mimeType: "application/pdf" }, caption, buttons);
}

async function billPdfFor(ctx: BillingContext, deps: BotDeps, chatId: number, billId: string): Promise<Buffer | null> {
  void deps.api.sendChatAction(chatId, "upload_document").catch(() => {});
  return (await billPdf(ctx, billId))?.pdf ?? null;
}

/** What the bill will look like, in a chat message (HTML). */
export function draftSummary(bill: BillWithItems, customer: { name: string; gstin: string | null } | null, heading: string): string {
  const gst = accountUsesGst(bill.account);
  const out: string[] = [`<b>${h(heading)}</b> · ${ACCOUNT_INFO[bill.account].label}`];
  if (customer) out.push(`<b>${h(customer.name)}</b>${gst ? ` · ${customer.gstin ? `GSTIN ${customer.gstin}` : "Unregistered"}` : ""}`);
  out.push(
    `Date: ${formatDisplayDate(fromDbDate(bill.date))}` +
      (gst ? ` · Place of supply: ${h(bill.placeOfSupply)} · ${bill.gstType === "intra" ? "CGST + SGST" : "IGST"}` : ""),
  );
  out.push("");
  for (const [i, l] of bill.items.entries()) {
    const unit = l.unit !== "NOS" ? ` ${h(l.unit)}` : "";
    const tax = gst ? ` + ${l.gstRate.toString()}% GST` : "";
    const discount = Number(l.discountPct) > 0 ? ` − ${l.discountPct.toString()}%` : "";
    out.push(`${i + 1}. ${h(l.name)}${l.hsnSac ? ` <i>(${l.hsnSac})</i>` : ""}`);
    out.push(`    ${l.qty.toString()}${unit} × ${formatINR(l.ratePaise)}${discount}${tax} = ${formatINR(l.total)}`);
  }
  out.push("");
  out.push(`Subtotal: ${formatINR(bill.subtotal)}`);
  if (gst) {
    out.push(bill.gstType === "intra" ? `CGST: ${formatINR(bill.cgst)} · SGST: ${formatINR(bill.sgst)}` : `IGST: ${formatINR(bill.igst)}`);
  }
  if (bill.roundOff !== 0) out.push(`Round off: ${bill.roundOff > 0 ? "+" : ""}${formatINR(bill.roundOff)}`);
  out.push(`<b>Total: ${formatINR(bill.grandTotal)}</b>`);
  if (bill.status === "draft") {
    out.push("", "Looks right? Press <b>Confirm and issue</b> for the bill number.", "To change something, reply to this message with only what changes, e.g. <code>Rate : 3000</code>.");
  }
  return out.join("\n");
}

// ─── A new customer ───

const CUSTOMER_LABELS: Record<string, string> = {
  name: "Name",
  gstin: "GSTIN",
  address: "Address",
  city: "City",
  stateCode: "State",
  pincode: "PIN Code",
  phone: "Phone",
  email: "Email",
};

async function customerFromForm(ctx: BillingContext, deps: BotDeps, chatId: number, text: string) {
  await requireBillingPermission(ctx, "masters.manage", "add customers");
  if (!text.trim()) {
    await deps.api.sendMessage(chatId, ["Copy this (tap it), fill it in and send it to me:", pre(CUSTOMER_TEMPLATE), h(CUSTOMER_FORM_HELP)].join("\n"));
    return;
  }
  const parsed = parseCustomerForm(text);
  if (!parsed.ok) throw new BotReply(`Please fix this and send the customer again:\n${list(parsed.errors)}\n\nSend /newcustomer to see the form.`);
  const input = parsed.customer;

  const sameName = await db.customer.findFirst({ where: { deletedAt: null, name: { equals: input.name!, mode: "insensitive" } } });
  if (sameName) {
    throw new BotReply(
      `There's already a customer called <b>${h(sameName.name)}</b>${sameName.city ? ` (${h(sameName.city)})` : ""}, so I didn't add another. ` +
        "You can make a bill for them now. If it really is a different customer, add them on the website.",
    );
  }
  if (input.gstin) {
    const sameGstin = await db.customer.findFirst({ where: { deletedAt: null, gstin: input.gstin } });
    if (sameGstin) throw new BotReply(`GSTIN ${h(input.gstin)} already belongs to <b>${h(sameGstin.name)}</b>, so I didn't add another customer.`);
  }

  let customer: Customer;
  try {
    customer = await createCustomer(ctx, input);
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    const problems = Object.entries(error.fieldErrors).map(([field, message]) => `${CUSTOMER_LABELS[field] ?? field}: ${message}`);
    throw new BotReply(`Please fix this and send the customer again:\n${list(problems)}`);
  }

  const place = [customer.city, customer.state].filter(Boolean).join(", ");
  await deps.api.sendMessage(
    chatId,
    [
      `Saved customer <b>${h(customer.name)}</b>${place ? ` · ${h(place)}` : ""} · ${customer.gstin ? `GSTIN ${customer.gstin}` : "Unregistered"}`,
      "",
      hasPermission(ctx.actor, "bills.create") ? `Now a bill for them – copy, fill in and send:\n${pre(BILL_TEMPLATE.replace("Customer : ", `Customer : ${customer.name}`))}` : "",
    ]
      .join("\n")
      .trim(),
  );
}

// ─── Buttons ───

async function handleButton(
  ctx: BillingContext,
  deps: BotDeps,
  press: { id: string; data: string; chatId: number; messageId: number; hasFile: boolean },
) {
  const [action, billId] = press.data.split(":");
  if (!billId) {
    await deps.api.answerCallback(press.id);
    return;
  }
  /** Change the pressed message: the caption under a PDF, or the text of a plain message. Buttons go away. */
  const replaceMessage = (html: string) =>
    press.hasFile ? deps.api.editCaption(press.chatId, press.messageId, html) : deps.api.editMessage(press.chatId, press.messageId, html);

  if (action === CONFIRM) {
    let issued: BillWithItems;
    try {
      issued = await issueBill(ctx, billId);
    } catch (error) {
      // Pressed twice, or issued on the website meanwhile: say so instead of an error.
      const bill = await db.bill.findUnique({ where: { id: billId }, select: { status: true, number: true, createdById: true } });
      if (error instanceof UserError && bill?.status === "issued" && bill.createdById === ctx.actor.id) {
        await deps.api.answerCallback(press.id, `Already issued as ${bill.number}`);
        return;
      }
      // Still a draft (e.g. its date is before the last bill's): say how to fix it from here.
      if (error instanceof UserError && bill?.status === "draft") {
        const example = /date/i.test(error.message) ? `Bill Date : ${todayInIndia().split("-").reverse().join("/")}` : "Rate : 3000";
        throw new BotReply(`${h(error.message)}\n\nTo fix it, reply to the draft PDF with the change, e.g. <code>${h(example)}</code>, then press Confirm on the new one.`);
      }
      throw error;
    }
    const customer = issued.customerId ? await db.customer.findUnique({ where: { id: issued.customerId } }) : null;
    await replaceMessage(
      press.hasFile
        ? `<b>Issued as ${h(issued.number ?? "")}</b> · ${h(customer?.name ?? "")} · ${formatINR(issued.grandTotal)}\nThis was the draft; the final bill is below.`
        : draftSummary(issued, customer, `Issued as ${issued.number}`),
    );
    await deps.api.answerCallback(press.id, `Issued as ${issued.number}`);
    await sendPdf(ctx, deps, press.chatId, issued);
    return;
  }

  if (action === EDIT) {
    await deps.api.answerCallback(press.id);
    await deps.api.sendMessage(
      press.chatId,
      [
        "To change this draft, <b>reply</b> to it (swipe left on it, or long-press → Reply) with only what changes, e.g.",
        pre("Rate : 3000\nBill Date : 27/12/2026"),
        "To change the items, write them all again, each starting with Item Name. I'll update the draft and send you the new PDF.",
        deps.appUrl ? `\nOr edit it on the website: ${deps.appUrl}/bills/${billId}/edit` : "",
      ]
        .join("\n")
        .trim(),
    );
    return;
  }

  if (action === CANCEL) {
    if (!hasPermission(ctx.actor, "bills.cancel")) {
      await deps.api.answerCallback(press.id, "You can't delete drafts");
      await deps.api.sendMessage(press.chatId, "You don't have permission to delete drafts, so this one stays under Drafts on the website.");
      return;
    }
    await deleteDraft(ctx, billId);
    await replaceMessage("<b>Cancelled.</b> The draft was deleted; no bill number was used.");
    await deps.api.answerCallback(press.id, "Draft deleted");
    return;
  }

  await deps.api.answerCallback(press.id);
}

async function sendPdf(ctx: BillingContext, deps: BotDeps, chatId: number, bill: BillWithItems) {
  if (!hasPermission(ctx.actor, "bills.download")) {
    await deps.api.sendMessage(chatId, "You don't have permission to receive bill PDFs. Someone with access can download it from the website.");
    return;
  }
  void deps.api.sendChatAction(chatId, "upload_document").catch(() => {});
  const pdf = await billPdf(ctx, bill.id);
  if (!pdf) return;
  await deps.api.sendDocument(
    chatId,
    { name: pdf.fileName, bytes: pdf.pdf, mimeType: "application/pdf" },
    `<b>${h(bill.number ?? "")}</b> · ${formatINR(bill.grandTotal)}`,
  );
}

