/* Family graph viewer — d3-force on canvas, radial generations around a root person.
   startFamilyGraph(data) is called once by main.js with the parsed GEDCOM (see gedcom.js). */
window.startFamilyGraph = function startFamilyGraph(D) {
  "use strict";

  // ---------------------------------------------------------------- data model
  const P = new Map(D.persons.map(p => [p.id, p]));
  const F = new Map(D.families.map(f => [f.id, f]));
  const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const fullName = p => p ? ([p.given, p.surname].filter(Boolean).join(" ") || "(sans nom)") : "?";
  const shortName = p => p ? ([(p.given || "").split(/\s+/)[0], p.surname].filter(Boolean).join(" ") || "(sans nom)") : "?";
  const years = p => (p.by || p.dy || p.d) ? `${p.by || "?"}–${p.dy || (p.d ? "?" : "")}` : "";
  const nameById = id => fullName(P.get(id));
  const sexWord = (id, m, f, u) => { const s = P.get(id)?.sex; return s === "M" ? m : s === "F" ? f : u; };

  const famParents = f => [f.husb, f.wife].filter(x => x && P.has(x));
  const parentsOf = id => (P.get(id)?.famc || []).flatMap(fid => F.has(fid) ? famParents(F.get(fid)) : []);
  const unionsOf = id => (P.get(id)?.fams || []).map(fid => F.get(fid)).filter(Boolean)
    .map(f => ({ fam: f, spouse: f.husb === id ? f.wife : f.husb }));
  const spousesOf = id => unionsOf(id).map(u => u.spouse).filter(x => x && P.has(x));
  const childrenOf = id => (P.get(id)?.fams || []).flatMap(fid => (F.get(fid)?.chil || []).filter(c => P.has(c)));
  const siblingsOf = id => {
    const s = new Set();
    (P.get(id)?.famc || []).forEach(fid => (F.get(fid)?.chil || []).forEach(c => c !== id && P.has(c) && s.add(c)));
    return [...s];
  };

  // Edges: parent -> child, spouse <-> spouse
  const edges = [];
  const adj = new Map(D.persons.map(p => [p.id, []]));
  const addEdge = (s, t, type, fam) => { const e = { s, t, type, fam }; edges.push(e); adj.get(s).push(e); adj.get(t).push(e); };
  for (const f of D.families) {
    const par = famParents(f);
    for (const a of par) for (const c of f.chil) if (P.has(c)) addEdge(a, c, "parent", f.id);
    if (par.length === 2) addEdge(par[0], par[1], "spouse", f.id);
  }
  const other = (e, id) => e.s === id ? e.t : e.s;

  // Connected components
  const compOf = new Map(); const comps = [];
  for (const p of D.persons) {
    if (compOf.has(p.id)) continue;
    const ci = comps.length, list = [p.id]; compOf.set(p.id, ci);
    for (let i = 0; i < list.length; i++) for (const e of adj.get(list[i])) {
      const y = other(e, list[i]); if (!compOf.has(y)) { compOf.set(y, ci); list.push(y); }
    }
    comps.push(list);
  }

  // ------------------------------------------------------------ kinship helpers
  const genName = g => {
    const arr = n => n === 1 ? "Arrière-" : `${n}× arrière-`;
    if (g === 0) return "Même génération";
    if (g === 1) return "Parents"; if (g === 2) return "Grands-parents";
    if (g > 2) return arr(g - 2) + "grands-parents";
    if (g === -1) return "Enfants"; if (g === -2) return "Petits-enfants";
    return arr(-g - 2) + "petits-enfants";
  };
  const greats = n => n <= 0 ? "" : n === 1 ? "arrière-" : n === 2 ? "arrière-arrière-" : `${n}× arrière-`;
  const vowel = s => /^[aeiouyh]/i.test(norm(s));
  /** "le père", "la mère", "l'oncle" — article chosen from the person's sex. */
  const art = (id, t) => (vowel(t) ? "l'" : sexWord(id, "le ", "la ", "le/la ")) + t;
  /** "du père", "de la mère", "de l'oncle". */
  const artDe = (id, t) => (vowel(t) ? "de l'" : sexWord(id, "du ", "de la ", "du/de la ")) + t;
  /** "de Pierre" / "d'Anne" (name given as plain text, html is the rendered form). */
  const de = (name, html) => (vowel(name) ? "d'" : "de ") + html;

  function ancestors(id) {
    const m = new Map([[id, 0]]), q = [id];
    for (let i = 0; i < q.length; i++) for (const par of parentsOf(q[i])) if (!m.has(par)) { m.set(par, m.get(q[i]) + 1); q.push(par); }
    return m;
  }
  function commonAncestor(a, b) {
    const A = ancestors(a), B = ancestors(b); let best = null;
    for (const [id, da] of A) {
      const db = B.get(id);
      if (db !== undefined && (!best || da + db < best.da + best.db)) best = { id, da, db };
    }
    return best;
  }
  /** Blood term: "a est le/la <term> de b" or null. */
  function bloodTerm(a, b) {
    const k = commonAncestor(a, b); if (!k) return null;
    const { da, db } = k, g = (m, f, u) => sexWord(a, m, f, u);
    let t;
    if (da === 0 && db === 0) t = "soi-même";
    else if (da === 0) t = db === 1 ? g("père", "mère", "parent") : greats(db - 2) + g("grand-père", "grand-mère", "grand-parent");
    else if (db === 0) t = da === 1 ? g("fils", "fille", "enfant") : greats(da - 2) + g("petit-fils", "petite-fille", "petit-enfant");
    else if (da === 1 && db === 1) {
      const pa = parentsOf(a), pb = parentsOf(b), shared = pa.filter(x => pb.includes(x)).length;
      t = (shared === 1 && (pa.length > 1 || pb.length > 1) ? "demi-" : "") + g("frère", "sœur", "frère/sœur");
    }
    else if (da === 1) t = db === 2 ? g("oncle", "tante", "oncle/tante") : greats(db - 3) + g("grand-oncle", "grand-tante", "grand-oncle/tante");
    else if (db === 1) t = da === 2 ? g("neveu", "nièce", "neveu/nièce") : greats(da - 3) + g("petit-neveu", "petite-nièce", "petit-neveu/nièce");
    else {
      const deg = Math.min(da, db) - 1, rem = Math.abs(da - db), c = g("cousin", "cousine", "cousin(e)");
      t = deg === 1 ? `${c} ${g("germain", "germaine", "germain(e)")}` : deg === 2 ? `${c} issu${g("", "e", "(e)")} de germains` : `${c} au ${deg}e degré`;
      if (rem) t += ` (${rem} génération${rem > 1 ? "s" : ""} d'écart)`;
    }
    return { term: t, anc: k.id, dist: da + db };
  }
  function kinship(a, b) {
    const pa = P.get(a), pb = P.get(b);
    const A = `<b>${esc(fullName(pa))}</b>`, deB = de(fullName(pb), `<b>${esc(fullName(pb))}</b>`);
    if (a === b) return "Même personne.";
    if (spousesOf(b).includes(a)) return `${A} est ${art(a, sexWord(a, "mari", "épouse", "conjoint"))} ${deB}.`;
    const g = (m, f, u) => sexWord(a, m, f, u), cands = [];
    const blood = bloodTerm(a, b);
    if (blood) cands.push({ d: blood.dist, txt: `${A} est ${art(a, blood.term)} ${deB}.` +
      (blood.anc !== a && blood.anc !== b ? `<br><span class="rel">Ancêtre commun le plus proche : ${esc(fullName(P.get(blood.anc)))}</span>` : "") });
    for (const s of spousesOf(a)) { // a is spouse of b's <t>
      const t = bloodTerm(s, b); if (!t) continue;
      const inlaw = g("gendre", "belle-fille", "gendre/belle-fille"), sib = g("beau-frère", "belle-sœur", "beau-frère/belle-sœur"),
        step = g("beau-père", "belle-mère", "beau-parent");
      const named = { "fils": inlaw, "fille": inlaw, "enfant": inlaw, "frère": sib, "sœur": sib, "frère/sœur": sib,
        "père": step, "mère": step, "parent": step }[t.term];
      const S = esc(shortName(P.get(s)));
      cands.push({ d: t.dist + 1, txt: named ? `${A} est ${art(a, named)} ${deB} (via ${S}).`
        : `${A} est ${art(a, g("mari", "épouse", "conjoint"))} ${artDe(s, t.term)} ${deB}, ${S}.` });
    }
    for (const s of spousesOf(b)) { // a is <t> of b's spouse
      const t = bloodTerm(a, s); if (!t) continue;
      const named = { "père": "beau-père", "mère": "belle-mère", "parent": "beau-parent",
        "frère": "beau-frère", "sœur": "belle-sœur", "frère/sœur": "beau-frère/belle-sœur",
        "fils": "beau-fils", "fille": "belle-fille", "enfant": "beau-fils/belle-fille" }[t.term];
      const sp = sexWord(s, "mari", "épouse", "conjoint");
      cands.push({ d: t.dist + 1, txt: named ? `${A} est ${art(a, named)} ${deB} (${t.term} de son ${sp}).`
        : `${A} est ${art(a, t.term)} ${artDe(s, sp)} ${deB}, ${esc(shortName(P.get(s)))}.` });
    }
    if (!cands.length) return null;
    cands.sort((x, y) => x.d - y.d);
    let out = cands[0].txt;
    if (blood && cands[0].d < blood.dist) out += `<br><span class="rel">Également parents par le sang : ${blood.term} (ancêtre commun : ${esc(fullName(P.get(blood.anc)))}).</span>`;
    return out;
  }
  function stepWord(u, e) { // "u est le ___ de v"
    if (e.type === "spouse") return sexWord(u, "mari", "épouse", "conjoint");
    return e.s === u ? sexWord(u, "père", "mère", "parent") : sexWord(u, "fils", "fille", "enfant");
  }
  // ------------------------------------------------- consanguinity (Wright's F)
  /** Kinship coefficient φ(a,b) = probability that an allele drawn at random from a and one from b are
   *  identical by descent; the inbreeding coefficient of a child is F = φ(father, mother).
   *  Recursion: φ(x,x) = (1 + F_x)/2, otherwise φ(a,b) = (φ(father_a, b) + φ(mother_a, b))/2 where a is the
   *  younger of the two (higher topological rank). Pairs with no common ancestor are pruned via ancestor bitsets. */
  const CG = (() => {
    const ids = D.persons.map(p => p.id), idx = new Map(ids.map((id, i) => [id, i]));
    const N = ids.length, WD = (N + 31) >>> 5;
    if (N * WD > 16e6) // > ~22 000 people: the N×N ancestor bitsets would need more than 64 MB
      return { tooBig: true, F: () => 0, phi: () => 0, couples: [], byFam: new Map(), consPeople: new Set(), inbred: new Set(), mrca: () => [], loop: () => null };
    const par = new Map(ids.map(id => {
      let fa = null, mo = null;
      for (const fid of P.get(id).famc || []) {
        const f = F.get(fid); if (!f) continue;
        if (!fa && f.husb && P.has(f.husb)) fa = f.husb;
        if (!mo && f.wife && P.has(f.wife)) mo = f.wife;
      }
      return [id, [fa, mo]];
    }));
    const rank = new Map(), busy = new Set();
    const rk = id => {
      if (rank.has(id)) return rank.get(id);
      if (busy.has(id)) return 0; // malformed data: ancestry cycle
      busy.add(id);
      const [a, b] = par.get(id), r = 1 + Math.max(a ? rk(a) : 0, b ? rk(b) : 0);
      busy.delete(id); rank.set(id, r); return r;
    };
    ids.forEach(rk);
    const anc = new Uint32Array(N * WD); // bit c of row x: c is x or an ancestor of x
    for (const id of ids.slice().sort((x, y) => rank.get(x) - rank.get(y))) {
      const i = idx.get(id), o = i * WD; anc[o + (i >>> 5)] |= 1 << (i & 31);
      for (const q of par.get(id)) if (q) { const qo = idx.get(q) * WD; for (let w = 0; w < WD; w++) anc[o + w] |= anc[qo + w]; }
    }
    const isAnc = (c, x) => (anc[idx.get(x) * WD + (idx.get(c) >>> 5)] >>> (idx.get(c) & 31)) & 1;
    const share = (a, b) => { const ao = idx.get(a) * WD, bo = idx.get(b) * WD; for (let w = 0; w < WD; w++) if (anc[ao + w] & anc[bo + w]) return true; return false; };
    const bitsOf = (fn) => { const out = []; for (let w = 0; w < WD; w++) { let v = fn(w); while (v) { const b = 31 - Math.clz32(v); out.push(ids[w * 32 + b]); v &= ~(1 << b); } } return out; };

    const memo = new Map(), Fm = new Map();
    const EPS = 1e-6; // below 0.0001 %: loops 20+ generations deep, meaningless — treated as 0
    const Fx = id => {
      if (Fm.has(id)) return Fm.get(id);
      Fm.set(id, 0); const [a, b] = par.get(id), v = a && b ? phi(a, b) : 0; Fm.set(id, v); return v;
    };
    function phi(a, b) {
      if (a === b) return (1 + Fx(a)) / 2;
      if (!share(a, b)) return 0;
      if (rank.get(a) < rank.get(b) || (rank.get(a) === rank.get(b) && idx.get(a) < idx.get(b))) [a, b] = [b, a];
      const k = idx.get(a) * N + idx.get(b);
      let v = memo.get(k); if (v !== undefined) return v;
      memo.set(k, 0); // cycle guard
      const [pa, ma] = par.get(a);
      v = ((pa ? phi(pa, b) : 0) + (ma ? phi(ma, b) : 0)) / 2;
      memo.set(k, v); return v;
    }

    const couples = [];
    for (const f of D.families) {
      if (!f.husb || !f.wife || !P.has(f.husb) || !P.has(f.wife)) continue;
      const v = phi(f.husb, f.wife); if (v >= EPS) couples.push({ fam: f.id, h: f.husb, w: f.wife, phi: v });
    }
    couples.sort((x, y) => y.phi - x.phi);
    const byFam = new Map(couples.map(c => [c.fam, c]));
    const consPeople = new Set(couples.flatMap(c => [c.h, c.w]));
    ids.forEach(Fx);
    const inbred = new Set(ids.filter(id => Fm.get(id) >= EPS));

    /** Closest common ancestors of a and b: common ancestors none of whose children is also one. */
    function mrca(a, b) {
      const ao = idx.get(a) * WD, bo = idx.get(b) * WD;
      const common = new Set(bitsOf(w => anc[ao + w] & anc[bo + w]));
      const A = ancestors(a), B = ancestors(b);
      return [...common].filter(c => !childrenOf(c).some(k => common.has(k)))
        .map(c => ({ id: c, da: A.get(c), db: B.get(c) })).sort((x, y) => x.da + x.db - (y.da + y.db));
    }
    /** Everyone on a line of descent from a closest common ancestor down to a or b, plus the edges joining them. */
    function loop(fid) {
      const c = byFam.get(fid); if (!c) return null;
      const tops = mrca(c.h, c.w), ao = idx.get(c.h) * WD, bo = idx.get(c.w) * WD;
      const set = new Set([c.h, c.w]);
      for (const y of bitsOf(w => anc[ao + w] | anc[bo + w])) if (tops.some(t => isAnc(t.id, y))) set.add(y);
      const es = new Set(edges.filter(e => set.has(e.s) && set.has(e.t) && (e.type === "parent" || e.fam === fid)));
      return { nodes: set, edges: es, tops };
    }
    return { F: id => (Fm.get(id) >= EPS ? Fm.get(id) : 0), phi, couples, byFam, consPeople, inbred, mrca, loop };
  })();
  const pct = v => v > 0 && v < 1e-6 ? "≈ 0 %" : (v * 100).toLocaleString("fr-FR", v > 0 && v < 0.001 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: v < 0.01 ? 3 : 2 }) + " %";
  /** Plain-language equivalent of a kinship coefficient. */
  const consRef = v => {
    const refs = [[1 / 4, "frère et sœur"], [1 / 8, "oncle et nièce / demi-frère et sœur"], [1 / 16, "cousins germains"],
      [1 / 32, "cousins germains « décalés » d'une génération"], [1 / 64, "cousins issus de germains"], [1 / 256, "cousins au 3e degré"]];
    const r = refs.find(([x]) => v >= x * 0.97);
    return r ? (Math.abs(v - r[0]) / r[0] < 0.03 ? `comme ${r[1]}` : `plus que ${r[1]}`) : v < 1e-6 ? "négligeable" : v < 1 / 4096 ? "très faible" : "lien lointain";
  };

  function findPath(a, b, bloodOnly) {
    const prev = new Map([[a, null]]), q = [a];
    for (let i = 0; i < q.length && !prev.has(b); i++) {
      for (const e of adj.get(q[i])) {
        if (bloodOnly && e.type === "spouse") continue;
        const y = other(e, q[i]); if (!prev.has(y)) { prev.set(y, { from: q[i], e }); q.push(y); }
      }
    }
    if (!prev.has(b)) return null;
    const steps = []; let cur = b;
    while (prev.get(cur)) { const { from, e } = prev.get(cur); steps.unshift({ from, to: cur, e }); cur = from; }
    return steps;
  }

  // ------------------------------------------------------------------ colours
  let C = {};
  const readColors = () => {
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    C = { bg: v("--bg"), text: v("--text"), muted: v("--muted"), M: v("--male"), F: v("--female"), U: v("--unknown"),
      link: v("--link"), spouse: v("--spouse"), ring: v("--ring"), ringLabel: v("--ring-label"), accent: v("--accent"), root: v("--root"), cons: v("--cons") };
  };
  // theme: ?theme=light|dark (for embedding) > saved choice > system preference
  const TKEY = "familygraph.theme", darkMQ = matchMedia("(prefers-color-scheme: dark)");
  let theme = new URLSearchParams(location.search).get("theme");
  if (!/^(light|dark)$/.test(theme || "")) { try { theme = localStorage.getItem(TKEY); } catch { theme = null; } }
  const applyTheme = () => {
    if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
    const dark = theme ? theme === "dark" : darkMQ.matches, btn = document.getElementById("btn-theme");
    btn.textContent = dark ? "☀" : "☾"; btn.title = dark ? "Passer au thème clair" : "Passer au thème sombre";
    readColors();
  };
  applyTheme();
  document.getElementById("btn-theme").onclick = () => {
    theme = (theme ? theme === "dark" : darkMQ.matches) ? "light" : "dark";
    try { localStorage.setItem(TKEY, theme); } catch { /* storage unavailable */ }
    applyTheme(); requestRender();
  };
  darkMQ.addEventListener("change", () => { if (!theme) { applyTheme(); requestRender(); } });

  // ------------------------------------------------------------------- layout
  const STEP = 110, SPACING = 15;
  let rootId = (decodeURIComponent(location.hash.slice(1)) && P.has(decodeURIComponent(location.hash.slice(1))))
    ? decodeURIComponent(location.hash.slice(1)) : D.root;
  let showOthers = false;
  let nodes = [], links = [], nodeById = new Map(), rings = [], sim = null;

  function orderedEdges(x) {
    const rank = e => {
      if (e.type === "parent" && e.t === x) return P.get(e.s).sex === "F" ? 1 : 0; // parents: father then mother
      if (e.type === "spouse") return 2;
      return 3 + ((P.get(e.t).by || 9999) / 10000);                               // children by birth year
    };
    return adj.get(x).slice().sort((a, b) => rank(a) - rank(b));
  }

  /** BFS from start: relative generation + spanning tree.
   *  opt.allow(id) / opt.edgeOk(e, from) restrict the walk; minG/maxG bound the generation; maxDepth the link count. */
  function bfsLayout(start, opt = {}) {
    const { allow, edgeOk, minG = -Infinity, maxG = Infinity, maxDepth = Infinity } = opt;
    const gen = new Map([[start, 0]]), depth = new Map([[start, 0]]), kids = new Map([[start, []]]), order = [start];
    for (let i = 0; i < order.length; i++) {
      const x = order[i];
      if (depth.get(x) >= maxDepth) continue;
      for (const e of orderedEdges(x)) {
        const y = other(e, x); if (gen.has(y)) continue;
        if (edgeOk && !edgeOk(e, x)) continue;
        if (allow && !allow(y)) continue;
        const g = gen.get(x) + (e.type === "spouse" ? 0 : e.s === x ? -1 : 1);
        if (g < minG || g > maxG) continue;
        gen.set(y, g); depth.set(y, depth.get(x) + 1);
        kids.get(x).push(y); kids.set(y, []); order.push(y);
      }
    }
    const w = new Map();
    for (let i = order.length - 1; i >= 0; i--) { const x = order[i]; w.set(x, Math.max(1, kids.get(x).reduce((s, k) => s + w.get(k), 0))); }
    return { gen, kids, order, w };
  }
  function assignAngles(L, a0, a1) {
    const ang = new Map(), sector = new Map([[L.order[0], [a0, a1]]]);
    for (const x of L.order) {
      const [s0, s1] = sector.get(x); ang.set(x, (s0 + s1) / 2);
      const ks = L.kids.get(x), tot = ks.reduce((s, k) => s + L.w.get(k), 0); let c = s0;
      for (const k of ks) { const span = (s1 - s0) * L.w.get(k) / tot; sector.set(k, [c, c + span]); c += span; }
    }
    return ang;
  }

  // ----------------------------------------------------------------- filters
  const ALL = 999; // slider value meaning "no limit"
  const DEFAULTS = { mode: "all", up: ALL, down: ALL, coll: ALL, dist: ALL, spouses: true, sosaNums: false };
  const FKEY = "familygraph.filters";
  let FLT = { ...DEFAULTS };
  try { Object.assign(FLT, JSON.parse(localStorage.getItem(FKEY) || "{}")); } catch { /* storage unavailable */ }
  for (const k of Object.keys(FLT)) if (!(k in DEFAULTS)) delete FLT[k]; // drop settings of removed filters
  const saveFilters = () => { try { localStorage.setItem(FKEY, JSON.stringify(FLT)); } catch { /* ignore */ } };
  let LIM = { up: 1, down: 1, dist: 1 };   // data-driven slider maxima for the current root
  let sosa = new Map();                    // id -> { n: BigInt (smallest), more: other numbers (implex) }

  /** Sosa-Stradonitz numbering of the root's ancestors: father = 2n, mother = 2n+1. */
  function computeSosa(start) {
    const m = new Map([[start, { n: 1n, more: [] }]]), q = [[start, 1n]];
    for (let i = 0; i < q.length; i++) {
      const [id, n] = q[i];
      for (const fid of P.get(id).famc || []) {
        const f = F.get(fid); if (!f) continue;
        for (const [par, k] of [[f.husb, 2n * n], [f.wife, 2n * n + 1n]]) {
          if (!par || !P.has(par)) continue;
          const s = m.get(par);
          if (s) { if (s.more.length < 8) s.more.push(k); continue; } // implex: keep first (smallest) path only
          m.set(par, { n: k, more: [] }); q.push([par, k]);
        }
      }
    }
    return m;
  }
  const sosaGen = n => n.toString(2).length - 1;
  const lim = (v, max) => v >= max ? Infinity : v;

  /** Translate the filter state into bfsLayout options for the current root. */
  function filterSpec() {
    const f = FLT, up = lim(f.up, LIM.up), down = lim(f.down, LIM.down);
    const yearOk = () => true;
    if (f.mode === "sosa") {
      return { show: yearOk, allow: id => sosa.has(id), edgeOk: (e, x) => e.type === "parent" && e.t === x, maxG: up };
    }
    if (f.mode === "blood") {
      // Ancestors (≤ up), then walk down from each: unlimited for the root, `coll` steps for other ancestors.
      const coll = lim(f.coll, 11), keep = new Map(), stack = [];
      for (const [a, ga] of ancestors(rootId)) if (ga <= up) stack.push([a, ga, a === rootId ? Infinity : coll]);
      while (stack.length) {
        const [id, g, r] = stack.pop();
        if ((keep.get(id) ?? -1) >= r) continue;
        keep.set(id, r);
        if (r > 0 && g - 1 >= -down) for (const c of childrenOf(id)) stack.push([c, g - 1, r - 1]);
      }
      const set = new Set(keep.keys());
      if (f.spouses) for (const id of [...set]) for (const s of spousesOf(id)) set.add(s);
      return { show: yearOk, allow: id => set.has(id), minG: -down, maxG: up };
    }
    return { show: yearOk, minG: -down, maxG: up, maxDepth: lim(f.dist, LIM.dist) };
  }
  const filtersActive = () => ["mode", "up", "down", "coll", "dist", "spouses"]
    .filter(k => FLT[k] !== DEFAULTS[k] && !(["up", "down", "dist"].includes(k) && FLT[k] >= LIM[k])
      && !(k === "coll" && (FLT.mode !== "blood" || FLT[k] >= 11)) && !(k === "spouses" && FLT.mode !== "blood")
      && !(k === "dist" && FLT.mode !== "all") && !(k === "down" && FLT.mode === "sosa")).length;

  function buildLayout() {
    if (sim) sim.stop();
    sosa = computeSosa(rootId);
    const full = bfsLayout(rootId), fg = [...full.gen.values()];
    LIM = { up: Math.max(1, ...fg), down: Math.max(1, -Math.min(...fg)), dist: Math.max(1, full.order.length > 1 ? Math.max(...bfsDepths(full)) : 1) };
    if (FLT.mode === "sosa") LIM.up = Math.max(1, ...[...sosa.values()].map(s => sosaGen(s.n)));
    const spec = filterSpec(), main = bfsLayout(rootId, spec);
    const gens = [...main.gen.values()], minG = Math.min(...gens), maxG = Math.max(...gens);
    const count = new Map(); gens.forEach(g => count.set(g, (count.get(g) || 0) + 1));
    rings = []; let prevR = 0;
    for (let g = minG; g <= maxG; g++) {
      const r = g === minG && count.get(g) === 1 ? 0 : Math.max(prevR + STEP, ((count.get(g) || 0) * SPACING) / (2 * Math.PI));
      rings.push({ g, r, n: count.get(g) || 0 }); prevR = r;
    }
    const ringR = new Map(rings.map(r => [r.g, r.r]));
    const ang = assignAngles(main, -Math.PI / 2, 1.5 * Math.PI);
    nodes = []; nodeById = new Map();
    const mk = (id, g, r, a, main) => {
      const n = { id, p: P.get(id), gen: g, r, main, x: r * Math.cos(a), y: r * Math.sin(a) };
      nodes.push(n); nodeById.set(id, n);
    };
    // date filter hides people but the walk goes through them, so their relatives keep their place
    for (const id of main.order) if (spec.show(id)) mk(id, main.gen.get(id), ringR.get(main.gen.get(id)), ang.get(id), true);
    const nb = nodes.length;

    if (showOthers) {
      const rootComp = compOf.get(rootId), base = prevR + 2.5 * STEP;
      const others = comps.filter((c, i) => i !== rootComp).sort((a, b) => b.length - a.length);
      const total = others.reduce((s, c) => s + c.length + 2, 0); let a = -Math.PI / 2;
      for (const c of others) {
        const span = 2 * Math.PI * (c.length + 2) / total, L = bfsLayout(c[0]);
        const lmin = Math.min(...L.gen.values()), an = assignAngles(L, a, a + span);
        for (const id of L.order) mk(id, null, base + (L.gen.get(id) - lmin) * 40, an.get(id), false);
        a += span;
      }
    }

    links = [];
    for (const e of edges) {
      const s = nodeById.get(e.s), t = nodeById.get(e.t);
      if (s && t) links.push({ source: s, target: t, e, dist: e.type === "spouse" ? 16 : Math.max(28, Math.abs(s.r - t.r)) });
    }
    sim = d3.forceSimulation(nodes)
      .force("radial", d3.forceRadial(d => d.r, 0, 0).strength(0.6))
      .force("link", d3.forceLink(links).distance(l => l.dist).strength(l => l.e.type === "spouse" ? 0.4 : 0.06))
      .force("charge", d3.forceManyBody().strength(-16).distanceMax(140).theta(0.9))
      .force("collide", d3.forceCollide(6.5).strength(0.7))
      .alpha(0.5).alphaDecay(0.035).velocityDecay(0.45)
      .on("tick", requestRender);
    document.getElementById("stats").textContent =
      `${nb.toLocaleString("fr-FR")}${nb < full.order.length ? ` / ${full.order.length.toLocaleString("fr-FR")}` : ""} personnes${showOthers ? ` + ${(nodes.length - nb).toLocaleString("fr-FR")} non reliées` : ""} · centre : ${shortName(P.get(rootId))}`;
    history.replaceState(null, "", "#" + encodeURIComponent(rootId));
    syncFilterUI(nb, full.order.length);
  }
  function bfsDepths(L) { // link-count from start for each node of a spanning tree
    const d = new Map([[L.order[0], 0]]);
    for (const x of L.order) for (const k of L.kids.get(x)) d.set(k, d.get(x) + 1);
    return d.values();
  }

  // ------------------------------------------------------------------ canvas
  const canvas = document.getElementById("graph"), ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1, T = d3.zoomIdentity;
  let hover = null, selected = null, path = null; // path: {nodes:Set, edges:Set}
  let consHL = false; // highlight consanguineous unions and inbred people
  const nodeR = () => Math.max(4.5, 1.6 / T.k);

  function resize() {
    dpr = window.devicePixelRatio || 1; W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; requestRender();
  }
  let pending = false;
  function requestRender() { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; draw(); }); } }


  function draw() {
    syncClearBtn();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.translate(T.x, T.y); ctx.scale(T.k, T.k);
    const m = 40 / T.k, x0 = -T.x / T.k - m, y0 = -T.y / T.k - m, x1 = (W - T.x) / T.k + m, y1 = (H - T.y) / T.k + m;
    const vis = n => n.x > x0 && n.x < x1 && n.y > y0 && n.y < y1;
    const px = 1 / T.k, R = nodeR();

    // generation rings
    ctx.strokeStyle = C.ring; ctx.lineWidth = px;
    for (const r of rings) { if (!r.r) continue; ctx.beginPath(); ctx.arc(0, 0, r.r, 0, 2 * Math.PI); ctx.stroke(); }

    const dim = !!path;
    const strokeLinks = (list, color, width, dash) => {
      ctx.beginPath();
      for (const l of list) { const s = l.source, t = l.target; if ((vis(s) || vis(t)) || (T.k < 0.3)) { ctx.moveTo(s.x, s.y); ctx.lineTo(t.x, t.y); } }
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash ? [4 * px, 3 * px] : []); ctx.stroke();
    };
    ctx.globalAlpha = dim ? 0.25 : 1;
    strokeLinks(links.filter(l => l.e.type === "parent"), C.link, px);
    strokeLinks(links.filter(l => l.e.type === "spouse"), C.spouse, 1.3 * px, true);
    ctx.globalAlpha = 1;
    if (selected && nodeById.has(selected)) strokeLinks(links.filter(l => l.source.id === selected || l.target.id === selected), C.text, 1.8 * px);
    if (consHL && !path) strokeLinks(links.filter(l => l.e.type === "spouse" && CG.byFam.has(l.e.fam)), C.cons, 3.5 * px);
    if (path) strokeLinks(links.filter(l => path.edges.has(l.e)), path.cons ? C.cons : C.accent, 4 * px);
    if (hover?.link) strokeLinks([hover.link], C.accent, 3.5 * px, hover.link.e.type === "spouse");
    ctx.setLineDash([]);

    // nodes, batched by colour
    ctx.globalAlpha = dim ? 0.2 : 1;
    for (const sex of ["M", "F", "U"]) {
      ctx.beginPath();
      for (const n of nodes) {
        const s = n.p.sex === "M" || n.p.sex === "F" ? n.p.sex : "U";
        if (s !== sex || !vis(n)) continue;
        ctx.moveTo(n.x + R, n.y); ctx.arc(n.x, n.y, R, 0, 2 * Math.PI);
      }
      ctx.fillStyle = C[sex]; ctx.fill();
    }
    ctx.globalAlpha = 1;
    const ring = (n, color, w, extra) => { ctx.beginPath(); ctx.arc(n.x, n.y, R + extra * px, 0, 2 * Math.PI); ctx.strokeStyle = color; ctx.lineWidth = w * px; ctx.stroke(); };
    const fillNode = n => { ctx.beginPath(); ctx.arc(n.x, n.y, R, 0, 2 * Math.PI); ctx.fillStyle = C[n.p.sex] || C.U; ctx.fill(); };
    if (path) for (const id of path.nodes) { const n = nodeById.get(id); if (n) { fillNode(n); ring(n, path.cons ? C.cons : C.accent, 3, 3); } }
    if (path?.tops) for (const t of path.tops) { const n = nodeById.get(t.id); if (n) ring(n, C.cons, 2, 7); }
    if (consHL && !path) {
      for (const [set, w, dash] of [[CG.inbred, 1.5, true], [CG.consPeople, 2.5, false]]) {
        ctx.beginPath();
        for (const id of set) { const n = nodeById.get(id); if (n && vis(n)) { ctx.moveTo(n.x + R + 2.5 * px, n.y); ctx.arc(n.x, n.y, R + 2.5 * px, 0, 2 * Math.PI); } }
        ctx.strokeStyle = C.cons; ctx.lineWidth = w * px; ctx.setLineDash(dash ? [2 * px, 2 * px] : []); ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    if (FLT.sosaNums && FLT.mode !== "sosa") { // highlight the direct line
      ctx.beginPath();
      for (const n of nodes) if (sosa.has(n.id) && vis(n)) { ctx.moveTo(n.x + R + 2 * px, n.y); ctx.arc(n.x, n.y, R + 2 * px, 0, 2 * Math.PI); }
      ctx.strokeStyle = C.root; ctx.lineWidth = 1.6 * px; ctx.stroke();
    }
    const rootN = nodeById.get(rootId); if (rootN) { ring(rootN, C.root, 3, 3); }
    if (selected && nodeById.has(selected)) ring(nodeById.get(selected), C.text, 2.5, 6);
    if (hover?.node) ring(hover.node, C.accent, 2, 2);

    // ---- screen-space text
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = "center"; ctx.textBaseline = "bottom"; ctx.font = "600 11px system-ui, sans-serif";
    ctx.fillStyle = C.ringLabel;
    let lastY = Infinity;
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; if (!r.r) continue;
      const sx = T.applyX(0), sy = T.applyY(-r.r) - 4;
      if (sx > -100 && sx < W + 100 && sy > 0 && sy < H && sy - lastY >= 14) { ctx.fillText(`${r.g > 0 ? "+" : ""}${r.g} · ${genName(r.g)}${FLT.mode === "sosa" ? ` · ${r.n.toLocaleString("fr-FR")}${r.g <= 16 ? ` / ${(2 ** r.g).toLocaleString("fr-FR")}` : ""}` : ""}`, sx, sy); lastY = sy; }
      else if (sy < 0) lastY = sy;
    }
    // name labels, skipping any that would overlap one already drawn
    const CW = 6, CH = 13, gw = Math.ceil(W / CW) + 1, gh = Math.ceil(H / CH) + 1, grid = new Uint8Array(gw * gh);
    const label = (n, bold) => {
      const sx = T.applyX(n.x), sy = T.applyY(n.y) + R * T.k + 13;
      let t = shortName(n.p); if (FLT.sosaNums && sosa.has(n.id)) t = `${sosa.get(n.id).n} · ${t}`; if (T.k >= 1.8 || bold) { const y = years(n.p); if (y) t += ` (${y})`; }
      ctx.font = `${bold ? "600 " : ""}11px system-ui, sans-serif`;
      const w = ctx.measureText(t).width, c0 = Math.max(0, Math.floor((sx - w / 2) / CW)), c1 = Math.min(gw - 1, Math.floor((sx + w / 2) / CW));
      const r0 = Math.max(0, Math.floor((sy - 12) / CH)), r1 = Math.min(gh - 1, Math.floor(sy / CH));
      if (!bold) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (grid[r * gw + c]) return;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) grid[r * gw + c] = 1;
      ctx.lineWidth = 3; ctx.strokeStyle = C.bg; ctx.strokeText(t, sx, sy); ctx.fillStyle = C.text; ctx.fillText(t, sx, sy);
    };
    if (selected && nodeById.has(selected)) label(nodeById.get(selected), true);
    if (hover?.node) label(hover.node, true);
    if (rootN) label(rootN, true);
    if (path) for (const id of path.labels) { const n = nodeById.get(id); if (n) label(n, true); }
    if (T.k >= 0.7 && !dim) for (const n of nodes) if (vis(n)) label(n);
  }

  // ---------------------------------------------------------- hit testing
  function nodeAt(sx, sy) {
    if (!sim) return null;
    const [x, y] = T.invert([sx, sy]);
    return sim.find(x, y, nodeR() + 4 / T.k) || null;
  }
  function linkAt(sx, sy) {
    const [x, y] = T.invert([sx, sy]), thr = 5 / T.k; let best = null, bd = thr * thr;
    for (const l of links) {
      const ax = l.source.x, ay = l.source.y, bx = l.target.x, by = l.target.y;
      if (Math.min(ax, bx) - thr > x || Math.max(ax, bx) + thr < x || Math.min(ay, by) - thr > y || Math.max(ay, by) + thr < y) continue;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      const ex = ax + t * dx - x, ey = ay + t * dy - y, d = ex * ex + ey * ey;
      if (d < bd) { bd = d; best = l; }
    }
    return best;
  }

  // ---------------------------------------------------------------- tooltip
  const tip = document.getElementById("tooltip");
  function showTip(html, sx, sy) {
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(sx + 14, W - r.width - 8) + "px";
    tip.style.top = Math.min(sy + 14, H - r.height - 8) + "px";
  }
  const hideTip = () => { tip.hidden = true; };

  function linkTip(l) {
    const e = l.e, a = esc(fullName(P.get(e.s))), b = esc(fullName(P.get(e.t))), f = F.get(e.fam);
    if (e.type === "parent") {
      const fil = (P.get(e.t).facts || []).find(x => x.tag === "_FIL")?.value;
      return `<b>${a}</b> est ${art(e.s, stepWord(e.s, e))} ${de(fullName(P.get(e.t)), `<b>${b}</b>`)}` +
        (fil && fil !== "Enfant légitime" ? `<small>Filiation : ${esc(fil)}</small>` : "");
    }
    const marr = (f?.events || []).find(x => x.tag === "MARR");
    const parts = [f?.status, marr && [marr.date, marr.place].filter(Boolean).join(", ")].filter(Boolean);
    const cc = CG.byFam.get(e.fam);
    return `<b>${a}</b> &amp; <b>${b}</b><small>${sexWord(e.s, "Mari", "Épouse", "Conjoint")} et ${sexWord(e.t, "mari", "épouse", "conjoint")}${parts.length ? " · " + esc(parts.join(" · ")) : ""}</small>` +
      (cc ? `<small class="cons">Union consanguine · φ = ${pct(cc.phi)} (${consRef(cc.phi)})</small>` : "");
  }
  function consLine(id) {
    const v = CG.F(id); if (!v) return "";
    const [fa, mo] = parentsOf(id).length >= 2 ? [parentsOf(id)[0], parentsOf(id)[1]] : [];
    const t = fa && mo ? bloodTerm(fa, mo)?.term : null;
    return `<div class="cons">Consanguinité F = ${pct(v)}${t ? ` · le père est ${esc(t)} de la mère` : ""}
      <button class="small ghost" data-action="parents-loop" title="Surligner les ancêtres communs des parents">Voir</button></div>`;
  }
  function sosaLine(id, tag) {
    const s = sosa.get(id); if (!s || s.n === 1n) return "";
    return `<${tag} class="sosa">Sosa ${s.n}${s.more.length ? ` (aussi ${s.more.join(", ")}${s.more.length >= 8 ? "…" : ""} — implexe)` : ""}</${tag}>`;
  }
  function nodeTip(n) {
    const p = n.p, y = years(p);
    return `<b>${esc(fullName(p))}</b>${y ? ` (${y})` : ""}` +
      (p.occ ? `<small>${esc(p.occ)}</small>` : "") + sosaLine(n.id, "small") +
      (CG.F(n.id) > 0 ? `<small class="cons">Consanguinité F = ${pct(CG.F(n.id))}</small>` : "") +
      (n.gen != null ? `<small>Génération ${n.gen > 0 ? "+" : ""}${n.gen} · ${genName(n.gen)}</small>` : `<small>Non relié à ${esc(shortName(P.get(rootId)))}</small>`);
  }

  // --------------------------------------------------------- interactions
  let dragging = false;
  const zoom = d3.zoom().scaleExtent([0.02, 10]).on("zoom", ev => { T = ev.transform; hideTip(); requestRender(); });
  const drag = d3.drag()
    .subject(ev => { const n = nodeAt(ev.x, ev.y); return n ? { n, x: T.applyX(n.x), y: T.applyY(n.y) } : null; })
    .on("start", ev => {
      dragging = true; hideTip(); const n = ev.subject.n;
      if (!ev.active) sim.alphaTarget(0.12).restart();
      n.fx = n.x; n.fy = n.y;
    })
    .on("drag", ev => {
      const n = ev.subject.n; n.fx = T.invertX(ev.x); n.fy = T.invertY(ev.y);
    })
    .on("end", ev => {
      dragging = false; const n = ev.subject.n;
      if (!ev.active) sim.alphaTarget(0);
      n.fx = n.fy = null;
    });
  d3.select(canvas).call(drag).call(zoom).on("dblclick.zoom", null);

  canvas.addEventListener("mousemove", ev => {
    if (dragging) return;
    const n = nodeAt(ev.offsetX, ev.offsetY);
    let h = null;
    if (n) { h = { node: n }; showTip(nodeTip(n), ev.clientX, ev.clientY); }
    else { const l = linkAt(ev.offsetX, ev.offsetY); if (l) { h = { link: l }; showTip(linkTip(l), ev.clientX, ev.clientY); } else hideTip(); }
    canvas.classList.toggle("pointer", !!h);
    if ((h?.node || h?.link) !== (hover?.node || hover?.link)) { hover = h; requestRender(); }
  });
  canvas.addEventListener("mouseleave", () => { hover = null; hideTip(); requestRender(); });
  canvas.addEventListener("click", ev => {
    const n = nodeAt(ev.offsetX, ev.offsetY);
    if (n) select(n.id); else clearSelection();
  });
  canvas.addEventListener("dblclick", ev => { const n = nodeAt(ev.offsetX, ev.offsetY); if (n) focusNode(n.id, 2.2); });

  function transformFor(bx0, by0, bx1, by1, maxK = 3) {
    const cardW = !cardEl.hidden && W > 640 ? 400 : 0, aw = W - cardW, ah = H - 60;
    const k = Math.min(maxK, 0.9 * Math.min(aw / Math.max(bx1 - bx0, 1), ah / Math.max(by1 - by0, 1)));
    return d3.zoomIdentity.translate(aw / 2, 60 + ah / 2).scale(k).translate(-(bx0 + bx1) / 2, -(by0 + by1) / 2);
  }
  const animateTo = t => d3.select(canvas).transition().duration(650).call(zoom.transform, t);
  function fitView(maxGen = Infinity) {
    let R = 0; for (const r of rings) if (r.g <= maxGen) R = Math.max(R, r.r);
    if (maxGen === Infinity) for (const n of nodes) R = Math.max(R, Math.hypot(n.x, n.y));
    return transformFor(-R, -R, R, R);
  }
  function focusNode(id, k) {
    const n = nodeById.get(id); if (!n) return;
    const kk = k || Math.max(T.k, 1.4);
    animateTo(transformFor(n.x - 1, n.y - 1, n.x + 1, n.y + 1, kk));
  }

  // ------------------------------------------------------------------- card
  const cardEl = document.getElementById("card");
  let revAssoc = null;
  function reverseAssoc() {
    if (revAssoc) return revAssoc;
    revAssoc = new Map();
    const add = (aid, item) => { if (!revAssoc.has(aid)) revAssoc.set(aid, []); revAssoc.get(aid).push(item); };
    for (const p of D.persons) for (const e of p.events || []) for (const [aid, role] of e.assoc || []) add(aid, { who: [p.id], label: e.label, date: e.date, role });
    for (const f of D.families) for (const e of f.events || []) for (const [aid, role] of e.assoc || []) add(aid, { who: famParents(f), label: e.label, date: e.date, role });
    return revAssoc;
  }

  const chip = (id, role) => {
    const p = P.get(id); if (!p) return "";
    const y = years(p);
    return `<span class="chip ${p.sex}" data-id="${esc(id)}">${esc(fullName(p))}${y ? ` <small>${y}</small>` : ""}${role ? `<span class="role">${esc(role)}</span>` : ""}</span>`;
  };
  // media files aren't part of a GEDCOM upload: list their titles only
  const media = list => list?.length ? `<div class="thumbs">${list.map(m => `<span>📎 ${esc(m.title)}</span>`).join("")}</div>` : "";
  const notes = list => (list || []).map(n => `<div class="note${n.length > 280 ? " clamp" : ""}">${esc(n)}</div>`).join("");
  const sources = list => (list || []).map(s => `<div class="src">Source : ${esc(s)}</div>`).join("");
  function eventHTML(e) {
    let place = "";
    if (e.place) place = e.geo
      ? `<a href="https://www.openstreetmap.org/?mlat=${e.geo[0]}&mlon=${e.geo[1]}#map=13/${e.geo[0]}/${e.geo[1]}" target="_blank" rel="noopener">${esc(e.place)}</a>`
      : esc(e.place);
    const dp = [e.date && esc(e.date), place].filter(Boolean).join(" · ");
    return `<div class="event"><div class="t">${esc(e.label)}${e.type ? ` <span class="d">(${esc(e.type)})</span>` : ""}${e.value ? `: <span style="font-weight:400">${esc(e.value)}</span>` : ""}</div>` +
      (dp ? `<div class="d">${dp}</div>` : "") +
      (e.extra || []).map(([k, v]) => `<div class="kv">${esc(k)}: ${esc(v)}</div>`).join("") +
      notes(e.notes) + sources(e.sources) +
      (e.assoc?.length ? `<div class="chips" style="margin-top:4px">${e.assoc.map(([id, r]) => chip(id, r)).join("")}</div>` : "") +
      media(e.media) + `</div>`;
  }

  /** Collapsible card section; omitted when empty. */
  const sec = (title, n, body) => body ? `<details class="sec"><summary>${title}${n ? ` <span class="n">${n}</span>` : ""}</summary>${body}</details>` : "";
  const town = pl => pl ? pl.split(",")[0] : "";
  function openCard(id) {
    const p = P.get(id); if (!p) return;
    const initials = ((p.given || "?")[0] + (p.surname || "")[0] || "").toUpperCase();
    const birth = (p.events || []).find(e => e.tag === "BIRT"), death = (p.events || []).find(e => e.tag === "DEAT");
    const ev = (pre, e) => e && `${pre} ${[e.date, town(e.place)].filter(Boolean).join(", ")}`;
    const life = [ev(sexWord(id, "Né", "Née", "Né(e)"), birth), ev(sexWord(id, "Décédé", "Décédée", "Décédé(e)"), death)].filter(Boolean);
    let h = `<div class="card-head">
      <div class="avatar ${p.sex}"><span>${esc(initials)}</span></div>
      <div><h2>${esc(p.prefix ? p.prefix + " " : "")}${esc(p.given || "")} <span class="surname">${esc(p.surname || "")}</span></h2>
      ${p.nick ? `<div class="sub">“${esc(p.nick)}”</div>` : ""}
      ${life.length ? `<div class="sub">${life.map(esc).join("<br>")}</div>` : ""}
      ${p.occ ? `<div class="sub">${esc(p.occ)}</div>` : ""}${sosaLine(id, "div")}${consLine(id)}</div>
      <button class="close" data-action="close" title="Fermer">×</button></div>`;
    h += `<div class="actions">
      <button class="small ghost" data-action="focus">Zoomer</button>
      <button class="small ghost" data-action="root">Centrer ici</button>
      <button class="small ghost" data-action="path" title="Trouver le lien de parenté avec une autre personne">Lien de parenté…</button></div>`;
    if (!nodeById.has(id)) h += `<div class="hint-text">Absent du graphe (masqué par les filtres ou non relié à la racine actuelle).</div>`;

    // family: always visible
    const par = parentsOf(id), sib = siblingsOf(id), uni = unionsOf(id);
    if (par.length) h += `<h3>Parents</h3><div class="chips">${par.map(x => chip(x)).join("")}</div>`;
    for (const { fam, spouse } of uni) {
      const marr = (fam.events || []).find(e => e.tag === "MARR");
      const when = marr ? [marr.date, town(marr.place)].filter(Boolean).join(", ") : "";
      const cc = CG.byFam.get(fam.id);
      h += `<h3>${uni.length > 1 ? "Union" : sexWord(id, "Épouse", "Mari", "Conjoint")}${when ? ` <span class="h-sub">· mariage ${esc(when)}</span>` : ""}</h3>
        <div class="chips">${spouse ? chip(spouse) : `<span class="chip">Conjoint inconnu</span>`}</div>`;
      if (cc) h += `<div class="cons-union">Union consanguine : ${esc(bloodTerm(spouse, id)?.term || "parents éloignés")} · enfants F = ${pct(cc.phi)}
        <button class="small ghost" data-action="loop" data-fam="${esc(fam.id)}">Voir la boucle</button></div>`;
      if (fam.chil.length) h += `<div class="kv-label">Enfants (${fam.chil.length})</div><div class="chips">${fam.chil.map(c => chip(c)).join("")}</div>`;
      const more = (fam.events || []).map(eventHTML).join("") + notes(fam.notes) + media(fam.media);
      h += sec("Détails de l'union", (fam.events || []).length, more);
    }
    if (sib.length) h += sec("Frères et sœurs", sib.length, `<div class="chips">${sib.map(x => chip(x)).join("")}</div>`);

    // secondary details: collapsed
    h += sec("Événements", p.events?.length, (p.events || []).map(eventHTML).join(""));
    h += sec("Faits", p.facts?.length, (p.facts || []).map(eventHTML).join(""));
    h += sec("Notes", p.notes?.length, notes(p.notes));
    h += sec("Sources", p.sources?.length, sources(p.sources));
    h += sec("Médias", p.media?.length, media(p.media));
    h += sec("Autres noms", p.alt?.length, (p.alt || []).map(a => `<div>${esc(a)}</div>`).join(""));
    h += sec("Associations", p.assoc?.length, p.assoc?.length ? `<div class="chips">${p.assoc.map(([x, r]) => chip(x, r)).join("")}</div>` : "");
    const rev = reverseAssoc().get(id);
    h += sec("Cité dans d'autres fiches", rev?.length, (rev || []).map(r =>
      `<div class="event"><div class="t">${esc(r.role || "Cité")} <span class="d">— ${esc(r.label)}${r.date ? ", " + esc(r.date) : ""}</span></div><div class="chips">${r.who.map(w => chip(w)).join("")}</div></div>`).join(""));
    h += `<div class="meta">ID ${esc(id)}${nodeById.get(id)?.gen != null ? ` · génération ${nodeById.get(id).gen} par rapport à la racine` : ""}</div>`;
    cardEl.innerHTML = h; cardEl.hidden = false; cardEl.scrollTop = 0; cardEl.dataset.id = id;
  }
  function closeCard() { cardEl.hidden = true; selected = null; requestRender(); }
  function select(id, focus) {
    selected = id; openCard(id); requestRender();
    if (focus) focusNode(id);
  }
  cardEl.addEventListener("click", ev => {
    const id = cardEl.dataset.id;
    const c = ev.target.closest(".chip[data-id]"); if (c) { select(c.dataset.id, true); return; }
    const note = ev.target.closest(".note"); if (note) { note.classList.toggle("clamp"); return; }
    const a = ev.target.closest("[data-action]")?.dataset.action; if (!a) return;
    if (a === "close") closeCard();
    else if (a === "focus") focusNode(id, 2);
    else if (a === "root") { setRoot(id); }
    else if (a === "path") {
      openPath();
      if (sFrom.get() && sFrom.get() !== id) { sTo.set(id); runPath(); }
      else { sFrom.set(id); sTo.clear(); pathRes.innerHTML = `<p class="rel">Choisissez la seconde personne.</p>`; document.querySelector("#search-to input").focus(); }
    }
    else if (a === "loop") showLoop(ev.target.closest("[data-fam]").dataset.fam);
    else if (a === "parents-loop") { const fid = (P.get(id).famc || []).find(f => CG.byFam.has(f)); if (fid) showLoop(fid); }
  });

  function setRoot(id) {
    rootId = id; clearPath(false); buildLayout(); requestRender();
    if (cardEl.dataset.id) openCard(cardEl.dataset.id);
    if (!consPanel.hidden) renderCons();
    const n = nodeById.get(id); if (n) focusNode(id, Math.min(1.2, T.k * 1.0 || 1));
  }

  // ------------------------------------------------------------------ search
  function makeSearch(el, onPick) {
    const input = el.querySelector("input"), ul = el.querySelector(".results");
    let items = [], active = 0, chosen = null;
    const close = () => ul.classList.remove("open");
    const render = () => {
      ul.innerHTML = items.map((p, i) => `<li data-i="${i}" class="${i === active ? "active" : ""}">${esc(fullName(p))}<small>${years(p)}${p.occ ? " · " + esc(p.occ) : ""}${nodeById.has(p.id) ? "" : " · non affiché"}</small></li>`).join("")
        || `<li style="cursor:default;color:var(--muted)">Aucun résultat</li>`;
      ul.classList.add("open");
    };
    const pick = p => { if (!p) return; chosen = p.id; input.value = fullName(p) + (years(p) ? ` (${years(p)})` : ""); close(); onPick && onPick(p.id); };
    input.addEventListener("input", () => {
      chosen = null;
      const q = norm(input.value).trim(); if (q.length < 2) { close(); return; }
      const toks = q.split(/\s+/), res = [];
      for (const p of D.persons) if (toks.every(t => p.q.includes(t))) res.push(p);
      const score = p => (p.q.startsWith(toks[0]) ? 0 : 1) + (nodeById.has(p.id) ? 0 : 2);
      res.sort((a, b) => score(a) - score(b) || (a.surname || "").localeCompare(b.surname || "") || (a.by || 0) - (b.by || 0));
      items = res.slice(0, 30); active = 0; render();
    });
    input.addEventListener("keydown", ev => {
      if (!ul.classList.contains("open")) return;
      if (ev.key === "ArrowDown") { active = Math.min(items.length - 1, active + 1); render(); ev.preventDefault(); }
      else if (ev.key === "ArrowUp") { active = Math.max(0, active - 1); render(); ev.preventDefault(); }
      else if (ev.key === "Enter") { pick(items[active]); ev.preventDefault(); }
      else if (ev.key === "Escape") close();
    });
    ul.addEventListener("mousedown", ev => { const li = ev.target.closest("li[data-i]"); if (li) { ev.preventDefault(); pick(items[+li.dataset.i]); } });
    input.addEventListener("blur", () => setTimeout(close, 120));
    return {
      get: () => chosen,
      set: id => { const p = P.get(id); chosen = id; input.value = fullName(p) + (years(p) ? ` (${years(p)})` : ""); },
      clear: () => { chosen = null; input.value = ""; },
    };
  }
  makeSearch(document.getElementById("search-main"), id => select(id, true));

  // -------------------------------------------------------------------- path
  const pathPanel = document.getElementById("path-panel"), pathRes = document.getElementById("path-result");
  const sFrom = makeSearch(document.getElementById("search-from"), () => sTo.get() && runPath());
  const sTo = makeSearch(document.getElementById("search-to"), () => sFrom.get() && runPath());
  const openPath = () => showPanel(pathPanel);
  function clearPath(resetFields = true) {
    path = null; pathRes.innerHTML = "";
    consList.querySelectorAll("li.active").forEach(li => li.classList.remove("active"));
    consDetail.hidden = true;
    if (resetFields) { sFrom.clear(); sTo.clear(); }
    requestRender();
  }
  function runPath() {
    const a = sFrom.get(), b = sTo.get();
    if (!a || !b) { pathRes.innerHTML = `<p class="rel">Choisissez deux personnes parmi les suggestions.</p>`; return; }
    const blood = document.getElementById("chk-blood").checked;
    const steps = findPath(a, b, blood);
    const kin = kinship(a, b);
    if (!steps) {
      path = null; requestRender();
      pathRes.innerHTML = (kin ? `<div class="kin">${kin}</div>` : "") + `<p class="rel">Aucun chemin ${blood ? "par le sang " : ""}entre ces deux personnes.</p>`;
      return;
    }
    path = { nodes: new Set([a, ...steps.map(s => s.to)]), edges: new Set(steps.map(s => s.e)), labels: new Set([a, b]) };
    pathRes.innerHTML = `<div class="kin">${kin || `Liés par alliance (${steps.length} étapes).`}</div>
      <details class="sec"><summary>Voir les ${steps.length} liens</summary><ol>` +
      steps.map(s => `<li>${chip(s.from)}<div class="rel">↓ ${stepWord(s.from, s.e)} de</div></li>`).join("") +
      `<li>${chip(b)}</li></ol></details>`;
    const pts = [...path.nodes].map(id => nodeById.get(id)).filter(Boolean);
    if (pts.length) {
      const xs = pts.map(n => n.x), ys = pts.map(n => n.y);
      animateTo(transformFor(Math.min(...xs) - 40, Math.min(...ys) - 40, Math.max(...xs) + 40, Math.max(...ys) + 40, 2));
    }
    requestRender();
  }
  pathRes.addEventListener("click", ev => { const c = ev.target.closest("[data-id]"); if (c) select(c.dataset.id, false); });
  document.getElementById("btn-path").onclick = () => togglePanel(pathPanel);
  document.getElementById("btn-find").onclick = runPath;
  document.getElementById("btn-clear").onclick = () => clearPath(true);
  document.getElementById("chk-blood").onchange = () => sFrom.get() && sTo.get() && runPath();
  document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => { document.getElementById(b.dataset.close).hidden = true; });

  // ------------------------------------------------------------ filter panel
  const filterPanel = document.getElementById("filter-panel"), $ = id => document.getElementById(id);
  const MODE_HINT = {
    sosa: "Ascendants directs uniquement, numérotés Sosa-Stradonitz (racine = 1, père = 2n, mère = 2n+1).",
    blood: "Ascendants directs, leurs autres descendants (oncles, cousins…) et les descendants de la racine.",
    all: "Toutes les personnes reliées à la racine par filiation ou union, belle-famille comprise.",
  };
  function syncFilterUI(shown, total) {
    const f = FLT, mode = f.mode;
    filterPanel.querySelectorAll("input[name=mode]").forEach(r => { r.checked = r.value === mode; });
    $("f-mode-hint").textContent = MODE_HINT[mode];
    const slider = (k, max, word) => {
      const el = $("f-" + k); el.max = max; el.value = Math.min(f[k], max);
      $("o-" + k).textContent = f[k] >= max ? "Tous" : `${f[k]}${word ? " " + word : ""}`;
    };
    slider("up", LIM.up); slider("down", LIM.down); slider("dist", LIM.dist); slider("coll", 11);
    const vis = { down: mode !== "sosa", coll: mode === "blood", dist: mode === "all", spouses: mode === "blood" };
    filterPanel.querySelectorAll("[data-for]").forEach(el => { el.hidden = vis[el.dataset.for] === false; });
    $("f-spouses").checked = f.spouses; $("f-sosanum").checked = f.sosaNums;
    if (shown != null) $("f-count").textContent = `${shown.toLocaleString("fr-FR")} sur ${total.toLocaleString("fr-FR")} affichées`;
    const n = filtersActive(); $("filter-badge").textContent = n ? n : "";
    document.querySelector("#legend .sosa-key").hidden = !(f.sosaNums && mode !== "sosa");
  }
  let rebuildT = 0;
  function applyFilters(refit) {
    saveFilters(); clearTimeout(rebuildT);
    rebuildT = setTimeout(() => {
      clearPath(false); buildLayout(); requestRender();
      if (cardEl.dataset.id && !cardEl.hidden) openCard(cardEl.dataset.id);
      if (refit) animateTo(fitView());
    }, 120);
  }
  filterPanel.addEventListener("input", ev => {
    const t = ev.target, k = t.id.replace(/^f-/, "");
    if (t.name === "mode") { FLT.mode = t.value; applyFilters(true); return; }
    if (t.type === "range") {
      const v = +t.value; FLT[k] = v >= +t.max ? ALL : v;
      $("o-" + k).textContent = v >= +t.max ? "Tous" : String(v);
      applyFilters(false); return;
    }
    if (t.type === "checkbox") {
      const key = { spouses: "spouses", sosanum: "sosaNums" }[k];
      FLT[key] = t.checked; if (key === "sosaNums") { saveFilters(); syncFilterUI(); requestRender(); } else applyFilters(false);
    }
  });
  $("btn-reset").onclick = () => { FLT = { ...DEFAULTS }; applyFilters(true); };
  $("btn-filters").onclick = () => togglePanel(filterPanel);

  // ------------------------------------------------------- consanguinity panel
  const consPanel = $("cons-panel"), consList = $("cons-list"), consDetail = $("cons-detail");
  const PANELS = [filterPanel, pathPanel, consPanel];
  function showPanel(el) { PANELS.forEach(x => { x.hidden = x !== el; }); }
  function togglePanel(el) { if (el.hidden) showPanel(el); else el.hidden = true; if (el === consPanel && !el.hidden) renderCons(); }
  let consScope = "root";
  function renderCons() {
    if (CG.tooBig) {
      $("cons-summary").innerHTML = `<div class="hint-text">Arbre trop grand pour l'analyse de consanguinité (${D.persons.length.toLocaleString("fr-FR")} personnes, limite ≈ 22 000).</div>`;
      consList.innerHTML = ""; return;
    }
    const root = P.get(rootId), fr = CG.F(rootId);
    const list = consScope === "root" ? CG.couples.filter(c => sosa.has(c.h) && sosa.has(c.w)) : CG.couples;
    const total = D.families.filter(f => f.husb && f.wife).length;
    $("cons-summary").innerHTML =
      `<div class="cons-big">${pct(fr)}</div><div>Coefficient de consanguinité de <b>${esc(fullName(root))}</b>` +
      (fr ? ` — ${consRef(fr)}.` : " : ses parents n'ont aucun ancêtre commun connu.") + `</div>` +
      `<div class="hint-text">Une union consanguine rend consanguins les enfants du couple ; elle ne se transmet aux générations suivantes que diluée, sauf nouvelle union entre apparentés.</div>` +
      `<div class="hint-text">${CG.couples.length} unions consanguines sur ${total.toLocaleString("fr-FR")} couples de l'arbre` +
      ` · ${CG.couples.filter(c => sosa.has(c.h) && sosa.has(c.w)).length} dans l'ascendance de ${esc(shortName(root))}.</div>`;
    consList.innerHTML = list.slice(0, 400).map(c => {
      const t = bloodTerm(c.h, c.w)?.term, f = F.get(c.fam), marr = (f.events || []).find(x => x.tag === "MARR");
      const y = marr?.date ? ` · ${esc(marr.date)}` : "";
      return `<li data-fam="${esc(c.fam)}"><div><b>${esc(shortName(P.get(c.h)))}</b> &amp; <b>${esc(shortName(P.get(c.w)))}</b></div>
        <div class="rel">${t ? esc(t.replace(/^(.)/, m => m.toUpperCase())) + " · " : ""}enfants F = ${pct(c.phi)}${y}${sosa.has(c.h) && sosa.has(c.w) && consScope !== "root" ? " · <span class='sosa'>ascendance</span>" : ""}</div>
        <div class="bar"><i style="width:${Math.min(100, c.phi / 0.125 * 100)}%"></i></div></li>`;
    }).join("") || `<li class="empty">Aucune union consanguine${consScope === "root" ? " dans cette ascendance" : ""}.</li>`;
    consPanel.querySelectorAll("input[name=cscope]").forEach(r => { r.checked = r.value === consScope; });
    $("chk-conshl").checked = consHL;
  }
  function showLoop(fid) {
    const L = CG.loop(fid); if (!L) return;
    const c = CG.byFam.get(fid);
    path = { nodes: L.nodes, edges: L.edges, cons: true, tops: L.tops, labels: new Set([c.h, c.w, ...L.tops.map(t => t.id)]) };
    showPanel(consPanel); renderCons();
    consList.querySelectorAll("li").forEach(li => li.classList.toggle("active", li.dataset.fam === fid));
    const missing = [...L.nodes].filter(id => !nodeById.has(id)).length;
    const bt = bloodTerm(c.h, c.w), ph = P.get(c.h), pw = P.get(c.w);
    const rel = bt ? `<b>${esc(fullName(ph))}</b> est ${art(c.h, bt.term)} ${de(fullName(pw), `<b>${esc(fullName(pw))}</b>`)}.` : "Parents éloignés.";
    consDetail.innerHTML = `<div class="kin">${rel}</div>
      <div class="rel">Ancêtre${L.tops.length > 1 ? "s" : ""} commun${L.tops.length > 1 ? "s" : ""} le${L.tops.length > 1 ? "s" : ""} plus proche${L.tops.length > 1 ? "s" : ""} (générations côté ${esc(shortName(P.get(c.h)))} / ${esc(shortName(P.get(c.w)))}) :</div>
      <div class="chips">${L.tops.map(t => chip(t.id, `${t.da} / ${t.db}`)).join("")}</div>
      <div class="rel">Enfants de ce couple : F = ${pct(c.phi)} (${consRef(c.phi)}).${missing ? ` ${missing} personne${missing > 1 ? "s" : ""} de la boucle masquée${missing > 1 ? "s" : ""} par les filtres.` : ""}</div>`;
    consDetail.hidden = false;
    const pts = [...L.nodes].map(id => nodeById.get(id)).filter(Boolean);
    if (pts.length) {
      const xs = pts.map(n => n.x), ys = pts.map(n => n.y);
      animateTo(transformFor(Math.min(...xs) - 40, Math.min(...ys) - 40, Math.max(...xs) + 40, Math.max(...ys) + 40, 2));
    }
    requestRender();
  }
  $("btn-cons").onclick = () => togglePanel(consPanel);
  consList.addEventListener("click", ev => {
    const li = ev.target.closest("li[data-fam]"); if (!li) return;
    if (li.classList.contains("active")) { clearPath(false); return; }
    showLoop(li.dataset.fam);
  });
  consDetail.addEventListener("click", ev => { const c = ev.target.closest("[data-id]"); if (c) select(c.dataset.id, true); });
  consPanel.addEventListener("change", ev => {
    if (ev.target.name === "cscope") { consScope = ev.target.value; renderCons(); }
    if (ev.target.id === "chk-conshl") { consHL = ev.target.checked; if (consHL && path?.cons) clearPath(false); document.querySelector("#legend .cons-key").hidden = !consHL; requestRender(); }
  });

  // ----------------------------------------------------------------- toolbar
  document.getElementById("btn-fit").onclick = () => animateTo(fitView());
  document.getElementById("chk-isolated").onchange = ev => { showOthers = ev.target.checked; buildLayout(); animateTo(fitView()); };
  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape" && !/INPUT/.test(document.activeElement?.tagName)) clearSelection();
  });
  addEventListener("resize", resize);

  // fullscreen: native API when allowed (iframe needs allowfullscreen), else open in a new tab
  const btnFs = document.getElementById("btn-fullscreen"), docEl = document.documentElement;
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  const fsEnabled = document.fullscreenEnabled || document.webkitFullscreenEnabled;
  const inFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();
  const syncFs = () => {
    const on = !!fsElement();
    btnFs.classList.toggle("on", on);
    btnFs.title = on ? "Quitter le plein écran (Échap)" : fsEnabled ? "Plein écran" : "Ouvrir en plein écran dans un nouvel onglet";
    btnFs.setAttribute("aria-label", btnFs.title);
  };
  if (!fsEnabled && !inFrame) btnFs.hidden = true; // already the whole page, nothing to do
  btnFs.onclick = () => {
    if (fsElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else if (fsEnabled) (docEl.requestFullscreen || docEl.webkitRequestFullscreen).call(docEl);
    else window.open(location.href, "_blank", "noopener");
  };
  document.addEventListener("fullscreenchange", syncFs);
  document.addEventListener("webkitfullscreenchange", syncFs);
  syncFs();

  /** Drop every highlight at once: path, consanguinity loop, selected person (card). */
  function clearSelection() {
    if (path) clearPath(true);
    closeCard();
  }
  const btnClearSel = document.getElementById("btn-clear-sel");
  btnClearSel.onclick = clearSelection;
  const syncClearBtn = () => {
    const what = path?.cons ? "la boucle" : path ? "le chemin" : selected ? "la sélection" : null;
    btnClearSel.hidden = !what;
    if (what) btnClearSel.firstChild.textContent = `✕ Effacer ${what} `;
  };

  // panels sit just below the toolbar, whatever its height
  const toolbar = document.getElementById("toolbar");
  new ResizeObserver(() => document.documentElement.style.setProperty("--tb-h", toolbar.offsetHeight + "px")).observe(toolbar);

  // -------------------------------------------------------------------- boot
  buildLayout();
  resize();
  if (innerWidth > 640) showPanel(filterPanel);
  d3.select(canvas).call(zoom.transform, fitView(4));
  // expose for debugging
  window.FG = { P, F, nodes: () => nodes, kinship, findPath, setRoot, CG };
};
