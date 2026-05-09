/** Shared types matching the FastAPI response models. */

export interface ClaimSummary {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  epistemic_state: EpistemicState;
  brandolini_score: number | null;
  testability_date: string | null;
}

export interface StateTransition {
  date: string;
  from_state: string | null;
  to_state: string;
  reason: string | null;
}

export interface EvidenceRecord {
  id: string;
  direction: string;
  evidence_type: string;
  strength: number;
  sample_size: number | null;
  effect_size: number | null;
  published_date: string | null;
  notes: string | null;
  paper_id: string | null;
}

export interface PaperRecord {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  pmid: string | null;
  citation_count: number;
  url: string | null;
}

export interface CapabilityRecord {
  id: string;
  name: string;
  cap_type: string;
  description: string;
  available_date: string;
  source_url: string | null;
  event_number: number | null;
  claim_count: number;
}

export interface CapabilityDetail {
  id: string;
  name: string;
  cap_type: string;
  description: string;
  available_date: string;
  source_url: string | null;
  event_number: number | null;
  claims_unlocked: ClaimSummary[];
}

export interface ClaimDetail {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  epistemic_state: EpistemicState;
  state_history: StateTransition[];
  evidence_grade: number;
  testability_date: string | null;
  brandolini_score: number | null;
  hedging: string | null;
  context: string | null;
  metrics: Record<string, unknown> | null;
  sample_size: number | null;
  source_sentence: string | null;
  created_at: string | null;
  domain: string | null;
  landmark_trial: string | null;
  landmark_year: number | null;
  acceptance_period: string | null;
  reversal_summary: string | null;
  evidence: EvidenceRecord[];
  papers: PaperRecord[];
  capabilities: CapabilityRecord[];
}

export interface StatsResponse {
  counts: Record<string, number>;
  state_distribution: Record<string, number>;
  predicate_distribution: Record<string, number>;
}

export interface BrandoliniEntry {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  brandolini_score: number;
  epistemic_state: string;
}

export interface TimelineClaimEntry {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  epistemic_state: string;
  state_history: StateTransition[];
  testability_date: string | null;
  domain: string | null;
  landmark_trial: string | null;
  landmark_year: number | null;
}

export interface TimelineCapabilityEntry {
  id: string;
  name: string;
  cap_type: string;
  available_date: string;
}

export interface TimelineResponse {
  claims: TimelineClaimEntry[];
  capabilities: TimelineCapabilityEntry[];
}

export interface TransitionsPerYear {
  year: number;
  count: number;
}

export interface GapEntry {
  year: number;
  claims_produced: number;
  claims_validated: number;
}

export interface SphereClaimEntry {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  epistemic_state: string;
  brandolini_score: number | null;
  testability_date: string | null;
  sector: string;
  source_sentence: string | null;
  reversal_summary: string | null;
  landmark_trial: string | null;
  landmark_year: number | null;
}

export interface SectorYearAggregate {
  sector: string;
  year: number;
  claim_count: number;
  avg_brandolini: number | null;
  state_counts: Record<string, number>;
}

export interface SphereResponse {
  claims: SphereClaimEntry[];
  sector_year_aggregates: SectorYearAggregate[];
  sectors: string[];
}

export type EpistemicState =
  | "vacuous"
  | "speculative"
  | "testable"
  | "tested"
  | "confirmed"
  | "refuted"
  | "qualified"
  | "retracted";

export type Predicate =
  | "DIAGNOSES"
  | "PREDICTS"
  | "DETECTS"
  | "SEGMENTS"
  | "CLASSIFIES"
  | "MATCHES_PERFORMANCE_OF"
  | "OUTPERFORMS"
  | "TREATS"
  | "REDUCES"
  | "ENABLES";
