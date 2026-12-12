import React, { useEffect, useState } from "react";
import type L from "leaflet";
import type { EventCategory, WeatherEvent } from "../types";

interface WeatherMapFXOverlayProps {
  map: L.Map | null;
  events: WeatherEvent[];
  enabled: boolean;
  darkMode: boolean;
}

interface FXCell {
  key: string;
  lat: number;
  lon: number;
  category: EventCategory;
  intensity: number;
}

interface Particle {
  cellIdx: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  phase: number;
}

interface Ripple {
  cellIdx: number;
  radius: number;
  maxRadius: number;
  speed: number;
}

interface Bolt {
  cellIdx: number;
  ttl: number;
  maxTtl: number;
  points: Array<[number, number]>;
}

const SEVERITY_WEIGHT: Record<string, number> = {
  Severe: 3,
  High: 2,
  Moderate: 1,
  Low: 0.75,
};

function selectVisibleFXCells(events: WeatherEvent[], map: L.Map): FXCell[] {
  const bounds = map.getBounds().pad(0.15);
  const buckets = new Map<string, { lat: number; lon: number; category: EventCategory; weight: number }>();

  for (const ev of events) {
    if (!bounds.contains([ev.latitude, ev.longitude])) continue;
    // Bucket within ~0.35 deg (matching icon selection) so every visible weather icon animates
    const bLat = Math.round(ev.latitude * 2.8) / 2.8;
    const bLon = Math.round(ev.longitude * 2.8) / 2.8;
    const key = `${bLat.toFixed(2)}:${bLon.toFixed(2)}`;
    const w = SEVERITY_WEIGHT[ev.severity] ?? 1;
    const prev = buckets.get(key);
    if (!prev || w > prev.weight) {
      buckets.set(key, {
        lat: ev.latitude,
        lon: ev.longitude,
        category: ev.event_category,
        weight: w,
      });
    }
  }

  return Array.from(buckets.entries())
    .sort((a, b) => b[1].weight - a[1].weight)
    .slice(0, 90)
    .map(([key, v]) => ({
      key,
      lat: v.lat,
      lon: v.lon,
      category: v.category,
      intensity: v.weight >= 3 ? 1.45 : v.weight >= 2 ? 1.2 : 1.0,
    }));
}

function makeParticle(cellIdx: number, cat: EventCategory, intensity: number): Particle {
  const spread = 34 * intensity;

  switch (cat) {
    case "Rainfall":
      return {
        cellIdx,
        ox: (Math.random() - 0.5) * spread * 1.9,
        oy: -spread * 1.05 + Math.random() * spread * 0.8,
        vx: -0.75 - Math.random() * 0.4,
        vy: 3.8 + Math.random() * 2.0,
        life: 0,
        maxLife: 18 + Math.random() * 14,
        size: 8 + Math.random() * 7,
        phase: Math.random() * 6.28,
      };
    case "Thunderstorms":
      return {
        cellIdx,
        ox: (Math.random() - 0.5) * spread * 1.8,
        oy: -spread * 1.1 + Math.random() * spread * 0.7,
        vx: -1.5 - Math.random() * 0.7,
        vy: 4.5 + Math.random() * 2.4,
        life: 0,
        maxLife: 15 + Math.random() * 12,
        size: 9 + Math.random() * 8,
        phase: Math.random() * 6.28,
      };
    case "Flooding":
      return {
        cellIdx,
        ox: (Math.random() - 0.5) * spread * 1.5,
        oy: -spread * 0.7 + Math.random() * spread * 0.5,
        vx: -0.45 - Math.random() * 0.3,
        vy: 2.6 + Math.random() * 1.4,
        life: 0,
        maxLife: 16 + Math.random() * 12,
        size: 5 + Math.random() * 4,
        phase: Math.random() * 6.28,
      };
    case "Heatwaves":
      return {
        cellIdx,
        ox: (Math.random() - 0.5) * spread * 1.3,
        oy: spread * 0.65 - Math.random() * spread * 0.5,
        vx: 0,
        vy: -(0.55 + Math.random() * 0.55),
        life: 0,
        maxLife: 38 + Math.random() * 22,
        size: 13 + Math.random() * 9,
        phase: Math.random() * Math.PI * 2,
      };
    case "Strong Winds":
      return {
        cellIdx,
        ox: -spread * 1.2 + Math.random() * spread * 0.7,
        oy: (Math.random() - 0.5) * spread * 1.4,
        vx: 2.6 + Math.random() * 1.8,
        vy: (Math.random() - 0.5) * 0.7,
        life: 0,
        maxLife: 24 + Math.random() * 16,
        size: 16 + Math.random() * 12,
        phase: Math.random() * Math.PI * 2,
      };
    case "Dust Storms":
      return {
        cellIdx,
        ox: -spread + Math.random() * spread,
        oy: (Math.random() - 0.5) * spread * 1.4,
        vx: 1.8 + Math.random() * 1.4,
        vy: (Math.random() - 0.5) * 0.5,
        life: 0,
        maxLife: 26 + Math.random() * 18,
        size: 1.7 + Math.random() * 2.1,
        phase: Math.random() * Math.PI * 2,
      };
    case "Fog":
    default:
      return {
        cellIdx,
        ox: (Math.random() - 0.5) * spread * 1.3,
        oy: (Math.random() - 0.5) * spread * 0.9,
        vx: (Math.random() > 0.5 ? 1 : -1) * (0.25 + Math.random() * 0.22),
        vy: (Math.random() - 0.5) * 0.08,
        life: 0,
        maxLife: 68 + Math.random() * 38,
        size: 16 + Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
      };
  }
}

export const WeatherMapFXOverlay: React.FC<WeatherMapFXOverlayProps> = ({
  map,
  events,
  enabled,
  darkMode,
}) => {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [viewportTick, setViewportTick] = useState(0);

  // Recompute visible FX cells whenever the user pans or zooms to a new Indian region
  useEffect(() => {
    if (!map || !enabled) return;
    const onMoveEnd = () => setViewportTick((t) => t + 1);
    map.on("moveend", onMoveEnd);
    map.on("zoomend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
      map.off("zoomend", onMoveEnd);
    };
  }, [map, enabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map || !enabled) return;

    const cells = selectVisibleFXCells(events, map);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const syncSize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    if (cells.length === 0) {
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      return () => ro.disconnect();
    }

    const particles: Particle[] = [];
    const ripples: Ripple[] = [];
    const bolts: Bolt[] = [];

    cells.forEach((c, idx) => {
      const count =
        c.category === "Fog"
          ? 4
          : c.category === "Heatwaves"
          ? 5
          : c.category === "Flooding"
          ? 4
          : c.category === "Rainfall"
          ? Math.round(11 * c.intensity)
          : Math.round(9 * c.intensity);

      for (let i = 0; i < count; i++) {
        const p = makeParticle(idx, c.category, c.intensity);
        p.life = Math.random() * p.maxLife;
        particles.push(p);
      }

      // Flooding gets 3 staggered concentric expanding surge rings
      if (c.category === "Flooding") {
        const maxR = 38 * c.intensity;
        for (let rIdx = 0; rIdx < 3; rIdx++) {
          ripples.push({
            cellIdx: idx,
            radius: (maxR / 3) * rIdx + 4,
            maxRadius: maxR,
            speed: 0.42,
          });
        }
      }
    });

    let rafId = 0;
    let tick = 0;

    const render = () => {
      tick += 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);

      const projected = cells.map((c) => {
        const pt = map.latLngToContainerPoint([c.lat, c.lon]);
        const visible = pt.x >= -90 && pt.x <= w + 90 && pt.y >= -90 && pt.y <= h + 90;
        return { x: pt.x, y: pt.y, visible, cell: c };
      });

      // Base atmospheric auras (distinct for Heatwaves, Rainfall, Flooding, Thunderstorms)
      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];
        if (!p.visible) continue;
        const cat = p.cell.category;
        const inten = p.cell.intensity;

        if (cat === "Heatwaves") {
          const pulse = 0.88 + 0.12 * Math.sin(tick * 0.05 + i);
          const r = 34 * inten * pulse;
          const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, r);
          g.addColorStop(0, "rgba(239, 68, 68, 0.24)");
          g.addColorStop(0.55, "rgba(249, 115, 22, 0.12)");
          g.addColorStop(1, "rgba(249, 115, 22, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (cat === "Rainfall") {
          const r = 30 * inten;
          const g = ctx.createRadialGradient(p.x, p.y - 8, 2, p.x, p.y - 8, r);
          g.addColorStop(0, "rgba(14, 165, 233, 0.22)");
          g.addColorStop(1, "rgba(14, 165, 233, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y - 8, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (cat === "Flooding") {
          const r = 34 * inten;
          const g = ctx.createRadialGradient(p.x, p.y + 4, 2, p.x, p.y + 4, r);
          g.addColorStop(0, "rgba(37, 99, 235, 0.25)");
          g.addColorStop(0.6, "rgba(56, 189, 248, 0.10)");
          g.addColorStop(1, "rgba(37, 99, 235, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + 4, r, r * 0.65, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (cat === "Thunderstorms") {
          const stormPulse = 0.85 + 0.15 * Math.sin(tick * 0.08 + i);
          const r = 36 * inten * stormPulse;
          const g = ctx.createRadialGradient(p.x, p.y - 4, 2, p.x, p.y - 4, r);
          g.addColorStop(0, "rgba(109, 40, 217, 0.34)");
          g.addColorStop(0.6, "rgba(139, 92, 246, 0.14)");
          g.addColorStop(1, "rgba(109, 40, 217, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y - 4, r, 0, Math.PI * 2);
          ctx.fill();

          if (Math.random() < 0.024) {
            const pts: Array<[number, number]> = [[(Math.random() - 0.5) * 16, -24]];
            let cx = pts[0][0];
            let cy = pts[0][1];
            for (let s = 0; s < 4; s++) {
              cx += (Math.random() - 0.5) * 18;
              cy += 8 + Math.random() * 5;
              pts.push([cx, cy]);
            }
            bolts.push({ cellIdx: i, ttl: 10, maxTtl: 10, points: pts });
          }
        }
      }

      // Update & draw flooding concentric surge waves
      for (const rip of ripples) {
        const pr = projected[rip.cellIdx];
        if (!pr || !pr.visible) continue;
        rip.radius += rip.speed;
        if (rip.radius >= rip.maxRadius) {
          rip.radius = 4;
        }
        const progress = rip.radius / rip.maxRadius;
        const alpha = (1 - progress) * 0.85;
        ctx.strokeStyle = darkMode
          ? `rgba(96, 165, 250, ${alpha})`
          : `rgba(29, 78, 216, ${alpha})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.ellipse(pr.x, pr.y + 4, rip.radius, rip.radius * 0.58, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Update & draw particles
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const pr = projected[pt.cellIdx];
        if (!pr || !pr.visible) continue;

        pt.life += 1;
        if (pt.life >= pt.maxLife) {
          particles[i] = makeParticle(pt.cellIdx, pr.cell.category, pr.cell.intensity);
          continue;
        }

        pt.ox += pt.vx;
        pt.oy += pt.vy;

        const progress = pt.life / pt.maxLife;
        const alpha = Math.sin(progress * Math.PI);
        const x = pr.x + pt.ox;
        const y = pr.y + pt.oy;
        const cat = pr.cell.category;

        if (cat === "Rainfall") {
          ctx.strokeStyle = darkMode
            ? `rgba(56, 189, 248, ${alpha * 0.92})`
            : `rgba(2, 132, 199, ${alpha * 0.9})`;
          ctx.lineWidth = 1.75;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + pt.vx * 2.0, y + pt.size);
          ctx.stroke();

          // Tiny droplet splash arc near end of fall
          if (progress > 0.82) {
            const sAlpha = (1 - progress) * 3.5;
            ctx.strokeStyle = darkMode
              ? `rgba(125, 211, 252, ${sAlpha})`
              : `rgba(14, 165, 233, ${sAlpha})`;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.ellipse(x, y + pt.size, 4, 1.8, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if (cat === "Flooding") {
          ctx.strokeStyle = darkMode
            ? `rgba(96, 165, 250, ${alpha * 0.72})`
            : `rgba(37, 99, 235, ${alpha * 0.68})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + pt.vx * 1.4, y + pt.size);
          ctx.stroke();
        } else if (cat === "Thunderstorms") {
          ctx.strokeStyle = darkMode
            ? `rgba(196, 181, 253, ${alpha * 0.92})`
            : `rgba(109, 40, 217, ${alpha * 0.85})`;
          ctx.lineWidth = 1.85;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + pt.vx * 2.1, y + pt.size);
          ctx.stroke();
        } else if (cat === "Heatwaves") {
          ctx.strokeStyle = `rgba(249, 115, 22, ${alpha * 0.65})`;
          ctx.lineWidth = 1.75;
          ctx.beginPath();
          for (let step = 0; step <= 4; step++) {
            const sy = y - step * 3.5;
            const sx = x + Math.sin(tick * 0.14 + pt.phase + step * 0.9) * 3.2;
            if (step === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.stroke();
        } else if (cat === "Strong Winds") {
          const curve = Math.sin(tick * 0.08 + pt.phase) * 4.5;
          ctx.strokeStyle = darkMode
            ? `rgba(45, 212, 191, ${alpha * 0.9})`
            : `rgba(13, 148, 136, ${alpha * 0.85})`;
          ctx.lineWidth = 1.85;
          ctx.beginPath();
          ctx.moveTo(x - pt.size, y);
          ctx.quadraticCurveTo(x - pt.size * 0.4, y + curve, x, y + pt.vy * 2);
          ctx.stroke();
        } else if (cat === "Dust Storms") {
          ctx.fillStyle = `rgba(217, 119, 6, ${alpha * 0.85})`;
          ctx.beginPath();
          ctx.arc(x, y, pt.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (cat === "Fog") {
          const r = pt.size;
          const fg = ctx.createRadialGradient(x, y, 1, x, y, r);
          const col = darkMode ? "203, 213, 225" : "100, 116, 139";
          fg.addColorStop(0, `rgba(${col}, ${alpha * 0.30})`);
          fg.addColorStop(1, `rgba(${col}, 0)`);
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw active dual-layer forked lightning flashes
      for (let b = bolts.length - 1; b >= 0; b--) {
        const bolt = bolts[b];
        bolt.ttl -= 1;
        if (bolt.ttl <= 0) {
          bolts.splice(b, 1);
          continue;
        }
        const pr = projected[bolt.cellIdx];
        if (!pr || !pr.visible) continue;
        const a = bolt.ttl / bolt.maxTtl;

        // Flash halo
        const flashG = ctx.createRadialGradient(pr.x, pr.y, 1, pr.x, pr.y, 34);
        flashG.addColorStop(0, `rgba(253, 224, 71, ${a * 0.42})`);
        flashG.addColorStop(1, "rgba(253, 224, 71, 0)");
        ctx.fillStyle = flashG;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, 34, 0, Math.PI * 2);
        ctx.fill();

        // Outer amber-violet glow stroke
        ctx.strokeStyle = `rgba(250, 204, 21, ${a * 0.9})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        bolt.points.forEach(([dx, dy], idx) => {
          if (idx === 0) ctx.moveTo(pr.x + dx, pr.y + dy);
          else ctx.lineTo(pr.x + dx, pr.y + dy);
        });
        ctx.stroke();

        // Crisp white-hot core bolt
        ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [map, events, enabled, darkMode, viewportTick]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[380] h-full w-full"
    />
  );
};
