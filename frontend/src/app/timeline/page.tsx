"use client";

import { useCallback, useState } from "react";
import Nav from "@/components/Nav";
import Timeline from "@/components/Timeline";
import ClaimDetailPanel from "@/components/ClaimDetailPanel";
import CapabilityDetailPanel from "@/components/CapabilityDetailPanel";

export default function TimelinePage() {
  const [selectedClaim, setSelectedClaim] = useState<string | null>(null);
  const [selectedCapability, setSelectedCapability] = useState<string | null>(null);

  const handleSelectClaim = useCallback((claimId: string) => {
    setSelectedClaim(claimId);
    setSelectedCapability(null);
  }, []);

  const handleSelectCapability = useCallback((capId: string) => {
    setSelectedCapability(capId);
    setSelectedClaim(null);
  }, []);

  // When a claim is clicked inside the capability panel, switch to claim panel
  const handleCapPanelClaimSelect = useCallback((claimId: string) => {
    setSelectedClaim(claimId);
    setSelectedCapability(null);
  }, []);

  return (
    <>
      <Nav />
      <main
        className="flex flex-row"
        style={{ height: "calc(100vh - 56px)" }}
      >
        <div className="flex-1 min-w-0 min-h-0">
          <Timeline
            onSelectClaim={handleSelectClaim}
            onSelectCapability={handleSelectCapability}
          />
        </div>
        {selectedCapability && (
          <CapabilityDetailPanel
            capabilityId={selectedCapability}
            onClose={() => setSelectedCapability(null)}
            onSelectClaim={handleCapPanelClaimSelect}
          />
        )}
        <ClaimDetailPanel
          claimId={selectedClaim}
          onClose={() => setSelectedClaim(null)}
        />
      </main>
    </>
  );
}
