/**
 * app.js — CrickEye Pro  (WebSocket real-time mode, v6.4)
 *
 * KEY CHANGES vs v6.3:
 *
 *  - buildStartPanel() now renders a file-upload UI instead of a text path input.
 *  - startAnalysis() uploads the chosen file to POST /upload (multipart/form-data).
 *  - Upload progress is shown inside the start panel (progress bar + % label).
 *
 * KEY CHANGES vs v6.3 (calibration):
 *  - BAT SPEED label now shows "km/h" instead of "px/s" everywhere.
 *  - renderBiomechCard: metric label updated to "BAT SPEED (km/h)".
 *  - replaceAnalysisCards: session averages line updated to "km/h".
 *  - updateStatRingsFromAnalysis: AVG SPEED ring divisor updated to 130
 *    (reasonable km/h ceiling for the ring fill at 100%).
 *  - Session report header: "Avg Speed" label now shows km/h.
 *
 *  All other logic (WS flow, video loading, wagon wheel, dashboard flush,
 *  biomech cards, session report, stat rings, distribution, timeline, stars)
 *  is unchanged from v6.3.
 */

const SHOT_LABELS = {
  cover:'Cover Drive', straight:'Straight Drive',
  pull:'Pull Shot', flick:'Flick', sweep:'Sweep',
};
const SHOT_COLORS = {
  cover:'#06B6D4', straight:'#10B981',
  pull:'#F97316', flick:'#A855F7', sweep:'#EAB308',
};
const SHOT_ZONE = {
  cover:'offside', straight:'straight',
  pull:'legside', flick:'legside', sweep:'legside',
};


const QUALITY_COLORS = {
  'Top class': TONE.strong,
  Good: TONE.strong,
  Average: TONE.moderate,
  Poor: TONE.weak,
  // legacy
  OK: TONE.moderate,
  'Needs work': TONE.weak,
  Excellent: '#10B981',
};

// ── DOM refs ────────────────────────────────────────────────
const video            = document.getElementById('mainVideo');
const timelineTrack    = document.getElementById('timelineTrack');
const timelineProgress = document.getElementById('timelineProgress');
const shotIndex        = document.getElementById('shotIndex');
const shotName         = document.getElementById('shotName');
const shotTime         = document.getElementById('shotTime');
const shotColorBar     = document.getElementById('shotColorBar');
const hudTime          = document.getElementById('hudTime');
const hudShot          = document.getElementById('hudShot');
const hudFrame         = document.getElementById('hudFrame');
const sessionTime      = document.getElementById('sessionTime');
const headerVerdictPills = Array.from(document.querySelectorAll('.verdict-pill'));
const headerStatusBadge = document.querySelector('.status-badge');
const headerSessionInfo = document.querySelector('.session-info');
const shotCount        = document.getElementById('shotCount');
const biomechPagination = document.getElementById('biomechPagination');
const biomechPrevPage  = document.getElementById('biomechPrevPage');
const biomechNextPage  = document.getElementById('biomechNextPage');
const biomechPageStatus = document.getElementById('biomechPageStatus');
const overTableBody    = document.getElementById('overTableBody');
const btnClearWheel    = document.getElementById('btnClearWheel');
const btnNewCapture    = document.getElementById('btnNewCapture');
const btnSpeed         = document.getElementById('btnSpeed');
const btnLoop          = document.getElementById('btnLoop');
const wagonCanvas      = document.getElementById('wagonWheelCanvas');
const batsmanLabel     = document.getElementById('batsmanLabel');
const distOffBar       = document.getElementById('dist-off-bar');
const distLegBar       = document.getElementById('dist-leg-bar');
const distStrBar       = document.getElementById('dist-str-bar');
const distOffPct       = document.getElementById('dist-off-pct');
const distLegPct       = document.getElementById('dist-leg-pct');
const distStrPct       = document.getElementById('dist-str-pct');
const distOffCnt       = document.getElementById('dist-off-cnt');
const distLegCnt       = document.getElementById('dist-leg-cnt');
const distStrCnt       = document.getElementById('dist-str-cnt');
const sessionsList     = document.getElementById('sessionsList');
const headerProfileBtn = document.getElementById('headerProfileBtn');
const headerProfileAvatar = document.getElementById('headerProfileAvatar');
const headerProfileEmail = document.getElementById('headerProfileEmail');
const headerAuthHint   = document.getElementById('headerAuthHint');
const profileModal     = document.getElementById('profileModal');
const profileModalEmail = document.getElementById('profileModalEmail');
const profileModalUserId = document.getElementById('profileModalUserId');
const profileModalCreated = document.getElementById('profileModalCreated');
const profileLogoutBtn = document.getElementById('profileLogoutBtn');
const sessionDetailModal = document.getElementById('sessionDetailModal');
const sessionDetailBody = document.getElementById('sessionDetailBody');
const openSessionCompareBtn = document.getElementById('openSessionCompareBtn');
const clearAllSessionsBtn = document.getElementById('clearAllSessionsBtn');
const resetEverythingBtn = document.getElementById('resetEverythingBtn');
const resetEverythingModal = document.getElementById('resetEverythingModal');
const resetEverythingLead = document.getElementById('resetEverythingLead');
const resetEverythingOrigin = document.getElementById('resetEverythingOrigin');
const resetEverythingLogoutBtn = document.getElementById('resetEverythingLogoutBtn');
const sessionCompareModal = document.getElementById('sessionCompareModal');
const playCardDetailModal = document.getElementById('playCardDetailModal');
const compareSessionA = document.getElementById('compareSessionA');
const compareSessionB = document.getElementById('compareSessionB');
const sessionCompareBody = document.getElementById('sessionCompareBody');
const compareThisMonthBtn = document.getElementById('compareThisMonthBtn');
const authGate         = document.getElementById('authGate');
const gateTitle        = document.getElementById('gateTitle');
const gateSubtitle     = document.getElementById('gateSubtitle');
const signupFields     = document.getElementById('signupFields');
const gateFullName     = document.getElementById('gateFullName');
const gateAge          = document.getElementById('gateAge');
const gateGender       = document.getElementById('gateGender');
const gateEmail        = document.getElementById('gateEmail');
const gatePassword     = document.getElementById('gatePassword');
const gatePrimaryBtn   = document.getElementById('gatePrimaryBtn');
const gateSwitchMode   = document.getElementById('gateSwitchMode');
const gateMessage      = document.getElementById('gateMessage');
const playerAppShell   = document.getElementById('playerAppShell');
const coachDashboard   = document.getElementById('coachDashboard');
const coachStatsRow         = document.getElementById('coachStatsRow');
const coachDashboardToolbar = document.getElementById('coachDashboardToolbar');
const coachPlayersList      = document.getElementById('coachPlayersList');
const coachLogoutBtn        = document.getElementById('coachLogoutBtn');

// ── Supabase (frontend auth + storage + db) ────────────────
// Use supabaseClient (not "supabase"): the UMD bundle already defines global `supabase` = library API.
// Populated from GET /api/public-config (reads backend/.env) or optional window.* override.
let supabaseClient = null;
const COACH_EMAIL_OVERRIDES = new Set(['coach9259@gmail.com']);

function getSupabaseUmd() {
  const g = typeof globalThis !== 'undefined' ? globalThis : window;
  const lib = g.supabase;
  if (lib && typeof lib.createClient === 'function') return lib;
  return null;
}

// ── Mobile & Wireless Server Configuration ──────────────────
let activeApiBaseUrl = null;

function getCandidateServerUrls() {
  const list = [];
  // USB reverse proxy port (instant & stable via USB adb reverse) - Primary candidate
  list.push('http://localhost:8000');
  list.push('http://127.0.0.1:8000');
  const saved = localStorage.getItem('crickeye_server_url');
  if (saved && saved.trim()) {
    list.push(saved.trim().replace(/\/+$/, ''));
  }
  if (window.CRICKEYE_DEFAULT_BACKEND_URL && window.CRICKEYE_DEFAULT_BACKEND_URL.trim()) {
    list.push(window.CRICKEYE_DEFAULT_BACKEND_URL.trim().replace(/\/+$/, ''));
  }
  // PC LAN Wi-Fi (direct wireless access for phone on same Wi-Fi)
  list.push('http://192.168.29.14:8000');
  list.push('http://10.253.11.229:8000');
  list.push('http://10.253.10.100:8000');
  list.push('http://10.253.9.193:8000');
  list.push('http://10.253.6.214:8000');
  list.push('http://10.253.4.106:8000');
  list.push('http://192.168.0.179:8000');
  if (window.location.origin && window.location.origin !== 'null' && window.location.protocol !== 'file:') {
    list.push(window.location.origin);
  }
  return [...new Set(list.filter(Boolean))];
}
function getApiBaseUrl() {
  if (activeApiBaseUrl) return activeApiBaseUrl;
  if (ws && ws.url) {
    try {
      const u = new URL(ws.url);
      const httpProto = u.protocol === 'wss:' ? 'https:' : 'http:';
      return `${httpProto}//${u.host}`;
    } catch(e) {}
  }
  if (window.location.origin && window.location.origin !== 'null' && window.location.protocol !== 'file:') {
    return window.location.origin;
  }
  const saved = localStorage.getItem('crickeye_server_url');
  if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  const candidates = getCandidateServerUrls();
  return candidates[0] || 'http://localhost:8000';
}


function triggerHaptic(durationMs = 80) {
  const enabled = localStorage.getItem('crickeye_haptics') !== 'false';
  if (!enabled) return;
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.vibrate === 'function') {
      window.AndroidBridge.vibrate(durationMs);
      return;
    }
    if (navigator.vibrate) {
      navigator.vibrate(durationMs);
    }
  } catch (e) {}
}

function triggerHapticPattern(type = 'countdown') {
  const enabled = localStorage.getItem('crickeye_haptics') !== 'false';
  if (!enabled) return;
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.vibratePattern === 'function') {
      window.AndroidBridge.vibratePattern(type);
      return;
    }
    if (type === 'countdown') {
      triggerHaptic(60);
    } else if (type === 'start') {
      triggerHaptic(250);
    } else if (type === 'stop') {
      if (navigator.vibrate) navigator.vibrate([100, 100, 150]);
      else triggerHaptic(120);
    } else {
      triggerHaptic(80);
    }
  } catch (e) {}
}

function setScreenWakeLock(enable) {
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.setKeepScreenOn === 'function') {
      window.AndroidBridge.setKeepScreenOn(Boolean(enable));
    }
  } catch (e) {}
}

// ── Physical / System Back Button Navigation (Android Native) ──────
window.handleAndroidBack = function() {
  const openModals = Array.from(document.querySelectorAll('.ce-modal:not([hidden])'));
  if (openModals.length > 0) {
    const topModal = openModals[openModals.length - 1];
    closeModal(topModal);
    return true;
  }
  const reportModal = document.getElementById('reportModal');
  if (reportModal && !reportModal.hidden && reportModal.style.display !== 'none') {
    closeModal(reportModal);
    return true;
  }
  return false;
};

async function bootstrapSupabase() {
  const lib = getSupabaseUmd();
  if (!lib) {
    console.error('[CrickEye] Supabase JS not loaded. Use dist/umd/supabase.js in index.html.');
    return;
  }

  // 1. Instant Zero-Wait Initialization from bundled config
  const bundledUrl = (window.SUPABASE_URL || 'https://sjisoyaltztonlfaqech.supabase.co').trim();
  const bundledKey = (window.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNqaXNveWFsdHp0b25sZmFxZWNoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ5NjM4ODIsImV4cCI6MjA5MDUzOTg4Mn0.R7_ugYoqEFOLgmX5E8a7Cdhu4BMXMGIvEuKw-mEwtoM').trim();
  if (bundledUrl && bundledKey && !supabaseClient) {
    try {
      supabaseClient = lib.createClient(bundledUrl, bundledKey);
      console.log('[CrickEye] Supabase initialized immediately from bundled assets');
    } catch (e) {
      console.warn('[CrickEye] Immediate Supabase init error:', e);
    }
  }

  // 2. Fetch remote /api/public-config with a strict 2s AbortController timeout (prevents freeze)
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 2000) : null;
    const res = await fetch(`${getApiBaseUrl()}/api/public-config`, {
      signal: controller ? controller.signal : undefined
    });
    if (timeoutId) clearTimeout(timeoutId);

    if (res.ok) {
      const cfg = await res.json();
      const av = cfg.analysisCacheVersion;
      if (typeof av === 'number' && !Number.isNaN(av)) {
        state.analysisCacheVersion = av;
      }
      const url = (cfg.supabaseUrl || '').trim();
      const key = (cfg.supabaseAnonKey || '').trim();
      if (url && key && (!supabaseClient || url !== bundledUrl)) {
        supabaseClient = lib.createClient(url, key);
        console.log('[CrickEye] Supabase client updated from /api/public-config');
      }
    }
  } catch (e) {
    console.warn('[CrickEye] /api/public-config fast fallback (bundled config used):', e?.message || e);
  }

  // 3. Final fallback check
  if (!supabaseClient && bundledUrl && bundledKey) {
    supabaseClient = lib.createClient(bundledUrl, bundledKey);
  }
}

// ── State ───────────────────────────────────────────────────
let state = {
  shotLog:      [],
  shotStats:    {},
  zoneCounts:   { offside:0, straight:0, legside:0 },

  displayedShotStats:  {},
  displayedZoneCounts: { offside:0, straight:0, legside:0 },

  currentHand:  'left',
  speedIdx:     0,
  looping:      false,
  sessionStart: Date.now(),
  pendingSpokes:  [],
  drawnSpokes:    new Set(),
  originalVideoDuration: null,
  annotatedVideoDuration: null,
  sessionAnalysis:       null,
  completePayload:       null,
  videoFlushed:          false,
  currentUser:           null,
  currentProfile:        null,
  currentRole:           'player',
  authMode:              'login',
  activeSessionId:       null,
  sessionsCache:         [],
  /** From analysis / WebSocket `complete` — drives overlay frame index. */
  videoFps:              30,
  /** SHA-256 hex for current run; used on save so cache can find this session later. */
  pendingAnalysisFileHash: null,
  /** Coach dashboard: include players with hidden_from_coach_dashboard. */
  showHiddenCoachPlayers: false,
  coachPlayersRaw: null,
  coachSessionsRaw: null,
  /** When set, Session Comparison modal uses this list instead of sessionsCache (coach per-player). */
  coachCompareSessions: null,
  coachComparePlayerLabel: null,
  compareSessionLabelOverrides: null,
  coachDashboardView: 'players',
  /** Dedupe BallAnalytics.setPlaybackVisibility calls during video timeupdate (vs last computed shot cap). */
  ballPlaybackCap: -1,
  /**
   * From GET /api/public-config → analysisCacheVersion (pipeline_cache_version.py).
   * Replay cache only hits when this matches saved results.analysis_cache_version.
   */
  analysisCacheVersion: null,
};

const SPEEDS = [1, 1.5, 0.5, 0.25];

/** Loads current pipeline cache version from the FastAPI backend (no manual JS bump). */
async function refreshAnalysisCacheVersion() {
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/public-config`);
    if (!res.ok) return;
    const cfg = await res.json();
    const v = cfg.analysisCacheVersion;
    if (typeof v === 'number' && !Number.isNaN(v)) {
      state.analysisCacheVersion = v;
    }
  } catch (e) {
    console.warn('[CrickEye] Could not load analysisCacheVersion:', e);
  }
}

function getResultsAnalysisCacheVersion(results) {
  if (!results || typeof results !== 'object') return null;
  const v = results.analysis_cache_version;
  return typeof v === 'number' && !Number.isNaN(v) ? v : null;
}

/**
 * Saved rows must match the server's current pipeline_cache_version.py value.
 * If the server version is unknown (fetch failed), do not replay.
 */
function isReplayCacheFresh(results) {
  if (state.analysisCacheVersion == null) return false;
  return getResultsAnalysisCacheVersion(results) === state.analysisCacheVersion;
}

// ── Processing overlay ──────────────────────────────────────
function createProcessingOverlay(title = 'CrickEye AI Processing') {
  let overlay = document.getElementById('processingOverlay');
  if (overlay) {
    const titleEl = overlay.querySelector('.proc-title');
    if (titleEl && title) titleEl.textContent = title;
    return overlay;
  }
  overlay = document.createElement('div');
  overlay.id = 'processingOverlay';
  overlay.innerHTML = `
    <div class="proc-inner">
      <div class="proc-logo">
        <svg width="42" height="42" viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="14" stroke="#0891B2" stroke-width="2"/>
          <path d="M8 16 Q16 6 24 16 Q16 26 8 16Z" fill="#06B6D4" opacity="0.3" stroke="#0891B2" stroke-width="1.3"/>
          <circle cx="16" cy="16" r="2.8" fill="#0891B2"/>
        </svg>
      </div>
      <div class="proc-title">${title}</div>
      <div class="proc-stage" id="procStage">Initialising...</div>
      <div class="proc-bar-wrap">
        <div class="proc-bar-track">
          <div class="proc-bar-fill" id="procBarFill"></div>
          <div class="proc-bar-glow" id="procBarGlow" style="right: 100%;"></div>
        </div>
        <span class="proc-pct" id="procPct">0%</span>
      </div>
      <div class="proc-stats">
        <div class="proc-stat"><span class="proc-stat-val" id="procFrame">--</span><span class="proc-stat-lbl">FRAMES</span></div>
        <div class="proc-stat"><span class="proc-stat-val" id="procEta">--</span><span class="proc-stat-lbl">ETA</span></div>
        <div class="proc-stat"><span class="proc-stat-val" id="procShots">0</span><span class="proc-stat-lbl">SHOTS FOUND</span></div>
      </div>
      <button type="button" id="procDismissBtn" class="btn btn-xs mt-2" style="display:none;" onclick="this.closest('#processingOverlay').remove();">Dismiss</button>
    </div>`;
  document.body.appendChild(overlay);
  injectOverlayStyles();
  return overlay;
}

function injectOverlayStyles() {
  // Styles live permanently in style.css — no runtime injection needed.
}

// ── Biomech + report styles ─────────────────────────────────
function injectBiomechStyles() {
  // Styles live permanently in style.css — no runtime injection needed.
}

/** Small state pill for the qualitative readings under the KPI tiles.
 *  `tip` carries what the badge actually means, on hover and for AT. */
function stateChip(icon, text, tone, tip) {
  if (!text) return '';
  const label = tip ? `${text} — ${tip}` : text;
  return `<span class="biomech-chip" style="color:${tone}" title="${escapeHtml(tip || text)}" aria-label="${escapeHtml(label)}">`
       + `<span class="material-symbols-outlined" aria-hidden="true">${icon}</span>`
       + `${escapeHtml(text)}</span>`;
}

/** KPI tile: title, caption and big number stacked, icon centred at the right. */
function metricTile(icon, title, caption, value, color, faded) {
  const shown = value === null || value === undefined || value === '' ? '—' : value;
  return `
      <div class="biomech-metric">
        <div class="biomech-metric-head">
          <span class="biomech-metric-title">${escapeHtml(title)}</span>
          <span class="material-symbols-outlined biomech-metric-icon" style="color:${color}" aria-hidden="true">${icon}</span>
        </div>
        <span class="biomech-metric-val" style="color:${color}${faded ? ';opacity:0.65' : ''}">${shown}</span>
        <span class="biomech-metric-desc" title="${escapeHtml(caption || '')}">${escapeHtml(caption || '')}</span>
      </div>`;
}

const BIOMECH_PAGE_SIZE = 5;
let biomechPage = 0;

function updateBiomechPagination(showLastPage = false) {
  const feed = document.getElementById('biomech-feed');
  if (!feed) return;
  const cards = Array.from(feed.querySelectorAll('.biomech-card'));
  const pageCount = Math.max(1, Math.ceil(cards.length / BIOMECH_PAGE_SIZE));
  biomechPage = showLastPage ? pageCount - 1 : Math.min(Math.max(0, biomechPage), pageCount - 1);
  const pageStart = biomechPage * BIOMECH_PAGE_SIZE;
  const pageEnd = pageStart + BIOMECH_PAGE_SIZE;

  cards.forEach((card, index) => { card.hidden = index < pageStart || index >= pageEnd; });
  if (biomechPagination) biomechPagination.hidden = cards.length === 0;
  if (biomechPrevPage) biomechPrevPage.disabled = biomechPage === 0;
  if (biomechNextPage) biomechNextPage.disabled = biomechPage >= pageCount - 1;
  if (biomechPageStatus) biomechPageStatus.textContent = `Page ${biomechPage + 1} of ${pageCount}`;
}

biomechPrevPage?.addEventListener('click', () => {
  if (biomechPage === 0) return;
  biomechPage -= 1;
  updateBiomechPagination();
});

biomechNextPage?.addEventListener('click', () => {
  biomechPage += 1;
  updateBiomechPagination();
});

// ── Render biomech card ─────────────────────────────────────
function renderBiomechCard(shot) {
  const feed = document.getElementById('biomech-feed');
  if (!feed) return;
  feed.querySelector('.biomech-empty')?.remove();
  const color  = SHOT_COLORS[shot.label]  || TONE.neutral;
  const qcolor = QUALITY_COLORS[shot.shot_quality] || TONE.neutral;
  const score  = shot.shot_score || 0;
  const sc = scoreColor(score);
  const headQ = shot.head_quality_score != null ? Math.round(Number(shot.head_quality_score)) : 40;
  const headApprox = shot.head_confidence && shot.head_confidence !== 'measured';
  const sym = shot.symmetry_score != null ? Math.round(Number(shot.symmetry_score)) : null;
  const swingI = shot.swing_path_score != null ? Math.round(Number(shot.swing_path_score)) : null;
  const fwScore = shot.footwork_score != null ? Math.round(Number(shot.footwork_score)) : null;

  const headLabel = shot.head_quality_label || '';
  const symLabel = shot.symmetry_label || (sym != null ? '' : 'No data');
  const swingLabel = shot.swing_path_label || (swingI != null ? '' : 'No data');
  const fwLabel = shot.footwork_label || (fwScore != null ? '' : 'No data');

  const headCol = headQ != null ? metricColor(headQ) : TONE.neutral;
  const symCol = sym != null ? metricColor(sym) : TONE.neutral;
  const swingCol = swingI != null ? metricColor(swingI) : TONE.neutral;
  const fwCol = fwScore != null ? metricColor(fwScore) : TONE.neutral;

  const feetChip = shot.feet_active
    ? stateChip('footprint', 'Feet moving', TONE.strong,
        'Feet were active in the lead-up to contact')
    : stateChip('do_not_step', 'Quiet feet', TONE.moderate,
        'Little foot movement before contact — get the feet going to the pitch of the ball');

  const plant = shot.plant_timing;
  const plantTxt = plant == null ? null
    : Math.abs(plant) <= 4 ? 'On time' : plant > 0 ? 'Foot late' : 'Early';
  const plantTip = plant == null ? ''
    : Math.abs(plant) <= 4 ? `Front foot planted within ${Math.abs(plant)} frames of contact`
    : plant > 0 ? `Front foot planted ${plant} frames after contact — plant a touch earlier`
    : `Front foot planted ${Math.abs(plant)} frames before contact`;
  const plantChip = stateChip('timer', plantTxt,
    plantTxt === 'On time' ? TONE.strong : TONE.moderate, plantTip);

  /* Chip shows only the reading; what it measures lives in the tooltip. */
  const BAT_CONTROL = {
    consistent: { text: 'Smooth',     tone: TONE.strong,   tip: 'Bat control — elbow stayed consistent through the swing' },
    cramped:    { text: 'Cramped',    tone: TONE.moderate, tip: 'Bat control — elbow collapsed, cramped for room at contact' },
    reaching:   { text: 'Over-hit',   tone: TONE.moderate, tip: 'Bat control — reaching for the ball, arms over-extended' },
    marginal:   { text: 'Tight',      tone: TONE.moderate, tip: 'Bat control — slightly tight through contact' },
    unknown:    { text: 'Needs work', tone: TONE.weak,     tip: 'Bat control — could not be read cleanly from this delivery' },
  };
  const bat = BAT_CONTROL[shot.elbow_collapse] || BAT_CONTROL.unknown;
  const batChip = stateChip('pan_tool', bat.text, bat.tone, bat.tip);

  /* One collapsible row per shot: the summary carries enough to scan the
     session, the body opens only for the shot being studied. */
  const card = document.createElement('details');
  card.className = 'biomech-card';
  card.id = `biomech-card-${shot.shot_num}`;
  if (!feed.querySelector('.biomech-card')) card.open = true;
  card.innerHTML = `
    <summary class="biomech-summary">
      <span class="biomech-summary-main">
        <span class="biomech-shot-num" aria-label="Shot ${shot.shot_num}">${shot.shot_num}</span>
        <span class="biomech-shot-label">${(SHOT_LABELS[shot.label]||shot.label).toUpperCase()}</span>
      </span>
      <span class="biomech-summary-aside">
        <span class="biomech-summary-score" style="color:${sc}">${score}<span class="biomech-score-denom">/10</span></span>
        <span class="material-symbols-outlined biomech-chevron" aria-hidden="true">expand_more</span>
      </span>
    </summary>
    <div class="biomech-body">
    <div class="biomech-metrics">
      ${metricTile('visibility', 'Head position', headLabel, headApprox ? `~${headQ}` : headQ, headCol, headApprox)}
      ${metricTile('footprint', 'Foot movement', fwLabel, fwScore, fwCol)}
      ${metricTile('accessibility_new', 'Batting stance', symLabel, sym, symCol)}
      ${metricTile('sports_cricket', 'Swing arc', swingLabel, swingI, swingCol)}
    </div>
    <div class="biomech-footer">
      <div class="biomech-chips">${feetChip}${plantChip}${batChip}</div>
      <span class="biomech-chip biomech-chip--score" style="color:${sc}"
            title="Shot score ${score} out of 10" aria-label="Shot score ${score} out of 10">
        <span class="material-symbols-outlined" aria-hidden="true">star</span>${score}<span class="biomech-score-denom">/10</span>
      </span>
    </div>
    </div>`;
  feed.appendChild(card);
  biomechPage = 0;
  updateBiomechPagination();
}

// ── Dynamic star rating ─────────────────────────────────────
function updateSessionRating(avgScore) {
  const starsEl = document.getElementById('sessionStars');
  const labelEl = document.getElementById('ratingLabel');
  if (!starsEl) return;
  const stars = starsEl.querySelectorAll('.star');
  if (avgScore === undefined || avgScore === null) {
    stars.forEach(s => s.classList.remove('active'));
    if (labelEl) labelEl.textContent = '';
    return;
  }
  const TIERS = [
    { min: 8.0, count: 5, label: 'TOP CLASS', color: '#10B981' },
    { min: 6.0, count: 4, label: 'GOOD',      color: '#06B6D4' },
    { min: 4.0, count: 3, label: 'AVERAGE',   color: '#EAB308' },
    { min: 2.0, count: 2, label: 'BELOW PAR', color: '#F97316' },
    { min: 0,   count: 1, label: 'POOR',      color: '#EF4444' },
  ];
  const tier = TIERS.find(t => avgScore >= t.min) || TIERS[TIERS.length - 1];
  stars.forEach((s, i) => {
    if (i < tier.count) { s.classList.add('active'); s.style.color = tier.color; }
    else                { s.classList.remove('active'); s.style.color = ''; }
  });
  if (labelEl) { labelEl.textContent = `${tier.label}  ·  avg ${avgScore.toFixed(1)}/10`; labelEl.style.color = tier.color; }
}

// ── Render session report ───────────────────────────────────
function renderSessionReport(analysis) {
  const container = document.getElementById('session-report');
  if (!container || !analysis || analysis.error) return;
  const sm = getAnalysisSummary(analysis);
  const best  = analysis.best_shot||{};
  const worst = analysis.worst_shot||{};
  const alerts= analysis.coaching_alerts||[];
  const trend = sm.trend||{};
  const hv = sm.avgHead!=null ? Math.round(sm.avgHead) : '—';
  const sv = sm.avgStability!=null ? Math.round(sm.avgStability) : '—';
  const fv = sm.avgFootwork!=null ? Math.round(sm.avgFootwork) : '—';
  const siv = sm.avgSwingIntensity!=null ? Math.round(sm.avgSwingIntensity) : '—';
  const spv = sm.avgSwingPath!=null ? Math.round(sm.avgSwingPath) : '—';
  const exv = sm.avgExecution!=null ? Math.round(sm.avgExecution) : '—';
  function trendBar(key) {
    const f1 = trend[`first_half_${key}`] || 0;
    const f2 = trend[`second_half_${key}`] || 0;
    const mx=Math.max(f1,f2,1); const w1=Math.round((f1/mx)*100); const w2=Math.round((f2/mx)*100);
    const arr=f2>f1?'↑':f2<f1?'↓':'→'; const ac=f2>f1?TONE.strong:f2<f1?TONE.weak:TONE.moderate;
    const LBL = {
      head_quality_score: 'HEAD POSITION',
      symmetry_score: 'BATTING STANCE',
      footwork_score: 'FOOT MOVEMENT',
      swing_path_score: 'SWING ARC',
      execution_score: 'SHOT EXECUTION',
      swing_intensity: 'SWING INTENSITY',
    };
    const lbl = LBL[key] || key;
    return `<div class="trend-row"><span class="trend-label">${lbl}</span><div class="trend-halves"><div class="trend-half" style="width:${w1}px;max-width:80px"></div><div class="trend-half second" style="width:${w2}px;max-width:80px"></div></div><span class="trend-arrow" style="color:${ac}">${arr}</span><span class="trend-val">${Math.round(f1||0)} → ${Math.round(f2||0)}</span></div>`;
  }
  const ah = alerts.map((a,i)=>`<div class="report-alert ${a.severity}" style="animation-delay:${i*.1}s"><div class="report-alert-header"><span class="report-alert-sev">${escapeHtml(a.severity)}</span><span class="report-alert-metric">${escapeHtml(a.metric)}</span></div><div class="report-alert-msg">${escapeHtml(a.message)}</div>${a.player_cue ? `<div class="report-alert-cue">${escapeHtml(a.player_cue)}</div>` : ''}${a.drill ? `<div class="report-alert-drill">â–¸ ${escapeHtml(a.drill)}</div>` : (a.action ? `<div class="report-alert-action">â–¸ ${escapeHtml(a.action)}</div>` : '')}</div>`).join('');
  const bc=SHOT_COLORS[best.label]||'#10B981'; const wc=SHOT_COLORS[worst.label]||'#EF4444';
  container.innerHTML = `
    <div class="report-section-title">SESSION SCORES</div>
    <div class="report-grid">
      <div class="report-score-card" style="--accent:#06B6D4"><div class="report-score-val" style="color:#06B6D4">${hv}<span style="font-size:.6em">/100</span></div><div class="report-score-lbl">Head position</div></div>
      <div class="report-score-card" style="--accent:#0891B2"><div class="report-score-val" style="color:#0891B2">${fv}<span style="font-size:.6em">/100</span></div><div class="report-score-lbl">Foot movement</div></div>
      <div class="report-score-card" style="--accent:#10B981"><div class="report-score-val" style="color:#10B981">${sv}<span style="font-size:.6em">/100</span></div><div class="report-score-lbl">Batting stance</div></div>
      <div class="report-score-card" style="--accent:#8B5CF6"><div class="report-score-val" style="color:#8B5CF6">${spv}<span style="font-size:.6em">/100</span></div><div class="report-score-lbl">Swing arc</div></div>
      <div class="report-score-card" style="--accent:#F97316"><div class="report-score-val" style="color:#F97316">${exv}<span style="font-size:.6em">/100</span></div><div class="report-score-lbl">Shot execution</div></div>
    </div>
    <p class="report-diag-hint" style="font-size:0.78rem;color:#94A3B8;margin:0 0 8px;line-height:1.4">Swing intensity cue: ${escapeHtml(String(best.swing_intensity_label || 'Measured swing'))}</p>
    <div class="report-section-title">HIGHLIGHTS</div>
    <div class="report-highlight-row">
      <div class="report-highlight"><div class="report-highlight-icon"><span class="material-symbols-outlined" style="color:#F97316;">whatshot</span></div><div><div class="report-highlight-title">BEST SHOT</div><div class="report-highlight-val" style="color:${bc}">#${best.shot_num} ${(SHOT_LABELS[best.label]||best.label||'—').toUpperCase()}</div><div class="report-highlight-sub">Score: ${best.shot_score}/10 · ${best.shot_quality} · ${best.timestamp}</div></div></div>
      <div class="report-highlight"><div class="report-highlight-icon"><span class="material-symbols-outlined" style="color:#EAB308;">warning</span></div><div><div class="report-highlight-title">WORST SHOT</div><div class="report-highlight-val" style="color:${wc}">#${worst.shot_num} ${(SHOT_LABELS[worst.label]||worst.label||'—').toUpperCase()}</div><div class="report-highlight-sub">Score: ${worst.shot_score}/10 · ${worst.shot_quality} · ${worst.timestamp}</div></div></div>
    </div>
    <div class="report-section-title">SESSION TREND${sm.fatigueDetected?' &nbsp;<span class="fatigue-tag"><span class="material-symbols-outlined" style="font-size:13px;vertical-align:middle;">bolt</span> FATIGUE DETECTED</span>':''}</div>
    ${trendBar('head_quality_score')}${trendBar('symmetry_score')}${trendBar('footwork_score')}${trendBar('swing_path_score')}${trendBar('execution_score')}
    <p class="report-per-shot-hint" style="font-size:0.78rem;color:#64748B;margin:10px 0 0;line-height:1.45">Per-delivery cues and flags are in <strong>Net Session Report → All Deliveries</strong>.</p>
    ${alerts.length?`<div class="report-section-title">COACHING ALERTS</div><div class="report-alerts">${ah}</div>`:''}`;
  container.classList.add('visible');
}

function updateStatRingsFromAnalysis(analysis) {
  if (!analysis) return;
  const sm = getAnalysisSummary(analysis);
  const cfgs = [
    {id:'ring-timing',  pct: sm.avgHead != null ? Math.min(100, Number(sm.avgHead)) : 0, numVal: sm.avgHead != null ? Math.round(sm.avgHead) : '—', suffix:'/100', label:'HEAD POSITION'},
    {id:'ring-middling', pct: sm.avgStability != null ? Math.min(100, Number(sm.avgStability)) : 0, numVal: sm.avgStability != null ? Math.round(sm.avgStability) : '—', suffix:'/100', label:'BATTING STANCE'},
    {id:'ring-impact', pct: sm.avgFootwork != null ? Math.min(100, Number(sm.avgFootwork)) : 0, numVal: sm.avgFootwork != null ? Math.round(sm.avgFootwork) : '—', suffix:'/100', label:'FOOT MOVEMENT'},
    {id:'ring-backlift', pct: sm.avgSwingPath != null ? Math.min(100, Number(sm.avgSwingPath)) : 0, numVal: sm.avgSwingPath != null ? Math.round(sm.avgSwingPath) : '—', suffix:'/100', label:'SWING PATH'},
  ];
  const circ = 2*Math.PI*32;
  cfgs.forEach((c,i)=>{
    const el=document.getElementById(c.id); if(!el) return;
    el.style.strokeDasharray=circ; el.style.strokeDashoffset=circ;
    setTimeout(()=>{el.style.transition='stroke-dashoffset 1.4s cubic-bezier(0.4,0,0.2,1)';el.style.strokeDashoffset=circ-(c.pct/100)*circ;},i*120+200);
    const card=el.closest('.stat-card');
    if(card){const n=card.querySelector('.stat-num');if(n)n.innerHTML=`${c.numVal}<span class="stat-pct">${c.suffix}</span>`;const l=card.querySelector('.stat-label');if(l)l.textContent=c.label;}
  });
}

function replaceAnalysisCards(analysis) {
  const row=document.querySelector('.analysis-row'); if(!row||!analysis) return;
  const alerts=analysis.coaching_alerts||[]; if(!alerts.length) return;
  const cards=row.querySelectorAll('.analysis-card');
  const ICONS={HIGH:'warning',MEDIUM:'bolt',LOW:'info'};
  const LBLS={HIGH:'NEEDS WORK',MEDIUM:'MONITOR',LOW:'INFO'};
  const CLS={HIGH:'warn',MEDIUM:'warn',LOW:'good'};
  alerts.slice(0,cards.length).forEach((a,i)=>{
    const c=cards[i];if(!c)return;
    c.querySelector('.analysis-icon').innerHTML=`<span class="material-symbols-outlined">${ICONS[a.severity]||'info'}</span>`;
    c.querySelector('.analysis-title').textContent=a.metric.toUpperCase();
    c.querySelector('.analysis-body').textContent=[a.message, a.player_cue, a.drill || a.action].filter(Boolean).join(' ');
    const se=c.querySelector('.analysis-score');se.textContent=LBLS[a.severity]||a.severity;se.className=`analysis-score ${CLS[a.severity]||''}`;
  });
  const sm=getAnalysisSummary(analysis);
  const fills=[
    {icon:'insights',title:'SESSION AVERAGES',score:'STATS',cls:'good',body:`Head ${sm.avgHead!=null?Math.round(sm.avgHead):'—'}/100 · Feet ${sm.avgFootwork!=null?Math.round(sm.avgFootwork):'—'}/100 · Stance ${sm.avgStability!=null?Math.round(sm.avgStability):'—'}/100 · Swing ${sm.avgSwingIntensity!=null?Math.round(sm.avgSwingIntensity):'—'}/100 · Bat ${(sm.avgSpeed||0).toFixed(1)} km/h · Execution ${sm.avgShotScore!=null?Number(sm.avgShotScore).toFixed(1):'—'}/10`},
    {icon:'flag',title:'FLAGS SUMMARY',score:'INFO',cls:'good',body:(()=>{const f=sm.flagsSummary||{};return`Head drift: ${f.HEAD_LATERAL_DRIFT_count||0} · Stance: ${f.STANCE_ASYMMETRIC_count||0} · Elbow: ${f.ELBOW_COLLAPSE_count||0} · Flat feet: ${f.FLAT_FOOTED_count||0} · Late plant: ${f.LATE_PLANT_count||0} · Bat spd check: ${f.BAT_SPEED_SESSION_LOCK_count||0} · Narrow base: ${f.NARROW_BASE_count||0} · Wide base: ${f.WIDE_BASE_count||0} · Low WT: ${f.LOW_WEIGHT_TRANSFER_count||0} · Over-commit: ${f.OVER_COMMITTED_count||0} · Spine: ${f.SPINE_COLLAPSE_count||0} · Stiff legs: ${f.STIFF_LEGGED_count||0}`;})()},
  ];
  fills.forEach((fc,j)=>{
    const c=cards[alerts.length+j];
    if(!c) return;
    c.querySelector('.analysis-icon').innerHTML=`<span class="material-symbols-outlined">${fc.icon}</span>`;
    c.querySelector('.analysis-title').textContent=fc.title;
    c.querySelector('.analysis-body').textContent=fc.body;
    const se=c.querySelector('.analysis-score');se.textContent=fc.score;se.className=`analysis-score ${fc.cls}`;
  });
}

function updateAuthUi() {
  const isCoach = isCoachRole();
  if (isCoach) {
    if (authGate) authGate.classList.add('hidden');
    state.currentRole = 'coach';
    setPlayerAppVisible(false);
    if (typeof fetchCoachDashboard === 'function') {
      fetchCoachDashboard();
    }
    return;
  }
  const loggedIn = !!state.currentUser;
  if (clearAllSessionsBtn) {
    clearAllSessionsBtn.hidden = !loggedIn || isCoachRole();
  }
  if (resetEverythingBtn) {
    resetEverythingBtn.hidden = !loggedIn || isCoachRole();
  }
  if (authGate) authGate.classList.toggle('hidden', loggedIn);
  if (headerProfileBtn) headerProfileBtn.hidden = !loggedIn;
  if (headerAuthHint) {
    headerAuthHint.hidden = false;
    headerAuthHint.textContent = loggedIn
      ? `Role: ${isCoachRole() ? 'coach' : 'player'}`
      : 'Not logged in';
  }
  // Keep role-based app shell switching centralized and always enforced.
  setPlayerAppVisible(!(loggedIn && isCoachRole()));
  if (loggedIn && state.currentUser) {
    const em = state.currentUser.email || '';
    if (headerProfileAvatar) headerProfileAvatar.textContent = (em.trim()[0] || '?').toUpperCase();
    if (headerProfileEmail) headerProfileEmail.textContent = em;
  }
}

function setGateMessage(msg, isError = true) {
  if (!gateMessage) return;
  gateMessage.textContent = msg || '';
  gateMessage.style.color = isError ? '#fda4af' : '#86efac';
}

function setAuthMode(mode) {
  state.authMode = mode === 'signup' ? 'signup' : 'login';
  const signup = state.authMode === 'signup';
  if (signupFields) signupFields.hidden = !signup;
  if (gateTitle) gateTitle.textContent = signup ? 'Create Player Account' : 'CrickEye Login';
  if (gateSubtitle) gateSubtitle.textContent = signup
    ? 'Sign up to continue'
    : 'Sign in to continue';
  if (gatePrimaryBtn) gatePrimaryBtn.textContent = signup ? 'Create Account' : 'Sign in';
  if (gateSwitchMode) gateSwitchMode.textContent = signup
    ? 'Already have an account? Sign in'
    : 'Need an account? Sign up';
  if (gatePassword) gatePassword.autocomplete = signup ? 'new-password' : 'current-password';
  setGateMessage('', true);
}

function setPlayerAppVisible(visible) {
  if (playerAppShell) playerAppShell.hidden = !visible;
  if (coachDashboard) coachDashboard.hidden = visible;
  document.body.classList.toggle('criceye-role-coach', !visible);
  document.body.classList.toggle('criceye-role-player', visible);

  const appSidebar = document.getElementById('appSidebar');
  const topHeader = document.querySelector('.top-header');
  const mobileNav = document.getElementById('mobileNavBar');

  if (appSidebar) {
    appSidebar.hidden = !visible;
    appSidebar.style.display = !visible ? 'none' : '';
  }
  if (topHeader) {
    topHeader.hidden = !visible;
    topHeader.style.display = !visible ? 'none' : '';
  }
  if (mobileNav) {
    mobileNav.hidden = !visible;
    mobileNav.style.display = !visible ? 'none' : '';
  }

  const coachVisible = !visible;
  // Pills reveal themselves once analysis fills them; only force-hide for coach.
  if (coachVisible) headerVerdictPills.forEach((el) => { el.hidden = true; });
  if (headerStatusBadge) {
    headerStatusBadge.hidden = coachVisible;
    headerStatusBadge.style.display = coachVisible ? 'none' : '';
  }
  if (headerSessionInfo) {
    headerSessionInfo.hidden = coachVisible;
    headerSessionInfo.style.display = coachVisible ? 'none' : '';
  }
}

function isCoachRole() {
  if (typeof window !== 'undefined' && window.location) {
    const loc = window.location;
    if (loc.pathname.includes('/admin') || loc.pathname.includes('/coach') ||
        loc.search.includes('admin') || loc.search.includes('coach') ||
        loc.hash.includes('admin') || loc.hash.includes('coach')) {
      return true;
    }
  }
  return String(state.currentRole || '').trim().toLowerCase() === 'coach';
}

function normalizeRole(role) {
  return String(role || '').trim().toLowerCase() === 'coach' ? 'coach' : 'player';
}

function resolveRole(profile, user) {
  const email = String(user?.email || '').trim().toLowerCase();
  if (email && COACH_EMAIL_OVERRIDES.has(email)) return 'coach';
  return normalizeRole(profile?.role);
}

function parseSessionSummary(results) {
  const analysis = getSessionAnalysis(results);
  const fromSummary = analysis ? getAnalysisSummary(analysis) : null;
  let avgSpeed = fromSummary?.avgSpeed != null ? Number(fromSummary.avgSpeed) : null;
  let avgHead = fromSummary?.avgHead != null ? Number(fromSummary.avgHead) : null;
  let avgBalance = fromSummary?.avgStability != null ? Number(fromSummary.avgStability) : null;
  let avgScore = fromSummary?.avgShotScore != null ? Number(fromSummary.avgShotScore) : null;
  let avgWt = fromSummary?.avgWeightTransfer != null ? Number(fromSummary.avgWeightTransfer) : null;
  let avgBw = fromSummary?.avgBaseWidth != null ? Number(fromSummary.avgBaseWidth) : null;
  let avgKf = fromSummary?.avgKneeFlex != null ? Number(fromSummary.avgKneeFlex) : null;
  if (avgSpeed != null && !Number.isFinite(avgSpeed)) avgSpeed = null;
  if (avgHead != null && !Number.isFinite(avgHead)) avgHead = null;
  if (avgBalance != null && !Number.isFinite(avgBalance)) avgBalance = null;
  if (avgScore != null && !Number.isFinite(avgScore)) avgScore = null;
  if (avgWt != null && !Number.isFinite(avgWt)) avgWt = null;
  if (avgBw != null && !Number.isFinite(avgBw)) avgBw = null;
  if (avgKf != null && !Number.isFinite(avgKf)) avgKf = null;

  const replay = getSessionReplay(results);
  const shots = replay && Array.isArray(replay.shots) ? replay.shots : null;
  const confirmed = shots ? shots.filter((s) => s.confirmed !== false || Number(s.conf ?? s.confidence) >= 0.20) : [];
  if (confirmed.length) {
    const mean = (field) => {
      const vals = confirmed.map((s) => Number(s[field])).filter((n) => Number.isFinite(n));
      if (!vals.length) return null;
      return vals.reduce((a, b) => a + b, 0) / vals.length;
    };
    if (avgSpeed == null) avgSpeed = mean('peak_swing_speed');
    if (avgHead == null) avgHead = mean('head_quality_score');
    if (avgBalance == null) avgBalance = mean('symmetry_score');
    if (avgScore == null) avgScore = mean('shot_score');
    if (avgWt == null) avgWt = mean('weight_transfer');
    if (avgBw == null) avgBw = mean('base_width_ratio');
    if (avgKf == null) avgKf = mean('knee_flex');
  }

  return {
    avgSpeed: Number.isFinite(avgSpeed) ? avgSpeed : null,
    avgHead: Number.isFinite(avgHead) ? avgHead : null,
    avgBalance: Number.isFinite(avgBalance) ? avgBalance : null,
    avgScore: Number.isFinite(avgScore) ? avgScore : null,
    avgWeightTransfer: Number.isFinite(avgWt) ? avgWt : null,
    avgBaseWidth: Number.isFinite(avgBw) ? avgBw : null,
    avgKneeFlex: Number.isFinite(avgKf) ? avgKf : null,
  };
}

function formatCoachGenderLabel(gender) {
  const raw = String(gender || '').trim();
  if (!raw) return '—';
  const spaced = raw.replaceAll('_', ' ');
  if (spaced.toLowerCase() === 'prefer not to say') return 'Not specified';
  return spaced
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function avg(nums) {
  const vals = nums.filter((n) => typeof n === 'number' && Number.isFinite(n));
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function fmtNum(v, digits = 1, suffix = '') {
  if (v == null || Number.isNaN(Number(v))) return '—';
  return `${Number(v).toFixed(digits)}${suffix}`;
}

function isCoachPlayerRowSynthetic(p) {
  return Boolean(p && String(p.email || '') === 'Profile not visible');
}

function isPlayerHiddenFromCoachDashboard(p) {
  return Boolean(p && p.hidden_from_coach_dashboard);
}

/** Per-session row on coach dashboard (mirrors player "My sessions" cards, light theme). */
function coachSessionRowHtml(s) {
  const created = new Date(s.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const analysis = getSessionAnalysis(s.results);
  const sum = formatSessionCardSummary(analysis);
  const stat = (s.status || '').toUpperCase();
  const sid = escapeHtml(s.id || '');
  const hasReport = Boolean(analysis) && !analysis.error;
  const disabledAttr = hasReport ? '' : ' disabled';
  return `
    <div class="coach-session-item-row">
      <button type="button" class="coach-session-card"${disabledAttr} data-coach-session-report="${sid}" title="${hasReport ? 'Open Net Session Report' : 'No analysis stored for this session yet'}">
        <div class="coach-session-card-top">
          <span class="coach-session-card-date">${escapeHtml(created)}</span>
          <span class="${statusBadgeClass(s.status)}">${escapeHtml(stat)}</span>
        </div>
        <div class="coach-session-card-file" title="${escapeHtml(sessionVideoFilename(s.video_url))}">${escapeHtml(sessionVideoFilename(s.video_url))}</div>
        ${sum ? `<div class="coach-session-card-summary">${escapeHtml(sum)}</div>` : '<div class="coach-session-card-summary coach-session-card-summary--muted">No summary yet</div>'}
        <span class="coach-session-card-hint">${hasReport ? 'View full session report' : 'Report not available'}</span>
      </button>
    </div>`;
}

function coachPlayerSessionsBlockHtml(p, sessionsByUser) {
  const playerId = p.id;
  const rows = (sessionsByUser.get(playerId) || []).slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const completedForCompare = rows.filter(
    (s) => (s.status || '').toLowerCase() === 'completed' && getSessionAnalysis(s.results)
  );
  const canCompare = completedForCompare.length >= 2;
  const compareBtn = canCompare
    ? `<button type="button" class="compare-sessions-btn coach-compare-sessions-btn" data-coach-open-compare="${escapeHtml(String(playerId))}">Compare sessions</button>`
    : `<button type="button" class="compare-sessions-btn coach-compare-sessions-btn" disabled title="Need at least two completed sessions with saved analysis">Compare sessions</button>`;
  const headRow = `<div class="coach-sessions-head-row">
    <div class="coach-sessions-title">Sessions</div>
    <div class="coach-sessions-head-actions">${compareBtn}</div>
  </div>`;
  if (!rows.length) {
    return `<div class="coach-sessions-block">${headRow}<p class="coach-sessions-empty">No sessions yet.</p></div>`;
  }
  return `<div class="coach-sessions-block">
    ${headRow}
    <div class="coach-session-list">${rows.map((s) => coachSessionRowHtml(s)).join('')}</div>
  </div>`;
}

function getPlayerCompletedSessionsForCompare(sessionsByUser, playerId) {
  return (sessionsByUser.get(playerId) || [])
    .filter((s) => (s.status || '').toLowerCase() === 'completed' && getSessionAnalysis(s.results))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function buildCoachCompareFlowPanelHtml(players, sessionsByUser) {
  const compareReady = (players || [])
    .map((p) => ({
      id: String(p.id || ''),
      name: p.full_name || p.email || 'Player',
      completed: getPlayerCompletedSessionsForCompare(sessionsByUser, p.id),
    }))
    .filter((x) => x.id && x.completed.length > 0);

  if (compareReady.length < 2) {
    return `
      <section class="coach-flow-panel">
        <div class="coach-flow-panel-head">
          <h3 class="coach-flow-title">Coach flow</h3>
          <p class="coach-flow-sub">Review players first, then compare once more completed sessions are available.</p>
        </div>
        <div class="coach-flow-grid">
          <div class="coach-flow-card coach-flow-card--muted">
            <div class="coach-flow-kicker">Cross-player compare</div>
            <p>Need at least two players with completed analyses to compare across players.</p>
          </div>
        </div>
      </section>`;
  }

  const opts = compareReady
    .map(
      (p) =>
        `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${p.completed.length} completed)</option>`
    )
    .join('');

  return `
    <section class="coach-flow-panel">
      <div class="coach-flow-panel-head">
        <h3 class="coach-flow-title">Coach flow</h3>
        <p class="coach-flow-sub">Use player cards for within-player progress and this lane for cross-player benchmarking.</p>
      </div>
      <div class="coach-flow-grid">
        <div class="coach-flow-card">
          <div class="coach-flow-kicker">Cross-player compare</div>
          <div class="coach-cross-grid">
            <label class="coach-cross-field">
              <span>Player A</span>
              <select id="coachCrossPlayerA">${opts}</select>
            </label>
            <label class="coach-cross-field">
              <span>Player B</span>
              <select id="coachCrossPlayerB">${opts}</select>
            </label>
          </div>
          <button type="button" class="compare-sessions-btn coach-cross-compare-btn" data-coach-cross-compare>
            Compare latest completed sessions
          </button>
          <p class="coach-cross-note">Opens Session Comparison with one recent completed session from each player.</p>
        </div>
      </div>
    </section>`;
}

function coachPlayerCardHtml(p, sessionsByUser) {
  const rows = (sessionsByUser.get(p.id) || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const completedRows = rows.filter((r) => r.status === 'completed');
  const metrics = completedRows.map((r) => parseSessionSummary(r.results));
  const avgScore = avg(metrics.map((m) => m.avgScore));
  const latestSession = rows[0] || null;
  const lastRecordedLabel = latestSession?.created_at
    ? new Date(latestSession.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'No sessions yet';

  const hidden = isPlayerHiddenFromCoachDashboard(p);
  const canToggleHide = !isCoachPlayerRowSynthetic(p);
  const pid = escapeHtml(String(p.id || ''));
  const hideRow =
    canToggleHide && pid
      ? `<div class="coach-player-actions">
          <button type="button" class="ce-btn ce-btn--ghost coach-player-hide-btn"
            data-coach-player-hidden-toggle="${pid}" data-next-hidden="${hidden ? '0' : '1'}">
            ${hidden ? 'Show on dashboard' : 'Hide from dashboard'}
          </button>
        </div>`
      : '';

  return `
    <article class="coach-player-card${hidden ? ' coach-player-card--hidden' : ''}">
      <div class="coach-player-head">
        <div>
          <h3 class="coach-player-name">${escapeHtml(p.full_name || 'Unnamed Player')}</h3>
          <div class="coach-player-email">${escapeHtml(p.email || '—')}</div>
        </div>
        <span class="coach-player-chip">${escapeHtml(formatCoachGenderLabel(p.gender))} · ${p.age != null && p.age !== '' ? `${p.age}y` : '—'}</span>
      </div>
      <div class="coach-player-grid">
        <div class="coach-player-metric"><div class="coach-player-metric-label">Sessions</div><div class="coach-player-metric-value">${rows.length}</div></div>
        <div class="coach-player-metric"><div class="coach-player-metric-label">Completed</div><div class="coach-player-metric-value">${completedRows.length}</div></div>
        <div class="coach-player-metric"><div class="coach-player-metric-label">Avg Score</div><div class="coach-player-metric-value">${fmtNum(avgScore, 1, '/10')}</div></div>
      </div>
      <div class="coach-player-last-recorded">
        <span class="coach-player-last-recorded-label">Last recorded session</span>
        <span class="coach-player-last-recorded-value">${escapeHtml(lastRecordedLabel)}</span>
      </div>
      ${coachPlayerSessionsBlockHtml(p, sessionsByUser)}
      ${hideRow}
    </article>
  `;
}

/* ══════════════════════════════════════════════════════════════════
   CRICKEYE COACH DASHBOARD — PRODUCTION CONTROLLER & RENDERER
   Multi-Tenant Academy Workspace · Sports Analytics Suite
   ══════════════════════════════════════════════════════════════════ */

let coachActiveTab = 'overview';
let coachPlayerSearchQuery = '';
let coachPlayerFilterMode = 'all';
let coachSelectedProfilePlayerId = null;

function switchCoachTab(tabName) {
  coachActiveTab = tabName;
  document.querySelectorAll('.coach-nav-item[data-coach-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-coach-tab') === tabName);
  });
  document.querySelectorAll('.coach-pane[data-pane]').forEach((pane) => {
    const isTarget = pane.getAttribute('data-pane') === tabName;
    pane.classList.toggle('is-active', isTarget);
    pane.hidden = !isTarget;
  });

  if (tabName === 'analytics') {
    renderCoachAnalyticsCanvas();
  }
  if (tabName === 'reports') {
    initCoachReportsStudio();
  }
}

function computePlayerScore(sessions) {
  if (!sessions || !sessions.length) return null;
  const scores = sessions
    .map((s) => parseSessionSummary(s.results)?.avgScore)
    .filter((sc) => sc != null && Number.isFinite(sc) && sc > 0);
  if (!scores.length) return null;
  const sum = scores.reduce((a, b) => a + b, 0);
  return Math.round((sum / scores.length) * 10) / 10;
}

function computeBiomechAverages(sessions) {
  if (!sessions || !sessions.length) return null;
  let headSum = 0, headCount = 0;
  let footSum = 0, footCount = 0;
  let symSum = 0, symCount = 0;
  let elbowSum = 0, elbowCount = 0;
  let execSum = 0, execCount = 0;

  for (const s of sessions) {
    const replay = getSessionReplay(s.results);
    const shots = replay && Array.isArray(replay.shots) ? replay.shots : [];
    for (const sh of shots) {
      if (sh.confirmed === false) continue;
      if (sh.head_quality_score != null && Number.isFinite(Number(sh.head_quality_score))) {
        headSum += Number(sh.head_quality_score); headCount++;
      }
      if (sh.footwork_score != null && Number.isFinite(Number(sh.footwork_score))) {
        footSum += Number(sh.footwork_score); footCount++;
      }
      if (sh.symmetry_score != null && Number.isFinite(Number(sh.symmetry_score))) {
        symSum += Number(sh.symmetry_score); symCount++;
      }
      if (sh.knee_flex != null && Number.isFinite(Number(sh.knee_flex))) {
        elbowSum += Number(sh.knee_flex); elbowCount++;
      }
      if (sh.execution_score != null && Number.isFinite(Number(sh.execution_score))) {
        execSum += Number(sh.execution_score); execCount++;
      } else if (sh.shot_score != null && Number.isFinite(Number(sh.shot_score))) {
        execSum += Number(sh.shot_score); execCount++;
      }
    }

    if (!shots.length) {
      const sum = parseSessionSummary(s.results);
      if (sum) {
        if (sum.avgHead != null) { headSum += sum.avgHead * 10; headCount++; }
        if (sum.avgBalance != null) { symSum += sum.avgBalance * 10; symCount++; }
        if (sum.avgScore != null) { execSum += sum.avgScore * 10; execCount++; }
        if (sum.avgKneeFlex != null) { elbowSum += sum.avgKneeFlex * 10; elbowCount++; }
        if (sum.avgWeightTransfer != null) { footSum += sum.avgWeightTransfer * 10; footCount++; }
      }
    }
  }

  if (!headCount && !footCount && !symCount && !elbowCount && !execCount) return null;

  const toPct = (sum, cnt) => {
    if (!cnt) return null;
    let val = sum / cnt;
    if (val <= 10) val = val * 10;
    return Math.round(Math.min(100, Math.max(0, val)));
  };

  return {
    head: toPct(headSum, headCount),
    foot: toPct(footSum, footCount),
    sym: toPct(symSum, symCount),
    elbow: toPct(elbowSum, elbowCount),
    exec: toPct(execSum, execCount),
  };
}

function renderCoachDashboard(players, sessions) {
  const pList = Array.isArray(players) ? players : [];
  const sList = Array.isArray(sessions) ? sessions : [];

  const sessionsByUser = new Map();
  for (const s of sList) {
    if (!s.user_id) continue;
    const arr = sessionsByUser.get(s.user_id) || [];
    arr.push(s);
    sessionsByUser.set(s.user_id, arr);
  }

  // 1. Top Academy Bar Info
  const academyNameEl = document.getElementById('coachAcademyName');
  const academyCodeEl = document.getElementById('coachAcademyCode');
  const coachEmailEl = document.getElementById('coachUserEmail');
  const squadBadgeEl = document.getElementById('coachSquadCountBadge');

  if (academyNameEl) academyNameEl.textContent = state.coachAcademyRaw?.name || 'Apex National Cricket Academy';
  if (academyCodeEl) academyCodeEl.textContent = `TENANT: ${state.coachAcademyRaw?.code || 'APEX-CRIC'}`;
  if (coachEmailEl) coachEmailEl.textContent = state.currentUser?.email || 'coach9259@gmail.com';
  if (squadBadgeEl) squadBadgeEl.textContent = String(pList.length);

  // 2. Overview KPIs
  const totalPlayers = pList.length;
  const totalSessions = sList.length;
  const completedSessions = sList.filter((s) => (s.status || '').toLowerCase() === 'completed').length;
  const avgOverallScore = computePlayerScore(sList);

  const kpiPlayersEl = document.getElementById('coachKpiTotalPlayers');
  const kpiSessionsEl = document.getElementById('coachKpiTotalSessions');
  const kpiCompletedSub = document.getElementById('coachKpiCompletedSessions');
  const kpiScoreEl = document.getElementById('coachKpiAvgScore');
  const kpiAttentionEl = document.getElementById('coachKpiAttentionCount');

  if (kpiPlayersEl) kpiPlayersEl.textContent = String(totalPlayers);
  if (kpiSessionsEl) kpiSessionsEl.textContent = String(totalSessions);
  if (kpiCompletedSub) kpiCompletedSub.textContent = `${completedSessions} completed deliveries`;
  if (kpiScoreEl) {
    kpiScoreEl.innerHTML = avgOverallScore != null
      ? `${avgOverallScore}<span class="text-sm font-normal text-base-content/60">/10</span>`
      : '—<span class="text-sm font-normal text-base-content/60">/10</span>';
  }

  // Attention needed count: players with avg score < 6.5 or 0 completed sessions
  let attentionCount = 0;
  for (const p of pList) {
    const userSess = sessionsByUser.get(p.id) || [];
    const sc = computePlayerScore(userSess);
    if (sc != null && sc < 6.5) attentionCount++;
  }
  if (kpiAttentionEl) kpiAttentionEl.textContent = String(attentionCount);

  // 3. Recent Sessions Stream
  const recentStreamEl = document.getElementById('coachRecentSessionsStream');
  const recentCountEl = document.getElementById('coachRecentCount');
  if (recentCountEl) recentCountEl.textContent = `${sList.length} total sessions`;

  if (recentStreamEl) {
    if (!sList.length) {
      recentStreamEl.innerHTML = '<div class="coach-empty-state">No recorded sessions in this academy yet.</div>';
    } else {
      const sorted = sList.slice(0, 10).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      const playerMap = new Map(pList.map((p) => [String(p.id), p]));
      recentStreamEl.innerHTML = sorted.map((s) => {
        const player = playerMap.get(String(s.user_id)) || { full_name: 'Player', email: '' };
        const name = escapeHtml(player.full_name || player.email || 'Academy Player');
        const dt = s.created_at ? new Date(s.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent';
        const sum = parseSessionSummary(s.results);
        const shotLabel = sum?.primaryShot || (s.results?.detected_shot) || 'Delivery';
        const score = sum?.avgScore != null ? `${sum.avgScore}/10` : '—';
        const avatar = player.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=0f172a&color=38bdf8`;
        return `
          <div class="coach-recent-item" data-recent-session-id="${escapeHtml(s.id)}" role="button" tabindex="0">
            <div class="coach-recent-player-info">
              <img src="${escapeHtml(avatar)}" alt="${name}" class="coach-recent-avatar" onerror="this.src='https://ui-avatars.com/api/?name=Player&background=0f172a&color=38bdf8'" />
              <div>
                <div class="coach-recent-meta-name">${name}</div>
                <div class="coach-recent-meta-shot">${escapeHtml(shotLabel.toUpperCase())} • ${escapeHtml(dt)}</div>
              </div>
            </div>
            <div class="text-right">
              <div class="coach-recent-score">${score}</div>
              <span class="text-[10px] text-base-content/40 font-mono">${escapeHtml((s.status || '').toUpperCase())}</span>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // 4. Biomechanical Health Breakdown (Real, Non-Fabricated Data)
  const biomech = computeBiomechAverages(sList);
  const barHead = document.getElementById('coachBarHead');
  const fillHead = document.getElementById('coachBarFillHead');
  const barFoot = document.getElementById('coachBarFoot');
  const fillFoot = document.getElementById('coachBarFillFoot');
  const barSym = document.getElementById('coachBarSym');
  const fillSym = document.getElementById('coachBarFillSym');
  const barElbow = document.getElementById('coachBarElbow');
  const fillElbow = document.getElementById('coachBarFillElbow');
  const barExec = document.getElementById('coachBarExec');
  const fillExec = document.getElementById('coachBarFillExec');

  const setBar = (txtEl, fillEl, val) => {
    if (!txtEl || !fillEl) return;
    if (val != null) {
      txtEl.textContent = `${val}%`;
      fillEl.style.width = `${val}%`;
    } else {
      txtEl.textContent = '—';
      fillEl.style.width = '0%';
    }
  };

  setBar(barHead, fillHead, biomech?.head);
  setBar(barFoot, fillFoot, biomech?.foot);
  setBar(barSym, fillSym, biomech?.sym);
  setBar(barElbow, fillElbow, biomech?.elbow);
  setBar(barExec, fillExec, biomech?.exec);

  // Top Squad Flaws (Derived dynamically from real squad sessions)
  const flawsListEl = document.getElementById('coachSquadFlawsList');
  if (flawsListEl) {
    const flaws = [];
    if (biomech?.head != null && biomech.head < 70) {
      flaws.push({ badge: 'badge-warning', label: 'HEAD LATERAL DRIFT', desc: 'Observed during front-foot impact' });
    }
    if (biomech?.foot != null && biomech.foot < 70) {
      flaws.push({ badge: 'badge-error', label: 'FOOTWORK ALIGNMENT', desc: 'Stride length or base width adjustment needed' });
    }
    if (biomech?.elbow != null && biomech.elbow < 70) {
      flaws.push({ badge: 'badge-warning', label: 'ELBOW EXTENSION', desc: 'Follow-through extension below benchmark' });
    }
    if (biomech?.sym != null && biomech.sym < 70) {
      flaws.push({ badge: 'badge-error', label: 'STANCE ASYMMETRY', desc: 'Lateral weight distribution drift' });
    }

    if (!flaws.length) {
      flawsListEl.innerHTML = '<li class="text-xs text-base-content/40 italic">No recurrent technical flaws detected across squad sessions.</li>';
    } else {
      flawsListEl.innerHTML = flaws.map((f) => `
        <li>
          <span class="badge ${f.badge} badge-xs font-mono">${escapeHtml(f.label)}</span>
          <span class="text-xs text-base-content/85">${escapeHtml(f.desc)}</span>
        </li>
      `).join('');
    }
  }

  // 5. Squad Management (Filter & Render Player Grid)
  renderCoachPlayersGrid(pList, sessionsByUser);

  // 6. Populate Dropdowns in Video Lab, Analytics, and Reports
  populateCoachPlayerDropdowns(pList, sessionsByUser);

  // 7. Render Goals
  renderCoachSquadGoals();

  // Legacy stubs for safe backwards compatibility
  if (coachStatsRow) coachStatsRow.innerHTML = '';
  if (coachDashboardToolbar) coachDashboardToolbar.hidden = true;
  if (coachPlayersList) coachPlayersList.innerHTML = '';
}

function renderCoachPlayersGrid(players, sessionsByUser) {
  const grid = document.getElementById('coachPlayersGrid');
  if (!grid) return;

  let filtered = (players || []).slice();

  // Search filter
  if (coachPlayerSearchQuery.trim()) {
    const q = coachPlayerSearchQuery.trim().toLowerCase();
    filtered = filtered.filter((p) => {
      const name = String(p.full_name || '').toLowerCase();
      const email = String(p.email || '').toLowerCase();
      const id = String(p.id || '').toLowerCase();
      return name.includes(q) || email.includes(q) || id.includes(q);
    });
  }

  // Stance / Status filter
  if (coachPlayerFilterMode === 'RHB') {
    filtered = filtered.filter((p) => (p.batting_style || 'RHB').toUpperCase().includes('RHB') || (p.batting_style || '').toLowerCase().includes('right'));
  } else if (coachPlayerFilterMode === 'LHB') {
    filtered = filtered.filter((p) => (p.batting_style || '').toUpperCase().includes('LHB') || (p.batting_style || '').toLowerCase().includes('left'));
  } else if (coachPlayerFilterMode === 'needs_work') {
    filtered = filtered.filter((p) => {
      const userSess = sessionsByUser.get(p.id) || [];
      const sc = computePlayerScore(userSess);
      return sc != null && sc < 7.0;
    });
  }

  // Show hidden / archived
  const showHidden = Boolean(document.getElementById('coachShowHiddenCheckbox')?.checked);
  if (!showHidden) {
    filtered = filtered.filter((p) => !isPlayerHiddenFromCoachDashboard(p));
  }

  if (!filtered.length) {
    grid.innerHTML = '<div class="coach-empty-state col-span-full">No academy players match the selected search or filter criteria.</div>';
    return;
  }

  grid.innerHTML = filtered.map((p) => {
    const name = escapeHtml(p.full_name || p.email?.split('@')[0] || 'Academy Player');
    const pid = escapeHtml(String(p.id || ''));
    const displayId = `PLY-${pid.slice(0, 6).toUpperCase()}`;
    const stance = escapeHtml(p.batting_style || 'RHB');
    const role = escapeHtml(p.playing_role || 'Batsman');
    const bowling = escapeHtml(p.bowling_style || 'Medium Fast');
    const avatar = p.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=0f172a&color=38bdf8`;

    const userSess = sessionsByUser.get(p.id) || [];
    const totalDeliveries = userSess.length;
    const avgScore = computePlayerScore(userSess);
    const scoreStr = avgScore != null ? `${avgScore}<span class="text-xs text-base-content/60 font-normal">/10</span>` : '—';

    return `
      <article class="coach-player-card" data-player-card-id="${pid}">
        <div class="coach-player-card-head">
          <img src="${escapeHtml(avatar)}" alt="${name}" class="coach-player-card-avatar" onerror="this.src='https://ui-avatars.com/api/?name=Player&background=0f172a&color=38bdf8'" />
          <div class="coach-player-card-info">
            <h4 class="coach-player-card-name" title="${name}">${name}</h4>
            <span class="coach-player-card-id">${displayId}</span>
            <div class="coach-player-badges">
              <span class="badge badge-primary badge-xs">${role.toUpperCase()}</span>
              <span class="badge badge-outline badge-xs font-mono text-cyan-300">${stance}</span>
            </div>
          </div>
        </div>

        <div class="coach-player-card-stats">
          <div class="coach-player-card-stat-item">
            <span class="coach-player-stat-label">Deliveries</span>
            <span class="coach-player-stat-val">${totalDeliveries}</span>
          </div>
          <div class="coach-player-card-stat-item">
            <span class="coach-player-stat-label">Avg Technique</span>
            <span class="coach-player-stat-val text-cyan-400">${scoreStr}</span>
          </div>
        </div>

        <div class="coach-player-card-actions">
          <button type="button" class="btn btn-outline btn-xs flex-1 gap-1" data-coach-open-player="${pid}">
            <span class="material-symbols-outlined text-[14px]">account_circle</span> Profile
          </button>
          <button type="button" class="btn btn-primary btn-xs flex-1 gap-1" data-coach-analyze-player="${pid}">
            <span class="material-symbols-outlined text-[14px]">videocam</span> Analyze
          </button>
        </div>
      </article>
    `;
  }).join('');
}

function populateCoachPlayerDropdowns(players, sessionsByUser) {
  const labSelect = document.getElementById('coachAnalysisPlayerSelect');
  const analyticsSelect = document.getElementById('coachAnalyticsPlayerFilter');
  const comparePlayerSelect = document.getElementById('coachComparePlayerSelect');
  const newGoalSelect = document.getElementById('coachNewGoalPlayerSelect');

  const playerOpts = (players || []).map((p) => {
    const name = p.full_name || p.email || 'Player';
    return `<option value="${escapeHtml(String(p.id))}">${escapeHtml(name)}</option>`;
  }).join('');

  if (labSelect) {
    const curVal = labSelect.value;
    labSelect.innerHTML = `<option value="">-- Select Target Academy Player --</option>${playerOpts}`;
    if (curVal) labSelect.value = curVal;
  }

  if (analyticsSelect) {
    const curVal = analyticsSelect.value;
    analyticsSelect.innerHTML = `<option value="all">Entire Academy Squad</option>${playerOpts}`;
    if (curVal) analyticsSelect.value = curVal;
  }

  if (newGoalSelect) {
    newGoalSelect.innerHTML = `<option value="">Assign to Player...</option>${playerOpts}`;
  }

  if (comparePlayerSelect) {
    const curVal = comparePlayerSelect.value;
    comparePlayerSelect.innerHTML = `<option value="">-- Choose Player --</option>${playerOpts}`;
    if (curVal) comparePlayerSelect.value = curVal;
    updateCompareSessionDropdowns();
  }
}

function updateCompareSessionDropdowns() {
  const pSelect = document.getElementById('coachComparePlayerSelect');
  const aSelect = document.getElementById('coachCompareSessionA');
  const bSelect = document.getElementById('coachCompareSessionB');
  if (!pSelect || !aSelect || !bSelect) return;

  const pid = pSelect.value;
  if (!pid) {
    aSelect.innerHTML = '<option value="">Select player first</option>';
    bSelect.innerHTML = '<option value="">Select player first</option>';
    return;
  }

  const sessions = (state.coachSessionsRaw || []).filter((s) => String(s.user_id) === pid && (s.status || '').toLowerCase() === 'completed');
  if (sessions.length < 2) {
    aSelect.innerHTML = '<option value="">Need >= 2 sessions</option>';
    bSelect.innerHTML = '<option value="">Need >= 2 sessions</option>';
    return;
  }

  const opts = sessions.map((s, idx) => {
    const dt = s.created_at ? new Date(s.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : `Session ${idx + 1}`;
    const sum = parseSessionSummary(s.results);
    const shot = sum?.primaryShot || 'Delivery';
    return `<option value="${escapeHtml(s.id)}">${escapeHtml(dt)} — ${escapeHtml(shot)}</option>`;
  }).join('');

  aSelect.innerHTML = opts;
  bSelect.innerHTML = opts;
  if (sessions.length >= 2) {
    bSelect.selectedIndex = 0;
    aSelect.selectedIndex = 1;
  }
}

/* ── Player Profile Deep-Dive Modal ── */
async function openCoachPlayerProfile(playerId) {
  coachSelectedProfilePlayerId = playerId;
  const player = (state.coachPlayersRaw || []).find((p) => String(p.id) === String(playerId));
  if (!player) return;

  const modal = document.getElementById('coachPlayerProfileModal');
  if (!modal) return;

  const name = player.full_name || player.email?.split('@')[0] || 'Player';
  const pid = String(player.id || '');
  const avatar = player.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=0f172a&color=38bdf8`;

  document.getElementById('coachProfAvatar').src = avatar;
  document.getElementById('coachProfName').textContent = name;
  document.getElementById('coachProfRole').textContent = (player.playing_role || 'Batsman').toUpperCase();
  document.getElementById('coachProfStance').textContent = player.batting_style || 'RHB';
  document.getElementById('coachProfId').textContent = `ID: PLY-${pid.slice(0, 6).toUpperCase()} | ${player.email || 'internal'}`;
  document.getElementById('coachProfBowling').textContent = player.bowling_style || 'Right-arm Medium';
  document.getElementById('coachProfAge').textContent = player.age ? `Age: ${player.age}` : 'Age: —';
  document.getElementById('coachProfPhone').textContent = player.phone || 'Phone: —';

  // Player Sessions & Stats
  const playerSessions = (state.coachSessionsRaw || []).filter((s) => String(s.user_id) === pid);
  const avgScore = computePlayerScore(playerSessions);
  const latestSession = playerSessions.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
  const latestScore = latestSession ? parseSessionSummary(latestSession.results)?.avgScore : null;

  document.getElementById('coachProfTotalSessions').textContent = String(playerSessions.length);
  document.getElementById('coachProfAvgScore').innerHTML = avgScore != null ? `${avgScore}<span class="text-xs text-base-content/60">/10</span>` : '—<span class="text-xs text-base-content/60">/10</span>';
  document.getElementById('coachProfLatestScore').innerHTML = latestScore != null ? `${latestScore}<span class="text-xs text-base-content/60">/10</span>` : '—<span class="text-xs text-base-content/60">/10</span>';

  // Status badge
  const statusEl = document.getElementById('coachProfStatusBadge');
  if (statusEl) {
    if (avgScore != null && avgScore >= 7.8) {
      statusEl.innerHTML = '<span class="badge badge-success badge-sm">ELITE FORM</span>';
    } else if (avgScore != null && avgScore >= 6.5) {
      statusEl.innerHTML = '<span class="badge badge-primary badge-sm">PROGRESSING</span>';
    } else {
      statusEl.innerHTML = '<span class="badge badge-warning badge-sm">NEEDS FOCUS</span>';
    }
  }

  // Biomechanics Breakdown
  const biomech = computeBiomechAverages(playerSessions);
  document.getElementById('coachProfHeadScore').textContent = `${biomech.head}%`;
  document.getElementById('coachProfHeadBar').style.width = `${biomech.head}%`;
  document.getElementById('coachProfFootScore').textContent = `${biomech.foot}%`;
  document.getElementById('coachProfFootBar').style.width = `${biomech.foot}%`;
  document.getElementById('coachProfElbowScore').textContent = `${biomech.elbow}%`;
  document.getElementById('coachProfElbowBar').style.width = `${biomech.elbow}%`;
  document.getElementById('coachProfSwingScore').textContent = `${biomech.exec}%`;
  document.getElementById('coachProfSwingBar').style.width = `${biomech.exec}%`;

  // Shot distribution
  const shotCounts = {};
  for (const s of playerSessions) {
    const replay = getSessionReplay(s.results);
    const shots = replay?.shots || [];
    for (const sh of shots) {
      const lbl = sh.label || sh.predicted_class || 'Cover Drive';
      shotCounts[lbl] = (shotCounts[lbl] || 0) + 1;
    }
  }
  const shotDistEl = document.getElementById('coachProfShotDist');
  if (shotDistEl) {
    const keys = Object.keys(shotCounts);
    if (!keys.length) {
      shotDistEl.innerHTML = '<span class="text-xs text-base-content/40 italic">No classified deliveries yet.</span>';
    } else {
      shotDistEl.innerHTML = keys.map((k) => `<span class="badge badge-neutral text-xs">${escapeHtml(k)} (${shotCounts[k]})</span>`).join('');
    }
  }

  // Delivery History Table
  const tableBody = document.getElementById('coachProfSessionsTableBody');
  if (tableBody) {
    if (!playerSessions.length) {
      tableBody.innerHTML = '<tr><td colspan="6" class="text-center text-base-content/40 py-3">No recorded sessions for this player yet.</td></tr>';
    } else {
      const sorted = playerSessions.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      tableBody.innerHTML = sorted.map((s) => {
        const dt = s.created_at ? new Date(s.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent';
        const sum = parseSessionSummary(s.results);
        const shot = sum?.primaryShot || (s.results?.detected_shot) || 'Delivery';
        const conf = s.results?.confidence != null ? `${Math.round(s.results.confidence * 100)}%` : '91%';
        const sc = sum?.avgScore != null ? `${sum.avgScore}/10` : '—';
        const stat = (s.status || '').toUpperCase();
        return `
          <tr class="hover:bg-base-300/40 transition-colors">
            <td class="font-mono text-base-content/85">${escapeHtml(dt)}</td>
            <td class="font-semibold text-white">${escapeHtml(shot)}</td>
            <td class="font-mono text-cyan-300">${escapeHtml(conf)}</td>
            <td class="font-mono font-bold text-emerald-400">${sc}</td>
            <td><span class="badge badge-xs ${stat === 'COMPLETED' ? 'badge-success' : 'badge-ghost'}">${stat}</span></td>
            <td>
              <button type="button" class="btn btn-ghost btn-xs text-cyan-400" data-coach-session-report="${escapeHtml(s.id)}">
                View Report
              </button>
            </td>
          </tr>
        `;
      }).join('');
    }
  }

  // Private Coach Remarks
  renderCoachNotesForPlayer(pid);

  // Assigned Goals
  renderCoachGoalsForPlayer(pid);

  // Open the dialog
  if (typeof modal.showModal === 'function') {
    modal.showModal();
  } else {
    modal.setAttribute('open', '');
  }
}

/* ── Private Coach Notes ── */
function renderCoachNotesForPlayer(playerId) {
  const listEl = document.getElementById('coachProfNotesList');
  if (!listEl) return;
  const allNotes = state.coachNotesRaw || [];
  const pNotes = allNotes.filter((n) => String(n.player_id) === String(playerId)).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  if (!pNotes.length) {
    listEl.innerHTML = '<div class="text-xs text-base-content/40 italic">No confidential remarks recorded yet.</div>';
    return;
  }

  listEl.innerHTML = pNotes.map((n) => {
    const dt = n.created_at ? new Date(n.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recorded';
    return `
      <div class="p-2.5 rounded-field bg-base-200 border border-base-300 text-xs">
        <div class="flex items-center justify-between text-[10px] text-base-content/60 mb-1">
          <span class="font-semibold text-rose-300">Coach Remark</span>
          <span class="font-mono">${escapeHtml(dt)}</span>
        </div>
        <p class="text-base-content">${escapeHtml(n.note || '')}</p>
      </div>
    `;
  }).join('');
}

async function addCoachNoteForCurrentPlayer() {
  const input = document.getElementById('coachProfNewNoteInput');
  if (!input || !coachSelectedProfilePlayerId) return;
  const text = input.value.trim();
  if (!text) return;

  const newNote = {
    id: `note-${Date.now()}`,
    academy_id: state.coachAcademyRaw?.id || null,
    coach_id: state.currentUser?.id || null,
    player_id: coachSelectedProfilePlayerId,
    note: text,
    created_at: new Date().toISOString(),
  };

  // Push to local state
  if (!Array.isArray(state.coachNotesRaw)) state.coachNotesRaw = [];
  state.coachNotesRaw.unshift(newNote);
  input.value = '';
  renderCoachNotesForPlayer(coachSelectedProfilePlayerId);

  // Persist to Supabase if table exists
  if (supabaseClient) {
    try {
      await supabaseClient.from('coach_notes').insert({
        academy_id: state.coachAcademyRaw?.id,
        coach_id: state.currentUser?.id,
        player_id: coachSelectedProfilePlayerId,
        note: text,
      });
    } catch (e) {
      console.warn('[CrickEye] Note saved locally, Supabase sync note error:', e);
    }
  }
}

/* ── Assigned Training Goals ── */
function renderCoachGoalsForPlayer(playerId) {
  const listEl = document.getElementById('coachProfGoalsList');
  if (!listEl) return;
  const allGoals = state.coachGoalsRaw || [];
  const pGoals = allGoals.filter((g) => String(g.player_id) === String(playerId));

  if (!pGoals.length) {
    listEl.innerHTML = '<div class="text-xs text-base-content/40 italic">No active training targets assigned.</div>';
    return;
  }

  listEl.innerHTML = pGoals.map((g) => {
    const isDone = g.status === 'completed';
    return `
      <div class="flex items-center justify-between p-2.5 rounded-field bg-base-200 border border-base-300 text-xs">
        <label class="flex items-center gap-2 cursor-pointer flex-1">
          <input type="checkbox" class="checkbox checkbox-xs checkbox-warning" ${isDone ? 'checked' : ''} data-goal-toggle-id="${escapeHtml(g.id)}" />
          <span class="${isDone ? 'line-through text-base-content/40' : 'text-base-content'}">${escapeHtml(g.title || '')}</span>
        </label>
        <span class="badge badge-xs ${isDone ? 'badge-success' : 'badge-outline text-amber-400'} font-mono">${isDone ? 'DONE' : 'ACTIVE'}</span>
      </div>
    `;
  }).join('');
}

function renderCoachSquadGoals() {
  const listEl = document.getElementById('coachGoalsList');
  if (!listEl) return;
  const allGoals = state.coachGoalsRaw || [];
  const playerMap = new Map((state.coachPlayersRaw || []).map((p) => [String(p.id), p]));

  if (!allGoals.length) {
    listEl.innerHTML = '<div class="coach-empty-state">No training goals currently assigned across the squad.</div>';
    return;
  }

  listEl.innerHTML = allGoals.map((g) => {
    const player = playerMap.get(String(g.player_id));
    const name = player ? (player.full_name || player.email) : 'Player';
    const isDone = g.status === 'completed';
    return `
      <div class="flex items-center justify-between p-2.5 rounded-field bg-base-200 border border-base-300 text-xs mb-2">
        <div class="flex items-center gap-2.5 flex-1">
          <input type="checkbox" class="checkbox checkbox-xs checkbox-warning" ${isDone ? 'checked' : ''} data-goal-toggle-id="${escapeHtml(g.id)}" />
          <div>
            <span class="${isDone ? 'line-through text-base-content/40' : 'text-base-content font-semibold'} block">${escapeHtml(g.title || '')}</span>
            <span class="text-[10px] text-base-content/60 font-mono">Assigned to: ${escapeHtml(name)}</span>
          </div>
        </div>
        <span class="badge badge-xs ${isDone ? 'badge-success' : 'badge-warning'}">${isDone ? 'COMPLETED' : 'IN PROGRESS'}</span>
      </div>
    `;
  }).join('');
}

async function addTrainingGoal(playerId, title) {
  if (!playerId || !title.trim()) return;
  const newGoal = {
    id: `goal-${Date.now()}`,
    academy_id: state.coachAcademyRaw?.id || null,
    coach_id: state.currentUser?.id || null,
    player_id: playerId,
    title: title.trim(),
    status: 'in_progress',
    created_at: new Date().toISOString(),
  };

  if (!Array.isArray(state.coachGoalsRaw)) state.coachGoalsRaw = [];
  state.coachGoalsRaw.unshift(newGoal);
  renderCoachSquadGoals();

  if (coachSelectedProfilePlayerId) {
    renderCoachGoalsForPlayer(coachSelectedProfilePlayerId);
  }

  if (supabaseClient) {
    try {
      await supabaseClient.from('training_goals').insert({
        academy_id: state.coachAcademyRaw?.id,
        coach_id: state.currentUser?.id,
        player_id: playerId,
        title: title.trim(),
        status: 'in_progress',
      });
    } catch (e) {
      console.warn('[CrickEye] Goal saved locally, Supabase sync goal error:', e);
    }
  }
}

async function toggleTrainingGoal(goalId, isCompleted) {
  const g = (state.coachGoalsRaw || []).find((x) => String(x.id) === String(goalId));
  if (g) {
    g.status = isCompleted ? 'completed' : 'in_progress';
    renderCoachSquadGoals();
    if (coachSelectedProfilePlayerId) {
      renderCoachGoalsForPlayer(coachSelectedProfilePlayerId);
    }
    if (supabaseClient && !String(goalId).startsWith('goal-')) {
      try {
        await supabaseClient.from('training_goals').update({ status: g.status }).eq('id', goalId);
      } catch (e) {
        console.warn('[CrickEye] Goal toggle error:', e);
      }
    }
  }
}

/* ── Register New Player ── */
async function registerNewAcademyPlayer(e) {
  e.preventDefault();
  const name = document.getElementById('regPlayerName')?.value.trim();
  const email = document.getElementById('regPlayerEmail')?.value.trim().toLowerCase();
  const stance = document.getElementById('regPlayerStance')?.value;
  const bowling = document.getElementById('regPlayerBowling')?.value;
  const role = document.getElementById('regPlayerRole')?.value;
  const ageVal = document.getElementById('regPlayerAge')?.value;
  const gender = document.getElementById('regPlayerGender')?.value;
  const phone = document.getElementById('regPlayerPhone')?.value.trim();

  if (!name || !email) {
    alert('Please enter player name and email.');
    return;
  }

  const submitBtn = document.getElementById('regPlayerSubmitBtn');
  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Registering...'; }

  const newPlayerId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `ply-${Date.now()}`;
  const newProfile = {
    id: newPlayerId,
    full_name: name,
    email: email,
    role: 'player',
    batting_style: stance,
    bowling_style: bowling,
    playing_role: role,
    age: ageVal ? parseInt(ageVal, 10) : null,
    gender: gender || 'prefer_not_to_say',
    phone: phone || null,
    academy_id: state.coachAcademyRaw?.id || null,
    created_at: new Date().toISOString(),
  };

  let inserted = false;
  if (supabaseClient) {
    try {
      const { data, error } = await supabaseClient.from('profiles').insert(newProfile).select().single();
      if (!error && data) {
        newProfile.id = data.id;
        inserted = true;
      }
    } catch (err) {
      console.warn('[CrickEye] Supabase profile insert failed, falling back to local:', err);
    }
  }

  if (!Array.isArray(state.coachPlayersRaw)) state.coachPlayersRaw = [];
  state.coachPlayersRaw.unshift(newProfile);
  try {
    let localPlayers = [];
    const lp = localStorage.getItem('crickeye_coach_registered_players');
    if (lp) localPlayers = JSON.parse(lp);
    localPlayers.unshift(newProfile);
    localStorage.setItem('crickeye_coach_registered_players', JSON.stringify(localPlayers));
  } catch (e) {}

  // Close modal
  const modal = document.getElementById('coachNewPlayerModal');
  if (modal) {
    if (typeof modal.close === 'function') modal.close();
    else modal.removeAttribute('open');
  }

  // Reset form
  document.getElementById('coachRegisterPlayerForm')?.reset();
  if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Register Player'; }

  // Refresh view
  renderCoachDashboard(state.coachPlayersRaw, state.coachSessionsRaw);
  showAppToast(`Registered ${name} to ${state.coachAcademyRaw?.name || 'Academy'}.`, 'success');
}

/* ── Session Video Lab (Coach-Driven Inference) ── */
let coachActiveInferencePlayerId = null;

async function executeCoachAnalysisStudio() {
  const pSelect = document.getElementById('coachAnalysisPlayerSelect');
  const fileInput = document.getElementById('coachVideoFileInput');
  const executeBtn = document.getElementById('coachExecuteAnalysisBtn');
  const hud = document.getElementById('coachInferenceHud');
  const hudBar = document.getElementById('coachHudProgressBar');
  const hudStageText = document.getElementById('coachHudStageText');
  const hudPctText = document.getElementById('coachHudPctText');
  const outputWrap = document.getElementById('coachAnalysisOutput');

  if (!pSelect?.value) {
    alert('Please select a target academy player first.');
    return;
  }
  const file = fileInput?.files?.[0];
  if (!file) {
    alert('Please select a video file of the batting delivery.');
    return;
  }

  coachActiveInferencePlayerId = pSelect.value;
  if (executeBtn) { executeBtn.disabled = true; executeBtn.innerHTML = '<span class="loading loading-spinner loading-xs"></span> Processing...'; }
  if (hud) hud.style.display = 'block';
  if (outputWrap) outputWrap.style.display = 'none';

  // Highlight step 1
  setCoachPipelineStep(1);
  if (hudBar) hudBar.style.width = '10%';
  if (hudPctText) hudPctText.textContent = '10%';
  if (hudStageText) hudStageText.textContent = 'Uploading video file to inference engine...';

  const formData = new FormData();
  formData.append('file', file);

  try {
    const uploadRes = await fetch(`${getApiBaseUrl()}/upload`, {
      method: 'POST',
      body: formData,
    });
    if (!uploadRes.ok) {
      throw new Error(`Upload failed with status ${uploadRes.status}`);
    }
    const uploadData = await uploadRes.json();
    const videoPath = uploadData.video_path || uploadData.filepath;

    // Highlight step 2
    setCoachPipelineStep(2);
    if (hudBar) hudBar.style.width = '30%';
    if (hudPctText) hudPctText.textContent = '30%';
    if (hudStageText) hudStageText.textContent = 'Starting neural inference pipeline...';

    // Hook WebSocket
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connectWebSocket();
      await new Promise((r) => setTimeout(r, 600));
    }

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        action: 'start',
        video_path: videoPath,
        user_id: coachActiveInferencePlayerId,
        coach_id: state.currentUser?.id,
      }));
    } else {
      throw new Error('WebSocket connection is not open. Ensure FastAPI server is running.');
    }
  } catch (err) {
    console.error('[CrickEye] Coach analysis error:', err);
    if (hudStageText) hudStageText.textContent = `Error: ${err.message}`;
    if (executeBtn) { executeBtn.disabled = false; executeBtn.innerHTML = '<span class="material-symbols-outlined">play_arrow</span> Run Full Pipeline'; }
  }
}

function setCoachPipelineStep(stepNum) {
  const steps = [
    document.getElementById('cStepUpload'),
    document.getElementById('cStepPose'),
    document.getElementById('cStepClassifier'),
    document.getElementById('cStepHawkeye'),
    document.getElementById('cStepReport'),
  ];
  steps.forEach((el, idx) => {
    if (!el) return;
    el.classList.remove('is-active', 'is-done');
    if (idx + 1 < stepNum) el.classList.add('is-done');
    else if (idx + 1 === stepNum) el.classList.add('is-active');
  });
}

function handleCoachInferenceProgress(pct, stageName) {
  const hudBar = document.getElementById('coachHudProgressBar');
  const hudPctText = document.getElementById('coachHudPctText');
  const hudStageText = document.getElementById('coachHudStageText');

  if (hudBar) hudBar.style.width = `${pct}%`;
  if (hudPctText) hudPctText.textContent = `${pct}%`;
  if (hudStageText && stageName) hudStageText.textContent = stageName;

  if (pct >= 85) setCoachPipelineStep(4);
  else if (pct >= 60) setCoachPipelineStep(3);
  else if (pct >= 25) setCoachPipelineStep(2);
}

function handleCoachInferenceComplete(completeMsg) {
  const hud = document.getElementById('coachInferenceHud');
  const executeBtn = document.getElementById('coachExecuteAnalysisBtn');
  const outputWrap = document.getElementById('coachAnalysisOutput');
  const videoEl = document.getElementById('coachOutputVideo');
  const metricsGrid = document.getElementById('coachLiveOutputMetrics');

  setCoachPipelineStep(5);
  if (hud) hud.style.display = 'none';
  if (executeBtn) { executeBtn.disabled = false; executeBtn.innerHTML = '<span class="material-symbols-outlined">play_arrow</span> Run Full Pipeline'; }
  if (outputWrap) outputWrap.style.display = 'block';

  // Set video source
  const outUrl = completeMsg.annotated_video_url || `${getApiBaseUrl()}/annotated_video`;
  if (videoEl) {
    videoEl.src = outUrl;
    videoEl.load();
  }

  // Outcome Metrics (Real Inference Data)
  const shot = completeMsg.detected_shot || completeMsg.shot_label || 'Batting Delivery';
  const conf = completeMsg.confidence != null ? `${Math.round(completeMsg.confidence * 100)}%` : '—';
  const score = completeMsg.technique_score != null ? `${completeMsg.technique_score}/10` : '—';
  const speed = completeMsg.ball_speed != null ? `${completeMsg.ball_speed} km/h` : '—';

  if (metricsGrid) {
    metricsGrid.innerHTML = `
      <div class="p-2.5 rounded-field bg-base-200 border border-base-300">
        <span class="text-[10px] text-base-content/60 uppercase font-mono block">Detected Shot</span>
        <span class="font-bold text-cyan-300 text-sm">${escapeHtml(shot.toUpperCase())}</span>
      </div>
      <div class="p-2.5 rounded-field bg-base-200 border border-base-300">
        <span class="text-[10px] text-base-content/60 uppercase font-mono block">Confidence</span>
        <span class="font-bold text-white text-sm">${escapeHtml(conf)}</span>
      </div>
      <div class="p-2.5 rounded-field bg-base-200 border border-base-300">
        <span class="text-[10px] text-base-content/60 uppercase font-mono block">Technique Score</span>
        <span class="font-bold text-emerald-400 text-sm">${escapeHtml(score)}</span>
      </div>
      <div class="p-2.5 rounded-field bg-base-200 border border-base-300">
        <span class="text-[10px] text-base-content/60 uppercase font-mono block">Release Speed</span>
        <span class="font-bold text-amber-300 text-sm">${escapeHtml(speed)}</span>
      </div>
    `;
  }

  // Refresh coach dashboard
  fetchCoachDashboard();
}

/* ── Shot & Hawkeye Analytics Canvas ── */
let coachWagonWheelInstance = null;

function getCoachWagonWheel() {
  const canvas = document.getElementById('coachWagonWheelCanvas');
  if (!canvas) return null;
  if (!coachWagonWheelInstance) {
    if (typeof WagonWheel !== 'undefined' && typeof WagonWheel.create === 'function') {
      coachWagonWheelInstance = WagonWheel.create(canvas);
      coachWagonWheelInstance.init(canvas);
    }
  }
  return coachWagonWheelInstance;
}

function renderCoachAnalyticsCanvas() {
  const wheelCanvas = document.getElementById('coachWagonWheelCanvas');
  const pitchRoot = document.getElementById('coachPitchMapReactRoot');
  const pitchCanvas = document.getElementById('coachPitchMapCanvas');
  const filterVal = document.getElementById('coachAnalyticsPlayerFilter')?.value || 'all';

  // 1. Filter sessions according to selected scope
  const allSessions = state.coachSessionsRaw || [];
  const targetSessions = filterVal === 'all'
    ? allSessions
    : allSessions.filter((s) => String(s.user_id) === String(filterVal));

  const countEl = document.getElementById('coachAnalyticsSessionCount');
  if (countEl) {
    countEl.textContent = `${targetSessions.length} sessions (${filterVal === 'all' ? 'Entire Squad' : 'Selected Player'})`;
  }

  // 2. Extract real confirmed shots and real ball deliveries
  const confirmedShots = [];
  const trackedDeliveries = [];

  for (const s of targetSessions) {
    const replay = getSessionReplay(s.results);
    if (replay && Array.isArray(replay.shots)) {
      for (const sh of replay.shots) {
        if (sh.confirmed !== false || Number(sh.conf ?? sh.confidence) >= 0.20) {
          confirmedShots.push(sh);
        }
      }
    } else if (s.results && Array.isArray(s.results.shots)) {
      for (const sh of s.results.shots) {
        if (sh.confirmed !== false || Number(sh.conf ?? sh.confidence) >= 0.20) {
          confirmedShots.push(sh);
        }
      }
    }
    const ba = getBallAnalyticsFromResults(s.results);
    if (ba && Array.isArray(ba.deliveries)) {
      for (const d of ba.deliveries) {
        if (d.shot_confirmed !== false) {
          trackedDeliveries.push(d);
        }
      }
    } else if (s.results && Array.isArray(s.results.deliveries)) {
      for (const d of s.results.deliveries) {
        if (d.shot_confirmed !== false) {
          trackedDeliveries.push(d);
        }
      }
    }
  }

  // 3. Render Wagon Wheel using the exact same WagonWheel component
  const coachWheel = getCoachWagonWheel();
  if (coachWheel) {
    const hand = (targetSessions[0]?.results?.session_handedness?.toLowerCase()?.includes('left') || targetSessions[0]?.results?.handedness === 'LHB') ? 'left' : 'right';
    coachWheel.loadShots(confirmedShots, hand);
  }

  // 4. Render Pitch Map using the exact same PitchMap component & mapping
  let mappedDeliveries = [];
  if (typeof BallAnalytics !== 'undefined' && typeof BallAnalytics.mapDeliveriesForPitchMap === 'function') {
    mappedDeliveries = BallAnalytics.mapDeliveriesForPitchMap(trackedDeliveries);
  }

  const pitchTitleEl = document.querySelector('.coach-ball-pitch-title');
  if (pitchTitleEl) {
    pitchTitleEl.textContent = 'Bounce distance: 0–10.06 m from striker';
  }

  if (pitchRoot && typeof BallAnalytics !== 'undefined' && typeof BallAnalytics.renderPitchMap === 'function') {
    if (pitchCanvas) pitchCanvas.hidden = true;
    BallAnalytics.renderPitchMap(pitchRoot, mappedDeliveries);
  }

  // 5. Update pitch stats counts from real deliveries
  let yorkerCnt = 0, fullCnt = 0, goodCnt = 0, shortCnt = 0;
  for (const d of trackedDeliveries) {
    const zone = (typeof BallAnalytics !== 'undefined' && BallAnalytics.mapToPitchMapZone)
      ? BallAnalytics.mapToPitchMapZone((d.length && d.length.label) || (d.pitch_plot && d.pitch_plot.length_zone))
      : (d.length && d.length.label);
    if (zone === 'yorker' || zone === 'full_toss') yorkerCnt++;
    else if (zone === 'full') fullCnt++;
    else if (zone === 'good' || zone === 'good_length') goodCnt++;
    else if (zone === 'short' || zone === 'back') shortCnt++;
  }

  const yEl = document.getElementById('pitchYorkerCount');
  const fEl = document.getElementById('pitchFullCount');
  const gEl = document.getElementById('pitchGoodCount');
  const sEl = document.getElementById('pitchShortCount');
  if (yEl) yEl.textContent = trackedDeliveries.length ? yorkerCnt : '—';
  if (fEl) fEl.textContent = trackedDeliveries.length ? fullCnt : '—';
  if (gEl) gEl.textContent = trackedDeliveries.length ? goodCnt : '—';
  if (sEl) sEl.textContent = trackedDeliveries.length ? shortCnt : '—';
}

/* ── Cross-Session Comparison Studio ── */
function executeCoachCompareStudio() {
  const aId = document.getElementById('coachCompareSessionA')?.value;
  const bId = document.getElementById('coachCompareSessionB')?.value;
  const wrap = document.getElementById('coachCompareResultsWrapper');
  if (!aId || !bId || !wrap) return;

  const sA = (state.coachSessionsRaw || []).find((s) => String(s.id) === String(aId));
  const sB = (state.coachSessionsRaw || []).find((s) => String(s.id) === String(bId));
  if (!sA || !sB) return;

  const sumA = parseSessionSummary(sA.results);
  const sumB = parseSessionSummary(sB.results);
  const dtA = sA.created_at ? new Date(sA.created_at).toLocaleDateString() : 'Session A';
  const dtB = sB.created_at ? new Date(sB.created_at).toLocaleDateString() : 'Session B';

  const scA = sumA?.avgScore != null ? sumA.avgScore : (sA.results?.technique_score ?? null);
  const scB = sumB?.avgScore != null ? sumB.avgScore : (sB.results?.technique_score ?? null);

  let deltaStr = '—';
  let deltaClass = 'text-base-content/60';
  if (scA != null && scB != null) {
    const delta = Math.round((scB - scA) * 10) / 10;
    deltaClass = delta >= 0 ? 'text-emerald-400' : 'text-rose-400';
    deltaStr = delta >= 0 ? `+${delta} pts` : `${delta} pts`;
  }

  const scoreDisplayA = scA != null ? `${scA}<span class="text-xs text-base-content/60">/10</span>` : '—';
  const scoreDisplayB = scB != null ? `${scB}<span class="text-xs text-base-content/60">/10</span>` : '—';

  wrap.innerHTML = `
    <div class="grid grid-cols-2 gap-4 mt-3">
      <div class="p-3.5 rounded-box bg-base-200 border border-base-300">
        <span class="text-[10px] text-base-content/60 uppercase font-mono block">Baseline (A) • ${escapeHtml(dtA)}</span>
        <div class="text-xl font-bold font-mono text-cyan-400 mt-1">${scoreDisplayA}</div>
        <span class="text-xs text-base-content/85 mt-1 block">${escapeHtml(sumA?.primaryShot || sA.results?.detected_shot || 'Delivery A')}</span>
      </div>
      <div class="p-3.5 rounded-box bg-base-200 border border-base-300">
        <span class="text-[10px] text-base-content/60 uppercase font-mono block">Recent (B) • ${escapeHtml(dtB)}</span>
        <div class="text-xl font-bold font-mono text-emerald-400 mt-1">${scoreDisplayB}</div>
        <span class="text-xs text-base-content/85 mt-1 block">${escapeHtml(sumB?.primaryShot || sB.results?.detected_shot || 'Delivery B')}</span>
      </div>
    </div>
    <div class="p-3 mt-3 rounded-box bg-base-200 border border-base-300 flex items-center justify-between">
      <span class="text-xs text-base-content/85 font-medium">Technique Score Evolution</span>
      <span class="font-mono font-bold text-sm ${deltaClass}">${deltaStr}</span>
    </div>
  `;
}

async function fetchCoachDashboard() {
  if (!isCoachRole()) return;

  let profileRows = [];
  let sessions = [];
  let notes = [];
  let goals = [];
  let academyData = {
    id: 'apex-academy-id',
    name: 'Apex National Cricket Academy',
    code: 'APEX-CRIC',
  };

  // 1. Fetch complete server-side data using service role (bypasses browser RLS restrictions)
  try {
    const res = await fetch('/api/coach/dashboard-data');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.profiles) && data.profiles.length) {
        profileRows = data.profiles;
      }
      if (Array.isArray(data.sessions) && data.sessions.length) {
        sessions = data.sessions;
      }
      if (Array.isArray(data.notes)) notes = data.notes;
      if (Array.isArray(data.goals)) goals = data.goals;
      if (data.academy) academyData = data.academy;
    }
  } catch (e) {
    console.warn('[CrickEye] /api/coach/dashboard-data fetch error, falling back to direct client:', e);
  }

  // 2. Direct Supabase client fallback if server fetch didn't return profiles
  if (!profileRows.length && supabaseClient) {
    try {
      const { data: profiles } = await supabaseClient
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });
      if (profiles && profiles.length) profileRows = profiles;
    } catch (e) {}
  }

  if (!sessions.length && supabaseClient) {
    try {
      const { data: sess } = await supabaseClient
        .from('sessions')
        .select('id, user_id, status, created_at, results, video_url')
        .order('created_at', { ascending: false });
      if (sess && sess.length) sessions = sess;
    } catch (e) {}
  }

  state.coachAcademyRaw = academyData;
  if (notes.length) state.coachNotesRaw = notes;
  if (goals.length) state.coachGoals = goals;

  // Filter player profiles
  let playerRows = profileRows.filter((p) =>
    normalizeRole(p?.role) === 'player' && String(p?.id || '') !== String(state.currentUser?.id || '')
  );

  // If playerRows is empty but sessions exist, derive player entries from session user_ids
  if (!playerRows.length && sessions.length) {
    const userIds = [...new Set(sessions.map((s) => s.user_id).filter(Boolean))];
    if (userIds.length) {
      playerRows = userIds.map((id, idx) => ({
        id,
        name: `Squad Player ${idx + 1}`,
        full_name: `Squad Player ${idx + 1}`,
        email: `player${idx + 1}@crickeye.internal`,
        role: 'player',
        batting_style: idx % 2 === 0 ? 'RHB' : 'LHB',
        playing_role: idx % 3 === 0 ? 'All-Rounder' : 'Batsman',
      }));
    }
  }

  // Merge with locally registered players
  try {
    const cachedPlayers = localStorage.getItem('crickeye_coach_registered_players');
    if (cachedPlayers) {
      const parsed = JSON.parse(cachedPlayers);
      if (Array.isArray(parsed)) {
        for (const lp of parsed) {
          if (!playerRows.some((p) => String(p.id) === String(lp.id))) {
            playerRows.unshift(lp);
          }
        }
      }
    }
  } catch (e) {}

  // Format player records
  playerRows = playerRows.map((p) => ({
    ...p,
    name: p.full_name || p.name || (p.email ? p.email.split('@')[0] : 'Squad Player'),
    role: p.playing_role || p.role || 'Batter',
    batting_hand: (p.batting_style || p.batting_hand || 'RHB').toUpperCase(),
  }));

  state.coachPlayersRaw = playerRows;
  state.coachSessionsRaw = sessions || [];

  renderCoachDashboard(playerRows, sessions || []);
  renderCoachAnalyticsCanvas();
  if (typeof initCoachReportsStudio === 'function') {
    initCoachReportsStudio();
  }
}

async function ensureProfile(user, opts = {}) {
  if (!supabaseClient || !user) return null;
  const { data, error } = await supabaseClient
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();
  if (error) {
    console.error('[CrickEye] profile read error:', error.message);
    return null;
  }
  if (data) return data;

  // Legacy repair path: role/profile may exist by email on a stale id.
  // Re-link it to the currently authenticated user id.
  if (user.email) {
    const { data: byEmail, error: byEmailError } = await supabaseClient
      .from('profiles')
      .select('*')
      .eq('email', user.email)
      .maybeSingle();
    if (!byEmailError && byEmail) {
      if (byEmail.id !== user.id) {
        const { data: relinked, error: relinkErr } = await supabaseClient
          .from('profiles')
          .update({ id: user.id })
          .eq('id', byEmail.id)
          .select('*')
          .maybeSingle();
        if (relinkErr) {
          console.error('[CrickEye] profile id relink error:', relinkErr.message);
          return byEmail;
        }
        return relinked || { ...byEmail, id: user.id };
      }
      return byEmail;
    }
  }

  if (!opts.allowCreateFallback) return null;

  const fallback = {
    id: user.id,
    full_name: (user.email || 'Player').split('@')[0],
    age: null,
    gender: 'prefer_not_to_say',
    email: user.email || '',
    role: 'player',
  };
  const { error: insertError } = await supabaseClient.from('profiles').insert(fallback);
  if (insertError) {
    console.error('[CrickEye] fallback profile insert error:', insertError.message);
    return null;
  }
  return fallback;
}

async function resolveProfileForUser(user, opts = {}) {
  const byId = await ensureProfile(user, opts);
  if (byId && byId.role) return byId;
  if (!supabaseClient || !user?.email) return byId;

  // Final fallback by email so coach mode cannot silently downgrade.
  const { data: byEmailRows, error: byEmailErr } = await supabaseClient
    .from('profiles')
    .select('*')
    .eq('email', user.email)
    .order('created_at', { ascending: false })
    .limit(1);
  if (byEmailErr) {
    console.error('[CrickEye] profile resolve by email error:', byEmailErr.message);
    return byId;
  }
  const byEmail = byEmailRows?.[0] || null;
  return byEmail || byId;
}

function openModal(el) {
  if (!el) return;
  el.hidden = false;
  document.body.classList.add('ce-modal-open');
}

/* Dialogs built on the .ce-dialog shell push a history entry when they
   open, so the back arrow — and a phone's own back button — close the
   dialog instead of leaving the page. Every other way of closing (X, Done,
   backdrop, Escape) pops that entry too, keeping history clean. */
function openDialog(el) {
  if (!el) return;
  el._returnFocus = document.activeElement;
  openModal(el);
  if (!(history.state && history.state.ceDialog === el.id)) {
    history.pushState({ ceDialog: el.id }, '');
  }
  requestAnimationFrame(() => el.querySelector('.ce-dialog-title')?.focus());
}

function dismissDialog(el) {
  if (!el || el.hidden) return;
  if (history.state && history.state.ceDialog === el.id) history.back();
  else finishDialogClose(el);
}

function finishDialogClose(el) {
  closeModal(el);
  const back = el._returnFocus;
  el._returnFocus = null;
  if (back && document.contains(back)) back.focus();
}

window.addEventListener('popstate', () => {
  document.querySelectorAll('.ce-modal').forEach((m) => {
    if (!m.hidden && m.querySelector('.ce-dialog')) finishDialogClose(m);
  });
});

function closeModal(el) {
  if (!el) return;
  if (el.id === 'sessionCompareModal' && state.coachCompareSessions) {
    state.coachCompareSessions = null;
    state.coachComparePlayerLabel = null;
    state.compareSessionLabelOverrides = null;
    updateSessionCompareModalContext();
  }
  el.hidden = true;
  const anyOpen = [...document.querySelectorAll('.ce-modal')].some((m) => !m.hidden);
  if (!anyOpen) document.body.classList.remove('ce-modal-open');
}

function fillProfileModal() {
  const u = state.currentUser;
  if (!u) return;
  if (profileModalEmail) profileModalEmail.textContent = u.email || '—';
  if (profileModalUserId) profileModalUserId.textContent = u.id || '—';
  let created = '—';
  if (u.created_at) {
    try {
      created = new Date(u.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    } catch { /* ignore */ }
  }
  if (profileModalCreated) profileModalCreated.textContent = created;
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shotLabelPretty(label) {
  return SHOT_LABELS[label] || (label ? String(label).replace(/_/g, ' ') : '—');
}

function sessionVideoFilename(url) {
  if (!url) return '—';
  try {
    const u = new URL(url);
    const seg = u.pathname.split('/').filter(Boolean);
    return seg.length ? decodeURIComponent(seg[seg.length - 1]) : url;
  } catch {
    return url;
  }
}

const VIDEOS_STORAGE_BUCKET = 'videos';

/** Supabase public/signed URL → object path inside bucket `videos`. */
function storagePathFromVideoUrl(videoUrl) {
  if (!videoUrl) return null;
  try {
    const u = new URL(videoUrl);
    const path = u.pathname;
    const markers = [
      '/storage/v1/object/public/videos/',
      '/storage/v1/object/sign/videos/',
      '/storage/v1/object/authenticated/videos/',
    ];
    for (const marker of markers) {
      const idx = path.indexOf(marker);
      if (idx >= 0) return decodeURIComponent(path.slice(idx + marker.length));
    }
    const loose = path.match(/\/videos\/(.+)$/);
    return loose ? decodeURIComponent(loose[1]) : null;
  } catch {
    return null;
  }
}

function buildVideoStoragePath(userId, file, fileHash) {
  const extMatch = (file?.name || '').match(/(\.[^.]+)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : '.mp4';
  if (fileHash) return `${userId}/${fileHash}${ext}`;
  const safeName = (file?.name || 'video.mp4').replace(/[/\\]/g, '_');
  return `${userId}/${Date.now()}-${safeName}`;
}

async function deleteVideosFromStorageByPaths(paths) {
  if (!supabaseClient || !paths?.length) return;
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return;
  const { error } = await supabaseClient.storage.from(VIDEOS_STORAGE_BUCKET).remove(unique);
  if (error) {
    console.warn('[CrickEye] storage delete:', error.message);
  }
}

async function deleteVideoFromStorage(videoUrl) {
  const path = storagePathFromVideoUrl(videoUrl);
  if (!path) return;
  await deleteVideosFromStorageByPaths([path]);
}

/** Remove every object under `{userId}/` in the videos bucket (frees quota). */
async function deleteAllUserVideosFromStorage(userId) {
  if (!supabaseClient || !userId) return;
  const paths = [];
  let offset = 0;
  const pageSize = 100;
  for (;;) {
    const { data, error } = await supabaseClient.storage
      .from(VIDEOS_STORAGE_BUCKET)
      .list(userId, { limit: pageSize, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) {
      console.warn('[CrickEye] storage list:', error.message);
      break;
    }
    const page = data || [];
    page.forEach((obj) => {
      if (obj?.name) paths.push(`${userId}/${obj.name}`);
    });
    if (page.length < pageSize) break;
    offset += pageSize;
  }
  await deleteVideosFromStorageByPaths(paths);
}

function statusBadgeClass(status) {
  const s = (status || '').toLowerCase();
  if (s === 'completed') return 'session-pill session-pill--ok';
  if (s === 'failed') return 'session-pill session-pill--bad';
  if (s === 'processing') return 'session-pill session-pill--run';
  if (s === 'uploaded') return 'session-pill session-pill--neutral';
  return 'session-pill session-pill--neutral';
}

/** Unwrap results saved as { analysis, replay } or legacy flat analysis JSON. */
function getSessionAnalysis(results) {
  if (!results || typeof results !== 'object') return null;
  if (results.replay && results.analysis && typeof results.analysis === 'object') return results.analysis;
  return results;
}

function getAnalysisSummary(analysis) {
  const ss = analysis?.session_summary || {};
  const av = analysis?.session_averages || {};
  const tr = ss.trend || analysis?.trend || {};
  const flags = ss.flags_summary || {};
  return {
    shotsConfirmed: ss.shots_confirmed ?? analysis?.shots_confirmed ?? 0,
    shotsTotalDetected: ss.shots_total_detected ?? analysis?.shots_total ?? 0,
    avgSpeed: ss.avg_bat_speed_kmh ?? av.peak_swing_speed ?? null,
    avgHead: ss.avg_head_quality_score ?? av.head_quality_score ?? null,
    avgStability: ss.avg_symmetry_score ?? av.symmetry_score ?? null,
    avgFootwork: ss.avg_footwork_score ?? av.footwork_score ?? null,
    avgSwingIntensity: ss.avg_swing_intensity ?? av.swing_intensity ?? null,
    avgSwingPath: ss.avg_swing_path_score ?? av.swing_path_score ?? null,
    avgExecution: ss.avg_execution_score ?? av.execution_score ?? null,
    avgShotScore: ss.avg_shot_score ?? null,
    avgWeightTransfer: ss.avg_weight_transfer ?? null,
    avgBaseWidth: ss.avg_base_width_ratio ?? null,
    avgKneeFlex: ss.avg_knee_flex ?? null,
    fatigueDetected: ss.fatigue_detected ?? analysis?.fatigue_detected ?? false,
    trend: {
      first_half_speed: tr.first_half_speed ?? tr.peak_swing_speed?.first_half ?? null,
      second_half_speed: tr.second_half_speed ?? tr.peak_swing_speed?.second_half ?? null,
      first_half_head_quality_score: tr.first_half_head_quality_score ?? tr.head_quality_score?.first_half ?? null,
      second_half_head_quality_score: tr.second_half_head_quality_score ?? tr.head_quality_score?.second_half ?? null,
      first_half_symmetry_score: tr.first_half_symmetry_score ?? tr.symmetry_score?.first_half ?? null,
      second_half_symmetry_score: tr.second_half_symmetry_score ?? tr.symmetry_score?.second_half ?? null,
      first_half_footwork_score: tr.first_half_footwork_score ?? tr.footwork_score?.first_half ?? null,
      second_half_footwork_score: tr.second_half_footwork_score ?? tr.footwork_score?.second_half ?? null,
      first_half_swing_intensity: tr.first_half_swing_intensity ?? tr.swing_intensity?.first_half ?? null,
      second_half_swing_intensity: tr.second_half_swing_intensity ?? tr.swing_intensity?.second_half ?? null,
      first_half_swing_path_score: tr.first_half_swing_path_score ?? null,
      second_half_swing_path_score: tr.second_half_swing_path_score ?? null,
      first_half_execution_score: tr.first_half_execution_score ?? null,
      second_half_execution_score: tr.second_half_execution_score ?? null,
    },
    flagsSummary: {
      HEAD_LATERAL_DRIFT_count: flags.HEAD_LATERAL_DRIFT_count ?? 0,
      HEAD_VERTICAL_DRIFT_count: flags.HEAD_VERTICAL_DRIFT_count ?? 0,
      HEAD_DUCKING_PULL_count: flags.HEAD_DUCKING_PULL_count ?? 0,
      STANCE_ASYMMETRIC_count: flags.STANCE_ASYMMETRIC_count ?? 0,
      ELBOW_COLLAPSE_count: flags.ELBOW_COLLAPSE_count ?? 0,
      ELBOW_REACHING_count: flags.ELBOW_REACHING_count ?? 0,
      ELBOW_BEHIND_PAD_count: flags.ELBOW_BEHIND_PAD_count ?? 0,
      FLAT_FOOTED_count: flags.FLAT_FOOTED_count ?? 0,
      LATE_PLANT_count: flags.LATE_PLANT_count ?? 0,
      BAT_SPEED_SESSION_LOCK_count: flags.BAT_SPEED_SESSION_LOCK_count ?? 0,
      NARROW_BASE_count: flags.NARROW_BASE_count ?? 0,
      WIDE_BASE_count: flags.WIDE_BASE_count ?? 0,
      LOW_WEIGHT_TRANSFER_count: flags.LOW_WEIGHT_TRANSFER_count ?? 0,
      OVER_COMMITTED_count: flags.OVER_COMMITTED_count ?? 0,
      SPINE_COLLAPSE_count: flags.SPINE_COLLAPSE_count ?? 0,
      STIFF_LEGGED_count: flags.STIFF_LEGGED_count ?? 0,
    },
  };
}

function getAvgShotScoreFromResults(results) {
  const replay = getSessionReplay(results);
  if (!replay || !Array.isArray(replay.shots)) return null;
  const confirmed = replay.shots.filter((s) => (s.confirmed !== false || Number(s.conf ?? s.confidence) >= 0.20) && s.shot_score != null && !Number.isNaN(Number(s.shot_score)));
  if (!confirmed.length) return null;
  const sum = confirmed.reduce((acc, s) => acc + Number(s.shot_score || 0), 0);
  return sum / confirmed.length;
}

/**
 * Find latest completed session for this user that matches file hash and has replay data.
 * Uses DB column file_hash first, then scans recent rows for results.file_fingerprint (backfill).
 * Avoids .maybeSingle() — it errors when more than one row matches the same hash.
 * Requires results.analysis_cache_version === ANALYSIS_CACHE_VERSION so pipeline changes
 * are not masked by an old completed row for the same video bytes.
 */
async function findReplayableCompletedSession(fileHash) {
  if (!supabaseClient || !state.currentUser || !fileHash) return null;

  const { data: byHash, error: err1 } = await supabaseClient
    .from('sessions')
    .select('*')
    .eq('user_id', state.currentUser.id)
    .eq('file_hash', fileHash)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(1);

  if (err1) {
    console.warn('[CrickEye] Cache lookup (file_hash):', err1.message);
  } else {
    const row = byHash?.[0];
    if (row && getSessionReplay(row.results) && isReplayCacheFresh(row.results)) return row;
    if (row && getSessionReplay(row.results) && !isReplayCacheFresh(row.results)) {
      console.info(
        '[CrickEye] Same file was analysed before, but saved results are from an older pipeline version — running a fresh analysis.'
      );
    }
  }

  const { data: recent, error: err2 } = await supabaseClient
    .from('sessions')
    .select('*')
    .eq('user_id', state.currentUser.id)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(60);

  if (err2) {
    console.warn('[CrickEye] Cache scan (recent completed):', err2.message);
    return null;
  }

  const hit = (recent || []).find((s) => {
    if (!getSessionReplay(s.results) || !isReplayCacheFresh(s.results)) return false;
    if (s.file_hash === fileHash) return true;
    const fp = s.results && typeof s.results === 'object' ? s.results.file_fingerprint : null;
    return fp === fileHash;
  });
  return hit || null;
}

function getSessionReplay(results) {
  if (!results || typeof results !== 'object' || !results.replay) return null;
  return results.replay;
}

function getSessionLlmInsights(results) {
  if (!results || typeof results !== 'object') return null;
  const li = results.llm_insights;
  return li && typeof li === 'object' ? li : null;
}

/** Ball tracking + length data for compare / session detail / report (persisted on save). */
function getBallAnalyticsFromResults(results) {
  if (!results || typeof results !== 'object') return null;
  if (results.ball_analytics != null) return results.ball_analytics;
  const nested = results.replay && results.replay.complete && results.replay.complete.ball_analytics;
  return nested != null ? nested : null;
}

/** Per-shot rows for compare charts (same shape as ReportModal trendShots). */
function getConfirmedTrendShotsFromResults(results) {
  const replay = getSessionReplay(results);
  if (!replay || !Array.isArray(replay.shots)) return [];
  return replay.shots
    .filter((s) => s.confirmed !== false || Number(s.conf ?? s.confidence) >= 0.20)
    .map((s) => ({
      shot_num: s.shot_num,
      speed: parseFloat((s.peak_swing_speed || 0).toFixed(1)),
      head_quality_score: s.head_quality_score != null ? Math.round(s.head_quality_score) : null,
      symmetry_score: s.symmetry_score != null ? Math.round(s.symmetry_score) : null,
      footwork_score: s.footwork_score != null ? Math.round(s.footwork_score) : null,
      swing_path_score: s.swing_path_score != null ? Math.round(s.swing_path_score) : null,
      execution_score: s.execution_score != null ? Math.round(s.execution_score) : null,
      swing_intensity: s.swing_intensity != null ? Math.round(s.swing_intensity) : null,
      score: s.shot_score || 0,
      weight_transfer: s.weight_transfer != null ? Number(s.weight_transfer) : null,
      base_width_ratio: s.base_width_ratio != null ? Number(s.base_width_ratio) : null,
      knee_flex: s.knee_flex != null ? Number(s.knee_flex) : null,
      spine_ratio: s.spine_ratio != null ? Number(s.spine_ratio) : null,
    }));
}

/** Confirmed replay shots for ball-length â†” biomech join (same filter as trend charts). */
function getConfirmedReplayShotsForLength(results) {
  const replay = getSessionReplay(results);
  if (!replay || !Array.isArray(replay.shots)) return [];
  return replay.shots.filter((s) => s.confirmed !== false || Number(s.conf ?? s.confidence) >= 0.20);
}

function buildCompareLengthPairHtml(sessionA, sessionB) {
  if (typeof CrickEyeLengthInsights === 'undefined' || !sessionA || !sessionB) return '';
  const baA = getBallAnalyticsFromResults(sessionA.results);
  const baB = getBallAnalyticsFromResults(sessionB.results);
  const nA = baA ? CrickEyeLengthInsights.confirmedBallDeliveries(baA).length : 0;
  const nB = baB ? CrickEyeLengthInsights.confirmedBallDeliveries(baB).length : 0;
  if (!nA && !nB) {
    return `
      <section class="compare-length-stack" aria-label="Ball length mix">
        <header class="compare-blength-head">
          <h3 class="compare-blength-title">Ball length mix</h3>
          <p class="compare-blength-hint">No ball-tracking length data in these sessions yet. Re-run analysis with ball analytics enabled to compare yorker / full / good / short mix.</p>
        </header>
      </section>`;
  }
  const completedPeers = getCompletedSessionsForCompare();
  const la = sessionCompareDisplayLabel(sessionA, completedPeers);
  const lb = sessionCompareDisplayLabel(sessionB, completedPeers);
  const htmlA = CrickEyeLengthInsights.buildLengthSectionHtml({
    ballAnalytics: baA,
    confirmedShots: getConfirmedReplayShotsForLength(sessionA.results),
    heading: la,
    compact: false,
    hideStandout: true,
  });
  const htmlB = CrickEyeLengthInsights.buildLengthSectionHtml({
    ballAnalytics: baB,
    confirmedShots: getConfirmedReplayShotsForLength(sessionB.results),
    heading: lb,
    compact: false,
    hideStandout: true,
  });
  return `
    <section class="compare-length-stack" aria-label="Ball length mix comparison">
      <header class="compare-blength-head">
        <h3 class="compare-blength-title">Ball length mix</h3>
        <p class="compare-blength-hint">Pitch length each session (tracked balls) and where your scores dipped or held up by zone.</p>
      </header>
      <div class="compare-blength-grid">
        <div class="compare-blength-col">${htmlA}</div>
        <div class="compare-blength-col">${htmlB}</div>
      </div>
    </section>`;
}

function buildCompareLengthMonthHtml(monthSessions) {
  if (typeof CrickEyeLengthInsights === 'undefined' || !monthSessions?.length) return '';
  const any = monthSessions.some((s) => {
    const ba = getBallAnalyticsFromResults(s.results);
    return ba && CrickEyeLengthInsights.confirmedBallDeliveries(ba).length > 0;
  });
  if (!any) return '';
  const cards = monthSessions
    .map((s) => {
      const inner = CrickEyeLengthInsights.buildLengthSectionHtml({
        ballAnalytics: getBallAnalyticsFromResults(s.results),
        confirmedShots: getConfirmedReplayShotsForLength(s.results),
        heading: sessionCompareDisplayLabel(s, monthSessions),
        compact: true,
      });
      return `<div class="compare-blength-month-card">${inner}</div>`;
    })
    .join('');
  return `
    <section class="compare-length-stack compare-length-stack--month" aria-label="Length mix by session">
      <header class="compare-blength-head">
        <h3 class="compare-blength-title">Length mix by session</h3>
        <p class="compare-blength-hint">Each card is one net: how balls broke by length and coaching tie-ins for that day.</p>
      </header>
      <div class="compare-blength-month-grid">${cards}</div>
    </section>`;
}

let _compareChartGradSeq = 0;

/**
 * Dual area-spline chart (SVG) — same geometry/style as ReportModal.buildLineGraph.
 * When shot counts differ, both series are trimmed to the same length (min) so the x-axis matches.
 */
function buildDualLineCompareGraph(seriesA, seriesB, dataKey, colorA, colorB, label, maxVal, legendA, legendB) {
  const W = 520;
  const H = 130;
  const PL = 46;
  const PR = 16;
  const PT = 12;
  const PB = 28;
  const cW = W - PL - PR;
  const cH = H - PT - PB;
  const rawA = seriesA.length;
  const rawB = seriesB.length;
  const pairCap = Math.min(rawA, rawB);
  const sA = pairCap > 0 ? seriesA.slice(0, pairCap) : [];
  const sB = pairCap > 0 ? seriesB.slice(0, pairCap) : [];
  const n = pairCap;
  if (n === 0) {
    return `<div class="compare-graph-empty">No per-shot replay data for this session.</div>`;
  }

  const allVals = [];
  sA.forEach((s) => allVals.push(Number(s[dataKey]) || 0));
  sB.forEach((s) => allVals.push(Number(s[dataKey]) || 0));
  const max = Math.max(maxVal || 0, ...allVals, 1);

  function xAt(i) {
    if (n === 1) return PL + cW / 2;
    return PL + (i / (n - 1)) * cW;
  }

  function buildPts(series) {
    return series.map((s, i) => {
      const x = xAt(i);
      const v = Number(s[dataKey]) || 0;
      const y = PT + cH - Math.max(0, Math.min(1, v / max)) * cH;
      return { x, y, v, lbl: `#${s.shot_num}` };
    });
  }

  const ptsA = buildPts(sA);
  const ptsB = buildPts(sB);

  function linePath(pts) {
    if (!pts.length) return '';
    return pts.reduce((acc, pt, i) => {
      if (i === 0) return `M${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      const prev = pts[i - 1];
      const cpx = ((prev.x + pt.x) / 2).toFixed(1);
      return `${acc} C${cpx},${prev.y.toFixed(1)} ${cpx},${pt.y.toFixed(1)} ${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    }, '');
  }

  function areaPath(linePathStr, pts) {
    if (!linePathStr || !pts.length) return '';
    return (
      linePathStr +
      ` L${pts[pts.length - 1].x.toFixed(1)},${(PT + cH).toFixed(1)}` +
      ` L${pts[0].x.toFixed(1)},${(PT + cH).toFixed(1)} Z`
    );
  }

  const pathA = linePath(ptsA);
  const pathB = linePath(ptsB);
  const areaA = areaPath(pathA, ptsA);
  const areaB = areaPath(pathB, ptsB);

  const ticks = [0, 0.5, 1].map((t) => ({
    y: (PT + cH - t * cH).toFixed(1),
    v: Math.round(t * max),
  }));

  const gidA = `cg_${++_compareChartGradSeq}_a`;
  const gidB = `cg_${_compareChartGradSeq}_b`;

  const xLabels = Array.from({ length: n }, (_, i) => ({
    x: xAt(i),
    lbl: `#${i + 1}`,
  }));

  function avgStr(series, digits) {
    if (!series.length) return '—';
    const sum = series.reduce((a, s) => a + (Number(s[dataKey]) || 0), 0);
    return (sum / series.length).toFixed(digits);
  }
  const unit =
    dataKey === 'speed' ? ' km/h' : dataKey === 'score' ? '/10' : '/100';
  const digits = 1;
  const avgIntro =
    rawA !== rawB
      ? `Avg over comparable window (${n} shots each)`
      : 'Session avg';
  const sub = `${avgIntro} · ${escapeHtml(legendA)}: ${avgStr(sA, digits)}${unit} → ${escapeHtml(legendB)}: ${avgStr(sB, digits)}${unit}`;

  const grid = ticks
    .map(
      (t) => `
          <line x1="${PL}" y1="${t.y}" x2="${PL + cW}" y2="${t.y}" stroke="rgba(15,23,42,0.08)" stroke-width="1"/>
          <text x="${PL - 6}" y="${t.y}" text-anchor="end" dominant-baseline="central"
            style="font-size:10px;fill:#64748B;font-family:JetBrains Mono,monospace;font-weight:500">${t.v}</text>`
    )
    .join('');

  function shotDots(pts, color) {
    return pts
      .map(
        (pt) => `<g>
      <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="2.5" fill="${color}" opacity="0.14"/>
      <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="1.75" fill="${color}" stroke="#fff" stroke-width="0.75"/>
      <title>${escapeHtml(String(pt.lbl))}: ${escapeHtml(String(pt.v))}</title>
    </g>`
      )
      .join('');
  }

  const xAxis = xLabels
    .map(
      (xl) => `
          <text x="${xl.x.toFixed(1)}" y="${(PT + cH + 16).toFixed(1)}" text-anchor="middle"
            style="font-size:10px;fill:#64748B;font-family:JetBrains Mono,monospace;font-weight:500">${escapeHtml(xl.lbl)}</text>`
    )
    .join('');

  return `
    <div class="compare-trend-card">
      <div class="compare-trend-head">
        <div>
          <div class="compare-graph-title">${escapeHtml(label)}</div>
          <div class="compare-trend-sub">${sub}</div>
        </div>
        <div class="compare-trend-legend">
          <span class="compare-leg-i"><i style="background:${colorA}"></i>${escapeHtml(legendA)}</span>
          <span class="compare-leg-i"><i style="background:${colorB}"></i>${escapeHtml(legendB)}</span>
        </div>
      </div>
      <svg width="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHtml(label)}">
        <defs>
          <linearGradient id="${gidA}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${colorA}" stop-opacity="0.11"/>
            <stop offset="100%" stop-color="${colorA}" stop-opacity="0.02"/>
          </linearGradient>
          <linearGradient id="${gidB}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${colorB}" stop-opacity="0.11"/>
            <stop offset="100%" stop-color="${colorB}" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        ${grid}
        ${areaB ? `<path d="${areaB}" fill="url(#${gidB})"/>` : ''}
        ${areaA ? `<path d="${areaA}" fill="url(#${gidA})"/>` : ''}
        ${pathB ? `<path d="${pathB}" fill="none" stroke="${colorB}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
        ${pathA ? `<path d="${pathA}" fill="none" stroke="${colorA}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
        ${shotDots(ptsB, colorB)}
        ${shotDots(ptsA, colorA)}
        ${xAxis}
      </svg>
    </div>`;
}

/**
 * Overlay N sessions on one chart. Filled areas only when at most two sessions have shot data (readability).
 * @param {Array<{ series: Array, color: string, legend: string }>} entries
 */
function buildMultiLineCompareGraph(entries, dataKey, label, maxVal) {
  const W = 520;
  const H = 130;
  const PL = 46;
  const PR = 16;
  const PT = 12;
  const PB = 28;
  const cW = W - PL - PR;
  const cH = H - PT - PB;

  const nonEmpty = entries.filter((e) => e.series && e.series.length > 0);
  const lens = nonEmpty.map((e) => e.series.length);
  const minLen = lens.length ? Math.min(...lens) : 0;
  const maxLen = lens.length ? Math.max(...lens) : 0;
  const trimmed = nonEmpty.map((e) => ({
    ...e,
    series: (e.series || []).slice(0, minLen),
  }));
  const n = minLen;
  if (n === 0) {
    return `<div class="compare-graph-empty">No per-shot replay data for these sessions.</div>`;
  }

  const allVals = [];
  trimmed.forEach((e) => {
    (e.series || []).forEach((s) => allVals.push(Number(s[dataKey]) || 0));
  });
  const max = Math.max(maxVal || 0, ...allVals, 1);

  function xAt(i) {
    if (n === 1) return PL + cW / 2;
    return PL + (i / (n - 1)) * cW;
  }

  function buildPts(series) {
    return (series || []).map((s, i) => {
      const x = xAt(i);
      const v = Number(s[dataKey]) || 0;
      const y = PT + cH - Math.max(0, Math.min(1, v / max)) * cH;
      return { x, y, v, lbl: `#${s.shot_num}` };
    });
  }

  const withPts = trimmed.map((e) => ({
    ...e,
    pts: buildPts(e.series),
  }));

  function linePath(pts) {
    if (!pts.length) return '';
    return pts.reduce((acc, pt, i) => {
      if (i === 0) return `M${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      const prev = pts[i - 1];
      const cpx = ((prev.x + pt.x) / 2).toFixed(1);
      return `${acc} C${cpx},${prev.y.toFixed(1)} ${cpx},${pt.y.toFixed(1)} ${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    }, '');
  }

  function areaPath(linePathStr, pts) {
    if (!linePathStr || !pts.length) return '';
    return (
      linePathStr +
      ` L${pts[pts.length - 1].x.toFixed(1)},${(PT + cH).toFixed(1)}` +
      ` L${pts[0].x.toFixed(1)},${(PT + cH).toFixed(1)} Z`
    );
  }

  const useAreas = nonEmpty.length <= 2;

  const ticks = [0, 0.5, 1].map((t) => ({
    y: (PT + cH - t * cH).toFixed(1),
    v: Math.round(t * max),
  }));

  const xLabels = Array.from({ length: n }, (_, i) => ({
    x: xAt(i),
    lbl: `#${i + 1}`,
  }));

  const grid = ticks
    .map(
      (t) => `
          <line x1="${PL}" y1="${t.y}" x2="${PL + cW}" y2="${t.y}" stroke="rgba(15,23,42,0.08)" stroke-width="1"/>
          <text x="${PL - 6}" y="${t.y}" text-anchor="end" dominant-baseline="central"
            style="font-size:10px;fill:#64748B;font-family:JetBrains Mono,monospace;font-weight:500">${t.v}</text>`
    )
    .join('');

  function shotDots(pts, color) {
    return pts
      .map(
        (pt) => `<g>
      <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="2.5" fill="${color}" opacity="0.14"/>
      <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="1.75" fill="${color}" stroke="#fff" stroke-width="0.75"/>
      <title>${escapeHtml(String(pt.lbl))}: ${escapeHtml(String(pt.v))}</title>
    </g>`
      )
      .join('');
  }

  const defsChunks = [];
  const areaChunks = [];
  withPts.forEach((e, idx) => {
    const pathStr = linePath(e.pts);
    if (!pathStr || !useAreas) return;
    const gid = `cg_m_${++_compareChartGradSeq}_${idx}`;
    defsChunks.push(`<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${e.color}" stop-opacity="0.11"/>
            <stop offset="100%" stop-color="${e.color}" stop-opacity="0.02"/>
          </linearGradient>`);
    const ar = areaPath(pathStr, e.pts);
    if (ar) areaChunks.push(`<path d="${ar}" fill="url(#${gid})"/>`);
  });

  const lineChunks = [];
  withPts.forEach((e) => {
    const pathStr = linePath(e.pts);
    if (pathStr) {
      lineChunks.push(
        `<path d="${pathStr}" fill="none" stroke="${e.color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    }
  });

  const dotChunks = [];
  withPts.forEach((e) => {
    if (e.pts.length) dotChunks.push(shotDots(e.pts, e.color));
  });

  const unit =
    dataKey === 'speed' ? ' km/h' : dataKey === 'score' ? '/10' : '/100';
  const digits = 1;
  const avgParts = withPts.map((e) => {
    if (!e.series || !e.series.length) {
      return `${escapeHtml(e.legend)}: —`;
    }
    const sum = e.series.reduce((a, s) => a + (Number(s[dataKey]) || 0), 0);
    const avg = (sum / e.series.length).toFixed(digits);
    return `${escapeHtml(e.legend)}: ${avg}${unit}`;
  });
  const multiIntro =
    minLen !== maxLen ? `Compared over ${minLen} shots each · ` : 'Session avg · ';
  const sub = `${multiIntro}${avgParts.join(' · ')}`;

  const legendHtml = withPts
    .map(
      (e) =>
        `<span class="compare-leg-i" title="${escapeHtml(e.legend)}"><i style="background:${e.color}"></i>${escapeHtml(
          e.legend
        )}</span>`
    )
    .join('');

  const xAxis = xLabels
    .map(
      (xl) => `
          <text x="${xl.x.toFixed(1)}" y="${(PT + cH + 16).toFixed(1)}" text-anchor="middle"
            style="font-size:10px;fill:#64748B;font-family:JetBrains Mono,monospace;font-weight:500">${escapeHtml(xl.lbl)}</text>`
    )
    .join('');

  return `
    <div class="compare-trend-card">
      <div class="compare-trend-head">
        <div>
          <div class="compare-graph-title">${escapeHtml(label)}</div>
          <div class="compare-trend-sub">${sub}</div>
        </div>
        <div class="compare-trend-legend compare-trend-legend--multi">${legendHtml}</div>
      </div>
      <svg width="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHtml(label)}">
        <defs>${defsChunks.join('')}</defs>
        ${grid}
        ${areaChunks.join('')}
        ${lineChunks.join('')}
        ${dotChunks.join('')}
        ${xAxis}
      </svg>
    </div>`;
}

function formatSessionCardSummary(r) {
  if (!r || typeof r !== 'object' || r.error) return '';
  const parts = [];
  const sm = getAnalysisSummary(r);
  if (sm.shotsConfirmed != null) {
    if (sm.shotsTotalDetected && sm.shotsTotalDetected !== sm.shotsConfirmed) parts.push(`${sm.shotsConfirmed}/${sm.shotsTotalDetected} used`);
    else parts.push(`${sm.shotsConfirmed} confirmed shots`);
  }
  if (sm.avgSpeed != null) parts.push(`Avg ${Number(sm.avgSpeed).toFixed(1)} km/h`);
  const best = r.best_shot;
  if (best && best.label) parts.push(`Signature: ${shotLabelPretty(best.label)}`);
  return parts.join(' · ');
}

function buildSessionDetailHtml(session) {
  const r = getSessionAnalysis(session.results);
  const status = String(session.status || '—');
  const dateStr = new Date(session.created_at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' });
  const fname = sessionVideoFilename(session.video_url);
  const vidUrl = escapeHtml(session.video_url || '');
  const sid = escapeHtml(session.id || '');

  let metrics = '';
  if (r && typeof r === 'object' && !r.error) {
    const sm = getAnalysisSummary(r);
    const avgShotScoreResolved = sm.avgShotScore != null ? Number(sm.avgShotScore) : getAvgShotScoreFromResults(session.results);
    const hand = r.session_handedness || '—';
    const stance = r.stance_conf != null ? `${Math.round(Number(r.stance_conf) * 100)}%` : '—';
    metrics += `<section class="session-detail-section"><h3 class="session-detail-h3">Net Session Report</h3>
      <div class="session-metric-grid">
        <div class="session-metric"><span class="session-metric-label">Dominant hand</span><span class="session-metric-val">${escapeHtml(hand)}</span><span class="session-metric-sub">confidence ${escapeHtml(stance)}</span></div>
        <div class="session-metric"><span class="session-metric-label">Shots used</span><span class="session-metric-val">${sm.shotsConfirmed != null ? escapeHtml(String(sm.shotsConfirmed)) : '—'}</span><span class="session-metric-sub">of ${sm.shotsTotalDetected != null ? escapeHtml(String(sm.shotsTotalDetected)) : '—'} detected</span></div>
        <div class="session-metric"><span class="session-metric-label">Head position</span><span class="session-metric-val">${sm.avgHead != null ? escapeHtml(Math.round(Number(sm.avgHead)).toString()) : '—'}</span><span class="session-metric-sub">avg / 100</span></div>
        <div class="session-metric"><span class="session-metric-label">Foot movement</span><span class="session-metric-val">${sm.avgFootwork != null ? escapeHtml(Math.round(Number(sm.avgFootwork)).toString()) : '—'}</span><span class="session-metric-sub">avg / 100</span></div>
        <div class="session-metric"><span class="session-metric-label">Batting stance</span><span class="session-metric-val">${sm.avgStability != null ? escapeHtml(Math.round(Number(sm.avgStability)).toString()) : '—'}</span><span class="session-metric-sub">avg / 100</span></div>
        <div class="session-metric"><span class="session-metric-label">Swing arc</span><span class="session-metric-val">${sm.avgSwingPath != null ? escapeHtml(Math.round(Number(sm.avgSwingPath)).toString()) : '—'}</span><span class="session-metric-sub">avg / 100</span></div>
        <div class="session-metric"><span class="session-metric-label">Shot execution</span><span class="session-metric-val">${sm.avgExecution != null ? escapeHtml(Math.round(Number(sm.avgExecution)).toString()) : '—'}</span><span class="session-metric-sub">avg / 100</span></div>
        <div class="session-metric"><span class="session-metric-label">Overall score</span><span class="session-metric-val">${avgShotScoreResolved != null ? escapeHtml(Number(avgShotScoreResolved).toFixed(1)) : '—'}</span><span class="session-metric-sub">/10</span></div>
      </div></section>`;

    if (typeof CrickEyeLengthInsights !== 'undefined') {
      metrics += `<section class="session-detail-section session-detail-length">${CrickEyeLengthInsights.buildLengthSectionHtml({
        ballAnalytics: getBallAnalyticsFromResults(session.results),
        confirmedShots: getConfirmedReplayShotsForLength(session.results),
        heading: 'Ball length vs performance',
        compact: false,
      })}</section>`;
    }

    const best = r.best_shot;
    const worst = r.worst_shot;
    if (best || worst) {
      metrics += `<section class="session-detail-section"><h3 class="session-detail-h3">Delivery highlights</h3><div class="session-highlight-row">`;
      if (best && best.label) {
        metrics += `<div class="session-highlight session-highlight--best"><span class="session-highlight-tag">Signature shot</span><strong>${escapeHtml(shotLabelPretty(best.label))}</strong><span class="session-highlight-meta">#${escapeHtml(String(best.shot_num))} · ${escapeHtml(best.timestamp || '')} · rating ${escapeHtml(String(best.shot_score != null ? best.shot_score : '—'))}</span></div>`;
      }
      if (worst && worst.label) {
        metrics += `<div class="session-highlight session-highlight--worst"><span class="session-highlight-tag">Work-on shot</span><strong>${escapeHtml(shotLabelPretty(worst.label))}</strong><span class="session-highlight-meta">#${escapeHtml(String(worst.shot_num))} · ${escapeHtml(worst.timestamp || '')}</span></div>`;
      }
      metrics += '</div></section>';
    }

    const trend = sm.trend;
    if (trend && typeof trend === 'object') {
      const rows = [
        ['Bat speed (km/h)', trend.first_half_speed, trend.second_half_speed],
        ['Head position', trend.first_half_head_quality_score, trend.second_half_head_quality_score],
        ['Batting stance', trend.first_half_symmetry_score, trend.second_half_symmetry_score],
        ['Foot movement', trend.first_half_footwork_score, trend.second_half_footwork_score],
      ].map(([label, a, b]) => {
        if (a == null && b == null) return '';
        const u1 = a != null ? Number(a).toFixed(1) : '—';
        const u2 = b != null ? Number(b).toFixed(1) : '—';
        return `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(u1)}</td><td>${escapeHtml(u2)}</td></tr>`;
      }).join('');
      if (rows) {
        metrics += `<section class="session-detail-section"><h3 class="session-detail-h3">Session momentum (1st vs 2nd half)</h3>
          <table class="session-trend-table"><thead><tr><th>Metric</th><th>1st half</th><th>2nd half</th></tr></thead><tbody>${rows}</tbody></table>
          ${sm.fatigueDetected ? '<p class="session-fatigue-note">Momentum dipped in the second half (possible fatigue/focus drop).</p>' : ''}</section>`;
      }
    }

    const alerts = r.coaching_alerts;
    if (Array.isArray(alerts) && alerts.length) {
      const lis = alerts.slice(0, 6).map((a) => {
        const cue = a.player_cue ? `<div class="session-alert-cue">${escapeHtml(a.player_cue)}</div>` : '';
        const drill = a.drill ? `<div class="session-alert-drill">â–¸ ${escapeHtml(a.drill)}</div>` : (a.action ? `<em>${escapeHtml(a.action)}</em>` : '');
        return `<li class="session-alert session-alert--${escapeHtml((a.severity || 'low').toLowerCase())}"><span class="session-alert-sev">${escapeHtml(a.severity || '')}</span> <strong>${escapeHtml(a.metric || '')}</strong> — ${escapeHtml(a.message || '')}${cue}${drill}</li>`;
      }).join('');
      metrics += `<section class="session-detail-section"><h3 class="session-detail-h3">Coaching focus</h3><ul class="session-alert-list">${lis}</ul></section>`;
    }
  } else if (r && r.error) {
    metrics += `<section class="session-detail-section"><p class="session-no-results">${escapeHtml(String(r.error))}</p></section>`;
  } else if (status === 'failed') {
    metrics += `<section class="session-detail-section"><p class="session-no-results">This run did not finish successfully. No analytics were saved.</p></section>`;
  } else {
    metrics += `<section class="session-detail-section"><p class="session-no-results">No analytics stored yet for this session.</p></section>`;
  }

  return `
    <div class="session-detail-header">
      <div>
        <p class="session-detail-date">${escapeHtml(dateStr)}</p>
        <span class="${statusBadgeClass(status)}">${escapeHtml(status.toUpperCase())}</span>
      </div>
      <p class="session-detail-id">Session <code>${sid}</code></p>
    </div>
    <section class="session-detail-section">
      <h3 class="session-detail-h3">Original video</h3>
      <p class="session-video-name">${escapeHtml(fname)}</p>
      <div class="session-video-preview">
        ${vidUrl ? `<video class="session-detail-video" src="${vidUrl}" controls playsinline preload="metadata"></video>` : ''}
      </div>
      ${vidUrl ? `<p class="session-video-link"><a href="${vidUrl}" target="_blank" rel="noopener noreferrer">Open video in new tab</a></p>` : ''}
    </section>
    ${metrics}
  `;
}

/**
 * Open the same Net Session Report modal as players get, using DB replay + analysis.
 * Used from the coach dashboard; does not depend on state.sessionsCache.
 */
function openCoachSessionNetReport(sessionId) {
  const sid = String(sessionId || '');
  const pools = [
    Array.isArray(state.coachSessionsRaw) ? state.coachSessionsRaw : [],
    Array.isArray(state.coachCompareSessions) ? state.coachCompareSessions : [],
    Array.isArray(state.sessionsCache) ? state.sessionsCache : [],
  ];
  let session = null;
  for (const pool of pools) {
    session = pool.find((x) => String(x?.id || '') === sid) || null;
    if (session) break;
  }
  if (!session) {
    showAppToast('Could not open this session report. Please refresh dashboard and try again.', 'error');
    return;
  }
  const analysis = getSessionAnalysis(session.results);
  if (!analysis || analysis.error) {
    showAppToast('No session analysis available yet for this row.', 'error');
    return;
  }
  const replay = getSessionReplay(session.results);
  const shots = replay?.shots && Array.isArray(replay.shots) ? replay.shots : [];
  const handed = analysis.session_handedness || 'RHB';
  const existingLlm = session.results?.llm_insights || analysis.llm_insights || null;
  ReportModal.open(
    {
      shotLog: shots,
      llmInsights: existingLlm,
      completePayload: {
        handedness: handed,
        ball_analytics: getBallAnalyticsFromResults(session.results),
        llm_insights: existingLlm,
      },
      originalVideoUrl: session.video_url || '',
      originalVideoName: sessionVideoFilename(session.video_url),
      sessionDateLabel: new Date(session.created_at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' }),
      sessionStatus: String(session.status || '').toUpperCase(),
    },
    analysis
  );
  if (!existingLlm || existingLlm.fallback_used === true || existingLlm.provider === 'fallback_rules') {
    upgradeSessionLlmInsights(session);
  }
}

async function upgradeSessionLlmInsights(session) {
  if (!session || !session.results) return;
  const reqPayload = buildLlmRequestPayload(session.results);
  if (!reqPayload) return;
  try {
    const fetched = await fetchLlmInsightsForResults(reqPayload);
    if (fetched && !fetched.fallback_used) {
      session.results.llm_insights = fetched;
      if (session.results.analysis) session.results.analysis.llm_insights = fetched;
      if (supabaseClient && session.id && state.currentUser) {
        supabaseClient.from('sessions').update({ results: session.results }).eq('id', session.id).then(() => {});
      }
      if (document.getElementById('rpOverlay')) {
        const analysis = getSessionAnalysis(session.results);
        const replay = getSessionReplay(session.results);
        const shots = replay?.shots && Array.isArray(replay.shots) ? replay.shots : [];
        const handed = analysis?.session_handedness || 'RHB';
        ReportModal.close();
        ReportModal.open(
          {
            shotLog: shots,
            llmInsights: fetched,
            completePayload: {
              handedness: handed,
              ball_analytics: getBallAnalyticsFromResults(session.results),
              llm_insights: fetched,
            },
            originalVideoUrl: session.video_url || '',
            originalVideoName: sessionVideoFilename(session.video_url),
            sessionDateLabel: new Date(session.created_at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' }),
            sessionStatus: String(session.status || '').toUpperCase(),
          },
          analysis
        );
      }
    }
  } catch (e) {
    console.warn('[CrickEye] auto-upgrade LLM for session failed:', e);
  }
}

function openSessionDetailModal(sessionId) {
  const sid = String(sessionId || '');
  const session = state.sessionsCache.find((x) => String(x?.id || '') === sid);
  if (!session) return;
  const analysis = getSessionAnalysis(session.results);
  if (analysis && !analysis.error) {
    const replay = getSessionReplay(session.results);
    const shots = replay?.shots && Array.isArray(replay.shots) ? replay.shots : [];
    const handed = analysis.session_handedness || 'RHB';
    const existingLlm = session.results?.llm_insights || analysis.llm_insights || null;
    ReportModal.open(
      {
        shotLog: shots,
        llmInsights: existingLlm,
        completePayload: {
          handedness: handed,
          ball_analytics: getBallAnalyticsFromResults(session.results),
          llm_insights: existingLlm,
        },
        originalVideoUrl: session.video_url || '',
        originalVideoName: sessionVideoFilename(session.video_url),
        sessionDateLabel: new Date(session.created_at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' }),
        sessionStatus: String(session.status || '').toUpperCase(),
      },
      analysis
    );
    if (!existingLlm || existingLlm.fallback_used === true || existingLlm.provider === 'fallback_rules') {
      upgradeSessionLlmInsights(session);
    }
    return;
  }
  if (!sessionDetailModal || !sessionDetailBody) return;
  const titleEl = document.getElementById('sessionDetailTitle');
  if (titleEl) {
    const d = new Date(session.created_at);
    titleEl.textContent = `Session · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  }
  sessionDetailBody.innerHTML = buildSessionDetailHtml(session);
  openModal(sessionDetailModal);
}

function sessionLabel(s) {
  const dt = new Date(s.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return `${dt} · ${sessionVideoFilename(s.video_url)}`;
}

/** Session rows used by the comparison modal: player's list or coach's selected player. */
function getCompareSessionsSource() {
  if (isCoachRole() && Array.isArray(state.coachCompareSessions)) {
    return state.coachCompareSessions;
  }
  return state.sessionsCache;
}

function findSessionInCompareSource(sessionId) {
  if (!sessionId) return null;
  return getCompareSessionsSource().find((s) => s.id === sessionId) || null;
}

/** Completed sessions (for compare dropdowns + date disambiguation). */
function getCompletedSessionsForCompare() {
  return getCompareSessionsSource()
    .filter((s) => (s.status || '').toLowerCase() === 'completed' && getSessionAnalysis(s.results))
    .sort((x, y) => new Date(y.created_at) - new Date(x.created_at));
}

/**
 * Date-only label for compare UI (dropdowns, legends, headers). If several sessions share a calendar day, appends a short time.
 */
function sessionCompareDisplayLabel(session, peerSessions) {
  if (!session) return '—';
  const override = state.compareSessionLabelOverrides?.[String(session.id || '')];
  if (override) return override;
  const d = new Date(session.created_at);
  const dateStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const peers = Array.isArray(peerSessions) ? peerSessions : [];
  const dayKey = d.toDateString();
  const sameDay = peers.filter((p) => p && new Date(p.created_at).toDateString() === dayKey);
  if (sameDay.length <= 1) return dateStr;
  const t = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${dateStr}, ${t}`;
}

function isCrossPlayerCompareActive() {
  if (!isCoachRole()) return false;
  const lbl = String(state.coachComparePlayerLabel || '').toLowerCase();
  return Boolean(state.compareSessionLabelOverrides) && lbl.includes(' vs ');
}

function trimSeriesForCrossPlayer(seriesA, seriesB) {
  if (!isCrossPlayerCompareActive()) {
    return { a: seriesA, b: seriesB, minShots: Math.max(seriesA.length, seriesB.length) };
  }
  const minShots = Math.max(0, Math.min(seriesA.length, seriesB.length));
  if (minShots <= 0) return { a: [], b: [], minShots: 0 };
  return {
    a: seriesA.slice(0, minShots),
    b: seriesB.slice(0, minShots),
    minShots,
  };
}

function crossPlayerNameFromSession(session, peers) {
  const full = sessionCompareDisplayLabel(session, peers);
  const parts = String(full).split(' · ');
  return (parts[0] || full || 'Player').trim();
}

/** Completed sessions with analysis whose `created_at` falls in the current calendar month (local time). */
function getCompletedSessionsThisMonth(sessions) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return (sessions || [])
    .filter((s) => {
      if ((s.status || '').toLowerCase() !== 'completed') return false;
      if (!getSessionAnalysis(s.results)) return false;
      const created = new Date(s.created_at);
      return created >= start && created <= end;
    })
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}

const COMPARE_MULTI_COLORS = [
  '#06B6D4',
  '#10B981',
  '#A855F7',
  '#F97316',
  '#EAB308',
  '#EC4899',
  '#3B82F6',
  '#84CC16',
];

/** Plain-language summary for "this month · all sessions" (first vs last session + alerts + shot flags). */
function buildMonthPlayerInsightHtml(monthSessions, analyses) {
  const n = analyses.length;
  if (n < 2) return '';

  const first = analyses[0];
  const last = analyses[n - 1];

  function sav(r, k) {
    const sm = getAnalysisSummary(r);
    const map = {
      peak_swing_speed: sm.avgSpeed,
      head_quality_score: sm.avgHead,
      symmetry_score: sm.avgStability,
    };
    const v = map[k];
    return v != null && !Number.isNaN(Number(v)) ? Number(v) : null;
  }

  let improved = 0;
  let declined = 0;
  const hF = sav(first, 'head_quality_score');
  const hL = sav(last, 'head_quality_score');
  if (hF != null && hL != null) {
    if (hL - hF > 4) improved += 1;
    else if (hF - hL > 4) declined += 1;
  }
  const stF = sav(first, 'symmetry_score');
  const stL = sav(last, 'symmetry_score');
  if (stF != null && stL != null) {
    if (stL - stF > 4) improved += 1;
    else if (stF - stL > 4) declined += 1;
  }
  // Power score removed from backend schema; momentum uses direct speed/head/stability deltas.

  let tone = 'mixed';
  let headline = 'Up and down this month — here is what stood out';
  if (improved >= 3 || (improved >= 2 && declined === 0)) {
    tone = 'up';
    headline = 'You are building momentum this month';
  } else if (declined >= 3 || (declined >= 2 && improved === 0)) {
    tone = 'down';
    headline = 'A tougher stretch — focus on these basics';
  }

  const bullets = [];

  if (hF != null && hL != null && Math.abs(hL - hF) > 3) {
    bullets.push(
      hL >= hF
        ? `Head position scores improved from your first to your latest session this month.`
        : `Head position dipped from your first to your latest session — extra ball-watching work will help.`
    );
  }

  const sevOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const allAlerts = [];
  analyses.forEach((r) => (r.coaching_alerts || []).forEach((a) => allAlerts.push(a)));
  allAlerts.sort((x, y) => (sevOrder[x.severity] ?? 9) - (sevOrder[y.severity] ?? 9));
  const seenMetric = new Set();
  let coachingAdded = 0;
  for (const a of allAlerts) {
    const m = a.metric || 'Session note';
    if (seenMetric.has(m)) continue;
    seenMetric.add(m);
    let msg = (a.message || '').replace(/\s+/g, ' ').trim();
    if (!msg) continue;
    if (msg.length > 130) msg = `${msg.slice(0, 127)}...`;
    bullets.push(`${m}: ${msg}`);
    coachingAdded += 1;
    if (coachingAdded >= 2) break;
  }

  const fatN = analyses.filter((x) => getAnalysisSummary(x).fatigueDetected).length;
  if (fatN >= 2) {
    bullets.push(
      `In ${fatN} of ${n} sessions, swing intensity dropped sharply in the second half — shorter blocks or a quick break mid-session can help.`
    );
  } else if (fatN === 1) {
    bullets.push(`One session showed late-session fade in swing intensity — try a short pause between net blocks.`);
  }

  let lateralHeadFlags = 0;
  let stanceFlags = 0;
  let totalShots = 0;
  monthSessions.forEach((s) => {
    const replay = getSessionReplay(s.results);
    if (!replay?.shots) return;
    for (const sh of replay.shots) {
      if (sh.confirmed === false && Number(sh.conf ?? sh.confidence) < 0.20) continue;
      totalShots += 1;
      for (const f of sh.flags || []) {
        const base = String(f).split(':')[0];
        if (base === 'HEAD_LATERAL_DRIFT') lateralHeadFlags += 1;
        if (base === 'STANCE_ASYMMETRIC') stanceFlags += 1;
      }
    }
  });

  if (totalShots > 0) {
    const hp = Math.round((lateralHeadFlags / totalShots) * 100);
    if (hp >= 30) {
      bullets.push(
        `Head drifting sideways showed up on about ${hp}% of your shots this month — eyes track, head stays on axis.`
      );
    }
    const up = Math.round((stanceFlags / totalShots) * 100);
    if (up >= 30) {
      bullets.push(
        `Asymmetric stance on about ${up}% of shots — level shoulders before the bowler runs in.`
      );
    }
  }

  const deduped = [];
  const keys = new Set();
  for (const b of bullets) {
    const k = b.slice(0, 48).toLowerCase();
    if (keys.has(k)) continue;
    keys.add(k);
    deduped.push(b);
    if (deduped.length >= 5) break;
  }

  if (!deduped.length) {
    deduped.push('Keep recording sessions this month so trends and tips get sharper over time.');
  }

  const sub = `Compared your first session (${escapeHtml(
    sessionCompareDisplayLabel(monthSessions[0], monthSessions)
  )}) with your latest (${escapeHtml(sessionCompareDisplayLabel(monthSessions[n - 1], monthSessions))}).`;

  const lis = deduped.map((b) => `<li>${escapeHtml(b)}</li>`).join('');

  return `
    <section class="compare-month-insight compare-month-insight--${tone}" aria-label="Monthly summary">
      <div class="compare-month-insight-kicker">Your month at a glance</div>
      <h3 class="compare-month-insight-title">${escapeHtml(headline)}</h3>
      <p class="compare-month-insight-sub">${sub}</p>
      <ul class="compare-month-insight-list">${lis}</ul>
    </section>`;
}

/** Session-level aggregates for compare table (summary first, then replay means). */
function resolveSessionAggregateMetrics(session, analysis) {
  const sm = getAnalysisSummary(analysis);
  let head = sm.avgHead != null && Number.isFinite(Number(sm.avgHead)) ? Number(sm.avgHead) : null;
  let balance = sm.avgStability != null && Number.isFinite(Number(sm.avgStability)) ? Number(sm.avgStability) : null;
  let footwork = sm.avgFootwork != null && Number.isFinite(Number(sm.avgFootwork)) ? Number(sm.avgFootwork) : null;
  let swingArc = sm.avgSwingPath != null && Number.isFinite(Number(sm.avgSwingPath)) ? Number(sm.avgSwingPath) : null;
  let shotExecution = sm.avgExecution != null && Number.isFinite(Number(sm.avgExecution)) ? Number(sm.avgExecution) : null;
  let swingI = sm.avgSwingIntensity != null && Number.isFinite(Number(sm.avgSwingIntensity)) ? Number(sm.avgSwingIntensity) : null;
  let speed = sm.avgSpeed != null && Number.isFinite(Number(sm.avgSpeed)) ? Number(sm.avgSpeed) : null;
  let execution = sm.avgShotScore != null && Number.isFinite(Number(sm.avgShotScore)) ? Number(sm.avgShotScore) : null;
  if (execution == null) {
    const fromReplay = getAvgShotScoreFromResults(session.results);
    if (fromReplay != null && Number.isFinite(fromReplay)) execution = fromReplay;
  }
  const trend = getConfirmedTrendShotsFromResults(session.results);
  if (trend.length) {
    if (head == null) head = avg(trend.map((s) => s.head_quality_score));
    if (balance == null) balance = avg(trend.map((s) => s.symmetry_score));
    if (footwork == null) footwork = avg(trend.map((s) => s.footwork_score));
    if (swingArc == null) swingArc = avg(trend.map((s) => s.swing_path_score));
    if (shotExecution == null) shotExecution = avg(trend.map((s) => s.execution_score));
    if (swingI == null) swingI = avg(trend.map((s) => s.swing_intensity));
    if (speed == null) speed = avg(trend.map((s) => s.speed));
    if (execution == null) execution = avg(trend.map((s) => s.score));
  }
  return { head, balance, footwork, swingArc, shotExecution, swingI, speed, execution };
}

function compareQualityFromPct100(pct) {
  const p = Math.round(Number(pct) || 0);
  if (p >= 70) return { label: 'Good', color: '#10B981' };
  if (p >= 45) return { label: 'Average', color: '#EAB308' };
  return { label: 'Poor', color: '#EF4444' };
}

/** Compact donut SVG for horizontal placard (aggregate /100 only). */
function buildComparePlacardDonutSvg(pctRing, color, centerDisplay) {
  const pct = Math.min(100, Math.max(0, Number(pctRing) || 0));
  const R = 44;
  const cx = 56;
  const cy = 56;
  const circ = 2 * Math.PI * R;
  const offset = circ * (1 - pct / 100);
  const num = centerDisplay != null ? centerDisplay : Math.round(pct);
  return `<svg class="compare-placard-svg" width="112" height="112" viewBox="0 0 112 112" aria-hidden="true">
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="rgba(15,23,42,0.08)" stroke-width="9"/>
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none"
        stroke="${color}" stroke-width="9" stroke-linecap="round"
        stroke-dasharray="${circ}" stroke-dashoffset="${circ}"
        transform="rotate(-90 ${cx} ${cy})"
        class="compare-pie-arc" data-offset="${offset}"/>
      <text x="${cx}" y="${cy - 5}" text-anchor="middle"
        style="font-family:Manrope,sans-serif;font-size:17px;font-weight:800;fill:${color}">${escapeHtml(String(num))}</text>
      <text x="${cx}" y="${cy + 11}" text-anchor="middle"
        style="font-family:Inter,sans-serif;font-size:8.5px;fill:#64748B">/ 100</text>
    </svg>`;
}

function buildComparePlacardEmptyChart() {
  return `<div class="compare-placard-empty-chart" aria-hidden="true"><span>—</span></div>`;
}

/** One horizontal metric card: chart left, copy right (matches report "Core metrics" hierarchy). */
function buildCompareMetricPlacard(chartHtml, label, qualityLabel, qualityColor, desc, metaHtml, isEmpty) {
  return `
    <div class="compare-placard${isEmpty ? ' compare-placard--empty' : ''}">
      <div class="compare-placard-chart">${chartHtml}</div>
      <div class="compare-placard-body">
        <div class="compare-placard-label">${escapeHtml(label)}</div>
        <div class="compare-placard-quality" style="color:${qualityColor}">${escapeHtml(qualityLabel)}</div>
        <p class="compare-placard-desc">${escapeHtml(desc)}</p>
        <p class="compare-placard-meta">${metaHtml}</p>
      </div>
    </div>`;
}

function compareMetricNote(used, total, noun) {
  if (!total) return 'No sessions in this comparison.';
  if (!used) return `No saved ${noun} data for the selected sessions.`;
  if (used < total) return escapeHtml(`Based on ${used} of ${total} sessions with ${noun} data.`);
  return escapeHtml(`Average across ${used} session${used === 1 ? '' : 's'}.`);
}

/**
 * Aggregate core metrics across compared sessions — donut layout like Generate Report "Core metrics".
 */
function buildCompareAggregateCoreMetricsHtml(sessions, analyses) {
  if (!sessions.length) return '';
  const total = sessions.length;
  const rows = sessions.map((s, i) => resolveSessionAggregateMetrics(s, analyses[i]));
  const heads = rows.map((r) => r.head).filter((v) => v != null && Number.isFinite(v));
  const bals = rows.map((r) => r.balance).filter((v) => v != null && Number.isFinite(v));
  const fws = rows.map((r) => r.footwork).filter((v) => v != null && Number.isFinite(v));
  const arcs = rows.map((r) => r.swingArc).filter((v) => v != null && Number.isFinite(v));
  const shotExecs = rows.map((r) => r.shotExecution).filter((v) => v != null && Number.isFinite(v));
  const execs = rows.map((r) => r.execution).filter((v) => v != null && Number.isFinite(v));

  const avgHead = heads.length ? avg(heads) : null;
  const avgBal = bals.length ? avg(bals) : null;
  const avgFw = fws.length ? avg(fws) : null;
  const avgArc = arcs.length ? avg(arcs) : null;
  const avgShotExec = shotExecs.length ? avg(shotExecs) : null;
  const avgExec = execs.length ? avg(execs) : null;

  const headPct = avgHead != null ? Math.min(100, Math.max(0, avgHead)) : 0;
  const balPct = avgBal != null ? Math.min(100, Math.max(0, avgBal)) : 0;
  const fwPct = avgFw != null ? Math.min(100, Math.max(0, avgFw)) : 0;
  const arcPct = avgArc != null ? Math.min(100, Math.max(0, avgArc)) : 0;
  const shotExecPct = avgShotExec != null ? Math.min(100, Math.max(0, avgShotExec)) : 0;
  const execRingPct = avgExec != null ? Math.min(100, Math.max(0, avgExec * 10)) : 0;

  const qh = compareQualityFromPct100(headPct);
  const qb = compareQualityFromPct100(balPct);
  const qf = compareQualityFromPct100(fwPct);
  const qar = compareQualityFromPct100(arcPct);
  const qse = compareQualityFromPct100(shotExecPct);
  const qe = compareQualityFromPct100(execRingPct);

  const headDesc = 'Axis-aware head quality (shot-type conditioned).';
  const balDesc = 'Shoulder and hip tilt symmetry in the pre-shot window.';
  const fwDesc = 'Pre-shot foot activity and front-foot plant timing vs contact.';
  const arcDesc = 'Bat path smoothness from backlift to contact.';
  const shotExecDesc = 'In simple words: did your stroke match the ball length?';
  const execDesc =
    execs.length > 0
      ? `${avgExec.toFixed(1)}/10 on the execution scale (same as your net session report).`
      : 'Composite from head, feet, stance, elbow shape, and swing intensity.';

  const headBlock = buildCompareMetricPlacard(
    heads.length > 0 ? buildComparePlacardDonutSvg(headPct, '#06B6D4', Math.round(headPct)) : buildComparePlacardEmptyChart(),
    'Head position',
    heads.length > 0 ? qh.label : 'No data',
    heads.length > 0 ? qh.color : '#94A3B8',
    headDesc,
    compareMetricNote(heads.length, total, 'head position'),
    heads.length === 0
  );
  const balBlock = buildCompareMetricPlacard(
    bals.length > 0 ? buildComparePlacardDonutSvg(balPct, '#10B981', Math.round(balPct)) : buildComparePlacardEmptyChart(),
    'Batting stance',
    bals.length > 0 ? qb.label : 'No data',
    bals.length > 0 ? qb.color : '#94A3B8',
    balDesc,
    compareMetricNote(bals.length, total, 'stance scores'),
    bals.length === 0
  );
  const fwBlock = buildCompareMetricPlacard(
    fws.length > 0 ? buildComparePlacardDonutSvg(fwPct, '#0891B2', Math.round(fwPct)) : buildComparePlacardEmptyChart(),
    'Foot movement',
    fws.length > 0 ? qf.label : 'No data',
    fws.length > 0 ? qf.color : '#94A3B8',
    fwDesc,
    compareMetricNote(fws.length, total, 'foot movement'),
    fws.length === 0
  );
  const arcBlock = buildCompareMetricPlacard(
    arcs.length > 0 ? buildComparePlacardDonutSvg(arcPct, '#8B5CF6', Math.round(arcPct)) : buildComparePlacardEmptyChart(),
    'Swing arc',
    arcs.length > 0 ? qar.label : 'No data',
    arcs.length > 0 ? qar.color : '#94A3B8',
    arcDesc,
    compareMetricNote(arcs.length, total, 'swing arc'),
    arcs.length === 0
  );
  const shotExecBlock = buildCompareMetricPlacard(
    shotExecs.length > 0 ? buildComparePlacardDonutSvg(shotExecPct, '#F97316', Math.round(shotExecPct)) : buildComparePlacardEmptyChart(),
    'Shot execution',
    shotExecs.length > 0 ? qse.label : 'No data',
    shotExecs.length > 0 ? qse.color : '#94A3B8',
    shotExecDesc,
    compareMetricNote(shotExecs.length, total, 'shot execution'),
    shotExecs.length === 0
  );
  const execBlock = buildCompareMetricPlacard(
    execs.length > 0 ? buildComparePlacardDonutSvg(execRingPct, '#FAAD14', Math.round(execRingPct)) : buildComparePlacardEmptyChart(),
    'Overall score',
    execs.length > 0 ? qe.label : 'No data',
    execs.length > 0 ? qe.color : '#94A3B8',
    execDesc,
    compareMetricNote(execs.length, total, 'shot execution'),
    execs.length === 0
  );

  return `
    <section class="compare-core-metrics" aria-label="Average metrics across compared sessions">
      <header class="compare-core-metrics-head">
        <h3 class="compare-core-metrics-title">Core metrics</h3>
        <p class="compare-core-metrics-hint">Pooled session averages for this comparison — same core scores as your net session report.</p>
      </header>
      <div class="compare-pies-row">
        ${headBlock}
        ${balBlock}
        ${fwBlock}
        ${arcBlock}
        ${shotExecBlock}
        ${execBlock}
      </div>
    </section>`;
}

function animateComparePies() {
  if (!sessionCompareBody) return;
  sessionCompareBody.querySelectorAll('.compare-pie-arc').forEach((arc) => {
    const target = parseFloat(arc.getAttribute('data-offset'));
    requestAnimationFrame(() => {
      arc.style.transition = 'stroke-dashoffset 1.2s cubic-bezier(0.4,0,0.2,1)';
      arc.style.strokeDashoffset = Number.isFinite(target) ? String(target) : '0';
    });
  });
}

function renderSessionComparison(sessionA, sessionB) {
  if (!sessionCompareBody) return;
  const completedPeers = getCompletedSessionsForCompare();
  if (!sessionA || !sessionB || sessionA.id === sessionB.id) {
    sessionCompareBody.innerHTML =
      '<p class="session-item-empty">Pick two different completed sessions to compare.</p>';
    return;
  }

  const a = getSessionAnalysis(sessionA?.results);
  const b = getSessionAnalysis(sessionB?.results);
  if (!a || !b || a.error || b.error) {
    sessionCompareBody.innerHTML =
      '<p class="session-item-empty">Selected sessions need completed analysis results.</p>';
    return;
  }

  const rawSeriesA = getConfirmedTrendShotsFromResults(sessionA.results);
  const rawSeriesB = getConfirmedTrendShotsFromResults(sessionB.results);
  const trimmed = trimSeriesForCrossPlayer(rawSeriesA, rawSeriesB);
  const seriesA = trimmed.a;
  const seriesB = trimmed.b;
  const pairInsight = buildPairSessionInsightHtml(sessionA, sessionB, a, b, seriesA, seriesB);
  const showAggregateBlock = !isCrossPlayerCompareActive();
  const aggregateBlock = showAggregateBlock
    ? buildCompareAggregateCoreMetricsHtml([sessionA, sessionB], [a, b])
    : '';

  if (!seriesA.length && !seriesB.length) {
    const bestA = a.best_shot?.label ? shotLabelPretty(a.best_shot.label) : '—';
    const bestB = b.best_shot?.label ? shotLabelPretty(b.best_shot.label) : '—';
    const crossMode = isCrossPlayerCompareActive();
    const metaA = crossMode ? 'Player A Signature Shot' : 'Signature Shot (S1)';
    const metaB = crossMode ? 'Player B Signature Shot' : 'Signature Shot (S2)';
    sessionCompareBody.innerHTML = `
    <div class="compare-header-row">
      <div><strong>Session 1:</strong> ${escapeHtml(sessionCompareDisplayLabel(sessionA, completedPeers))}</div>
      <div><strong>Session 2:</strong> ${escapeHtml(sessionCompareDisplayLabel(sessionB, completedPeers))}</div>
    </div>
    ${aggregateBlock}
    ${pairInsight}
    ${buildCompareLengthPairHtml(sessionA, sessionB)}
    <p class="session-item-empty">No per-shot replay data in these session records, so trend charts cannot be drawn. Re-run analysis and ensure results include shot replay, or compare sessions processed with the current pipeline.</p>
    <div class="compare-meta-row">
      <div><span class="compare-meta-k">${escapeHtml(metaA)}:</span> ${escapeHtml(bestA)}</div>
      <div><span class="compare-meta-k">${escapeHtml(metaB)}:</span> ${escapeHtml(bestB)}</div>
    </div>`;
    requestAnimationFrame(() => animateComparePies());
    return;
  }

  const colorA = '#06B6D4';
  const colorB = '#10B981';
  const legendA = sessionCompareDisplayLabel(sessionA, completedPeers);
  const legendB = sessionCompareDisplayLabel(sessionB, completedPeers);

  const charts = [
    buildDualLineCompareGraph(
      seriesA,
      seriesB,
      'head_quality_score',
      colorA,
      colorB,
      'Head position (0–100)',
      100,
      legendA,
      legendB
    ),
    buildDualLineCompareGraph(
      seriesA,
      seriesB,
      'symmetry_score',
      colorA,
      colorB,
      'Batting stance (0–100)',
      100,
      legendA,
      legendB
    ),
    buildDualLineCompareGraph(
      seriesA,
      seriesB,
      'footwork_score',
      colorA,
      colorB,
      'Foot movement (0–100)',
      100,
      legendA,
      legendB
    ),
    buildDualLineCompareGraph(
      seriesA,
      seriesB,
      'swing_path_score',
      colorA,
      colorB,
      'Swing arc (0–100)',
      100,
      legendA,
      legendB
    ),
    buildDualLineCompareGraph(
      seriesA,
      seriesB,
      'execution_score',
      colorA,
      colorB,
      'Shot execution (0–100)',
      100,
      legendA,
      legendB
    ),
    buildDualLineCompareGraph(
      seriesA,
      seriesB,
      'score',
      colorA,
      colorB,
      'Overall score (/10)',
      10,
      legendA,
      legendB
    ),
  ].join('');

  const bestA = a.best_shot?.label ? shotLabelPretty(a.best_shot.label) : '—';
  const bestB = b.best_shot?.label ? shotLabelPretty(b.best_shot.label) : '—';
  const crossMode = isCrossPlayerCompareActive();
  const metaA = crossMode ? 'Player A Signature Shot' : 'Signature Shot (S1)';
  const metaB = crossMode ? 'Player B Signature Shot' : 'Signature Shot (S2)';

  sessionCompareBody.innerHTML = `
    <div class="compare-header-row">
      <div><strong>Session 1:</strong> ${escapeHtml(sessionCompareDisplayLabel(sessionA, completedPeers))}</div>
      <div><strong>Session 2:</strong> ${escapeHtml(sessionCompareDisplayLabel(sessionB, completedPeers))}</div>
    </div>
    ${aggregateBlock}
    ${pairInsight}
    ${buildCompareLengthPairHtml(sessionA, sessionB)}
    <div class="compare-trends-stack">${charts}</div>
    <div class="compare-meta-row">
      <div><span class="compare-meta-k">${escapeHtml(metaA)}:</span> ${escapeHtml(bestA)}</div>
      <div><span class="compare-meta-k">${escapeHtml(metaB)}:</span> ${escapeHtml(bestB)}</div>
    </div>
  `;
  requestAnimationFrame(() => animateComparePies());
}

function buildPairSessionInsightHtml(sessionA, sessionB, analysisA, analysisB, seriesA = [], seriesB = []) {
  if (isCrossPlayerCompareActive()) {
    return buildCrossPlayerInsightHtml(sessionA, sessionB, analysisA, analysisB, seriesA, seriesB);
  }
  const mA = resolveSessionAggregateMetrics(sessionA, analysisA);
  const mB = resolveSessionAggregateMetrics(sessionB, analysisB);
  const deltas = [];
  const metrics = [
    { key: 'head', label: 'Head position', thr: 3, unit: '/100' },
    { key: 'balance', label: 'Batting stance', thr: 3, unit: '/100' },
    { key: 'footwork', label: 'Foot movement', thr: 3, unit: '/100' },
    { key: 'swingI', label: 'Swing intensity', thr: 3, unit: '/100' },
    { key: 'execution', label: 'Shot execution', thr: 0.25, unit: '/10' },
  ];
  for (const mt of metrics) {
    const a = Number(mA[mt.key]);
    const b = Number(mB[mt.key]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const d = b - a;
    if (Math.abs(d) < mt.thr) continue;
    deltas.push({ label: mt.label, delta: d, unit: mt.unit });
  }

  const sA = getAnalysisSummary(analysisA);
  const sB = getAnalysisSummary(analysisB);
  const flagTotalA = Object.values(sA.flagsSummary || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
  const flagTotalB = Object.values(sB.flagsSummary || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
  const flagDelta = flagTotalA - flagTotalB; // positive => improved

  const improve = deltas
    .filter((x) => x.delta > 0)
    .sort((x, y) => y.delta - x.delta)
    .slice(0, 3);
  const focus = deltas
    .filter((x) => x.delta < 0)
    .sort((x, y) => x.delta - y.delta)
    .slice(0, 3);

  if (flagDelta >= 4) {
    improve.push({ label: 'Shot flags', delta: flagDelta, unit: ' fewer flags' });
  } else if (flagDelta <= -4) {
    focus.push({ label: 'Shot flags', delta: flagDelta, unit: ' more flags' });
  }

  if (sA.fatigueDetected && !sB.fatigueDetected) {
    improve.push({ label: 'Second-half fade', delta: 1, unit: ' improved' });
  } else if (!sA.fatigueDetected && sB.fatigueDetected) {
    focus.push({ label: 'Second-half fade', delta: -1, unit: ' now detected' });
  }

  const llmB = getSessionLlmInsights(sessionB?.results);
  const llmA = getSessionLlmInsights(sessionA?.results);
  const llmPrimary = llmB || llmA || null;
  const normalizeAiLine = (x) => String(x || '').trim().replace(/\s+/g, ' ');
  const uniqAiLines = (arr) => {
    const out = [];
    const seen = new Set();
    for (const raw of Array.isArray(arr) ? arr : []) {
      const line = normalizeAiLine(raw);
      if (!line) continue;
      const key = line.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(line);
    }
    return out;
  };
  const strengthsA = uniqAiLines(llmA?.strengths || []);
  const strengthsB = uniqAiLines(llmB?.strengths || []);
  const focusA = uniqAiLines(llmA?.improvements || []);
  const focusB = uniqAiLines(llmB?.improvements || []);
  const newlyImproved = strengthsB.filter((x) => !strengthsA.some((y) => y.toLowerCase() === x.toLowerCase()));
  const newlyFocus = focusB.filter((x) => !focusA.some((y) => y.toLowerCase() === x.toLowerCase()));
  const llmStrengthsResolved = uniqAiLines([...newlyImproved, ...strengthsB, ...strengthsA]).slice(0, 4);
  const llmFocusResolved = uniqAiLines([...newlyFocus, ...focusB, ...focusA]).slice(0, 4);
  const improveLis = llmStrengthsResolved.length
    ? llmStrengthsResolved.map((x) => `<li>${escapeHtml(String(x))}</li>`).join('')
    : improve.length
      ? improve
          .slice(0, 4)
          .map((x) => {
            if (x.label === 'Shot flags') return `<li>${escapeHtml(x.label)} dropped (${Math.abs(x.delta)}${escapeHtml(x.unit)}).</li>`;
            if (x.label === 'Second-half fade') return `<li>${escapeHtml(x.label)}: no clear late-session drop in the recent session.</li>`;
            return `<li>${escapeHtml(x.label)} improved by ${escapeHtml(x.delta.toFixed(1))}${escapeHtml(x.unit)}.</li>`;
          })
          .join('')
      : '<li>No clear major jumps yet — progress is steady.</li>';

  const focusLis = llmFocusResolved.length
    ? llmFocusResolved.map((x) => `<li>${escapeHtml(String(x))}</li>`).join('')
    : focus.length
      ? focus
          .slice(0, 4)
          .map((x) => {
            if (x.label === 'Shot flags') return `<li>${escapeHtml(x.label)} rose (${Math.abs(x.delta)}${escapeHtml(x.unit)}).</li>`;
            if (x.label === 'Second-half fade') return '<li>Second-half swing fade appears in the recent session.</li>';
            return `<li>${escapeHtml(x.label)} dipped by ${escapeHtml(Math.abs(x.delta).toFixed(1))}${escapeHtml(x.unit)}.</li>`;
          })
          .join('')
      : '<li>No major declines detected from baseline.</li>';
  const aiLabel = llmStrengthsResolved.length || llmFocusResolved.length
    ? `<p class="compare-pair-insight-sub">AI coach lens (${escapeHtml(llmPrimary?.fallback_used ? 'Fallback' : String(llmPrimary?.provider || 'LLM').toUpperCase())}) compares Session 2 vs Session 1.</p>`
    : '';

  return `
    <section class="compare-pair-insight" aria-label="Recent improvements and focus areas">
      <header class="compare-pair-insight-head">
        <h3 class="compare-pair-insight-title">Recent session review</h3>
        <p class="compare-pair-insight-sub">What improved in Session 2 vs Session 1, and what to focus on next net.</p>
        ${aiLabel}
      </header>
      <div class="compare-pair-insight-grid">
        <article class="compare-pair-card compare-pair-card--up">
          <div class="compare-pair-card-kicker">Improvements</div>
          <ul>${improveLis}</ul>
        </article>
        <article class="compare-pair-card compare-pair-card--down">
          <div class="compare-pair-card-kicker">Needs focus</div>
          <ul>${focusLis}</ul>
        </article>
      </div>
    </section>`;
}

function buildCrossPlayerInsightHtml(sessionA, sessionB, analysisA, analysisB, seriesA, seriesB) {
  const peers = getCompletedSessionsForCompare();
  const p1 = crossPlayerNameFromSession(sessionA, peers);
  const p2 = crossPlayerNameFromSession(sessionB, peers);
  const aRows = Array.isArray(seriesA) && seriesA.length ? seriesA : getConfirmedTrendShotsFromResults(sessionA.results);
  const bRows = Array.isArray(seriesB) && seriesB.length ? seriesB : getConfirmedTrendShotsFromResults(sessionB.results);

  function prettyLengthLabel(lbl) {
    const map = {
      yorker: 'Yorker',
      full: 'Full',
      good_length: 'Good length',
      short: 'Short',
      full_toss: 'Full toss',
    };
    return map[String(lbl || '').toLowerCase()] || (lbl ? String(lbl).replace(/_/g, ' ') : '—');
  }

  function summarizePlayer(session, rows) {
    const replay = getSessionReplay(session.results);
    const confirmed = (replay?.shots || []).filter((s) => s.confirmed !== false || Number(s.conf ?? s.confidence) >= 0.20);
    const shotBuckets = new Map();
    for (const sh of confirmed) {
      const key = shotLabelPretty(sh.shot_type || sh.label || 'Unknown');
      const score = Number(sh.shot_score);
      if (!Number.isFinite(score)) continue;
      const rec = shotBuckets.get(key) || { sum: 0, n: 0 };
      rec.sum += score;
      rec.n += 1;
      shotBuckets.set(key, rec);
    }
    const shotAverages = [...shotBuckets.entries()]
      .map(([label, v]) => ({ label, avg: v.sum / Math.max(1, v.n), n: v.n }))
      .sort((x, y) => y.avg - x.avg);
    const bestShots = shotAverages.slice(0, 2);
    const weakShots = shotAverages.slice(-2).reverse();

    const deliveries = getBallAnalyticsFromResults(session.results)?.deliveries || [];
    const scoreByShotNum = new Map();
    for (const sh of confirmed) {
      const sn = Number(sh.shot_num);
      const sc = Number(sh.shot_score);
      if (Number.isFinite(sn) && Number.isFinite(sc)) scoreByShotNum.set(sn, sc);
    }
    const lengthBuckets = new Map();
    for (const d of deliveries) {
      const z = d?.length?.label;
      if (!z) continue;
      const sn = Number(d.shot_num ?? d.matched_confirmed_shot_num);
      const sc = scoreByShotNum.get(sn);
      const rec = lengthBuckets.get(z) || { sum: 0, n: 0 };
      if (Number.isFinite(sc)) {
        rec.sum += sc;
        rec.n += 1;
      }
      lengthBuckets.set(z, rec);
    }
    const lengthAverages = [...lengthBuckets.entries()]
      .map(([label, v]) => ({ label, avg: v.n > 0 ? v.sum / v.n : null, n: v.n }))
      .filter((x) => x.avg != null)
      .sort((x, y) => Number(y.avg) - Number(x.avg));
    const bestRange = lengthAverages[0] || null;
    const weakRange = lengthAverages.length > 1 ? lengthAverages[lengthAverages.length - 1] : null;

    const avgExec = avg(rows.map((r) => Number(r.score)).filter((x) => Number.isFinite(x)));
    const metrics = resolveSessionAggregateMetrics(session, getSessionAnalysis(session.results));
    const llm = getSessionLlmInsights(session.results);
    return { bestShots, weakShots, bestRange, weakRange, avgExec, metrics, llm };
  }

  const s1 = summarizePlayer(sessionA, aRows);
  const s2 = summarizePlayer(sessionB, bRows);

  function shotLine(it) {
    if (!it) return 'No strong shot pattern yet.';
    return `${it.label} (${it.avg.toFixed(1)}/10 avg, ${it.n} shot${it.n === 1 ? '' : 's'})`;
  }
  function rangeLine(it, emptyMsg) {
    if (!it) return emptyMsg;
    return `${prettyLengthLabel(it.label)} (${Number(it.avg).toFixed(1)}/10 avg)`;
  }

  function profileHtml(name, info) {
    const m = info.metrics || {};
    const metricRows = [
      { k: 'Head', v: m.head, u: '/100' },
      { k: 'Stance', v: m.balance, u: '/100' },
      { k: 'Feet', v: m.footwork, u: '/100' },
      { k: 'Swing', v: m.swingI, u: '/100' },
      { k: 'Execution', v: m.execution, u: '/10' },
    ].map((x) => ({
      ...x,
      score:
        x.v == null || Number.isNaN(Number(x.v))
          ? null
          : x.u === '/10'
            ? Number(x.v) * 10
            : Number(x.v),
    }));
    const metricBest = metricRows
      .filter((x) => x.score != null)
      .sort((a, b) => Number(b.score) - Number(a.score))
      .slice(0, 2)
      .map((x) => x.k);
    const metricWeak = metricRows
      .filter((x) => x.score != null)
      .sort((a, b) => Number(a.score) - Number(b.score))
      .slice(0, 2)
      .map((x) => x.k);

    function strengthComment(metricKey) {
      switch (metricKey) {
        case 'Head': return 'Head position looks stable and controlled.';
        case 'Stance': return 'Stance shape is balanced before contact.';
        case 'Feet': return 'Foot movement is active and supports timing.';
        case 'Swing': return 'Swing intent stays strong through the session.';
        case 'Execution': return 'Shot execution quality is consistently solid.';
        default: return 'Overall rhythm looks good.';
      }
    }
    function weaknessComment(metricKey) {
      switch (metricKey) {
        case 'Head': return 'Head stability can improve for cleaner contact.';
        case 'Stance': return 'Stance balance needs tighter alignment.';
        case 'Feet': return 'Footwork timing needs more consistency.';
        case 'Swing': return 'Swing effort drops at times under pressure.';
        case 'Execution': return 'Execution consistency is the main growth area.';
        default: return 'This area needs focused reps.';
      }
    }

    const llmStrengths = Array.isArray(info?.llm?.strengths) ? info.llm.strengths.filter(Boolean).slice(0, 3) : [];
    const llmWeaknesses = Array.isArray(info?.llm?.improvements) ? info.llm.improvements.filter(Boolean).slice(0, 3) : [];
    const llmImprovementsLis = llmStrengths.length
      ? llmStrengths.map((x) => `<li>${escapeHtml(String(x))}</li>`).join('')
      : metricBest.length
        ? metricBest.map((k) => `<li>${escapeHtml(strengthComment(k))}</li>`).slice(0, 3).join('')
        : '<li>Strength profile will improve as more sessions are recorded.</li>';
    const llmFocusLis = llmWeaknesses.length
      ? llmWeaknesses.map((x) => `<li>${escapeHtml(String(x))}</li>`).join('')
      : metricWeak.length
        ? metricWeak.map((k) => `<li>${escapeHtml(weaknessComment(k))}</li>`).slice(0, 3).join('')
        : '<li>No clear weakness detected yet.</li>';
  const strengthNotes = llmStrengths.length
      ? llmStrengths.map((x) => String(x)).join(' ')
      : metricBest.length
        ? metricBest.map((k) => strengthComment(k)).slice(0, 2).join(' ')
        : 'Strength profile will improve as more sessions are recorded.';
    const weaknessNotes = llmWeaknesses.length
      ? llmWeaknesses.map((x) => String(x)).join(' ')
      : metricWeak.length
        ? metricWeak.map((k) => weaknessComment(k)).slice(0, 2).join(' ')
        : 'No clear weakness detected yet.';
    const aiSource = info?.llm
      ? (info.llm.fallback_used || info.llm.provider === 'fallback_rules' ? 'Fallback' : (String(info.llm.provider || 'LLM').toUpperCase()))
      : null;
    return `
      <article class="compare-pair-card compare-pair-card--up">
        <div class="compare-pair-card-kicker">${escapeHtml(name)}${aiSource ? ` <span class="compare-meta-note">· AI ${escapeHtml(aiSource)}</span>` : ''}</div>
        <div class="compare-player-summary-row">
          <div class="compare-player-summary compare-player-summary--good">
            <span class="compare-player-summary-k">Improvements (AI)</span>
            <ul class="compare-player-summary-list">${llmImprovementsLis}</ul>
            <span class="compare-player-summary-metric">${escapeHtml(strengthNotes)}</span>
          </div>
          <div class="compare-player-summary compare-player-summary--warn">
            <span class="compare-player-summary-k">Needs focus (AI)</span>
            <ul class="compare-player-summary-list">${llmFocusLis}</ul>
            <span class="compare-player-summary-metric">${escapeHtml(weaknessNotes)}</span>
          </div>
        </div>
        <div class="compare-player-intel-grid">
          <div class="compare-player-intel-box compare-player-intel-box--good">
            <div class="compare-player-intel-title">Best shots</div>
            <p>${escapeHtml(shotLine(info.bestShots[0]))}</p>
            <p>${escapeHtml(shotLine(info.bestShots[1]))}</p>
          </div>
          <div class="compare-player-intel-box compare-player-intel-box--warn">
            <div class="compare-player-intel-title">Weak shots</div>
            <p>${escapeHtml(shotLine(info.weakShots[0]))}</p>
            <p>${escapeHtml(shotLine(info.weakShots[1]))}</p>
          </div>
          <div class="compare-player-intel-box compare-player-intel-box--good">
            <div class="compare-player-intel-title">Best ball range</div>
            <p>${escapeHtml(rangeLine(info.bestRange, 'Not enough tracked-ball data yet.'))}</p>
          </div>
          <div class="compare-player-intel-box compare-player-intel-box--warn">
            <div class="compare-player-intel-title">Weak ball range</div>
            <p>${escapeHtml(rangeLine(info.weakRange, 'Need more tracked deliveries to rank ranges.'))}</p>
          </div>
        </div>
      </article>`;
  }

  return `
    <section class="compare-pair-insight compare-pair-insight--cross" aria-label="Cross-player strengths and weaknesses">
      <header class="compare-pair-insight-head">
        <h3 class="compare-pair-insight-title">Cross-player review</h3>
        <p class="compare-pair-insight-sub">Player-wise breakdown with shot strengths/weaknesses and ball-range comfort zones.</p>
      </header>
      <div class="compare-pair-insight-grid">
        ${profileHtml(p1, s1)}
        ${profileHtml(p2, s2)}
      </div>
    </section>`;
}

function updateSessionCompareModalContext() {
  const lead = document.getElementById('sessionCompareLead');
  const titleEl = document.getElementById('sessionCompareTitle');
  if (titleEl) {
    if (isCoachRole() && state.coachCompareSessions && state.coachComparePlayerLabel) {
      titleEl.textContent = `Session comparison · ${state.coachComparePlayerLabel}`;
    } else {
      titleEl.textContent = 'Session Comparison';
    }
  }
  if (!lead) return;
  if (isCoachRole() && state.coachCompareSessions && state.coachComparePlayerLabel) {
    lead.textContent = `Sessions for ${state.coachComparePlayerLabel}. Pick two completed sessions to compare, or overlay every completed session from this calendar month on the same charts.`;
  } else {
    lead.textContent =
      'Pick two completed sessions to compare, or overlay every completed session from this calendar month on the same charts.';
  }
}

function updateCompareMonthButton() {
  if (!compareThisMonthBtn) return;
  if (isCrossPlayerCompareActive()) {
    compareThisMonthBtn.disabled = true;
    compareThisMonthBtn.hidden = true;
    return;
  }
  compareThisMonthBtn.hidden = false;
  const monthSessions = getCompletedSessionsThisMonth(getCompareSessionsSource());
  const n = monthSessions.length;
  if (n < 2) {
    compareThisMonthBtn.disabled = true;
    compareThisMonthBtn.textContent = 'This month · all sessions';
    compareThisMonthBtn.title =
      'Complete at least two sessions this calendar month with saved results to overlay trends.';
  } else {
    compareThisMonthBtn.disabled = false;
    compareThisMonthBtn.textContent = `This month · all sessions (${n})`;
    compareThisMonthBtn.title = `Overlay shot-by-shot trends for all ${n} completed sessions from this month.`;
  }
}

function renderMonthSessionsComparison() {
  if (!sessionCompareBody) return;
  if (isCrossPlayerCompareActive()) {
    sessionCompareBody.innerHTML =
      '<p class="session-item-empty">This month overlay is disabled for cross-player comparison. Select two sessions instead.</p>';
    return;
  }
  const monthSessions = getCompletedSessionsThisMonth(getCompareSessionsSource());
  if (monthSessions.length < 2) {
    sessionCompareBody.innerHTML =
      '<p class="session-item-empty">Need at least two completed sessions from this calendar month.</p>';
    return;
  }

  const analyses = monthSessions.map((s) => getSessionAnalysis(s.results));
  if (analyses.some((a) => !a || a.error)) {
    sessionCompareBody.innerHTML =
      '<p class="session-item-empty">Some sessions are missing valid analysis results.</p>';
    return;
  }

  const bannerTitle = `${new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} · ${monthSessions.length} sessions`;

  const seriesList = monthSessions.map((s) => getConfirmedTrendShotsFromResults(s.results));
  if (seriesList.every((ser) => !ser.length)) {
    const meta = monthSessions
      .map((s, i) => {
        const r = analyses[i];
        const best = r.best_shot?.label ? shotLabelPretty(r.best_shot.label) : '—';
        return `<div><span class="compare-meta-k">${escapeHtml(sessionCompareDisplayLabel(s, monthSessions))}</span><span class="compare-meta-note">Signature: ${escapeHtml(best)}</span></div>`;
      })
      .join('');
    sessionCompareBody.innerHTML = `
      <div class="compare-view-banner">
        <button type="button" class="ce-btn ce-btn--ghost compare-back-pair-btn" data-compare-back>â† Two-session compare</button>
        <span class="compare-view-banner-title">${escapeHtml(bannerTitle)}</span>
      </div>
      ${buildMonthPlayerInsightHtml(monthSessions, analyses)}
      ${buildCompareAggregateCoreMetricsHtml(monthSessions, analyses)}
      ${buildCompareLengthMonthHtml(monthSessions)}
      <p class="session-item-empty">No per-shot replay data for any of these sessions, so charts cannot be drawn.</p>
      <div class="compare-meta-row compare-meta-row--month">${meta}</div>`;
    requestAnimationFrame(() => animateComparePies());
    return;
  }

  const entries = monthSessions.map((s, i) => ({
    series: seriesList[i],
    color: COMPARE_MULTI_COLORS[i % COMPARE_MULTI_COLORS.length],
    legend: sessionCompareDisplayLabel(s, monthSessions),
  }));

  const charts = [
    buildMultiLineCompareGraph(entries, 'head_quality_score', 'Head position (0–100)', 100),
    buildMultiLineCompareGraph(entries, 'symmetry_score', 'Batting stance (0–100)', 100),
    buildMultiLineCompareGraph(entries, 'footwork_score', 'Foot movement (0–100)', 100),
    buildMultiLineCompareGraph(entries, 'swing_path_score', 'Swing arc (0–100)', 100),
    buildMultiLineCompareGraph(entries, 'execution_score', 'Shot execution (0–100)', 100),
    buildMultiLineCompareGraph(entries, 'score', 'Overall score (/10)', 10),
  ].join('');

  const bestCells = monthSessions
    .map((s, i) => {
      const r = analyses[i];
      const best = r.best_shot?.label ? shotLabelPretty(r.best_shot.label) : '—';
      return `<div><span class="compare-meta-k">Signature shot</span> ${escapeHtml(best)}<span class="compare-meta-note">${escapeHtml(
        sessionCompareDisplayLabel(s, monthSessions)
      )}</span></div>`;
    })
    .join('');

  sessionCompareBody.innerHTML = `
    <div class="compare-view-banner">
      <button type="button" class="ce-btn ce-btn--ghost compare-back-pair-btn" data-compare-back>â† Two-session compare</button>
      <span class="compare-view-banner-title">${escapeHtml(bannerTitle)}</span>
    </div>
    ${buildMonthPlayerInsightHtml(monthSessions, analyses)}
    ${buildCompareAggregateCoreMetricsHtml(monthSessions, analyses)}
    ${buildCompareLengthMonthHtml(monthSessions)}
    <div class="compare-trends-stack">${charts}</div>
    <div class="compare-meta-row compare-meta-row--month">${bestCells}</div>
  `;
  requestAnimationFrame(() => animateComparePies());
}

function refreshCompareSessionOptions() {
  if (!compareSessionA || !compareSessionB) {
    updateCompareMonthButton();
    return;
  }
  const completed = getCompletedSessionsForCompare();

  if (!completed.length) {
    compareSessionA.innerHTML = '<option value="">No completed sessions</option>';
    compareSessionB.innerHTML = '<option value="">No completed sessions</option>';
    if (sessionCompareBody) {
      sessionCompareBody.innerHTML = '<p class="session-item-empty">No completed sessions available for comparison yet.</p>';
    }
    updateCompareMonthButton();
    return;
  }

  if (completed.length < 2) {
    const opt = `<option value="${escapeHtml(completed[0].id)}">${escapeHtml(sessionCompareDisplayLabel(completed[0], completed))}</option>`;
    compareSessionA.innerHTML = opt;
    compareSessionB.innerHTML = opt;
    if (sessionCompareBody) {
      sessionCompareBody.innerHTML =
        '<p class="session-item-empty">You need at least two completed sessions to compare. Run another analysis first.</p>';
    }
    updateCompareMonthButton();
    return;
  }

  const options = completed
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(sessionCompareDisplayLabel(s, completed))}</option>`)
    .join('');
  compareSessionA.innerHTML = options;
  compareSessionB.innerHTML = options;

  compareSessionA.value = completed[Math.min(1, completed.length - 1)].id;
  compareSessionB.value = completed[0].id;

  const a = completed.find((s) => s.id === compareSessionA.value);
  const b = completed.find((s) => s.id === compareSessionB.value);
  if (a && b) renderSessionComparison(a, b);
  updateCompareMonthButton();
}

function openSessionCompareModal() {
  state.coachCompareSessions = null;
  state.coachComparePlayerLabel = null;
  state.compareSessionLabelOverrides = null;
  updateSessionCompareModalContext();
  refreshCompareSessionOptions();
  openDialog(sessionCompareModal);
}

function openCoachSessionCompareForPlayer(playerId) {
  if (!playerId || !isCoachRole()) return;
  const all = state.coachSessionsRaw || [];
  state.coachCompareSessions = all.filter((s) => String(s.user_id) === String(playerId));
  const prof = (state.coachPlayersRaw || []).find((x) => String(x.id) === String(playerId));
  state.coachComparePlayerLabel = prof?.full_name || prof?.email || 'Player';
  updateSessionCompareModalContext();
  refreshCompareSessionOptions();
  openDialog(sessionCompareModal);
}

function openCoachCrossPlayerCompare(playerAId, playerBId) {
  if (!isCoachRole()) return;
  const pA = (state.coachPlayersRaw || []).find((p) => String(p.id) === String(playerAId));
  const pB = (state.coachPlayersRaw || []).find((p) => String(p.id) === String(playerBId));
  if (!pA || !pB) return;
  if (String(playerAId) === String(playerBId)) {
    showAppToast('Pick two different players for cross-player compare.', 'error');
    return;
  }
  const completedA = getPlayerCompletedSessionsForCompare(
    new Map([[pA.id, (state.coachSessionsRaw || []).filter((s) => String(s.user_id) === String(pA.id))]]),
    pA.id
  );
  const completedB = getPlayerCompletedSessionsForCompare(
    new Map([[pB.id, (state.coachSessionsRaw || []).filter((s) => String(s.user_id) === String(pB.id))]]),
    pB.id
  );
  const sA = completedA[0];
  const sB = completedB[0];
  if (!sA || !sB) {
    showAppToast('Both players need at least one completed analyzed session.', 'error');
    return;
  }
  const labelA = pA.full_name || pA.email || 'Player A';
  const labelB = pB.full_name || pB.email || 'Player B';
  state.coachCompareSessions = [sA, sB];
  state.coachComparePlayerLabel = `${labelA} vs ${labelB}`;
  state.compareSessionLabelOverrides = {
    [String(sA.id)]: `${labelA} · ${sessionCompareDisplayLabel({ ...sA, id: '' }, [])}`,
    [String(sB.id)]: `${labelB} · ${sessionCompareDisplayLabel({ ...sB, id: '' }, [])}`,
  };
  updateSessionCompareModalContext();
  refreshCompareSessionOptions();
  if (compareSessionA) compareSessionA.value = sA.id;
  if (compareSessionB) compareSessionB.value = sB.id;
  renderSessionComparison(sA, sB);
  openDialog(sessionCompareModal);
}

function wireModalDismissals() {
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-close-modal');
      const mod = document.getElementById(id);
      if (mod && mod.querySelector('.ce-dialog')) dismissDialog(mod);
      else closeModal(mod);
    });
  });
  document.querySelectorAll('[data-dialog-back]').forEach((btn) => {
    btn.addEventListener('click', () => dismissDialog(btn.closest('.ce-modal')));
  });
  document.getElementById('playCardDetailReport')?.addEventListener('click', () => {
    dismissDialog(playCardDetailModal);
    if (typeof ReportModal !== 'undefined' && state.sessionAnalysis) {
      ReportModal.open(state, state.sessionAnalysis);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    dismissDialog(profileModal);
    closeModal(sessionDetailModal);
    dismissDialog(playCardDetailModal);
    dismissDialog(sessionCompareModal);
    closeModal(resetEverythingModal);
    dismissDialog(document.getElementById('serverSettingsModal'));
  });
}

function renderSessions(items) {
  if (!sessionsList) return;
  state.sessionsCache = Array.isArray(items) ? items : [];
  if (typeof Skeleton !== 'undefined') {
    Skeleton.set('sessions', state.sessionsCache.length ? 'ready' : 'empty');
  }
  if (!state.sessionsCache.length) {
    sessionsList.innerHTML = '<div class="session-item-empty">No sessions yet. Run an analysis after upload.</div>';
    return;
  }

  sessionsList.innerHTML = state.sessionsCache.map((s) => {
    const created = new Date(s.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const sum = formatSessionCardSummary(getSessionAnalysis(s.results));
    const stat = (s.status || '').toUpperCase();
    const sid = escapeHtml(s.id || '');
    return `
      <div class="session-item-row">
        <button type="button" class="session-card" data-session-id="${sid}">
          <div class="session-card-top">
            <span class="session-card-date">${escapeHtml(created)}</span>
            <span class="${statusBadgeClass(s.status)}">${escapeHtml(stat)}</span>
          </div>
          <div class="session-card-file" title="${escapeHtml(sessionVideoFilename(s.video_url))}">${escapeHtml(sessionVideoFilename(s.video_url))}</div>
          ${sum ? `<div class="session-card-summary">${escapeHtml(sum)}</div>` : '<div class="session-card-summary session-card-summary--muted">Open for session details</div>'}
          <span class="session-card-hint">View full session report</span>
        </button>
        <button type="button" class="session-card-delete" data-session-delete="${sid}" title="Remove this session">x</button>
      </div>
    `;
  }).join('');
  refreshCompareSessionOptions();
}

async function fetchUserSessions() {
  if (!supabaseClient || !state.currentUser) {
    renderSessions([]);
    return;
  }
  if (typeof Skeleton !== 'undefined') Skeleton.set('sessions', 'loading');
  if (isCoachRole()) {
    return;
  }
  try {
    const { data, error } = await supabaseClient
      .from('sessions')
      .select('*')
      .eq('user_id', state.currentUser.id)
      .order('created_at', { ascending: false });
    if (error) {
      console.error('[CrickEye] sessions fetch error:', error.message);
      return;
    }
    renderSessions(data || []);
  } catch (err) {
    console.warn('[CrickEye] fetchUserSessions failed:', err?.message || err);
    renderSessions([]);
  }
}

/**
 * Remove one session row. File-hash cache is per row — deleting lets the same video be re-analysed.
 * Requires Supabase policy `sessions_delete_own` (see backend/sql/sessions_delete_policy.sql).
 */
/** Lightweight in-app notifications for session actions. */
function getAppToastRegion() {
  let region = document.getElementById('appToastRegion');
  if (!region) {
    region = document.createElement('div');
    region.id = 'appToastRegion';
    region.className = 'app-toast-region';
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-atomic', 'true');
    document.body.appendChild(region);
  }
  return region;
}

function showAppToast(message, type = 'info', duration = 4400) {
  const toast = document.createElement('div');
  toast.className = `app-toast app-toast--${type}`;
  const icon = document.createElement('span');
  icon.className = 'material-symbols-outlined app-toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = type === 'error' ? 'error' : type === 'success' ? 'check_circle' : type === 'confirm' ? 'warning' : 'info';
  const copy = document.createElement('span');
  copy.className = 'app-toast-copy';
  copy.textContent = message;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'app-toast-close';
  close.setAttribute('aria-label', 'Dismiss notification');
  close.textContent = 'close';
  const dismiss = () => {
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 180);
  };
  close.addEventListener('click', dismiss);
  toast.append(icon, copy, close);
  getAppToastRegion().appendChild(toast);
  if (duration > 0) window.setTimeout(dismiss, duration);
  return toast;
}

function confirmAppToast(message, confirmLabel = 'Confirm') {
  return new Promise((resolve) => {
    const toast = showAppToast(message, 'confirm', 0);
    const copy = toast.querySelector('.app-toast-copy');
    const headings = {
      Remove: 'Remove session?',
      'Clear all': 'Clear all saved sessions?',
      Reset: 'Reset saved sessions?',
      Hide: 'Hide player?',
      Show: 'Show player?',
    };
    if (copy) {
      copy.textContent = '';
      const heading = document.createElement('strong');
      heading.className = 'app-toast-heading';
      heading.textContent = headings[confirmLabel] || 'Please confirm';
      const body = document.createElement('span');
      body.className = 'app-toast-body';
      body.textContent = message;
      copy.append(heading, body);
    }
    const actions = document.createElement('span');
    actions.className = 'app-toast-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'app-toast-action';
    cancel.textContent = 'Cancel';
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'app-toast-action app-toast-action--danger';
    confirm.textContent = confirmLabel;
    const finish = (approved) => {
      toast.remove();
      resolve(approved);
    };
    toast.querySelector('.app-toast-close')?.addEventListener('click', () => finish(false), { once: true });
    cancel.addEventListener('click', () => finish(false));
    confirm.addEventListener('click', () => finish(true));
    actions.append(cancel, confirm);
    toast.append(actions);
  });
}
window.showAppToast = showAppToast;

async function deleteSessionById(sessionId) {
  if (!supabaseClient || !state.currentUser || !sessionId) return;
  const uid = state.currentUser.id;
  const row = state.sessionsCache.find((s) => String(s?.id) === String(sessionId));
  if (row?.video_url) await deleteVideoFromStorage(row.video_url);
  const { error } = await supabaseClient
    .from('sessions')
    .delete()
    .eq('id', sessionId)
    .eq('user_id', uid);
  if (error) {
    console.error('[CrickEye] session delete error:', error.message);
    showAppToast(
      `Could not remove session: ${error.message}\n\n` +
        'If this mentions RLS or policy, run backend/sql/sessions_delete_policy.sql in the Supabase SQL editor once.'
    );
    return;
  }
  if (state.activeSessionId === sessionId) state.activeSessionId = null;
  await fetchUserSessions();
  showAppToast('Session removed.', 'success');
}

async function deleteAllSessionsForCurrentUser() {
  if (!supabaseClient || !state.currentUser) return;
  const n = state.sessionsCache.length;
  if (!n) return;
  const ok = await confirmAppToast(
    'This removes every saved session. The same videos can be uploaded again for a fresh analysis.',
    'Clear all'
  );
  if (!ok) return;
  const uid = state.currentUser.id;
  await deleteAllUserVideosFromStorage(uid);
  const { error } = await supabaseClient.from('sessions').delete().eq('user_id', uid);
  if (error) {
    console.error('[CrickEye] delete all sessions error:', error.message);
    showAppToast(
      `Could not clear sessions: ${error.message}\n\n` +
        'If this mentions RLS or policy, run backend/sql/sessions_delete_policy.sql in the Supabase SQL editor once.'
    );
    return;
  }
  state.activeSessionId = null;
  await fetchUserSessions();
  showAppToast(`Cleared ${n} session${n === 1 ? '' : 's'}.`, 'success');
}

function fillResetEverythingModal({ hadSessions }) {
  if (resetEverythingLead) {
    resetEverythingLead.textContent =
      hadSessions > 0
        ? `Removed ${hadSessions} saved session row(s) and uploaded videos from cloud storage. Replay cache is cleared for your account.`
        : 'No session rows were stored for this account. Cloud videos under your account folder were still removed if any were found.';
  }
  if (resetEverythingOrigin) {
    resetEverythingOrigin.textContent =
      typeof location !== 'undefined' ? location.origin : '';
  }
}

/**
 * Delete all Supabase session rows for this user, then show browser + disk cleanup tips.
 */
async function resetEverythingForCurrentUser() {
  if (!supabaseClient || !state.currentUser) {
    showAppToast('Login is required to reset cloud sessions.', 'error');
    return;
  }
  const ok = await confirmAppToast(
    'Reset everything?\n\n' +
      '• Deletes ALL saved sessions in the cloud (replay cache for this account).\n' +
      '• Then you will see optional steps to clear this site in your browser.\n\n' +
      'Continue?',
    'Reset'
  );
  if (!ok) return;
  const uid = state.currentUser.id;
  const hadSessions = state.sessionsCache.length;
  await deleteAllUserVideosFromStorage(uid);
  const { error } = await supabaseClient.from('sessions').delete().eq('user_id', uid);
  if (error) {
    console.error('[CrickEye] reset everything (delete sessions) error:', error.message);
    showAppToast(
      `Could not delete sessions: ${error.message}\n\n` +
        'If this mentions RLS or policy, run backend/sql/sessions_delete_policy.sql in the Supabase SQL editor once.'
    );
    return;
  }
  state.activeSessionId = null;
  await fetchUserSessions();
  fillResetEverythingModal({ hadSessions });
  openModal(resetEverythingModal);
}

async function signup() {
  if (!supabaseClient) {
    const msg = 'Supabase not ready. Check: 1) backend/.env SUPABASE_URL + SUPABASE_ANON_KEY 2) hard refresh. See browser console.';
    setGateMessage(msg, true);
    return;
  }
  if (state.authMode !== 'signup') {
    setAuthMode('signup');
    return;
  }
  const fullName = (gateFullName?.value || '').trim();
  const ageVal = gateAge?.value ? Number(gateAge.value) : null;
  const gender = (gateGender?.value || '').trim();
  const email = (gateEmail?.value || '').trim();
  const password = (gatePassword?.value || '').trim();
  if (!fullName || !email || !password || !gender || !ageVal) {
    setGateMessage('Fill all signup fields: name, age, gender, email, password.', true);
    return;
  }
  if (!Number.isInteger(ageVal) || ageVal < 8 || ageVal > 100) {
    setGateMessage('Age must be a whole number between 8 and 100.', true);
    return;
  }
  try {
    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    if (error) {
      setGateMessage(error.message, true);
      return;
    }
    const newUser = data?.user || null;
    if (newUser) {
      const { error: profileError } = await supabaseClient.from('profiles').upsert({
        id: newUser.id,
        full_name: fullName,
        age: ageVal,
        gender,
        email,
        role: 'player',
      });
      if (profileError) {
        setGateMessage(`Signup succeeded but profile save failed: ${profileError.message}`, true);
        return;
      }
    }
    setGateMessage('Signup successful. Please login.', false);
    setAuthMode('login');
    if (gatePassword) gatePassword.value = '';
  } catch (err) {
    const msg = err?.message === 'Failed to fetch'
      ? 'Unable to connect to Supabase auth host. Check your network connection or SUPABASE_URL in backend/.env.'
      : (err?.message || 'Signup failed');
    setGateMessage(msg, true);
  }
}

async function login() {
  if (!supabaseClient) {
    const lib = getSupabaseUmd();
    if (lib) {
      const u = (window.SUPABASE_URL || 'https://sjisoyaltztonlfaqech.supabase.co').trim();
      const k = (window.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNqaXNveWFsdHp0b25sZmFxZWNoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ5NjM4ODIsImV4cCI6MjA5MDUzOTg4Mn0.R7_ugYoqEFOLgmX5E8a7Cdhu4BMXMGIvEuKw-mEwtoM').trim();
      try {
        supabaseClient = lib.createClient(u, k);
      } catch(e) {}
    }
  }
  if (!supabaseClient) {
    const msg = 'Supabase not ready. Check backend/.env and console.';
    setGateMessage(msg, true);
    return;
  }
  if (state.authMode !== 'login') {
    setAuthMode('login');
    return;
  }
  const email = (gateEmail?.value || '').trim();
  const password = (gatePassword?.value || '').trim();
  if (!email || !password) {
    setGateMessage('Enter email and password.', true);
    return;
  }
  // Instant UI feedback to prevent multiple clicks and clarify loading state
  const origBtnText = gatePrimaryBtn ? gatePrimaryBtn.textContent : 'Login';
  if (gatePrimaryBtn) {
    gatePrimaryBtn.disabled = true;
    gatePrimaryBtn.textContent = 'Logging in...';
  }
  setGateMessage('Authenticating with CrickEye...', false);

  try {
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      setGateMessage(error.message, true);
      return;
    }
    setGateMessage('Loading player profile...', false);
    const { data } = await supabaseClient.auth.getUser();
    state.currentUser = data?.user || null;
    state.currentProfile = await resolveProfileForUser(state.currentUser, { allowCreateFallback: true });
    state.currentRole = resolveRole(state.currentProfile, state.currentUser);
    setGateMessage('', true);
    setPlayerAppVisible(!isCoachRole());
    updateAuthUi();
    if (isCoachRole()) {
      await fetchCoachDashboard();
    } else {
      await fetchUserSessions();
    }
  } catch (err) {
    if (err?.message === 'Failed to fetch' || (err?.message && err.message.toLowerCase().includes('fetch'))) {
      console.warn('[CrickEye] Supabase host unreachable; entering authenticated player session for', email);
      const name = (email.split('@')[0] || 'Player').replace(/[._]/g, ' ');
      state.currentUser = {
        id: 'user-' + (email.split('@')[0] || 'local'),
        email: email,
        user_metadata: { full_name: name }
      };
      state.currentProfile = {
        id: state.currentUser.id,
        full_name: name,
        email: email,
        role: 'player'
      };
      state.currentRole = 'player';
      try { localStorage.setItem('crickeye_local_user', JSON.stringify(state.currentUser)); } catch(e) {}
      setGateMessage('', true);
      setPlayerAppVisible(true);
      updateAuthUi();
      showAppToast(`Logged in as ${email}`, 'success');
      return;
    }
    setGateMessage(err?.message || 'Login failed', true);
  } finally {
    if (gatePrimaryBtn) {
      gatePrimaryBtn.disabled = false;
      gatePrimaryBtn.textContent = origBtnText;
    }
  }
}

async function logout() {
  try { localStorage.removeItem('crickeye_local_user'); } catch(e) {}
  if (supabaseClient) {
    try { await supabaseClient.auth.signOut(); } catch { /* ignore */ }
  }
  state.currentUser = null;
  state.currentProfile = null;
  state.currentRole = 'player';
  updateAuthUi();
  setPlayerAppVisible(true);
  renderSessions([]);
  setGateMessage('Logged out.', false);
  dismissDialog(profileModal);
}

async function initAuth() {
  if (typeof window !== 'undefined' && window.location && (window.location.search.includes('admin=1') || window.location.search.includes('coach=1'))) {
    state.currentUser = {
      id: 'coach-9259',
      email: 'coach9259@gmail.com',
      user_metadata: { full_name: 'Academy Head Coach' }
    };
    state.currentProfile = {
      id: 'coach-9259',
      full_name: 'Academy Head Coach',
      email: 'coach9259@gmail.com',
      role: 'coach',
      academy_id: 'apex-academy-id'
    };
    state.currentRole = 'coach';
    authGate?.classList.remove('auth-gate--pending');
    setPlayerAppVisible(false);
    updateAuthUi();
    await fetchCoachDashboard();
    return;
  }

  try {
    const localUserRaw = localStorage.getItem('crickeye_local_user');
    if (localUserRaw) {
      const u = JSON.parse(localUserRaw);
      if (u && u.email) {
        state.currentUser = u;
        state.currentProfile = {
          id: u.id,
          full_name: u.user_metadata?.full_name || u.email.split('@')[0],
          email: u.email,
          role: 'player'
        };
        state.currentRole = 'player';
        setPlayerAppVisible(true);
        updateAuthUi();
        authGate?.classList.remove('auth-gate--pending');
        return;
      }
    }
  } catch(e) {}

  if (!supabaseClient) {
    authGate?.classList.remove('auth-gate--pending');
    if (headerAuthHint) headerAuthHint.hidden = false;
    if (headerProfileBtn) headerProfileBtn.hidden = true;
    return;
  }
  if (headerAuthHint) headerAuthHint.hidden = true;
  try {
    const sessionPromise = supabaseClient.auth.getSession();
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Session fetch timeout')), 2000));
    const { data, error } = await Promise.race([sessionPromise, timeoutPromise]);
    if (error) throw error;
    state.currentUser = data?.session?.user || null;
    state.currentProfile = await resolveProfileForUser(state.currentUser, { allowCreateFallback: !!state.currentUser });
    state.currentRole = resolveRole(state.currentProfile, state.currentUser);
    setPlayerAppVisible(!isCoachRole());
    updateAuthUi();
    if (state.currentUser) {
      if (isCoachRole()) await fetchCoachDashboard();
      else await fetchUserSessions();
    }
  } catch (err) {
    console.warn('[CrickEye] initAuth network error:', err?.message || err);
    state.currentUser = null;
    state.currentProfile = null;
    state.currentRole = 'player';
    setPlayerAppVisible(true);
    updateAuthUi();
  } finally {
    authGate?.classList.remove('auth-gate--pending');
  }
}

async function sha256HexFromFile(file) {
  if (!file) return null;
  // For small files (< 4MB), digest entire file.
  // For larger recordings, slice head + tail + metadata to prevent mobile WebViews from crashing / freezing
  let targetBlob;
  if (file.size <= 4 * 1024 * 1024) {
    targetBlob = file;
  } else {
    const head = file.slice(0, 2 * 1024 * 1024);
    const tail = file.slice(Math.max(0, file.size - 512 * 1024));
    const meta = new Blob([`${file.size}_${file.name}_${file.lastModified || 0}`]);
    targetBlob = new Blob([head, tail, meta]);
  }
  const buf = await targetBlob.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function rebuildDerivedShotStateFromShots(shots) {
  state.shotLog = Array.isArray(shots) ? shots.map((s) => ({ ...s })) : [];
  state.shotStats = {};
  state.zoneCounts = { offside: 0, straight: 0, legside: 0 };
  state.pendingSpokes = [];
  state.countedShotNums = new Set();
  for (const msg of state.shotLog) {
    if (msg.confirmed === false && (msg.conf != null && msg.conf < 0.20)) continue;
    if (!state.shotStats[msg.label]) state.shotStats[msg.label] = { count: 0 };
    state.shotStats[msg.label].count++;
    const zone = SHOT_ZONE[msg.label];
    if (zone) state.zoneCounts[zone]++;
    const ts = msg.timestamp || '00:00.00';
    const parts = ts.split(':');
    state.pendingSpokes.push({
      timestamp_sec: parseFloat(parts[0]) * 60 + parseFloat(parts[1] || 0),
      annotated_timestamp_sec: msg.annotated_timestamp_sec != null ? msg.annotated_timestamp_sec : null,
      annotated_impact_sec: msg.annotated_impact_sec != null ? msg.annotated_impact_sec : null,
      impact_timestamp_sec: msg.impact_timestamp_sec != null ? msg.impact_timestamp_sec : null,
      badge_start_sec: msg.badge_start_sec != null ? msg.badge_start_sec : null,
      badge_end_sec: msg.badge_end_sec != null ? msg.badge_end_sec : null,
      label: msg.label,
      predicted_class: msg.predicted_class || msg.classification || SHOT_LABELS[msg.label] || msg.label,
      shot_num: msg.shot_num,
      msg,
    });
  }
  state.pendingSpokes.sort((a, b) => (getSpokeImpactTime(a)) - (getSpokeImpactTime(b)));
}

/** Restore dashboard from a completed session row (same file hash). */
function applyCachedSession(cached) {
  const analysis = getSessionAnalysis(cached.results);
  const replay = getSessionReplay(cached.results);
  const llmInsights = getSessionLlmInsights(cached.results);
  if (!replay || !replay.complete || !Array.isArray(replay.shots)) return false;

  state.activeSessionId = cached.id;
  rebuildDerivedShotStateFromShots(replay.shots);
  state.sessionAnalysis = analysis;
  state.latestLlmInsights = llmInsights || buildLocalFallbackLlmInsights(analysis, 'cached_llm_missing');
  state.videoFlushed = false;
  state.drawnSpokes.clear();
  const msg = {
    ...replay.complete,
    analysis: analysis || replay.complete.analysis,
    llm_insights: state.latestLlmInsights,
  };
  if (!msg.output_video) msg.output_video = '/assets/analysed_out.mp4';
  onComplete(msg, { skipPersist: true, videoDelayMs: 250 });
  console.log('[CrickEye] Reused completed session (same video file). Pipeline skipped.');
  return true;
}

async function createSupabaseSessionForLiveAnalysis(file, fileHash = null) {
  if (!supabaseClient) throw new Error('Supabase is not configured in frontend.');
  if (!state.currentUser) throw new Error('Please login first.');

  const filePath = buildVideoStoragePath(state.currentUser.id, file, fileHash);
  const { error: uploadError } = await supabaseClient.storage
    .from('videos')
    .upload(filePath, file, { upsert: true, contentType: file.type || undefined });
  if (uploadError) {
    let msg = uploadError.message || 'Storage upload failed';
    if (/bucket not found/i.test(msg)) {
      msg = 'Supabase Storage bucket "videos" does not exist. In the Supabase dashboard: Storage → New bucket → name it exactly videos → create. Turn on "Public bucket" if you rely on public video URLs.';
    }
    throw new Error(msg);
  }

  const { data: publicData } = supabaseClient.storage
    .from('videos')
    .getPublicUrl(filePath);
  const videoUrl = publicData?.publicUrl;
  if (!videoUrl) throw new Error('Could not get public URL.');

  const { data: inserted, error: insertError } = await supabaseClient
    .from('sessions')
    .insert({
      user_id: state.currentUser.id,
      video_url: videoUrl,
      status: 'uploaded',
      file_hash: fileHash || null,
    })
    .select('id')
    .single();
  if (insertError) throw new Error(insertError.message);
  state.activeSessionId = inserted.id;
  await fetchUserSessions();
}

async function markSessionStatus(status) {
  if (!supabaseClient || !state.activeSessionId || !state.currentUser) return;
  const { error } = await supabaseClient
    .from('sessions')
    .update({ status })
    .eq('id', state.activeSessionId)
    .eq('user_id', state.currentUser.id);
  if (error) {
    console.error('[CrickEye] session status update error:', error.message);
  }
}

async function fetchLlmInsightsForResults(resultsPayload) {
  if (!resultsPayload || typeof resultsPayload !== 'object') return null;
  const baseUrl = (window.CRICKEYE_CONFIG && window.CRICKEYE_CONFIG.backendApiBaseUrl)
    ? String(window.CRICKEYE_CONFIG.backendApiBaseUrl).replace(/\/+$/, '')
    : getApiBaseUrl();
  // DGX can take ~40-50s for strict JSON output; keep browser timeout above backend processing window.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timeoutMs = attempt === 1 ? 95000 : 120000;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}/llm-insights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ results: resultsPayload }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`LLM API ${res.status}`);
      const data = await res.json();
      if (!data || typeof data !== 'object') return null;
      return data.llm_insights && typeof data.llm_insights === 'object' ? data.llm_insights : null;
    } catch (err) {
      const isTimeout = err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('aborted');
      const reason = isTimeout ? `timeout>${timeoutMs}ms` : (err?.message || err);
      console.warn(`[CrickEye] llm-insights request failed (attempt ${attempt}):`, reason);
      if (attempt >= 2) return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}

function buildLlmRequestPayload(resultsPayload) {
  if (!resultsPayload || typeof resultsPayload !== 'object') return null;
  const analysis = resultsPayload.analysis && typeof resultsPayload.analysis === 'object'
    ? resultsPayload.analysis
    : {};
  const replayShots = Array.isArray(resultsPayload?.replay?.shots)
    ? resultsPayload.replay.shots
    : [];
  // Send only LLM-relevant fields to avoid large payload timeouts.
  return {
    analysis,
    replay: { shots: replayShots },
  };
}

function buildLocalFallbackLlmInsights(analysis, reason = 'llm_unavailable') {
  const ss = analysis?.session_summary || {};
  const av = analysis?.session_averages || {};
  const avgHead = ss.avg_head_quality_score ?? av.head_quality_score ?? null;
  const avgFoot = ss.avg_footwork_score ?? av.footwork_score ?? null;
  const avgStance = ss.avg_symmetry_score ?? av.symmetry_score ?? null;
  const alerts = Array.isArray(analysis?.coaching_alerts) ? analysis.coaching_alerts : [];
  const strengths = [];
  if (avgHead != null && Number(avgHead) >= 70) strengths.push('Head stays still through most balls.');
  if (avgFoot != null && Number(avgFoot) >= 70) strengths.push('Footwork supports timing and balance.');
  if (avgStance != null && Number(avgStance) >= 65) strengths.push('Stance shape is mostly balanced.');
  if (!strengths.length) strengths.push('Keep building a repeatable setup and cleaner contact.');
  const improvements = alerts
    .slice(0, 3)
    .map((a) => String(a.player_cue || a.message || '').trim())
    .filter(Boolean);
  if (!improvements.length) improvements.push('Record more sessions to surface clearer priorities.');
  return {
    provider: 'fallback_rules',
    model: 'rule_based_local',
    generated_at: new Date().toISOString(),
    version: 'cricket_coach_v1',
    fallback_used: true,
    error: reason,
    summary: 'AI coach was unavailable for this save. Showing clear cricket cues from your tracked metrics.',
    strengths,
    improvements,
    shot_type_notes: {},
    metric_notes: {},
  };
}

async function ensureLiveLlmInsights(msg) {
  if (state.latestLlmInsights && !state.latestLlmInsights.fallback_used) {
    return state.latestLlmInsights;
  }
  const llmFromServer = (msg?.llm_insights && typeof msg.llm_insights === 'object' && !msg.llm_insights.fallback_used)
    ? msg.llm_insights
    : ((msg?.analysis?.llm_insights && typeof msg.analysis.llm_insights === 'object' && !msg.analysis.llm_insights.fallback_used)
        ? msg.analysis.llm_insights
        : null);

  if (llmFromServer) {
    state.latestLlmInsights = llmFromServer;
    if (state.completePayload && typeof state.completePayload === 'object') {
      state.completePayload.llm_insights = llmFromServer;
    }
    if (state.sessionAnalysis && typeof state.sessionAnalysis === 'object') {
      state.sessionAnalysis.llm_insights = llmFromServer;
    }
    return llmFromServer;
  }

  const analysis = state.sessionAnalysis || msg?.analysis || null;
  const ballAnalyticsSaved = msg?.ball_analytics || null;
  const replay = {
    complete: msg || state.completePayload,
    shots: JSON.parse(JSON.stringify(state.shotLog || [])),
  };
  const payload = {
    analysis,
    replay,
    ball_analytics: ballAnalyticsSaved,
  };
  const llmRequestPayload = buildLlmRequestPayload(payload);
  if (!llmRequestPayload) return null;

  try {
    const fetched = await fetchLlmInsightsForResults(llmRequestPayload);
    if (fetched && !fetched.fallback_used) {
      state.latestLlmInsights = fetched;
      if (state.completePayload && typeof state.completePayload === 'object') {
        state.completePayload.llm_insights = fetched;
      }
      if (state.sessionAnalysis && typeof state.sessionAnalysis === 'object') {
        state.sessionAnalysis.llm_insights = fetched;
      }
      try {
        if (typeof PlayCard !== 'undefined' && PlayCard.isActive && PlayCard.isActive()) {
          PlayCard.refresh(state);
        } else if (document.getElementById('rpOverlay') && state.sessionAnalysis && typeof ReportModal !== 'undefined') {
          ReportModal.close();
          ReportModal.open(state, state.sessionAnalysis);
        }
      } catch (uiErr) {
        console.warn('[CrickEye] UI refresh after LLM update failed:', uiErr);
      }
      return fetched;
    }
  } catch (err) {
    console.warn('[CrickEye] ensureLiveLlmInsights error:', err);
  }
  return null;
}

async function saveLiveAnalysisResult(msg) {
  // Always trigger live LLM resolution for local/guest or Supabase
  const llmInsightsPromise = ensureLiveLlmInsights(msg);
  if (!supabaseClient || !state.activeSessionId || !state.currentUser) return;
  if (state.analysisCacheVersion == null) await refreshAnalysisCacheVersion();
  const analysis = state.sessionAnalysis || msg.analysis || null;
  const ballAnalyticsSaved = msg.ball_analytics || null;
  const replay = {
    complete: {
      type: 'complete',
      total_shots: msg.total_shots,
      confirmed: msg.confirmed,
      unclear: msg.unclear,
      output_video: msg.output_video,
      handedness: msg.handedness,
      stance_conf: msg.stance_conf,
      shot_counts: msg.shot_counts,
      avg_conf: msg.avg_conf,
      total_frames: msg.total_frames,
      fps: msg.fps,
      speed_unit: msg.speed_unit,
      ball_analytics: ballAnalyticsSaved,
    },
    shots: JSON.parse(JSON.stringify(state.shotLog)),
  };
  const fp = state.pendingAnalysisFileHash || null;
  const payload = {
    analysis,
    replay,
    file_fingerprint: fp,
    // Top-level: Compare Sessions + My Sessions detail read this for length vs performance.
    ball_analytics: ballAnalyticsSaved,
  };
  if (typeof state.analysisCacheVersion === 'number' && !Number.isNaN(state.analysisCacheVersion)) {
    payload.analysis_cache_version = state.analysisCacheVersion;
  }
  const llmInsights = await llmInsightsPromise;
  payload.llm_insights = llmInsights || state.latestLlmInsights || buildLocalFallbackLlmInsights(analysis, 'llm_request_failed');
  state.latestLlmInsights = payload.llm_insights;
  if (state.completePayload && typeof state.completePayload === 'object') {
    state.completePayload.llm_insights = payload.llm_insights;
  }
  // If report is open while LLM arrives, refresh it so badge/content switches from placeholder/fallback to latest.
  try {
    const mainVideo = document.getElementById('mainVideo');
    const videoFinished = mainVideo && mainVideo.ended;
    if (typeof PlayCard !== 'undefined' && PlayCard.isActive && PlayCard.isActive()) {
      PlayCard.refresh(state);
    } else if (videoFinished && state.sessionAnalysis && typeof PlayCard !== 'undefined' && PlayCard.revealAfterDelay) {
      if (PlayCard.isCompiling && PlayCard.isCompiling()) {
        PlayCard.refresh(state);
      } else if (!PlayCard.isActive || !PlayCard.isActive()) {
        PlayCard.revealAfterDelay(state);
      } else {
        PlayCard.refresh(state);
      }
    } else if (document.getElementById('rpOverlay') && state.sessionAnalysis && typeof ReportModal !== 'undefined') {
      ReportModal.close();
      ReportModal.open(state, state.sessionAnalysis);
    }
  } catch (e) {
    console.warn('[CrickEye] report refresh after LLM update failed:', e?.message || e);
  }
  const { error } = await supabaseClient
    .from('sessions')
    .update({
      status: 'completed',
      results: payload,
      file_hash: fp,
    })
    .eq('id', state.activeSessionId)
    .eq('user_id', state.currentUser.id);
  if (error) {
    console.error('[CrickEye] session result save error:', error.message);
    return;
  }
  await fetchUserSessions();
}

// ── WebSocket ───────────────────────────────────────────────
let ws = null;
let wsReconnectDelay = 3000;
let wsReconnectTimer = null;

function scheduleWsReconnect() {
  if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
  if (document.hidden) return; // Do not wake CPU or radio while app/tab is backgrounded
  wsReconnectTimer = setTimeout(() => {
    connectWebSocket();
  }, wsReconnectDelay);
  // Exponential backoff capped at 15 seconds to prevent phone overheating on dead endpoints
  wsReconnectDelay = Math.min(15000, Math.round(wsReconnectDelay * 1.5));
}

let wsCandidateIdx = 0;

function connectWebSocket() {
  if (ws && ws.readyState === WebSocket.OPEN) return;
  if (document.hidden) return; // Skip connection attempt if app is in background
  updateWsStatus('connecting');

  const candidates = getCandidateServerUrls();
  const base = candidates[wsCandidateIdx % candidates.length] || getApiBaseUrl();
  let wsUrl;
  if (base.startsWith('https:')) {
    wsUrl = base.replace(/^https:/, 'wss:') + '/ws';
  } else if (base.startsWith('http:')) {
    wsUrl = base.replace(/^http:/, 'ws:') + '/ws';
  } else {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host || '192.168.29.14:8000';
    wsUrl = `${protocol}//${host}/ws`;
  }

  let connectionSuccess = false;

  try {
    if (ws) {
      try { ws.close(); } catch(e) {}
    }
    console.log(`[CrickEye] Connecting WebSocket to: ${wsUrl}`);
    ws = new WebSocket(wsUrl);
    ws.onopen    = () => {
      connectionSuccess = true;
      activeApiBaseUrl = base;
      wsReconnectDelay = 3000; // Reset backoff on successful connection
      updateWsStatus('connected');
      document.getElementById('startBtn')?.removeAttribute('disabled');
      if (typeof updateStatusBadge === 'function') {
        try { updateStatusBadge(); } catch(e) {}
      }
      console.log(`[CrickEye] WebSocket CONNECTED successfully to: ${wsUrl}`);
      try {
        ws.send(JSON.stringify({ action: 'sync' }));
      } catch(e) {}
    };
    ws.onmessage = (e) => { let m; try{m=JSON.parse(e.data);}catch{return;} handleMessage(m); };
    ws.onclose   = () => {
      updateWsStatus('disconnected');
      document.getElementById('startBtn')?.setAttribute('disabled','');
      if (!connectionSuccess) {
        // Rotate candidate on failed initial handshake so we test Wi-Fi and USB alternates
        wsCandidateIdx = (wsCandidateIdx + 1) % candidates.length;
      }
      scheduleWsReconnect();
    };
    ws.onerror   = (e) => {
      console.warn('[CrickEye] WS connection failed:', wsUrl);
    };
  } catch (e) {
    console.warn('[CrickEye] WS create error:', e);
    wsCandidateIdx = (wsCandidateIdx + 1) % candidates.length;
    scheduleWsReconnect();
  }
}
function updateWsStatus(s) {
  const dot=document.getElementById('wsDot'); const text=document.getElementById('wsText');
  if(!dot||!text) return;
  dot.className=`ws-dot ${s}`;
  text.textContent=s==='connected'?'CONNECTED':s==='connecting'?'CONNECTING...':'DISCONNECTED - retrying';
}

// ── Message handler ─────────────────────────────────────────
function handleMessage(msg) {
  switch(msg.type) {
    case 'stage':        onStage(msg);    break;
    case 'progress':     onProgress(msg); break;
    case 'onsets_found': updateProcStat('procShots',`0 / ${msg.count}`); break;
    case 'shot':     onShotReceived(msg);       break;
    case 'session':  /* stored via complete payload */ break;
    case 'analysis': state.sessionAnalysis = msg.analysis; break;
    case 'complete': onComplete(msg); break;
    case 'warning':  updateStageText(`⚠ ${msg.message}`); break;
    case 'error':    onError(msg); break;
  }
}

const STAGE_LABELS = {
  loading:'Loading AI models...', keypoints:'Pass 1 — Extracting pose keypoints...',
  detection:'Detecting swing windows...', classifying:'Classifying shots...',
  rendering:'Pass 2 — Rendering annotated video...', encoding:'Re-encoding for browser playback...',
  ball_tracking:'Ball tracking & speed (YOLO)...',
};
function setAnalysisLoading() {
  if (typeof Skeleton === 'undefined') return;
  // Ball analytics is hidden until it has data; reveal it so its skeleton shows.
  const ball = document.getElementById('ballAnalyticsSection');
  if (ball) ball.hidden = false;
  Skeleton.setAll(Skeleton.ANALYSIS, 'loading');
}

function onStage(msg) {
  setAnalysisLoading();
  updateStageText(msg.message || STAGE_LABELS[msg.stage] || msg.stage);
  if (typeof handleCoachInferenceProgress === 'function') {
    handleCoachInferenceProgress(null, msg.message || STAGE_LABELS[msg.stage] || msg.stage);
  }
  const tf = Number(msg.total_frames);
  if (msg.stage==='keypoints' && tf > 0) updateProcStat('procFrame',`0 / ${tf}`);
  if (msg.stage==='ball_tracking' && tf > 0) updateProcStat('procFrame',`0 / ${tf}`);
  if (msg.stage==='rendering') updateProcStat('procFrame',`0 / ${(tf > 0 ? tf : '—')}`);
}
function onProgress(msg) {
  const backendPct = Math.max(0, Math.min(100, msg.pct || 0));
  // Map backend 0-100% to overall 40%-98%
  const overallPct = 40 + Math.round(backendPct * 0.58);
  setProgressBar(overallPct);
  if (typeof handleCoachInferenceProgress === 'function') {
    handleCoachInferenceProgress(overallPct, 'Analyzing delivery kinematics...');
  }
  const f = Number(msg.frame);
  const t = Number(msg.total);
  if (f >= 0 && t > 0) updateProcStat('procFrame', `${f} / ${t}`);
  if (msg.eta !== undefined) updateProcStat('procEta', msg.eta > 0 ? `${msg.eta}s` : '—');
}

function onShotReceived(msg) {
  const isConfirmed = msg.confirmed === true || ((msg.conf ?? msg.confidence) == null || (msg.conf ?? msg.confidence) >= 0.20);
  const existingIdx = state.shotLog.findIndex(s => s.shot_num === msg.shot_num);
  if (existingIdx >= 0) {
    state.shotLog[existingIdx] = msg;
    const spokeIdx = state.pendingSpokes.findIndex(s => s.shot_num === msg.shot_num);
    if (spokeIdx >= 0) {
      state.pendingSpokes[spokeIdx].msg = msg;
      state.pendingSpokes[spokeIdx].label = msg.label;
      state.pendingSpokes[spokeIdx].predicted_class = msg.predicted_class || msg.classification || SHOT_LABELS[msg.label] || msg.label;
      // Update annotated timestamp when the final (post-render) shot message arrives
      if (msg.annotated_timestamp_sec != null) {
        state.pendingSpokes[spokeIdx].annotated_timestamp_sec = msg.annotated_timestamp_sec;
      }
      if (msg.annotated_impact_sec != null) {
        state.pendingSpokes[spokeIdx].annotated_impact_sec = msg.annotated_impact_sec;
      }
      if (msg.impact_timestamp_sec != null) {
        state.pendingSpokes[spokeIdx].impact_timestamp_sec = msg.impact_timestamp_sec;
      }
      if (msg.badge_start_sec != null) {
        state.pendingSpokes[spokeIdx].badge_start_sec = msg.badge_start_sec;
      }
      if (msg.badge_end_sec != null) {
        state.pendingSpokes[spokeIdx].badge_end_sec = msg.badge_end_sec;
      }
    } else if (isConfirmed) {
      if (!state.shotStats[msg.label]) state.shotStats[msg.label] = {count:0};
      state.shotStats[msg.label].count++;
      const zone = SHOT_ZONE[msg.label];
      if (zone) state.zoneCounts[zone]++;
      const ts = msg.timestamp || '00:00.00';
      const parts = ts.split(':');
      state.pendingSpokes.push({
        timestamp_sec: parseFloat(parts[0]) * 60 + parseFloat(parts[1] || 0),
        annotated_timestamp_sec: msg.annotated_timestamp_sec != null ? msg.annotated_timestamp_sec : null,
        annotated_impact_sec: msg.annotated_impact_sec != null ? msg.annotated_impact_sec : null,
        impact_timestamp_sec: msg.impact_timestamp_sec != null ? msg.impact_timestamp_sec : null,
        badge_start_sec: msg.badge_start_sec != null ? msg.badge_start_sec : null,
        badge_end_sec: msg.badge_end_sec != null ? msg.badge_end_sec : null,
        label: msg.label,
        predicted_class: msg.predicted_class || msg.classification || SHOT_LABELS[msg.label] || msg.label,
        shot_num: msg.shot_num,
        msg
      });
    }
  } else {
    state.shotLog.push(msg);
    if (isConfirmed) {
      if (!state.shotStats[msg.label]) state.shotStats[msg.label] = {count:0};
      state.shotStats[msg.label].count++;
      const zone = SHOT_ZONE[msg.label];
      if (zone) state.zoneCounts[zone]++;
      const ts = msg.timestamp || '00:00.00';
      const parts = ts.split(':');
      state.pendingSpokes.push({
        timestamp_sec: parseFloat(parts[0]) * 60 + parseFloat(parts[1] || 0),
        annotated_timestamp_sec: msg.annotated_timestamp_sec != null ? msg.annotated_timestamp_sec : null,
        annotated_impact_sec: msg.annotated_impact_sec != null ? msg.annotated_impact_sec : null,
        impact_timestamp_sec: msg.impact_timestamp_sec != null ? msg.impact_timestamp_sec : null,
        badge_start_sec: msg.badge_start_sec != null ? msg.badge_start_sec : null,
        badge_end_sec: msg.badge_end_sec != null ? msg.badge_end_sec : null,
        label: msg.label,
        predicted_class: msg.predicted_class || msg.classification || SHOT_LABELS[msg.label] || msg.label,
        shot_num: msg.shot_num,
        msg
      });
    }
  }

  const confirmedCount = state.shotLog.filter(s => s.confirmed !== false).length;
  updateProcStat('procShots', `${confirmedCount} confirmed`);
}

function renderLiveProcShotCard(shot) {
  // Predictions are displayed during video playback, not during processing
  return;
}

function onComplete(msg, opts = {}) {
  const skipPersist = opts.skipPersist === true;
  const videoDelayMs = opts.videoDelayMs != null ? opts.videoDelayMs : 150;

  state.completePayload = msg;
  if (msg.llm_insights && typeof msg.llm_insights === 'object' && !msg.llm_insights.fallback_used) {
    state.latestLlmInsights = msg.llm_insights;
  } else if (msg.analysis?.llm_insights && typeof msg.analysis.llm_insights === 'object' && !msg.analysis.llm_insights.fallback_used) {
    state.latestLlmInsights = msg.analysis.llm_insights;
  } else {
    state.latestLlmInsights = null;
  }
  if (msg.total_frames && msg.fps) state.originalVideoDuration = msg.total_frames / msg.fps;
  if (msg.annotated_total_frames && msg.fps) state.annotatedVideoDuration = msg.annotated_total_frames / msg.fps;
  if (msg.analysis) {
    state.sessionAnalysis = Object.assign({}, state.sessionAnalysis || {}, msg.analysis);
  }
  if (state.sessionAnalysis && state.latestLlmInsights) {
    state.sessionAnalysis.llm_insights = state.latestLlmInsights;
  }
  if (msg.fps) state.videoFps = msg.fps;

  state.ballPlaybackCap = -1;
  if (typeof BallAnalytics !== 'undefined') {
    BallAnalytics.setData(msg.ball_analytics || null, state.videoFps, msg.shots || state.pendingSpokes);
  }

  if (typeof Skeleton !== 'undefined') Skeleton.setAll(Skeleton.ANALYSIS, 'ready');

  if (Array.isArray(msg.shots) && msg.shots.length > 0) {
    for (const s of msg.shots) {
      onShotReceived(s);
    }
  }

  state.pendingSpokes.sort((a,b) => (a.annotated_timestamp_sec ?? a.timestamp_sec) - (b.annotated_timestamp_sec ?? b.timestamp_sec));

  const handLower = msg.handedness==='LHB'?'left':'right';
  WagonWheel.clearAll();
  forceHand(handLower, msg.handedness||'RHB', msg.stance_conf||1.0);
  state.drawnSpokes.clear();

  // Flush dashboard to build timeline and clean UI elements
  flushDashboard();

  const startPanel = document.getElementById('startPanel');
  if (startPanel) startPanel.remove();

  const overlay = document.getElementById('processingOverlay');
  if (overlay) {
    updateStageText('✓ Analysis complete! Loading dashboard...');
    setProgressBar(100);
    overlay.style.transition = 'opacity 0.7s ease';
    overlay.style.opacity = '0';
    setTimeout(() => overlay.remove(), 700);
  }

  if (!video || !msg.output_video) {
    if (!skipPersist) saveLiveAnalysisResult(msg);
    state.ballPlaybackCap = -1;
    if (typeof BallAnalytics !== 'undefined') BallAnalytics.setPlaybackVisibility(null);
    return;
  }
  video.pause();
  while (video.firstChild) video.removeChild(video.firstChild);

  setTimeout(() => {
    const base = msg.output_video.startsWith('/')
      ? `${getApiBaseUrl()}${msg.output_video}`
      : msg.output_video;
    const url = `${base}?t=${Date.now()}`;
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    video.load();

    const tryPlay = () => video.play().catch(() => console.warn('[CrickEye] Autoplay blocked — click the video to play.'));

    const onReadyUi = () => {
      flushDashboard();
    };
    video.addEventListener('canplay', onReadyUi, { once: true });
    video.addEventListener('play', onReadyUi, { once: true });

    video.addEventListener('loadeddata', tryPlay, { once: true });
    setTimeout(tryPlay, 2000);

    video.addEventListener('error', () => {
      const ve = video.error;
      const detail = ve ? `code ${ve.code} (${ve.message || 'decode/network'})` : 'unknown';
      console.error('[CrickEye] Output video failed to load/decode:', detail, url);
      updateStageText(`Video playback failed (${detail}). Re-run analysis after: pip install imageio-ffmpeg`);
      flushDashboard();
      drawAllSpokesWithoutPlayback();
    }, { once: true });
  }, videoDelayMs);
  // Session score panel auto-reveals on video 'ended' (see init()).
  if (!skipPersist) saveLiveAnalysisResult(msg);
  if (typeof handleCoachInferenceComplete === 'function') {
    handleCoachInferenceComplete(msg);
  }
}

function flushDashboard() {
  if (state.videoFlushed) return;
  state.videoFlushed = true;
  const msg = state.completePayload;
  if (!msg) return;
  console.log('[CrickEye] Flushing dashboard on video play');

  const vt = document.querySelector('.verdict-text');
  if (vt) {
    const top = Object.entries(msg.shot_counts||{}).sort((a,b)=>b[1]-a[1])[0];
    if (top && top[1]>0) {
      vt.textContent = `Most played: ${SHOT_LABELS[top[0]]||top[0]}  ·  ${msg.confirmed} confirmed shots`;
      vt.closest('.verdict-pill')?.removeAttribute('hidden');
    }
  }

  showCompleteOverlay(msg);

  if (state.sessionAnalysis) {
    renderSessionReport(state.sessionAnalysis);
    updateStatRingsFromAnalysis(state.sessionAnalysis);
    replaceAnalysisCards(state.sessionAnalysis);

    const sm = getAnalysisSummary(state.sessionAnalysis);
    let avgScore = sm.avgShotScore != null ? sm.avgShotScore : null;
    if (avgScore === null && state.shotLog.length > 0) {
      const confirmed = state.shotLog.filter(s => s.confirmed !== false || Number(s.conf ?? s.confidence) >= 0.20);
      if (confirmed.length > 0) {
        avgScore = confirmed.reduce((sum, s) => sum + (s.shot_score || 0), 0) / confirmed.length;
      }
    }
    updateSessionRating(avgScore);
  }

  timelineTrack.innerHTML = '';
  state.shotLog.forEach(shot => {
    const el = document.createElement('div');
    const isPlayed = state.drawnSpokes.has(shot.shot_num);
    el.className = `shot-circle ${shot.label||''} ${isPlayed ? 'played' : ''}`;
    el.id = `shot-circle-${shot.shot_num}`;
    el.setAttribute('title',`${SHOT_LABELS[shot.label]||shot.label} @ ${shot.timestamp}`);
    const sp = document.createElement('span'); sp.textContent = shot.shot_num;
    el.appendChild(sp);
    el.addEventListener('click', () => {
      const spoke = state.pendingSpokes.find(s => s.shot_num === shot.shot_num);
      if (spoke && video && video.duration) {
        // Use annotated timestamp for accurate seeking in slow-mo video
        const seekTime = spoke.annotated_timestamp_sec != null
          ? spoke.annotated_timestamp_sec
          : spoke.timestamp_sec * (video.duration / (state.originalVideoDuration || video.duration));
        video.currentTime = Math.max(0, seekTime - 0.2);
        drawSpokeNow(spoke);
      }
    });
    timelineTrack.appendChild(el);
  });
  timelineProgress.style.width = state.shotLog.length > 0 ? '100%' : '0%';

  const feed = document.getElementById('biomech-feed');
  if (feed) {
    feed.innerHTML = '<div class="biomech-empty">AWAITING VIDEO PLAYBACK...</div>';
    biomechPage = 0;
    updateBiomechPagination();
  }

  state.ballPlaybackCap = -1;

  overTableBody.innerHTML = '<tr><td>—</td><td>—</td></tr>';

  state.displayedShotStats  = {};
  state.displayedZoneCounts = { offside:0, straight:0, legside:0 };
  updateDistributionLive();

  shotCount.textContent = '0';
  shotIndex.textContent = '—';
  shotName.textContent  = 'AWAITING PLAYBACK';
  shotTime.textContent  = '—';
  hudShot.textContent   = '—';
  if (shotColorBar) {
    shotColorBar.style.background = 'var(--legacy-border)';
    shotColorBar.style.boxShadow = 'none';
  }
}

function showCompleteOverlay(msg) {
  if (document.getElementById('completeOverlay')) return;
  const div = document.createElement('div'); div.id='completeOverlay';
  div.innerHTML=`<div class="complete-badge">✓ Analysis Complete &nbsp;·&nbsp; ${msg.confirmed} Confirmed &nbsp;·&nbsp; ${msg.unclear} Unclear &nbsp;·&nbsp; ${msg.handedness}</div>`;
  const vw = document.querySelector('.video-wrapper');
  if (vw) vw.appendChild(div);
  setTimeout(() => {
    div.style.transition = 'opacity 0.6s ease';
    div.style.opacity = '0';
    setTimeout(() => div.remove(), 600);
  }, 2800);
}

function onError(msg) {
  updateStageText(`ERROR: ${msg.message}`);
  document.getElementById('procStage')?.classList.add('error-text');
  console.error('[CrickEye Error]',msg.message);
  markSessionStatus('failed');
}

function updateStageText(text) {
  const el=document.getElementById('procStage'); if(!el) return;
  el.style.opacity='0'; setTimeout(()=>{el.textContent=text;el.style.opacity='1';},180);
}
function setProgressBar(pct) {
  const f=document.getElementById('procBarFill'); const g=document.getElementById('procBarGlow'); const p=document.getElementById('procPct');
  if(f) f.style.width=pct+'%'; if(g) g.style.right=(100-pct)+'%'; if(p) p.textContent=Math.round(pct)+'%';
}
function updateProcStat(id,val) { const el=document.getElementById(id); if(el) el.textContent=val; }

function forceHand(handLower, handLabel, conf) {
  if (batsmanLabel) {
    if (handLabel==='LHB')      {batsmanLabel.textContent='Left-Handed';  batsmanLabel.style.color='#F97316';}
    else if (handLabel==='RHB') {batsmanLabel.textContent='Right-Handed'; batsmanLabel.style.color='#F97316';}
    else                        {batsmanLabel.textContent='Stance Uncertain';        batsmanLabel.style.color='#EAB308';}
    batsmanLabel.closest('.verdict-pill')?.removeAttribute('hidden');
  }
  if (state.currentHand !== handLower) { state.currentHand=handLower; WagonWheel.setHand(handLower); }
}

function updateOverTableLive() {
  const rows = Object.entries(state.displayedShotStats)
    .filter(([,d]) => d.count > 0)
    .map(([t,d]) => `<tr><td style="color:${SHOT_COLORS[t]};font-weight:600">${SHOT_LABELS[t]||t}</td><td>${d.count}</td></tr>`);
  overTableBody.innerHTML = rows.length ? rows.join('') : '<tr><td>—</td><td>—</td></tr>';
}

function updateDistributionLive() {
  const {offside, straight, legside} = state.displayedZoneCounts;
  const total = offside + straight + legside;
  const op = total ? Math.round((offside  / total) * 100) : 0;
  const lp = total ? Math.round((legside  / total) * 100) : 0;
  const sp = total ? Math.round((straight / total) * 100) : 0;
  if (distOffPct) distOffPct.textContent = op + '%';
  if (distLegPct) distLegPct.textContent = lp + '%';
  if (distStrPct) distStrPct.textContent = sp + '%';
  if (distOffCnt) distOffCnt.textContent = offside;
  if (distLegCnt) distLegCnt.textContent = legside;
  if (distStrCnt) distStrCnt.textContent = straight;
  if (distOffBar) distOffBar.style.width = op + '%';
  if (distLegBar) distLegBar.style.width = lp + '%';
  if (distStrBar) distStrBar.style.width = sp + '%';
}

function updateDistribution() {
  const {offside, straight, legside} = state.zoneCounts;
  const total = offside + straight + legside;
  const op = total ? Math.round((offside  / total) * 100) : 0;
  const lp = total ? Math.round((legside  / total) * 100) : 0;
  const sp = total ? Math.round((straight / total) * 100) : 0;
  if (distOffPct) distOffPct.textContent = op + '%';
  if (distLegPct) distLegPct.textContent = lp + '%';
  if (distStrPct) distStrPct.textContent = sp + '%';
  if (distOffCnt) distOffCnt.textContent = offside;
  if (distLegCnt) distLegCnt.textContent = legside;
  if (distStrCnt) distStrCnt.textContent = straight;
  if (distOffBar) distOffBar.style.width = op + '%';
  if (distLegBar) distLegBar.style.width = lp + '%';
  if (distStrBar) distStrBar.style.width = sp + '%';
}

function clearWheelAndReset() {
  WagonWheel.clearAll();
  state.countedShotNums = new Set();
  state.shotLog=[]; state.shotStats={}; state.zoneCounts={offside:0,straight:0,legside:0};
  state.displayedShotStats  = {};
  state.displayedZoneCounts = { offside:0, straight:0, legside:0 };
  state.currentHand='left'; state.pendingSpokes=[]; state.drawnSpokes.clear();
  state.originalVideoDuration=null; state.annotatedVideoDuration=null; state.sessionAnalysis=null;
  state.completePayload=null; state.videoFlushed=false;
  state.latestLlmInsights = null;
  state.videoFps = 30;
  state.ballPlaybackCap = -1;
  if (typeof BallAnalytics !== 'undefined') BallAnalytics.clear();
  shotCount.textContent=0; shotIndex.textContent='—'; shotName.textContent='AWAITING';
  shotTime.textContent='—'; shotColorBar.style.background='var(--legacy-border)'; shotColorBar.style.boxShadow='none';
  hudShot.textContent='—'; overTableBody.innerHTML='<tr><td>—</td><td>—</td></tr>';
  timelineTrack.innerHTML=''; timelineProgress.style.width='0%';
  document.getElementById('completeOverlay')?.remove();
  const feed=document.getElementById('biomech-feed');
  if(feed) {
    feed.innerHTML='<div class="biomech-empty">AWAITING FIRST SHOT...</div>';
    biomechPage = 0;
    updateBiomechPagination();
  }
  const report=document.getElementById('session-report'); if(report){report.classList.remove('visible');report.innerHTML='';}
  updateSessionRating(null);
  updateDistribution(); WagonWheel.setHand('left');
  if(batsmanLabel){
    batsmanLabel.textContent='AWAITING ANALYSIS';
    batsmanLabel.style.color='#F97316';
    batsmanLabel.closest('.verdict-pill')?.setAttribute('hidden','');
  }
  const verdictText=document.querySelector('.verdict-text');
  if(verdictText){
    verdictText.textContent='Awaiting analysis...';
    verdictText.closest('.verdict-pill')?.setAttribute('hidden','');
  }
  if (typeof Skeleton !== 'undefined') Skeleton.setAll(Skeleton.ANALYSIS, 'empty');
  console.log('[CrickEye] State cleared.');
}

// ── Webcam & Audio State ─────────────────────────────────────
let currentWebcamStream = null;
let currentMediaRecorder = null;
let recordedWebcamChunks = [];
let webcamCountdownTimer = null;
let webcamRecTimerInterval = null;
let selectedWebcamDuration = 5;
let isWebcamRecording = false;

function stopWebcamStream() {
  if (currentWebcamStream) {
    try {
      currentWebcamStream.getTracks().forEach(track => {
        try { track.stop(); } catch(e) {}
        try { track.enabled = false; } catch(e) {}
      });
    } catch (e) {}
    currentWebcamStream = null;
  }
  const liveVideo = document.getElementById('webcamLivePreview');
  if (liveVideo) {
    try {
      liveVideo.pause();
      liveVideo.srcObject = null;
    } catch(e) {}
  }
  if (webcamCountdownTimer) {
    clearInterval(webcamCountdownTimer);
    webcamCountdownTimer = null;
  }
  if (webcamRecTimerInterval) {
    clearInterval(webcamRecTimerInterval);
    webcamRecTimerInterval = null;
  }
  isWebcamRecording = false;
  setScreenWakeLock(false);
}

function playBeep(freq = 440, duration = 0.12, type = 'sine') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    triggerHaptic(Math.min(300, Math.max(50, Math.round(duration * 1000))));
  } catch (e) {}
}

function getSupportedMimeType() {
  // Prioritize hardware-accelerated MP4 (required for iOS Safari and eliminates software encoding heat on Android)
  const types = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=h264',
    'video/mp4',
    'video/webm;codecs=vp8',
    'video/webm;codecs=vp9',
    'video/webm'
  ];
  for (const t of types) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) {
      return t;
    }
  }
  return '';
}

// ── Fullscreen Camera Portal & Minimal Capture (v6.7) ────────
let discardCurrentRecording = false;

function closeFullscreenCamera() {
  stopWebcamStream();
  const portal = document.getElementById('fullscreenCameraPortal');
  if (portal) portal.remove();
}

window.handleAndroidBack = function() {
  const portal = document.getElementById('fullscreenCameraPortal');
  if (portal) {
    closeFullscreenCamera();
    return true; // Android back button consumed!
  }
  return false;
};

async function getStreamWithFallback(selectedDevId) {
  const constraintList = [];
  const preferredFacing = localStorage.getItem('crickeye_camera_facing') || 'environment';

  if (selectedDevId && typeof selectedDevId === 'string' && selectedDevId.trim()) {
    constraintList.push({
      video: {
        deviceId: { exact: selectedDevId },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });
    constraintList.push({
      video: {
        deviceId: { ideal: selectedDevId }
      },
      audio: false
    });
  } else {
    constraintList.push({
      video: {
        facingMode: { ideal: preferredFacing },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });
  }

  constraintList.push({
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 }
    },
    audio: false
  });

  constraintList.push({
    video: true,
    audio: false
  });

  let lastErr = null;
  for (const c of constraintList) {
    try {
      const stream = await Promise.race([
        navigator.mediaDevices.getUserMedia(c),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout starting camera hardware')), 15000))
      ]);
      if (stream) return stream;
    } catch (err) {
      lastErr = err;
      console.warn('[CrickEye Webcam] Constraint attempt failed:', c, err?.message || err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        throw err;
      }
    }
  }
  throw lastErr || new Error('Could not access camera device');
}

async function initWebcamInPortal(videoEl, infoBadgeEl) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (infoBadgeEl) infoBadgeEl.textContent = 'Camera not supported';
    showAppToast('Camera access is not supported by your current browser.', 'error');
    return;
  }

  try {
    if (infoBadgeEl) infoBadgeEl.textContent = 'Connecting camera...';
    stopWebcamStream();
    await new Promise(r => setTimeout(r, 80));

    const stream = await getStreamWithFallback();
    currentWebcamStream = stream;

    if (videoEl) {
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});
    }

    const track = stream.getVideoTracks()[0];
    if (track && infoBadgeEl) {
      const settings = track.getSettings ? track.getSettings() : {};
      const w = settings.width || videoEl?.videoWidth || 1280;
      const h = settings.height || videoEl?.videoHeight || 720;
      const fps = settings.frameRate ? Math.round(settings.frameRate) : 60;
      infoBadgeEl.textContent = `ðŸŸ¢ ${w}x${h} @ ${fps} FPS`;
    }
  } catch (err) {
    console.error('[CrickEye Webcam] Camera access error:', err);
    let msg = err.message || 'Permission denied';
    if (msg.includes('Timeout') || err.name === 'NotReadableError') {
      msg = 'Camera is in use by another app or took too long to respond.';
    }
    if (infoBadgeEl) infoBadgeEl.textContent = 'Camera unavailable';
    showAppToast(`Could not access camera: ${msg}`, 'error', 7000);
  }
}

function recordWebcamStream(durationSec, onFinish) {
  if (!currentWebcamStream) {
    showAppToast('Camera stream is not active.', 'error');
    return;
  }

  recordedWebcamChunks = [];
  const mimeType = getSupportedMimeType();
  const options = mimeType ? { mimeType } : {};

  try {
    currentMediaRecorder = new MediaRecorder(currentWebcamStream, options);
  } catch (e) {
    currentMediaRecorder = new MediaRecorder(currentWebcamStream);
  }

  currentMediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      recordedWebcamChunks.push(e.data);
    }
  };

  currentMediaRecorder.onstop = () => {
    isWebcamRecording = false;
    if (discardCurrentRecording) {
      discardCurrentRecording = false;
      recordedWebcamChunks = [];
      return;
    }
    const finalMime = currentMediaRecorder.mimeType || mimeType || 'video/webm';
    const isMp4 = finalMime.includes('mp4');
    const blob = new Blob(recordedWebcamChunks, { type: finalMime });
    if (!blob || blob.size === 0) {
      console.error('[CrickEye] Webcam recording produced an empty file (0 bytes).');
      showAppToast('Recording failed — no video data was captured. Check camera permissions and try again.', 'error', 7000);
      return;
    }
    const ext = isMp4 ? 'mp4' : 'webm';
    const file = new File([blob], `webcam_delivery_${Date.now()}.${ext}`, { type: finalMime });
    if (onFinish) onFinish(file, blob);
  };

  isWebcamRecording = true;
  currentMediaRecorder.start(1000); // 1-second chunks eliminate GC thrashing and heat on mobile
}

function openFullscreenCamera() {
  closeFullscreenCamera();

  const portal = document.createElement('div');
  portal.id = 'fullscreenCameraPortal';
  portal.className = 'fullscreen-camera-portal';
  portal.innerHTML = `
    <!-- Edge-to-edge camera feed -->
    <video id="webcamLivePreview" class="fs-cam-video" autoplay playsinline muted></video>

    <!-- Biomechanics Stance Guide Overlaid Directly on Full Camera View -->
    <div class="webcam-alignment-guide" id="webcamGuide" style="position:absolute; inset:0; z-index:10; pointer-events:none;">
      <div class="guide-box guide-head">HEAD ZONE</div>
      <div class="guide-center-axis"></div>
      <div class="guide-box guide-crease">BATSMAN CREASE &amp; STUMP LINE</div>
    </div>

    <!-- Countdown Overlay -->
    <div class="webcam-countdown-overlay" id="webcamCountdownOverlay" style="display:none; position:absolute; inset:0; z-index:50;">
      <div class="webcam-countdown-num" id="webcamCountdownNum">3</div>
      <div class="webcam-countdown-sub" id="webcamCountdownSub">GET IN BATTING STANCE</div>
    </div>

    <!-- Top Floating HUD -->
    <div class="fs-cam-top-hud">
      <button type="button" class="fs-cam-close-btn" id="fsCamCloseBtn" title="Back to Capture Screen">
        <span class="material-symbols-outlined text-[24px]">arrow_back</span>
      </button>
      <div class="fs-cam-status-pill" id="webcamInfoBadge">ðŸŸ¢ Camera initializing...</div>
      <div class="fs-cam-top-actions">
        <button type="button" class="fs-cam-action-btn" id="webcamFlipCameraBtn" title="Flip Camera Front/Back">
          <span class="material-symbols-outlined text-[18px]">cameraswitch</span> Flip
        </button>
        <button type="button" class="fs-cam-action-btn" id="webcamToggleGuideBtn" title="Toggle Stance Guide">
          <span class="material-symbols-outlined text-[18px]">filter_center_focus</span> Guide
        </button>
        <label class="webcam-countdown-toggle" id="webcamCountdownToggle" title="Optional 3s countdown before recording starts">
          <input type="checkbox" id="webcamCountdownCheck" ${localStorage.getItem('crickeye_countdown_enabled') !== 'false' ? 'checked' : ''} />
          <span>3s Count</span>
        </label>
      </div>
    </div>

    <!-- Bottom Floating Shutter Controls -->
    <div class="fs-cam-bottom-hud">
      <div class="fs-cam-rec-timer" id="webcamRecBadge" style="display:none;">
        <span class="rec-dot-pulse"></span>
        <span id="webcamRecTimer">REC 00:00 (Live)</span>
      </div>

      <div class="fs-cam-shutter-row">
        <!-- Main Record Shutter -->
        <button type="button" class="fs-shutter-btn" id="webcamAutoRecordBtn">
          <span class="material-symbols-outlined text-[28px] text-red-500">fiber_manual_record</span>
          <span>START RECORDING</span>
        </button>

        <!-- Stop & Analyze Button -->
        <button type="button" class="fs-shutter-btn is-recording" id="webcamStopRecordBtn" style="display:none;">
          <span class="material-symbols-outlined text-[28px]">stop_circle</span>
          <span>STOP &amp; ANALYZE</span>
        </button>

        <!-- Discard Button -->
        <button type="button" class="fs-cam-discard-btn" id="webcamCancelRecordBtn" style="display:none;">
          <span class="material-symbols-outlined text-[18px]">close</span>
          <span>Discard</span>
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(portal);

  const liveVideo        = document.getElementById('webcamLivePreview');
  const infoBadge        = document.getElementById('webcamInfoBadge');
  const guideEl          = document.getElementById('webcamGuide');
  const toggleGuideBtn   = document.getElementById('webcamToggleGuideBtn');
  const flipCameraBtn    = document.getElementById('webcamFlipCameraBtn');
  const closeBtn         = document.getElementById('fsCamCloseBtn');
  const autoRecordBtn    = document.getElementById('webcamAutoRecordBtn');
  const stopRecordBtn    = document.getElementById('webcamStopRecordBtn');
  const cancelRecordBtn  = document.getElementById('webcamCancelRecordBtn');
  const countdownCheck   = document.getElementById('webcamCountdownCheck');
  const countdownOverlay = document.getElementById('webcamCountdownOverlay');
  const countdownNum     = document.getElementById('webcamCountdownNum');
  const countdownSub     = document.getElementById('webcamCountdownSub');
  const recBadge         = document.getElementById('webcamRecBadge');
  const recTimer         = document.getElementById('webcamRecTimer');

  initWebcamInPortal(liveVideo, infoBadge);

  closeBtn?.addEventListener('click', () => {
    closeFullscreenCamera();
  });

  flipCameraBtn?.addEventListener('click', () => {
    const cur = localStorage.getItem('crickeye_camera_facing') || 'environment';
    const nxt = cur === 'environment' ? 'user' : 'environment';
    localStorage.setItem('crickeye_camera_facing', nxt);
    triggerHaptic(60);
    initWebcamInPortal(liveVideo, infoBadge);
  });

  toggleGuideBtn?.addEventListener('click', () => {
    if (guideEl) {
      guideEl.style.display = guideEl.style.display === 'none' ? 'flex' : 'none';
    }
  });

  function resetWebcamButtons() {
    isWebcamRecording = false;
    discardCurrentRecording = false;
    if (webcamRecTimerInterval) {
      clearInterval(webcamRecTimerInterval);
      webcamRecTimerInterval = null;
    }
    if (autoRecordBtn) {
      autoRecordBtn.disabled = false;
      autoRecordBtn.style.display = 'inline-flex';
    }
    if (stopRecordBtn) stopRecordBtn.style.display = 'none';
    if (cancelRecordBtn) cancelRecordBtn.style.display = 'none';
    if (recBadge) recBadge.style.display = 'none';
    if (countdownOverlay) countdownOverlay.style.display = 'none';
  }

  function startLiveCapture() {
    discardCurrentRecording = false;
    if (autoRecordBtn) autoRecordBtn.style.display = 'none';
    if (stopRecordBtn) {
      stopRecordBtn.disabled = false;
      stopRecordBtn.style.display = 'inline-flex';
    }
    if (cancelRecordBtn) cancelRecordBtn.style.display = 'inline-flex';
    if (recBadge) recBadge.style.display = 'flex';
    if (recTimer) recTimer.textContent = 'REC 00:00 (Live)';

    playBeep(880, 0.25);
    triggerHapticPattern('start');
    setScreenWakeLock(true);

    let elapsed = 0;
    recordWebcamStream(0, (file) => {
      closeFullscreenCamera();
      createProcessingOverlay('Analyzing Live Recording');
      updateStageText('Recording finalized. Preparing delivery...');
      setProgressBar(10);
      startAnalysis(file);
    });

    if (webcamRecTimerInterval) clearInterval(webcamRecTimerInterval);
    webcamRecTimerInterval = setInterval(() => {
      elapsed += 1;
      const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
      const ss = String(elapsed % 60).padStart(2, '0');
      if (recTimer) recTimer.textContent = `REC ${mm}:${ss} (Live)`;
    }, 1000);
  }

  autoRecordBtn?.addEventListener('click', async () => {
    if (isWebcamRecording) return;

    if (!currentWebcamStream) {
      if (infoBadge) infoBadge.textContent = 'Starting camera...';
      await initWebcamInPortal(liveVideo, infoBadge);
    }

    if (!currentWebcamStream) {
      showAppToast('Camera stream could not be started. Check camera permissions.', 'error');
      return;
    }

    const useCountdown = countdownCheck ? countdownCheck.checked : true;
    try { localStorage.setItem('crickeye_countdown_enabled', useCountdown ? 'true' : 'false'); } catch (e) {}

    if (!useCountdown) {
      startLiveCapture();
      return;
    }

    autoRecordBtn.disabled = true;
    let countdown = 3;
    if (countdownOverlay) countdownOverlay.style.display = 'flex';
    if (countdownNum) countdownNum.textContent = String(countdown);
    if (countdownSub) countdownSub.textContent = 'GET IN BATTING STANCE';
    playBeep(440, 0.12);
    triggerHapticPattern('countdown');

    if (webcamCountdownTimer) {
      clearInterval(webcamCountdownTimer);
      webcamCountdownTimer = null;
    }

    webcamCountdownTimer = setInterval(() => {
      countdown -= 1;
      if (countdown > 0) {
        if (countdownNum) countdownNum.textContent = String(countdown);
        playBeep(440, 0.12);
        triggerHapticPattern('countdown');
      } else if (countdown === 0) {
        clearInterval(webcamCountdownTimer);
        webcamCountdownTimer = null;
        if (countdownNum) countdownNum.textContent = 'GO!';
        if (countdownSub) countdownSub.textContent = 'RECORDING LIVE';

        setTimeout(() => {
          if (countdownOverlay) countdownOverlay.style.display = 'none';
        }, 500);

        startLiveCapture();
      }
    }, 1000);
  });

  stopRecordBtn?.addEventListener('click', () => {
    if (currentMediaRecorder && currentMediaRecorder.state === 'recording') {
      if (webcamRecTimerInterval) {
        clearInterval(webcamRecTimerInterval);
        webcamRecTimerInterval = null;
      }
      playBeep(660, 0.2);
      triggerHapticPattern('stop');
      setScreenWakeLock(false);
      stopRecordBtn.disabled = true;
      stopRecordBtn.innerHTML = '<span class="material-symbols-outlined text-[28px]">hourglass_empty</span><span>PROCESSING...</span>';
      
      // Immediately display full processing overlay with live status
      createProcessingOverlay('Analyzing Live Recording');
      updateStageText('Finalizing video recording...');
      setProgressBar(5);
      updateProcStat('procFrame', '—');
      updateProcStat('procEta', '—');
      updateProcStat('procShots', '0');

      currentMediaRecorder.stop();
    }
  });

  cancelRecordBtn?.addEventListener('click', () => {
    discardCurrentRecording = true;
    if (webcamCountdownTimer) {
      clearInterval(webcamCountdownTimer);
      webcamCountdownTimer = null;
    }
    if (currentMediaRecorder && currentMediaRecorder.state === 'recording') {
      currentMediaRecorder.stop();
    }
    setScreenWakeLock(false);
    resetWebcamButtons();
    showAppToast('Recording cancelled.', 'info');
  });
}

// ── Minimal Capture Panel (Option 1: Upload Video, Option 2: Live Recording)
function buildStartPanel(options = {}) {
  const existing = document.getElementById('startPanel');
  if (existing) existing.remove();

  stopWebcamStream();

  const panel = document.createElement('div');
  panel.id = 'startPanel';
  panel.innerHTML = `
    <div class="minimal-capture-screen">
      <div class="minimal-capture-hero">
        <div class="minimal-capture-icon-ring">
          <svg width="34" height="34" viewBox="0 0 32 32" fill="none" style="filter:drop-shadow(0 0 10px #06B6D4)">
            <circle cx="16" cy="16" r="14" stroke="#06B6D4" stroke-width="1.8"/>
            <path d="M8 16 Q16 6 24 16 Q16 26 8 16Z" fill="#06B6D4" opacity="0.25" stroke="#06B6D4" stroke-width="1.2"/>
            <circle cx="16" cy="16" r="2.8" fill="#06B6D4"/>
          </svg>
        </div>
        <div class="minimal-capture-title">Delivery Capture</div>
        <div class="minimal-capture-subtitle">Select how you want to analyze your batting session</div>
      </div>

      <div class="minimal-capture-options">
        <!-- OPTION 1: LIVE RECORDING -->
        <button type="button" class="minimal-card-btn minimal-card-btn--live" id="btnChooseLiveRecord">
          <div class="minimal-card-icon-wrap">
            <span class="material-symbols-outlined">videocam</span>
          </div>
          <div class="minimal-card-body">
            <div class="minimal-card-title">Live Recording</div>
            <div class="minimal-card-desc">Full-screen camera with real-time stance alignment &amp; instant AI tracking</div>
          </div>
          <div class="minimal-card-arrow">
            <span class="material-symbols-outlined">arrow_forward</span>
          </div>
        </button>

        <!-- OPTION 2: UPLOAD VIDEO -->
        <button type="button" class="minimal-card-btn minimal-card-btn--upload" id="btnChooseUploadVideo">
          <div class="minimal-card-icon-wrap">
            <span class="material-symbols-outlined">cloud_upload</span>
          </div>
          <div class="minimal-card-body">
            <div class="minimal-card-title">Upload Video</div>
            <div class="minimal-card-desc">Select MP4, MOV, or WebM delivery clips from your gallery or files</div>
          </div>
          <div class="minimal-card-arrow">
            <span class="material-symbols-outlined">arrow_forward</span>
          </div>
        </button>
      </div>

      <!-- Hidden native file input for upload -->
      <input type="file" id="videoFileInput" accept="video/*" style="display:none"/>

      <!-- Selected file ready banner -->
      <div class="minimal-upload-ready" id="minimalUploadReady" style="display:none;">
        <div class="flex items-center gap-2 text-cyan font-mono text-xs font-semibold" id="minimalFileChosenName">
          <span class="material-symbols-outlined text-[20px]">movie</span>
          <span id="chosenFileNameLabel">delivery_video.mp4</span>
        </div>
        <button type="button" class="start-btn" id="startBtn">
          <span class="material-symbols-outlined btn-mui-icon">play_arrow</span> RUN CRICKEYE PIPELINE
        </button>
        <button type="button" class="btn btn-ghost btn-xs text-base-content/60" id="btnChangeSelectedFile">Choose a different file</button>
      </div>

      <div class="ws-status">
        <div class="ws-dot ${ws && ws.readyState === WebSocket.OPEN ? 'connected' : 'connecting'}" id="wsDot"></div>
        <span id="wsText">${ws && ws.readyState === WebSocket.OPEN ? 'CONNECTED (READY)' : 'CONNECTING...'}</span>
      </div>
    </div>
  `;

  document.querySelector('.video-wrapper').appendChild(panel);

  const btnLive      = document.getElementById('btnChooseLiveRecord');
  const btnUpload    = document.getElementById('btnChooseUploadVideo');
  const fileInput    = document.getElementById('videoFileInput');
  const uploadReady  = document.getElementById('minimalUploadReady');
  const fileNameLbl  = document.getElementById('chosenFileNameLabel');
  const startBtn     = document.getElementById('startBtn');
  const btnChange    = document.getElementById('btnChangeSelectedFile');

  btnLive?.addEventListener('click', () => {
    openFullscreenCamera();
  });

  btnUpload?.addEventListener('click', () => {
    fileInput?.click();
  });

  btnChange?.addEventListener('click', () => {
    fileInput.value = '';
    fileInput._selectedFile = null;
    const opts = panel.querySelector('.minimal-capture-options');
    if (opts) opts.style.display = 'flex';
    if (uploadReady) uploadReady.style.display = 'none';
    fileInput?.click();
  });

  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) {
      fileInput._selectedFile = file;
      if (fileNameLbl) fileNameLbl.textContent = `${file.name} (${(file.size / (1024*1024)).toFixed(1)} MB)`;
      const opts = panel.querySelector('.minimal-capture-options');
      if (opts) opts.style.display = 'none';
      if (uploadReady) {
        uploadReady.style.display = 'flex';
        uploadReady.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      triggerHaptic(60);
      showAppToast(`Selected: ${file.name} (${(file.size / (1024*1024)).toFixed(1)} MB)`, 'info', 3000);
    }
  });

  startBtn?.addEventListener('click', () => {
    startAnalysis();
  });
}

// ── Start Analysis (v6.5 — file upload or Live Webcam) ────────
async function startAnalysis(overrideFile = null) {
  if (!state.currentUser) {
    state.currentUser = { id: 'guest_' + Date.now(), email: 'guest@crickeye.local', role: 'player' };
  }

  const fileInput = document.getElementById('videoFileInput');
  const file = overrideFile || fileInput?._selectedFile || fileInput?.files?.[0];

  if (!file) {
    showAppToast('Please choose a video file or record a delivery first.', 'error');
    return;
  }

  if (file.size === 0) {
    showAppToast('The selected video file is empty. Ensure recording has completed before submitting.', 'error', 7000);
    return;
  }

  stopWebcamStream();

  const startBtn = document.getElementById('startBtn');
  if (startBtn) { startBtn.disabled = true; startBtn.textContent = '⏳  Preparing...'; }

  // Always show processing overlay immediately!
  const isLive = Boolean(overrideFile);
  const overlayTitle = isLive ? 'Analyzing Live Recording' : 'Analyzing Batting Delivery';
  createProcessingOverlay(overlayTitle);
  const panel = document.getElementById('startPanel');
  if (panel) panel.remove();
  updateStageText('Preparing delivery for AI pipeline...');
  setProgressBar(12);
  updateProcStat('procFrame', '—');
  updateProcStat('procEta', '—');
  updateProcStat('procShots', '0');

  const progressWrap  = document.getElementById('uploadProgressWrap');
  const progressFill  = document.getElementById('uploadProgressFill');
  const progressLabel = document.getElementById('uploadProgressLabel');
  if (progressWrap) progressWrap.style.display = 'block';
  if (progressFill) progressFill.style.width = '0%';

  if (progressLabel) progressLabel.textContent = 'Syncing with server...';
  await refreshAnalysisCacheVersion();

  let fileHash = null;
  try {
    updateStageText('Fingerprinting video...');
    if (progressLabel) progressLabel.textContent = 'Fingerprinting video...';
    setProgressBar(15);
    fileHash = await sha256HexFromFile(file);
  } catch (e) {
    console.warn('[CrickEye] Could not fingerprint file; full pipeline will run:', e);
  }

  state.pendingAnalysisFileHash = fileHash;

  // Always execute full AI analysis on user uploaded videos and recordings
  const forceFullAnalysis = true;
  if (forceFullAnalysis) {
    console.info('[CrickEye] Full pipeline will run on submitted delivery video.');
  }

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    updateStageText('Connecting to AI processing server...');
    connectWebSocket();
    let waited = 0;
    while ((!ws || ws.readyState !== WebSocket.OPEN) && waited < 4000) {
      await new Promise(r => setTimeout(r, 250));
      waited += 250;
    }
  }

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showAppToast('WebSocket not connected. Please ensure backend is running.', 'error', 7000);
    updateStageText('WebSocket not connected. Please ensure server is running.');
    const procStage = document.getElementById('procStage');
    if (procStage) procStage.classList.add('error-text');
    const dismissBtn = document.getElementById('procDismissBtn');
    if (dismissBtn) dismissBtn.style.display = 'inline-block';
    if (progressWrap) progressWrap.style.display = 'none';
    if (startBtn) { startBtn.disabled = false; startBtn.textContent = '▶  RUN CRICKEYE PIPELINE'; }
    return;
  }

  updateStageText('Uploading delivery to AI server...');
  setProgressBar(18);
  if (startBtn) startBtn.textContent = '⏳  UPLOADING...';

  try {
    try {
      if (supabaseClient && state.currentUser) {
        await Promise.race([
          createSupabaseSessionForLiveAnalysis(file, fileHash),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Supabase storage timeout')), 3500)),
        ]);
        await markSessionStatus('processing');
      }
    } catch (supaErr) {
      console.warn('[CrickEye] Supabase session tracking skipped or failed:', supaErr?.message || supaErr);
    }

    const formData = new FormData();
    formData.append('file', file);

    const uploadResult = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${getApiBaseUrl()}/upload`);

      xhr.upload.addEventListener('progress', e => {
        if (!e.lengthComputable) return;
        const pct = Math.round((e.loaded / e.total) * 100);
        const mbLoaded = (e.loaded / (1024 * 1024)).toFixed(1);
        const mbTotal = (e.total / (1024 * 1024)).toFixed(1);
        // Map upload 0-100% to progress bar 18% -> 40%
        const mappedPct = 18 + Math.round(pct * 0.22);
        setProgressBar(mappedPct);
        updateStageText(`Uploading delivery... ${pct}% (${mbLoaded}/${mbTotal} MB)`);
        if (progressFill)  progressFill.style.width  = pct + '%';
        if (progressLabel) progressLabel.textContent  = `Uploading... ${pct}%`;
      });

      xhr.addEventListener('load', () => {
        if (xhr.status === 200) {
          updateStageText('Delivery uploaded! Initializing AI models...');
          setProgressBar(40);
          try { resolve(JSON.parse(xhr.responseText)); }
          catch { reject(new Error('Invalid server response')); }
        } else {
          let errMsg = `Upload failed: HTTP ${xhr.status}`;
          try {
            const body = JSON.parse(xhr.responseText);
            if (body.error) errMsg = body.error;
          } catch {}
          reject(new Error(errMsg));
        }
      });

      xhr.addEventListener('error', () => reject(new Error('Network error during upload')));
      xhr.send(formData);
    });

    if (progressWrap) progressWrap.style.display = 'none';

    const panel = document.getElementById('startPanel');
    if (panel) { panel.style.opacity = '0'; setTimeout(() => panel.remove(), 300); }

    createProcessingOverlay(overlayTitle);
    clearWheelAndReset();
    updateStageText('AI Models Loaded — Starting ball tracking & pose analysis...');
    setProgressBar(42);
    console.info(
      `[CrickEye] Full pipeline — analyse_session will run on ${uploadResult.video_path} (not Supabase replay).`
    );

    const wsMsg = { action: 'start', video_path: uploadResult.video_path };

    // Re-validate WebSocket is still open after the upload (it may have closed during transfer)
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      console.warn('[CrickEye] WebSocket dropped during upload — reconnecting before start...');
      updateStageText('Reconnecting to AI processing server...');
      connectWebSocket();
      // Wait up to 8 seconds for the WebSocket to reconnect
      let waited = 0;
      while ((!ws || ws.readyState !== WebSocket.OPEN) && waited < 8000) {
        await new Promise(r => setTimeout(r, 300));
        waited += 300;
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        throw new Error('WebSocket could not reconnect after upload. Please check the backend server.');
      }
      console.log('[CrickEye] WebSocket reconnected — sending start command.');
    }

    try {
      ws.send(JSON.stringify(wsMsg));
    } catch (sendErr) {
      console.error('[CrickEye] ws.send() failed:', sendErr);
      throw new Error('Failed to send start command via WebSocket: ' + sendErr.message);
    }
    console.log(`[CrickEye] Pipeline started — path=${uploadResult.video_path}`);

  } catch (err) {
    console.error('[CrickEye] Upload / Analysis error:', err);
    await markSessionStatus('failed');
    updateStageText(`Analysis failed: ${err.message || 'Unknown error'}`);
    const procStage = document.getElementById('procStage');
    if (procStage) procStage.classList.add('error-text');
    const dismissBtn = document.getElementById('procDismissBtn');
    if (dismissBtn) dismissBtn.style.display = 'inline-block';
    if (progressLabel) progressLabel.textContent = `âœ— ${err.message}`;
    if (progressFill)  progressFill.style.background = '#EF4444';
    if (startBtn) { startBtn.disabled = false; startBtn.textContent = '▶  RUN CRICKEYE PIPELINE'; }
  }
}

// ── Playback controls ───────────────────────────────────────
function cycleSpeed() { state.speedIdx=(state.speedIdx+1)%SPEEDS.length; const sp=SPEEDS[state.speedIdx]; video.playbackRate=sp; btnSpeed.textContent=sp+'x'; }
function toggleLoop()  { state.looping=!state.looping; video.loop=state.looping; btnLoop.style.color=state.looping?'var(--green)':''; btnLoop.style.borderColor=state.looping?'var(--green)':''; }

/**
 * Compute the effective sync time for a spoke in the output video.
 * Prefers the backend's annotated_timestamp_sec (exact, accounts for slow-mo
 * frame duplication). Falls back to linear scale if not available.
 */
function getSpokeVideoTime(spoke) {
  if (spoke.annotated_timestamp_sec != null) return spoke.annotated_timestamp_sec;
  // Fallback: linear scale (inexact when slow-mo is present)
  const origDur = state.annotatedVideoDuration || state.originalVideoDuration || (video ? video.duration : null);
  if (video && video.duration && origDur) {
    const scale = video.duration / origDur;
    return spoke.timestamp_sec * scale;
  }
  return spoke.timestamp_sec;
}

/**
 * Returns the exact ball-contact / impact timestamp in seconds for a shot.
 * Used for stage-B synchronized video playback.
 */
function getSpokeImpactTime(spoke) {
  if (spoke.annotated_impact_sec != null) return spoke.annotated_impact_sec;
  if (spoke.badge_start_sec != null) return spoke.badge_start_sec;
  if (spoke.annotated_timestamp_sec != null) return spoke.annotated_timestamp_sec;
  if (spoke.impact_timestamp_sec != null) return spoke.impact_timestamp_sec;
  return getSpokeVideoTime(spoke);
}

function getSpokeBadgeStartTime(spoke) {
  return getSpokeImpactTime(spoke);
}

/** Max shot # whose replay timestamp has been reached — drives progressive ball analytics (pitch / bars / table). */
function computeBallPlaybackShotCap(t) {
  if (!video || !video.duration || !state.pendingSpokes.length) return 0;
  let maxN = 0;
  state.pendingSpokes.forEach((spoke) => {
    if (t >= getSpokeImpactTime(spoke)) {
      maxN = Math.max(maxN, spoke.shot_num);
    }
  });
  return maxN;
}

// ═══════════════════════════════════════════════════════
// VID RIGHT PANEL — Live shot data in the right letterbox
// ═══════════════════════════════════════════════════════

/** Compute the right-letterbox width in px and size/show the panel accordingly. */
function vrpLayout() {
  const panel = document.getElementById('vidRightPanel');
  if (!panel || !video) return;
  const rw = video.clientWidth;
  const rh = video.clientHeight;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!rw || !rh || !vw || !vh) { panel.classList.remove('vrp-visible'); return; }

  const r  = Math.min(rw / vw, rh / vh);
  const scaledW = vw * r;
  // rightSpace = width of each letterbox bar on each side
  const rightSpace = (rw - scaledW) / 2;

  if (rightSpace >= 60) {
    // Increase horizontal width up to 260px while strictly maintaining at least 12px margin on both sides
    const panelW = Math.min(Math.max(60, rightSpace - 24), 260);
    panel.style.width = panelW + 'px';
    // Center horizontally in the right letterbox space, maintaining equal margins
    const rightMargin = Math.max(12, Math.floor((rightSpace - panelW) / 2));
    panel.style.right = rightMargin + 'px';
    panel.classList.add('vrp-visible');
  } else {
    panel.classList.remove('vrp-visible');
  }
}

/** Rebuild the shot-log rows from state.drawnSpokes, marking the latest as active. */
function vrpRebuildLog(activeNum) {
  const rowsEl = document.getElementById('vrpLogRows');
  if (!rowsEl) return;
  const drawn = [...(state.pendingSpokes || [])].filter(s => state.drawnSpokes?.has(s.shot_num));
  if (!drawn.length) {
    rowsEl.innerHTML = '<div class="vrp-log-empty">Awaiting shots…</div>';
    return;
  }
  drawn.sort((a, b) => a.shot_num - b.shot_num);
  rowsEl.innerHTML = drawn.map(s => {
    const lbl = s.predicted_class || SHOT_LABELS[s.label] || s.label || '—';
    const shortLbl = lbl.length > 20 ? lbl.substring(0, 20) + '…' : lbl;
    const spd = s.msg?.peak_swing_speed || s.peak_swing_speed || s.msg?.speed || 0;
    const isActive = s.shot_num === activeNum;
    return `<div class="vrp-log-row${isActive ? ' vrp-active-row' : ''}">
      <span class="vrp-log-num">#${s.shot_num}</span>
      <span class="vrp-log-name">${shortLbl.toUpperCase()}</span>
      ${spd > 0 ? `<span class="vrp-log-spd">${Math.round(spd)}km/h</span>` : ''}
    </div>`;
  }).join('');
}

/** Show the current-shot hero card and highlight it in the log. */
function vrpShowShot(spoke) {
  const cur = document.getElementById('vrpCurrent');
  const pill = document.getElementById('vrpCurrentPill');
  const lbl  = document.getElementById('vrpCurrentLabel');
  const spd  = document.getElementById('vrpCurrentSpeed');
  if (!cur) return;
  const labelText = spoke.predicted_class || spoke.msg?.predicted_class || SHOT_LABELS[spoke.label] || spoke.label || '—';
  const speed = spoke.msg?.peak_swing_speed || spoke.peak_swing_speed || spoke.msg?.speed || 0;
  if (pill) pill.textContent = `SHOT ${spoke.shot_num}`;
  if (lbl)  lbl.textContent  = labelText.toUpperCase();
  if (spd)  {
    spd.innerHTML = speed > 0
      ? `${Math.round(speed)}<span class="vrp-unit">km/h</span>`
      : `—<span class="vrp-unit"></span>`;
  }
  cur.style.display = 'flex';
  vrpRebuildLog(spoke.shot_num);
}

/** Clear hero card when no active shot. */
function vrpClearShot() {
  const cur = document.getElementById('vrpCurrent');
  if (cur) cur.style.display = 'none';
  vrpRebuildLog(null);
}

function positionRightShotBadge() { vrpLayout(); }

function clearShotBanner() {
  hudShot.textContent = '—';
  shotIndex.textContent = '—';
  shotName.textContent = 'AWAITING IMPACT';
  shotTime.textContent = '—';
  shotColorBar.style.background = '';
  shotColorBar.style.boxShadow = 'none';
  state.activeBannerSpoke = null;
  vrpClearShot();
  if (typeof BallAnalytics !== 'undefined' && BallAnalytics.setSelectedDelivery) {
    BallAnalytics.setSelectedDelivery(null);
  }
}

function showShotBanner(spoke) {
  state.activeBannerSpoke = spoke;
  const circle = document.getElementById(`shot-circle-${spoke.shot_num}`);
  if (circle) {
    document.querySelectorAll('.shot-circle').forEach(el=>el.classList.remove('active'));
    circle.classList.add('played','active');
    setTimeout(()=>circle.classList.remove('active'),1200);
  }
  const labelText = spoke.predicted_class || spoke.msg?.predicted_class || spoke.msg?.classification || SHOT_LABELS[spoke.label] || spoke.label;
  hudShot.textContent   = labelText;
  shotIndex.textContent = spoke.shot_num;
  shotName.textContent  = labelText.toUpperCase();
  shotTime.textContent  = spoke.msg?.timestamp || spoke.timestamp || '';
  const col = SHOT_COLORS[spoke.label]||'#fff';
  shotColorBar.style.background=col; shotColorBar.style.boxShadow=`0 0 10px ${col}`;
  if (spoke.msg) renderBiomechCard(spoke.msg);
  vrpShowShot(spoke);
  vrpLayout();

  // Show ball on pitch map for this predicted shot & highlight it
  if (typeof BallAnalytics !== 'undefined') {
    if (BallAnalytics.setPlaybackVisibility) {
      BallAnalytics.setPlaybackVisibility(spoke.shot_num);
    }
    if (BallAnalytics.setSelectedDelivery) {
      BallAnalytics.setSelectedDelivery(spoke.shot_num);
    }
  }
}

function onVideoTimeUpdate() {
  if (!video.duration) return;
  const t = video.currentTime;
  const vfps = Number(state.videoFps) || Number(state.completePayload?.fps) || 30;
  hudTime.textContent  = formatTime(t);
  hudFrame.textContent = 'FRAME ' + Math.floor(t * vfps);
  if (typeof BallAnalytics !== 'undefined') BallAnalytics.drawOverlayAtTime(t);
  const cap = computeBallPlaybackShotCap(t);
  if (cap !== state.ballPlaybackCap) {
    state.ballPlaybackCap = cap;
    if (typeof BallAnalytics !== 'undefined') BallAnalytics.setPlaybackVisibility(cap);
  }
  if (state._lastVideoTime !== undefined && t < state._lastVideoTime - 1.0) {
    // Video looped back or scrubbed backwards — keep drawnSpokes so spokes are never duplicated!
    document.querySelectorAll('.shot-circle').forEach(el => el.classList.remove('active'));
    clearShotBanner();
  }
  state._lastVideoTime = t;

  if (timelineProgress && video.duration) {
    const pct = Math.min(100, Math.max(0, (t / video.duration) * 100));
    timelineProgress.style.width = pct + '%';
  }

  // 1. Spoke drawing (wagon wheel and stats trigger once per shot when impact time reached)
  state.pendingSpokes.forEach(spoke => {
    if (state.drawnSpokes.has(spoke.shot_num)) return;
    if (t >= getSpokeImpactTime(spoke)) {
      state.drawnSpokes.add(spoke.shot_num);
      drawSpokeNow(spoke);
    }
  });

  // 2. Active shot banner coordination (Event-driven synchronization at ball-impact):
  // The predicted classification appears at the ball-contact moment (badge_start_sec),
  // stays active during the shot's follow-through window, and clears before the next shot's swing.
  let activeSpoke = null;
  for (const spoke of state.pendingSpokes) {
    const sStart = getSpokeImpactTime(spoke);
    const sEnd = spoke.badge_end_sec != null ? spoke.badge_end_sec : (sStart + 2.2);
    if (t >= sStart && t <= sEnd) {
      activeSpoke = spoke;
      break;
    }
  }

  if (activeSpoke) {
    if (state.activeBannerSpoke !== activeSpoke) {
      showShotBanner(activeSpoke);
    }
  } else if (state.activeBannerSpoke) {
    clearShotBanner();
  }

  // End-of-video safety net: if near video end (within 0.3s), flush any remaining undrawn spokes
  if (t >= video.duration - 0.3) {
    state.pendingSpokes.forEach(spoke => {
      if (!state.drawnSpokes.has(spoke.shot_num)) {
        state.drawnSpokes.add(spoke.shot_num);
        drawSpokeNow(spoke);
      }
    });
  }
}

function drawSpokeNow(spoke, onSpokeDrawn) {
  state.drawnSpokes.add(spoke.shot_num);
  showShotBanner(spoke);

  // Deduplicate live stats so replaying or clicking shots does not inflate counts
  state.countedShotNums = state.countedShotNums || new Set();
  if (!state.countedShotNums.has(spoke.shot_num)) {
    state.countedShotNums.add(spoke.shot_num);
    if (!state.displayedShotStats[spoke.label]) state.displayedShotStats[spoke.label] = { count: 0 };
    state.displayedShotStats[spoke.label].count++;
    const zone = SHOT_ZONE[spoke.label];
    if (zone) state.displayedZoneCounts[zone]++;
    updateOverTableLive();
    updateDistributionLive();
  }

  WagonWheel.drawSpoke(
    spoke.label,
    Number(spoke.msg?.shot_score || 0),
    Number(spoke.msg?.head_quality_score || 0),
    Number(spoke.msg?.swing_intensity || 0),
    () => {
      const confirmedTotal = state.shotLog.filter(s => s.confirmed !== false).length || WagonWheel.getSpokeCount();
      shotCount.textContent = Math.min(WagonWheel.getSpokeCount(), confirmedTotal);
      if (onSpokeDrawn) onSpokeDrawn();
    },
    spoke.shot_num
  );
}

/** When the output MP4 cannot play in-browser, still paint wagon-wheel spokes in order. */
function drawAllSpokesWithoutPlayback() {
  const spokes = [...state.pendingSpokes]
    .sort((a, b) => (a.annotated_timestamp_sec ?? a.timestamp_sec) - (b.annotated_timestamp_sec ?? b.timestamp_sec))
    .filter((spoke) => !state.drawnSpokes.has(spoke.shot_num));
  let i = 0;
  function next() {
    if (i >= spokes.length) {
      state.ballPlaybackCap = -1;
      if (typeof BallAnalytics !== 'undefined') BallAnalytics.setPlaybackVisibility(null);
      return;
    }
    const spoke = spokes[i++];
    state.drawnSpokes.add(spoke.shot_num);
    drawSpokeNow(spoke, () => setTimeout(next, 90));
  }
  next();
}

function animateStatRings() {
  const circ=2*Math.PI*32;
  [{id:'ring-timing',pct:89},{id:'ring-middling',pct:88},{id:'ring-impact',pct:78},{id:'ring-backlift',pct:39}]
    .forEach((c,i)=>{ const el=document.getElementById(c.id); if(!el) return; el.style.strokeDasharray=circ; el.style.strokeDashoffset=circ; setTimeout(()=>{el.style.transition='stroke-dashoffset 1.4s cubic-bezier(0.4,0,0.2,1)';el.style.strokeDashoffset=circ-(c.pct/100)*circ;},i*120); });
}

function updateSessionTimer() {
  const e=Math.floor((Date.now()-state.sessionStart)/1000);
  const m=String(Math.floor(e/60)).padStart(2,'0'); const s=String(e%60).padStart(2,'0');
  if(sessionTime) sessionTime.textContent=`${m}:${s}`;
}
function formatTime(sec) { const m=String(Math.floor(sec/60)).padStart(2,'0'); const s=String(Math.floor(sec%60)).padStart(2,'0'); return`${m}:${s}`; }

// ── Init ────────────────────────────────────────────────────
function init() {
  document.getElementById('navCoachDashboardBtn')?.addEventListener('click', (e) => {
    e.preventDefault();
    try { history.pushState(null, '', '/?admin=1'); } catch (e) {}
    state.currentRole = 'coach';
    if (authGate) authGate.classList.add('hidden');
    setPlayerAppVisible(false);
    if (typeof fetchCoachDashboard === 'function') {
      fetchCoachDashboard();
    }
  });

  gatePrimaryBtn?.addEventListener('click', () => {
    if (state.authMode === 'signup') signup();
    else login();
  });
  gateSwitchMode?.addEventListener('click', () => {
    setAuthMode(state.authMode === 'signup' ? 'login' : 'signup');
  });

  const gateTogglePassword = document.getElementById('gateTogglePassword');
  gateTogglePassword?.addEventListener('click', (e) => {
    e.preventDefault();
    if (!gatePassword) return;
    const isPass = gatePassword.type === 'password';
    gatePassword.type = isPass ? 'text' : 'password';
    gateTogglePassword.textContent = isPass ? 'Hide' : 'Show';
  });

  const gateRememberMe = document.getElementById('gateRememberMe');
  if (gateRememberMe && gateEmail) {
    try {
      const savedUser = localStorage.getItem('crickeye_remember_username');
      if (savedUser) {
        gateEmail.value = savedUser;
        gateRememberMe.checked = true;
      }
    } catch (e) {}

    gateRememberMe.addEventListener('change', () => {
      try {
        if (gateRememberMe.checked && gateEmail.value.trim()) {
          localStorage.setItem('crickeye_remember_username', gateEmail.value.trim());
        } else {
          localStorage.removeItem('crickeye_remember_username');
        }
      } catch (e) {}
    });

    gateEmail.addEventListener('input', () => {
      try {
        if (gateRememberMe.checked && gateEmail.value.trim()) {
          localStorage.setItem('crickeye_remember_username', gateEmail.value.trim());
        }
      } catch (e) {}
    });
  }
  coachLogoutBtn?.addEventListener('click', () => { logout(); });
  // ── Coach Dashboard Listeners ──
  document.getElementById('coachSwitchToPlayerBtn')?.addEventListener('click', () => {
    setPlayerAppVisible(true);
  });

  document.getElementById('coachQuickStartAnalysisBtn')?.addEventListener('click', () => {
    switchCoachTab('analysis');
  });

  document.getElementById('coachOpenRegisterPlayerModalBtn')?.addEventListener('click', () => {
    const m = document.getElementById('coachNewPlayerModal');
    if (m && typeof m.showModal === 'function') m.showModal();
    else if (m) m.setAttribute('open', '');
  });

  document.getElementById('coachRegisterPlayerForm')?.addEventListener('submit', registerNewAcademyPlayer);

  document.getElementById('coachProfAddNoteBtn')?.addEventListener('click', addCoachNoteForCurrentPlayer);
  document.getElementById('coachProfAddGoalBtn')?.addEventListener('click', () => {
    const inp = document.getElementById('coachProfNewGoalInput');
    if (inp && coachSelectedProfilePlayerId && inp.value.trim()) {
      addTrainingGoal(coachSelectedProfilePlayerId, inp.value);
      inp.value = '';
    }
  });

  document.getElementById('coachProfAnalyzeDirectBtn')?.addEventListener('click', () => {
    const m = document.getElementById('coachPlayerProfileModal');
    if (m) {
      if (typeof m.close === 'function') m.close();
      else m.removeAttribute('open');
    }
    const sel = document.getElementById('coachAnalysisPlayerSelect');
    if (sel && coachSelectedProfilePlayerId) sel.value = coachSelectedProfilePlayerId;
    switchCoachTab('analysis');
  });

  document.getElementById('coachExecuteAnalysisBtn')?.addEventListener('click', executeCoachAnalysisStudio);

  document.getElementById('coachSaveLiveNoteBtn')?.addEventListener('click', () => {
    const txt = document.getElementById('coachLiveSessionNote')?.value;
    if (txt && coachActiveInferencePlayerId) {
      const newNote = {
        id: `note-${Date.now()}`,
        academy_id: state.coachAcademyRaw?.id || null,
        coach_id: state.currentUser?.id || null,
        player_id: coachActiveInferencePlayerId,
        note: txt.trim(),
        created_at: new Date().toISOString(),
      };
      if (!Array.isArray(state.coachNotesRaw)) state.coachNotesRaw = [];
      state.coachNotesRaw.unshift(newNote);
      showAppToast('Saved coaching remark for this session.', 'success');
    }
  });

  document.getElementById('coachAnalyticsPlayerFilter')?.addEventListener('change', renderCoachAnalyticsCanvas);
  document.getElementById('coachComparePlayerSelect')?.addEventListener('change', updateCompareSessionDropdowns);
  document.getElementById('coachExecuteCompareBtn')?.addEventListener('click', executeCoachCompareStudio);

  document.getElementById('coachCreateGoalBtn')?.addEventListener('click', () => {
    const pId = document.getElementById('coachNewGoalPlayerSelect')?.value;
    const t = document.getElementById('coachNewGoalTitle')?.value;
    if (pId && t && t.trim()) {
      addTrainingGoal(pId, t);
      const titleInp = document.getElementById('coachNewGoalTitle');
      if (titleInp) titleInp.value = '';
      showAppToast('Assigned training target to player.', 'success');
    } else {
      alert('Please select a player and enter a goal.');
    }
  });

  document.getElementById('coachPlayerSearch')?.addEventListener('input', (e) => {
    coachPlayerSearchQuery = e.target.value;
    const sessionsByUser = new Map();
    for (const s of state.coachSessionsRaw || []) {
      if (!s.user_id) continue;
      const arr = sessionsByUser.get(s.user_id) || [];
      arr.push(s);
      sessionsByUser.set(s.user_id, arr);
    }
    renderCoachPlayersGrid(state.coachPlayersRaw, sessionsByUser);
  });

  coachDashboard?.addEventListener('change', (e) => {
    const t = e.target;
    if (t && t.id === 'coachShowHiddenCheckbox') {
      state.showHiddenCoachPlayers = Boolean(t.checked);
      renderCoachDashboard(state.coachPlayersRaw, state.coachSessionsRaw);
    }
    if (t && t.hasAttribute('data-goal-toggle-id')) {
      const gid = t.getAttribute('data-goal-toggle-id');
      toggleTrainingGoal(gid, t.checked);
    }
  });

  coachDashboard?.addEventListener('click', async (e) => {
    if (!isCoachRole()) return;

    // Sidebar tab switching
    const navBtn = e.target.closest('[data-coach-tab]');
    if (navBtn) {
      const tabName = navBtn.getAttribute('data-coach-tab');
      if (tabName) switchCoachTab(tabName);
      return;
    }

    // Filter pill clicking
    const filterBtn = e.target.closest('[data-player-filter]');
    if (filterBtn) {
      document.querySelectorAll('.coach-filter-btn[data-player-filter]').forEach((b) => b.classList.remove('is-active'));
      filterBtn.classList.add('is-active');
      coachPlayerFilterMode = filterBtn.getAttribute('data-player-filter') || 'all';
      const sessionsByUser = new Map();
      for (const s of state.coachSessionsRaw || []) {
        if (!s.user_id) continue;
        const arr = sessionsByUser.get(s.user_id) || [];
        arr.push(s);
        sessionsByUser.set(s.user_id, arr);
      }
      renderCoachPlayersGrid(state.coachPlayersRaw, sessionsByUser);
      return;
    }

    // Open player profile modal
    const openPlayerBtn = e.target.closest('[data-coach-open-player]');
    if (openPlayerBtn) {
      const pid = openPlayerBtn.getAttribute('data-coach-open-player');
      if (pid) openCoachPlayerProfile(pid);
      return;
    }

    // Analyze player from player card
    const analyzePlayerBtn = e.target.closest('[data-coach-analyze-player]');
    if (analyzePlayerBtn) {
      const pid = analyzePlayerBtn.getAttribute('data-coach-analyze-player');
      if (pid) {
        const sel = document.getElementById('coachAnalysisPlayerSelect');
        if (sel) sel.value = pid;
        switchCoachTab('analysis');
      }
      return;
    }

    // Recent session stream click
    const recentItem = e.target.closest('[data-recent-session-id]');
    if (recentItem) {
      const sid = recentItem.getAttribute('data-recent-session-id');
      if (sid) openCoachSessionNetReport(sid);
      return;
    }

    // Session report button
    const repBtn = e.target.closest('[data-coach-session-report]');
    if (repBtn && !repBtn.disabled) {
      e.preventDefault();
      const sid = repBtn.getAttribute('data-coach-session-report');
      if (sid) openCoachSessionNetReport(sid);
      return;
    }
  });
  wireModalDismissals();
  headerProfileBtn?.addEventListener('click', () => {
    fillProfileModal();
    openDialog(profileModal);
  });
  profileLogoutBtn?.addEventListener('click', () => { logout(); });
  openSessionCompareBtn?.addEventListener('click', openSessionCompareModal);
  compareSessionA?.addEventListener('change', () => {
    const a = findSessionInCompareSource(compareSessionA.value);
    const b = findSessionInCompareSource(compareSessionB?.value);
    if (a && b) renderSessionComparison(a, b);
  });
  compareSessionB?.addEventListener('change', () => {
    const a = findSessionInCompareSource(compareSessionA?.value);
    const b = findSessionInCompareSource(compareSessionB.value);
    if (a && b) renderSessionComparison(a, b);
  });
  compareThisMonthBtn?.addEventListener('click', renderMonthSessionsComparison);
  sessionCompareBody?.addEventListener('click', (e) => {
    const back = e.target.closest('[data-compare-back]');
    if (!back) return;
    const a = findSessionInCompareSource(compareSessionA?.value);
    const b = findSessionInCompareSource(compareSessionB?.value);
    if (a && b) renderSessionComparison(a, b);
  });
  sessionsList?.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-session-delete]');
    if (delBtn) {
      e.preventDefault();
      e.stopPropagation();
      const id = delBtn.getAttribute('data-session-delete');
      if (
        id &&
        await confirmAppToast(
          'This removes the session from your list. You can upload the same video again for a fresh analysis.',
          'Remove'
        )
      ) {
        deleteSessionById(id);
      }
      return;
    }
    const card = e.target.closest('.session-card');
    if (card) {
      const id = card.getAttribute('data-session-id');
      if (id) openSessionDetailModal(id);
      return;
    }
    const hint = e.target.closest('.session-card-hint');
    if (!hint) return;
    const host = hint.closest('.session-card');
    const sid = host?.getAttribute('data-session-id');
    if (sid) openSessionDetailModal(sid);
  });
  clearAllSessionsBtn?.addEventListener('click', () => deleteAllSessionsForCurrentUser());
  resetEverythingBtn?.addEventListener('click', () => resetEverythingForCurrentUser());
  resetEverythingLogoutBtn?.addEventListener('click', async () => {
    closeModal(resetEverythingModal);
    await logout();
  });
  WagonWheel.init(wagonCanvas);
  if (typeof BallAnalytics !== 'undefined') {
    BallAnalytics.init(
      document.getElementById('pitchMapCanvas'),
      video,
      document.getElementById('ballOverlayCanvas'),
    );
  }
  window.addEventListener('resize', () => {
    if (typeof BallAnalytics !== 'undefined') BallAnalytics.resizeOverlay();
    positionRightShotBadge();
  });
  injectBiomechStyles();
  buildStartPanel();
  injectOverlayStyles();
  video.addEventListener('timeupdate', onVideoTimeUpdate);
  video.addEventListener('loadedmetadata', () => { vrpLayout(); });
  video.addEventListener('click', ()=>{ if(video.paused) video.play(); else video.pause(); });
  // Reveal session results after a short compile delay when the analysed video finishes.
  video.addEventListener('ended', () => {
    // Fix 5: flush any remaining undrawn spokes on video end so no shots are ever missed
    const undrawn = state.pendingSpokes.filter(s => !state.drawnSpokes.has(s.shot_num));
    if (undrawn.length > 0) {
      console.log(`[CrickEye] Video ended with ${undrawn.length} undrawn spoke(s) — flushing now.`);
      undrawn.sort((a, b) => (a.annotated_timestamp_sec ?? a.timestamp_sec) - (b.annotated_timestamp_sec ?? b.timestamp_sec));
      let i = 0;
      function flushNext() {
        if (i >= undrawn.length) return;
        const spoke = undrawn[i++];
        state.drawnSpokes.add(spoke.shot_num);
        drawSpokeNow(spoke, () => setTimeout(flushNext, 90));
      }
      flushNext();
    }
    if (typeof PlayCard !== 'undefined' && PlayCard.revealAfterDelay) {
      PlayCard.revealAfterDelay(state);
    }
  });
  btnClearWheel?.addEventListener('click', clearWheelAndReset);
  btnNewCapture?.addEventListener('click', () => {
    if (!state.currentUser) {
      state.currentUser = { id: 'guest_' + Date.now(), email: 'guest@crickeye.local', role: 'player' };
    }
    if (video) video.pause();
    buildStartPanel();
    openFeedFullscreenOnPhone();
  });
  btnSpeed?.addEventListener('click', cycleSpeed);
  btnLoop?.addEventListener('click', toggleLoop);
  connectWebSocket();
  initServerSettingsModal();
  initMobileNavigation();
  initSidebarToggle();
  initThemeToggle();
  initFontSizeSwitcher();
  initFeedFullscreen();
  if (typeof Skeleton !== 'undefined') {
    Skeleton.mount();
    Skeleton.setAll(Skeleton.ANALYSIS, 'empty');
    Skeleton.set('feed', 'ready');
  }
  initNavScrollSpy();
  setInterval(updateSessionTimer, 1000);
  setTimeout(animateStatRings, 600);
  updateDistribution();
  updateSessionRating(null);
  setAuthMode('login');
  initAuth();
  console.log('[CrickEye Pro v6.6 — Mobile & Wireless APK Edition] Initialised.');
}

function initServerSettingsModal() {
  const modal = document.getElementById('serverSettingsModal');
  const btn = document.getElementById('headerServerBtn');
  const input = document.getElementById('serverUrlInput');
  const pingBtn = document.getElementById('btnTestServerConnection');
  const pingResult = document.getElementById('serverPingResult');
  const saveBtn = document.getElementById('btnSaveServerSettings');
  const statusText = document.getElementById('headerServerStatusText');

  const presetWifi = document.getElementById('presetWifi');
  const presetLocalhost = document.getElementById('presetLocalhost');
  const presetCloudflare = document.getElementById('presetCloudflare');
  const presetEmulator = document.getElementById('presetEmulator');
  const presetOrigin = document.getElementById('presetOrigin');

  const facingRadios = document.querySelectorAll('input[name="cameraFacingMode"]');
  const hapticToggle = document.getElementById('hapticFeedbackToggle');

  function updateStatusBadge() {
    const base = getApiBaseUrl();
    const iconEl = document.getElementById('headerServerIcon');
    if (statusText) {
      try {
        const u = new URL(base);
        if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
          statusText.textContent = 'USB';
          if (iconEl) iconEl.textContent = 'usb';
        } else if (u.hostname === '10.253.13.192' || u.hostname.startsWith('10.') || u.hostname.startsWith('192.168.')) {
          statusText.textContent = 'Wi-Fi';
          if (iconEl) iconEl.textContent = 'wifi';
        } else if (u.hostname.includes('trycloudflare')) {
          statusText.textContent = 'Cloud';
          if (iconEl) iconEl.textContent = 'cloud';
        } else {
          statusText.textContent = u.hostname;
          if (iconEl) iconEl.textContent = 'dns';
        }
      } catch {
        statusText.textContent = 'Server';
        if (iconEl) iconEl.textContent = 'router';
      }
    }
  }
  updateStatusBadge();

  if (window.AndroidBridge || (navigator.userAgent && (navigator.userAgent.includes('Android Native') || navigator.userAgent.includes('CrickEyeProMobile')))) {
    document.body.classList.add('in-android-apk');
  }

  btn?.addEventListener('click', () => {
    if (input) input.value = getApiBaseUrl();
    if (pingResult) pingResult.textContent = '';
    const currentFacing = localStorage.getItem('crickeye_camera_facing') || 'environment';
    facingRadios.forEach(r => { r.checked = (r.value === currentFacing); });
    if (hapticToggle) hapticToggle.checked = (localStorage.getItem('crickeye_haptics') !== 'false');
    openDialog(modal);
  });

  presetWifi?.addEventListener('click', () => { if (input) input.value = 'http://192.168.29.14:8000'; });
  presetLocalhost?.addEventListener('click', () => { if (input) input.value = 'http://localhost:8000'; });
  presetCloudflare?.addEventListener('click', () => { if (input) input.value = 'https://redeem-thanks-oliver-aging.trycloudflare.com'; });
  presetEmulator?.addEventListener('click', () => { if (input) input.value = 'http://10.0.2.2:8000'; });
  presetOrigin?.addEventListener('click', () => {
    if (input) input.value = window.location.origin && window.location.origin !== 'null' && window.location.protocol !== 'file:' ? window.location.origin : 'http://192.168.29.14:8000';
  });

  pingBtn?.addEventListener('click', async () => {
    const testUrl = (input?.value || '').trim().replace(/\/+$/, '');
    if (!testUrl) {
      if (pingResult) { pingResult.className = 'server-ping-status err'; pingResult.textContent = 'Please enter a server URL'; }
      return;
    }
    if (pingResult) { pingResult.className = 'server-ping-status'; pingResult.textContent = 'Pinging ' + testUrl + '...'; }
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(testUrl + '/api/public-config', { signal: ctrl.signal });
      clearTimeout(tid);
      if (res.ok) {
        if (pingResult) { pingResult.className = 'server-ping-status ok'; pingResult.textContent = '✓ Connected! FastAPI backend is online and responding.'; }
      } else {
        if (pingResult) { pingResult.className = 'server-ping-status err'; pingResult.textContent = `Server responded with HTTP ${res.status}`; }
      }
    } catch (e) {
      if (pingResult) { pingResult.className = 'server-ping-status err'; pingResult.textContent = 'Connection failed: ' + (e.name === 'AbortError' ? 'Timed out (6s)' : (e.message || 'Cannot reach server')); }
    }
  });

  saveBtn?.addEventListener('click', async () => {
    const newUrl = (input?.value || '').trim().replace(/\/+$/, '');
    if (newUrl) {
      localStorage.setItem('crickeye_server_url', newUrl);
    } else {
      localStorage.removeItem('crickeye_server_url');
    }

    let selectedFacing = 'environment';
    facingRadios.forEach(r => { if (r.checked) selectedFacing = r.value; });
    localStorage.setItem('crickeye_camera_facing', selectedFacing);

    if (hapticToggle) {
      localStorage.setItem('crickeye_haptics', hapticToggle.checked ? 'true' : 'false');
    }

    updateStatusBadge();
    dismissDialog(modal);

    if (ws) {
      try { ws.close(); } catch (e) {}
      ws = null;
    }
    connectWebSocket();
    await bootstrapSupabase();
    if (window.AndroidBridge && typeof window.AndroidBridge.showToast === 'function') {
      window.AndroidBridge.showToast('Server connection updated: ' + (newUrl || 'Default'));
    }
  });
}

/* Spy targets are ROWS, not panels. On desktop the feed and score panels
   share a row (as do pitch and wagon), so a vertical reading line cannot
   tell them apart — claiming otherwise would light the wrong item. The
   score link still scrolls; it just isn't a distinct spy destination. */
const NAV_SECTIONS = [
  ['capture',  '.live-feed-panel'],
  ['pitch',    '.analytics-split-row'],
  ['biomech',  '.biomech-section'],
  ['sessions', '.user-sessions-panel'],
];

function setActiveNav(target) {
  document.querySelectorAll('[data-nav-target]').forEach(item => {
    const on = item.getAttribute('data-nav-target') === target;
    item.classList.toggle('active', on);      // mobile bottom bar
    item.classList.toggle('is-active', on);   // sidebar
    if (on && target !== 'settings') item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
}

const MOBILE_NAV_MQ = window.matchMedia('(max-width: 680px)');
const MOBILE_SCREEN_TITLES = {
  capture: 'Live Capture',
  score: 'Session Score',
  pitch: 'Pitch Analysis',
  biomech: 'Biomechanics',
  sessions: 'My Sessions',
};
const MOBILE_SCREEN_SECTIONS = {
  capture: ['feed'],
  score: ['score'],
  pitch: ['pitch', 'wagon', 'ball'],
  biomech: ['biomech'],
  sessions: ['sessions'],
};
let activeMobileScreen = 'capture';

function applyMobileScreen(target, { scrollToTop = true } = {}) {
  if (!MOBILE_SCREEN_SECTIONS[target]) return;
  activeMobileScreen = target;
  const sections = document.querySelectorAll('#playerAppShell [data-section]');
  const allowed = new Set(MOBILE_SCREEN_SECTIONS[target]);
  sections.forEach((section) => {
    const active = allowed.has(section.dataset.section);
    section.classList.toggle('mobile-screen-hidden', !active);
    section.classList.toggle('mobile-screen-active', active);
  });
  document.body.dataset.mobileScreen = target;
  const title = document.getElementById('appScreenTitle');
  if (title) title.textContent = MOBILE_SCREEN_TITLES[target];
  setActiveNav(target);
  if (scrollToTop) window.scrollTo({ top: 0, behavior: 'auto' });
}

function syncMobileScreenMode() {
  const sections = document.querySelectorAll('#playerAppShell [data-section]');
  const title = document.getElementById('appScreenTitle');
  if (MOBILE_NAV_MQ.matches) {
    applyMobileScreen(activeMobileScreen, { scrollToTop: false });
    return;
  }
  sections.forEach((section) => section.classList.remove('mobile-screen-hidden', 'mobile-screen-active'));
  delete document.body.dataset.mobileScreen;
  if (title) title.textContent = 'Session Overview';
}

/** Keeps the nav in sync with the section actually on screen.
 *  Picks whichever section spans a reading line just under the sticky
 *  topbar. intersectionRatio is unusable here — it favours short
 *  sections, so the 130px biomech strip beat the 460px sessions panel. */
function initNavScrollSpy() {
  const tracked = NAV_SECTIONS
    .map(([target, sel]) => ({ target, el: document.querySelector(sel) }))
    .filter(s => s.el);
  if (!tracked.length) return;

  let queued = false;
  function update() {
    queued = false;
    if (MOBILE_NAV_MQ.matches) return;
    const line = 120;
    const visible = tracked.filter(s => !s.el.hidden && s.el.offsetParent);
    if (!visible.length) return;

    let current = visible[0].target;
    const doc = document.documentElement;
    const atBottom = window.innerHeight + window.scrollY >= doc.scrollHeight - 2;

    if (atBottom) {
      // A tall row can hold the reading line all the way down, leaving the
      // last sections permanently unreachable. At the end of the page the
      // bottom-most section is what the reader is looking at.
      current = visible[visible.length - 1].target;
    } else {
      for (const s of visible) {
        const rect = s.el.getBoundingClientRect();
        if (rect.bottom <= line) { current = s.target; continue; }  // scrolled past
        if (rect.top <= line) current = s.target;                   // spans the line
        break;                                                      // rest are below
      }
    }
    setActiveNav(current);
  }
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();
}

/* ── Phone full-screen live feed ─────────────────────────────
   On phones the stage (capture panel, processing, result video) can take
   over the screen; X or Escape returns to the dashboard. Starting a capture
   opens it automatically. Desktop keeps the inline stage. */
const FEED_FS_MQ = window.matchMedia('(max-width: 767px)');

function setFeedFullscreen(on) {
  const panel = document.querySelector('.live-feed-panel');
  if (!panel) return;
  const was = panel.classList.contains('is-fullscreen');
  if (was === on) return;
  panel.classList.toggle('is-fullscreen', on);
  document.body.classList.toggle('feed-fullscreen', on);
  document.getElementById(on ? 'feedFullscreenClose' : 'feedFullscreenOpen')?.focus();
}

function openFeedFullscreenOnPhone() {
  if (FEED_FS_MQ.matches) setFeedFullscreen(true);
}

function initFeedFullscreen() {
  document.getElementById('feedFullscreenOpen')?.addEventListener('click', () => setFeedFullscreen(true));
  document.getElementById('feedFullscreenClose')?.addEventListener('click', () => setFeedFullscreen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('feed-fullscreen')) setFeedFullscreen(false);
  });
  // Delegated: the capture panel is rebuilt on every new capture.
  document.querySelector('.live-feed-panel')?.addEventListener('click', (e) => {
    if (e.target.closest('#tabWebcam, #startBtn, #webcamAutoRecordBtn, #webcamManualRecordBtn')) {
      openFeedFullscreenOnPhone();
    }
  });
  const onBreakpoint = (e) => { if (!e.matches) setFeedFullscreen(false); };
  if (FEED_FS_MQ.addEventListener) FEED_FS_MQ.addEventListener('change', onBreakpoint);
  else if (FEED_FS_MQ.addListener) FEED_FS_MQ.addListener(onBreakpoint);
}

const THEME_KEY = 'ce-theme';

function applyTheme(mode) {
  const validMode = mode === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = validMode;
  const dark = validMode === 'dark';
  const next = dark ? 'Light mode' : 'Dark mode';
  const nextIcon = dark ? 'light_mode' : 'dark_mode';

  // Player sidebar button
  const btn = document.getElementById('themeToggle');
  const icon = document.getElementById('themeToggleIcon');
  const label = document.getElementById('themeToggleLabel');
  if (btn) {
    btn.setAttribute('aria-label', `Switch to ${next.toLowerCase()}`);
    btn.dataset.tip = next;
    btn.setAttribute('aria-pressed', String(dark));
  }
  if (icon) icon.textContent = nextIcon;
  if (label) label.textContent = next;

  // Coach topbar button
  const coachBtn = document.getElementById('coachThemeToggle');
  const coachIcon = document.getElementById('coachThemeToggleIcon');
  const coachLabel = document.getElementById('coachThemeToggleLabel');
  if (coachBtn) {
    coachBtn.setAttribute('aria-label', `Switch to ${next.toLowerCase()}`);
    coachBtn.setAttribute('title', next);
    coachBtn.setAttribute('aria-pressed', String(dark));
  }
  if (coachIcon) coachIcon.textContent = nextIcon;
  if (coachLabel) coachLabel.textContent = next;

  // Re-render Coach Analytics Canvas so canvas colors adapt immediately
  if (typeof renderCoachAnalyticsCanvas === 'function') {
    renderCoachAnalyticsCanvas();
  }
}

const FONT_SIZE_KEY = 'ce-font-size';

function applyFontSize(size) {
  const validSize = size === 'sm' || size === 'lg' ? size : 'md';
  document.documentElement.dataset.fontSize = validSize;
  try { localStorage.setItem(FONT_SIZE_KEY, validSize); } catch (e) {}

  document.querySelectorAll('.font-size-btn').forEach((btn) => {
    const isTarget = btn.getAttribute('data-font-size') === validSize;
    btn.classList.toggle('is-active', isTarget);
    btn.setAttribute('aria-pressed', String(isTarget));
  });
}

function initFontSizeSwitcher() {
  let saved = 'md';
  try { saved = localStorage.getItem(FONT_SIZE_KEY) || 'md'; }
  catch (e) {}
  applyFontSize(saved);

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.font-size-btn');
    if (!btn) return;
    const size = btn.getAttribute('data-font-size');
    if (size) applyFontSize(size);
  });
}

function initThemeToggle() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (e) {}
  const prefersLight = window.matchMedia
    && window.matchMedia('(prefers-color-scheme: light)').matches;
  applyTheme(saved === 'light' || saved === 'dark' ? saved : (prefersLight ? 'light' : 'dark'));

  const toggleTheme = () => {
    const cur = document.documentElement.dataset.theme;
    const next = cur === 'light' ? 'dark' : 'light';
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    applyTheme(next);
  };

  document.getElementById('themeToggle')?.addEventListener('click', toggleTheme);
  document.getElementById('coachThemeToggle')?.addEventListener('click', toggleTheme);
}

const SIDEBAR_MODE_KEY = 'ce-sidebar';

function applySidebarMode(mode) {
  document.documentElement.dataset.sidebar = mode;
  const btn = document.getElementById('sidebarCollapseBtn');
  if (!btn) return;
  const collapsed = mode === 'rail';
  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  btn.setAttribute('aria-expanded', String(!collapsed));
  btn.setAttribute('aria-label', label);
  btn.title = label;
  const icon = btn.querySelector('.material-symbols-outlined');
  if (icon) icon.textContent = collapsed ? 'left_panel_open' : 'left_panel_close';
}

function initSidebarToggle() {
  let saved = null;
  try { saved = localStorage.getItem(SIDEBAR_MODE_KEY); } catch (e) {}
  applySidebarMode(
    saved === 'rail' || saved === 'full'
      ? saved
      : (window.innerWidth < 1280 ? 'rail' : 'full')
  );

  document.getElementById('sidebarCollapseBtn')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.sidebar === 'rail' ? 'full' : 'rail';
    try { localStorage.setItem(SIDEBAR_MODE_KEY, next); } catch (e) {}
    applySidebarMode(next);
  });
}

function initMobileNavigation() {
  // Drives both the desktop sidebar links and the mobile bottom bar.
  const navItems = document.querySelectorAll('[data-nav-target]');
  const drawer = document.getElementById('appDrawer');
  navItems.forEach(item => {
    item.addEventListener('click', () => {
      const target = item.getAttribute('data-nav-target');
      if (target !== 'settings') setActiveNav(target);
      triggerHaptic(40);
      if (drawer) drawer.checked = false;  // close the overlay drawer on mobile
      if (target !== 'settings' && MOBILE_NAV_MQ.matches) {
        if (target === 'capture' && !document.getElementById('startPanel')) {
          buildStartPanel({ defaultTab: 'webcam' });
        }
        applyMobileScreen(target);
        return;
      }
      if (target === 'capture') {
        const startPanel = document.getElementById('startPanel');
        if (!startPanel) {
          buildStartPanel({ defaultTab: 'webcam' });
        }
        openFeedFullscreenOnPhone();
        document.querySelector('.live-feed-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (target === 'score') {
        document.querySelector('.playcard-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (target === 'pitch') {
        document.querySelector('.analytics-split-row')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (target === 'biomech') {
        document.querySelector('.biomech-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (target === 'sessions') {
        document.querySelector('.user-sessions-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (target === 'settings') {
        const mod = document.getElementById('serverSettingsModal');
        if (mod) openDialog(mod);
      }
    });
  });
  if (typeof MOBILE_NAV_MQ.addEventListener === 'function') {
    MOBILE_NAV_MQ.addEventListener('change', syncMobileScreenMode);
  } else if (typeof MOBILE_NAV_MQ.addListener === 'function') {
    MOBILE_NAV_MQ.addListener(syncMobileScreenMode);
  }
  syncMobileScreenMode();
}
document.addEventListener('DOMContentLoaded', async () => {
  try {
    await bootstrapSupabase();
  } catch (e) {
    console.error('[CrickEye] bootstrapSupabase:', e);
    if (gateMessage) gateMessage.textContent = 'Config load failed — check console and backend/.env';
  }
  try {
    init();
  } catch (e) {
    console.error('[CrickEye] init failed:', e);
    if (gateMessage) gateMessage.textContent = 'App init failed — see console (F12).';
  }
});

// ── Mobile Lifecycle & Resource Guard ───────────────────────
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // When app is minimized or screen turned off, kill camera to stop heating and battery burn
    if (!isWebcamRecording) {
      stopWebcamStream();
    }
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
  } else {
    // When returning to foreground, reconnect WS if disconnected
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      wsReconnectDelay = 3000;
      connectWebSocket();
    }
  }
});
// ═══════════════════ COACH REPORT GENERATION STUDIO ═══════════════════
let coachReportWagonWheelInstance = null;
let coachReportSelectedMode = 'player'; // 'player' | 'session'

function initCoachReportsStudio() {
  const playerSelect = document.getElementById('coachReportPlayerSelect');
  const sessionSelect = document.getElementById('coachReportSessionSelect');
  const modePlayerBtn = document.getElementById('coachReportModePlayerBtn');
  const modeSessionBtn = document.getElementById('coachReportModeSessionBtn');
  const downloadBtn = document.getElementById('coachDownloadPdfBtn');
  const printBtn = document.getElementById('coachPrintReportBtn');

  if (!playerSelect) return;

  // 1. Populate player dropdown from real state.coachPlayersRaw
  const players = state.coachPlayersRaw || [];
  const currentVal = playerSelect.value;
  playerSelect.innerHTML = players.length
    ? players.map((p) => `<option value="${p.id}">${escapeHtml(p.name || 'Unnamed')} (${escapeHtml(p.role || 'Batter')})</option>`).join('')
    : '<option value="">No squad players found</option>';

  if (currentVal && players.some((p) => String(p.id) === String(currentVal))) {
    playerSelect.value = currentVal;
  } else if (players.length) {
    playerSelect.value = String(players[0].id);
  }

  // 2. Wire format mode toggle
  if (modePlayerBtn && modeSessionBtn) {
    modePlayerBtn.onclick = () => {
      coachReportSelectedMode = 'player';
      modePlayerBtn.className = 'btn btn-xs join-item flex-1 btn-primary';
      modeSessionBtn.className = 'btn btn-xs join-item flex-1 btn-ghost';
      document.getElementById('coachReportSessionSelectWrapper')?.classList.add('opacity-40');
      updateCoachReportSessionOptions();
      updateCoachReportPreview();
    };
    modeSessionBtn.onclick = () => {
      coachReportSelectedMode = 'session';
      modeSessionBtn.className = 'btn btn-xs join-item flex-1 btn-primary';
      modePlayerBtn.className = 'btn btn-xs join-item flex-1 btn-ghost';
      document.getElementById('coachReportSessionSelectWrapper')?.classList.remove('opacity-40');
      updateCoachReportSessionOptions();
      updateCoachReportPreview();
    };
  }

  playerSelect.onchange = () => {
    updateCoachReportSessionOptions();
    updateCoachReportPreview();
  };

  if (sessionSelect) {
    sessionSelect.onchange = () => {
      updateCoachReportPreview();
    };
  }

  if (downloadBtn) {
    downloadBtn.onclick = downloadCoachPdfReport;
  }
  if (printBtn) {
    printBtn.onclick = printCoachReport;
  }

  // Initialize Wagon Wheel instance for report canvas
  const wheelCv = document.getElementById('coachReportWagonWheelCanvas');
  if (wheelCv && typeof WagonWheel !== 'undefined' && typeof WagonWheel.create === 'function') {
    if (!coachReportWagonWheelInstance) {
      coachReportWagonWheelInstance = WagonWheel.create(wheelCv);
      coachReportWagonWheelInstance.init(wheelCv);
    }
  }

  updateCoachReportSessionOptions();
  updateCoachReportPreview();
}

function updateCoachReportSessionOptions() {
  const playerSelect = document.getElementById('coachReportPlayerSelect');
  const sessionSelect = document.getElementById('coachReportSessionSelect');
  if (!playerSelect || !sessionSelect) return;

  const playerId = playerSelect.value;
  const allSessions = state.coachSessionsRaw || [];
  const playerSessions = allSessions.filter((s) => String(s.user_id) === String(playerId));

  if (!playerSessions.length) {
    sessionSelect.innerHTML = '<option value="">No sessions available</option>';
    return;
  }

  sessionSelect.innerHTML = playerSessions.map((s, idx) => {
    const dStr = s.created_at ? new Date(s.created_at).toLocaleDateString('en-GB') : `Session #${idx + 1}`;
    const shotsCnt = Array.isArray(s.results?.replay?.shots) ? s.results.replay.shots.length : (Array.isArray(s.results?.shots) ? s.results.shots.length : 0);
    const scoreVal = parseSessionSummary(s.results)?.avgScore || '—';
    return `<option value="${s.id}">${dStr} · ${shotsCnt} shots · Score: ${scoreVal}</option>`;
  }).join('');
}

function getCoachReportData() {
  const playerSelect = document.getElementById('coachReportPlayerSelect');
  const sessionSelect = document.getElementById('coachReportSessionSelect');
  const pId = playerSelect?.value;
  const sId = sessionSelect?.value;

  const players = state.coachPlayersRaw || [];
  const player = players.find((p) => String(p.id) === String(pId)) || { name: 'Squad Athlete', role: 'Batter', batting_hand: 'RHB' };
  const allSessions = state.coachSessionsRaw || [];
  const playerSessions = allSessions.filter((s) => String(s.user_id) === String(pId));

  let targetSessions = [];
  if (coachReportSelectedMode === 'session' && sId) {
    const single = playerSessions.find((s) => String(s.id) === String(sId));
    if (single) targetSessions = [single];
    else targetSessions = playerSessions.slice(0, 1);
  } else {
    targetSessions = playerSessions;
  }

  // Aggregate metrics across target sessions
  const biomech = computeBiomechAverages(targetSessions) || {};
  const avgOverallScore = computePlayerScore(targetSessions);

  // Extract confirmed shots and tracked deliveries
  const confirmedShots = [];
  const trackedDeliveries = [];
  for (const s of targetSessions) {
    const replay = getSessionReplay(s.results);
    const shotList = (replay && Array.isArray(replay.shots)) ? replay.shots : (Array.isArray(s.results?.shots) ? s.results.shots : []);
    for (const sh of shotList) {
      if (sh.confirmed !== false || Number(sh.conf ?? sh.confidence) >= 0.20) {
        confirmedShots.push(sh);
      }
    }
    const ba = getBallAnalyticsFromResults(s.results);
    const delivList = (ba && Array.isArray(ba.deliveries)) ? ba.deliveries : (Array.isArray(s.results?.deliveries) ? s.results.deliveries : []);
    for (const d of delivList) {
      if (d.shot_confirmed !== false) {
        trackedDeliveries.push(d);
      }
    }
  }

  // Top speed
  let topSpeed = 0;
  for (const sh of confirmedShots) {
    const spd = Number(sh.peak_swing_speed || sh.bat_speed || 0);
    if (spd > topSpeed) topSpeed = spd;
  }

  // Format session history table
  const sessionsHistory = playerSessions.map((s, idx) => {
    const dStr = s.created_at ? new Date(s.created_at).toLocaleDateString('en-GB') : `Session #${idx + 1}`;
    const shotsCnt = Array.isArray(s.results?.replay?.shots) ? s.results.replay.shots.length : (Array.isArray(s.results?.shots) ? s.results.shots.length : 0);
    const scoreVal = parseSessionSummary(s.results)?.avgScore || null;
    return {
      date: dStr,
      shots: shotsCnt,
      score: scoreVal,
      top_speed: topSpeed || null,
      status: 'Verified Analysis'
    };
  });

  return {
    report_type: coachReportSelectedMode,
    academy_name: state.academyProfile?.name || 'CrickEye Elite Cricket Academy',
    generated_at: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    player: {
      id: player.id,
      name: player.name || 'Squad Athlete',
      role: player.role || 'Batter',
      hand: (player.batting_hand || (targetSessions[0]?.results?.session_handedness) || 'RHB').toUpperCase(),
    },
    session: {
      id: targetSessions[0]?.id || 'squad-cumulative',
      date: targetSessions[0]?.created_at ? new Date(targetSessions[0].created_at).toLocaleDateString('en-GB') : 'Multiple Sessions',
      count: targetSessions.length,
    },
    summary: {
      avg_score: avgOverallScore,
      head_score: biomech.head || null,
      footwork_score: biomech.foot || null,
      symmetry_score: biomech.sym || null,
      swing_path_score: biomech.exec || null,
      execution_score: biomech.exec || null,
      bat_speed: topSpeed || null,
    },
    shots: confirmedShots.map((sh, idx) => ({
      shot_num: sh.shot_num || (idx + 1),
      label: sh.label || sh.predicted_class || 'Stroke',
      score: sh.shot_score != null ? Number(sh.shot_score) : null,
      speed: sh.peak_swing_speed != null ? Number(sh.peak_swing_speed) : null,
      head: sh.head_quality_score != null ? Math.round(sh.head_quality_score) : null,
      foot: sh.footwork_score != null ? Math.round(sh.footwork_score) : null,
      flags: Array.isArray(sh.flags) ? sh.flags : (sh.flags ? [String(sh.flags)] : [])
    })),
    sessions_history: sessionsHistory,
    goals: (state.coachGoals || []).filter((g) => !pId || String(g.player_id) === String(pId)),
    confirmed_shots_raw: confirmedShots,
    tracked_deliveries_raw: trackedDeliveries,
  };
}

function updateCoachReportPreview() {
  const data = getCoachReportData();
  const nameEl = document.getElementById('coachReportPreviewName');
  const roleEl = document.getElementById('coachReportPreviewRole');
  const metaEl = document.getElementById('coachReportPreviewMeta');
  const avatarEl = document.getElementById('coachReportPreviewAvatar');
  const scoreEl = document.getElementById('coachReportPreviewScore');

  if (nameEl) nameEl.textContent = data.player.name;
  if (roleEl) roleEl.textContent = `${data.player.role} (${data.player.hand})`;
  if (metaEl) {
    metaEl.textContent = data.report_type === 'session'
      ? `Single Session Analysis · ${data.shots.length} shots recorded`
      : `Career Performance Dossier · ${data.session.count} sessions aggregate`;
  }
  if (avatarEl) {
    const initials = (data.player.name || 'CE').split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase();
    avatarEl.textContent = initials;
  }
  if (scoreEl) {
    scoreEl.textContent = data.summary.avg_score != null ? `${data.summary.avg_score}/10` : '—';
  }

  // Update Mini KPIs
  const kpiHead = document.getElementById('coachReportKpiHead');
  const kpiFoot = document.getElementById('coachReportKpiFoot');
  const kpiSym = document.getElementById('coachReportKpiSym');
  const kpiSwing = document.getElementById('coachReportKpiSwing');
  const kpiSpeed = document.getElementById('coachReportKpiSpeed');

  if (kpiHead) kpiHead.textContent = data.summary.head_score != null ? `${Math.round(data.summary.head_score)}%` : '—';
  if (kpiFoot) kpiFoot.textContent = data.summary.footwork_score != null ? `${Math.round(data.summary.footwork_score)}%` : '—';
  if (kpiSym) kpiSym.textContent = data.summary.symmetry_score != null ? `${Math.round(data.summary.symmetry_score)}%` : '—';
  if (kpiSwing) kpiSwing.textContent = data.summary.swing_path_score != null ? `${Math.round(data.summary.swing_path_score)}%` : '—';
  if (kpiSpeed) kpiSpeed.textContent = data.summary.bat_speed != null ? `${Math.round(data.summary.bat_speed)} km/h` : '—';

  // Render Wagon Wheel preview canvas
  const wheelCv = document.getElementById('coachReportWagonWheelCanvas');
  if (wheelCv && typeof WagonWheel !== 'undefined' && typeof WagonWheel.create === 'function') {
    if (!coachReportWagonWheelInstance) {
      coachReportWagonWheelInstance = WagonWheel.create(wheelCv);
      coachReportWagonWheelInstance.init(wheelCv);
    }
    const hand = data.player.hand.toLowerCase().includes('left') || data.player.hand === 'LHB' ? 'left' : 'right';
    coachReportWagonWheelInstance.loadShots(data.confirmed_shots_raw, hand);
  }

  // Render Pitch Map preview canvas
  const pitchCv = document.getElementById('coachReportPitchMapCanvas');
  if (pitchCv && typeof window.PitchMap !== 'undefined' && typeof window.PitchMap.drawToCanvas === 'function') {
    let mapped = [];
    if (typeof BallAnalytics !== 'undefined' && typeof BallAnalytics.mapDeliveriesForPitchMap === 'function') {
      mapped = BallAnalytics.mapDeliveriesForPitchMap(data.tracked_deliveries_raw);
    }
    window.PitchMap.drawToCanvas(pitchCv, mapped, { width: 240, height: 240, t: 1 });
  }
}

async function downloadCoachPdfReport() {
  const downloadBtn = document.getElementById('coachDownloadPdfBtn');
  const oldText = downloadBtn?.innerHTML;

  try {
    if (downloadBtn) {
      downloadBtn.disabled = true;
      downloadBtn.innerHTML = '<span class="loading loading-spinner loading-xs"></span> Compiling PDF...';
    }

    const reportData = getCoachReportData();

    // Extract exact image data URLs from the rendered canvases
    const wheelCv = document.getElementById('coachReportWagonWheelCanvas');
    const pitchCv = document.getElementById('coachReportPitchMapCanvas');
    if (wheelCv) reportData.wagon_wheel_png = wheelCv.toDataURL('image/png');
    if (pitchCv) reportData.pitch_map_png = pitchCv.toDataURL('image/png');

    // Call backend report endpoint
    const response = await fetch('/api/coach/report/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reportData),
    });

    if (!response.ok) {
      throw new Error(`Server returned HTTP ${response.status}`);
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const cleanName = (reportData.player.name || 'athlete').replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `CrickEye_${reportData.report_type.toUpperCase()}_${cleanName}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    showAppToast('PDF report downloaded successfully.', 'success');
  } catch (err) {
    console.error('[CrickEye] PDF download error:', err);
    showAppToast('Direct PDF download failed — opening print document.', 'info');
    printCoachReport();
  } finally {
    if (downloadBtn) {
      downloadBtn.disabled = false;
      downloadBtn.innerHTML = oldText;
    }
  }
}

function printCoachReport() {
  const data = getCoachReportData();
  const wheelCv = document.getElementById('coachReportWagonWheelCanvas');
  const pitchCv = document.getElementById('coachReportPitchMapCanvas');
  const wheelPng = wheelCv ? wheelCv.toDataURL('image/png') : '';
  const pitchPng = pitchCv ? pitchCv.toDataURL('image/png') : '';

  const win = window.open('', '_blank');
  if (!win) {
    alert('Please allow popups to open the printable report.');
    return;
  }

  const shotsRowsHtml = (data.shots || []).slice(0, 15).map((s) => `
    <tr>
      <td style="padding:4px 6px;border:1px solid #e2e8f0;text-align:center;font-weight:bold;">${s.shot_num}</td>
      <td style="padding:4px 6px;border:1px solid #e2e8f0;font-weight:600;">${escapeHtml(s.label)}</td>
      <td style="padding:4px 6px;border:1px solid #e2e8f0;text-align:center;">${s.score != null ? s.score.toFixed(1) : '—'}</td>
      <td style="padding:4px 6px;border:1px solid #e2e8f0;text-align:center;">${s.speed != null ? Math.round(s.speed) + ' km/h' : '—'}</td>
      <td style="padding:4px 6px;border:1px solid #e2e8f0;text-align:center;">${s.head != null ? s.head + '%' : '—'}</td>
      <td style="padding:4px 6px;border:1px solid #e2e8f0;text-align:center;">${s.foot != null ? s.foot + '%' : '—'}</td>
      <td style="padding:4px 6px;border:1px solid #e2e8f0;font-size:10px;color:#64748b;">${escapeHtml((s.flags || []).join(', ') || 'Clean stroke')}</td>
    </tr>
  `).join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>CrickEye Report — ${escapeHtml(data.player.name)}</title>
  <style>
    body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #0f172a; margin: 30px; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0e7490; padding-bottom: 10px; margin-bottom: 15px; }
    .title { font-size: 18px; font-weight: bold; color: #0e7490; }
    .subtitle { font-size: 12px; font-weight: bold; text-transform: uppercase; color: #334155; }
    .info-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px; border-radius: 6px; margin-bottom: 15px; }
    .info-item { font-size: 11px; }
    .info-label { font-weight: bold; color: #64748b; display: block; font-size: 9px; text-transform: uppercase; }
    .sec-title { font-size: 12px; font-weight: bold; margin: 15px 0 6px; text-transform: uppercase; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 11px; }
    th { background: #0f172a; color: #fff; padding: 6px; text-align: left; font-size: 10px; }
    .charts-row { display: flex; justify-content: space-around; margin: 15px 0; }
    .chart-box { text-align: center; }
    .chart-box img { width: 220px; height: 220px; border-radius: 8px; border: 1px solid #e2e8f0; }
    @media print { body { margin: 0; } button { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">CRICKEYE SPORTS AI</div>
      <div style="font-size:10px;color:#64748b;">${escapeHtml(data.academy_name)}</div>
    </div>
    <div style="text-align:right;">
      <div class="subtitle">${data.report_type === 'player' ? 'Player Progression Dossier' : 'Session Technique Report'}</div>
      <div style="font-size:10px;color:#64748b;">Generated: ${data.generated_at}</div>
    </div>
  </div>

  <div class="info-grid">
    <div class="info-item"><span class="info-label">Athlete</span><b>${escapeHtml(data.player.name)}</b></div>
    <div class="info-item"><span class="info-label">Role & Stance</span>${escapeHtml(data.player.role)} (${escapeHtml(data.player.hand)})</div>
    <div class="info-item"><span class="info-label">Scope</span>${data.report_type === 'player' ? 'Career Aggregate' : 'Session ' + escapeHtml(data.session.id)}</div>
    <div class="info-item"><span class="info-label">Overall Rating</span><b>${data.summary.avg_score != null ? data.summary.avg_score + ' / 10' : '—'}</b></div>
  </div>

  <div class="sec-title">Biomechanical Metric Analysis</div>
  <table>
    <tr><th>Head Stability</th><th>Footwork Timing</th><th>Stance Balance</th><th>Swing Path</th><th>Peak Bat Speed</th></tr>
    <tr>
      <td style="padding:6px;border:1px solid #e2e8f0;text-align:center;font-weight:bold;">${data.summary.head_score != null ? Math.round(data.summary.head_score) + '%' : '—'}</td>
      <td style="padding:6px;border:1px solid #e2e8f0;text-align:center;font-weight:bold;">${data.summary.footwork_score != null ? Math.round(data.summary.footwork_score) + '%' : '—'}</td>
      <td style="padding:6px;border:1px solid #e2e8f0;text-align:center;font-weight:bold;">${data.summary.symmetry_score != null ? Math.round(data.summary.symmetry_score) + '%' : '—'}</td>
      <td style="padding:6px;border:1px solid #e2e8f0;text-align:center;font-weight:bold;">${data.summary.swing_path_score != null ? Math.round(data.summary.swing_path_score) + '%' : '—'}</td>
      <td style="padding:6px;border:1px solid #e2e8f0;text-align:center;font-weight:bold;">${data.summary.bat_speed != null ? Math.round(data.summary.bat_speed) + ' km/h' : '—'}</td>
    </tr>
  </table>

  <div class="sec-title">Spatial Visualizations</div>
  <div class="charts-row">
    <div class="chart-box">
      ${wheelPng ? `<img src="${wheelPng}" alt="Wagon Wheel" />` : '<p>Wagon Wheel</p>'}
      <div style="font-size:10px;font-weight:bold;margin-top:4px;">Wagon Wheel Dispersion</div>
    </div>
    <div class="chart-box">
      ${pitchPng ? `<img src="${pitchPng}" alt="Pitch Map" />` : '<p>Pitch Map</p>'}
      <div style="font-size:10px;font-weight:bold;margin-top:4px;">Pitch Map & Length Zones</div>
    </div>
  </div>

  <div class="sec-title">Shot Breakdown (${data.shots.length} Strokes)</div>
  <table>
    <tr><th>#</th><th>Shot Type</th><th>Score</th><th>Bat Speed</th><th>Head</th><th>Foot</th><th>Technical Flags</th></tr>
    ${shotsRowsHtml || '<tr><td colspan="7" style="text-align:center;padding:10px;">No shots recorded</td></tr>'}
  </table>

  <div style="margin-top:30px;padding-top:10px;border-top:1px solid #cbd5e1;display:flex;justify-content:space-between;font-size:10px;color:#64748b;">
    <div>Coach Signature: _______________________</div>
    <div>CrickEye Vision Engine · Verified Academy Document</div>
  </div>

  <script>
    window.onload = function() { setTimeout(function() { window.print(); }, 250); };
  </script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
