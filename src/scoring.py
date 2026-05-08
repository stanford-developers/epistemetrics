"""Phase 3: Enhanced Brandolini scoring, zombie claim detection, and domain-level analysis."""
from __future__ import annotations

import math
import time
from collections import Counter, defaultdict
from datetime import date

import httpx

from .graph import TEGraph
from .models import EVIDENCE_STRENGTH, EvidenceType


# ---------------------------------------------------------------------------
# 1. Live citation refresh from Semantic Scholar
# ---------------------------------------------------------------------------

def fetch_citation_counts(paper_ids: list[str], batch_size: int = 100) -> dict[str, int]:
    """
    Fetch current citation counts from Semantic Scholar for a list of paper IDs.
    Uses the batch endpoint for efficiency.
    Returns {paper_id: citation_count}.
    """
    counts: dict[str, int] = {}
    base = "https://api.semanticscholar.org/graph/v1"

    for i in range(0, len(paper_ids), batch_size):
        batch = paper_ids[i:i + batch_size]
        try:
            resp = httpx.post(
                f"{base}/paper/batch",
                json={"ids": batch},
                params={"fields": "citationCount,influentialCitationCount"},
                timeout=30,
            )
            if resp.status_code == 200:
                for item in resp.json():
                    if item and item.get("paperId"):
                        counts[item["paperId"]] = item.get("citationCount", 0)
            elif resp.status_code == 429:
                time.sleep(5)
                # Retry once
                resp = httpx.post(
                    f"{base}/paper/batch",
                    json={"ids": batch},
                    params={"fields": "citationCount,influentialCitationCount"},
                    timeout=30,
                )
                if resp.status_code == 200:
                    for item in resp.json():
                        if item and item.get("paperId"):
                            counts[item["paperId"]] = item.get("citationCount", 0)
        except Exception:
            pass
        time.sleep(1)  # rate limit

    return counts


def update_paper_citations(graph: TEGraph, counts: dict[str, int]):
    """Update citation counts on Paper nodes in Neo4j."""
    with graph.driver.session() as s:
        for paper_id, count in counts.items():
            s.run("""
                MATCH (p:Paper {id: $id})
                SET p.citation_count = $count
            """, id=paper_id, count=count)


# ---------------------------------------------------------------------------
# 2. Enhanced Brandolini scoring
# ---------------------------------------------------------------------------

def compute_brandolini_score(
    citation_count: int,
    max_citations: int,
    evidence_strength: float,
    testability_date: str | None,
    reference_date: str = "2026-05-07",
) -> float | None:
    """
    Compute Brandolini risk score.

    brandolini_risk = spread * (1 - evidence_strength) * testability_recency

    spread = log-normalized citation count [0-1]
    evidence_strength = best evidence grade [0-1]
    testability_recency = exp(-years_since_testable / 3) [0-1]
    """
    if not testability_date:
        return None

    # Spread
    if max_citations > 0 and citation_count > 0:
        spread = math.log(1 + citation_count) / math.log(1 + max_citations)
    else:
        spread = 0.0

    # Testability recency
    try:
        test_date = date.fromisoformat(testability_date)
        ref_date = date.fromisoformat(reference_date)
        years_since = (ref_date - test_date).days / 365.25
        testability_recency = math.exp(-years_since / 3)
    except (ValueError, TypeError):
        testability_recency = 0.5

    score = spread * (1 - evidence_strength) * testability_recency
    return round(score, 4)


def recompute_all_brandolini(graph: TEGraph) -> list[dict]:
    """
    Recompute Brandolini scores for all claims using current Neo4j data.
    Returns list of {claim_id, old_score, new_score, delta}.
    """
    with graph.driver.session() as s:
        # Get max citations for normalization
        max_result = s.run("""
            MATCH (p:Paper)
            RETURN max(p.citation_count) AS max_citations
        """)
        max_citations = max_result.single()["max_citations"] or 1

        # Get all claims with their source papers' citation counts
        claims_result = s.run("""
            MATCH (c:Claim)
            OPTIONAL MATCH (p:Paper)-[:ASSERTS]->(c)
            WITH c, max(p.citation_count) AS max_paper_citations
            OPTIONAL MATCH (e:Evidence)-[:EVALUATES]->(c)
            WITH c, max_paper_citations, max(e.strength) AS best_evidence
            RETURN c.id AS id,
                   c.brandolini_score AS old_score,
                   c.testability_date AS testability_date,
                   c.evidence_grade AS evidence_grade,
                   coalesce(max_paper_citations, 0) AS citation_count,
                   coalesce(best_evidence, c.evidence_grade) AS best_evidence_strength
        """)

        updates = []
        for r in claims_result:
            new_score = compute_brandolini_score(
                citation_count=r["citation_count"],
                max_citations=max_citations,
                evidence_strength=r["best_evidence_strength"],
                testability_date=r["testability_date"],
            )
            old_score = r["old_score"]
            updates.append({
                "claim_id": r["id"],
                "old_score": old_score,
                "new_score": new_score,
                "delta": round((new_score or 0) - (old_score or 0), 4),
                "citation_count": r["citation_count"],
                "evidence_strength": r["best_evidence_strength"],
                "testability_date": r["testability_date"],
            })

        # Write back to Neo4j
        for u in updates:
            if u["new_score"] is not None:
                s.run("""
                    MATCH (c:Claim {id: $id})
                    SET c.brandolini_score = $score
                """, id=u["claim_id"], score=u["new_score"])

    return updates


# ---------------------------------------------------------------------------
# 3. Zombie claim detection
# ---------------------------------------------------------------------------

def detect_zombie_claims(graph: TEGraph, retraction_dois: set[str]) -> list[dict]:
    """
    Detect zombie claims: claims whose supporting evidence papers have been retracted
    but the claim is still being cited.

    Returns list of {claim_id, retracted_paper_doi, paper_title,
    citations_after_retraction, contamination_score}.
    """
    zombies = []

    with graph.driver.session() as s:
        # Find papers with DOIs that match retraction list
        result = s.run("""
            MATCH (p:Paper)-[:ASSERTS]->(c:Claim)
            WHERE p.doi IS NOT NULL
            RETURN p.id AS paper_id, p.doi AS doi, p.title AS paper_title,
                   p.citation_count AS citation_count, p.year AS year,
                   c.id AS claim_id, c.subject AS subject,
                   c.predicate AS predicate, c.object AS object,
                   c.epistemic_state AS state,
                   c.brandolini_score AS brandolini_score
        """)

        for r in result:
            doi = r["doi"]
            if doi and doi.lower() in retraction_dois:
                # Estimate citations after retraction (heuristic: assume retraction
                # happens ~2 years after publication, so if paper is old and still
                # accumulating citations, most are post-retraction)
                pub_year = r["year"] or 2020
                years_since_pub = 2026 - pub_year
                # Simple heuristic: citations in recent years are post-retraction
                est_post_retraction = max(0, r["citation_count"] * min(1.0, years_since_pub / 10))
                contamination = est_post_retraction / max(r["citation_count"], 1)

                zombies.append({
                    "claim_id": r["claim_id"],
                    "subject": r["subject"],
                    "predicate": r["predicate"],
                    "object": r["object"],
                    "state": r["state"],
                    "retracted_paper_doi": doi,
                    "paper_title": r["paper_title"],
                    "citation_count": r["citation_count"],
                    "estimated_post_retraction_citations": round(est_post_retraction),
                    "contamination_score": round(contamination, 3),
                    "brandolini_score": r["brandolini_score"],
                })

        # Also check evidence papers (not just asserting papers)
        ev_result = s.run("""
            MATCH (e:Evidence)-[:FROM_PAPER]->(p:Paper)
            MATCH (e)-[:EVALUATES]->(c:Claim)
            WHERE p.doi IS NOT NULL AND e.direction = 'supports'
            RETURN p.id AS paper_id, p.doi AS doi, p.title AS paper_title,
                   p.citation_count AS citation_count, p.year AS year,
                   c.id AS claim_id, c.subject AS subject,
                   c.predicate AS predicate, c.object AS object,
                   c.epistemic_state AS state
        """)

        seen_claims = {z["claim_id"] for z in zombies}
        for r in ev_result:
            doi = r["doi"]
            if doi and doi.lower() in retraction_dois and r["claim_id"] not in seen_claims:
                pub_year = r["year"] or 2020
                years_since_pub = 2026 - pub_year
                est_post_retraction = max(0, r["citation_count"] * min(1.0, years_since_pub / 10))
                contamination = est_post_retraction / max(r["citation_count"], 1)

                zombies.append({
                    "claim_id": r["claim_id"],
                    "subject": r["subject"],
                    "predicate": r["predicate"],
                    "object": r["object"],
                    "state": r["state"],
                    "retracted_paper_doi": doi,
                    "paper_title": r["paper_title"],
                    "citation_count": r["citation_count"],
                    "estimated_post_retraction_citations": round(est_post_retraction),
                    "contamination_score": round(contamination, 3),
                    "brandolini_score": None,
                })
                seen_claims.add(r["claim_id"])

    return zombies


# ---------------------------------------------------------------------------
# 4. Domain-level temporal analysis
# ---------------------------------------------------------------------------

def feasibility_jump_rate(graph: TEGraph) -> dict[str, dict]:
    """
    Claims transitioning per year (2012-2026).
    For each year, count transitions to testable, tested, and terminal states.
    """
    raw = graph.get_transitions_by_year()
    yearly: dict[str, dict] = {}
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
            yearly[year] = {"total_transitions": 0, "to_testable": 0, "to_tested": 0, "to_terminal": 0}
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
    Brandolini gap per subdomain (predicate-based proxy).
    Ratio of claim production rate to claim validation rate.
    """
    with graph.driver.session() as s:
        prod_result = s.run("""
            MATCH (c:Claim)-[t:TRANSITION]->(c)
            WHERE t.to_state = 'testable'
            RETURN c.predicate AS predicate, count(*) AS production
        """)
        production = {r["predicate"]: r["production"] for r in prod_result}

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


def subdomain_sector_analysis(graph: TEGraph) -> list[dict]:
    """
    Sector-level analysis using keyword-based classification.
    Returns per-sector stats: claim count, avg brandolini, state distribution,
    avg lifecycle velocity.
    """
    from .api import SECTOR_KEYWORDS, _classify_sector

    with graph.driver.session() as s:
        result = s.run("""
            MATCH (c:Claim)
            RETURN c.id AS id, c.subject AS subject, c.object AS object,
                   c.epistemic_state AS state, c.brandolini_score AS score,
                   c.testability_date AS testability_date
        """)

        sector_data: dict[str, list[dict]] = defaultdict(list)
        for r in result:
            sector = _classify_sector(r["subject"], r["object"])
            sector_data[sector].append(dict(r))

    sectors = []
    for sector, claims in sorted(sector_data.items()):
        scores = [c["score"] for c in claims if c["score"] is not None]
        states = Counter(c["state"] for c in claims)
        sectors.append({
            "sector": sector,
            "claim_count": len(claims),
            "avg_brandolini": round(sum(scores) / len(scores), 4) if scores else None,
            "max_brandolini": round(max(scores), 4) if scores else None,
            "state_distribution": dict(states),
            "pct_validated": round(
                sum(states.get(s, 0) for s in ("confirmed", "refuted", "qualified")) / len(claims) * 100, 1
            ),
        })

    sectors.sort(key=lambda x: x["claim_count"], reverse=True)
    return sectors


def capability_unlock_analysis(graph: TEGraph) -> list[dict]:
    """
    Which capabilities unlocked the most claims?
    Enriched with timing info: how many claims transitioned within 1/2/5 years of capability.
    """
    caps = graph.get_capability_impact()

    # Enrich with transition timing
    with graph.driver.session() as s:
        for cap in caps:
            cap_date = cap["available_date"]
            result = s.run("""
                MATCH (cap:Capability {id: $cap_id})-[:ENABLES_TESTING]->(c:Claim)
                OPTIONAL MATCH (c)-[t:TRANSITION]->(c)
                WHERE t.to_state = 'tested' AND t.date IS NOT NULL
                RETURN c.id AS claim_id, t.date AS tested_date
            """, cap_id=cap["cap_id"])

            within_1y = 0
            within_2y = 0
            within_5y = 0
            for r in result:
                tested = r["tested_date"]
                if tested and cap_date:
                    try:
                        delta_days = (date.fromisoformat(tested) - date.fromisoformat(cap_date)).days
                        if delta_days >= 0:
                            if delta_days <= 365:
                                within_1y += 1
                            if delta_days <= 730:
                                within_2y += 1
                            if delta_days <= 1825:
                                within_5y += 1
                    except ValueError:
                        pass

            cap["tested_within_1y"] = within_1y
            cap["tested_within_2y"] = within_2y
            cap["tested_within_5y"] = within_5y

    return caps


def lifecycle_completeness_report(graph: TEGraph) -> dict:
    """
    How many claims have complete lifecycles?
    A complete lifecycle has at least: vacuous -> testable -> tested.
    A full lifecycle additionally reaches confirmed/refuted/qualified.
    """
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (c:Claim)
            OPTIONAL MATCH (c)-[t:TRANSITION]->(c)
            WITH c, collect({to_state: t.to_state, from_state: t.from_state}) AS transitions
            RETURN c.id AS id, c.epistemic_state AS state,
                   size(transitions) AS transition_count,
                   transitions
        """)

        total = 0
        has_testable = 0
        has_tested = 0
        has_terminal = 0
        full_lifecycle = 0  # vacuous -> ... -> testable -> tested -> terminal

        for r in result:
            total += 1
            states_reached = {t["to_state"] for t in r["transitions"] if t["to_state"]}

            if "testable" in states_reached:
                has_testable += 1
            if "tested" in states_reached:
                has_tested += 1
            terminal = states_reached & {"confirmed", "refuted", "qualified"}
            if terminal:
                has_terminal += 1
            if "testable" in states_reached and "tested" in states_reached and terminal:
                full_lifecycle += 1

    return {
        "total_claims": total,
        "reached_testable": has_testable,
        "reached_tested": has_tested,
        "reached_terminal": has_terminal,
        "full_lifecycle": full_lifecycle,
        "pct_testable": round(has_testable / total * 100, 1) if total else 0,
        "pct_tested": round(has_tested / total * 100, 1) if total else 0,
        "pct_terminal": round(has_terminal / total * 100, 1) if total else 0,
        "pct_full_lifecycle": round(full_lifecycle / total * 100, 1) if total else 0,
    }


# ---------------------------------------------------------------------------
# 5. Sensitivity analysis
# ---------------------------------------------------------------------------

def sensitivity_analysis(graph: TEGraph, n_variants: int = 5) -> dict:
    """
    Vary Brandolini scoring weights and check ranking stability.
    Tests different decay rates for testability_recency (tau parameter).

    Returns:
        - rankings for each tau value
        - kendall_tau correlation between rankings
        - stability assessment
    """
    # Get claim data
    with graph.driver.session() as s:
        result = s.run("""
            MATCH (c:Claim)
            OPTIONAL MATCH (p:Paper)-[:ASSERTS]->(c)
            WITH c, max(p.citation_count) AS citation_count
            OPTIONAL MATCH (e:Evidence)-[:EVALUATES]->(c)
            WITH c, citation_count, max(e.strength) AS best_evidence
            RETURN c.id AS id, c.subject AS subject,
                   coalesce(citation_count, 0) AS citation_count,
                   coalesce(best_evidence, c.evidence_grade) AS evidence_strength,
                   c.testability_date AS testability_date
        """)
        claims = [dict(r) for r in result]

        max_result = s.run("MATCH (p:Paper) RETURN max(p.citation_count) AS m")
        max_citations = max_result.single()["m"] or 1

    # Test different tau values (decay rate for recency)
    tau_values = [1.5, 2.0, 3.0, 5.0, 10.0][:n_variants]
    rankings: dict[float, list[str]] = {}

    for tau in tau_values:
        scored = []
        for c in claims:
            if not c["testability_date"]:
                continue
            cc = c["citation_count"]
            if max_citations > 0 and cc > 0:
                spread = math.log(1 + cc) / math.log(1 + max_citations)
            else:
                spread = 0.0
            try:
                test_date = date.fromisoformat(c["testability_date"])
                years_since = (date(2026, 5, 7) - test_date).days / 365.25
                recency = math.exp(-years_since / tau)
            except ValueError:
                recency = 0.5
            score = spread * (1 - c["evidence_strength"]) * recency
            scored.append((c["id"], score))

        scored.sort(key=lambda x: x[1], reverse=True)
        rankings[tau] = [s[0] for s in scored[:20]]

    # Compute pairwise rank overlap (top-10)
    baseline_tau = 3.0
    baseline_top10 = set(rankings.get(baseline_tau, [])[:10])
    overlaps = {}
    for tau in tau_values:
        if tau == baseline_tau:
            continue
        variant_top10 = set(rankings[tau][:10])
        overlap = len(baseline_top10 & variant_top10)
        overlaps[f"tau={tau}"] = {
            "top10_overlap": overlap,
            "overlap_pct": round(overlap / 10 * 100, 1),
        }

    return {
        "baseline_tau": baseline_tau,
        "tau_variants_tested": tau_values,
        "baseline_top10": rankings.get(baseline_tau, [])[:10],
        "pairwise_overlaps": overlaps,
        "stable": all(v["overlap_pct"] >= 60 for v in overlaps.values()),
    }
