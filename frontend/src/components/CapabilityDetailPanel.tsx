"use client";

import { useEffect, useState } from "react";
import { X, ExternalLink } from "lucide-react";
import { api } from "@/lib/api";
import { STATE_COLORS, STATE_LABELS } from "@/lib/constants";
import type { CapabilityDetail } from "@/lib/types";

interface Props {
  capabilityId: string | null;
  onClose: () => void;
  onSelectClaim: (claimId: string) => void;
}

const CAP_TYPE_LABELS: Record<string, string> = {
  method: "Method",
  guideline: "Guideline",
  diagnostic: "Diagnostic",
  regulatory: "Regulatory",
  infrastructure: "Infrastructure",
  trial: "Trial",
  model: "Model",
  dataset: "Dataset",
};

export default function CapabilityDetailPanel({
  capabilityId,
  onClose,
  onSelectClaim,
}: Props) {
  const [cap, setCap] = useState<CapabilityDetail | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!capabilityId) {
      setCap(null);
      return;
    }
    setLoading(true);
    api
      .capability(capabilityId)
      .then(setCap)
      .catch(() => setCap(null))
      .finally(() => setLoading(false));
  }, [capabilityId]);

  if (!capabilityId) return null;

  return (
    <div className="w-[420px] flex-shrink-0 bg-gray-900 border-l border-gray-800 overflow-y-auto">
      <div className="p-4">
        <div className="flex items-start justify-between mb-4">
          <h2 className="text-sm font-semibold text-gray-200">
            Capability Detail
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-gray-800 text-gray-400"
          >
            <X size={16} />
          </button>
        </div>

        {loading && <p className="text-sm text-gray-500">Loading...</p>}

        {cap && (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium text-white">{cap.name}</p>
              <p className="mt-1 text-xs text-gray-400">{cap.description}</p>
            </div>

            <div className="flex gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded text-xs font-medium bg-indigo-900/30 text-indigo-400">
                {CAP_TYPE_LABELS[cap.cap_type] ?? cap.cap_type}
              </span>
              <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-800 text-gray-300">
                {cap.available_date}
              </span>
            </div>

            {cap.source_url && (
              <a
                href={cap.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300"
              >
                <ExternalLink size={12} />
                Source
              </a>
            )}

            {cap.claims_unlocked.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-gray-400 mb-2">
                  Claims unlocked ({cap.claims_unlocked.length})
                </h3>
                <div className="space-y-1">
                  {cap.claims_unlocked.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => onSelectClaim(c.id)}
                      className="w-full text-left p-2 rounded bg-gray-800/50 hover:bg-gray-800 transition-colors"
                    >
                      <div className="text-xs text-gray-300">
                        <span className="font-medium text-white">
                          {c.subject}
                        </span>{" "}
                        <span className="text-gray-500">{c.predicate}</span>{" "}
                        {c.object}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span
                          className="inline-block px-1.5 py-px rounded text-[9px] font-medium"
                          style={{
                            backgroundColor:
                              (STATE_COLORS[c.epistemic_state] ?? "#6b7280") +
                              "22",
                            color:
                              STATE_COLORS[c.epistemic_state] ?? "#6b7280",
                          }}
                        >
                          {STATE_LABELS[c.epistemic_state] ??
                            c.epistemic_state}
                        </span>
                        {c.brandolini_score != null &&
                          c.brandolini_score > 0 && (
                            <span className="text-[9px] text-gray-500 tabular-nums">
                              Risk: {c.brandolini_score.toFixed(4)}
                            </span>
                          )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {cap.claims_unlocked.length === 0 && (
              <p className="text-xs text-gray-500">
                No claims directly linked to this capability.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
