import type { Rect } from "./bounds";
import type { Point } from "./connectors";

/** Boundary contact is allowed. Obstacles are inflated before routing to leave room for the stroke and round corners. */
function crosses(a: Point, b: Point, r: Rect, gap = 0): boolean {
  if (a.x === b.x) {
    return (
      a.x > r.x - gap &&
      a.x < r.x + r.w + gap &&
      Math.min(a.y, b.y) < r.y + r.h + gap &&
      Math.max(a.y, b.y) > r.y - gap
    );
  }
  return (
    a.y > r.y - gap &&
    a.y < r.y + r.h + gap &&
    Math.min(a.x, b.x) < r.x + r.w + gap &&
    Math.max(a.x, b.x) > r.x - gap
  );
}

export function blocks(points: Point[], r: Rect, gap = 0): boolean {
  return points.some((p, i) => i > 0 && crosses(points[i - 1]!, p, r, gap));
}

export function inflate(r: Rect, gap: number): Rect {
  return { x: r.x - gap, y: r.y - gap, w: r.w + 2 * gap, h: r.h + 2 * gap };
}

const sorted = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

interface Step {
  cell: number;
  axis: 0 | 1;
  cost: number;
  priority: number;
  parent?: Step;
}

/** Binary min-heap for the routing frontier. Equal scores prefer the path closest to the goal. */
function earlier(a: Step, b: Step) {
  return a.priority < b.priority || (a.priority === b.priority && a.cost > b.cost);
}

function push(queue: Step[], step: Step) {
  let i = queue.length;
  queue.push(step);
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (!earlier(step, queue[parent]!)) break;
    queue[i] = queue[parent]!;
    i = parent;
  }
  queue[i] = step;
}

function pop(queue: Step[]) {
  const first = queue[0]!;
  const last = queue.pop()!;
  if (!queue.length) return first;
  let i = 0;
  while (2 * i + 1 < queue.length) {
    let child = 2 * i + 1;
    if (child + 1 < queue.length && earlier(queue[child + 1]!, queue[child]!)) child++;
    if (!earlier(queue[child]!, last)) break;
    queue[i] = queue[child]!;
    i = child;
  }
  queue[i] = last;
  return first;
}

/** A* on horizontal and vertical tracks through the ports and obstacle boundaries. */
function gridRoute(start: Point, end: Point, obstacles: Rect[]): Point[] | null {
  const xs = sorted([start.x, end.x, ...obstacles.flatMap((r) => [r.x, r.x + r.w])]);
  const ys = sorted([start.y, end.y, ...obstacles.flatMap((r) => [r.y, r.y + r.h])]);
  const width = xs.length;
  const cellFor = (p: Point) => ys.indexOf(p.y) * width + xs.indexOf(p.x);
  const pointFor = (cell: number) => ({ x: xs[cell % width]!, y: ys[Math.floor(cell / width)]! });
  const startCell = cellFor(start);
  const endCell = cellFor(end);
  const queue: Step[] = [{ cell: startCell, axis: 0, cost: 0, priority: 0 }];
  const best = new Map<number, number>([[2 * startCell, 0]]);
  while (queue.length) {
    const step = pop(queue);
    if (step.cost !== best.get(2 * step.cell + step.axis)) continue;
    if (step.cell === endCell) {
      const route: Point[] = [];
      for (let s: Step | undefined = step; s; s = s.parent) route.push(pointFor(s.cell));
      return route.reverse();
    }
    const p = pointFor(step.cell);
    const x = step.cell % width;
    const neighbors: number[] = [];
    if (x > 0) neighbors.push(step.cell - 1);
    if (x + 1 < width) neighbors.push(step.cell + 1);
    if (step.cell >= width) neighbors.push(step.cell - width);
    if (step.cell + width < width * ys.length) neighbors.push(step.cell + width);
    for (const cell of neighbors) {
      const q = pointFor(cell);
      const axis = p.y === q.y ? 0 : 1;
      const key = 2 * cell + axis;
      const bendCost = step.parent && step.axis !== axis ? 16 : 0;
      const cost = step.cost + Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + bendCost;
      if (cost >= (best.get(key) ?? Infinity) || obstacles.some((r) => crosses(p, q, r))) continue;
      best.set(key, cost);
      push(queue, {
        cell,
        axis,
        cost,
        priority: cost + Math.abs(end.x - q.x) + Math.abs(end.y - q.y),
        parent: step,
      });
    }
  }
  return null;
}

/** Only introduce tracks for objects a candidate route actually hits, including objects encountered on a detour. */
export function detour(
  start: Point,
  end: Point,
  endpoints: Rect[],
  obstacles: Rect[],
  initial: Point[],
): Point[] | null {
  const active = new Set(endpoints);
  for (const r of obstacles) if (blocks(initial, r)) active.add(r);
  for (;;) {
    const path = gridRoute(start, end, [...active]);
    if (!path) return null;
    const previousSize = active.size;
    for (const r of obstacles) if (!active.has(r) && blocks(path, r)) active.add(r);
    if (active.size === previousSize) return path;
  }
}
