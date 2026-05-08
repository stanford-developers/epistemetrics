/** Color and display constants. */

export const STATE_COLORS: Record<string, string> = {
  vacuous: "#9ca3af", // gray-400
  speculative: "#fbbf24", // amber-400
  testable: "#60a5fa", // blue-400
  tested: "#34d399", // emerald-400
  confirmed: "#059669", // emerald-600
  refuted: "#ef4444", // red-500
  qualified: "#f97316", // orange-500
  retracted: "#1f2937", // gray-800
};

export const STATE_LABELS: Record<string, string> = {
  vacuous: "Vacuous",
  speculative: "Speculative",
  testable: "Testable",
  tested: "Tested",
  confirmed: "Confirmed",
  refuted: "Refuted",
  qualified: "Qualified",
  retracted: "Retracted",
};

export const PREDICATE_LABELS: Record<string, string> = {
  DIAGNOSES: "Diagnoses",
  PREDICTS: "Predicts",
  DETECTS: "Detects",
  SEGMENTS: "Segments",
  CLASSIFIES: "Classifies",
  MATCHES_PERFORMANCE_OF: "Matches",
  OUTPERFORMS: "Outperforms",
  TREATS: "Treats",
  REDUCES: "Reduces",
  ENABLES: "Enables",
};

export const SECTOR_COLORS: Record<string, string> = {
  radiology: "#3b82f6",
  pathology: "#8b5cf6",
  ophthalmology: "#06b6d4",
  dermatology: "#f59e0b",
  cardiology: "#ef4444",
  oncology: "#ec4899",
  neurology: "#6366f1",
  genomics: "#10b981",
  general: "#6b7280",
};

export const CAP_TYPE_ICONS: Record<string, string> = {
  model: "Brain",
  method: "Wrench",
  dataset: "Database",
  regulatory: "Shield",
};

export const MIN_YEAR = 2012;
export const MAX_YEAR = 2026;
