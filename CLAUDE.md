# Graphe familial

Plateforme web qui charge un fichier GEDCOM (.ged) et affiche l'arbre en graphe interactif (d3 radial sur canvas : recherche, liens de parenté, consanguinité). Tout tourne dans le navigateur, sans serveur : le fichier n'est jamais envoyé nulle part. Interface en français.

## Organisation

- `web/index.html` : page unique. Accueil (dépôt du .ged) tant qu'aucun arbre n'est chargé (`body.empty`), puis la visionneuse.
- `web/gedcom.js` : lecteur GEDCOM → modèle `{ root, persons, families, source }` (libellés traduits, dates, lieux Heredis). `window.GEDCOM.parse(text)`, `window.GEDCOM.decode(arrayBuffer)` (UTF-8, ou Windows-1252 si l'en-tête `CHAR` l'indique ou si l'UTF-8 est invalide).
- `web/app.js` : la visionneuse, `window.startFamilyGraph(data)`. Ne peut démarrer qu'une fois par page (« Autre fichier » recharge la page).
- `web/main.js` : point d'entrée. Si `window.FAMILY_DATA` existe (page exportée), démarre directement ; sinon gère l'accueil et le bouton « Télécharger la page », qui produit une page HTML autonome (modèle = la page d'origine capturée avant tout changement du DOM, + les données en `window.FAMILY_DATA`).
- `bundle.py` : regroupe `web/` en un seul fichier `dist/graphe-familial.html` (la plateforme, ~380 Ko). L'export ne fonctionne que depuis ce fichier ou via un serveur HTTP, pas depuis `web/index.html` ouvert en `file://`.
- `data/family_1.ged` : arbre de test (réel, données personnelles) : ne jamais le publier ni l'envoyer à un service externe.

Après toute modification de `web/`, relancer `python3 bundle.py`.

## Points d'attention

- Pas de médias : un .ged ne contient que les noms de fichiers des photos, donc seuls leurs titres sont affichés.
- La consanguinité utilise des bitsets d'ascendance N×N : désactivée au-delà d'environ 22 000 personnes (message dans le panneau).
- Toute balise `<script>` intégrée porte `data-cfasync="false"`, sinon Cloudflare Rocket Loader (utilisé par e-monsite) laisse la page blanche. `bundle.py` et l'export l'ajoutent ; ne pas le retirer.
- Le site e-monsite de la mère de l'utilisateur (https://www.unarbreenlozere.com) héberge une ancienne version, anonymisée, dans `/medias/files/arbre-genealogique.html` (copie locale : `dist/arbre-genealogique.html`). Une mise à jour se fait désormais avec une page exportée ; l'iframe utilise un chemin relatif (`X-Frame-Options: sameorigin`) et un `?v=N` à incrémenter (cache d'une semaine).

## Tester

Pas de tests automatisés. Vérifier dans un vrai navigateur : Chrome headless via `playwright-core` (installé dans un dossier temporaire, `executablePath` vers `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`). Charger un .ged avec `setInputFiles("#file-input", …)`, vérifier `#stats`, tester l'export (`acceptDownloads`) puis rouvrir la page exportée, et surveiller les erreurs `pageerror`.
