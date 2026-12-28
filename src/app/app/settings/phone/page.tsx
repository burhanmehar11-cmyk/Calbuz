import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Laptop, Smartphone } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { PageSkeleton } from "@/components/page-header";
import { InstallSteps } from "@/components/phone/install";
import { formatDate, formatTime } from "@/lib/time";
import { getCurrentSession, requireBusiness } from "@/server/auth";
import { listDevices, loggedInElsewhere, pushPublicKey } from "@/server/push";
import { logOutOther, logOutTheRest } from "./actions";
import { DeviceNotifications } from "./notifications";

export const metadata: Metadata = { title: "Phone app" };

type Device = Awaited<ReturnType<typeof listDevices>>[number];

function Devices({ list, timeZone }: { list: Device[]; timeZone: string }) {
  const when = (d: Date) => `${formatDate(d, timeZone)}, ${formatTime(d, timeZone)}`;
  return (
    <section className="card p-5" data-testid="devices">
      <h2 className="font-bold">Devices with notifications on</h2>
      <p className="text-sm text-muted">Lost a phone? Log it out here. It stops getting notifications and can&rsquo;t open your dashboard.</p>
      <ul className="mt-2 divide-y divide-line">
        {list.map((d) => {
          const Icon = /phone|pad|tablet/i.test(d.name) ? Smartphone : Laptop;
          return (
            <li key={d.id} className="flex items-center gap-3 py-3.5">
              <span className="rounded-[10px] bg-tint p-2 text-brand"><Icon size={18} aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{d.name}{d.here ? <span className="badge ml-2 bg-tint text-brand">This device</span> : null}</p>
                <p className="text-sm text-muted">{d.lastSentAt ? `Last notification ${when(d.lastSentAt)}` : `Added ${when(d.createdAt)}`}</p>
              </div>
              {d.here ? null : (
                <form action={logOutOther.bind(null, d.id)}>
                  <ConfirmButton className="btn-ghost btn-sm text-alert" message={`Log out ${d.name}? Whoever uses it will have to log in again.`}>Log out</ConfirmButton>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function Phone() {
  const { user, business } = await requireBusiness();
  const signedIn = await getCurrentSession();
  if (!signedIn) redirect("/login");
  const session = { id: signedIn.session.id, userId: user.id };
  const [key, devices, elsewhere] = await Promise.all([pushPublicKey(), listDevices(session), loggedInElsewhere(session)]);
  return (
    <div className="space-y-6">
      <section className="card p-5" data-testid="install-app">
        <h2 className="font-bold">CalBuz on your phone</h2>
        <p className="mb-5 text-sm text-muted">Your dashboard with its own icon, full screen. It installs from your browser, so there&rsquo;s nothing to find in an app store and nothing to update.</p>
        <InstallSteps />
      </section>
      <section className="card p-5">
        <h2 className="font-bold">Notifications on this device</h2>
        <p className="mb-4 text-sm text-muted">Know the moment a client books, moves, cancels or pays, and when our team answers you. Each one shows the client&rsquo;s name and time.</p>
        {key ? <DeviceNotifications user={user.id} on={devices.some((d) => d.here)} /> : <p className="text-muted">Notifications aren&rsquo;t available yet.</p>}
      </section>
      {devices.length ? <Devices list={devices} timeZone={business.timezone} /> : null}
      {elsewhere ? (
        <section className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-5" data-testid="elsewhere">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="font-bold">Logged in on other devices</h2>
            <p className="text-sm text-muted">Your account is open in another browser or on another phone. If you&rsquo;ve lost one, or don&rsquo;t know whose it is, log them all out.</p>
          </div>
          <form action={logOutTheRest}>
            <ConfirmButton className="btn-secondary btn-sm" message="Log out everywhere but here? You'll have to log in again on your other devices.">Log out everywhere else</ConfirmButton>
          </form>
        </section>
      ) : null}
    </div>
  );
}

export default function PhonePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Phone />
    </Suspense>
  );
}
