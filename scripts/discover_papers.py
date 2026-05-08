#!/usr/bin/env python3
"""Discover seed papers for TEG via Semantic Scholar API."""
import json
import sys
import time
sys.path.insert(0, "/Users/henry/workspace/temporal-epistemic-graph")

from src.papers import search_semantic_scholar, get_paper_by_id

# Landmark papers we know about from Phase 1
KNOWN_PAPERS = [
    # Format: (identifier, description)
    ("DOI:10.1001/jama.2016.17216", "Gulshan 2016 - Diabetic retinopathy DL"),
    ("DOI:10.1001/jamainternmed.2021.3333", "Wong 2021 - Epic Sepsis Model critique"),
    ("PMID:29234806", "Rajpurkar 2017 - CheXNet"),
    ("DOI:10.1038/s41591-022-01768-9", "Pati 2022 - Federated learning brain tumor"),
    ("DOI:10.1038/s41586-023-06291-2", "Nori 2023 - GPT-4 medical capabilities"),
    ("DOI:10.1038/s41551-020-00682-w", "De Fauw 2018 - DeepMind retinal OCT"),
    ("DOI:10.1038/s41591-018-0307-0", "Esteva 2017 - Dermatologist-level skin cancer"),
    ("DOI:10.1038/s41591-020-01174-9", "McKinney 2020 - AI breast cancer screening"),
    ("DOI:10.1148/radiol.2019191293", "Ardila 2019 - Lung cancer CT screening"),
    ("DOI:10.1016/S2589-7500(20)30003-0", "Daneshjou 2021 - Dermatology AI skin tone bias"),
    ("DOI:10.1038/s41586-024-07148-y", "Tu 2024 - Med-PaLM M multimodal medical AI"),
    ("DOI:10.1038/s41591-023-02482-4", "Singhal 2023 - Med-PaLM 2"),
    ("DOI:10.1038/s41551-022-00936-9", "Tiu 2022 - CheXzero zero-shot diagnosis"),
]

# Search queries targeting diagnostic imaging AI
QUERIES = [
    "deep learning diagnostic radiology accuracy",
    "AI chest X-ray detection performance",
    "convolutional neural network medical image segmentation",
    "artificial intelligence retinal imaging diagnosis",
    "machine learning pathology classification",
    "AI skin lesion classification dermatology",
    "large language model clinical decision support",
    "federated learning medical imaging",
    "transformer medical image analysis",
    "AI mammography breast cancer detection",
    "deep learning lung nodule detection CT",
    "AI echocardiography cardiac diagnosis",
]


def main():
    all_papers = {}

    # 1. Fetch known landmark papers
    print("=== Fetching landmark papers ===")
    for pid, desc in KNOWN_PAPERS:
        print(f"  {desc}...", end=" ")
        try:
            paper = get_paper_by_id(pid)
            if paper and paper.abstract:
                all_papers[paper.id] = paper
                print(f"OK (citations: {paper.citation_count})")
            else:
                print(f"SKIP (no abstract)" if paper else "NOT FOUND")
        except Exception as e:
            print(f"ERROR: {e}")
        time.sleep(1)

    print(f"\nLandmark papers found: {len(all_papers)}")

    # 2. Search for more papers by query
    print("\n=== Searching Semantic Scholar ===")
    for query in QUERIES:
        print(f"\n  Query: '{query}'")
        try:
            results = search_semantic_scholar(query, limit=20, year_range="2017-2026")
            added = 0
            for paper in results:
                if paper.id not in all_papers and paper.abstract:
                    # Filter: must have reasonable citations or be recent
                    if paper.citation_count >= 10 or (paper.year and paper.year >= 2024):
                        all_papers[paper.id] = paper
                        added += 1
            print(f"  Found {len(results)} results, added {added} new papers")
        except Exception as e:
            print(f"  ERROR: {e}")
        time.sleep(2)

    # 3. Sort by citation count, take top 60 (will trim to 50 after review)
    sorted_papers = sorted(all_papers.values(), key=lambda p: p.citation_count, reverse=True)

    print(f"\n=== Total unique papers with abstracts: {len(sorted_papers)} ===")
    print(f"\nTop 20 by citations:")
    for i, p in enumerate(sorted_papers[:20]):
        print(f"  {i+1}. [{p.year}] {p.title[:80]}... (citations: {p.citation_count})")

    # Save all papers
    output = [p.model_dump() for p in sorted_papers[:60]]
    with open("/Users/henry/workspace/temporal-epistemic-graph/data/seed_papers.json", "w") as f:
        json.dump(output, f, indent=2)
    print(f"\nSaved {len(output)} papers to data/seed_papers.json")


if __name__ == "__main__":
    main()
