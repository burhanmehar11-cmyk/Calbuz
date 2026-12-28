"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { keepFields } from "@/components/keep-fields";
import { NeedPills } from "@/components/need-pills";
import { SubmitButton } from "@/components/submit-button";
import { MAX_ROOM_NAME, MAX_ROOM_QUANTITY } from "@/lib/rooms";
import { saveRoom } from "./actions";

type Room = { id: string; name: string; quantity: number; services: { id: string; needed: number }[] };

export function RoomForm({ room, services }: { room?: Room; services: { id: string; name: string }[] }) {
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(saveRoom.bind(null, room?.id ?? null), undefined);
  const [quantity, setQuantity] = useState(String(room?.quantity ?? 1));
  // A new one is added: empty the form for the next.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.ok && !room) setQuantity("1");
  }
  useEffect(() => {
    if (state?.ok && !room) form.current?.reset();
  }, [state, room]);
  const max = Math.min(Math.max(Math.trunc(Number(quantity)) || 1, 1), MAX_ROOM_QUANTITY);
  return (
    <form ref={form} action={action} onSubmit={keepFields(action)} className="space-y-4" data-testid={room ? "edit-room" : "add-room"}>
      <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
        <label className="label block">Name<input className="field" name="name" required maxLength={MAX_ROOM_NAME} defaultValue={room?.name} autoComplete="off" placeholder="e.g. Treatment room" /></label>
        <label className="label block">How many do you have?<input className="field" name="quantity" type="number" inputMode="numeric" required min={1} max={MAX_ROOM_QUANTITY} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
      </div>
      {services.length ? (
        <fieldset>
          <legend className="label">Which services need it?</legend>
          <NeedPills items={services.map((s) => ({ ...s, max, needed: room?.services.find((x) => x.id === s.id)?.needed }))} />
        </fieldset>
      ) : null}
      <FormStatus state={state} />
      <SubmitButton className={room ? "btn-secondary btn-sm" : "btn-primary"} busy={pending}>{room ? "Save" : "Add"}</SubmitButton>
    </form>
  );
}
