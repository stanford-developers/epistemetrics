"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";

const TABS = [
  { href: "/", label: "Frontier" },
  { href: "/timeline", label: "Timeline" },
  { href: "/triage", label: "Triage" },
  { href: "/graph", label: "Graph" },
] as const;

export default function Nav() {
  const pathname = usePathname();

  return (
    <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur-sm sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 h-14 flex items-center gap-8">
        <Link href="/" className="font-semibold text-sm tracking-tight">
          TEG
        </Link>

        <nav className="flex gap-1">
          {TABS.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className={clsx(
                "px-3 py-1.5 text-sm rounded-md transition-colors",
                pathname === tab.href
                  ? "bg-gray-800 text-white"
                  : "text-gray-400 hover:text-gray-200 hover:bg-gray-800/50",
              )}
            >
              {tab.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto text-xs text-gray-500">
          Temporal Epistemic Graph
        </div>
      </div>
    </header>
  );
}
