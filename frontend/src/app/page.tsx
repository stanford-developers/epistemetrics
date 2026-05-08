"use client";

import { useCallback, useEffect, useState } from "react";
import Nav from "@/components/Nav";
import ClaimDetailPanel from "@/components/ClaimDetailPanel";
import SectorPanel from "@/components/SectorPanel";
import FrontierLegend from "@/components/FrontierLegend";
import KnowledgeFrontier from "@/components/KnowledgeFrontier";
import { api } from "@/lib/api";
import type { SphereClaimEntry } from "@/lib/types";

export default function FrontierPage() {
  const [selectedClaim, setSelectedClaim] = useState<string | null>(null);
  const [selectedSector, setSelectedSector] = useState<string | null>(null);
  const [sectorYear, setSectorYear] = useState(2026);
  const [currentYear, setCurrentYear] = useState(2026);
  const [claims, setClaims] = useState<SphereClaimEntry[]>([]);

  // Fetch all sphere claims once for the legend + sector panel.
  useEffect(() => {
    api.sphere().then((d) => setClaims(d.claims)).catch(() => {});
  }, []);

  const handleSelectSector = useCallback(
    (sector: string, year: number) => {
      if (selectedSector === sector) {
        setSelectedSector(null);
      } else {
        setSelectedSector(sector);
        setSectorYear(year);
      }
    },
    [selectedSector],
  );

  return (
    <>
      <Nav />
      <main
        className="flex flex-row"
        style={{ height: "calc(100vh - 56px)" }}
      >
        {/* Knowledge Frontier polar chart (always present) */}
        <div className="flex-1 relative min-h-0 min-w-0">
          <KnowledgeFrontier
            selectedSector={selectedSector}
            onSelectSector={handleSelectSector}
            onYearChange={setCurrentYear}
            showLegend={false}
          />
        </div>

        {/* Right column: legend or sector panel */}
        <div className="w-[380px] flex-shrink-0 border-l border-gray-800 min-h-0">
          {selectedSector ? (
            <SectorPanel
              sector={selectedSector}
              claims={claims}
              year={sectorYear}
              onSelectClaim={(id) => setSelectedClaim(id)}
              onClose={() => setSelectedSector(null)}
            />
          ) : (
            <FrontierLegend
              claims={claims}
              year={currentYear}
              onSelectSector={handleSelectSector}
            />
          )}
        </div>

        {/* Claim detail slide-out */}
        <ClaimDetailPanel
          claimId={selectedClaim}
          onClose={() => setSelectedClaim(null)}
        />
      </main>
    </>
  );
}
