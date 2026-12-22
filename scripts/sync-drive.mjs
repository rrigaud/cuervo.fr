#!/usr/bin/env node
/**
 * Synchronise le catalogue depuis Google Drive vers le dépôt public GitHub Pages :
 *  1. Compare publish_request.txt (Drive) avec .github/last-published.txt (repo local)
 *     (ignoré si --force).
 *  2. Télécharge catalogue.json depuis Drive.
 *  3. Génère via sharp les images optimisées WebP dans assets/images/webp/ :
 *       - {id}.webp (largeur max 1600px, sans agrandissement, qualité 82)
 *       - {id}_thumb.webp (largeur max 500px, sans agrandissement, qualité 78)
 *     + portrait_cuervo.webp si portraitDriveFileId est renseigné.
 *     + vues secondaires (details[]) si présentes.
 *  4. Extrait automatiquement dimensions, orientation et couleur dominante (dominantColor).
 *  5. Supprime les fichiers WebP orphelins.
 *  6. Génère data.json à la racine (sans champs privés : driveFileId, privateNote, brouillons).
 *  7. Met à jour .github/last-published.txt.
 *
 * Variables d'environnement :
 *   DRIVE_FOLDER_ID                (requis)
 *   GOOGLE_SERVICE_ACCOUNT_JSON    (contenu JSON complet, ex. secret GitHub)
 *   ou GOOGLE_SERVICE_ACCOUNT_PATH (chemin vers un fichier JSON local)
 *
 * Options :
 *   --force       Ignore publish_request.txt et régénère data.json + images manquantes.
 *   --rebuild-all Force aussi la régénération des WebP déjà présents en cache local.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { google } from 'googleapis';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const WEBP_DIR = path.join(ROOT, 'assets', 'images', 'webp');
const DATA_JSON = path.join(ROOT, 'data.json');
const LAST_PUBLISHED_FILE = path.join(ROOT, '.github', 'last-published.txt');
const MANIFEST_CACHE_FILE = path.join(ROOT, '.github', 'image-cache.json');

const FULL_MAX_WIDTH = 1600;
const FULL_QUALITY = 82;
const THUMB_MAX_WIDTH = 500;
const THUMB_QUALITY = 78;
const PORTRAIT_MAX_WIDTH = 900;
const PORTRAIT_QUALITY = 84;
const CONCURRENCY = 4;

const args = new Set(process.argv.slice(2));
const FORCE = args.has('--force');
const REBUILD_ALL = args.has('--rebuild-all');

function loadCredentials() {
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  }
  const keyPath =
    process.env.GOOGLE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(ROOT, 'service-account.json');
  if (fs.existsSync(keyPath)) {
    return JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  }
  throw new Error(
    'Identifiants manquants. Définis GOOGLE_SERVICE_ACCOUNT_JSON ou GOOGLE_SERVICE_ACCOUNT_PATH.'
  );
}

function readJsonIfExists(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function toHex(r, g, b) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('')}`;
}

function getOrientation(width, height) {
  const ratio = width / height;
  if (ratio >= 0.9 && ratio <= 1.1) return 'square';
  return ratio > 1.1 ? 'landscape' : 'portrait';
}

async function listRootFiles(drive, folderId) {
  const res = await drive.files.list({
    q: `'${folderId}' in parents and trashed = false`,
    fields: 'files(id, name, mimeType, modifiedTime)',
    pageSize: 100
  });
  return res.data.files || [];
}

async function downloadText(drive, fileId) {
  const res = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'text' });
  return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
}

async function downloadBuffer(drive, fileId) {
  const res = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'arraybuffer' });
  return Buffer.from(res.data);
}

async function processArtworkImage(buffer, outputBase) {
  const normalized = sharp(buffer).rotate(); // Respecte l'orientation EXIF (iPad/iPhone)
  const fullPath = path.join(WEBP_DIR, `${outputBase}.webp`);
  const thumbPath = path.join(WEBP_DIR, `${outputBase}_thumb.webp`);

  const [fullInfo, , stats] = await Promise.all([
    normalized
      .clone()
      .resize({ width: FULL_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: FULL_QUALITY, effort: 4 })
      .toFile(fullPath),
    normalized
      .clone()
      .resize({ width: THUMB_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: THUMB_QUALITY, effort: 4 })
      .toFile(thumbPath),
    normalized.clone().resize(24, 24, { fit: 'cover' }).stats()
  ]);

  const { dominant } = stats;
  const dominantColor = dominant ? toHex(dominant.r, dominant.g, dominant.b) : '#e9e6e0';

  return {
    width: fullInfo.width,
    height: fullInfo.height,
    orientation: getOrientation(fullInfo.width, fullInfo.height),
    dominantColor
  };
}

async function runWithConcurrency(items, limit, worker) {
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      await worker(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => next()));
}

async function main() {
  const driveFolderId = process.env.DRIVE_FOLDER_ID;
  if (!driveFolderId) {
    throw new Error('Variable d’environnement DRIVE_FOLDER_ID manquante.');
  }

  const auth = new google.auth.GoogleAuth({
    credentials: loadCredentials(),
    scopes: ['https://www.googleapis.com/auth/drive.readonly']
  });
  const drive = google.drive({ version: 'v3', auth });

  const rootFiles = await listRootFiles(drive, driveFolderId);
  const byName = new Map(rootFiles.map((f) => [f.name, f]));

  const publishFile = byName.get('publish_request.txt');
  const remoteStamp = publishFile ? (await downloadText(drive, publishFile.id)).trim() : '';
  const localStamp = fs.existsSync(LAST_PUBLISHED_FILE)
    ? fs.readFileSync(LAST_PUBLISHED_FILE, 'utf8').trim()
    : '';

  if (!FORCE && !REBUILD_ALL && remoteStamp && remoteStamp === localStamp) {
    console.log(`Aucun changement à publier (${remoteStamp}). Arrêt propre.`);
    return;
  }

  console.log(
    FORCE || REBUILD_ALL
      ? `Synchronisation forcée (distant: "${remoteStamp || 'aucun'}")`
      : `Nouvelle publication détectée : "${localStamp || 'jamais'}" -> "${remoteStamp}"`
  );

  const catalogueFile = byName.get('catalogue.json');
  if (!catalogueFile) {
    throw new Error('Fichier catalogue.json introuvable dans le dossier Drive.');
  }

  const catalogueRaw = await downloadText(drive, catalogueFile.id);
  const catalogue = JSON.parse(catalogueRaw);
  const artworks = Array.isArray(catalogue.artworks) ? catalogue.artworks : [];
  const site = catalogue.site || {};

  fs.mkdirSync(WEBP_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(LAST_PUBLISHED_FILE), { recursive: true });

  const prevCache = readJsonIfExists(MANIFEST_CACHE_FILE, {});
  const nextCache = {};
  const validFiles = new Set();

  // 1. Portrait de l'artiste
  let portraitPath = null;
  if (site.portraitDriveFileId) {
    const portraitFilename = 'portrait_cuervo.webp';
    const portraitOut = path.join(WEBP_DIR, portraitFilename);
    validFiles.add(portraitFilename);

    const cacheKey = '__portrait__';
    const cached = prevCache[cacheKey];
    const isFresh =
      !REBUILD_ALL && cached && cached.driveFileId === site.portraitDriveFileId && fs.existsSync(portraitOut);

    if (isFresh) {
      nextCache[cacheKey] = cached;
    } else {
      console.log('Optimisation du portrait de l’artiste...');
      const buf = await downloadBuffer(drive, site.portraitDriveFileId);
      await sharp(buf)
        .rotate()
        .resize({ width: PORTRAIT_MAX_WIDTH, withoutEnlargement: true })
        .webp({ quality: PORTRAIT_QUALITY, effort: 4 })
        .toFile(portraitOut);
      nextCache[cacheKey] = { driveFileId: site.portraitDriveFileId };
    }
    portraitPath = `assets/images/webp/${portraitFilename}`;
  }

  // 2. Œuvres publiées, triées par order
  const publishedArtworks = artworks
    .filter((a) => a && a.published !== false && a.id)
    .sort((a, b) => (a.order ?? 999999) - (b.order ?? 999999));

  let downloaded = 0;
  let reused = 0;
  const publicArtworks = new Array(publishedArtworks.length);

  await runWithConcurrency(publishedArtworks, CONCURRENCY, async (art, idx) => {
    const images = Array.isArray(art.images) && art.images.length
      ? art.images
      : art.driveFileId
        ? [{ role: 'main', driveFileId: art.driveFileId, filename: art.imageFilename || '' }]
        : [];

    const mainImg = images.find((img) => img.role === 'main') || images[0];
    const detailImgs = images.filter((img) => img !== mainImg && img.driveFileId);

    let imageMeta = null;
    if (mainImg && mainImg.driveFileId) {
      const fullFilename = `${art.id}.webp`;
      const thumbFilename = `${art.id}_thumb.webp`;
      validFiles.add(fullFilename);
      validFiles.add(thumbFilename);

      const fullExists = fs.existsSync(path.join(WEBP_DIR, fullFilename));
      const thumbExists = fs.existsSync(path.join(WEBP_DIR, thumbFilename));
      const cached = prevCache[art.id];
      const isFresh =
        !REBUILD_ALL &&
        cached &&
        cached.driveFileId === mainImg.driveFileId &&
        fullExists &&
        thumbExists;

      if (isFresh) {
        imageMeta = cached.meta;
        nextCache[art.id] = cached;
        reused += 1;
      } else {
        const buf = await downloadBuffer(drive, mainImg.driveFileId);
        imageMeta = await processArtworkImage(buf, art.id);
        nextCache[art.id] = { driveFileId: mainImg.driveFileId, meta: imageMeta };
        downloaded += 1;
      }

      const done = downloaded + reused;
      if (done % 25 === 0 || done === publishedArtworks.length) {
        console.log(
          `  Images : ${done}/${publishedArtworks.length} (${downloaded} traitée(s), ${reused} en cache)`
        );
      }
    }

    const details = [];
    for (let dIdx = 0; dIdx < detailImgs.length; dIdx += 1) {
      const det = detailImgs[dIdx];
      const detBase = `${art.id}_detail_${dIdx + 1}`;
      const detFull = `${detBase}.webp`;
      const detThumb = `${detBase}_thumb.webp`;
      validFiles.add(detFull);
      validFiles.add(detThumb);

      const cacheKey = `${art.id}::detail::${dIdx + 1}`;
      const cached = prevCache[cacheKey];
      const isFresh =
        !REBUILD_ALL &&
        cached &&
        cached.driveFileId === det.driveFileId &&
        fs.existsSync(path.join(WEBP_DIR, detFull)) &&
        fs.existsSync(path.join(WEBP_DIR, detThumb));

      let detMeta;
      if (isFresh) {
        detMeta = cached.meta;
        nextCache[cacheKey] = cached;
      } else {
        const buf = await downloadBuffer(drive, det.driveFileId);
        detMeta = await processArtworkImage(buf, detBase);
        nextCache[cacheKey] = { driveFileId: det.driveFileId, meta: detMeta };
      }

      details.push({
        full: `assets/images/webp/${detFull}`,
        thumb: `assets/images/webp/${detThumb}`,
        caption: det.caption || '',
        ...detMeta
      });
    }

    publicArtworks[idx] = {
      id: art.id,
      reference: art.reference || '',
      title: art.title || '',
      series: art.series || '',
      technique: art.technique || '',
      support: art.support || '',
      year: art.year ?? null,
      widthCm: art.widthCm ?? null,
      heightCm: art.heightCm ?? null,
      price: typeof art.price === 'number' ? art.price : null,
      status: art.status || (art.sold ? 'sold' : 'available'),
      featured: Boolean(art.featured),
      description: art.description || '',
      tags: Array.isArray(art.tags) ? art.tags : [],
      image: imageMeta
        ? {
            full: `assets/images/webp/${art.id}.webp`,
            thumb: `assets/images/webp/${art.id}_thumb.webp`,
            ...imageMeta
          }
        : null,
      details
    };
  });

  // 3. Nettoyage des fichiers WebP orphelins
  let removed = 0;
  for (const file of fs.readdirSync(WEBP_DIR)) {
    if (!validFiles.has(file) && file.endsWith('.webp')) {
      fs.unlinkSync(path.join(WEBP_DIR, file));
      removed += 1;
    }
  }
  if (removed > 0) console.log(`Nettoyage : ${removed} fichier(s) WebP orphelin(s) supprimé(s).`);

  // 4. Écriture du data.json public (aucune donnée privée)
  const publicData = {
    generatedAt: new Date().toISOString(),
    site: {
      artistName: site.artistName || 'Cuervo',
      email: site.email || 'bea@cuervo.fr',
      showPrices: Boolean(site.showPrices),
      heroArtworkId: site.heroArtworkId || null,
      bio: Array.isArray(site.bio) ? site.bio : [],
      portrait: portraitPath,
      series: Array.isArray(site.series) ? site.series : []
    },
    artworks: publicArtworks.filter((a) => a.image !== null)
  };

  fs.writeFileSync(DATA_JSON, `${JSON.stringify(publicData, null, 2)}\n`, 'utf8');
  fs.writeFileSync(MANIFEST_CACHE_FILE, `${JSON.stringify(nextCache, null, 2)}\n`, 'utf8');
  fs.writeFileSync(LAST_PUBLISHED_FILE, `${remoteStamp || new Date().toISOString()}\n`, 'utf8');

  console.log(`\nSynchronisation terminée : ${publicData.artworks.length} œuvres publiées dans data.json.`);
}

main().catch((err) => {
  console.error('\nERREUR sync-drive :', err);
  process.exit(1);
});
