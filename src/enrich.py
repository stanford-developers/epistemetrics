"""Enrichment: evidence linking, Brandolini scoring, Retraction Watch cross-referencing."""
from __future__ import annotations
import csv
import io
import math
import httpx
from datetime import date
from .models import Evidence, EvidenceDirection, EvidenceType, EVIDENCE_STRENGTH


def compute_brandolini_score(
    citation_count: int,
    max_citations: int,
    evidence_strength: float,
    testability_date: str | None,
    reference_date: str = "2026-05-07",
    acceptance_period: str | None = None,
    landmark_year: int | None = None,
) -> float | None:
    """
    Compute Brandolini risk score.

    brandolini_risk = spread * (1 - evidence_strength) * validation_lag

    spread = normalized citation count [0-1]
    evidence_strength = best evidence grade [0-1]
    validation_lag = how long the claim was accepted before testing [0-1]

    For clinical claims with acceptance_period and landmark_year, validation_lag
    is based on the gap between first acceptance and the landmark trial.
    For other claims, it uses testability_recency = exp(-years_since_testable / tau).
    """
    if not testability_date:
        return None  # still vacuous, not scoreable

    # Spread: log-normalized citation count
    if max_citations > 0 and citation_count > 0:
        spread = math.log(1 + citation_count) / math.log(1 + max_citations)
    else:
        spread = 0.0

    # Validation lag
    if acceptance_period and landmark_year:
        # Parse acceptance start year (e.g., "1970-1989" -> 1970)
        try:
            start_year = int(acceptance_period.split("-")[0])
            lag_years = landmark_year - start_year
            # Normalize: 0-50+ years -> 0-1, sigmoid-like
            validation_lag = 1 - math.exp(-lag_years / 15)
        except (ValueError, IndexError):
            validation_lag = 0.5
    else:
        # Fallback: testability recency (for AI claims)
        try:
            test_date = date.fromisoformat(testability_date)
            ref_date = date.fromisoformat(reference_date)
            years_since = (ref_date - test_date).days / 365.25
            validation_lag = math.exp(-years_since / 3)
        except (ValueError, TypeError):
            validation_lag = 0.5

    score = spread * (1 - evidence_strength) * validation_lag
    return round(score, 4)


def fetch_retraction_watch_csv(limit: int = 50000) -> list[dict]:
    """
    Fetch retracted papers from Crossref Retraction Watch database.
    Uses the Crossref API with filter for retractions.
    """
    retractions = []
    url = "https://api.crossref.org/works"
    params = {
        "filter": "type:journal-article,update-type:retraction",
        "rows": min(limit, 1000),
        "select": "DOI,title,author,published-print,update-to",
        "mailto": "teg@example.com",
    }

    try:
        resp = httpx.get(url, params=params, timeout=30)
        if resp.status_code == 200:
            data = resp.json()
            for item in data.get("message", {}).get("items", []):
                doi = item.get("DOI", "")
                title = ""
                if item.get("title"):
                    title = item["title"][0] if isinstance(item["title"], list) else item["title"]
                retractions.append({
                    "doi": doi.lower(),
                    "title": title,
                })
    except Exception:
        pass

    return retractions


def check_retractions(paper_dois: list[str], retraction_dois: set[str]) -> list[str]:
    """Check which paper DOIs appear in the retraction set."""
    retracted = []
    for doi in paper_dois:
        if doi and doi.lower() in retraction_dois:
            retracted.append(doi)
    return retracted


def determine_evidence_type(context: str) -> EvidenceType:
    """Map study context string to evidence type."""
    mapping = {
        "rct": EvidenceType.RCT,
        "prospective": EvidenceType.COHORT,
        "retrospective": EvidenceType.BENCHMARK,
        "real_world": EvidenceType.COHORT,
        "in_vitro": EvidenceType.BENCHMARK,
        "simulated": EvidenceType.BENCHMARK,
    }
    return mapping.get(context, EvidenceType.BENCHMARK)


def evidence_strength_from_type(etype: EvidenceType) -> float:
    """Get default evidence strength for a type."""
    return EVIDENCE_STRENGTH.get(etype, 0.35)
