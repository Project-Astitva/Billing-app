/**
 * Snapshots (PLAN.md §7): when a bill is issued, the business and customer details are COPIED
 * into the bill. The PDF is always made from these copies, so changing the address in Settings
 * or editing a customer next year never changes a bill that was already issued.
 * (Item lines are already copies – see bill_items.)
 */
import type { BusinessSettings, Customer } from "@prisma/client";

export interface BusinessSnapshot {
  name: string;
  /** null for the accounts without GST (Cosmox, Akshar). */
  gstin: string | null;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  bankAccountHolder: string | null;
  /** null = no logo on the bill. */
  logoPath: string | null;
  /** UPI QR image printed under the bank details. Added 25 Dec 2026: older bills don't have it (read with `?? null`). */
  upiQrPath?: string | null;
}

export interface CustomerSnapshot {
  name: string;
  gstin: string | null;
  address: string;
  city: string | null;
  state: string;
  stateCode: string;
  pincode: string | null;
  phone: string | null;
  email: string | null;
}

export function businessSnapshotOf(s: BusinessSettings): BusinessSnapshot {
  return {
    name: s.name,
    gstin: s.gstin,
    address: s.address,
    city: s.city,
    state: s.state,
    stateCode: s.stateCode,
    pincode: s.pincode,
    phone: s.phone,
    email: s.email,
    bankName: s.bankName,
    bankAccountNumber: s.bankAccountNumber,
    bankIfsc: s.bankIfsc,
    bankAccountHolder: s.bankAccountHolder,
    logoPath: s.logoPath,
    upiQrPath: s.upiQrPath,
  };
}

export function customerSnapshotOf(c: Customer): CustomerSnapshot {
  return {
    name: c.name,
    gstin: c.gstin,
    address: c.address,
    city: c.city,
    state: c.state,
    stateCode: c.stateCode,
    pincode: c.pincode,
    phone: c.phone,
    email: c.email,
  };
}
