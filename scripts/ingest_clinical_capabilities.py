#!/usr/bin/env python3
"""Ingest clinical research capability milestones into Neo4j."""
import sys
sys.path.insert(0, "/Users/henry/workspace/temporal-epistemic-graph")

from src.graph import TEGraph
from src.models import Capability, CapabilityType

CAPABILITIES = [
    # Regulatory milestones
    Capability(id="cap-01", name="Multicenter RCT Methodology",
               cap_type=CapabilityType.METHOD,
               description="Multicenter randomized controlled trials become standard practice for testing treatment effects",
               available_date="1962-10-10",
               source_url="https://pmc.ncbi.nlm.nih.gov/articles/PMC4101807/",
               event_number=1),

    Capability(id="cap-02", name="Sepsis-1 Definition (SIRS Criteria)",
               cap_type=CapabilityType.GUIDELINE,
               description="First consensus definition: SIRS criteria + suspected infection; standardized sepsis identification across ICUs",
               available_date="1992-01-01",
               source_url="https://www.sccm.org/clinical-resources/sepsis-definitions",
               event_number=2),

    Capability(id="cap-03", name="Drug-Eluting Stent FDA Approval",
               cap_type=CapabilityType.DIAGNOSTIC,
               description="Sirolimus-eluting Cypher stent approved; enabled testing DES vs BMS and PCI strategy trials",
               available_date="2003-04-01",
               source_url="https://en.wikipedia.org/wiki/Drug-eluting_stent",
               event_number=3),

    Capability(id="cap-04", name="ARDS Definition (AECC 1994)",
               cap_type=CapabilityType.GUIDELINE,
               description="Standardized ARDS diagnostic criteria enabling comparable trial populations",
               available_date="1994-01-01",
               source_url="https://pubmed.ncbi.nlm.nih.gov/22797452/",
               event_number=4),

    Capability(id="cap-05", name="Cochrane Collaboration + Meta-Analysis Standards",
               cap_type=CapabilityType.METHOD,
               description="Systematic methodology for evidence synthesis across multiple RCTs",
               available_date="1993-01-01",
               source_url="https://pmc.ncbi.nlm.nih.gov/articles/PMC4219183/",
               event_number=5),

    Capability(id="cap-06", name="JNC VI Hypertension Guidelines",
               cap_type=CapabilityType.GUIDELINE,
               description="Introduced prehypertension category and refined risk stratification for BP treatment",
               available_date="1997-01-01",
               source_url="https://pmc.ncbi.nlm.nih.gov/articles/PMC9746526/",
               event_number=6),

    Capability(id="cap-07", name="HbA1c Standardization + Large Diabetes RCTs",
               cap_type=CapabilityType.METHOD,
               description="Glycated hemoglobin assay standardization enabled comparable diabetes control trials",
               available_date="1984-01-01",
               source_url="https://www.nejm.org/doi/full/10.1056/NEJM199309303291401",
               event_number=7),

    Capability(id="cap-08", name="ICP Monitoring Protocols + Neurocritical Care RCTs",
               cap_type=CapabilityType.METHOD,
               description="Standardized intracranial pressure monitoring enabling TBI intervention trials",
               available_date="1995-01-01",
               source_url="https://www.nejm.org/doi/full/10.1056/NEJMoa1102077",
               event_number=8),

    Capability(id="cap-09", name="FFR (Fractional Flow Reserve) Technology",
               cap_type=CapabilityType.DIAGNOSTIC,
               description="Intracoronary pressure wire measurement enabling physiology-guided PCI decisions",
               available_date="1996-01-01",
               source_url="https://www.nejm.org/doi/full/10.1056/NEJMoa0807611",
               event_number=9),

    Capability(id="cap-10", name="Lovastatin FDA Approval (First Statin)",
               cap_type=CapabilityType.REGULATORY,
               description="First HMG-CoA reductase inhibitor; enabled lipid-lowering hypothesis testing",
               available_date="1987-09-01",
               source_url="https://www.acs.org/education/whatischemistry/landmarks/merck.html",
               event_number=10),

    Capability(id="cap-11", name="CONSORT Statement",
               cap_type=CapabilityType.METHOD,
               description="Standardized RCT reporting; endorsed by 600+ journals; enabled transparent evidence appraisal",
               available_date="1996-01-01",
               source_url="https://pmc.ncbi.nlm.nih.gov/articles/PMC6398298/",
               event_number=11),

    Capability(id="cap-12", name="ClinicalTrials.gov Launch",
               cap_type=CapabilityType.INFRASTRUCTURE,
               description="Public trial registry; >500K trials registered; transparency in registration and results",
               available_date="2000-02-29",
               source_url="https://clinicaltrials.gov",
               event_number=12),

    Capability(id="cap-13", name="Troponin Cardiac Biomarker Clinical Use",
               cap_type=CapabilityType.DIAGNOSTIC,
               description="cTnT assay approved; troponin established as gold-standard MI detection by 2000 ESC/ACC",
               available_date="1995-01-01",
               source_url="https://academic.oup.com/cardiovascres/article/113/14/1708/4158239",
               event_number=13),

    Capability(id="cap-14", name="Sepsis-3 Definition (qSOFA/SOFA)",
               cap_type=CapabilityType.GUIDELINE,
               description="Revised sepsis definition using organ dysfunction scoring; eliminated 'severe sepsis'",
               available_date="2016-01-01",
               source_url="https://pmc.ncbi.nlm.nih.gov/articles/PMC4968574/",
               event_number=14),

    Capability(id="cap-15", name="ARDS Berlin Definition with Severity Staging",
               cap_type=CapabilityType.GUIDELINE,
               description="Revised ARDS definition with mild/moderate/severe categories; mortality-validated staging",
               available_date="2012-06-01",
               source_url="https://pubmed.ncbi.nlm.nih.gov/22797452/",
               event_number=15),

    Capability(id="cap-16", name="TNM Cancer Staging System",
               cap_type=CapabilityType.GUIDELINE,
               description="Unified international cancer staging enabling cross-institutional outcome comparison",
               available_date="1968-01-01",
               source_url="https://en.wikipedia.org/wiki/TNM_staging_system",
               event_number=16),

    Capability(id="cap-17", name="ACC/AHA 2017 Hypertension Guidelines",
               cap_type=CapabilityType.GUIDELINE,
               description="Lowered hypertension threshold from 140/90 to 130/80 mmHg; expanded at-risk population",
               available_date="2017-11-01",
               source_url="https://www.ahajournals.org/doi/10.1161/hyp.0000000000000065",
               event_number=17),

    Capability(id="cap-18", name="CT Scan Widespread Clinical Adoption",
               cap_type=CapabilityType.DIAGNOSTIC,
               description="Non-invasive organ visualization; 200+ scanners in USA by 1978",
               available_date="1975-01-01",
               source_url="https://pmc.ncbi.nlm.nih.gov/articles/PMC8555965/",
               event_number=18),

    Capability(id="cap-19", name="MRI Clinical Introduction",
               cap_type=CapabilityType.DIAGNOSTIC,
               description="Soft tissue imaging without ionizing radiation; commercially available 1980s",
               available_date="1980-01-01",
               source_url="https://en.wikipedia.org/wiki/History_of_magnetic_resonance_imaging",
               event_number=19),

    Capability(id="cap-20", name="FDA Accelerated Approval (Subpart H)",
               cap_type=CapabilityType.REGULATORY,
               description="Expedited approval based on surrogate endpoints for serious conditions",
               available_date="1992-01-01",
               source_url="https://www.fda.gov/drugs/nda-and-bla-approvals/accelerated-approval-program",
               event_number=20),

    Capability(id="cap-21", name="Pragmatic Trial Methodology",
               cap_type=CapabilityType.METHOD,
               description="Real-world effectiveness testing with RCT rigor; >600 pragmatic trials conducted 1977-2017",
               available_date="2005-01-01",
               source_url="https://www.nejm.org/doi/full/10.1056/NEJMra1510059",
               event_number=21),

    Capability(id="cap-22", name="High-Sensitivity Troponin Assays",
               cap_type=CapabilityType.DIAGNOSTIC,
               description="Ultra-rapid MI rule-out within 1-3 hours; FDA approved 2017",
               available_date="2017-01-01",
               source_url="https://www.tctmd.com/news/first-high-sensitivity-troponin-assay-finally-comes-united-states",
               event_number=22),

    Capability(id="cap-23", name="Point-of-Care Ultrasound (POCUS)",
               cap_type=CapabilityType.DIAGNOSTIC,
               description="Portable bedside ultrasound; FAST protocol for trauma; real-time assessment",
               available_date="2000-01-01",
               source_url="https://pmc.ncbi.nlm.nih.gov/articles/PMC10771967/",
               event_number=23),

    Capability(id="cap-24", name="Adaptive Trial Design Standards",
               cap_type=CapabilityType.METHOD,
               description="FDA guidance enabling trial modifications based on interim evidence; improved efficiency",
               available_date="2004-01-01",
               source_url="https://pmc.ncbi.nlm.nih.gov/articles/PMC10260347/",
               event_number=24),

    Capability(id="cap-25", name="UK Biobank",
               cap_type=CapabilityType.INFRASTRUCTURE,
               description="500K participant prospective biobank with genotyping, imaging, and outcomes; 30+ year follow-up",
               available_date="2010-01-01",
               source_url="https://en.wikipedia.org/wiki/UK_Biobank",
               event_number=25),

    Capability(id="cap-26", name="MIMIC-III ICU Database",
               cap_type=CapabilityType.INFRASTRUCTURE,
               description="Deidentified ICU data from BIDMC; 40K+ patients; free access for retrospective validation",
               available_date="2015-01-01",
               source_url="https://www.nature.com/articles/s41597-022-01899-x",
               event_number=26),

    Capability(id="cap-27", name="PCR Clinical Diagnostics",
               cap_type=CapabilityType.DIAGNOSTIC,
               description="Kary Mullis PCR invention (1983); clinical adoption 1990s; molecular pathogen detection",
               available_date="1990-01-01",
               source_url="https://en.wikipedia.org/wiki/Kary_Mullis",
               event_number=27),

    Capability(id="cap-28", name="Sentinel Lymph Node Biopsy Technique",
               cap_type=CapabilityType.METHOD,
               description="Minimally invasive lymph node assessment enabling de-escalation of axillary surgery",
               available_date="1994-01-01",
               source_url="https://jamanetwork.com/journals/jama/fullarticle/2653737",
               event_number=28),
]


def main():
    g = TEGraph("bolt://localhost:7687", "neo4j", "***REMOVED***")
    for cap in CAPABILITIES:
        g.upsert_capability(cap)
        print(f"  Ingested: [{cap.available_date}] {cap.name}")
    print(f"\nIngested {len(CAPABILITIES)} capabilities.")
    stats = g.get_stats()
    print(f"Graph stats: {stats}")
    g.close()


if __name__ == "__main__":
    main()
