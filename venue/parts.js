/* Venue kit, parts: plan curves, stepped stands with real seats, aisles,
   rails, LED ribbons, section signs and a night city. Units are metres,
   y is up, the field sits at y = 0. Shared by every Perigee ticketing demo. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V2 = THREE.Vector2, V3 = THREE.Vector3;

/* ---------- seeded random ---------- */
export function rng(seed = 7) {
  let s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/* ---------- plan curves in (x, z) ---------- */
export function resample(pts, step, closed = false) {
  const src = closed ? [...pts, pts[0]] : pts;
  const out = [src[0].clone()];
  let carry = 0;
  for (let i = 1; i < src.length; i++) {
    const a = src[i - 1], b = src[i], len = a.distanceTo(b);
    let t = step - carry;
    while (t <= len) { out.push(a.clone().lerp(b, t / len)); t += step; }
    carry = len - (t - step);
  }
  if (closed) out.pop(); else if (out[out.length - 1].distanceTo(src[src.length - 1]) > step * 0.3) out.push(src[src.length - 1].clone());
  return out;
}
export function arc(cx, cz, r, a0, a1, n = 48) { // angles measured from +z toward +x
  const pts = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push(new V2(cx + Math.sin(a) * r, cz + Math.cos(a) * r)); }
  return pts;
}
export function roundRect(hx, hz, r) {
  const q = Math.PI / 2;
  return [
    ...arc(hx - r, hz - r, r, 0, q, 16), ...arc(hx - r, -hz + r, r, q, 2 * q, 16),
    ...arc(-hx + r, -hz + r, r, 2 * q, 3 * q, 16), ...arc(-hx + r, hz - r, r, 3 * q, 4 * q, 16),
  ];
}
export function ellipse(a, b, n = 160) {
  const pts = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push(new V2(Math.sin(t) * a, Math.cos(t) * b)); }
  return pts;
}
// points with outward normals (away from `center`) and running length
export function frame(raw, { closed = false, step = 0.5, center = new V2() } = {}) {
  const p = resample(raw, step, closed), N = p.length, n = [], s = [0];
  for (let i = 0; i < N; i++) {
    const a = p[closed ? (i - 1 + N) % N : Math.max(i - 1, 0)], b = p[closed ? (i + 1) % N : Math.min(i + 1, N - 1)];
    const t = b.clone().sub(a).normalize();
    n.push(new V2(t.y, -t.x));
    if (i) s.push(s[i - 1] + p[i].distanceTo(p[i - 1]));
  }
  let vote = 0;
  for (let i = 0; i < N; i++) vote += n[i].dot(p[i].clone().sub(center));
  if (vote < 0) n.forEach((v) => v.negate());
  return { p, n, s, closed, N, flipped: vote < 0, length: s[N - 1] + (closed ? p[N - 1].distanceTo(p[0]) : 0) };
}
const at = (f, i, d, y) => new V3(f.p[i].x + f.n[i].x * d, y, f.p[i].y + f.n[i].y * d);

/* ---------- geometry helpers ---------- */
class Builder {
  constructor() { this.pos = []; this.uv = []; this.idx = []; }
  // quads between two equal-length rows of points
  strip(a, b, uA = null, flip = false) {
    const o = this.pos.length / 3;
    for (const v of a) this.pos.push(v.x, v.y, v.z);
    for (const v of b) this.pos.push(v.x, v.y, v.z);
    const m = a.length;
    for (let i = 0; i < m; i++) { const u = uA ? uA[i] : i / (m - 1); this.uv.push(u, 0); }
    for (let i = 0; i < m; i++) { const u = uA ? uA[i] : i / (m - 1); this.uv.push(u, 1); }
    for (let i = 0; i < m - 1; i++) {
      const p = o + i, q = o + i + 1, r = o + m + i + 1, t = o + m + i;
      if (flip) this.idx.push(p, q, r, p, r, t); else this.idx.push(p, r, q, p, t, r);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx); g.computeVertexNormals();
    return g;
  }
}
function indexRange(f, i0, i1) { // inclusive range along the curve, wrapping on closed curves
  const out = [];
  if (f.closed) { let i = i0; for (let k = 0; k <= ((i1 - i0 + f.N) % f.N || f.N); k++) { out.push(i % f.N); i++; } }
  else for (let i = i0; i <= i1; i++) out.push(i);
  return out;
}
function lengths(points) { const s = [0]; for (let i = 1; i < points.length; i++) s.push(s[i - 1] + points[i].distanceTo(points[i - 1])); return s; }

/* ---------- the seat: a moulded shell on two steel standards ---------- */
export function seatGeometry(kind = 'stadium') {
  if (kind === 'folding') {
    const pan = new THREE.BoxGeometry(0.44, 0.035, 0.4).translate(0, 0.45, 0.02);
    const back = new THREE.BoxGeometry(0.44, 0.24, 0.03).rotateX(-0.12).translate(0, 0.78, -0.2);
    const legs = [-0.2, 0.2].flatMap((x) => [
      new THREE.BoxGeometry(0.022, 0.9, 0.022).rotateX(0.12).translate(x, 0.45, -0.14),
      new THREE.BoxGeometry(0.022, 0.48, 0.022).rotateX(-0.28).translate(x, 0.23, 0.12),
    ]);
    return { shell: mergeGeometries([pan, back]), frame: mergeGeometries(legs), simple: mergeGeometries([pan.clone(), back.clone()]) };
  }
  if (kind === 'coach' || kind === 'airline') { // upholstered seat with a headrest, on a pedestal; airline adds a seatback screen
    const cushion = new RoundedBoxGeometry(0.46, 0.13, 0.47, 5, 0.05).translate(0, 0.45, 0.02);
    const back = new RoundedBoxGeometry(0.46, 0.74, 0.13, 5, 0.05); bend(back, 0.03, 0.02); back.rotateX(-0.17).translate(0, 0.86, -0.24);
    const head = new RoundedBoxGeometry(0.34, 0.17, 0.1, 5, 0.04).rotateX(-0.17).translate(0, 1.21, -0.28);
    // on the back of the backrest: the folded tray and its latch, and on airline seats a screen
    const onBack = (g, y, z) => { g.translate(0, y, z); bend(g, 0.03, 0.02); return g.rotateX(-0.17).translate(0, 0.86, -0.24); }; // follows the dished back
    const backParts = [onBack(new RoundedBoxGeometry(0.38, 0.27, 0.018, 3, 0.008), -0.13, -0.072), onBack(new THREE.BoxGeometry(0.05, 0.02, 0.02), 0.03, -0.078)];
    if (kind === 'airline') backParts.push(onBack(new RoundedBoxGeometry(0.25, 0.155, 0.02, 3, 0.008), 0.17, -0.074));
    const shell = mergeGeometries([cushion, back, head]);
    const arms = [-0.26, 0.26].map((x) => new RoundedBoxGeometry(0.05, 0.05, 0.44, 2, 0.02).translate(x, 0.66, -0.03));
    const posts = [-0.26, 0.26].map((x) => new THREE.BoxGeometry(0.04, 0.24, 0.05).translate(x, 0.52, -0.2));
    const base = new THREE.BoxGeometry(0.4, 0.38, 0.06).translate(0, 0.19, -0.1);
    // vertex colours: trims take the material colour, the screen is dark glass (used when the frame material has vertexColors)
    const tone = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c).flat(), 3)); return g; };
    const screen = kind === 'airline' ? [tone(backParts.pop(), [0.07, 0.08, 0.1])] : [];
    const frameG = mergeGeometries([...[...arms, ...posts, base, ...backParts].map((g) => tone(g, [1, 1, 1])), ...screen]);
    return { shell, frame: frameG, simple: mergeGeometries([new THREE.BoxGeometry(0.46, 0.13, 0.47).translate(0, 0.45, 0.02), new THREE.BoxGeometry(0.46, 0.85, 0.13).rotateX(-0.17).translate(0, 0.9, -0.24)]) };
  }
  if (kind === 'recliner') {
    const cushion = new RoundedBoxGeometry(0.6, 0.2, 0.62, 3, 0.07).translate(0, 0.42, 0.04);
    const back = new RoundedBoxGeometry(0.6, 0.66, 0.2, 3, 0.08).rotateX(-0.22).translate(0, 0.82, -0.28);
    const arms = [-0.37, 0.37].map((x) => new RoundedBoxGeometry(0.14, 0.32, 0.8, 2, 0.05).translate(x, 0.5, -0.02));
    const base = new THREE.BoxGeometry(0.88, 0.32, 0.7).translate(0, 0.16, -0.02);
    const shell = mergeGeometries([cushion, back, ...arms]);
    return { shell, frame: base, simple: mergeGeometries([new THREE.BoxGeometry(0.88, 0.62, 0.8).translate(0, 0.31, 0), new THREE.BoxGeometry(0.6, 0.6, 0.18).translate(0, 0.9, -0.3)]) };
  }
  // moulded shell: a sculpted pan tipped back and a curved back with a lumbar roll
  const pan = new RoundedBoxGeometry(0.44, 0.06, 0.4, 3, 0.028);
  bend(pan, 0.035, 0); pan.rotateX(0.1).translate(0, 0.43, 0.03);
  const back = new RoundedBoxGeometry(0.44, 0.48, 0.045, 3, 0.02);
  bend(back, 0.06, 0.025); back.rotateX(-0.2).translate(0, 0.74, -0.18);
  const shell = mergeGeometries([pan, back]);
  const standard = (x) => [
    new THREE.BoxGeometry(0.035, 0.4, 0.05).translate(x, 0.2, -0.08),            // upright
    new THREE.BoxGeometry(0.035, 0.03, 0.3).translate(x, 0.015, -0.02),          // foot plate
    new RoundedBoxGeometry(0.05, 0.035, 0.34, 2, 0.015).translate(x, 0.6, -0.04), // arm rest
    new THREE.BoxGeometry(0.03, 0.2, 0.03).translate(x, 0.5, -0.16),             // arm post
  ];
  const frameG = mergeGeometries([...standard(-0.245), ...standard(0.245), new THREE.BoxGeometry(0.49, 0.03, 0.03).translate(0, 0.38, -0.12)].map((g) => (g.index ? g.toNonIndexed() : g)));
  const simple = mergeGeometries([new THREE.BoxGeometry(0.44, 0.06, 0.4).translate(0, 0.43, 0.03), new THREE.BoxGeometry(0.44, 0.48, 0.05).rotateX(-0.2).translate(0, 0.74, -0.18), new THREE.BoxGeometry(0.4, 0.4, 0.05).translate(0, 0.2, -0.08)]);
  return { shell, frame: frameG, simple };
}
function bend(g, depth, lumbar) { // dish the part toward +z at the sides
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.22, y = p.getY(i);
    p.setZ(i, p.getZ(i) - depth * x * x + lumbar * Math.exp(-((y + 0.08) ** 2) / 0.006));
  }
  g.computeVertexNormals();
}

/* ---------- a stepped tier along a curve ----------
   tier: { d0, rows, tread, rise, h0, drop, from, to, sections, prefix, aisle, wall, roof, ribbon }
   sections: count, or an array of {code, zone} spread evenly from `from` to `to` (fractions of the curve) */
export function tier(f, t, out) {
  const T = Object.assign({ aisle: 1.2, drop: 1.1, wall: 2.6, from: 0, to: 1, seatStep: 0.52, rowName: (r) => String.fromCharCode(65 + (r % 26)) }, t);
  const i0 = Math.round(T.from * (f.N - 1)), i1 = Math.round(T.to * (f.N - 1)) - (f.closed && T.to === 1 ? 0 : 0);
  const full = f.closed && T.from === 0 && T.to === 1;
  const ids = full ? [...Array(f.N).keys(), 0] : indexRange(f, i0, i1);
  const dEnd = T.d0 + T.rows * T.tread, hEnd = T.h0 + T.rows * T.rise;
  const B = out.concrete, L = out.lines, R = out.ribbons;
  const row = (d, y) => ids.map((i) => at(f, i, d, y));
  const uAlong = lengths(row(T.d0, 0));
  // treads and risers
  for (let r = 0; r < T.rows; r++) {
    const d = T.d0 + r * T.tread, h = T.h0 + r * T.rise;
    B.strip(row(d, h), row(d + T.tread, h));
    B.strip(row(d + T.tread, h), row(d + T.tread, h + T.rise));
  }
  // front wall, back wall, soffit or fill underneath
  B.strip(row(T.d0, T.h0 - T.drop), row(T.d0, T.h0));
  B.strip(row(T.d0 - 0.25, T.h0 + 0.12), row(T.d0, T.h0 + 0.12), null, true);
  B.strip(row(T.d0 - 0.25, T.h0 - T.drop), row(T.d0 - 0.25, T.h0 + 0.12), null, true);
  B.strip(row(dEnd, hEnd), row(dEnd, hEnd + T.wall));
  B.strip(row(dEnd + 0.4, T.h0 - T.drop - 0.5), row(dEnd + 0.4, hEnd + T.wall), null, true);
  B.strip(row(dEnd, hEnd + T.wall), row(dEnd + 0.4, hEnd + T.wall));
  B.strip(row(T.d0 - 0.25, T.h0 - T.drop), row(dEnd + 0.4, T.h0 - T.drop - 0.5), null, true);
  // glass parapet on top of the front wall
  out.glass.strip(row(T.d0 - 0.12, T.h0 + 0.12), row(T.d0 - 0.12, T.h0 + 1.0));
  out.railPaths.push(row(T.d0 - 0.12, T.h0 + 1.02));
  // LED ribbon on the front face
  if (T.ribbon) {
    const a = row(T.d0 - 0.26, T.h0 - T.drop + 0.15), b = row(T.d0 - 0.26, T.h0 - T.drop + 0.15 + T.ribbon.height);
    const u = uAlong.map((s) => (f.flipped ? -s : s) / T.ribbon.height); // in ribbon heights; signed so the text reads left to right from the field
    R.push({ a, b, u, text: T.ribbon.text });
  }
  // roof canopy with a light strip along its lip
  if (T.roof) {
    const y = hEnd + T.wall, y2 = y + T.roof.rise, inner = dEnd - T.roof.depth;
    out.roof.strip(row(dEnd + 0.4, y + 0.6), row(inner, y2), null, true);
    out.roof.strip(row(dEnd + 0.4, y + 1.4), row(inner, y2 + 0.5));
    out.roof.strip(row(inner, y2), row(inner, y2 + 0.5), null, true);
    out.lamps.strip(row(inner + 0.3, y2 - 0.02), row(inner + 1.1, y2 + 0.06 - 0.02));
    for (let k = 0; k < ids.length; k += 16) {
      const i = ids[k];
      out.trusses.push({ a: at(f, i, dEnd + 0.2, y + 0.4), b: at(f, i, inner + 0.4, y2 - 0.1) });
    }
  }
  // sections, aisles, seats
  const specs = Array.isArray(T.sections) ? T.sections : Array.from({ length: T.sections }, (_, k) => ({ code: String((T.first || 101) + k) }));
  const nS = specs.length, span = ids.length - 1;
  const cut = (k) => Math.round((k / nS) * span);
  for (let k = 0; k <= nS; k++) {
    if (full && k === nS) break;
    aisle(f, ids[Math.min(cut(k), span)], T, out, (k === 0 || k === nS) && !full);
  }
  specs.forEach((spec, k) => {
    const sub = ids.slice(cut(k), cut(k + 1) + 1);
    const sec = { code: spec.code, zone: spec.zone || T.zone || '', tier: T.name, seats: [], rows: T.rows, price: spec.price ?? T.price };
    for (let r = 0; r < T.rows; r++) {
      const d = T.d0 + r * T.tread + T.tread * 0.56, h = T.h0 + r * T.rise;
      const pts = sub.map((i) => at(f, i, d, h)), nrm = sub.map((i) => f.n[i]);
      const s = lengths(pts), len = s[s.length - 1];
      const count = Math.floor((len - T.aisle) / T.seatStep);
      const pad = (len - (count - 1) * T.seatStep) / 2;
      let j = 0;
      for (let c = 0; c < count; c++) {
        const want = pad + c * T.seatStep;
        while (j < s.length - 2 && s[j + 1] < want) j++;
        const u = (want - s[j]) / Math.max(s[j + 1] - s[j], 1e-6);
        const p = pts[j].clone().lerp(pts[j + 1], u);
        const nx = THREE.MathUtils.lerp(nrm[j].x, nrm[j + 1].x, u), nz = THREE.MathUtils.lerp(nrm[j].y, nrm[j + 1].y, u);
        sec.seats.push(out.seats.length);
        out.seats.push({ pos: p, yaw: Math.atan2(-nx, -nz), row: r, rowName: T.rowName(r), num: c + 1, section: null });
      }
    }
    // hit surface (the seating rake) and its outline
    const front = sub.map((i) => at(f, i, T.d0 + 0.05, T.h0 + 0.5)), back = sub.map((i) => at(f, i, dEnd - 0.05, hEnd + 0.5));
    const hb = new Builder(); hb.strip(front, back);
    sec.hit = hb.geometry();
    sec.outline = [...front, ...back.slice().reverse()];
    const mid = sub[Math.floor(sub.length / 2)];
    sec.center = at(f, mid, (T.d0 + dEnd) / 2, (T.h0 + hEnd) / 2 + 0.6);
    sec.inward = new V3(-f.n[mid].x, 0, -f.n[mid].y);
    sec.width = lengths(sub.map((i) => at(f, i, T.d0, 0))).pop();
    sec.depth = dEnd - T.d0;
    sec.sign = { pos: at(f, mid, dEnd - 0.02, hEnd + T.wall * 0.55), yaw: Math.atan2(-f.n[mid].x, -f.n[mid].y) };
    out.sections.push(sec);
  });
}
function aisle(f, i, T, out, edge) {
  const n = new V3(f.n[i].x, 0, f.n[i].y), tan = new V3(-n.z, 0, n.x);
  const yaw = Math.atan2(n.x, n.z);
  for (let r = 0; r < T.rows; r++) {
    const d = T.d0 + r * T.tread, h = T.h0 + r * T.rise;
    for (let k = 0; k < 2; k++) {
      const c = at(f, i, d + T.tread * (0.25 + 0.5 * k), h + (T.rise / 2) * (k + 0.5) - T.rise / 4);
      out.steps.push({ pos: c, yaw, size: new V3(edge ? 0.5 : T.aisle * 0.92, (T.rise / 2) * (k + 0.5) + 0.02, T.tread / 2) });
      out.nosings.push({ pos: c.clone().add(n.clone().multiplyScalar(-T.tread / 4 + 0.02)).setY(h + (T.rise / 2) * (k + 0.5) + 0.012), yaw, size: new V3(edge ? 0.5 : T.aisle * 0.92, 0.012, 0.04) });
    }
  }
  if (!edge) { // centre handrail up the aisle
    const pts = [];
    for (let r = 0; r <= T.rows; r += 1) pts.push(at(f, i, T.d0 + r * T.tread + 0.1, T.h0 + r * T.rise + 0.95));
    out.railPaths.push(pts);
    for (let r = 0; r <= T.rows; r += 3) out.posts.push(at(f, i, T.d0 + r * T.tread + 0.1, T.h0 + r * T.rise));
  }
  void tan;
}

/* ---------- a free-standing LED band along a curve (pitch-side boards) ---------- */
export function band(f, out, { d = 0, y0 = 0, height = 0.9, text }) {
  const ids = f.closed ? [...Array(f.N).keys(), 0] : [...Array(f.N).keys()];
  const a = ids.map((i) => at(f, i, d, y0)), b = ids.map((i) => at(f, i, d, y0 + height));
  const s = lengths(a);
  out.ribbons.push({ a, b, u: s.map((x) => (f.flipped ? -x : x) / height), text });
  out.concrete.strip(ids.map((i) => at(f, i, d + 0.15, 0)), ids.map((i) => at(f, i, d + 0.15, y0 + height)));
}

/* ---------- a flat block of seats on the floor (concert floor, cinema) ---------- */
export function block(out, { code, zone, price, origin, yaw = 0, rows, cols, pitch = 0.92, step = 0.52, rise = 0, gapEvery = 0, gaps = null, gap = 0.9, rowName }) {
  const sec = { code, zone, tier: zone, seats: [], rows, price };
  const fwd = new V3(Math.sin(yaw), 0, Math.cos(yaw)), side = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
  // aisles: either after every `gapEvery` seats, or before each column listed in `gaps`
  const gapsBefore = (c) => (gaps ? gaps.filter((g) => g <= c).length : gapEvery ? Math.floor(c / gapEvery) : 0);
  const W = (cols - 1) * step + gapsBefore(cols - 1) * gap, D = (rows - 1) * pitch;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * step + gapsBefore(c) * gap - W / 2;
    const p = origin.clone().addScaledVector(side, x).addScaledVector(fwd, -r * pitch); p.y += r * rise;
    sec.seats.push(out.seats.length);
    out.seats.push({ pos: p, yaw, row: r, rowName: rowName ? rowName(r) : String.fromCharCode(65 + r), num: c + 1, section: null });
  }
  const corner = (sx, sz, y) => origin.clone().addScaledVector(side, sx).addScaledVector(fwd, sz).setY(origin.y + y);
  const front = [corner(-W / 2 - 0.4, 0.5, 0.6), corner(W / 2 + 0.4, 0.5, 0.6)], back = [corner(-W / 2 - 0.4, -D - 0.5, 0.6 + rows * rise), corner(W / 2 + 0.4, -D - 0.5, 0.6 + rows * rise)];
  const hb = new Builder(); hb.strip(front, back, null, true); sec.hit = hb.geometry();
  sec.outline = [front[0], front[1], back[1], back[0]];
  sec.center = origin.clone().addScaledVector(fwd, -D / 2).setY(origin.y + 0.6 + (rows * rise) / 2);
  sec.inward = fwd.clone(); sec.width = W; sec.depth = D;
  out.sections.push(sec);
  return sec;
}

/* ---------- everything a venue collects while it is built ---------- */
export function collector() {
  return { concrete: new Builder(), glass: new Builder(), roof: new Builder(), lamps: new Builder(), ribbons: [], railPaths: [], posts: [], steps: [], nosings: [], trusses: [], seats: [], sections: [] };
}

// turn the collected parts into meshes
export function realise(out, M, group) {
  const add = (g, m, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; group.add(o); return o; };
  add(out.concrete.geometry(), M.concrete);
  if (out.glass.pos.length) add(out.glass.geometry(), M.glass, false);
  if (out.roof.pos.length) add(out.roof.geometry(), M.roof);
  if (out.lamps.pos.length) add(out.lamps.geometry(), M.lamp, false);
  const box = new THREE.BoxGeometry(1, 1, 1), q = new THREE.Quaternion(), m = new THREE.Matrix4(), up = new V3(0, 1, 0);
  const inst = (list, mat, geo = box) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((s, i) => { q.setFromAxisAngle(up, s.yaw); m.compose(s.pos, q, s.size); im.setMatrixAt(i, m); });
    im.castShadow = true; im.receiveShadow = true; group.add(im);
  };
  inst(out.steps, M.concrete); inst(out.nosings, M.nosing);
  // rails and posts in brushed steel
  const tubes = out.railPaths.filter((p) => p.length > 1).map((p) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), Math.max(8, p.length), 0.025, 5, false));
  if (tubes.length) add(mergeGeometries(tubes), M.steel, false);
  if (out.posts.length) {
    const post = new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6).translate(0, 0.475, 0);
    inst(out.posts.map((p) => ({ pos: p, yaw: 0, size: new V3(1, 1, 1) })), M.steel, post);
  }
  if (out.trusses.length) {
    const beams = out.trusses.map(({ a, b }) => { const len = a.distanceTo(b); const g = new THREE.BoxGeometry(0.25, 0.45, len); const o = new THREE.Object3D(); o.position.copy(a).lerp(b, 0.5); o.lookAt(b); o.updateMatrix(); return g.applyMatrix4(o.matrix); });
    add(mergeGeometries(beams), M.roof);
  }
  return out;
}

/* ---------- LED ribbons: one scrolling canvas shared by every fascia ---------- */
export function ribbonTexture(text, { fg = '#f2b45a', bg = '#07080a', font = '800 92px Archivo, sans-serif' } = {}) {
  // the canvas is a whole number of text repeats wide, so the band tiles without a seam
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = font; const unit = Math.ceil(g.measureText(text).width + 120);
  c.width = unit * Math.max(1, Math.round(4096 / unit)); c.height = 128;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, 128);
  g.font = font; g.textBaseline = 'middle'; g.fillStyle = fg;
  for (let x = 60; x < c.width; x += unit) g.fillText(text, x, 68);
  // LED pitch: dark grid lines across the letters
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < c.width; i += 6) g.fillRect(i, 0, 1.5, 128);
  for (let j = 0; j < 128; j += 6) g.fillRect(0, j, c.width, 1.5);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  t.userData.aspect = c.width / 128;
  return t;
}
export function ribbons(out, group, texFor) {
  const list = [];
  out.ribbons.forEach((rb) => {
    const tex = texFor(rb.text);
    const b = new Builder(); b.strip(rb.a, rb.b, rb.u.map((u) => u / tex.userData.aspect), true);
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xffffff, side: THREE.DoubleSide });
    mat.color.setScalar(1.6);
    const mesh = new THREE.Mesh(b.geometry(), mat); group.add(mesh); list.push(tex);
  });
  return [...new Set(list)];
}

/* ---------- painted section numbers on the back walls (one atlas) ---------- */
export function sectionSigns(sections, group, { fg = '#e9ecef', bg = '#15181d', font = '700 150px Archivo, sans-serif' } = {}) {
  const list = sections.filter((s) => s.sign); if (!list.length) return;
  const cols = 8, cw = 256, ch = 128, rowsN = Math.ceil(list.length / cols);
  const c = document.createElement('canvas'); c.width = cols * cw; c.height = rowsN * ch;
  const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font;
  list.forEach((s, k) => { const x = (k % cols) * cw, y = Math.floor(k / cols) * ch; g.fillStyle = bg; g.fillRect(x + 4, y + 4, cw - 8, ch - 8); g.fillStyle = fg; g.fillText(s.code, x + cw / 2, y + ch / 2 + 6); });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const pos = [], uv = [], idx = [];
  list.forEach((s, k) => {
    const w = 2.4, h = 1.2, o = pos.length / 3, cx = Math.sin(s.sign.yaw), cz = Math.cos(s.sign.yaw);
    const side = new V3(cz, 0, -cx), p = s.sign.pos.clone().add(new V3(cx, 0, cz).multiplyScalar(0.03));
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = p.clone().addScaledVector(side, (sx * w) / 2); v.y += (sy * h) / 2; pos.push(v.x, v.y, v.z); }
    const u0 = (k % cols) / cols, v0 = 1 - (Math.floor(k / cols) + 1) / rowsN;
    uv.push(u0, v0, u0 + 1 / cols, v0, u0 + 1 / cols, v0 + 1 / rowsN, u0, v0 + 1 / rowsN);
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, side: THREE.DoubleSide })));
}

/* ---------- a night city: boxes whose windows light up in a shader ---------- */
export function city(group, { inner = 230, outer = 900, count = 900, seed = 3, avoid = () => false, warm = '#ffcf8a', cool = '#bcd4ff', fog = '#05070b' } = {}) {
  const R = rng(seed), list = [];
  let tries = 0;
  while (list.length < count && tries++ < count * 6) {
    const a = R() * Math.PI * 2, r = inner + Math.pow(R(), 0.8) * (outer - inner);
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (avoid(x, z)) continue;
    const near = 1 - (r - inner) / (outer - inner);
    const h = 12 + Math.pow(R(), 2.2) * (60 + 140 * (1 - near * 0.6));
    list.push({ x, z, w: 14 + R() * 26, d: 14 + R() * 26, h, yaw: Math.round(a / (Math.PI / 2)) * (Math.PI / 2) + (R() - 0.5) * 0.3 });
  }
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uWarm: { value: new THREE.Color(warm) }, uCool: { value: new THREE.Color(cool) }, uFog: { value: new THREE.Color(fog) } },
    vertexShader: `varying vec3 vW; varying vec3 vN; varying float vId;
      void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vId = float(gl_InstanceID);
      gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uWarm; uniform vec3 uCool; uniform vec3 uFog; varying vec3 vW; varying vec3 vN; varying float vId;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){
        vec3 base = vec3(0.012,0.014,0.02);
        if (abs(vN.y) > 0.5) { gl_FragColor = vec4(base*0.6,1.); return; }
        float u = abs(vN.x) > abs(vN.z) ? vW.z : vW.x;
        vec2 cell = vec2(floor(u / 3.1), floor(vW.y / 3.4));
        vec2 f = vec2(fract(u / 3.1), fract(vW.y / 3.4));
        float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.25, f.y) * step(f.y, 0.78);
        float r = h(cell + vId * 3.17);
        float lit = step(0.62, r) * win * step(3.0, vW.y);
        vec3 c = mix(uCool, uWarm, step(0.5, h(cell.yx + vId))) * (0.5 + 0.9 * h(cell * 1.7));
        vec3 col = base + c * lit * 1.4;
        float d = length(vW.xz);
        gl_FragColor = vec4(mix(col, uFog, smoothstep(400., 1100., d) * 0.85), 1.);
      }`,
  });
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V3(0, 1, 0);
  list.forEach((b, i) => { q.setFromAxisAngle(up, b.yaw); m.compose(new V3(b.x, 0, b.z), q, new V3(b.w, b.h, b.d)); im.setMatrixAt(i, m); });
  im.frustumCulled = false; group.add(im);
  return im;
}

/* ---------- a lamp you can see: an emissive panel bank on a pole ---------- */
export function lightTower(group, M, pos, faceTo, { height = 42, cols = 6, rows = 4 } = {}) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, height, 10).translate(0, height / 2, 0), M.steel);
  pole.position.copy(pos); pole.castShadow = true; group.add(pole);
  const head = new THREE.Group(); head.position.set(pos.x, height + 2, pos.z); head.lookAt(faceTo.x, height * 0.2, faceTo.z); group.add(head);
  const frameM = new THREE.Mesh(new THREE.BoxGeometry(cols * 1.25 + 0.6, rows * 1.25 + 0.6, 0.5), M.roof); head.add(frameM);
  const lamp = new THREE.InstancedMesh(new THREE.CircleGeometry(0.48, 18), M.lamp, cols * rows);
  const m = new THREE.Matrix4();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { m.makeTranslation((c - (cols - 1) / 2) * 1.25, (r - (rows - 1) / 2) * 1.25, 0.27); lamp.setMatrixAt(r * cols + c, m); }
  head.add(lamp);
  return head;
}
