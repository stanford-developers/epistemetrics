"use client";

import { useMemo } from "react";
import { X } from "lucide-react";
import { SECTOR_COLORS, STATE_COLORS, STATE_LABELS } from "@/lib/constants";
import type { SphereClaimEntry } from "@/lib/types";

interface Props {
  sector: string;
  claims: SphereClaimEntry[];
  year: number;
  onSelectClaim: (claimId: string) => void;
  onClose: () => void;
}

export default function SectorPanel({
  sector,
  claims,
  year,
  onSelectClaim,
  onClose,
}: Props) {
  // Filter claims that are "active" by the selected year (testability_date <= year).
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
                <th className="px-5 py-2 font-medium">Subject</th>
                <th className="px-3 py-2 font-medium">Predicate</th>
                <th className="px-3 py-2 font-medium">Object</th>
                <th className="px-3 py-2 font-medium text-center">State</th>
                <th className="px-3 py-2 font-medium text-right">Brandolini</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => onSelectClaim(c.id)}
                  className="cursor-pointer hover:bg-gray-800/50 transition-colors border-t border-gray-800/30"
                >
                  <td className="px-5 py-2.5 text-gray-200 font-medium">
                    {c.subject}
                  </td>
                  <td className="px-3 py-2.5 text-gray-400">{c.predicate}</td>
                  <td className="px-3 py-2.5 text-gray-300 max-w-[300px] truncate">
                    {c.object}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span
                      className="inline-block px-2 py-0.5 rounded text-[10px] font-medium"
                      style={{
                        backgroundColor:
                          (STATE_COLORS[c.epistemic_state] ?? "#6b7280") + "22",
                        color: STATE_COLORS[c.epistemic_state] ?? "#6b7280",
                      }}
                    >
                      {STATE_LABELS[c.epistemic_state] ?? c.epistemic_state}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-gray-400">
                    {c.brandolini_score != null
                      ? c.brandolini_score.toFixed(4)
                      : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
