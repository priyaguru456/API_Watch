/**
 * Globe3DCanvas Component
 * Lightweight zero-dependency 3D wireframe globe plotting APIWatch's 7 real probe regions
 * with animated great-circle signal arcs, traveling probe packets, mouse parallax,
 * and automatic theme + reduced-motion support.
 */
import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../../context/ThemeContext.jsx';

const PROBE_REGIONS = [
  { code: 'us-east-1', label: 'Virginia', lat: 38.13, lon: -78.45, color: 'emerald', dy: 0 },
  { code: 'us-west-2', label: 'Oregon', lat: 45.84, lon: -119.7, color: 'orange', dy: -6 },
  { code: 'eu-west-1', label: 'Dublin', lat: 53.33, lon: -6.25, color: 'emerald', dy: -16 },
  { code: 'eu-central-1', label: 'Frankfurt', lat: 50.11, lon: 8.68, color: 'orange', dy: 10 },
  { code: 'ap-southeast-1', label: 'Singapore', lat: 1.35, lon: 103.82, color: 'emerald', dy: 0 },
  { code: 'ap-northeast-1', label: 'Tokyo', lat: 35.68, lon: 139.77, color: 'orange', dy: -4 },
  { code: 'sa-east-1', label: 'São Paulo', lat: -23.55, lon: -46.63, color: 'emerald', dy: 0 },
];

const ARC_PAIRS = [
  [0, 2, 'orange', 0.0],
  [0, 1, 'emerald', 0.35],
  [2, 3, 'orange', 0.65],
  [3, 4, 'emerald', 0.2],
  [4, 5, 'orange', 0.5],
  [0, 6, 'emerald', 0.8],
  [1, 5, 'orange', 0.12],
  [6, 2, 'emerald', 0.45],
];

function latLonToVec(latDeg, lonDeg) {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lon), Math.sin(lat), cosLat * Math.sin(lon)];
}

function slerpVec(a, b, t) {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const omega = Math.acos(dot);
  if (omega < 0.001) return a;
  const sinO = Math.sin(omega);
  const s1 = Math.sin((1 - t) * omega) / sinO;
  const s2 = Math.sin(t * omega) / sinO;
  return [a[0] * s1 + b[0] * s2, a[1] * s1 + b[1] * s2, a[2] * s1 + b[2] * s2];
}

function rotatePoint(v, yaw, pitch) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = v[0] * cy - v[2] * sy;
  const z1 = v[0] * sy + v[2] * cy;

  const cx = Math.cos(pitch);
  const sx = Math.sin(pitch);
  const y2 = v[1] * cx - z1 * sx;
  const z2 = v[1] * sx + z1 * cx;

  return [x1, y2, z2];
}

function generateFibonacciSphere(count) {
  const pts = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    pts.push([Math.cos(theta) * r, y, Math.sin(theta) * r]);
  }
  return pts;
}

const LATTICE_POINTS = generateFibonacciSphere(320);
const REGION_VECS = PROBE_REGIONS.map((r) => ({ ...r, vec: latLonToVec(r.lat, r.lon) }));

function shouldReduceMotion() {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.classList.contains('reduce-motion')) return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
}

export function Globe3DCanvas({ className = '', showLabels = true, compact = false }) {
  const canvasRef = useRef(null);
  const { isDark } = useTheme();
  const [domDark, setDomDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : isDark
  );
  const pointerRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });

  useEffect(() => {
    setDomDark(isDark);
  }, [isDark]);

  // Also react immediately if .dark class is toggled externally
  useEffect(() => {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') {
      return undefined;
    }
    const obs = new MutationObserver(() => {
      setDomDark(document.documentElement.classList.contains('dark'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const effectiveDark = domDark;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = null;
    let width = 420;
    let height = 420;
    let yaw = 0.65;
    let time = 0;

    const palette = effectiveDark
      ? {
          rimInner: 'rgba(249, 115, 22, 0.22)',
          rimOuter: 'rgba(16, 185, 129, 0.08)',
          sphereFill: 'rgba(27, 22, 19, 0.55)',
          ring: 'rgba(249, 115, 22, 0.18)',
          dotFront: 'rgba(251, 191, 36, 0.55)',
          dotBack: 'rgba(168, 162, 158, 0.14)',
          arcOrange: 'rgba(251, 146, 60, 0.55)',
          arcEmerald: 'rgba(52, 211, 153, 0.52)',
          packetOrange: '#fb923c',
          packetEmerald: '#34d399',
          labelBg: 'rgba(27, 22, 19, 0.85)',
          labelBorder: 'rgba(249, 115, 22, 0.35)',
          labelText: '#fafaf9',
        }
      : {
          rimInner: 'rgba(234, 88, 12, 0.14)',
          rimOuter: 'rgba(5, 150, 105, 0.06)',
          sphereFill: 'rgba(255, 255, 255, 0.82)',
          ring: 'rgba(234, 88, 12, 0.2)',
          dotFront: 'rgba(234, 88, 12, 0.45)',
          dotBack: 'rgba(120, 113, 108, 0.12)',
          arcOrange: 'rgba(234, 88, 12, 0.48)',
          arcEmerald: 'rgba(5, 150, 105, 0.45)',
          packetOrange: '#ea580c',
          packetEmerald: '#059669',
          labelBg: 'rgba(255, 255, 255, 0.92)',
          labelBorder: 'rgba(234, 88, 12, 0.28)',
          labelText: '#1c1917',
        };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      width = rect.width;
      height = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const handleMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerRef.current.targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.45;
      pointerRef.current.targetY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.35;
    };
    const handleLeave = () => {
      pointerRef.current.targetX = 0;
      pointerRef.current.targetY = 0;
    };
    canvas.addEventListener('pointermove', handleMove);
    canvas.addEventListener('pointerleave', handleLeave);

    const renderFrame = () => {
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * (compact ? 0.36 : 0.37);
      const pitch = 0.28 + pointerRef.current.y;
      const curYaw = yaw + pointerRef.current.x;

      // Ambient atmospheric glow
      const glow = ctx.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius * 1.38);
      glow.addColorStop(0, palette.rimInner);
      glow.addColorStop(0.55, palette.rimOuter);
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.38, 0, Math.PI * 2);
      ctx.fill();

      // Core sphere
      ctx.fillStyle = palette.sphereFill;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = palette.ring;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Tilted orbital halo rings
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.28 + pointerRef.current.x * 0.3);
      ctx.strokeStyle = palette.ring;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.18, radius * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Fibonacci dot lattice
      for (let i = 0; i < LATTICE_POINTS.length; i += 1) {
        const r = rotatePoint(LATTICE_POINTS[i], curYaw, pitch);
        const depth = (r[2] + 1) / 2;
        const px = cx + r[0] * radius;
        const py = cy - r[1] * radius;
        const dotR = r[2] > 0 ? 1.1 + depth * 0.9 : 0.75;
        ctx.fillStyle = r[2] > 0 ? palette.dotFront : palette.dotBack;
        ctx.globalAlpha = r[2] > 0 ? 0.25 + depth * 0.65 : 0.35;
        ctx.beginPath();
        ctx.arc(px, py, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Great-circle arcs + animated signal packets
      const steps = 28;
      for (const [iA, iB, colorKey, offset] of ARC_PAIRS) {
        const a = REGION_VECS[iA].vec;
        const b = REGION_VECS[iB].vec;
        const arcColor = colorKey === 'emerald' ? palette.arcEmerald : palette.arcOrange;
        const packetColor = colorKey === 'emerald' ? palette.packetEmerald : palette.packetOrange;

        ctx.beginPath();
        let started = false;
        let maxZ = -1;
        for (let s = 0; s <= steps; s += 1) {
          const u = s / steps;
          const base = slerpVec(a, b, u);
          const lift = 1 + Math.sin(u * Math.PI) * 0.22;
          const lifted = [base[0] * lift, base[1] * lift, base[2] * lift];
          const rot = rotatePoint(lifted, curYaw, pitch);
          maxZ = Math.max(maxZ, rot[2]);
          const px = cx + rot[0] * radius;
          const py = cy - rot[1] * radius;
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.strokeStyle = arcColor;
        ctx.lineWidth = maxZ > 0 ? 1.4 : 0.6;
        ctx.globalAlpha = maxZ > 0 ? 0.75 : 0.22;
        ctx.stroke();

        // Traveling glowing packet
        const progress = (time * 0.32 + offset) % 1;
        const pVec = slerpVec(a, b, progress);
        const lift = 1 + Math.sin(progress * Math.PI) * 0.22;
        const pRot = rotatePoint([pVec[0] * lift, pVec[1] * lift, pVec[2] * lift], curYaw, pitch);
        if (pRot[2] > -0.2) {
          const px = cx + pRot[0] * radius;
          const py = cy - pRot[1] * radius;
          ctx.globalAlpha = 1;
          ctx.fillStyle = packetColor;
          ctx.beginPath();
          ctx.arc(px, py, compact ? 2.6 : 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.28;
          ctx.beginPath();
          ctx.arc(px, py, compact ? 6.5 : 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // Probe region nodes + pulse rings + crisp labels
      for (const region of REGION_VECS) {
        const rot = rotatePoint(region.vec, curYaw, pitch);
        if (rot[2] < -0.15) continue;
        const px = cx + rot[0] * radius;
        const py = cy - rot[1] * radius;
        const frontFactor = Math.max(0.2, Math.min(1, (rot[2] + 0.2) / 1.1));
        const nodeColor = region.color === 'emerald' ? palette.packetEmerald : palette.packetOrange;

        // Pulse ring (normalize modulo for negative latitudes like São Paulo)
        const pulse = (((time * 0.7 + region.lat * 0.05) % 1) + 1) % 1;
        ctx.strokeStyle = nodeColor;
        ctx.globalAlpha = (1 - pulse) * 0.55 * frontFactor;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1, 4 + pulse * 13), 0, Math.PI * 2);
        ctx.stroke();

        // Core dot
        ctx.globalAlpha = frontFactor;
        ctx.fillStyle = nodeColor;
        ctx.beginPath();
        ctx.arc(px, py, compact ? 3.5 : 4.2, 0, Math.PI * 2);
        ctx.fill();

        if (showLabels && !compact && rot[2] > 0.28) {
          ctx.font = '600 10px Inter, system-ui, sans-serif';
          const tw = ctx.measureText(region.label).width;
          const bx = px + 9;
          const by = py - 9 + (region.dy || 0);
          ctx.fillStyle = palette.labelBg;
          ctx.strokeStyle = palette.labelBorder;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(bx, by, tw + 12, 18, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = palette.labelText;
          ctx.fillText(region.label, bx + 6, by + 12.5);
        }
      }
      ctx.globalAlpha = 1;
    };

    const reduce = shouldReduceMotion();
    if (reduce) {
      renderFrame();
    } else {
      const tick = () => {
        yaw += 0.0038;
        time += 0.016;
        pointerRef.current.x += (pointerRef.current.targetX - pointerRef.current.x) * 0.06;
        pointerRef.current.y += (pointerRef.current.targetY - pointerRef.current.y) * 0.06;
        renderFrame();
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
      canvas.removeEventListener('pointermove', handleMove);
      canvas.removeEventListener('pointerleave', handleLeave);
    };
  }, [effectiveDark, showLabels, compact]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block w-full h-full select-none ${className}`}
    />
  );
}

export default Globe3DCanvas;
