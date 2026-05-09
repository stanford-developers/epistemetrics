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
      <main
        className="flex flex-row"
        style={{ height: "calc(100vh - 56px)" }}
      >
        <div className="flex-1 min-w-0 min-h-0 overflow-y-auto p-4">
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
