# Graphe familial

Transformez un fichier GEDCOM (`.ged`) en graphe généalogique interactif, directement dans le navigateur.

**▶ [Ouvrir la plateforme](https://bastiendechamps.github.io/graphe-familial/)** · **▶ [Voir l'exemple interactif](https://bastiendechamps.github.io/graphe-familial/exemple.html)**

[![Aperçu du graphe : cliquez pour ouvrir l'exemple interactif](docs/apercu.png)](https://bastiendechamps.github.io/graphe-familial/exemple.html)

> GitHub n'exécute pas de JavaScript dans un README : cliquez sur l'image pour manipuler le graphe en vrai.

## Fonctionnalités

- **Graphe radial** : chaque génération sur un cercle autour de la personne centrale ; zoom, déplacement, clic sur une personne pour la recentrer.
- **Recherche** par nom, **filtres** (ascendants seuls / lignes collatérales / tout l'arbre, nombre de générations, conjoints, numéros Sosa, personnes non reliées).
- **Fiche** de chaque personne : dates, lieux, unions, enfants, notes, titres des médias.
- **Lien de parenté** entre deux personnes, avec le terme en français (« cousin issu de germain », « grand-oncle »…) et le chemin surligné.
- **Consanguinité** : coefficient de Wright pour chaque personne, détection des unions entre apparentés, boucles mises en évidence.
- **Thème clair / sombre**, plein écran.
- **Export** : « Télécharger la page » produit un fichier HTML autonome contenant l'arbre, à ouvrir sans connexion ou à intégrer sur un site (iframe).

[![Analyse de consanguinité](docs/consanguinite.png)](https://bastiendechamps.github.io/graphe-familial/exemple.html)

## Utilisation

1. Ouvrir la [plateforme](https://bastiendechamps.github.io/graphe-familial/) (ou `dist/graphe-familial.html` en local).
2. Déposer un fichier `.ged` exporté de votre logiciel de généalogie (Heredis, GeneWeb, Gramps, Ancestry…).
3. Explorer, puis « Télécharger la page » pour garder ou partager le graphe.

### Confidentialité

Tout se passe dans le navigateur : le fichier `.ged` n'est envoyé à aucun serveur. Attention en revanche à la page exportée : elle contient l'arbre complet, personnes vivantes comprises.

## Développement

Aucune dépendance à installer : JavaScript sans framework, [d3](https://d3js.org) v7 inclus dans `web/vendor/`.

```
web/
  index.html      page unique : accueil (dépôt du .ged) puis visionneuse
  style.css
  gedcom.js       lecteur GEDCOM → { root, persons, families }
  app.js          visionneuse (graphe, fiche, parenté, consanguinité)
  main.js         point d'entrée : chargement du fichier et export
bundle.py         regroupe web/ en un seul fichier dist/graphe-familial.html
examples/         page exportée servant d'exemple
```

```sh
python3 bundle.py               # → dist/graphe-familial.html
```

Pour travailler sur `web/` directement, le servir en HTTP (l'export a besoin de relire les fichiers) :

```sh
python3 -m http.server -d web 8000
```

### Déploiement

Chaque push sur `main` reconstruit la plateforme et la publie sur GitHub Pages (`.github/workflows/pages.yml`) : `index.html` (la plateforme) et `exemple.html`. À activer une fois dans *Settings → Pages → Source : GitHub Actions*.

## Crédits

Fait à l'aide de l'IA. Utilise [d3](https://github.com/d3/d3) (licence ISC).
