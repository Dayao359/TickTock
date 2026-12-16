export type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Insets = { left: number; right: number; top: number; bottom: number };
export type Cell = Point & Size;

export function positionCapsule(anchor: Point, menu: Size, window: Size, insets: Insets): Point {
  const minX = insets.left + 16;
  const minY = insets.top + 16;
  const maxX = window.width - insets.right - 16 - menu.width;
  const maxY = window.height - insets.bottom - 16 - menu.height;
  const above = anchor.y - 16 - menu.height;
  const below = anchor.y + 16;
  const top = above >= minY || above - minY >= maxY - below ? above : below;
  return {
    x: Math.max(minX, Math.min(anchor.x - menu.width / 2, maxX)),
    y: Math.max(minY, Math.min(top, maxY)),
  };
}

// While scrubbing, follow the nearest enabled action. Committing requires an exact hit.
export function hitCapsule(point: Point, menu: Size, cells: (Cell | undefined)[], hover: boolean) {
  const { x, y } = point;
  if (!hover) return cells.findIndex(c => !!c && x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height);
  if (x < -24 || y < -24 || x > menu.width + 24 || y > menu.height + 24) return -1;
  let closest = -1;
  let distance = Infinity;
  cells.forEach((cell, i) => {
    if (!cell) return;
    const dx = Math.abs(x - cell.x - cell.width / 2);
    if (dx < distance) { closest = i; distance = dx; }
  });
  return closest;
}
