/** API client for the TEG FastAPI backend. */

import type {
  ClaimSummary,
  ClaimDetail,
  StatsResponse,
  BrandoliniEntry,
  TimelineResponse,
  CapabilityRecord,
  CapabilityDetail,
  TransitionsPerYear,
  GapEntry,
  SphereResponse,
} from "./types";

// In production, Next.js rewrites /api/* to the FastAPI backend.
// In dev, either use the rewrite (empty string) or override with env var.
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";

async function fetchJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(`API error: ${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

export const api = {
  health: () => fetchJSON<{ status: string }>("/api/health"),

  claims: (params?: {
    state?: string;
    predicate?: string;
    min_brandolini?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.state) sp.set("state", params.state);
    if (params?.predicate) sp.set("predicate", params.predicate);
    if (params?.min_brandolini != null)
      sp.set("min_brandolini", String(params.min_brandolini));
    const qs = sp.toString();
    return fetchJSON<ClaimSummary[]>(`/api/claims${qs ? `?${qs}` : ""}`);
  },

  claim: (id: string) => fetchJSON<ClaimDetail>(`/api/claims/${id}`),

  stats: () => fetchJSON<StatsResponse>("/api/stats"),

  brandolini: (limit = 20, minScore = 0) =>
    fetchJSON<BrandoliniEntry[]>(
      `/api/brandolini?limit=${limit}&min_score=${minScore}`,
    ),

  timeline: () => fetchJSON<TimelineResponse>("/api/timeline"),

  capabilities: () => fetchJSON<CapabilityRecord[]>("/api/capabilities"),

  capability: (id: string) =>
    fetchJSON<CapabilityDetail>(`/api/capabilities/${id}`),

  transitions: () =>
    fetchJSON<TransitionsPerYear[]>("/api/analysis/transitions"),

  gap: () => fetchJSON<GapEntry[]>("/api/analysis/gap"),

  sphere: () => fetchJSON<SphereResponse>("/api/sphere"),
};
