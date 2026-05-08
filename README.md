# Temporal Epistemic Graph

A knowledge graph that tracks biomedical claims through an epistemic lifecycle, detecting when previously untestable assertions become falsifiable and scoring their validation risk.

## Motivation

Many biomedical claims are empirically vacuous when first asserted: the technology, data, or methods to test them don't yet exist. "Transformer architectures outperform CNNs for medical image segmentation" was unfalsifiable before Vision Transformers were proposed for medical imaging in 2020. Once the requisite capabilities arrive, these claims become testable, but there's often a severe lag between a claim being produced and being validated.

This project cross-references a **claims layer** against a **capabilities timeline** to detect **feasibility transitions**: the moment a previously untestable claim becomes empirically testable. No existing system does this.

### Background: Epistemetrics

Nicholas Rescher coined the term "epistemetrics" in 2006 (Cambridge University Press) as the quantitative study of how knowledge grows and changes. It's broader than scientometrics (which counts papers and citations) because it asks not just "how much was published" but "how much do we actually know, and how confident should we be?" The concept has remained largely theoretical. This project is an attempt to operationalize it for biomedical AI claims.

Existing tools occupy adjacent spaces: CiteSpace and VOSviewer do citation analysis and co-citation clustering; SciFact (Allen AI) verifies individual claims against abstracts; BEL (Biological Expression Language) captures contradictory biological findings. But none track *when* a claim became testable or measure the gap between claim production and validation.

## Epistemic Lifecycle Model

Every claim is tracked through 8 states:

```
                  capability
                  transition
  vacuous ─────────────────> speculative
                                  │
                            study designed /
                            dataset released
                                  │
                                  v
                             testable
                                  │
                            evidence published
                                  │
                                  v
                              tested
                             /   |   \
                            /    |    \
                           v     v     v
                    confirmed qualified refuted
                                        │
                                   still cited?
                                        │
                                        v
                                  zombie (flag)

  Any state ── retraction notice ──> retracted
```

**Key distinction:** Logically vacuous claims ("AI will eventually cure cancer") are unfalsifiable by construction and filtered out. Empirically vacuous claims ("AI matches radiologist accuracy on chest X-ray") are falsifiable in principle but untestable until specific capabilities exist. The latter are the interesting cases.

## Brandolini Risk Score

Brandolini's Law (the "bullshit asymmetry principle") says the energy to refute a false claim is an order of magnitude larger than the energy to produce it. In biomedicine, a single preprint can assert "drug X treats condition Y," but refuting it requires an RCT with IRB approval, multi-site enrollment, years of follow-up, and statistical rigor.

The Brandolini risk score surfaces claims that are widely cited, weakly supported, and recently testable:

```
brandolini_risk = spread * (1 - evidence_strength) * testability_recency

where:
  spread              = normalized citation count                    [0-1]
  evidence_strength   = max evidence strength for the claim         [0-1]
  testability_recency = exp(-years_since_testable / tau)            [0-1]
```

## Dataset

The prototype dataset focuses on **diagnostic imaging AI** (radiology, ophthalmology, pathology, dermatology):

| Entity | Count |
|--------|-------|
| Claims | 68 |
| Papers | 60 |
| Evidence records | 103 |
| Capabilities | 28 |
| ENABLES_TESTING edges | 88 |
| TRANSITION edges | 174 |

### Key Findings

**Capability impact:** AlexNet (2012) unlocked 45 claims. U-Net (2015) unlocked 23. Transformer (2017) unlocked 11.

**Validation lag:** In 2012, the ratio of claims produced to claims validated was 25:1. It took until 2023 for the field to reach a ratio below 1:1.

**Lifecycle velocity:** Average time from speculative to testable: 3.3 years. From testable to tested: 6.1 years.

**Top Brandolini risks:**
1. GPT-4 for clinical diagnosis (4,103 citations, weak real-world evidence, testable since 2023)
2. AI-generated pathology reports (2,010 citations, benchmark-only evidence, testable since 2024)

## Architecture

```
PubMed Abstracts ────> LLM Extraction ────> Claims
                             │
Semantic Scholar API ───> Citation Data ───> Evidence Records
                             │
OpenAlex API ──────────> Temporal Trends ──> Topic Evolution
                             │
FDA + Model Releases ──> Capabilities ────> Feasibility Triggers
                             │
                        Neo4j Graph
                             │
                   ┌─────────┴─────────┐
                   │                   │
             FastAPI Server       Next.js Frontend
             (14 endpoints)       (4 interactive views)
```

### Backend (Python)

- **Neo4j 5 Community** for graph storage
- **FastAPI** server with 14 endpoints (claims, stats, Brandolini ranking, timeline, transitions, lifecycle analysis, sector analysis, capability impact)
- **Semantic Scholar API** for paper discovery and citation counts
- **Crossref/Retraction Watch** for zombie claim detection
- Pydantic models, structured claim extraction pipeline

### Frontend (Next.js 16)

Four interactive views:

| View | Route | Tech | Description |
|------|-------|------|-------------|
| Knowledge Frontier Sphere | `/` | Three.js | Deformable icosahedron colored by sector, displaced by claim density, animated across years |
| Claim Timeline | `/timeline` | D3.js | Swimlane chart of 68 claims with 28 capability events as vertical markers |
| Brandolini Triage | `/triage` | TanStack React Table | Sortable/filterable table of all claims ranked by Brandolini risk, with CSV export |
| Graph Explorer | `/graph` | D3.js | Force-directed graph of claims, capabilities, and their relationships |

All views support click-to-detail panels showing full claim lifecycle, evidence records, linked papers, and capability dependencies.

## Quick Start

### Prerequisites

- Python 3.11+
- Node.js 20+
- Docker (for Neo4j)

### 1. Start Neo4j

```bash
cd /path/to/temporal-epistemic-graph
docker compose up -d
```

Neo4j will be available at `http://localhost:7474` (browser) and `bolt://localhost:7687`.

### 2. Ingest Data

```bash
pip install -e .
python scripts/ingest_all.py        # Papers, claims, evidence -> Neo4j
python scripts/ingest_capabilities.py # Capabilities timeline
python scripts/compute_transitions.py # Lifecycle transitions + analysis
python scripts/phase3_scoring.py      # Brandolini scoring + validation
```

### 3. Start API Server

```bash
python -m uvicorn src.api:app --port 8000 --reload
```

API docs at `http://localhost:8000/docs`.

### 4. Start Frontend

```bash
cd frontend
npm install
npm run dev -- -p 3001
```

Dashboard at `http://localhost:3001`.

## API Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | Health check |
| `GET /api/claims` | List claims (filter by state, predicate, min Brandolini) |
| `GET /api/claims/{id}` | Full claim detail with evidence, papers, capabilities, transitions |
| `GET /api/stats` | Counts, state distribution, predicate distribution |
| `GET /api/brandolini` | Risk ranking with limit and min_score params |
| `GET /api/timeline` | Claims with state history and capabilities (for D3 swimlane) |
| `GET /api/capabilities` | Capabilities sorted by date with claim counts |
| `GET /api/analysis/transitions` | Transitions per year |
| `GET /api/analysis/gap` | Brandolini gap (production vs. validation per year) |
| `GET /api/sphere` | Claims by subdomain sector with aggregates |
| `GET /api/lifecycles` | Claims with full lifecycle (min_transitions filter) |
| `GET /api/analysis/sectors` | Per-sector analysis with Brandolini stats |
| `GET /api/analysis/capability-impact` | Capabilities ranked with testing velocity |
| `GET /api/analysis/lifecycle-completeness` | Lifecycle statistics |

## Project Structure

```
temporal-epistemic-graph/
├── src/
│   ├── models.py          # Pydantic models (Claim, Evidence, Capability, enums)
│   ├── graph.py            # Neo4j CRUD + Cypher queries
│   ├── papers.py           # Semantic Scholar API client
│   ├── extract.py          # LLM-based claim extraction pipeline
│   ├── enrich.py           # Brandolini scoring, evidence typing, Retraction Watch
│   ├── transitions.py      # State transition engine (lifecycle computation)
│   ├── analysis.py         # Temporal analysis (gap rates, capability impact, velocity)
│   ├── scoring.py          # Enhanced scoring, zombie detection, sensitivity analysis
│   └── api.py              # FastAPI server (14 endpoints)
├── scripts/
│   ├── ingest_all.py       # Main pipeline: papers -> claims -> evidence -> Neo4j
│   ├── ingest_capabilities.py
│   ├── compute_transitions.py
│   ├── phase3_scoring.py   # Full scoring pipeline with validation
│   ├── discover_papers.py
│   ├── fetch_retractions.py
│   └── quality_report.py
├── data/
│   ├── claims.json         # 68 curated claims
│   ├── seed_papers.json    # 60 papers with abstracts and citations
│   ├── analysis_report.md  # Phase 3 analysis tables
│   └── phase3/             # Scoring outputs, sensitivity analysis, validation
├── frontend/               # Next.js 16 dashboard
│   └── src/
│       ├── app/            # App Router pages (sphere, timeline, triage, graph)
│       ├── components/     # Sphere, Timeline, TriageTable, GraphExplorer, Nav, ClaimDetailPanel
│       └── lib/            # API client, types, constants
├── docker-compose.yml      # Neo4j 5 Community
└── pyproject.toml
```

## Custom Predicate Ontology

Since SemMedDB's predicates don't cover AI-specific claims (and SemMedDB was deprecated Dec 2024), the project uses a custom set:

| Predicate | Example |
|-----------|---------|
| DIAGNOSES | "DL model DIAGNOSES diabetic retinopathy" |
| PREDICTS | "Model PREDICTS 30-day mortality" |
| DETECTS | "AI DETECTS pulmonary nodules" |
| SEGMENTS | "U-Net SEGMENTS brain tumors" |
| CLASSIFIES | "CNN CLASSIFIES skin lesions" |
| MATCHES_PERFORMANCE_OF | "AI MATCHES radiologist" |
| OUTPERFORMS | "Model OUTPERFORMS dermatologist" |
| TREATS | "Digital therapeutic TREATS insomnia" |
| REDUCES | "AI triage REDUCES wait time" |
| ENABLES | "Federated learning ENABLES multi-site training" |

## References

- Rescher, N. (2006). *Epistemetrics*. Cambridge University Press.
- Wong, A. et al. (2021). External Validation of a Widely Implemented Proprietary Sepsis Prediction Model. *JAMA Internal Medicine*. [doi:10.1001/jamainternmed.2021.2626](https://jamanetwork.com/journals/jamainternalmedicine/fullarticle/2781307)
- CAST Investigators (1989). Preliminary Report: Effect of Encainide and Flecainide on Mortality in a Randomized Trial of Arrhythmia Suppression after Myocardial Infarction. *NEJM*. [doi:10.1056/NEJM198908103210629](https://www.nejm.org/doi/abs/10.1056/NEJM198908103210629)

## License

Apache 2.0
