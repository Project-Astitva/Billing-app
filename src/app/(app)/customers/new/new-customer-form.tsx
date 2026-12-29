"use client";

import { ImageUp, Upload } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Button } from "primereact/button";
import { ProgressBar } from "primereact/progressbar";
import { Notice } from "@/components/notice";
import { parseCustomerText } from "@/lib/customer-ocr";
import { cn } from "@/lib/utils";
import { createCustomerAction } from "../actions";
import { CustomerForm, type CustomerFormValues } from "../customer-form";

const ACCEPT = ["image/png", "image/jpeg", "image/webp"];
/** OCR reads small text better when it's bigger: small screenshots are enlarged to this width. */
const MIN_WIDTH = 1400;

type Status =
  | { kind: "idle" }
  | { kind: "reading"; label: string; progress: number | null }
  | { kind: "done"; found: number; warnings: string[] }
  | { kind: "error"; message: string };

const EMPTY: CustomerFormValues = {
  name: "",
  gstin: null,
  address: "",
  city: null,
  stateCode: "24",
  pincode: null,
  phone: null,
  email: null,
};

/**
 * New customer = "Fill from a screenshot" + the normal customer form.
 * The screenshot is read in this browser with free OCR (tesseract.js) – it is never uploaded.
 * What is found fills the form; the person checks it, types the rest and saves.
 */
export function NewCustomerForm() {
  const [initial, setInitial] = useState<CustomerFormValues>(EMPTY);
  // A new key remounts the form, so it shows the new values.
  const [formKey, setFormKey] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const formArea = useRef<HTMLDivElement>(null);
  const reading = status.kind === "reading";
  const readingRef = useRef(false);

  /** What is typed in the form right now, so reading doesn't wipe it where nothing was found. */
  function currentValues(): CustomerFormValues {
    const form = formArea.current?.querySelector("form");
    if (!form) return initial;
    const data = new FormData(form);
    const get = (key: string) => String(data.get(key) ?? "").trim();
    return {
      name: get("name"),
      gstin: get("gstin") || null,
      address: get("address"),
      city: get("city") || null,
      stateCode: get("stateCode") || initial.stateCode,
      pincode: get("pincode") || null,
      phone: get("phone") || null,
      email: get("email") || null,
    };
  }

  async function read(file: Blob) {
    if (readingRef.current) return;
    if (!ACCEPT.includes(file.type)) {
      setStatus({ kind: "error", message: "Use a screenshot or photo (PNG, JPG or WebP)." });
      return;
    }
    readingRef.current = true;
    setStatus({ kind: "reading", label: "Getting the text reader ready…", progress: null });
    try {
      const image = await prepareImage(file);
      // Loaded only when needed: the OCR engine is large.
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng", 1, {
        logger: (m) => {
          if (m.status === "recognizing text") setStatus({ kind: "reading", label: "Reading the text…", progress: m.progress });
        },
      });
      let text: string;
      try {
        text = (await worker.recognize(image)).data.text;
      } finally {
        await worker.terminate();
      }

      const result = parseCustomerText(text);
      if (result.found === 0) {
        setStatus({
          kind: "error",
          message: "No customer details were found in this image. Try a sharper screenshot, or type the details below.",
        });
        return;
      }
      const now = currentValues();
      const v = result.values;
      setInitial({
        name: v.name || now.name,
        gstin: v.gstin || now.gstin,
        address: v.address || now.address,
        city: v.city || now.city,
        stateCode: v.stateCode ?? now.stateCode,
        pincode: v.pincode || now.pincode,
        phone: v.phone || now.phone,
        email: v.email || now.email,
      });
      setFormKey((k) => k + 1);
      setStatus({ kind: "done", found: result.found, warnings: result.warnings });
    } catch {
      setStatus({
        kind: "error",
        message: "The text reader couldn't start. Check the internet connection (it's downloaded the first time) and try again.",
      });
    } finally {
      readingRef.current = false;
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  // Paste a screenshot anywhere on the page (Ctrl+V). Pasting text into a field still works as usual.
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      // The item list is array-like, not iterable: Array.from, not [...].
      const items = event.clipboardData ? Array.from(event.clipboardData.items) : [];
      const item = items.find((i) => i.kind === "file" && i.type.startsWith("image/"));
      const file = item?.getAsFile();
      if (!file) return;
      event.preventDefault();
      void read(file);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void read(file);
  }

  return (
    <div className="grid max-w-3xl gap-6">
      <section
        aria-label="Fill from a screenshot"
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "grid gap-4 rounded-xl border border-dashed bg-card p-5 transition-colors sm:grid-cols-[auto_1fr_auto] sm:items-center",
          dragging ? "border-primary bg-primary/5" : "border-border",
        )}
      >
        <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <ImageUp className="size-5" />
        </span>
        <div className="grid gap-1">
          <h2 className="text-[0.95rem] font-semibold text-ink">Fill from a screenshot</h2>
          <p className="text-sm text-muted-foreground">
            Paste (Ctrl+V), drop or choose a screenshot of the GST portal, a GST certificate or a visiting card. GSTIN,
            state, phone, email, PIN and labelled name or address fill in below. Type the rest.
          </p>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT.join(",")}
          className="sr-only"
          id="customer-screenshot"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void read(file);
          }}
        />
        <Button
          type="button"
          severity="secondary"
          outlined
          loading={reading}
          icon={<Upload />}
          onClick={() => fileInput.current?.click()}
          label={reading ? "Reading…" : "Choose screenshot"}
        />
      </section>

      {status.kind === "reading" && (
        <Notice severity="info" title={status.label}>
          {status.progress === null ? (
            <ProgressBar mode="indeterminate" className="mt-2 h-1.5" />
          ) : (
            <ProgressBar value={Math.round(status.progress * 100)} className="mt-2 h-1.5" showValue={false} />
          )}
        </Notice>
      )}
      {status.kind === "error" && <Notice severity="error">{status.message}</Notice>}
      {status.kind === "done" && (
        <Notice
          severity={status.warnings.length > 0 ? "warn" : "success"}
          title={`Filled ${status.found} ${status.found === 1 ? "detail" : "details"} from the screenshot. Check each one and type anything missing before saving.`}
        >
          {status.warnings.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {status.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
        </Notice>
      )}

      <div ref={formArea}>
        <CustomerForm key={formKey} action={createCustomerAction} initial={initial} submitLabel="Add customer" />
      </div>
    </div>
  );
}

/** Turn the image the right way up, and enlarge small screenshots so small text reads better. */
async function prepareImage(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = bitmap.width < MIN_WIDTH ? Math.min(3, MIN_WIDTH / bitmap.width) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}
