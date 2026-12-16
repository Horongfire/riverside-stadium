/* Riverside Stadium: a two-tier football bowl on the river. The pitch runs
   along x, the main stand is on the -z side. */
import * as THREE from 'three';
import { venue } from './venue/engine.js';

const V2 = THREE.Vector2, V3 = THREE.Vector3;
const HX = 52.5, HZ = 34;

function zoneOf(sec, deck) {
  const { x, z } = sec.center, up = deck ? 'Upper' : 'Lower';
  if (Math.abs(x) <= 42) return z < 0 ? { zone: `${up} main stand`, price: deck ? 52 : 74 } : { zone: `${up} east stand`, price: deck ? 44 : 60 };
  if (Math.abs(z) <= 22) return { zone: `${up} ${x > 0 ? 'river' : 'town'} end`, price: deck ? 28 : 36 };
  return { zone: `${up} corner`, price: deck ? 34 : 46 };
}

/* ---------- the pitch ---------- */
function pitchTexture(renderer, size) {
  const span = 150, k = size / span;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const P = (x, z) => [(x + span / 2) * k, (z + span / 2) * k];
  let seed = 4; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#2c5e2c'; g.fillRect(0, 0, size, size);
  // mown stripes across the length
  const w = 105 / 18;
  for (let i = -14; i < 14; i++) { if (i % 2) continue; const [a] = P(i * w, 0); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(a, 0, w * k, size); }
  for (let i = 0; i < size * size * 0.01; i++) { g.fillStyle = R() < 0.5 ? `rgba(14,40,14,${0.3 * R()})` : `rgba(150,200,110,${0.12 * R()})`; g.fillRect(R() * size, R() * size, 1.5, 1.5); }
  // lines
  g.strokeStyle = 'rgba(246,246,240,0.95)'; g.lineWidth = 0.12 * k;
  const rect = (x0, z0, x1, z1) => { const [a, b] = P(x0, z0), [c2, d] = P(x1, z1); g.strokeRect(a, b, c2 - a, d - b); };
  const circ = (x, z, r, a0 = 0, a1 = Math.PI * 2) => { const [a, b] = P(x, z); g.beginPath(); g.arc(a, b, r * k, a0, a1); g.stroke(); };
  rect(-HX, -HZ, HX, HZ);
  { const [a, b] = P(0, -HZ), [, d] = P(0, HZ); g.beginPath(); g.moveTo(a, b); g.lineTo(a, d); g.stroke(); }
  circ(0, 0, 9.15);
  for (const s of [-1, 1]) {
    rect(s * HX, -20.16, s * (HX - 16.5), 20.16); rect(s * HX, -9.16, s * (HX - 5.5), 9.16);
    const a = Math.acos(5.5 / 9.15);
    circ(s * (HX - 11), 0, 9.15, s > 0 ? Math.PI - a : -a, s > 0 ? Math.PI + a : a);
    for (const t of [-1, 1]) circ(s * HX, t * HZ, 1, 0, Math.PI * 2);
  }
  g.fillStyle = 'rgba(246,246,240,0.95)';
  for (const [x, z] of [[0, 0], [-HX + 11, 0], [HX - 11, 0]]) { const [a, b] = P(x, z); g.beginPath(); g.arc(a, b, 0.2 * k, 0, Math.PI * 2); g.fill(); }
  // keep only the pitch and the run-off inside the stands green; corners outside the arc go dark
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

function goal(group, x) {
  const s = Math.sign(x), white = new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.4 });
  const post = (a, b) => { const len = a.distanceTo(b); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 10), white); m.position.copy(a).lerp(b, 0.5); m.lookAt(b); m.rotateX(Math.PI / 2); m.castShadow = true; group.add(m); };
  const p = (z, y, d = 0) => new V3(x + s * d, y, z);
  post(p(-3.66, 0), p(-3.66, 2.44)); post(p(3.66, 0), p(3.66, 2.44)); post(p(-3.66, 2.44), p(3.66, 2.44));
  // net: a grid of lines over the back and sides
  const pts = [], D = 2.2;
  for (let z = -3.66; z <= 3.67; z += 0.3) { pts.push(p(z, 2.44), p(z, 2.44, 1.2), p(z, 2.44, 1.2), p(z, 0, D)); }
  for (let y = 0; y <= 2.45; y += 0.3) { const d = 1.2 + (D - 1.2) * (1 - y / 2.44); pts.push(p(-3.66, y, d), p(3.66, y, d)); for (const z of [-3.66, 3.66]) pts.push(p(z, y, 0), p(z, y, d)); }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#e9eef0', transparent: true, opacity: 0.55 })));
}

function screen(ctx, pos, yaw) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 820;
  const g = c.getContext('2d');
  g.fillStyle = '#04070a'; g.fillRect(0, 0, 2048, 820);
  g.font = '800 200px Archivo, sans-serif'; g.textBaseline = 'middle';
  g.fillStyle = '#eef2f4'; g.fillText('RIV', 120, 330); g.textAlign = 'right'; g.fillText('NGT', 1928, 330);
  g.textAlign = 'center'; g.fillStyle = '#5ce1e6'; g.fillText('19:45', 1024, 330);
  g.font = '600 72px Archivo, sans-serif'; g.fillStyle = '#9aa6ad'; g.fillText('Matchday 27, kick-off tonight', 1024, 620);
  g.fillStyle = 'rgba(0,0,0,0.4)'; for (let i = 0; i < 2048; i += 5) g.fillRect(i, 0, 1.4, 820); for (let j = 0; j < 820; j += 5) g.fillRect(0, j, 2048, 1.4);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const grp = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(22, 8.8), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.material.color.setScalar(1.4); face.position.z = 0.36;
  grp.add(face, new THREE.Mesh(new THREE.BoxGeometry(23, 9.8, 0.7), ctx.M.roof));
  grp.position.copy(pos); grp.rotation.y = yaw; ctx.group.add(grp);
}

function build(ctx) {
  const { P, group, out, M, renderer, lite } = ctx;
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(150, 150).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: pitchTexture(renderer, lite ? 2048 : 4096), roughness: 0.9 }));
  grass.receiveShadow = true; group.add(grass);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(1600, 64).rotateX(-Math.PI / 2).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#0b0d10', roughness: 0.95 }));
  plaza.receiveShadow = true; group.add(plaza);
  goal(group, -HX); goal(group, HX);
  for (const x of [-HX, HX]) for (const z of [-HZ, HZ]) {
    const flag = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6).translate(x, 0.75, z), M.steel); group.add(flag);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3).translate(x + 0.2 * -Math.sign(x), 1.35, z), new THREE.MeshStandardMaterial({ color: '#5ce1e6', side: THREE.DoubleSide })); group.add(cloth);
  }
  // advertising boards around the pitch
  const boardText = 'RIVERSIDE STADIUM      LOWER TIER FROM $36      RIVERSIDE FC VS NORTHGATE      MATCHDAY 27      ';
  const ring = P.frame(P.roundRect(HX + 4, HZ + 3.2, 4), { closed: true, step: 0.6 });
  P.band(ring, out, { d: 0, y0: 0.05, height: 0.9, text: boardText });

  const bowl = P.frame(P.roundRect(HX + 8, HZ + 8, 14), { closed: true, step: 0.5 });
  const fascia = 'RIVERSIDE FC VS NORTHGATE      KICK-OFF 19:45      LOWER TIER FROM $36      UPPER TIER FROM $28      ';
  const lower = out.sections.length;
  P.tier(bowl, { name: 'Lower tier', d0: 0, rows: 22, tread: 0.8, rise: 0.38, h0: 1.4, drop: 1.4, wall: 2.6, sections: 28, first: 101, ribbon: { height: 0.9, text: boardText } }, out);
  const upper = out.sections.length;
  P.tier(bowl, { name: 'Upper tier', d0: 22.8, rows: 20, tread: 0.86, rise: 0.6, h0: 16, drop: 4.2, wall: 2.8, sections: 28, first: 201, ribbon: { height: 1.3, text: fascia }, roof: { depth: 10, rise: 3 } }, out);
  out.sections.forEach((sec, i) => { if (i < lower) return; Object.assign(sec, zoneOf(sec, i >= upper)); });
  screen(ctx, new V3(-HX - 30, 34, 0), Math.PI / 2);
  screen(ctx, new V3(HX + 30, 34, 0), -Math.PI / 2);

  // the river behind the main stand and the city round the rest
  const river = new THREE.Mesh(new THREE.PlaneGeometry(4000, 380).rotateX(-Math.PI / 2).translate(0, 0.02, -420), new THREE.MeshStandardMaterial({ color: '#03060b', roughness: 0.12, metalness: 0.9 }));
  group.add(river);
  P.city(group, { inner: 210, outer: 1300, count: lite ? 700 : 1300, seed: 8, avoid: (x, z) => z < -220 && z > -620 });
  const lamps = [];
  for (let x = -1400; x <= 1400; x += 16) { lamps.push(new V3(x, 4, -232), new V3(x, 4, -608)); }
  for (const bx of [-480, 520]) for (let z = -600; z <= -240; z += 14) for (const sx of [-9, 9]) lamps.push(new V3(bx + sx, 12, z));
  const lampMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.8, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd28f').multiplyScalar(4), toneMapped: false }), lamps.length);
  lamps.forEach((p, i) => lampMesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
  group.add(lampMesh);
}

// RIVERSIDE spelled in pale seats across the lower east stand, the way clubs do it
const word = (() => {
  const c = document.createElement('canvas'); c.width = 160; c.height = 22;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 160, 22);
  g.fillStyle = '#fff'; g.font = '800 20px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('RIVERSIDE', 80, 12);
  return { data: c.getContext('2d').getImageData(0, 0, 160, 22).data, w: 160, h: 22 };
})();
function tint(s) {
  if (s.section.tier !== 'Lower tier' || s.pos.z < HZ + 8 || Math.abs(s.pos.x) > 44) return null;
  const u = (44 - s.pos.x) / 88, v = 1 - s.row / 21;
  const px = Math.floor(u * word.w), py = Math.floor(v * word.h);
  return word.data[(py * word.w + px) * 4] > 128 ? '#e9e4dc' : null;
}

await Promise.all(['800 92px Archivo', '800 20px Archivo', '600 72px Archivo'].map((f) => document.fonts.load(f))).catch(() => {});
window.venueDemo = venue({
  build, tint,
  sky: '#05070b', fog: 0.0011,
  accent: '#5ce1e6', seatColor: '#9b1d2e', takenColor: '#2a2c31', concrete: '#8b8f95', roofColor: '#30353d',
  keyPos: new V3(60, 170, -110), key: 2.7, hemi: 0.7, env: 0.38,
  radius: 135, maxDistance: 480,
  overview: { pos: new V3(70, 190, -175), target: new V3(0, 0, 0) },
  focus: new V3(0, 0.5, 0),
  near: 75, far: 280,
  sectionWord: 'Block',
  freeWord: 'Cyan',
  code: 'RS',
});
