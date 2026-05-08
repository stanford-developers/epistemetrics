"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { api } from "@/lib/api";
import { STATE_COLORS, MIN_YEAR, MAX_YEAR } from "@/lib/constants";
import type {
  TimelineResponse,
  TimelineClaimEntry,
  CapabilityRecord,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Props {
  onSelectClaim?: (claimId: string) => void;
  /** Hide / show claim nodes (default true) */
  showClaims?: boolean;
  /** Hide / show capability nodes (default true) */
  showCapabilities?: boolean;
  /** Year range filter (default [2012, 2026]) */
  dateRange?: [number, number];
}

type NodeKind = "claim" | "capability";

interface GraphNode extends d3.SimulationNodeDatum {
  id: string;
  kind: NodeKind;
  label: string;
  /** Radius for claim circles, half-side for capability diamonds */
  size: number;
  color: string;
  /** Used for temporal-gravity forceX */
  dateYear: number | null;
  /** Extra metadata for tooltip */
  meta: Record<string, string | number | null>;
}

interface GraphLink extends d3.SimulationLinkDatum<GraphNode> {
  id: string;
  kind: "enables" | "shared_cap";
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function yearFromIso(iso: string | null): number | null {
  if (!iso) return null;
  const y = new Date(iso).getFullYear();
  return Number.isFinite(y) ? y : null;
}

function truncate(s: string, max = 20): string {
  return s.length > max ? s.slice(0, max - 1) + "\u2026" : s;
}

/** Draw a diamond (rotated square) path centered at (0,0) with given half-size. */
function diamondPath(r: number): string {
  return `M0,${-r} L${r},0 L0,${r} L${-r},0 Z`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function GraphExplorer({
  onSelectClaim,
  showClaims: showClaimsProp,
  showCapabilities: showCapabilitiesProp,
  dateRange: dateRangeProp,
}: Props) {
  // ---- local filter state (props are initial values) ----------------------
  const [showClaims, setShowClaims] = useState(showClaimsProp ?? true);
  const [showCapabilities, setShowCapabilities] = useState(
    showCapabilitiesProp ?? true,
  );
  const [dateRange, setDateRange] = useState<[number, number]>(
    dateRangeProp ?? [MIN_YEAR, MAX_YEAR],
  );

  // ---- data fetching ------------------------------------------------------
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilityRecord[] | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([api.timeline(), api.capabilities()])
      .then(([tl, caps]) => {
        setTimeline(tl);
        setCapabilities(caps);
      })
      .catch((err) => console.error("GraphExplorer fetch error:", err))
      .finally(() => setLoading(false));
  }, []);

  // ---- tooltip state ------------------------------------------------------
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    node: GraphNode;
  } | null>(null);

  // ---- refs ---------------------------------------------------------------
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const simRef = useRef<d3.Simulation<GraphNode, GraphLink> | null>(null);

  // ---- build graph data ---------------------------------------------------
  const { nodes, links } = useMemo(() => {
    if (!timeline || !capabilities) return { nodes: [] as GraphNode[], links: [] as GraphLink[] };

    const nodeMap = new Map<string, GraphNode>();
    const linkList: GraphLink[] = [];

    // Build capability lookup: id -> CapabilityRecord
    const capMap = new Map<string, CapabilityRecord>();
    for (const cap of capabilities) capMap.set(cap.id, cap);

    // Build claim->capabilities mapping from timeline capabilities
    // We derive which capabilities belong to which claims by checking
    // if timeline.capabilities (which are global) overlap with claims.
    // Since TimelineResponse doesn't encode explicit claim-capability edges,
    // we use claim testability_date vs capability available_date proximity as
    // a heuristic, but that would be unreliable. Instead, we link capabilities
    // to all claims (as an "enables testing" relationship), since the API
    // structures them under the same timeline.
    // Better approach: build a map from capability_id -> claim_ids using
    // ClaimDetail.capabilities. But we don't have that from the timeline
    // endpoint. So we match by name overlap in the subject.
    //
    // Simplest robust approach: capabilities enable ALL claims that fall
    // within their date window (available_date <= claim testability_date).
    // For display, we only show links where the capability available_date
    // is within 2 years before the claim's testability_date.

    // 1. Claim nodes
    const filteredClaims: TimelineClaimEntry[] = timeline.claims.filter(
      (c) => {
        const y = yearFromIso(c.testability_date);
        if (y !== null && (y < dateRange[0] || y > dateRange[1])) return false;
        return true;
      },
    );

    for (const c of filteredClaims) {
      const evidenceCount = c.state_history.length; // proxy: transitions
      nodeMap.set(c.id, {
        id: c.id,
        kind: "claim",
        label: truncate(c.subject),
        size: Math.max(4, Math.min(18, 4 + evidenceCount * 2)),
        color: STATE_COLORS[c.epistemic_state] ?? "#6b7280",
        dateYear: yearFromIso(c.testability_date),
        meta: {
          subject: c.subject,
          predicate: c.predicate,
          object: c.object,
          state: c.epistemic_state,
          testability_date: c.testability_date,
          transitions: c.state_history.length,
        },
      });
    }

    // 2. Capability nodes
    const filteredCaps = capabilities.filter((cap) => {
      const y = yearFromIso(cap.available_date);
      if (y !== null && (y < dateRange[0] || y > dateRange[1])) return false;
      return true;
    });

    for (const cap of filteredCaps) {
      nodeMap.set(cap.id, {
        id: cap.id,
        kind: "capability",
        label: truncate(cap.name),
        size: Math.max(6, Math.min(20, 6 + (cap.claim_count ?? 0) * 1.5)),
        color: "#3b82f6",
        dateYear: yearFromIso(cap.available_date),
        meta: {
          name: cap.name,
          type: cap.cap_type,
          available_date: cap.available_date,
          claim_count: cap.claim_count,
          description: cap.description,
        },
      });
    }

    // 3. Links: capability -> claim (ENABLES_TESTING)
    //    Link a capability to claims whose testability_date is on or after
    //    the capability's available_date (and within 3 years).
    for (const cap of filteredCaps) {
      const capYear = yearFromIso(cap.available_date);
      if (capYear === null) continue;
      for (const c of filteredClaims) {
        const claimYear = yearFromIso(c.testability_date);
        if (claimYear === null) continue;
        if (claimYear >= capYear && claimYear - capYear <= 3) {
          // Only link if both nodes are present
          if (nodeMap.has(cap.id) && nodeMap.has(c.id)) {
            linkList.push({
              id: `${cap.id}->${c.id}`,
              source: cap.id,
              target: c.id,
              kind: "enables",
            });
          }
        }
      }
    }

    // 4. Claim <-> claim links if they share capabilities (via shared links)
    //    Group claims by the capability they're linked to, then create
    //    pairwise links among claims in the same group.
    const capToClaimIds = new Map<string, string[]>();
    for (const link of linkList) {
      const srcId =
        typeof link.source === "string"
          ? link.source
          : (link.source as GraphNode).id;
      const tgtId =
        typeof link.target === "string"
          ? link.target
          : (link.target as GraphNode).id;
      const capId = nodeMap.get(srcId)?.kind === "capability" ? srcId : tgtId;
      const claimId = capId === srcId ? tgtId : srcId;
      if (!capToClaimIds.has(capId)) capToClaimIds.set(capId, []);
      capToClaimIds.get(capId)!.push(claimId);
    }

    const sharedSet = new Set<string>();
    for (const [, claimIds] of capToClaimIds) {
      for (let i = 0; i < claimIds.length; i++) {
        for (let j = i + 1; j < claimIds.length; j++) {
          const key = [claimIds[i], claimIds[j]].sort().join("|");
          if (!sharedSet.has(key)) {
            sharedSet.add(key);
            linkList.push({
              id: `shared:${key}`,
              source: claimIds[i],
              target: claimIds[j],
              kind: "shared_cap",
            });
          }
        }
      }
    }

    // 5. Filter nodes by visibility toggles
    const visibleNodes: GraphNode[] = [];
    const visibleIds = new Set<string>();
    for (const [id, node] of nodeMap) {
      if (node.kind === "claim" && !showClaims) continue;
      if (node.kind === "capability" && !showCapabilities) continue;
      visibleNodes.push(node);
      visibleIds.add(id);
    }

    // Only keep links where both endpoints are visible
    const visibleLinks = linkList.filter((l) => {
      const srcId =
        typeof l.source === "string" ? l.source : (l.source as GraphNode).id;
      const tgtId =
        typeof l.target === "string" ? l.target : (l.target as GraphNode).id;
      return visibleIds.has(srcId) && visibleIds.has(tgtId);
    });

    return { nodes: visibleNodes, links: visibleLinks };
  }, [timeline, capabilities, showClaims, showCapabilities, dateRange]);

  // ---- counts for UI ------------------------------------------------------
  const claimCount = useMemo(
    () => nodes.filter((n) => n.kind === "claim").length,
    [nodes],
  );
  const capCount = useMemo(
    () => nodes.filter((n) => n.kind === "capability").length,
    [nodes],
  );

  // ---- D3 rendering -------------------------------------------------------
  const renderGraph = useCallback(() => {
    const svg = d3.select(svgRef.current);
    if (!svgRef.current || !containerRef.current) return;

    const width = containerRef.current.clientWidth;
    const height = Math.max(600, containerRef.current.clientHeight);

    svg.attr("width", width).attr("height", height);

    // Clear previous contents
    svg.selectAll("*").remove();

    if (nodes.length === 0) {
      svg
        .append("text")
        .attr("x", width / 2)
        .attr("y", height / 2)
        .attr("text-anchor", "middle")
        .attr("fill", "#6b7280")
        .attr("font-size", 14)
        .text(loading ? "Loading graph data..." : "No data to display");
      return;
    }

    // ----- scales ----------------------------------------------------------
    const timeScale = d3
      .scaleLinear()
      .domain([MIN_YEAR, MAX_YEAR])
      .range([80, width - 80]);

    // ----- defs (arrow markers, etc.) ---------------------------------------
    const defs = svg.append("defs");
    defs
      .append("marker")
      .attr("id", "arrow-enables")
      .attr("viewBox", "0 -5 10 10")
      .attr("refX", 20)
      .attr("refY", 0)
      .attr("markerWidth", 6)
      .attr("markerHeight", 6)
      .attr("orient", "auto")
      .append("path")
      .attr("d", "M0,-5L10,0L0,5")
      .attr("fill", "#3b82f6");

    // ----- root group for zoom ---------------------------------------------
    const g = svg.append("g");

    // ----- zoom behavior ---------------------------------------------------
    const zoomBehavior = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 5])
      .on("zoom", (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        g.attr("transform", event.transform.toString());
      });

    svg.call(zoomBehavior as unknown as (selection: typeof svg) => void);

    // ----- links -----------------------------------------------------------
    const linkSel = g
      .append("g")
      .attr("class", "links")
      .selectAll<SVGLineElement, GraphLink>("line")
      .data(links, (d: GraphLink) => d.id)
      .join("line")
      .attr("stroke", (d) =>
        d.kind === "enables" ? "#3b82f6" : "#4b5563",
      )
      .attr("stroke-opacity", (d) => (d.kind === "enables" ? 0.5 : 0.2))
      .attr("stroke-width", (d) => (d.kind === "enables" ? 1.5 : 0.7))
      .attr("stroke-dasharray", (d) =>
        d.kind === "enables" ? "5,3" : "none",
      )
      .attr("marker-end", (d) =>
        d.kind === "enables" ? "url(#arrow-enables)" : null,
      );

    // ----- node group ------------------------------------------------------
    const nodeSel = g
      .append("g")
      .attr("class", "nodes")
      .selectAll<SVGGElement, GraphNode>("g")
      .data(nodes, (d: GraphNode) => d.id)
      .join("g")
      .attr("cursor", (d) => (d.kind === "claim" ? "pointer" : "default"))
      .on("click", (_event, d) => {
        if (d.kind === "claim" && onSelectClaim) {
          onSelectClaim(d.id);
        }
      })
      .on("mouseenter", (event, d) => {
        const [mx, my] = d3.pointer(event, containerRef.current!);
        setTooltip({ x: mx, y: my, node: d });
      })
      .on("mouseleave", () => {
        setTooltip(null);
      });

    // Shapes
    nodeSel.each(function (d) {
      const el = d3.select(this);
      if (d.kind === "claim") {
        el.append("circle")
          .attr("r", d.size)
          .attr("fill", d.color)
          .attr("fill-opacity", 0.85)
          .attr("stroke", d.color)
          .attr("stroke-width", 1.5)
          .attr("stroke-opacity", 0.4);
      } else {
        el.append("path")
          .attr("d", diamondPath(d.size))
          .attr("fill", d.color)
          .attr("fill-opacity", 0.85)
          .attr("stroke", d.color)
          .attr("stroke-width", 1.5)
          .attr("stroke-opacity", 0.4);
      }
    });

    // Labels
    nodeSel
      .append("text")
      .attr("dy", (d) => d.size + 12)
      .attr("text-anchor", "middle")
      .attr("fill", "#d1d5db")
      .attr("font-size", 9)
      .attr("pointer-events", "none")
      .text((d) => d.label);

    // ----- drag behavior ---------------------------------------------------
    const dragBehavior = d3
      .drag<SVGGElement, GraphNode>()
      .on("start", (event, d) => {
        if (!event.active) simRef.current?.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on("drag", (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (!event.active) simRef.current?.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });

    nodeSel.call(dragBehavior);

    // ----- simulation ------------------------------------------------------
    // Make a fresh copy of nodes/links so D3 can mutate them.
    // We already have mutable objects from useMemo, but let's ensure ids
    // are resolved for the link force.
    const nodeById = new Map(nodes.map((n) => [n.id, n]));

    const resolvedLinks = links.map((l) => ({
      ...l,
      source:
        typeof l.source === "string"
          ? nodeById.get(l.source)!
          : l.source,
      target:
        typeof l.target === "string"
          ? nodeById.get(l.target)!
          : l.target,
    }));

    const sim = d3
      .forceSimulation<GraphNode>(nodes)
      .force(
        "link",
        d3
          .forceLink<GraphNode, GraphLink>(resolvedLinks)
          .id((d) => d.id)
          .distance(60)
          .strength(0.3),
      )
      .force("charge", d3.forceManyBody().strength(-100))
      .force("center", d3.forceCenter(width / 2, height / 2).strength(0.05))
      .force(
        "x",
        d3
          .forceX<GraphNode>((d) =>
            d.dateYear !== null ? timeScale(d.dateYear) : width / 2,
          )
          .strength(0.15),
      )
      .force("y", d3.forceY(height / 2).strength(0.05))
      .force(
        "collide",
        d3.forceCollide<GraphNode>((d) => d.size + 4).strength(0.7),
      )
      .on("tick", () => {
        linkSel
          .attr("x1", (d) => (d.source as GraphNode).x ?? 0)
          .attr("y1", (d) => (d.source as GraphNode).y ?? 0)
          .attr("x2", (d) => (d.target as GraphNode).x ?? 0)
          .attr("y2", (d) => (d.target as GraphNode).y ?? 0);

        nodeSel.attr("transform", (d) => `translate(${d.x ?? 0},${d.y ?? 0})`);
      });

    simRef.current = sim;

    // ----- year axis guide (subtle) ----------------------------------------
    const axisG = g.append("g").attr("class", "year-axis");
    for (let yr = MIN_YEAR; yr <= MAX_YEAR; yr += 2) {
      const xPos = timeScale(yr);
      axisG
        .append("line")
        .attr("x1", xPos)
        .attr("x2", xPos)
        .attr("y1", 0)
        .attr("y2", height)
        .attr("stroke", "#1f2937")
        .attr("stroke-width", 1);
      axisG
        .append("text")
        .attr("x", xPos)
        .attr("y", 20)
        .attr("text-anchor", "middle")
        .attr("fill", "#4b5563")
        .attr("font-size", 10)
        .text(yr);
    }
    // Move axis behind everything
    axisG.lower();

    // Cleanup
    return () => {
      sim.stop();
    };
  }, [nodes, links, loading, onSelectClaim]);

  // ----- run D3 when data/filters change -----------------------------------
  useEffect(() => {
    const cleanup = renderGraph();
    return () => {
      cleanup?.();
    };
  }, [renderGraph]);

  // ----- resize observer ---------------------------------------------------
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      renderGraph();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [renderGraph]);

  // ----- slider change handler ---------------------------------------------
  const handleMinYear = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setDateRange((prev) => [Math.min(val, prev[1] - 1), prev[1]]);
  };
  const handleMaxYear = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setDateRange((prev) => [prev[0], Math.max(val, prev[0] + 1)]);
  };

  // ---- render -------------------------------------------------------------
  return (
    <div className="flex flex-col h-full min-h-[600px]">
      {/* ---- Filter bar -------------------------------------------------- */}
      <div className="flex flex-wrap items-center gap-4 px-4 py-2 bg-gray-900 border-b border-gray-800">
        {/* Node type toggles */}
        <label className="flex items-center gap-1.5 text-xs text-gray-300 select-none">
          <input
            type="checkbox"
            checked={showClaims}
            onChange={(e) => setShowClaims(e.target.checked)}
            className="accent-blue-500 w-3.5 h-3.5"
          />
          Claims
        </label>
        <label className="flex items-center gap-1.5 text-xs text-gray-300 select-none">
          <input
            type="checkbox"
            checked={showCapabilities}
            onChange={(e) => setShowCapabilities(e.target.checked)}
            className="accent-blue-500 w-3.5 h-3.5"
          />
          Capabilities
        </label>

        {/* Date range */}
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <span>{dateRange[0]}</span>
          <input
            type="range"
            min={MIN_YEAR}
            max={MAX_YEAR}
            value={dateRange[0]}
            onChange={handleMinYear}
            className="w-24 h-1 accent-blue-500"
          />
          <input
            type="range"
            min={MIN_YEAR}
            max={MAX_YEAR}
            value={dateRange[1]}
            onChange={handleMaxYear}
            className="w-24 h-1 accent-blue-500"
          />
          <span>{dateRange[1]}</span>
        </div>

        {/* Node counts */}
        <div className="ml-auto flex items-center gap-3 text-xs text-gray-500">
          <span>
            <span className="text-gray-300 font-medium">{claimCount}</span>{" "}
            claims
          </span>
          <span>
            <span className="text-blue-400 font-medium">{capCount}</span>{" "}
            capabilities
          </span>
          <span>
            <span className="text-gray-300 font-medium">{links.length}</span>{" "}
            links
          </span>
        </div>
      </div>

      {/* ---- SVG container ------------------------------------------------ */}
      <div
        ref={containerRef}
        className="relative flex-1 min-h-[600px] bg-gray-950 overflow-hidden"
      >
        <svg ref={svgRef} className="w-full h-full" />

        {/* ---- Tooltip --------------------------------------------------- */}
        {tooltip && (
          <div
            className="absolute z-50 pointer-events-none px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 shadow-xl text-xs max-w-xs"
            style={{
              left: Math.min(
                tooltip.x + 12,
                (containerRef.current?.clientWidth ?? 800) - 220,
              ),
              top: tooltip.y + 12,
            }}
          >
            <div className="font-semibold text-gray-100 mb-1">
              {tooltip.node.kind === "claim" ? "Claim" : "Capability"}
            </div>
            {Object.entries(tooltip.node.meta).map(([key, val]) =>
              val != null ? (
                <div key={key} className="flex gap-2">
                  <span className="text-gray-500 shrink-0">{key}:</span>
                  <span className="text-gray-300 break-words">
                    {String(val)}
                  </span>
                </div>
              ) : null,
            )}
          </div>
        )}

        {/* ---- Legend ----------------------------------------------------- */}
        <div className="absolute bottom-3 left-3 flex flex-col gap-1 px-3 py-2 rounded-lg bg-gray-900/80 border border-gray-800 text-[10px] text-gray-400 backdrop-blur-sm">
          <div className="font-semibold text-gray-300 mb-0.5">Legend</div>
          {Object.entries(STATE_COLORS).map(([state, color]) => (
            <div key={state} className="flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: color }}
              />
              <span className="capitalize">{state}</span>
            </div>
          ))}
          <div className="flex items-center gap-1.5 mt-1 pt-1 border-t border-gray-800">
            <svg width="12" height="12" viewBox="-6 -6 12 12">
              <path d={diamondPath(5)} fill="#3b82f6" />
            </svg>
            <span>Capability</span>
          </div>
          <div className="flex items-center gap-1.5">
            <svg width="12" height="3" viewBox="0 0 12 3">
              <line
                x1="0"
                y1="1.5"
                x2="12"
                y2="1.5"
                stroke="#3b82f6"
                strokeWidth="1.5"
                strokeDasharray="3,2"
              />
            </svg>
            <span>Enables testing</span>
          </div>
          <div className="flex items-center gap-1.5">
            <svg width="12" height="3" viewBox="0 0 12 3">
              <line
                x1="0"
                y1="1.5"
                x2="12"
                y2="1.5"
                stroke="#4b5563"
                strokeWidth="0.7"
              />
            </svg>
            <span>Shared capability</span>
          </div>
        </div>
      </div>
    </div>
  );
}
