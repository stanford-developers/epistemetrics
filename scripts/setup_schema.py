#!/usr/bin/env python3
"""Initialize Neo4j schema (constraints + indexes)."""
import sys
sys.path.insert(0, "/Users/henry/workspace/temporal-epistemic-graph")

from src.graph import TEGraph

def main():
    g = TEGraph("bolt://localhost:7687", "neo4j", "***REMOVED***")
    g.setup_schema()
    print("Schema created successfully.")
    stats = g.get_stats()
    print(f"Current stats: {stats}")
    g.close()

if __name__ == "__main__":
    main()
