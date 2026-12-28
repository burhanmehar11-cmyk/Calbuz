import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { serviceStaff, services, staff, type Service } from "@/db/schema";
import { minorToInput } from "@/lib/money";
import { needsOf } from "@/server/rooms";
import type { ServiceFormValues } from "./service-form";

export async function activeStaff(businessId: string) {
  return db.query.staff.findMany({
    where: and(eq(staff.businessId, businessId), eq(staff.active, true)),
    orderBy: [asc(staff.sortOrder)],
  });
}

export async function serviceFormValues(
  businessId: string,
  currency: string,
  id?: string,
): Promise<ServiceFormValues | null> {
  const major = (minor: number) => (minor ? minorToInput(minor, currency) : "");
  if (!id) {
    return {
      name: "",
      description: "",
      kind: "one_on_one",
      sessionsCount: 4,
      allowRecurring: false,
      collective: false,
      couponCode: "",
      couponPercent: "",
      membersOnly: false,
      memberDiscountPercent: "",
      memberFreePerQuarter: "",
      durationMinutes: 30,
      price: "",
      taxFree: false,
      deposit: "",
      capacity: 1,
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      maxPerDay: "",
      maxPerWeek: "",
      minNoticeHours: "",
      bookingWindowDays: "",
      durationOptions: "",
      requiresApproval: false,
      waitlist: false,
      active: true,
      locationKind: "in_person",
      locationDetail: "",
      redirectUrl: "",
      redirectWithDetails: false,
      color: "#3B35E1",
      staffIds: [],
      needs: [],
      questions: [],
      extras: [],
      followUpDays: 7,
    };
  }
  const s: Service | undefined = await db.query.services.findFirst({
    where: and(eq(services.id, id), eq(services.businessId, businessId)),
  });
  if (!s) return null;
  const [links, needs] = await Promise.all([db.select().from(serviceStaff).where(eq(serviceStaff.serviceId, s.id)), needsOf(s.id)]);
  return {
    id: s.id,
    name: s.name,
    description: s.description ?? "",
    kind: s.kind,
    sessionsCount: s.sessionsCount ?? 4,
    allowRecurring: s.allowRecurring,
    collective: s.collective,
    couponCode: s.couponCode ?? "",
    couponPercent: String(s.couponPercent ?? ""),
    membersOnly: s.membersOnly,
    memberDiscountPercent: s.memberDiscountPercent ? String(s.memberDiscountPercent) : "",
    memberFreePerQuarter: s.memberFreePerQuarter ? String(s.memberFreePerQuarter) : "",
    durationMinutes: s.durationMinutes,
    price: major(s.priceMinor),
    taxFree: s.taxFree,
    deposit: major(s.depositMinor),
    capacity: s.capacity,
    bufferBeforeMinutes: s.bufferBeforeMinutes,
    bufferAfterMinutes: s.bufferAfterMinutes,
    maxPerDay: s.maxPerDay ? String(s.maxPerDay) : "",
    maxPerWeek: s.maxPerWeek ? String(s.maxPerWeek) : "",
    minNoticeHours: s.minNoticeMinutes === null ? "" : String(Math.round((s.minNoticeMinutes / 60) * 100) / 100),
    bookingWindowDays: s.bookingWindowDays === null ? "" : String(s.bookingWindowDays),
    durationOptions: (s.durationOptions ?? []).join(", "),
    requiresApproval: s.requiresApproval,
    waitlist: s.waitlist,
    active: s.active,
    locationKind: s.locationKind,
    locationDetail: s.locationDetail ?? "",
    redirectUrl: s.redirectUrl ?? "",
    redirectWithDetails: s.redirectWithDetails,
    color: s.color,
    staffIds: links.map((l) => l.staffId),
    needs,
    questions: s.questions ?? [],
    extras: s.extras,
    followUpDays: s.followUpDays,
  };
}
