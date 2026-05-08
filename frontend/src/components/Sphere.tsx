"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import type { SphereResponse } from "@/lib/types";
import { api } from "@/lib/api";
import { SECTOR_COLORS, MIN_YEAR, MAX_YEAR } from "@/lib/constants";
import type {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Mesh,
  IcosahedronGeometry,
  Raycaster,
  Vector2,
  Material,
} from "three";
import type { OrbitControls as OrbitControlsType } from "three/examples/jsm/controls/OrbitControls.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SphereProps {
  onSelectSector?: (sector: string, year: number) => void;
  selectedSector?: string | null;
}

interface TooltipState {
  x: number;
  y: number;
  sector: string;
  claimCount: number;
}

// ---------------------------------------------------------------------------
// The inner Three.js renderer -- only ever imported on the client via
// dynamic() with ssr:false.  Everything from "three" is imported here so
// there is never a server-side reference to `window`.
// ---------------------------------------------------------------------------

function SphereCanvas({
  data,
  year,
  onSelectSector,
  onHover,
  selectedSector,
}: {
  data: SphereResponse;
  year: number;
  onSelectSector?: (sector: string, year: number) => void;
  onHover: (tooltip: TooltipState | null) => void;
  selectedSector?: string | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Persist mutable Three objects across renders without re-initialising.
  const stateRef = useRef<{
    renderer: WebGLRenderer;
    scene: Scene;
    camera: PerspectiveCamera;
    controls: OrbitControlsType;
    mesh: Mesh;
    geometry: IcosahedronGeometry;
    basePositions: Float32Array;
    vertexSectors: string[];
    raycaster: Raycaster;
    mouse: Vector2;
    animationId: number;
    targetPositions: Float32Array;
    disposed: boolean;
  } | null>(null);

  // -----------------------------------------------------------------------
  // Build aggregate lookup: sector+year -> { claimCount, avgBrandolini }
  // -----------------------------------------------------------------------
  const aggregateMap = useMemo(() => {
    const m = new Map<
      string,
      { claimCount: number; avgBrandolini: number }
    >();
    for (const agg of data.sector_year_aggregates) {
      const key = `${agg.sector}:${agg.year}`;
      m.set(key, {
        claimCount: agg.claim_count,
        avgBrandolini: agg.avg_brandolini ?? 0,
      });
    }
    return m;
  }, [data.sector_year_aggregates]);

  // Cumulative aggregate up to a given year for a sector.
  const cumulativeForSector = useCallback(
    (sector: string, upToYear: number) => {
      let totalClaims = 0;
      let brandoliniSum = 0;
      let brandoliniCount = 0;
      for (let y = MIN_YEAR; y <= upToYear; y++) {
        const entry = aggregateMap.get(`${sector}:${y}`);
        if (entry) {
          totalClaims += entry.claimCount;
          brandoliniSum += entry.avgBrandolini * entry.claimCount;
          brandoliniCount += entry.claimCount;
        }
      }
      const avgBrandolini =
        brandoliniCount > 0 ? brandoliniSum / brandoliniCount : 0;
      return { totalClaims, avgBrandolini };
    },
    [aggregateMap],
  );

  // -----------------------------------------------------------------------
  // Initialise the Three.js scene exactly once.
  // -----------------------------------------------------------------------
  useEffect(() => {
    // Lazy-require three so Next.js never bundles it server-side.
    const THREE = require("three") as typeof import("three");
    const { OrbitControls } = require(
      "three/examples/jsm/controls/OrbitControls.js",
    ) as typeof import("three/examples/jsm/controls/OrbitControls.js");

    if (!containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x0a0a0f, 1);
    container.appendChild(renderer.domElement);

    // Scene
    const scene = new THREE.Scene();

    // Camera
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 100);
    camera.position.set(0, 0, 3.5);

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambient);
    const directional = new THREE.DirectionalLight(0xffffff, 0.8);
    directional.position.set(5, 5, 5);
    scene.add(directional);
    const directional2 = new THREE.DirectionalLight(0x8888ff, 0.3);
    directional2.position.set(-3, -2, -4);
    scene.add(directional2);

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.5;
    controls.maxDistance = 8;

    // Geometry -- IcosahedronGeometry(radius=1, detail=4) ~ 2562 vertices
    const geometry = new THREE.IcosahedronGeometry(1, 4);
    const posAttr = geometry.getAttribute("position");
    const vertexCount = posAttr.count;

    // Store a copy of the undisplaced positions.
    const basePositions = new Float32Array(posAttr.array.length);
    basePositions.set(posAttr.array as Float32Array);

    // Assign sectors to vertices based on azimuthal angle.
    const sectors = data.sectors.length > 0 ? data.sectors : Object.keys(SECTOR_COLORS);
    const sectorCount = sectors.length;
    const vertexSectors: string[] = [];

    // Vertex colours
    const colors = new Float32Array(vertexCount * 3);

    for (let i = 0; i < vertexCount; i++) {
      const x = basePositions[i * 3];
      const z = basePositions[i * 3 + 2];
      let azimuth = Math.atan2(z, x); // -PI..PI
      if (azimuth < 0) azimuth += Math.PI * 2; // 0..2PI
      const sectorIdx = Math.min(
        Math.floor((azimuth / (Math.PI * 2)) * sectorCount),
        sectorCount - 1,
      );
      const sector = sectors[sectorIdx];
      vertexSectors.push(sector);

      const hex = SECTOR_COLORS[sector] ?? "#6b7280";
      const c = new THREE.Color(hex);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    // Material -- vertex colours, slight shininess
    const material = new THREE.MeshPhongMaterial({
      vertexColors: true,
      shininess: 40,
      flatShading: false,
      transparent: true,
      opacity: 0.92,
    });

    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    // Wireframe overlay for structure
    const wireMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.04,
    });
    const wireMesh = new THREE.Mesh(geometry, wireMaterial);
    scene.add(wireMesh);

    // Raycaster
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    // Animation state
    const targetPositions = new Float32Array(posAttr.array.length);
    targetPositions.set(posAttr.array as Float32Array);

    // Render loop
    let animationId = 0;
    const state = {
      renderer,
      scene,
      camera,
      controls,
      mesh,
      geometry,
      basePositions,
      vertexSectors,
      raycaster,
      mouse,
      animationId,
      targetPositions,
      disposed: false,
    };
    stateRef.current = state;

    const animate = () => {
      if (state.disposed) return;
      state.animationId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // Resize handler
    const onResize = () => {
      if (state.disposed) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    window.addEventListener("resize", onResize);

    // Cleanup
    return () => {
      state.disposed = true;
      cancelAnimationFrame(state.animationId);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      renderer.dispose();
      geometry.dispose();
      (material as Material).dispose();
      wireMaterial.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      stateRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // -----------------------------------------------------------------------
  // When `year` changes, recompute target vertex positions, update colours,
  // and smoothly lerp the geometry over 500ms.
  // -----------------------------------------------------------------------
  const lerpRafRef = useRef<number>(0);

  useEffect(() => {
    const s = stateRef.current;
    if (!s) return;

    const THREE = require("three") as typeof import("three");
    const posAttr = s.geometry.getAttribute("position");
    const colorAttr = s.geometry.getAttribute("color");
    const posArray = posAttr.array as Float32Array;
    const vertexCount = posAttr.count;

    // --- 1. Compute target positions and colours for this year. -----------

    const sectors = data.sectors.length > 0 ? data.sectors : Object.keys(SECTOR_COLORS);
    const sectorData = new Map<
      string,
      { displacement: number; avgBrandolini: number }
    >();
    for (const sec of sectors) {
      const cum = cumulativeForSector(sec, year);
      // Scale displacement so max sector (~9 claims) produces a visible bump.
      // 9 * 0.08 = 0.72 base displacement, + up to 0.3x more from Brandolini.
      const displacement = cum.totalClaims * 0.08 * (1 + cum.avgBrandolini * 1.5);
      sectorData.set(sec, {
        displacement,
        avgBrandolini: cum.avgBrandolini,
      });
    }

    const colors = colorAttr.array as Float32Array;
    for (let i = 0; i < vertexCount; i++) {
      const bx = s.basePositions[i * 3];
      const by = s.basePositions[i * 3 + 1];
      const bz = s.basePositions[i * 3 + 2];

      // Normal = normalised base position (vertices lie on a unit sphere).
      const len = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
      const nx = bx / len;
      const ny = by / len;
      const nz = bz / len;

      const sector = s.vertexSectors[i];
      const sd = sectorData.get(sector) ?? {
        displacement: 0,
        avgBrandolini: 0,
      };

      const radius = 1 + sd.displacement;
      s.targetPositions[i * 3] = nx * radius;
      s.targetPositions[i * 3 + 1] = ny * radius;
      s.targetPositions[i * 3 + 2] = nz * radius;

      // Colour: base sector colour shifted toward red by Brandolini risk.
      const hex = SECTOR_COLORS[sector] ?? "#6b7280";
      const baseColor = new THREE.Color(hex);
      const riskColor = new THREE.Color("#ff2222");
      // Clinical Brandolini scores range 0-0.22. Normalize so 0.15+ is
      // visibly red. (Previous AI dataset had scores up to 0.22 but used /10
      // which produced no visible shift.)
      const riskT = Math.min(sd.avgBrandolini / 0.15, 1);
      baseColor.lerp(riskColor, riskT * 0.5);

      colors[i * 3] = baseColor.r;
      colors[i * 3 + 1] = baseColor.g;
      colors[i * 3 + 2] = baseColor.b;
    }
    colorAttr.needsUpdate = true;

    // --- 2. Smoothstep-lerp from current positions to targets. ------------

    // Cancel any in-flight lerp from a prior year change.
    if (lerpRafRef.current) cancelAnimationFrame(lerpRafRef.current);

    // Snapshot current rendered positions as the interpolation origin.
    const origin = new Float32Array(posArray.length);
    origin.set(posArray);

    const duration = 500; // ms
    const start = performance.now();

    const lerpTick = () => {
      if (s.disposed) return;
      const t = Math.min((performance.now() - start) / duration, 1);
      const eased = t * t * (3 - 2 * t); // smoothstep

      for (let i = 0; i < posArray.length; i++) {
        posArray[i] = origin[i] + (s.targetPositions[i] - origin[i]) * eased;
      }
      posAttr.needsUpdate = true;
      s.geometry.computeVertexNormals();

      if (t < 1) {
        lerpRafRef.current = requestAnimationFrame(lerpTick);
      }
    };
    lerpRafRef.current = requestAnimationFrame(lerpTick);

    return () => {
      if (lerpRafRef.current) cancelAnimationFrame(lerpRafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, data, cumulativeForSector]);

  // -----------------------------------------------------------------------
  // Camera zoom: when selectedSector changes, animate camera toward that
  // sector's centroid on the sphere surface, or reset to default view.
  // -----------------------------------------------------------------------
  const zoomRafRef = useRef<number>(0);

  useEffect(() => {
    const s = stateRef.current;
    if (!s) return;

    const THREE = require("three") as typeof import("three");
    const DEFAULT_POS = new THREE.Vector3(0, 0, 3.5);
    const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);

    let targetCamPos: InstanceType<typeof THREE.Vector3>;
    let targetCamTarget: InstanceType<typeof THREE.Vector3>;

    if (selectedSector) {
      // Compute centroid of the sector's vertices (on the displaced surface).
      const posAttr = s.geometry.getAttribute("position");
      const posArray = posAttr.array as Float32Array;
      const centroid = new THREE.Vector3(0, 0, 0);
      let count = 0;
      for (let i = 0; i < s.vertexSectors.length; i++) {
        if (s.vertexSectors[i] === selectedSector) {
          centroid.x += posArray[i * 3];
          centroid.y += posArray[i * 3 + 1];
          centroid.z += posArray[i * 3 + 2];
          count++;
        }
      }
      if (count > 0) {
        centroid.divideScalar(count);
      }
      // Camera looks at centroid from 2.2 units along the centroid direction.
      const dir = centroid.clone().normalize();
      targetCamPos = dir.clone().multiplyScalar(2.2);
      targetCamTarget = centroid;
    } else {
      targetCamPos = DEFAULT_POS;
      targetCamTarget = DEFAULT_TARGET;
    }

    const startPos = s.camera.position.clone();
    const startTarget = s.controls.target.clone();
    const duration = 600;
    const start = performance.now();

    const zoomTick = () => {
      if (s.disposed) return;
      const t = Math.min((performance.now() - start) / duration, 1);
      const eased = t * t * (3 - 2 * t);

      s.camera.position.lerpVectors(startPos, targetCamPos, eased);
      s.controls.target.lerpVectors(startTarget, targetCamTarget, eased);
      s.controls.update();

      if (t < 1) {
        zoomRafRef.current = requestAnimationFrame(zoomTick);
      }
    };
    zoomRafRef.current = requestAnimationFrame(zoomTick);

    return () => {
      if (zoomRafRef.current) cancelAnimationFrame(zoomRafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSector]);

  // -----------------------------------------------------------------------
  // Mouse events: hover (raycaster) and click.
  // -----------------------------------------------------------------------
  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = stateRef.current;
      if (!s || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      s.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      s.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      s.raycaster.setFromCamera(s.mouse, s.camera);
      const intersects = s.raycaster.intersectObject(s.mesh);

      if (intersects.length > 0 && intersects[0].face) {
        const face = intersects[0].face;
        // Pick the vertex closest to the intersection point.
        const posAttr = s.geometry.getAttribute("position");
        const THREE = require("three") as typeof import("three");
        const pt = intersects[0].point;
        let closestIdx = face.a;
        let closestDist = Infinity;
        for (const idx of [face.a, face.b, face.c]) {
          const vx = posAttr.getX(idx);
          const vy = posAttr.getY(idx);
          const vz = posAttr.getZ(idx);
          const d = new THREE.Vector3(vx, vy, vz)
            .applyMatrix4(s.mesh.matrixWorld)
            .distanceTo(pt);
          if (d < closestDist) {
            closestDist = d;
            closestIdx = idx;
          }
        }

        const sector = s.vertexSectors[closestIdx];
        const cum = cumulativeForSector(sector, year);
        onHover({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          sector,
          claimCount: cum.totalClaims,
        });
      } else {
        onHover(null);
      }
    },
    [year, cumulativeForSector, onHover],
  );

  const handlePointerLeave = useCallback(() => {
    onHover(null);
  }, [onHover]);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const s = stateRef.current;
      if (!s || !containerRef.current || !onSelectSector) return;
      const rect = containerRef.current.getBoundingClientRect();
      s.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      s.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      s.raycaster.setFromCamera(s.mouse, s.camera);
      const intersects = s.raycaster.intersectObject(s.mesh);

      if (intersects.length > 0 && intersects[0].face) {
        const face = intersects[0].face;
        const sector = s.vertexSectors[face.a];
        onSelectSector(sector, year);
      }
    },
    [year, onSelectSector],
  );

  return (
    <div
      ref={containerRef}
      className="absolute inset-0"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={handleClick}
    />
  );
}

// ---------------------------------------------------------------------------
// Dynamically imported wrapper -- ensures Three.js is never loaded on the
// server.
// ---------------------------------------------------------------------------

const DynamicSphereCanvas = dynamic(
  () => Promise.resolve(SphereCanvas),
  { ssr: false },
);

// ---------------------------------------------------------------------------
// Public component
// ---------------------------------------------------------------------------

export default function Sphere({ onSelectSector, selectedSector }: SphereProps) {
  const [data, setData] = useState<SphereResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState(MAX_YEAR);
  const [playing, setPlaying] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const playRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Fetch data once.
  useEffect(() => {
    let cancelled = false;
    api
      .sphere()
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-play.
  useEffect(() => {
    if (playing) {
      playRef.current = setInterval(() => {
        setYear((prev) => {
          if (prev >= MAX_YEAR) {
            setPlaying(false);
            return MAX_YEAR;
          }
          return prev + 1;
        });
      }, 1200);
    } else if (playRef.current) {
      clearInterval(playRef.current);
      playRef.current = null;
    }
    return () => {
      if (playRef.current) clearInterval(playRef.current);
    };
  }, [playing]);

  const handlePlay = useCallback(() => {
    if (!playing && year >= MAX_YEAR) {
      setYear(MIN_YEAR);
    }
    setPlaying((p) => !p);
  }, [playing, year]);

  const handleTooltip = useCallback((t: TooltipState | null) => {
    setTooltip(t);
  }, []);

  // Derive sectors for legend from data, fall back to constant keys.
  const sectors = useMemo(
    () =>
      data && data.sectors.length > 0
        ? data.sectors
        : Object.keys(SECTOR_COLORS),
    [data],
  );

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------

  if (error) {
    return (
      <div className="flex items-center justify-center h-full text-red-400 text-sm">
        Failed to load sphere data: {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-gray-600 border-t-gray-300 rounded-full animate-spin" />
          <span className="text-gray-500 text-sm">Loading sphere data...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col w-full h-full min-h-[500px] bg-[#0a0a0f] select-none">
      {/* 3D Canvas */}
      <div className="flex-1 relative overflow-hidden">
        <DynamicSphereCanvas
          data={data}
          year={year}
          onSelectSector={onSelectSector}
          onHover={handleTooltip}
          selectedSector={selectedSector}
        />

        {/* Tooltip */}
        {tooltip && (
          <div
            className="pointer-events-none absolute z-30 rounded-md bg-gray-900/95 border border-gray-700 px-3 py-2 text-xs text-gray-200 shadow-lg backdrop-blur-sm"
            style={{
              left: tooltip.x + 14,
              top: tooltip.y - 10,
            }}
          >
            <div className="flex items-center gap-2">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full"
                style={{
                  backgroundColor:
                    SECTOR_COLORS[tooltip.sector] ?? "#6b7280",
                }}
              />
              <span className="font-medium capitalize">
                {tooltip.sector}
              </span>
            </div>
            <div className="text-gray-400 mt-0.5">
              {tooltip.claimCount} claim{tooltip.claimCount !== 1 ? "s" : ""}{" "}
              through {year}
            </div>
          </div>
        )}

        {/* Legend */}
        <div className="absolute top-4 right-4 z-20 flex flex-col gap-1 rounded-lg bg-gray-900/80 border border-gray-800 px-3 py-2.5 backdrop-blur-sm">
          <span className="text-[10px] uppercase tracking-wider text-gray-500 mb-1">
            Sectors
          </span>
          {sectors.map((s) => (
            <div key={s} className="flex items-center gap-2 text-xs">
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{
                  backgroundColor: SECTOR_COLORS[s] ?? "#6b7280",
                }}
              />
              <span className="capitalize text-gray-300">{s}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Time Controls */}
      <div className="flex items-center gap-4 px-6 py-3 bg-gray-950/90 border-t border-gray-800">
        {/* Play / Pause */}
        <button
          onClick={handlePlay}
          className="flex items-center justify-center w-8 h-8 rounded-md bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white transition-colors flex-shrink-0"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? (
            // Pause icon
            <svg
              viewBox="0 0 16 16"
              fill="currentColor"
              className="w-3.5 h-3.5"
            >
              <rect x="3" y="2" width="3.5" height="12" rx="0.5" />
              <rect x="9.5" y="2" width="3.5" height="12" rx="0.5" />
            </svg>
          ) : (
            // Play icon
            <svg
              viewBox="0 0 16 16"
              fill="currentColor"
              className="w-3.5 h-3.5"
            >
              <path d="M4 2.5v11l10-5.5z" />
            </svg>
          )}
        </button>

        {/* Year label */}
        <span className="text-sm font-mono font-semibold text-gray-200 w-12 text-center tabular-nums">
          {year}
        </span>

        {/* Slider */}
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

        {/* Tick marks */}
        <div className="hidden sm:flex items-center gap-0 text-[9px] text-gray-600 tabular-nums">
          <span>{MIN_YEAR}</span>
          <span className="mx-1">/</span>
          <span>{MAX_YEAR}</span>
        </div>
      </div>
    </div>
  );
}
