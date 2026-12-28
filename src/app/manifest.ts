import type { MetadataRoute } from "next";

const icon = (name: string) => [{ src: `/brand/phone/shortcut-${name}.png`, sizes: "192x192", type: "image/png" }];
const picture = (name: string, form_factor: "narrow" | "wide", label: string) =>
  ({ src: `/brand/phone/${name}.png`, sizes: form_factor === "narrow" ? "824x1784" : "1920x1200", type: "image/png", form_factor, label }) as const;

/** The installable app: the owner's dashboard. Pages that clients open don't link it (src/server/client-metadata.ts). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // Its identity on every phone it's installed on. Changing it would make a second app.
    id: "/app",
    name: "CalBuz",
    short_name: "CalBuz",
    description: "Your bookings, calendar and clients, with a notification when someone books.",
    lang: "en",
    categories: ["business", "productivity"],
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#F6F7FC",
    theme_color: "#3B35E1",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/brand/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // On a long press of the icon.
    shortcuts: [
      { name: "Calendar", url: "/app/calendar", icons: icon("calendar") },
      { name: "Bookings", url: "/app/bookings", icons: icon("bookings") },
      { name: "Clients", url: "/app/clients", icons: icon("clients") },
      { name: "Services", url: "/app/services", icons: icon("services") },
    ],
    // In the browser's install window.
    screenshots: [
      picture("today", "narrow", "Today’s bookings"),
      picture("calendar", "narrow", "Your week"),
      picture("bookings", "narrow", "Every booking and request"),
      picture("today-wide", "wide", "Today’s bookings"),
    ],
  };
}
