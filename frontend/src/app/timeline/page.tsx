"use client";

import { useState } from "react";
import Nav from "@/components/Nav";
import Timeline from "@/components/Timeline";
import ClaimDetailPanel from "@/components/ClaimDetailPanel";

export default function TimelinePage() {
  const [selectedClaim, setSelectedClaim] = useState<string | null>(null);

  return (
    <>
      <Nav />
      <main className="flex-1 relative">
        <div className="p-4">
          <h1 className="text-lg font-semibold mb-4">Claim Timeline</h1>
          <Timeline onSelectClaim={setSelectedClaim} />
        </div>
        <ClaimDetailPanel
          claimId={selectedClaim}
          onClose={() => setSelectedClaim(null)}
        />
      </main>
    </>
  );
}
