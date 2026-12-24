"use client";

import { useState } from "react";

export function TeamLogo({
  src,
  name,
  shortName,
  size = "md",
}: {
  src: string | null | undefined;
  name: string;
  shortName?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const [failed, setFailed] = useState(false);
  const dims =
    size === "lg"
      ? "h-14 w-14 text-sm"
      : size === "sm"
      ? "h-6 w-6 text-[10px]"
      : "h-8 w-8 text-[11px]";

  const initials = (shortName || name.slice(0, 3)).toUpperCase().slice(0, 3);

  // Provider access does not confer image rights; use initials unless licensed.\n  if (process.env.NEXT_PUBLIC_LICENSED_TEAM_LOGOS !== "true" || !src || failed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full bg-ink border border-ghostline font-mono font-bold text-stale shrink-0 ${dims}`}
      >
        {initials}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-contain shrink-0 ${dims}`}
    />
  );
}
