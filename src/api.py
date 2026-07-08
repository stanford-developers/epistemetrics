"""FastAPI server for the Temporal Epistemic Graph."""
from __future__ import annotations

import ast
import os
import re
from collections import Counter, defaultdict
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .graph import TEGraph
from .models import (
    CapabilityType,
    EpistemicState,
    EvidenceDirection,
    EvidenceType,
    Predicate,
)

# ---------------------------------------------------------------------------
# Neo4j connection config
# ---------------------------------------------------------------------------
NEO4J_URI = os.getenv("NEO4J_URI", "bolt://localhost:7687")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD")
if not NEO4J_PASSWORD:
    raise RuntimeError("NEO4J_PASSWORD environment variable is required")

# Comma-separated list of allowed CORS origins.
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://localhost:3001,"
        "http://127.0.0.1:3000,http://127.0.0.1:3001",
    ).split(",")
    if o.strip()
]

# ---------------------------------------------------------------------------
# Graph singleton (managed by lifespan)
# ---------------------------------------------------------------------------
graph: TEGraph | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global graph
    graph = TEGraph(NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD)
    yield
    graph.close()


# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------
app = FastAPI(
    title="Temporal Epistemic Graph API",
    version="0.1.0",
    description="Read-only API serving TEG data for the Next.js frontend.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Response models
# ---------------------------------------------------------------------------
class ClaimSummary(BaseModel):
    id: str
    subject: str
    predicate: str
    object: str
    epistemic_state: str
    brandolini_score: Optional[float] = None
    testability_date: Optional[str] = None


class EvidenceOut(BaseModel):
    id: str
    direction: str
    evidence_type: str
    strength: float
    sample_size: Optional[int] = None
    effect_size: Optional[float] = None
    published_date: Optional[str] = None
    notes: Optional[str] = None
    paper_id: Optional[str] = None


class PaperOut(BaseModel):
    id: str
    title: str
    authors: list[str] = Field(default_factory=list)
    year: Optional[int] = None
    venue: Optional[str] = None
    doi: Optional[str] = None
    pmid: Optional[str] = None
    citation_count: int = 0
    url: Optional[str] = None


class CapabilityOut(BaseModel):
    id: str
    name: str
    cap_type: str
    description: str
    available_date: str
    source_url: Optional[str] = None
    event_number: Optional[int] = None
    claim_count: int = 0


class CapabilityDetail(BaseModel):
    id: str
    name: str
    cap_type: str
    description: str
    available_date: str
    source_url: Optional[str] = None
    event_number: Optional[int] = None
    claims_unlocked: list[ClaimSummary] = Field(default_factory=list)


class StateTransition(BaseModel):
    date: str
    from_state: Optional[str] = None
    to_state: str
    reason: Optional[str] = None


class ClaimDetail(BaseModel):
    id: str
    subject: str
    predicate: str
    object: str
    epistemic_state: str
    state_history: list[StateTransition] = Field(default_factory=list)
    evidence_grade: float = 0.0
    testability_date: Optional[str] = None
    brandolini_score: Optional[float] = None
    hedging: Optional[str] = None
    context: Optional[str] = None
    metrics: Optional[dict] = None
    sample_size: Optional[int] = None
    source_sentence: Optional[str] = None
    created_at: Optional[str] = None
    domain: Optional[str] = None
    landmark_trial: Optional[str] = None
    landmark_year: Optional[int] = None
    acceptance_period: Optional[str] = None
    reversal_summary: Optional[str] = None
    evidence: list[EvidenceOut] = Field(default_factory=list)
    papers: list[PaperOut] = Field(default_factory=list)
    capabilities: list[CapabilityOut] = Field(default_factory=list)


class StatsResponse(BaseModel):
    counts: dict[str, int]
    state_distribution: dict[str, int]
    predicate_distribution: dict[str, int]


class BrandoliniEntry(BaseModel):
    id: str
    subject: str
    predicate: str
    object: str
    brandolini_score: float
    epistemic_state: str


class TimelineClaimEntry(BaseModel):
    id: str
    subject: str
    predicate: str
    object: str
    epistemic_state: str
    state_history: list[StateTransition] = Field(default_factory=list)
    testability_date: Optional[str] = None
    domain: Optional[str] = None
    landmark_trial: Optional[str] = None
    landmark_year: Optional[int] = None


class TimelineCapabilityEntry(BaseModel):
    id: str
    name: str
    cap_type: str
    available_date: str


class TimelineResponse(BaseModel):
    claims: list[TimelineClaimEntry]
    capabilities: list[TimelineCapabilityEntry]


class TransitionsPerYear(BaseModel):
    year: int
    count: int


class GapEntry(BaseModel):
    year: int
    claims_produced: int
    claims_validated: int


class SphereClaimEntry(BaseModel):
    id: str
    subject: str
    predicate: str
    object: str
    epistemic_state: str
    brandolini_score: Optional[float] = None
    testability_date: Optional[str] = None
    sector: str
    source_sentence: Optional[str] = None
    reversal_summary: Optional[str] = None
    landmark_trial: Optional[str] = None
    landmark_year: Optional[int] = None


class SectorYearAggregate(BaseModel):
    sector: str
    year: int
    claim_count: int
    avg_brandolini: Optional[float] = None
    state_counts: dict[str, int] = Field(default_factory=dict)


class SphereResponse(BaseModel):
    claims: list[SphereClaimEntry]
    sector_year_aggregates: list[SectorYearAggregate]
    sectors: list[str]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _classify_sector(subject: str, obj: str, domain: str | None = None) -> str:
    """Return the domain if set, otherwise fall back to 'general'."""
    if domain:
        return domain
    return "general"


def _parse_state_history(raw: str | list | None) -> list[StateTransition]:
    """Parse state_history stored as a string repr in Neo4j.

    Handles two formats:
    - list of dicts: [{'from_state': ..., 'to_state': ..., 'date': ..., 'trigger': ...}]
    - list of tuples: [(to_state, date, reason)]
    """
    if not raw:
        return []
    if isinstance(raw, list):
        items = raw
    elif isinstance(raw, str):
        try:
            items = ast.literal_eval(raw)
        except (ValueError, SyntaxError):
            return []
    else:
        return []

    transitions: list[StateTransition] = []
    for item in items:
        if isinstance(item, dict):
            transitions.append(StateTransition(
                from_state=item.get("from_state"),
                to_state=item.get("to_state", ""),
                date=item.get("date", ""),
                reason=item.get("trigger"),
            ))
        elif isinstance(item, (list, tuple)):
            if len(item) >= 3:
                transitions.append(StateTransition(
                    to_state=str(item[0]),
                    date=str(item[1]),
                    reason=item[2] if item[2] else None,
                ))
            elif len(item) == 2:
                transitions.append(StateTransition(
                    to_state=str(item[0]),
                    date=str(item[1]),
                ))
    return transitions


def _parse_metrics(raw: str | dict | None) -> dict | None:
    """Parse metrics stored as stringified dict in Neo4j."""
    if raw is None:
        return None
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            parsed = ast.literal_eval(raw)
            if isinstance(parsed, dict):
                return parsed
        except (ValueError, SyntaxError):
            pass
    return None


def _year_from_date_str(date_str: str | None) -> int | None:
    """Extract a 4-digit year from an ISO date string."""
    if not date_str:
        return None
    m = re.match(r"(\d{4})", date_str)
    return int(m.group(1)) if m else None


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/health")
async def health():
    """Health check."""
    return {"status": "ok", "service": "teg-api"}


@app.get("/api/claims", response_model=list[ClaimSummary])
async def list_claims(
    state: Optional[str] = Query(None, description="Filter by epistemic state"),
    predicate: Optional[str] = Query(None, description="Filter by predicate type"),
    min_brandolini: Optional[float] = Query(None, description="Minimum Brandolini risk score"),
):
    """List all claims with basic info, with optional filters."""
    where_clauses: list[str] = []
    params: dict = {}

    if state:
        where_clauses.append("c.epistemic_state = $state")
        params["state"] = state
    if predicate:
        where_clauses.append("c.predicate = $predicate")
        params["predicate"] = predicate
    if min_brandolini is not None:
        where_clauses.append("c.brandolini_score >= $min_brandolini")
        params["min_brandolini"] = min_brandolini

    where = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

    query = f"""
        MATCH (c:Claim)
        {where}
        RETURN c.id AS id, c.subject AS subject, c.predicate AS predicate,
               c.object AS object, c.epistemic_state AS epistemic_state,
               c.brandolini_score AS brandolini_score,
               c.testability_date AS testability_date
        ORDER BY c.brandolini_score DESC
    """

    with graph.driver.session() as s:
        result = s.run(query, **params)
        return [ClaimSummary(**dict(r)) for r in result]


@app.get("/api/claims/{claim_id}", response_model=ClaimDetail)
async def get_claim(claim_id: str):
    """Full claim detail with linked evidence, papers, and capabilities."""
    with graph.driver.session() as s:
        # Fetch claim
        claim_result = s.run("""
            MATCH (c:Claim {id: $id})
            RETURN c {.*} AS claim
        """, id=claim_id)
        record = claim_result.single()
        if not record:
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail=f"Claim {claim_id} not found")

        c = dict(record["claim"])

        # Fetch linked evidence
        ev_result = s.run("""
            MATCH (e:Evidence)-[:EVALUATES]->(c:Claim {id: $id})
            OPTIONAL MATCH (e)-[:FROM_PAPER]->(p:Paper)
            RETURN e {.*} AS evidence, p.id AS paper_id
        """, id=claim_id)
        evidence = []
        for er in ev_result:
            e = dict(er["evidence"])
            e["paper_id"] = er["paper_id"]
            evidence.append(EvidenceOut(**e))

        # Fetch linked papers (via ASSERTS)
        paper_result = s.run("""
            MATCH (p:Paper)-[:ASSERTS]->(c:Claim {id: $id})
            RETURN p {.*} AS paper
        """, id=claim_id)
        papers = [PaperOut(**dict(pr["paper"])) for pr in paper_result]

        # Fetch linked capabilities (via ENABLES_TESTING)
        cap_result = s.run("""
            MATCH (cap:Capability)-[:ENABLES_TESTING]->(c:Claim {id: $id})
            OPTIONAL MATCH (cap)-[:ENABLES_TESTING]->(other:Claim)
            WITH cap, count(other) AS claim_count
            RETURN cap {.*} AS capability, claim_count
        """, id=claim_id)
        capabilities = []
        for cr in cap_result:
            cap = dict(cr["capability"])
            cap["claim_count"] = cr["claim_count"]
            capabilities.append(CapabilityOut(**cap))

        # Fetch TRANSITION edges for state history
        trans_result = s.run("""
            MATCH (c:Claim {id: $id})-[t:TRANSITION]->(c)
            RETURN t.from_state AS from_state, t.to_state AS to_state,
                   t.date AS date, t.trigger AS trigger
            ORDER BY t.seq
        """, id=claim_id)
        state_history = [
            StateTransition(
                from_state=tr["from_state"],
                to_state=tr["to_state"],
                date=tr["date"],
                reason=tr["trigger"],
            )
            for tr in trans_result
        ]

        return ClaimDetail(
            id=c.get("id", claim_id),
            subject=c.get("subject", ""),
            predicate=c.get("predicate", ""),
            object=c.get("object", ""),
            epistemic_state=c.get("epistemic_state", ""),
            state_history=state_history,
            evidence_grade=c.get("evidence_grade", 0.0),
            testability_date=c.get("testability_date"),
            brandolini_score=c.get("brandolini_score"),
            hedging=c.get("hedging"),
            context=c.get("context"),
            metrics=_parse_metrics(c.get("metrics")),
            sample_size=c.get("sample_size"),
            source_sentence=c.get("source_sentence"),
            created_at=c.get("created_at"),
            domain=c.get("domain"),
            landmark_trial=c.get("landmark_trial"),
            landmark_year=c.get("landmark_year"),
            acceptance_period=c.get("acceptance_period"),
            reversal_summary=c.get("reversal_summary"),
            evidence=evidence,
            papers=papers,
            capabilities=capabilities,
        )


@app.get("/api/stats", response_model=StatsResponse)
async def stats():
    """Graph statistics: counts, state distribution, predicate distribution."""
    with graph.driver.session() as s:
        counts = graph.get_stats()
        state_dist = graph.get_claims_by_state()

        pred_result = s.run("""
            MATCH (c:Claim)
            RETURN c.predicate AS predicate, count(*) AS count
            ORDER BY count DESC
        """)
        pred_dist = {r["predicate"]: r["count"] for r in pred_result}

    return StatsResponse(
        counts=counts,
        state_distribution=state_dist,
        predicate_distribution=pred_dist,
    )


@app.get("/api/brandolini", response_model=list[BrandoliniEntry])
async def brandolini_ranking(
    limit: int = Query(20, ge=1, le=200),
    min_score: float = Query(0.0, ge=0.0),
):
    """Brandolini risk ranking of claims."""
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (c:Claim)
            WHERE c.brandolini_score IS NOT NULL AND c.brandolini_score >= $min_score
            RETURN c.id AS id, c.subject AS subject, c.predicate AS predicate,
                   c.object AS object, c.brandolini_score AS brandolini_score,
                   c.epistemic_state AS epistemic_state
            ORDER BY c.brandolini_score DESC
            LIMIT $limit
        """, min_score=min_score, limit=limit)
        return [BrandoliniEntry(**dict(r)) for r in result]


@app.get("/api/timeline", response_model=TimelineResponse)
async def timeline():
    """Timeline data for D3 visualization: claims with state_history + capabilities."""
    with graph.driver.session() as s:
        # Get claims with their TRANSITION edges
        claim_result = s.run("""
            MATCH (c:Claim)
            OPTIONAL MATCH (c)-[t:TRANSITION]->(c)
            WITH c, t
            ORDER BY c.id, t.seq
            WITH c,
                 collect(CASE WHEN t IS NOT NULL THEN {
                     from_state: t.from_state,
                     to_state: t.to_state,
                     date: t.date,
                     trigger: t.trigger
                 } END) AS transitions
            RETURN c.id AS id, c.subject AS subject, c.predicate AS predicate,
                   c.object AS object, c.epistemic_state AS epistemic_state,
                   c.testability_date AS testability_date,
                   c.domain AS domain, c.landmark_trial AS landmark_trial,
                   c.landmark_year AS landmark_year,
                   transitions
        """)
        claims = []
        for r in claim_result:
            history = [
                StateTransition(
                    from_state=t["from_state"],
                    to_state=t["to_state"],
                    date=t["date"],
                    reason=t.get("trigger"),
                )
                for t in r["transitions"] if t is not None
            ]
            claims.append(TimelineClaimEntry(
                id=r["id"],
                subject=r["subject"],
                predicate=r["predicate"],
                object=r["object"],
                epistemic_state=r["epistemic_state"],
                state_history=history,
                testability_date=r["testability_date"],
                domain=r.get("domain"),
                landmark_trial=r.get("landmark_trial"),
                landmark_year=r.get("landmark_year"),
            ))

        cap_result = s.run("""
            MATCH (cap:Capability)
            RETURN cap.id AS id, cap.name AS name, cap.cap_type AS cap_type,
                   cap.available_date AS available_date
            ORDER BY cap.available_date
        """)
        capabilities = [TimelineCapabilityEntry(**dict(r)) for r in cap_result]

    return TimelineResponse(claims=claims, capabilities=capabilities)


@app.get("/api/capabilities", response_model=list[CapabilityOut])
async def list_capabilities():
    """List capabilities sorted by date, with count of claims they enable."""
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (cap:Capability)
            OPTIONAL MATCH (cap)-[:ENABLES_TESTING]->(c:Claim)
            WITH cap, count(c) AS claim_count
            RETURN cap {.*} AS capability, claim_count
            ORDER BY cap.available_date
        """)
        caps = []
        for r in result:
            cap = dict(r["capability"])
            cap["claim_count"] = r["claim_count"]
            caps.append(CapabilityOut(**cap))
        return caps


@app.get("/api/capabilities/{cap_id}", response_model=CapabilityDetail)
async def get_capability(cap_id: str):
    """Get capability detail with claims it unlocked (via TRANSITION edges)."""
    with graph.driver.session() as s:
        # Get the capability node
        cap_result = s.run(
            "MATCH (cap:Capability {id: $id}) RETURN cap {.*} AS cap",
            id=cap_id,
        )
        cap_record = cap_result.single()
        if not cap_record:
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="Capability not found")
        cap = dict(cap_record["cap"])

        # Find claims linked via TRANSITION edges where trigger = cap_id
        claims_result = s.run("""
            MATCH (c:Claim)-[t:TRANSITION]->(c)
            WHERE t.trigger = $cap_id
            RETURN c.id AS id, c.subject AS subject, c.predicate AS predicate,
                   c.object AS object, c.epistemic_state AS epistemic_state,
                   c.brandolini_score AS brandolini_score,
                   c.testability_date AS testability_date
            ORDER BY c.subject
        """, cap_id=cap_id)
        claims = [ClaimSummary(**dict(r)) for r in claims_result]

    return CapabilityDetail(
        id=cap["id"],
        name=cap["name"],
        cap_type=cap.get("cap_type", ""),
        description=cap.get("description", ""),
        available_date=cap.get("available_date", ""),
        source_url=cap.get("source_url"),
        event_number=cap.get("event_number"),
        claims_unlocked=claims,
    )


@app.get("/api/analysis/transitions", response_model=list[TransitionsPerYear])
async def transitions_per_year():
    """Year-by-year counts of state transitions from TRANSITION edges."""
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (c:Claim)-[t:TRANSITION]->(c)
            WHERE t.date IS NOT NULL
            WITH toInteger(substring(t.date, 0, 4)) AS year
            RETURN year, count(*) AS count
            ORDER BY year
        """)
        return [TransitionsPerYear(year=r["year"], count=r["count"]) for r in result]


@app.get("/api/analysis/gap", response_model=list[GapEntry])
async def gap_analysis():
    """
    Brandolini gap analysis: production rate vs validation rate by year.

    Uses TRANSITION edges:
    - claims_produced = claims becoming testable (to_state='testable') per year
    - claims_validated = claims reaching terminal state (confirmed/qualified/refuted) per year
    """
    with graph.driver.session() as s:
        prod_result = s.run("""
            MATCH (c:Claim)-[t:TRANSITION]->(c)
            WHERE t.to_state = 'testable' AND t.date IS NOT NULL
            WITH toInteger(substring(t.date, 0, 4)) AS year
            RETURN year, count(*) AS production
            ORDER BY year
        """)
        production = {r["year"]: r["production"] for r in prod_result}

        val_result = s.run("""
            MATCH (c:Claim)-[t:TRANSITION]->(c)
            WHERE t.to_state IN ['confirmed', 'refuted', 'qualified']
              AND t.date IS NOT NULL
            WITH toInteger(substring(t.date, 0, 4)) AS year
            RETURN year, count(*) AS validation
            ORDER BY year
        """)
        validation = {r["year"]: r["validation"] for r in val_result}

    all_years = sorted(set(list(production.keys()) + list(validation.keys())))
    return [
        GapEntry(
            year=y,
            claims_produced=production.get(y, 0),
            claims_validated=validation.get(y, 0),
        )
        for y in all_years
    ]


@app.get("/api/sphere", response_model=SphereResponse)
async def sphere_data():
    """
    Sphere visualization data: claims grouped by subdomain sector, with
    aggregate scores per sector per year for sphere deformation rendering.
    """
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (c:Claim)
            RETURN c.id AS id, c.subject AS subject, c.predicate AS predicate,
                   c.object AS object, c.epistemic_state AS epistemic_state,
                   c.brandolini_score AS brandolini_score,
                   c.testability_date AS testability_date,
                   c.state_history AS state_history,
                   c.domain AS domain,
                   c.landmark_year AS landmark_year,
                   c.source_sentence AS source_sentence,
                   c.reversal_summary AS reversal_summary,
                   c.landmark_trial AS landmark_trial
        """)

        claims: list[SphereClaimEntry] = []
        # sector -> year -> list of claim info
        sector_year_data: dict[str, dict[int, list[dict]]] = defaultdict(lambda: defaultdict(list))
        all_sectors: set[str] = set()

        for r in result:
            sector = _classify_sector(r["subject"], r["object"], r.get("domain"))
            all_sectors.add(sector)

            claims.append(SphereClaimEntry(
                id=r["id"],
                subject=r["subject"],
                predicate=r["predicate"],
                object=r["object"],
                epistemic_state=r["epistemic_state"],
                brandolini_score=r["brandolini_score"],
                testability_date=r["testability_date"],
                sector=sector,
                source_sentence=r.get("source_sentence"),
                reversal_summary=r.get("reversal_summary"),
                landmark_trial=r.get("landmark_trial"),
                landmark_year=r.get("landmark_year"),
            ))

            # Use landmark_year for aggregation (when the claim was actually
            # tested), falling back to testability_date year.  This spreads
            # claims across the full 1962-2020 range instead of clustering
            # them all at the capability-emergence date.
            year = r.get("landmark_year")
            if not year:
                year = _year_from_date_str(r["testability_date"])
            if not year:
                transitions = _parse_state_history(r["state_history"])
                if transitions:
                    year = _year_from_date_str(transitions[0].date)
            if year:
                sector_year_data[sector][year].append({
                    "brandolini_score": r["brandolini_score"],
                    "epistemic_state": r["epistemic_state"],
                })

        # Build aggregates
        aggregates: list[SectorYearAggregate] = []
        for sector in sorted(all_sectors):
            for year in sorted(sector_year_data[sector].keys()):
                items = sector_year_data[sector][year]
                scores = [i["brandolini_score"] for i in items if i["brandolini_score"] is not None]
                state_counts = Counter(i["epistemic_state"] for i in items)
                aggregates.append(SectorYearAggregate(
                    sector=sector,
                    year=year,
                    claim_count=len(items),
                    avg_brandolini=round(sum(scores) / len(scores), 4) if scores else None,
                    state_counts=dict(state_counts),
                ))

    return SphereResponse(
        claims=claims,
        sector_year_aggregates=aggregates,
        sectors=sorted(all_sectors),
    )


# ---------------------------------------------------------------------------
# Phase 3: Scoring & Analysis Endpoints
# ---------------------------------------------------------------------------


class LifecycleEntry(BaseModel):
    claim_id: str
    subject: str
    predicate: str
    object: str
    current_state: str
    transitions: list[dict] = Field(default_factory=list)
    testability_date: Optional[str] = None
    vacuous_date: Optional[str] = None


class SectorAnalysisEntry(BaseModel):
    sector: str
    claim_count: int
    avg_brandolini: Optional[float] = None
    max_brandolini: Optional[float] = None
    pct_validated: float
    state_distribution: dict[str, int] = Field(default_factory=dict)


class CapabilityImpactEntry(BaseModel):
    cap_id: str
    name: str
    available_date: str
    cap_type: str
    claims_unlocked: int
    tested_within_1y: int = 0
    tested_within_2y: int = 0
    tested_within_5y: int = 0


@app.get("/api/lifecycles", response_model=list[LifecycleEntry])
async def list_lifecycles(min_transitions: int = Query(3, ge=1)):
    """Claims with full lifecycle data (at least N transitions)."""
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (c:Claim)-[t:TRANSITION]->(c)
            WITH c, collect({seq: t.seq, from_state: t.from_state,
                            to_state: t.to_state, date: t.date,
                            trigger: t.trigger}) AS transitions
            WHERE size(transitions) >= $min
            RETURN c.id AS claim_id, c.subject AS subject,
                   c.predicate AS predicate, c.object AS object,
                   c.epistemic_state AS current_state,
                   c.testability_date AS testability_date,
                   c.vacuous_date AS vacuous_date,
                   transitions
            ORDER BY size(transitions) DESC
        """, min=min_transitions)
        entries = []
        for r in result:
            trans = sorted(r["transitions"], key=lambda x: x["seq"])
            entries.append(LifecycleEntry(
                claim_id=r["claim_id"],
                subject=r["subject"],
                predicate=r["predicate"],
                object=r["object"],
                current_state=r["current_state"],
                transitions=[dict(t) for t in trans],
                testability_date=r["testability_date"],
                vacuous_date=r["vacuous_date"],
            ))
        return entries


@app.get("/api/analysis/sectors", response_model=list[SectorAnalysisEntry])
async def sector_analysis():
    """Per-sector (subdomain) analysis with Brandolini stats."""
    from .scoring import subdomain_sector_analysis
    sectors = subdomain_sector_analysis(graph)
    return [SectorAnalysisEntry(**s) for s in sectors]


@app.get("/api/analysis/capability-impact", response_model=list[CapabilityImpactEntry])
async def capability_impact():
    """Capabilities ranked by claims unlocked, with testing velocity."""
    from .scoring import capability_unlock_analysis
    caps = capability_unlock_analysis(graph)
    return [CapabilityImpactEntry(**c) for c in caps]


@app.get("/api/analysis/lifecycle-completeness")
async def lifecycle_completeness_endpoint():
    """Lifecycle completeness statistics."""
    from .scoring import lifecycle_completeness_report
    return lifecycle_completeness_report(graph)


# ---------------------------------------------------------------------------
# Entrypoint
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import uvicorn

    uvicorn.run("src.api:app", host="0.0.0.0", port=8000, reload=True)
