"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { HubSummary } from "@/lib/queries";

const NAV_ITEMS = [
  { href: "/", label: "Matchday" },
  { href: "/track-record", label: "Track Record" },
];

export function AppShell({
  summary,
  children,
}: {
  summary?: HubSummary;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) {
          reg.unregister();
        }
      });
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-ink text-chalk">
      <header className="sticky top-0 z-40 bg-panel/95 backdrop-blur border-b border-ghostline">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 font-black text-xl tracking-tight text-chalk"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-leaf text-white text-xs font-mono">
                ON
              </span>
              <span>
                ONSIDE<span className="text-ember">.</span>
              </span>
            </Link>

            <nav className="hidden sm:flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/" || pathname.startsWith("/matches")
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                      active
                        ? "bg-forest text-leaf2"
                        : "text-stale hover:text-chalk hover:bg-ink"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {summary && (
              <div className="hidden md:flex items-center gap-2 text-xs font-mono px-3 py-1.5 rounded-full bg-ink border border-ghostline text-stale">
                <span className="h-2 w-2 rounded-full bg-leaf" />
                <span>{summary.scheduled_count} upcoming</span>
                <span className="opacity-40">·</span>
                <span className="text-chalk font-semibold">
                  {summary.total_tracked > 0
                    ? `${summary.accuracy}% Hit Rate (${summary.correct_tracked}/${summary.total_tracked})`
                    : "Verified Results"}
                </span>
              </div>
            )}
            <Link
              href="/methodology"
              className="text-xs font-mono text-stale hover:text-chalk px-2 py-1 rounded-md hover:bg-ink transition-colors"
              title="How predictions are produced"
            >
              Methodology
            </Link>
          </div>
        </div>

        {/* Mobile nav */}
        <nav className="sm:hidden flex items-center gap-1 px-4 pb-2.5 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/" || pathname.startsWith("/matches")
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-leaf text-white"
                    : "bg-ink text-stale hover:text-chalk"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {children}
      </main>
      <footer className="border-t border-ghostline px-4 py-4 text-center text-xs text-stale">Football data provided by the <a href="https://www.football-data.org/" target="_blank" rel="noopener noreferrer" className="underline">Football-Data.org API</a>. Scores and schedules may be delayed.</footer>
    </div>
  );
}
