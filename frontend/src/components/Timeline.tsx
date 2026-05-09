"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { STATE_COLORS, STATE_LABELS, MIN_YEAR, MAX_YEAR } from "@/lib/constants";
import type { TimelineResponse, TimelineClaimEntry } from "@/lib/types";
import { ChevronDown, ChevronRight } from "lucide-react";

interface Props {
  onSelectClaim: (claimId: string) => void;
}

/** Terminal states get pulsing outline instead of fill. */
const TERMINAL_STATES = new Set(["confirmed", "qualified", "refuted"]);

/** Outline colors for terminal states (brighter than fill for visibility). */
const TERMINAL_OUTLINE: Record<string, string> = {
  confirmed: "#10b981", // emerald-500
  qualified: "#eab308", // yellow-500
  refuted: "#f43f5e",   // rose-500
};

/** Parse "YYYY-MM-DD" or "YYYY" to year number. */
function toYear(s: string): number {
  return parseInt(s.slice(0, 4), 10);
}

/** Get the earliest state_history year for a claim. */
function claimStartYear(c: TimelineClaimEntry): number {
  if (c.state_history.length === 0) return MIN_YEAR;
  const years = c.state_history.map((t) => toYear(t.date));
  return Math.min(...years);
}

/** Group claims by domain. */
function groupByDomain(claims: TimelineClaimEntry[]): Map<string, TimelineClaimEntry[]> {
  const map = new Map<string, TimelineClaimEntry[]>();
  for (const c of claims) {
    const domain = c.domain ?? "general";
    if (!map.has(domain)) map.set(domain, []);
    map.get(domain)!.push(c);
  }
  for (const [, arr] of map) {
    arr.sort((a, b) => claimStartYear(a) - claimStartYear(b));
  }
  return map;
}

/** Build aggregate bar segments for a collapsed domain row.
 *  Shows: earliest claim start -> latest landmark as a single bar,
 *  subdivided by final state proportions. */
function buildAggregateBar(claims: TimelineClaimEntry[]): {
  startYear: number;
  endYear: number;
  segments: { state: string; fraction: number }[];
} {
  let earliest = MAX_YEAR;
  let latest = MIN_YEAR;
  const stateCounts: Record<string, number> = {};

  for (const c of claims) {
    const start = claimStartYear(c);
    const end = c.landmark_year ?? MAX_YEAR;
    if (start < earliest) earliest = start;
    if (end > latest) latest = end;
    stateCounts[c.epistemic_state] = (stateCounts[c.epistemic_state] ?? 0) + 1;
  }

  // Order: confirmed, qualified, refuted (terminal first), then tested, testable, speculative, vacuous
  const order = ["confirmed", "qualified", "refuted", "tested", "testable", "speculative", "vacuous"];
  const total = claims.length;
  const segments = order
    .filter((s) => (stateCounts[s] ?? 0) > 0)
    .map((s) => ({ state: s, fraction: stateCounts[s] / total }));

  return { startYear: earliest, endYear: Math.max(latest, earliest + 1), segments };
}

const YEAR_RANGE = MAX_YEAR - MIN_YEAR;

export default function Timeline({ onSelectClaim }: Props) {
  const [data, setData] = useState<TimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedDomains, setExpandedDomains] = useState<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoading(true);
    api
      .timeline()
      .then((d) => { setData(d); setError(null); })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const grouped = useMemo(() => {
    if (!data) return new Map<string, TimelineClaimEntry[]>();
    return groupByDomain(data.claims);
  }, [data]);

  const sortedDomains = useMemo(() => {
    return [...grouped.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [grouped]);

  const toggleDomain = useCallback((domain: string) => {
    setExpandedDomains((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) next.delete(domain);
      else next.add(domain);
      return next;
    });
  }, []);

  const yearToPercent = useCallback((year: number): number => {
    return ((year - MIN_YEAR) / YEAR_RANGE) * 100;
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96 text-sm text-gray-500">
        Loading timeline...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex items-center justify-center h-96 text-sm text-red-400">
        Failed to load: {error}
      </div>
    );
  }

  const capsByYear = new Map<number, typeof data.capabilities>();
  for (const cap of data.capabilities) {
    const yr = toYear(cap.available_date);
    if (!capsByYear.has(yr)) capsByYear.set(yr, []);
    capsByYear.get(yr)!.push(cap);
  }

  return (
    <div className="flex flex-col h-full bg-[#030712] text-gray-200" ref={containerRef}>
      {/* Legend bar */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 border-b border-gray-800 flex-shrink-0">
        <span className="text-[10px] uppercase tracking-wider text-gray-500 mr-1">Outcome:</span>
        {(["confirmed", "qualified", "refuted"] as const).map((s) => (
          <div key={s} className="flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm border-2 animate-pulse"
              style={{
                borderColor: TERMINAL_OUTLINE[s],
                backgroundColor: "transparent",
              }}
            />
            <span className="text-[11px] text-gray-400">{STATE_LABELS[s]}</span>
          </div>
        ))}
        <span className="ml-3 text-[10px] uppercase tracking-wider text-gray-500 mr-1">Progression:</span>
        {(["vacuous", "speculative", "testable", "tested"] as const).map((s) => (
          <div key={s} className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: STATE_COLORS[s] }} />
            <span className="text-[11px] text-gray-400">{STATE_LABELS[s]}</span>
          </div>
        ))}
        <span className="ml-3 flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
          <span className="text-[11px] text-gray-500">Capability event</span>
        </span>
      </div>

      {/* Main timeline area */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0">
        {/* Year axis header */}
        <div className="sticky top-0 z-10 bg-[#030712] border-b border-gray-800">
          <div className="flex">
            <div className="w-[180px] flex-shrink-0" />
            <div className="flex-1 relative h-7">
              {[1970, 1980, 1990, 2000, 2010, 2020].map((decade) => (
                <span
                  key={decade}
                  className="absolute text-[10px] text-gray-500 tabular-nums -translate-x-1/2"
                  style={{ left: `${yearToPercent(decade)}%`, top: 6 }}
                >
                  {decade}
                </span>
              ))}
              {[...capsByYear.entries()].map(([yr, caps]) => (
                <div
                  key={yr}
                  className="absolute -translate-x-1/2 group"
                  style={{ left: `${yearToPercent(yr)}%`, top: 0 }}
                >
                  <span className="block w-1.5 h-1.5 rounded-full bg-indigo-400/60 mt-1" />
                  <div className="hidden group-hover:block absolute top-4 left-1/2 -translate-x-1/2 z-30 whitespace-nowrap rounded bg-gray-800 border border-gray-700 px-2 py-1 text-[10px] text-gray-300 shadow-lg">
                    {caps.map((cap) => (
                      <div key={cap.id}>{cap.name}</div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Domain swimlanes */}
        {sortedDomains.map(([domain, claims]) => {
          const isExpanded = expandedDomains.has(domain);

          return (
            <div key={domain} className="border-b border-gray-800/50">
              {/* Domain header row */}
              <div className="flex items-stretch">
                <button
                  onClick={() => toggleDomain(domain)}
                  className="w-[180px] flex-shrink-0 flex items-center gap-2 px-3 py-2 hover:bg-gray-800/30 transition-colors text-left"
                >
                  <span className="text-gray-500">
                    {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  </span>
                  <span className="text-xs text-gray-300 capitalize truncate">
                    {domain.replace(/_/g, " ")}
                  </span>
                  <span className="text-[10px] text-gray-600 ml-auto tabular-nums">
                    {claims.length}
                  </span>
                </button>

                {/* Collapsed: aggregate bar with state proportions */}
                {!isExpanded && (
                  <div className="flex-1 relative py-2 pr-2">
                    <AggregateBar claims={claims} yearToPercent={yearToPercent} />
                  </div>
                )}
              </div>

              {/* Expanded: individual claim rows */}
              {isExpanded && (
                <div className="bg-gray-950/50">
                  {claims.map((c) => {
                    const segments = buildSegmentsFromHistory(c);
                    return (
                      <div key={c.id} className="flex items-stretch border-t border-gray-800/20">
                        <button
                          onClick={() => onSelectClaim(c.id)}
                          className="w-[180px] flex-shrink-0 px-3 pl-8 py-1.5 text-left hover:bg-gray-800/30 transition-colors"
                        >
                          <div className="text-[11px] text-gray-300 truncate" title={c.subject}>
                            {c.subject}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <TerminalBadge state={c.epistemic_state} />
                            {c.landmark_trial && (
                              <span className="text-[9px] text-gray-600 truncate">
                                {c.landmark_trial}
                              </span>
                            )}
                          </div>
                        </button>

                        <button
                          onClick={() => onSelectClaim(c.id)}
                          className="flex-1 relative py-1.5 pr-2 cursor-pointer text-left"
                        >
                          <div className="relative h-5 bg-gray-900/30 rounded overflow-hidden">
                            {segments.map((seg, idx) => {
                              const left = yearToPercent(seg.startYear);
                              const width = yearToPercent(seg.endYear) - left;
                              const isTerminal = TERMINAL_STATES.has(seg.state);
                              const outlineColor = TERMINAL_OUTLINE[seg.state];

                              return (
                                <div
                                  key={idx}
                                  className={`absolute top-0.5 h-4 rounded-sm ${isTerminal ? "animate-pulse" : ""}`}
                                  style={{
                                    left: `${left}%`,
                                    width: `${Math.max(width, 0.3)}%`,
                                    ...(isTerminal
                                      ? {
                                          backgroundColor: "transparent",
                                          border: `2px solid ${outlineColor}`,
                                          boxShadow: `0 0 6px ${outlineColor}40`,
                                        }
                                      : {
                                          backgroundColor: STATE_COLORS[seg.state] ?? "#6b7280",
                                          opacity: 0.8,
                                        }),
                                  }}
                                  title={`${STATE_LABELS[seg.state] ?? seg.state}: ${seg.startYear}-${seg.endYear}`}
                                />
                              );
                            })}
                            {[1970, 1980, 1990, 2000, 2010, 2020].map((d) => (
                              <div
                                key={d}
                                className="absolute top-0 h-full w-px bg-gray-700/30 pointer-events-none"
                                style={{ left: `${yearToPercent(d)}%` }}
                              />
                            ))}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pulse animation keyframes */}
      <style jsx>{`
        @keyframes outline-pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
      `}</style>
    </div>
  );
}

/** Small badge for terminal states: outline style with pulse. */
function TerminalBadge({ state }: { state: string }) {
  const isTerminal = TERMINAL_STATES.has(state);
  const outlineColor = TERMINAL_OUTLINE[state];
  const fillColor = STATE_COLORS[state];

  if (isTerminal) {
    return (
      <span
        className="inline-block px-1.5 py-px rounded text-[9px] font-medium animate-pulse"
        style={{
          border: `1.5px solid ${outlineColor}`,
          color: outlineColor,
          backgroundColor: "transparent",
        }}
      >
        {STATE_LABELS[state] ?? state}
      </span>
    );
  }

  return (
    <span
      className="inline-block px-1.5 py-px rounded text-[9px] font-medium"
      style={{
        backgroundColor: fillColor + "22",
        color: fillColor,
      }}
    >
      {STATE_LABELS[state] ?? state}
    </span>
  );
}

/** Collapsed aggregate bar: single bar with state proportion segments. */
function AggregateBar({
  claims,
  yearToPercent,
}: {
  claims: TimelineClaimEntry[];
  yearToPercent: (y: number) => number;
}) {
  const agg = useMemo(() => buildAggregateBar(claims), [claims]);
  const barLeft = yearToPercent(agg.startYear);
  const barWidth = yearToPercent(agg.endYear) - barLeft;

  return (
    <div className="relative h-5 bg-gray-900/50 rounded overflow-hidden">
      {/* State proportion segments within the aggregate bar */}
      {(() => {
        let offsetFraction = 0;
        return agg.segments.map((seg) => {
          const segLeft = barLeft + barWidth * offsetFraction;
          const segWidth = barWidth * seg.fraction;
          offsetFraction += seg.fraction;
          const isTerminal = TERMINAL_STATES.has(seg.state);
          const outlineColor = TERMINAL_OUTLINE[seg.state];

          return (
            <div
              key={seg.state}
              className={`absolute top-0.5 h-4 ${isTerminal ? "animate-pulse" : ""}`}
              style={{
                left: `${segLeft}%`,
                width: `${Math.max(segWidth, 0.3)}%`,
                ...(isTerminal
                  ? {
                      backgroundColor: "transparent",
                      border: `2px solid ${outlineColor}`,
                      boxShadow: `0 0 6px ${outlineColor}40`,
                    }
                  : {
                      backgroundColor: STATE_COLORS[seg.state] ?? "#6b7280",
                      opacity: 0.7,
                    }),
              }}
              title={`${STATE_LABELS[seg.state] ?? seg.state}: ${Math.round(seg.fraction * 100)}%`}
            />
          );
        });
      })()}

      {/* Decade gridlines */}
      {[1970, 1980, 1990, 2000, 2010, 2020].map((d) => (
        <div
          key={d}
          className="absolute top-0 h-full w-px bg-gray-700/30"
          style={{ left: `${yearToPercent(d)}%` }}
        />
      ))}
    </div>
  );
}

/** Build lifecycle segments (state + year range) from state_history. */
function buildSegmentsFromHistory(
  c: TimelineClaimEntry,
): { state: string; startYear: number; endYear: number }[] {
  const history = [...c.state_history].sort(
    (a, b) => toYear(a.date) - toYear(b.date),
  );
  if (history.length === 0) return [];

  const segments: { state: string; startYear: number; endYear: number }[] = [];
  for (let i = 0; i < history.length; i++) {
    const startYear = toYear(history[i].date);
    const endYear = i < history.length - 1 ? toYear(history[i + 1].date) : MAX_YEAR;
    segments.push({ state: history[i].to_state, startYear, endYear });
  }
  return segments;
}
