"""State Transition Engine: computes claim lifecycle transitions from capability and evidence data."""
from __future__ import annotations
from datetime import date
from .models import EpistemicState, Capability


# Era-appropriate vacuous start dates by claim testability year.
# Claims with very early testability get an earlier vacuous date.
ERA_DEFAULTS = {
    "pre-2015": "2010-01-01",
    "2015-2018": "2014-01-01",
    "2019-2021": "2017-01-01",
    "2022-2024": "2020-01-01",
    "2025+": "2023-01-01",
}


def _era_start(testability_date_str: str | None) -> str:
    """Pick an era-appropriate vacuous start date based on testability year."""
    if not testability_date_str:
        return "2010-01-01"
    try:
        year = date.fromisoformat(testability_date_str).year
    except ValueError:
        return "2010-01-01"

    if year < 2015:
        return ERA_DEFAULTS["pre-2015"]
    elif year <= 2018:
        return ERA_DEFAULTS["2015-2018"]
    elif year <= 2021:
        return ERA_DEFAULTS["2019-2021"]
    elif year <= 2024:
        return ERA_DEFAULTS["2022-2024"]
    else:
        return ERA_DEFAULTS["2025+"]


def compute_testability_date(
    capability_deps: list[str],
    capabilities_lookup: dict[str, Capability],
) -> str | None:
    """
    Compute when a claim becomes testable: the date when ALL required
    capabilities are available (max of available_dates).

    Returns None if there are no deps or any dep is missing from the lookup.
    """
    if not capability_deps:
        return None

    dates = []
    for cap_id in capability_deps:
        cap = capabilities_lookup.get(cap_id)
        if cap is None:
            return None  # unknown dependency
        dates.append(cap.available_date)

    if not dates:
        return None

    # Return the latest (max) date -- all deps must be available
    return max(dates)


def compute_first_capability_date(
    capability_deps: list[str],
    capabilities_lookup: dict[str, Capability],
) -> tuple[str | None, str | None]:
    """
    Return (date, cap_id) of the FIRST capability dep to become available.
    This marks the transition from vacuous to speculative.
    """
    if not capability_deps:
        return None, None

    earliest_date = None
    earliest_cap = None
    for cap_id in capability_deps:
        cap = capabilities_lookup.get(cap_id)
        if cap is None:
            continue
        if earliest_date is None or cap.available_date < earliest_date:
            earliest_date = cap.available_date
            earliest_cap = cap_id

    return earliest_date, earliest_cap


def compute_last_capability_date(
    capability_deps: list[str],
    capabilities_lookup: dict[str, Capability],
) -> tuple[str | None, str | None]:
    """
    Return (date, cap_id) of the LAST capability dep to become available.
    This marks the transition from speculative to testable.
    """
    if not capability_deps:
        return None, None

    latest_date = None
    latest_cap = None
    for cap_id in capability_deps:
        cap = capabilities_lookup.get(cap_id)
        if cap is None:
            continue
        if latest_date is None or cap.available_date > latest_date:
            latest_date = cap.available_date
            latest_cap = cap_id

    return latest_date, latest_cap


def build_state_history(
    claim_id: str,
    epistemic_state: str,
    capability_deps: list[str],
    capabilities_lookup: dict[str, Capability],
    testability_date: str | None,
    evidence_records: list[dict] | None = None,
) -> list[dict]:
    """
    Reconstruct the full lifecycle state_history for a claim.

    Each transition: {from_state, to_state, date, trigger}

    Lifecycle: vacuous -> speculative -> testable -> tested -> confirmed/refuted/qualified

    Parameters:
        claim_id: claim identifier
        epistemic_state: current epistemic state string
        capability_deps: list of capability IDs this claim depends on
        capabilities_lookup: dict cap_id -> Capability
        testability_date: computed testability date (or from JSON)
        evidence_records: list of dicts with 'id', 'published_date', 'direction'
    """
    history = []
    evidence_records = evidence_records or []

    # 1. Determine vacuous start date
    vacuous_date = _era_start(testability_date)

    # 2. Speculative transition: when FIRST capability dep appears
    first_cap_date, first_cap_id = compute_first_capability_date(
        capability_deps, capabilities_lookup
    )

    # 3. Testable transition: when ALL capability deps are available
    last_cap_date, last_cap_id = compute_last_capability_date(
        capability_deps, capabilities_lookup
    )

    # If no capability deps, claim might already be testable (e.g., non-AI claims)
    has_deps = bool(capability_deps)

    # Build transitions in order

    # Claims with no deps skip speculative and go directly from vacuous.
    # They use their testability_date from the JSON as-is.

    if has_deps and first_cap_date and last_cap_date:
        # Only add speculative if first != last (multiple deps)
        if first_cap_date < last_cap_date:
            # vacuous -> speculative
            history.append({
                "from_state": EpistemicState.VACUOUS.value,
                "to_state": EpistemicState.SPECULATIVE.value,
                "date": first_cap_date,
                "trigger": first_cap_id,
            })
            # speculative -> testable
            history.append({
                "from_state": EpistemicState.SPECULATIVE.value,
                "to_state": EpistemicState.TESTABLE.value,
                "date": last_cap_date,
                "trigger": last_cap_id,
            })
        else:
            # Single dep or all deps available same date: vacuous -> testable
            history.append({
                "from_state": EpistemicState.VACUOUS.value,
                "to_state": EpistemicState.TESTABLE.value,
                "date": first_cap_date,
                "trigger": first_cap_id,
            })
    elif not has_deps and testability_date:
        # No capability deps but has testability date (non-AI claims like echocardiography)
        history.append({
            "from_state": EpistemicState.VACUOUS.value,
            "to_state": EpistemicState.TESTABLE.value,
            "date": testability_date,
            "trigger": None,
        })

    # Tested transition: when first evidence is published
    current_state = EpistemicState(epistemic_state)
    terminal_states = {
        EpistemicState.TESTED, EpistemicState.CONFIRMED,
        EpistemicState.REFUTED, EpistemicState.QUALIFIED, EpistemicState.RETRACTED,
    }

    dated_evidence = []
    if evidence_records:
        dated_evidence = [
            e for e in evidence_records if e.get("published_date")
        ]
        dated_evidence.sort(key=lambda e: e["published_date"])

    if current_state in terminal_states:
        if dated_evidence:
            first_evidence = dated_evidence[0]
            prev_state = EpistemicState.TESTABLE.value
            if history:
                prev_state = history[-1]["to_state"]

            history.append({
                "from_state": prev_state,
                "to_state": EpistemicState.TESTED.value,
                "date": first_evidence["published_date"],
                "trigger": first_evidence["id"],
            })
        elif testability_date:
            # No evidence records but claim is tested/terminal.
            # Use testability_date as the tested date (lifecycle claims with no papers).
            prev_state = EpistemicState.TESTABLE.value
            if history:
                prev_state = history[-1]["to_state"]
            history.append({
                "from_state": prev_state,
                "to_state": EpistemicState.TESTED.value,
                "date": testability_date,
                "trigger": None,
            })

    # Terminal state transition: confirmed/refuted/qualified
    final_states = {
        EpistemicState.CONFIRMED, EpistemicState.REFUTED,
        EpistemicState.QUALIFIED,
    }
    if current_state in final_states:
        if dated_evidence:
            # Use the latest evidence date for the terminal transition
            latest_evidence = dated_evidence[-1]
            terminal_trigger = latest_evidence

            # Try to find evidence matching the direction
            direction_map = {
                EpistemicState.CONFIRMED: "supports",
                EpistemicState.REFUTED: "refutes",
                EpistemicState.QUALIFIED: "qualifies",
            }
            target_direction = direction_map.get(current_state)
            matching = [
                e for e in dated_evidence
                if e.get("direction") == target_direction
            ]
            if matching:
                terminal_trigger = matching[-1]

            history.append({
                "from_state": EpistemicState.TESTED.value,
                "to_state": current_state.value,
                "date": terminal_trigger["published_date"],
                "trigger": terminal_trigger["id"],
            })
        elif testability_date:
            # No evidence but claim reached terminal state (lifecycle claims).
            # Use testability_date as the terminal transition date.
            history.append({
                "from_state": EpistemicState.TESTED.value,
                "to_state": current_state.value,
                "date": testability_date,
                "trigger": None,
            })

    return history


def compute_all_transitions(
    claims_data: list[dict],
    capabilities_lookup: dict[str, Capability],
    evidence_by_claim: dict[str, list[dict]],
) -> list[dict]:
    """
    Compute transitions for all claims.

    Parameters:
        claims_data: raw claim dicts (from JSON or Neo4j)
        capabilities_lookup: cap_id -> Capability object
        evidence_by_claim: claim_id -> list of evidence dicts

    Returns:
        list of dicts, one per claim, with:
            - claim_id
            - computed_testability_date
            - state_history (list of transitions)
            - vacuous_date (era start)
            - current_state
    """
    results = []

    for claim in claims_data:
        claim_id = claim["id"]
        capability_deps = claim.get("capability_deps", [])
        epistemic_state = claim.get("epistemic_state", "vacuous")

        # Compute testability from capabilities
        computed_testability = compute_testability_date(
            capability_deps, capabilities_lookup
        )

        # Fall back to JSON testability_date if no deps
        testability = computed_testability or claim.get("testability_date")

        # Get evidence for this claim
        evidence = evidence_by_claim.get(claim_id, [])

        # Build state history
        state_history = build_state_history(
            claim_id=claim_id,
            epistemic_state=epistemic_state,
            capability_deps=capability_deps,
            capabilities_lookup=capabilities_lookup,
            testability_date=testability,
            evidence_records=evidence,
        )

        vacuous_date = _era_start(testability)

        results.append({
            "claim_id": claim_id,
            "computed_testability_date": computed_testability,
            "effective_testability_date": testability,
            "state_history": state_history,
            "vacuous_date": vacuous_date,
            "current_state": epistemic_state,
            "capability_deps": capability_deps,
        })

    return results


def store_transitions_to_neo4j(graph, transitions: list[dict]):
    """
    Update Neo4j with computed state histories and create TRANSITION edges.

    Parameters:
        graph: TEGraph instance
        transitions: output from compute_all_transitions
    """
    with graph.driver.session() as session:
        for t in transitions:
            claim_id = t["claim_id"]
            testability = t["effective_testability_date"]
            history_str = str(t["state_history"])

            # Update claim node with computed data
            session.run("""
                MATCH (c:Claim {id: $claim_id})
                SET c.state_history = $state_history,
                    c.testability_date = $testability_date,
                    c.vacuous_date = $vacuous_date
            """,
                claim_id=claim_id,
                state_history=history_str,
                testability_date=testability,
                vacuous_date=t["vacuous_date"],
            )

            # Remove existing TRANSITION edges for this claim
            session.run("""
                MATCH (c:Claim {id: $claim_id})-[r:TRANSITION]->()
                DELETE r
            """, claim_id=claim_id)

            session.run("""
                MATCH ()-[r:TRANSITION]->(c:Claim {id: $claim_id})
                DELETE r
            """, claim_id=claim_id)

            # Create TRANSITION relationship edges
            for i, trans in enumerate(t["state_history"]):
                session.run("""
                    MATCH (c:Claim {id: $claim_id})
                    CREATE (c)-[:TRANSITION {
                        seq: $seq,
                        from_state: $from_state,
                        to_state: $to_state,
                        date: $date,
                        trigger: $trigger
                    }]->(c)
                """,
                    claim_id=claim_id,
                    seq=i,
                    from_state=trans["from_state"],
                    to_state=trans["to_state"],
                    date=trans["date"],
                    trigger=trans.get("trigger"),
                )
