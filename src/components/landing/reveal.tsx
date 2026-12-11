"use client";

import { useEffect } from "react";

/**
 * Fades sections in as they scroll into view. Content stays visible without
 * JavaScript: elements are only hidden once this has run.
 */
export function RevealOnScroll() {
  useEffect(() => {
    const root = document.documentElement;
    const items = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    // Anything already on screen shows at once, so the first paint doesn't flash.
    for (const el of items) {
      if (el.getBoundingClientRect().top < window.innerHeight) el.setAttribute("data-shown", "");
    }
    root.classList.add("reveal-ready");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.setAttribute("data-shown", "");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    items.forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      root.classList.remove("reveal-ready");
    };
  }, []);
  return null;
}
