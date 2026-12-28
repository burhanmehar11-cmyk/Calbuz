import { PageHeader } from "@/components/page-header";
import { Suspense } from "react";
import { io } from "next/cache";
import { aiReady } from "@/server/ai/client";
import { SettingsTabs, SettingsTabsView } from "./tabs";

/** Read per request, so the tabs follow the server's settings and not the build's. */
async function CurrentTabs() {
  await io();
  return <SettingsTabs ai={aiReady()} />;
}

export default function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  return (
    <>
      <PageHeader title="Settings" />
      <Suspense fallback={<SettingsTabsView ai={aiReady()} />}>
        <CurrentTabs />
      </Suspense>
      {children}
    </>
  );
}
