"""Pydantic models for TEG entities."""
from __future__ import annotations
from datetime import date, datetime
from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field
import uuid


class EpistemicState(str, Enum):
    VACUOUS = "vacuous"
    SPECULATIVE = "speculative"
    TESTABLE = "testable"
    TESTED = "tested"
    CONFIRMED = "confirmed"
    REFUTED = "refuted"
    QUALIFIED = "qualified"
    RETRACTED = "retracted"


class Predicate(str, Enum):
    # AI-specific predicates
    DIAGNOSES = "DIAGNOSES"
    PREDICTS = "PREDICTS"
    DETECTS = "DETECTS"
    SEGMENTS = "SEGMENTS"
    CLASSIFIES = "CLASSIFIES"
    MATCHES_PERFORMANCE_OF = "MATCHES_PERFORMANCE_OF"
    OUTPERFORMS = "OUTPERFORMS"
    # Clinical axiom predicates
    TREATS = "TREATS"
    REDUCES = "REDUCES"
    ENABLES = "ENABLES"
    PREVENTS = "PREVENTS"
    CAUSES = "CAUSES"
    INCREASES_RISK = "INCREASES_RISK"
    IMPROVES = "IMPROVES"
    WORSENS = "WORSENS"


class Hedging(str, Enum):
    DEFINITIVE = "definitive"
    LIKELY = "likely"
    POTENTIALLY = "potentially"
    MAY = "may"
    PRELIMINARY = "preliminary"


class StudyContext(str, Enum):
    IN_VITRO = "in_vitro"
    RETROSPECTIVE = "retrospective"
    PROSPECTIVE = "prospective"
    RCT = "rct"
    REAL_WORLD = "real_world"
    SIMULATED = "simulated"


class EvidenceType(str, Enum):
    SYSTEMATIC_REVIEW = "systematic_review"
    META_ANALYSIS = "meta_analysis"
    RCT = "rct"
    COHORT = "cohort"
    CASE_CONTROL = "case_control"
    CROSS_SECTIONAL = "cross_sectional"
    CASE_REPORT = "case_report"
    BENCHMARK = "benchmark"
    EXPERT_OPINION = "expert_opinion"


class EvidenceDirection(str, Enum):
    SUPPORTS = "supports"
    REFUTES = "refutes"
    QUALIFIES = "qualifies"
    NEUTRAL = "neutral"


class CapabilityType(str, Enum):
    MODEL = "model"
    DATASET = "dataset"
    METHOD = "method"
    REGULATORY = "regulatory"
    INFRASTRUCTURE = "infrastructure"
    TRIAL = "trial"
    GUIDELINE = "guideline"
    DIAGNOSTIC = "diagnostic"


# Evidence strength lookup
EVIDENCE_STRENGTH = {
    EvidenceType.SYSTEMATIC_REVIEW: 0.95,
    EvidenceType.META_ANALYSIS: 0.95,
    EvidenceType.RCT: 0.85,
    EvidenceType.COHORT: 0.65,
    EvidenceType.CASE_CONTROL: 0.50,
    EvidenceType.CROSS_SECTIONAL: 0.45,
    EvidenceType.BENCHMARK: 0.35,
    EvidenceType.CASE_REPORT: 0.25,
    EvidenceType.EXPERT_OPINION: 0.15,
}


class Metrics(BaseModel):
    # Diagnostic metrics
    sensitivity: Optional[float] = None
    specificity: Optional[float] = None
    auc: Optional[float] = None
    accuracy: Optional[float] = None
    f1: Optional[float] = None
    dice: Optional[float] = None
    # Clinical trial metrics
    hazard_ratio: Optional[float] = None
    odds_ratio: Optional[float] = None
    relative_risk: Optional[float] = None
    absolute_risk_reduction: Optional[float] = None
    nnt: Optional[int] = None  # number needed to treat
    mortality_rate: Optional[float] = None
    p_value: Optional[float] = None
    other: Optional[dict] = None


class ExtractedClaim(BaseModel):
    """Raw claim extracted from a paper abstract by LLM."""
    subject: str
    predicate: Predicate
    object: str
    hedging: Hedging = Hedging.DEFINITIVE
    context: StudyContext = StudyContext.RETROSPECTIVE
    metrics: Optional[Metrics] = None
    sample_size: Optional[int] = None
    source_sentence: Optional[str] = None


class Claim(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8])
    subject: str
    predicate: Predicate
    object: str
    epistemic_state: EpistemicState = EpistemicState.VACUOUS
    state_history: list[tuple[str, str, Optional[str]]] = Field(default_factory=list)
    evidence_grade: float = 0.0
    testability_date: Optional[str] = None
    brandolini_score: Optional[float] = None
    hedging: Hedging = Hedging.DEFINITIVE
    context: StudyContext = StudyContext.RETROSPECTIVE
    metrics: Optional[Metrics] = None
    sample_size: Optional[int] = None
    source_sentence: Optional[str] = None
    source_paper_ids: list[str] = Field(default_factory=list)
    domain: Optional[str] = None
    acceptance_period: Optional[str] = None
    landmark_trial: Optional[str] = None
    landmark_year: Optional[int] = None
    reversal_summary: Optional[str] = None
    created_at: str = Field(default_factory=lambda: datetime.now().isoformat())


class Paper(BaseModel):
    id: str  # Semantic Scholar paper ID or PMID
    title: str
    authors: list[str] = Field(default_factory=list)
    year: Optional[int] = None
    venue: Optional[str] = None
    doi: Optional[str] = None
    pmid: Optional[str] = None
    abstract: Optional[str] = None
    citation_count: int = 0
    influential_citation_count: int = 0
    url: Optional[str] = None


class Evidence(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8])
    paper_id: str
    claim_id: str
    direction: EvidenceDirection
    evidence_type: EvidenceType
    strength: float = 0.0
    sample_size: Optional[int] = None
    effect_size: Optional[float] = None
    published_date: Optional[str] = None
    notes: Optional[str] = None


class Capability(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8])
    name: str
    cap_type: CapabilityType
    description: str
    available_date: str  # ISO date
    source_url: Optional[str] = None
    event_number: Optional[int] = None  # from capabilities timeline
