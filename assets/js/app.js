/**
 * Cuervo.fr — Galerie d'art contemporaine Mobile-First
 * Navigation multi-vues (Accueil / Galerie / À propos / Contact),
 * tiroir de filtres tactile, visionneuse plein écran (swipe, pinch-to-zoom,
 * double-tap, swipe-down, fiche rétractable), View Transitions et partage natif.
 */

const STATUS_LABELS = {
  available: 'Disponible',
  sold: 'Vendu',
  reserved: 'Réservé',
  private: 'Collection privée'
};

const SORT_OPTIONS = [
  { id: 'order', label: 'Ordre galerie' },
  { id: 'newest', label: 'Plus récentes' },
  { id: 'oldest', label: 'Plus anciennes' },
  { id: 'largest', label: 'Grands formats' },
  { id: 'smallest', label: 'Petits formats' }
];

const DEFAULT_FILTERS = {
  series: 'all',
  availability: 'all', // all | available | sold
  support: 'all',
  search: '',
  sort: 'order'
};

const state = {
  site: null,
  artworks: [],
  seriesById: new Map(),
  supports: [],
  route: 'home',
  scrollByRoute: { home: 0, gallery: 0, about: 0, contact: 0 },
  viewMode: 'grid', // grid | large
  columnCount: 0,
  filters: { ...DEFAULT_FILTERS },
  draftFilters: { ...DEFAULT_FILTERS },
  filtered: [],
  viewerList: [], // Liste courante affichée dans la visionneuse (accueil, carrousel ou galerie)
  viewer: {
    open: false,
    index: -1,
    activeImageIdx: 0,
    scale: 1,
    x: 0,
    y: 0,
    returnFocusEl: null,
    prevHash: '#/'
  }
};

const els = {
  header: document.getElementById('site-header'),
  brandName: document.getElementById('brand-name'),
  headerSearchBtn: document.getElementById('header-search-btn'),
  searchDrawer: document.getElementById('search-drawer'),
  searchInput: document.getElementById('global-search-input'),
  searchClear: document.getElementById('search-clear-btn'),
  searchCancel: document.getElementById('search-cancel-btn'),
  views: {
    home: document.getElementById('view-home'),
    gallery: document.getElementById('view-gallery'),
    about: document.getElementById('view-about'),
    contact: document.getElementById('view-contact')
  },
  // Home
  heroArtBtn: document.getElementById('hero-art-btn'),
  heroArtFrame: document.getElementById('hero-art-frame'),
  heroArtImg: document.getElementById('hero-art-img'),
  heroArtCaption: document.getElementById('hero-art-caption'),
  homeTitle: document.getElementById('home-title'),
  homeMeta: document.getElementById('home-meta'),
  homeSeriesCards: document.getElementById('home-series-cards'),
  homeRecentCarousel: document.getElementById('home-recent-carousel'),
  homeTeaserQuote: document.getElementById('home-teaser-quote'),
  // Gallery
  desktopSeriesPills: document.getElementById('desktop-series-pills'),
  openFiltersBtn: document.getElementById('open-filters-btn'),
  filterBadge: document.getElementById('filter-badge'),
  galleryCount: document.getElementById('gallery-count'),
  viewModeBtn: document.getElementById('view-mode-btn'),
  viewModeLabel: document.getElementById('view-mode-label'),
  viewModeIconGrid: document.getElementById('view-mode-icon-grid'),
  viewModeIconSingle: document.getElementById('view-mode-icon-single'),
  activeChips: document.getElementById('active-chips'),
  seriesBanner: document.getElementById('series-banner'),
  seriesBannerPeriod: document.getElementById('series-banner-period'),
  seriesBannerDesc: document.getElementById('series-banner-desc'),
  galleryGrid: document.getElementById('gallery-grid'),
  emptyState: document.getElementById('empty-state'),
  emptyResetBtn: document.getElementById('empty-reset-btn'),
  // About & Contact
  aboutPortraitCol: document.getElementById('about-portrait-col'),
  artistPortrait: document.getElementById('artist-portrait'),
  bioParagraphs: document.getElementById('bio-paragraphs'),
  seriesTimeline: document.getElementById('series-timeline'),
  contactMailto: document.getElementById('contact-mailto'),
  copyEmailBtn: document.getElementById('copy-email-btn'),
  copyFeedback: document.getElementById('copy-feedback'),
  shareSiteBtn: document.getElementById('share-site-btn'),
  footerYear: document.getElementById('footer-year'),
  footerEmail: document.getElementById('footer-email'),
  // Filter Sheet
  filterBackdrop: document.getElementById('filter-backdrop'),
  filterSheet: document.getElementById('filter-sheet'),
  filterGrab: document.getElementById('filter-sheet-grab'),
  filterCloseBtn: document.getElementById('filter-close-btn'),
  sheetSeriesChips: document.getElementById('sheet-series-chips'),
  sheetStatusChips: document.getElementById('sheet-status-chips'),
  sheetSupportChips: document.getElementById('sheet-support-chips'),
  sheetSortChips: document.getElementById('sheet-sort-chips'),
  sheetResetBtn: document.getElementById('sheet-reset-btn'),
  sheetApplyBtn: document.getElementById('sheet-apply-btn'),
  // Viewer
  viewer: document.getElementById('viewer'),
  vwCounter: document.getElementById('vw-counter'),
  vwZoomOut: document.getElementById('vw-zoom-out'),
  vwZoomIn: document.getElementById('vw-zoom-in'),
  vwZoomLabel: document.getElementById('vw-zoom-label'),
  vwShareBtn: document.getElementById('vw-share-btn'),
  vwCloseBtn: document.getElementById('vw-close-btn'),
  vwStage: document.getElementById('vw-stage'),
  vwPrev: document.getElementById('vw-prev'),
  vwNext: document.getElementById('vw-next'),
  vwImage: document.getElementById('vw-image'),
  vwLoader: document.getElementById('vw-loader'),
  vwGestureHint: document.getElementById('vw-gesture-hint'),
  vwSheet: document.getElementById('vw-sheet'),
  vwSheetHandle: document.getElementById('vw-sheet-handle'),
  vwMiniDot: document.getElementById('vw-mini-dot'),
  vwMiniTitle: document.getElementById('vw-mini-title'),
  vwMiniMeta: document.getElementById('vw-mini-meta'),
  vwStatusLine: document.getElementById('vw-status-line'),
  vwTitle: document.getElementById('vw-title'),
  vwSeries: document.getElementById('vw-series'),
  vwSpecs: document.getElementById('vw-specs'),
  vwPrice: document.getElementById('vw-price'),
  vwDescription: document.getElementById('vw-description'),
  vwDetailsThumbs: document.getElementById('vw-details-thumbs'),
  vwInquire: document.getElementById('vw-inquire'),
  vwSheetShare: document.getElementById('vw-sheet-share'),
  vwRef: document.getElementById('vw-ref'),
  toast: document.getElementById('toast')
};

const priceFormatter = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0
});

let toastTimer;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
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

function formatDimensions(art) {
  if (!art.widthCm || !art.heightCm) return '';
  return `${art.widthCm} × ${art.heightCm} cm`;
}

function statusLabel(status) {
  return STATUS_LABELS[status] || 'Disponible';
}

function areaOf(art) {
  return art.widthCm && art.heightCm ? art.widthCm * art.heightCm : 0;
}

function withViewTransition(fn) {
  if (typeof document.startViewTransition === 'function') {
    try {
      document.startViewTransition(fn);
      return;
    } catch {
      // Fallback immédiat
    }
  }
  fn();
}

function getColumnCount() {
  if (state.viewMode === 'large') {
    return window.innerWidth >= 840 ? 2 : 1;
  }
  const w = els.galleryGrid.clientWidth || window.innerWidth;
  if (w >= 1180) return 4;
  if (w >= 820) return 3;
  return 2;
}

function filterArtworks(filters) {
  const q = normalizeText(filters.search.trim());
  let list = state.artworks.filter((art) => {
    if (filters.series !== 'all' && art.series !== filters.series) return false;
    if (filters.availability === 'available' && art.status !== 'available') return false;
    if (filters.availability === 'sold' && art.status !== 'sold') return false;
    if (filters.support !== 'all' && art.support !== filters.support) return false;
    if (q) {
      const seriesLabel = state.seriesById.get(art.series)?.label || '';
      const haystack = normalizeText(
        [
          art.title,
          art.reference,
          art.technique,
          art.support,
          seriesLabel,
          art.year,
          `${art.widthCm}x${art.heightCm}`,
          `${art.widthCm} × ${art.heightCm}`,
          art.description,
          ...(art.tags || [])
        ].join(' ')
      );
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  if (filters.sort === 'newest') {
    list = [...list].sort((a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, 'fr'));
  } else if (filters.sort === 'oldest') {
    list = [...list].sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.title.localeCompare(b.title, 'fr'));
  } else if (filters.sort === 'largest') {
    list = [...list].sort((a, b) => areaOf(b) - areaOf(a));
  } else if (filters.sort === 'smallest') {
    list = [...list].sort((a, b) => areaOf(a) - areaOf(b));
  }
  return list;
}

function countActiveFilters(f) {
  let n = 0;
  if (f.series !== 'all') n += 1;
  if (f.availability !== 'all') n += 1;
  if (f.support !== 'all') n += 1;
  if (f.sort !== 'order') n += 1;
  if (f.search.trim()) n += 1;
  return n;
}

/* ==========================================================================
   Initialisation
   ========================================================================== */

async function init() {
  els.footerYear.textContent = new Date().getFullYear();

  window.addEventListener(
    'scroll',
    () => {
      els.header.classList.toggle('scrolled', window.scrollY > 8);
    },
    { passive: true }
  );

  try {
    const res = await fetch('data.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    state.site = data.site || {};
    state.artworks = Array.isArray(data.artworks) ? data.artworks : [];
    state.seriesById = new Map((state.site.series || []).map((s) => [s.id, s]));
    state.supports = [...new Set(state.artworks.map((a) => a.support).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'fr')
    );

    renderSiteBasics();
    renderHome();
    renderAboutAndContact();
    renderDesktopSeriesPills();
    bindEvents();
    handleHashChange({ initial: true });
  } catch (err) {
    console.error('Impossible de charger data.json :', err);
    els.views.home.innerHTML =
      '<div style="padding:64px 24px;text-align:center;color:#787269;">Le catalogue est momentanément indisponible.</div>';
  }
}

function renderSiteBasics() {
  const { artistName = 'Cuervo', email = 'bea@cuervo.fr' } = state.site;
  els.brandName.textContent = artistName;
  els.homeTitle.textContent = artistName;
  document.title = `${artistName} — Peintures & Techniques mixtes`;
  els.contactMailto.textContent = email;
  els.contactMailto.href = `mailto:${email}`;
  els.footerEmail.textContent = email;
  els.footerEmail.href = `mailto:${email}`;
}

/* ==========================================================================
   Routage par hash (multi-vues sans rechargement)
   ========================================================================== */

function parseHash(rawHash) {
  const hash = rawHash || '#/';
  // Compatibilité avec l'ancien format #oeuvre=REF
  if (hash.startsWith('#oeuvre=')) {
    return { view: 'artwork', ref: decodeURIComponent(hash.slice('#oeuvre='.length)) };
  }
  if (hash.startsWith('#/oeuvre/')) {
    return { view: 'artwork', ref: decodeURIComponent(hash.slice('#/oeuvre/'.length)) };
  }
  if (hash.startsWith('#/galerie')) {
    const qIdx = hash.indexOf('?');
    const params = qIdx >= 0 ? new URLSearchParams(hash.slice(qIdx + 1)) : new URLSearchParams();
    return { view: 'gallery', serie: params.get('serie') };
  }
  if (hash === '#/a-propos') return { view: 'about' };
  if (hash === '#/contact') return { view: 'contact' };
  return { view: 'home' };
}

function navigateTo(route, { serie = null } = {}) {
  state.scrollByRoute[state.route] = window.scrollY;
  let targetHash = '#/';
  if (route === 'gallery') {
    targetHash = serie && serie !== 'all' ? `#/galerie?serie=${encodeURIComponent(serie)}` : '#/galerie';
  } else if (route === 'about') {
    targetHash = '#/a-propos';
  } else if (route === 'contact') {
    targetHash = '#/contact';
  }

  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
  } else {
    showView(route, { serie });
  }
}

function showView(route, { serie = null, restoreScroll = false } = {}) {
  const changed = state.route !== route;
  state.route = route;

  if (route === 'gallery' && serie !== null) {
    state.filters.series = serie || 'all';
  }

  const updateDom = () => {
    for (const [key, section] of Object.entries(els.views)) {
      section.hidden = key !== route;
    }
    document.querySelectorAll('[data-route]').forEach((link) => {
      link.classList.toggle('active', link.dataset.route === route);
    });
    if (route === 'gallery') {
      updateGallery();
    }
  };

  if (changed && !restoreScroll) {
    withViewTransition(updateDom);
  } else {
    updateDom();
  }

  if (restoreScroll) {
    window.scrollTo({ top: state.scrollByRoute[route] || 0, behavior: 'instant' });
  } else if (changed) {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

function handleHashChange({ initial = false } = {}) {
  const parsed = parseHash(window.location.hash);

  if (parsed.view === 'artwork') {
    if (initial) {
      showView('gallery');
    }
    const sourceList = state.filtered.length ? state.filtered : state.artworks;
    let idx = sourceList.findIndex((a) => a.reference === parsed.ref || a.id === parsed.ref);
    let list = sourceList;
    if (idx < 0) {
      idx = state.artworks.findIndex((a) => a.reference === parsed.ref || a.id === parsed.ref);
      list = state.artworks;
    }
    if (idx >= 0) {
      openViewer(list, idx, { pushHash: false });
    } else {
      showView('home');
    }
    return;
  }

  if (state.viewer.open) {
    closeViewer({ updateHash: false });
  }

  showView(parsed.view, {
    serie: parsed.serie,
    restoreScroll: !initial && parsed.view === 'gallery' && !parsed.serie
  });
}

/* ==========================================================================
   VUE 1 : ACCUEIL
   ========================================================================== */

function renderHome() {
  const years = state.artworks.map((a) => a.year).filter(Boolean);
  const yearRange = years.length ? `${Math.min(...years)} – ${Math.max(...years)}` : '';
  const availableCount = state.artworks.filter((a) => a.status === 'available').length;
  els.homeMeta.textContent = [`${state.artworks.length} œuvres`, yearRange, `${availableCount} disponibles`]
    .filter(Boolean)
    .join('  ·  ');

  // Œuvre phare (heroArtworkId explicite > featured legacy > œuvre la plus récente)
  const heroArt =
    (state.site.heroArtworkId
      ? state.artworks.find((a) => a.id === state.site.heroArtworkId)
      : null) ||
    state.artworks.find((a) => a.featured) ||
    state.artworks[0];
  if (heroArt) {
    const ratio = heroArt.image.width && heroArt.image.height
      ? `${heroArt.image.width} / ${heroArt.image.height}`
      : '1 / 1';
    els.heroArtFrame.style.aspectRatio = ratio;
    els.heroArtFrame.style.backgroundColor = heroArt.image.dominantColor || '#f1eee7';
    els.heroArtImg.src = heroArt.image.full;
    els.heroArtImg.srcset = `${heroArt.image.thumb} 500w, ${heroArt.image.full} 1600w`;
    els.heroArtImg.sizes = '(max-width: 720px) 92vw, 460px';
    els.heroArtImg.alt = heroArt.title;
    els.heroArtCaption.textContent = [heroArt.title, formatDimensions(heroArt), heroArt.year]
      .filter(Boolean)
      .join(' · ');
    els.heroArtBtn.addEventListener('click', () => {
      openViewer(state.artworks, state.artworks.indexOf(heroArt));
    });
  }

  // Cartes visuelles des 2 séries (sans répéter l'œuvre hero)
  const seriesHtml = (state.site.series || [])
    .map((s) => {
      const list = state.artworks.filter((a) => a.series === s.id);
      if (!list.length) return '';
      const cover =
        list.find((a) => a.featured && a !== heroArt) ||
        list.find((a) => a !== heroArt) ||
        list[0];
      return `
        <a class="series-card" href="#/galerie?serie=${encodeURIComponent(s.id)}" data-series-link="${escapeHtml(s.id)}">
          <div class="series-card-cover" style="background-color:${escapeHtml(cover.image.dominantColor || '#f1eee7')}">
            <img src="${escapeHtml(cover.image.thumb)}" alt="${escapeHtml(s.label)}" loading="lazy" decoding="async" />
          </div>
          <div class="series-card-body">
            <div class="series-card-period">${escapeHtml(s.period || '')}</div>
            <h3 class="series-card-title">${escapeHtml(s.label)}</h3>
            <p class="series-card-desc">${escapeHtml(s.description || '')}</p>
            <span class="series-card-count">${list.length} œuvres →</span>
          </div>
        </a>`;
    })
    .join('');
  els.homeSeriesCards.innerHTML = seriesHtml;

  // Carrousel horizontal des 10 œuvres récentes
  const recentList = state.artworks.slice(0, 10);
  els.homeRecentCarousel.innerHTML = recentList
    .map(
      (art, i) => `
      <button type="button" class="carousel-card" data-recent-idx="${i}">
        <div class="carousel-frame" style="background-color:${escapeHtml(art.image.dominantColor || '#f1eee7')}">
          <img src="${escapeHtml(art.image.thumb)}" alt="${escapeHtml(art.title)}" loading="lazy" decoding="async" />
        </div>
        <h3 class="carousel-title">${escapeHtml(art.title)}</h3>
        <span class="carousel-meta">${escapeHtml([formatDimensions(art), art.year].filter(Boolean).join(' · '))}</span>
      </button>`
    )
    .join('');

  els.homeRecentCarousel.querySelectorAll('.carousel-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      openViewer(recentList, Number.parseInt(btn.dataset.recentIdx, 10));
    });
  });

  // Citation d'introduction issue de la bio
  const firstBio = (state.site.bio || [])[0] || '';
  els.homeTeaserQuote.textContent = firstBio ? `« ${firstBio} »` : '';
}

/* ==========================================================================
   VUE 2 : GALERIE (sans scroll infini)
   ========================================================================== */

function renderDesktopSeriesPills() {
  const counts = new Map();
  for (const a of state.artworks) counts.set(a.series, (counts.get(a.series) || 0) + 1);
  const pills = [
    { id: 'all', label: 'Toutes', count: state.artworks.length },
    ...(state.site.series || [])
      .filter((s) => counts.get(s.id))
      .map((s) => ({ id: s.id, label: s.label, count: counts.get(s.id) }))
  ];
  els.desktopSeriesPills.innerHTML = pills
    .map(
      (p) => `
      <button type="button" class="pill" role="tab" data-series="${escapeHtml(p.id)}" aria-selected="${p.id === state.filters.series}">
        <span>${escapeHtml(p.label)}</span>
        <span class="pill-count">${p.count}</span>
      </button>`
    )
    .join('');
}

function updateGallery() {
  state.filtered = filterArtworks(state.filters);

  // Mise à jour puces desktop
  els.desktopSeriesPills.querySelectorAll('.pill').forEach((p) => {
    p.setAttribute('aria-selected', String(p.dataset.series === state.filters.series));
  });

  // Badge filtre actif
  const activeCount = countActiveFilters(state.filters);
  els.filterBadge.hidden = activeCount === 0;
  els.filterBadge.textContent = String(activeCount);

  els.galleryCount.textContent =
    state.filtered.length === 1 ? '1 œuvre' : `${state.filtered.length} œuvres`;

  // Puces actives supprimables
  renderActiveChips();

  // Bandeau série
  const sObj = state.filters.series !== 'all' ? state.seriesById.get(state.filters.series) : null;
  if (sObj) {
    els.seriesBanner.hidden = false;
    els.seriesBannerPeriod.textContent = sObj.period || '';
    els.seriesBannerDesc.textContent = sObj.description || '';
  } else {
    els.seriesBanner.hidden = true;
  }

  renderGalleryGrid();
}

function renderActiveChips() {
  const chips = [];
  const f = state.filters;
  if (f.series !== 'all') {
    chips.push({ key: 'series', label: state.seriesById.get(f.series)?.label || f.series });
  }
  if (f.availability === 'available') chips.push({ key: 'availability', label: 'Disponibles' });
  if (f.availability === 'sold') chips.push({ key: 'availability', label: 'Vendues' });
  if (f.support !== 'all') chips.push({ key: 'support', label: f.support });
  if (f.sort !== 'order') {
    chips.push({ key: 'sort', label: SORT_OPTIONS.find((o) => o.id === f.sort)?.label || f.sort });
  }
  if (f.search.trim()) chips.push({ key: 'search', label: `« ${f.search.trim()} »` });

  if (!chips.length) {
    els.activeChips.hidden = true;
    els.activeChips.innerHTML = '';
    return;
  }

  els.activeChips.hidden = false;
  els.activeChips.innerHTML =
    chips
      .map(
        (c) => `<button type="button" class="active-chip" data-clear-key="${c.key}">${escapeHtml(c.label)} <span aria-hidden="true">×</span></button>`
      )
      .join('') +
    '<button type="button" class="active-chip active-chip-reset" data-clear-key="all">Tout effacer</button>';
}

function createGalleryCard(art, idx, isLarge) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'artwork-card';
  const status = art.status || 'available';
  const ratio = art.image.width && art.image.height ? `${art.image.width} / ${art.image.height}` : '1 / 1';
  const dim = formatDimensions(art);
  const metaLeft = [dim, art.year].filter(Boolean).join(' · ');

  let rightMeta = '';
  if (state.site.showPrices) {
    if (status === 'sold') rightMeta = '<span class="artwork-price is-sold">Vendu</span>';
    else if (typeof art.price === 'number') rightMeta = `<span class="artwork-price">${priceFormatter.format(art.price)}</span>`;
    else rightMeta = '<span class="artwork-price">Sur demande</span>';
  } else if (status !== 'available') {
    rightMeta = `<span class="artwork-price ${status === 'sold' ? 'is-sold' : ''}">${escapeHtml(statusLabel(status))}</span>`;
  }

  const isPriority = idx < 4;
  const imgAttrs = isLarge
    ? `src="${escapeHtml(art.image.full)}" srcset="${escapeHtml(art.image.thumb)} 500w, ${escapeHtml(art.image.full)} 1600w" sizes="(max-width: 840px) 94vw, 48vw"`
    : `src="${escapeHtml(art.image.thumb)}"`;

  btn.setAttribute('aria-label', `${art.title} (${dim || 'sans dimensions'}, ${statusLabel(status)})`);
  btn.innerHTML = `
    <div class="artwork-frame" style="aspect-ratio:${ratio};background-color:${escapeHtml(art.image.dominantColor || '#f1eee7')}">
      <img
        ${imgAttrs}
        alt="${escapeHtml(art.title)}"
        width="${art.image.width}"
        height="${art.image.height}"
        loading="${isPriority ? 'eager' : 'lazy'}"
        decoding="async"
        ${isPriority ? 'fetchpriority="high"' : ''}
      />
    </div>
    <div class="artwork-caption">
      <div class="artwork-title-row">
        <h3 class="artwork-title">${escapeHtml(art.title)}</h3>
        <span class="status-dot status-${escapeHtml(status)}" title="${escapeHtml(statusLabel(status))}" aria-hidden="true"></span>
      </div>
      <div class="artwork-meta">
        <span>${escapeHtml(metaLeft)}</span>
        ${rightMeta}
      </div>
    </div>`;

  const img = btn.querySelector('img');
  if (img.complete) img.classList.add('loaded');
  else {
    img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
    img.addEventListener('error', () => img.classList.add('loaded'), { once: true });
  }

  // Précharge la HD au survol / toucher pour ouverture instantanée
  const preloadFull = () => {
    const pre = new Image();
    pre.src = art.image.full;
  };
  btn.addEventListener('pointerenter', preloadFull, { once: true });
  btn.addEventListener('touchstart', preloadFull, { once: true, passive: true });
  btn.addEventListener('click', () => openViewer(state.filtered, idx));
  return btn;
}

function renderGalleryGrid() {
  const list = state.filtered;
  if (!list.length) {
    els.galleryGrid.innerHTML = '';
    els.emptyState.hidden = false;
    return;
  }

  els.emptyState.hidden = true;
  const cols = getColumnCount();
  state.columnCount = cols;
  const isLarge = state.viewMode === 'large';

  const colEls = [];
  const colHeights = new Array(cols).fill(0);
  const frag = document.createDocumentFragment();
  for (let c = 0; c < cols; c += 1) {
    const col = document.createElement('div');
    col.className = 'masonry-column';
    colEls.push(col);
    frag.appendChild(col);
  }

  list.forEach((art, idx) => {
    let shortest = 0;
    for (let c = 1; c < cols; c += 1) {
      if (colHeights[c] < colHeights[shortest]) shortest = c;
    }
    colEls[shortest].appendChild(createGalleryCard(art, idx, isLarge));
    const ratio = art.image.width && art.image.height ? art.image.height / art.image.width : 1;
    colHeights[shortest] += ratio + 0.25;
  });

  els.galleryGrid.innerHTML = '';
  els.galleryGrid.appendChild(frag);
}

/* ==========================================================================
   VUES 3 & 4 : À PROPOS & CONTACT
   ========================================================================== */

function renderAboutAndContact() {
  const { portrait, bio = [], series = [] } = state.site;
  if (portrait) els.artistPortrait.src = portrait;
  else els.aboutPortraitCol.hidden = true;

  els.bioParagraphs.innerHTML = bio.map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  els.seriesTimeline.innerHTML = series
    .map(
      (s) => `
      <div class="timeline-item">
        <div class="timeline-period">${escapeHtml(s.period || '')}</div>
        <h3>${escapeHtml(s.label)}</h3>
        <p>${escapeHtml(s.description || '')}</p>
        <a href="#/galerie?serie=${encodeURIComponent(s.id)}" class="text-link">Voir la série →</a>
      </div>`
    )
    .join('');
}

/* ==========================================================================
   Bottom Sheet de filtres
   ========================================================================== */

function openFilterSheet() {
  state.draftFilters = { ...state.filters };
  renderFilterSheet();
  els.filterBackdrop.hidden = false;
  document.body.classList.add('no-scroll');
}

function closeFilterSheet() {
  els.filterBackdrop.hidden = true;
  els.filterSheet.style.transform = '';
  if (!state.viewer.open) document.body.classList.remove('no-scroll');
}

function renderFilterSheet() {
  const d = state.draftFilters;
  const counts = new Map();
  for (const a of state.artworks) counts.set(a.series, (counts.get(a.series) || 0) + 1);

  const seriesChoices = [
    { id: 'all', label: `Toutes (${state.artworks.length})` },
    ...(state.site.series || [])
      .filter((s) => counts.get(s.id))
      .map((s) => ({ id: s.id, label: `${s.label} (${counts.get(s.id)})` }))
  ];
  els.sheetSeriesChips.innerHTML = seriesChoices
    .map(
      (c) => `<button type="button" class="sheet-chip" data-filter-group="series" data-value="${escapeHtml(c.id)}" aria-pressed="${d.series === c.id}">${escapeHtml(c.label)}</button>`
    )
    .join('');

  const availChoices = [
    { id: 'all', label: 'Toutes' },
    { id: 'available', label: 'Disponibles' },
    { id: 'sold', label: 'Vendues' }
  ];
  els.sheetStatusChips.innerHTML = availChoices
    .map(
      (c) => `<button type="button" class="sheet-chip" data-filter-group="availability" data-value="${c.id}" aria-pressed="${d.availability === c.id}">${c.label}</button>`
    )
    .join('');

  const supportChoices = [{ id: 'all', label: 'Tous' }, ...state.supports.map((s) => ({ id: s, label: s }))];
  els.sheetSupportChips.innerHTML = supportChoices
    .map(
      (c) => `<button type="button" class="sheet-chip" data-filter-group="support" data-value="${escapeHtml(c.id)}" aria-pressed="${d.support === c.id}">${escapeHtml(c.label)}</button>`
    )
    .join('');

  els.sheetSortChips.innerHTML = SORT_OPTIONS.map(
    (c) => `<button type="button" class="sheet-chip" data-filter-group="sort" data-value="${c.id}" aria-pressed="${d.sort === c.id}">${c.label}</button>`
  ).join('');

  const previewCount = filterArtworks(d).length;
  els.sheetApplyBtn.textContent =
    previewCount === 1 ? 'Voir 1 œuvre' : `Voir les ${previewCount} œuvres`;
}

/* ==========================================================================
   Visionneuse plein écran tactile (gestes complets)
   ========================================================================== */

function getViewerImages(art) {
  const imgs = [{ full: art.image.full, thumb: art.image.thumb }];
  if (Array.isArray(art.details)) {
    for (const d of art.details) imgs.push(d);
  }
  return imgs;
}

function applyViewerTransform({ immediate = false } = {}) {
  els.vwImage.classList.toggle('no-transition', immediate);
  const { scale, x, y } = state.viewer;
  els.vwImage.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  els.vwStage.classList.toggle('is-zoomed', scale > 1.01);
  els.vwZoomLabel.textContent = `${Math.round(scale * 100)} %`;
}

function resetZoom() {
  state.viewer.scale = 1;
  state.viewer.x = 0;
  state.viewer.y = 0;
  els.vwImage.style.opacity = '';
  els.viewer.style.backgroundColor = '';
  applyViewerTransform();
}

function setZoom(nextScale) {
  const clamped = Math.max(1, Math.min(4, nextScale));
  state.viewer.scale = clamped;
  if (clamped === 1) {
    state.viewer.x = 0;
    state.viewer.y = 0;
  }
  applyViewerTransform();
}

function preloadNeighbors() {
  const list = state.viewerList;
  if (list.length < 2) return;
  const idx = state.viewer.index;
  for (const delta of [-1, 1]) {
    const neighbor = list[(idx + delta + list.length) % list.length];
    if (neighbor?.image?.full) {
      const pre = new Image();
      pre.src = neighbor.image.full;
    }
  }
}

function openViewer(list, index, { pushHash = true } = {}) {
  if (!list.length || index < 0 || index >= list.length) return;
  state.viewerList = list;
  state.viewer.open = true;
  state.viewer.index = index;
  state.viewer.activeImageIdx = 0;
  state.viewer.returnFocusEl = document.activeElement;
  if (pushHash) {
    state.viewer.prevHash = window.location.hash || '#/';
  }

  els.vwSheet.classList.remove('expanded');
  els.vwSheetHandle.setAttribute('aria-expanded', 'false');
  els.viewer.hidden = false;
  document.body.classList.add('no-scroll');

  renderViewer();

  // Indice gestuel affiché une seule fois sur appareil tactile
  if (window.matchMedia('(pointer: coarse)').matches && !localStorage.getItem('cuervo_gesture_hint')) {
    els.vwGestureHint.hidden = false;
    localStorage.setItem('cuervo_gesture_hint', '1');
    setTimeout(() => {
      els.vwGestureHint.hidden = true;
    }, 3400);
  }

  els.vwCloseBtn.focus({ preventScroll: true });
}

function closeViewer({ updateHash = true } = {}) {
  if (!state.viewer.open) return;
  state.viewer.open = false;
  els.viewer.hidden = true;
  els.vwGestureHint.hidden = true;
  document.body.classList.remove('no-scroll');
  resetZoom();

  if (updateHash && (window.location.hash.startsWith('#/oeuvre/') || window.location.hash.startsWith('#oeuvre='))) {
    history.replaceState(null, '', state.viewer.prevHash || '#/');
  }
  state.viewer.returnFocusEl?.focus?.({ preventScroll: true });
}

function stepViewer(delta) {
  const len = state.viewerList.length;
  if (!len) return;
  state.viewer.index = (state.viewer.index + delta + len) % len;
  state.viewer.activeImageIdx = 0;
  state.viewer.scale = 1;
  state.viewer.x = 0;
  state.viewer.y = 0;
  renderViewer();
}

function renderViewer() {
  const art = state.viewerList[state.viewer.index];
  if (!art) return;

  resetZoom();
  const imgs = getViewerImages(art);
  const currentImg = imgs[state.viewer.activeImageIdx] || imgs[0];

  els.vwCounter.textContent = `${state.viewer.index + 1} / ${state.viewerList.length}`;
  els.vwImage.classList.add('is-loading');
  els.vwLoader.classList.add('active');
  els.vwImage.alt = art.title;

  const preload = new Image();
  preload.onload = () => {
    if (state.viewerList[state.viewer.index]?.id !== art.id) return;
    els.vwImage.src = currentImg.full;
    els.vwImage.classList.remove('is-loading');
    els.vwLoader.classList.remove('active');
  };
  preload.onerror = () => {
    els.vwImage.src = currentImg.thumb;
    els.vwImage.classList.remove('is-loading');
    els.vwLoader.classList.remove('active');
  };
  preload.src = currentImg.full;

  const status = art.status || 'available';
  const dim = formatDimensions(art);
  els.vwMiniDot.className = `status-dot status-${status}`;
  els.vwMiniTitle.textContent = art.title;
  els.vwMiniMeta.textContent = [dim, art.year, statusLabel(status)].filter(Boolean).join(' · ');

  els.vwStatusLine.innerHTML = `<span class="status-dot status-${escapeHtml(status)}" aria-hidden="true"></span><span>${escapeHtml(statusLabel(status))}</span>`;
  els.vwTitle.textContent = art.title;
  const sObj = state.seriesById.get(art.series);
  els.vwSeries.textContent = sObj ? `${sObj.label}${sObj.period ? ` · ${sObj.period}` : ''}` : '';

  const specs = [
    ['Technique', [art.technique, art.support ? `sur ${art.support.toLowerCase()}` : ''].filter(Boolean).join(' ')],
    ['Dimensions', dim],
    ['Année', art.year ? String(art.year) : '']
  ].filter(([, v]) => v);
  els.vwSpecs.innerHTML = specs.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('');

  if (state.site.showPrices && status !== 'sold') {
    els.vwPrice.hidden = false;
    els.vwPrice.textContent = typeof art.price === 'number' ? priceFormatter.format(art.price) : 'Prix sur demande';
  } else {
    els.vwPrice.hidden = true;
  }

  if (art.description) {
    els.vwDescription.hidden = false;
    els.vwDescription.textContent = art.description;
  } else {
    els.vwDescription.hidden = true;
  }

  if (imgs.length > 1) {
    els.vwDetailsThumbs.hidden = false;
    els.vwDetailsThumbs.innerHTML = imgs
      .map(
        (img, i) => `
        <button type="button" class="vw-thumb-btn ${i === state.viewer.activeImageIdx ? 'active' : ''}" data-img-idx="${i}" aria-label="Vue ${i + 1}">
          <img src="${escapeHtml(img.thumb)}" alt="" />
        </button>`
      )
      .join('');
    els.vwDetailsThumbs.querySelectorAll('.vw-thumb-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.viewer.activeImageIdx = Number.parseInt(b.dataset.imgIdx, 10);
        renderViewer();
      });
    });
  } else {
    els.vwDetailsThumbs.hidden = true;
  }

  const email = state.site.email || 'bea@cuervo.fr';
  const subject = encodeURIComponent(`Renseignement : ${art.title}${art.reference ? ` (${art.reference})` : ''}`);
  const body = encodeURIComponent(
    `Bonjour,\n\nJe souhaite obtenir des informations au sujet de l'œuvre « ${art.title} »${art.reference ? ` (réf. ${art.reference})` : ''}.\n\nMerci d'avance !`
  );
  els.vwInquire.href = `mailto:${email}?subject=${subject}&body=${body}`;
  els.vwRef.textContent = art.reference ? `Réf. ${art.reference}` : '';

  if (art.reference) {
    history.replaceState(null, '', `#/oeuvre/${encodeURIComponent(art.reference)}`);
  }

  preloadNeighbors();
}

async function shareContent({ title, text, url }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('Lien copié dans le presse-papiers');
  } catch {
    showToast(url);
  }
}

/* ==========================================================================
   Moteur de gestes tactiles (swipe H, swipe down, pinch-zoom, double-tap, pan)
   ========================================================================== */

function bindViewerGestures() {
  let mode = null; // 'swipe' | 'pan' | 'pinch'
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;
  let startDist = 0;
  let startScale = 1;
  let lastTapTime = 0;
  let lastDeltaX = 0;
  let lastDeltaY = 0;

  const distOf = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  els.vwStage.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2) {
        mode = 'pinch';
        startDist = distOf(e.touches[0], e.touches[1]);
        startScale = state.viewer.scale;
        els.vwImage.classList.add('no-transition');
        return;
      }
      if (e.touches.length === 1) {
        const now = Date.now();
        if (now - lastTapTime < 280) {
          // Double-tap : toggle zoom
          lastTapTime = 0;
          if (state.viewer.scale > 1.05) resetZoom();
          else setZoom(2.4);
          return;
        }
        lastTapTime = now;

        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        originX = state.viewer.x;
        originY = state.viewer.y;
        lastDeltaX = 0;
        lastDeltaY = 0;
        mode = state.viewer.scale > 1.05 ? 'pan' : 'swipe';
        els.vwImage.classList.add('no-transition');
      }
    },
    { passive: true }
  );

  els.vwStage.addEventListener(
    'touchmove',
    (e) => {
      if (mode === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        const factor = distOf(e.touches[0], e.touches[1]) / Math.max(1, startDist);
        state.viewer.scale = Math.max(1, Math.min(4, startScale * factor));
        if (state.viewer.scale === 1) {
          state.viewer.x = 0;
          state.viewer.y = 0;
        }
        applyViewerTransform({ immediate: true });
        return;
      }
      if (e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      lastDeltaX = dx;
      lastDeltaY = dy;

      if (mode === 'pan') {
        e.preventDefault();
        state.viewer.x = originX + dx;
        state.viewer.y = originY + dy;
        applyViewerTransform({ immediate: true });
      } else if (mode === 'swipe') {
        e.preventDefault();
        if (Math.abs(dy) > Math.abs(dx) && dy > 0) {
          // Swipe vers le bas pour fermer
          const shrink = Math.max(0.84, 1 - dy / 900);
          els.vwImage.style.transform = `translate3d(0, ${dy}px, 0) scale(${shrink})`;
          els.vwImage.style.opacity = String(Math.max(0.45, 1 - dy / 500));
        } else {
          // Swipe horizontal pour feuilleter
          els.vwImage.style.transform = `translate3d(${dx * 0.9}px, 0, 0) scale(1)`;
        }
      }
    },
    { passive: false }
  );

  els.vwStage.addEventListener('touchend', () => {
    els.vwImage.classList.remove('no-transition');
    if (mode === 'pinch') {
      if (state.viewer.scale < 1.05) resetZoom();
    } else if (mode === 'swipe') {
      if (lastDeltaY > 110 && Math.abs(lastDeltaY) > Math.abs(lastDeltaX)) {
        closeViewer();
      } else if (Math.abs(lastDeltaX) > 62 && Math.abs(lastDeltaX) > Math.abs(lastDeltaY)) {
        stepViewer(lastDeltaX < 0 ? 1 : -1);
      } else {
        resetZoom();
      }
    }
    mode = null;
  });

  // Desktop : clic / double-clic, molette et glisser quand zoomé
  let mouseDragging = false;
  let mouseStartX = 0;
  let mouseStartY = 0;
  let mouseMoved = false;

  els.vwStage.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || state.viewer.scale <= 1.05) return;
    mouseDragging = true;
    mouseMoved = false;
    mouseStartX = e.clientX - state.viewer.x;
    mouseStartY = e.clientY - state.viewer.y;
    els.vwImage.classList.add('no-transition');
  });

  els.vwStage.addEventListener('pointermove', (e) => {
    if (!mouseDragging) return;
    const nx = e.clientX - mouseStartX;
    const ny = e.clientY - mouseStartY;
    if (Math.hypot(nx - state.viewer.x, ny - state.viewer.y) > 4) mouseMoved = true;
    state.viewer.x = nx;
    state.viewer.y = ny;
    applyViewerTransform({ immediate: true });
  });

  window.addEventListener('pointerup', () => {
    if (!mouseDragging) return;
    mouseDragging = false;
    els.vwImage.classList.remove('no-transition');
  });

  els.vwImage.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    if (state.viewer.scale > 1.05) resetZoom();
    else setZoom(2.4);
  });

  els.vwStage.addEventListener('click', (e) => {
    if (mouseMoved) {
      mouseMoved = false;
      return;
    }
    if (e.target === els.vwStage && state.viewer.scale <= 1.05 && window.innerWidth >= 960) {
      closeViewer();
    }
  });

  els.vwStage.addEventListener(
    'wheel',
    (e) => {
      if (!state.viewer.open) return;
      e.preventDefault();
      setZoom(state.viewer.scale + (e.deltaY < 0 ? 0.3 : -0.3));
    },
    { passive: false }
  );

  // Tiroir fiche œuvre mobile (tap ou swipe haut/bas sur la poignée)
  const toggleSheet = () => {
    const expanded = els.vwSheet.classList.toggle('expanded');
    els.vwSheetHandle.setAttribute('aria-expanded', String(expanded));
  };
  els.vwSheetHandle.addEventListener('click', toggleSheet);

  let handleStartY = 0;
  els.vwSheetHandle.addEventListener(
    'touchstart',
    (e) => {
      handleStartY = e.touches[0].clientY;
    },
    { passive: true }
  );
  els.vwSheetHandle.addEventListener(
    'touchend',
    (e) => {
      const dy = e.changedTouches[0].clientY - handleStartY;
      if (dy < -30 && !els.vwSheet.classList.contains('expanded')) {
        els.vwSheet.classList.add('expanded');
        els.vwSheetHandle.setAttribute('aria-expanded', 'true');
      } else if (dy > 30 && els.vwSheet.classList.contains('expanded')) {
        els.vwSheet.classList.remove('expanded');
        els.vwSheetHandle.setAttribute('aria-expanded', 'false');
      }
    },
    { passive: true }
  );
}

/* ==========================================================================
   Événements globaux
   ========================================================================== */

function bindEvents() {
  window.addEventListener('hashchange', () => handleHashChange());

  // Liens de recherche dans le header
  els.headerSearchBtn.addEventListener('click', () => {
    const willOpen = els.searchDrawer.hidden;
    els.searchDrawer.hidden = !willOpen;
    if (willOpen) {
      els.searchInput.value = state.filters.search;
      els.searchClear.hidden = !state.filters.search;
      els.searchInput.focus();
    }
  });

  els.searchCancel.addEventListener('click', () => {
    els.searchDrawer.hidden = true;
  });

  els.searchClear.addEventListener('click', () => {
    els.searchInput.value = '';
    els.searchClear.hidden = true;
    state.filters.search = '';
    if (state.route === 'gallery') updateGallery();
    els.searchInput.focus();
  });

  let searchTimer;
  els.searchInput.addEventListener('input', () => {
    els.searchClear.hidden = !els.searchInput.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.filters.search = els.searchInput.value;
      if (state.route !== 'gallery') {
        navigateTo('gallery');
      } else {
        updateGallery();
      }
    }, 120);
  });

  // Puces série desktop
  els.desktopSeriesPills.addEventListener('click', (e) => {
    const pill = e.target.closest('.pill');
    if (!pill) return;
    state.filters.series = pill.dataset.series;
    const targetHash =
      state.filters.series === 'all'
        ? '#/galerie'
        : `#/galerie?serie=${encodeURIComponent(state.filters.series)}`;
    history.replaceState(null, '', targetHash);
    updateGallery();
  });

  // Bascule Grande vue / Mosaïque
  els.viewModeBtn.addEventListener('click', () => {
    state.viewMode = state.viewMode === 'grid' ? 'large' : 'grid';
    const isLarge = state.viewMode === 'large';
    els.viewModeLabel.textContent = isLarge ? 'Mosaïque' : 'Grande';
    els.viewModeIconGrid.toggleAttribute('hidden', !isLarge);
    els.viewModeIconSingle.toggleAttribute('hidden', isLarge);
    renderGalleryGrid();
  });

  // Suppression d'une puce de filtre actif
  els.activeChips.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-clear-key]');
    if (!chip) return;
    const key = chip.dataset.clearKey;
    if (key === 'all') {
      state.filters = { ...DEFAULT_FILTERS };
      els.searchInput.value = '';
    } else if (key === 'search') {
      state.filters.search = '';
      els.searchInput.value = '';
    } else {
      state.filters[key] = DEFAULT_FILTERS[key];
    }
    updateGallery();
  });

  els.emptyResetBtn.addEventListener('click', () => {
    state.filters = { ...DEFAULT_FILTERS };
    els.searchInput.value = '';
    updateGallery();
  });

  // Tiroir de filtres
  els.openFiltersBtn.addEventListener('click', openFilterSheet);
  els.filterCloseBtn.addEventListener('click', closeFilterSheet);
  els.filterBackdrop.addEventListener('click', (e) => {
    if (e.target === els.filterBackdrop) closeFilterSheet();
  });

  els.filterSheet.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-filter-group]');
    if (!chip) return;
    state.draftFilters[chip.dataset.filterGroup] = chip.dataset.value;
    renderFilterSheet();
  });

  els.sheetResetBtn.addEventListener('click', () => {
    state.draftFilters = { ...DEFAULT_FILTERS, search: state.filters.search };
    renderFilterSheet();
  });

  els.sheetApplyBtn.addEventListener('click', () => {
    state.filters = { ...state.draftFilters };
    closeFilterSheet();
    updateGallery();
  });

  // Swipe vers le bas pour fermer le tiroir de filtres
  let fsStartY = 0;
  els.filterGrab.addEventListener(
    'touchstart',
    (e) => {
      fsStartY = e.touches[0].clientY;
      els.filterSheet.style.transition = 'none';
    },
    { passive: true }
  );
  els.filterGrab.addEventListener(
    'touchmove',
    (e) => {
      const dy = Math.max(0, e.touches[0].clientY - fsStartY);
      els.filterSheet.style.transform = `translateY(${dy}px)`;
    },
    { passive: true }
  );
  els.filterGrab.addEventListener('touchend', (e) => {
    els.filterSheet.style.transition = '';
    const dy = e.changedTouches[0].clientY - fsStartY;
    if (dy > 90) closeFilterSheet();
    else els.filterSheet.style.transform = '';
  });

  // Contact & partage site
  els.copyEmailBtn.addEventListener('click', async () => {
    const email = state.site.email || 'bea@cuervo.fr';
    try {
      await navigator.clipboard.writeText(email);
      els.copyFeedback.textContent = 'Adresse copiée.';
      showToast('Adresse copiée');
    } catch {
      els.copyFeedback.textContent = email;
    }
    setTimeout(() => {
      els.copyFeedback.textContent = '';
    }, 3000);
  });

  els.shareSiteBtn.addEventListener('click', () => {
    shareContent({
      title: 'Cuervo — Galerie en ligne',
      text: 'Découvrez les peintures et techniques mixtes de Cuervo.',
      url: window.location.origin + window.location.pathname
    });
  });

  // Visionneuse contrôles
  els.vwCloseBtn.addEventListener('click', () => closeViewer());
  els.vwPrev.addEventListener('click', () => stepViewer(-1));
  els.vwNext.addEventListener('click', () => stepViewer(1));
  els.vwZoomIn.addEventListener('click', () => setZoom(state.viewer.scale + 0.6));
  els.vwZoomOut.addEventListener('click', () => setZoom(state.viewer.scale - 0.6));

  const shareCurrentArtwork = () => {
    const art = state.viewerList[state.viewer.index];
    if (!art) return;
    shareContent({
      title: `${art.title} — Cuervo`,
      text: `${art.title}${formatDimensions(art) ? ` (${formatDimensions(art)})` : ''} — Cuervo`,
      url: window.location.href
    });
  };
  els.vwShareBtn.addEventListener('click', shareCurrentArtwork);
  els.vwSheetShare.addEventListener('click', shareCurrentArtwork);

  bindViewerGestures();

  window.addEventListener('keydown', (e) => {
    if (state.viewer.open) {
      if (e.key === 'Escape') closeViewer();
      else if (e.key === 'ArrowLeft') stepViewer(-1);
      else if (e.key === 'ArrowRight') stepViewer(1);
      else if (e.key === '+' || e.key === '=') setZoom(state.viewer.scale + 0.5);
      else if (e.key === '-') setZoom(state.viewer.scale - 0.5);
      else if (e.key === '0') resetZoom();
      return;
    }
    if (e.key === 'Escape' && !els.filterBackdrop.hidden) {
      closeFilterSheet();
    } else if (e.key === 'Escape' && !els.searchDrawer.hidden) {
      els.searchDrawer.hidden = true;
    }
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.route === 'gallery' && getColumnCount() !== state.columnCount) {
        renderGalleryGrid();
      }
    }, 150);
  });
}

init();
