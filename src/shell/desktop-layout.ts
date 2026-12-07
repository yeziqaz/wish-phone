export type Zone = 'grid' | 'dock';
export type Layout = Record<Zone, string[]>;
export const DOCK_LIMIT = 4;

/** Ignore stale IDs, keep each app once, and append newly registered apps. */
export function reconcile(saved: unknown, defaults: Layout): Layout {
  const result: Layout = { grid: [], dock: [] };
  const missing = new Set([...defaults.grid, ...defaults.dock]);
  function add(zone: Zone, id: unknown) {
    if (typeof id !== 'string' || !missing.delete(id)) return;
    result[zone === 'dock' && result.dock.length >= DOCK_LIMIT ? 'grid' : zone].push(id);
  }
  for (const zone of ['grid', 'dock'] as const) {
    const ids = (saved as Partial<Layout> | null)?.[zone];
    if (Array.isArray(ids)) ids.forEach(id => add(zone, id));
  }
  for (const zone of ['grid', 'dock'] as const) defaults[zone].forEach(id => add(zone, id));
  return result;
}

/** Drop onto another tile's index; empty space appends to that zone. */
export function move(layout: Layout, id: string, zone: Zone, target?: string): Layout {
  if (![...layout.grid, ...layout.dock].includes(id) ||
      (zone === 'dock' && !layout.dock.includes(id) && layout.dock.length >= DOCK_LIMIT)) return layout;
  const index = target ? layout[zone].indexOf(target) : -1;
  const next = {grid: layout.grid.filter(x => x !== id), dock: layout.dock.filter(x => x !== id)};
  next[zone].splice(index < 0 ? next[zone].length : index, 0, id);
  return next;
}
