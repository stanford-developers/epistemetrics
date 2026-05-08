#!/usr/bin/env python3
"""Compute state transitions for all claims and update Neo4j."""
import json
import sys
from collections import Counter

sys.path.insert(0, "/Users/henry/workspace/temporal-epistemic-graph")

from src.graph import TEGraph
from src.models import Capability, CapabilityType
from src.transitions import compute_all_transitions, store_transitions_to_neo4j
from src.analysis import print_analysis_report


def main():
    graph = TEGraph("bolt://localhost:7687", "neo4j", "***REMOVED***")

    print("=" * 70)
    print("TEMPORAL EPISTEMIC GRAPH: TRANSITION COMPUTATION")
    print("=" * 70)

    # 1. Load claims from data/claims.json
    print("\n1. Loading claims from data/claims.json ...")
    claims_path = "/Users/henry/workspace/temporal-epistemic-graph/data/clinical_claims.json"
    with open(claims_path) as f:
        claims_data = json.load(f)
    print(f"   Loaded {len(claims_data)} claims")

    # 2. Load capabilities from Neo4j
    print("\n2. Loading capabilities from Neo4j ...")
    raw_caps = graph.get_all_capabilities()
    capabilities_lookup = {}
    for cap_dict in raw_caps:
        cap = Capability(
            id=cap_dict["id"],
            name=cap_dict["name"],
            cap_type=CapabilityType(cap_dict["cap_type"]),
            description=cap_dict["description"],
            available_date=cap_dict["available_date"],
            source_url=cap_dict.get("source_url"),
            event_number=cap_dict.get("event_number"),
        )
        capabilities_lookup[cap.id] = cap
    print(f"   Loaded {len(capabilities_lookup)} capabilities")

    # 3. Load evidence from Neo4j
    print("\n3. Loading evidence from Neo4j ...")
    evidence_by_claim = graph.get_evidence_for_claims()
    total_evidence = sum(len(v) for v in evidence_by_claim.values())
    print(f"   Loaded {total_evidence} evidence records across "
          f"{len(evidence_by_claim)} claims")

    # 4. Compute transitions
    print("\n4. Computing transitions for all claims ...")
    transitions = compute_all_transitions(
        claims_data=claims_data,
        capabilities_lookup=capabilities_lookup,
        evidence_by_claim=evidence_by_claim,
    )
    print(f"   Computed transitions for {len(transitions)} claims")

    # 5. Summary statistics
    print("\n5. TRANSITION SUMMARY")
    print("-" * 60)

    total_transitions = sum(len(t["state_history"]) for t in transitions)
    claims_with_transitions = sum(1 for t in transitions if t["state_history"])
    claims_without = sum(1 for t in transitions if not t["state_history"])

    print(f"   Total transitions computed: {total_transitions}")
    print(f"   Claims with transitions: {claims_with_transitions}")
    print(f"   Claims without transitions: {claims_without}")

    # Transition type counts
    type_counter = Counter()
    for t in transitions:
        for h in t["state_history"]:
            key = f"{h['from_state']} -> {h['to_state']}"
            type_counter[key] += 1

    print("\n   Transition types:")
    for ttype, count in type_counter.most_common():
        print(f"     {ttype}: {count}")

    # Testability date distribution
    testable_years = Counter()
    for t in transitions:
        td = t.get("effective_testability_date")
        if td:
            try:
                year = td[:4]
                testable_years[year] += 1
            except (IndexError, TypeError):
                pass

    print("\n   Testability date distribution:")
    for year in sorted(testable_years.keys()):
        print(f"     {year}: {testable_years[year]} claims")

    # Current state distribution
    state_counter = Counter(t["current_state"] for t in transitions)
    print("\n   Current state distribution:")
    for state, count in state_counter.most_common():
        print(f"     {state}: {count}")

    # Show a few example lifecycles
    print("\n6. EXAMPLE LIFECYCLES")
    print("-" * 60)
    shown = 0
    for t in transitions:
        if len(t["state_history"]) >= 3 and shown < 5:
            print(f"\n   Claim: {t['claim_id']} (current: {t['current_state']})")
            print(f"   Vacuous start: {t['vacuous_date']}")
            for h in t["state_history"]:
                trigger = h.get('trigger') or 'N/A'
                print(f"     {h['from_state']:>12} -> {h['to_state']:<12} "
                      f"[{h['date']}] trigger: {trigger}")
            shown += 1

    if shown == 0:
        # Show some with fewer transitions
        for t in transitions[:5]:
            if t["state_history"]:
                print(f"\n   Claim: {t['claim_id']} (current: {t['current_state']})")
                print(f"   Vacuous start: {t['vacuous_date']}")
                for h in t["state_history"]:
                    trigger = h.get('trigger') or 'N/A'
                    print(f"     {h['from_state']:>12} -> {h['to_state']:<12} "
                          f"[{h['date']}] trigger: {trigger}")

    # 7. Store to Neo4j
    print("\n7. Storing transitions to Neo4j ...")
    store_transitions_to_neo4j(graph, transitions)
    print(f"   Updated {len(transitions)} claim nodes with state histories")
    print(f"   Created {total_transitions} TRANSITION relationship edges")

    # 8. Verify stored data
    print("\n8. Verifying stored data ...")
    stats = graph.get_stats()
    print(f"   Graph stats: {stats}")
    by_state = graph.get_claims_by_state()
    print(f"   Claims by state: {by_state}")

    # 9. Run analysis
    print("\n")
    print_analysis_report(graph)

    graph.close()
    print("\nDone.")


if __name__ == "__main__":
    main()
