"""Paper discovery via Semantic Scholar and PubMed APIs."""
from __future__ import annotations
import time
import httpx
from .models import Paper

S2_BASE = "https://api.semanticscholar.org/graph/v1"
S2_FIELDS = "paperId,title,authors,year,venue,externalIds,abstract,citationCount,influentialCitationCount,url"

PUBMED_SEARCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
PUBMED_FETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"


def search_semantic_scholar(
    query: str,
    limit: int = 100,
    year_range: str = "2017-2026",
    api_key: str | None = None,
) -> list[Paper]:
    """Search Semantic Scholar for papers matching query."""
    headers = {}
    if api_key:
        headers["x-api-key"] = api_key

    papers = []
    offset = 0
    while offset < limit:
        batch = min(100, limit - offset)
        resp = httpx.get(
            f"{S2_BASE}/paper/search",
            params={
                "query": query,
                "limit": batch,
                "offset": offset,
                "fields": S2_FIELDS,
                "year": year_range,
            },
            headers=headers,
            timeout=30,
        )
        if resp.status_code == 429:
            time.sleep(5)
            continue
        resp.raise_for_status()
        data = resp.json()
        for item in data.get("data", []):
            ext = item.get("externalIds") or {}
            authors = [a.get("name", "") for a in (item.get("authors") or [])]
            papers.append(Paper(
                id=item["paperId"],
                title=item.get("title", ""),
                authors=authors,
                year=item.get("year"),
                venue=item.get("venue"),
                doi=ext.get("DOI"),
                pmid=ext.get("PubMed"),
                abstract=item.get("abstract"),
                citation_count=item.get("citationCount", 0),
                influential_citation_count=item.get("influentialCitationCount", 0),
                url=item.get("url"),
            ))
        if len(data.get("data", [])) < batch:
            break
        offset += batch
        time.sleep(1)  # rate limit

    return papers


def get_paper_by_id(
    paper_id: str,
    api_key: str | None = None,
) -> Paper | None:
    """Get a single paper by Semantic Scholar ID, DOI, or PMID."""
    headers = {}
    if api_key:
        headers["x-api-key"] = api_key

    resp = httpx.get(
        f"{S2_BASE}/paper/{paper_id}",
        params={"fields": S2_FIELDS},
        headers=headers,
        timeout=30,
    )
    if resp.status_code == 404:
        return None
    if resp.status_code == 429:
        time.sleep(5)
        return get_paper_by_id(paper_id, api_key)
    resp.raise_for_status()
    item = resp.json()
    ext = item.get("externalIds") or {}
    authors = [a.get("name", "") for a in (item.get("authors") or [])]
    return Paper(
        id=item["paperId"],
        title=item.get("title", ""),
        authors=authors,
        year=item.get("year"),
        venue=item.get("venue"),
        doi=ext.get("DOI"),
        pmid=ext.get("PubMed"),
        abstract=item.get("abstract"),
        citation_count=item.get("citationCount", 0),
        influential_citation_count=item.get("influentialCitationCount", 0),
        url=item.get("url"),
    )


def get_related_papers(
    paper_id: str,
    api_key: str | None = None,
    limit: int = 10,
) -> list[Paper]:
    """Get papers that cite or are cited by a given paper."""
    headers = {}
    if api_key:
        headers["x-api-key"] = api_key

    papers = []
    for direction in ["citations", "references"]:
        resp = httpx.get(
            f"{S2_BASE}/paper/{paper_id}/{direction}",
            params={"fields": S2_FIELDS, "limit": limit},
            headers=headers,
            timeout=30,
        )
        if resp.status_code == 429:
            time.sleep(5)
            continue
        if resp.status_code != 200:
            continue
        for item in resp.json().get("data", []):
            cited = item.get("citingPaper" if direction == "citations" else "citedPaper")
            if not cited or not cited.get("paperId"):
                continue
            ext = cited.get("externalIds") or {}
            authors = [a.get("name", "") for a in (cited.get("authors") or [])]
            papers.append(Paper(
                id=cited["paperId"],
                title=cited.get("title", ""),
                authors=authors,
                year=cited.get("year"),
                venue=cited.get("venue"),
                doi=ext.get("DOI"),
                pmid=ext.get("PubMed"),
                abstract=cited.get("abstract"),
                citation_count=cited.get("citationCount", 0),
                influential_citation_count=cited.get("influentialCitationCount", 0),
                url=cited.get("url"),
            ))
        time.sleep(1)

    return papers
