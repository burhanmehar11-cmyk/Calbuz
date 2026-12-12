"use client";

import { useRef, useState, useTransition } from "react";
import { Check, Copy, ImagePlus } from "lucide-react";
import { claimPayment } from "./actions";

/** Copies an account number or IBAN, and says so. */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary btn-sm shrink-0"
      aria-label={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Clipboard blocked: the number is on screen to copy by hand.
        }
      }}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
    </button>
  );
}

const MAX_SIDE = 1600;
const SEND_LIMIT = 1.5 * 1024 * 1024;

/**
 * Phone screenshots can be several MB. Big or unusual images are redrawn as a
 * JPEG no wider or taller than 1600px, which keeps the text readable.
 */
async function shrink(file: File): Promise<File> {
  const fine = ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= SEND_LIMIT;
  if (fine) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return blob ? new File([blob], "payment.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/** "I've paid": which method, an optional transaction ID and an optional screenshot. */
export function ClaimForm({
  token,
  methods,
  business,
}: {
  token: string;
  methods: { id: string; label: string }[];
  business: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const [fileName, setFileName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <form
      className="mt-4 space-y-3 border-t border-line pt-4"
      data-testid="claim-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        start(async () => {
          const fd = new FormData(form);
          const file = fileRef.current?.files?.[0];
          fd.delete("proof");
          if (file) fd.set("proof", await shrink(file));
          const r = await claimPayment(token, fd);
          setError(r.error ?? null);
        });
      }}
    >
      <p className="font-semibold">Paid? Let {business} know</p>
      {methods.length > 1 ? (
        <div>
          <label className="label" htmlFor="claim-method">
            How you paid
          </label>
          <select id="claim-method" name="methodId" className="field">
            {methods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <input type="hidden" name="methodId" value={methods[0]?.id ?? ""} />
      )}
      <div>
        <label className="label" htmlFor="claim-ref">
          Transaction ID <span className="font-normal text-muted">(optional)</span>
        </label>
        <input id="claim-ref" name="reference" className="field" maxLength={100} autoComplete="off" placeholder="From your payment receipt" />
      </div>
      <div>
        <label
          htmlFor="claim-proof"
          className="flex cursor-pointer items-center gap-2 rounded-[10px] border border-dashed border-line px-3 py-2.5 text-sm font-semibold text-brand hover:bg-canvas"
        >
          <ImagePlus size={17} />
          <span className="min-w-0 truncate">{fileName ?? "Add a screenshot (optional)"}</span>
        </label>
        <input
          ref={fileRef}
          id="claim-proof"
          name="proof"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="sr-only"
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn-primary w-full" disabled={saving} data-testid="claim-submit">
        {saving ? "Sending…" : "I’ve paid"}
      </button>
    </form>
  );
}
