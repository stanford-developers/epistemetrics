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

function ClaimCard({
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
  const stateColor = STATE_COLORS[claim.epistemic_state] ?? "#6b7280";

  return (
    <div className="border-b border-gray-800/30">
      {/* Collapsed summary */}
      <button
        onClick={onToggle}
        className="w-full text-left px-4 py-3 hover:bg-gray-800/30 transition-colors flex items-start gap-2.5"
      >
        <span className="text-gray-500 mt-0.5 flex-shrink-0">
          {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </span>
        <div className="flex-1 min-w-0">
          {/* Subject PREDICATE Object */}
          <div className="text-xs leading-relaxed">
            <span className="text-gray-200 font-medium">{claim.subject}</span>
            <span className="text-gray-500 mx-1.5 uppercase text-[10px]">{claim.predicate}</span>
            <span className="text-gray-300">{claim.object}</span>
          </div>
          {/* State badge + Brandolini score */}
          <div className="flex items-center gap-2.5 mt-1.5">
            <span
              className="inline-block px-2 py-0.5 rounded text-[10px] font-medium"
              style={{
                backgroundColor: stateColor + "22",
                color: stateColor,
              }}
            >
              {STATE_LABELS[claim.epistemic_state] ?? claim.epistemic_state}
            </span>
            {claim.brandolini_score != null && claim.brandolini_score > 0 && (
              <span className="text-[10px] text-gray-500 tabular-nums">
                Risk: {claim.brandolini_score.toFixed(4)}
              </span>
            )}
            {claim.landmark_trial && (
              <span className="text-[10px] text-blue-400/70">
                {claim.landmark_trial}
                {claim.landmark_year && ` (${claim.landmark_year})`}
              </span>
            )}
          </div>
        </div>
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="px-4 pb-3 pl-9">
          <div className="flex flex-col gap-2 text-xs bg-gray-900/40 rounded-md px-3 py-2.5">
            {claim.source_sentence && (
              <div>
                <span className="text-gray-500 font-medium">Finding: </span>
                <span className="text-gray-300 italic leading-relaxed">
                  &ldquo;{claim.source_sentence}&rdquo;
                </span>
              </div>
            )}

            {claim.reversal_summary && (
              <div>
                <span className="text-gray-500 font-medium">Outcome: </span>
                <span className="text-gray-300 leading-relaxed">
                  {claim.reversal_summary}
                </span>
              </div>
            )}

            <button
              onClick={(e) => {
                e.stopPropagation();
                onSelectClaim(claim.id);
              }}
              className="text-blue-500 hover:text-blue-400 underline underline-offset-2 text-left w-fit"
            >
              Full detail with citations
            </button>
          </div>
        </div>
      )}
    </div>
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
    <div className="h-full flex flex-col bg-gray-950/95 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800/50">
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
          <p className="text-sm text-gray-500 px-4 py-4">
            No claims in this sector.
          </p>
        ) : (
          filtered.map((c) => (
            <ClaimCard
              key={c.id}
              claim={c}
              expanded={expandedId === c.id}
              onToggle={() =>
                setExpandedId(expandedId === c.id ? null : c.id)
              }
              onSelectClaim={onSelectClaim}
            />
          ))
        )}
      </div>
    </div>
  );
}
