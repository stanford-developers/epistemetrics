"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Nav from "@/components/Nav";
import ClaimDetailPanel from "@/components/ClaimDetailPanel";

const Sphere = dynamic(() => import("@/components/Sphere"), { ssr: false }) as React.ComponentType<{
  onSelectSector?: (sector: string, year: number) => void;
}>;

export default function SpherePage() {
  const [selectedClaim, setSelectedClaim] = useState<string | null>(null);

  return (
    <>
      <Nav />
      <main className="flex-1 relative" style={{ height: "calc(100vh - 56px)" }}>
        <Sphere
          onSelectSector={(sector: string, year: number) => {
            console.log("Sector selected:", sector, year);
          }}
        />
        <ClaimDetailPanel
          claimId={selectedClaim}
          onClose={() => setSelectedClaim(null)}
        />
      </main>
    </>
  );
}
