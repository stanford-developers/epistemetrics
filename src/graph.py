"""Neo4j graph operations for TEG."""
from __future__ import annotations
import os
from neo4j import GraphDatabase
from .models import Claim, Paper, Evidence, Capability


class TEGraph:
    def __init__(self, uri: str, user: str, password: str):
        self.driver = GraphDatabase.driver(uri, auth=(user, password))

    @classmethod
    def from_env(cls) -> "TEGraph":
        """Build a TEGraph from NEO4J_URI / NEO4J_USER / NEO4J_PASSWORD env vars."""
        password = os.getenv("NEO4J_PASSWORD")
        if not password:
            raise RuntimeError("NEO4J_PASSWORD environment variable is required")
        return cls(
            os.getenv("NEO4J_URI", "bolt://localhost:7687"),
            os.getenv("NEO4J_USER", "neo4j"),
            password,
        )

    def close(self):
        self.driver.close()

    def setup_schema(self):
        """Create constraints and indexes."""
        with self.driver.session() as s:
            # Uniqueness constraints
            s.run("CREATE CONSTRAINT claim_id IF NOT EXISTS FOR (c:Claim) REQUIRE c.id IS UNIQUE")
            s.run("CREATE CONSTRAINT paper_id IF NOT EXISTS FOR (p:Paper) REQUIRE p.id IS UNIQUE")
            s.run("CREATE CONSTRAINT evidence_id IF NOT EXISTS FOR (e:Evidence) REQUIRE e.id IS UNIQUE")
            s.run("CREATE CONSTRAINT capability_id IF NOT EXISTS FOR (cap:Capability) REQUIRE cap.id IS UNIQUE")
            # Indexes for common queries
            s.run("CREATE INDEX claim_state IF NOT EXISTS FOR (c:Claim) ON (c.epistemic_state)")
            s.run("CREATE INDEX claim_predicate IF NOT EXISTS FOR (c:Claim) ON (c.predicate)")
            s.run("CREATE INDEX paper_year IF NOT EXISTS FOR (p:Paper) ON (p.year)")
            s.run("CREATE INDEX paper_pmid IF NOT EXISTS FOR (p:Paper) ON (p.pmid)")
            s.run("CREATE INDEX capability_date IF NOT EXISTS FOR (cap:Capability) ON (cap.available_date)")
            s.run("CREATE INDEX claim_domain IF NOT EXISTS FOR (c:Claim) ON (c.domain)")

    def clear_all(self):
        """Delete all nodes and relationships. Use before full reingest."""
        with self.driver.session() as s:
            s.run("MATCH (n) DETACH DELETE n")

    def upsert_paper(self, paper: Paper):
        with self.driver.session() as s:
            s.run("""
                MERGE (p:Paper {id: $id})
                SET p.title = $title,
                    p.authors = $authors,
                    p.year = $year,
                    p.venue = $venue,
                    p.doi = $doi,
                    p.pmid = $pmid,
                    p.abstract = $abstract,
                    p.citation_count = $citation_count,
                    p.influential_citation_count = $influential_citation_count,
                    p.url = $url
            """, **paper.model_dump())

    def upsert_claim(self, claim: Claim):
        with self.driver.session() as s:
            d = claim.model_dump()
            d['metrics'] = str(d['metrics']) if d['metrics'] else None
            d['state_history'] = str(d['state_history'])
            s.run("""
                MERGE (c:Claim {id: $id})
                SET c.subject = $subject,
                    c.predicate = $predicate,
                    c.object = $object,
                    c.epistemic_state = $epistemic_state,
                    c.state_history = $state_history,
                    c.evidence_grade = $evidence_grade,
                    c.testability_date = $testability_date,
                    c.brandolini_score = $brandolini_score,
                    c.hedging = $hedging,
                    c.context = $context,
                    c.metrics = $metrics,
                    c.sample_size = $sample_size,
                    c.source_sentence = $source_sentence,
                    c.domain = $domain,
                    c.acceptance_period = $acceptance_period,
                    c.landmark_trial = $landmark_trial,
                    c.landmark_year = $landmark_year,
                    c.reversal_summary = $reversal_summary,
                    c.created_at = $created_at
            """, **d)
            # Link source papers
            for paper_id in claim.source_paper_ids:
                s.run("""
                    MATCH (c:Claim {id: $claim_id}), (p:Paper {id: $paper_id})
                    MERGE (p)-[:ASSERTS]->(c)
                """, claim_id=claim.id, paper_id=paper_id)

    def upsert_evidence(self, evidence: Evidence):
        with self.driver.session() as s:
            s.run("""
                MERGE (e:Evidence {id: $id})
                SET e.direction = $direction,
                    e.evidence_type = $evidence_type,
                    e.strength = $strength,
                    e.sample_size = $sample_size,
                    e.effect_size = $effect_size,
                    e.published_date = $published_date,
                    e.notes = $notes
            """, **evidence.model_dump())
            # Link to paper and claim
            s.run("""
                MATCH (e:Evidence {id: $eid}), (p:Paper {id: $pid})
                MERGE (e)-[:FROM_PAPER]->(p)
            """, eid=evidence.id, pid=evidence.paper_id)
            s.run("""
                MATCH (e:Evidence {id: $eid}), (c:Claim {id: $cid})
                MERGE (e)-[:EVALUATES]->(c)
            """, eid=evidence.id, cid=evidence.claim_id)

    def upsert_capability(self, cap: Capability):
        with self.driver.session() as s:
            s.run("""
                MERGE (cap:Capability {id: $id})
                SET cap.name = $name,
                    cap.cap_type = $cap_type,
                    cap.description = $description,
                    cap.available_date = $available_date,
                    cap.source_url = $source_url,
                    cap.event_number = $event_number
            """, **cap.model_dump())

    def link_capability_to_claim(self, cap_id: str, claim_id: str):
        with self.driver.session() as s:
            s.run("""
                MATCH (cap:Capability {id: $cap_id}), (c:Claim {id: $claim_id})
                MERGE (cap)-[:ENABLES_TESTING]->(c)
            """, cap_id=cap_id, claim_id=claim_id)

    def get_stats(self) -> dict:
        with self.driver.session() as s:
            result = s.run("""
                MATCH (c:Claim) WITH count(c) AS claims
                MATCH (p:Paper) WITH claims, count(p) AS papers
                MATCH (e:Evidence) WITH claims, papers, count(e) AS evidence
                MATCH (cap:Capability) WITH claims, papers, evidence, count(cap) AS capabilities
                RETURN claims, papers, evidence, capabilities
            """)
            record = result.single()
            return dict(record) if record else {}

    def get_claims_by_state(self) -> dict:
        with self.driver.session() as s:
            result = s.run("""
                MATCH (c:Claim)
                RETURN c.epistemic_state AS state, count(*) AS count
                ORDER BY count DESC
            """)
            return {r["state"]: r["count"] for r in result}

    def get_brandolini_ranking(self, limit: int = 10) -> list[dict]:
        with self.driver.session() as s:
            result = s.run("""
                MATCH (c:Claim)
                WHERE c.brandolini_score IS NOT NULL AND c.brandolini_score > 0
                RETURN c.id AS id, c.subject AS subject, c.predicate AS predicate,
                       c.object AS object, c.brandolini_score AS score,
                       c.epistemic_state AS state
                ORDER BY c.brandolini_score DESC
                LIMIT $limit
            """, limit=limit)
            return [dict(r) for r in result]

    # ── Phase 3: Lifecycle & Analysis Query Methods ──────────────────

    def get_claim_lifecycle(self, claim_id: str) -> dict | None:
        """Return full state history with triggers for a single claim."""
        with self.driver.session() as s:
            # Get claim data
            claim_result = s.run("""
                MATCH (c:Claim {id: $claim_id})
                RETURN c.id AS id, c.subject AS subject, c.predicate AS predicate,
                       c.object AS object, c.epistemic_state AS epistemic_state,
                       c.state_history AS state_history,
                       c.testability_date AS testability_date,
                       c.vacuous_date AS vacuous_date
            """, claim_id=claim_id)
            claim_rec = claim_result.single()
            if not claim_rec:
                return None

            # Get transitions
            trans_result = s.run("""
                MATCH (c:Claim {id: $claim_id})-[t:TRANSITION]->(c)
                RETURN t.seq AS seq, t.from_state AS from_state,
                       t.to_state AS to_state, t.date AS date,
                       t.trigger AS trigger
                ORDER BY t.seq
            """, claim_id=claim_id)
            transitions = [dict(r) for r in trans_result]

            return {
                **dict(claim_rec),
                "transitions": transitions,
            }

    def get_transitions_by_year(self) -> list[dict]:
        """Aggregate transitions per year (2012-2026)."""
        with self.driver.session() as s:
            result = s.run("""
                MATCH (c:Claim)-[t:TRANSITION]->(c)
                WHERE t.date IS NOT NULL
                WITH substring(t.date, 0, 4) AS year,
                     t.from_state AS from_state, t.to_state AS to_state
                RETURN year, from_state, to_state, count(*) AS count
                ORDER BY year, from_state, to_state
            """)
            return [dict(r) for r in result]

    def get_capability_impact(self) -> list[dict]:
        """Capabilities ranked by number of claims they unlock."""
        with self.driver.session() as s:
            result = s.run("""
                MATCH (cap:Capability)-[:ENABLES_TESTING]->(c:Claim)
                RETURN cap.id AS cap_id, cap.name AS name,
                       cap.available_date AS available_date,
                       cap.cap_type AS cap_type,
                       count(c) AS claims_unlocked
                ORDER BY claims_unlocked DESC
            """)
            return [dict(r) for r in result]

    def get_brandolini_gap(self) -> list[dict]:
        """
        Production vs validation rates by year.
        Production = claims entering 'testable' per year.
        Validation = claims moving to confirmed/qualified/refuted per year.
        """
        with self.driver.session() as s:
            # Claims becoming testable per year
            prod_result = s.run("""
                MATCH (c:Claim)-[t:TRANSITION]->(c)
                WHERE t.to_state = 'testable' AND t.date IS NOT NULL
                WITH substring(t.date, 0, 4) AS year
                RETURN year, count(*) AS production
                ORDER BY year
            """)
            production = {r["year"]: r["production"] for r in prod_result}

            # Claims reaching terminal states per year
            val_result = s.run("""
                MATCH (c:Claim)-[t:TRANSITION]->(c)
                WHERE t.to_state IN ['confirmed', 'refuted', 'qualified']
                  AND t.date IS NOT NULL
                WITH substring(t.date, 0, 4) AS year
                RETURN year, count(*) AS validation
                ORDER BY year
            """)
            validation = {r["year"]: r["validation"] for r in val_result}

            # Combine
            all_years = sorted(set(list(production.keys()) + list(validation.keys())))
            gap_data = []
            for year in all_years:
                prod = production.get(year, 0)
                val = validation.get(year, 0)
                ratio = prod / val if val > 0 else float('inf') if prod > 0 else 0.0
                gap_data.append({
                    "year": year,
                    "production": prod,
                    "validation": val,
                    "gap_ratio": ratio,
                })
            return gap_data

    def get_lifecycle_velocity(self) -> dict:
        """
        Average time between state transitions across all claims.
        Returns average days for: vacuous->testable, testable->tested, tested->terminal.
        """
        with self.driver.session() as s:
            result = s.run("""
                MATCH (c:Claim)-[t:TRANSITION]->(c)
                WHERE t.date IS NOT NULL
                WITH c.id AS claim_id,
                     collect({from_state: t.from_state, to_state: t.to_state,
                              date: t.date, seq: t.seq}) AS transitions
                RETURN claim_id, transitions
            """)
            records = [dict(r) for r in result]

        # Compute velocities
        vac_to_testable = []
        testable_to_tested = []
        tested_to_terminal = []

        for rec in records:
            transitions = sorted(rec["transitions"], key=lambda x: x["seq"])
            dates_by_state = {}
            for t in transitions:
                dates_by_state[t["to_state"]] = t["date"]
                if t["from_state"] not in dates_by_state:
                    dates_by_state[t["from_state"]] = t["date"]

            try:
                if "testable" in dates_by_state and "speculative" in dates_by_state:
                    d1 = dates_by_state.get("speculative", dates_by_state.get("vacuous"))
                    d2 = dates_by_state["testable"]
                    if d1 and d2:
                        from datetime import date as dt
                        days = (dt.fromisoformat(d2) - dt.fromisoformat(d1)).days
                        if days >= 0:
                            vac_to_testable.append(days)
                elif "testable" in dates_by_state:
                    # Direct vacuous->testable, use era start
                    pass

                if "testable" in dates_by_state and "tested" in dates_by_state:
                    from datetime import date as dt
                    d1 = dates_by_state["testable"]
                    d2 = dates_by_state["tested"]
                    days = (dt.fromisoformat(d2) - dt.fromisoformat(d1)).days
                    if days >= 0:
                        testable_to_tested.append(days)

                for terminal in ("confirmed", "refuted", "qualified"):
                    if "tested" in dates_by_state and terminal in dates_by_state:
                        from datetime import date as dt
                        d1 = dates_by_state["tested"]
                        d2 = dates_by_state[terminal]
                        days = (dt.fromisoformat(d2) - dt.fromisoformat(d1)).days
                        if days >= 0:
                            tested_to_terminal.append(days)
            except (ValueError, TypeError):
                continue

        def _avg(lst):
            return sum(lst) / len(lst) if lst else None

        return {
            "speculative_to_testable_avg_days": _avg(vac_to_testable),
            "speculative_to_testable_count": len(vac_to_testable),
            "testable_to_tested_avg_days": _avg(testable_to_tested),
            "testable_to_tested_count": len(testable_to_tested),
            "tested_to_terminal_avg_days": _avg(tested_to_terminal),
            "tested_to_terminal_count": len(tested_to_terminal),
        }

    def get_all_claims_with_details(self) -> list[dict]:
        """Full claim data with evidence and capabilities for API."""
        with self.driver.session() as s:
            result = s.run("""
                MATCH (c:Claim)
                OPTIONAL MATCH (e:Evidence)-[:EVALUATES]->(c)
                OPTIONAL MATCH (cap:Capability)-[:ENABLES_TESTING]->(c)
                OPTIONAL MATCH (p:Paper)-[:ASSERTS]->(c)
                WITH c,
                     collect(DISTINCT {id: e.id, direction: e.direction,
                             evidence_type: e.evidence_type, strength: e.strength,
                             published_date: e.published_date}) AS evidence,
                     collect(DISTINCT {id: cap.id, name: cap.name,
                             available_date: cap.available_date}) AS capabilities,
                     collect(DISTINCT {id: p.id, title: p.title, year: p.year}) AS papers
                RETURN c.id AS id, c.subject AS subject, c.predicate AS predicate,
                       c.object AS object, c.epistemic_state AS epistemic_state,
                       c.evidence_grade AS evidence_grade,
                       c.testability_date AS testability_date,
                       c.brandolini_score AS brandolini_score,
                       c.hedging AS hedging, c.context AS context,
                       c.sample_size AS sample_size,
                       c.state_history AS state_history,
                       c.vacuous_date AS vacuous_date,
                       evidence, capabilities, papers
                ORDER BY c.id
            """)
            rows = []
            for r in result:
                d = dict(r)
                # Filter out null entries from optional matches
                d["evidence"] = [e for e in d["evidence"] if e.get("id")]
                d["capabilities"] = [c for c in d["capabilities"] if c.get("id")]
                d["papers"] = [p for p in d["papers"] if p.get("id")]
                rows.append(d)
            return rows

    def get_claim_detail(self, claim_id: str) -> dict | None:
        """Single claim with all linked evidence, papers, capabilities, and transitions."""
        with self.driver.session() as s:
            result = s.run("""
                MATCH (c:Claim {id: $claim_id})
                OPTIONAL MATCH (e:Evidence)-[:EVALUATES]->(c)
                OPTIONAL MATCH (e)-[:FROM_PAPER]->(ep:Paper)
                OPTIONAL MATCH (cap:Capability)-[:ENABLES_TESTING]->(c)
                OPTIONAL MATCH (p:Paper)-[:ASSERTS]->(c)
                WITH c,
                     collect(DISTINCT {id: e.id, direction: e.direction,
                             evidence_type: e.evidence_type, strength: e.strength,
                             published_date: e.published_date, sample_size: e.sample_size,
                             paper_id: ep.id, paper_title: ep.title}) AS evidence,
                     collect(DISTINCT {id: cap.id, name: cap.name,
                             cap_type: cap.cap_type, available_date: cap.available_date,
                             description: cap.description}) AS capabilities,
                     collect(DISTINCT {id: p.id, title: p.title, year: p.year,
                             venue: p.venue, citation_count: p.citation_count,
                             doi: p.doi}) AS papers
                RETURN c.id AS id, c.subject AS subject, c.predicate AS predicate,
                       c.object AS object, c.epistemic_state AS epistemic_state,
                       c.evidence_grade AS evidence_grade,
                       c.testability_date AS testability_date,
                       c.brandolini_score AS brandolini_score,
                       c.hedging AS hedging, c.context AS context,
                       c.metrics AS metrics, c.sample_size AS sample_size,
                       c.source_sentence AS source_sentence,
                       c.state_history AS state_history,
                       c.vacuous_date AS vacuous_date,
                       evidence, capabilities, papers
            """, claim_id=claim_id)
            record = result.single()
            if not record:
                return None
            d = dict(record)
            d["evidence"] = [e for e in d["evidence"] if e.get("id")]
            d["capabilities"] = [c for c in d["capabilities"] if c.get("id")]
            d["papers"] = [p for p in d["papers"] if p.get("id")]

            # Also fetch transitions
            trans_result = s.run("""
                MATCH (c:Claim {id: $claim_id})-[t:TRANSITION]->(c)
                RETURN t.seq AS seq, t.from_state AS from_state,
                       t.to_state AS to_state, t.date AS date,
                       t.trigger AS trigger
                ORDER BY t.seq
            """, claim_id=claim_id)
            d["transitions"] = [dict(r) for r in trans_result]
            return d

    def get_evidence_for_claims(self) -> dict[str, list[dict]]:
        """Get all evidence records grouped by claim_id. Used by transition engine."""
        with self.driver.session() as s:
            result = s.run("""
                MATCH (e:Evidence)-[:EVALUATES]->(c:Claim)
                RETURN c.id AS claim_id, e.id AS id,
                       e.published_date AS published_date,
                       e.direction AS direction,
                       e.evidence_type AS evidence_type,
                       e.strength AS strength
            """)
            evidence_by_claim: dict[str, list[dict]] = {}
            for r in result:
                d = dict(r)
                cid = d.pop("claim_id")
                evidence_by_claim.setdefault(cid, []).append(d)
            return evidence_by_claim

    def get_all_capabilities(self) -> list[dict]:
        """Get all capabilities from Neo4j."""
        with self.driver.session() as s:
            result = s.run("""
                MATCH (cap:Capability)
                RETURN cap.id AS id, cap.name AS name,
                       cap.cap_type AS cap_type,
                       cap.description AS description,
                       cap.available_date AS available_date,
                       cap.source_url AS source_url,
                       cap.event_number AS event_number
                ORDER BY cap.available_date
            """)
            return [dict(r) for r in result]
