"""Temporal Analysis Queries: aggregate metrics over the TEG graph."""
from __future__ import annotations
from collections import defaultdict
from .graph import TEGraph
from .models import EVIDENCE_STRENGTH


def feasibility_jump_rate(graph: TEGraph) -> dict[str, dict]:
    """
    Claims transitioning per year (2012-2026).
    For each year, count how many claims moved from vacuous/speculative to testable.
    Returns {year: {total_transitions, to_testable, to_tested, to_terminal}}.
    """
    raw = graph.get_transitions_by_year()

    yearly = {}
    for year in range(2012, 2027):
        yearly[str(year)] = {
            "total_transitions": 0,
            "to_testable": 0,
            "to_tested": 0,
            "to_terminal": 0,
        }

    for row in raw:
        year = row["year"]
        if year not in yearly:
            yearly[year] = {
                "total_transitions": 0,
                "to_testable": 0,
                "to_tested": 0,
                "to_terminal": 0,
            }
        yearly[year]["total_transitions"] += row["count"]
        if row["to_state"] == "testable":
            yearly[year]["to_testable"] += row["count"]
        elif row["to_state"] == "tested":
            yearly[year]["to_tested"] += row["count"]
        elif row["to_state"] in ("confirmed", "refuted", "qualified"):
            yearly[year]["to_terminal"] += row["count"]

    return dict(sorted(yearly.items()))


def brandolini_gap_by_subdomain(graph: TEGraph) -> list[dict]:
    """
    Brandolini gap per subdomain.
    Ratio of claim production rate to claim validation rate.
    Higher ratio = more unvalidated claims accumulating.

    Uses predicate as a proxy for subdomain.
    """
    with graph.driver.session() as s:
        # Production: claims that became testable, grouped by predicate
        prod_result = s.run("""
            MATCH (c:Claim)-[t:TRANSITION]->(c)
            WHERE t.to_state = 'testable'
            RETURN c.predicate AS predicate, count(*) AS production
        """)
        production = {r["predicate"]: r["production"] for r in prod_result}

        # Validation: claims reaching terminal state, grouped by predicate
        val_result = s.run("""
            MATCH (c:Claim)-[t:TRANSITION]->(c)
            WHERE t.to_state IN ['confirmed', 'refuted', 'qualified']
            RETURN c.predicate AS predicate, count(*) AS validation
        """)
        validation = {r["predicate"]: r["validation"] for r in val_result}

    all_predicates = sorted(set(list(production.keys()) + list(validation.keys())))
    results = []
    for pred in all_predicates:
        prod = production.get(pred, 0)
        val = validation.get(pred, 0)
        ratio = prod / val if val > 0 else float('inf') if prod > 0 else 0.0
        results.append({
            "subdomain": pred,
            "production": prod,
            "validation": val,
            "gap_ratio": round(ratio, 2) if ratio != float('inf') else "inf",
            "unvalidated": prod - val,
        })

    results.sort(key=lambda x: x["production"], reverse=True)
    return results


def capability_impact_ranking(graph: TEGraph) -> list[dict]:
    """
    Which capabilities unlocked the most claims?
    Returns sorted list of capabilities with claims_unlocked count.
    """
    return graph.get_capability_impact()


def evidence_strength_over_time(graph: TEGraph) -> list[dict]:
    """
    Average evidence grade per year.
    Shows whether evidence is getting stronger or weaker over time.
    """
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (e:Evidence)
            WHERE e.published_date IS NOT NULL AND e.strength IS NOT NULL
            WITH substring(e.published_date, 0, 4) AS year,
                 e.strength AS strength
            RETURN year, avg(strength) AS avg_strength,
                   count(*) AS evidence_count,
                   min(strength) AS min_strength,
                   max(strength) AS max_strength
            ORDER BY year
        """)
        return [dict(r) for r in result]


def lifecycle_velocity(graph: TEGraph) -> dict:
    """
    Average time from:
    - vacuous/speculative to testable
    - testable to tested
    - tested to confirmed/qualified/refuted

    Delegates to the graph method and formats results.
    """
    raw = graph.get_lifecycle_velocity()

    # Convert days to more readable format
    result = {}
    for key in ("speculative_to_testable", "testable_to_tested", "tested_to_terminal"):
        avg_key = f"{key}_avg_days"
        count_key = f"{key}_count"
        avg_days = raw.get(avg_key)
        count = raw.get(count_key, 0)
        if avg_days is not None:
            result[key] = {
                "avg_days": round(avg_days, 1),
                "avg_years": round(avg_days / 365.25, 2),
                "sample_size": count,
            }
        else:
            result[key] = {
                "avg_days": None,
                "avg_years": None,
                "sample_size": count,
            }
    return result


def full_analysis_report(graph: TEGraph) -> dict:
    """Run all analyses and return combined report."""
    return {
        "feasibility_jump_rate": feasibility_jump_rate(graph),
        "brandolini_gap_by_subdomain": brandolini_gap_by_subdomain(graph),
        "capability_impact_ranking": capability_impact_ranking(graph),
        "evidence_strength_over_time": evidence_strength_over_time(graph),
        "lifecycle_velocity": lifecycle_velocity(graph),
        "brandolini_gap_by_year": graph.get_brandolini_gap(),
    }


def print_analysis_report(graph: TEGraph):
    """Print a formatted analysis report to stdout."""
    print("=" * 70)
    print("TEMPORAL EPISTEMIC GRAPH: ANALYSIS REPORT")
    print("=" * 70)

    # 1. Feasibility jump rate
    print("\n1. FEASIBILITY JUMP RATE (claims becoming testable per year)")
    print("-" * 60)
    fjr = feasibility_jump_rate(graph)
    print(f"  {'Year':<6} {'To Testable':>12} {'To Tested':>12} {'To Terminal':>12} {'Total':>8}")
    for year, data in fjr.items():
        if data["total_transitions"] > 0:
            print(f"  {year:<6} {data['to_testable']:>12} "
                  f"{data['to_tested']:>12} {data['to_terminal']:>12} "
                  f"{data['total_transitions']:>8}")

    # 2. Brandolini gap by subdomain
    print("\n2. BRANDOLINI GAP BY SUBDOMAIN (production vs validation)")
    print("-" * 60)
    bgap = brandolini_gap_by_subdomain(graph)
    print(f"  {'Subdomain':<25} {'Produced':>10} {'Validated':>10} {'Gap Ratio':>10}")
    for item in bgap:
        print(f"  {item['subdomain']:<25} {item['production']:>10} "
              f"{item['validation']:>10} {str(item['gap_ratio']):>10}")

    # 3. Capability impact
    print("\n3. CAPABILITY IMPACT RANKING")
    print("-" * 60)
    caps = capability_impact_ranking(graph)
    print(f"  {'Rank':<5} {'Claims':>7} {'Date':<12} {'Capability'}")
    for i, cap in enumerate(caps[:15]):
        print(f"  {i+1:<5} {cap['claims_unlocked']:>7} "
              f"{cap['available_date']:<12} {cap['name']}")

    # 4. Evidence strength over time
    print("\n4. EVIDENCE STRENGTH DISTRIBUTION OVER TIME")
    print("-" * 60)
    est = evidence_strength_over_time(graph)
    print(f"  {'Year':<6} {'Avg Strength':>13} {'Count':>7} {'Min':>7} {'Max':>7}")
    for item in est:
        print(f"  {item['year']:<6} {item['avg_strength']:>13.3f} "
              f"{item['evidence_count']:>7} {item['min_strength']:>7.3f} "
              f"{item['max_strength']:>7.3f}")

    # 5. Lifecycle velocity
    print("\n5. LIFECYCLE VELOCITY (average transition times)")
    print("-" * 60)
    vel = lifecycle_velocity(graph)
    for phase, data in vel.items():
        if data["avg_days"] is not None:
            print(f"  {phase}: {data['avg_days']:.0f} days "
                  f"({data['avg_years']:.1f} years) "
                  f"[n={data['sample_size']}]")
        else:
            print(f"  {phase}: insufficient data [n={data['sample_size']}]")

    # 6. Brandolini gap by year
    print("\n6. BRANDOLINI GAP BY YEAR (production vs validation rates)")
    print("-" * 60)
    bgap_yr = graph.get_brandolini_gap()
    print(f"  {'Year':<6} {'Produced':>10} {'Validated':>10} {'Gap Ratio':>10}")
    for item in bgap_yr:
        ratio_str = f"{item['gap_ratio']:.1f}" if item['gap_ratio'] != float('inf') else "inf"
        print(f"  {item['year']:<6} {item['production']:>10} "
              f"{item['validation']:>10} {ratio_str:>10}")

    print("\n" + "=" * 70)
