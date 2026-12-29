import { BORDER_LONLAT, DISTRICTS, RIVERS, type District } from './districtData';

/**
 * Port of legacy Kotlin GeoMap/TerrainBuilder math
 * (app/src/main/java/com/bdhex/game/world/GeoMap.kt, TerrainBuilder.kt).
 * 1 degree = 650 m, north = -Z, east = +X. Water surface is y = 0 in the
 * web port (Kotlin heights shifted by -2.2 so the delta sits above it,
 * city plateau raised to y = 1.0 — heightAt() is the single source used
 * by terrain mesh, placements and vehicles, so everything agrees).
 */
export const PER_DEG = 650;
export const CENTER_LAT = 23.6;
export const CENTER_LON = 90.35;

export function lonToWorldX(lon: number): number {
  return (lon - CENTER_LON) * PER_DEG;
}
export function latToWorldZ(lat: number): number {
  return -(lat - CENTER_LAT) * PER_DEG;
}
export function worldXToLon(x: number): number {
  return x / PER_DEG + CENTER_LON;
}
export function worldZToLat(z: number): number {
  return CENTER_LAT - z / PER_DEG;
}

/** Deterministic RNG (mulberry32) — same role as Kotlin `Random(seed)`. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function bump(lat: number, lon: number, cLat: number, cLon: number, radiusDeg: number, amp: number): number {
  const dx = lon - cLon;
  const dy = lat - cLat;
  const d2 = (dx * dx + dy * dy) / (radiusDeg * radiusDeg);
  if (d2 > 4.0) return 0;
  return amp * Math.exp(-d2);
}

/** Stylized elevation port (GeoMap.elevationAt), unshifted metres. */
export function elevationAt(lat: number, lon: number): number {
  let e = 3;
  e += bump(lat, lon, 22.6, 92.1, 0.95, 30); // Chittagong Hill Tracts
  e += bump(lat, lon, 24.9, 91.85, 0.5, 9); // Sylhet hills
  e += bump(lat, lon, 26.1, 88.6, 0.55, 6); // Panchagarh foothills
  e += bump(lat, lon, 25.1, 91.7, 0.4, 5);
  const ripple = Math.sin(lat * 12.3) * Math.cos(lon * 9.7) * 0.35;
  return Math.max(0.5, e + ripple);
}

interface Seg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

const RIVER_SEGS: Seg[] = RIVERS.flatMap((river) => {
  const pts = river.points.map(([lat, lon]) => ({
    x: lonToWorldX(lon),
    z: latToWorldZ(lat),
  }));
  const segs: Seg[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    segs.push({ ax: pts[i].x, az: pts[i].z, bx: pts[i + 1].x, bz: pts[i + 1].z });
  }
  return segs;
});

function distToSeg(px: number, pz: number, s: Seg): number {
  const vx = s.bx - s.ax;
  const vz = s.bz - s.az;
  const wx = px - s.ax;
  const wz = pz - s.az;
  const len2 = vx * vx + vz * vz;
  const t = len2 > 1e-9 ? Math.min(1, Math.max(0, (wx * vx + wz * vz) / len2)) : 0;
  const dx = wx - vx * t;
  const dz = wz - vz * t;
  return Math.hypot(dx, dz);
}

export function riverDistanceAt(x: number, z: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const s of RIVER_SEGS) {
    const d = distToSeg(x, z, s);
    if (d < best) best = d;
  }
  return best;
}

/** Point-in-polygon over the simplified national border (lon/lat). */
export function insideBorder(lon: number, lat: number): boolean {
  let inside = false;
  let j = BORDER_LONLAT.length - 1;
  for (let i = 0; i < BORDER_LONLAT.length; i++) {
    const [xi, yi] = BORDER_LONLAT[i];
    const [xj, yj] = BORDER_LONLAT[j];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
    j = i;
  }
  return inside;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Runtime ground height. Mirrors TerrainBuilder: elevation bands, rivers
 * carved below the water plane, P1 city plateau flattened (to y = 1.0),
 * outside-border sea floor at y = -2.2 (under the y = 0 water plane).
 */
export function heightAt(x: number, z: number): number {
  const lon = worldXToLon(x);
  const lat = worldZToLat(z);
  if (!insideBorder(lon, lat)) return -2.2;
  let y = elevationAt(lat, lon) - 2.2;
  const rd = riverDistanceAt(x, z);
  if (rd < 22) {
    const t = 1 - rd / 22;
    y += (-1.7 - y) * t * t;
  }
  const d0 = Math.hypot(x, z);
  if (d0 < 450) {
    const s = smoothstep(300, 450, d0);
    y = 1.0 + (y - 1.0) * s;
  }
  return y;
}

export function nearestDistrict(worldX: number, worldZ: number): District {
  let best: District = DISTRICTS[0];
  let bestD = Number.POSITIVE_INFINITY;
  for (const d of DISTRICTS) {
    const dx = lonToWorldX(d.lon) - worldX;
    const dz = latToWorldZ(d.lat) - worldZ;
    const dist = dx * dx + dz * dz;
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best;
}
