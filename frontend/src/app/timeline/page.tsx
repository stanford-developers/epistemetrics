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
        className="relative"
        style={{ height: "calc(100vh - 56px)" }}
      >
        <Timeline onSelectClaim={setSelectedClaim} />
        <ClaimDetailPanel
          claimId={selectedClaim}
          onClose={() => setSelectedClaim(null)}
        />
      </main>
    </>
  );
}
