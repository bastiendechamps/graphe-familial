#!/usr/bin/env python3
"""Inline web/ (styles, d3, GEDCOM reader, viewer) into one self-contained HTML file: the platform.

Usage:
    python3 bundle.py [output.html]        (default: dist/graphe-familial.html)

Open the result in a browser, drop a .ged file on it, and use "Télécharger la page" to get a
standalone HTML page with that tree baked in. The single file is also what gets uploaded to site
builders that only accept individual files (e.g. e-monsite).
"""
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"
SCRIPTS = ("vendor/d3.min.js", "gedcom.js", "app.js", "main.js")


def safe(js):
    # a literal "</script" inside inlined code would close the <script> element early
    return re.sub(r"</(script)", r"<\\/\1", js, flags=re.I)


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else WEB.parent / "dist" / "graphe-familial.html"
    html = (WEB / "index.html").read_text(encoding="utf-8")

    css = (WEB / "style.css").read_text(encoding="utf-8")
    html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>\n{css}\n</style>")
    for src in SCRIPTS:
        tag = f'<script src="{src}"></script>'
        if tag not in html:
            sys.exit(f"bundle: {tag} not found in index.html")
        code = safe((WEB / src).read_text(encoding="utf-8"))
        # data-cfasync="false": stop Cloudflare Rocket Loader (used by e-monsite) from deferring the
        # scripts through its own loader, which fails there and leaves the page blank
        html = html.replace(tag, '<script data-cfasync="false">\n' + code + "\n</script>")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    print(f"{out} ({out.stat().st_size / 1e3:.0f} KB)")


if __name__ == "__main__":
    main()
