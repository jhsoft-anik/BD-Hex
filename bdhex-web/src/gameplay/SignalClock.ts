/**
 * Port of legacy SignalClock.kt: shared 14 s traffic-signal cycle.
 * state 2 = green, 1 = amber, 0 = red. NS offset 0, EW offset 7 s.
 * Signal visuals and traffic agents both read this clock.
 */
const CYCLE = 14;

export function stateAtOffset(offsetSec: number): number {
  const elapsed = performance.now() / 1000;
  const u = (((elapsed + offsetSec) % CYCLE) + CYCLE) % CYCLE;
  if (u < 5.9) return 2;
  if (u < 7.0) return 1;
  return 0;
}

export function nsState(): number {
  return stateAtOffset(0);
}

export function ewState(): number {
  return stateAtOffset(7);
}
