# cuervo.fr

Site vitrine et outil d’administration (**Atelier**) de l’artiste peintre **Cuervo**.

- **Galerie publique :** [https://cuervo.fr](https://cuervo.fr)
- **Administration (iPad / PWA) :** [https://cuervo.fr/atelier/](https://cuervo.fr/atelier/) *(accès restreint au compte autorisé)*

---

## Architecture

**Google Drive est l’unique source de vérité** — aucun serveur backend à maintenir, hébergement gratuit sur GitHub Pages avec HTTPS automatique.

```
[ iPad — PWA /atelier/ ]
        │  OAuth 2.0 (Google Identity Services)
        ▼
[ Google Drive : ATELIER CUERVO/ ]
  ├── catalogue.json        (œuvres, séries, techniques, supports, bio, réglages)
  ├── photos/               (originaux JPEG)
  └── publish_request.txt   (horodatage de la dernière demande de publication)
        │  Lecture seule (Compte de Service) toutes les 20 min
        ▼
[ GitHub Actions : .github/workflows/publish.yml ]
  └── node scripts/sync-drive.mjs
        ├── télécharge les nouvelles photos depuis Drive
        ├── convertit en WebP (1600 px + miniature 500 px) via sharp
        ├── calcule dimensions, orientation et couleur dominante
        ├── supprime les images obsolètes
        └── génère data.json et commit/push sur master
        │
        ▼
[ GitHub Pages : cuervo.fr ]
```

---

## Fonctionnalités

### Site vitrine public (`/`)
- Conception **Mobile-First** (barre de navigation basse sur mobile/tablette, header épuré sur desktop).
- **4 vues :** Accueil éditorial (œuvre à la une, deux univers, carrousel récent), Galerie complète sans scroll infini (colonnes masonry équilibrées respectant les proportions exactes), À propos et Contact.
- Filtres tactiles en *bottom sheet* (série, disponibilité, support, tri), recherche globale et bascule **Grande vue / Mosaïque**.
- **Visionneuse plein écran tactile :** swipe gauche/droite avec préchargement des voisines, pinch-to-zoom, double-tap, swipe vers le bas pour fermer, fiche rétractable, partage natif (`navigator.share`) et liens directs `#/oeuvre/<référence>`.
- **Installable sur l’écran d’accueil** iOS/iPadOS (`manifest.json`, icône claire `Cuervo`).

### Administration (`/atelier/`)
- Authentification **OAuth 2.0 Google** vérifiée par hash SHA-256 (aucun mot de passe ni email personnel stocké en clair dans le dépôt, aucun jeton GitHub sur l’iPad).
- Gestion des œuvres : ajout depuis **Photothèque** ou **Appareil photo**, **recadrage / rotation 90°** côté client (`<canvas>`), compression automatique (max 2000 px, JPEG 90 %), réorganisation (`↑ / ↓` et glisser-déposer), notes privées jamais publiées.
- **Références d’atelier** calculées automatiquement (`SÉRIE-SUPPORT-ANNÉE-MOIS-N°`) et verrouillées par défaut (icône stylo pour modifier manuellement, avec renommage automatique du fichier sur Google Drive).
- Onglet **Site & bio** : interrupteur d’affichage des prix, sélection visuelle de l’**œuvre à la une**, gestion de la biographie, des **séries**, des **techniques**, des **supports** et de la **grille de tarifs indicative**.
- Bouton **« Publier sur cuervo.fr »** déclenchant la mise en ligne automatique via GitHub Actions.
- **Installable sur l’écran d’accueil** iPadOS (icône sombre `Atelier`).

---

## Structure du dépôt

```
.
├── index.html                  # Site vitrine public
├── manifest.json               # Manifest PWA (galerie publique)
├── data.json                   # Catalogue public généré automatiquement
├── CNAME                       # Domaine personnalisé (cuervo.fr)
├── assets/
│   ├── css/style.css
│   ├── js/app.js
│   ├── images/webp/            # Images WebP optimisées (générées)
│   ├── favicon.svg
│   └── icon-180.png / icon-512.png
├── atelier/                    # PWA d’administration
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   ├── config.js               # Client ID, ID dossier Drive, hash SHA-256 autorisé
│   ├── manifest.json
│   └── icon-180.png / icon-512.png
├── scripts/
│   ├── sync-drive.mjs          # Synchronisation Drive → WebP + data.json
│   └── migrate-existing.mjs    # Migration initiale unique (v1 → Drive)
└── .github/
    ├── workflows/publish.yml   # Publication planifiée (toutes les 20 min) et manuelle
    ├── last-published.txt
    └── image-cache.json
```

---

## Développement local & mode démo

Prérequis : Node.js ≥ 20.

```bash
npm install
python3 -m http.server 8080 --bind 127.0.0.1
```

- Galerie publique : `http://127.0.0.1:8080/`
- Atelier (avec **mode démo local** actif automatiquement sur `localhost` ou via `?demo=1`, sans toucher à Google Drive) : `http://127.0.0.1:8080/atelier/`

### Synchronisation manuelle

```bash
DRIVE_FOLDER_ID="..." GOOGLE_SERVICE_ACCOUNT_PATH="./service-account.json" npm run sync
# ou pour forcer la régénération de data.json :
DRIVE_FOLDER_ID="..." GOOGLE_SERVICE_ACCOUNT_PATH="./service-account.json" npm run sync:force
```

---

## Configuration GitHub Actions

Dans **Settings → Secrets and variables → Actions** :
- `DRIVE_FOLDER_ID` : identifiant du dossier Google Drive source.
- `GOOGLE_SERVICE_ACCOUNT_JSON` : clé JSON du compte de service (partagé en **Lecteur** uniquement sur le dossier Drive).

Dans **Settings → Actions → General → Workflow permissions** : activer **Read and write permissions**.

---

## Historique

La version d’origine (2016–2017) est conservée sur le tag Git `v1-archive`.

## Licence

Voir [LICENSE](LICENSE).
