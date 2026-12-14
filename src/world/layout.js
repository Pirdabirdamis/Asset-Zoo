// Lays one pack out as a walkable place, using only the catalog's numbers.
//
// Why only the catalog: the page must know where every model stands BEFORE it
// downloads any model file. Then it can fetch just the few models near the
// visitor, and the world looks the same every time you come back.
//
// The shape of the place:
//   - The pack is a small town. Each category is a "district" with a sign.
//   - Inside a district, models stand at their TRUE size in tidy rows, like
//     shelves, with a gap around each one. Rows are sorted so similar-sized
//     things sit together.
//   - Districts sit in rows of their own with wide lanes between them.
//   - The visitor starts on a plaza in front of the first row and looks into town.
//
// Coordinates are meters. x is right, y is up, and the town stretches away from
// the plaza towards NEGATIVE z (that is the way a three.js camera looks by default).
// This file has no imports and touches nothing on the page, so it can be tested
// in plain Node.

const DEFAULTS = {
  gap: 1.4,                 // free space around each model
  minFoot: 0.5,             // tiny models still get a cell at least this wide
  pad: 3,                   // margin inside a district, around its rows
  signSpace: 6,             // free strip along the front of a district, for its sign
  lane: 12,                 // lane between districts
  minDistrictCount: 3,      // a category smaller than this is folded into "Odds and ends"
  maxDistricts: 16,         // so the district list stays short enough to read on a phone
  plazaDistance: 8,         // how far in front of the first row the visitor starts (close enough to see models at once)
  edge: 24,                 // how far past the outermost district the visitor may walk
};

const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function districtTitle(category) {
  const text = String(category).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Put boxes {w, d} into rows no wider than maxWidth. Returns each box's top-left
// corner and the total size. A box wider than maxWidth gets a row to itself.
function shelf(boxes, maxWidth) {
  const places = [];
  let x = 0;
  let z = 0;
  let rowDepth = 0;
  let usedWidth = 0;
  let row = 0;
  for (const box of boxes) {
    if (x > 0 && x + box.w > maxWidth) {       // this one doesn't fit: start the next row
      z += rowDepth;
      x = 0;
      rowDepth = 0;
      row++;
    }
    places.push({ x, z, row });
    x += box.w;
    rowDepth = Math.max(rowDepth, box.d);
    usedWidth = Math.max(usedWidth, x);
  }
  return { places, width: usedWidth, depth: z + rowDepth };
}

// Group the pack's models into districts, folding small categories together.
function groupIntoDistricts(models, opts) {
  const byCategory = new Map();
  for (const model of models) {
    if (!byCategory.has(model.category)) byCategory.set(model.category, []);
    byCategory.get(model.category).push(model);
  }
  const cats = [...byCategory.entries()]
    .map(([name, list]) => ({ name, list }))
    .sort((a, b) => b.list.length - a.list.length || byName(a.name, b.name));

  const big = cats.filter((c) => c.list.length >= opts.minDistrictCount).slice(0, opts.maxDistricts - 1);
  const rest = cats.filter((c) => !big.includes(c));
  const groups = big.map((c) => ({ id: c.name, title: districtTitle(c.name), models: c.list }));
  if (rest.length) {
    const leftovers = rest.flatMap((c) => c.list);
    groups.push({ id: '_other', title: groups.length ? 'Odds and ends' : 'Everything', models: leftovers });
  }
  return groups;
}

// The main function. `pack` is a catalog pack (with .models). Returns the world:
//   items      one per model: where it stands and how big its cell is
//   districts  one per category group: its box, sign and teleport point
//   spawn      where a visitor starts
//   bounds     how far they may walk
//   near(x, z, r)  the items within r meters (of their edge) of a point
export function layoutPack(pack, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const groups = groupIntoDistricts(pack.models, opts);

  // 1. Inside each district: shelf its models into rows.
  const built = groups.map((group) => {
    const cells = group.models.map((model) => {
      const [sx, , sz] = model.size;
      return { model, w: Math.max(sx, opts.minFoot) + opts.gap, d: Math.max(sz, opts.minFoot) + opts.gap };
    });
    cells.sort((a, b) => b.d - a.d || byName(a.model.name, b.model.name));   // deep things first: tidy rows

    const area = cells.reduce((n, c) => n + c.w * c.d, 0);
    const widest = Math.max(...cells.map((c) => c.w));
    const rowMax = Math.max(widest, clamp(Math.sqrt(area * 1.4), 18, 70));
    const packed = shelf(cells, rowMax);
    return {
      group,
      cells,
      places: packed.places,
      w: packed.width + opts.pad * 2,
      d: packed.depth + opts.pad * 2 + opts.signSpace,
    };
  });

  // 2. Arrange the districts in rows of their own. Biggest districts nearest the plaza.
  built.sort((a, b) => b.cells.length - a.cells.length || byName(a.group.title, b.group.title));
  const outer = built.map((b) => ({ w: b.w + opts.lane, d: b.d + opts.lane }));
  const totalArea = outer.reduce((n, o) => n + o.w * o.d, 0);
  const widestDistrict = Math.max(...outer.map((o) => o.w));
  const worldRow = Math.max(widestDistrict, clamp(Math.sqrt(totalArea * 1.15), 60, 170));
  const town = shelf(outer, worldRow);
  const shiftX = -(town.width - opts.lane) / 2;          // centre the town on x = 0

  // 3. Turn it all into world coordinates.
  const items = [];
  const districts = built.map((b, di) => {
    const left = town.places[di].x + shiftX;              // district box, left edge
    const front = town.places[di].z;                      // distance from the plaza end, at the box front
    const minX = left;
    const maxX = left + b.w;
    const minZ = -(front + b.d);                          // far end (more negative)
    const maxZ = -front;                                  // front edge, nearest the plaza
    const cx = (minX + maxX) / 2;

    b.cells.forEach((cell, k) => {
      const p = b.places[k];
      const x = left + opts.pad + p.x + cell.w / 2;
      const z = -(front + opts.signSpace + opts.pad + p.z + cell.d / 2);
      const [sx, sy, sz] = cell.model.size;
      items.push({
        index: items.length,
        model: cell.model,
        district: di,
        row: p.row,
        x,
        z,
        w: cell.w,
        d: cell.d,
        height: sy,
        radius: 0.5 * Math.hypot(sx, sz),               // how far the model itself reaches from its centre
      });
    });

    return {
      index: di,
      id: b.group.id,
      title: b.group.title,
      count: b.cells.length,
      minX, maxX, minZ, maxZ,
      sign: { x: cx, z: maxZ - 1.5 },
      // Where "Take me there" puts the visitor: in front of the district, looking into it.
      stand: { x: cx, z: maxZ + 3.5, yaw: 0 },
    };
  });

  const spawn = { x: 0, z: opts.plazaDistance, yaw: 0 };
  const bounds = {
    minX: Math.min(...districts.map((d) => d.minX)) - opts.edge,
    maxX: Math.max(...districts.map((d) => d.maxX)) + opts.edge,
    minZ: Math.min(...districts.map((d) => d.minZ)) - opts.edge,
    maxZ: spawn.z + opts.edge,
  };

  return {
    packId: pack.id,
    items,
    districts,
    spawn,
    bounds,
    // Items whose nearest edge is within `r` meters of (x, z). Fine as a plain scan: a pack has a few hundred.
    near(x, z, r) {
      const out = [];
      for (const it of items) {
        if (Math.hypot(it.x - x, it.z - z) - it.radius <= r) out.push(it);
      }
      return out;
    },
  };
}
