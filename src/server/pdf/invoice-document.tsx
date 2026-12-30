/**
 * The invoice layout (template version 1), drawn with @react-pdf/renderer.
 * It looks like React, but these are PDF building blocks (View = box, Text = text), not HTML.
 *
 * Layout follows docs/sample-bill.pdf, with the fixes from PLAN.md §4:
 * HSN/SAC column (a dash when a line has none), amounts never break mid-number, customer state from the state field,
 * "Reverse Charge" line, "Authorized Signatory" once, IGST replaces CGST/SGST for other states.
 *
 * Bills of an account without GST (data.gst = false) print as a plain "INVOICE": no GSTIN, place of
 * supply, reverse charge, HSN/SAC, GST columns, tax totals or GST breakdown.
 *
 * All text arrives ready-made from invoice-data.ts – this file only decides where it goes.
 */
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { InvoiceData } from "./invoice-data";
import { formatPhone } from "@/lib/input-rules";

// The bill's colours. Mostly the app's light palette (globals.css, html:root --pa-*), but the
// accent is a calm slate-navy instead of the app's bright blue, which looked too loud on paper.
// Bills are printed on white paper, so the light colours are used even when the app is in dark mode.
const ACCENT = "#2C4A6E"; // slate-navy: top bar, title, table header, grand total
const DARK = "#17191F"; // --pa-text / --pa-secondary
const TEXT = "#3A404C"; // a step softer than --pa-text, for body copy
const MUTED = "#596273"; // --pa-text-muted
const LINE = "#E1E5EB"; // --pa-border
const SOFT = "#F5F7FA"; // --pa-bg
const ACCENT_SOFT = "#EDF1F6"; // a pale tint of ACCENT (GST breakdown header)
const DANGER = "#DC2626"; // --destructive

/** Printed above the signature line on every bill. */
const SIGNATORY_NAME = "Meet Brahmbhatt";

const s = StyleSheet.create({
  page: { fontFamily: "Inter", fontSize: 9, color: TEXT, paddingTop: 34, paddingBottom: 46, paddingHorizontal: 32 },
  topBar: { position: "absolute", top: 0, left: 0, right: 0, height: 6, backgroundColor: ACCENT },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  headerLeft: { flexDirection: "row", flexShrink: 1, paddingRight: 12 },
  logo: { width: 62, height: 24, marginRight: 12, marginTop: 2, objectFit: "contain" },
  businessName: { fontSize: 14, fontWeight: 700, color: DARK, marginBottom: 3 },
  small: { fontSize: 8.5, color: MUTED, lineHeight: 1.45 },
  label: { fontWeight: 600, color: DARK },

  headerRight: { alignItems: "flex-end", minWidth: 170 },
  title: { fontSize: 17, fontWeight: 700, color: ACCENT, marginBottom: 6, letterSpacing: 0.5 },
  metaRow: { flexDirection: "row", justifyContent: "flex-end", marginBottom: 2.5 },
  metaLabel: { fontSize: 8.5, color: MUTED, marginRight: 6 },
  metaValue: { fontSize: 8.5, color: DARK, fontWeight: 600 },

  sectionLabel: { fontSize: 8, fontWeight: 700, color: MUTED, letterSpacing: 0.6, marginBottom: 4 },
  billTo: { paddingVertical: 12 },
  customerName: { fontSize: 11, fontWeight: 700, color: DARK, marginBottom: 2 },

  table: { borderRadius: 3 },
  tableHead: { flexDirection: "row", backgroundColor: ACCENT, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  th: {
    color: "#FFFFFF",
    fontSize: 7.5,
    fontWeight: 700,
    paddingVertical: 7,
    paddingHorizontal: 4,
    letterSpacing: 0.3,
  },
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE },
  td: { fontSize: 8.5, paddingVertical: 6, paddingHorizontal: 4, color: DARK },
  itemName: { fontWeight: 600, color: DARK },
  itemDesc: { fontSize: 7.5, color: MUTED, marginTop: 1.5, lineHeight: 1.35 },
  taxLine: { fontSize: 7.5, color: TEXT },

  summary: { flexDirection: "row", paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: LINE },
  summaryLeft: { flex: 1, paddingRight: 24 },
  words: { fontSize: 9, fontStyle: "italic", fontWeight: 400, color: DARK, marginBottom: 10, lineHeight: 1.4 },
  summaryRight: { width: 210 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 5 },
  totalLabel: { fontSize: 9, color: MUTED },
  totalValue: { fontSize: 9, color: DARK },
  grandRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1.2,
    borderTopColor: DARK,
    paddingTop: 7,
    marginTop: 3,
  },
  grandLabel: { fontSize: 11, fontWeight: 700, color: DARK },
  grandValue: { fontSize: 12, fontWeight: 700, color: ACCENT },

  bankTable: { marginBottom: 2 },
  bankRow: { flexDirection: "row", marginBottom: 2 },
  bankLabel: { width: 54, fontSize: 8.5, color: MUTED },
  bankValue: { flex: 1, fontSize: 8.5, color: DARK, fontWeight: 600 },
  qrRow: { flexDirection: "row", alignItems: "center", marginTop: 8 },
  qr: { width: 84, height: 84, marginRight: 10 },
  qrText: { flexShrink: 1, maxWidth: 150 },
  qrTitle: { fontSize: 9, fontWeight: 700, color: DARK, marginBottom: 2 },

  breakdownBox: {
    marginTop: 14,
    padding: 10,
    backgroundColor: SOFT,
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 4,
  },
  bHead: { flexDirection: "row", backgroundColor: ACCENT_SOFT },
  bTh: { fontSize: 7.5, fontWeight: 700, color: DARK, paddingVertical: 4, paddingHorizontal: 5 },
  bRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE },
  bTd: { fontSize: 8, paddingVertical: 4, paddingHorizontal: 5, color: DARK },

  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 18 },
  footerLeft: { flex: 1, paddingRight: 30 },
  footerText: { fontSize: 8.5, color: TEXT, marginBottom: 8, lineHeight: 1.4 },
  signBox: { width: 200, alignItems: "flex-end" },
  signFor: { fontSize: 9, fontWeight: 700, color: DARK },
  signSpace: { height: 26 },
  signName: { fontSize: 9, color: DARK, fontWeight: 600, marginBottom: 3 },
  signLine: { width: 170, borderTopWidth: 1, borderTopColor: MUTED, borderStyle: "dashed", marginBottom: 4 },
  signText: { fontSize: 8.5, color: TEXT, fontWeight: 600 },

  pageFooter: {
    position: "absolute",
    bottom: 18,
    left: 32,
    right: 32,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  pageFooterText: { fontSize: 7, color: MUTED },

  watermark: {
    position: "absolute",
    top: 380,
    left: 0,
    right: 0,
    textAlign: "center",
    fontSize: 80,
    fontWeight: 700,
    opacity: 0.07,
    transform: "rotate(-30deg)",
  },
  stamp: { marginTop: 8, padding: 6, borderWidth: 1, borderColor: DANGER, borderRadius: 3 },
  stampText: { fontSize: 8.5, color: DANGER, fontWeight: 600 },
});

/**
 * Column widths in points (A4 content width is 531). The money columns are wide enough for
 * ₹99,99,999.99, and words never break inside (see fonts.ts), so "₹11,000.0 0" can't happen.
 */
type ColumnKey = "item" | "hsn" | "qty" | "rate" | "disc" | "gst" | "cgstSgst" | "igst" | "total";
interface Column {
  key: ColumnKey;
  title: string;
  width?: number;
  flex?: number;
  align?: "right";
}

function columns(data: InvoiceData): Column[] {
  if (!data.gst) {
    return [
      { key: "item", title: "ITEM", flex: 1 },
      { key: "qty", title: "QTY", width: 56, align: "right" },
      { key: "rate", title: "RATE", width: 84, align: "right" },
      { key: "disc", title: "DISC %", width: 52, align: "right" },
      { key: "total", title: "TOTAL", width: 90, align: "right" },
    ];
  }
  const tax: Column =
    data.gstType === "intra"
      ? { key: "cgstSgst", title: "CGST / SGST", width: 82, align: "right" }
      : { key: "igst", title: "IGST", width: 70, align: "right" };
  return [
    { key: "item", title: "ITEM", flex: 1 },
    { key: "hsn", title: "HSN/SAC", width: 50 },
    { key: "qty", title: "QTY", width: 40, align: "right" },
    { key: "rate", title: "RATE", width: 68, align: "right" },
    { key: "disc", title: "DISC %", width: 38, align: "right" },
    { key: "gst", title: "GST %", width: 36, align: "right" },
    tax,
    { key: "total", title: "TOTAL", width: 72, align: "right" },
  ];
}

const cell = (col: Column) => ({ width: col.width, flex: col.flex, textAlign: col.align ?? ("left" as const) });

/** One cell of an item row. */
function LineCell({ col, line }: { col: Column; line: InvoiceData["lines"][number] }) {
  switch (col.key) {
    case "item":
      return (
        <View style={[s.td, cell(col)]}>
          <Text style={s.itemName}>{line.name}</Text>
          {line.description && <Text style={s.itemDesc}>{line.description}</Text>}
        </View>
      );
    case "cgstSgst":
      return (
        <View style={[s.td, cell(col)]}>
          <Text style={s.taxLine}>C: {line.cgst}</Text>
          <Text style={s.taxLine}>S: {line.sgst}</Text>
        </View>
      );
    case "total":
      return <Text style={[s.td, cell(col), { fontWeight: 700 }]}>{line.total}</Text>;
    default: {
      const text = {
        hsn: line.hsnSac,
        qty: line.qty,
        rate: line.rate,
        disc: line.discount,
        gst: line.gstRate,
        igst: line.igst,
      }[col.key];
      return <Text style={[s.td, cell(col)]}>{text}</Text>;
    }
  }
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.metaRow}>
      <Text style={s.metaLabel}>{label}</Text>
      <Text style={s.metaValue}>{value}</Text>
    </View>
  );
}

/** One line of the payment details; left out when the value isn't filled in. */
function BankRow({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <View style={s.bankRow}>
      <Text style={s.bankLabel}>{label}</Text>
      <Text style={s.bankValue}>{value}</Text>
    </View>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.totalRow}>
      <Text style={s.totalLabel}>{label}</Text>
      <Text style={s.totalValue}>{value}</Text>
    </View>
  );
}

export function InvoiceDocument({
  data,
  logo,
  upiQr = null,
}: {
  data: InvoiceData;
  logo: Buffer | null;
  /** The account's UPI QR code (PNG), printed under the payment details. */
  upiQr?: Buffer | null;
}) {
  const cols = columns(data);
  const intra = data.gstType === "intra";
  const b = data.business;

  return (
    <Document
      title={`${data.gst ? "Tax Invoice" : "Invoice"} ${data.number}`}
      author={b.name}
      creator={b.name}
      producer={b.name}
    >
      <Page size="A4" style={s.page}>
        <View style={s.topBar} fixed />

        {/* ── 1. Header ── */}
        <View style={s.header}>
          <View style={s.headerLeft}>
            {/* react-pdf images have no alt text (this is a PDF, not HTML) */}
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            {logo && <Image style={s.logo} src={{ data: logo, format: "png" }} />}
            <View style={{ flexShrink: 1 }}>
              <Text style={s.businessName}>{b.name}</Text>
              {data.gst && b.gstin && (
                <Text style={[s.small, { color: DARK }]}>
                  <Text style={s.label}>GSTIN: </Text>
                  {b.gstin}
                </Text>
              )}
              <Text style={s.small}>{b.addressLine}</Text>
              <Text style={s.small}>
                Ph: {formatPhone(b.phone)} | Email: {b.email}
              </Text>
            </View>
          </View>
          <View style={s.headerRight}>
            <Text style={s.title}>{data.title}</Text>
            <MetaRow label="Invoice No:" value={data.number} />
            <MetaRow label="Date:" value={data.date} />
            {data.dueDate && <MetaRow label="Due Date:" value={data.dueDate} />}
            {data.gst && (
              <>
                <MetaRow label="Place of Supply:" value={data.placeOfSupply} />
                <MetaRow label="Reverse Charge:" value={data.reverseCharge} />
              </>
            )}
          </View>
        </View>

        {/* ── 2. Bill to ── */}
        <View style={s.billTo}>
          <Text style={s.sectionLabel}>BILL TO</Text>
          {data.customer ? (
            <>
              <Text style={s.customerName}>{data.customer.name}</Text>
              {data.gst && data.customer.gstin && (
                <Text style={[s.small, { color: DARK }]}>
                  <Text style={s.label}>GSTIN: </Text>
                  {data.customer.gstin}
                </Text>
              )}
              {data.customer.addressLines.map((line, i) => (
                <Text key={i} style={s.small}>
                  {line}
                </Text>
              ))}
              <Text style={s.small}>
                <Text style={s.label}>State: </Text>
                {data.customer.stateLine}
                {data.customer.phone ? `   |   Ph: ${formatPhone(data.customer.phone)}` : ""}
              </Text>
            </>
          ) : (
            <Text style={s.small}>No customer chosen yet</Text>
          )}
        </View>

        {/* ── 3. Items ── */}
        <View style={s.table}>
          <View style={s.tableHead}>
            {cols.map((col) => (
              <Text key={col.key} style={[s.th, cell(col)]}>
                {col.title}
              </Text>
            ))}
          </View>
          {data.lines.map((line, i) => (
            <View key={i} style={s.row} wrap={false}>
              {cols.map((col) => (
                <LineCell key={col.key} col={col} line={line} />
              ))}
            </View>
          ))}
        </View>

        {/* ── 4. Words + bank | totals ── */}
        <View style={s.summary} wrap={false}>
          <View style={s.summaryLeft}>
            <Text style={s.sectionLabel}>AMOUNT IN WORDS</Text>
            <Text style={s.words}>{data.amountInWords}</Text>
            {(data.bank || upiQr) && <Text style={s.sectionLabel}>PAYMENT DETAILS</Text>}
            {data.bank && (
              <View style={s.bankTable}>
                <BankRow label="Bank" value={data.bank.name} />
                <BankRow label="A/C name" value={data.bank.holder} />
                <BankRow label="A/C no." value={data.bank.accountNumber} />
                <BankRow label="IFSC" value={data.bank.ifsc} />
              </View>
            )}
            {upiQr && (
              <View style={s.qrRow}>
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                <Image style={s.qr} src={{ data: upiQr, format: "png" }} />
                <View style={s.qrText}>
                  <Text style={s.qrTitle}>Scan to pay</Text>
                  <Text style={s.small}>Use any UPI app: GPay, PhonePe, Paytm or your bank&apos;s app.</Text>
                </View>
              </View>
            )}
          </View>
          <View style={s.summaryRight}>
            <TotalRow label="Subtotal" value={data.totals.subtotal} />
            {data.gst &&
              (intra ? (
                <>
                  <TotalRow label="CGST Total" value={data.totals.cgst} />
                  <TotalRow label="SGST Total" value={data.totals.sgst} />
                </>
              ) : (
                <TotalRow label="IGST Total" value={data.totals.igst} />
              ))}
            {data.totals.roundOff && <TotalRow label="Round Off" value={data.totals.roundOff} />}
            <View style={s.grandRow}>
              <Text style={s.grandLabel}>Grand Total</Text>
              <Text style={s.grandValue}>{data.totals.grandTotal}</Text>
            </View>
          </View>
        </View>

        {/* ── 5. GST breakdown (only on bills with GST) ── */}
        {data.gst && (
          <View style={s.breakdownBox} wrap={false}>
            <Text style={[s.sectionLabel, { color: DARK }]}>GST TAX BREAKDOWN (STATUTORY)</Text>
            <View style={s.bHead}>
              <Text style={[s.bTh, { flex: 1 }]}>Rate %</Text>
              <Text style={[s.bTh, { width: 100, textAlign: "right" }]}>Taxable Value</Text>
              {intra ? (
                <>
                  <Text style={[s.bTh, { width: 85, textAlign: "right" }]}>CGST</Text>
                  <Text style={[s.bTh, { width: 85, textAlign: "right" }]}>SGST</Text>
                </>
              ) : (
                <Text style={[s.bTh, { width: 100, textAlign: "right" }]}>IGST</Text>
              )}
              <Text style={[s.bTh, { width: 95, textAlign: "right" }]}>Total Tax</Text>
            </View>
            {data.breakdown.map((r) => (
              <View key={r.rate} style={s.bRow}>
                <Text style={[s.bTd, { flex: 1 }]}>{r.rate}</Text>
                <Text style={[s.bTd, { width: 100, textAlign: "right" }]}>{r.taxable}</Text>
                {intra ? (
                  <>
                    <Text style={[s.bTd, { width: 85, textAlign: "right" }]}>{r.cgst}</Text>
                    <Text style={[s.bTd, { width: 85, textAlign: "right" }]}>{r.sgst}</Text>
                  </>
                ) : (
                  <Text style={[s.bTd, { width: 100, textAlign: "right" }]}>{r.igst}</Text>
                )}
                <Text style={[s.bTd, { width: 95, textAlign: "right" }]}>{r.totalTax}</Text>
              </View>
            ))}
          </View>
        )}

        {data.status === "cancelled" && data.cancelReason && (
          <View style={s.stamp} wrap={false}>
            <Text style={s.stampText}>This invoice was cancelled. Reason: {data.cancelReason}</Text>
          </View>
        )}

        {/* Push the footer to the bottom of the last page */}
        <View style={{ flexGrow: 1 }} />

        {/* ── 6. Footer ── */}
        <View style={s.footer} wrap={false}>
          <View style={s.footerLeft}>
            {data.terms && (
              <>
                <Text style={s.sectionLabel}>TERMS & CONDITIONS</Text>
                <Text style={s.footerText}>{data.terms}</Text>
              </>
            )}
            {data.notes && (
              <>
                <Text style={s.sectionLabel}>NOTES</Text>
                <Text style={s.footerText}>{data.notes}</Text>
              </>
            )}
          </View>
          <View style={s.signBox}>
            <Text style={s.signFor}>For {b.name}</Text>
            <View style={s.signSpace} />
            <Text style={s.signName}>{SIGNATORY_NAME}</Text>
            <View style={s.signLine} />
            <Text style={s.signText}>Authorized Signatory</Text>
          </View>
        </View>

        {/* Drawn last so it lies on top of everything; faint enough not to hide any text. */}
        {data.status !== "issued" && (
          <Text style={[s.watermark, { color: data.status === "cancelled" ? DANGER : DARK }]} fixed>
            {data.status === "cancelled" ? "CANCELLED" : "DRAFT"}
          </Text>
        )}
        <View style={s.pageFooter} fixed>
          <Text style={s.pageFooterText}>This is a computer-generated invoice.</Text>
          <Text
            style={s.pageFooterText}
            render={({ pageNumber, totalPages }) => `${data.number}  ·  Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}
