"use client";

import { useState } from "react";
import Nav from "@/components/Nav";
import GraphExplorer from "@/components/GraphExplorer";
import ClaimDetailPanel from "@/components/ClaimDetailPanel";

export default function GraphPage() {
  const [selectedClaim, setSelectedClaim] = useState<string | null>(null);

  return (
    <>
      <Nav />
      <main className="flex-1 relative">
        <div className="p-4">
          <h1 className="text-lg font-semibold mb-4">Graph Explorer</h1>
          <GraphExplorer onSelectClaim={setSelectedClaim} />
        </div>
        <ClaimDetailPanel
          claimId={selectedClaim}
          onClose={() => setSelectedClaim(null)}
        />
      </main>
    </>
  );
}
