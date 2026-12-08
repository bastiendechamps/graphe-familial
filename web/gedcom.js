/* GEDCOM (5.5 / Heredis) -> data model used by the viewer (app.js). Runs in the browser. */
(() => {
  "use strict";

  // Tags never shown to the user (bookkeeping / software internals).
  const SKIP = new Set(["_CREA", "CHAN", "_GUID", "SIGN", "_FNA", "QUAY", "_QUAL", "MAP", "_PRIM",
    "FAMC", "FAMS", "HUSB", "WIFE", "CHIL", "_SHAR", "RIN", "_UID", "OBJE", "ASSO",
    "SOUR", "NOTE", "NAME", "SEX", "RESN"]);

  const LABELS = {
    BIRT: "Naissance", CHR: "Baptême", BAPM: "Baptême", DEAT: "Décès", BURI: "Inhumation",
    CREM: "Crémation", MARR: "Mariage", MARC: "Contrat de mariage", MARB: "Bans",
    MARL: "Licence de mariage", DIV: "Divorce", DIVF: "Demande de divorce", ENGA: "Fiançailles",
    ANUL: "Annulation", RESI: "Résidence", CENS: "Recensement", OCCU: "Profession",
    EDUC: "Études", RELI: "Religion", TITL: "Titre", NATI: "Nationalité",
    WILL: "Testament", PROB: "Homologation", EMIG: "Émigration", IMMI: "Immigration",
    NATU: "Naturalisation", GRAD: "Diplôme", RETI: "Retraite", CONF: "Confirmation",
    FCOM: "Première communion", ORDN: "Ordination", ADOP: "Adoption", BARM: "Bar mitzvah",
    BASM: "Bat mitzvah", BLES: "Bénédiction", CAST: "Caste", DSCR: "Description physique",
    IDNO: "N° d'identification", NCHI: "Nombre d'enfants", NMR: "Nombre de mariages",
    PROP: "Propriété", SSN: "N° de sécurité sociale", EVEN: "Événement", FACT: "Fait",
    _FIL: "Filiation", _ETI: "Étiquette", _UST: "Statut de l'union", DATE: "Date",
    PLAC: "Lieu", AGE: "Âge", TYPE: "Type", CAUS: "Cause", AGNC: "Organisme",
    ADDR: "Adresse", PHON: "Téléphone", EMAIL: "E-mail", WWW: "Site web", PAGE: "Page",
    TIME: "Heure", _MILT: "Service militaire", _ELEC: "Élection",
  };
  const VALUE_LABELS = {
    LEGITIMATE_CHILD: "Enfant légitime", NATURAL_CHILD: "Enfant naturel",
    ADOPTED_CHILD: "Enfant adopté", RECOGNIZED_CHILD: "Enfant reconnu",
    LEGITIMIZED_CHILD: "Enfant légitimé", UNKNOWN: "Inconnu",
    MARRIED: "Mariés", COHABITATION: "Concubinage", OTHER: "Autre",
  };
  const MONTHS = {
    JAN: "janv.", FEB: "févr.", MAR: "mars", APR: "avr.", MAY: "mai", JUN: "juin",
    JUL: "juil.", AUG: "août", SEP: "sept.", OCT: "oct.", NOV: "nov.", DEC: "déc.",
    // French republican calendar
    VEND: "Vendémiaire", BRUM: "Brumaire", FRIM: "Frimaire", NIVO: "Nivôse",
    PLUV: "Pluviôse", VENT: "Ventôse", GERM: "Germinal", FLOR: "Floréal",
    PRAI: "Prairial", MESS: "Messidor", THER: "Thermidor", FRUC: "Fructidor", COMP: "Compl.",
  };
  const QUAL = { ABT: "vers", CAL: "calc.", EST: "env.", BEF: "avant", AFT: "après",
    BET: "entre", AND: "et", FROM: "de", TO: "à", INT: "" };
  // Free-text TYPE values that some exports write in English.
  const TYPE_LABELS = {
    "Military service": "Service militaire", Alive: "Vivant", "Property sale": "Vente de biens",
    "Notarial act": "Acte notarié", Separation: "Séparation", Title: "Titre",
    Engagement: "Fiançailles", Emancipation: "Émancipation", "Religious marriage": "Mariage religieux",
  };
  // Association roles (RELA) written in English by Heredis.
  const ROLE_LABELS = {
    Witness: "Témoin", Heir: "Héritier", Other: "Autre", Notary: "Notaire",
    Informant: "Déclarant", Godfather: "Parrain", Godmother: "Marraine",
    Mentioned: "Cité", Attending: "Présent", Participant: "Participant",
    "Registry officer": "Officier d'état civil", "Officiating priest": "Prêtre officiant",
    Child: "Enfant", Father: "Père", Mother: "Mère", Spouse: "Conjoint",
    "Uncle/aunt": "Oncle/tante", Ancestor: "Ancêtre", Cousin: "Cousin",
    Employer: "Employeur", "Brother/sister": "Frère/sœur", Twin: "Jumeau",
    Legator: "Légataire", "Brother/sister in law": "Beau-frère/belle-sœur", Friend: "Ami",
    Neighbour: "Voisin", Neighbor: "Voisin", Grandfather: "Grand-père", Grandmother: "Grand-mère",
    Guardian: "Tuteur",
  };
  const FACT_TAGS = new Set(["_FIL", "_ETI", "OCCU", "TITL", "RELI", "NATI", "DSCR", "EDUC", "IDNO",
    "NCHI", "NMR", "CAST", "SSN"]);

  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const lookup = (map, k, dflt) => own(map, k) ? map[k] : dflt;
  // Python's str.strip("_").title() for a single-word tag
  const tagTitle = t => { const s = t.replace(/^_+|_+$/g, ""); return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); };
  const labelOf = tag => lookup(LABELS, tag, tagTitle(tag));
  const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  class Node {
    constructor(level, xref, tag, value) { Object.assign(this, { level, xref, tag, value, children: [] }); }
    first(tag) { return this.children.find(c => c.tag === tag) || null; }
    val(tag) { const c = this.first(tag); return c ? c.value : ""; }
    all(tag) { return this.children.filter(c => c.tag === tag); }
  }

  const LINE = /^\s*(\d+)\s+(@[^@]+@\s+)?(\S+)(?: (.*))?$/;
  function parseLines(text) {
    const roots = [], stack = [];
    for (const raw of text.replace(/^﻿/, "").split(/\r\n|\r|\n/)) {
      const m = LINE.exec(raw); if (!m) continue;
      const level = +m[1], xref = (m[2] || "").trim().replace(/^@|@$/g, ""), tag = m[3], value = m[4] || "";
      if ((tag === "CONT" || tag === "CONC") && stack.length) {
        const parent = stack[stack.length - 1].level === level - 1 ? stack[stack.length - 1] : null;
        if (parent) { parent.value += (tag === "CONT" ? "\n" : "") + value; continue; }
      }
      const node = new Node(level, xref, tag, value);
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      (stack.length ? stack[stack.length - 1].children : roots).push(node);
      stack.push(node);
    }
    return roots;
  }

  const ptr = v => { v = (v || "").trim(); return v.startsWith("@") && v.endsWith("@") && v.length > 2 ? v.slice(1, -1) : null; };
  function fmtDate(s) {
    if (!s) return "";
    s = s.replace("@#DFRENCH R@", "").replace("@#DGREGORIAN@", "").trim();
    const out = [];
    for (const tok of s.split(/\s+/).filter(Boolean)) {
      if (own(QUAL, tok)) { if (QUAL[tok]) out.push(QUAL[tok]); }
      else out.push(lookup(MONTHS, tok, tok));
    }
    return out.join(" ");
  }
  const yearOf = s => { const m = /\b(\d{3,4})\b/.exec(s || ""); return m ? +m[1] : null; };
  function fmtPlace(s) {
    // Heredis: Town,Area code,County,Region,Country,Subdivision
    const parts = s.split(",").map(p => p.trim());
    if (parts.length >= 5) {
      const [town, , county, , country] = parts, sub = parts[5] || "";
      return [sub ? `${sub} (${town})` : town, county, country].filter(Boolean).join(", ");
    }
    return parts.filter(Boolean).join(", ");
  }

  /** Decode file bytes: UTF-8 unless the header declares an 8-bit charset or the bytes aren't valid UTF-8. */
  function decode(buf) {
    const head = new TextDecoder("latin1").decode(buf.slice(0, 4096));
    const charset = (/\n\s*1\s+CHAR\s+(\S+)/i.exec(head) || [])[1]?.toUpperCase() || "";
    if (/^(ANSI|WINDOWS|CP1252|IBMPC|IBM|ASCII|LATIN|ISO-?8859)/.test(charset)) return new TextDecoder("windows-1252").decode(buf);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch { return new TextDecoder("windows-1252").decode(buf); }
  }

  /** text -> { root, persons, families, source } */
  function parseGedcom(text, sourceName) {
    const recs = new Map();
    for (const n of parseLines(text)) if (n.xref) recs.set(n.xref, n);

    const notes = new Map(), sources = new Map(), objects = new Map();
    for (const [k, n] of recs) {
      if (n.tag === "NOTE") notes.set(k, n.value);
      else if (n.tag === "SOUR") sources.set(k, n.val("TITL") || n.val("ABBR") || k);
      else if (n.tag === "OBJE") { const f = n.first("FILE"); objects.set(k, { title: n.val("TITL") || (f ? f.value : ""), file: f ? f.value : "" }); }
    }
    const mediaRef = n => { // media files aren't available in the browser: keep the title only
      const k = ptr(n.value), f = n.first("FILE");
      const o = k && objects.has(k) ? objects.get(k) : { title: n.val("TITL") || (f ? f.value : ""), file: f ? f.value : "" };
      return { title: o.title || (o.file.split(/[\\/]/).pop() || "") };
    };
    const noteText = n => { const k = ptr(n.value); return k ? (notes.get(k) || "") : n.value; };

    function detailBlock(n, fam) {
      const d = { tag: n.tag, label: labelOf(n.tag) };
      const val = n.value.trim(), typ = n.val("TYPE");
      if ((n.tag === "EVEN" || n.tag === "FACT") && typ) d.label = lookup(TYPE_LABELS, typ, typ);
      else if (typ) d.type = lookup(TYPE_LABELS, typ, typ);
      if (val && val !== "Y") d.value = lookup(VALUE_LABELS, val, val);
      if (n.val("DATE")) { d.date = fmtDate(n.val("DATE")); d.year = yearOf(n.val("DATE")); }
      const p = n.first("PLAC");
      if (p && p.value) {
        d.place = fmtPlace(p.value);
        const mp = p.first("MAP");
        if (mp) {
          const la = mp.val("LATI"), lo = mp.val("LONG");
          const lat = parseFloat(la.slice(1)) * (la[0] === "S" ? -1 : 1), lon = parseFloat(lo.slice(1)) * (lo[0] === "W" ? -1 : 1);
          if (Number.isFinite(lat) && Number.isFinite(lon)) d.geo = [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5];
        }
      }
      const extra = [];
      for (const c of n.children) {
        if (c.tag === "DATE" || c.tag === "PLAC" || c.tag === "TYPE" || SKIP.has(c.tag)) continue;
        if (c.value) extra.push([labelOf(c.tag), lookup(VALUE_LABELS, c.value, c.value)]);
      }
      if (fam) for (const c of [...n.all("HUSB"), ...n.all("WIFE")]) // husband/wife ages for family events
        if (c.val("AGE")) extra.push([c.tag === "HUSB" ? "Âge de l'époux" : "Âge de l'épouse", c.val("AGE")]);
      if (extra.length) d.extra = extra;
      const ns = n.all("NOTE").map(noteText).filter(Boolean);
      if (ns.length) d.notes = ns;
      const srcs = n.all("SOUR").map(c => {
        const k = ptr(c.value), t = k ? (sources.get(k) ?? k) : c.value, pg = c.val("PAGE");
        return t + (pg ? ` — ${pg}` : "");
      });
      if (srcs.length) d.sources = srcs;
      const assoc = [];
      for (const c of n.all("ASSO")) {
        const k = ptr(c.value);
        if (k) { const r = c.val("RELA") || c.val("TYPE") || ""; assoc.push([k, lookup(ROLE_LABELS, r, r)]); }
      }
      if (assoc.length) d.assoc = assoc;
      const med = n.all("OBJE").map(mediaRef).filter(m => m.title);
      if (med.length) d.media = med;
      return d;
    }

    // People
    const persons = [];
    for (const [k, n] of recs) {
      if (n.tag !== "INDI") continue;
      const names = n.all("NAME"), main = names[0];
      let given = "", surname = "", nick = "", prefix = "";
      if (main) {
        given = main.val("GIVN"); surname = main.val("SURN"); nick = main.val("NICK"); prefix = main.val("NPFX");
        if (!(given || surname)) {
          const m = /([^/]*)\/?([^/]*)\/?/.exec(main.value);
          given = (m[1] || "").trim(); surname = (m[2] || "").trim();
        }
      }
      given = given.replace(/,/g, "").trim();
      const p = { id: k, given, surname, sex: n.val("SEX") || "U" };
      if (nick) p.nick = nick;
      if (prefix) p.prefix = prefix;
      const alt = names.slice(1).map(an => {
        const g = an.val("GIVN"), s = an.val("SURN"), t = an.val("TYPE");
        return (`${g} ${s}`.trim() || an.value.replace(/\//g, " ").trim()) + (t ? ` (${t.toLowerCase()})` : "");
      });
      if (alt.length) p.alt = alt;
      const events = [], facts = [];
      for (const c of n.children) {
        if (SKIP.has(c.tag)) continue;
        const blk = detailBlock(c, false);
        (FACT_TAGS.has(c.tag) && !("date" in blk) && !("place" in blk) ? facts : events).push(blk);
      }
      if (events.length) p.events = events;
      if (facts.length) p.facts = facts;
      for (const e of events) {
        if (e.tag === "BIRT" && !("b" in p)) { p.b = e.date ?? "?"; p.by = e.year ?? null; }
        if ((e.tag === "CHR" || e.tag === "BAPM") && p.by == null && e.year) p.by = e.year;
        if (e.tag === "DEAT" && !("d" in p)) { p.d = e.date ?? "†"; p.dy = e.year ?? null; }
        if (e.tag === "BURI" && p.dy == null && e.year) p.dy = e.year;
      }
      const occ = facts.filter(f => f.tag === "OCCU" && f.value).map(f => f.value);
      if (occ.length) p.occ = occ[0];
      const ns = n.all("NOTE").map(noteText).filter(Boolean);
      if (ns.length) p.notes = ns;
      const srcs = n.all("SOUR").map(c => sources.get(ptr(c.value)) ?? c.value);
      if (srcs.length) p.sources = srcs;
      const assoc = n.all("ASSO").filter(c => ptr(c.value)).map(c => { const r = c.val("RELA") || ""; return [ptr(c.value), lookup(ROLE_LABELS, r, r)]; });
      if (assoc.length) p.assoc = assoc;
      const med = n.all("OBJE").map(mediaRef).filter(m => m.title);
      if (med.length) p.media = med;
      p.famc = n.all("FAMC").map(c => ptr(c.value)).filter(Boolean);
      p.fams = n.all("FAMS").map(c => ptr(c.value)).filter(Boolean);
      p.q = norm([given, surname, nick, ...alt].filter(Boolean).join(" "));
      persons.push(p);
    }

    // Families
    const families = [];
    for (const [k, n] of recs) {
      if (n.tag !== "FAM") continue;
      const f = { id: k, husb: ptr(n.val("HUSB")), wife: ptr(n.val("WIFE")),
        chil: n.all("CHIL").map(c => ptr(c.value)).filter(Boolean) };
      if (n.val("_UST")) f.status = lookup(VALUE_LABELS, n.val("_UST"), n.val("_UST"));
      const evs = n.children.filter(c => !SKIP.has(c.tag) && c.tag !== "_UST").map(c => detailBlock(c, true));
      if (evs.length) f.events = evs;
      const ns = n.all("NOTE").map(noteText).filter(Boolean);
      if (ns.length) f.notes = ns;
      const med = n.all("OBJE").map(mediaRef).filter(m => m.title);
      if (med.length) f.media = med;
      families.push(f);
    }

    if (!persons.length) throw new Error("Aucune personne trouvée : ce fichier n'est pas un GEDCOM valide ?");
    // First person of the file = Heredis' "de cujus"
    return { root: persons[0].id, persons, families, source: sourceName || "" };
  }

  window.GEDCOM = { parse: parseGedcom, decode };
})();
