"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { SECTOR_COLORS, STATE_COLORS, MIN_YEAR, MAX_YEAR } from "@/lib/constants";
import type { SphereResponse, SphereClaimEntry, SectorYearAggregate } from "@/lib/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Props {
  onSelectSector?: (sector: string, year: number) => void;
  selectedSector?: string | null;
  onYearChange?: (year: number) => void;
  showLegend?: boolean;
}

interface TooltipState {
  x: number;
  y: number;
  sector: string;
  claims: number;
  brandolini: number;
  states: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Cumulative claims for a sector up to (and including) `year`. */
function cumulativeSector(
  aggregates: SectorYearAggregate[],
  sector: string,
  year: number,
): { count: number; avgBrandolini: number; stateCounts: Record<string, number> } {
  let count = 0;
  let brandoliniSum = 0;
  const stateCounts: Record<string, number> = {};
  for (const a of aggregates) {
    if (a.sector === sector && a.year <= year) {
      count += a.claim_count;
      brandoliniSum += (a.avg_brandolini ?? 0) * a.claim_count;
      for (const [st, n] of Object.entries(a.state_counts)) {
        stateCounts[st] = (stateCounts[st] ?? 0) + n;
      }
    }
  }
  return {
    count,
    avgBrandolini: count > 0 ? brandoliniSum / count : 0,
    stateCounts,
  };
}

/** Interpolate between two hex colors. t in [0,1]. */
function lerpColor(a: string, b: string, t: number): string {
  const parse = (hex: string) => {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const mix = (c1: number, c2: number) => Math.round(c1 + (c2 - c1) * t);
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(mix(r1, r2))}${toHex(mix(g1, g2))}${toHex(mix(b1, b2))}`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function KnowledgeFrontier({ onSelectSector, selectedSector, onYearChange, showLegend = true }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pulseCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pulseRafRef = useRef<number>(0);
  const [data, setData] = useState<SphereResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState(MAX_YEAR);
  const [playing, setPlaying] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const playRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Fetch data once.
  useEffect(() => {
    let cancelled = false;
    api.sphere().then((d) => { if (!cancelled) setData(d); })
      .catch((err) => { if (!cancelled) setError(String(err)); });
    return () => { cancelled = true; };
  }, []);

  // Auto-play.
  useEffect(() => {
    if (playing) {
      playRef.current = setInterval(() => {
        setYear((prev) => {
          if (prev >= MAX_YEAR) { setPlaying(false); return MAX_YEAR; }
          return prev + 1;
        });
      }, 200);
    } else if (playRef.current) {
      clearInterval(playRef.current);
      playRef.current = null;
    }
    return () => { if (playRef.current) clearInterval(playRef.current); };
  }, [playing]);

  // Notify parent of year changes.
  useEffect(() => {
    onYearChange?.(year);
  }, [year, onYearChange]);

  const handlePlay = useCallback(() => {
    if (!playing && year >= MAX_YEAR) setYear(MIN_YEAR);
    setPlaying((p) => !p);
  }, [playing, year]);

  const sectors = useMemo(
    () => data && data.sectors.length > 0 ? data.sectors : Object.keys(SECTOR_COLORS),
    [data],
  );

  // -----------------------------------------------------------------------
  // Draw
  // -----------------------------------------------------------------------

  useEffect(() => {
    if (!data || !canvasRef.current || !containerRef.current) return;

    const canvas = canvasRef.current;
    const container = containerRef.current;
    const dpr = Math.min(window.devicePixelRatio, 2);
    const w = container.clientWidth;
    const h = container.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = w / 2;
    const cy = h / 2;
    const maxRadius = Math.min(cx, cy) - 70;
    const innerRadius = maxRadius * 0.15; // small hole in center
    const sectorCount = sectors.length;
    const wedgeAngle = (Math.PI * 2) / sectorCount;

    // Background
    ctx.fillStyle = "#0a0a0f";
    ctx.fillRect(0, 0, w, h);

    // Compute max cumulative claims across all sectors for normalization.
    let maxClaims = 1;
    for (const sec of sectors) {
      const cum = cumulativeSector(data.sector_year_aggregates, sec, year);
      if (cum.count > maxClaims) maxClaims = cum.count;
    }

    // Draw decade ring gridlines.
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 0.5;
    const decades = [1970, 1980, 1990, 2000, 2010, 2020];
    const yearRange = MAX_YEAR - MIN_YEAR;
    for (const dec of decades) {
      if (dec < MIN_YEAR || dec > MAX_YEAR) continue;
      const t = (dec - MIN_YEAR) / yearRange;
      const r = innerRadius + (maxRadius - innerRadius) * t;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw sector wedges.
    for (let i = 0; i < sectorCount; i++) {
      const sec = sectors[i];
      const startAngle = i * wedgeAngle - Math.PI / 2; // start from top
      const endAngle = startAngle + wedgeAngle;
      const cum = cumulativeSector(data.sector_year_aggregates, sec, year);

      // Radius: base + bump proportional to claim count.
      // Base radius represents the "current year" on the timeline.
      const yearT = Math.max(0, Math.min(1, (year - MIN_YEAR) / yearRange));
      const baseR = innerRadius + (maxRadius - innerRadius) * yearT * 0.6;
      // Bump: claims push the frontier outward.
      const bumpR = cum.count > 0
        ? (maxRadius - innerRadius) * 0.35 * (cum.count / maxClaims)
        : 0;
      const outerR = Math.min(baseR + bumpR, maxRadius);

      // Color: pure sector color (no red shift).
      const baseColor = SECTOR_COLORS[sec] ?? "#6b7280";
      const riskT = Math.min(cum.avgBrandolini / 0.15, 1);

      const isSelected = selectedSector === sec;
      const isOther = selectedSector && selectedSector !== sec;

      // Build wedge path (reused for fill + hatch clip).
      const wedgePath = new Path2D();
      wedgePath.moveTo(
        cx + Math.cos(startAngle) * innerRadius,
        cy + Math.sin(startAngle) * innerRadius,
      );
      wedgePath.arc(cx, cy, outerR, startAngle, endAngle);
      wedgePath.lineTo(
        cx + Math.cos(endAngle) * innerRadius,
        cy + Math.sin(endAngle) * innerRadius,
      );
      wedgePath.arc(cx, cy, innerRadius, endAngle, startAngle, true);
      wedgePath.closePath();

      // Fill wedge with base color.
      ctx.fillStyle = baseColor;
      ctx.globalAlpha = isOther ? 0.25 : isSelected ? 1.0 : 0.85;
      ctx.fill(wedgePath);
      ctx.globalAlpha = 1.0;

      // Hatch overlay for Brandolini risk: diagonal lines, denser = higher risk.
      if (riskT > 0.02 && cum.count > 0) {
        ctx.save();
        ctx.clip(wedgePath);
        // Spacing: 20px at low risk -> 5px at max risk.
        const spacing = 20 - riskT * 15;
        // Line width: 0.5px at low risk -> 2.5px at max risk.
        const lw = 0.5 + riskT * 2;
        ctx.strokeStyle = "rgba(255,60,60,0.5)";
        ctx.lineWidth = lw;
        ctx.globalAlpha = isOther ? 0.15 : 0.6;

        // Draw diagonal lines across the bounding box of the wedge.
        const extent = outerR + 10;
        for (let d = -extent * 2; d < extent * 2; d += spacing) {
          ctx.beginPath();
          ctx.moveTo(cx + d, cy - extent);
          ctx.lineTo(cx + d + extent, cy + extent);
          ctx.stroke();
        }
        ctx.globalAlpha = 1.0;
        ctx.restore();
      }

      // Selected highlight border.
      if (isSelected) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.stroke(wedgePath);
      }

      // Sector divider lines.
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(
        cx + Math.cos(startAngle) * innerRadius,
        cy + Math.sin(startAngle) * innerRadius,
      );
      ctx.lineTo(
        cx + Math.cos(startAngle) * (maxRadius + 5),
        cy + Math.sin(startAngle) * (maxRadius + 5),
      );
      ctx.stroke();

      // Labels.
      const labelAngle = startAngle + wedgeAngle / 2;
      const labelR = maxRadius + 20;
      const lx = cx + Math.cos(labelAngle) * labelR;
      const ly = cy + Math.sin(labelAngle) * labelR;

      ctx.save();
      ctx.translate(lx, ly);
      // Rotate text to be readable.
      let textAngle = labelAngle;
      if (textAngle > Math.PI / 2 && textAngle < (3 * Math.PI) / 2) {
        textAngle += Math.PI;
        ctx.rotate(textAngle);
        ctx.textAlign = "right";
      } else {
        ctx.rotate(textAngle);
        ctx.textAlign = "left";
      }
      ctx.fillStyle = isSelected ? "#ffffff" : isOther ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.6)";
      ctx.font = `${isSelected ? "600" : "400"} 11px Inter, system-ui, sans-serif`;
      ctx.textBaseline = "middle";
      const label = sec.replace(/_/g, " ");
      ctx.fillText(label.charAt(0).toUpperCase() + label.slice(1), 0, 0);

      // Claim count next to label.
      if (cum.count > 0) {
        const textWidth = ctx.measureText(label.charAt(0).toUpperCase() + label.slice(1)).width;
        ctx.fillStyle = isOther ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.35)";
        ctx.font = "400 9px Inter, system-ui, sans-serif";
        const offset = ctx.textAlign === "right" ? -(textWidth + 6) : textWidth + 6;
        ctx.fillText(`${cum.count}`, offset, 0);
      }
      ctx.restore();

      // State breakdown arc (inner ring showing confirmed/refuted/qualified).
      if (cum.count > 0) {
        const stateR = innerRadius + (outerR - innerRadius) * 0.15;
        const stateWidth = Math.max(3, (outerR - innerRadius) * 0.08);
        const total = cum.count;
        let stateAngle = startAngle;
        for (const [st, n] of Object.entries(cum.stateCounts)) {
          const span = (n / total) * wedgeAngle;
          ctx.beginPath();
          ctx.arc(cx, cy, stateR, stateAngle, stateAngle + span);
          ctx.strokeStyle = STATE_COLORS[st] ?? "#6b7280";
          ctx.lineWidth = stateWidth;
          ctx.globalAlpha = isOther ? 0.3 : 0.9;
          ctx.stroke();
          ctx.globalAlpha = 1.0;
          stateAngle += span;
        }
      }
    }

    // Center label.
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.font = "600 14px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(year), cx, cy - 6);
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.font = "400 9px Inter, system-ui, sans-serif";
    ctx.fillText("knowledge frontier", cx, cy + 10);

  }, [data, year, sectors, selectedSector]);

  // -----------------------------------------------------------------------
  // Pulse animation: glowing arcs for claims tested at the current year.
  // -----------------------------------------------------------------------
  useEffect(() => {
    if (!data || !pulseCanvasRef.current || !containerRef.current) return;

    const canvas = pulseCanvasRef.current;
    const container = containerRef.current;
    const dpr = Math.min(window.devicePixelRatio, 2);
    const w = container.clientWidth;
    const h = container.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    // Find sectors with claims at the current year (landmark_year match).
    const pulseSectors = new Map<string, { outerR: number; startAngle: number; endAngle: number; color: string }>();
    const sectorCount = sectors.length;
    const wedgeAngle = (Math.PI * 2) / sectorCount;
    const cx = w / 2;
    const cy = h / 2;
    const maxRadius = Math.min(cx, cy) - 70;
    const innerRadius = maxRadius * 0.15;
    const yearRange = MAX_YEAR - MIN_YEAR;

    // Check which claims have landmark_year === current year.
    const activeClaims = data.claims.filter(
      (c) => c.landmark_year != null && c.landmark_year === year,
    );
    if (activeClaims.length === 0) {
      // Clear pulse canvas.
      const ctx = canvas.getContext("2d");
      if (ctx) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); }
      return;
    }

    // Compute outer radius for each active sector.
    const activeSectorNames = new Set(activeClaims.map((c) => c.sector));
    let maxClaims = 1;
    for (const sec of sectors) {
      const cum = cumulativeSector(data.sector_year_aggregates, sec, year);
      if (cum.count > maxClaims) maxClaims = cum.count;
    }

    for (let i = 0; i < sectorCount; i++) {
      const sec = sectors[i];
      if (!activeSectorNames.has(sec)) continue;
      const startAngle = i * wedgeAngle - Math.PI / 2;
      const endAngle = startAngle + wedgeAngle;
      const cum = cumulativeSector(data.sector_year_aggregates, sec, year);
      const yearT = Math.max(0, Math.min(1, (year - MIN_YEAR) / yearRange));
      const baseR = innerRadius + (maxRadius - innerRadius) * yearT * 0.6;
      const bumpR = cum.count > 0
        ? (maxRadius - innerRadius) * 0.35 * (cum.count / maxClaims)
        : 0;
      const outerR = Math.min(baseR + bumpR, maxRadius);
      const color = SECTOR_COLORS[sec] ?? "#6b7280";
      pulseSectors.set(sec, { outerR, startAngle, endAngle, color });
    }

    if (pulseSectors.size === 0) return;

    let disposed = false;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const animate = () => {
      if (disposed) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const t = (Math.sin(performance.now() / 400) + 1) / 2; // 0..1 oscillation
      const alpha = 0.15 + t * 0.45; // pulse between 0.15 and 0.6

      for (const [, info] of pulseSectors) {
        // Outer glow arc.
        ctx.beginPath();
        ctx.arc(cx, cy, info.outerR + 2, info.startAngle, info.endAngle);
        ctx.strokeStyle = info.color;
        ctx.lineWidth = 4 + t * 4;
        ctx.globalAlpha = alpha;
        ctx.shadowColor = info.color;
        ctx.shadowBlur = 12 + t * 12;
        ctx.stroke();

        // Inner bright edge.
        ctx.beginPath();
        ctx.arc(cx, cy, info.outerR, info.startAngle, info.endAngle);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = alpha * 0.7;
        ctx.shadowBlur = 0;
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;
      ctx.shadowBlur = 0;

      pulseRafRef.current = requestAnimationFrame(animate);
    };
    pulseRafRef.current = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      if (pulseRafRef.current) cancelAnimationFrame(pulseRafRef.current);
    };
  }, [data, year, sectors]);

  // -----------------------------------------------------------------------
  // Resize
  // -----------------------------------------------------------------------
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver(() => {
      // Trigger re-render by updating a dummy state... or just
      // let the year/data effect re-draw. We force it by setting year again.
      setYear((y) => y);
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // -----------------------------------------------------------------------
  // Click handling
  // -----------------------------------------------------------------------
  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!data || !canvasRef.current || !containerRef.current || !onSelectSector) return;

      const rect = canvasRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      const cx = w / 2;
      const cy = h / 2;

      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const maxRadius = Math.min(cx, cy) - 70;
      const innerRadius = maxRadius * 0.15;

      if (dist < innerRadius || dist > maxRadius + 30) return;

      let angle = Math.atan2(dy, dx) + Math.PI / 2; // offset to match drawing
      if (angle < 0) angle += Math.PI * 2;
      if (angle >= Math.PI * 2) angle -= Math.PI * 2;
      const sectorCount = sectors.length;
      const wedgeAngle = (Math.PI * 2) / sectorCount;
      const idx = Math.min(Math.floor(angle / wedgeAngle), sectorCount - 1);
      const sector = sectors[idx];

      onSelectSector(sector, year);
    },
    [data, sectors, year, onSelectSector],
  );

  // -----------------------------------------------------------------------
  // Hover handling
  // -----------------------------------------------------------------------
  const handleMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!data || !canvasRef.current || !containerRef.current) return;

      const rect = canvasRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      const cx = w / 2;
      const cy = h / 2;

      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const maxRadius = Math.min(cx, cy) - 70;
      const innerRadius = maxRadius * 0.15;

      if (dist < innerRadius || dist > maxRadius + 30) {
        setTooltip(null);
        return;
      }

      let angle = Math.atan2(dy, dx) + Math.PI / 2;
      if (angle < 0) angle += Math.PI * 2;
      const sectorCount = sectors.length;
      const wedgeAngle = (Math.PI * 2) / sectorCount;
      const idx = Math.min(Math.floor(angle / wedgeAngle), sectorCount - 1);
      const sector = sectors[idx];

      const cum = cumulativeSector(data.sector_year_aggregates, sector, year);
      setTooltip({
        x: e.clientX - rect.left + 14,
        y: e.clientY - rect.top - 10,
        sector,
        claims: cum.count,
        brandolini: cum.avgBrandolini,
        states: cum.stateCounts,
      });
    },
    [data, sectors, year],
  );

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------

  if (error) {
    return (
      <div className="flex items-center justify-center h-full text-red-400 text-sm">
        Failed to load data: {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-gray-600 border-t-gray-300 rounded-full animate-spin" />
          <span className="text-gray-500 text-sm">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col w-full h-full min-h-[400px] bg-[#0a0a0f] select-none">
      {/* Canvas */}
      <div ref={containerRef} className="flex-1 relative overflow-hidden">
        <canvas
          ref={canvasRef}
          className="absolute inset-0"
          onClick={handleClick}
          onPointerMove={handleMove}
          onPointerLeave={() => setTooltip(null)}
          style={{ cursor: "pointer" }}
        />
        <canvas
          ref={pulseCanvasRef}
          className="absolute inset-0 pointer-events-none"
        />

        {/* Tooltip */}
        {tooltip && (
          <div
            className="pointer-events-none absolute z-30 rounded-md bg-gray-900/95 border border-gray-700 px-3 py-2 text-xs text-gray-200 shadow-lg backdrop-blur-sm"
            style={{ left: tooltip.x, top: tooltip.y }}
          >
            <div className="flex items-center gap-2">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: SECTOR_COLORS[tooltip.sector] ?? "#6b7280" }}
              />
              <span className="font-medium capitalize">
                {tooltip.sector.replace(/_/g, " ")}
              </span>
            </div>
            <div className="text-gray-400 mt-0.5">
              {tooltip.claims} claim{tooltip.claims !== 1 ? "s" : ""} through {year}
            </div>
            {tooltip.brandolini > 0.01 && (
              <div className="text-red-400 mt-0.5">
                Avg risk: {tooltip.brandolini.toFixed(3)}
              </div>
            )}
            {Object.keys(tooltip.states).length > 0 && (
              <div className="flex gap-2 mt-1">
                {Object.entries(tooltip.states).map(([st, n]) => (
                  <span key={st} className="flex items-center gap-1">
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: STATE_COLORS[st] ?? "#6b7280" }}
                    />
                    <span className="text-gray-500">{n}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Legend (inline overlay, hidden when external legend is used) */}
        {showLegend && (
        <div className="absolute top-4 right-4 z-20 flex flex-col gap-1 rounded-lg bg-gray-900/80 border border-gray-800 px-3.5 py-2.5 backdrop-blur-sm min-w-[200px] max-w-[240px]">
          <span className="text-[10px] uppercase tracking-wider text-gray-500 mb-1">
            Epistemic States
          </span>
          {["confirmed", "qualified", "refuted"].map((st) => (
            <div key={st} className="flex items-center gap-2 text-xs">
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: STATE_COLORS[st] }}
              />
              <span className="capitalize text-gray-300">{st}</span>
            </div>
          ))}
          <div className="border-t border-gray-700 my-1" />
          <span className="text-[10px] uppercase tracking-wider text-gray-500 mb-0.5">
            How to read
          </span>
          <div className="flex flex-col gap-1.5 mt-0.5">
            <div className="flex items-start gap-2 text-[10px]">
              <span className="w-3 h-3 rounded-sm flex-shrink-0 mt-0.5 bg-gray-500" />
              <span className="text-gray-400">Larger wedge = more claims in this domain</span>
            </div>
            <div className="flex items-start gap-2 text-[10px]">
              <span className="w-3 h-3 rounded-sm flex-shrink-0 mt-0.5 relative overflow-hidden bg-gray-500">
                <span className="absolute inset-0" style={{
                  background: "repeating-linear-gradient(45deg, transparent, transparent 1px, rgba(255,60,60,0.6) 1px, rgba(255,60,60,0.6) 2px)",
                }} />
              </span>
              <span className="text-gray-400">Hatching = high Brandolini risk (widely cited, weakly supported)</span>
            </div>
            <div className="flex items-start gap-2 text-[10px]">
              <span className="flex gap-px flex-shrink-0 mt-0.5">
                <span className="w-1.5 h-3 rounded-sm" style={{ backgroundColor: STATE_COLORS["confirmed"] }} />
                <span className="w-1.5 h-3 rounded-sm" style={{ backgroundColor: STATE_COLORS["refuted"] }} />
              </span>
              <span className="text-gray-400">Inner arc shows how claims resolved (confirmed, refuted, qualified)</span>
            </div>
          </div>
          {(() => {
            const activeClaims = data.claims.filter(
              (c) => c.landmark_year === year,
            );
            if (activeClaims.length === 0) return null;
            return (
              <>
                <div className="border-t border-gray-700 my-1" />
                <div className="group relative">
                  <span className="text-[10px] uppercase tracking-wider text-gray-500 mb-1 inline-flex items-center gap-1 cursor-help">
                    Landmark trials in {year}
                    <svg viewBox="0 0 16 16" fill="currentColor" className="w-2.5 h-2.5 text-gray-600">
                      <path d="M8 1a7 7 0 100 14A7 7 0 008 1zm0 2.5a1 1 0 110 2 1 1 0 010-2zM6.5 7h1.25v4.5h1.25v1H6.5V12h1.25V8H6.5V7z"/>
                    </svg>
                  </span>
                  <div className="hidden group-hover:block absolute bottom-full right-0 mb-1 w-52 rounded-md bg-gray-800 border border-gray-700 px-2.5 py-2 text-[10px] text-gray-300 leading-relaxed shadow-lg z-40">
                    A landmark trial is a major RCT that resolved (confirmed, refuted, or qualified) a long-held medical claim. The pulsing glow marks the year the trial was published.
                  </div>
                  <div className="flex flex-col gap-1.5 mt-1">
                    {activeClaims.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => onSelectSector?.(c.sector, year)}
                        className="flex items-center gap-2 hover:bg-gray-800/60 rounded px-1 -mx-1 py-0.5 transition-colors text-left"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0 animate-pulse"
                          style={{ backgroundColor: SECTOR_COLORS[c.sector] ?? "#6b7280" }}
                        />
                        <span className="text-[10px] text-gray-300 truncate max-w-[160px]" title={c.landmark_trial ?? undefined}>
                          {c.landmark_trial ?? c.subject}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            );
          })()}
        </div>
        )}
      </div>

      {/* Time Controls */}
      <div className="flex items-center gap-4 px-6 py-3 bg-gray-950/90 border-t border-gray-800">
        <button
          onClick={handlePlay}
          className="flex items-center justify-center w-8 h-8 rounded-md bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white transition-colors flex-shrink-0"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? (
            <svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5">
              <rect x="3" y="2" width="3.5" height="12" rx="0.5" />
              <rect x="9.5" y="2" width="3.5" height="12" rx="0.5" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5">
              <path d="M4 2.5v11l10-5.5z" />
            </svg>
          )}
        </button>

        <span className="text-sm font-mono font-semibold text-gray-200 w-12 text-center tabular-nums">
          {year}
        </span>

        <input
          type="range"
          min={MIN_YEAR}
          max={MAX_YEAR}
          step={1}
          value={year}
          onChange={(e) => {
            setYear(Number(e.target.value));
            if (playing) setPlaying(false);
          }}
          className="flex-1 h-1.5 appearance-none bg-gray-700 rounded-full cursor-pointer accent-blue-500
            [&::-webkit-slider-thumb]:appearance-none
            [&::-webkit-slider-thumb]:w-3.5
            [&::-webkit-slider-thumb]:h-3.5
            [&::-webkit-slider-thumb]:rounded-full
            [&::-webkit-slider-thumb]:bg-blue-500
            [&::-webkit-slider-thumb]:hover:bg-blue-400
            [&::-webkit-slider-thumb]:transition-colors
            [&::-moz-range-thumb]:w-3.5
            [&::-moz-range-thumb]:h-3.5
            [&::-moz-range-thumb]:rounded-full
            [&::-moz-range-thumb]:bg-blue-500
            [&::-moz-range-thumb]:border-0"
        />

        <div className="hidden sm:flex items-center gap-0 text-[9px] text-gray-600 tabular-nums">
          <span>{MIN_YEAR}</span>
          <span className="mx-1">/</span>
          <span>{MAX_YEAR}</span>
        </div>
      </div>
    </div>
  );
}
