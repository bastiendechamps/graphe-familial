/* Entry point: either show the embedded tree (exported page) or let the visitor load a .ged file,
   then offer a standalone HTML page with that tree baked in. */
(() => {
  "use strict";
  // Snapshot of the untouched page, taken before the viewer modifies the DOM: the export template.
  const PRISTINE = "<!doctype html>\n" + document.documentElement.outerHTML;
  const $ = id => document.getElementById(id);

  if (window.FAMILY_DATA) { // exported page: the tree is already inside
    document.body.classList.remove("empty");
    document.body.classList.add("exported");
    window.startFamilyGraph(window.FAMILY_DATA);
    return;
  }

  let data = null, fileName = "";
  const status = (msg, error) => { $("load-status").textContent = msg; $("load-status").classList.toggle("error", !!error); };

  async function load(file) {
    if (!file) return;
    status(`Lecture de ${file.name}…`);
    try {
      const buf = await file.arrayBuffer();
      await new Promise(r => setTimeout(r, 30)); // let the status message paint before the heavy work
      data = window.GEDCOM.parse(window.GEDCOM.decode(buf), file.name);
    } catch (e) {
      status(`Impossible de lire ce fichier : ${e.message}`, true);
      return;
    }
    fileName = file.name.replace(/\.(ged|gedcom)$/i, "");
    document.title = `${fileName} — Graphe familial`;
    document.body.classList.remove("empty");
    history.replaceState(null, "", location.pathname + location.search); // a #root from another tree means nothing here
    window.startFamilyGraph(data);
  }

  const drop = $("drop"), input = $("file-input");
  input.onchange = () => load(input.files[0]);
  drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
  for (const t of ["dragenter", "dragover"]) document.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); });
  for (const t of ["dragleave", "drop"]) document.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); });
  document.addEventListener("drop", e => { if (document.body.classList.contains("empty")) load(e.dataTransfer.files[0]); });

  // The viewer can only start once per page: loading another tree reloads the platform.
  $("btn-open").onclick = () => location.reload();

  // ---------------------------------------------------------------- export
  const scriptSafe = s => s.replace(/<\/(script)/gi, "<\\/$1");

  /** Inline external <script src> / stylesheet links (development copy of web/); no-op on the bundled page. */
  async function inlineAssets(html) {
    const refs = [...html.matchAll(/<script src="([^"]+)"><\/script>|<link rel="stylesheet" href="([^"]+)">/g)];
    for (const m of refs) {
      const url = m[1] || m[2];
      const res = await fetch(url);
      if (!res.ok) throw new Error(url);
      const text = await res.text();
      html = html.replace(m[0], m[1] ? `<script data-cfasync="false">\n${scriptSafe(text)}\n</script>` : `<style>\n${text}\n</style>`);
    }
    return html;
  }

  $("btn-export").onclick = async () => {
    const btn = $("btn-export"), label = btn.textContent;
    btn.disabled = true; btn.textContent = "Préparation…";
    try {
      let html = await inlineAssets(PRISTINE);
      const title = `${fileName} — Graphe familial`.replace(/[<&]/g, c => (c === "<" ? "&lt;" : "&amp;"));
      html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
        // data-cfasync="false": keeps Cloudflare Rocket Loader (enabled by some hosts) from breaking the page
        .replace("</head>", `<script data-cfasync="false">window.FAMILY_DATA = ${scriptSafe(JSON.stringify(data))};</script>\n</head>`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      a.download = `${fileName || "arbre"}-graphe.html`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (e) {
      alert("Export impossible depuis cette copie de développement (fichiers séparés ouverts en file://). " +
        "Utilisez la version autonome produite par bundle.py, ou servez le dossier web/ via un serveur local.");
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  };
})();
