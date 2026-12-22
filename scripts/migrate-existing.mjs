#!/usr/bin/env node
/**
 * Script de migration unique : extrait les œuvres existantes de tableaux/tableaux.js
 * et les photos de tableaux/hd/ vers Google Drive (Atelier_Cuervo_Site/), puis génère
 * catalogue.json avec les vrais driveFileId et un publish_request.txt initial.
 *
 * Usage :
 *   node scripts/migrate-existing.mjs --dry-run
 *   DRIVE_FOLDER_ID="..." GOOGLE_CLIENT_ID="..." node scripts/migrate-existing.mjs --oauth
 *   DRIVE_FOLDER_ID="..." GOOGLE_SERVICE_ACCOUNT_PATH="./service-account.json" node scripts/migrate-existing.mjs
 *
 * Options :
 *   --dry-run     Valide toutes les données et écrit scripts/.tmp-catalogue-preview.json sans appeler Google Drive.
 *   --oauth       Authentification OAuth locale via http://localhost:8080 (recommandé pour Gmail personnel).
 *   --overwrite   Autorise le remplacement d'un catalogue.json déjà présent sur Drive.
 *   --concurrency Nombre d'uploads simultanés (défaut : 4).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const TABLEAUX_JS = path.join(ROOT, 'tableaux', 'tableaux.js');
const CUERVO_JS = path.join(ROOT, 'cuervo.js');
const HD_DIR = path.join(ROOT, 'tableaux', 'hd');
const PORTRAIT_FILE = path.join(ROOT, 'cuervo.jpg');
const DRY_RUN_OUTPUT = path.join(__dirname, '.tmp-catalogue-preview.json');

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const JSON_MIME = 'application/json';
const TEXT_MIME = 'text/plain';

// Corrections techniques connues (doublon d'ID dans l'ancien tableaux.js).
// Les fautes ou choix orthographiques dans les titres sont volontairement préservés.
const REFERENCE_FIXES = [
  {
    wrongTabId: 'TMIX-P-2003-01-20',
    matchName: 'Cracheur de feu',
    correctedRef: 'TMIX-P-2003-03-20',
    reason: 'Doublon avec "Clair de lune" ; image TMIX-P-2003-03-20.jpg orpheline dans tableaux/hd/'
  }
];

function parseArgs(argv) {
  const args = { dryRun: false, oauth: false, overwrite: false, concurrency: 4 };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--dry-run') args.dryRun = true;
    else if (token === '--oauth') args.oauth = true;
    else if (token === '--overwrite') args.overwrite = true;
    else if (token === '--concurrency' && argv[i + 1]) {
      const n = Number.parseInt(argv[i + 1], 10);
      if (Number.isInteger(n) && n >= 1 && n <= 10) args.concurrency = n;
      i += 1;
    }
  }
  return args;
}

/**
 * Génère un UUID v4 déterministe à partir d'une référence legacy.
 * Permet des runs reproductibles tout en respectant le format UUID v4 standard.
 */
function deterministicUuidV4(seed) {
  const hash = crypto.createHash('sha256').update(`cuervo.fr:${seed}`).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant RFC 4122
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function loadLegacyData() {
  const tableauxCode = fs.readFileSync(TABLEAUX_JS, 'utf8');
  const tableauxCtx = vm.createContext({});
  vm.runInContext(`${tableauxCode}\nthis.__result = tableaux;`, tableauxCtx, { filename: TABLEAUX_JS });
  if (!Array.isArray(tableauxCtx.__result)) {
    throw new Error('Impossible de lire le tableau `tableaux` dans tableaux/tableaux.js');
  }

  const cuervoCode = fs.readFileSync(CUERVO_JS, 'utf8');
  const cuervoCtx = vm.createContext({});
  vm.runInContext(`${cuervoCode}\nthis.__result = Cuervo;`, cuervoCtx, { filename: CUERVO_JS });
  const bioObj = cuervoCtx.__result || {};
  const bio = ['bio1', 'bio2', 'bio3', 'bio4']
    .map((k) => (typeof bioObj[k] === 'string' ? bioObj[k].trim() : ''))
    .filter(Boolean);

  return { rawArtworks: tableauxCtx.__result, bio };
}

function parseReference(ref) {
  const parts = ref.split('-');
  const prefix = parts[0];
  const code = parts[1];
  const year = Number.parseInt(parts[2], 10);

  if (prefix === 'TMIX') {
    const monthNum = Number.parseInt(parts[3], 10);
    return {
      series: 'techniques-mixtes',
      technique: 'Techniques mixtes',
      support: code === 'C' ? 'Châssis' : code === 'P' ? 'Papier' : 'Autre',
      year: Number.isInteger(year) ? year : null,
      month: Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12 ? monthNum : null
    };
  }

  if (prefix === 'MOT') {
    return {
      series: 'motos',
      technique: code === 'H' ? 'Huile' : code === 'P' ? 'Pastel' : 'Autre',
      support: code === 'H' ? 'Toile' : code === 'P' ? 'Papier' : 'Autre',
      year: Number.isInteger(year) ? year : null,
      // Le 4e segment de MOT-* est un index séquentiel (01..12), pas un mois
      month: null
    };
  }

  return {
    series: 'autres',
    technique: '',
    support: '',
    year: Number.isInteger(year) ? year : null,
    month: null
  };
}

function parseFormat(formatStr) {
  const m = String(formatStr || '').trim().match(/^(\d+)\s*[xX×]\s*(\d+)$/);
  if (!m) return { widthCm: null, heightCm: null };
  return {
    widthCm: Number.parseInt(m[1], 10),
    heightCm: Number.parseInt(m[2], 10)
  };
}

function parsePrice(priceStr) {
  if (typeof priceStr === 'number' && Number.isFinite(priceStr)) return priceStr;
  const cleaned = String(priceStr || '').replace(/[^\d.,]/g, '').replace(',', '.');
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : null;
}

function buildCatalogue(rawArtworks, bio) {
  const nowIso = new Date().toISOString();
  const appliedFixes = [];
  const seenRefs = new Set();
  const duplicates = [];
  const missingFiles = [];
  const hdFiles = new Set(fs.readdirSync(HD_DIR).filter((f) => !f.startsWith('.')));

  const pricingMap = new Map();
  const artworks = rawArtworks.map((item, idx) => {
    let reference = String(item.tabID || '').trim();
    const title = String(item.name || '').trim();

    const fix = REFERENCE_FIXES.find((f) => f.wrongTabId === reference && f.matchName === title);
    if (fix) {
      appliedFixes.push({ title, from: reference, to: fix.correctedRef, reason: fix.reason });
      reference = fix.correctedRef;
    }

    if (seenRefs.has(reference)) duplicates.push({ reference, title });
    seenRefs.add(reference);

    const filename = `${reference}.jpg`;
    if (!hdFiles.has(filename)) missingFiles.push(filename);

    const parsedRef = parseReference(reference);
    const { widthCm, heightCm } = parseFormat(item.format);
    const price = parsePrice(item.price);

    // Le tableau source est trié du plus récent au plus ancien :
    // le premier prix rencontré pour un tuple (série, support, format) est le tarif le plus récent.
    if (price !== null && widthCm !== null && heightCm !== null) {
      const ruleKey = `${parsedRef.series}|${parsedRef.support}|${widthCm}x${heightCm}`;
      const existing = pricingMap.get(ruleKey);
      if (!existing) {
        pricingMap.set(ruleKey, {
          series: parsedRef.series,
          support: parsedRef.support,
          widthCm,
          heightCm,
          price,
          count: 1
        });
      } else {
        existing.count += 1;
      }
    }

    const createdAt = parsedRef.year
      ? `${parsedRef.year}-${String(parsedRef.month || 1).padStart(2, '0')}-01T00:00:00.000Z`
      : nowIso;

    return {
      id: deterministicUuidV4(reference),
      reference,
      order: idx + 1,
      published: true,
      featured: false,
      title,
      series: parsedRef.series,
      technique: parsedRef.technique,
      support: parsedRef.support,
      year: parsedRef.year,
      month: parsedRef.month,
      widthCm,
      heightCm,
      price,
      status: item.available === false ? 'sold' : 'available',
      description: '',
      tags: [],
      privateNote: '',
      images: [
        {
          role: 'main',
          driveFileId: null,
          filename
        }
      ],
      createdAt,
      updatedAt: nowIso
    };
  });

  const orphanFiles = [...hdFiles].filter((f) => {
    const base = path.basename(f, path.extname(f));
    return !seenRefs.has(base);
  });

  if (duplicates.length || missingFiles.length || orphanFiles.length) {
    throw new Error(
      [
        'Validation échouée :',
        duplicates.length ? `  - Doublons : ${JSON.stringify(duplicates)}` : '',
        missingFiles.length ? `  - Images manquantes : ${JSON.stringify(missingFiles)}` : '',
        orphanFiles.length ? `  - Images orphelines : ${JSON.stringify(orphanFiles)}` : ''
      ]
        .filter(Boolean)
        .join('\n')
    );
  }

  const pricingRules = [...pricingMap.values()]
    .filter(
      (r) =>
        r.series === 'techniques-mixtes' &&
        r.count >= 3 &&
        r.widthCm % 5 === 0 &&
        r.heightCm % 5 === 0
    )
    .map(({ count: _count, ...rule }) => rule)
    .sort(
      (a, b) =>
        a.series.localeCompare(b.series) ||
        a.support.localeCompare(b.support) ||
        a.widthCm - b.widthCm ||
        a.heightCm - b.heightCm
    );

  const catalogue = {
    schemaVersion: 1,
    site: {
      artistName: 'Cuervo',
      email: 'bea@cuervo.fr',
      showPrices: false,
      bio,
      portraitDriveFileId: null,
      series: [
        {
          id: 'techniques-mixtes',
          label: 'Techniques mixtes',
          period: 'Depuis 2003',
          description:
            "Collages, acrylique, pastel à l'huile, encres, feutres : une recherche ludique, libre et colorée."
        },
        {
          id: 'motos',
          label: 'Motos',
          period: '1995 – 2000',
          description:
            'Entre hyperréalisme et abstraction, un thème unique : les moteurs de moto.'
        }
      ],
      pricingRules
    },
    artworks
  };

  return { catalogue, appliedFixes };
}

function loadServiceAccountCredentials() {
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  }
  const keyPath = process.env.GOOGLE_SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (keyPath && fs.existsSync(keyPath)) {
    return JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  }
  throw new Error(
    'Identifiants Google manquants. Fournis GOOGLE_SERVICE_ACCOUNT_JSON ou GOOGLE_SERVICE_ACCOUNT_PATH.'
  );
}

/**
 * Lance un serveur local temporaire sur http://localhost:8080 pour récupérer un jeton
 * OAuth via Google Identity Services (aucun client_secret requis).
 */
function acquireOAuthAccessToken(clientId, expectedEmail) {
  const port = Number.parseInt(process.env.OAUTH_PORT || '8080', 10);
  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Migration Atelier Cuervo</title>
  <script src="https://accounts.google.com/gsi/client" async defer></script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #faf9f6; color: #1d1d1b; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 24px; }
    main { max-width: 480px; width: 100%; background: #fff; border: 1px solid #e5e2dc; border-radius: 16px; padding: 32px; box-shadow: 0 8px 30px rgba(0,0,0,0.05); text-align: center; }
    h1 { font-size: 22px; margin: 0 0 12px; }
    p { line-height: 1.5; color: #555; margin: 0 0 24px; }
    button { background: #1d1d1b; color: #fff; border: 0; border-radius: 999px; padding: 14px 28px; font-size: 16px; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: wait; }
    #status { margin-top: 20px; font-size: 14px; color: #333; white-space: pre-wrap; }
    .ok { color: #1f6f43; font-weight: 600; }
    .err { color: #b42318; font-weight: 600; }
  </style>
</head>
<body>
  <main>
    <h1>Migration vers Google Drive</h1>
    <p>Connecte-toi avec <strong>${expectedEmail}</strong> pour autoriser l’envoi des 196 photos et du fichier <code>catalogue.json</code> dans le dossier <strong>ATELIER CUERVO</strong>.</p>
    <button id="btn">Se connecter avec Google</button>
    <div id="status"></div>
  </main>
  <script>
    const btn = document.getElementById('btn');
    const statusEl = document.getElementById('status');
    btn.addEventListener('click', () => {
      if (!window.google || !google.accounts || !google.accounts.oauth2) {
        statusEl.className = 'err';
        statusEl.textContent = 'Google Identity Services non chargé. Réessaie dans 1 seconde.';
        return;
      }
      btn.disabled = true;
      statusEl.className = '';
      statusEl.textContent = 'Ouverture de la fenêtre Google...';
      const client = google.accounts.oauth2.initTokenClient({
        client_id: ${JSON.stringify(clientId)},
        scope: 'https://www.googleapis.com/auth/drive email',
        hint: ${JSON.stringify(expectedEmail)},
        callback: async (resp) => {
          if (resp.error || !resp.access_token) {
            btn.disabled = false;
            statusEl.className = 'err';
            statusEl.textContent = 'Erreur OAuth : ' + (resp.error || 'jeton absent');
            return;
          }
          try {
            const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: 'Bearer ' + resp.access_token }
            });
            const info = await infoRes.json();
            if (info.email && info.email.toLowerCase() !== ${JSON.stringify(expectedEmail.toLowerCase())}) {
              btn.disabled = false;
              statusEl.className = 'err';
              statusEl.textContent = 'Mauvais compte (' + info.email + '). Choisis ' + ${JSON.stringify(expectedEmail)} + '.';
              return;
            }
            const post = await fetch('/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ access_token: resp.access_token, email: info.email || '' })
            });
            if (!post.ok) throw new Error('Transmission locale échouée');
            statusEl.className = 'ok';
            statusEl.textContent = 'Connecté en tant que ' + (info.email || 'Google') + '.\\nMigration en cours dans le terminal — tu peux fermer cet onglet.';
          } catch (err) {
            btn.disabled = false;
            statusEl.className = 'err';
            statusEl.textContent = err.message;
          }
        }
      });
      client.requestAccessToken({ prompt: 'select_account' });
    });
  </script>
</body>
</html>`;

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (req.method === 'POST' && req.url === '/token') {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (!parsed.access_token) throw new Error('access_token manquant');
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
            server.close(() => resolve(parsed));
          } catch (err) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
          }
        });
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });

    server.on('error', reject);
    server.listen(port, 'localhost', () => {
      console.log(`\nOuvre http://localhost:${port} dans ton navigateur et connecte-toi avec ${expectedEmail}`);
      console.log('En attente de la connexion Google...');
    });
  });
}

async function listFolderChildren(drive, folderId) {
  const files = [];
  let pageToken;
  do {
    const res = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id, name, mimeType, size)',
      pageSize: 1000,
      pageToken
    });
    files.push(...(res.data.files || []));
    pageToken = res.data.nextPageToken || undefined;
  } while (pageToken);
  return files;
}

async function ensureSubfolder(drive, parentId, name) {
  const res = await drive.files.list({
    q: `'${parentId}' in parents and name = '${name.replace(/'/g, "\\'")}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
    fields: 'files(id, name)',
    pageSize: 10
  });
  if (res.data.files?.length) return res.data.files[0].id;
  const created = await drive.files.create({
    requestBody: { name, mimeType: FOLDER_MIME, parents: [parentId] },
    fields: 'id'
  });
  return created.data.id;
}

async function upsertFile(drive, parentId, name, mimeType, body, existingByName) {
  const existing = existingByName.get(name);
  if (existing) {
    const updated = await drive.files.update({
      fileId: existing.id,
      media: { mimeType, body },
      fields: 'id, name'
    });
    return { id: updated.data.id, reused: true };
  }
  const created = await drive.files.create({
    requestBody: { name, parents: [parentId] },
    media: { mimeType, body },
    fields: 'id, name'
  });
  return { id: created.data.id, reused: false };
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
  const args = parseArgs(process.argv.slice(2));
  console.log('Lecture des données existantes...');
  const { rawArtworks, bio } = loadLegacyData();
  const { catalogue, appliedFixes } = buildCatalogue(rawArtworks, bio);

  const stats = catalogue.artworks.reduce(
    (acc, a) => {
      acc.bySeries[a.series] = (acc.bySeries[a.series] || 0) + 1;
      acc.byStatus[a.status] = (acc.byStatus[a.status] || 0) + 1;
      return acc;
    },
    { bySeries: {}, byStatus: {} }
  );

  console.log(`Œuvres validées : ${catalogue.artworks.length}`);
  console.log('  Par série  :', stats.bySeries);
  console.log('  Par statut :', stats.byStatus);
  console.log(`  Règles tarifaires générées : ${catalogue.site.pricingRules.length}`);
  if (appliedFixes.length) {
    console.log('  Corrections appliquées :');
    for (const f of appliedFixes) {
      console.log(`    - "${f.title}" : ${f.from} -> ${f.to} (${f.reason})`);
    }
  }

  if (args.dryRun) {
    fs.writeFileSync(DRY_RUN_OUTPUT, `${JSON.stringify(catalogue, null, 2)}\n`, 'utf8');
    console.log(`\nMode --dry-run : aperçu écrit dans ${path.relative(ROOT, DRY_RUN_OUTPUT)}`);
    console.log('Aucune donnée envoyée sur Google Drive.');
    return;
  }

  const driveFolderId = process.env.DRIVE_FOLDER_ID;
  if (!driveFolderId) {
    throw new Error('Variable d’environnement DRIVE_FOLDER_ID manquante.');
  }

  const { google } = await import('googleapis');
  let auth;
  if (args.oauth) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      throw new Error('Variable d’environnement GOOGLE_CLIENT_ID manquante pour --oauth.');
    }
    const allowedEmail = process.env.ALLOWED_EMAIL;
    if (!allowedEmail) {
      throw new Error('Variable d’environnement ALLOWED_EMAIL manquante pour --oauth.');
    }
    const tokenData = await acquireOAuthAccessToken(clientId, allowedEmail);
    const oauth2Client = new google.auth.OAuth2();
    oauth2Client.setCredentials({ access_token: tokenData.access_token });
    auth = oauth2Client;
    console.log(`Authentifié via OAuth (${tokenData.email || allowedEmail}).`);
  } else {
    const credentials = loadServiceAccountCredentials();
    auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/drive']
    });
  }
  const drive = google.drive({ version: 'v3', auth });

  console.log(`\nConnexion au dossier Drive ${driveFolderId}...`);
  const rootFiles = await listFolderChildren(drive, driveFolderId);
  const rootByName = new Map(rootFiles.map((f) => [f.name, f]));

  if (rootByName.has('catalogue.json') && !args.overwrite) {
    throw new Error(
      'Un fichier catalogue.json existe déjà dans le dossier Drive. Relance avec --overwrite si tu veux le remplacer.'
    );
  }

  const photosFolderId = await ensureSubfolder(drive, driveFolderId, 'photos');
  const existingPhotos = await listFolderChildren(drive, photosFolderId);
  const photosByName = new Map(existingPhotos.map((f) => [f.name, f]));
  console.log(`Sous-dossier photos/ prêt (${existingPhotos.length} fichier(s) déjà présent(s)).`);

  let uploaded = 0;
  let reused = 0;
  const total = catalogue.artworks.length;

  await runWithConcurrency(catalogue.artworks, args.concurrency, async (artwork) => {
    const mainImg = artwork.images[0];
    const existing = photosByName.get(mainImg.filename);
    if (existing) {
      mainImg.driveFileId = existing.id;
      reused += 1;
    } else {
      const filePath = path.join(HD_DIR, mainImg.filename);
      const created = await drive.files.create({
        requestBody: { name: mainImg.filename, parents: [photosFolderId] },
        media: { mimeType: 'image/jpeg', body: fs.createReadStream(filePath) },
        fields: 'id'
      });
      mainImg.driveFileId = created.data.id;
      uploaded += 1;
    }
    const done = uploaded + reused;
    if (done % 20 === 0 || done === total) {
      console.log(`  Progression photos : ${done}/${total} (${uploaded} envoyée(s), ${reused} déjà présente(s))`);
    }
  });

  if (fs.existsSync(PORTRAIT_FILE)) {
    const portraitRes = await upsertFile(
      drive,
      driveFolderId,
      'portrait_cuervo.jpg',
      'image/jpeg',
      fs.createReadStream(PORTRAIT_FILE),
      rootByName
    );
    catalogue.site.portraitDriveFileId = portraitRes.id;
    console.log(`Portrait envoyé (${portraitRes.id}).`);
  }

  const { Readable } = await import('node:stream');
  const catalogueJson = `${JSON.stringify(catalogue, null, 2)}\n`;
  const catRes = await upsertFile(
    drive,
    driveFolderId,
    'catalogue.json',
    JSON_MIME,
    Readable.from([catalogueJson]),
    rootByName
  );
  console.log(`catalogue.json enregistré (${catRes.id}).`);

  const publishTimestamp = `${new Date().toISOString()}\n`;
  const pubRes = await upsertFile(
    drive,
    driveFolderId,
    'publish_request.txt',
    TEXT_MIME,
    Readable.from([publishTimestamp]),
    rootByName
  );
  console.log(`publish_request.txt initialisé (${pubRes.id}).`);
  console.log('\nMigration terminée avec succès !');
}

main().catch((err) => {
  console.error('\nERREUR :', err.message);
  process.exit(1);
});
