"use client";

import { useMemo } from "react";
import { SECTOR_COLORS, STATE_COLORS, STATE_LABELS } from "@/lib/constants";
import type { SphereClaimEntry } from "@/lib/types";

interface Props {
  claims: SphereClaimEntry[];
  year: number;
  onSelectSector?: (sector: string, year: number) => void;
}

export default function FrontierLegend({ claims, year, onSelectSector }: Props) {
  const activeClaims = useMemo(
    () => claims.filter((c) => c.landmark_year === year),
    [claims, year],
  );

  // Collect unique sectors with claim counts for the domain color reference.
  const sectorSummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of claims) {
      map.set(c.sector, (map.get(c.sector) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [claims]);

  return (
    <div className="h-full flex flex-col bg-gray-950 text-gray-200 overflow-y-auto">
      {/* Header */}
      <div className="px-5 py-4 border-b border-gray-800/50">
        <h2 className="text-sm font-semibold text-gray-200">
          Knowledge Frontier
        </h2>
        <p className="text-xs text-gray-500 mt-1 leading-relaxed">
          Each wedge is a medical domain. The frontier grows outward as claims accumulate over time. Click a wedge to explore its claims.
        </p>
      </div>

      {/* How to read */}
      <div className="px-5 py-4 border-b border-gray-800/50">
        <h3 className="text-[10px] uppercase tracking-wider text-gray-500 mb-3">
          How to read the chart
        </h3>
        <div className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <span className="w-5 h-5 rounded flex-shrink-0 mt-0.5 bg-gray-500" />
            <div>
              <span className="text-xs text-gray-300 font-medium">Wedge size</span>
              <p className="text-[11px] text-gray-500 mt-0.5">Larger wedge = more medical claims in that domain</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <span className="w-5 h-5 rounded flex-shrink-0 mt-0.5 relative overflow-hidden bg-gray-500">
              <span className="absolute inset-0" style={{
                background: "repeating-linear-gradient(45deg, transparent, transparent 1.5px, rgba(255,60,60,0.6) 1.5px, rgba(255,60,60,0.6) 3px)",
              }} />
            </span>
            <div>
              <span className="text-xs text-gray-300 font-medium">Hatching</span>
              <p className="text-[11px] text-gray-500 mt-0.5">Denser hatching = higher Brandolini risk (widely cited but weakly supported by evidence)</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <span className="flex gap-0.5 flex-shrink-0 mt-0.5">
              <span className="w-2.5 h-5 rounded-sm" style={{ backgroundColor: STATE_COLORS["confirmed"] }} />
              <span className="w-2.5 h-5 rounded-sm" style={{ backgroundColor: STATE_COLORS["refuted"] }} />
            </span>
            <div>
              <span className="text-xs text-gray-300 font-medium">Inner arc</span>
              <p className="text-[11px] text-gray-500 mt-0.5">Shows how claims in each domain were resolved: confirmed, refuted, or qualified</p>
            </div>
          </div>
        </div>
      </div>

      {/* Epistemic states */}
      <div className="px-5 py-4 border-b border-gray-800/50">
        <h3 className="text-[10px] uppercase tracking-wider text-gray-500 mb-3">
          Epistemic states
        </h3>
        <div className="flex flex-col gap-2">
          {(["confirmed", "qualified", "refuted"] as const).map((st) => (
            <div key={st} className="flex items-center gap-2.5">
              <span
                className="w-3 h-3 rounded-full flex-shrink-0"
                style={{ backgroundColor: STATE_COLORS[st] }}
              />
              <span className="text-xs text-gray-300 capitalize">{st}</span>
              <span className="text-[10px] text-gray-600 ml-auto">
                {st === "confirmed" && "Evidence supports the claim"}
                {st === "qualified" && "True with caveats or limits"}
                {st === "refuted" && "Evidence contradicts the claim"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Domain colors */}
      <div className="px-5 py-4 border-b border-gray-800/50">
        <h3 className="text-[10px] uppercase tracking-wider text-gray-500 mb-3">
          Domains ({sectorSummary.length})
        </h3>
        <div className="flex flex-col gap-1.5">
          {sectorSummary.map(([sector, count]) => (
            <button
              key={sector}
              onClick={() => onSelectSector?.(sector, year)}
              className="flex items-center gap-2.5 hover:bg-gray-800/40 rounded px-1.5 -mx-1.5 py-1 transition-colors text-left"
            >
              <span
                className="w-3 h-3 rounded-full flex-shrink-0"
                style={{ backgroundColor: SECTOR_COLORS[sector] ?? "#6b7280" }}
              />
              <span className="text-xs text-gray-300 capitalize flex-1">
                {sector.replace(/_/g, " ")}
              </span>
              <span className="text-[10px] text-gray-600 tabular-nums">
                {count} claim{count !== 1 ? "s" : ""}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Landmark trials at current year */}
      {activeClaims.length > 0 && (
        <div className="px-5 py-4">
          <div className="group relative">
            <h3 className="text-[10px] uppercase tracking-wider text-gray-500 mb-3 inline-flex items-center gap-1.5 cursor-help">
              Landmark trials in {year}
              <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3 text-gray-600">
                <path d="M8 1a7 7 0 100 14A7 7 0 008 1zm0 2.5a1 1 0 110 2 1 1 0 010-2zM6.5 7h1.25v4.5h1.25v1H6.5V12h1.25V8H6.5V7z"/>
              </svg>
            </h3>
            <div className="hidden group-hover:block absolute bottom-full left-0 mb-1 w-60 rounded-md bg-gray-800 border border-gray-700 px-3 py-2.5 text-[11px] text-gray-300 leading-relaxed shadow-lg z-40">
              A landmark trial is a major RCT that resolved (confirmed, refuted, or qualified) a long-held medical claim. The pulsing glow on the chart marks the year the trial was published.
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {activeClaims.map((c) => (
              <button
                key={c.id}
                onClick={() => onSelectSector?.(c.sector, year)}
                className="flex items-center gap-2.5 hover:bg-gray-800/40 rounded px-1.5 -mx-1.5 py-1 transition-colors text-left"
              >
                <span
                  className="w-3 h-3 rounded-full flex-shrink-0 animate-pulse"
                  style={{ backgroundColor: SECTOR_COLORS[c.sector] ?? "#6b7280" }}
                />
                <div className="flex flex-col min-w-0">
                  <span className="text-xs text-gray-300 truncate">
                    {c.landmark_trial ?? c.subject}
                  </span>
                  <span className="text-[10px] text-gray-600 capitalize">
                    {c.sector.replace(/_/g, " ")}
                    {c.epistemic_state && (
                      <span
                        className="ml-1.5 inline-block px-1.5 py-px rounded text-[9px]"
                        style={{
                          backgroundColor: (STATE_COLORS[c.epistemic_state] ?? "#6b7280") + "22",
                          color: STATE_COLORS[c.epistemic_state] ?? "#6b7280",
                        }}
                      >
                        {STATE_LABELS[c.epistemic_state] ?? c.epistemic_state}
                      </span>
                    )}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
