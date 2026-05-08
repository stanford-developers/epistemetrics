#!/usr/bin/env python3
"""Main ingestion pipeline: load papers, claims, evidence, and links into Neo4j."""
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


def load_papers(graph: TEGraph, papers_file: str) -> dict[str, Paper]:
    """Load seed papers into Neo4j and return lookup dict."""
    with open(papers_file) as f:
        raw = json.load(f)

    papers = {}
    for item in raw:
        paper = Paper(**item)
        graph.upsert_paper(paper)
        papers[paper.id] = paper

    return papers


def load_claims_and_evidence(
    graph: TEGraph,
    claims_file: str,
    papers: dict[str, Paper],
) -> tuple[list[Claim], list[Evidence]]:
    """Load claims and create evidence records linking claims to papers."""
    with open(claims_file) as f:
        raw_claims = json.load(f)

    all_claims = []
    all_evidence = []

    # Find max citations for Brandolini normalization
    max_citations = max((p.citation_count for p in papers.values()), default=1)

    for item in raw_claims:
        # Parse metrics
        metrics = None
        raw_metrics = item.get("metrics")
        if raw_metrics and isinstance(raw_metrics, dict):
            # Filter out None values
            filtered = {k: v for k, v in raw_metrics.items()
                       if v is not None and k in Metrics.model_fields}
            if filtered:
                metrics = Metrics(**filtered)

        # Create claim
        claim = Claim(
            id=item["id"],
            subject=item["subject"],
            predicate=Predicate(item["predicate"]),
            object=item["object"],
            epistemic_state=EpistemicState(item.get("epistemic_state", "tested")),
            evidence_grade=item.get("evidence_grade", 0.35),
            testability_date=item.get("testability_date"),
            hedging=Hedging(item.get("hedging", "definitive")),
            context=StudyContext(item.get("context", "retrospective")),
            metrics=metrics,
            sample_size=item.get("sample_size"),
            source_sentence=item.get("source_sentence"),
            source_paper_ids=item.get("source_paper_ids", []),
        )

        # Compute Brandolini score
        # Get max citation count among source papers
        claim_citations = 0
        for pid in claim.source_paper_ids:
            if pid in papers:
                claim_citations = max(claim_citations, papers[pid].citation_count)

        claim.brandolini_score = compute_brandolini_score(
            citation_count=claim_citations,
            max_citations=max_citations,
            evidence_strength=claim.evidence_grade,
            testability_date=claim.testability_date,
        )

        # Add state history entry
        claim.state_history = [(claim.epistemic_state.value, "2026-05-08", None)]

        graph.upsert_claim(claim)
        all_claims.append(claim)

        # Create evidence records from source papers
        for pid in claim.source_paper_ids:
            if pid in papers:
                paper = papers[pid]
                etype = determine_evidence_type(claim.context.value)
                evidence = Evidence(
                    id=f"ev-{claim.id}-{pid[:8]}",
                    paper_id=pid,
                    claim_id=claim.id,
                    direction=EvidenceDirection.SUPPORTS,
                    evidence_type=etype,
                    strength=evidence_strength_from_type(etype),
                    sample_size=claim.sample_size,
                    published_date=f"{paper.year}-01-01" if paper.year else None,
                )
                graph.upsert_evidence(evidence)
                all_evidence.append(evidence)

        # Link capability dependencies
        for cap_id in item.get("capability_deps", []):
            graph.link_capability_to_claim(cap_id, claim.id)

    return all_claims, all_evidence


def main():
    graph = TEGraph("bolt://localhost:7687", "neo4j", "***REMOVED***")

    print("=== Loading papers ===")
    papers = load_papers(graph, "/Users/henry/workspace/temporal-epistemic-graph/data/seed_papers.json")
    print(f"Loaded {len(papers)} papers")

    print("\n=== Loading claims and evidence ===")
    claims, evidence = load_claims_and_evidence(
        graph,
        "/Users/henry/workspace/temporal-epistemic-graph/data/claims.json",
        papers,
    )
    print(f"Loaded {len(claims)} claims")
    print(f"Created {len(evidence)} evidence records")

    print("\n=== Graph stats ===")
    stats = graph.get_stats()
    print(f"  Papers: {stats.get('papers', 0)}")
    print(f"  Claims: {stats.get('claims', 0)}")
    print(f"  Evidence: {stats.get('evidence', 0)}")
    print(f"  Capabilities: {stats.get('capabilities', 0)}")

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
