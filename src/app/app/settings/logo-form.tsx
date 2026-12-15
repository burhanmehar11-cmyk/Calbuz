"use client";

import { useActionState, useEffect, useState } from "react";
import { ImagePlus } from "lucide-react";
import { BusinessAvatar } from "@/components/business-header";
import { FormStatus } from "@/components/form-status";
import { updateLogo } from "./logo-actions";

export function LogoForm({ name, logoId }: { name: string; logoId: string | null }) {
  const [state, action, pending] = useActionState(updateLogo, undefined);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  return (
    <form
      action={(fd) => {
        action(fd);
        setPreview("");
        setConfirm(false);
      }}
      className="card mb-5 flex flex-wrap items-center gap-5 p-5"
    >
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- local blob preview
        <img
          src={preview}
          alt="Logo preview"
          className="size-20 rounded-2xl border border-line bg-white object-contain p-1"
        />
      ) : (
        <BusinessAvatar name={name} logoId={logoId} size={80} />
      )}
      <div className="min-w-0 flex-1 basis-64 space-y-2">
        <h2 className="font-bold">Business logo</h2>
        <p className="text-sm text-muted">
          Shown on your public booking page. A square JPG, PNG or WebP works best. Up to 2 MB.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="btn-secondary btn-sm relative cursor-pointer focus-within:ring-2 focus-within:ring-brand">
            <ImagePlus size={16} aria-hidden />
            {logoId || preview ? "Choose another" : "Choose logo"}
            <input
              type="file"
              aria-label="Business logo"
              name="logo"
              accept="image/jpeg,image/png,image/webp"
              disabled={pending}
              className="absolute inset-0 w-full cursor-pointer opacity-0"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setConfirm(false);
                setError("");
                setPreview("");
                if (!file) return;
                if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
                  setError("Choose a JPG, PNG or WebP up to 2 MB.");
                  e.target.value = "";
                  return;
                }
                setPreview(URL.createObjectURL(file));
              }}
            />
          </label>
          {preview && (
            <button name="action" value="save" disabled={pending} className="btn-primary btn-sm">
              {pending ? "Saving…" : "Save logo"}
            </button>
          )}
          {logoId && !preview && !confirm && (
            <button type="button" className="btn-sm font-semibold text-alert" onClick={() => setConfirm(true)}>
              Remove logo
            </button>
          )}
          {confirm && (
            <button name="action" value="remove" disabled={pending} className="btn-secondary btn-sm text-alert">
              Confirm removal
            </button>
          )}
          {(preview || confirm) && (
            <button
              type="reset"
              disabled={pending}
              onClick={() => {
                setPreview("");
                setConfirm(false);
              }}
              className="btn-secondary btn-sm"
            >
              Cancel
            </button>
          )}
        </div>
        {error ? (
          <p role="alert" className="text-sm text-alert">
            {error}
          </p>
        ) : (
          !preview && !confirm && !pending && <FormStatus state={state} />
        )}
      </div>
    </form>
  );
}
