"use client";

import { useEffect, useState } from "react";
import Nav from "@/components/Nav";
import ClaimDetailPanel from "@/components/ClaimDetailPanel";
import SectorPanel from "@/components/SectorPanel";
import KnowledgeFrontier from "@/components/KnowledgeFrontier";
import { api } from "@/lib/api";
import type { SphereClaimEntry } from "@/lib/types";

export default function FrontierPage() {
  const [selectedClaim, setSelectedClaim] = useState<string | null>(null);
  const [selectedSector, setSelectedSector] = useState<string | null>(null);
  const [sectorYear, setSectorYear] = useState(2026);
  const [claims, setClaims] = useState<SphereClaimEntry[]>([]);

  // Fetch all sphere claims once for the sector panel.
  useEffect(() => {
    api.sphere().then((d) => setClaims(d.claims)).catch(() => {});
  }, []);

  return (
    <>
      <Nav />
      <main
        className="flex flex-row"
        style={{ height: "calc(100vh - 56px)" }}
      >
        {/* Knowledge Frontier polar chart */}
        <div className={`relative ${selectedSector ? "w-1/2" : "flex-1"} min-h-0 transition-all duration-300`}>
          <KnowledgeFrontier
            selectedSector={selectedSector}
            onSelectSector={(sector: string, year: number) => {
              if (selectedSector === sector) {
                setSelectedSector(null);
              } else {
                setSelectedSector(sector);
                setSectorYear(year);
              }
            }}
          />
        </div>

        {/* Sector detail panel (right column) */}
        {selectedSector && (
          <div className="w-1/2 border-l border-gray-800 min-h-0">
            <SectorPanel
              sector={selectedSector}
              claims={claims}
              year={sectorYear}
              onSelectClaim={(id) => setSelectedClaim(id)}
              onClose={() => setSelectedSector(null)}
            />
          </div>
        )}

        {/* Claim detail slide-out */}
        <ClaimDetailPanel
          claimId={selectedClaim}
          onClose={() => setSelectedClaim(null)}
        />
      </main>
    </>
  );
}
