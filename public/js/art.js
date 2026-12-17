// Block 9B: engraved SVG relics for the Memory Cabinet (original line-art, no external assets).
// Every drawing is a static list of shape records rendered with createElementNS only.
export const SVG_NS = "http://www.w3.org/2000/svg";

const P = (d, c) => ["path", { d }, c];
const C = (cx, cy, r, c) => ["circle", { cx, cy, r }, c];
const E = (cx, cy, rx, ry, c) => ["ellipse", { cx, cy, rx, ry }, c];
const R = (x, y, width, height, c, rx = 0) => ["rect", { x, y, width, height, rx }, c];
const L = (x1, y1, x2, y2, c = "s-ink e-thin") => ["line", { x1, y1, x2, y2 }, c];
const G = (points, c) => ["polygon", { points }, c];
const f1 = n => Math.round(n * 10) / 10;

function hatch(x1, y1, x2, y2, count, dx, dy, c = "s-ink e-thin") {
  const out = [];
  for (let i = 0; i < count; i++) out.push(L(f1(x1 + dx * i), f1(y1 + dy * i), f1(x2 + dx * i), f1(y2 + dy * i), c));
  return out;
}
function ring(cx, cy, r1, r2, count, c = "s-gold e-thin") {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2;
    out.push(L(f1(cx + Math.cos(a) * r1), f1(cy + Math.sin(a) * r1), f1(cx + Math.cos(a) * r2), f1(cy + Math.sin(a) * r2), c));
  }
  return out;
}
const medal = (inner = "f-paper") => [C(32, 32, 29.5, inner + " s-gold"), C(32, 32, 26, "f-none s-gold e-thin"), ...ring(32, 32, 26.8, 28.6, 36)];
function cube(cx, cy, s, top, left, right, line = "s-ink") {
  const w = f1(s * 0.866), h = f1(s / 2);
  return [
    G(`${cx},${cy - s} ${f1(cx + w)},${f1(cy - h)} ${cx},${cy} ${f1(cx - w)},${f1(cy - h)}`, `${top} ${line}`),
    G(`${f1(cx - w)},${f1(cy - h)} ${cx},${cy} ${cx},${cy + s} ${f1(cx - w)},${f1(cy + h)}`, `${left} ${line}`),
    G(`${cx},${cy} ${f1(cx + w)},${f1(cy - h)} ${f1(cx + w)},${f1(cy + h)} ${cx},${cy + s}`, `${right} ${line}`)
  ];
}
function gear(cx, cy, r, teeth, depth) {
  const pts = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2, rr = (i % 4 === 1 || i % 4 === 2) ? r + depth : r;
    pts.push(`${f1(cx + Math.cos(a) * rr)},${f1(cy + Math.sin(a) * rr)}`);
  }
  return G(pts.join(" "), "f-gold s-ink");
}

const rot = (cx, cy, deg, pts) => pts.map(([x, y]) => { const a = deg * Math.PI / 180, dx = x - cx, dy = y - cy; return `${f1(cx + dx * Math.cos(a) - dy * Math.sin(a))},${f1(cy + dx * Math.sin(a) + dy * Math.cos(a))}`; }).join(" ");
const dots = (cx, cy, r, n, size, c) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return C(f1(cx + Math.cos(a) * r), f1(cy + Math.sin(a) * r), size, c); });

export const RELIC_SHAPES = {
  harvey_note: [
    P("M13 14 L44 9 L50 46 L19 52 Z", "f-paper s-ink"), P("M13 14 L19 52 L17 53 L11 15 Z", "f-brown s-ink"),
    ...hatch(18, 20, 42, 16, 5, 1.1, 5.4), L(19, 44, 36, 41, "s-ink e-thin"),
    P("M44 9 L50 46 L47 44 L42 12 Z", "f-paper hl s-ink e-thin"),
    P("M33 41 C40 30 50 20 58 8 C56 22 50 33 40 41 Z", "f-ink s-ink"), L(58, 8, 36, 40, "s-light e-thin"), L(52, 14, 49, 12, "s-light e-thin"),
    P("M33 41 L29 49 L35 44 Z", "f-gold s-ink e-thin"), C(25, 52, 1.4, "f-ink hl")
  ],
  white_cube: [
    E(32, 55, 17, 3.2, "f-ink hl o-soft"), ...cube(32, 30, 20, "f-white", "f-paper", "f-white"),
    ...hatch(15, 24, 31, 33, 7, 0, 2.6), L(32, 30, 32, 50, "s-ink"), L(32, 10, 32, 14, "s-light e-thin"),
    P("M24 17 L32 21 L40 17", "f-none s-ink e-thin"), C(32, 8, 1.2, "f-white s-ink e-thin")
  ],
  black_cube: [
    E(32, 55, 17, 3.2, "f-ink hl o-soft"), ...cube(32, 30, 20, "f-black", "f-black", "f-black", "s-gold"),
    P("M32 10 L49 20 L32 30 L15 20 Z", "f-none s-light e-thin"), ...hatch(16, 23, 31, 31, 6, 0, 3, "s-light e-thin o-soft"),
    L(37, 15, 44, 19, "s-light"), L(36, 36, 43, 32, "s-light e-thin"), C(32, 30, 2.2, "f-gold s-ink e-thin")
  ],
  blue_cube: [
    E(32, 55, 20, 3.6, "f-blue hl o-soft"), ...cube(32, 29, 20, "f-blue", "f-teal", "f-blue"),
    P("M22 22 Q27 19 32 22 T42 22", "f-none s-light e-thin"), P("M18 31 Q24 28 29 33", "f-none s-light e-thin"), P("M36 38 Q42 35 47 38", "f-none s-light e-thin"),
    C(32, 31, 5, "f-white hl o-soft"), C(32, 31, 2, "f-white hl"), P("M12 56 Q22 52 32 56 T52 56", "f-none s-gold e-thin")
  ],
  memory_jar: [
    R(22, 11, 20, 7, "f-wood s-ink", 1.5), ...hatch(24, 12, 24, 17, 5, 3.6, 0, "s-ink e-thin"),
    P("M23 18 H41 L43 24 C50 28 51 38 48 48 C47 53 43 55 38 55 H26 C21 55 17 53 16 48 C13 38 14 28 21 24 Z", "f-glass s-ink"),
    P("M20 40 C26 36 38 44 45 38 L47 48 C46 52 43 53 38 53 H26 C21 53 18 52 17 48 Z", "f-teal hl o-soft s-none"),
    C(32, 38, 6, "f-gold hl o-soft"), C(32, 38, 3.2, "f-white hl"), P("M24 28 C23 33 23 37 24 42", "f-none s-light e-thin"),
    R(25, 44, 14, 6, "f-paper s-ink e-thin", 1), L(27, 47, 37, 47, "s-ink e-thin"), C(40, 31, 1.2, "f-white hl"), C(25, 33, 0.9, "f-white hl")
  ],
  golden_cube: [
    ...cube(32, 24, 15, "f-gold", "f-gold", "f-gold", "s-ink"), ...hatch(19, 17, 31, 24, 5, 0, 2.4, "s-ink e-thin"),
    L(26, 14, 32, 17, "s-light"), ...cube(32, 49, 7, "f-gold", "f-gold", "f-gold", "s-gold e-thin o-soft"),
    P("M10 40 H54", "f-none s-gold e-thin"), P("M7 44 H57", "f-none s-gold e-thin o-soft"), L(48, 9, 48, 15, "s-light"), L(45, 12, 51, 12, "s-light"), L(14, 12, 14, 16, "s-light e-thin"), L(12, 14, 16, 14, "s-light e-thin")
  ],
  elixir: [
    P("M17 24 H27 V30 C34 34 34 50 26 53 C18 56 8 52 8 44 C8 37 14 34 17 30 Z", "f-glass s-ink"),
    P("M10 44 C13 40 20 46 29 41 C30 49 25 53 20 53 C14 53 10 50 10 44 Z", "f-red hl s-none"), R(16, 18, 12, 7, "f-wood s-ink", 1.5),
    P("M43 14 H49 V25 C57 29 57 46 49 50 C41 54 33 49 34 40 C35 33 41 30 43 25 Z", "f-glass s-ink"),
    P("M35 40 C39 37 47 43 55 38 C55 47 51 51 46 51 C40 51 35 47 35 40 Z", "f-teal hl s-none"), R(41, 8, 10, 7, "f-wood s-ink", 1.5),
    P("M27 31 Q32 28 37 31", "f-none s-gold e-thin"), C(18, 45, 1.3, "f-white hl"), C(46, 43, 1.3, "f-white hl"),
    P("M11 58 H29 M35 58 H53", "f-none s-gold e-thin")
  ],
  samsara_wheel: [
    C(32, 32, 26, "f-gold s-ink"), C(32, 32, 21, "f-paper s-ink"), ...ring(32, 32, 21.5, 25.4, 24, "s-ink e-thin"),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * Math.PI / 4; return L(f1(32 + Math.cos(a) * 5), f1(32 + Math.sin(a) * 5), f1(32 + Math.cos(a) * 20), f1(32 + Math.sin(a) * 20), "s-ink"); }),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * Math.PI / 4 + Math.PI / 8; return C(f1(32 + Math.cos(a) * 14), f1(32 + Math.sin(a) * 14), 2.3, "f-red s-ink e-thin"); }),
    C(32, 32, 6, "f-gold s-ink"), C(32, 32, 2.5, "f-ink"), C(32, 32, 12, "f-none s-ink e-thin")
  ],
  paradox_tape: [
    R(6, 14, 52, 36, "f-black s-ink", 3), R(10, 18, 44, 20, "f-paper s-ink", 2), ...hatch(13, 22, 51, 22, 3, 0, 4, "s-ink e-thin"),
    R(18, 40, 28, 8, "f-gray s-ink", 2), C(25, 44, 3, "f-black s-light"), C(39, 44, 3, "f-black s-light"), L(22, 44, 28, 44, "s-light e-thin"), L(36, 44, 42, 44, "s-light e-thin"),
    C(10, 46, 1.3, "f-gold hl"), C(54, 46, 1.3, "f-gold hl"), P("M10 31 H54", "f-none s-red"), R(16, 20, 8, 3, "f-red hl", 1),
    P("M20 50 L18 56 M44 50 L46 56", "f-none s-ink"), P("M22 56 Q32 60 42 56", "f-none s-ink e-thin")
  ],
  lake_heart: [
    P("M32 50 C12 37 10 24 18 18 C25 13 30 17 32 22 C34 17 39 13 46 18 C54 24 52 37 32 50 Z", "f-red s-ink"),
    P("M32 46 C18 36 16 26 21 22 C26 19 30 22 32 26", "f-none s-light e-thin"), ...hatch(33, 24, 49, 20, 5, 0, 4.4, "s-ink e-thin"),
    E(32, 55, 25, 4, "f-none s-gold e-thin"), E(32, 55, 18, 2.8, "f-none s-gold e-thin"), E(32, 55, 10, 1.6, "f-none s-gold"),
    P("M32 52 C29 50 29 47 32 45 C35 47 35 50 32 52 Z", "f-teal hl"), P("M9 10 L12 7 M52 8 L55 11", "f-none s-light e-thin"), C(20, 29, 1.5, "f-white hl")
  ],
  seasons_spring: [
    ...medal("f-paper"), P("M32 52 C32 44 33 38 32 30", "f-none s-ink"), P("M32 44 C26 44 22 40 22 35 C28 35 32 38 32 44 Z", "f-green s-ink"), P("M32 40 C38 40 42 36 42 31 C36 31 32 34 32 40 Z", "f-green s-ink"),
    ...[0, 1, 2, 3, 4].map(i => { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; const x = f1(32 + Math.cos(a) * 7), y = f1(24 + Math.sin(a) * 7); return E(x, y, 4.6, 3, "f-red s-ink e-thin"); }),
    C(32, 24, 3.2, "f-gold s-ink"), P("M17 18 H25", "f-none s-ink e-thin"), L(40, 49, 48, 49, "s-ink e-thin")
  ],
  seasons_summer: [
    ...medal("f-paper"), P("M16 36 A16 16 0 0 1 48 36 Z", "f-gold s-ink"), ...ring(32, 36, 18, 24, 11, "s-gold").filter((_, i) => i > 0 && i < 6 || i > 6),
    P("M12 38 Q17 35 22 38 T32 38 T42 38 T52 38", "f-none s-ink"), P("M14 44 Q19 41 24 44 T34 44 T44 44 T50 44", "f-none s-ink"), P("M18 50 Q23 47 28 50 T38 50 T46 50", "f-none s-ink e-thin"),
    C(32, 31, 6, "f-red hl o-soft"), L(32, 36, 32, 37, "s-ink e-thin")
  ],
  seasons_autumn: [
    ...medal("f-paper"), P("M32 12 L36 21 L44 17 L41 27 L50 28 L43 34 L48 42 L38 40 L36 48 L32 44 L28 48 L26 40 L16 42 L21 34 L14 28 L23 27 L20 17 L28 21 Z", "f-red s-ink"),
    P("M32 18 V52", "f-none s-ink"), P("M32 28 L24 22 M32 28 L40 22 M32 36 L22 32 M32 36 L42 32 M32 43 L27 40 M32 43 L37 40", "f-none s-ink e-thin"), P("M32 52 Q33 55 36 56", "f-none s-ink")
  ],
  seasons_winter: [
    ...medal("f-glass"), ...[0, 1, 2].map(i => { const a = i * Math.PI / 3; return L(f1(32 + Math.cos(a) * 20), f1(32 + Math.sin(a) * 20), f1(32 - Math.cos(a) * 20), f1(32 - Math.sin(a) * 20), "s-ink"); }),
    ...[0, 1, 2, 3, 4, 5].flatMap(i => { const a = i * Math.PI / 3, ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca; const bx = 32 + ca * 12, by = 32 + sa * 12; return [L(f1(bx), f1(by), f1(bx + ca * 5 + px * 5), f1(by + sa * 5 + py * 5), "s-ink"), L(f1(bx), f1(by), f1(bx + ca * 5 - px * 5), f1(by + sa * 5 - py * 5), "s-ink")]; }),
    C(32, 32, 4, "f-white s-ink"), C(32, 32, 1.5, "f-blue hl")
  ],
  pocket_watch: [
    C(32, 37, 20, "f-gold s-ink"), C(32, 37, 16.5, "f-paper s-ink"), R(29, 10, 6, 7, "f-gold s-ink", 1.5), C(32, 8, 4, "f-none s-ink"), P("M34 8 C44 3 52 10 49 19", "f-none s-ink e-thin"),
    ...ring(32, 37, 13.5, 15.5, 12, "s-ink"), L(32, 37, 32, 27, "s-ink"), L(32, 37, 40, 41, "s-ink"), L(32, 37, 25, 46, "s-red e-thin"), C(32, 37, 1.8, "f-gold s-ink e-thin"),
    P("M18 26 A17 17 0 0 1 28 21", "f-none s-light e-thin"), C(48, 22, 0.8, "f-white hl")
  ],
  cuckoo_clock: [
    G("32,6 54,24 10,24", "f-wood s-ink"), ...hatch(16, 23, 32, 9, 5, 4.2, 3.4, "s-ink e-thin"), R(13, 24, 38, 24, "f-wood s-ink", 1.5),
    R(24, 28, 16, 12, "f-black s-ink", 6), P("M28 38 C28 32 36 32 36 38 Z", "f-red s-ink e-thin"), C(36, 33, 1.2, "f-white hl"),
    C(32, 44, 2.2, "f-gold s-ink e-thin"), L(32, 48, 32, 56, "s-ink"), C(32, 58, 3.2, "f-gold s-ink"),
    L(17, 48, 17, 52, "s-ink e-thin"), P("M13 52 L17 50 L21 52 L17 61 Z", "f-wood s-ink e-thin"), L(47, 48, 47, 52, "s-ink e-thin"), P("M43 52 L47 50 L51 52 L47 61 Z", "f-wood s-ink e-thin"), C(32, 17, 3, "f-paper s-ink e-thin")
  ],
  mill_pendulum: [
    gear(32, 24, 11, 10, 3), C(32, 24, 7, "f-paper s-ink"), C(32, 24, 2.6, "f-ink"), ...ring(32, 24, 3, 6.5, 8, "s-ink e-thin"),
    R(30.8, 36, 2.4, 14, "f-gold s-ink e-thin", 1), C(32, 55, 6, "f-gold s-ink"), C(32, 55, 3.4, "f-none s-ink e-thin"), P("M15 54 Q32 62 49 54", "f-none s-ink e-thin"),
    P("M6 12 L12 6 M52 6 L58 12", "f-none s-gold e-thin"), P("M26 53 Q29 51 31 50", "f-none s-light e-thin"), P("M10 36 Q12 32 16 32 M54 36 Q52 32 48 32", "f-none s-gold e-thin")
  ],
  blossom_ticket: [
    P("M6 18 H58 V26 A4 4 0 0 0 58 34 V46 H6 V34 A4 4 0 0 0 6 26 Z", "f-paper s-ink"), L(40, 19, 40, 45, "s-ink e-thin"), ...[22, 26, 30, 34, 38, 42].map(y => L(40, y, 41, y, "s-ink")),
    ...hatch(10, 22, 36, 22, 2, 0, 2.5, "s-red e-thin"), ...hatch(10, 39, 36, 39, 2, 0, 2.5, "s-red e-thin"),
    ...[0, 1, 2, 3, 4].map(i => { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; return E(f1(22 + Math.cos(a) * 4.5), f1(32 + Math.sin(a) * 4.5), 3.2, 2.2, "f-red s-ink e-thin"); }),
    C(22, 32, 2, "f-gold s-ink e-thin"), L(46, 24, 54, 24, "s-ink e-thin"), L(46, 30, 52, 30, "s-ink e-thin"), L(46, 36, 54, 36, "s-ink e-thin"), P("M44 42 H56", "f-none s-ink")
  ],
  mr_deer: [
    P("M18 34 C14 20 22 12 32 12 C42 12 50 20 46 34 C44 44 38 52 32 54 C26 52 20 44 18 34 Z", "f-wood s-ink"),
    P("M22 14 C16 10 12 4 8 6 M16 10 C12 10 8 14 6 12 M42 14 C48 10 52 4 56 6 M48 10 C52 10 56 14 58 12", "f-none s-ink"), P("M20 14 L14 7 M44 14 L50 7", "f-none s-ink e-thin"),
    E(25, 30, 4, 5, "f-black s-ink e-thin"), E(39, 30, 4, 5, "f-black s-ink e-thin"), P("M29 40 H35 L32 46 Z", "f-black s-ink e-thin"),
    ...hatch(20, 22, 26, 18, 4, 0, 3, "s-ink e-thin o-soft"), ...hatch(44, 22, 38, 18, 4, 0, 3, "s-ink e-thin o-soft"), C(32, 20, 1.5, "f-gold s-ink e-thin"), P("M25 49 Q32 54 39 49", "f-none s-gold e-thin")
  ],
  mr_boar: [
    C(32, 34, 24, "f-paper s-ink"), C(32, 34, 19, "f-none s-ink e-thin"), ...ring(32, 34, 20, 23, 28, "s-gold e-thin"),
    P("M18 40 C16 28 24 22 32 22 C40 22 48 28 46 40 C44 46 38 48 32 48 C26 48 20 46 18 40 Z", "f-brown s-ink"), E(32, 38, 8, 6, "f-gray s-ink e-thin"), C(29, 38, 1.2, "f-black"), C(35, 38, 1.2, "f-black"),
    C(24, 30, 1.6, "f-black"), C(40, 30, 1.6, "f-black"), P("M24 42 C20 44 18 42 18 38 C22 40 24 40 24 42 Z", "f-white s-ink e-thin"), P("M40 42 C44 44 46 42 46 38 C42 40 40 40 40 42 Z", "f-white s-ink e-thin"),
    P("M20 26 L24 18 L28 24 M44 26 L40 18 L36 24", "f-brown s-ink e-thin"), P("M6 12 L10 8 M54 8 L58 12", "f-none s-gold e-thin")
  ],
  ms_pheasant: [
    P("M12 56 C14 38 26 18 52 8 C46 20 44 34 28 46 C22 50 16 54 12 56 Z", "f-teal s-ink"), P("M12 56 L50 10", "f-none s-ink"),
    ...[0, 1, 2, 3, 4, 5, 6].flatMap(i => { const x = 18 + i * 5.2, y = 52 - i * 6; return [L(x, y, x + 8, y - 2.5 - i * .2, "s-ink e-thin"), L(x + 2, y - 2.4, x - 4, y - 8, "s-ink e-thin")]; }),
    E(37, 26, 3.6, 5, "f-gold s-ink e-thin"), E(37, 26, 1.4, 2.2, "f-blue hl"), P("M10 58 C8 56 9 54 12 54", "f-none s-ink"), P("M50 12 C54 8 58 8 58 8", "f-none s-gold e-thin")
  ],
  mr_rabbit: [
    P("M22 14 C20 4 25 2 27 4 C29 8 29 14 28 20 Z", "f-white s-ink"), P("M42 14 C44 4 39 2 37 4 C35 8 35 14 36 20 Z", "f-white s-ink"), P("M24 8 C24 12 25 15 26 17", "f-none s-ink e-thin o-soft"),
    P("M14 52 H50 L48 54 H16 Z", "f-black s-ink"), P("M20 52 L21 22 C28 18 36 18 43 22 L44 52 Z", "f-black s-ink"), R(20, 42, 24, 6, "f-red s-ink e-thin"), R(30, 41, 4, 8, "f-gold s-ink e-thin"),
    P("M24 24 L25 40", "f-none s-light e-thin"), P("M13 52 Q32 60 51 52", "f-none s-ink e-thin"), C(46, 14, 0.9, "f-gold hl"), L(50, 10, 50, 16, "s-light e-thin")
  ],
  mrs_pigeon: [
    P("M8 44 C10 24 26 10 54 8 C50 18 44 26 36 30 C30 38 22 46 12 50 Z", "f-gray s-ink"), P("M12 46 C16 34 28 22 48 14", "f-none s-light e-thin"),
    P("M14 48 C20 40 30 34 38 32", "f-none s-ink e-thin"), ...[0, 1, 2, 3, 4].map(i => P(`M${20 + i * 7} ${40 - i * 5} C${24 + i * 7} ${42 - i * 5} ${30 + i * 6} ${40 - i * 5} ${34 + i * 6} ${36 - i * 5}`, "f-none s-ink e-thin")),
    ...hatch(26, 26, 34, 20, 4, 3, 3, "s-ink e-thin o-soft"), P("M46 52 L56 54 M42 56 L50 60", "f-none s-gold e-thin"), P("M52 10 L57 6 L56 14 Z", "f-white s-ink e-thin")
  ],
  mr_owl: [
    R(6, 16, 52, 36, "f-paper s-ink", 2), P("M6 16 L32 38 L58 16", "f-none s-ink"), P("M6 52 L24 33 M58 52 L40 33", "f-none s-ink e-thin"), ...hatch(12, 46, 22, 46, 2, 0, 2, "s-ink e-thin o-soft"),
    C(32, 38, 10, "f-red s-ink"), C(32, 38, 7.5, "f-none s-light e-thin"), C(28.5, 36.5, 2.6, "f-white s-ink e-thin"), C(35.5, 36.5, 2.6, "f-white s-ink e-thin"), C(28.5, 36.5, 1, "f-black"), C(35.5, 36.5, 1, "f-black"),
    P("M30.8 39 L33.2 39 L32 41.5 Z", "f-gold s-ink e-thin"), P("M25 31 L28 34 M39 31 L36 34", "f-none s-light e-thin"), P("M30 48 Q32 53 34 48", "f-none s-red e-thin")
  ],
  white_door: [
    R(14, 6, 36, 52, "f-wood s-ink", 2), R(18, 10, 28, 48, "f-white s-ink"), R(21, 14, 9, 17, "f-paper s-ink e-thin", 1), R(34, 14, 9, 17, "f-paper s-ink e-thin", 1),
    R(21, 36, 9, 17, "f-paper s-ink e-thin", 1), R(34, 36, 9, 17, "f-paper s-ink e-thin", 1), C(42, 34, 2, "f-gold s-ink e-thin"), P("M31.5 10 V58", "f-none s-ink e-thin"),
    P("M32 10 L31 22 L33 33 L31.5 46 L32 58", "f-none s-gold"), P("M14 58 H50 L54 62 H10 Z", "f-wood s-ink"), ...hatch(24, 15, 24, 29, 3, 2.5, 0, "s-ink e-thin o-soft")
  ],
  midnight_ferry: [
    C(46, 16, 8, "f-paper s-ink e-thin"), C(49, 14, 6.5, "f-black hl"), P("M6 42 H58", "f-none s-ink e-thin"), P("M8 46 Q14 43 20 46 T32 46 T44 46 T56 46", "f-none s-ink"), P("M12 52 Q18 49 24 52 T36 52 T48 52", "f-none s-ink e-thin"),
    P("M10 38 L54 38 L46 44 H20 Z", "f-wood s-ink"), R(30.8, 16, 1.6, 22, "f-ink s-ink e-thin"), P("M32 18 L44 34 H32 Z", "f-paper s-ink"), P("M30 22 L20 34 H30 Z", "f-white s-ink e-thin"),
    C(14, 36, 2.6, "f-gold s-ink e-thin"), L(14, 38.6, 14, 40, "s-ink e-thin"), P("M10 58 Q22 55 32 58", "f-none s-light e-thin o-soft"), ...hatch(33, 24, 41, 33, 3, 1.1, 0, "s-ink e-thin o-soft")
  ],
  lake_shrimp: [
    P("M44 18 C54 20 56 34 48 44 C42 52 30 54 22 48 C16 44 14 36 18 30 C22 34 22 40 28 42 C36 44 44 38 44 30 C44 26 42 22 44 18 Z", "f-red s-ink"),
    ...[0, 1, 2, 3, 4].map(i => P(`M${24 + i * 5.5} ${48 - i * 1.5} Q${28 + i * 5} ${42 - i * 2} ${33 + i * 4.5} ${46 - i * 3}`, "f-none s-ink e-thin")),
    P("M44 18 L52 10 L50 20 Z", "f-red s-ink e-thin"), C(42, 22, 1.4, "f-black"), P("M44 18 C48 8 54 4 60 4 M43 16 C46 10 50 6 52 4", "f-none s-ink e-thin"),
    P("M18 30 L8 28 L12 36 Z", "f-red s-ink e-thin"), P("M22 52 L18 58 M28 54 L25 60 M34 55 L32 61", "f-none s-ink e-thin"), C(12, 18, 2.2, "f-glass s-light e-thin"), C(18, 12, 1.4, "f-glass s-light e-thin"), C(8, 10, 1, "f-glass s-light e-thin")
  ],
  harvey_parrot: [
    L(8, 54, 56, 54, "s-ink"), L(8, 57, 56, 57, "s-ink e-thin"), P("M22 54 C18 42 22 30 30 22 C38 14 50 16 52 26 C54 34 48 44 42 54 Z", "f-green s-ink"),
    P("M28 24 C20 22 14 28 16 36 C20 34 24 32 27 28 Z", "f-red s-ink"), P("M30 22 C24 20 22 14 28 12 C36 10 40 16 38 22 Z", "f-red s-ink"),
    P("M28 12 C20 12 17 17 20 22 C22 22 24 20 25 17 C26 14 27 13 28 12 Z", "f-gold s-ink e-thin"), C(33, 17, 2.8, "f-white s-ink e-thin"), C(33.5, 17, 1.2, "f-black"),
    ...hatch(30, 34, 46, 30, 5, 0, 4, "s-ink e-thin o-soft"), P("M32 54 L40 62 M38 54 L46 62", "f-none s-ink e-thin"), P("M44 44 C48 52 50 56 58 60", "f-none s-teal")
  ],
  vanderboom_tree: [
    P("M30 36 C30 28 28 22 26 16 M34 36 C34 28 36 22 38 16", "f-none s-ink"), P("M32 40 V22", "f-none s-ink"), C(32, 16, 12, "f-green s-ink"), C(21, 22, 8, "f-green s-ink"), C(43, 22, 8, "f-green s-ink"),
    P("M26 38 L26 22 Q32 28 38 22 L38 38 Z", "f-wood s-ink"), ...hatch(28, 26, 28, 36, 4, 2.4, 0, "s-ink e-thin"), L(8, 38, 56, 38, "s-gold e-thin"),
    P("M28 38 C24 44 18 46 12 56 M32 38 V58 M36 38 C40 44 46 46 52 56 M30 38 C28 46 26 52 22 60 M34 38 C36 46 38 52 42 60", "f-none s-ink"), P("M16 49 L10 48 M48 49 L54 48", "f-none s-ink e-thin"),
    C(26, 14, 1.2, "f-red hl"), C(38, 18, 1.2, "f-red hl"), C(30, 24, 1, "f-red hl")
  ],
  five_mirrors: [
    ...[0, 1, 2, 3, 4].flatMap(i => { const x = 7 + i * 10.4, h = 28 + (i % 2 ? 0 : 6); const y = 30 - h / 2; return [E(x + 4.5, 30, 5.6, h / 2 + 2, "f-gold s-ink"), E(x + 4.5, 30, 4.2, h / 2 + .6, ["f-glass", "f-blue", "f-teal", "f-paper", "f-glass"][i] + " s-ink e-thin"), L(x + 2.6, y + 5, x + 3.4, y + 11, "s-light e-thin"), L(x + 4.5, 30 + h / 2 + 2, x + 4.5, 52, "s-ink e-thin")]; }),
    P("M6 54 H58 M10 58 H54", "f-none s-gold e-thin"), P("M4 8 L8 4 M56 4 L60 8", "f-none s-gold e-thin")
  ],

  /* ---- Block 9B+: 38 intermediate relics (tier "minor") ---- */
  rusty_match: [
    R(5, 44, 24, 14, "f-black s-ink", 1.5), R(8, 47, 18, 4, "f-brown s-ink e-thin"), ...hatch(9, 53, 25, 53, 2, 0, 2, "s-light e-thin o-soft"),
    G("14,50 18,54 47,24 43,20", "f-wood s-ink"), L(18, 46, 44, 22, "s-ink e-thin"), L(20, 49, 46, 24, "s-ink e-thin o-soft"),
    C(46, 19, 5, "f-red s-ink"), P("M46 14 C41 10 45 7 47 3 C51 7 54 10 51 14 C50 16 47 16 46 14 Z", "f-gold s-ink"), P("M47 13 C45 10 48 8 49 6 C51 9 50 12 48 13 Z", "f-red hl"),
    P("M54 8 C58 5 56 3 60 1", "f-none s-ink e-thin o-soft"), L(36, 8, 38, 10, "s-gold e-thin"), L(58, 14, 61, 13, "s-gold e-thin")
  ],
  rusty_key: [
    C(15, 32, 11, "f-gold s-ink"), C(15, 32, 6.5, "f-paper s-ink e-thin"), ...dots(15, 32, 8.7, 4, 1.4, "f-brown s-ink e-thin"), C(15, 32, 3, "f-none s-ink e-thin"),
    R(25, 29.5, 33, 5, "f-gold s-ink", 2), R(29, 27, 4, 10, "f-gold s-ink", 1.5), R(35, 28, 3, 8, "f-gold s-ink", 1),
    P("M48 34.5 H52 V43 H48 Z M54 34.5 H58 V40 H54 Z", "f-gold s-ink"), P("M52 36 H54 V39 H52 Z", "f-none s-ink e-thin"),
    ...hatch(25, 31, 25, 33, 1, 0, 0), C(18, 26, 3, "f-brown o-soft hl"), C(44, 31, 2, "f-brown o-soft hl"), P("M26 36 Q40 40 56 37", "f-none s-ink e-thin o-soft")
  ],
  mirror_shard: [
    P("M20 6 L44 12 L52 40 L34 58 L14 44 L10 22 Z", "f-gold s-ink"), P("M22 10 L42 15 L48 39 L33 53 L17 42 L14 24 Z", "f-glass s-ink e-thin"),
    P("M30 30 L22 12 M30 30 L48 36 M30 30 L36 52 M30 30 L16 40", "f-none s-ink e-thin"), P("M30 30 L26 22 L20 24", "f-none s-light e-thin"),
    P("M24 14 L38 18 L30 30 Z", "f-white hl o-soft"), C(40, 36, 3, "f-black hl o-soft"), P("M37 40 C38 36 42 36 43 40 L44 48 H36 Z", "f-black o-soft"),
    ...hatch(18, 40, 26, 48, 4, 3, 0, "s-ink e-thin o-soft"), L(44, 18, 48, 24, "s-light"), E(32, 61, 16, 2, "f-ink hl o-soft")
  ],
  magnifier: [
    C(26, 26, 20, "f-gold s-ink"), C(26, 26, 16, "f-glass s-ink"), C(26, 26, 13, "f-none s-ink e-thin"),
    ...dots(26, 26, 18, 8, 0.9, "f-brown s-ink e-thin"), P("M16 22 Q26 12 36 22", "f-none s-light"),
    C(26, 27, 6, "f-paper s-ink e-thin"), C(26, 27, 3, "f-teal s-ink e-thin"), C(26, 27, 1.2, "f-black"),
    G("39,40 44,35 60,52 54,58", "f-wood s-ink"), G("36,37 41,32 45,36 40,41", "f-gold s-ink"), ...hatch(46, 44, 50, 48, 3, 2.3, 2.3, "s-ink e-thin"), L(18, 14, 22, 12, "s-light")
  ],
  moth_wing: [
    P("M30 26 C16 6 2 14 5 30 C7 42 20 46 30 40 Z", "f-paper s-ink"), P("M34 26 C48 6 62 14 59 30 C57 42 44 46 34 40 Z", "f-paper s-ink"),
    P("M30 40 C22 46 18 56 24 58 C28 56 30 48 31 42 Z", "f-brown s-ink e-thin"), P("M34 40 C42 46 46 56 40 58 C36 56 34 48 33 42 Z", "f-brown s-ink e-thin"),
    C(16, 28, 7, "f-gold s-ink e-thin"), C(16, 28, 4, "f-black s-ink e-thin"), C(15, 27, 1.2, "f-white hl"), C(48, 28, 7, "f-gold s-ink e-thin"), C(48, 28, 4, "f-black s-ink e-thin"), C(47, 27, 1.2, "f-white hl"),
    ...hatch(8, 36, 26, 36, 3, 2, 2.2, "s-ink e-thin o-soft"), ...hatch(38, 36, 56, 36, 3, 2, 2.2, "s-ink e-thin o-soft"),
    E(32, 34, 3, 14, "f-brown s-ink"), C(32, 19, 3, "f-brown s-ink"), P("M31 17 C28 10 22 6 17 6 M33 17 C36 10 42 6 47 6", "f-none s-ink")
  ],
  red_vial: [
    R(27, 4, 10, 8, "f-wood s-ink", 1.5), ...hatch(29, 5, 29, 11, 3, 2.5, 0, "s-ink e-thin"), R(28, 12, 8, 9, "f-glass s-ink"), P("M28 21 H36 L43 30 V54 C43 58 39 61 32 61 C25 61 21 58 21 54 V30 Z", "f-glass s-ink"),
    P("M21 42 C27 39 37 45 43 42 V54 C43 58 39 61 32 61 C25 61 21 58 21 54 Z", "f-red hl s-none"), R(24, 29, 16, 9, "f-paper s-ink e-thin", 1), P("M29 31 L35 36 M35 31 L29 36", "f-none s-red e-thin"),
    L(26, 14, 38, 14, "s-gold"), C(30, 50, 1.4, "f-white hl"), C(36, 47, 1, "f-white hl"), P("M25 24 C23 34 23 44 25 52", "f-none s-light e-thin"), P("M18 62 H46", "f-none s-gold e-thin")
  ],
  old_photograph: [
    P("M8 8 H56 V56 H8 Z", "f-white s-ink"), R(13, 12, 38, 32, "f-gray s-ink e-thin"), ...hatch(14, 14, 50, 14, 4, 0, 3, "s-light e-thin o-soft"),
    R(25, 28, 3, 12, "f-brown s-ink e-thin"), C(26, 22, 7, "f-green s-ink e-thin"), C(21, 25, 4, "f-green s-ink e-thin"), C(31, 25, 4, "f-green s-ink e-thin"),
    G("34,34 41,26 49,34", "f-red s-ink e-thin"), R(35, 34, 13, 7, "f-paper s-ink e-thin"), R(40, 36, 3, 5, "f-black"), P("M13 41 Q30 38 51 41", "f-none s-ink e-thin"), R(37, 28, 2, 4, "f-brown s-ink e-thin"),
    L(14, 50, 40, 50, "s-ink e-thin"), L(14, 53, 28, 53, "s-ink e-thin o-soft"), P("M56 48 L50 56 H56 Z", "f-paper s-ink e-thin"), C(46, 18, 1, "f-white hl")
  ],
  inkwell_quill: [
    P("M30 28 C40 16 52 8 61 2 C60 14 52 24 40 31 Z", "f-white s-ink"), P("M30 28 L61 2", "f-none s-ink"), ...hatch(35, 26, 41, 20, 4, 2.5, 1.6, "s-ink e-thin o-soft"), P("M30 28 L26 36 L33 31 Z", "f-gold s-ink e-thin"),
    R(21, 25, 14, 5, "f-wood s-ink", 1), R(22, 30, 12, 5, "f-glass s-ink"), P("M13 35 H43 V52 C43 57 38 60 28 60 C18 60 13 57 13 52 Z", "f-glass s-ink"),
    P("M13 44 H43 V52 C43 57 38 60 28 60 C18 60 13 57 13 52 Z", "f-black s-none"), R(19, 40, 18, 8, "f-paper s-ink e-thin", 1), L(22, 44, 34, 44, "s-ink e-thin"),
    C(52, 54, 3, "f-black"), P("M52 57 C53 60 51 62 52 63", "f-none s-ink"), C(47, 58, 1.2, "f-black"), P("M16 40 C15 46 15 52 17 56", "f-none s-light e-thin")
  ],
  compass_rose: [
    C(32, 9, 4, "f-none s-gold"), R(29, 11, 6, 6, "f-gold s-ink", 1), C(32, 36, 24, "f-gold s-ink"), C(32, 36, 20, "f-paper s-ink"), ...ring(32, 36, 17.5, 20, 48, "s-ink e-thin"),
    P("M32 18 L35 33 L50 36 L35 39 L32 54 L29 39 L14 36 L29 33 Z", "f-none s-ink e-thin"), G("32,20 35.5,36 28.5,36", "f-red s-ink"), G("32,52 35.5,36 28.5,36", "f-ink s-ink"),
    C(32, 36, 2.4, "f-gold s-ink e-thin"), L(32, 14, 32, 17, "s-red"), L(32, 55, 32, 58, "s-ink"), L(10, 36, 13, 36, "s-ink"), L(51, 36, 54, 36, "s-ink"), P("M18 22 A18 18 0 0 1 26 17", "f-none s-light e-thin")
  ],
  chess_knight: [
    R(14, 52, 36, 6, "f-black s-ink", 2), P("M17 52 L20 44 H44 L47 52 Z", "f-black s-ink"), E(32, 44, 13, 2.2, "f-black s-gold e-thin"),
    P("M22 44 C19 32 22 20 33 13 L40 6 L42 14 C47 17 48 22 45 25 L38 27 C40 34 40 40 45 44 Z", "f-black s-ink"),
    P("M36 8 L38 15 L41 11 Z", "f-black s-light e-thin"), P("M30 18 C26 22 24 28 24 36 M33 22 C29 27 28 34 29 40", "f-none s-light e-thin"), ...hatch(33, 20, 38, 17, 3, 1, 3, "s-light e-thin o-soft"),
    C(38, 16, 1.6, "f-gold s-ink e-thin"), C(44, 22, 1.1, "f-gold hl"), P("M45 25 Q42 28 38 27", "f-none s-light e-thin"), L(20, 49, 44, 49, "s-gold e-thin"), P("M25 22 C28 17 31 15 33 14", "f-none s-gold e-thin")
  ],
  antique_phone: [
    P("M8 47 H56 L52 58 H12 Z", "f-black s-ink"), P("M14 47 C14 32 23 27 32 27 C41 27 50 32 50 47 Z", "f-black s-ink"),
    C(32, 38, 9, "f-gold s-ink"), C(32, 38, 6.2, "f-black s-ink e-thin"), ...dots(32, 38, 7.6, 10, 0.9, "f-paper s-ink e-thin"), C(32, 38, 2, "f-gold s-ink e-thin"),
    P("M5 18 C4 11 11 8 18 10 H46 C53 8 60 11 59 18 L56 22 C55 18 52 16 48 16 H16 C12 16 9 18 8 22 Z", "f-black s-ink"), P("M14 12 H48", "f-none s-light e-thin"),
    R(28, 20, 8, 7, "f-black s-ink e-thin", 1), P("M56 24 C62 30 60 42 52 46", "f-none s-ink"), P("M52 46 Q54 50 50 52", "f-none s-ink e-thin"), L(18, 52, 46, 52, "s-gold e-thin"), P("M18 34 C20 31 22 30 24 29", "f-none s-light e-thin")
  ],
  brain_jar: [
    R(12, 53, 40, 7, "f-gold s-ink", 2), R(12, 4, 40, 7, "f-gold s-ink", 2), R(17, 11, 30, 42, "f-glass s-ink", 3), R(17, 23, 30, 30, "f-teal hl o-soft s-none"),
    C(32, 35, 15, "f-gold hl o-soft"), P("M23 38 C19 31 24 24 30 25 C32 21 39 22 40 27 C46 27 47 34 43 38 C44 44 37 47 33 44 C28 47 21 43 23 38 Z", "f-red s-ink"),
    P("M30 25 C29 31 31 36 29 42 M36 24 C36 31 34 36 37 44 M24 33 C29 33 33 31 36 33 C39 34 41 33 44 31", "f-none s-light e-thin"), P("M32 11 V4", "f-none s-ink"), P("M26 53 C24 48 26 46 30 45 M38 53 C40 48 38 46 34 45", "f-none s-gold e-thin"),
    C(22, 28, 1.3, "f-white hl"), C(41, 47, 1, "f-white hl"), L(21, 14, 21, 50, "s-light e-thin o-soft"), C(32, 8, 1.4, "f-black")
  ],
  black_diamond: [
    E(32, 58, 18, 2.6, "f-ink hl o-soft"), G("14,24 23,10 41,10 50,24", "f-black s-gold"), G("14,24 50,24 32,56", "f-black s-gold"), G("23,10 41,10 37,24 27,24", "f-gray o-soft s-light e-thin"),
    P("M23 10 L27 24 L32 56 M41 10 L37 24 L32 56 M14 24 L27 24 M50 24 L37 24", "f-none s-light e-thin"), P("M18 28 L30 50", "f-none s-light e-thin o-soft"), ...hatch(17, 26, 28, 26, 1, 0, 0, "s-light e-thin"),
    L(32, 1, 32, 6, "s-light"), L(29.5, 3.5, 34.5, 3.5, "s-light e-thin"), L(56, 12, 56, 17, "s-gold e-thin"), L(53.5, 14.5, 58.5, 14.5, "s-gold e-thin"), L(8, 34, 8, 38, "s-gold e-thin"), L(6, 36, 10, 36, "s-gold e-thin")
  ],
  wax_seal: [
    P("M6 8 H58 V54 H6 Z", "f-paper s-ink e-thin o-soft"), ...hatch(10, 14, 26, 14, 3, 0, 3, "s-ink e-thin o-soft"), ...hatch(40, 46, 54, 46, 2, 0, 3, "s-ink e-thin o-soft"),
    C(32, 31, 21, "f-red s-ink"), ...dots(32, 31, 20, 14, 2.6, "f-red s-ink e-thin"), C(32, 31, 16, "f-none s-light e-thin"), C(32, 31, 13.5, "f-red s-ink e-thin"),
    P("M21 38 C25 30 31 25 39 25 L47 21 L44 28 C46 33 43 38 37 42 L33 46 L31 40 C27 42 23 42 21 38 Z", "f-ink s-light e-thin"), C(40, 28, 1.3, "f-gold"), P("M24 36 C28 33 30 31 33 30", "f-none s-light e-thin"),
    P("M48 50 C50 54 50 60 47 60 C44 60 44 54 46 50 Z", "f-red s-ink e-thin"), P("M18 52 C16 56 17 60 20 59", "f-none s-red e-thin")
  ],
  blue_vial: [
    R(24, 3, 16, 6, "f-wood s-ink", 1.5), R(27, 9, 10, 10, "f-glass s-ink"), P("M27 19 L10 52 C8 58 13 61 19 61 H45 C51 61 56 58 54 52 L37 19 Z", "f-glass s-ink"),
    P("M17 40 C24 36 40 44 47 40 L54 52 C56 58 51 61 45 61 H19 C13 61 8 58 10 52 Z", "f-blue hl s-none"), L(27, 25, 37, 25, "s-ink e-thin"), L(24, 31, 40, 31, "s-ink e-thin o-soft"),
    C(24, 52, 2.4, "f-white hl"), C(32, 47, 1.6, "f-white hl"), C(39, 54, 2, "f-white hl"), P("M31 6 C31 4 34 3 36 5", "f-none s-teal e-thin o-soft"), P("M16 50 L26 30", "f-none s-light e-thin"), P("M8 61 H56", "f-none s-gold e-thin")
  ],
  candle_flame: [
    E(32, 59, 17, 3, "f-gold s-ink"), P("M19 56 C20 52 44 52 45 56 Z", "f-gold s-ink"), R(29, 40, 6, 13, "f-gold s-ink", 1), ...hatch(29.5, 42, 34.5, 42, 3, 0, 3.5, "s-ink e-thin"),
    P("M22 40 H42 L40 36 H24 Z", "f-gold s-ink"), R(26, 20, 12, 17, "f-paper s-ink", 1.5), P("M26 24 C24 28 24 32 26 34 M38 26 C40 30 40 33 38 35", "f-none s-ink e-thin"), L(32, 20, 32, 16, "s-ink"),
    P("M32 3 C25 10 27 17 32 18 C37 17 39 10 32 3 Z", "f-gold s-ink"), P("M32 9 C29 12 30 15 32 16 C34 15 35 12 32 9 Z", "f-red hl"), C(32, 13, 11, "f-gold hl o-soft"), C(32, 13, 13, "f-none s-gold e-thin"), P("M45 42 C54 40 54 54 45 54", "f-none s-gold")
  ],
  scarab_beetle: [
    P("M20 30 C8 24 4 36 12 46 M44 30 C56 24 60 36 52 46", "f-none s-ink e-bold"), E(32, 38, 15, 18, "f-teal s-ink"), P("M32 20 V56", "f-none s-ink"), P("M20 30 C24 26 40 26 44 30", "f-none s-light e-thin"),
    ...hatch(20, 36, 30, 36, 5, 0, 3.4, "s-light e-thin o-soft"), ...hatch(34, 36, 44, 36, 5, 0, 3.4, "s-light e-thin o-soft"), P("M22 22 C22 16 42 16 42 22 Z", "f-gold s-ink"), L(24, 19, 40, 19, "s-ink e-thin"),
    P("M18 40 L8 42 M18 46 L10 52 M46 40 L56 42 M46 46 L54 52", "f-none s-ink"), C(32, 8, 6, "f-red s-gold"), C(32, 8, 3, "f-gold hl"), P("M26 20 L24 14 M38 20 L40 14", "f-none s-ink e-thin"), P("M12 56 H52", "f-none s-gold e-thin o-soft")
  ],
  all_seeing_eye: [
    G("32,4 60,56 4,56", "f-gold s-ink"), G("32,12 52,50 12,50", "f-paper s-ink e-thin"), ...ring(32, 38, 15, 17, 16, "s-gold").filter((_, i) => i > 8 || i < 1),
    P("M15 40 C22 28 42 28 49 40 C42 50 22 50 15 40 Z", "f-white s-ink"), C(32, 39, 6.5, "f-teal s-ink"), C(32, 39, 3, "f-black"), C(30.5, 37.5, 1.1, "f-white hl"),
    P("M18 33 C24 24 40 24 46 33", "f-none s-ink e-thin"), ...hatch(32, 6, 32, 10, 1, 0, 0, "s-light"), L(32, 1, 32, 3, "s-gold e-thin"), L(20, 5, 18, 2, "s-gold e-thin"), L(44, 5, 46, 2, "s-gold e-thin"), P("M8 56 H56", "f-none s-ink e-thin")
  ],
  crow_mask: [
    P("M14 20 C14 10 24 5 32 6 C40 7 46 12 46 22 L60 31 L46 36 C44 46 38 54 30 56 C20 54 12 44 12 32 Z", "f-black s-ink"),
    P("M46 22 L60 31 L46 36 Z", "f-ink s-light e-thin"), P("M46 22 L58 30", "f-none s-light e-thin"), E(31, 24, 5, 6, "f-gold s-light e-thin"), C(32, 24, 2.6, "f-black"), C(33, 22.5, 0.9, "f-white hl"),
    P("M16 16 C22 12 30 12 34 14", "f-none s-light e-thin"), P("M16 30 C20 34 22 42 28 50 M20 24 C22 32 24 38 30 44", "f-none s-light e-thin o-soft"), ...hatch(14, 34, 24, 34, 3, 0, 3.4, "s-light e-thin o-soft"),
    P("M12 30 C6 32 4 38 6 44", "f-none s-gold"), P("M30 56 C30 60 34 62 38 62", "f-none s-gold e-thin"), C(20, 20, 1.3, "f-gold hl")
  ],
  gramophone: [
    R(8, 44, 40, 14, "f-wood s-ink", 2), ...hatch(11, 47, 11, 56, 6, 6.5, 0, "s-ink e-thin o-soft"), E(28, 44, 17, 3.2, "f-black s-ink"), E(28, 43.4, 13, 2.2, "f-none s-light e-thin"), E(28, 43.4, 6, 1.1, "f-none s-light e-thin"), C(28, 43.4, 1, "f-gold"),
    P("M46 43 L36 40", "f-none s-gold e-bold"), P("M26 41 C20 30 24 22 32 20", "f-none s-ink e-bold"), P("M30 24 C34 10 46 2 59 4 C62 16 54 30 38 32 Z", "f-gold s-ink"), P("M38 30 C42 18 50 10 59 8", "f-none s-light e-thin"),
    P("M33 22 C40 18 48 16 56 14", "f-none s-ink e-thin"), E(55, 17, 4, 11, "f-none s-ink e-thin"), C(52, 50, 3, "f-gold s-ink e-thin"), P("M52 47 L58 40 L61 42", "f-none s-ink e-thin"), L(12, 58, 12, 61, "s-ink"), L(44, 58, 44, 61, "s-ink")
  ],
  film_reel: [
    C(29, 28, 23, "f-black s-ink"), C(29, 28, 20, "f-none s-light e-thin"), ...dots(29, 28, 12.5, 6, 4, "f-gray s-ink e-thin"), C(29, 28, 5, "f-gold s-ink"), C(29, 28, 1.8, "f-black"),
    P("M40 46 C46 48 50 52 52 62", "f-none s-ink e-bold"), G("46,44 54,46 61,62 52,64", "f-black s-ink"), G("49,48 55,49 59,58 53,60", "f-paper s-ink e-thin"),
    ...[0, 1, 2].map(i => R(47 + i * 3.4, 46 + i * 5, 1.4, 1.8, "f-paper hl")), ...[0, 1, 2].map(i => R(58 - i * 0.2, 50 + i * 4.5, 1.4, 1.8, "f-paper hl")), P("M17 12 A20 20 0 0 1 29 8", "f-none s-light e-thin"), C(17, 40, 1, "f-gold hl")
  ],
  stag_skull: [
    P("M26 20 C16 18 10 12 8 4 M20 17 C14 18 8 17 4 12 M14 13 C14 8 12 5 9 3 M38 20 C48 18 54 12 56 4 M44 17 C50 18 56 17 60 12 M50 13 C50 8 52 5 55 3", "f-none s-ink e-bold"),
    P("M23 32 C21 21 25 15 32 15 C39 15 43 21 41 32 L39 40 C39 46 36 50 32 52 C28 50 25 46 25 40 Z", "f-white s-ink"), E(27.5, 31, 3.4, 4.5, "f-black"), E(36.5, 31, 3.4, 4.5, "f-black"), P("M30 38 H34 L32 43 Z", "f-black"),
    P("M27 47 V52 M30 48 V53 M34 48 V53 M37 47 V52", "f-none s-ink e-thin"), ...hatch(25, 20, 31, 17, 3, 0, 2.6, "s-ink e-thin o-soft"), P("M32 15 V24", "f-none s-ink e-thin"), P("M24 62 H40", "f-none s-gold e-thin"), C(14, 8, 1, "f-gold hl")
  ],
  snowdrop_bud: [
    P("M18 42 H46 L42 59 H22 Z", "f-wood s-ink"), R(16, 38, 32, 6, "f-wood s-ink", 1.5), ...hatch(23, 46, 25, 57, 5, 4, 0, "s-ink e-thin o-soft"), E(32, 38, 15, 2, "f-brown s-ink e-thin"),
    P("M32 38 C32 28 31 20 28 14", "f-none s-ink e-bold"), P("M30 34 C22 34 18 28 18 22 C25 23 30 27 30 34 Z", "f-green s-ink"), P("M33 32 C40 32 46 28 46 22 C39 22 34 26 33 32 Z", "f-green s-ink"),
    P("M28 14 C22 12 20 20 25 24 C28 22 29 18 28 14 Z", "f-white s-ink"), P("M28 14 C32 12 36 18 31 24 C29 22 28 18 28 14 Z", "f-white s-ink e-thin"), P("M26 18 C27 20 28 22 28 24", "f-none s-teal e-thin"),
    L(6, 62, 58, 62, "s-gold"), L(8, 5, 8, 10, "s-light e-thin"), L(5.5, 7.5, 10.5, 7.5, "s-light e-thin"), L(54, 12, 54, 17, "s-light e-thin"), L(51.5, 14.5, 56.5, 14.5, "s-light e-thin")
  ],
  copper_coin: [
    C(32, 32, 26, "f-brown s-ink"), C(32, 32, 24, "f-gold s-ink e-thin"), ...ring(32, 32, 24, 26, 60, "s-ink e-thin"), ...dots(32, 32, 20, 24, 0.7, "f-brown s-ink e-thin"), C(32, 32, 17, "f-none s-ink e-thin"),
    P("M24 22 C29 17 38 19 39 27 L43 31 L39 33 C39 39 35 43 31 43 L30 49 H22 L25 41 C20 37 21 27 24 22 Z", "f-brown s-ink"), C(34, 26, 1.2, "f-gold hl"), P("M26 24 C30 21 35 22 37 26", "f-none s-light e-thin"),
    P("M14 40 C18 50 28 54 38 51 M50 40 C48 46 44 50 40 52", "f-none s-gold e-thin"), P("M14 26 C13 20 16 14 22 11", "f-none s-light e-thin"), R(10, 31, 2, 2, "f-gold hl")
  ],
  tea_cup: [
    P("M10 31 H46 C46 45 40 54 28 54 C16 54 10 45 10 31 Z", "f-white s-ink"), P("M46 34 C58 32 58 46 44 46", "f-none s-ink e-bold"), E(28, 31, 18, 3.6, "f-brown s-ink"), E(28, 31, 14, 2.4, "f-none s-light e-thin o-soft"),
    E(28, 57, 24, 4.2, "f-white s-ink"), E(28, 55.5, 15, 2, "f-none s-ink e-thin"), P("M12 38 H44", "f-none s-teal"), P("M14 43 H42", "f-none s-teal e-thin"), ...dots(28, 46, 0.1, 1, 0.1, "f-none"),
    ...[0, 1, 2, 3, 4].map(i => C(16 + i * 6, 40.5 + (i % 2) * 0.1, 1, "f-teal s-ink e-thin")), P("M21 24 C18 18 24 14 21 8 C19 4 22 2 24 0", "f-none s-ink e-thin"), P("M31 24 C28 18 34 14 31 8 C29 5 32 2 34 0", "f-none s-light"), P("M18 36 C18 44 21 50 26 52", "f-none s-light e-thin")
  ],
  lantern_lake: [
    P("M24 9 C24 1 40 1 40 9", "f-none s-ink e-bold"), G("21,16 43,16 38,9 26,9", "f-black s-ink"), R(22, 16, 20, 28, "f-glass s-ink", 3), P("M26 16 V44 M32 16 V44 M38 16 V44", "f-none s-ink e-thin o-soft"),
    C(32, 31, 11, "f-gold hl o-soft"), P("M32 22 C27 28 28 34 32 36 C36 34 37 28 32 22 Z", "f-gold s-ink"), P("M32 28 C30 31 31 34 32 34 C33 34 34 31 32 28 Z", "f-red hl"), R(20, 44, 24, 8, "f-black s-ink", 2), L(24, 48, 40, 48, "s-gold e-thin"),
    P("M6 58 Q12 55 18 58 T30 58 T42 58 T54 58", "f-none s-ink e-thin"), P("M16 62 Q22 60 28 62 T40 62", "f-none s-gold e-thin"), P("M30 54 L30 57 M34 54 L34 57", "f-none s-gold e-thin"), C(44, 8, 1, "f-gold hl")
  ],
  hourglass_sand: [
    R(12, 4, 40, 6, "f-wood s-ink", 1.5), R(12, 54, 40, 6, "f-wood s-ink", 1.5), ...hatch(15, 5, 15, 9, 7, 5.5, 0, "s-ink e-thin"), L(15, 10, 15, 54, "s-ink"), L(49, 10, 49, 54, "s-ink"),
    P("M18 10 H46 C46 24 37 28 37 32 C37 36 46 40 46 54 H18 C18 40 27 36 27 32 C27 28 18 24 18 10 Z", "f-glass s-ink"), P("M22 13 H42 C41 20 36 24 33.5 28.5 H30.5 C28 24 23 20 22 13 Z", "f-gold s-ink e-thin"),
    P("M21 53 C25 46 29 43 32 43 C35 43 39 46 43 53 Z", "f-gold s-ink e-thin"), L(32, 29, 32, 43, "s-gold"), ...hatch(24, 15, 28, 18, 3, 3.5, 0, "s-ink e-thin o-soft"), P("M21 14 C21 22 24 26 28 30", "f-none s-light e-thin"), C(32, 36, 0.8, "f-gold hl")
  ],
  silver_bell: [
    E(32, 54, 24, 5.5, "f-silver s-ink"), E(32, 52.5, 18, 3, "f-none s-ink e-thin"), P("M13 51 C13 33 21 25 32 25 C43 25 51 33 51 51 Z", "f-silver s-ink"),
    R(30, 20, 4, 6, "f-gold s-ink e-thin", 1), C(32, 18, 4.4, "f-gold s-ink"), C(31, 17, 1.2, "f-white hl"), P("M17 44 C18 36 22 31 28 29", "f-none s-light"), P("M20 49 H44", "f-none s-ink e-thin"), P("M21 45 H43", "f-none s-ink e-thin o-soft"),
    R(24, 58, 16, 5, "f-gold s-ink e-thin", 1), L(27, 60.5, 37, 60.5, "s-ink e-thin"), L(8, 28, 4, 24, "s-gold e-thin"), L(56, 28, 60, 24, "s-gold e-thin"), L(10, 22, 5, 21, "s-gold e-thin o-soft"), L(54, 22, 59, 21, "s-gold e-thin o-soft")
  ],
  birdcage_open: [
    C(32, 5, 3, "f-none s-gold"), P("M32 8 C16 10 12 28 14 44 M32 8 C48 10 52 28 50 44 M32 8 C24 14 22 28 22 44 M32 8 C40 14 42 28 42 44 M32 8 V44", "f-none s-gold"), E(32, 46, 19, 4.5, "f-gold s-ink"), E(32, 44.5, 17, 3, "f-none s-ink e-thin"),
    P("M14 44 C14 52 20 56 32 56 C44 56 50 52 50 44", "f-none s-gold"), L(20, 38, 44, 38, "s-ink"), P("M44 18 L58 14 L58 40 L48 40", "f-none s-gold"), C(58, 27, 1.2, "f-gold hl"),
    P("M30 24 C26 22 24 26 27 29 C30 28 31 26 30 24 Z", "f-teal s-ink e-thin"), P("M36 52 C38 58 42 60 44 62", "f-none s-ink e-thin o-soft"), L(25, 59, 39, 59, "s-gold e-thin")
  ],
  clock_hand: [
    ...ring(32, 52, 22, 27, 36, "s-ink e-thin").slice(18, 36), P("M32 2 L37 18 C41 22 38 29 34 30 L33 38 H31 L30 30 C26 29 23 22 27 18 Z", "f-gold s-ink"), C(32, 20, 3, "f-none s-ink"), P("M32 6 L34 17 M32 6 L30 17", "f-none s-ink e-thin"),
    R(30.6, 38, 2.8, 16, "f-gold s-ink e-thin", 1), P("M30 54 L32 62 L34 54 Z", "f-gold s-ink e-thin"), C(32, 50, 6, "f-gold s-ink"), C(32, 50, 3.4, "f-brown s-ink e-thin"), C(32, 50, 1.2, "f-gold hl"),
    ...hatch(31, 8, 33, 8, 1, 0, 0, "s-ink"), P("M28 21 C26 27 28 30 31 31", "f-none s-light e-thin"), P("M8 48 L14 48 M50 48 L56 48", "f-none s-gold e-thin"), P("M28 40 V52", "f-none s-light e-thin o-soft")
  ],
  old_radio: [
    R(7, 14, 50, 38, "f-wood s-ink", 4), R(11, 18, 24, 30, "f-brown s-ink e-thin", 2), ...hatch(14, 20, 14, 46, 6, 3.6, 0, "s-gold e-thin"), R(38, 18, 15, 11, "f-paper s-ink e-thin", 1),
    P("M40 26 H51", "f-none s-ink e-thin"), ...[0, 1, 2, 3, 4].map(i => L(41 + i * 2.4, 22, 41 + i * 2.4, 24.5, "s-ink e-thin")), L(44, 19, 46, 27, "s-red"), C(42, 38, 4.2, "f-gold s-ink"), C(52, 38, 4.2, "f-gold s-ink"), L(42, 34.5, 42, 38, "s-ink e-thin"), L(52, 38, 55, 37, "s-ink e-thin"),
    ...hatch(38, 44, 54, 44, 2, 0, 3, "s-light e-thin o-soft"), L(46, 14, 54, 2, "s-ink"), C(54, 2, 1.2, "f-gold hl"), L(11, 52, 11, 58, "s-ink e-bold"), L(53, 52, 53, 58, "s-ink e-bold")
  ],
  seashell_echo: [
    P("M12 42 C8 26 20 10 36 10 C52 12 60 28 52 42 C46 54 28 56 18 50 Z", "f-paper s-ink"), P("M36 10 C48 16 50 34 38 40 C28 44 22 34 29 28 C34 24 40 28 36 33 C34 35 31 33 32 31", "f-none s-ink"),
    P("M16 44 C14 36 18 28 24 22 M22 50 C18 42 20 32 28 24 M30 54 C26 46 26 36 33 28", "f-none s-ink e-thin"), P("M12 42 C10 50 14 54 20 54 L18 50 Z", "f-brown s-ink e-thin"), P("M13 44 C16 50 18 52 19 52", "f-none s-red e-thin"),
    ...hatch(40, 14, 52, 24, 4, 2, 2.8, "s-ink e-thin o-soft"), P("M7 44 C4 48 4 54 7 58", "f-none s-teal e-thin"), P("M7 42 C3 47 3 54 8 59", "f-none s-teal e-thin o-soft"), P("M46 12 L56 6 L52 18", "f-none s-ink e-thin"), C(24, 20, 1.2, "f-white hl")
  ],
  typewriter_key: [
    R(18, 4, 28, 24, "f-paper s-ink", 1), ...hatch(22, 9, 42, 9, 5, 0, 3.4, "s-ink e-thin"), P("M24 28 L26 22", "f-none s-ink e-thin"), R(8, 26, 48, 8, "f-gray s-ink", 3), E(32, 28, 20, 2, "f-black s-ink e-thin"), C(7, 30, 3.4, "f-gold s-ink"), C(57, 30, 3.4, "f-gold s-ink"),
    P("M8 36 H56 L52 58 H12 Z", "f-black s-ink"), P("M18 36 C20 30 26 30 28 36 M24 36 C26 30 32 30 34 36 M30 36 C32 30 38 30 40 36", "f-none s-light e-thin"),
    ...[0, 1, 2, 3, 4, 5].map(i => C(17 + i * 6, 43, 2.2, "f-silver s-ink e-thin")), ...[0, 1, 2, 3, 4].map(i => C(20 + i * 6, 49, 2.2, "f-silver s-ink e-thin")), R(22, 53, 20, 3.4, "f-silver s-ink e-thin", 1.5)
  ],
  windmill_blade: [
    P("M0 60 H64", "f-none s-gold e-thin"), P("M22 60 L26 30 H38 L42 60 Z", "f-wood s-ink"), ...hatch(24, 38, 40, 38, 5, 0, 4.4, "s-ink e-thin o-soft"), P("M22 30 L32 18 L42 30 Z", "f-red s-ink"), R(29, 50, 6, 10, "f-black s-ink e-thin", 3), R(29, 36, 6, 6, "f-glass s-ink e-thin", 1),
    ...[45, 135, 225, 315].map(a => G(rot(32, 24, a, [[31, 24], [29, 4], [39, 4], [33, 24]]), "f-paper s-ink")), ...[45, 135, 225, 315].map(a => ["line", { x1: f1(32 + Math.cos((a - 90) * Math.PI / 180) * 3), y1: f1(24 + Math.sin((a - 90) * Math.PI / 180) * 3), x2: f1(32 + Math.cos((a - 90) * Math.PI / 180) * 21), y2: f1(24 + Math.sin((a - 90) * Math.PI / 180) * 21) }, "s-ink e-thin"]),
    C(32, 24, 3.2, "f-gold s-ink"), C(54, 8, 4, "f-gold hl o-soft")
  ],
  music_box: [
    R(6, 38, 52, 20, "f-wood s-ink", 2), ...hatch(9, 41, 9, 55, 7, 7.2, 0, "s-ink e-thin o-soft"), P("M6 38 L12 8 H52 L58 38 Z", "f-wood s-ink"), P("M11 36 L16 11 H48 L53 36 Z", "f-red s-ink e-thin"), R(23, 15, 18, 16, "f-glass s-ink e-thin", 2),
    P("M32 29 L30 22 H34 Z", "f-white s-ink e-thin"), C(32, 20, 2, "f-white s-ink e-thin"), E(32, 29.5, 4, 1, "f-none s-ink e-thin"), R(12, 41, 40, 6, "f-gold s-ink", 3),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => C(15 + i * 4.8, 44, 0.8, "f-black")), P("M14 49 H50", "f-none s-ink e-thin"), ...[0, 1, 2, 3, 4, 5, 6].map(i => L(15 + i * 5.3, 49, 15 + i * 5.3, 53, "s-gold e-thin")), P("M58 46 H62 V52", "f-none s-gold"), C(62, 54, 2, "f-gold s-ink e-thin")
  ],
  ticket_punch: [
    R(14, 4, 36, 15, "f-paper s-ink", 1.5), ...hatch(18, 8, 28, 8, 2, 0, 2.2, "s-red e-thin"), C(40, 11, 3.2, "f-none s-ink e-thin"), L(18, 15, 28, 15, "s-ink e-thin"), P("M44 4 L46 19", "f-none s-ink e-thin o-soft"),
    P("M6 58 C8 46 18 40 28 33 L33 38 C26 44 20 52 17 62 Z", "f-silver s-ink"), P("M58 58 C56 46 46 40 36 33 L31 38 C38 44 44 52 47 62 Z", "f-silver s-ink"),
    C(32, 29, 8, "f-silver s-ink"), C(32, 29, 3.4, "f-black s-ink e-thin"), C(32, 36, 2.2, "f-gold s-ink e-thin"), ...hatch(9, 54, 17, 50, 3, 1.6, 3.4, "s-ink e-thin o-soft"), ...hatch(55, 54, 47, 50, 3, -1.6, 3.4, "s-ink e-thin o-soft"), P("M26 24 C28 21 31 20 34 21", "f-none s-light e-thin")
  ],
  submarine_porthole: [
    C(32, 32, 27, "f-gold s-ink"), ...dots(32, 32, 23, 12, 1.9, "f-brown s-ink e-thin"), C(32, 32, 19, "f-silver s-ink"), C(32, 32, 16, "f-blue s-ink"), C(32, 32, 16, "f-teal hl o-soft"),
    ...hatch(20, 22, 20, 44, 5, 4.4, 0, "s-light e-thin o-soft"), P("M22 40 C26 36 34 36 38 40 L43 36 V45 L38 42 C34 46 26 46 22 42 Z", "f-black s-ink e-thin"), C(25, 40, 0.9, "f-gold hl"), C(40, 24, 2.4, "f-glass s-light e-thin"), C(45, 30, 1.4, "f-glass s-light e-thin"), C(36, 20, 1.2, "f-glass s-light e-thin"),
    P("M20 24 A14 14 0 0 1 30 18", "f-none s-light"), C(32, 32, 21.5, "f-none s-ink e-thin")
  ],
  black_rose: [
    C(32, 22, 15, "f-black s-ink"), P("M20 22 C20 10 44 10 44 22 C44 32 20 32 20 22 Z", "f-none s-light e-thin"), P("M25 22 C25 14 39 14 39 22 C39 28 25 28 25 22 Z", "f-black s-light e-thin"), P("M29 22 C29 18 35 18 35 22 C35 25 29 25 29 22 Z", "f-none s-light e-thin"),
    P("M18 26 C14 18 20 10 28 9 M46 26 C50 18 44 10 36 9 M24 33 C30 36 36 36 42 32", "f-none s-light e-thin"), P("M32 36 C30 44 35 50 32 62", "f-none s-green e-bold"), G("31,42 26,40 30,46", "f-black s-ink e-thin"), G("33,50 38,48 34,54", "f-black s-ink e-thin"),
    P("M31 48 C24 46 20 50 20 54 C26 54 30 52 31 48 Z", "f-green s-ink"), P("M33 54 C40 52 44 56 44 60 C38 60 34 58 33 54 Z", "f-green s-ink"), P("M52 36 C54 40 52 44 50 44 C48 42 50 38 52 36 Z", "f-black s-ink e-thin"), P("M10 40 C12 44 10 48 8 48 C6 46 8 42 10 40 Z", "f-black s-ink e-thin")
  ]
};
export const RELIC_IDS = Object.freeze(Object.keys(RELIC_SHAPES));
const FIT_RELIC_IDS = new Set(["rusty_match", "mirror_shard", "inkwell_quill", "black_diamond", "candle_flame", "all_seeing_eye", "film_reel", "tea_cup", "lantern_lake", "silver_bell", "old_radio", "windmill_blade", "music_box"]);

/* ===== Release v3.0: twelve Zone artifacts. These are a separate registry and never alter the 68 relics. ===== */
export const ARTIFACT_SHAPES = {
  medusa: [
    P("M32 12 C20 12 15 23 18 34 C21 44 26 50 32 55 C38 50 43 44 46 34 C49 23 44 12 32 12 Z", "f-zglow s-zink"),
    P("M20 20 C12 17 8 22 7 30 M44 20 C52 17 56 22 57 30", "f-none s-zglow e-thin"),
    P("M22 34 C18 43 10 44 8 52 M42 34 C46 43 54 44 56 52", "f-none s-zglow"),
    P("M27 38 C25 48 18 50 15 58 M37 38 C39 48 46 50 49 58", "f-none s-zmetal"),
    C(32, 32, 1, "f-none s-none"), C(25, 29, 2.4, "f-zpaper s-zink e-thin"), C(39, 29, 2.4, "f-zpaper s-zink e-thin"),
    P("M27 43 Q32 47 37 43", "f-none s-zink e-thin"), P("M31 14 C26 19 25 25 28 29", "f-none s-zpaper e-thin o-soft"),
    ...dots(32, 34, 16, 7, 1.2, "f-zrust hl"), C(32, 34, 4.2, "f-none s-zamber e-thin")
  ],
  stone_flower: [
    P("M12 54 H52 L47 60 H17 Z", "f-zstone s-zink"), P("M20 53 C21 40 26 30 32 22 C38 30 43 40 44 53 Z", "f-zmetal s-zink"),
    P("M32 22 C22 24 17 30 18 37 C25 38 30 34 32 28 Z", "f-zmoss s-zink"), P("M32 22 C42 24 47 30 46 37 C39 38 34 34 32 28 Z", "f-zmoss s-zink"),
    P("M32 18 C29 12 29 7 32 3 C35 7 35 12 32 18 Z", "f-zamber s-zink"), C(32, 26, 5, "f-zrust s-zink"),
    ...ring(32, 27, 6, 10, 8, "s-zamber e-thin"), ...hatch(22, 45, 42, 45, 4, 0, 2.5, "s-zmetal e-thin"),
    P("M24 53 L26 39 M40 53 L38 39 M32 53 V34", "f-none s-zink e-thin o-soft"), C(23, 24, 1.2, "f-zpaper hl"), C(41, 24, 1.2, "f-zpaper hl")
  ],
  flash: [
    P("M35 4 L15 34 H29 L24 60 L49 25 H35 Z", "f-zglow s-zink"), P("M35 8 L22 29 H32 L28 48 L42 27 H33 Z", "f-zpaper hl s-none o-soft"),
    P("M8 15 L15 21 M52 12 L46 20 M5 38 L14 36 M56 40 L48 43", "f-none s-zamber"),
    ...ring(32, 32, 23, 27, 12, "s-zrust e-thin"), C(7, 8, 1.4, "f-zpaper hl"), C(57, 6, 1.1, "f-zpaper hl"), C(55, 55, 1.3, "f-zamber hl"),
    P("M18 50 L10 57 M45 51 L52 58", "f-none s-zmetal e-thin"), P("M28 15 L35 25", "f-none s-zpaper e-thin")
  ],
  moonlight: [
    C(32, 31, 24, "f-zamber s-zink"), C(36, 27, 21, "f-zstone s-zink"), C(37, 26, 17, "f-zpaper hl o-soft s-none"),
    ...ring(32, 31, 25, 29, 24, "s-zamber e-thin"), C(19, 18, 1.3, "f-zpaper hl"), C(47, 43, 1.5, "f-zglow hl"), C(48, 16, 1.1, "f-zpaper hl"),
    P("M8 52 Q18 47 28 52 T48 52 T62 48", "f-none s-zglow e-thin"), P("M12 57 Q22 52 32 57 T52 57", "f-none s-zmetal e-thin o-soft"),
    P("M23 33 Q27 28 32 30", "f-none s-zpaper e-thin"), P("M36 24 C43 21 49 23 52 28", "f-none s-zpaper e-thin o-soft")
  ],
  goldfish: [
    P("M11 33 C19 18 43 17 53 31 C43 46 21 47 11 33 Z", "f-zamber s-zink"), P("M53 31 L61 18 L57 31 L62 44 Z", "f-zrust s-zink"),
    P("M20 25 C26 20 36 21 41 26 C34 29 26 29 20 25 Z", "f-zpaper hl s-none o-soft"), C(44, 28, 2.1, "f-zink s-zpaper e-thin"),
    P("M27 36 C32 40 39 39 43 35", "f-none s-zink e-thin"), P("M19 32 C15 34 13 37 12 40", "f-none s-zmetal e-thin"),
    ...hatch(28, 33, 28, 39, 3, 4, 0, "s-zrust e-thin"), C(18, 27, 1.1, "f-zpaper hl"), P("M7 20 C4 24 4 28 6 31", "f-none s-zglow e-thin o-soft"),
    P("M10 50 Q22 55 34 51 T56 52", "f-none s-zmetal e-thin")
  ],
  soul: [
    C(32, 32, 24, "f-zstone s-zink"), C(32, 32, 18, "f-none s-zmetal e-thin"), ...ring(32, 32, 19, 23, 18, "s-zglow e-thin"),
    P("M32 15 C25 22 23 28 27 36 C29 40 30 45 32 49 C34 45 35 40 37 36 C41 28 39 22 32 15 Z", "f-zglow s-zink"),
    P("M32 20 C29 25 29 30 32 35 C35 30 35 25 32 20 Z", "f-zpaper hl s-none"), C(28, 37, 1.2, "f-zamber hl"), C(36, 32, 1.3, "f-zamber hl"),
    P("M20 47 C24 43 28 44 32 49 C36 44 40 43 44 47", "f-none s-zrust e-thin"), P("M10 15 L15 20 M49 12 L54 18", "f-none s-zmetal e-thin")
  ],
  compass: [
    C(32, 32, 25, "f-zmetal s-zink"), C(32, 32, 21, "f-zpaper s-zink"), ...ring(32, 32, 21, 24, 24, "s-zink e-thin"),
    P("M32 10 L37 32 L32 54 L27 32 Z", "f-zrust s-zink"), P("M32 10 L32 32 L27 32 Z", "f-zamber s-zink e-thin"),
    C(32, 32, 3, "f-zink s-zpaper e-thin"), C(32, 14, 1.2, "f-zglow hl"), C(32, 50, 1.1, "f-zpaper hl"),
    P("M19 20 L23 24 M45 20 L41 24 M18 43 L23 39 M46 43 L41 39", "f-none s-zink e-thin"), P("M32 2 V6 M32 58 V62 M2 32 H6 M58 32 H62", "f-none s-zamber e-thin"),
    P("M26 32 H38", "f-none s-zpaper e-thin o-soft")
  ],
  fireball: [
    C(32, 31, 20, "f-zrust s-zink"), C(27, 27, 12, "f-zamber hl s-none o-soft"), ...ring(32, 31, 20, 27, 14, "s-zamber"),
    P("M32 4 C39 13 44 17 43 27 C42 38 36 44 32 53 C28 44 22 38 21 27 C20 17 25 13 32 4 Z", "f-zamber s-zink"),
    P("M32 16 C35 22 37 27 35 33 C34 39 31 43 32 48 C27 42 25 35 27 27 C28 22 30 19 32 16 Z", "f-zpaper hl s-none"),
    P("M9 44 Q18 38 25 45 T42 44 T57 42", "f-none s-zrust"), P("M12 53 Q22 47 32 53 T52 52", "f-none s-zmetal e-thin"),
    C(12, 18, 1.4, "f-zamber hl"), C(54, 15, 1.2, "f-zglow hl"), P("M17 24 L12 19 M48 25 L54 21", "f-none s-zmetal e-thin")
  ],
  crystal: [
    P("M32 4 L47 20 L42 51 L32 60 L22 51 L17 20 Z", "f-zglow s-zink"), P("M32 4 L32 60 L22 51 L17 20 Z", "f-zpaper hl s-none o-soft"),
    P("M17 20 L32 28 L47 20 M32 28 V60", "f-none s-zink e-thin"), P("M24 22 L30 18", "f-none s-zpaper"),
    P("M38 18 L44 23", "f-none s-zamber e-thin"), ...dots(32, 32, 18, 6, 1.1, "f-zpaper hl"),
    P("M8 30 L14 35 M56 28 L50 34 M10 50 L16 46 M54 52 L48 47", "f-none s-zrust e-thin"), C(32, 28, 3.4, "f-zamber s-zink e-thin"),
    P("M26 44 L32 40 L38 44", "f-none s-zpaper e-thin o-soft")
  ],
  thorn: [
    P("M17 58 C20 42 28 28 44 10 C41 26 37 39 30 52 C27 57 22 60 17 58 Z", "f-zmetal s-zink"),
    P("M25 42 L9 33 L22 37 M31 30 L24 13 L33 25 M37 21 L52 13 L40 24", "f-zrust s-zink e-thin"),
    P("M22 49 L10 51 L21 45 M29 44 L20 57 L30 49", "f-zamber s-zink e-thin"), P("M31 34 C36 31 41 31 45 34", "f-none s-zink e-thin"),
    ...hatch(27, 36, 43, 15, 5, 2, 3.4, "s-zpaper e-thin o-soft"), C(18, 55, 2.2, "f-zrust s-zink e-thin"), C(43, 12, 1.4, "f-zglow hl"),
    P("M12 26 L17 22 M50 34 L56 30", "f-none s-zamber e-thin"), P("M26 38 C30 42 33 45 34 49", "f-none s-zpaper e-thin")
  ],
  night_star: [
    C(32, 32, 25, "f-zstone s-zink"), ...ring(32, 32, 25, 29, 20, "s-zamber e-thin"),
    P("M32 7 L36 24 L54 17 L41 31 L56 42 L38 39 L32 58 L26 39 L8 42 L23 31 L10 17 L28 24 Z", "f-zglow s-zink"),
    P("M32 17 L34 28 L45 24 L37 32 L46 39 L35 36 L32 47 L29 36 L18 39 L27 32 L19 24 L30 28 Z", "f-zpaper hl s-none"),
    C(32, 32, 3, "f-zamber s-zink e-thin"), C(12, 11, 1.2, "f-zpaper hl"), C(53, 9, 1.4, "f-zamber hl"), C(56, 54, 1.1, "f-zpaper hl"),
    P("M7 47 L13 44 M48 59 L53 56", "f-none s-zmetal e-thin")
  ],
  oasis_heart: [
    P("M32 55 C15 45 10 33 16 24 C22 15 29 18 32 24 C35 18 42 15 48 24 C54 33 49 45 32 55 Z", "f-zmoss s-zink"),
    P("M32 49 C20 42 17 33 21 27 C25 22 29 25 32 30 C35 25 39 22 43 27 C47 33 44 42 32 49 Z", "f-zglow hl s-none o-soft"),
    P("M32 26 C29 18 30 10 34 4 C38 11 37 19 32 26 Z", "f-zamber s-zink"), P("M31 29 C18 23 10 25 5 31 C13 35 23 35 31 29 Z", "f-zamber s-zink"),
    P("M33 29 C46 23 54 25 59 31 C51 35 41 35 33 29 Z", "f-zamber s-zink"), P("M32 48 C27 52 24 57 24 61 M32 48 C37 52 40 57 40 61", "f-none s-zmoss"),
    ...ring(32, 34, 18, 22, 12, "s-zpaper e-thin o-soft"), C(20, 28, 1.4, "f-zpaper hl"), C(45, 27, 1.1, "f-zpaper hl"),
    P("M14 56 Q32 61 50 56", "f-none s-zmetal e-thin"), C(32, 38, 2.4, "f-zrust s-zink e-thin")
  ]
};
export const ARTIFACT_IDS = Object.freeze(Object.keys(ARTIFACT_SHAPES));

export const TV_SHAPES = [
  P("M18 12 L30 4 M46 12 L34 4", "f-none s-ink"), R(6, 12, 52, 38, "f-wood s-ink", 5), ...hatch(8, 16, 8, 46, 2, 0, 0, "s-ink e-thin"),
  R(10, 16, 34, 30, "f-black s-ink", 5), R(12, 18, 30, 26, "f-glass tv-glass s-light e-thin", 4),
  ...hatch(13, 21, 41, 21, 6, 0, 4, "s-ink e-thin o-soft"), P("M16 22 Q20 20 25 21", "f-none s-light e-thin"),
  C(51, 24, 3.4, "f-gold s-ink"), L(51, 24, 51, 21.4, "s-ink e-thin"), C(51, 34, 3.4, "f-gold s-ink"), L(51, 34, 53.4, 32.6, "s-ink e-thin"),
  ...hatch(47, 40, 47, 44, 4, 2, 0, "s-ink e-thin"), L(14, 50, 12, 58, "s-ink"), L(50, 50, 52, 58, "s-ink"), P("M10 58 H16 M48 58 H54", "f-none s-ink"), C(28, 8, 1.2, "f-gold hl")
];
const ICE_SHAPES = {
  full: [
    ...cube(32, 31, 20, "f-glass hl-ice", "f-ice", "f-ice-dark", "s-ice"),
    P("M15 20 L32 30 L49 20", "f-none s-light e-thin"), P("M32 30 V50", "f-none s-light e-thin"), P("M22 18 L28 21 M36 40 L44 36", "f-none s-light e-thin"),
    L(32, 3, 32, 8, "s-ice"), L(29.5, 5.5, 34.5, 5.5, "s-ice e-thin"), L(52, 10, 52, 14, "s-ice e-thin"), L(50, 12, 54, 12, "s-ice e-thin"), L(11, 44, 11, 48, "s-ice e-thin"), L(9, 46, 13, 46, "s-ice e-thin"),
    P("M20 28 L26 34", "f-none s-light e-thin o-soft")
  ],
  empty: [
    ...cube(32, 31, 20, "f-none", "f-none", "f-none", "s-ice-dim"), P("M15 20 L32 30 L49 20 M32 30 V50", "f-none s-ice-dim e-thin")
  ]
};
export const ICE_CUBE_SHAPES = ICE_SHAPES;

function create(tag, attrs, doc) {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
  return el;
}
function build(shapes, { silhouette = false, size = 64, className = "", title = "", fit = false, doc = globalThis.document } = {}) {
  const svg = create("svg", { viewBox: "0 0 64 64", width: size, height: size, role: title ? "img" : "presentation", focusable: "false", "aria-hidden": title ? "false" : "true" }, doc);
  svg.setAttribute("class", ("relic-art " + (silhouette ? "relic-silhouette " : "") + className).trim());
  if (title) { const t = create("title", {}, doc); t.textContent = title; svg.append(t); }
  const group = create("g", { "stroke-linecap": "round", "stroke-linejoin": "round", ...(fit ? { transform: "translate(32 32) scale(.9) translate(-32 -32)" } : {}) }, doc);
  for (const [tag, attrs, cls = ""] of shapes) {
    if (silhouette) {
      if (!/\bf-/.test(cls) || /\bf-none\b|\bhl\b/.test(cls)) continue;
      const el = create(tag, attrs, doc); el.setAttribute("class", "f-sil"); group.append(el); continue;
    }
    const el = create(tag, attrs, doc); el.setAttribute("class", cls); group.append(el);
  }
  svg.append(group);
  return svg;
}
export function relicSvg(id, options = {}) {
  const shapes = RELIC_SHAPES[id];
  if (!shapes) throw new Error("Неизвестная реликвия: " + id);
  return build(shapes, { ...options, fit: options.fit ?? FIT_RELIC_IDS.has(id) });
}
export function artifactSvg(id, options = {}) {
  const shapes = ARTIFACT_SHAPES[id];
  if (!shapes) throw new Error("Неизвестный артефакт: " + id);
  return build(shapes, { className: "artifact-art", ...options });
}
export function iceCubeSvg({ filled = true, ...options } = {}) { return build(filled ? ICE_SHAPES.full : ICE_SHAPES.empty, { className: filled ? "ice-cube" : "ice-cube ice-empty", ...options }); }
export function tvSvg(options = {}) {
  const doc = options.doc || globalThis.document;
  const svg = build(TV_SHAPES, { className: "tv-art", title: "Старый телевизор", ...options });
  svg.append(create("text", { x: 27, y: 33, "text-anchor": "middle", class: "tv-text" }, doc));
  return svg;
}
export function setTvText(svg, lines, doc = globalThis.document) {
  const text = svg.querySelector(".tv-text");
  text.replaceChildren();
  const shown = lines.slice(0, 3);
  shown.forEach((line, index) => {
    const span = create("tspan", { x: 27, dy: index ? 4.4 : -(shown.length - 1) * 2.2 }, doc);
    span.textContent = String(line);
    text.append(span);
  });
}
