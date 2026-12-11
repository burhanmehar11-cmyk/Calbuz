import { PageHeader } from "@/components/page-header";
import { Suspense } from "react";
import { SettingsTabs, SettingsTabsView } from "./tabs";

export default function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  return (
    <>
      <PageHeader title="Settings" />
      <Suspense fallback={<SettingsTabsView />}>
        <SettingsTabs />
      </Suspense>
      {children}
    </>
  );
}
