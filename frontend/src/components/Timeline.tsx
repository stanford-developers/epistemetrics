"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import { api } from "@/lib/api";
import { STATE_COLORS, STATE_LABELS, MIN_YEAR, MAX_YEAR } from "@/lib/constants";
import type { TimelineResponse, TimelineClaimEntry } from "@/lib/types";

/* ------------------------------------------------------------------ */
/*  Props                                                              */
/* ------------------------------------------------------------------ */

interface Props {
  onSelectClaim: (claimId: string) => void;
}

/* ------------------------------------------------------------------ */
/*  Layout constants                                                   */
/* ------------------------------------------------------------------ */

const MARGIN = { top: 80, right: 30, bottom: 40, left: 200 };
const ROW_HEIGHT = 40;
const BAR_HEIGHT = 22;
const MIN_SVG_HEIGHT = 600;

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** Parse "YYYY-MM-DD" (or just "YYYY") into a Date. */
function toDate(s: string): Date {
  if (s.length === 4) return new Date(Number(s), 0, 1);
  return new Date(s);
}

/** Truncate text to `maxLen` characters, adding ellipsis. */
function truncate(text: string, maxLen: number): string {
  return text.length > maxLen ? text.slice(0, maxLen - 1) + "\u2026" : text;
}

/**
 * Build an ordered list of segments for a claim.
 * Each segment covers [startDate, endDate) in a given epistemic state.
 */
function buildSegments(
  entry: TimelineClaimEntry,
  domainEnd: Date,
): { state: string; start: Date; end: Date }[] {
  const history = [...entry.state_history].sort(
    (a, b) => toDate(a.date).getTime() - toDate(b.date).getTime(),
  );

  if (history.length === 0) return [];

  const segments: { state: string; start: Date; end: Date }[] = [];

  for (let i = 0; i < history.length; i++) {
    const t = history[i];
    const start = toDate(t.date);
    const end = i < history.length - 1 ? toDate(history[i + 1].date) : domainEnd;
    segments.push({ state: t.to_state, start, end });
  }

  return segments;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function Timeline({ onSelectClaim }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [data, setData] = useState<TimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /* ---- Fetch data ------------------------------------------------ */

  useEffect(() => {
    setLoading(true);
    api
      .timeline()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  /* ---- D3 render ------------------------------------------------- */

  const render = useCallback(() => {
    if (!data || !svgRef.current || !containerRef.current) return;

    const claims = data.claims;
    const capabilities = data.capabilities;

    /* Dimensions --------------------------------------------------- */
    const containerWidth = containerRef.current.clientWidth;
    const width = Math.max(containerWidth, 800);
    const bodyHeight = Math.max(claims.length * ROW_HEIGHT, MIN_SVG_HEIGHT - MARGIN.top - MARGIN.bottom);
    const height = MARGIN.top + bodyHeight + MARGIN.bottom;

    /* Scales -------------------------------------------------------- */
    const xDomain: [Date, Date] = [new Date(MIN_YEAR, 0, 1), new Date(MAX_YEAR, 11, 31)];

    const xScale = d3
      .scaleTime()
      .domain(xDomain)
      .range([MARGIN.left, width - MARGIN.right]);

    /* Clear previous render ---------------------------------------- */
    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    svg
      .attr("width", width)
      .attr("height", height)
      .style("background", "#030712"); // gray-950

    /* Defs for clip path ------------------------------------------- */
    svg
      .append("defs")
      .append("clipPath")
      .attr("id", "timeline-clip")
      .append("rect")
      .attr("x", MARGIN.left)
      .attr("y", 0)
      .attr("width", width - MARGIN.left - MARGIN.right)
      .attr("height", height);

    /* Groups ------------------------------------------------------- */
    const gMain = svg.append("g").attr("clip-path", "url(#timeline-clip)");
    const gLabels = svg.append("g"); // not clipped
    const gAxis = svg.append("g");

    /* X axis ------------------------------------------------------- */
    const xAxis = d3
      .axisBottom(xScale)
      .ticks(d3.timeYear.every(1))
      .tickFormat((d) => d3.timeFormat("%Y")(d as Date));

    gAxis
      .attr("transform", `translate(0,${MARGIN.top + bodyHeight})`)
      .call(xAxis)
      .call((g) => {
        g.select(".domain").attr("stroke", "#374151"); // gray-700
        g.selectAll(".tick line").attr("stroke", "#374151");
        g.selectAll(".tick text").attr("fill", "#9ca3af").attr("font-size", 11);
      });

    /* Horizontal gridlines ----------------------------------------- */
    const yearTicks = xScale.ticks(d3.timeYear.every(1)!);
    gMain
      .selectAll(".vgrid")
      .data(yearTicks)
      .join("line")
      .attr("class", "vgrid")
      .attr("x1", (d) => xScale(d))
      .attr("x2", (d) => xScale(d))
      .attr("y1", MARGIN.top)
      .attr("y2", MARGIN.top + bodyHeight)
      .attr("stroke", "#1f2937") // gray-800
      .attr("stroke-width", 0.5);

    /* Row zebra stripes -------------------------------------------- */
    gMain
      .selectAll(".row-bg")
      .data(claims)
      .join("rect")
      .attr("class", "row-bg")
      .attr("x", MARGIN.left)
      .attr("y", (_, i) => MARGIN.top + i * ROW_HEIGHT)
      .attr("width", width - MARGIN.left - MARGIN.right)
      .attr("height", ROW_HEIGHT)
      .attr("fill", (_, i) => (i % 2 === 0 ? "#0a0f1a" : "#030712"))
      .attr("cursor", "pointer")
      .on("click", (_, d) => onSelectClaim(d.id));

    /* Claim bar segments ------------------------------------------- */
    const domainEnd = xDomain[1];

    claims.forEach((claim, rowIdx) => {
      const segments = buildSegments(claim, domainEnd);
      const y = MARGIN.top + rowIdx * ROW_HEIGHT + (ROW_HEIGHT - BAR_HEIGHT) / 2;

      gMain
        .selectAll(`.seg-${rowIdx}`)
        .data(segments)
        .join("rect")
        .attr("class", `seg seg-${rowIdx}`)
        .attr("x", (d) => xScale(d.start))
        .attr("y", y)
        .attr("width", (d) => Math.max(xScale(d.end) - xScale(d.start), 2))
        .attr("height", BAR_HEIGHT)
        .attr("rx", 3)
        .attr("ry", 3)
        .attr("fill", (d) => STATE_COLORS[d.state] || "#6b7280")
        .attr("opacity", 0.85)
        .attr("cursor", "pointer")
        .on("click", () => onSelectClaim(claim.id))
        .on("mouseenter", function (event, d) {
          d3.select(this).attr("opacity", 1).attr("stroke", "#fff").attr("stroke-width", 1);
          showTooltip(event, claim, d.state, d.start, d.end);
        })
        .on("mousemove", (event) => moveTooltip(event))
        .on("mouseleave", function () {
          d3.select(this).attr("opacity", 0.85).attr("stroke", "none");
          hideTooltip();
        });
    });

    /* Left labels -------------------------------------------------- */
    gLabels
      .selectAll(".claim-label")
      .data(claims)
      .join("text")
      .attr("class", "claim-label")
      .attr("x", MARGIN.left - 8)
      .attr("y", (_, i) => MARGIN.top + i * ROW_HEIGHT + ROW_HEIGHT / 2)
      .attr("text-anchor", "end")
      .attr("dominant-baseline", "central")
      .attr("fill", "#d1d5db") // gray-300
      .attr("font-size", 11)
      .text((d) => truncate(d.subject, 28))
      .attr("cursor", "pointer")
      .on("click", (_, d) => onSelectClaim(d.id))
      .on("mouseenter", function () {
        d3.select(this).attr("fill", "#f9fafb");
      })
      .on("mouseleave", function () {
        d3.select(this).attr("fill", "#d1d5db");
      });

    /* Capability vertical lines ------------------------------------ */
    const capG = gMain
      .selectAll(".cap-line")
      .data(capabilities)
      .join("g")
      .attr("class", "cap-line");

    capG
      .append("line")
      .attr("x1", (d) => xScale(toDate(d.available_date)))
      .attr("x2", (d) => xScale(toDate(d.available_date)))
      .attr("y1", MARGIN.top)
      .attr("y2", MARGIN.top + bodyHeight)
      .attr("stroke", "#6366f1") // indigo-500
      .attr("stroke-width", 1)
      .attr("stroke-dasharray", "6 3")
      .attr("opacity", 0.5);

    capG
      .append("text")
      .attr("x", (d) => xScale(toDate(d.available_date)))
      .attr("y", MARGIN.top - 8)
      .attr("text-anchor", "start")
      .attr("transform", (d) => {
        const cx = xScale(toDate(d.available_date));
        return `rotate(-45, ${cx}, ${MARGIN.top - 8})`;
      })
      .attr("fill", "#818cf8") // indigo-400
      .attr("font-size", 9)
      .attr("font-weight", 500)
      .text((d) => truncate(d.name, 30));

    /* Zoom / pan --------------------------------------------------- */
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.5, 8])
      .translateExtent([
        [0, 0],
        [width, height],
      ])
      .extent([
        [MARGIN.left, 0],
        [width - MARGIN.right, height],
      ])
      .on("zoom", (event) => {
        const newX = event.transform.rescaleX(xScale);

        /* Update axis */
        gAxis.call(
          xAxis.scale(newX) as unknown as (
            selection: d3.Selection<SVGGElement, unknown, null, undefined>,
          ) => void,
        );
        gAxis.call((g) => {
          g.select(".domain").attr("stroke", "#374151");
          g.selectAll(".tick line").attr("stroke", "#374151");
          g.selectAll(".tick text").attr("fill", "#9ca3af").attr("font-size", 11);
        });

        /* Update gridlines */
        const newTicks = newX.ticks(d3.timeYear.every(1)!);
        gMain
          .selectAll<SVGLineElement, Date>(".vgrid")
          .data(newTicks)
          .join("line")
          .attr("class", "vgrid")
          .attr("x1", (d) => newX(d))
          .attr("x2", (d) => newX(d))
          .attr("y1", MARGIN.top)
          .attr("y2", MARGIN.top + bodyHeight)
          .attr("stroke", "#1f2937")
          .attr("stroke-width", 0.5);

        /* Update claim segments */
        claims.forEach((claim, rowIdx) => {
          const segments = buildSegments(claim, domainEnd);
          gMain.selectAll<SVGRectElement, (typeof segments)[0]>(`.seg-${rowIdx}`).each(function (d, i) {
            const seg = segments[i];
            if (!seg) return;
            d3.select(this)
              .attr("x", newX(seg.start))
              .attr("width", Math.max(newX(seg.end) - newX(seg.start), 2));
          });
        });

        /* Update capability lines */
        gMain
          .selectAll<SVGGElement, (typeof capabilities)[0]>(".cap-line")
          .each(function (d) {
            const cx = newX(toDate(d.available_date));
            d3.select(this).select("line").attr("x1", cx).attr("x2", cx);
            d3.select(this)
              .select("text")
              .attr("x", cx)
              .attr("transform", `rotate(-45, ${cx}, ${MARGIN.top - 8})`);
          });
      });

    svg.call(zoom);

    /* ---- Tooltip helpers ----------------------------------------- */

    function showTooltip(
      event: MouseEvent,
      claim: TimelineClaimEntry,
      state: string,
      start: Date,
      end: Date,
    ) {
      const tip = tooltipRef.current;
      if (!tip) return;

      const fmt = d3.timeFormat("%b %Y");
      tip.innerHTML = `
        <div class="font-medium text-white mb-1">${claim.subject}</div>
        <div class="text-gray-400 text-[10px] mb-1">${claim.predicate} ${claim.object}</div>
        <div class="flex items-center gap-1.5 mb-0.5">
          <span class="inline-block w-2 h-2 rounded-full" style="background:${STATE_COLORS[state] || "#6b7280"}"></span>
          <span style="color:${STATE_COLORS[state] || "#6b7280"}">${STATE_LABELS[state] || state}</span>
        </div>
        <div class="text-gray-500 text-[10px]">${fmt(start)} \u2013 ${fmt(end)}</div>
      `;
      tip.style.display = "block";
      moveTooltip(event);
    }

    function moveTooltip(event: MouseEvent) {
      const tip = tooltipRef.current;
      const container = containerRef.current;
      if (!tip || !container) return;
      const rect = container.getBoundingClientRect();
      const x = event.clientX - rect.left + 12;
      const y = event.clientY - rect.top - 10;
      tip.style.left = `${x}px`;
      tip.style.top = `${y}px`;
    }

    function hideTooltip() {
      const tip = tooltipRef.current;
      if (tip) tip.style.display = "none";
    }
  }, [data, onSelectClaim]);

  /* Re-render on data change and on window resize */
  useEffect(() => {
    render();

    const onResize = () => render();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [render]);

  /* ---- Legend ---------------------------------------------------- */

  const legendStates = [
    "vacuous",
    "speculative",
    "testable",
    "tested",
    "confirmed",
    "refuted",
    "qualified",
    "retracted",
  ];

  /* ---------------------------------------------------------------- */
  /*  JSX                                                              */
  /* ---------------------------------------------------------------- */

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96 text-sm text-gray-500">
        Loading timeline data...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-96 text-sm text-red-400">
        Failed to load timeline: {error}
      </div>
    );
  }

  return (
    <div className="relative w-full" ref={containerRef}>
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-2 bg-gray-950 border-b border-gray-800">
        <span className="text-[11px] text-gray-500 font-medium mr-1">States:</span>
        {legendStates.map((s) => (
          <div key={s} className="flex items-center gap-1">
            <span
              className="inline-block w-2.5 h-2.5 rounded-sm"
              style={{ backgroundColor: STATE_COLORS[s] }}
            />
            <span className="text-[11px] text-gray-400">{STATE_LABELS[s]}</span>
          </div>
        ))}
        <span className="ml-4 flex items-center gap-1">
          <span className="inline-block w-4 border-t border-dashed border-indigo-500" />
          <span className="text-[11px] text-gray-500">Capability event</span>
        </span>
      </div>

      {/* SVG canvas */}
      <div className="overflow-x-auto overflow-y-auto" style={{ maxHeight: "80vh" }}>
        <svg ref={svgRef} className="block" />
      </div>

      {/* Tooltip */}
      <div
        ref={tooltipRef}
        className="absolute pointer-events-none z-50 hidden rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-xs shadow-lg"
        style={{ maxWidth: 300 }}
      />
    </div>
  );
}
