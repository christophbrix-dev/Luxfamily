// Is it dark outside? The sun list sent a family to a playground in the forest
// at half past six on a January evening.
//
// Worked out from the date, so that it holds without a network too. Good to a
// few minutes, which is all this is used for. No imports, so
// scripts/test-daylight.mjs can run it under plain node.

const WILTZ = { lat: 49.9663, lng: 5.9333 };
const rad = Math.PI / 180;

/** Sunrise and sunset on that day, as moments. */
export function daylight(day: Date, at = WILTZ): { from: Date; to: Date } {
  const noon = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 12);
  const n = (noon - Date.UTC(day.getFullYear(), 0, 1, 12)) / 86_400_000;
  const g = (2 * Math.PI / 365) * n;
  // Spencer's series: the equation of time in minutes, and the declination.
  const late = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const half = Math.acos(Math.cos(90.833 * rad) / (Math.cos(at.lat * rad) * Math.cos(decl)) - Math.tan(at.lat * rad) * Math.tan(decl)) / rad * 4;
  const middle = noon - (4 * at.lng + late) * 60_000;
  return { from: new Date(middle - half * 60_000), to: new Date(middle + half * 60_000) };
}

/** Half an hour after sunset one still sees the swing. */
const DUSK = 30 * 60_000;

/** Too dark for a playground, until tomorrow morning. Before dawn today is still ahead. */
export const darkTonight = (now: Date): boolean => now.getTime() > daylight(now).to.getTime() + DUSK;
