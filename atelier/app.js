/**
 * Atelier Cuervo — PWA d'administration iPad-first
 * Source de vérité unique : Google Drive (ATELIER CUERVO).
 * Inclut un mode Démo local (../data.json -> localStorage) pour tester sans connexion Google.
 */

import { CONFIG } from './config.js';

const DEMO_STORAGE_KEY = 'atelier_cuervo_demo_v3';
const DIRTY_STORAGE_KEY = 'atelier_cuervo_dirty_v1';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

const STATUS_LABELS = {
  available: 'Disponible',
  sold: 'Vendu',
  reserved: 'Réservé',
  private: 'Privé'
};

const state = {
  mode: null, // 'drive' | 'demo'
  accessToken: null,
  tokenClient: null,
  userEmail: '',
  files: {
    photosFolderId: null,
    catalogueFileId: null,
    publishFileId: null
  },
  catalogue: null,
  lastPublishedAt: '',
  dirty: false,
  filter: 'all',
  search: '',
  editingId: null,
  refAutoMode: false,
  pendingImageBlob: null,
  pendingImagePreviewUrl: null,
  thumbUrlCache: new Map(), // driveFileId -> objectUrl
  thumbQueue: new Set(),
  thumbLoading: 0
};

const els = {
  authScreen: document.getElementById('auth-screen'),
  loginBtn: document.getElementById('login-btn'),
  demoBtn: document.getElementById('demo-btn'),
  authError: document.getElementById('auth-error'),
  appShell: document.getElementById('app-shell'),
  demoBanner: document.getElementById('demo-banner'),
  demoResetBtn: document.getElementById('demo-reset-btn'),
  syncPill: document.getElementById('sync-pill'),
  publishBtn: document.getElementById('publish-btn'),
  logoutBtn: document.getElementById('logout-btn'),
  tabBtns: document.querySelectorAll('.tab-btn'),
  tabArtworksCount: document.getElementById('tab-artworks-count'),
  panelArtworks: document.getElementById('panel-artworks'),
  panelSite: document.getElementById('panel-site'),
  addArtworkBtn: document.getElementById('add-artwork-btn'),
  adminSearch: document.getElementById('admin-search'),
  adminFilterRow: document.getElementById('admin-filter-row'),
  listHint: document.getElementById('list-hint'),
  artworkList: document.getElementById('artwork-list'),
  listEmpty: document.getElementById('list-empty'),
  // Site tab
  siteForm: document.getElementById('site-form'),
  siteShowPrices: document.getElementById('site-show-prices'),
  siteHeroImg: document.getElementById('site-hero-img'),
  siteHeroTitle: document.getElementById('site-hero-title'),
  siteHeroMode: document.getElementById('site-hero-mode'),
  siteHeroChooseBtn: document.getElementById('site-hero-choose-btn'),
  siteHeroAutoBtn: document.getElementById('site-hero-auto-btn'),
  heroPickerBackdrop: document.getElementById('hero-picker-backdrop'),
  heroPickerCloseBtn: document.getElementById('hero-picker-close-btn'),
  heroPickerSearch: document.getElementById('hero-picker-search'),
  heroPickerGrid: document.getElementById('hero-picker-grid'),
  siteArtistName: document.getElementById('site-artist-name'),
  siteEmail: document.getElementById('site-email'),
  bioEditor: document.getElementById('bio-editor'),
  addBioBtn: document.getElementById('add-bio-btn'),
  seriesEditor: document.getElementById('series-editor'),
  addSeriesBtn: document.getElementById('add-series-btn'),
  techniquesEditor: document.getElementById('techniques-editor'),
  addTechniqueBtn: document.getElementById('add-technique-btn'),
  supportsEditor: document.getElementById('supports-editor'),
  addSupportBtn: document.getElementById('add-support-btn'),
  rulesEditor: document.getElementById('rules-editor'),
  addRuleBtn: document.getElementById('add-rule-btn'),
  // Editor modal
  editorBackdrop: document.getElementById('editor-backdrop'),
  editorTitle: document.getElementById('editor-title'),
  editorCloseBtn: document.getElementById('editor-close-btn'),
  editorForm: document.getElementById('editor-form'),
  editorPhotoImg: document.getElementById('editor-photo-img'),
  editorPhotoPlaceholder: document.getElementById('editor-photo-placeholder'),
  editorFileInput: document.getElementById('editor-file-input'),
  editorCameraInput: document.getElementById('editor-camera-input'),
  editorCropBtn: document.getElementById('editor-crop-btn'),
  editorPhotoInfo: document.getElementById('editor-photo-info'),
  // Cropper
  cropBackdrop: document.getElementById('crop-backdrop'),
  cropStage: document.getElementById('crop-stage'),
  cropCanvasWrap: document.getElementById('crop-canvas-wrap'),
  cropImg: document.getElementById('crop-img'),
  cropBox: document.getElementById('crop-box'),
  cropDims: document.getElementById('crop-dims'),
  cropRotateBtn: document.getElementById('crop-rotate-btn'),
  cropResetBtn: document.getElementById('crop-reset-btn'),
  cropCancelBtn: document.getElementById('crop-cancel-btn'),
  cropApplyBtn: document.getElementById('crop-apply-btn'),
  edTitle: document.getElementById('ed-title'),
  edSeries: document.getElementById('ed-series'),
  edReference: document.getElementById('ed-reference'),
  edRefModeBtn: document.getElementById('ed-ref-mode-btn'),
  edRefHint: document.getElementById('ed-ref-hint'),
  edTechnique: document.getElementById('ed-technique'),
  edSupport: document.getElementById('ed-support'),
  edWidth: document.getElementById('ed-width'),
  edHeight: document.getElementById('ed-height'),
  edYear: document.getElementById('ed-year'),
  edPrice: document.getElementById('ed-price'),
  edPriceSuggest: document.getElementById('ed-price-suggest'),
  edStatus: document.getElementById('ed-status'),
  edPublished: document.getElementById('ed-published'),
  edHeroActive: document.getElementById('ed-hero-active'),
  edHeroSetBtn: document.getElementById('ed-hero-set-btn'),
  edDescription: document.getElementById('ed-description'),
  edTags: document.getElementById('ed-tags'),
  edPrivateNote: document.getElementById('ed-private-note'),
  edDeleteBtn: document.getElementById('ed-delete-btn'),
  edCancelBtn: document.getElementById('ed-cancel-btn'),
  busyOverlay: document.getElementById('busy-overlay'),
  busyMessage: document.getElementById('busy-message'),
  toast: document.getElementById('toast')
};

/* ==========================================================================
   Utilitaires
   ========================================================================== */

let toastTimer;
function showToast(msg, duration = 3000) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, duration);
}

function setBusy(message) {
  if (message) {
    els.busyMessage.textContent = message;
    els.busyOverlay.hidden = false;
  } else {
    els.busyOverlay.hidden = true;
  }
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (ch) => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[ch];
  });
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text.trim().toLowerCase());
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function uuidv4() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function updateSyncIndicator(status) {
  if (status === 'saving') {
    els.syncPill.dataset.state = 'saving';
    els.syncPill.textContent = 'Enregistrement…';
    return;
  }
  if (state.dirty) {
    els.syncPill.dataset.state = 'dirty';
    els.syncPill.textContent = 'Non publié';
    els.publishBtn.classList.add('needs-publish');
  } else {
    els.syncPill.dataset.state = 'saved';
    els.syncPill.textContent = state.mode === 'demo' ? 'Démo à jour' : 'Publié / à jour';
    els.publishBtn.classList.remove('needs-publish');
  }
}

function markDirty(flag) {
  state.dirty = flag;
  if (state.mode === 'drive') {
    localStorage.setItem(DIRTY_STORAGE_KEY, flag ? '1' : '0');
  }
  updateSyncIndicator();
}

function getMainImage(art) {
  if (Array.isArray(art.images) && art.images.length) {
    return art.images.find((i) => i.role === 'main') || art.images[0];
  }
  return null;
}

function defaultSeriesCode(series) {
  if (!series) return 'ART';
  if (series.id === 'techniques-mixtes') return 'TMIX';
  if (series.id === 'motos') return 'MOT';
  return normalizeText(series.label || series.id).replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 4) || 'ART';
}

function defaultSupportCode(support) {
  const s = normalizeText(support);
  if (s.includes('chassis')) return 'C';
  if (s.includes('papier')) return 'P';
  if (s.includes('toile')) return 'T';
  if (s.includes('bois')) return 'B';
  return normalizeText(support).replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 2) || 'X';
}

function suggestReference(seriesId, support, year) {
  const seriesObj = (state.catalogue?.site?.series || []).find((s) => s.id === seriesId);
  const prefix = (seriesObj?.code || defaultSeriesCode(seriesObj)).toUpperCase();
  const codes = state.catalogue?.site?.supportCodes || {};
  const code = (codes[support] || defaultSupportCode(support)).toUpperCase();
  const y = year || new Date().getFullYear();
  const m = String(new Date().getMonth() + 1).padStart(2, '0');
  const stem = `${prefix}-${code}-${y}-${m}-`;

  let maxNum = 0;
  for (const a of state.catalogue?.artworks || []) {
    const ref = String(a.reference || '');
    if (ref.startsWith(stem)) {
      const tail = Number.parseInt(ref.slice(stem.length), 10);
      if (Number.isInteger(tail) && tail > maxNum) maxNum = tail;
    }
  }
  return `${stem}${String(maxNum + 1).padStart(2, '0')}`;
}

function findSuggestedPrice(series, support, widthCm, heightCm) {
  const rules = state.catalogue?.site?.pricingRules || [];
  if (!widthCm || !heightCm) return null;
  const w = Math.min(widthCm, heightCm);
  const h = Math.max(widthCm, heightCm);
  const supNorm = normalizeText(support);
  const match = rules.find(
    (r) =>
      r.series === series &&
      normalizeText(r.support) === supNorm &&
      Math.min(r.widthCm, r.heightCm) === w &&
      Math.max(r.widthCm, r.heightCm) === h
  );
  return match ? match.price : null;
}

/* ==========================================================================
   Compression photo côté client (<canvas>, max 2000px, JPEG 0.9)
   ========================================================================== */

async function compressImage(file) {
  let bitmap;
  if (window.createImageBitmap) {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } else {
    const imgUrl = URL.createObjectURL(file);
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);
  }

  const maxDim = CONFIG.IMAGE_MAX_DIM;
  let { width, height } = bitmap;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  if (bitmap.close) bitmap.close();

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', CONFIG.IMAGE_JPEG_QUALITY)
  );
  return { blob, width, height };
}

/* ==========================================================================
   API Google Drive (OAuth côté client)
   ========================================================================== */

async function driveFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${state.accessToken}`,
      ...(options.headers || {})
    }
  });

  if (res.status === 401) {
    throw new Error('SESSION_EXPIRED');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Erreur Google Drive (${res.status}) : ${txt.slice(0, 180)}`);
  }
  return res;
}

async function listDriveRoot() {
  const q = encodeURIComponent(`'${CONFIG.DRIVE_FOLDER_ID}' in parents and trashed = false`);
  const res = await driveFetch(`${DRIVE_API}/files?q=${q}&fields=files(id,name,mimeType)&pageSize=100`);
  const data = await res.json();
  return data.files || [];
}

async function createDriveFolder(name, parentId) {
  const res = await driveFetch(`${DRIVE_API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] })
  });
  const data = await res.json();
  return data.id;
}

async function createDriveTextFile(name, parentId, mimeType, content) {
  const boundary = '-------atelier_cuervo_' + Date.now();
  const metadata = JSON.stringify({ name, parents: [parentId], mimeType });
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: ${mimeType}; charset=UTF-8\r\n\r\n${content}\r\n` +
    `--${boundary}--`;
  const res = await driveFetch(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
  const data = await res.json();
  return data.id;
}

async function updateDriveTextFile(fileId, mimeType, content) {
  await driveFetch(`${DRIVE_UPLOAD_API}/files/${fileId}?uploadType=media`, {
    method: 'PATCH',
    headers: { 'Content-Type': `${mimeType}; charset=UTF-8` },
    body: content
  });
}

async function uploadDriveImage(filename, blob) {
  const boundary = '-------atelier_img_' + Date.now();
  const metadata = JSON.stringify({
    name: filename,
    parents: [state.files.photosFolderId],
    mimeType: 'image/jpeg'
  });
  const payload = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
    `--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`,
    blob,
    `\r\n--${boundary}--`
  ]);
  const res = await driveFetch(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: payload
  });
  return res.json();
}

async function deleteDriveFile(fileId) {
  if (!fileId) return;
  await driveFetch(`${DRIVE_API}/files/${fileId}`, { method: 'DELETE' });
}

async function renameDriveFile(fileId, newName) {
  if (!fileId || !newName) return;
  await driveFetch(`${DRIVE_API}/files/${fileId}?fields=id,name`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: newName })
  });
}

async function loadDriveWorkspace() {
  setBusy('Ouverture du dossier ATELIER CUERVO…');
  try {
    const rootFiles = await listDriveRoot();
    const byName = new Map(rootFiles.map((f) => [f.name, f]));

    // 1. Sous-dossier photos/
    const photos = byName.get('photos');
    state.files.photosFolderId = photos
      ? photos.id
      : await createDriveFolder('photos', CONFIG.DRIVE_FOLDER_ID);

    // 2. catalogue.json
    const catFile = byName.get('catalogue.json');
    if (catFile) {
      state.files.catalogueFileId = catFile.id;
      const res = await driveFetch(`${DRIVE_API}/files/${catFile.id}?alt=media`);
      state.catalogue = await res.json();
    } else {
      state.catalogue = {
        schemaVersion: 1,
        site: {
          artistName: 'Cuervo',
          email: 'bea@cuervo.fr',
          showPrices: false,
          bio: [],
          portraitDriveFileId: null,
          series: [
            { id: 'techniques-mixtes', label: 'Techniques mixtes', period: 'Depuis 2003', description: '' },
            { id: 'motos', label: 'Motos', period: '1995 – 2000', description: '' }
          ],
          pricingRules: []
        },
        artworks: []
      };
      state.files.catalogueFileId = await createDriveTextFile(
        'catalogue.json',
        CONFIG.DRIVE_FOLDER_ID,
        'application/json',
        JSON.stringify(state.catalogue, null, 2)
      );
    }

    // 3. publish_request.txt
    const pubFile = byName.get('publish_request.txt');
    if (pubFile) {
      state.files.publishFileId = pubFile.id;
      const res = await driveFetch(`${DRIVE_API}/files/${pubFile.id}?alt=media`);
      state.lastPublishedAt = (await res.text()).trim();
    } else {
      const now = new Date().toISOString();
      state.files.publishFileId = await createDriveTextFile(
        'publish_request.txt',
        CONFIG.DRIVE_FOLDER_ID,
        'text/plain',
        `${now}\n`
      );
      state.lastPublishedAt = now;
    }

    state.dirty = localStorage.getItem(DIRTY_STORAGE_KEY) === '1';
    enterApp();
  } finally {
    setBusy(null);
  }
}

/* ==========================================================================
   Persistance (Drive OU Démo locale)
   ========================================================================== */

async function saveCatalogue({ silent = false } = {}) {
  updateSyncIndicator('saving');
  if (state.mode === 'demo') {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state.catalogue));
    markDirty(true);
    if (!silent) showToast('Enregistré en mode démo');
    return;
  }

  try {
    await updateDriveTextFile(
      state.files.catalogueFileId,
      'application/json',
      `${JSON.stringify(state.catalogue, null, 2)}\n`
    );
    markDirty(true);
    if (!silent) showToast('Enregistré sur Google Drive');
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      showToast('Session expirée — reconnexion Google nécessaire');
      promptLogin();
      return;
    }
    throw err;
  }
}

async function publishSite() {
  const now = new Date().toISOString();
  setBusy('Envoi de la demande de publication…');
  try {
    if (state.mode === 'demo') {
      state.lastPublishedAt = now;
      markDirty(false);
      showToast('Mode démo : publication simulée (aucun push GitHub).', 4200);
      return;
    }
    await updateDriveTextFile(state.files.publishFileId, 'text/plain', `${now}\n`);
    state.lastPublishedAt = now;
    markDirty(false);
    showToast('Demande enregistrée ! Mise en ligne automatique sous ~20 à 30 minutes.', 5000);
  } catch (err) {
    showToast(err.message || 'Erreur lors de la publication');
  } finally {
    setBusy(null);
  }
}

/* ==========================================================================
   Authentification Google Identity Services & Mode Démo
   ========================================================================== */

function initGoogleClient() {
  if (!window.google?.accounts?.oauth2) {
    showAuthError('Le module Google ne s’est pas chargé. Vérifie ta connexion et réessaie.');
    return null;
  }
  return google.accounts.oauth2.initTokenClient({
    client_id: CONFIG.GOOGLE_CLIENT_ID,
    scope: CONFIG.SCOPES,
    callback: async (resp) => {
      if (resp.error || !resp.access_token) {
        showAuthError('Connexion annulée ou refusée.');
        return;
      }
      setBusy('Vérification du compte…');
      try {
        const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${resp.access_token}` }
        });
        const info = await infoRes.json();
        const emailHash = await sha256Hex(info.email || '');
        if (!CONFIG.ALLOWED_EMAIL_HASHES.includes(emailHash)) {
          showAuthError(
            `Ce compte (${info.email || 'inconnu'}) n’est pas autorisé à administrer cuervo.fr.`
          );
          setBusy(null);
          return;
        }
        state.mode = 'drive';
        state.accessToken = resp.access_token;
        state.userEmail = info.email || '';
        els.authError.hidden = true;
        await loadDriveWorkspace();
      } catch (err) {
        showAuthError(err.message || 'Impossible d’ouvrir Google Drive.');
        setBusy(null);
      }
    }
  });
}

function promptLogin() {
  els.authError.hidden = true;
  if (!state.tokenClient) state.tokenClient = initGoogleClient();
  if (state.tokenClient) state.tokenClient.requestAccessToken({ prompt: 'select_account' });
}

function showAuthError(msg) {
  els.authError.textContent = msg;
  els.authError.hidden = false;
}

async function startDemoMode({ reset = false } = {}) {
  setBusy('Chargement du catalogue démo…');
  try {
    if (reset) localStorage.removeItem(DEMO_STORAGE_KEY);
    const saved = localStorage.getItem(DEMO_STORAGE_KEY);
    if (saved) {
      state.catalogue = JSON.parse(saved);
    } else {
      const res = await fetch('../data.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('Impossible de charger ../data.json');
      const pub = await res.json();
      state.catalogue = {
        schemaVersion: 1,
        site: {
          artistName: pub.site.artistName || 'Cuervo',
          email: pub.site.email || 'bea@cuervo.fr',
          showPrices: Boolean(pub.site.showPrices),
          bio: pub.site.bio || [],
          portraitDriveFileId: null,
          series: pub.site.series || [],
          pricingRules: [
            { series: 'techniques-mixtes', support: 'Papier', widthCm: 10, heightCm: 10, price: 40 },
            { series: 'techniques-mixtes', support: 'Papier', widthCm: 15, heightCm: 15, price: 60 },
            { series: 'techniques-mixtes', support: 'Papier', widthCm: 20, heightCm: 20, price: 80 },
            { series: 'techniques-mixtes', support: 'Papier', widthCm: 30, heightCm: 30, price: 120 },
            { series: 'techniques-mixtes', support: 'Châssis', widthCm: 20, heightCm: 20, price: 120 },
            { series: 'techniques-mixtes', support: 'Châssis', widthCm: 30, heightCm: 30, price: 200 },
            { series: 'techniques-mixtes', support: 'Châssis', widthCm: 40, heightCm: 40, price: 300 },
            { series: 'techniques-mixtes', support: 'Châssis', widthCm: 50, heightCm: 50, price: 400 },
            { series: 'techniques-mixtes', support: 'Châssis', widthCm: 60, heightCm: 60, price: 450 },
            { series: 'techniques-mixtes', support: 'Châssis', widthCm: 50, heightCm: 100, price: 600 }
          ]
        },
        artworks: (pub.artworks || []).map((a, idx) => ({
          id: a.id,
          reference: a.reference,
          order: idx + 1,
          published: true,
          featured: Boolean(a.featured),
          title: a.title,
          series: a.series,
          technique: a.technique,
          support: a.support,
          year: a.year,
          month: null,
          widthCm: a.widthCm,
          heightCm: a.heightCm,
          price: a.price,
          status: a.status,
          description: a.description || '',
          tags: a.tags || [],
          privateNote: '',
          images: [{ role: 'main', driveFileId: null, filename: '', localThumb: `../${a.image.thumb}`, localFull: `../${a.image.full}` }],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }))
      };
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state.catalogue));
    }

    state.mode = 'demo';
    state.dirty = false;
    enterApp();
  } catch (err) {
    showAuthError(err.message);
  } finally {
    setBusy(null);
  }
}

function slugify(str) {
  return normalizeText(str)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `serie-${Date.now()}`;
}

/**
 * Garantit la présence des listes normalisées techniques[] et supports[]
 * même sur un ancien catalogue.json (les déduit automatiquement des œuvres existantes).
 */
function ensureTaxonomies() {
  const site = state.catalogue.site;
  if (!Array.isArray(site.series)) site.series = [];
  if (!Array.isArray(site.pricingRules)) site.pricingRules = [];
  if (!Array.isArray(site.bio)) site.bio = [];

  if (!Array.isArray(site.techniques) || !site.techniques.length) {
    const found = [...new Set((state.catalogue.artworks || []).map((a) => (a.technique || '').trim()).filter(Boolean))];
    site.techniques = found.length ? found : ['Techniques mixtes', 'Huile', 'Pastel', 'Acrylique'];
  }
  if (!Array.isArray(site.supports) || !site.supports.length) {
    const found = [...new Set((state.catalogue.artworks || []).map((a) => (a.support || '').trim()).filter(Boolean))];
    site.supports = found.length ? found : ['Châssis', 'Papier', 'Toile'];
  }
  if (!site.supportCodes || typeof site.supportCodes !== 'object') {
    site.supportCodes = {};
  }
  for (const sup of site.supports) {
    if (!site.supportCodes[sup]) site.supportCodes[sup] = defaultSupportCode(sup);
  }
  for (const s of site.series) {
    if (!s.code) s.code = defaultSeriesCode(s);
  }
}

function enterApp() {
  ensureTaxonomies();
  els.authScreen.hidden = true;
  els.appShell.hidden = false;
  els.demoBanner.hidden = state.mode !== 'demo';
  updateSyncIndicator();
  renderFilterRow();
  renderArtworksList();
  renderSiteForm();
}

function logout() {
  state.mode = null;
  state.accessToken = null;
  state.catalogue = null;
  for (const url of state.thumbUrlCache.values()) URL.revokeObjectURL(url);
  state.thumbUrlCache.clear();
  els.appShell.hidden = true;
  els.authScreen.hidden = false;
}

/* ==========================================================================
   Chargement authentifié des vignettes Google Drive
   ========================================================================== */

function getArtworkThumbSrc(art) {
  const main = getMainImage(art);
  if (!main) return '';
  if (main.localThumb) return main.localThumb;
  if (main.previewUrl) return main.previewUrl;
  if (main.driveFileId && state.thumbUrlCache.has(main.driveFileId)) {
    return state.thumbUrlCache.get(main.driveFileId);
  }
  return '';
}

function queueDriveThumb(driveFileId, imgEl) {
  if (!driveFileId || state.mode !== 'drive') return;
  if (state.thumbUrlCache.has(driveFileId)) {
    imgEl.src = state.thumbUrlCache.get(driveFileId);
    return;
  }
  imgEl.dataset.driveId = driveFileId;
  state.thumbQueue.add(driveFileId);
  pumpThumbQueue();
}

async function pumpThumbQueue() {
  if (state.thumbLoading >= 4 || !state.thumbQueue.size) return;
  const [driveFileId] = state.thumbQueue;
  state.thumbQueue.delete(driveFileId);
  state.thumbLoading += 1;

  try {
    const res = await driveFetch(`${DRIVE_API}/files/${driveFileId}?alt=media`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    state.thumbUrlCache.set(driveFileId, url);
    document.querySelectorAll(`img[data-drive-id="${driveFileId}"]`).forEach((el) => {
      el.src = url;
    });
  } catch {
    // Silencieux pour éviter le spam sur une vignette temporairement indisponible
  } finally {
    state.thumbLoading -= 1;
    pumpThumbQueue();
  }
}

/* ==========================================================================
   Rendu : Filtres dynamiques, Liste des œuvres & Onglet Site
   ========================================================================== */

function renderFilterRow() {
  const chips = [
    { id: 'all', label: 'Toutes' },
    { id: 'available', label: 'Disponibles' },
    { id: 'sold', label: 'Vendues' },
    { id: 'reserved', label: 'Réservées' },
    { id: 'draft', label: 'Brouillons' },
    ...(state.catalogue.site.series || []).map((s) => ({
      id: `series:${s.id}`,
      label: s.label
    }))
  ];
  if (!chips.some((c) => c.id === state.filter)) state.filter = 'all';
  els.adminFilterRow.innerHTML = chips
    .map(
      (c) => `<button type="button" class="chip ${state.filter === c.id ? 'active' : ''}" data-filter="${escapeHtml(c.id)}">${escapeHtml(c.label)}</button>`
    )
    .join('');
}

function getFilteredArtworks() {
  const list = [...(state.catalogue.artworks || [])].sort(
    (a, b) => (a.order ?? 999999) - (b.order ?? 999999)
  );
  const q = normalizeText(state.search.trim());

  return list.filter((art) => {
    if (state.filter === 'available' && art.status !== 'available') return false;
    if (state.filter === 'sold' && art.status !== 'sold') return false;
    if (state.filter === 'reserved' && art.status !== 'reserved') return false;
    if (state.filter === 'draft' && art.published !== false) return false;
    if (state.filter.startsWith('series:') && art.series !== state.filter.slice(7)) return false;
    if (q) {
      const hay = normalizeText(
        [art.title, art.reference, art.year, art.support, art.technique, art.privateNote, art.description].join(' ')
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renumberOrders() {
  state.catalogue.artworks.sort((a, b) => (a.order ?? 999999) - (b.order ?? 999999));
  state.catalogue.artworks.forEach((a, idx) => {
    a.order = idx + 1;
  });
}

function getEffectiveHeroArtwork() {
  const artworks = [...(state.catalogue?.artworks || [])].sort(
    (a, b) => (a.order ?? 999999) - (b.order ?? 999999)
  );
  const explicitId = state.catalogue?.site?.heroArtworkId;
  if (explicitId) {
    const found = artworks.find((a) => a.id === explicitId && a.published !== false);
    if (found) return { artwork: found, isAuto: false };
  }
  const legacyFeatured = artworks.find((a) => a.featured && a.published !== false);
  if (legacyFeatured) return { artwork: legacyFeatured, isAuto: false };
  const newest = artworks.find((a) => a.published !== false) || artworks[0] || null;
  return { artwork: newest, isAuto: true };
}

function setHeroArtwork(artworkIdOrNull) {
  state.catalogue.site.heroArtworkId = artworkIdOrNull || null;
  for (const a of state.catalogue.artworks || []) {
    a.featured = Boolean(artworkIdOrNull && a.id === artworkIdOrNull);
  }
}

function renderSiteHeroCard() {
  const { artwork, isAuto } = getEffectiveHeroArtwork();
  if (!artwork) {
    els.siteHeroImg.hidden = true;
    els.siteHeroTitle.textContent = 'Aucune œuvre';
    els.siteHeroMode.textContent = '';
    els.siteHeroAutoBtn.hidden = true;
    return;
  }
  const main = getMainImage(artwork);
  const src = getArtworkThumbSrc(artwork);
  if (src) {
    els.siteHeroImg.src = src;
    els.siteHeroImg.hidden = false;
  } else if (main?.driveFileId && state.mode === 'drive') {
    els.siteHeroImg.hidden = false;
    queueDriveThumb(main.driveFileId, els.siteHeroImg);
  } else {
    els.siteHeroImg.hidden = true;
  }
  els.siteHeroTitle.textContent = artwork.title;
  els.siteHeroMode.textContent = isAuto
    ? 'Mode automatique : l’œuvre la plus récente est affichée.'
    : 'Œuvre choisie manuellement pour la page d’accueil.';
  els.siteHeroAutoBtn.hidden = isAuto;
}

function renderHeroPickerGrid(query = '') {
  const q = normalizeText(query.trim());
  const { artwork: currentHero } = getEffectiveHeroArtwork();
  const list = [...(state.catalogue.artworks || [])]
    .filter((a) => a.published !== false)
    .sort((a, b) => (a.order ?? 999999) - (b.order ?? 999999))
    .filter((a) => !q || normalizeText(`${a.title} ${a.reference} ${a.year}`).includes(q));

  els.heroPickerGrid.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const art of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `picker-item ${currentHero?.id === art.id ? 'selected' : ''}`;
    btn.dataset.pickHero = art.id;
    const src = getArtworkThumbSrc(art);
    const main = getMainImage(art);
    btn.innerHTML = `
      <img src="${escapeHtml(src)}" alt="${escapeHtml(art.title)}" loading="lazy" />
      <span>${escapeHtml(art.title)}</span>
    `;
    if (!src && main?.driveFileId) {
      queueDriveThumb(main.driveFileId, btn.querySelector('img'));
    }
    frag.appendChild(btn);
  }
  els.heroPickerGrid.appendChild(frag);
}

function renderArtworksList() {
  const total = state.catalogue.artworks.length;
  els.tabArtworksCount.textContent = String(total);
  const list = getFilteredArtworks();
  const { artwork: heroArtwork } = getEffectiveHeroArtwork();

  const canReorder = state.filter === 'all' && !state.search.trim();
  els.listHint.textContent = canReorder
    ? `${list.length} œuvre(s) — utilisez ↑ ↓ ou glissez-déposez pour changer l’ordre de la galerie.`
    : `${list.length} œuvre(s) affichée(s) sur ${total} (repassez sur « Toutes » pour réordonner).`;

  if (!list.length) {
    els.artworkList.innerHTML = '';
    els.listEmpty.hidden = false;
    return;
  }

  els.listEmpty.hidden = true;
  const frag = document.createDocumentFragment();

  list.forEach((art, idx) => {
    const row = document.createElement('article');
    row.className = `art-row ${art.published === false ? 'is-draft' : ''}`;
    row.dataset.id = art.id;
    row.draggable = canReorder;

    const main = getMainImage(art);
    const thumbSrc = getArtworkThumbSrc(art);
    const dim = art.widthCm && art.heightCm ? `${art.widthCm}×${art.heightCm} cm` : '';
    const price = typeof art.price === 'number' ? `${art.price} €` : 'Sur demande';
    const status = art.status || 'available';

    row.innerHTML = `
      <div class="art-thumb" data-edit="${art.id}">
        <img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(art.title)}" loading="lazy" />
      </div>
      <div class="art-info" data-edit="${art.id}">
        <div class="art-title-line">
          <h3 class="art-title">${escapeHtml(art.title)}</h3>
          ${heroArtwork?.id === art.id ? '<span class="badge badge-featured" title="Affichée en grand sur la page d’accueil">★ Accueil</span>' : ''}
          ${art.published === false ? '<span class="badge badge-draft">Brouillon</span>' : ''}
          ${art.privateNote ? '<span class="badge" title="Contient une note privée">🔒 Note</span>' : ''}
        </div>
        <div class="art-meta">
          ${dim ? `<span>${escapeHtml(dim)}</span>` : ''}
          ${art.year ? `<span>· ${art.year}</span>` : ''}
          <span>· ${escapeHtml(price)}</span>
          ${art.reference ? `<span>· ${escapeHtml(art.reference)}</span>` : ''}
        </div>
      </div>
      <div class="art-actions">
        <span class="status-pill" data-status="${escapeHtml(status)}">${escapeHtml(STATUS_LABELS[status] || status)}</span>
        ${canReorder ? `
          <div class="order-btns">
            <button type="button" class="order-btn" data-move="up" data-id="${art.id}" aria-label="Monter" ${idx === 0 ? 'disabled' : ''}>
              <svg viewBox="0 0 24 24"><polyline points="6 15 12 9 18 15" /></svg>
            </button>
            <button type="button" class="order-btn" data-move="down" data-id="${art.id}" aria-label="Descendre" ${idx === list.length - 1 ? 'disabled' : ''}>
              <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9" /></svg>
            </button>
          </div>` : ''}
        <button type="button" class="edit-btn" data-edit="${art.id}">Modifier</button>
      </div>
    `;

    if (!thumbSrc && main?.driveFileId) {
      queueDriveThumb(main.driveFileId, row.querySelector('.art-thumb img'));
    }

    if (canReorder) {
      row.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', art.id);
      });
      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        row.classList.add('drag-over');
      });
      row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
      row.addEventListener('drop', async (e) => {
        e.preventDefault();
        row.classList.remove('drag-over');
        const draggedId = e.dataTransfer.getData('text/plain');
        if (!draggedId || draggedId === art.id) return;
        await moveArtworkToTarget(draggedId, art.id);
      });
    }

    frag.appendChild(row);
  });

  els.artworkList.innerHTML = '';
  els.artworkList.appendChild(frag);
}

async function moveArtworkBy(id, delta) {
  renumberOrders();
  const list = state.catalogue.artworks;
  const idx = list.findIndex((a) => a.id === id);
  const targetIdx = idx + delta;
  if (idx < 0 || targetIdx < 0 || targetIdx >= list.length) return;
  const [moved] = list.splice(idx, 1);
  list.splice(targetIdx, 0, moved);
  list.forEach((a, i) => { a.order = i + 1; });
  renderArtworksList();
  await saveCatalogue({ silent: true });
}

async function moveArtworkToTarget(draggedId, targetId) {
  renumberOrders();
  const list = state.catalogue.artworks;
  const from = list.findIndex((a) => a.id === draggedId);
  const to = list.findIndex((a) => a.id === targetId);
  if (from < 0 || to < 0) return;
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  list.forEach((a, i) => { a.order = i + 1; });
  renderArtworksList();
  await saveCatalogue();
}

/* ==========================================================================
   Onglet Site, Bio, Séries, Techniques, Supports & Tarifs
   ========================================================================== */

function countBy(field, value) {
  return (state.catalogue.artworks || []).filter((a) => a[field] === value).length;
}

function renderTaxonomyList(container, items, field, type, { withCode = false } = {}) {
  const codes = state.catalogue.site.supportCodes || {};
  container.innerHTML = items
    .map((val, i) => {
      const count = countBy(field, val);
      const codeInput = withCode
        ? `<input type="text" class="tax-code-input" maxlength="4" value="${escapeHtml(codes[val] || defaultSupportCode(val))}" placeholder="Code" title="Raccourci pour la référence" aria-label="Code référence" />`
        : '';
      return `
        <div class="taxonomy-row ${withCode ? '' : 'no-code'}" data-tax-type="${type}" data-tax-idx="${i}" data-old-val="${escapeHtml(val)}">
          <input type="text" class="tax-name-input" value="${escapeHtml(val)}" placeholder="Nom…" aria-label="Nom" />
          ${codeInput}
          <span class="taxonomy-usage">${count} œuvre${count > 1 ? 's' : ''}</span>
          <button type="button" class="icon-btn" data-remove-tax="${type}" data-tax-idx="${i}" aria-label="Supprimer">
            <svg viewBox="0 0 24 24"><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></svg>
          </button>
        </div>`;
    })
    .join('');
}

function renderSiteForm() {
  ensureTaxonomies();
  const site = state.catalogue.site;
  els.siteShowPrices.checked = Boolean(site.showPrices);
  els.siteArtistName.value = site.artistName || 'Cuervo';
  els.siteEmail.value = site.email || '';
  renderSiteHeroCard();

  // Biographie
  els.bioEditor.innerHTML = (site.bio || [])
    .map(
      (p, i) => `
      <div class="bio-item">
        <textarea data-bio-idx="${i}">${escapeHtml(p)}</textarea>
        <button type="button" class="icon-btn" data-remove-bio="${i}" aria-label="Supprimer le paragraphe">
          <svg viewBox="0 0 24 24"><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></svg>
        </button>
      </div>`
    )
    .join('');

  // Séries / Collections (ajout / modification / suppression sécurisée)
  els.seriesEditor.innerHTML = (site.series || [])
    .map((s, i) => {
      const count = countBy('series', s.id);
      return `
        <div class="series-item" data-series-idx="${i}" data-series-id="${escapeHtml(s.id)}">
          <div class="series-item-head">
            <span class="series-usage">${count} œuvre${count > 1 ? 's' : ''}</span>
            <button type="button" class="btn-danger-ghost btn-sm" data-remove-series="${i}">Supprimer</button>
          </div>
          <div class="field-grid-3-series">
            <label class="field"><span>Nom</span><input type="text" data-sf="label" value="${escapeHtml(s.label)}" required /></label>
            <label class="field"><span>Code réf.</span><input type="text" data-sf="code" maxlength="6" value="${escapeHtml(s.code || defaultSeriesCode(s))}" placeholder="Ex. TMIX" style="text-transform:uppercase;font-family:ui-monospace,monospace;" /></label>
            <label class="field"><span>Période</span><input type="text" data-sf="period" value="${escapeHtml(s.period || '')}" placeholder="Ex. Depuis 2024" /></label>
          </div>
          <label class="field"><span>Description courte</span><textarea rows="2" data-sf="description">${escapeHtml(s.description || '')}</textarea></label>
        </div>`;
    })
    .join('');

  // Techniques & Supports normalisés
  renderTaxonomyList(els.techniquesEditor, site.techniques, 'technique', 'techniques', { withCode: false });
  renderTaxonomyList(els.supportsEditor, site.supports, 'support', 'supports', { withCode: true });

  // Règles tarifaires (listes déroulantes Séries + Supports)
  const buildOptions = (arr, selected, getVal = (x) => x, getLabel = (x) => x) =>
    arr
      .map((item) => {
        const v = getVal(item);
        return `<option value="${escapeHtml(v)}" ${v === selected ? 'selected' : ''}>${escapeHtml(getLabel(item))}</option>`;
      })
      .join('');

  els.rulesEditor.innerHTML = (site.pricingRules || [])
    .map(
      (r, i) => `
      <div class="rule-row" data-rule-idx="${i}">
        <select data-rf="series" aria-label="Série">${buildOptions(site.series, r.series, (s) => s.id, (s) => s.label)}</select>
        <select data-rf="support" aria-label="Support">${buildOptions(site.supports, r.support)}</select>
        <input type="number" data-rf="widthCm" value="${r.widthCm ?? ''}" placeholder="Larg." aria-label="Largeur en cm" />
        <input type="number" data-rf="heightCm" value="${r.heightCm ?? ''}" placeholder="Haut." aria-label="Hauteur en cm" />
        <input type="number" data-rf="price" value="${r.price ?? ''}" placeholder="Prix €" aria-label="Prix en euros" />
        <button type="button" class="icon-btn" data-remove-rule="${i}" aria-label="Supprimer ce tarif">
          <svg viewBox="0 0 24 24"><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></svg>
        </button>
      </div>`
    )
    .join('');
}

function populateSelectOptions(selectEl, items, currentValue) {
  const list = [...items];
  if (currentValue && !list.includes(currentValue)) list.unshift(currentValue);
  selectEl.innerHTML = list
    .map((val) => `<option value="${escapeHtml(val)}" ${val === currentValue ? 'selected' : ''}>${escapeHtml(val)}</option>`)
    .join('');
}

/* ==========================================================================
   Modale d'édition / ajout d'œuvre
   ========================================================================== */

function setRefState({ locked, autoCalc }) {
  state.refAutoMode = autoCalc;
  els.edReference.readOnly = locked;
  els.edRefModeBtn.setAttribute('aria-pressed', String(locked));
  els.edRefModeBtn.setAttribute(
    'aria-label',
    locked ? 'Modifier manuellement la référence' : 'Recalculer automatiquement la référence'
  );
  els.edRefModeBtn.title = locked
    ? 'Modifier manuellement la référence'
    : 'Recalculer automatiquement la référence';
  els.edRefModeBtn.querySelector('.ref-icon-edit').toggleAttribute('hidden', !locked);
  els.edRefModeBtn.querySelector('.ref-icon-auto').toggleAttribute('hidden', locked);
  if (autoCalc && locked) {
    els.edRefHint.textContent = 'Calculée selon la série, le support et l’année';
    els.edReference.value = suggestReference(
      els.edSeries.value,
      els.edSupport.value,
      Number.parseInt(els.edYear.value, 10)
    );
  } else if (locked) {
    els.edRefHint.textContent = 'Verrouillée — cliquez sur le stylo pour modifier';
  } else {
    els.edRefHint.textContent = 'Saisie manuelle — cliquez sur ↺ pour recalculer';
  }
}

function openEditor(artworkId = null) {
  state.editingId = artworkId;
  state.pendingImageBlob = null;
  if (state.pendingImagePreviewUrl) {
    URL.revokeObjectURL(state.pendingImagePreviewUrl);
    state.pendingImagePreviewUrl = null;
  }

  // Options de série
  els.edSeries.innerHTML = (state.catalogue.site.series || [])
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}</option>`)
    .join('');

  els.editorFileInput.value = '';
  els.editorCameraInput.value = '';
  els.editorPhotoInfo.textContent = 'Compression auto (max 2000 px, JPEG 90 %). Miniatures générées à la publication.';

  if (artworkId) {
    const art = state.catalogue.artworks.find((a) => a.id === artworkId);
    if (!art) return;
    els.editorTitle.textContent = 'Modifier l’œuvre';
    els.edDeleteBtn.hidden = false;
    els.edTitle.value = art.title || '';
    els.edSeries.value = art.series || state.catalogue.site.series[0]?.id || '';
    els.edReference.value = art.reference || '';
    populateSelectOptions(els.edTechnique, state.catalogue.site.techniques, art.technique || '');
    populateSelectOptions(els.edSupport, state.catalogue.site.supports, art.support || '');
    // Sur une œuvre existante : verrouillée par défaut (stylo visible), référence historique préservée
    setRefState({ locked: true, autoCalc: false });
    els.edReference.value = art.reference || '';
    els.edWidth.value = art.widthCm ?? '';
    els.edHeight.value = art.heightCm ?? '';
    els.edYear.value = art.year ?? '';
    els.edPrice.value = typeof art.price === 'number' ? art.price : '';
    els.edStatus.value = art.status || 'available';
    els.edPublished.checked = art.published !== false;
    const { artwork: currentHero } = getEffectiveHeroArtwork();
    const isHero = currentHero?.id === art.id;
    els.edHeroActive.hidden = !isHero;
    els.edHeroSetBtn.hidden = isHero;
    els.edHeroSetBtn.disabled = false;
    els.edDescription.value = art.description || '';
    els.edTags.value = Array.isArray(art.tags) ? art.tags.join(', ') : '';
    els.edPrivateNote.value = art.privateNote || '';

    const main = getMainImage(art);
    const src = main?.localFull || getArtworkThumbSrc(art);
    if (src) {
      els.editorPhotoImg.src = src;
      els.editorPhotoImg.hidden = false;
      els.editorPhotoPlaceholder.hidden = true;
      els.editorCropBtn.hidden = false;
    } else if (main?.driveFileId && state.mode === 'drive') {
      els.editorPhotoImg.hidden = false;
      els.editorPhotoPlaceholder.hidden = true;
      els.editorCropBtn.hidden = false;
      queueDriveThumb(main.driveFileId, els.editorPhotoImg);
    } else {
      els.editorPhotoImg.hidden = true;
      els.editorPhotoPlaceholder.hidden = false;
      els.editorCropBtn.hidden = true;
    }
  } else {
    els.editorTitle.textContent = 'Nouvelle œuvre';
    els.edDeleteBtn.hidden = true;
    els.edTitle.value = '';
    const defaultSeries = state.catalogue.site.series[0]?.id || 'techniques-mixtes';
    const defaultTech = state.catalogue.site.techniques[0] || 'Techniques mixtes';
    const defaultSupport = state.catalogue.site.supports[0] || 'Châssis';
    els.edSeries.value = defaultSeries;
    populateSelectOptions(els.edTechnique, state.catalogue.site.techniques, defaultTech);
    populateSelectOptions(els.edSupport, state.catalogue.site.supports, defaultSupport);
    els.edWidth.value = '';
    els.edHeight.value = '';
    els.edYear.value = new Date().getFullYear();
    // Sur une nouvelle œuvre : verrouillée en mode auto (stylo visible)
    setRefState({ locked: true, autoCalc: true });
    els.edPrice.value = '';
    els.edStatus.value = 'available';
    els.edPublished.checked = true;
    els.edHeroActive.hidden = true;
    els.edHeroSetBtn.hidden = true;
    els.edDescription.value = '';
    els.edTags.value = '';
    els.edPrivateNote.value = '';
    els.editorPhotoImg.hidden = true;
    els.editorPhotoPlaceholder.hidden = false;
    els.editorCropBtn.hidden = true;
  }

  refreshPriceSuggestion();
  els.editorBackdrop.hidden = false;
  document.body.classList.add('no-scroll');
}

function closeEditor() {
  els.editorBackdrop.hidden = true;
  document.body.classList.remove('no-scroll');
  if (state.pendingImagePreviewUrl) {
    URL.revokeObjectURL(state.pendingImagePreviewUrl);
    state.pendingImagePreviewUrl = null;
  }
  state.pendingImageBlob = null;
}

function refreshPriceSuggestion() {
  const suggested = findSuggestedPrice(
    els.edSeries.value,
    els.edSupport.value,
    Number.parseInt(els.edWidth.value, 10),
    Number.parseInt(els.edHeight.value, 10)
  );
  const current = els.edPrice.value.trim();
  if (suggested !== null && String(suggested) !== current) {
    els.edPriceSuggest.hidden = false;
    els.edPriceSuggest.textContent = `Tarif habituel : ${suggested} € — Appliquer`;
    els.edPriceSuggest.dataset.price = String(suggested);
  } else {
    els.edPriceSuggest.hidden = true;
  }
}

async function handleEditorSubmit(e) {
  e.preventDefault();
  const title = els.edTitle.value.trim();
  if (!title) return;

  const isNew = !state.editingId;
  if (isNew && !state.pendingImageBlob && state.mode === 'drive') {
    showToast('Ajoute d’abord une photo du tableau.');
    return;
  }

  setBusy(state.pendingImageBlob ? 'Envoi de la photo et sauvegarde…' : 'Enregistrement…');
  try {
    const now = new Date().toISOString();
    const reference = els.edReference.value.trim();
    const priceRaw = els.edPrice.value.trim();
    const fields = {
      title,
      reference,
      series: els.edSeries.value,
      technique: els.edTechnique.value.trim(),
      support: els.edSupport.value.trim(),
      widthCm: els.edWidth.value ? Number.parseInt(els.edWidth.value, 10) : null,
      heightCm: els.edHeight.value ? Number.parseInt(els.edHeight.value, 10) : null,
      year: els.edYear.value ? Number.parseInt(els.edYear.value, 10) : null,
      price: priceRaw === '' ? null : Number.parseFloat(priceRaw),
      status: els.edStatus.value,
      published: els.edPublished.checked,
      description: els.edDescription.value.trim(),
      tags: els.edTags.value
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      privateNote: els.edPrivateNote.value.trim(),
      updatedAt: now
    };

    let target;
    if (isNew) {
      renumberOrders();
      // Décale toutes les œuvres existantes pour placer la nouvelle en tête
      state.catalogue.artworks.forEach((a) => { a.order = (a.order || 0) + 1; });
      target = {
        id: uuidv4(),
        order: 1,
        ...fields,
        month: new Date().getMonth() + 1,
        images: [],
        createdAt: now
      };
      state.catalogue.artworks.unshift(target);
    } else {
      target = state.catalogue.artworks.find((a) => a.id === state.editingId);
      if (!target) return;
      Object.assign(target, fields);
    }

    const desiredFilename = `${(reference || target.id).replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg`;
    if (state.pendingImageBlob) {
      if (state.mode === 'drive') {
        const uploaded = await uploadDriveImage(desiredFilename, state.pendingImageBlob);
        const oldMain = getMainImage(target);
        target.images = [{ role: 'main', driveFileId: uploaded.id, filename: uploaded.name }];
        if (oldMain?.driveFileId) {
          deleteDriveFile(oldMain.driveFileId).catch(() => {});
        }
      } else {
        const dataUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsDataURL(state.pendingImageBlob);
        });
        target.images = [{ role: 'main', driveFileId: null, filename: desiredFilename, localThumb: dataUrl, localFull: dataUrl }];
      }
    } else if (isNew) {
      target.images = [{ role: 'main', driveFileId: null, filename: '', localThumb: '', localFull: '' }];
    } else {
      // Si la référence a changé sans nouvelle photo, renomme le fichier sur Drive + met à jour filename
      const mainImg = getMainImage(target);
      if (mainImg && mainImg.filename !== desiredFilename) {
        if (state.mode === 'drive' && mainImg.driveFileId) {
          await renameDriveFile(mainImg.driveFileId, desiredFilename);
        }
        mainImg.filename = desiredFilename;
      }
    }

    await saveCatalogue({ silent: true });
    closeEditor();
    renderArtworksList();
    showToast(isNew ? 'Œuvre ajoutée ! Pense à cliquer sur Publier.' : 'Modifications enregistrées.');
  } catch (err) {
    showToast(err.message || 'Erreur lors de la sauvegarde');
  } finally {
    setBusy(null);
  }
}

async function handleDeleteArtwork() {
  const art = state.catalogue.artworks.find((a) => a.id === state.editingId);
  if (!art) return;
  const ok = window.confirm(
    `Supprimer définitivement « ${art.title} » ?\n\nLa photo associée sera également retirée de Google Drive.`
  );
  if (!ok) return;

  setBusy('Suppression…');
  try {
    if (state.mode === 'drive') {
      for (const img of art.images || []) {
        if (img.driveFileId) await deleteDriveFile(img.driveFileId).catch(() => {});
      }
    }
    state.catalogue.artworks = state.catalogue.artworks.filter((a) => a.id !== art.id);
    if (state.catalogue.site.heroArtworkId === art.id) {
      state.catalogue.site.heroArtworkId = null;
    }
    renumberOrders();
    await saveCatalogue({ silent: true });
    closeEditor();
    renderArtworksList();
    renderSiteHeroCard();
    showToast('Œuvre supprimée.');
  } catch (err) {
    showToast(err.message || 'Impossible de supprimer l’œuvre');
  } finally {
    setBusy(null);
  }
}

/* ==========================================================================
   Événements
   ========================================================================== */

function bindEvents() {
  els.loginBtn.addEventListener('click', promptLogin);
  els.demoBtn.addEventListener('click', () => startDemoMode());
  els.demoResetBtn.addEventListener('click', () => startDemoMode({ reset: true }));
  els.logoutBtn.addEventListener('click', logout);
  els.publishBtn.addEventListener('click', publishSite);

  // Onglets
  els.tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      els.tabBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      els.panelArtworks.hidden = tab !== 'artworks';
      els.panelSite.hidden = tab !== 'site';
    });
  });

  els.addArtworkBtn.addEventListener('click', () => openEditor(null));

  // Recherche & filtres
  els.adminSearch.addEventListener('input', () => {
    state.search = els.adminSearch.value;
    renderArtworksList();
  });

  els.adminFilterRow.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.filter = chip.dataset.filter;
    els.adminFilterRow.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
    renderArtworksList();
  });

  // Actions sur la liste d'œuvres (statut volontairement non cliquable pour éviter les erreurs tactiles)
  els.artworkList.addEventListener('click', async (e) => {
    const editEl = e.target.closest('[data-edit]');
    if (editEl) {
      openEditor(editEl.dataset.edit);
      return;
    }
    const moveBtn = e.target.closest('[data-move]');
    if (moveBtn) {
      await moveArtworkBy(moveBtn.dataset.id, moveBtn.dataset.move === 'up' ? -1 : 1);
    }
  });

  // Modale d'édition
  els.editorCloseBtn.addEventListener('click', closeEditor);
  els.edCancelBtn.addEventListener('click', closeEditor);
  els.editorBackdrop.addEventListener('click', (e) => {
    if (e.target === els.editorBackdrop) closeEditor();
  });
  els.editorForm.addEventListener('submit', handleEditorSubmit);
  els.edDeleteBtn.addEventListener('click', handleDeleteArtwork);

  // Mettre cette œuvre à la une en 1 clic depuis sa fiche
  els.edHeroSetBtn.addEventListener('click', async () => {
    if (!state.editingId) return;
    setHeroArtwork(state.editingId);
    els.edHeroActive.hidden = false;
    els.edHeroSetBtn.hidden = true;
    renderArtworksList();
    renderSiteHeroCard();
    await saveCatalogue({ silent: true });
    showToast('★ Définie comme œuvre à la une ! Pense à publier.');
  });

  // Sélecteur visuel d'œuvre à la une dans Site & bio
  els.siteHeroChooseBtn.addEventListener('click', () => {
    els.heroPickerSearch.value = '';
    renderHeroPickerGrid('');
    els.heroPickerBackdrop.hidden = false;
  });
  els.heroPickerCloseBtn.addEventListener('click', () => {
    els.heroPickerBackdrop.hidden = true;
  });
  els.heroPickerBackdrop.addEventListener('click', (e) => {
    if (e.target === els.heroPickerBackdrop) els.heroPickerBackdrop.hidden = true;
  });
  els.heroPickerSearch.addEventListener('input', () => {
    renderHeroPickerGrid(els.heroPickerSearch.value);
  });
  els.heroPickerGrid.addEventListener('click', async (e) => {
    const item = e.target.closest('[data-pick-hero]');
    if (!item) return;
    setHeroArtwork(item.dataset.pickHero);
    els.heroPickerBackdrop.hidden = true;
    renderSiteHeroCard();
    renderArtworksList();
    await saveCatalogue({ silent: true });
    showToast('★ Œuvre à la une mise à jour !');
  });
  els.siteHeroAutoBtn.addEventListener('click', async () => {
    setHeroArtwork(null);
    renderSiteHeroCard();
    renderArtworksList();
    await saveCatalogue({ silent: true });
    showToast('Retour au mode automatique (la plus récente).');
  });

  const handlePickedFile = async (inputEl) => {
    const file = inputEl.files?.[0];
    if (!file) return;
    setBusy('Préparation de la photo…');
    try {
      const { blob, width, height } = await compressImage(file);
      state.pendingImageBlob = blob;
      if (state.pendingImagePreviewUrl) URL.revokeObjectURL(state.pendingImagePreviewUrl);
      state.pendingImagePreviewUrl = URL.createObjectURL(blob);
      els.editorPhotoImg.src = state.pendingImagePreviewUrl;
      els.editorPhotoImg.hidden = false;
      els.editorPhotoPlaceholder.hidden = true;
      els.editorCropBtn.hidden = false;
      els.editorPhotoInfo.textContent = `Prête : ${width} × ${height} px (${Math.round(blob.size / 1024)} Ko)`;
    } catch {
      showToast('Impossible de lire cette image.');
    } finally {
      inputEl.value = '';
      setBusy(null);
    }
  };
  els.editorFileInput.addEventListener('change', () => handlePickedFile(els.editorFileInput));
  els.editorCameraInput.addEventListener('change', () => handlePickedFile(els.editorCameraInput));

  // Recadrage & rotation réels côté client (<canvas>)
  setupCropper();

  // Suggestions prix & référence auto
  [els.edSeries, els.edSupport, els.edWidth, els.edHeight, els.edPrice, els.edYear].forEach((el) => {
    el.addEventListener('input', () => {
      refreshPriceSuggestion();
      if (state.refAutoMode && (el === els.edSeries || el === els.edSupport || el === els.edYear)) {
        els.edReference.value = suggestReference(
          els.edSeries.value,
          els.edSupport.value,
          Number.parseInt(els.edYear.value, 10)
        );
      }
    });
    el.addEventListener('change', () => {
      refreshPriceSuggestion();
      if (state.refAutoMode && (el === els.edSeries || el === els.edSupport || el === els.edYear)) {
        els.edReference.value = suggestReference(
          els.edSeries.value,
          els.edSupport.value,
          Number.parseInt(els.edYear.value, 10)
        );
      }
    });
  });
  els.edRefModeBtn.addEventListener('click', () => {
    const isCurrentlyLocked = els.edReference.readOnly;
    if (isCurrentlyLocked) {
      // Déverrouille pour saisie manuelle
      setRefState({ locked: false, autoCalc: false });
      els.edReference.focus();
    } else {
      // Revient au calcul auto verrouillé
      setRefState({ locked: true, autoCalc: true });
    }
  });
  els.edPriceSuggest.addEventListener('click', () => {
    els.edPrice.value = els.edPriceSuggest.dataset.price;
    els.edPriceSuggest.hidden = true;
  });

  // Formulaire Site & Bio (Séries, Techniques, Supports, Tarifs)
  const syncSiteDraftFromDom = () => {
    const site = state.catalogue.site;
    site.showPrices = els.siteShowPrices.checked;
    site.artistName = els.siteArtistName.value.trim() || 'Cuervo';
    site.email = els.siteEmail.value.trim() || 'bea@cuervo.fr';
    site.bio = [...els.bioEditor.querySelectorAll('textarea')].map((t) => t.value);
    site.series = [...els.seriesEditor.querySelectorAll('.series-item')].map((el, i) => ({
      id: el.dataset.seriesId || site.series[i]?.id || slugify(el.querySelector('[data-sf="label"]').value),
      label: el.querySelector('[data-sf="label"]').value.trim(),
      code: el.querySelector('[data-sf="code"]').value.trim().toUpperCase(),
      period: el.querySelector('[data-sf="period"]').value.trim(),
      description: el.querySelector('[data-sf="description"]').value.trim()
    }));

    // Propage les renommages de techniques / supports vers les œuvres et tarifs existants
    const applyRename = (container, field, propagateRules) => {
      const next = [];
      const nextCodes = {};
      container.querySelectorAll('.taxonomy-row').forEach((row) => {
        const oldVal = row.dataset.oldVal;
        const newVal = row.querySelector('.tax-name-input').value.trim();
        const codeEl = row.querySelector('.tax-code-input');
        if (!newVal) return;
        if (codeEl) {
          nextCodes[newVal] = codeEl.value.trim().toUpperCase() || defaultSupportCode(newVal);
        }
        if (oldVal && oldVal !== newVal) {
          state.catalogue.artworks.forEach((a) => {
            if (a[field] === oldVal) a[field] = newVal;
          });
          if (propagateRules) {
            site.pricingRules.forEach((r) => {
              if (r.support === oldVal) r.support = newVal;
            });
          }
        }
        if (!next.includes(newVal)) next.push(newVal);
      });
      if (propagateRules) site.supportCodes = nextCodes;
      return next;
    };

    site.techniques = applyRename(els.techniquesEditor, 'technique', false);
    site.supports = applyRename(els.supportsEditor, 'support', true);

    site.pricingRules = [...els.rulesEditor.querySelectorAll('.rule-row')].map((row) => ({
      series: row.querySelector('[data-rf="series"]').value,
      support: row.querySelector('[data-rf="support"]').value,
      widthCm: Number.parseInt(row.querySelector('[data-rf="widthCm"]').value, 10) || 0,
      heightCm: Number.parseInt(row.querySelector('[data-rf="heightCm"]').value, 10) || 0,
      price: Number.parseFloat(row.querySelector('[data-rf="price"]').value) || 0
    }));
  };

  els.addBioBtn.addEventListener('click', () => {
    syncSiteDraftFromDom();
    state.catalogue.site.bio.push('');
    renderSiteForm();
  });
  els.bioEditor.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-bio]');
    if (!btn) return;
    syncSiteDraftFromDom();
    state.catalogue.site.bio.splice(Number.parseInt(btn.dataset.removeBio, 10), 1);
    renderSiteForm();
  });

  els.addSeriesBtn.addEventListener('click', () => {
    syncSiteDraftFromDom();
    const label = 'Nouvelle série';
    let id = slugify(label);
    let n = 2;
    while (state.catalogue.site.series.some((s) => s.id === id)) {
      id = `${slugify(label)}-${n}`;
      n += 1;
    }
    state.catalogue.site.series.push({ id, label, period: String(new Date().getFullYear()), description: '' });
    renderSiteForm();
  });
  els.seriesEditor.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-series]');
    if (!btn) return;
    syncSiteDraftFromDom();
    const idx = Number.parseInt(btn.dataset.removeSeries, 10);
    const target = state.catalogue.site.series[idx];
    const used = countBy('series', target.id);
    if (used > 0) {
      showToast(`Impossible : ${used} œuvre(s) utilisent encore « ${target.label} ».`, 4000);
      return;
    }
    if (state.catalogue.site.series.length <= 1) {
      showToast('Garde au moins une série.');
      return;
    }
    state.catalogue.site.series.splice(idx, 1);
    renderSiteForm();
  });

  const bindTaxonomyEvents = (addBtn, editorEl, key, field) => {
    addBtn.addEventListener('click', () => {
      syncSiteDraftFromDom();
      const label = key === 'techniques' ? 'Nouvelle technique' : 'Nouveau support';
      if (!state.catalogue.site[key].includes(label)) state.catalogue.site[key].push(label);
      renderSiteForm();
      editorEl.querySelector('.taxonomy-row:last-child input')?.select();
    });
    editorEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-tax]');
      if (!btn) return;
      syncSiteDraftFromDom();
      const idx = Number.parseInt(btn.dataset.taxIdx, 10);
      const val = state.catalogue.site[key][idx];
      const used = countBy(field, val);
      if (used > 0) {
        showToast(`Impossible : ${used} œuvre(s) utilisent encore « ${val} ».`, 4000);
        return;
      }
      if (state.catalogue.site[key].length <= 1) {
        showToast('Garde au moins une valeur.');
        return;
      }
      state.catalogue.site[key].splice(idx, 1);
      renderSiteForm();
    });
  };

  bindTaxonomyEvents(els.addTechniqueBtn, els.techniquesEditor, 'techniques', 'technique');
  bindTaxonomyEvents(els.addSupportBtn, els.supportsEditor, 'supports', 'support');

  els.addRuleBtn.addEventListener('click', () => {
    syncSiteDraftFromDom();
    state.catalogue.site.pricingRules.push({
      series: state.catalogue.site.series[0]?.id || '',
      support: state.catalogue.site.supports[0] || '',
      widthCm: 40,
      heightCm: 40,
      price: 300
    });
    renderSiteForm();
  });
  els.rulesEditor.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-rule]');
    if (!btn) return;
    syncSiteDraftFromDom();
    state.catalogue.site.pricingRules.splice(Number.parseInt(btn.dataset.removeRule, 10), 1);
    renderSiteForm();
  });

  els.siteForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    syncSiteDraftFromDom();
    state.catalogue.site.bio = state.catalogue.site.bio.map((p) => p.trim()).filter(Boolean);
    state.catalogue.site.series = state.catalogue.site.series.filter((s) => s.label);
    state.catalogue.site.pricingRules = state.catalogue.site.pricingRules.filter(
      (r) => r.widthCm > 0 && r.heightCm > 0 && r.price > 0
    );

    renderFilterRow();
    renderArtworksList();
    renderSiteForm();
    await saveCatalogue();
  });

  // Raccourci Échap
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.heroPickerBackdrop.hidden) {
      els.heroPickerBackdrop.hidden = true;
    } else if (e.key === 'Escape' && !els.editorBackdrop.hidden) {
      closeEditor();
    }
  });
}

/* ==========================================================================
   Outil de recadrage & rotation réel (souris + tactile iPad)
   ========================================================================== */

function setupCropper() {
  let sourceBlobUrl = null;
  let naturalW = 0;
  let naturalH = 0;
  let rect = { x: 0, y: 0, w: 1, h: 1 }; // normalisé 0..1

  const renderBox = () => {
    els.cropBox.style.left = `${rect.x * 100}%`;
    els.cropBox.style.top = `${rect.y * 100}%`;
    els.cropBox.style.width = `${rect.w * 100}%`;
    els.cropBox.style.height = `${rect.h * 100}%`;
    const pxW = Math.round(rect.w * naturalW);
    const pxH = Math.round(rect.h * naturalH);
    els.cropDims.textContent = naturalW ? `${pxW} × ${pxH} px` : '';
  };

  const fitCropWrap = () => {
    if (!naturalW || !naturalH || els.cropBackdrop.hidden) return;
    const availW = Math.max(120, els.cropStage.clientWidth - 56);
    const availH = Math.max(120, els.cropStage.clientHeight - 56);
    const scale = Math.min(availW / naturalW, availH / naturalH);
    const w = Math.floor(naturalW * scale);
    const h = Math.floor(naturalH * scale);
    els.cropCanvasWrap.style.width = `${w}px`;
    els.cropCanvasWrap.style.height = `${h}px`;
  };

  window.addEventListener('resize', fitCropWrap);

  const loadSourceUrl = (url) => {
    return new Promise((resolve, reject) => {
      els.cropImg.onload = () => {
        naturalW = els.cropImg.naturalWidth;
        naturalH = els.cropImg.naturalHeight;
        rect = { x: 0, y: 0, w: 1, h: 1 };
        fitCropWrap();
        renderBox();
        resolve();
      };
      els.cropImg.onerror = reject;
      els.cropImg.src = url;
    });
  };

  const closeCropper = () => {
    els.cropBackdrop.hidden = true;
    if (sourceBlobUrl) {
      URL.revokeObjectURL(sourceBlobUrl);
      sourceBlobUrl = null;
    }
  };

  els.editorCropBtn.addEventListener('click', async () => {
    setBusy('Ouverture de la photo…');
    try {
      let blob = state.pendingImageBlob;
      if (!blob && state.editingId) {
        const art = state.catalogue.artworks.find((a) => a.id === state.editingId);
        const main = art ? getMainImage(art) : null;
        if (main?.localFull) {
          const r = await fetch(main.localFull);
          blob = await r.blob();
        } else if (main?.driveFileId && state.mode === 'drive') {
          const r = await driveFetch(`${DRIVE_API}/files/${main.driveFileId}?alt=media`);
          blob = await r.blob();
        }
      }
      if (!blob) throw new Error('Aucune photo à recadrer.');
      if (sourceBlobUrl) URL.revokeObjectURL(sourceBlobUrl);
      sourceBlobUrl = URL.createObjectURL(blob);
      await loadSourceUrl(sourceBlobUrl);
      els.cropBackdrop.hidden = false;
      requestAnimationFrame(fitCropWrap);
    } catch (err) {
      showToast(err.message || 'Impossible d’ouvrir cette photo.');
    } finally {
      setBusy(null);
    }
  });

  els.cropResetBtn.addEventListener('click', () => {
    rect = { x: 0, y: 0, w: 1, h: 1 };
    renderBox();
  });

  els.cropRotateBtn.addEventListener('click', async () => {
    if (!naturalW || !naturalH) return;
    const canvas = document.createElement('canvas');
    canvas.width = naturalH;
    canvas.height = naturalW;
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(els.cropImg, -naturalW / 2, -naturalH / 2);
    const rotatedBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94));
    if (sourceBlobUrl) URL.revokeObjectURL(sourceBlobUrl);
    sourceBlobUrl = URL.createObjectURL(rotatedBlob);
    await loadSourceUrl(sourceBlobUrl);
  });

  els.cropCancelBtn.addEventListener('click', closeCropper);

  els.cropApplyBtn.addEventListener('click', async () => {
    setBusy('Application du recadrage…');
    try {
      const sx = Math.round(rect.x * naturalW);
      const sy = Math.round(rect.y * naturalH);
      const sw = Math.max(10, Math.round(rect.w * naturalW));
      const sh = Math.max(10, Math.round(rect.h * naturalH));

      const maxDim = CONFIG.IMAGE_MAX_DIM;
      let dw = sw;
      let dh = sh;
      if (dw > maxDim || dh > maxDim) {
        if (dw >= dh) {
          dh = Math.round((dh * maxDim) / dw);
          dw = maxDim;
        } else {
          dw = Math.round((dw * maxDim) / dh);
          dh = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = dw;
      canvas.height = dh;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, dw, dh);
      ctx.drawImage(els.cropImg, sx, sy, sw, sh, 0, 0, dw, dh);

      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', CONFIG.IMAGE_JPEG_QUALITY)
      );
      state.pendingImageBlob = blob;
      if (state.pendingImagePreviewUrl) URL.revokeObjectURL(state.pendingImagePreviewUrl);
      state.pendingImagePreviewUrl = URL.createObjectURL(blob);
      els.editorPhotoImg.src = state.pendingImagePreviewUrl;
      els.editorPhotoImg.hidden = false;
      els.editorPhotoPlaceholder.hidden = true;
      els.editorPhotoInfo.textContent = `Recadrée : ${dw} × ${dh} px (${Math.round(blob.size / 1024)} Ko)`;
      closeCropper();
      showToast('Photo recadrée ! Pense à enregistrer.');
    } catch {
      showToast('Erreur lors du recadrage.');
    } finally {
      setBusy(null);
    }
  });

  // Interaction glisser / redimensionner (souris & tactile)
  let drag = null;
  const MIN = 0.08;

  els.cropBox.addEventListener('pointerdown', (e) => {
    const handle = e.target.dataset.handle || 'move';
    const imgRect = els.cropImg.getBoundingClientRect();
    if (!imgRect.width || !imgRect.height) return;
    drag = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      imgW: imgRect.width,
      imgH: imgRect.height,
      orig: { ...rect }
    };
    els.cropBox.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  els.cropBox.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.startX) / drag.imgW;
    const dy = (e.clientY - drag.startY) / drag.imgH;
    const o = drag.orig;
    let { x, y, w, h } = o;

    if (drag.handle === 'move') {
      x = Math.max(0, Math.min(1 - w, o.x + dx));
      y = Math.max(0, Math.min(1 - h, o.y + dy));
    } else {
      if (drag.handle.includes('w')) {
        const nextX = Math.max(0, Math.min(o.x + o.w - MIN, o.x + dx));
        w = o.w + (o.x - nextX);
        x = nextX;
      }
      if (drag.handle.includes('e')) {
        w = Math.max(MIN, Math.min(1 - o.x, o.w + dx));
      }
      if (drag.handle.includes('n')) {
        const nextY = Math.max(0, Math.min(o.y + o.h - MIN, o.y + dy));
        h = o.h + (o.y - nextY);
        y = nextY;
      }
      if (drag.handle.includes('s')) {
        h = Math.max(MIN, Math.min(1 - o.y, o.h + dy));
      }
    }

    rect = { x, y, w, h };
    renderBox();
  });

  const endDrag = () => {
    drag = null;
  };
  els.cropBox.addEventListener('pointerup', endDrag);
  els.cropBox.addEventListener('pointercancel', endDrag);
}

bindEvents();
const isLocalDev = ['localhost', '127.0.0.1'].includes(window.location.hostname);
if (isLocalDev) {
  els.demoBtn.hidden = false;
  const demoHint = document.getElementById('demo-hint');
  if (demoHint) demoHint.hidden = false;
}
if (new URLSearchParams(window.location.search).get('demo') === '1') {
  startDemoMode();
}
