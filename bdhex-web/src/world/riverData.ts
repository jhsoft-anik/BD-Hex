import { RIVERS } from './districtData';
import { latToWorldZ, lonToWorldX } from './geo';

export interface RiverPoint {
  x: number;
  z: number;
}

/** River centrelines in world XZ, keyed by Kotlin river name. */
export const DISTRICTS_RIVER_POINTS: Record<string, RiverPoint[]> = Object.fromEntries(
  RIVERS.map((r) => [
    r.name,
    r.points.map(([lat, lon]) => ({ x: lonToWorldX(lon), z: latToWorldZ(lat) })),
  ]),
);
