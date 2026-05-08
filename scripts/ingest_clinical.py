#!/usr/bin/env python3
"""Full clinical data ingestion: clear graph, load papers, claims, evidence, capabilities."""
import json
import sys
sys.path.insert(0, "/Users/henry/workspace/temporal-epistemic-graph")

from src.graph import TEGraph
from src.models import (
    Claim, Paper, Evidence, Capability,
    EpistemicState, Predicate, Hedging, StudyContext, Metrics,
    EvidenceDirection, EvidenceType, EVIDENCE_STRENGTH,
)
from src.enrich import compute_brandolini_score, determine_evidence_type, evidence_strength_from_type

DATA_DIR = "/Users/henry/workspace/temporal-epistemic-graph/data"


def load_papers(graph: TEGraph) -> dict[str, Paper]:
    with open(f"{DATA_DIR}/clinical_papers.json") as f:
        raw = json.load(f)
    papers = {}
    for item in raw:
        paper = Paper(**item)
        graph.upsert_paper(paper)
        papers[paper.id] = paper
    return papers


def load_claims_and_evidence(graph: TEGraph, papers: dict[str, Paper]):
    with open(f"{DATA_DIR}/clinical_claims.json") as f:
        raw_claims = json.load(f)

    max_citations = max((p.citation_count for p in papers.values()), default=1)
    all_claims = []
    all_evidence = []

    for item in raw_claims:
        # Parse metrics
        metrics = None
        raw_metrics = item.get("metrics")
        if raw_metrics and isinstance(raw_metrics, dict):
            filtered = {k: v for k, v in raw_metrics.items()
                       if v is not None and k in Metrics.model_fields}
            if filtered:
                metrics = Metrics(**filtered)

        claim = Claim(
            id=item["id"],
            subject=item["subject"],
            predicate=Predicate(item["predicate"]),
            object=item["object"],
            epistemic_state=EpistemicState(item.get("epistemic_state", "tested")),
            evidence_grade=item.get("evidence_grade", 0.35),
            testability_date=item.get("testability_date"),
            hedging=Hedging(item.get("hedging", "definitive")),
            context=StudyContext(item.get("context", "rct")),
            metrics=metrics,
            sample_size=item.get("sample_size"),
            source_sentence=item.get("source_sentence"),
            source_paper_ids=item.get("source_paper_ids", []),
            domain=item.get("domain"),
            acceptance_period=item.get("acceptance_period"),
            landmark_trial=item.get("landmark_trial"),
            landmark_year=item.get("landmark_year"),
            reversal_summary=item.get("reversal_summary"),
        )

        # Compute Brandolini score
        claim_citations = 0
        for pid in claim.source_paper_ids:
            if pid in papers:
                claim_citations = max(claim_citations, papers[pid].citation_count)

        claim.brandolini_score = compute_brandolini_score(
            citation_count=claim_citations,
            max_citations=max_citations,
            evidence_strength=claim.evidence_grade,
            testability_date=claim.testability_date,
            acceptance_period=claim.acceptance_period,
            landmark_year=claim.landmark_year,
        )

        claim.state_history = [(claim.epistemic_state.value, "2026-05-08", None)]

        graph.upsert_claim(claim)
        all_claims.append(claim)

        # Create evidence records from source papers
        # For refuted claims, the landmark trial provides REFUTES evidence
        # For confirmed claims, it provides SUPPORTS evidence
        # For qualified claims, it provides QUALIFIES evidence
        direction_map = {
            "refuted": EvidenceDirection.REFUTES,
            "confirmed": EvidenceDirection.SUPPORTS,
            "qualified": EvidenceDirection.QUALIFIES,
            "tested": EvidenceDirection.SUPPORTS,
        }
        direction = direction_map.get(
            claim.epistemic_state.value, EvidenceDirection.SUPPORTS
        )

        for pid in claim.source_paper_ids:
            if pid in papers:
                paper = papers[pid]
                evidence = Evidence(
                    id=f"ev-{claim.id}-{pid[:12]}",
                    paper_id=pid,
                    claim_id=claim.id,
                    direction=direction,
                    evidence_type=EvidenceType.RCT,
                    strength=EVIDENCE_STRENGTH[EvidenceType.RCT],
                    sample_size=claim.sample_size,
                    published_date=f"{paper.year}-01-01" if paper.year else None,
                    notes=claim.reversal_summary,
                )
                graph.upsert_evidence(evidence)
                all_evidence.append(evidence)

        # Link capability dependencies
        for cap_id in item.get("capability_deps", []):
            graph.link_capability_to_claim(cap_id, claim.id)

    return all_claims, all_evidence


def main():
    graph = TEGraph("bolt://localhost:7687", "neo4j", "***REMOVED***")

    print("=== Clearing old graph data ===")
    graph.clear_all()
    print("  Cleared.")

    print("\n=== Setting up schema ===")
    graph.setup_schema()
    print("  Schema ready.")

    print("\n=== Loading papers ===")
    papers = load_papers(graph)
    print(f"  Loaded {len(papers)} papers")

    print("\n=== Loading claims and evidence ===")
    claims, evidence = load_claims_and_evidence(graph, papers)
    print(f"  Loaded {len(claims)} claims")
    print(f"  Created {len(evidence)} evidence records")

    print("\n=== Loading capabilities ===")
    # Import from the clinical capabilities script
    from scripts.ingest_clinical_capabilities import CAPABILITIES
    for cap in CAPABILITIES:
        graph.upsert_capability(cap)
    print(f"  Loaded {len(CAPABILITIES)} capabilities")

    print("\n=== Graph stats ===")
    stats = graph.get_stats()
    for k, v in stats.items():
        print(f"  {k}: {v}")

    print("\n=== Claims by epistemic state ===")
    by_state = graph.get_claims_by_state()
    for state, count in by_state.items():
        print(f"  {state}: {count}")

    print("\n=== Brandolini risk ranking (top 10) ===")
    ranking = graph.get_brandolini_ranking(10)
    for i, r in enumerate(ranking):
        print(f"  {i+1}. [{r['state']}] {r['subject']} {r['predicate']} {r['object']} "
              f"(score: {r['score']:.4f})")

    graph.close()
    print("\nDone.")


if __name__ == "__main__":
    main()
