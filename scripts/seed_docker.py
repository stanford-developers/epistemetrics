#!/usr/bin/env python3
"""Seed Neo4j from Docker container. Uses /app as working directory."""
import json
import os
import sys

sys.path.insert(0, "/app")

from src.graph import TEGraph
from src.models import (
    Claim, Paper, Capability,
    EpistemicState, Predicate, Metrics,
    EvidenceType, EVIDENCE_STRENGTH,
    CapabilityType,
)
from src.enrich import compute_brandolini_score, determine_evidence_type
from src.transitions import compute_all_transitions, store_transitions_to_neo4j

NEO4J_URI = os.getenv("NEO4J_URI", "bolt://localhost:7687")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD")
if not NEO4J_PASSWORD:
    raise RuntimeError("NEO4J_PASSWORD environment variable is required")
DATA_DIR = "/app/data"


def load_papers(graph: TEGraph) -> dict[str, Paper]:
    with open(f"{DATA_DIR}/clinical_papers.json") as f:
        raw = json.load(f)
    papers = {}
    for r in raw:
        p = Paper(
            id=r["id"],
            title=r["title"],
            authors=r.get("authors", []),
            year=r["year"],
            doi=r.get("doi"),
            pmid=r.get("pmid"),
            abstract=r.get("abstract", ""),
            citation_count=r.get("citation_count", 0),
            source_url=r.get("source_url"),
        )
        graph.upsert_paper(p)
        papers[p.id] = p
    return papers


def load_claims(graph: TEGraph, papers: dict[str, Paper]) -> list[Claim]:
    with open(f"{DATA_DIR}/clinical_claims.json") as f:
        raw = json.load(f)
    claims = []
    for r in raw:
        c = Claim(
            id=r["id"],
            subject=r["subject"],
            predicate=Predicate(r["predicate"]),
            object=r["object"],
            epistemic_state=EpistemicState(r["epistemic_state"]),
            source_paper_ids=r.get("source_paper_ids", []),
            capability_deps=r.get("capability_deps", []),
            hedging=r.get("hedging"),
            study_context=r.get("study_context"),
            metrics=Metrics(**r["metrics"]) if isinstance(r.get("metrics"), dict) else None,
            testability_date=r.get("testability_date"),
            domain=r.get("domain"),
            acceptance_period=r.get("acceptance_period"),
            landmark_trial=r.get("landmark_trial"),
            landmark_year=r.get("landmark_year"),
            reversal_summary=r.get("reversal_summary"),
        )

        # Compute Brandolini score
        cites = []
        for pid in c.source_paper_ids:
            if pid in papers:
                cites.append(papers[pid].citation_count or 0)
        max_cite = max(cites) if cites else 0

        evidence_items = r.get("evidence", [])
        best_type = None
        for e in evidence_items:
            et = determine_evidence_type(e.get("study_design", ""))
            if best_type is None or EVIDENCE_STRENGTH.get(et, 0) > EVIDENCE_STRENGTH.get(best_type, 0):
                best_type = et

        best_strength = EVIDENCE_STRENGTH.get(best_type, 0.0) if best_type else 0.0
        c.brandolini_score = compute_brandolini_score(
            citation_count=max_cite,
            max_citations=5000,
            evidence_strength=best_strength,
            testability_date=c.testability_date,
        )

        graph.upsert_claim(c)
        claims.append(c)

    return claims


def load_capabilities(graph: TEGraph):
    caps_data = [
        {"id": "cap-01", "name": "Multicenter RCT Methodology", "cap_type": "method", "description": "Multicenter randomized controlled trials become standard practice for testing treatment effects", "available_date": "1962-10-10", "source_url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC1586122/"},
        {"id": "cap-02", "name": "Sepsis-1 Definition (SIRS Criteria)", "cap_type": "guideline", "description": "Standardized diagnostic criteria for sepsis enabling comparable clinical trials", "available_date": "1992-06-01", "source_url": "https://pubmed.ncbi.nlm.nih.gov/1303622/"},
        {"id": "cap-03", "name": "Drug-Eluting Stent FDA Approval", "cap_type": "regulatory", "description": "Cypher sirolimus-eluting stent approved, enabling PCI vs CABG comparisons", "available_date": "2003-04-24", "source_url": "https://www.fda.gov/"},
        {"id": "cap-04", "name": "ARDS Definition (AECC 1994)", "cap_type": "guideline", "description": "Standardized ARDS diagnostic criteria for clinical trials", "available_date": "1994-01-01", "source_url": "https://pubmed.ncbi.nlm.nih.gov/8205831/"},
        {"id": "cap-05", "name": "Cochrane Collaboration + Meta-Analysis Standards", "cap_type": "method", "description": "Systematic review methodology and evidence synthesis standards", "available_date": "1993-01-01", "source_url": "https://www.cochrane.org/"},
        {"id": "cap-06", "name": "JNC VI Hypertension Guidelines", "cap_type": "guideline", "description": "Standardized blood pressure treatment targets and thresholds", "available_date": "1997-11-01", "source_url": "https://pubmed.ncbi.nlm.nih.gov/9386136/"},
        {"id": "cap-07", "name": "HbA1c Standardization + Large Diabetes RCTs", "cap_type": "method", "description": "NGSP standardization enables comparable glycemic control trials", "available_date": "1996-01-01", "source_url": "https://ngsp.org/"},
        {"id": "cap-08", "name": "ICP Monitoring Protocols + Neurocritical Care RCTs", "cap_type": "method", "description": "Intracranial pressure monitoring enables traumatic brain injury treatment trials", "available_date": "1996-01-01", "source_url": "https://pubmed.ncbi.nlm.nih.gov/8632296/"},
        {"id": "cap-09", "name": "FFR (Fractional Flow Reserve) Technology", "cap_type": "diagnostic", "description": "Physiological measurement of coronary stenosis significance", "available_date": "1996-01-01", "source_url": "https://pubmed.ncbi.nlm.nih.gov/8641315/"},
        {"id": "cap-10", "name": "Lovastatin FDA Approval (First Statin)", "cap_type": "regulatory", "description": "First HMG-CoA reductase inhibitor, enabling statin outcome trials", "available_date": "1987-09-01", "source_url": "https://www.fda.gov/"},
        {"id": "cap-11", "name": "Combination Antiretroviral Therapy (HAART)", "cap_type": "method", "description": "Protease inhibitor triple therapy transforms HIV from fatal to chronic disease", "available_date": "1996-01-01", "source_url": "https://aidsinfo.nih.gov/"},
        {"id": "cap-12", "name": "PAC (Swan-Ganz) Catheter Widespread Adoption", "cap_type": "diagnostic", "description": "Pulmonary artery catheterization for hemodynamic monitoring in ICU", "available_date": "1970-01-01", "source_url": "https://pubmed.ncbi.nlm.nih.gov/5416840/"},
        {"id": "cap-13", "name": "Continuous Glucose Monitoring", "cap_type": "diagnostic", "description": "Real-time glucose tracking enables intensive glycemic control studies", "available_date": "1999-06-01", "source_url": "https://www.fda.gov/"},
        {"id": "cap-14", "name": "CONSORT Statement (RCT Reporting Standards)", "cap_type": "guideline", "description": "Standardized reporting checklist for randomized trials", "available_date": "1996-08-01", "source_url": "https://www.consort-statement.org/"},
        {"id": "cap-15", "name": "Tamoxifen FDA Approval for Breast Cancer", "cap_type": "regulatory", "description": "First targeted endocrine therapy for breast cancer", "available_date": "1977-12-01", "source_url": "https://www.fda.gov/"},
        {"id": "cap-16", "name": "Mammography Screening Programs", "cap_type": "infrastructure", "description": "Population-level breast cancer screening infrastructure", "available_date": "1976-01-01", "source_url": "https://www.cancer.gov/"},
        {"id": "cap-17", "name": "PSA Test FDA Approval", "cap_type": "diagnostic", "description": "Prostate-specific antigen blood test for cancer screening", "available_date": "1986-01-01", "source_url": "https://www.fda.gov/"},
        {"id": "cap-18", "name": "CT Scan Widespread Clinical Adoption", "cap_type": "diagnostic", "description": "Non-invasive organ visualization; 200+ scanners in USA by 1978", "available_date": "1975-01-01", "source_url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC8555965/"},
        {"id": "cap-19", "name": "Pulse Oximetry Standard of Care", "cap_type": "diagnostic", "description": "Non-invasive continuous oxygen saturation monitoring", "available_date": "1987-01-01", "source_url": "https://pubmed.ncbi.nlm.nih.gov/3296854/"},
        {"id": "cap-20", "name": "WHI Infrastructure (National Multi-Site Trial)", "cap_type": "infrastructure", "description": "40-center, 160K-women trial infrastructure for HRT studies", "available_date": "1993-01-01", "source_url": "https://www.nhlbi.nih.gov/science/womens-health-initiative-whi"},
        {"id": "cap-21", "name": "Arthroscopic Surgery Standardization", "cap_type": "method", "description": "Minimally invasive joint surgery techniques and training standards", "available_date": "1980-01-01", "source_url": "https://pubmed.ncbi.nlm.nih.gov/7380209/"},
        {"id": "cap-22", "name": "Sentinel Lymph Node Biopsy Technique", "cap_type": "method", "description": "Targeted lymph node sampling replacing complete dissection", "available_date": "1994-01-01", "source_url": "https://pubmed.ncbi.nlm.nih.gov/8040684/"},
        {"id": "cap-23", "name": "EEG Monitoring for Brain Death", "cap_type": "diagnostic", "description": "Electroencephalographic criteria for brain death determination", "available_date": "1968-01-01", "source_url": "https://jamanetwork.com/journals/jama/article-abstract/340177"},
        {"id": "cap-24", "name": "Fluoroquinolone Antibiotics", "cap_type": "regulatory", "description": "Broad-spectrum antibiotics enabling prophylactic regimen studies", "available_date": "1986-01-01", "source_url": "https://www.fda.gov/"},
        {"id": "cap-25", "name": "tPA FDA Approval for Stroke", "cap_type": "regulatory", "description": "Tissue plasminogen activator for acute ischemic stroke thrombolysis", "available_date": "1996-06-01", "source_url": "https://www.fda.gov/"},
        {"id": "cap-26", "name": "MRI Clinical Adoption", "cap_type": "diagnostic", "description": "Non-invasive soft tissue imaging for diagnosis and trial endpoints", "available_date": "1984-01-01", "source_url": "https://www.fda.gov/"},
        {"id": "cap-27", "name": "Tocolytic Agents (Ritodrine FDA Approval)", "cap_type": "regulatory", "description": "First FDA-approved tocolytic for preterm labor management", "available_date": "1980-01-01", "source_url": "https://www.fda.gov/"},
        {"id": "cap-28", "name": "Intravenous Immunoglobulin (IVIG) Therapy", "cap_type": "method", "description": "Polyclonal antibody therapy for immune-mediated conditions", "available_date": "1981-01-01", "source_url": "https://www.fda.gov/"},
    ]
    for c in caps_data:
        cap = Capability(
            id=c["id"],
            name=c["name"],
            cap_type=CapabilityType(c["cap_type"]),
            description=c["description"],
            available_date=c["available_date"],
            source_url=c.get("source_url"),
        )
        graph.upsert_capability(cap)


def main():
    print("Connecting to Neo4j...")
    graph = TEGraph(NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD)

    print("Clearing existing data...")
    graph.clear_all()

    print("Loading papers...")
    papers = load_papers(graph)
    print(f"  {len(papers)} papers loaded")

    print("Loading claims + evidence...")
    claims = load_claims(graph, papers)
    print(f"  {len(claims)} claims loaded")

    print("Loading capabilities...")
    load_capabilities(graph)
    print("  28 capabilities loaded")

    print("Computing transitions...")
    with open(f"{DATA_DIR}/clinical_claims.json") as f:
        claims_raw = json.load(f)

    # Load capabilities as Capability objects
    raw_caps = graph.get_all_capabilities()
    caps_lookup = {}
    for cd in raw_caps:
        cap = Capability(
            id=cd["id"], name=cd["name"],
            cap_type=CapabilityType(cd["cap_type"]),
            description=cd["description"],
            available_date=cd["available_date"],
            source_url=cd.get("source_url"),
            event_number=cd.get("event_number"),
        )
        caps_lookup[cap.id] = cap

    # Evidence (empty for clinical dataset, but API requires it)
    evidence_by_claim = graph.get_evidence_for_claims()

    transitions = compute_all_transitions(claims_raw, caps_lookup, evidence_by_claim)
    store_transitions_to_neo4j(graph, transitions)
    print(f"  Transitions computed for {len(transitions)} claims")

    graph.close()
    print("Done!")


if __name__ == "__main__":
    main()
