"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Nav from "@/components/Nav";
import ClaimDetailPanel from "@/components/ClaimDetailPanel";
import SectorPanel from "@/components/SectorPanel";
import { api } from "@/lib/api";
import type { SphereClaimEntry } from "@/lib/types";

const Sphere = dynamic(() => import("@/components/Sphere"), { ssr: false }) as React.ComponentType<{
  onSelectSector?: (sector: string, year: number) => void;
  selectedSector?: string | null;
}>;

export default function SpherePage() {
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
        className="flex flex-col"
        style={{ height: "calc(100vh - 56px)" }}
      >
        {/* Sphere: takes remaining space */}
        <div className={`relative ${selectedSector ? "flex-1 min-h-0" : "flex-1"}`}>
          <Sphere
            selectedSector={selectedSector}
            onSelectSector={(sector: string, year: number) => {
              if (selectedSector === sector) {
                // Clicking same sector again deselects.
                setSelectedSector(null);
              } else {
                setSelectedSector(sector);
                setSectorYear(year);
              }
            }}
          />
        </div>

        {/* Sector detail panel: slides up from bottom */}
        {selectedSector && (
          <div className="h-[280px] flex-shrink-0">
            <SectorPanel
              sector={selectedSector}
              claims={claims}
              year={sectorYear}
              onSelectClaim={(id) => setSelectedClaim(id)}
              onClose={() => setSelectedSector(null)}
            />
          </div>
        )}

        {/* Claim detail slide-out (right panel) */}
        <ClaimDetailPanel
          claimId={selectedClaim}
          onClose={() => setSelectedClaim(null)}
        />
      </main>
    </>
  );
}
