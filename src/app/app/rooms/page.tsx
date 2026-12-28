import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader, PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { db } from "@/db";
import { services } from "@/db/schema";
import { hasTeam } from "@/lib/access";
import { addDaysToKey, dateKeyInZone, formatDateKey, formatTime, isDateKey } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { roomDay, roomsWithServices } from "@/server/rooms";
import { removeRoom } from "./actions";
import { RoomForm } from "./room-form";

export const metadata: Metadata = { title: "Rooms and equipment" };

async function Rooms({ searchParams }: { searchParams: PageProps<"/app/rooms">["searchParams"] }) {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) return <PlanLock feature="Rooms and equipment that can’t be booked twice" team />;
  const sp = await searchParams;
  await io();
  const tz = business.timezone;
  const today = dateKeyInZone(new Date(), tz);
  const date = isDateKey(sp.date) ? sp.date : today;
  const [list, own, visits] = await Promise.all([
    roomsWithServices(business.id),
    db.select({ id: services.id, name: services.name }).from(services).where(eq(services.businessId, business.id)).orderBy(asc(services.sortOrder), asc(services.name)),
    roomDay(business, date),
  ]);

  return (
    <div className="space-y-6">
      <section className="card p-0">
        <div className="p-5">
          <h2 className="font-bold">What your visits share</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Two people on your team can be free while your only treatment room is taken. Add your rooms, chairs and machines, and choose the
            services that need them. Clients then see only the times when enough of them are free, breaks before and after a visit included.
          </p>
        </div>
        {list.length ? (
          <ul className="divide-y divide-line border-t border-line" data-testid="rooms">
            {list.map((room) => (
              <li key={room.id} className="p-5" data-testid="room">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-48 flex-1">
                    <p className="font-bold wrap-anywhere">{room.name}{room.quantity > 1 ? <span className="badge ml-2 bg-tint align-middle text-brand">{room.quantity} of them</span> : null}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {room.services.length ? `Needed for ${room.services.map((s) => (s.needed > 1 ? `${s.name} (${s.needed})` : s.name)).join(", ")}` : "No service needs it yet"}
                    </p>
                  </div>
                  <form action={removeRoom.bind(null, room.id)}>
                    <ConfirmButton className="btn-ghost btn-sm text-alert" message={`Remove ${room.name}? Services that need it no longer wait for it. Your bookings stay.`}>Remove</ConfirmButton>
                  </form>
                </div>
                {/* A saved change closes this again. */}
                <details className="mt-1" key={JSON.stringify(room)}>
                  <summary className="cursor-pointer text-sm font-semibold text-brand">Change</summary>
                  <div className="mt-3 rounded-[12px] border border-line p-4"><RoomForm room={room} services={own} /></div>
                </details>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="border-t border-line p-5">
          <h3 className="mb-3 font-bold">Add a room or equipment</h3>
          <RoomForm services={own} />
        </div>
      </section>

      {list.length ? (
        <section className="card p-0" data-testid="room-day">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-4">
            <h2 className="font-bold">In use on {formatDateKey(date)}</h2>
            <div className="ml-auto flex items-center gap-1">
              <Link href={`/app/rooms?date=${addDaysToKey(date, -1)}`} scroll={false} className="btn-ghost btn-sm px-2" aria-label="The day before"><ChevronLeft size={18} /></Link>
              {date === today ? null : <Link href="/app/rooms" scroll={false} className="btn-ghost btn-sm">Today</Link>}
              <Link href={`/app/rooms?date=${addDaysToKey(date, 1)}`} scroll={false} className="btn-ghost btn-sm px-2" aria-label="The day after"><ChevronRight size={18} /></Link>
            </div>
          </div>
          <ul className="divide-y divide-line">
            {list.map((room) => {
              const inside = visits.filter((v) => v.roomId === room.id);
              return (
                <li key={room.id} className="grid gap-2 px-5 py-4 sm:grid-cols-[14rem_1fr]">
                  <p className="font-semibold wrap-anywhere">{room.name}{room.quantity > 1 ? <span className="font-normal text-muted"> × {room.quantity}</span> : null}</p>
                  {inside.length ? (
                    <ul className="space-y-1.5 text-[15px]">
                      {inside.map((v) => (
                        <li key={`${v.serviceId}${v.staffId}${v.start.getTime()}`} className="flex flex-wrap items-baseline gap-x-2.5">
                          <span className="min-w-[10.5rem] font-mono text-sm">{formatTime(v.start, tz)} – {formatTime(v.end, tz)}</span>
                          <span>
                            <span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: v.color }} aria-hidden />
                            {v.service}{v.needed > 1 ? ` (${v.needed})` : ""}{v.person ? ` with ${v.person}` : ""}
                          </span>
                          <span className="text-muted">{v.clients.length > 1 ? `${v.clients.length} booked` : v.clients[0]}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[15px] text-muted">Free all day</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function RoomsPage(props: PageProps<"/app/rooms">) {
  return (
    <>
      <PageHeader title="Rooms and equipment" subtitle="So the same room or machine is never booked twice." />
      <Suspense fallback={<PageSkeleton />}>
        <Rooms searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
