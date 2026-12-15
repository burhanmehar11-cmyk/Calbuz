"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { categories, topics } from "@/lib/blog";

export function BlogNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);

  function close() {
    setOpen(false);
    setMore(false);
  }

  function item(slug: string, name: string) {
    const href = slug ? `/blog/${slug}` : "/blog";
    return <Link key={slug} href={href} onClick={close}
      aria-current={pathname === href ? "page" : undefined}
      className="block px-3 py-3 font-semibold hover:text-brand aria-[current=page]:text-brand">
      {name}
    </Link>;
  }

  return (
    <nav aria-label="Blog categories" onKeyDown={(e) => { if (e.key === "Escape") close(); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}
      className="sticky top-[72px] z-30 border-y border-line bg-white text-sm">
      <div className="mx-auto max-w-6xl px-5">
        <button className="flex w-full items-center justify-between py-4 font-bold lg:hidden"
          aria-expanded={open} onClick={() => setOpen(!open)}>Filter articles <SlidersHorizontal size={18} /></button>
        <div className={`${open ? "block" : "hidden"} max-h-[60vh] overflow-y-auto lg:flex lg:items-center lg:gap-4 lg:overflow-visible`}>
          {item("", "All articles")}
          {Object.entries(categories).map(([slug, [name]]) => item(slug, name))}
          <div className="relative">
            <button className="flex items-center gap-2 px-3 py-3 font-semibold hover:text-brand"
              aria-expanded={more} onClick={() => setMore(!more)}>Topics <ChevronDown size={16} /></button>
            {more && <div className="bg-white px-3 lg:absolute lg:right-0 lg:w-56 lg:rounded-2xl lg:border lg:border-line lg:shadow-lg">
              {Object.entries(topics).map(([slug, [name]]) => item(slug, name))}
            </div>}
          </div>
          <Link href="/signup" className="ml-auto block px-3 py-3 font-bold text-brand">Get started free →</Link>
        </div>
      </div>
    </nav>
  );
}
