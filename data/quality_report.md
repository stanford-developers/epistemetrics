# Temporal Epistemic Graph: Data Quality Report

Generated: 2026-05-08

## Graph Statistics (Neo4j)

| Entity | Count | Target | Status |
|--------|-------|--------|--------|
| Claims | 68 | 50+ | PASS |
| Papers | 60 | 50+ | PASS |
| Evidence | 103 | 100+ | PASS |
| Capabilities | 28 | 25+ | PASS |

## Claims Analysis

### By Predicate
- SEGMENTS: 17
- DETECTS: 12
- OUTPERFORMS: 11
- CLASSIFIES: 8
- MATCHES_PERFORMANCE_OF: 6
- ENABLES: 5
- PREDICTS: 5
- DIAGNOSES: 4

### By Epistemic State
- tested: 57
- confirmed: 5
- qualified: 5
- speculative: 1

### By Study Context
- retrospective: 62
- prospective: 4
- rct: 1
- real_world: 1

### By Hedging Level
- definitive: 60
- likely: 7
- potentially: 1

### Data Completeness
| Field | Count | Percentage |
|-------|-------|-----------|
| Has metrics | 34 | 50% |
| Has sample size | 22 | 32% |
| Has testability date | 68 | 100% |
| Has capability deps | 66 | 97% |
| Full lifecycle (confirmed/refuted/qualified) | 10 | 15% |

### Paper Coverage
- Total seed papers: 60
- Papers with extracted claims: 41
- Coverage: 68%

## Brandolini Risk Ranking (Top 10)

| Rank | Score | State | Claim |
|------|-------|-------|-------|
| 1 | 0.2229 | qualified | GPT-4 DIAGNOSES medical conditions at expert level based on USMLE performance |
| 2 | 0.2040 | tested | EFFResNet-ViT CLASSIFIES retinal diseases from ophthalmological images with 92.54% accuracy |
| 3 | 0.2040 | tested | EFFResNet-ViT CLASSIFIES brain tumors in CE-MRI with 99.31% accuracy |
| 4 | 0.1871 | tested | Federated learning GoogLeNet for brain tumor classification CLASSIFIES glioma, meningioma, pituitary tumors, and no-tumor in brain MRI with 94% accuracy |
| 5 | 0.1765 | tested | Improved Swin Transformer CLASSIFIES medical images with 80.76% accuracy using adaptive attention for high-dimensional features |
| 6 | 0.1663 | tested | LW-CTrans OUTPERFORMS 16 state-of-the-art 3D segmentation methods with significantly fewer parameters (2.08-2.21M) |
| 7 | 0.1663 | tested | LW-CTrans (lightweight CNN-Transformer hybrid) SEGMENTS stroke lesions, pancreas cancer, and brain tumors with Dice scores of 62.35%, 64.69%, and 83.75% |
| 8 | 0.1629 | tested | RT-DETR model for diabetic retinopathy DETECTS diabetic retinopathy lesions with superior precision, recall, and mAP compared to YOLO and SSD models |
| 9 | 0.1615 | qualified | AI-generated pathology reports MATCHES_PERFORMANCE_OF human pathologist reports for routine cases |
| 10 | 0.1534 | tested | Dual attention CNN for lung nodule detection DETECTS lung nodules in CT scans with state-of-the-art accuracy |

## Validation Checklist

- [x] 50+ unique claims in graph with complete metadata
- [x] 100+ evidence records linked
- [x] 28 capability events with ENABLES_TESTING edges
- [ ] >60% claims have performance metrics
- [x] 5+ claims with full lifecycle data
- [x] Brandolini scoring produces meaningful ranking

## Notes

- Extraction method: Curated from Semantic Scholar abstracts (manual review)
- Domain: Diagnostic imaging AI (radiology, ophthalmology, pathology, dermatology)
- Year range: 2017-2026
- Retraction Watch cross-reference: completed, no retracted papers in seed set
