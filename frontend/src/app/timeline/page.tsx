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
      <main
        className="flex flex-row"
        style={{ height: "calc(100vh - 56px)" }}
      >
        <div className="flex-1 min-w-0 min-h-0">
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
