"use client";

import { useEffect } from "react";
import { keepUp, setBadge } from "./notifications";

/**
 * On every dashboard page: hears the browser's install offer (by loading components/phone/browser), keeps
 * this device signed up for notifications, and the number on the app's icon right.
 */
export function KeepUp({ user, visit, unread }: { user: string; visit: string; unread: number }) {
  useEffect(() => {
    void keepUp(user, visit);
  }, [user, visit]);
  useEffect(() => setBadge(unread), [unread]);
  return null;
}
