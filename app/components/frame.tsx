"use client";
import { usePathname } from "next/navigation";

/** Every page but home sits in one white window over the pixel sky. */
export function Frame({ children }: { children: React.ReactNode }) {
  if (usePathname() === "/") return <>{children}</>;
  return (
    <div className="relative px-2 py-2 sm:px-6 sm:py-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/art/hero-sky.png" alt="" aria-hidden className="pixel fixed inset-0 h-full w-full object-cover" />
      <div className="relative mx-auto max-w-[1280px] rounded-[28px] border border-line/60 bg-paper shadow-[0_24px_70px_rgba(14,15,20,0.14)]">{children}</div>
    </div>
  );
}
