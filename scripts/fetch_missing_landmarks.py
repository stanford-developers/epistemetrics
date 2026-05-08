#!/usr/bin/env python3
"""Fetch landmark papers that were missing from initial search."""
import json
import sys
import time
sys.path.insert(0, "/Users/henry/workspace/temporal-epistemic-graph")

from src.papers import search_semantic_scholar, get_paper_by_id

# Papers we need to find (search by title since DOI/PMID failed)
MISSING = [
    "Development and Validation of a Deep Learning Algorithm for Detection of Diabetic Retinopathy",
    "External Validation of a Widely Implemented Proprietary Sepsis Prediction Model",
    "CheXNet: Radiologist-Level Pneumonia Detection on Chest X-Rays",
    "Dermatologist-level classification of skin cancer with deep neural networks",
    "International evaluation of an AI system for breast cancer screening",
    "Federated learning enables big data for rare cancer histology",
    "Towards Expert Level Medical Question Answering with Large Language Models",
    "AI in health and medicine",
    "Attention U-Net: Learning Where to Look for the Pancreas",
    "nnU-Net: a self-configuring method for deep learning-based biomedical image segmentation",
    "A survey on deep learning in medical image analysis",
    "End-to-end lung cancer screening with three-dimensional deep learning on low-dose chest computed tomography",
    "Classification of skin lesions using dermoscopy ISIC challenge",
    "Deep learning for chest radiograph diagnosis",
    "Artificial intelligence in retinal imaging diabetic retinopathy",
    "TransUNet: Transformers Make Strong Encoders for Medical Image Segmentation",
]

def main():
    # Load existing papers
    with open("/Users/henry/workspace/temporal-epistemic-graph/data/seed_papers.json") as f:
        existing = json.load(f)
    existing_ids = {p["id"] for p in existing}
    print(f"Existing papers: {len(existing)}")

    new_papers = []
    for title in MISSING:
        print(f"\nSearching: {title[:60]}...")
        try:
            results = search_semantic_scholar(title, limit=5, year_range="2015-2026")
            for p in results:
                if p.id not in existing_ids and p.abstract:
                    print(f"  Found: [{p.year}] {p.title[:70]}... (cit: {p.citation_count})")
                    new_papers.append(p.model_dump())
                    existing_ids.add(p.id)
                    break
            else:
                print(f"  Not found or no abstract")
        except Exception as e:
            print(f"  ERROR: {e}")
        time.sleep(2)

    # Merge and save
    all_papers = existing + new_papers
    # Sort by citations
    all_papers.sort(key=lambda p: p.get("citation_count", 0), reverse=True)

    with open("/Users/henry/workspace/temporal-epistemic-graph/data/seed_papers.json", "w") as f:
        json.dump(all_papers, f, indent=2)
    print(f"\nTotal papers after supplement: {len(all_papers)}")
    print(f"Added {len(new_papers)} new papers")


if __name__ == "__main__":
    main()
