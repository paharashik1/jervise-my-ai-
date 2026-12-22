import React, { useEffect, useRef } from 'react';
import type { VoiceState } from '../types';

interface UltronMindCanvasProps {
  voiceState: VoiceState;
  audioLevel: number;
  batterySaver: boolean;
  compact?: boolean;
  onClick?: () => void;
}

interface Node3D {
  bx: number; // base x
  by: number; // base y
  bz: number; // base z
  hemi: -1 | 0 | 1; // left, core bridge, right
  phase: number;
  size: number;
}

interface Edge3D {
  a: number;
  b: number;
  dist: number;
  bridge: boolean;
}

interface Pulse3D {
  edgeIdx: number;
  t: number; // 0..1 progress along edge
  speed: number;
  dir: 1 | -1;
}

function createBrainTopology(highDetail: boolean): {
  nodes: Node3D[];
  edges: Edge3D[];
} {
  const nodes: Node3D[] = [];
  const surfaceCount = highDetail ? 124 : 74;
  const innerCount = highDetail ? 26 : 16;

  // Deterministic pseudo-random helper so topology is symmetrical & stable
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Generate two sculpted organic cerebral hemispheres using golden-spiral distribution
  const half = Math.floor(surfaceCount / 2);
  for (const hemi of [-1, 1] as const) {
    for (let i = 0; i < half; i++) {
      const k = (i + 0.5) / half;
      const phi = Math.acos(1 - 2 * k);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i + (hemi === 1 ? 0.5 : 0);

      // Base unit sphere coordinates pushed onto a lobe
      let nx = Math.sin(phi) * Math.cos(theta);
      let ny = Math.cos(phi);
      let nz = Math.sin(phi) * Math.sin(theta);

      // Flatten inner medial wall to sculpt the longitudinal fissure
      const medialWall = hemi === -1 ? Math.min(nx, 0.14) : Math.max(nx, -0.14);
      nx = medialWall;

      // Cortical organic ripples (gyri/sulci aesthetic)
      const fold =
        1 +
        0.095 * Math.sin(nz * 5.2 + ny * 3.1) +
        0.065 * Math.cos(ny * 6.0 - nx * 4.2) +
        0.04 * Math.sin(nx * 7.5 + nz * 4.5);

      // Brain lobe proportions: wider back-to-front (z), slightly compressed vertically (y)
      const x = nx * 56 * fold + hemi * 31;
      let y = ny * 60 * fold - 4;
      const z = nz * 82 * fold;

      // Slight temporal lobe tuck at bottom-front/back
      if (y > 26) {
        y *= 0.86;
      }

      nodes.push({
        bx: x,
        by: y,
        bz: z,
        hemi,
        phase: rand() * Math.PI * 2,
        size: 1.5 + rand() * 1.4,
      });
    }
  }

  // Inner nucleus + corpus callosum bridge nodes (the Ultron core consciousness)
  for (let i = 0; i < innerCount; i++) {
    const phi = Math.acos(1 - 2 * ((i + 0.5) / innerCount));
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const r = 16 + rand() * 24;
    nodes.push({
      bx: Math.sin(phi) * Math.cos(theta) * r * 1.05,
      by: Math.cos(phi) * r * 0.78 - 2,
      bz: Math.sin(phi) * Math.sin(theta) * r * 1.25,
      hemi: 0,
      phase: rand() * Math.PI * 2,
      size: 1.8 + rand() * 1.6,
    });
  }

  // Build synaptic edges linking nearby nodes (plus cross-hemisphere bridge links)
  const edges: Edge3D[] = [];
  const maxDist = highDetail ? 46 : 56;
  const maxDistSq = maxDist * maxDist;
  const maxPerNode = highDetail ? 4 : 3;
  const degrees = new Array(nodes.length).fill(0);

  for (let i = 0; i < nodes.length; i++) {
    const candidates: Array<{ j: number; dSq: number; bridge: boolean }> = [];
    for (let j = i + 1; j < nodes.length; j++) {
      const dx = nodes[i].bx - nodes[j].bx;
      const dy = nodes[i].by - nodes[j].by;
      const dz = nodes[i].bz - nodes[j].bz;
      const dSq = dx * dx + dy * dy + dz * dz;
      const bridge =
        (nodes[i].hemi !== nodes[j].hemi && (nodes[i].hemi === 0 || nodes[j].hemi === 0)) ||
        (nodes[i].hemi === -nodes[j].hemi && Math.abs(nodes[i].bx - nodes[j].bx) < 38);

      const threshold = bridge ? maxDistSq * 1.25 : maxDistSq;
      if (dSq <= threshold) {
        candidates.push({ j, dSq, bridge });
      }
    }
    candidates.sort((a, b) => a.dSq - b.dSq);
    for (const c of candidates) {
      if (degrees[i] >= maxPerNode && !c.bridge) break;
      if (degrees[c.j] >= maxPerNode + 1) continue;
      degrees[i]++;
      degrees[c.j]++;
      edges.push({ a: i, b: c.j, dist: Math.sqrt(c.dSq), bridge: c.bridge });
    }
  }

  return { nodes, edges };
}

function rotatePoint(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number
): { rx: number; ry: number; rz: number } {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;

  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;

  return { rx: x1, ry: y2, rz: z2 };
}

export const UltronMindCanvas: React.FC<UltronMindCanvasProps> = ({
  voiceState,
  audioLevel,
  batterySaver,
  compact = false,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(0);
  const stateRef = useRef<VoiceState>(voiceState);
  const saverRef = useRef(batterySaver);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    stateRef.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    saverRef.current = batterySaver;
  }, [batterySaver]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const topology = createBrainTopology(!batterySaver);
    const { nodes, edges } = topology;

    const pulseCount = batterySaver ? 16 : 38;
    const pulses: Pulse3D[] = Array.from({ length: pulseCount }, (_, idx) => ({
      edgeIdx: Math.floor((idx * 17) % Math.max(1, edges.length)),
      t: (idx * 0.13) % 1,
      speed: 0.014 + (idx % 5) * 0.004,
      dir: idx % 2 === 0 ? 1 : -1,
    }));

    let rafId = 0;
    let yaw = 0.35;
    let clock = 0;
    let smoothedLevel = 0;
    let lastFrameTime = 0;

    const renderFrame = (now: number, staticOnly = false) => {
      if (!staticOnly) {
        rafId = requestAnimationFrame((t) => renderFrame(t, false));
        if (document.hidden) return;
        const minInterval = saverRef.current ? 44 : 16;
        if (now - lastFrameTime < minInterval) return;
        lastFrameTime = now;
      }

      const rect = canvas.getBoundingClientRect();
      const size = compact
        ? Math.max(56, Math.min(rect.width || 72, 120))
        : Math.max(240, Math.min(rect.width || 340, 420));
      const dpr = Math.min(window.devicePixelRatio || 1, saverRef.current ? 1.5 : 2);
      const targetW = Math.round(size * dpr);
      if (canvas.width !== targetW || canvas.height !== targetW) {
        canvas.width = targetW;
        canvas.height = targetW;
      }

      const st = stateRef.current;
      smoothedLevel += (levelRef.current - smoothedLevel) * 0.24;

      const speedMul =
        st === 'thinking'
          ? 2.2
          : st === 'speaking'
            ? 1.35 + smoothedLevel * 1.4
            : st === 'listening'
              ? 1.05 + smoothedLevel * 0.6
              : st === 'connecting'
                ? 1.65
                : 0.55;

      if (!staticOnly) {
        yaw += 0.0052 * speedMul;
        clock += 0.025 * speedMul;
      }

      const pitch = 0.16 + Math.sin(clock * 0.45) * 0.11;
      const scale = compact ? (size / 250) : (size / 340);
      const cx = size / 2;
      const cy = size / 2;
      const fov = 380;

      // Energy expansion reacting smoothly to audio & voice state
      const breath =
        st === 'speaking'
          ? 1 + Math.sin(clock * 1.8) * 0.03 + smoothedLevel * 0.18
          : st === 'thinking'
            ? 1 + Math.sin(clock * 2.1) * 0.045
            : st === 'listening'
              ? 1 + Math.sin(clock * 0.9) * 0.02 + smoothedLevel * 0.11
              : 1 + Math.sin(clock * 0.6) * 0.015;

      // Color theme per state (authentic Ultron / Mind-Stone gold-amber-ember)
      let primaryRgb = '245, 158, 11'; // warm amber-gold
      let highlightRgb = '254, 243, 199'; // incandescent pale gold
      let haloRgb = '217, 119, 6'; // deep solar copper
      let rimAlpha = 0.34;

      if (st === 'speaking') {
        // Rich blazing golden-amber with warm crimson-ember undertone
        primaryRgb = smoothedLevel > 0.38 ? '249, 115, 22' : '251, 191, 36';
        highlightRgb = '255, 247, 237';
        haloRgb = smoothedLevel > 0.4 ? '220, 38, 38' : '234, 88, 12';
        rimAlpha = 0.44 + smoothedLevel * 0.25;
      } else if (st === 'thinking') {
        primaryRgb = '251, 191, 36';
        highlightRgb = '255, 251, 235';
        haloRgb = '245, 158, 11';
        rimAlpha = 0.46;
      } else if (st === 'listening') {
        primaryRgb = '245, 180, 50';
        highlightRgb = '254, 249, 195';
        haloRgb = '180, 83, 9';
        rimAlpha = 0.32 + smoothedLevel * 0.18;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      // 1. Deep volumetric radial aura behind neural cortex
      const auraRadius = (118 + smoothedLevel * 44) * scale;
      const aura = ctx.createRadialGradient(cx, cy, 8 * scale, cx, cy, auraRadius * 1.45);
      aura.addColorStop(0, `rgba(${primaryRgb}, ${0.32 + smoothedLevel * 0.22})`);
      aura.addColorStop(0.38, `rgba(${haloRgb}, ${0.16 + smoothedLevel * 0.12})`);
      aura.addColorStop(0.75, `rgba(${haloRgb}, 0.04)`);
      aura.addColorStop(1, 'rgba(8, 9, 12, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, auraRadius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // 2. Holographic outer gyroscopic matrix arcs
      const drawOrbitalRing = (
        rx: number,
        ry: number,
        tiltZ: number,
        angleStart: number,
        dash: number[],
        alpha: number,
        lineW: number
      ) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tiltZ);
        ctx.beginPath();
        ctx.setLineDash(dash);
        ctx.ellipse(0, 0, rx * scale * breath, ry * scale * breath, 0, angleStart, angleStart + Math.PI * 2);
        ctx.strokeStyle = `rgba(${primaryRgb}, ${alpha})`;
        ctx.lineWidth = lineW;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      };

      if (!compact) {
        drawOrbitalRing(126, 42, -0.34 + Math.sin(clock * 0.3) * 0.06, clock * 0.25, [10, 8], rimAlpha * 0.72, 1.0);
        drawOrbitalRing(116, 48, 0.58 + Math.cos(clock * 0.22) * 0.05, -clock * 0.32, [4, 6, 18, 6], rimAlpha * 0.55, 0.9);
        drawOrbitalRing(140, 140, 0, clock * 0.15, [2, 14], rimAlpha * 0.32, 0.85);

        // Subtle compass tick marks on outer holographic frame
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(clock * 0.08);
        const tickCount = saverRef.current ? 24 : 36;
        const tickOuter = (146 + smoothedLevel * 10) * scale;
        for (let i = 0; i < tickCount; i++) {
          const a = (i / tickCount) * Math.PI * 2;
          const long = i % 3 === 0;
          const inner = tickOuter - (long ? 8 : 4) * scale;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
          ctx.lineTo(Math.cos(a) * tickOuter, Math.sin(a) * tickOuter);
          ctx.strokeStyle = `rgba(${primaryRgb}, ${long ? 0.35 : 0.14})`;
          ctx.lineWidth = long ? 1.2 : 0.8;
          ctx.stroke();
        }
        ctx.restore();
      } else {
        drawOrbitalRing(110, 110, 0, clock * 0.2, [], rimAlpha * 0.65, 1.15);
      }

      // 3. Project all 3D brain nodes
      const projected = nodes.map((n) => {
        const wobble =
          Math.sin(clock * 1.4 + n.phase) *
          (st === 'speaking' ? 1.9 + smoothedLevel * 5.2 : st === 'thinking' ? 2.4 : 1.1);
        const factor = breath + wobble * 0.014;
        const { rx, ry, rz } = rotatePoint(
          n.bx * factor,
          n.by * factor,
          n.bz * factor,
          yaw,
          pitch
        );
        const persp = fov / (fov + rz + 90);
        return {
          x: cx + rx * persp * scale,
          y: cy + ry * persp * scale,
          z: rz,
          persp,
          node: n,
        };
      });

      // 4. Draw synaptic filament web (depth-modulated amber/gold neural lines)
      ctx.lineCap = 'round';
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const pa = projected[e.a];
        const pb = projected[e.b];
        const avgZ = (pa.z + pb.z) * 0.5;
        const depthAlpha = Math.max(0.05, Math.min(0.68, (110 - avgZ) / 210));
        const pulseBoost =
          st === 'thinking'
            ? 0.16 * (0.5 + 0.5 * Math.sin(clock * 3.5 + i * 0.7))
            : st === 'speaking'
              ? 0.14 * smoothedLevel + 0.06
              : 0;
        const alpha = depthAlpha * (e.bridge ? 0.88 : 0.56) + pulseBoost;

        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.strokeStyle = e.bridge
          ? `rgba(${highlightRgb}, ${Math.min(0.85, alpha * (compact ? 1.35 : 1))})`
          : `rgba(${primaryRgb}, ${Math.min(0.75, alpha * (compact ? 1.3 : 1))})`;
        ctx.lineWidth = compact
          ? Math.max(0.75, (e.bridge ? 1.05 : 0.8) * scale * 1.45)
          : (e.bridge ? 1.05 : 0.72) * ((pa.persp + pb.persp) * 0.5) * scale;
        ctx.stroke();
      }

      // 5. Inner glowing Ultron mind nucleus + voice-reactive concentric ring
      const coreR = (20 + smoothedLevel * 18 + Math.sin(clock * 2.2) * 2.5) * scale;
      const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 2.1);
      coreGrad.addColorStop(0, `rgba(${highlightRgb}, ${0.85 + smoothedLevel * 0.15})`);
      coreGrad.addColorStop(0.28, `rgba(${primaryRgb}, ${0.58 + smoothedLevel * 0.25})`);
      coreGrad.addColorStop(0.65, `rgba(${haloRgb}, 0.18)`);
      coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Dynamic acoustic ripple ring when speaking or listening loudly
      if (st === 'speaking' || (st === 'listening' && smoothedLevel > 0.08)) {
        const waveSegs = 64;
        ctx.beginPath();
        for (let i = 0; i <= waveSegs; i++) {
          const a = (i / waveSegs) * Math.PI * 2;
          const ripple =
            Math.sin(a * 6 + clock * 4) * smoothedLevel * 11 +
            Math.cos(a * 10 - clock * 3) * smoothedLevel * 6;
          const r = (46 + ripple + smoothedLevel * 22) * scale;
          const wx = cx + Math.cos(a) * r;
          const wy = cy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(wx, wy);
          else ctx.lineTo(wx, wy);
        }
        ctx.closePath();
        ctx.strokeStyle = `rgba(${highlightRgb}, ${Math.min(0.65, 0.16 + smoothedLevel * 0.52)})`;
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }

      // 6. Traveling synaptic impulse sparks firing along pathways
      if (edges.length > 0 && !staticOnly) {
        for (let p = 0; p < pulses.length; p++) {
          const pulse = pulses[p];
          pulse.t += pulse.speed * (st === 'thinking' ? 2.4 : st === 'speaking' ? 1.8 + smoothedLevel * 2.2 : 0.85);
          if (pulse.t >= 1) {
            pulse.t = 0;
            pulse.edgeIdx = Math.floor((pulse.edgeIdx + 13 + p) % edges.length);
            pulse.dir = p % 2 === 0 ? 1 : -1;
          }
          const e = edges[pulse.edgeIdx];
          if (!e) continue;
          const frac = pulse.dir === 1 ? pulse.t : 1 - pulse.t;
          const pa = projected[e.a];
          const pb = projected[e.b];
          const px = pa.x + (pb.x - pa.x) * frac;
          const py = pa.y + (pb.y - pa.y) * frac;
          const persp = pa.persp + (pb.persp - pa.persp) * frac;
          const glow = Math.sin(pulse.t * Math.PI);

          const sparkR = (2.1 + (st === 'thinking' ? 1.1 : 0) + smoothedLevel * 2) * persp * scale;
          ctx.beginPath();
          ctx.arc(px, py, sparkR * 2.4, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${primaryRgb}, ${glow * 0.35})`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(px, py, sparkR * 0.9, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${highlightRgb}, ${glow * 0.95})`;
          ctx.fill();
        }
      }

      // 7. Depth-sorted glowing neural cortex nodes
      const order = projected
        .map((p, idx) => ({ idx, z: p.z }))
        .sort((a, b) => b.z - a.z);

      for (const item of order) {
        const p = projected[item.idx];
        const depthAlpha = Math.max(0.18, Math.min(1, (118 - p.z) / 185));
        const flash =
          0.5 + 0.5 * Math.sin(clock * (st === 'thinking' ? 4.2 : 1.7) + p.node.phase);
        const r =
          (p.node.size + (p.node.hemi === 0 ? 0.6 : 0) + smoothedLevel * 1.1) *
          p.persp *
          scale;

        // Soft halo on brighter/core nodes
        if (depthAlpha > 0.52 || p.node.hemi === 0) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 2.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${primaryRgb}, ${depthAlpha * (0.14 + flash * 0.14)})`;
          ctx.fill();
        }

        // Crisp node point
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle =
          p.node.hemi === 0 || flash > 0.72
            ? `rgba(${highlightRgb}, ${Math.min(1, depthAlpha * 0.96)})`
            : `rgba(${primaryRgb}, ${Math.min(0.95, depthAlpha * 0.88)})`;
        ctx.fill();
      }

      ctx.restore();
    };

    if (prefersReduced) {
      renderFrame(0, true);
      return;
    }

    rafId = requestAnimationFrame((t) => renderFrame(t, false));
    return () => cancelAnimationFrame(rafId);
  }, [batterySaver, compact]);

  return (
    <canvas
      ref={canvasRef}
      onClick={onClick}
      role={voiceState === 'speaking' ? 'button' : 'img'}
      aria-label="Jervise neural mind voice visualizer"
      title={voiceState === 'speaking' ? 'Tap or speak to interrupt' : 'Jervise neural mind'}
      className={
        compact
          ? 'h-full w-full select-none pointer-events-none'
          : `h-[300px] w-[300px] sm:h-[360px] sm:w-[360px] select-none ${
              voiceState === 'speaking' ? 'cursor-pointer' : ''
            }`
      }
    />
  );
};
