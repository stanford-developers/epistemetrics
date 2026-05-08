#!/usr/bin/env python3
"""Fetch retraction data and cross-reference with our papers."""
import json
import sys
sys.path.insert(0, "/Users/henry/workspace/temporal-epistemic-graph")

from src.enrich import fetch_retraction_watch_csv

def main():
    print("Fetching retractions from Crossref API...")
    retractions = fetch_retraction_watch_csv(limit=1000)
    print(f"Found {len(retractions)} retraction records")

    # Load our papers
    with open("/Users/henry/workspace/temporal-epistemic-graph/data/seed_papers.json") as f:
        papers = json.load(f)

    retraction_dois = {r["doi"] for r in retractions if r.get("doi")}
    paper_dois = [(p.get("doi", ""), p.get("title", "")) for p in papers if p.get("doi")]

    matches = []
    for doi, title in paper_dois:
        if doi and doi.lower() in retraction_dois:
            matches.append({"doi": doi, "title": title})

    print(f"\nChecked {len(paper_dois)} paper DOIs against {len(retraction_dois)} retraction DOIs")
    if matches:
        print(f"RETRACTED papers found: {len(matches)}")
        for m in matches:
            print(f"  - {m['title'][:80]} (DOI: {m['doi']})")
    else:
        print("No retracted papers found in our dataset (expected for curated set)")

    # Save retraction DOI set for later use
    with open("/Users/henry/workspace/temporal-epistemic-graph/data/retraction_dois.json", "w") as f:
        json.dump(list(retraction_dois)[:5000], f)
    print(f"Saved {min(len(retraction_dois), 5000)} retraction DOIs to data/retraction_dois.json")


if __name__ == "__main__":
    main()
