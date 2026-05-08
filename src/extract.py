"""LLM-based claim extraction from PubMed abstracts."""
from __future__ import annotations
import json
import anthropic
from .models import ExtractedClaim, Predicate, Hedging, StudyContext, Metrics

EXTRACTION_PROMPT = """You are extracting structured biomedical AI claims from a paper abstract.

A "claim" is a specific, empirically testable assertion about an AI/ML system's performance or capability in clinical medicine. Focus on diagnostic imaging AI claims.

For each claim found, extract:
1. **subject**: The AI system or method (e.g., "deep learning model", "ResNet-50", "CheXNet")
2. **predicate**: One of: DIAGNOSES, PREDICTS, DETECTS, SEGMENTS, CLASSIFIES, MATCHES_PERFORMANCE_OF, OUTPERFORMS, TREATS, REDUCES, ENABLES
3. **object**: What the claim is about (e.g., "diabetic retinopathy", "lung nodules", "radiologist accuracy")
4. **hedging**: How confident the claim is: definitive, likely, potentially, may, preliminary
5. **context**: Study type: in_vitro, retrospective, prospective, rct, real_world, simulated
6. **metrics**: Any reported numbers (sensitivity, specificity, auc, accuracy, f1, dice)
7. **sample_size**: Number of cases/images/patients if stated
8. **source_sentence**: The key sentence(s) making this claim

Rules:
- Only extract empirically testable claims. Skip vague future predictions ("AI will someday...").
- A single abstract may contain 0-5 claims. Return empty list if no testable claims found.
- Prefer specific claims over broad ones.
- If metrics are reported, always include them.
- The predicate must be from the allowed set above.

Return a JSON array of claims. Example:
[
  {
    "subject": "deep learning model",
    "predicate": "DETECTS",
    "object": "pneumonia",
    "hedging": "potentially",
    "context": "retrospective",
    "metrics": {"sensitivity": 0.942, "specificity": 0.918},
    "sample_size": 10000,
    "source_sentence": "Our model achieved 94.2% sensitivity and 91.8% specificity for pneumonia detection."
  }
]

Return ONLY valid JSON. No commentary outside the JSON array."""


def extract_claims_from_abstract(
    abstract: str,
    title: str,
    client: anthropic.Anthropic,
    model: str = "claude-sonnet-4-20250514",
) -> list[ExtractedClaim]:
    """Extract structured claims from a paper abstract via LLM."""
    if not abstract or not abstract.strip():
        return []

    msg = client.messages.create(
        model=model,
        max_tokens=2048,
        messages=[{
            "role": "user",
            "content": f"Paper title: {title}\n\nAbstract:\n{abstract}\n\nExtract all testable clinical AI claims from this abstract."
        }],
        system=EXTRACTION_PROMPT,
    )

    text = msg.content[0].text.strip()
    # Handle markdown code blocks
    if text.startswith("```"):
        text = text.split("\n", 1)[1]
        if text.endswith("```"):
            text = text[:-3]
        text = text.strip()

    try:
        raw = json.loads(text)
    except json.JSONDecodeError:
        return []

    claims = []
    for item in raw:
        try:
            # Normalize predicate
            pred = item.get("predicate", "").upper()
            if pred not in [p.value for p in Predicate]:
                continue

            # Normalize hedging
            hedge = item.get("hedging", "definitive").lower()
            if hedge not in [h.value for h in Hedging]:
                hedge = "definitive"

            # Normalize context
            ctx = item.get("context", "retrospective").lower()
            if ctx not in [c.value for c in StudyContext]:
                ctx = "retrospective"

            # Parse metrics
            raw_metrics = item.get("metrics")
            metrics = None
            if raw_metrics and isinstance(raw_metrics, dict):
                metrics = Metrics(**{k: v for k, v in raw_metrics.items()
                                     if k in Metrics.model_fields})

            claims.append(ExtractedClaim(
                subject=item["subject"],
                predicate=Predicate(pred),
                object=item["object"],
                hedging=Hedging(hedge),
                context=StudyContext(ctx),
                metrics=metrics,
                sample_size=item.get("sample_size"),
                source_sentence=item.get("source_sentence"),
            ))
        except (KeyError, ValueError):
            continue

    return claims
