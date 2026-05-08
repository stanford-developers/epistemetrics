"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { api } from "@/lib/api";
import { STATE_COLORS, STATE_LABELS } from "@/lib/constants";
import type { ClaimDetail } from "@/lib/types";

interface Props {
  claimId: string | null;
  onClose: () => void;
}

export default function ClaimDetailPanel({ claimId, onClose }: Props) {
  const [claim, setClaim] = useState<ClaimDetail | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!claimId) {
      setClaim(null);
      return;
    }
    setLoading(true);
    api
      .claim(claimId)
      .then(setClaim)
      .catch(() => setClaim(null))
      .finally(() => setLoading(false));
  }, [claimId]);

  if (!claimId) return null;

  return (
    <div className="fixed right-0 top-14 bottom-0 w-[420px] bg-gray-900 border-l border-gray-800 overflow-y-auto z-40 shadow-2xl">
      <div className="p-4">
        <div className="flex items-start justify-between mb-4">
          <h2 className="text-sm font-semibold text-gray-200">Claim Detail</h2>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-gray-800 text-gray-400"
          >
            <X size={16} />
          </button>
        </div>

        {loading && (
          <p className="text-sm text-gray-500">Loading...</p>
        )}

        {claim && (
          <div className="space-y-4">
            {/* Claim statement */}
            <div>
              <p className="text-sm">
                <span className="font-medium text-white">{claim.subject}</span>{" "}
                <span className="text-gray-400">{claim.predicate}</span>{" "}
                <span className="text-gray-300">{claim.object}</span>
              </p>
              {claim.source_sentence && (
                <p className="mt-1 text-xs text-gray-500 italic">
                  &ldquo;{claim.source_sentence}&rdquo;
                </p>
              )}
            </div>

            {/* Status badges */}
            <div className="flex gap-2 flex-wrap">
              <span
                className="px-2 py-0.5 rounded text-xs font-medium"
                style={{
                  backgroundColor: STATE_COLORS[claim.epistemic_state] + "22",
                  color: STATE_COLORS[claim.epistemic_state],
                }}
              >
                {STATE_LABELS[claim.epistemic_state] || claim.epistemic_state}
              </span>
              {claim.brandolini_score != null && claim.brandolini_score > 0 && (
                <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-900/30 text-red-400">
                  Risk: {claim.brandolini_score.toFixed(4)}
                </span>
              )}
              {claim.hedging && claim.hedging !== "definitive" && (
                <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-900/30 text-amber-400">
                  {claim.hedging}
                </span>
              )}
              {claim.context && (
                <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-900/30 text-blue-400">
                  {claim.context}
                </span>
              )}
            </div>

            {/* Metrics */}
            {claim.metrics && Object.keys(claim.metrics).length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-gray-400 mb-1">
                  Metrics
                </h3>
                <div className="grid grid-cols-2 gap-1">
                  {Object.entries(claim.metrics).map(([k, v]) => (
                    <div key={k} className="text-xs">
                      <span className="text-gray-500">{k}:</span>{" "}
                      <span className="text-gray-300">{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* State history */}
            {claim.state_history.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-gray-400 mb-2">
                  Lifecycle
                </h3>
                <div className="space-y-1">
                  {claim.state_history.map((t, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-2 text-xs"
                    >
                      <span className="text-gray-500 w-20 shrink-0">
                        {t.date}
                      </span>
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            STATE_COLORS[t.to_state] || "#6b7280",
                        }}
                      />
                      <span className="text-gray-400">
                        {t.from_state} &rarr;{" "}
                        <span className="text-gray-200">{t.to_state}</span>
                      </span>
                      {t.reason && (
                        <span className="text-gray-600 truncate">
                          ({t.reason})
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Evidence */}
            {claim.evidence.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-gray-400 mb-2">
                  Evidence ({claim.evidence.length})
                </h3>
                <div className="space-y-2">
                  {claim.evidence.map((e) => (
                    <div
                      key={e.id}
                      className="p-2 rounded bg-gray-800/50 text-xs"
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className={
                            e.direction === "supports"
                              ? "text-green-400"
                              : e.direction === "refutes"
                                ? "text-red-400"
                                : "text-orange-400"
                          }
                        >
                          {e.direction}
                        </span>
                        <span className="text-gray-500">
                          {e.evidence_type}
                        </span>
                        <span className="text-gray-400">
                          strength: {e.strength.toFixed(2)}
                        </span>
                      </div>
                      {e.published_date && (
                        <span className="text-gray-500">
                          {e.published_date}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Capabilities */}
            {claim.capabilities.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-gray-400 mb-2">
                  Dependencies ({claim.capabilities.length})
                </h3>
                <div className="space-y-1">
                  {claim.capabilities.map((cap) => (
                    <div key={cap.id} className="text-xs flex gap-2">
                      <span className="text-gray-500 w-20 shrink-0">
                        {cap.available_date}
                      </span>
                      <span className="text-blue-400">{cap.name}</span>
                      <span className="text-gray-600">{cap.cap_type}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Papers */}
            {claim.papers.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-gray-400 mb-2">
                  Source Papers ({claim.papers.length})
                </h3>
                <div className="space-y-1">
                  {claim.papers.map((p) => (
                    <div key={p.id} className="text-xs">
                      <p className="text-gray-300">{p.title}</p>
                      <p className="text-gray-500">
                        {p.year} {p.venue && `- ${p.venue}`}{" "}
                        ({p.citation_count} citations)
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
