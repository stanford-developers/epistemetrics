"use client";

import { useMemo, useState } from "react";
import { X, ChevronDown, ChevronRight } from "lucide-react";
import { SECTOR_COLORS, STATE_COLORS, STATE_LABELS } from "@/lib/constants";
import type { SphereClaimEntry } from "@/lib/types";

interface Props {
  sector: string;
  claims: SphereClaimEntry[];
  year: number;
  onSelectClaim: (claimId: string) => void;
  onClose: () => void;
}

function ClaimRow({
  claim,
  expanded,
  onToggle,
  onSelectClaim,
}: {
  claim: SphereClaimEntry;
  expanded: boolean;
  onToggle: () => void;
  onSelectClaim: (id: string) => void;
}) {
  return (
    <>
      <tr
        onClick={onToggle}
        className="cursor-pointer hover:bg-gray-800/50 transition-colors border-t border-gray-800/30"
      >
        <td className="px-4 py-2.5 text-gray-400 w-6">
          {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </td>
        <td className="py-2.5 text-gray-200 font-medium">
          {claim.subject}
        </td>
        <td className="px-3 py-2.5 text-gray-400">{claim.predicate}</td>
        <td className="px-3 py-2.5 text-gray-300 max-w-[300px] truncate">
          {claim.object}
        </td>
        <td className="px-3 py-2.5 text-center">
          <span
            className="inline-block px-2 py-0.5 rounded text-[10px] font-medium"
            style={{
              backgroundColor:
                (STATE_COLORS[claim.epistemic_state] ?? "#6b7280") + "22",
              color: STATE_COLORS[claim.epistemic_state] ?? "#6b7280",
            }}
          >
            {STATE_LABELS[claim.epistemic_state] ?? claim.epistemic_state}
          </span>
        </td>
        <td className="px-3 py-2.5 text-right tabular-nums text-gray-400">
          {claim.brandolini_score != null
            ? claim.brandolini_score.toFixed(4)
            : "-"}
        </td>
      </tr>

      {/* Expanded detail row */}
      {expanded && (
        <tr className="bg-gray-900/50 border-t border-gray-800/20">
          <td colSpan={6} className="px-5 py-3">
            <div className="flex flex-col gap-2 text-xs max-w-[900px]">
              {/* Source sentence */}
              {claim.source_sentence && (
                <div>
                  <span className="text-gray-500 font-medium">Finding: </span>
                  <span className="text-gray-300 italic">
                    &ldquo;{claim.source_sentence}&rdquo;
                  </span>
                </div>
              )}

              {/* Reversal / outcome summary */}
              {claim.reversal_summary && (
                <div>
                  <span className="text-gray-500 font-medium">Outcome: </span>
                  <span className="text-gray-300">
                    {claim.reversal_summary}
                  </span>
                </div>
              )}

              {/* Trial + year */}
              <div className="flex items-center gap-4">
                {claim.landmark_trial && (
                  <div>
                    <span className="text-gray-500 font-medium">Trial: </span>
                    <span className="text-blue-400 font-medium">
                      {claim.landmark_trial}
                    </span>
                    {claim.landmark_year && (
                      <span className="text-gray-500 ml-1">
                        ({claim.landmark_year})
                      </span>
                    )}
                  </div>
                )}

                {/* View full detail link */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectClaim(claim.id);
                  }}
                  className="text-blue-500 hover:text-blue-400 underline underline-offset-2"
                >
                  Full detail with citations
                </button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function SectorPanel({
  sector,
  claims,
  year,
  onSelectClaim,
  onClose,
}: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return claims
      .filter((c) => c.sector === sector)
      .sort((a, b) => (b.brandolini_score ?? 0) - (a.brandolini_score ?? 0));
  }, [claims, sector]);

  const sectorColor = SECTOR_COLORS[sector] ?? "#6b7280";

  return (
    <div className="h-full flex flex-col bg-gray-950/95 border-t border-gray-800 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-gray-800/50">
        <div className="flex items-center gap-3">
          <span
            className="w-3 h-3 rounded-full flex-shrink-0"
            style={{ backgroundColor: sectorColor }}
          />
          <h3 className="text-sm font-semibold text-gray-200 capitalize">
            {sector.replace(/_/g, " ")}
          </h3>
          <span className="text-xs text-gray-500">
            {filtered.length} claim{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-md hover:bg-gray-800 text-gray-400 hover:text-gray-200 transition-colors"
        >
          <X size={14} />
        </button>
      </div>

      {/* Claim list */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <p className="text-sm text-gray-500 px-5 py-4">
            No claims in this sector.
          </p>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-gray-950/95">
              <tr className="text-gray-500 text-left">
                <th className="px-4 py-2 font-medium w-6" />
                <th className="py-2 font-medium">Subject</th>
                <th className="px-3 py-2 font-medium">Predicate</th>
                <th className="px-3 py-2 font-medium">Object</th>
                <th className="px-3 py-2 font-medium text-center">State</th>
                <th className="px-3 py-2 font-medium text-right">Brandolini</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <ClaimRow
                  key={c.id}
                  claim={c}
                  expanded={expandedId === c.id}
                  onToggle={() =>
                    setExpandedId(expandedId === c.id ? null : c.id)
                  }
                  onSelectClaim={onSelectClaim}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
