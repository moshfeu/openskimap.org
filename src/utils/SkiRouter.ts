// Routing over the ski runs and lifts that are loaded on the map.
//
// The map tiles do not contain a routing graph, so one is built here from the
// run and lift lines: lines are joined where they meet, directions are decided
// from the terrain (you ski down runs and ride up lifts), and short "links"
// connect stations and run ends that are close to each other but not joined.

export type RouteKind = "run" | "lift" | "link";

export interface NetworkLine {
  kind: "run" | "lift";
  // Feature id, used to join the pieces that tiles split a line into.
  id?: string | number;
  oneway?: boolean;
  coordinates: [number, number][];
}

// A route through several waypoints.
export interface PlannedRoute {
  coordinates: [number, number][];
  // One entry per interval between consecutive coordinates.
  kinds: RouteKind[];
  // Index into coordinates of every waypoint.
  waypointIndexes: number[];
  // Waypoints whose leg could not be routed along runs and lifts, so it was
  // drawn as a straight line. The value is the index of the leg's end waypoint.
  straightLegs: number[];
}

export interface RouteResult {
  coordinates: [number, number][];
  // One entry per interval between consecutive coordinates.
  kinds: RouteKind[];
  lengthMeters: number;
}

type Coordinate = [number, number];
type ElevationLookup = (
  points: Coordinate[],
) => Promise<(number | undefined)[]>;

// Ends closer than this to another line are treated as joined to it.
const JUNCTION_METERS = 6;
// Ends closer than this (but not joined) get a walking link.
const LINK_METERS = 35;
// A line whose ends differ less than this (as slope) is flat: usable both ways.
const FLAT_GRADE = 0.03;
const LIFT_COST_FACTOR = 0.2;
const LINK_COST_FACTOR = 3;
const FLAT_REVERSE_COST_FACTOR = 1.5;

const EARTH_RADIUS = 6371008.8;

function toMeters(origin: Coordinate, point: Coordinate): [number, number] {
  const cos = Math.cos((origin[1] * Math.PI) / 180);
  return [
    ((point[0] - origin[0]) * Math.PI * EARTH_RADIUS * cos) / 180,
    ((point[1] - origin[1]) * Math.PI * EARTH_RADIUS) / 180,
  ];
}

export function distanceMeters(a: Coordinate, b: Coordinate): number {
  const [dx, dy] = toMeters(a, b);
  return Math.hypot(dx, dy);
}

interface Projection {
  point: Coordinate;
  // Position along the segment, 0..1.
  t: number;
  distance: number;
}

function projectOnSegment(
  p: Coordinate,
  a: Coordinate,
  b: Coordinate,
): Projection {
  const [bx, by] = toMeters(a, b);
  const [px, py] = toMeters(a, p);
  const lengthSquared = bx * bx + by * by;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, (px * bx + py * by) / lengthSquared));
  return {
    point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
    t,
    distance: Math.hypot(px - bx * t, py - by * t),
  };
}

function key(c: Coordinate): string {
  return `${Math.round(c[0] * 1e5)}/${Math.round(c[1] * 1e5)}`;
}

function lineLength(coordinates: Coordinate[]): number {
  let total = 0;
  for (let i = 1; i < coordinates.length; i++) {
    total += distanceMeters(coordinates[i - 1], coordinates[i]);
  }
  return total;
}

// Tiles cut lines at their borders. Put the pieces of one feature back together.
function mergePieces(lines: NetworkLine[]): NetworkLine[] {
  const result: NetworkLine[] = [];
  const byId = new globalThis.Map<string, NetworkLine[]>();
  const seen = new Set<string>();

  for (const line of lines) {
    if (line.coordinates.length < 2) continue;
    // The same piece can come from two overlapping tiles.
    const signature = `${line.kind}|${key(line.coordinates[0])}|${key(line.coordinates[line.coordinates.length - 1])}|${line.coordinates.length}`;
    if (seen.has(signature)) continue;
    seen.add(signature);

    if (line.id === undefined) {
      result.push({ ...line, coordinates: [...line.coordinates] });
    } else {
      const groupKey = `${line.kind}|${line.id}`;
      const group = byId.get(groupKey) ?? [];
      group.push({ ...line, coordinates: [...line.coordinates] });
      byId.set(groupKey, group);
    }
  }

  for (const group of byId.values()) {
    const pieces = [...group];
    let current = pieces.shift()!;
    let progressed = true;
    while (progressed && pieces.length > 0) {
      progressed = false;
      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];
        const cs = current.coordinates;
        const ps = piece.coordinates;
        const cStart = key(cs[0]);
        const cEnd = key(cs[cs.length - 1]);
        const pStart = key(ps[0]);
        const pEnd = key(ps[ps.length - 1]);
        let joined: Coordinate[] | null = null;
        if (cEnd === pStart) joined = [...cs, ...ps.slice(1)];
        else if (cEnd === pEnd) joined = [...cs, ...[...ps].reverse().slice(1)];
        else if (cStart === pEnd) joined = [...ps, ...cs.slice(1)];
        else if (cStart === pStart)
          joined = [...[...ps].reverse(), ...cs.slice(1)];
        if (joined) {
          current = { ...current, coordinates: joined };
          pieces.splice(i, 1);
          progressed = true;
          break;
        }
      }
    }
    result.push(current);
    result.push(...pieces);
  }
  return result;
}

interface Edge {
  a: number;
  b: number;
  cost: number;
  length: number;
  kind: RouteKind;
  // May be traversed from a to b / from b to a.
  forward: boolean;
  backward: boolean;
}

interface Arc {
  to: number;
  cost: number;
  length: number;
  kind: RouteKind;
  from: Coordinate;
  toPoint: Coordinate;
}

interface Snap {
  edge: number;
  t: number;
  point: Coordinate;
  distance: number;
}

class MinHeap {
  private items: { node: number; priority: number }[] = [];
  get size() {
    return this.items.length;
  }
  push(node: number, priority: number) {
    this.items.push({ node, priority });
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].priority <= this.items[i].priority) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }
  pop() {
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let smallest = i;
        if (
          l < this.items.length &&
          this.items[l].priority < this.items[smallest].priority
        )
          smallest = l;
        if (
          r < this.items.length &&
          this.items[r].priority < this.items[smallest].priority
        )
          smallest = r;
        if (smallest === i) break;
        [this.items[smallest], this.items[i]] = [
          this.items[i],
          this.items[smallest],
        ];
        i = smallest;
      }
    }
    return top;
  }
}

export class SkiNetwork {
  private nodes: Coordinate[] = [];
  private nodeIndex = new globalThis.Map<string, number>();
  private edges: Edge[] = [];
  private adjacency: number[][] = [];

  get edgeCount() {
    return this.edges.length;
  }

  static async build(
    rawLines: NetworkLine[],
    elevationsAlong: ElevationLookup,
  ): Promise<SkiNetwork> {
    const network = new SkiNetwork();
    await network.construct(mergePieces(rawLines), elevationsAlong);
    return network;
  }

  private node(c: Coordinate): number {
    const k = key(c);
    let index = this.nodeIndex.get(k);
    if (index === undefined) {
      index = this.nodes.length;
      this.nodes.push(c);
      this.nodeIndex.set(k, index);
      this.adjacency.push([]);
    }
    return index;
  }

  private addEdge(edge: Edge) {
    if (edge.a === edge.b) return;
    const index = this.edges.length;
    this.edges.push(edge);
    this.adjacency[edge.a].push(index);
    this.adjacency[edge.b].push(index);
  }

  private async construct(
    lines: NetworkLine[],
    elevationsAlong: ElevationLookup,
  ) {
    // 1. Which way can each line be travelled? Decide from its end elevations.
    const ends = lines.flatMap((l) => [
      l.coordinates[0],
      l.coordinates[l.coordinates.length - 1],
    ]);
    const endElevations = ends.length ? await elevationsAlong(ends) : [];

    interface Prepared {
      line: NetworkLine;
      // Coordinates may get extra vertices where other lines join.
      coordinates: Coordinate[];
      forward: boolean;
      backward: boolean;
    }
    const prepared: Prepared[] = lines.map((line, i) => {
      const e0 = endElevations[2 * i];
      const e1 = endElevations[2 * i + 1];
      const length = lineLength(line.coordinates);
      let forward = true;
      let backward = !line.oneway && line.kind === "run";
      if (e0 !== undefined && e1 !== undefined && length > 0) {
        const drop = e0 - e1; // positive: vertex order goes downhill
        const flat = Math.abs(drop) / length < FLAT_GRADE;
        if (line.kind === "run") {
          if (flat) {
            forward = true;
            backward = !line.oneway;
          } else if (drop > 0) {
            forward = true;
            backward = false;
          } else {
            forward = false;
            backward = !line.oneway;
          }
        } else {
          // Lifts go up.
          forward = drop <= 0 || flat;
          backward = drop > 0 && !flat;
        }
      }
      return { line, coordinates: [...line.coordinates], forward, backward };
    });

    // 2. Find where line ends meet other lines.
    interface Join {
      line: number;
      end: 0 | 1;
      target: number;
      segment: number;
      projection: Projection;
    }
    const joins: Join[] = [];
    const links: Join[] = [];

    for (let li = 0; li < prepared.length; li++) {
      const line = prepared[li];
      for (const end of [0, 1] as const) {
        const point =
          line.coordinates[end === 0 ? 0 : line.coordinates.length - 1];
        let best: Join | null = null;
        for (let ti = 0; ti < prepared.length; ti++) {
          if (ti === li) continue;
          const target = prepared[ti];
          // Lifts are only entered at their stations.
          const candidateSegments =
            target.line.kind === "lift"
              ? [0, target.coordinates.length - 2]
              : Array.from(
                  { length: target.coordinates.length - 1 },
                  (_, s) => s,
                );
          for (const s of candidateSegments) {
            const projection = projectOnSegment(
              point,
              target.coordinates[s],
              target.coordinates[s + 1],
            );
            if (target.line.kind === "lift") {
              if (s === 0 && projection.t > 0) continue;
              if (s !== 0 && projection.t < 1) continue;
              if (
                target.coordinates.length === 2 &&
                s === 0 &&
                projection.t > 0
              )
                continue;
            }
            if (
              projection.distance < (best?.projection.distance ?? LINK_METERS)
            ) {
              best = { line: li, end, target: ti, segment: s, projection };
            }
          }
        }
        if (best) {
          if (best.projection.distance <= JUNCTION_METERS) joins.push(best);
          else links.push(best);
        }
      }
    }

    // 3. Apply: insert join/link points into target lines, move joined ends.
    const insertions = new globalThis.Map<
      string,
      { t: number; point: Coordinate }[]
    >();
    const addInsertion = (
      target: number,
      segment: number,
      projection: Projection,
    ) => {
      const k = `${target}/${segment}`;
      const list = insertions.get(k) ?? [];
      list.push({ t: projection.t, point: projection.point });
      insertions.set(k, list);
    };
    for (const join of joins) {
      addInsertion(join.target, join.segment, join.projection);
      const line = prepared[join.line];
      line.coordinates[join.end === 0 ? 0 : line.coordinates.length - 1] =
        join.projection.point;
    }
    for (const link of links) {
      addInsertion(link.target, link.segment, link.projection);
    }
    for (let ti = 0; ti < prepared.length; ti++) {
      const target = prepared[ti];
      const rebuilt: Coordinate[] = [];
      for (let s = 0; s < target.coordinates.length - 1; s++) {
        rebuilt.push(target.coordinates[s]);
        const list = (insertions.get(`${ti}/${s}`) ?? []).sort(
          (x, y) => x.t - y.t,
        );
        for (const item of list) rebuilt.push(item.point);
      }
      rebuilt.push(target.coordinates[target.coordinates.length - 1]);
      target.coordinates = rebuilt;
    }

    // 4. Edges along every line.
    for (const line of prepared) {
      const factor = line.line.kind === "lift" ? LIFT_COST_FACTOR : 1;
      for (let i = 0; i < line.coordinates.length - 1; i++) {
        const length = distanceMeters(
          line.coordinates[i],
          line.coordinates[i + 1],
        );
        const a = this.node(line.coordinates[i]);
        const b = this.node(line.coordinates[i + 1]);
        this.addEdge({
          a,
          b,
          length,
          cost: length * factor,
          kind: line.line.kind,
          forward: line.forward,
          backward: line.backward,
        });
        const last = this.edges[this.edges.length - 1];
        if (last && last.a === a && last.b === b && line.line.kind === "run") {
          // Walking back up a flat run is slower than skiing it.
          if (line.backward && !line.forward)
            last.cost = length * FLAT_REVERSE_COST_FACTOR;
        }
      }
    }

    // 5. Links between ends and nearby lines.
    for (const link of links) {
      const line = prepared[link.line];
      const from =
        line.coordinates[link.end === 0 ? 0 : line.coordinates.length - 1];
      const a = this.node(from);
      const b = this.node(link.projection.point);
      const length = distanceMeters(from, link.projection.point);
      this.addEdge({
        a,
        b,
        length,
        cost: length * LINK_COST_FACTOR + 10,
        kind: "link",
        forward: true,
        backward: true,
      });
    }
  }

  // The closest point on the network, or null if nothing is within maxMeters.
  snap(point: Coordinate, maxMeters: number): Snap | null {
    let best: Snap | null = null;
    for (let i = 0; i < this.edges.length; i++) {
      const edge = this.edges[i];
      if (edge.kind === "link") continue;
      const projection = projectOnSegment(
        point,
        this.nodes[edge.a],
        this.nodes[edge.b],
      );
      if (
        projection.distance <= maxMeters &&
        projection.distance < (best?.distance ?? Infinity)
      ) {
        best = {
          edge: i,
          t: projection.t,
          point: projection.point,
          distance: projection.distance,
        };
      }
    }
    return best;
  }

  // Cheapest path between two snapped points, or null if there is none.
  route(from: Snap, to: Snap): RouteResult | null {
    const START = -1;
    const END = -2;
    const overlay = new globalThis.Map<number, Arc[]>();
    const position = (n: number): Coordinate =>
      n === START ? from.point : n === END ? to.point : this.nodes[n];
    const addArc = (u: number, v: number, edge: Edge, fraction: number) => {
      const list = overlay.get(u) ?? [];
      list.push({
        to: v,
        cost: edge.cost * fraction,
        length: edge.length * fraction,
        kind: edge.kind,
        from: position(u),
        toPoint: position(v),
      });
      overlay.set(u, list);
    };

    const attach = (snap: Snap, virtual: number) => {
      const edge = this.edges[snap.edge];
      // Arcs into and out of the virtual node, in the directions allowed.
      if (edge.forward) {
        addArc(edge.a, virtual, edge, snap.t);
        addArc(virtual, edge.b, edge, 1 - snap.t);
      }
      if (edge.backward) {
        addArc(edge.b, virtual, edge, 1 - snap.t);
        addArc(virtual, edge.a, edge, snap.t);
      }
    };
    attach(from, START);
    attach(to, END);

    if (from.edge === to.edge) {
      const edge = this.edges[from.edge];
      const delta = to.t - from.t;
      if ((delta >= 0 && edge.forward) || (delta <= 0 && edge.backward)) {
        addArc(START, END, edge, Math.abs(delta));
      }
    }

    const neighbours = (u: number): Arc[] => {
      const arcs: Arc[] = [...(overlay.get(u) ?? [])];
      if (u >= 0) {
        for (const edgeIndex of this.adjacency[u]) {
          const edge = this.edges[edgeIndex];
          if (edge.a === u && edge.forward) {
            arcs.push({
              to: edge.b,
              cost: edge.cost,
              length: edge.length,
              kind: edge.kind,
              from: this.nodes[u],
              toPoint: this.nodes[edge.b],
            });
          }
          if (edge.b === u && edge.backward) {
            arcs.push({
              to: edge.a,
              cost: edge.cost,
              length: edge.length,
              kind: edge.kind,
              from: this.nodes[u],
              toPoint: this.nodes[edge.a],
            });
          }
        }
      }
      return arcs;
    };

    const dist = new globalThis.Map<number, number>([[START, 0]]);
    const previous = new globalThis.Map<number, { node: number; arc: Arc }>();
    const heap = new MinHeap();
    heap.push(START, 0);
    while (heap.size > 0) {
      const { node, priority } = heap.pop();
      if (priority > (dist.get(node) ?? Infinity)) continue;
      if (node === END) break;
      for (const arc of neighbours(node)) {
        const next = priority + arc.cost;
        if (next < (dist.get(arc.to) ?? Infinity)) {
          dist.set(arc.to, next);
          previous.set(arc.to, { node, arc });
          heap.push(arc.to, next);
        }
      }
    }
    if (!previous.has(END) && from.edge !== to.edge) return null;
    if (!previous.has(END)) return null;

    const arcs: Arc[] = [];
    for (let n = END; n !== START;) {
      const step = previous.get(n)!;
      arcs.push(step.arc);
      n = step.node;
    }
    arcs.reverse();

    const coordinates: Coordinate[] = [arcs[0].from];
    const kinds: RouteKind[] = [];
    let lengthMeters = 0;
    for (const arc of arcs) {
      coordinates.push(arc.toPoint);
      kinds.push(arc.kind);
      lengthMeters += arc.length;
    }
    return { coordinates, kinds, lengthMeters };
  }
}
