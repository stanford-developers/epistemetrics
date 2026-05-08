#!/usr/bin/env python3
"""Phase 3: Feasibility Transition Detection + Brandolini Scoring pipeline.

Runs all Phase 3 computations:
1. Refresh citation counts from Semantic Scholar
2. Recompute Brandolini scores
3. Detect zombie claims
4. Run domain-level temporal analysis
5. Run sensitivity analysis
6. Generate validation report
"""
import json
import sys
import os
from datetime import datetime

sys.path.insert(0, "/Users/henry/workspace/temporal-epistemic-graph")

from src.graph import TEGraph
from src.scoring import (
    fetch_citation_counts,
    update_paper_citations,
    recompute_all_brandolini,
    detect_zombie_claims,
    feasibility_jump_rate,
    brandolini_gap_by_subdomain,
    subdomain_sector_analysis,
    capability_unlock_analysis,
    lifecycle_completeness_report,
    sensitivity_analysis,
)
from src.transitions import compute_all_transitions, store_transitions_to_neo4j
from src.models import Capability, CapabilityType

DATA_DIR = "/Users/henry/workspace/temporal-epistemic-graph/data"
REPORT_DIR = "/Users/henry/workspace/temporal-epistemic-graph/data/phase3"


def main():
    os.makedirs(REPORT_DIR, exist_ok=True)
    graph = TEGraph("bolt://localhost:7687", "neo4j", "***REMOVED***")

    print("=" * 70)
    print("PHASE 3: FEASIBILITY TRANSITION DETECTION + BRANDOLINI SCORING")
    print(f"Run time: {datetime.now().isoformat()}")
    print("=" * 70)

    # ── Step 0: Ensure transitions are computed ──────────────────────────
    print("\n── Step 0: Computing state transitions ──")
    with open(f"{DATA_DIR}/claims.json") as f:
        claims_data = json.load(f)
    print(f"  Loaded {len(claims_data)} claims from JSON")

    raw_caps = graph.get_all_capabilities()
    caps_lookup = {}
    for cd in raw_caps:
        caps_lookup[cd["id"]] = Capability(
            id=cd["id"], name=cd["name"],
            cap_type=CapabilityType(cd["cap_type"]),
            description=cd["description"],
            available_date=cd["available_date"],
            source_url=cd.get("source_url"),
            event_number=cd.get("event_number"),
        )
    print(f"  Loaded {len(caps_lookup)} capabilities from Neo4j")

    evidence_by_claim = graph.get_evidence_for_claims()
    transitions = compute_all_transitions(claims_data, caps_lookup, evidence_by_claim)
    store_transitions_to_neo4j(graph, transitions)
    total_trans = sum(len(t["state_history"]) for t in transitions)
    print(f"  Stored {total_trans} transitions across {len(transitions)} claims")

    # ── Step 1: Refresh citation counts ──────────────────────────────────
    print("\n── Step 1: Refreshing citation counts from Semantic Scholar ──")
    with graph.driver.session() as s:
        result = s.run("MATCH (p:Paper) RETURN p.id AS id")
        paper_ids = [r["id"] for r in result]
    print(f"  Fetching citations for {len(paper_ids)} papers...")

    new_counts = fetch_citation_counts(paper_ids)
    print(f"  Retrieved counts for {len(new_counts)} papers")

    # Show changes
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (p:Paper)
            RETURN p.id AS id, p.citation_count AS old_count, p.title AS title
        """)
        old_counts = {r["id"]: (r["old_count"], r["title"]) for r in result}

    changed = 0
    for pid, new_count in new_counts.items():
        old_count, title = old_counts.get(pid, (0, ""))
        if old_count != new_count:
            delta = new_count - (old_count or 0)
            if abs(delta) > 10:
                print(f"    {title[:50]:50s} {old_count:>6} -> {new_count:>6} ({delta:+d})")
            changed += 1

    update_paper_citations(graph, new_counts)
    print(f"  Updated {changed} papers with new citation counts")

    # ── Step 2: Recompute Brandolini scores ──────────────────────────────
    print("\n── Step 2: Recomputing Brandolini scores ──")
    updates = recompute_all_brandolini(graph)

    scored = [u for u in updates if u["new_score"] is not None]
    print(f"  Scored {len(scored)} / {len(updates)} claims")

    # Show top 15
    scored.sort(key=lambda x: x["new_score"] or 0, reverse=True)
    print(f"\n  Top 15 Brandolini risk scores:")
    print(f"  {'Rank':>4} {'ID':<12} {'Score':>8} {'Delta':>8} {'Citations':>10} {'Evidence':>10} {'Testable'}")
    for i, u in enumerate(scored[:15]):
        print(f"  {i+1:>4} {u['claim_id']:<12} {u['new_score']:>8.4f} "
              f"{u['delta']:>+8.4f} {u['citation_count']:>10} "
              f"{u['evidence_strength']:>10.2f} {u['testability_date'] or 'N/A'}")

    # Save scoring results
    with open(f"{REPORT_DIR}/brandolini_scores.json", "w") as f:
        json.dump(scored, f, indent=2)

    # ── Step 3: Zombie claim detection ───────────────────────────────────
    print("\n── Step 3: Zombie claim detection ──")
    with open(f"{DATA_DIR}/retraction_dois.json") as f:
        retraction_dois = set(d.lower() for d in json.load(f))
    print(f"  Loaded {len(retraction_dois)} retraction DOIs")

    zombies = detect_zombie_claims(graph, retraction_dois)
    print(f"  Found {len(zombies)} zombie claims")
    if zombies:
        for z in zombies:
            print(f"    {z['claim_id']}: {z['subject']} {z['predicate']} {z['object'][:40]}")
            print(f"      Retracted DOI: {z['retracted_paper_doi']}")
            print(f"      Citations: {z['citation_count']}, Contamination: {z['contamination_score']:.3f}")
    else:
        print("  (no zombie claims detected in current dataset)")

    with open(f"{REPORT_DIR}/zombie_claims.json", "w") as f:
        json.dump(zombies, f, indent=2)

    # ── Step 4: Domain-level temporal analysis ───────────────────────────
    print("\n── Step 4: Domain-level temporal analysis ──")

    # 4a. Feasibility jump rate
    print("\n  4a. Feasibility jump rate:")
    fjr = feasibility_jump_rate(graph)
    print(f"  {'Year':>6} {'->Testable':>12} {'->Tested':>12} {'->Terminal':>12} {'Total':>8}")
    for year, data in fjr.items():
        if data["total_transitions"] > 0:
            print(f"  {year:>6} {data['to_testable']:>12} {data['to_tested']:>12} "
                  f"{data['to_terminal']:>12} {data['total_transitions']:>8}")

    # 4b. Brandolini gap by subdomain
    print("\n  4b. Brandolini gap by subdomain:")
    bgap = brandolini_gap_by_subdomain(graph)
    print(f"  {'Subdomain':<28} {'Produced':>10} {'Validated':>10} {'Gap':>10} {'Unvalidated':>12}")
    for item in bgap:
        print(f"  {item['subdomain']:<28} {item['production']:>10} {item['validation']:>10} "
              f"{str(item['gap_ratio']):>10} {item['unvalidated']:>12}")

    # 4c. Sector analysis
    print("\n  4c. Sector analysis:")
    sectors = subdomain_sector_analysis(graph)
    print(f"  {'Sector':<16} {'Claims':>7} {'Avg BR':>8} {'Max BR':>8} {'%Valid':>8}")
    for sec in sectors:
        avg = f"{sec['avg_brandolini']:.4f}" if sec['avg_brandolini'] else "N/A"
        mx = f"{sec['max_brandolini']:.4f}" if sec['max_brandolini'] else "N/A"
        print(f"  {sec['sector']:<16} {sec['claim_count']:>7} {avg:>8} {mx:>8} {sec['pct_validated']:>7.1f}%")

    # 4d. Capability unlock analysis
    print("\n  4d. Capability unlock analysis:")
    cap_unlocks = capability_unlock_analysis(graph)
    print(f"  {'Rank':>4} {'Claims':>7} {'<1y':>5} {'<2y':>5} {'<5y':>5} {'Date':<12} {'Capability'}")
    for i, cap in enumerate(cap_unlocks[:10]):
        print(f"  {i+1:>4} {cap['claims_unlocked']:>7} {cap['tested_within_1y']:>5} "
              f"{cap['tested_within_2y']:>5} {cap['tested_within_5y']:>5} "
              f"{cap['available_date']:<12} {cap['name']}")

    # 4e. Lifecycle completeness
    print("\n  4e. Lifecycle completeness:")
    lc = lifecycle_completeness_report(graph)
    print(f"    Total claims:      {lc['total_claims']}")
    print(f"    Reached testable:  {lc['reached_testable']} ({lc['pct_testable']}%)")
    print(f"    Reached tested:    {lc['reached_tested']} ({lc['pct_tested']}%)")
    print(f"    Reached terminal:  {lc['reached_terminal']} ({lc['pct_terminal']}%)")
    print(f"    Full lifecycle:    {lc['full_lifecycle']} ({lc['pct_full_lifecycle']}%)")

    # Save analysis
    analysis = {
        "feasibility_jump_rate": fjr,
        "brandolini_gap_by_subdomain": bgap,
        "sector_analysis": sectors,
        "capability_unlock_analysis": cap_unlocks,
        "lifecycle_completeness": lc,
    }
    with open(f"{REPORT_DIR}/domain_analysis.json", "w") as f:
        json.dump(analysis, f, indent=2, default=str)

    # ── Step 5: Sensitivity analysis ─────────────────────────────────────
    print("\n── Step 5: Sensitivity analysis ──")
    sa = sensitivity_analysis(graph)
    print(f"  Baseline tau: {sa['baseline_tau']}")
    print(f"  Variants tested: {sa['tau_variants_tested']}")
    print(f"  Baseline top-10: {sa['baseline_top10']}")
    for variant, overlap in sa["pairwise_overlaps"].items():
        print(f"    {variant}: {overlap['top10_overlap']}/10 overlap ({overlap['overlap_pct']}%)")
    print(f"  Ranking stable: {sa['stable']}")

    with open(f"{REPORT_DIR}/sensitivity_analysis.json", "w") as f:
        json.dump(sa, f, indent=2)

    # ── Step 6: Validation ───────────────────────────────────────────────
    print("\n── Step 6: Validation checks ──")
    validation = run_validation(graph, scored, lc, sa)
    with open(f"{REPORT_DIR}/validation_report.json", "w") as f:
        json.dump(validation, f, indent=2)

    for check in validation["checks"]:
        status = "PASS" if check["passed"] else "FAIL"
        print(f"  [{status}] {check['name']}: {check['detail']}")

    passed = sum(1 for c in validation["checks"] if c["passed"])
    total_checks = len(validation["checks"])
    print(f"\n  Result: {passed}/{total_checks} checks passed")

    # ── Summary ──────────────────────────────────────────────────────────
    print("\n" + "=" * 70)
    print("PHASE 3 COMPLETE")
    print(f"  Claims scored: {len(scored)}")
    print(f"  Zombie claims: {len(zombies)}")
    print(f"  Full lifecycles: {lc['full_lifecycle']}")
    print(f"  Ranking stable: {sa['stable']}")
    print(f"  Validation: {passed}/{total_checks}")
    print(f"  Output: {REPORT_DIR}/")
    print("=" * 70)

    graph.close()


def run_validation(graph, scored, lifecycle_completeness, sensitivity) -> dict:
    """Run validation checks against Phase 3 criteria."""
    checks = []

    # 1. All 50+ claims have Brandolini scores
    scored_count = len([s for s in scored if s["new_score"] is not None])
    checks.append({
        "name": "All claims scored",
        "target": "50+ claims with Brandolini scores",
        "actual": scored_count,
        "passed": scored_count >= 50,
        "detail": f"{scored_count} claims have Brandolini scores",
    })

    # 2. 5+ claims have complete lifecycle
    full_lc = lifecycle_completeness["full_lifecycle"]
    checks.append({
        "name": "Full lifecycle claims",
        "target": "5+ claims with vacuous -> testable -> tested -> terminal",
        "actual": full_lc,
        "passed": full_lc >= 5,
        "detail": f"{full_lc} claims have full lifecycle",
    })

    # 3. Face validity: known problematic claims in top 10
    top10_ids = [s["claim_id"] for s in scored[:10]]
    known_problematic = {"claim-lc03", "claim-lc04", "claim-lc05"}  # GPT-4, Epic, Federated
    found_known = known_problematic & set(top10_ids)
    checks.append({
        "name": "Face validity (known claims in top-10)",
        "target": "At least 1 known problematic claim in top-10 Brandolini",
        "actual": list(found_known),
        "passed": len(found_known) >= 1,
        "detail": f"Found {len(found_known)} known problematic claims in top-10: {found_known}",
    })

    # 4. Scoring stability
    checks.append({
        "name": "Scoring stability",
        "target": "Top-10 ranking stable across tau variants (>=60% overlap)",
        "actual": sensitivity["stable"],
        "passed": sensitivity["stable"],
        "detail": f"Stable={sensitivity['stable']}, overlaps: "
                  + ", ".join(f"{k}={v['overlap_pct']}%" for k, v in sensitivity["pairwise_overlaps"].items()),
    })

    # 5. Transition coverage
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (c:Claim)-[t:TRANSITION]->(c)
            RETURN count(DISTINCT c) AS claims_with_transitions
        """)
        claims_with_trans = result.single()["claims_with_transitions"]
    checks.append({
        "name": "Transition coverage",
        "target": "All claims have at least 1 transition",
        "actual": claims_with_trans,
        "passed": claims_with_trans >= 60,
        "detail": f"{claims_with_trans} claims have computed transitions",
    })

    # 6. Capability linkage
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (cap:Capability)-[:ENABLES_TESTING]->(c:Claim)
            RETURN count(DISTINCT cap) AS linked_caps
        """)
        linked_caps = result.single()["linked_caps"]
    checks.append({
        "name": "Capability linkage",
        "target": "Capabilities linked to claims via ENABLES_TESTING",
        "actual": linked_caps,
        "passed": linked_caps >= 10,
        "detail": f"{linked_caps} capabilities linked to claims",
    })

    return {
        "timestamp": datetime.now().isoformat(),
        "checks": checks,
        "passed": sum(1 for c in checks if c["passed"]),
        "total": len(checks),
    }


if __name__ == "__main__":
    main()
