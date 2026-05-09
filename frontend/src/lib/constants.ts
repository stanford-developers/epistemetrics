/** Color and display constants. */

export const STATE_COLORS: Record<string, string> = {
  vacuous: "#d1d5db", // gray-300 (lightest)
  speculative: "#a1a1aa", // zinc-400
  testable: "#71717a", // zinc-500
  tested: "#52525b", // zinc-600 (darkest neutral)
  confirmed: "#0d9488", // teal-600 (distinct from greens)
  refuted: "#be123c", // rose-700 (distinct from red-500)
  qualified: "#b45309", // amber-700 (distinct from orange-500)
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
  TREATS: "Treats",
  REDUCES: "Reduces",
  PREVENTS: "Prevents",
  CAUSES: "Causes",
  INCREASES_RISK: "Increases Risk",
  IMPROVES: "Improves",
  WORSENS: "Worsens",
  ENABLES: "Enables",
  DIAGNOSES: "Diagnoses",
  PREDICTS: "Predicts",
  DETECTS: "Detects",
  SEGMENTS: "Segments",
  CLASSIFIES: "Classifies",
  MATCHES_PERFORMANCE_OF: "Matches",
  OUTPERFORMS: "Outperforms",
};

export const SECTOR_COLORS: Record<string, string> = {
  cardiology: "#ef4444",     // red
  critical_care: "#f97316",  // orange
  oncology: "#ec4899",       // pink
  surgery: "#8b5cf6",        // violet
  infectious_disease: "#06b6d4", // cyan
  obstetrics: "#d946ef",     // fuchsia
  neurology: "#6366f1",      // indigo
  endocrinology: "#f59e0b",  // amber
  pulmonology: "#3b82f6",    // blue
  nephrology: "#14b8a6",     // teal
  preventive: "#10b981",     // emerald
  general: "#6b7280",        // gray
};

export const CAP_TYPE_ICONS: Record<string, string> = {
  method: "Wrench",
  guideline: "BookOpen",
  diagnostic: "Stethoscope",
  regulatory: "Shield",
  infrastructure: "Database",
  trial: "FlaskConical",
  model: "Brain",
  dataset: "Database",
};

export const MIN_YEAR = 1962;
export const MAX_YEAR = 2026;
