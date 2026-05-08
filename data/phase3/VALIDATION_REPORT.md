# Phase 3: Validation Report

**Date:** 2026-05-07
**Pipeline:** `scripts/phase3_scoring.py`

## Validation Summary

| Check | Target | Result | Status |
|-------|--------|--------|--------|
| All claims scored | 50+ with Brandolini scores | 68 | PASS |
| Full lifecycle claims | 5+ vacuous->testable->tested->terminal | 10 | PASS |
| Face validity | Known problematic claims in top-10 | 2 found (claim-lc03, claim-lc05) | PASS |
| Scoring stability | Top-10 overlap >=60% across tau variants | 90-100% | PASS |
| Transition coverage | All claims have transitions | 68/68 | PASS |
| Capability linkage | 10+ capabilities linked | 12 | PASS |

**Result: 6/6 checks passed.**

## Brandolini Risk Ranking (Top 10)

| Rank | ID | Subject | Score | Citations | Evidence | Testable |
|------|-----|---------|-------|-----------|----------|----------|
| 1 | claim-lc03 | GPT-4 | 0.2229 | 4,103 | 0.35 | 2023-03-14 |
| 2 | claim-lc06 | AI pathology reports | 0.2014 | 2,010 | 0.35 | 2023-03-01 |
| 3 | claim-10 | CheXzero | 0.1107 | 471 | 0.35 | 2022-01-01 |
| 4 | claim-09 | CheXzero | 0.0596 | 471 | 0.65 | 2022-01-01 |
| 5 | claim-16 | Echocardiography AI | 0.0357 | 220 | 0.35 | 2019-01-01 |
| 6 | claim-17 | Echocardiography AI | 0.0357 | 220 | 0.35 | 2019-01-01 |
| 7 | claim-01 | Swin-Unet | 0.0335 | 4,890 | 0.35 | 2017-06-12 |
| 8 | claim-02 | Swin-Unet | 0.0335 | 4,890 | 0.35 | 2017-06-12 |
| 9 | claim-lc05 | Transformer architectures | 0.0335 | 4,890 | 0.35 | 2017-06-12 |
| 10 | claim-lc01 | Deep learning DR | 0.0317 | 471 | 0.35 | 2018-04-01 |

### Interpretation

The top-ranked claim (GPT-4 clinical diagnosis, score 0.2229) is the highest Brandolini risk because:
- **High spread**: 4,103 citations, widely cited in clinical AI literature
- **Weak evidence**: evidence grade 0.35 (benchmark-level, no prospective validation)
- **Recent testability**: became testable 2023-03-14, high recency factor

This matches domain knowledge. GPT-4's clinical claims are heavily cited but only validated in retrospective/simulated settings, not prospective clinical trials.

## Sensitivity Analysis

| Tau (decay rate) | Top-10 Overlap with Baseline (tau=3.0) |
|------------------|---------------------------------------|
| 1.5 (fast decay) | 90% (9/10) |
| 2.0 | 100% (10/10) |
| 5.0 | 100% (10/10) |
| 10.0 (slow decay) | 90% (9/10) |

**Conclusion:** Ranking is stable across parameter variations. The top claims consistently appear regardless of how aggressively we discount older claims.

## Lifecycle Completeness

| Metric | Count | % |
|--------|-------|---|
| Total claims | 68 | 100% |
| Reached testable | 68 | 100% |
| Reached tested | 67 | 98.5% |
| Reached terminal (confirmed/refuted/qualified) | 10 | 14.7% |
| Full lifecycle (vacuous -> ... -> terminal) | 10 | 14.7% |

10 claims have complete lifecycles, exceeding the 5-claim target. The 14.7% terminal rate reflects the real state of the field: most diagnostic imaging AI claims have been tested but not definitively confirmed or refuted through independent prospective validation.

## Sector Analysis

| Sector | Claims | Avg Brandolini | Max Brandolini | % Validated |
|--------|--------|---------------|---------------|-------------|
| radiology | 32 | 0.0119 | 0.1107 | 9.4% |
| general | 12 | 0.0294 | 0.2229 | 33.3% |
| ophthalmology | 9 | 0.0124 | 0.0317 | 22.2% |
| cardiology | 4 | 0.0269 | 0.0357 | 0.0% |
| dermatology | 4 | 0.0114 | 0.0134 | 0.0% |
| pathology | 4 | 0.0534 | 0.2014 | 25.0% |
| oncology | 2 | 0.0051 | 0.0061 | 0.0% |
| genomics | 1 | 0.0031 | 0.0031 | 0.0% |

Key finding: Pathology has the highest average Brandolini score (0.0534), driven by high-citation papers with benchmark-only evidence. Radiology has the most claims (32) but low validation rate (9.4%).

## Brandolini Gap by Subdomain

| Subdomain | Claims Produced | Claims Validated | Gap Ratio |
|-----------|----------------|-----------------|-----------|
| SEGMENTS | 17 | 1 | 17.0 |
| DETECTS | 12 | 1 | 12.0 |
| OUTPERFORMS | 11 | 1 | 11.0 |
| CLASSIFIES | 8 | 0 | inf |
| MATCHES_PERFORMANCE_OF | 6 | 4 | 1.5 |
| ENABLES | 5 | 1 | 5.0 |
| PREDICTS | 5 | 1 | 5.0 |
| DIAGNOSES | 4 | 1 | 4.0 |

The CLASSIFIES predicate has infinite gap: 8 claims produced, 0 validated. SEGMENTS has the widest absolute gap (16 unvalidated claims).

## Capability Impact

| Rank | Capability | Date | Claims Unlocked | Tested <1y | <2y | <5y |
|------|-----------|------|----------------|-----------|-----|-----|
| 1 | AlexNet | 2012-09-01 | 45 | 0 | 0 | 0 |
| 2 | U-Net | 2015-05-01 | 23 | 0 | 0 | 10 |
| 3 | Transformer Architecture | 2017-06-12 | 11 | 0 | 0 | 4 |
| 4 | NIH ChestX-ray14 | 2017-01-01 | 6 | 0 | 2 | 4 |
| 5 | IDx-DR FDA Clearance | 2018-04-01 | 3 | 0 | 0 | 1 |

AlexNet unlocked 45 claims but none were tested within 5 years of its release (2012), reflecting the typical multi-year lag between capability availability and clinical validation.

## Zombie Claims

No zombie claims detected. None of the 60 papers in our dataset appear in the Retraction Watch database (1,000 DOIs checked). This is expected for curated high-citation papers but would be a valuable signal at scale.

## Feasibility Jump Rate (key years)

| Year | -> Testable | -> Tested | -> Terminal | Total |
|------|-----------|---------|-----------|-------|
| 2012 | 25 | 0 | 0 | 45 |
| 2015 | 18 | 0 | 0 | 23 |
| 2017 | 14 | 0 | 0 | 17 |
| 2020 | 1 | 16 | 2 | 19 |
| 2022 | 2 | 16 | 3 | 22 |
| 2024 | 0 | 7 | 3 | 10 |

Three major capability waves made claims testable: AlexNet (2012, 25 claims), U-Net (2015, 18 claims), and Transformers (2017, 14 claims). Testing activity peaked in 2020 and 2022 as researchers caught up with newly testable claims.

## Files Generated

| File | Description |
|------|-------------|
| `brandolini_scores.json` | All 68 claims with old/new scores, delta, components |
| `domain_analysis.json` | Feasibility jump rate, gap analysis, sector stats, capability impact, lifecycle completeness |
| `sensitivity_analysis.json` | Tau variant rankings and overlap metrics |
| `validation_report.json` | Machine-readable validation check results |
| `zombie_claims.json` | Empty (no zombies detected) |
| `VALIDATION_REPORT.md` | This document |
