import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CalBuz",
    short_name: "CalBuz",
    description: "Bookings that buzz.",
    start_url: "/app",
    display: "standalone",
    background_color: "#F7F9FC",
    theme_color: "#0A64F5",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
