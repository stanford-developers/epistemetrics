#!/usr/bin/env python3
"""Ingest capabilities timeline from Phase 1 into Neo4j."""
import sys
sys.path.insert(0, "/Users/henry/workspace/temporal-epistemic-graph")

from src.graph import TEGraph
from src.models import Capability, CapabilityType

# From capabilities-timeline.md
CAPABILITIES = [
    Capability(id="cap-01", name="AlexNet", cap_type=CapabilityType.MODEL,
               description="AlexNet wins ImageNet, transfer learning for medical imaging feasible",
               available_date="2012-09-01",
               source_url="https://en.wikipedia.org/wiki/AlexNet", event_number=1),
    Capability(id="cap-02", name="U-Net", cap_type=CapabilityType.METHOD,
               description="Precise medical segmentation with limited training data",
               available_date="2015-05-01",
               source_url="https://arxiv.org/abs/1505.04597", event_number=2),
    Capability(id="cap-03", name="Visual Attention Mechanisms", cap_type=CapabilityType.METHOD,
               description="Interpretable feature importance in medical images",
               available_date="2015-06-01",
               source_url="https://arxiv.org/abs/1502.03044", event_number=3),
    Capability(id="cap-04", name="NIH ChestX-ray14", cap_type=CapabilityType.DATASET,
               description="First large-scale chest X-ray dataset (112K images, 14 labels)",
               available_date="2017-01-01",
               source_url="https://nihcc.app.box.com/v/ChestXray-NIHCC", event_number=4),
    Capability(id="cap-05", name="Transformer Architecture", cap_type=CapabilityType.METHOD,
               description="Attention Is All You Need: foundation for all clinical LLMs",
               available_date="2017-06-12",
               source_url="https://arxiv.org/abs/1706.03762", event_number=5),
    Capability(id="cap-06", name="CheXNet", cap_type=CapabilityType.MODEL,
               description="First AI matching radiologists on chest X-ray pneumonia detection",
               available_date="2017-11-14",
               source_url="https://arxiv.org/abs/1711.05225", event_number=6),
    Capability(id="cap-07", name="IDx-DR FDA Clearance", cap_type=CapabilityType.REGULATORY,
               description="First FDA-cleared autonomous AI diagnostic (diabetic retinopathy)",
               available_date="2018-04-01",
               source_url="https://www.accessdata.fda.gov/cdrh_docs/reviews/DEN180001.pdf", event_number=7),
    Capability(id="cap-08", name="BERT", cap_type=CapabilityType.MODEL,
               description="Domain-specific clinical NLP via transfer learning",
               available_date="2018-10-01",
               source_url="https://arxiv.org/abs/1810.04805", event_number=8),
    Capability(id="cap-09", name="CheXpert Dataset", cap_type=CapabilityType.DATASET,
               description="224K chest X-rays with uncertainty labels for weakly-supervised training",
               available_date="2019-01-21",
               source_url="https://arxiv.org/abs/1901.07031", event_number=9),
    Capability(id="cap-10", name="FDA AI/ML Regulatory Framework", cap_type=CapabilityType.REGULATORY,
               description="PCCPs enable continuous learning medical devices",
               available_date="2019-04-01",
               source_url="https://www.fda.gov/medical-devices/software-medical-device-samd/artificial-intelligence-and-machine-learning-aiml-software-medical-device", event_number=10),
    Capability(id="cap-11", name="MIMIC-IV v0.3", cap_type=CapabilityType.DATASET,
               description="EHR outcome prediction benchmarking with ICU data",
               available_date="2020-01-01",
               source_url="https://physionet.org/content/mimiciv/", event_number=11),
    Capability(id="cap-12", name="PathVQA Dataset", cap_type=CapabilityType.DATASET,
               description="32K QA pairs on pathology images for visual question answering",
               available_date="2020-03-07",
               source_url="https://arxiv.org/abs/2003.10286", event_number=12),
    Capability(id="cap-13", name="MedQA Dataset", cap_type=CapabilityType.DATASET,
               description="12.7K USMLE questions for standardized medical LLM reasoning benchmark",
               available_date="2020-01-01",
               source_url="https://github.com/jind11/MedQA", event_number=13),
    Capability(id="cap-14", name="PubMedBERT", cap_type=CapabilityType.MODEL,
               description="High-performance biomedical NLP from 21GB PubMed corpus",
               available_date="2021-01-01",
               source_url="https://huggingface.co/microsoft/BiomedNLP-PubMedBERT-base-uncased-abstract-fulltext", event_number=14),
    Capability(id="cap-15", name="CheXzero", cap_type=CapabilityType.MODEL,
               description="Zero-shot diagnosis from chest X-rays without labeled data",
               available_date="2022-01-01",
               source_url="https://www.nature.com/articles/s41551-022-00936-9", event_number=15),
    Capability(id="cap-16", name="Med-PaLM v1", cap_type=CapabilityType.MODEL,
               description="First LLM passing medical exam threshold (67.6% USMLE)",
               available_date="2022-05-01",
               source_url="https://arxiv.org/abs/2212.13138", event_number=16),
    Capability(id="cap-17", name="MIMIC-IV v2.0", cap_type=CapabilityType.DATASET,
               description="Updated ICU cohort with contemporary clinical patterns",
               available_date="2022-06-01",
               source_url="https://www.nature.com/articles/s41597-022-01899-x", event_number=17),
    Capability(id="cap-18", name="ChatGPT (GPT-3.5)", cap_type=CapabilityType.MODEL,
               description="Consumer-grade medical LLM interaction capability",
               available_date="2022-11-30",
               source_url="https://openai.com/blog/chatgpt", event_number=18),
    Capability(id="cap-19", name="GPT-4 (Multimodal)", cap_type=CapabilityType.MODEL,
               description="Joint text + imaging clinical reasoning capability",
               available_date="2023-03-14",
               source_url="https://openai.com/research/gpt-4", event_number=19),
    Capability(id="cap-20", name="Med-PaLM 2", cap_type=CapabilityType.MODEL,
               description="Exceeds expert clinician on standardized exams (86.5% USMLE)",
               available_date="2023-03-01",
               source_url="https://arxiv.org/abs/2305.09617", event_number=20),
    Capability(id="cap-21", name="BiomedCLIP (PMC-15M)", cap_type=CapabilityType.MODEL,
               description="Open biomedical vision-language foundation model",
               available_date="2023-03-01",
               source_url="https://arxiv.org/abs/2303.00915", event_number=21),
    Capability(id="cap-22", name="Llama 2", cap_type=CapabilityType.MODEL,
               description="Open-source LLM for local clinical deployment (7B/13B/70B)",
               available_date="2023-07-18",
               source_url="https://about.fb.com/news/2023/07/llama-2/", event_number=22),
    Capability(id="cap-23", name="FDA AI/ML Clearances 2020 (105 devices)", cap_type=CapabilityType.REGULATORY,
               description="105 AI/ML devices cleared in 2020, cumulative ~315",
               available_date="2020-12-31", event_number=23),
    Capability(id="cap-24", name="FDA AI/ML Clearances 2021 (108 devices)", cap_type=CapabilityType.REGULATORY,
               description="108 AI/ML devices cleared in 2021, 76% radiology, cumulative ~423",
               available_date="2021-12-31", event_number=24),
    Capability(id="cap-25", name="FDA AI/ML Clearances 2022 (91 devices)", cap_type=CapabilityType.REGULATORY,
               description="91 AI/ML devices cleared in 2022, cumulative ~514",
               available_date="2022-12-31", event_number=25),
    Capability(id="cap-26", name="FDA AI/ML Clearances 2023 (221 devices)", cap_type=CapabilityType.REGULATORY,
               description="221 AI/ML devices cleared in 2023, +143% explosion, cumulative ~735",
               available_date="2023-12-31", event_number=26),
    Capability(id="cap-27", name="FDA AI/ML Clearances 2024 (253 devices)", cap_type=CapabilityType.REGULATORY,
               description="253 AI/ML devices cleared in 2024, PCCPs adopted (10%), cumulative ~988",
               available_date="2024-12-31", event_number=27),
    Capability(id="cap-28", name="FDA AI/ML Clearances 2025 (295 devices)", cap_type=CapabilityType.REGULATORY,
               description="295 AI/ML devices cleared in 2025, record year, cumulative 1,451",
               available_date="2025-12-31", event_number=28),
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
