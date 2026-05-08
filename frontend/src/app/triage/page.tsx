"use client";

import { useState } from "react";
import Nav from "@/components/Nav";
import TriageTable from "@/components/TriageTable";
import ClaimDetailPanel from "@/components/ClaimDetailPanel";

export default function TriagePage() {
  const [selectedClaim, setSelectedClaim] = useState<string | null>(null);

  return (
    <>
      <Nav />
      <main className="flex-1 relative">
        <div className="p-4">
          <h1 className="text-lg font-semibold mb-4">Brandolini Triage</h1>
          <TriageTable onSelectClaim={setSelectedClaim} />
        </div>
        <ClaimDetailPanel
          claimId={selectedClaim}
          onClose={() => setSelectedClaim(null)}
        />
      </main>
    </>
  );
}
