# Cahier des Charges — Refonte & Administration Site Vitrine Cuervo (cuervo.fr)

## 1. Contexte et Objectifs
- **Site existant :** Site vitrine statique hébergé sur **GitHub Pages** avec domaine personnalisé `cuervo.fr` (Gandi). Les œuvres actuelles sont stockées dans un fichier JavaScript existant et un dossier d'images local.
- **Objectif :**
  1. Moderniser intégralement l'identité visuelle du site vitrine pour valoriser les œuvres.
  2. Migrer les œuvres existantes sans perte vers la nouvelle structure.
  3. Permettre à l'artiste (non-technicienne, équipée d'un iPad récent) de gérer ses tableaux (ajout, photo, modification, prix, description, statut vendu, ordre, suppression) en totale autonomie, sans logiciel FTP ni édition manuelle de code.
- **Principe directeur :** **Google Drive est l'unique source de vérité.** Aucun serveur backend à maintenir, hébergement gratuit sur GitHub Pages.

---

## 2. Architecture Technique (Google Drive + GitHub Actions)

### Vue d'ensemble des flux
1. **Édition quotidienne (PWA iPad -> Google Drive) :**
   - Une Progressive Web App hébergée dans `/atelier/` sur le même dépôt GitHub Pages (`https://cuervo.fr/atelier/`).
   - Authentification via **Google Identity Services (OAuth 2.0 côté client)** restreinte à l'email autorisé de l'artiste.
   - L'application lit et écrit directement dans un dossier dédié sur son Google Drive (`Atelier_Cuervo_Site/`).
2. **Demande de publication (Bouton "Publier" dans la PWA) :**
   - L'application n'appelle pas l'API GitHub (aucun jeton GitHub stocké sur l'iPad).
   - Le clic sur **"Publier sur cuervo.fr"** écrit un horodatage ISO dans un fichier `publish_request.txt` à la racine du dossier Drive `Atelier_Cuervo_Site/`.
3. **Déploiement automatique (GitHub Actions -> GitHub Pages) :**
   - Un workflow planifié (`.github/workflows/publish.yml`, exécution toutes les 20 minutes) s'authentifie auprès de Google Drive via un **Compte de Service** (partagé en lecture seule sur le dossier Drive).
   - Le script compare `publish_request.txt` sur Drive avec le dernier état publié (`.github/last-published.txt` enregistré dans le dépôt).
   - S'il n'y a aucun changement, le workflow s'arrête immédiatement.
   - Si une nouvelle demande est détectée : le script télécharge `catalogue.json` et les images depuis Drive, optimise les photos en **WebP**, génère le `data.json` public, nettoie les images obsolètes et commit/push sur la branche GitHub Pages.

---

## 3. Modélisation des Données & Migration Initiale (Étape 0 avec Antigravity)

### 3.1. Conception concertée du schéma de données (`catalogue.json`)
Avant de coder l'interface, Antigravity doit analyser les données existantes dans le dépôt et proposer une structure JSON pertinente et évolutive pour une artiste peintre, incluant par exemple :
- Métadonnées globales du site (ex. texte de présentation / biographie de l'artiste, coordonnées de contact, séries ou collections).
- Champs par œuvre :
  - `id` : identifiant unique (UUID v4)
  - `order` : entier permettant de gérer l'ordre d'affichage dans la galerie
  - `title` : titre du tableau
  - `series` / `category` : série ou thème (optionnel, pour filtrer la galerie)
  - `year` : année de réalisation (optionnel)
  - `dimensions` : format, ex. `"80 x 60 cm"`
  - `technique` : médium, ex. `"Huile sur toile"`, `"Acrylique"`, etc.
  - `price` : prix en euros (nombre ou null si non communiqué / sur demande)
  - `sold` : statut vendu (booléen)
  - `featured` : mise en avant (booléen, pour une œuvre phare en accueil)
  - `description` : texte libre ou histoire de l'œuvre
  - `driveFileId` : identifiant du fichier image sur Google Drive
  - `imageFilename` : nom du fichier image dans le dossier Drive `photos/`
  - `createdAt` / `updatedAt` : dates ISO

### 3.2. Script de migration des tableaux existants (`scripts/migrate-existing.mjs`)
Antigravity doit inspecter le fichier JS de données actuel et le dossier d'images existant afin de créer un script utilitaire exécutable une seule fois en local :
- Extraction automatique de toutes les œuvres déjà présentes dans l'ancien fichier JS.
- Upload automatique des photos existantes vers le sous-dossier `photos/` du dossier Google Drive (`Atelier_Cuervo_Site/`) via le Compte de Service (ou OAuth).
- Génération et upload du fichier `catalogue.json` initial sur Google Drive avec les vrais `driveFileId` associés à chaque tableau, afin que l'artiste retrouve immédiatement tout son catalogue existant dès sa première connexion sur iPad.

---

## 4. Spécifications des Livrables à Générer

### Livrable 1 : PWA d'Administration (`/atelier/`)
- **Fichiers à créer :**
  - `/atelier/index.html`
  - `/atelier/app.js`
  - `/atelier/style.css`
  - `/atelier/manifest.json` (installation sur l'écran d'accueil iPad en mode standalone)
  - `/atelier/config.js` (exportant `GOOGLE_CLIENT_ID`, `DRIVE_FOLDER_ID`, `ALLOWED_EMAIL`)
- **Ergonomie iPad-first :** Gros boutons tactiles (min 44px), police lisible, interface épurée en français, compatible Safari iPadOS.
- **Fonctionnalités attendues :**
  - Connexion Google OAuth 2.0 (Google Identity Services) avec vérification stricte que l'adresse email connectée correspond à `ALLOWED_EMAIL`.
  - Initialisation automatique de `catalogue.json`, `publish_request.txt` et du sous-dossier `photos/` dans `DRIVE_FOLDER_ID` s'ils n'existent pas encore.
  - Liste visuelle des tableaux existants avec vignette, statut (Disponible / Vendu), interrupteur rapide pour basculer *"Vendu"*, possibilité de réordonner les œuvres (monter/descendre ou glisser-déposer), bouton *"Modifier"*, bouton *"Supprimer"* (avec confirmation et suppression de la photo sur Drive).
  - Formulaire d'ajout / édition : prise de photo directe ou sélection photothèque iPad (`<input type="file" accept="image/*">`), prévisualisation, pré-compression légère côté client via `<canvas>` (max 2000px, qualité JPEG 0.9) avant envoi sur Drive.
  - Bouton principal bien visible **"Publier sur cuervo.fr"** mettant à jour `publish_request.txt` sur Drive avec retour visuel clair (*"Demande enregistrée, mise en ligne automatique sous 20 minutes"*).

### Livrable 2 : Script de Synchronisation Node.js (`scripts/sync-drive.mjs`)
- **Fichier `package.json` :** Dépendances `googleapis` et `sharp` (`"type": "module"`).
- **Variables d'environnement requises (Secrets GitHub) :**
  - `GOOGLE_SERVICE_ACCOUNT_JSON` : contenu JSON complet de la clé du Compte de Service.
  - `DRIVE_FOLDER_ID` : identifiant du dossier Google Drive `Atelier_Cuervo_Site`.
- **Logique du script :**
  1. Lire `publish_request.txt` dans `DRIVE_FOLDER_ID`. Comparer avec `.github/last-published.txt` dans le dépôt local. Si identique (hors option CLI `--force`), quitter proprement avec le code `0`.
  2. Télécharger et parser `catalogue.json` depuis Drive.
  3. Créer `assets/images/webp/` si absent. Pour chaque œuvre, télécharger l'image depuis Drive via `driveFileId` si elle n'est pas déjà en cache local et générer via `sharp` :
     - `assets/images/webp/{id}.webp` (largeur max 1600px sans agrandissement, qualité 82)
     - `assets/images/webp/{id}_thumb.webp` (largeur max 500px sans agrandissement, qualité 78)
  4. Nettoyer `assets/images/webp/` en supprimant les fichiers orphelins absents de `catalogue.json`.
  5. Générer le fichier `data.json` à la racine du site public avec les chemins vers les WebP et les métadonnées triées selon `order`.
  6. Mettre à jour `.github/last-published.txt`.

### Livrable 3 : Workflow GitHub Actions (`.github/workflows/publish.yml`)
- **Déclencheurs :** `schedule` (`cron: '*/20 * * * *'`) et `workflow_dispatch`.
- **Permissions :** `contents: write`.
- **Étapes :** Checkout -> Setup Node 20 -> `npm install` -> `node scripts/sync-drive.mjs` -> Commit et push automatiques uniquement si des fichiers (`data.json`, `assets/images/webp/`, `.github/last-published.txt`) ont été modifiés.

### Livrable 4 : Refonte Complète du Site Vitrine Public (`/`)
- **Direction artistique (carte blanche à Antigravity) :**
  - Ne pas reprendre l'ancien design. Concevoir une interface **galerie d'art contemporaine, sobre et lumineuse** (fond clair cassé / blanc galerie, typographie élégante, respiration visuelle qui met uniquement les couleurs des toiles en valeur).
  - Architecture front-end légère (HTML/CSS/JS moderne sans framework lourd) et 100 % responsive (mobile, tablette, grand écran).
- **Fonctionnalités de la galerie publique :**
  - Chargement dynamique depuis `data.json`.
  - Grille harmonieuse respectant les proportions réelles des tableaux (pas de recadrage agressif qui couperait une œuvre).
  - Filtres discrets (Tous / Disponibles / Séries si renseignées).
  - Vue détaillée au clic (**Lightbox plein écran** zoomable) affichant la photo haute résolution (`.webp`), le titre, la technique, les dimensions, l'année, la description, le prix ou une pastille élégante *"Vendu"*.
  - Section *"À propos / Contact"* permettant aux visiteurs intéressés par une toile d'écrire facilement à l'artiste.