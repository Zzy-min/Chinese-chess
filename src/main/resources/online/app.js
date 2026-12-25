const state = {
  bootstrap: null,
  me: null,
  lobby: null,
  room: null,
  game: null,
  profile: null,
  profileDashboard: null,
  analysis: null,
  analysisStep: 0,
  learnContent: null,
  learnCatalog: null,
  learnCatalogKey: '',
  learnCatalogLoading: false,
  learnCatalogError: '',
  learnCatalogRequestId: 0,
  learnDetails: {},
  learnDetailLoading: {},
  learnProgress: null,
  watchOverview: null,
  communityLeaderboard: null,
  watchFilters: {
    gameType: 'ALL',
    status: 'ALL'
  },
  communityTab: 'win',
  watchUpdatedAt: 0,
  authMode: 'login',
  authError: '',
  showAuthModal: false,
  status: '',
  selectedFrom: null,
  pendingMoveMarker: null,
  pendingMoveGameId: '',
  boardFitKey: '',
  boardRefitTimer: 0,
  learnPuzzleTheme: 'ALL',
  lobbySearch: {
    query: '',
    rooms: [],
    players: [],
    loading: false,
    error: ''
  },
  lobbySearchTimer: 0,
  lobbySearchRequestId: 0,
  lobbySearchComposing: false,
  leaderboardGameType: 'XIANGQI',
  boardPaneTab: 'board',
  boardTheme: 'wood',
  boardFlipped: false,
  expandedTutorialId: '',
  moveInFlight: false,
  moveRequestToken: 0,
  aiMoveHintText: '',
  aiMoveHintExpireAt: 0,
  aiMoveHintGameId: '',
  aiMoveHintMoveIndex: 0,
  practicePollTimeout: null,
  practicePollGameId: '',
  practicePollStartedAtMs: 0,
  practicePollInFlight: false,
  ws: null,
  wsRoomId: '',
  endGameModal: null,
  endGameModalShownKey: '',
  confirmModal: null,
  connectionStatus: 'connected',
  reconnectedNoticeTimer: 0,
  soundEnabled: readOnlineSoundEnabled(),
  audioUnlocked: false,
  lastMoveSoundGameId: '',
  lastMoveSoundIndex: 0,
  lastOpponentMoveNoticeGameId: '',
  lastOpponentMoveNoticeIndex: 0,
  lastFinishSoundKey: '',
  learnConfig: {
    gameType: 'XIANGQI',
    difficulty: 'MEDIUM',
    humanFirst: true,
    preferredEngine: 'PIKAFISH'
  },
  learnFilter: 'all',
  learnSearchQuery: '',
  learnSearchTimer: 0,
  learnSearchComposing: false,
  learnVisibleLimit: 0,
  learnVisibleKey: '',
  profileListLimits: { records: 6, inbox: 6, achievements: 6 },
  toasts: [],
  toastSeq: 0,
  actionBusy: '',
  actionBusyLabel: '',
  mobileQuickStartOpen: false,
  mobileQuickStartGameType: 'XIANGQI',
  nativeGameStateKey: '',
  routeLoading: {},
  routeLoadError: {},
  interactionError: '',
  interactionErrorExpireAt: 0,
  ruleAlert: null,
  boardCellCache: null
};

const API_BASE = '/online/api';
const WS_BASE = '/online/ws';
const WATCH_POLL_INTERVAL_MS = 10000;
const LEARN_SUB_ROUTES = ['tutorials', 'puzzles', 'practice'];
const ME_TABS = ['overview', 'records', 'study', 'inbox', 'achievements', 'settings', 'help'];
const PUZZLE_THEMES = ['ALL', 'TACTIC', 'MATE', 'POSITION', 'ENDGAME_FEN'];
const LEARN_PAGE_SIZE_MOBILE = 12;
const LEARN_PAGE_SIZE_DESKTOP = 24;
const PRACTICE_POLL_FAST_MS = 250;
const PRACTICE_POLL_SLOW_MS = 500;
const PRACTICE_POLL_FAST_WINDOW_MS = 2000;
const XIANGQI_ROWS = 10;
const XIANGQI_COLS = 9;
const GOMOKU_SIZE = 15;
const XIANGQI_MIN_CELL = 12;
const GOMOKU_MIN_CELL = 10;

const ONLINE_AUDIO_ASSET_VERSION = '20260515f';
const onlineMoveAudio = createOnlineAudio(`/assets/audio/move.wav?v=${ONLINE_AUDIO_ASSET_VERSION}`);
const onlineMateAudio = createOnlineAudio(`/assets/audio/mate.wav?v=${ONLINE_AUDIO_ASSET_VERSION}`);

const app = document.getElementById('app');
const routes = ['welcome', 'home', 'play', 'room', 'game', 'practice', 'analysis', 'learn', 'watch', 'community', 'me', 'not-found'];
const mobileLayoutMedia = window.matchMedia('(max-width: 768px)');

window.addEventListener('hashchange', render);
window.addEventListener('load', boot);
window.addEventListener('resize', () => fitBoardToViewport(currentRoute(), true));
window.addEventListener('offline', () => {
  const currentR = currentRoute();
  const isLobby = currentR.page === 'play' || currentR.page === 'home';
  const hasDesiredRoom = (currentR.page === 'room' && currentR.id) ||
    (currentR.page === 'game' && state.game && !state.game.isTraining);
  if (isLobby || hasDesiredRoom) {
    setConnectionStatus('offline');
  }
});
window.addEventListener('online', () => {
  const currentR = currentRoute();
  const isLobby = currentR.page === 'play' || currentR.page === 'home';
  const hasDesiredRoom = (currentR.page === 'room' && currentR.id) ||
    (currentR.page === 'game' && state.game && !state.game.isTraining);
  if (isLobby || hasDesiredRoom) {
    setConnectionStatus('reconnecting');
    syncRealtime(currentR);
  }
});
mobileLayoutMedia.addEventListener('change', render);
window.setInterval(() => {
  const route = currentRoute();
  tickLiveGameClock(route);
  if (route.page === 'watch') {
    maybePollWatchOverview();
  }
}, 250);

async function boot() {
  initOnlineAudio();
  await loadBootstrap();
  if (state.bootstrap && Object.prototype.hasOwnProperty.call(state.bootstrap, 'me')) {
    state.me = state.bootstrap.me || null;
    if (!state.me) {
      state.learnProgress = null;
      state.profileDashboard = null;
      state.profile = null;
    }
  } else {
    await loadMe();
  }
  if (state.me) {
    await Promise.all([loadProfilePreferences(), loadProfileDashboard(false)]);
  }
  render();
  notifyNative('appReady', { route: currentRoute().page });
}

function notifyNative(type, payload = {}) {
  try {
    if (window.QingQijuApp && typeof window.QingQijuApp.postMessage === 'function') {
      window.QingQijuApp.postMessage(JSON.stringify({ type, payload }));
      return true;
    }
  } catch (_) {
    // The web experience remains fully usable outside the Android shell.
  }
  return false;
}

function notifyNativeGameState(route) {
  const game = (route.page === 'game' || route.page === 'practice') ? state.game : null;
  const key = `${route.page}:${route.id || ''}:${game && game.status ? game.status : ''}`;
  if (key === state.nativeGameStateKey) return;
  state.nativeGameStateKey = key;
  notifyNative('gameStateChanged', {
    route: route.page,
    gameId: route.id || '',
    status: game && game.status ? game.status : ''
  });
}

async function loadBootstrap() {
  state.bootstrap = await fetchJson(`${API_BASE}/site/bootstrap`).catch(() => null);
}

async function loadMe() {
  state.me = await fetchJson(`${API_BASE}/auth/me`).catch(() => null);
  if (!state.me) {
    state.learnProgress = null;
    state.profileDashboard = null;
    state.profile = null;
  }
}

async function loadLearnContent({ filter = 'all', query = '', append = false, renderAfter = true } = {}) {
  const offset = append && state.learnCatalog ? (state.learnCatalog.items || []).length : 0;
  const limit = learnPageSize();
  const key = `${filter}|${query.trim().toLowerCase()}`;
  const requestId = state.learnCatalogRequestId + 1;
  state.learnCatalogRequestId = requestId;
  state.learnCatalogLoading = true;
  state.learnCatalogError = '';
  try {
    const data = await fetchJson(`${API_BASE}/learn/catalog?filter=${encodeURIComponent(filter)}&q=${encodeURIComponent(query.trim())}&offset=${offset}&limit=${limit}`);
    if (state.learnCatalogRequestId !== requestId) return;
    const previous = append && state.learnCatalogKey === key ? (state.learnCatalog.items || []) : [];
    const merged = [...previous, ...(data.items || [])].filter((item, index, items) =>
      items.findIndex(candidate => candidate.id === item.id) === index
    );
    state.learnCatalog = { ...data, items: merged };
    state.learnCatalogKey = key;
    state.learnContent = { recommendedPractice: data.recommendedPractice || [] };
  } catch (error) {
    if (state.learnCatalogRequestId !== requestId) return;
    state.learnCatalogError = error.message || '棋谱加载失败';
    if (!append) {
      state.learnCatalog = { items: [], total: 0, hasMore: false };
      state.learnCatalogKey = key;
    }
  } finally {
    if (state.learnCatalogRequestId === requestId) {
      state.learnCatalogLoading = false;
      if (renderAfter) render();
    }
  }
}

async function loadLearnItem(id) {
  if (!id) return null;
  if (state.learnDetails[id]) return state.learnDetails[id];
  if (state.learnDetailLoading[id]) return state.learnDetailLoading[id];
  const request = fetchJson(`${API_BASE}/learn/items/${encodeURIComponent(id)}`)
    .then(item => {
      state.learnDetails[id] = item;
      return item;
    })
    .finally(() => {
      delete state.learnDetailLoading[id];
    });
  state.learnDetailLoading[id] = request;
  return request;
}

async function loadLearnProgress() {
  if (!state.me) {
    state.learnProgress = null;
    render();
    return;
  }
  state.learnProgress = await fetchJson(`${API_BASE}/learn/progress`).catch(() => ({ tutorialsCompleted: [], puzzlesCompleted: [] }));
  render();
}

async function loadWatchOverview(renderAfter = true) {
  state.watchOverview = await fetchJson(`${API_BASE}/watch/overview`).catch(() => ({ publicRooms: [], replayGames: [], archivedGames: [] }));
  state.watchUpdatedAt = Date.now();
  if (renderAfter) {
    render();
  }
}

async function loadCommunityLeaderboard() {
  if (state._loadingLeaderboard) {
    return;
  }
  state._loadingLeaderboard = true;
  try {
    state.communityLeaderboard = await fetchJson(`${API_BASE}/community/leaderboard`).catch(() => ({
      winBoard: [],
      activityBoard: [],
      byGameType: {}
    }));
  } finally {
    state._loadingLeaderboard = false;
  }
  render();
}

function resetLobbySearch(renderAfter = false) {
  state.lobbySearch = {
    query: '',
    rooms: [],
    players: [],
    loading: false,
    error: ''
  };
  state.lobbySearchRequestId += 1;
  if (state.lobbySearchTimer) {
    window.clearTimeout(state.lobbySearchTimer);
    state.lobbySearchTimer = 0;
  }
  if (renderAfter) {
    render();
  }
}

async function loadLobbySearch(query, renderAfter = true) {
  query = (query || '').trim();
  state.lobbySearch.query = query;
  if (!query) {
    resetLobbySearch(renderAfter);
    return;
  }
  const requestId = state.lobbySearchRequestId + 1;
  state.lobbySearchRequestId = requestId;
  state.lobbySearch.loading = true;
  state.lobbySearch.error = '';
  if (renderAfter) {
    render();
  }
  try {
    const res = await fetchJson(`${API_BASE}/lobby/search?q=${encodeURIComponent(query)}`);
    if (state.lobbySearchRequestId === requestId) {
      state.lobbySearch.rooms = res.rooms || [];
      state.lobbySearch.players = res.players || [];
      state.lobbySearch.loading = false;
      if (renderAfter) {
        render();
      }
    }
  } catch (err) {
    if (state.lobbySearchRequestId === requestId) {
      state.lobbySearch.loading = false;
      state.lobbySearch.error = '搜索失败，请稍后重试。';
      if (renderAfter) {
        render();
      }
    }
  }
}

function maybePollWatchOverview() {
  const now = Date.now();
  if (now - (state.watchUpdatedAt || 0) < WATCH_POLL_INTERVAL_MS) {
    return;
  }
  loadWatchOverview(true);
}

function currentRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  if (!raw) {
    return {
      page: 'home',
      id: '',
      leaf: '',
      learnTab: '',
      meTab: '',
      puzzleTheme: resolvePuzzleTheme(state.learnPuzzleTheme),
      raw: ''
    };
  }
  const parts = raw.split('/');
  const isKnown = routes.includes(parts[0]);
  const page = isKnown ? parts[0] : 'not-found';
  let id = isKnown ? (parts[1] || '') : raw;
  if (page === 'learn' && !id) {
    id = 'puzzles';
  }
  const learnTab = page === 'learn' ? resolveLearnSubRoute(id || 'puzzles') : '';
  const meTab = page === 'me' ? resolveMeTab(id || 'overview') : '';
  if (page === 'me' && !id) {
    id = 'overview';
  }
  const puzzleTheme = page === 'learn' && learnTab === 'puzzles'
    ? resolvePuzzleTheme(parts[2] || 'ALL')
    : resolvePuzzleTheme(state.learnPuzzleTheme);
  return {
    page: page,
    id: id,
    leaf: parts[2] || '',
    learnTab: learnTab,
    meTab: meTab,
    puzzleTheme: puzzleTheme,
    raw: raw
  };
}

function resolveMeTab(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return ME_TABS.includes(normalized) ? normalized : 'overview';
}

function navTo(path) {
  location.hash = path;
}

function showToast(message, type = 'info', durationMs = 2800) {
  const text = String(message || '').trim();
  if (!text) return;
  const id = ++state.toastSeq;
  let list = state.toasts || [];
  if (type === 'move') {
    list = list.filter(item => item.type !== 'move');
  }
  state.toasts = [...list.slice(-4), { id, text, type: type || 'info' }];
  patchToastHost();
  const duration = type === 'move' ? Math.min(durationMs || 2400, 2400) : Math.max(1200, durationMs || 2800);
  window.setTimeout(() => {
    state.toasts = (state.toasts || []).filter(item => item.id !== id);
    patchToastHost();
  }, duration);
}

function patchToastHost() {
  let host = document.getElementById('toastHost');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toastHost';
    host.className = 'toastHost';
    host.setAttribute('aria-live', 'polite');
    host.setAttribute('aria-relevant', 'additions text');
    document.body.appendChild(host);
  }
  if (!host.dataset.boundToastClick) {
    host.dataset.boundToastClick = '1';
    host.addEventListener('click', (e) => {
      const toastEl = e.target.closest('.toast');
      if (toastEl && toastEl.dataset.toastId) {
        const id = Number(toastEl.dataset.toastId);
        state.toasts = (state.toasts || []).filter(item => item.id !== id);
        patchToastHost();
      }
    });
  }
  host.innerHTML = (state.toasts || []).map(item => `
    <div class="toast toast--${escapeHtml(item.type || 'info')}" role="status" data-toast-id="${item.id}" title="点击关闭">${escapeHtml(item.text)}</div>
  `).join('');
}

function setConnectionStatus(status) {
  if (state.connectionStatus === status) return;
  state.connectionStatus = status;
  patchConnectionBanner();
}

function renderConnectionBannerHtml() {
  const s = state.connectionStatus;
  if (s === 'reconnecting') {
    return `<div class="connBanner connBanner--reconnecting" role="alert"><span class="connDot"></span><span>连接中断，正在重连…</span></div>`;
  }
  if (s === 'offline') {
    return `<div class="connBanner connBanner--offline" role="alert"><span class="connDot"></span><span>网络已离线，等待网络恢复…</span></div>`;
  }
  if (s === 'reconnected') {
    return `<div class="connBanner connBanner--reconnected" role="status"><span class="connDot"></span><span>已恢复连接</span></div>`;
  }
  return '';
}

function patchConnectionBanner() {
  let host = document.getElementById('connBannerHost');
  if (!host) {
    host = document.createElement('div');
    host.id = 'connBannerHost';
    host.className = 'connBannerHost';
    document.body.appendChild(host);
  }
  host.innerHTML = renderConnectionBannerHtml();
}

function showConfirmModal({ title = '操作确认', message = '', confirmText = '确定', cancelText = '取消', danger = false }) {
  return new Promise(resolve => {
    state.confirmModal = {
      title,
      message,
      confirmText,
      cancelText,
      danger,
      resolve
    };
    render();
  });
}

function renderConfirmModal() {
  if (!state.confirmModal) return '';
  const modal = state.confirmModal;
  return `
    <div class="confirmOverlay endGameOverlay" data-action="cancel-confirm">
      <div class="confirmCard endGameCard" role="dialog" aria-modal="true" aria-label="${escapeHtml(modal.title)}" data-confirm-card>
        <div class="confirmHeader">
          <span class="confirmIcon">${modal.danger ? '⚠️' : '♟️'}</span>
          <h3>${escapeHtml(modal.title)}</h3>
        </div>
        <p class="confirmMessage">${escapeHtml(modal.message)}</p>
        <div class="roomRow confirmActions">
          <button type="button" class="ghost" data-action="cancel-confirm">${escapeHtml(modal.cancelText)}</button>
          <button type="button" class="btn ${modal.danger ? 'danger' : ''}" data-action="ok-confirm">${escapeHtml(modal.confirmText)}</button>
        </div>
      </div>
    </div>
  `;
}

function getRouteError(type, id) {
  const key = `${type}:${id || ''}`;
  return (state.routeLoadError && state.routeLoadError[key]) || null;
}

function clearRouteError(type, id) {
  if (!state.routeLoadError) return;
  if (type && id) {
    delete state.routeLoadError[`${type}:${id}`];
    if (state.routeLoading) delete state.routeLoading[`${type}:${id}`];
  } else {
    state.routeLoadError = {};
    state.routeLoading = {};
  }
}

function renderRouteErrorPanel({ badge, title, message, backNav, backText, actionNav, actionText, retryType, retryId, showAuth }) {
  return `
    <section class="panel routeErrorPanel">
      <div class="routeErrorCard">
        <div class="routeErrorIcon">♟️</div>
        <div class="routeErrorBadge">${escapeHtml(badge || '404 错误')}</div>
        <h2 class="sectionTitle">${escapeHtml(title || '页面不存在')}</h2>
        <p class="muted">${escapeHtml(message || '请求的资源未找到或已失效。')}</p>
        <div class="roomRow routeErrorActions">
          ${showAuth ? '<button class="btn btn-red" data-action="show-auth">立即登录</button>' : ''}
          <button class="btn" data-nav="${escapeHtml(backNav || 'play')}">${escapeHtml(backText || '返回对局大厅')}</button>
          ${actionNav ? `<button class="ghost" data-nav="${escapeHtml(actionNav)}">${escapeHtml(actionText || '前往')}</button>` : ''}
          ${retryType && retryId ? `<button class="ghost" data-action="retry-route" data-retry-type="${escapeHtml(retryType)}" data-retry-id="${escapeHtml(retryId)}">重新加载</button>` : ''}
        </div>
      </div>
    </section>
  `;
}

function translateInteractionError(raw) {
  if (!raw) return '';
  const text = String(raw).trim();
  const lower = text.toLowerCase();
  if (text.includes('三三禁手')) {
    return '触发「三三禁手」：黑棋禁止一子同时形成两个活三';
  }
  if (text.includes('四四禁手')) {
    return '触发「四四禁手」：黑棋禁止一子同时形成两个四（活四或冲四）';
  }
  if (text.includes('长连禁手')) {
    return '触发「长连禁手」：黑棋禁止形成六子及以上的长连';
  }
  if (lower.includes('illegal move') || lower === 'illegal move') {
    return '非法走子：该步走法不符合规则（请注意别马腿、象不过河或将帅照面）';
  }
  if (lower.includes('not your turn') || lower === 'not your turn') {
    return '尚未轮到你走子，请等待对手行动';
  }
  if (lower.includes('game already finished') || lower === 'game already finished') {
    return '当前对局已结束';
  }
  if (lower.includes('room is full') || lower === 'room is full') {
    return '房间已满员，无法加入';
  }
  if (lower.includes('invalid credentials')) {
    return '用户名或密码不正确';
  }
  return text;
}

function parseRuleAlertFromError(game, payload, rawError) {
  if (!rawError) return null;
  const text = String(rawError).trim();
  const gameId = game && game.gameId ? game.gameId : '';
  const targetCell = payload && Number.isInteger(payload.toRow) && Number.isInteger(payload.toCol)
    ? { row: payload.toRow, col: payload.toCol }
    : (payload && Number.isInteger(payload.row) && Number.isInteger(payload.col)
      ? { row: payload.row, col: payload.col }
      : null);

  if (text.includes('三三禁手')) {
    return { title: '三三禁手', detail: '黑棋禁止一子同时形成两个活三，请改选其他落点。', level: 'forbidden', gameId, cell: targetCell, blockerCell: null };
  }
  if (text.includes('四四禁手')) {
    return { title: '四四禁手', detail: '黑棋禁止一子同时形成两个四（活四或冲四），请改选其他落点。', level: 'forbidden', gameId, cell: targetCell, blockerCell: null };
  }
  if (text.includes('长连禁手')) {
    return { title: '长连禁手', detail: '黑棋禁止形成六子及以上的长连，请改选其他落点。', level: 'forbidden', gameId, cell: targetCell, blockerCell: null };
  }

  let blockerCell = null;
  if (text.includes('蹩马腿') && payload && Number.isInteger(payload.fromRow) && Number.isInteger(payload.toRow)) {
    const dRow = Math.abs(payload.toRow - payload.fromRow);
    const dCol = Math.abs(payload.toCol - payload.fromCol);
    if (dRow === 2 && dCol === 1) {
      blockerCell = { row: payload.fromRow + (payload.toRow > payload.fromRow ? 1 : -1), col: payload.fromCol };
    } else if (dRow === 1 && dCol === 2) {
      blockerCell = { row: payload.fromRow, col: payload.fromCol + (payload.toCol > payload.fromCol ? 1 : -1) };
    }
    return { title: '蹩马腿', detail: '马腿处有棋子阻挡，无法跳向该位置。', level: 'rule', gameId, cell: targetCell, blockerCell };
  }
  if (text.includes('塞象眼') && payload && Number.isInteger(payload.fromRow) && Number.isInteger(payload.toRow)) {
    blockerCell = { row: Math.trunc((payload.fromRow + payload.toRow) / 2), col: Math.trunc((payload.fromCol + payload.toCol) / 2) };
    return { title: '塞象眼', detail: '象眼处有棋子阻挡，相/象无法飞过。', level: 'rule', gameId, cell: targetCell, blockerCell };
  }

  const xiangqiRules = [
    ['象不过河', '相/象只能在己方半场活动，不能越过楚河汉界。', 'rule'],
    ['将帅照面', '两方将帅不可在同一直线上直接面对。', 'rule'],
    ['必须应将', '当前正被将军，此步未能解除将军状态，请先应将。', 'check'],
    ['不能送将', '走此步后己方将帅将被将军，不能送将。', 'rule'],
    ['炮隔山打牛', '炮吃子时中间必须恰好隔一个棋子（炮架）。', 'rule'],
    ['炮行不越子', '炮不吃子时路径上不能有棋子阻挡。', 'rule'],
    ['车行不越子', '车行进路径上不能有棋子阻挡。', 'rule'],
    ['兵卒不退', '兵/卒只能前进或过河后横走，不能后退。', 'rule'],
    ['未过河兵卒', '兵/卒过河前只能直行前进，不能横走。', 'rule'],
    ['九宫限制', '将/帅与仕/士只能在己方九宫格内活动。', 'rule'],
    ['车走直线', '车只能沿直线横行或竖行。', 'rule'],
    ['马走日字', '马只能沿日字对角线跳跃。', 'rule'],
    ['相/象走田字', '相/象只能沿田字对角线移动。', 'rule'],
    ['仕/士走斜线', '仕/士每次只能沿九宫斜线走一格。', 'rule'],
    ['将/帅步幅限制', '将/帅每次只能横走或竖走一格。', 'rule'],
    ['炮走直线', '炮只能沿直线横行或竖行。', 'rule'],
    ['兵/卒步幅限制', '兵/卒每次只能移动一格。', 'rule'],
    ['不能吃己方棋子', '目标位置已有己方棋子，不能吃己方棋子。', 'rule']
  ];
  for (const [key, detail, level] of xiangqiRules) {
    if (text.includes(key)) {
      return { title: key, detail, level, gameId, cell: targetCell, blockerCell: null };
    }
  }
  const genericRule = text.match(/触发「([^」]+)」(?:规则)?[：:]?\s*(.*)/);
  if (genericRule) {
    const title = genericRule[1].trim();
    const detail = (genericRule[2] || '').trim() || text;
    const level = title.includes('禁手') ? 'forbidden' : (title.includes('应将') || title.includes('将军') ? 'check' : 'rule');
    return { title, detail, level, gameId, cell: targetCell, blockerCell: null };
  }
  return null;
}

function setRuleAlert(alertObj, durationMs = 4200, options = {}) {
  if (!alertObj) return;
  const safeDuration = Math.max(2400, durationMs);
  const expireAt = Date.now() + safeDuration;
  state.ruleAlert = Object.assign({}, alertObj, { expireAt });
  if (options.refresh !== false) {
    refreshLiveRuleAlert();
    refreshLiveBoardSurface();
  }
  window.setTimeout(() => {
    if (state.ruleAlert && state.ruleAlert.expireAt === expireAt) {
      state.ruleAlert = null;
      refreshLiveRuleAlert();
      refreshLiveBoardSurface();
    }
  }, safeDuration + 60);
}

function clearRuleAlert() {
  const hadAlert = !!state.ruleAlert;
  state.ruleAlert = null;
  if (state.interactionError) {
    state.interactionError = '';
    state.interactionErrorExpireAt = 0;
  }
  if (!hadAlert) return;
  refreshLiveRuleAlert();
  refreshLiveBoardSurface();
  refreshLiveStatusLine();
}

function activeRuleAlert(game) {
  const alertObj = state.ruleAlert;
  if (!alertObj || Date.now() >= alertObj.expireAt) {
    return null;
  }
  if (game && alertObj.gameId && game.gameId !== alertObj.gameId) {
    return null;
  }
  return alertObj;
}

function renderRuleAlertBanner(game) {
  if (!game) return '';
  const alertObj = activeRuleAlert(game);
  if (alertObj) {
    const levelClass = alertObj.level === 'check'
      ? 'is-check'
      : (alertObj.level === 'forbidden' ? 'is-forbidden' : (alertObj.level === 'tactic' ? 'is-tactic' : 'is-rule'));
    return `
      <div class="ruleAlertBanner ${levelClass}" data-rule-alert-banner role="status">
        <span class="ruleAlertBadge">${escapeHtml(alertObj.title)}</span>
        <span class="ruleAlertText">${escapeHtml(alertObj.detail)}</span>
        <button type="button" class="ruleAlertClose" data-action="dismiss-rule-alert" aria-label="关闭提醒">×</button>
      </div>
    `;
  }
  if (game.gameType === 'XIANGQI' && game.status === 'PLAYING' && game.inCheckSide) {
    const tactic = game.checkTactic ? String(game.checkTactic).trim() : '将军';
    const text = onlineCheckNotice(game) || '将军！请立即应将';
    return `
      <div class="ruleAlertBanner is-check" data-rule-alert-banner role="status">
        <span class="ruleAlertBadge">${escapeHtml(tactic)}</span>
        <span class="ruleAlertText">${escapeHtml(text)}</span>
      </div>
    `;
  }
  const reason = String(game.terminationReason || '').trim().toUpperCase();
  const resultText = String(game.resultText || '').trim();
  if (game.gameType === 'XIANGQI' && game.status === 'FINISHED') {
    if (game.checkTactic === '绝杀' || reason === 'CHECKMATE' || resultText.includes('将死') || resultText.includes('绝杀')) {
      return `
        <div class="ruleAlertBanner is-check" data-rule-alert-banner role="status">
          <span class="ruleAlertBadge">绝杀</span>
          <span class="ruleAlertText">${escapeHtml(formatGameResultText(game) || '绝杀分胜负')}</span>
        </div>
      `;
    }
    if (reason === 'STALEMATE' || resultText.includes('困毙')) {
      return `
        <div class="ruleAlertBanner is-check" data-rule-alert-banner role="status">
          <span class="ruleAlertBadge">困毙</span>
          <span class="ruleAlertText">${escapeHtml(formatGameResultText(game) || '困毙分胜负')}</span>
        </div>
      `;
    }
    if (reason === 'REPETITION' || reason === 'PERPETUAL_CHECK' || resultText.includes('长将') || resultText.includes('长捉') || resultText.includes('不变作和') || resultText.includes('60回合') || resultText.includes('三次重复')) {
      const badge = (reason === 'PERPETUAL_CHECK' || resultText.includes('长将')) ? '长将' : '判和';
      return `
        <div class="ruleAlertBanner is-tactic" data-rule-alert-banner role="status">
          <span class="ruleAlertBadge">${badge}</span>
          <span class="ruleAlertText">${escapeHtml(formatGameResultText(game) || '对局结束')}</span>
        </div>
      `;
    }
  }
  if (game.gameType === 'GOMOKU'
    && game.status === 'FINISHED'
    && game.winnerSide
    && !['RESIGN', 'RESIGNED', 'RESIGNATION', 'TIMEOUT', 'ABANDON', 'DISCONNECT'].includes(reason)) {
    return `
      <div class="ruleAlertBanner is-tactic" data-rule-alert-banner role="status">
        <span class="ruleAlertBadge">五子连珠</span>
        <span class="ruleAlertText">${escapeHtml(formatGameResultText(game) || '五子连珠胜出')}</span>
      </div>
    `;
  }
  return '';
}

function refreshLiveRuleAlert(route = currentRoute()) {
  if (!state.game || !isBoardRoutePage(route.page)) {
    return false;
  }
  const host = document.querySelector('[data-live-rule-alert]');
  if (!host) {
    return false;
  }
  host.innerHTML = renderRuleAlertBanner(state.game);
  return true;
}

function setBoardInteractionError(message, durationMs = 2600, options = {}) {
  const text = translateInteractionError(message);
  if (!text) return;
  const safeDuration = Math.max(2000, durationMs);
  const shouldToast = options.toast !== false;
  const shouldRefreshStatus = options.refreshStatus !== false;
  state.interactionError = text;
  state.interactionErrorExpireAt = Date.now() + safeDuration;
  state.status = text;
  if (shouldToast) {
    showToast(text, 'warning', safeDuration);
  }
  if (shouldRefreshStatus) {
    refreshLiveStatusLine();
  }
  window.setTimeout(() => {
    if (Date.now() >= state.interactionErrorExpireAt) {
      state.interactionError = '';
      refreshLiveStatusLine();
    }
  }, safeDuration + 50);
}

function isActionBusy(key) {
  return !!state.actionBusy && (!key || state.actionBusy === key);
}

async function withActionBusy(key, label, work) {
  if (state.actionBusy) {
    showToast(state.actionBusyLabel ? `请稍候：${state.actionBusyLabel}` : '操作进行中，请稍候…', 'info', 1600);
    return null;
  }
  state.actionBusy = key;
  state.actionBusyLabel = label || '处理中';
  patchBusyButtons();
  try {
    return await work();
  } finally {
    if (state.actionBusy === key) {
      state.actionBusy = '';
      state.actionBusyLabel = '';
      patchBusyButtons();
    }
  }
}

function patchBusyButtons() {
  document.querySelectorAll('[data-action]').forEach(el => {
    const action = el.getAttribute('data-action') || '';
    const busyKeys = (el.getAttribute('data-busy-key') || action).split(',').map(s => s.trim()).filter(Boolean);
    const busy = state.actionBusy && busyKeys.includes(state.actionBusy);
    if (busy) {
      el.classList.add('is-busy');
      el.setAttribute('aria-busy', 'true');
      if ('disabled' in el) el.disabled = true;
    } else if (el.classList.contains('is-busy')) {
      el.classList.remove('is-busy');
      el.removeAttribute('aria-busy');
      if ('disabled' in el && !el.hasAttribute('data-keep-disabled')) el.disabled = false;
    }
  });
  const bar = document.getElementById('actionBusyBar');
  if (state.actionBusy && state.actionBusyLabel) {
    if (!bar) {
      const next = document.createElement('div');
      next.id = 'actionBusyBar';
      next.className = 'actionBusyBar';
      next.setAttribute('role', 'status');
      next.setAttribute('aria-live', 'polite');
      next.textContent = state.actionBusyLabel;
      document.body.appendChild(next);
    } else {
      bar.textContent = state.actionBusyLabel;
      bar.hidden = false;
    }
  } else if (bar) {
    bar.hidden = true;
  }
}

function openAuthModal(message) {
  state.showAuthModal = true;
  state.authError = message || state.authError || '';
  render();
  window.requestAnimationFrame(() => {
    const input = document.getElementById('authUsername');
    if (input) input.focus();
  });
}

function closeAuthModal() {
  if (!state.showAuthModal) return;
  state.showAuthModal = false;
  state.authError = '';
  render();
}

function render() {
  if (/^#\/?help(?:\/|$)/.test(location.hash)) {
    location.replace('#/me/help');
    return;
  }
  const route = currentRoute();
  if (state.endGameModal) {
    const modalGameId = state.endGameModal.game && state.endGameModal.game.gameId;
    if ((route.page !== 'game' && route.page !== 'practice') || (route.id && modalGameId && modalGameId !== route.id)) {
      state.endGameModal = null;
    }
  }
  const isBoardRoute = isBoardRoutePage(route.page);
  const isMobileBoardRoute = isBoardRoute && isMobileLayout();
  document.body.classList.toggle('mobile-board-route', isMobileBoardRoute);
  document.documentElement.classList.toggle('mobile-board-route', isMobileBoardRoute);
  document.body.classList.toggle('board-route', isBoardRoute);
  document.documentElement.classList.toggle('board-route', isBoardRoute);
  if (!isBoardRoute && state.boardPaneTab !== 'board') {
    state.boardPaneTab = 'board';
  }
  const siteClasses = ['site', `route-${route.page}`];
  if (isMobileLayout()) {
    siteClasses.push('is-mobile-layout');
  }
  if (isBoardRoute) {
    siteClasses.push('is-board-route', `mobile-pane-${state.boardPaneTab}`);
  }
  if (route.page === 'practice') {
    siteClasses.push('route-practice-locked');
  }
  if (state.actionBusy) {
    siteClasses.push('is-action-busy');
  }
  app.innerHTML = `
    <div class="${siteClasses.join(' ')}">
      ${renderTopbar(route.page)}
      <main class="shell" id="mainContent">
        ${renderPage(route)}
      </main>
      ${renderBottomNav(route.page)}
      <div data-live-rule-alert>${isBoardRoutePage(route.page) ? renderRuleAlertBanner(state.game) : ''}</div>
      ${renderGameEndModal()}
      ${renderConfirmModal()}
      ${shouldShowAuthOverlay(route) ? renderAuthOverlay() : ''}
    </div>
  `;
  bindCommon(route);
  notifyNativeGameState(route);
  syncRealtime(route);
  syncPracticePolling(route);
  fitBoardToViewport(route, false);
  patchToastHost();
  patchConnectionBanner();
  patchBusyButtons();
  if (shouldShowAuthOverlay(route)) {
    window.requestAnimationFrame(() => {
      const input = document.getElementById('authUsername');
      if (input && document.activeElement === document.body) input.focus();
    });
  }
}

function applyBoardFitNow(route = currentRoute(), force = false) {
  const host = document.querySelector('.boardPane .boardHost');
  const board = host ? host.querySelector('.xiangqiBoard, .gomokuBoard') : null;
  if (!host || !board) {
    state.boardFitKey = '';
    queueBoardRefit(route);
    return false;
  }
  const boardType = board.classList.contains('xiangqiBoard') ? 'XIANGQI' : 'GOMOKU';
  const cssVar = boardType === 'XIANGQI' ? '--xi-cell-size' : '--go-cell-size';
  const contextId = route.page === 'analysis'
    ? ((state.analysis && state.analysis.gameId) || route.id || '')
    : ((state.game && state.game.gameId) || route.id || '');
  const layoutKey = `${route.page}|${contextId}|${boardType}|${window.innerWidth}x${window.innerHeight}|${state.boardPaneTab}`;

  if (!force && state.boardCellCache && state.boardCellCache.key === layoutKey && state.boardCellCache.cell > 0) {
    board.style.setProperty(cssVar, `${state.boardCellCache.cell}px`, 'important');
    board.setAttribute('data-fit-key', layoutKey);
    state.boardFitKey = layoutKey;
    return true;
  }

  const measured = measureBoardHostSpace(host);
  const availableWidth = Math.floor(measured.availableWidth);
  const availableHeight = Math.floor(measured.availableHeight);
  if (availableWidth <= 0 || availableHeight <= 0) {
    state.boardFitKey = '';
    queueBoardRefit(route);
    return false;
  }

  const finalCell = boardType === 'XIANGQI'
    ? fitXiangqiBoardToHost(board, host, measured)
    : fitGomokuBoardToHost(board, host, measured);
  if (Number.isFinite(finalCell) && finalCell > 0) {
    state.boardCellCache = { key: layoutKey, cssVar, cell: finalCell };
  }
  board.setAttribute('data-fit-key', layoutKey);
  state.boardFitKey = layoutKey;
  return true;
}

function fitBoardToViewport(route = currentRoute(), force = false) {
  if (!isBoardFitRoute(route)) {
    state.boardFitKey = '';
    state.boardCellCache = null;
    return;
  }
  if (force) {
    state.boardCellCache = null;
  }
  if (applyBoardFitNow(route, force)) {
    return;
  }
  window.requestAnimationFrame(() => {
    applyBoardFitNow(route, force);
  });
}

function queueBoardRefit(route) {
  if (state.boardRefitTimer) {
    return;
  }
  if (!isBoardFitRoute(route)) {
    return;
  }
  const routeKey = `${route.page}|${route.id || ''}|${route.leaf || ''}|${state.boardPaneTab}`;
  state.boardRefitTimer = window.setTimeout(() => {
    state.boardRefitTimer = 0;
    const latest = currentRoute();
    const latestKey = `${latest.page}|${latest.id || ''}|${latest.leaf || ''}|${state.boardPaneTab}`;
    if (latestKey !== routeKey || !isBoardFitRoute(latest)) {
      return;
    }
    fitBoardToViewport(latest, true);
  }, 140);
}

function isBoardFitRoute(route) {
  return !!route && (route.page === 'game' || route.page === 'practice' || route.page === 'analysis');
}

function fitXiangqiBoardToHost(board, host, measured = null) {
  return fitBoardToHost({
    board,
    host,
    measured,
    cssVar: '--xi-cell-size',
    cols: XIANGQI_COLS,
    rows: XIANGQI_ROWS,
    fallbackCell: 36,
    minCell: XIANGQI_MIN_CELL
  });
}

function fitGomokuBoardToHost(board, host, measured = null) {
  return fitBoardToHost({
    board,
    host,
    measured,
    cssVar: '--go-cell-size',
    cols: GOMOKU_SIZE,
    rows: GOMOKU_SIZE,
    fallbackCell: 24,
    minCell: GOMOKU_MIN_CELL
  });
}

function fitBoardToHost({ board, host, measured, cssVar, cols, rows, fallbackCell, minCell }) {
  board.style.removeProperty(cssVar);
  const baseCell = readBoardCellBase(board, cssVar, fallbackCell);
  const chrome = boardChromeSize(board);
  const availableWidth = Math.max(0, measured && Number.isFinite(measured.availableWidth)
    ? measured.availableWidth
    : (host.clientWidth - 2));
  const availableHeight = Math.max(0, measured && Number.isFinite(measured.availableHeight)
    ? measured.availableHeight
    : (host.clientHeight - 2));
  const byWidth = Math.floor((availableWidth - chrome.width) / cols);
  const byHeight = Math.floor((availableHeight - chrome.height) / rows);
  const targetCell = Math.max(minCell, Math.min(Math.floor(baseCell), byWidth, byHeight));
  const initialCell = Number.isFinite(targetCell) && targetCell > 0 ? targetCell : minCell;
  board.style.setProperty(cssVar, `${initialCell}px`, 'important');
  return shrinkBoardToHost(board, cssVar, minCell, initialCell, availableWidth, availableHeight);
}

function readBoardCellBase(board, cssVar, fallbackCell) {
  const inlineValue = parseFloat(board.style.getPropertyValue(cssVar));
  if (Number.isFinite(inlineValue) && inlineValue > 0) {
    return inlineValue;
  }
  const computedValue = parseFloat(getComputedStyle(board).getPropertyValue(cssVar));
  if (Number.isFinite(computedValue) && computedValue > 0) {
    return computedValue;
  }
  return fallbackCell;
}

function boardChromeSize(board) {
  const styles = getComputedStyle(board);
  return {
    width: px(styles.paddingLeft) + px(styles.paddingRight) + px(styles.borderLeftWidth) + px(styles.borderRightWidth),
    height: px(styles.paddingTop) + px(styles.paddingBottom) + px(styles.borderTopWidth) + px(styles.borderBottomWidth)
  };
}

function px(value) {
  const num = parseFloat(value);
  return Number.isFinite(num) ? num : 0;
}

function shrinkBoardToHost(board, cssVar, minCell, startCell, limitWidth, limitHeight) {
  let cell = startCell;
  while (cell > minCell && (board.offsetWidth > limitWidth || board.offsetHeight > limitHeight)) {
    cell -= 1;
    board.style.setProperty(cssVar, `${cell}px`, 'important');
  }
  return cell;
}

function measureBoardHostSpace(host) {
  const fallbackRect = host.getBoundingClientRect();
  const fallbackWidth = Math.max(0, (host.clientWidth || fallbackRect.width) - 2);
  const fallbackHeight = Math.max(0, (host.clientHeight || fallbackRect.height) - 2);
  const pane = host.closest('.boardPane');
  const paneRect = pane ? pane.getBoundingClientRect() : null;
  const viewportHeight = (window.visualViewport && Number.isFinite(window.visualViewport.height))
    ? window.visualViewport.height
    : window.innerHeight;
  const viewportWidth = (window.visualViewport && Number.isFinite(window.visualViewport.width))
    ? window.visualViewport.width
    : window.innerWidth;
  // Use viewportHeight rather than auto-sized paneRect.bottom so re-fitting
  // never creates a ratcheting shrink feedback loop against the board's own height.
  const visibleBottom = viewportHeight;
  const visibleRight = tightestPositive([
    viewportWidth,
    paneRect ? paneRect.right : 0
  ], viewportWidth);

  let belowHostSpace = 0;
  if (isMobileLayout()) {
    if (pane) {
      const siblingsBelow = Array.from(pane.children).filter((child) => {
        return child !== host && (child.getBoundingClientRect().top >= fallbackRect.top);
      });
      belowHostSpace += siblingsBelow.reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
    }
    const desk = host.closest('.boardDesk');
    if (desk) {
      const deskSiblings = Array.from(desk.children).filter((child) => child !== pane && (child.getBoundingClientRect().top >= fallbackRect.bottom - 4));
      belowHostSpace += deskSiblings.reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
      const deskStyle = getComputedStyle(desk);
      belowHostSpace += parseFloat(deskStyle.rowGap || deskStyle.gap) || 0;
    }
    const boardPage = host.closest('.boardPage');
    if (boardPage) {
      const pageStyle = getComputedStyle(boardPage);
      belowHostSpace += parseFloat(pageStyle.paddingBottom) || 8;
    } else {
      belowHostSpace += 12;
    }
    // Safety buffer on mobile to guarantee players and actions remain 100% visible
    belowHostSpace = Math.max(belowHostSpace, 76);
  } else {
    if (pane) {
      const siblingsBelow = Array.from(pane.children).filter((child) => {
        return child !== host && (child.getBoundingClientRect().top >= fallbackRect.top);
      });
      belowHostSpace += siblingsBelow.reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
    }
  }

  const viewportLimitedHeight = Math.max(0, visibleBottom - Math.max(0, fallbackRect.top) - belowHostSpace - 2);
  const viewportLimitedWidth = Math.max(0, visibleRight - Math.max(0, fallbackRect.left) - 2);

  let preferredWidth = host.clientWidth || fallbackRect.width;
  if (pane) {
    preferredWidth = host.clientWidth || pane.clientWidth || fallbackRect.width;
  }
  const paneLimitedWidth = Math.max(0, preferredWidth - 2);
  return {
    availableWidth: tightestPositive([paneLimitedWidth, viewportLimitedWidth], fallbackWidth),
    availableHeight: tightestPositive([viewportLimitedHeight], fallbackHeight)
  };
}

function tightestPositive(values, fallback) {
  const valid = values.filter((value) => Number.isFinite(value) && value > 0);
  if (!valid.length) {
    return Math.max(0, fallback);
  }
  return Math.max(0, Math.min(...valid));
}

function renderTopbar(active) {
  const me = state.me;
  return `
    <header class="topbar">
      <div class="brand" data-nav="home" style="cursor:pointer">
        <div class="brandMark">棋</div>
        <div class="brandText">
          <strong>轻棋局</strong>
          <span>落子之间，自有风雅</span>
        </div>
      </div>
      <nav class="nav">
        ${navLink('home', '首页', active)}
        ${navLink('play', '对局', active)}
        ${navLink('learn', '棋谱', active)}
        ${navLink('community', '排行榜', active)}
        ${navLink('watch', '观战', active)}
        ${navLink('me', '个人中心', active)}
      </nav>
      <div class="userBar">
        <button class="ghost" data-action="toggle-sound">音效：${state.soundEnabled ? '开' : '关'}</button>
        ${me ? `<button class="ghost topbarProfile" data-nav="me">@${escapeHtml(me.username)}</button>` : '<span class="muted">未登录</span>'}
        ${me ? '<button class="ghost" data-action="logout">退出</button>' : '<button class="ghost" data-auth-mode="login">登录</button><button class="btn btn-cinnabar" data-auth-mode="register">注册</button>'}
      </div>
    </header>
  `;
}

function renderGameEndModal() {
  const route = currentRoute();
  if (!state.endGameModal || (route.page !== 'game' && route.page !== 'practice')) {
    return '';
  }
  const modal = state.endGameModal;
  const game = modal.game || {};
  if (!route.id || !game.gameId || game.gameId !== route.id) {
    return '';
  }
  const isPractice = !!game.isTraining;
  const termCode = String(game.terminationReason || '').trim().toUpperCase();
  const isDrawResult = ['DRAW', 'AGREED_DRAW', 'REPETITION', 'INSUFFICIENT_MATERIAL', 'FIFTY_MOVE'].includes(termCode);
  const winner = game.winnerSide ? `${sideLabel(game.gameType, game.winnerSide)}胜` : (isDrawResult ? '双方战和' : '无');
  const resultText = escapeHtml(formatGameResultText(game));
  let inferredReason = game.terminationReason;
  if (!inferredReason || inferredReason === 'GAME_OVER') {
    const rawResult = String(game.resultText || '');
    if (game.checkTactic === '绝杀' || rawResult.includes('将死') || rawResult.includes('绝杀')) {
      inferredReason = 'CHECKMATE';
    } else if (rawResult.includes('困毙')) {
      inferredReason = 'STALEMATE';
    }
  }
  const reason = escapeHtml(liveTerminationLabel(inferredReason) || '-');
  const analysisHref = `analysis/${escapeHtml(game.gameId || '')}`;
  return `
    <div class="endGameOverlay" data-action="close-end-modal">
      <div class="endGameCard" role="dialog" aria-modal="true" aria-label="对局结束" data-end-game-card>
        <h3 class="endGameTitle">对局结束</h3>
        <p class="endGameWinner">胜方：<strong class="winnerName">${escapeHtml(winner)}</strong></p>
        <p class="endGameResult"><strong>${resultText}</strong></p>
        <p class="endGameReason muted">结束原因：${reason}</p>
        <div class="endGameActions">
          <div class="endGamePrimaryAction">
            ${isPractice ? '<button class="btn btn-cinnabar" data-action="practice-rematch">再开一局</button>' : renderOnlineRematchActions(game)}
          </div>
          <div class="endGameSecondaryActions">
            <button class="ghost" data-nav="${analysisHref}">进入分析</button>
            ${isPractice ? '<button class="ghost" data-nav="learn/puzzles/ALL">返回学习</button>' : `<button class="ghost" data-action="leave-room">离开房间</button>`}
            <button class="ghost" data-action="close-end-modal">关闭</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function navLink(page, label, active) {
  const href = page === 'learn'
    ? `#/learn/puzzles/${resolvePuzzleTheme(state.learnPuzzleTheme)}`
    : `#/${page}`;
  return `<a class="${active === page ? 'is-active' : ''}" href="${href}">${label}</a>`;
}

const pageRegistry = {
  welcome: renderWelcomePage,
  home: renderHomePageGuofeng,
  play: route => renderPlay(route),
  room: route => renderRoom(route.id),
  game: route => renderGame(route.id),
  practice: route => renderPractice(route.id),
  analysis: route => renderAnalysis(route.id),
  learn: route => renderLearnPage(route),
  watch: renderWatchPage,
  community: renderCommunityPage,
  me: renderProfilePage,
  'not-found': route => renderRouteErrorPanel({
    badge: '404 路由不存在',
    title: '未找到该页面',
    message: `请求的路径「#/${escapeHtml(route.id || route.raw || '')}」不存在或已被移动。`,
    backNav: 'home',
    backText: '返回首页',
    actionNav: 'play',
    actionText: '对局大厅'
  })
};

function renderPage(route) {
  if (isMobileLayout()) {
    if (route.page === 'home') return renderMobileHomePage();
    if (route.page === 'play' && !route.id) return renderMobileLobby();
    if (route.page === 'play') return renderMobileModePage(route);
    if (!isBoardRoutePage(route.page) && route.page !== 'welcome') {
      const renderer = pageRegistry[route.page] || pageRegistry.home;
      return renderMobileContentPage(route, renderer(route));
    }
  }
  const renderer = pageRegistry[route.page] || pageRegistry.home;
  return renderer(route);
}

function isMobileLayout() {
  return mobileLayoutMedia.matches;
}

function resolveLearnSubRoute(value) {
  return LEARN_SUB_ROUTES.includes(value) ? value : 'puzzles';
}

function resolvePuzzleTheme(value) {
  const normalized = String(value || '').trim().toUpperCase();
  return PUZZLE_THEMES.includes(normalized) ? normalized : 'ALL';
}

function isBoardRoutePage(page) {
  return page === 'game' || page === 'practice' || page === 'analysis';
}

function boardSizeByType(gameType) {
  if (gameType === 'XIANGQI') {
    return { rows: XIANGQI_ROWS, cols: XIANGQI_COLS };
  }
  return { rows: GOMOKU_SIZE, cols: GOMOKU_SIZE };
}

function shouldFlipOnlineBoardForViewer(game) {
  if (!game || game.isTraining) {
    return false;
  }
  const viewerSide = game.viewerSide || inferViewerSide(game);
  if (!viewerSide) {
    return false;
  }
  if (game.gameType === 'XIANGQI') {
    return viewerSide === 'BLACK';
  }
  if (game.gameType === 'GOMOKU') {
    return viewerSide === 'WHITE';
  }
  return false;
}

function mapDisplayToBoardPosition(gameType, displayRow, displayCol, flipped) {
  if (!flipped) {
    return { row: displayRow, col: displayCol };
  }
  const size = boardSizeByType(gameType);
  return {
    row: size.rows - 1 - displayRow,
    col: size.cols - 1 - displayCol
  };
}

function mapBoardToDisplayPosition(gameType, row, col, flipped) {
  if (!flipped) {
    return { row: row, col: col };
  }
  const size = boardSizeByType(gameType);
  return {
    row: size.rows - 1 - row,
    col: size.cols - 1 - col
  };
}

function resolveBoardRenderOptions(game, route) {
  if (!game) {
    return { flipped: false, riverText: '楚河　汉界' };
  }
  const page = route && route.page ? route.page : String(route || '');
  const onlineGameRoute = page === 'game' && !game.isTraining;
  let flipped = onlineGameRoute && shouldFlipOnlineBoardForViewer(game);
  if (state.boardFlipped) {
    flipped = !flipped;
  }
  return {
    flipped: !!flipped,
    riverText: flipped ? '汉界　楚河' : '楚河　汉界'
  };
}

function sideLabel(gameType, side) {
  if (!side) {
    return '-';
  }
  if (gameType === 'XIANGQI') {
    if (side === 'RED') return '红棋';
    if (side === 'BLACK') return '黑棋';
  } else if (gameType === 'GOMOKU') {
    if (side === 'BLACK') return '黑棋';
    if (side === 'WHITE') return '白棋';
  }
  return side;
}

function renderOnlineRematchActions(game) {
  const room = state.room && state.room.roomId === game.roomId ? state.room : null;
  const offer = room && room.rematch;
  if (offer && state.me && offer.offeredBy === state.me.id) {
    return '<button class="btn" data-action="rematch-cancel">等待对手接受</button>';
  }
  if (offer) {
    return '<button class="btn" data-action="rematch-accept">接受再战</button><button class="ghost" data-action="rematch-decline">婉拒</button>';
  }
  return '<button class="btn" data-action="rematch-offer">请求再战</button>';
}

function gameTypeDisplayLabel(gameType) {
  return gameType === 'GOMOKU' ? '五子棋' : '中国象棋';
}

function liveViewerSideLabel(game, viewerSide) {
  return viewerSide ? `你执 ${sideLabel(game.gameType, viewerSide)}` : '观战视角';
}

function liveOpponentSideLabel(game, viewerSide, opponentSide) {
  return viewerSide ? `对手执 ${sideLabel(game.gameType, opponentSide)}` : '双方对弈';
}

function liveGameStatusLabel(status) {
  if (status === 'PLAYING') return '对局中';
  if (status === 'FINISHED') return '已结束';
  if (status === 'BETWEEN_GAMES') return '局间等待';
  if (status === 'WAITING') return '等待中';
  return status || '-';
}

function liveTerminationLabel(reason) {
  if (!reason) return '实时';
  const r = String(reason).trim().toUpperCase();
  const labels = {
    CHECKMATE: '将死',
    STALEMATE: '困毙',
    RESIGN: '认输',
    RESIGNED: '认输',
    RESIGNATION: '认输',
    TIMEOUT: '超时',
    DRAW: '和棋',
    AGREED_DRAW: '协议和棋',
    REPETITION: '循环走子和棋',
    PERPETUAL_CHECK: '长将判负',
    FIVE_IN_A_ROW: '五子连珠',
    GENERAL_CAPTURED: '将帅被吃',
    INSUFFICIENT_MATERIAL: '子力不足和棋',
    FIFTY_MOVE: '六十回合自然限着',
    ABANDON: '弃权',
    DISCONNECT: '断线超时',
    RULE_ABUSE: '判负',
    GAME_OVER: '对局结束'
  };
  return labels[r] || labels[r.replace(/_/g, '')] || reason;
}

function formatGameResultText(game) {
  if (!game) return '-';
  const raw = String(game.resultText || '').trim();
  const reason = String(game.terminationReason || '').trim().toUpperCase();
  const winner = game.winnerSide ? sideLabel(game.gameType, game.winnerSide) : '';

  if (!raw || raw === '-') {
    if (winner) return `${winner}获胜`;
    if (reason === 'DRAW' || reason === 'AGREED_DRAW') return '双方握手言和';
    if (game.status === 'PLAYING') return '';
    return '已完赛';
  }

  const lower = raw.toLowerCase();
  if (lower.endsWith(' resigned')) {
    const user = raw.slice(0, -9).trim();
    if (user && user.toLowerCase() !== 'red' && user.toLowerCase() !== 'black') {
      return `${user} 认输`;
    }
    if (lower.includes('red')) return '红方认输';
    if (lower.includes('black')) return '黑方认输';
    return '认输';
  }
  if (lower === 'resigned' || lower === 'resignation') {
    return winner ? `${winner}因对手认输获胜` : '认输';
  }
  if (lower.includes('timeout')) {
    if (lower.includes('red')) return '红方超时';
    if (lower.includes('black')) return '黑方超时';
    return '超时';
  }
  if (lower === 'draw') return '双方战和';
  if (lower === 'checkmate') return winner ? `${winner}将死获胜` : '将死';
  if (lower === 'stalemate') return winner ? `${winner}困毙获胜` : '困毙';
  if (raw === 'RED_WIN') return '红方获胜';
  if (raw === 'BLACK_WIN') return '黑方获胜';

  return raw;
}

function resolveOpponentSide(game, viewerSide) {
  if (!game || !viewerSide || !game.players) {
    return '';
  }
  const first = game.players.first || {};
  const second = game.players.second || {};
  if (first.side === viewerSide) {
    return second.side || '';
  }
  if (second.side === viewerSide) {
    return first.side || '';
  }
  return '';
}

function turnTextForViewer(game, viewerSide) {
  const turn = game ? game.currentTurn : '';
  if (!turn) {
    return '-';
  }
  const actor = viewerSide && turn === viewerSide ? '你' : '对手';
  return `${actor}（${sideLabel(game.gameType, turn)}）`;
}

function onlineGameStatusText(game) {
  const checkNotice = onlineCheckNotice(game);
  if (checkNotice) {
    return checkNotice;
  }
  if (state.status) {
    return state.status;
  }
  if (game && game.status === 'FINISHED') {
    return formatGameResultText(game) || '对局已结束';
  }
  return (game && game.resultText) || '在线对局进行中';
}

function activeDeductingSideText(game) {
  if (!game || game.status !== 'PLAYING' || game.clockState !== 'RUNNING') {
    return '未扣时';
  }
  const turn = game.currentTurn;
  const label = turn === 'RED' ? '红方' : (turn === 'BLACK' ? '黑方' : (turn === 'WHITE' ? '白方' : '当前方'));
  return `${label}（局时扣减中）`;
}

function onlineCheckNotice(game) {
  if (!game || game.gameType !== 'XIANGQI' || game.status !== 'PLAYING' || !game.inCheckSide) {
    return '';
  }
  const tactic = game.checkTactic ? String(game.checkTactic).trim() : '将军';
  const viewerSide = game.viewerSide || inferViewerSide(game);
  return game.inCheckSide === viewerSide
    ? `${tactic}！你的将帅正在被攻击，请立即应将`
    : `${tactic}！对手的将帅正在被攻击`;
}

function shouldShowAuthOverlay(route) {
  if (state.me) return false;
  if (state.showAuthModal) return true;
  // Mode showcase pages remain browsable without login.
  if (route.page === 'play' && (route.id === 'xiangqi' || route.id === 'gomoku')) {
    return false;
  }
  // Lobby can be browsed; only force auth for protected surfaces.
  if (route.page === 'play' && !route.id) {
    return false;
  }
  return ['room', 'game', 'practice'].includes(route.page);
}

function renderHomePage() {
  const b = state.bootstrap || { recentGames: [], activeRooms: 0, totalUsers: 0, totalGames: 0, activity: {} };
  const activity = b.activity || {};
  const activeRoom = activity.room;
  const activeGame = activity.game;
  return `
    <section class="hero">
      <div class="meta">Online Lobby</div>
      <h1>这里专注在线房间对局</h1>
      <p>中国象棋与五子棋都可以通过房间码或公开房间开始在线对战，AI 练习也保持在 Online 内完成。</p>
      <div class="grid cards">
        <div class="card"><div class="meta">Rooms</div><h3>${b.activeRooms}</h3><p>当前活动房间</p></div>
        <div class="card"><div class="meta">Players</div><h3>${b.totalUsers}</h3><p>已注册用户</p></div>
        <div class="card"><div class="meta">Games</div><h3>${b.totalGames}</h3><p>已归档在线局与练习局</p></div>
      </div>
    </section>
    <div class="split">
      <section class="panel">
        <h2 class="sectionTitle">快速开始</h2>
        <div class="grid cards">
          <div class="card"><h3>在线房间对局</h3><p>创建房间、分享邀请码、实时对战，支持棋钟、求和、认输与局后分析。</p><button class="btn" data-nav="play">进入大厅</button></div>
          <div class="card"><h3>在线 AI 练习</h3><p>默认按中国象棋中等难度开局，点击后直接进入 AI 对局。</p><button class="btn" data-action="quick-start-ai-practice">直接进入 AI 对局</button></div>
          <div class="card"><h3>围棋</h3><p>统一入口已保留，在线对战和 AI 练习都将在后续补齐。</p><button class="ghost" disabled>即将开放</button></div>
        </div>
        ${activeRoom || activeGame ? renderActivityBanner(activeRoom, activeGame) : ''}
      </section>
      <section class="panel">
        <h2 class="sectionTitle">最近对局</h2>
        <div class="moves">
          ${(b.recentGames || []).length ? b.recentGames.map(renderRecentGameCard).join('') : '<div class="banner">还没有归档对局，先去大厅或学习页开始一局。</div>'}
        </div>
      </section>
    </div>
  `;
}

function renderLearnItemCard(item, completedSet) {
  const detail = state.learnDetails[item.id] || item;
  const isCompleted = completedSet.has(item.id);
  const isTutorial = !!item.isTutorial;
  const kind = isTutorial ? 'tutorial' : 'puzzle';
  
  const isXiangqi = item.gameType === 'XIANGQI';
  const badgeBg = isXiangqi ? '#8c2e21' : '#2f5f4a';
  let badgeChar = '棋';
  if (isXiangqi) {
    if (item.title && item.title.includes('飞相')) badgeChar = '飞';
    else if (item.title && (item.title.includes('中局') || item.title.includes('战术') || item.title.includes('杀网'))) badgeChar = '中';
    else if (item.title && (item.title.includes('开局') || item.title.includes('布阵'))) badgeChar = '开';
    else if (item.theme === 'TACTIC') badgeChar = '战';
    else if (item.theme === 'MATE') badgeChar = '杀';
    else if (item.theme === 'POSITION') badgeChar = '局';
    else if (item.theme === 'ENDGAME_FEN') badgeChar = '残';
  } else {
    badgeChar = '五';
  }
  
  const themeLabel = isTutorial ? '教程' : puzzleThemeLabel(resolvePuzzleTheme(item.theme));
  const gameTypeLabel = isXiangqi ? '中国象棋' : '五子棋';
  const difficultyLabel = { NOVICE: '入门', EASY: '简单', MEDIUM: '中等', HARD: '困难', MASTER: '大师', EXPERT: '大师' }[item.difficulty || 'MEDIUM'] || item.difficulty || '中等';
  const metaText = `${gameTypeLabel} · ${difficultyLabel} · ${themeLabel}`;
  
  let completeBtn = '';
  if (isCompleted) {
    completeBtn = '<span class="pill" style="background:var(--pane-bg); color:var(--text-muted); padding:6px 14px; border-radius:4px; font-size:12px; font-weight:bold;">已完成</span>';
  } else if (!state.me) {
    completeBtn = '<button class="ghost" disabled style="padding:6px 14px; font-size:12px;">登录后记录</button>';
  } else {
    completeBtn = `<button class="btn btn-red btn-small" data-learn-complete="${kind}" data-id="${escapeHtml(item.id || '')}" style="padding:6px 14px; font-size:12px; background:#8c2e21; color:#fff; border:none; border-radius:4px; cursor:pointer;">标记完成</button>`;
  }
  
  let actionBtn = '';
  const expandId = item.id || '';
  const expanded = !!expandId && state.expandedTutorialId === expandId;
  if (isTutorial) {
    actionBtn = `<button class="ghost" data-action="view-tutorial-detail" data-id="${escapeHtml(expandId)}" style="margin-top:6px; padding:4px 12px; font-size:11px; border-color:var(--border-color); color:var(--text-muted);">${expanded ? '收起详情' : '查看详情'}</button>`;
  } else {
    const detailBtn = `<button class="ghost" data-action="view-tutorial-detail" data-id="${escapeHtml(expandId)}" style="margin-top:6px; padding:4px 12px; font-size:11px; border-color:var(--border-color); color:var(--text-muted);">${expanded ? '收起参考' : '参考着法'}</button>`;
    actionBtn = `${detailBtn}<button class="ghost" data-action="start-puzzle-practice" data-puzzle-id="${escapeHtml(item.id || '')}" style="margin-top:6px; padding:4px 12px; font-size:11px; border-color:var(--border-color); color:var(--text-muted);">开始研究</button>`;
  }

  const solutionLine = Array.isArray(detail.solutionLine) ? detail.solutionLine : [];
  const solutionText = Array.isArray(detail.solution) ? detail.solution : [];
  const hasEngineLine = solutionLine.length > 0;
  const detailHtml = expanded ? `
    <div class="learnTutorialDetail" style="margin-top:12px; padding-top:12px; border-top:1px dashed var(--border-color); text-align:left; width:100%;">
      ${state.learnDetailLoading[item.id] ? '<div class="muted">正在加载完整内容…</div>' : ''}
      ${detail.objective ? `<div class="muted" style="margin-bottom:8px;"><strong>目标：</strong>${escapeHtml(detail.objective)}</div>` : ''}
      ${detail.goal ? `<div class="muted" style="margin-bottom:8px;"><strong>任务：</strong>${escapeHtml(detail.goal)}</div>` : ''}
      ${renderLearnListBlock('要点', detail.keyPoints || detail.hints || [])}
      ${renderLearnListBlock('示例着法', detail.exampleLine || [])}
      ${renderLearnListBlock(hasEngineLine ? '引擎参考着法' : '参考说明', hasEngineLine ? solutionLine.map((mv, i) => `${i + 1}. ${mv}`) : solutionText)}
      ${detail.solver || detail.endedBy ? `<div class="muted" style="margin-top:8px;font-size:12px;">求解：${escapeHtml(detail.solver || '-')} · 终止：${escapeHtml(detail.endedBy || '-')} · 半步：${escapeHtml(String(detail.solutionPlies || solutionLine.length || 0))}</div>` : ''}
      ${detail.fen ? renderLearnFenBlock(detail.fen) : ''}
      ${renderLearnListBlock('练习清单', detail.practiceChecklist || [])}
    </div>
  ` : '';
  
  return `
    <div class="panel learnCard" style="display:flex; flex-direction:column; margin-bottom:12px; padding:16px; border-radius:8px; box-shadow:0 2px 8px rgba(0,0,0,0.02); background:var(--pane-bg); border:1px solid var(--border-color);">
      <div style="display:flex; align-items:center; width:100%;">
      <div class="learnCardLeft" style="display:flex; align-items:center; flex:1;">
        <span class="learnCardBadge" style="background:${badgeBg}; color:#fff; width:40px; height:40px; display:flex; align-items:center; justify-content:center; border-radius:50%; font-weight:bold; font-size:18px; flex-shrink:0;">
          ${badgeChar}
        </span>
        <div class="learnCardInfo" style="margin-left:16px; text-align:left;">
          <h3 style="margin:0 0 4px; font-size:16px; font-weight:bold; color:var(--text-color);">${escapeHtml(item.title || '')}${hasEngineLine ? ' <span class="pill" style="font-size:10px;padding:2px 6px;">有参考着法</span>' : ''}</h3>
          <div class="muted" style="margin-bottom:4px; font-size:12px; color:var(--text-muted); font-weight:500;">${escapeHtml(metaText)}</div>
          <div class="muted learnSummaryOneLine" style="font-size:13px; color:var(--text-muted);">${escapeHtml(item.summary || '暂无详细介绍')}</div>
        </div>
      </div>
      <div class="learnAction" style="display:flex; flex-direction:column; align-items:flex-end; margin-left:16px; flex-shrink:0;">
        ${completeBtn}
        ${actionBtn}
      </div>
      </div>
      ${detailHtml}
    </div>
  `;
}

function learnPageSize() {
  return isMobileLayout() ? LEARN_PAGE_SIZE_MOBILE : LEARN_PAGE_SIZE_DESKTOP;
}

function renderLearnPage(route) {
  const isPracticeTab = route && route.learnTab === 'practice';
  const isEndgameRoute = route
    && route.learnTab === 'puzzles'
    && resolvePuzzleTheme(route.puzzleTheme) === 'ENDGAME_FEN';
  const filter = isPracticeTab ? 'practice' : (isEndgameRoute ? 'endgames' : (state.learnFilter || 'all'));
  const query = (state.learnSearchQuery || '').trim();
  const requestFilter = isPracticeTab ? 'featured' : filter;
  const catalogKey = `${requestFilter}|${query.toLowerCase()}`;
  if ((!state.learnCatalog || state.learnCatalogKey !== catalogKey) && !state.learnCatalogLoading) {
    loadLearnContent({ filter: requestFilter, query });
  }
  if (state.me && !state.learnProgress) {
    loadLearnProgress();
  }
  
  let mainContentHtml = '';
  if (isPracticeTab) {
    mainContentHtml = renderLearnPracticeTab(state.learnContent || { recommendedPractice: [] });
  } else {
    const progress = state.learnProgress || { tutorialsCompleted: [], puzzlesCompleted: [] };
    const catalogReady = state.learnCatalog && state.learnCatalogKey === catalogKey;
    const items = catalogReady ? (state.learnCatalog.items || []) : [];
    const total = catalogReady ? Number(state.learnCatalog.total || 0) : 0;
    const remainingItems = Math.max(0, total - items.length);
    const completedTutorials = (progress.tutorialsCompleted || []);
    const completedPuzzles = (progress.puzzlesCompleted || []);
    const completedSet = new Set([...completedTutorials, ...completedPuzzles]);
    
    if (state.learnCatalogLoading && !items.length) {
      mainContentHtml = '<div class="learnLoadingState"><strong>正在翻阅棋谱…</strong><span>首屏只取当前需要的内容</span></div>';
    } else if (state.learnCatalogError) {
      mainContentHtml = `<div class="learnLoadingState is-error"><strong>棋谱暂时没有加载成功</strong><span>${escapeHtml(state.learnCatalogError)}</span><button class="ghost" data-action="retry-learn">重新加载</button></div>`;
    } else if (!items.length) {
      mainContentHtml = '<div class="banner" style="padding:40px; text-align:center; color:var(--text-muted);">未找到符合条件的棋谱或题目。</div>';
    } else {
      mainContentHtml = items.map(item => renderLearnItemCard(item, completedSet)).join('')
        + (remainingItems > 0
          ? `<button class="ghost learnLoadMore" data-action="load-more-learn">再加载 ${Math.min(learnPageSize(), remainingItems)} 条<span> · 余 ${remainingItems} 条</span></button>`
          : '');
    }
  }

  const learnCtaHtml = isEndgameRoute
    ? `<button class="btn learnEndgameCta" data-nav="learn/practice"><span>开启 AI 研习</span>${mobileIcon('chevron')}</button>`
    : `<button class="btn learnEndgameCta" data-nav="learn/puzzles/ENDGAME_FEN"><span>进入残局挑战</span>${mobileIcon('chevron')}</button>`;

  return `
    <div class="learnPage">
      <section class="hero" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px; margin-bottom:24px;">
        <div class="heroLeft" style="flex:1; min-width:300px; text-align:left;">
          <span class="pill" style="background:#e85a4f; color:#fff; font-size:11px; padding:3px 8px; border-radius:10px; font-weight:bold; vertical-align:middle;">练习</span>
          <h1 style="margin:8px 0; font-size:28px; font-weight:bold;">棋谱库</h1>
          <p style="margin:0; font-size:14px; color:var(--text-muted);">从残局题库、教程复盘到 AI 对战，当前网页端的学习能力全部保持免费可用。</p>
        </div>
        <div class="heroRight learnSearchWrap">
          ${learnCtaHtml}
          <label class="searchFieldLabel" for="learnSearchInput">搜索棋谱</label>
          <div class="searchBar searchBar--learn">
            <span class="searchIcon" aria-hidden="true">🔍</span>
            <input type="search" id="learnSearchInput" name="learnSearch" placeholder="搜索棋谱、教程或题目…" value="${escapeHtml(state.learnSearchQuery || '')}" autocomplete="off" />
          </div>
        </div>
      </section>

      <div class="learnTabs" style="display:flex; gap:10px; margin-bottom:20px; overflow-x:auto; padding-bottom:4px;">
        <button class="pill ${filter === 'all' ? 'is-active' : ''}" data-learn-filter="all">全部</button>
        <button class="pill ${filter === 'xiangqi' ? 'is-active' : ''}" data-learn-filter="xiangqi">象棋</button>
        <button class="pill ${filter === 'gomoku' ? 'is-active' : ''}" data-learn-filter="gomoku">五子棋</button>
        <button class="pill ${filter === 'featured' ? 'is-active' : ''}" data-learn-filter="featured">精彩对局</button>
        <button class="pill ${filter === 'endgames' ? 'is-active' : ''}" data-nav="learn/puzzles/ENDGAME_FEN">残局挑战</button>
        <button class="pill ${filter === 'puzzles' ? 'is-active' : ''}" data-learn-filter="puzzles">全部题库</button>
        <button class="pill ${filter === 'openings' ? 'is-active' : ''}" data-learn-filter="openings">布局大全</button>
        <button class="pill ${filter === 'practice' ? 'is-active' : ''}" data-nav="learn/practice">AI 练习</button>
      </div>

      <div class="learnMainContent" style="margin-top:18px;">
        ${mainContentHtml}
      </div>
    </div>
  `;
}


function renderWatchPage() {
  if (!state.watchOverview) {
    loadWatchOverview();
    return '<section class="watchEmpty"><strong>正在登上观棋台…</strong><span>为你寻找公开直播对局</span></section>';
  }
  const rooms = filterWatchRooms((state.watchOverview.publicRooms || []), state.watchFilters);
  const replayGames = state.watchOverview.replayGames || state.watchOverview.archivedGames || [];
  return `
    <section class="watchHero">
      <div>
        <div class="watchEyebrow"><span class="watchLiveDot"></span>公开直播 · 自动刷新</div>
        <h1>观棋台</h1>
        <p>看正在发生的好局，也回看值得琢磨的公开对弈。</p>
      </div>
      <div class="watchLiveCount"><strong>${rooms.length}</strong><span>局正在直播</span></div>
    </section>
    <section class="watchStage">
      <div class="watchToolbar">
        <div class="watchFilters" role="group" aria-label="筛选棋种">
          ${[['ALL', '全部'], ['XIANGQI', '中国象棋'], ['GOMOKU', '五子棋']].map(([value, label]) =>
            `<button class="${state.watchFilters.gameType === value ? 'is-active' : ''}" data-watch-game-type="${value}">${label}</button>`
          ).join('')}
        </div>
        <button class="ghost watchRefresh" data-action="refresh-watch">↻ 刷新</button>
      </div>
      <div class="watchLiveGrid">
        ${renderWatchRooms(rooms)}
      </div>
    </section>
    <section class="watchReplayStage">
      <div class="watchSectionHead">
        <div><span class="meta">落子有痕</span><h2>近期公开复盘</h2></div>
        <span class="muted">仅展示已结束的公开真人对局</span>
      </div>
      <div class="watchReplayGrid">
        ${renderWatchReplays(replayGames)}
      </div>
    </section>
  `;
}

function renderCommunityPage() {
  if (!state.communityLeaderboard) {
    loadCommunityLeaderboard();
    return '<section class="panel"><h2 class="sectionTitle">社区榜单加载中</h2></section>';
  }
  const board = state.communityLeaderboard || { winBoard: [], activityBoard: [] };
  const gameTypeData = (board.byGameType && board.byGameType[state.leaderboardGameType]) || board;
  const isWin = state.communityTab === 'win';
  const items = isWin ? (gameTypeData.winBoard || []) : (gameTypeData.activityBoard || []);
  const title = isWin ? '胜局榜' : '活跃榜';
  const quickEntry = state.me
    ? '<div class="roomRow" style="margin-top:12px"><button class="btn" data-nav="me">查看我的主页</button><button class="ghost" data-nav="play">进入对局大厅</button></div>'
    : '<div class="banner" style="margin-top:12px">登录后会高亮你的榜单位置，并提供个人主页快捷入口。</div>';
  return `
    <section class="hero">
      <div class="meta">棋友榜</div>
      <h1>排行榜与活跃榜</h1>
      <p>默认按最近 ${board.windowDaysUsed || board.requestedWindowDays || 30} 天统计。若样本不足会自动回退到全量历史。</p>
      ${quickEntry}
    </section>
    <section class="panel" style="margin-top:18px">
      <div class="roomRow" style="margin-bottom:12px">
        <button class="${isWin ? 'btn' : 'ghost'}" data-community-tab="win">胜局榜</button>
        <button class="${!isWin ? 'btn' : 'ghost'}" data-community-tab="activity">活跃榜</button>
      </div>
      <div class="roomRow" style="margin-bottom:12px; display: flex; gap: 8px;">
        <button class="${state.leaderboardGameType === 'XIANGQI' ? 'btn' : 'ghost'}" data-community-game-type="XIANGQI">象棋</button>
        <button class="${state.leaderboardGameType === 'GOMOKU' ? 'btn' : 'ghost'}" data-community-game-type="GOMOKU">五子棋</button>
      </div>
      ${board.fallbackToAllTime ? '<div class="banner">近 30 天样本较少，当前展示全量历史榜单。</div>' : ''}
      <h2 class="sectionTitle">${title}</h2>
      <div class="moves">${renderCommunityItems(items, isWin)}</div>
    </section>
  `;
}

function renderProfilePage() {
  return renderProfile();
}

function progressCount(progress) {
  const tutorials = (progress && progress.tutorialsCompleted) || [];
  const puzzles = (progress && progress.puzzlesCompleted) || [];
  return tutorials.length + puzzles.length;
}

function renderLearnSubTabs(activeTab, puzzleTheme) {
  const theme = resolvePuzzleTheme(puzzleTheme);
  return `
    <div class="learnTabs">
      <a href="#/learn/puzzles/${theme}" class="${activeTab === 'puzzles' ? 'is-active' : ''}">题库</a>
      <a href="#/learn/tutorials" class="${activeTab === 'tutorials' ? 'is-active' : ''}">教程</a>
      <a href="#/learn/practice" class="${activeTab === 'practice' ? 'is-active' : ''}">练习</a>
    </div>
  `;
}

function renderLearnTabContent(activeTab, content, progress, puzzleTheme) {
  if (activeTab === 'tutorials') {
    return `<div class="moves">${renderLearnTutorials(content.tutorials || [], progress.tutorialsCompleted || [])}</div>`;
  }
  if (activeTab === 'practice') {
    return renderLearnPracticeTab(content);
  }
  return `
    ${renderPuzzleThemeTiles(puzzleTheme)}
    <div class="moves">${renderLearnPuzzles(content.puzzles || [], progress.puzzlesCompleted || [], puzzleTheme)}</div>
  `;
}

function renderPuzzleThemeTiles(activeTheme) {
  const resolved = resolvePuzzleTheme(activeTheme);
  return `
    <div class="learnThemeTiles">
      ${PUZZLE_THEMES.map(theme => `<a class="learnThemeTile ${resolved === theme ? 'is-active' : ''}" href="#/learn/puzzles/${theme}">${escapeHtml(puzzleThemeLabel(theme))}</a>`).join('')}
    </div>
  `;
}

function puzzleThemeLabel(theme) {
  if (theme === 'ALL') return '全部';
  if (theme === 'TACTIC') return '战术';
  if (theme === 'MATE') return '杀法';
  if (theme === 'POSITION') return '局面';
  if (theme === 'ENDGAME_FEN') return '残局';
  return theme;
}

function renderLearnPracticeTab(content) {
  const engines = engineOptions(state.learnConfig.gameType);
  const difficulties = practiceDifficultyOptions(state.learnConfig.gameType);
  const selectedDifficulty = difficulties.find(item => item.value === state.learnConfig.difficulty) || difficulties[0];
  return `
    <div class="split">
      <section class="panel">
        <h3 style="margin:0 0 12px">快速创建 AI 练习</h3>
        <div class="stack">
          <div class="field">
            <label for="learnPracticeGameType">棋种</label>
            <select id="learnPracticeGameType" aria-label="棋种" data-learn-field="gameType">
              <option value="XIANGQI" ${state.learnConfig.gameType === 'XIANGQI' ? 'selected' : ''}>中国象棋</option>
              <option value="GOMOKU" ${state.learnConfig.gameType === 'GOMOKU' ? 'selected' : ''}>五子棋</option>
            </select>
          </div>
          <div class="field">
            <label for="learnPracticeDifficulty">难度</label>
            <select id="learnPracticeDifficulty" aria-label="难度" data-learn-field="difficulty">
              ${difficulties.map(item => `<option value="${item.value}" ${state.learnConfig.difficulty === item.value ? 'selected' : ''}>${item.label}</option>`).join('')}
            </select>
            <small class="fieldHint">${escapeHtml(selectedDifficulty.description)}</small>
          </div>
          <div class="field">
            <label for="learnPracticeHumanFirst">先后手</label>
            <select id="learnPracticeHumanFirst" aria-label="先后手" data-learn-field="humanFirst">
              <option value="true" ${state.learnConfig.humanFirst ? 'selected' : ''}>我先手</option>
              <option value="false" ${!state.learnConfig.humanFirst ? 'selected' : ''}>AI 先手</option>
            </select>
          </div>
          <div class="field">
            <label for="learnPracticeEngine">引擎</label>
            <select id="learnPracticeEngine" aria-label="引擎" data-learn-field="preferredEngine">
              ${engines.map(item => `<option value="${item.value}" ${state.learnConfig.preferredEngine === item.value ? 'selected' : ''}>${item.label}</option>`).join('')}
            </select>
          </div>
          <button class="btn" data-action="create-practice">直接进入 AI 对局</button>
        </div>
      </section>
      <section class="panel">
        <h3 style="margin:0 0 12px">推荐练习配置</h3>
        <div class="grid cards">
          ${(content.recommendedPractice || []).length
            ? (content.recommendedPractice || []).map(renderPracticePresetCard).join('')
            : '<div class="banner">暂无推荐练习配置。</div>'}
        </div>
      </section>
    </div>
  `;
}

function renderLearnTutorials(items, completedIds) {
  const completed = new Set(completedIds || []);
  if (!items.length) {
    return '<div class="banner">暂无教程内容。</div>';
  }
  return items.map(item => `
    <div class="move">
      <div class="learnMain">
        <strong>${escapeHtml(item.title || '')}</strong>
        <div class="muted">${escapeHtml(item.gameType || '')} · ${escapeHtml(item.difficulty || '')} · ${escapeHtml(String(item.minutes || '-'))} 分钟</div>
        <div class="muted">${escapeHtml(item.summary || '')}</div>
        <div class="learnDetail">
          ${renderLearnTextBlock('学习目标', item.objective)}
          ${renderLearnListBlock('关键要点', item.keyPoints)}
          ${renderLearnListBlock('示例走法', item.exampleLine)}
          ${renderLearnListBlock('练习清单', item.practiceChecklist)}
        </div>
      </div>
      <div class="learnAction">${renderProgressAction('tutorial', item.id, completed.has(item.id))}</div>
    </div>
  `).join('');
}

function renderLearnPuzzles(items, completedIds, puzzleTheme) {
  const completed = new Set(completedIds || []);
  const resolvedTheme = resolvePuzzleTheme(puzzleTheme);
  const filteredItems = resolvedTheme === 'ALL'
    ? (items || [])
    : (items || []).filter(item => resolvePuzzleTheme(item.theme) === resolvedTheme);
  if (!filteredItems.length) {
    return '<div class="banner">暂无题库内容。</div>';
  }
  return filteredItems.map(item => `
    <div class="move">
      <div class="learnMain">
        <strong>${escapeHtml(item.title || '')}</strong>
        <div class="muted">${escapeHtml(item.gameType || '')} · ${escapeHtml(item.difficulty || '')} · ${escapeHtml(puzzleThemeLabel(resolvePuzzleTheme(item.theme)))}</div>
        <div class="muted learnSummaryOneLine">${escapeHtml(item.summary || '暂无题目摘要')}</div>
      </div>
      <div class="learnAction">${renderPuzzleActions(item, completed.has(item.id))}</div>
    </div>
  `).join('');
}

function renderPuzzleActions(item, completed) {
  const completeAction = renderProgressAction('puzzle', item.id, completed);
  if (!canStartPuzzlePractice(item)) {
    return `
      <div class="learnActionGroup">
        ${completeAction}
        <button class="ghost" disabled>FEN 待补全</button>
      </div>
    `;
  }
  return `
    <div class="learnActionGroup">
      ${completeAction}
      <button class="btn" data-action="start-puzzle-practice" data-puzzle-id="${escapeHtml(item.id || '')}">按此题开局</button>
    </div>
  `;
}

function renderProgressAction(kind, id, completed) {
  if (completed) {
    return '<span class="pill">已完成</span>';
  }
  if (!state.me) {
    return '<button class="ghost" disabled>登录后记录</button>';
  }
  return `<button class="btn" data-learn-complete="${kind}" data-id="${escapeHtml(id || '')}">标记完成</button>`;
}

function renderLearnTextBlock(label, value) {
  if (!value) {
    return '';
  }
  return `
    <div class="learnBlock">
      <div class="learnLabel">${escapeHtml(label)}</div>
      <div class="learnText">${escapeHtml(value)}</div>
    </div>
  `;
}

function renderLearnFenBlock(fen) {
  if (!fen) {
    return '';
  }
  return `
    <div class="learnBlock">
      <div class="learnLabel">FEN</div>
      <div class="learnText learnText--fen">${escapeHtml(fen)}</div>
    </div>
  `;
}

function canStartPuzzlePractice(item) {
  return !!(item
    && item.gameType === 'XIANGQI'
    && isValidXiangqiInitialFen(item.fen));
}

function normalizeFenText(fen) {
  return String(fen || '').trim().replace(/\s+/g, ' ');
}

function isValidXiangqiInitialFen(fen) {
  const normalized = normalizeFenText(fen);
  if (!normalized) {
    return false;
  }
  const parts = normalized.split(' ');
  const boardPart = parts[0] || '';
  const rows = boardPart.split('/');
  if (rows.length !== 10) {
    return false;
  }
  const allowedPieces = new Set(['k', 'a', 'b', 'n', 'r', 'c', 'p', 'K', 'A', 'B', 'N', 'R', 'C', 'P']);
  let redGeneral = 0;
  let blackGeneral = 0;
  for (const row of rows) {
    let col = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '9') {
        col += Number(ch);
      } else if (allowedPieces.has(ch)) {
        col += 1;
        if (ch === 'K') redGeneral += 1;
        if (ch === 'k') blackGeneral += 1;
      } else {
        return false;
      }
      if (col > 9) {
        return false;
      }
    }
    if (col !== 9) {
      return false;
    }
  }
  if (redGeneral !== 1 || blackGeneral !== 1) {
    return false;
  }
  if (parts.length > 1 && parts[1] !== 'w' && parts[1] !== 'b') {
    return false;
  }
  return true;
}

function renderLearnListBlock(label, values) {
  if (!Array.isArray(values) || !values.length) {
    return '';
  }
  return `
    <div class="learnBlock">
      <div class="learnLabel">${escapeHtml(label)}</div>
      <ul class="learnList">
        ${values.map(item => `<li>${escapeHtml(item)}</li>`).join('')}
      </ul>
    </div>
  `;
}

function renderPracticePresetCard(item) {
  return `
    <div class="card">
      <h3>${escapeHtml(item.title || '')}</h3>
      <p>${escapeHtml(item.description || '')}</p>
      <div class="muted">${escapeHtml(item.gameType || '')} · ${escapeHtml(item.difficulty || '')}</div>
      <button class="btn" style="margin-top:10px" data-action="start-practice-preset" data-preset-id="${escapeHtml(item.id || '')}">立即练习</button>
    </div>
  `;
}

function filterWatchRooms(items, filters) {
  return (items || []).filter(item => {
    if (filters.gameType !== 'ALL' && item.gameType !== filters.gameType) return false;
    return String(item.status || '').toUpperCase() === 'PLAYING' && !!item.gameId;
  });
}

function watchActionButton(item, roomFallbackId) {
  const status = String(item.status || '').toUpperCase();
  const gameId = item.gameId || '';
  const roomId = item.roomId || roomFallbackId || '';
  if (gameId && status === 'PLAYING') {
    return `<button class="ghost" data-nav="game/${escapeHtml(gameId)}">实时观战</button>`;
  }
  if (gameId) {
    return `<button class="ghost" data-nav="analysis/${escapeHtml(gameId)}">复盘分析</button>`;
  }
  if (roomId) {
    return `<button class="ghost" data-nav="room/${escapeHtml(roomId)}">进入房间</button>`;
  }
  return '<span class="pill">等待开局</span>';
}

function renderWatchRooms(items) {
  if (!items.length) {
    return `
      <div class="watchEmpty">
        <span class="watchEmptySeal">候</span>
        <strong>此刻暂无公开直播</strong>
        <span>新对局开始后会自动出现在这里。</span>
        <div><button class="btn" data-nav="play">去对局</button><button class="ghost" data-action="refresh-watch">刷新</button></div>
      </div>`;
  }
  return items.map(item => {
    const first = item.players && item.players.first ? item.players.first.username : '棋友';
    const second = item.players && item.players.second ? item.players.second.username : '棋友';
    const label = item.gameType === 'GOMOKU' ? '五子棋' : '中国象棋';
    return `
    <article class="watchMatchCard">
      <div class="watchCardTop">
        <span class="watchGameSeal ${item.gameType === 'GOMOKU' ? 'is-green' : 'is-red'}">${item.gameType === 'GOMOKU' ? '五' : '象'}</span>
        <span class="watchGameTag">${label}</span>
        <span class="watchNow"><i></i>进行中</span>
      </div>
      <div class="watchPlayers">
        <div class="watchPlayer"><span class="watchAvatar">${escapeHtml((first || '棋').slice(0, 1))}</span><div class="watchPlayerInfo"><strong>${escapeHtml(first)}</strong></div></div>
        <span class="watchVs">VS</span>
        <div class="watchPlayer"><span class="watchAvatar">${escapeHtml((second || '友').slice(0, 1))}</span><div class="watchPlayerInfo"><strong>${escapeHtml(second)}</strong></div></div>
        <span class="watchPieceDeco" aria-hidden="true">${item.gameType === 'GOMOKU' ? '五' : '帥'}</span>
      </div>
      <div class="watchCardFoot">
        <span>房间 ${escapeHtml(item.roomCode || String(item.roomId || '').slice(0, 8))} · 公开直播</span>
        ${watchActionButton(item)}
      </div>
    </article>`;
  }).join('');
}

function renderWatchReplays(items) {
  if (!items.length) {
    return `
      <div class="watchReplayEmpty">
        <strong>公开棋谱正在积累</strong>
        <span>新的公开真人对局结束后，会在这里留下可回看的棋谱。</span>
      </div>`;
  }
  return items.map(item => {
    const first = item.players && item.players.first ? item.players.first.username : '棋友';
    const second = item.players && item.players.second ? item.players.second.username : '棋友';
    const label = item.gameType === 'GOMOKU' ? '五子棋' : '中国象棋';
    const result = formatGameResultText(item);
    const finished = formatWatchDate(item.finishedAt || item.updatedAt);
    return `
      <article class="watchReplayCard">
        <div class="watchCardTop">
          <span class="watchGameTag">${label}</span>
          <span class="muted">${finished}</span>
        </div>
        <div class="watchReplayPlayers"><strong>${escapeHtml(first)}</strong><span>对</span><strong>${escapeHtml(second)}</strong></div>
        <p>${escapeHtml(result)}</p>
        <div class="watchCardFoot">
          <span>${Number(item.moveCount || 0)} 步</span>
          <button class="ghost" data-nav="analysis/${escapeHtml(item.gameId || '')}">查看复盘</button>
        </div>
      </article>`;
  }).join('');
}


function formatMobileRecentTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startThat = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayDiff = Math.round((startToday - startThat) / 86400000);
  if (dayDiff === 0) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  if (dayDiff === 1) return '昨天';
  if (dayDiff > 1 && dayDiff < 7) return dayDiff + '天前';
  return date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

function formatWatchDate(value) {
  if (!value) return '刚刚结束';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '近期';
  return date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

function renderCommunityItems(items, isWinBoard) {
  if (!items.length) {
    return '<div class="banner">当前暂无榜单数据。</div>';
  }
  return items.map(item => {
    const self = state.me && state.me.id === item.userId;
    const metrics = isWinBoard
      ? `胜 ${item.wins || 0} / 总 ${item.totalGames || 0} / 胜率 ${(Number(item.winRate || 0) * 100).toFixed(1)}%`
      : `活跃局数 ${item.activityGames || 0} / 胜局 ${item.wins || 0}`;
    return `
      <div class="move ${self ? 'is-current' : ''}">
        <div>
          <strong>#${item.rank || '-'} ${escapeHtml(item.username || '')}${self ? '（你）' : ''}</strong>
          <div class="muted">${metrics}</div>
        </div>
      </div>
    `;
  }).join('');
}

function renderActivityBanner(room, game) {
  const isFinished = game && (game.status === 'FINISHED' || game.status === 'ARCHIVED');
  const gameType = (game && game.gameType) || (room && room.gameType) || 'XIANGQI';
  const gameTypeLabel = gameTypeDisplayLabel(gameType);
  const statusLabel = isFinished ? '已完赛' : (game ? liveGameStatusLabel(game.status) : (room ? liveGameStatusLabel(room.status) : '活动中'));
  const title = isFinished ? '查看已结束对局' : (game ? '继续当前对局' : '返回活动房间');
  const btnText = isFinished ? '对局复盘' : (game ? '回到对局' : '回到房间');
  const navTarget = isFinished ? `analysis/${game.gameId}` : (game ? `game/${game.gameId}` : `room/${room.roomId}`);

  return `
    <div class="activityBanner">
      <div>
        <strong>${title}</strong>
        <div class="muted">${gameTypeLabel} · ${statusLabel}</div>
      </div>
      <button class="btn" data-nav="${navTarget}">${btnText}</button>
    </div>
  `;
}

function renderPlay(route) {
  if (route && route.id === 'xiangqi') {
    return renderPlayXiangqi();
  }
  if (route && route.id === 'gomoku') {
    return renderPlayGomoku();
  }
  return renderPlayLobbyDesk();
}

function renderRoom(roomId) {
  const err = getRouteError('room', roomId);
  if (err) {
    return renderRouteErrorPanel({
      badge: err.status === 401 ? '需要登录' : '房间异常',
      title: err.title || '该房间不存在或已关闭',
      message: err.message || '房间可能已被房主解散、超时关闭，或房间链接不正确。',
      backNav: 'play',
      backText: '返回对局大厅',
      actionNav: 'play/xiangqi',
      actionText: '创建新房间',
      retryType: 'room',
      retryId: roomId,
      showAuth: err.status === 401
    });
  }
  const room = state.room;
  if (!room || room.roomId !== roomId) {
    const key = `room:${roomId}`;
    if (!state.routeLoading[key]) {
      loadRoom(roomId);
    }
    return '<section class="panel"><h2 class="sectionTitle">房间加载中…</h2><p class="muted">正在获取房间信息，请稍候</p></section>';
  }
  const score = room.seriesScore || { host: 0, guest: 0 };
  const betweenGames = room.status === 'BETWEEN_GAMES' || room.status === 'FINISHED';
  const rematch = room.rematch;
  const roundText = `第 ${Math.max(1, Number(room.roundIndex || 1))} 局 · 局分 ${Number(score.host || 0)}-${Number(score.guest || 0)}`;
  return `
    <section class="panel">
      <div class="roomRow">
        <span class="pill">房间码 ${room.roomCode}</span>
        <span class="pill">${gameTypeDisplayLabel(room.gameType)}</span>
        <span class="pill">${escapeHtml(roundText)}</span>
      </div>
      <h2 class="sectionTitle">${betweenGames ? '这一局已落定，再约一盘' : '邀请对手加入并准备'}</h2>
      <p class="muted">${betweenGames ? '房间码与局分会继续保留；再战默认交换先后手。' : `分享当前链接或房间码。双方都点击准备后会自动进入在线对局。时长 ${Math.round((room.initialTimeSeconds || 600) / 60)} 分钟（包干）。`}</p>
      <div class="split compactSplit">
        <div class="card">
          <div class="meta">房主</div>
          <h3>${room.host.username}</h3>
          <p>${room.hostReady ? '已准备' : '等待准备'}</p>
        </div>
        <div class="card">
          <div class="meta">对手</div>
          <h3>${room.guest ? room.guest.username : '等待加入'}</h3>
          <p>${room.guest ? (room.guestReady ? '已准备' : '等待准备') : '打开链接即可加入'}</p>
        </div>
      </div>
      ${betweenGames ? `<div class="rematchBar"><span>${rematch ? `${escapeHtml(rematch.offeredByUsername || '对手')} 已发起再战请求` : '双方可发起再战，也可继续手动准备'}</span><div>${renderOnlineRematchActions({ roomId: room.roomId })}</div></div>` : ''}
      <div class="roomRow" style="margin-top:18px">
        ${room.guest || isRoomHost(room) ? '' : '<button class="ghost" data-action="join-room">加入当前房间</button>'}
        <button class="ghost" data-action="share-room" data-room-code="${escapeHtml(room.roomCode || '')}">分享房间</button>
        <button class="btn" data-action="toggle-ready">${isViewerReady(room) ? '取消准备' : '我已准备'}</button>
        ${room.status === 'PLAYING' && room.gameId ? `<button class="btn" data-nav="game/${room.gameId}">进入对局</button>` : ''}
        ${betweenGames && room.lastGameId ? `<button class="ghost" data-nav="analysis/${room.lastGameId}">复盘上一局</button>` : ''}
        ${!isRoomHost(room) && room.status !== 'PLAYING' ? '<button class="ghost danger" data-action="leave-room">离开房间</button>' : ''}
        ${isRoomHost(room) && room.status !== 'PLAYING' ? '<button class="ghost danger" data-action="close-room">关闭房间</button>' : ''}
      </div>
    </section>
  `;
}

function renderGame(gameId) {
  const err = getRouteError('game', gameId);
  if (err) {
    return renderRouteErrorPanel({
      badge: '对局异常',
      title: '该对局不存在或已结束',
      message: err.message || '对局可能已彻底结束并归档，或对局链接无效。',
      backNav: 'play',
      backText: '返回对局大厅',
      actionNav: 'play/xiangqi',
      actionText: '创建新对局',
      retryType: 'game',
      retryId: gameId
    });
  }
  const game = state.game;
  if (!game || game.gameId !== gameId) {
    const key = `game:${gameId}`;
    if (!state.routeLoading[key]) {
      loadGame(gameId);
    }
    return '<section class="panel"><h2 class="sectionTitle">对局加载中…</h2><p class="muted">正在连接棋局，请稍候</p></section>';
  }
  if (game.isTraining) {
    return renderPracticeView(game);
  }
  return renderOnlineGameView(game);
}

function renderPractice(gameId) {
  const err = getRouteError('practice', gameId);
  if (err) {
    return renderRouteErrorPanel({
      badge: '练习异常',
      title: '该练习局不存在或已失效',
      message: err.message || '练习局可能已结束或配置已失效。',
      backNav: 'learn/puzzles/ALL',
      backText: '返回学习题库',
      actionNav: 'play',
      actionText: '对局大厅',
      retryType: 'practice',
      retryId: gameId
    });
  }
  const game = state.game;
  if (!game || game.gameId !== gameId) {
    const key = `practice:${gameId}`;
    if (!state.routeLoading[key]) {
      loadPractice(gameId);
    }
    return '<section class="panel"><h2 class="sectionTitle">练习局加载中…</h2><p class="muted">正在准备 AI 对局，请稍候</p></section>';
  }
  return renderPracticeView(game);
}

function renderPlaybackControls(step, totalSteps) {
  return `
    <div class="playbackControls">
      <button class="playback-btn" data-analysis-step="0" title="开局">|&lt;</button>
      <button class="playback-btn" data-analysis-step="${Math.max(0, step - 1)}" title="上一步">&lt;</button>
      <button class="playback-btn-center" disabled style="font-size:12px;padding:2px 8px;border:none;background:transparent;color:var(--ink-muted);cursor:default">${step} / ${totalSteps}</button>
      <button class="playback-btn" data-analysis-step="${Math.min(totalSteps, step + 1)}" title="下一步">&gt;</button>
      <button class="playback-btn" data-analysis-step="${totalSteps}" title="终局">&gt;|</button>
    </div>
  `;
}

function renderMovesTableHtml(game, isAnalysis = false, currentStep = null) {
  const moves = (game && game.moves) || [];
  if (!moves.length) {
    return '<div class="banner" style="text-align:center;padding:28px 12px;color:var(--ink-muted)">等待第一步落子。</div>';
  }
  const isXiangqi = game.gameType === 'XIANGQI';
  const headerLeft = isXiangqi ? '红方 (我)' : '黑方';
  const headerRight = isXiangqi ? '黑方 (对手)' : '白方';
  const activeStep = isAnalysis ? (currentStep != null ? currentStep : state.analysisStep) : moves.length;

  const rounds = [];
  for (let i = 0; i < moves.length; i += 2) {
    const roundNumber = Math.floor(i / 2) + 1;
    const firstMove = moves[i];
    const secondMove = moves[i + 1] || null;
    rounds.push({ roundNumber, firstMove, secondMove });
  }

  const rows = rounds.map(r => {
    const firstActive = r.firstMove && activeStep === r.firstMove.index;
    const secondActive = r.secondMove && activeStep === r.secondMove.index;
    const firstNotation = r.firstMove ? escapeHtml(formatMoveNotation(r.firstMove, game.gameType)) : '';
    const secondNotation = r.secondMove ? escapeHtml(formatMoveNotation(r.secondMove, game.gameType)) : '';

    const firstCell = r.firstMove ? `
      <span class="moveStep ${firstActive ? 'is-active' : ''}" data-analysis-step="${r.firstMove.index}">
        ${firstNotation}
        ${firstActive ? '<span class="moveDot"></span>' : ''}
      </span>
    ` : '';

    const secondCell = r.secondMove ? `
      <span class="moveStep ${secondActive ? 'is-active' : ''}" data-analysis-step="${r.secondMove.index}">
        ${secondNotation}
        ${secondActive ? '<span class="moveDot"></span>' : ''}
      </span>
    ` : '';

    return `
      <tr class="moveRowTr">
        <td class="roundCol">${r.roundNumber}</td>
        <td class="moveCol">${firstCell}</td>
        <td class="moveCol">${secondCell}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="movesTableWrap">
      <table class="movesTable">
        <thead>
          <tr>
            <th class="roundCol">回合</th>
            <th class="moveCol">${headerLeft}</th>
            <th class="moveCol">${headerRight}</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>
  `;
}

function renderRightSidebar(game, isAnalysis = false) {
  const activeTab = state.gameRightTab || 'moves';
  
  // Tab headers
  const tabs = `
    <div class="gameSidebarTabs">
      <button class="tab-btn ${activeTab === 'status' ? 'active' : ''}" data-game-tab="status">局势</button>
      <button class="tab-btn ${activeTab === 'moves' ? 'active' : ''}" data-game-tab="moves">棋谱</button>
      <button class="tab-btn ${activeTab === 'analysis' ? 'active' : ''}" data-game-tab="analysis">分析</button>
      <button class="tab-btn ${activeTab === 'settings' ? 'active' : ''}" data-game-tab="settings">设置</button>
    </div>
  `;
  
  let contentHtml = '';
  if (activeTab === 'status') {
    if (isAnalysis) {
      const step = Math.max(0, Math.min(state.analysisStep, (game.historyBoards || []).length - 1));
      contentHtml = `
        <div class="tabContent statusContent">
          <div class="statusField">
            <span class="label">当前类型</span>
            <span class="val">${game.gameType === 'XIANGQI' ? '中国象棋' : '五子棋'}</span>
          </div>
          <div class="statusField">
            <span class="label">对局状态</span>
            <span class="val">${escapeHtml(game.status || '已归档')}</span>
          </div>
          <div class="statusField">
            <span class="label">当前步数</span>
            <span class="val">${step} / ${Math.max(0, (game.historyBoards || []).length - 1)} 步</span>
          </div>
          <div class="statusField">
            <span class="label">对弈形式</span>
            <span class="val">${game.isTraining ? 'AI 练习局' : '真人联机对局'}</span>
          </div>
        </div>
      `;
    } else {
      contentHtml = `
        <div class="tabContent statusContent">
          <div class="statusField">
            <span class="label">对局类型</span>
            <span class="val">${game.gameType === 'XIANGQI' ? '中国象棋' : '五子棋'}</span>
          </div>
          <div class="statusField">
            <span class="label">当前状态</span>
            <span class="val">${game.status === 'PLAYING' ? '激烈对弈中' : '对局已结束'}</span>
          </div>
          <div class="statusField">
            <span class="label">总局时</span>
            <span class="val">${game.initialTimeSeconds ? formatClock(game.initialTimeSeconds) : '-'}</span>
          </div>
          <div class="statusField">
            <span class="label">当前剩余</span>
            <span class="val">${formatClock(Math.max(game.firstRemainingSeconds || 0, game.secondRemainingSeconds || 0))}</span>
          </div>
          <div class="statusField">
            <span class="label">红方选手</span>
            <span class="val">${escapeHtml((game.players && game.players.first && game.players.first.username) || (game.viewerSide === 'RED' ? (state.me ? state.me.username : '玩家') : '内置AI'))}</span>
          </div>
          <div class="statusField">
            <span class="label">黑方选手</span>
            <span class="val">${escapeHtml((game.players && game.players.second && game.players.second.username) || (game.viewerSide === 'BLACK' ? (state.me ? state.me.username : '玩家') : '内置AI'))}</span>
          </div>
        </div>
      `;
    }
  } else if (activeTab === 'analysis') {
    const hint = isAnalysis
      ? '复盘分析中，支持按步回看局面。引擎形势评估尚未接入。'
      : (game.gameType === 'XIANGQI'
        ? '棋虽百变，理归一贯。当前仅提供着法记录与复盘入口，无实时引擎评分。'
        : '五子连珠，守中带攻。当前仅提供着法记录与复盘入口，无实时引擎评分。');
    contentHtml = `
      <div class="tabContent analysisContent">
        <div class="analysisBanner">
          <span class="icon">💡</span>
          <p>${hint}</p>
        </div>
        <div class="banner muted">复盘回放可用；局面形势评估功能尚未接入，不展示模拟评分。</div>
      </div>
    `;
  } else if (activeTab === 'settings') {
    const soundOn = state.soundEnabled !== false;
    const theme = state.boardTheme || 'wood';
    contentHtml = `
      <div class="tabContent settingsContent">
        <div class="settingRow">
          <span>对局落子音效</span>
          <button class="btn btn-small ${soundOn ? 'btn-red' : 'ghost'}" data-action="toggle-sound">
            ${soundOn ? '开启' : '关闭'}
          </button>
        </div>
        <div class="settingRow">
          <span>视觉背景主题</span>
          <button class="btn btn-small btn-red" data-action="toggle-theme">${theme === 'wood' ? '古雅木纹' : '清雅水墨'}</button>
        </div>
        <div class="settingRow">
          <span>翻转对局棋盘</span>
          <button class="btn btn-small ghost" data-action="flip-board">翻转</button>
        </div>
      </div>
    `;
  } else {
    if (isAnalysis) {
      const step = Math.max(0, Math.min(state.analysisStep, (game.historyBoards || []).length - 1));
      contentHtml = `
        <div class="tabContent movesContent">
          <div class="moves scrollable" data-analysis-moves>
            ${renderMovesTableHtml(game, true, step)}
          </div>
          ${renderPlaybackControls(step, Math.max(0, (game.historyBoards || []).length - 1))}
        </div>
      `;
    } else {
      const totalMoves = (game.moves || []).length;
      contentHtml = `
        <div class="tabContent movesContent">
          <div class="moves scrollable" data-live-moves>
            ${renderMovesTableHtml(game, false)}
          </div>
          ${renderPlaybackControls(totalMoves, totalMoves)}
        </div>
      `;
    }
  }

  return `
    <section class="panel recordPane boardSidebar">
      ${tabs}
      <div class="tabContainer">
        ${contentHtml}
      </div>
    </section>
  `;
}

function renderOnlineGameView(game) {
  const board = renderPlayableBoardByGameType(game, resolveBoardRenderOptions(game, { page: 'game' }));
  const drawOffer = game.drawOffer;
  const viewerSide = game.viewerSide || inferViewerSide(game);
  const opponentSide = resolveOpponentSide(game, viewerSide);
  const canRespondDraw = drawOffer && drawOffer.side !== viewerSide;
  const canOfferDraw = game.status === 'PLAYING' && !drawOffer;
  const firstPlayer = (game.players && game.players.first) || {};
  const secondPlayer = (game.players && game.players.second) || {};

  const themeClass = (game.gameType === 'XIANGQI' ? 'xiangqiTheme' : 'gomokuTheme') + ' ' + (state.boardTheme === 'ink' ? 'theme-ink' : 'theme-wood');

  const isViewerFirst = viewerSide ? (viewerSide === firstPlayer.side) : true;
  const opponentSlot = isViewerFirst ? 'second' : 'first';
  const selfSlot = isViewerFirst ? 'first' : 'second';

  return `
    <div class="boardPage boardPage--desk boardPage--strict ${themeClass}">
      ${renderMobileMatchChrome(game, { mode: 'online', backNav: 'play' })}
      ${renderBoardPaneTabs()}
      <div class="boardDesk boardDesk--game">
        <!-- 左栏 (玩家卡片栏，垂直堆叠严格对齐真源) -->
        <aside class="panel boardRail boardRail--players">
          <div class="boardRailHeader">
            <div>
              <div class="meta">在线对局</div>
              <h2 class="sectionTitle">对局桌</h2>
            </div>
            <span class="pill pill--mode pill--${game.gameType === 'XIANGQI' ? 'xiangqi' : 'gomoku'}">${game.gameType === 'XIANGQI' ? '象棋' : '五子棋'}</span>
          </div>

          <div class="clockGrid" data-live-clock-grid>
            ${renderClockCard(game, 'first')}
            ${renderClockCard(game, 'second')}
          </div>

          <div class="boardRailNote" data-live-rail-note>
            <div>局时规则: <strong>${formatClock(game.initialTimeSeconds || 900)}（包干）</strong></div>
            <div>步时规则: <strong>不限（无单步限时）</strong></div>
            <div>当前扣时: <strong>${activeDeductingSideText(game)}</strong></div>
            <div>视角: <strong>${viewerSide ? sideLabel(game.gameType, viewerSide) : '观战'}</strong></div>
          </div>

          <div class="boardRailAtmosphere" aria-hidden="true">
            ${renderBoardAtmosphereSvg(game.gameType)}
          </div>
        </aside>

        <!-- 中栏 (自适应棋盘区，中心视觉) -->
        <section class="boardWrap boardPane boardPane--game boardStage">
          <div class="gameMetaRow">
            <span class="pill pill--name">${gameTypeDisplayLabel(game.gameType)}</span>
            <span class="pill pill--turn" data-live-turn style="${game.status === 'PLAYING' ? '' : 'display:none'}">轮到 ${turnTextForViewer(game, viewerSide)}</span>
            <span class="pill" data-live-game-status style="${game.status === 'PLAYING' ? 'display:none' : ''}">${liveGameStatusLabel(game.status)}</span>
            <span class="pill" data-live-game-termination style="${game.terminationReason ? '' : 'display:none'}">${liveTerminationLabel(game.terminationReason)}</span>
          </div>
          <div class="status ${state.interactionError && Date.now() < state.interactionErrorExpireAt ? 'status--error' : (onlineCheckNotice(game) ? 'status--check' : '')}" data-live-status>${state.interactionError && Date.now() < state.interactionErrorExpireAt ? escapeHtml(state.interactionError) : onlineGameStatusText(game)}</div>
          <div data-live-draw-offer>${drawOffer ? renderDrawOfferBanner(drawOffer, canRespondDraw) : ''}</div>
          <div class="boardHost" data-live-board-host>${board}</div>
          <div class="boardStageWatermark" aria-hidden="true">${renderBoardAtmosphereSvg(game.gameType)}</div>
          <div class="roomRow woodActions" data-live-game-actions>
            ${renderOnlineGameActions(game, canOfferDraw)}
          </div>
        </section>

        <!-- 右栏 (Tab栏 + 谱表格 + 步进控制) -->
        ${renderRightSidebar(game, false)}
      </div>
    </div>
  `;
}

function renderOnlineGameActions(game, canOfferDraw) {
  return `
    <button class="ghost actionBtn--undo" disabled title="在线真人对局不支持单方悔棋">${mobileIcon('undo')}<span>悔棋</span></button>
    ${canOfferDraw ? '<button class="ghost actionBtn--draw" data-action="offer-draw">' + mobileIcon('handshake') + '<span>求和</span></button>' : '<button class="ghost actionBtn--draw" disabled>' + mobileIcon('handshake') + '<span>求和</span></button>'}
    ${game.status === 'PLAYING' ? '<button class="ghost actionBtn--resign" data-action="resign">' + mobileIcon('flag') + '<span>认输</span></button>' : '<button class="ghost actionBtn--resign" disabled>' + mobileIcon('flag') + '<span>认输</span></button>'}
    <button class="ghost actionBtn--leave" data-nav="room/${game.roomId || ''}">${mobileIcon('leave')}<span>离开</span></button>
  `;
}

function renderBoardAtmosphereSvg(gameType) {
  if (gameType === 'XIANGQI') {
    return `
      <svg viewBox="0 0 220 95" fill="none" xmlns="http://www.w3.org/2000/svg" class="boardAtmosphereSvg boardAtmosphereSvg--boat" aria-label="水墨扁舟">
        <path d="M 90 52 Q 130 35, 170 46 T 220 42 L 220 70 L 90 70 Z" fill="#8C8375" fill-opacity="0.25"/>
        <path d="M 156 32 Q 161 27, 166 31 Q 171 27, 176 32" stroke="#4A4237" stroke-width="1.3" stroke-linecap="round" fill="none" stroke-opacity="0.75"/>
        <path d="M 172 25 Q 176 21, 180 24 Q 184 21, 188 25" stroke="#4A4237" stroke-width="1.1" stroke-linecap="round" fill="none" stroke-opacity="0.7"/>
        <path d="M 0 68 Q 60 60, 120 66 T 220 64 L 220 95 L 0 95 Z" fill="#C4BCAD" fill-opacity="0.32"/>
        <path d="M 15 75 Q 85 70, 150 74 T 220 72 L 220 95 L 15 95 Z" fill="#AEA595" fill-opacity="0.3"/>
        <path d="M 10 78 C 35 76, 60 79, 85 77" stroke="#5E5649" stroke-width="1.4" stroke-linecap="round" stroke-opacity="0.7"/>
        <path d="M 125 79 C 155 77, 185 81, 215 78" stroke="#5E5649" stroke-width="1.4" stroke-linecap="round" stroke-opacity="0.7"/>
        <path d="M 35 85 C 75 83, 115 87, 155 84" stroke="#6D6558" stroke-width="1.2" stroke-linecap="round" stroke-opacity="0.65"/>
        <path d="M 80 91 C 115 89, 150 92, 190 90" stroke="#7A7264" stroke-width="1.1" stroke-linecap="round" stroke-opacity="0.6"/>
        <ellipse cx="80" cy="80" rx="46" ry="4" fill="#332B22" fill-opacity="0.25"/>
        <path d="M 24 65 C 45 74, 115 74, 136 63 C 118 80, 42 80, 24 65 Z" fill="#3E3428" fill-opacity="0.95" stroke="#221C16" stroke-width="1.3" stroke-opacity="0.95"/>
        <path d="M 30 67 C 50 73, 110 73, 130 65" stroke="#5C4F3E" stroke-width="1" stroke-linecap="round" stroke-opacity="0.85"/>
        <path d="M 55 72 C 56 57, 85 57, 86 72 Z" fill="#524434" fill-opacity="0.95" stroke="#261E16" stroke-width="1.2"/>
        <path d="M 65 71 C 66 61, 75 61, 76 71" stroke="#75644F" stroke-width="1" stroke-linecap="round" stroke-opacity="0.9"/>
        <polygon points="97,50 111,50 104,43" fill="#3D3123" stroke="#1F1811" stroke-width="1"/>
        <ellipse cx="104" cy="50" rx="8" ry="2" fill="#4A3C2D" stroke="#1F1811" stroke-width="0.8"/>
        <path d="M 101 51 C 100 58, 99 65, 98 71 L 110 71 C 109 65, 108 58, 107 51 Z" fill="#2B2117" fill-opacity="0.95" stroke="#1A140E" stroke-width="0.8"/>
        <line x1="98" y1="41" x2="120" y2="84" stroke="#1E1710" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    `;
  }
  return `
    <svg viewBox="0 0 220 95" fill="none" xmlns="http://www.w3.org/2000/svg" class="boardAtmosphereSvg boardAtmosphereSvg--gomoku" aria-label="水墨棋篓与雅竹">
      <path d="M 20 95 C 24 64, 32 36, 44 10" stroke="#25382B" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="24" y1="68" x2="28" y2="67" stroke="#16231A" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="32" y1="42" x2="36" y2="41" stroke="#16231A" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M 26 67 C 17 64, 6 63, -3 67 C 7 69, 17 69, 26 67 Z" fill="#314838" fill-opacity="0.95" stroke="#17241C" stroke-width="0.8"/>
      <path d="M 27 66 C 38 60, 50 59, 60 63 C 49 65, 38 65, 27 66 Z" fill="#24372A" fill-opacity="0.95" stroke="#142017" stroke-width="0.8"/>
      <path d="M 27 68 C 22 75, 12 80, 2 83 C 9 79, 18 75, 27 68 Z" fill="#3D5644" fill-opacity="0.9" stroke="#1A281E" stroke-width="0.8"/>
      <path d="M 34 41 C 23 35, 11 33, 0 36 C 11 39, 22 40, 34 41 Z" fill="#344D3B" fill-opacity="0.95" stroke="#19271E" stroke-width="0.8"/>
      <path d="M 35 40 C 46 33, 60 30, 72 34 C 60 37, 47 38, 35 40 Z" fill="#24372A" fill-opacity="0.95" stroke="#142017" stroke-width="0.8"/>
      <path d="M 35 42 C 40 48, 52 52, 63 53 C 53 50, 44 46, 35 42 Z" fill="#3E5846" fill-opacity="0.9" stroke="#1B2A20" stroke-width="0.8"/>
      <path d="M 43 14 C 36 7, 25 4, 13 6 C 23 9, 33 11, 43 14 Z" fill="#3A5342" fill-opacity="0.92" stroke="#1C2B21" stroke-width="0.8"/>
      <path d="M 44 12 C 54 5, 67 2, 79 4 C 67 7, 55 9, 44 12 Z" fill="#24372A" fill-opacity="0.95" stroke="#142017" stroke-width="0.8"/>
      <path d="M 45 10 C 49 2, 54 -4, 60 -7 C 58 1, 52 6, 45 10 Z" fill="#425E4B" fill-opacity="0.88"/>
      <ellipse cx="150" cy="88" rx="42" ry="5.5" fill="#332B22" fill-opacity="0.25"/>
      <path d="M 118 76 C 118 57, 130 46, 150 46 C 170 46, 182 57, 182 76 C 182 86, 170 89, 150 89 C 130 89, 118 86, 118 76 Z" fill="#5C4A38" fill-opacity="0.95" stroke="#251C13" stroke-width="1.4"/>
      <ellipse cx="150" cy="49" rx="23" ry="6" fill="#3C2E21" stroke="#20170F" stroke-width="1.2"/>
      <ellipse cx="150" cy="49" rx="20" ry="4.5" fill="#1E1610"/>
      <ellipse cx="144" cy="48.5" rx="5.5" ry="3" fill="#FAF6EE" stroke="#8C8375" stroke-width="0.8"/>
      <ellipse cx="154" cy="49.5" rx="5.5" ry="3" fill="#1C1814" stroke="#0C0A08" stroke-width="0.8"/>
      <ellipse cx="149" cy="49" rx="5.2" ry="2.8" fill="#F0EBE1" stroke="#8C8375" stroke-width="0.8"/>
      <ellipse cx="94" cy="85.5" rx="9" ry="3.5" fill="#332B22" fill-opacity="0.22"/>
      <ellipse cx="94" cy="84" rx="8.5" ry="5.2" fill="#FAF6EE" stroke="#8C8375" stroke-width="1.2"/>
      <ellipse cx="92.5" cy="83" rx="5" ry="2.5" fill="#FFFFFF"/>
      <ellipse cx="112" cy="87.5" rx="9.5" ry="3.8" fill="#332B22" fill-opacity="0.25"/>
      <ellipse cx="112" cy="86" rx="9" ry="5.5" fill="#1F1A15" stroke="#0D0B08" stroke-width="1.2"/>
      <ellipse cx="110.5" cy="85" rx="5" ry="2.2" fill="#4A4136" fill-opacity="0.7"/>
      <ellipse cx="184" cy="86.5" rx="8.5" ry="3.2" fill="#332B22" fill-opacity="0.2"/>
      <ellipse cx="184" cy="85" rx="8" ry="4.8" fill="#FAF6EE" stroke="#8C8375" stroke-width="1.2"/>
      <ellipse cx="182.5" cy="84" rx="4.5" ry="2.2" fill="#FFFFFF"/>
    </svg>
  `;
}

function renderPracticeView(game) {
  const board = renderPlayableBoardByGameType(game, resolveBoardRenderOptions(game, { page: 'practice' }));
  const ai = practiceAiMeta(game);
  const undoDisabledReason = practiceUndoDisabledReason(game);
  const undoDisabled = !!undoDisabledReason;
  const viewerSide = game.viewerSide || inferViewerSide(game);
  const themeClass = (game.gameType === 'XIANGQI' ? 'xiangqiTheme' : 'gomokuTheme') + ' ' + (state.boardTheme === 'ink' ? 'theme-ink' : 'theme-wood');

  const getAvatar = (username, color) => {
    const char = escapeHtml((username || 'AI').slice(0, 1));
    return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='19' fill='${color}'/%3E%3Ctext x='20' y='26' text-anchor='middle' font-size='18' fill='white' font-family='KaiTi, STKaiti, serif' font-weight='bold'%3E${char}%3C/text%3E%3C/svg%3E`;
  };

  const playerSide = viewerSide || (game.gameType === 'GOMOKU' ? 'BLACK' : 'RED');
  const aiSide = game.aiSide || ai.side || (game.gameType === 'GOMOKU' ? (playerSide === 'BLACK' ? 'WHITE' : 'BLACK') : (playerSide === 'RED' ? 'BLACK' : 'RED'));
  const playerSideChar = playerSide === 'RED' ? '红' : (playerSide === 'WHITE' ? '白' : '黑');
  const aiSideChar = aiSide === 'RED' ? '红' : (aiSide === 'WHITE' ? '白' : '黑');

  const aiColor = '%234D6756'; // 竹青
  const playerColor = playerSide === 'RED' ? '%238B2E2E' : (playerSide === 'WHITE' ? '%237A8B99' : '%232C2A26');

  const aiActive = game.status === 'PLAYING' && game.currentTurn !== viewerSide;
  const playerActive = game.status === 'PLAYING' && game.currentTurn === viewerSide;

  return `
    <div class="boardPage boardPage--practice boardPage--desk boardPage--strict ${themeClass}">
      ${renderMobileMatchChrome(game, { mode: 'practice', backNav: 'home' })}
      ${renderBoardPaneTabs()}
      <div class="boardDesk boardDesk--practice">
        <!-- 左栏 (玩家卡片栏，垂直堆叠) -->
        <aside class="panel boardRail boardRail--practice">
          <div class="boardRailHeader">
            <div>
              <div class="meta">AI 棋桌</div>
              <h2 class="sectionTitle">练习信息</h2>
            </div>
            <span class="pill pill--mode pill--${game.gameType === 'XIANGQI' ? 'xiangqi' : 'gomoku'}">${game.gameType === 'XIANGQI' ? '象棋' : '五子棋'}</span>
          </div>

          <div class="clockGrid practiceGrid">
            <!-- 左：真人 -->
            <div class="boardPlayerCard boardPlayerCard--self ${playerActive ? 'is-active' : ''}" data-clock-card="${playerSide}">
              <div class="boardPlayerCardTop">
                <span class="sideBadge mobileSideBadge is-${playerSide.toLowerCase()}">${playerSideChar}</span>
                <img class="avatar" src="${getAvatar(state.me ? state.me.username : '我', playerColor)}" />
                <div class="userMeta">
                  <strong>${escapeHtml(state.me ? state.me.username : '棋客')}</strong>
                  <span class="vipBadge">${sideLabel(game.gameType, playerSide)} · 业余棋手</span>
                </div>
              </div>
              <div class="boardPlayerClockBlock">
                <div class="boardPlayerClock ${playerActive ? 'is-ticking' : ''}">不限时</div>
                <div class="clockTimingStatus ${playerActive ? 'is-active' : 'is-idle'}">人机练习 · 无步时限制</div>
              </div>
              ${playerActive ? '<div class="turnBadge active">我的回合</div>' : '<div class="turnBadge is-waiting-turn">等待AI走棋</div>'}
            </div>

            <!-- 右：AI -->
            <div class="boardPlayerCard boardPlayerCard--ai ${aiActive ? 'is-active' : ''}" data-clock-card="${aiSide}">
              <div class="boardPlayerCardTop">
                <span class="sideBadge mobileSideBadge is-${aiSide.toLowerCase()}">${aiSideChar}</span>
                <img class="avatar" src="${getAvatar('AI', aiColor)}" />
                <div class="userMeta">
                  <strong>AI 棋桌</strong>
                  <span class="vipBadge">${sideLabel(game.gameType, aiSide)} · 人机练习 <span class="difficultyPill mobileDifficultyPill">${escapeHtml(practiceDifficultyLabel(ai.difficulty))}</span></span>
                </div>
              </div>
              <div class="boardPlayerClockBlock">
                <div class="boardPlayerClock ${aiActive ? 'is-ticking' : ''}">${aiActive ? '思考中' : '不限时'}</div>
                <div class="clockTimingStatus ${aiActive ? 'is-active' : 'is-idle'}">${aiActive ? 'AI 正在计算着法' : '人机练习 · 无步时限制'}</div>
              </div>
              ${aiActive ? '<div class="turnBadge active">AI回合</div>' : '<div class="turnBadge is-waiting-turn">等待玩家走棋</div>'}
            </div>
          </div>

          <div class="boardRailNote">
            <div>AI 难度: <strong>${escapeHtml(practiceDifficultyLabel(ai.difficulty))}</strong></div>
            <div>AI 阵营: <strong>${sideLabel(game.gameType, aiSide)}</strong></div>
            <div>状态: <strong>${escapeHtml(practiceStatusText(game))}</strong></div>
          </div>

          <div class="boardRailAtmosphere" aria-hidden="true">
            ${renderBoardAtmosphereSvg(game.gameType)}
          </div>
        </aside>

        <!-- 中栏 (自适应棋盘区) -->
        <section class="boardWrap boardPane boardPane--practice boardStage">
          <div class="status ${state.interactionError && Date.now() < state.interactionErrorExpireAt ? 'status--error' : (onlineCheckNotice(game) ? 'status--check' : '')}" data-live-status>${state.interactionError && Date.now() < state.interactionErrorExpireAt ? escapeHtml(state.interactionError) : practiceStatusText(game)}</div>
          <div class="boardHost" data-live-board-host>${board}</div>
          <div class="boardStageWatermark" aria-hidden="true">${renderBoardAtmosphereSvg(game.gameType)}</div>
          
          <!-- 底部控制按钮组 (悔棋、认输、再来一局、离开) -->
          <div class="roomRow woodActions">
            ${game.status === 'PLAYING'
              ? `<button class="ghost actionBtn--undo" data-action="undo-practice" ${undoDisabled ? 'disabled' : ''} title="${escapeHtml(undoDisabledReason || '回合悔棋')}">${mobileIcon('undo')}<span>悔棋</span></button>
                 <button class="ghost actionBtn--draw" disabled title="人机练习暂不支持求和">${mobileIcon('handshake')}<span>求和</span></button>
                 <button class="ghost actionBtn--resign" data-action="resign">${mobileIcon('flag')}<span>认输</span></button>`
              : '<button class="btn btn-cinnabar" data-action="practice-rematch">再开一局</button>'}
            <button class="ghost actionBtn--leave" data-nav="home">${mobileIcon('leave')}<span>离开</span></button>
          </div>
        </section>

        <!-- 右栏 -->
        ${renderRightSidebar(game, false)}
      </div>
    </div>
  `;
}

function renderClockCard(game, slot) {
  if (!game || !game.players) return '';
  const player = slot === 'first' ? game.players.first : game.players.second;
  if (!player) return '';
  const side = player.side;
  const active = game.status === 'PLAYING' && game.currentTurn === side;
  const remaining = slot === 'first' ? effectiveRemaining(game, game.firstRemainingSeconds, side) : effectiveRemaining(game, game.secondRemainingSeconds, side);
  const baseRemaining = slot === 'first' ? (game.firstRemainingSeconds || 0) : (game.secondRemainingSeconds || 0);

  const getAvatar = (username, color) => {
    const char = escapeHtml((username || '棋').slice(0, 1));
    return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='19' fill='${color}'/%3E%3Ctext x='20' y='26' text-anchor='middle' font-size='18' fill='white' font-family='KaiTi, STKaiti, serif' font-weight='bold'%3E${char}%3C/text%3E%3C/svg%3E`;
  };

  const color = side === 'RED' ? '%238B2E2E' : (side === 'WHITE' ? '%237A8B99' : '%232C2A26');
  const label = side === 'RED' ? '红方' : (side === 'BLACK' ? '黑方' : (side === 'WHITE' ? '白方' : '棋手'));
  const level = side === 'RED' ? '业余1段 2527' : '业余1段 2344';

  let turnBadgeHtml = '';
  if (game.status === 'PLAYING') {
    if (active) {
      turnBadgeHtml = `<div class="turnBadge active">${label}走棋</div>`;
    } else {
      turnBadgeHtml = `<div class="turnBadge is-waiting-turn">等待对方走棋</div>`;
    }
  } else if (game.status === 'WAITING') {
    turnBadgeHtml = `<div class="turnBadge">等待中</div>`;
  } else if (game.status === 'FINISHED') {
    turnBadgeHtml = `<div class="turnBadge">已结束</div>`;
  } else if (game.status === 'BETWEEN_GAMES') {
    turnBadgeHtml = `<div class="turnBadge">局间等待</div>`;
  } else {
    turnBadgeHtml = `<div class="turnBadge">${escapeHtml(game.status || '-')}</div>`;
  }

  const roundCount = Math.floor(((game.moves || []).length + 1) / 2);
  const roundInfo = roundCount > 0 ? ` · ${roundCount}回合` : '';

  return `
    <div class="boardPlayerCard ${active ? 'is-active' : ''}" data-clock-card="${side}">
      <div class="boardPlayerCardTop">
        <span class="sideBadge mobileSideBadge is-${String(side || '').toLowerCase()}">${side === 'RED' ? '红' : (side === 'BLACK' ? '黑' : (side === 'WHITE' ? '白' : '棋'))}</span>
        <img class="avatar" src="${getAvatar(player.username, color)}" />
        <div class="userMeta">
          <strong>${escapeHtml(player.username || '棋手')}</strong>
          <span class="vipBadge">${label} · ${level}</span>
        </div>
      </div>
      <div class="boardPlayerClockBlock">
        <div class="boardPlayerClock ${active ? 'is-ticking' : ''}" data-clock-value="${side}" data-remaining-base="${baseRemaining}">${formatClock(remaining)}</div>
        <div class="clockTimingStatus ${active ? 'is-active' : 'is-idle'}">
          步时 不限 | 剩余 ${formatClock(remaining)}
        </div>
      </div>
      ${turnBadgeHtml}
    </div>
  `;
}

function renderDrawOfferBanner(drawOffer, canRespondDraw) {
  return `
    <div class="banner actionBanner">
      <div>
        <strong>${drawOffer.username}</strong> 发起了求和请求
      </div>
      <div class="roomRow">
        ${canRespondDraw ? '<button class="btn" data-action="accept-draw">接受</button><button class="ghost" data-action="reject-draw">拒绝</button>' : '<span class="muted">等待对手回应</span>'}
      </div>
    </div>
  `;
}

function renderAnalysis(gameId) {
  const err = getRouteError('analysis', gameId);
  if (err) {
    return renderRouteErrorPanel({
      badge: '复盘异常',
      title: '该对局分析不存在或已被清理',
      message: err.message || '对局记录可能未落盘或已被系统清理。',
      backNav: 'play',
      backText: '返回对局大厅',
      actionNav: 'watch',
      actionText: '观战大厅',
      retryType: 'analysis',
      retryId: gameId
    });
  }
  const analysis = state.analysis;
  if (!analysis || analysis.gameId !== gameId) {
    const key = `analysis:${gameId}`;
    if (!state.routeLoading[key]) {
      loadAnalysis(gameId);
    }
    return '<section class="panel"><h2 class="sectionTitle">分析加载中…</h2><p class="muted">正在解析棋谱步数，请稍候</p></section>';
  }
  const boards = analysis.historyBoards || [analysis.board || []];
  const step = Math.max(0, Math.min(state.analysisStep, boards.length - 1));
  const board = boards[step] || analysis.board || [];
  const move = step === 0 ? null : (analysis.moves || [])[step - 1];
  const marker = createMoveMarker(analysis.gameType, move, analysis.viewerSide || '');
  const summaryText = analysis.isTraining
    ? `${practiceOpponent(analysis)} · ${analysis.aiEngine || '-'} · ${analysis.difficulty || '-'}`
    : '归档对局回放';
  const themeClass = (analysis.gameType === 'XIANGQI' ? 'xiangqiTheme' : 'gomokuTheme') + ' ' + (state.boardTheme === 'ink' ? 'theme-ink' : 'theme-wood');
  
  return `
    <div class="boardPage boardPage--desk ${themeClass}">
      ${renderBoardPaneTabs()}
      <div class="boardDesk boardDesk--analysis">
        <aside class="panel boardRail boardRail--analysis">
          <div class="boardRailHeader">
            <div>
              <div class="meta">复盘分析</div>
              <h2 class="sectionTitle">局面概览</h2>
            </div>
            <span class="pill">${analysis.gameType === 'XIANGQI' ? '象棋' : '五子棋'}</span>
          </div>
          <div class="boardPlayerCard">
            <div class="boardPlayerMeta">状态</div>
            <strong>${escapeHtml(analysis.status || '-')}</strong>
            <div class="boardPlayerHint">${escapeHtml(summaryText)}</div>
          </div>
          <div class="boardRailNote">
            <div>当前步数 <strong>${step}/${Math.max(0, boards.length - 1)}</strong></div>
            <div>${move ? `${escapeHtml(move.side)} · ${escapeHtml(formatMoveNotation(move, analysis.gameType))}` : (analysis.initialFen ? '残局初始局面' : '开局局面')}</div>
          </div>
        </aside>
        <section class="boardWrap boardPane boardPane--analysis boardStage">
          <div class="gameMetaRow">
            <span class="pill">${analysis.gameType}</span>
            ${analysis.isTraining ? '<span class="pill">AI 练习</span>' : ''}
            <span class="pill">${analysis.status}</span>
            <span class="pill">步数 ${step}/${Math.max(0, boards.length - 1)}</span>
          </div>
          <div class="status">${summaryText}${move ? ` · ${move.side} ${formatMoveNotation(move, analysis.gameType)}` : step === 0 ? (analysis.initialFen ? ' · 残局初始局面' : ' · 开局局面') : ''}</div>
          <div class="boardHost" data-analysis-board-host>${renderAnalysisBoardByGameType(analysis.gameType, board, marker)}</div>
          
          <!-- 底部播放跳转控制的 DOM 重绘 -->
          ${renderPlaybackControls(step, boards.length - 1)}
        </section>
        
        <!-- 右栏 -->
        ${renderRightSidebar(analysis, true)}
      </div>
    </div>
  `;
}

function renderBoardPaneTabs() {
  const activeTab = state.boardPaneTab || 'board';
  return `
    <div class="boardMobileTabs">
      <button class="${activeTab === 'board' ? 'is-active btn' : 'ghost'}" data-board-pane="board">棋盘</button>
      <button class="${activeTab === 'moves' ? 'is-active btn' : 'ghost'}" data-board-pane="moves">棋谱</button>
    </div>
  `;
}

function getInitialSealChar(name, fallback = '棋') {
  const trimmed = String(name || '').trim();
  if (!trimmed) return fallback;
  const chars = Array.from(trimmed);
  const first = chars[0] || fallback;
  return /^[a-zA-Z]$/.test(first) ? first.toUpperCase() : first;
}

function renderProfileGuest() {
  return `
    <div class="profileGuestPage">
      <section class="panel profileGuestCard">
        <div class="profileGuestHead">
          <div class="avatar profileSealAvatar profileSealAvatar--guest"><span>客</span></div>
          <div class="profileGuestTitles">
            <span class="meta">轻弈知己 · 雅轩待客</span>
            <h2 class="sectionTitle">登堂入室，开启云端棋缘</h2>
            <p class="profileSlogan">登录账号即可同步段位战绩、保存研习进度，随时跨设备复盘弈局。</p>
          </div>
        </div>
        <div class="profileGuestActions">
          <button class="btn btn-red profileGuestBtn" data-auth-mode="login">立即登录</button>
          <button class="btn ghost profileGuestBtn" data-auth-mode="register">新弈客注册</button>
          <button class="ghost profileGuestBtn profileGuestBtn--browse" data-nav="play">客卿试局</button>
        </div>
      </section>

      <div class="profileGuestFeatures">
        <div class="panel guestFeatureItem">
          <div class="guestFeatureIcon"><span>谱</span></div>
          <div>
            <strong>名局留痕与对局复盘</strong>
            <p>云端完整归档历史对战，随时步进推演与复盘剖析。</p>
          </div>
        </div>
        <div class="panel guestFeatureItem">
          <div class="guestFeatureIcon"><span>学</span></div>
          <div>
            <strong>残局挑战与AI研习</strong>
            <p>保存经典残局闯关进度，与不同难度智能引擎切磋。</p>
          </div>
        </div>
        <div class="panel guestFeatureItem">
          <div class="guestFeatureIcon"><span>勋</span></div>
          <div>
            <strong>棋力段位与成长勋章</strong>
            <p>沉淀胜率与胜负场次，解锁弈客成长里程碑。</p>
          </div>
        </div>
        <div class="panel guestFeatureItem">
          <div class="guestFeatureIcon"><span>调</span></div>
          <div>
            <strong>个性偏好与弈境定制</strong>
            <p>云端同步水墨/木纹棋盘主题与落子音效偏好。</p>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderProfile() {
  const me = state.me;
  if (!me) {
    return renderProfileGuest();
  }
  if (!state.profileDashboard && !state.profile) {
    loadProfileDashboard(true);
    return '<section class="panel"><h2 class="sectionTitle">个人摘要加载中</h2></section>';
  }
  const route = currentRoute();
  const meTab = route.meTab || 'overview';
  const dash = state.profileDashboard || {};
  const summary = dash.summary || (state.profile && state.profile.summary) || {};
  const recentGames = dash.recentGames || (state.profile && state.profile.recentGames) || [];
  const activity = dash.activity || {};
  const learnProgress = dash.learnProgress || state.learnProgress || { tutorialsCompleted: [], puzzlesCompleted: [] };
  const achievements = dash.achievements || [];
  const notifications = dash.notifications || [];
  const prefs = dash.preferences || {};
  const totalGames = summary.totalGames || 0;
  const wins = summary.wins || 0;
  const losses = summary.losses || 0;
  const winRate = totalGames ? Math.round((wins * 100) / totalGames) : 0;
  const earnedCount = achievements.filter(item => item.earned).length;
  const profileSubtitles = {
    overview: '管理个人资料',
    records: '查看历史对局',
    study: '我的学习进度',
    achievements: '已获得的勋章',
    inbox: '系统消息与活动',
    settings: '对局与界面设置',
    help: '常见问题与建议'
  };
  const profileGroups = [
    { label: '我的棋局', items: [['overview', '个', '个人信息'], ['records', '谱', '对局记录']] },
    { label: '成长', items: [['study', '学', '学习档案'], ['achievements', '章', '我的成就']] },
    { label: '服务', items: [['inbox', '信', '消息通知'], ['settings', '调', '偏好设置'], ['help', '问', '帮助与反馈']] }
  ];
  const allNavItems = profileGroups.flatMap(g => g.items);

  const sidebar = profileGroups.map(group => `
    <div class="profileSidebarGroup">
      <div class="profileSidebarLabel">${group.label}</div>
      ${group.items.map(([tab, icon, label]) => `
        <button class="profileSidebarItem ${tab === 'help' ? 'profileSidebarItem--full ' : ''}${meTab === tab ? 'is-active' : ''}" data-nav="me/${tab}">
          <span class="profileSidebarIcon">${icon}</span>
          <span class="profileSidebarTexts">
            <strong>${label}</strong>
            <small>${profileSubtitles[tab] || ''}</small>
          </span>
          <span class="profileSidebarChevron">${mobileIcon('chevron')}</span>
        </button>`).join('')}
    </div>
  `).join('');

  let mainHtml = '';
  if (meTab === 'records') {
    const limit = state.profileListLimits.records || 6;
    mainHtml = `
      <section class="panel profileSection">
        <div class="profileSectionHead">
          <div>
            <span class="meta">棋局留痕</span>
            <h2 class="sectionTitle">对局记录</h2>
          </div>
          <button class="ghost" data-nav="play">开始新对局</button>
        </div>
        <div class="moves">
          ${recentGames.length ? recentGames.slice(0, limit).map(renderProfileGameCard).join('') : '<div class="banner">暂无对局记录，去大厅或练习开一局吧。</div>'}
        </div>
        ${recentGames.length > limit ? '<button class="ghost profileMore" data-profile-more="records">查看更多</button>' : ''}
      </section>`;
  } else if (meTab === 'study') {
    const tDone = (learnProgress.tutorialsCompleted || []).length;
    const pDone = (learnProgress.puzzlesCompleted || []).length;
    mainHtml = `
      <section class="panel profileSection profileStudySection">
        <div class="profileSectionHead">
          <div>
            <span class="meta">格物致知</span>
            <h2 class="sectionTitle">学习档案</h2>
          </div>
          <button class="ghost" data-nav="learn/puzzles/ENDGAME_FEN">残局挑战</button>
        </div>
        <div class="profileStudyStatsGrid">
          <div class="statBox statBox--study">
            <div class="statIcon" aria-hidden="true">卷</div>
            <div>
              <strong>${tDone}</strong>
              <span>已完成教程</span>
            </div>
          </div>
          <div class="statBox statBox--study">
            <div class="statIcon" aria-hidden="true">局</div>
            <div>
              <strong>${pDone}</strong>
              <span>已完成题目</span>
            </div>
          </div>
        </div>
        <div class="profileStudyActions">
          <button class="btn btn-red" data-nav="learn/puzzles/ALL">继续题库闯关</button>
          <button class="btn ghost" data-nav="learn/practice">人机智能练习</button>
          <button class="ghost" data-nav="learn">浏览全部棋谱</button>
        </div>
      </section>`;
  } else if (meTab === 'inbox') {
    const limit = state.profileListLimits.inbox || 6;
    mainHtml = `
      <section class="panel profileSection">
        <span class="meta">消息匣</span>
        <h2 class="sectionTitle">消息通知</h2>
        <div class="moves">
          ${notifications.length ? notifications.slice(0, limit).map(item => `
            <div class="move">
              <div>
                <strong>${escapeHtml(item.title || '')}</strong>
                <div class="muted">${escapeHtml(item.body || '')}</div>
              </div>
              ${item.path ? `<button class="ghost" data-nav="${escapeHtml(item.path)}">查看</button>` : ''}
            </div>
          `).join('') : '<div class="banner">暂无系统通知。</div>'}
        </div>
        ${notifications.length > limit ? '<button class="ghost profileMore" data-profile-more="inbox">查看更多</button>' : ''}
      </section>`;
  } else if (meTab === 'achievements') {
    const limit = state.profileListLimits.achievements || 6;
    mainHtml = `
      <section class="panel profileSection">
        <span class="meta">成长印记</span>
        <h2 class="sectionTitle">我的成就</h2>
        <div class="moves">
          ${achievements.length ? achievements.slice(0, limit).map(item => {
            const pct = item.target ? Math.min(100, Math.round((Number(item.current || 0) * 100) / Number(item.target))) : 0;
            return `
              <div class="move">
                <div style="flex:1">
                  <strong>${escapeHtml(item.title || '')}${item.earned ? ' ✓' : ''}</strong>
                  <div class="muted">${escapeHtml(item.description || '')}</div>
                  <div class="muted">${item.current || 0} / ${item.target || 0}</div>
                  <div style="height:6px;background:var(--border-color);border-radius:3px;margin-top:6px;overflow:hidden">
                    <div style="height:100%;width:${pct}%;background:var(--brand-red,#8c2e21)"></div>
                  </div>
                </div>
              </div>`;
          }).join('') : '<div class="banner">暂无成就数据。</div>'}
        </div>
        ${achievements.length > limit ? '<button class="ghost profileMore" data-profile-more="achievements">查看更多</button>' : ''}
      </section>`;
  } else if (meTab === 'settings') {
    const soundOn = state.soundEnabled !== false;
    const theme = state.boardTheme || prefs.boardTheme || 'wood';
    const flipped = !!state.boardFlipped;
    mainHtml = `
      <section class="panel profileSection profileSettingsSection">
        <div class="profileSectionHead">
          <div>
            <span class="meta">棋局调适</span>
            <h2 class="sectionTitle">偏好设置</h2>
          </div>
        </div>
        <div class="settingRow">
          <div>
            <strong>对局落子音效</strong>
            <p class="muted">落子与吃子时播放清脆敲击声</p>
          </div>
          <button class="btn btn-small ${soundOn ? 'btn-red' : 'ghost'}" data-action="toggle-sound">${soundOn ? '开启' : '关闭'}</button>
        </div>
        <div class="settingRow">
          <div>
            <strong>视觉背景主题</strong>
            <p class="muted">切换雅致木纹与清雅水墨棋盘底纹</p>
          </div>
          <button class="btn btn-small btn-red" data-action="toggle-theme">${theme === 'wood' ? '古雅木纹' : '清雅水墨'}</button>
        </div>
        <div class="settingRow">
          <div>
            <strong>默认翻转棋盘</strong>
            <p class="muted">对局视角是否始终保持执红在下</p>
          </div>
          <button class="btn btn-small ghost" data-action="flip-board">${flipped ? '已翻转' : '正位'}</button>
        </div>
        <button class="settingRow mobileVersionRow" data-action="mobile-version-tap" type="button">
          <div>
            <strong>轻棋局跨端系统</strong>
            <p class="muted">基于现代标准 Web & 沉浸式引擎构建</p>
          </div>
          <span class="meta">版本信息 1.0.0</span>
        </button>
        <p class="muted" style="margin-top:16px; font-size:12px;">登录账号下偏好会自动同步至云端，刷新或换端后依然保留。</p>
      </section>`;
  } else if (meTab === 'help') {
    mainHtml = renderProfileHelp();
  } else {
    // Overview tab
  }

  const activeRoom = activity.room;
  const activeGame = activity.game;
  const tutorialsDone = (learnProgress.tutorialsCompleted || []).length;
  const puzzlesDone = (learnProgress.puzzlesCompleted || []).length;
  const headerCard = `
    <section class="panel profileHeaderCard">
      <div class="profileUserRow">
        <div class="avatar profileSealAvatar"><span>${escapeHtml(getInitialSealChar(me.username, '棋'))}</span></div>
        <div class="profileUserMeta">
          <strong>${escapeHtml(me.username)}</strong>
          <span class="vipBadge">棋友 · ID: ${escapeHtml(String(me.id || '').slice(0, 8) || '账号')}</span>
          <p class="profileSlogan">落子之间，自有风雅。</p>
        </div>
        <button class="ghost profileEditBtn" data-nav="me/settings"><span>编辑资料</span>${mobileIcon('chevron')}</button>
      </div>
      <div class="profileStatsGrid">
        <div class="statBox"><strong>${totalGames}</strong><span>对局数</span></div>
        <div class="statBox"><strong>${winRate}%</strong><span>胜率</span></div>
        <div class="statBox"><strong>${wins}/${losses}</strong><span>胜/负</span></div>
        <div class="statBox"><strong>${earnedCount}</strong><span>获得成就</span></div>
      </div>
    </section>`;

  const overviewExtra = `
    ${activeRoom || activeGame ? renderActivityBanner(activeRoom, activeGame) : ''}
    <div class="profileOverviewGrid">
      <section class="panel profileSection">
        <div class="profileSectionHead">
          <div>
            <span class="meta">棋局留痕</span>
            <h3 class="sectionTitle">最近对局</h3>
          </div>
          <button class="ghost" data-nav="me/records">全部记录</button>
        </div>
        <div class="moves">
          ${recentGames.slice(0, 4).length ? recentGames.slice(0, 4).map(renderProfileGameCard).join('') : '<div class="banner">还没有对局记录，先去下一盘棋。</div>'}
        </div>
      </section>
      <section class="panel profileGrowth">
        <span class="meta">继续成长</span>
        <h3 class="sectionTitle">学习与成就</h3>
        <div class="profileGrowthStats">
          <div><strong>${tutorialsDone}</strong><span>教程完成</span></div>
          <div><strong>${puzzlesDone}</strong><span>题目完成</span></div>
          <div><strong>${earnedCount}</strong><span>成就获得</span></div>
        </div>
        <div class="profileGrowthActions">
          <button class="btn" data-nav="learn/puzzles/ALL">继续学习</button>
          <button class="ghost" data-nav="me/achievements">查看成就</button>
        </div>
      </section>
    </div>`;

  if (isMobileLayout()) {
    if (meTab === 'overview') {
      const mobileNavCards = allNavItems
        .filter(([tab]) => tab !== 'overview')
        .map(([tab, icon, label]) => `
          <button class="profileSidebarItem" data-nav="me/${tab}">
            <span class="profileSidebarIcon">${icon}</span>
            <span class="profileSidebarTexts">
              <strong>${label}</strong>
              <small>${profileSubtitles[tab] || ''}</small>
            </span>
            <span class="profileSidebarChevron">${mobileIcon('chevron')}</span>
          </button>
        `).join('');

      return `
        <div class="profileMobileOverview">
          ${headerCard}
          <aside class="panel profileSidebar profileSidebar--overviewGrid" aria-label="个人中心功能">${mobileNavCards}</aside>
          ${overviewExtra}
        </div>
      `;
    }
    return `
      <div class="profileMobileSubpage">
        <div class="profileMobileTabsWrap">
          <div class="profileMobileTabs">
            <button class="pill" data-nav="me/overview">个人总览</button>
            ${allNavItems.filter(([tab]) => tab !== 'overview').map(([tab, icon, label]) => `
              <button class="pill ${meTab === tab ? 'is-active' : ''}" data-nav="me/${tab}">${label}</button>
            `).join('')}
          </div>
        </div>
        <div class="profileMain">${mainHtml}</div>
      </div>
    `;
  }

  // Desktop (>= 769px): Two-column layout
  return `
    <div class="profilePage">
      <aside class="panel profileSidebar" aria-label="个人中心功能">${sidebar}</aside>
      <div class="profileMain">
        ${meTab === 'overview' ? `${headerCard}${overviewExtra}` : mainHtml}
      </div>
    </div>
  `;
}


function renderProfileGameCard(game) {
  const side = sideLabel(game.gameType, game.side);
  return `
    <div class="move">
      <div>
        <strong>${escapeHtml(gameLabel(game))}</strong>
        <div class="muted">执${escapeHtml(side)} vs ${escapeHtml(game.opponentUsername || '-')}</div>
        <div class="muted">${escapeHtml(formatGameResultText(game))}</div>
      </div>
      <button class="ghost" data-nav="analysis/${escapeHtml(game.gameId || '')}">分析</button>
    </div>
  `;
}

function renderRecentGameCard(game) {
  return `
    <div class="move">
      <div>
        <strong>${gameLabel(game)}</strong>
        <div class="muted">${game.firstUsername} vs ${game.secondUsername}</div>
      </div>
      <button class="ghost" data-nav="analysis/${game.gameId}">分析</button>
    </div>
  `;
}

const XIANGQI_CHINESE_DIGITS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const XIANGQI_ARABIC_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

function normalizeXiangqiPieceName(name, side) {
  const c = String(name || '').trim().charAt(0);
  if (side === 'RED') {
    const map = { '卒':'兵', '兵':'兵', '馬':'马', '马':'马', '傌':'马', '車':'车', '车':'车', '俥':'车', '砲':'炮', '炮':'炮', '帥':'帅', '帅':'帅', '將':'帅', '将':'帅', '仕':'仕', '士':'仕', '相':'相', '象':'相' };
    return map[c] || c || '兵';
  }
  if (side === 'BLACK') {
    const map = { '兵':'卒', '卒':'卒', '馬':'马', '马':'马', '傌':'马', '車':'车', '车':'车', '俥':'车', '砲':'炮', '炮':'炮', '帥':'将', '帅':'将', '将':'将', '將':'将', '仕':'士', '士':'士', '相':'象', '象':'象' };
    return map[c] || c || '卒';
  }
  return c || '';
}

function formatMoveNotation(move, gameType = 'XIANGQI') {
  if (!move) return '';
  const raw = String(move.notation || '').trim();
  if (gameType === 'GOMOKU') return raw;
  const side = String(move.side || (move.payload && move.payload.side) || '').toUpperCase();

  // If already standard 4-character notation (e.g. 炮二平五)
  if (/^[兵卒马車车炮砲将帅士仕相象][一二三四五六七八九1-9][进退平][一二三四五六七八九1-9]$/.test(raw)) {
    return normalizeXiangqiPieceName(raw.charAt(0), side) + raw.slice(1);
  }

  // Extract coordinate move
  let pieceName = move.piece || move.pieceName || (move.payload && (move.payload.piece || move.payload.pieceName)) || '';
  let fromRow = move.fromRow != null ? Number(move.fromRow) : (move.payload && move.payload.fromRow != null ? Number(move.payload.fromRow) : null);
  let fromCol = move.fromCol != null ? Number(move.fromCol) : (move.payload && move.payload.fromCol != null ? Number(move.payload.fromCol) : null);
  let toRow = move.toRow != null ? Number(move.toRow) : (move.payload && move.payload.toRow != null ? Number(move.payload.toRow) : null);
  let toCol = move.toCol != null ? Number(move.toCol) : (move.payload && move.payload.toCol != null ? Number(move.payload.toCol) : null);

  if ((fromRow == null || fromCol == null) && raw) {
    const match = raw.match(/^([^\s\d,]+)?\s*(\d+)\s*,\s*(\d+)\s*(?:->|→)\s*(\d+)\s*,\s*(\d+)$/);
    if (match) {
      pieceName = match[1] || '';
      fromRow = Number(match[2]);
      fromCol = Number(match[3]);
      toRow = Number(match[4]);
      toCol = Number(match[5]);
    }
  }

  if (fromRow != null && fromCol != null && toRow != null && toCol != null &&
      Number.isFinite(fromRow) && Number.isFinite(fromCol) && Number.isFinite(toRow) && Number.isFinite(toCol)) {
    if (!pieceName && raw) {
      const matchName = raw.match(/^([^\s\d,]+)/);
      if (matchName) pieceName = matchName[1];
    }
    const isRed = side === 'BLACK' ? false : (side === 'RED' ? true : (fromRow != null && fromRow < 5 ? false : true));
    const piece = normalizeXiangqiPieceName(pieceName, isRed ? 'RED' : 'BLACK');

    const fromIdx = isRed ? (8 - fromCol) : fromCol;
    const fromFile = isRed ? (XIANGQI_CHINESE_DIGITS[fromIdx] || '一') : (XIANGQI_ARABIC_DIGITS[fromIdx] || '1');

    let action = '平';
    if (isRed) {
      if (toRow < fromRow) action = '进';
      else if (toRow > fromRow) action = '退';
    } else {
      if (toRow > fromRow) action = '进';
      else if (toRow < fromRow) action = '退';
    }

    const isDiagonal = ['马', '相', '象', '仕', '士'].includes(piece);
    let target = '';
    if (action === '平' || isDiagonal) {
      const toIdx = isRed ? (8 - toCol) : toCol;
      target = isRed ? (XIANGQI_CHINESE_DIGITS[toIdx] || '一') : (XIANGQI_ARABIC_DIGITS[toIdx] || '1');
    } else {
      const steps = Math.min(9, Math.max(1, Math.abs(toRow - fromRow)));
      target = isRed ? (XIANGQI_CHINESE_DIGITS[steps - 1] || '一') : (XIANGQI_ARABIC_DIGITS[steps - 1] || '1');
    }

    return piece + fromFile + action + target;
  }

  return normalizeXiangqiPieceName(raw, side);
}

function normalizePieceType(piece) {
  const c = String(piece || '').trim();
  const map = {
    '帥':'帅', '帅':'帅', '將':'将', '将':'将',
    '仕':'士', '士':'士',
    '相':'相', '象':'相',
    '馬':'马', '马':'马', '傌':'马',
    '車':'车', '车':'车', '俥':'车',
    '砲':'炮', '炮':'炮',
    '卒':'兵', '兵':'兵'
  };
  return map[c] || '';
}

function getLegalXiangqiTargets(board, fromRow, fromCol, viewerSide) {
  const targets = [];
  if (!board || fromRow < 0 || fromRow >= 10 || fromCol < 0 || fromCol >= 9) return targets;
  const pieceRaw = board[fromRow] && board[fromRow][fromCol];
  if (!pieceRaw) return targets;
  const isRed = isRedPiece(pieceRaw);
  if (viewerSide && ((viewerSide === 'RED' && !isRed) || (viewerSide === 'BLACK' && isRed))) {
    return targets;
  }
  const type = normalizePieceType(pieceRaw);

  function isFriendly(r, c) {
    const p = board[r] && board[r][c];
    if (!p) return false;
    return isRed ? isRedPiece(p) : !isRedPiece(p);
  }

  function inBounds(r, c) {
    return r >= 0 && r < 10 && c >= 0 && c < 9;
  }

  function addIfValid(r, c) {
    if (inBounds(r, c) && !isFriendly(r, c)) {
      targets.push({ row: r, col: c });
      return true;
    }
    return false;
  }

  if (type === '帅' || type === '将') {
    const minR = isRed ? 7 : 0;
    const maxR = isRed ? 9 : 2;
    const deltas = [[-1,0],[1,0],[0,-1],[0,1]];
    for (const [dr, dc] of deltas) {
      const nr = fromRow + dr, nc = fromCol + dc;
      if (nr >= minR && nr <= maxR && nc >= 3 && nc <= 5) {
        addIfValid(nr, nc);
      }
    }
    const step = isRed ? -1 : 1;
    let r = fromRow + step;
    while (r >= 0 && r < 10) {
      const p = board[r] && board[r][fromCol];
      if (p) {
        const oppType = normalizePieceType(p);
        if ((oppType === '帅' || oppType === '将') && isRed !== isRedPiece(p)) {
          targets.push({ row: r, col: fromCol });
        }
        break;
      }
      r += step;
    }
  } else if (type === '士') {
    const minR = isRed ? 7 : 0;
    const maxR = isRed ? 9 : 2;
    const deltas = [[-1,-1],[-1,1],[1,-1],[1,1]];
    for (const [dr, dc] of deltas) {
      const nr = fromRow + dr, nc = fromCol + dc;
      if (nr >= minR && nr <= maxR && nc >= 3 && nc <= 5) {
        addIfValid(nr, nc);
      }
    }
  } else if (type === '相') {
    const minR = isRed ? 5 : 0;
    const maxR = isRed ? 9 : 4;
    const deltas = [[-2,-2],[-2,2],[2,-2],[2,2]];
    for (const [dr, dc] of deltas) {
      const nr = fromRow + dr, nc = fromCol + dc;
      const eyeR = fromRow + dr / 2, eyeC = fromCol + dc / 2;
      if (nr >= minR && nr <= maxR && nc >= 0 && nc < 9) {
        if (!board[eyeR] || !board[eyeR][eyeC]) {
          addIfValid(nr, nc);
        }
      }
    }
  } else if (type === '马') {
    const moves = [
      [-2, -1, -1, 0], [-2, 1, -1, 0],
      [2, -1, 1, 0], [2, 1, 1, 0],
      [-1, -2, 0, -1], [1, -2, 0, -1],
      [-1, 2, 0, 1], [1, 2, 0, 1]
    ];
    for (const [dr, dc, lr, lc] of moves) {
      const nr = fromRow + dr, nc = fromCol + dc;
      const legR = fromRow + lr, legC = fromCol + lc;
      if (inBounds(nr, nc)) {
        if (!board[legR] || !board[legR][legC]) {
          addIfValid(nr, nc);
        }
      }
    }
  } else if (type === '车') {
    const dirs = [[-1,0],[1,0],[0,-1],[0,1]];
    for (const [dr, dc] of dirs) {
      let nr = fromRow + dr, nc = fromCol + dc;
      while (inBounds(nr, nc)) {
        const cell = board[nr] && board[nr][nc];
        if (!cell) {
          targets.push({ row: nr, col: nc });
        } else {
          if (!isFriendly(nr, nc)) {
            targets.push({ row: nr, col: nc });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === '炮') {
    const dirs = [[-1,0],[1,0],[0,-1],[0,1]];
    for (const [dr, dc] of dirs) {
      let nr = fromRow + dr, nc = fromCol + dc;
      while (inBounds(nr, nc) && (!board[nr] || !board[nr][nc])) {
        targets.push({ row: nr, col: nc });
        nr += dr;
        nc += dc;
      }
      if (inBounds(nr, nc) && board[nr] && board[nr][nc]) {
        nr += dr;
        nc += dc;
        while (inBounds(nr, nc)) {
          if (board[nr] && board[nr][nc]) {
            if (!isFriendly(nr, nc)) {
              targets.push({ row: nr, col: nc });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    }
  } else if (type === '兵') {
    const forward = isRed ? -1 : 1;
    const crossedRiver = isRed ? fromRow < 5 : fromRow > 4;
    addIfValid(fromRow + forward, fromCol);
    if (crossedRiver) {
      addIfValid(fromRow, fromCol - 1);
      addIfValid(fromRow, fromCol + 1);
    }
  }

  return targets;
}

function renderMoveRow(move) {
  return `
    <div class="move">
      <div><strong>#${move.index}</strong><div class="muted">${move.side}</div></div>
      <div>${escapeHtml(formatMoveNotation(move, 'XIANGQI'))}</div>
    </div>
  `;
}

function renderPlaceholder(title, desc) {
  return `<section class="placeholder"><h2>${title}</h2><p>${desc}</p></section>`;
}

function renderAuthOverlay() {
  const canDismiss = !!state.showAuthModal;
  return `
    <div class="authOverlay" data-auth-overlay ${canDismiss ? 'data-action="close-auth"' : ''}>
      <div class="authCard" role="dialog" aria-modal="true" aria-labelledby="authDialogTitle" data-auth-card>
        <div class="authCardHead">
          <div>
            <div class="meta">账号</div>
            <h2 class="sectionTitle" id="authDialogTitle">登录后开启对局与学习进度</h2>
          </div>
          ${canDismiss ? '<button type="button" class="ghost authCloseBtn" data-action="close-auth" aria-label="关闭登录">×</button>' : ''}
        </div>
        <p class="muted authHint">支持房间对战、快速匹配、AI 练习与战绩同步。未登录仍可浏览大厅与棋谱。</p>
        <div class="authTabs" role="tablist">
          <button type="button" class="${state.authMode === 'login' ? 'btn' : 'ghost'}" data-auth-mode="login" role="tab" aria-selected="${state.authMode === 'login'}">登录</button>
          <button type="button" class="${state.authMode === 'register' ? 'btn' : 'ghost'}" data-auth-mode="register" role="tab" aria-selected="${state.authMode === 'register'}">注册</button>
        </div>
        <form class="stack authForm" data-auth-form>
          <div class="field">
            <label for="authUsername">用户名</label>
            <input id="authUsername" name="username" autocomplete="username" placeholder="例如 river-horse" required />
          </div>
          <div class="field">
            <label for="authPassword">密码</label>
            <input id="authPassword" name="password" type="password" autocomplete="${state.authMode === 'login' ? 'current-password' : 'new-password'}" placeholder="至少 8 位" required minlength="8" />
          </div>
          <button type="submit" class="btn ${state.actionBusy === 'auth' ? 'is-busy' : ''}" data-action="submit-auth" data-busy-key="auth" ${state.actionBusy === 'auth' ? 'disabled' : ''}>
            ${state.actionBusy === 'auth' ? '提交中…' : (state.authMode === 'login' ? '登录' : '注册并登录')}
          </button>
          <div class="status ${state.authError ? 'status--error' : ''}" role="alert">${escapeHtml(state.authError || '')}</div>
        </form>
      </div>
    </div>
  `;
}

function renderXiangqiBoard(game, options = {}) {
  const rows = game.board || [];
  const disabled = !canInteractWithBoard(game);
  const marker = currentMoveMarker(game);
  const flipped = !!options.flipped;
  const riverText = options.riverText || (flipped ? '汉界　楚河' : '楚河　汉界');
  const legalTargets = (state.selectedFrom && canInteractWithBoard(game))
    ? new Set(getLegalXiangqiTargets(rows, state.selectedFrom.row, state.selectedFrom.col, game.viewerSide).map(t => `${t.row},${t.col}`))
    : new Set();
  const ruleAlert = activeRuleAlert(game);
  const cells = [];
  for (let displayRow = 0; displayRow < XIANGQI_ROWS; displayRow += 1) {
    for (let displayCol = 0; displayCol < XIANGQI_COLS; displayCol += 1) {
      const mapped = mapDisplayToBoardPosition('XIANGQI', displayRow, displayCol, flipped);
      const r = mapped.row;
      const c = mapped.col;
      const boardRow = Array.isArray(rows[r]) ? rows[r] : [];
      const cell = Array.isArray(boardRow) ? boardRow[c] : '';
      const piece = normalizeXiangqiPiece(cell);
      const redPiece = isRedPiece(cell);
      const cls = ['xiangqiCell'];
      if (piece) cls.push('has-piece');
      if (piece && !redPiece) cls.push('is-black');
      if (game.inCheckSide === 'RED' && piece === '帅') cls.push('is-in-check');
      if (game.inCheckSide === 'BLACK' && piece === '将') cls.push('is-in-check');
      if (state.selectedFrom && state.selectedFrom.row === r && state.selectedFrom.col === c) cls.push('is-selected');
      if (legalTargets.has(`${r},${c}`)) cls.push('is-hint-target');
      if (ruleAlert && ruleAlert.cell && ruleAlert.cell.row === r && ruleAlert.cell.col === c) cls.push('is-rule-blocked');
      if (ruleAlert && ruleAlert.blockerCell && ruleAlert.blockerCell.row === r && ruleAlert.blockerCell.col === c) cls.push('is-rule-blocker');
      cells.push(`<button class="${cls.join(' ')}" data-board="xiangqi" data-row="${r}" data-col="${c}" data-display-row="${displayRow}" data-display-col="${displayCol}" ${disabled ? 'disabled' : ''}>${renderXiangqiCellLines(displayRow, displayCol)}${renderXiangqiMarkerGlyph(displayRow, displayCol)}${renderXiangqiLastMoveMarker(marker, r, c)}${piece ? `<span class="piece">${escapeHtml(piece)}</span>` : ''}</button>`);
    }
  }
  return `<div class="xiangqiBoard ${flipped ? 'xiangqiBoard--flipped' : ''}">
    <div class="xiangqiBoardRiver" data-river-layer="under-piece">${riverText}</div>
    <div class="xiangqiBoardGrid">
      ${renderXiangqiPalaceLayer()}
      ${cells.join('')}
    </div>
  </div>`;
}

function renderStaticXiangqiBoard(board, marker = null) {
  const rows = normalizeBoard(board);
  return `<div class="xiangqiBoard xiangqiBoard--static">
    <div class="xiangqiBoardRiver">楚河　汉界</div>
    <div class="xiangqiBoardGrid">
      ${renderXiangqiPalaceLayer()}
      ${rows.map((row, r) => row.map((cell, c) => {
        const piece = normalizeXiangqiPiece(cell);
        const redPiece = isRedPiece(cell);
        return `<button class="xiangqiCell xiangqiCell--static ${piece ? 'has-piece' : ''} ${piece && !redPiece ? 'is-black' : ''}" disabled>${renderXiangqiCellLines(r, c)}${renderXiangqiMarkerGlyph(r, c)}${renderXiangqiLastMoveMarker(marker, r, c)}${piece ? `<span class="piece">${escapeHtml(piece)}</span>` : ''}</button>`;
      }).join('')).join('')}
    </div>
  </div>`;
}

function renderGomokuBoard(game, options = {}) {
  const rows = game.board || [];
  const disabled = !canInteractWithBoard(game);
  const marker = currentMoveMarker(game);
  const flipped = !!options.flipped;
  const ruleAlert = activeRuleAlert(game);
  const cells = [];
  for (let displayRow = 0; displayRow < GOMOKU_SIZE; displayRow += 1) {
    for (let displayCol = 0; displayCol < GOMOKU_SIZE; displayCol += 1) {
      const mapped = mapDisplayToBoardPosition('GOMOKU', displayRow, displayCol, flipped);
      const r = mapped.row;
      const c = mapped.col;
      const boardRow = Array.isArray(rows[r]) ? rows[r] : [];
      const cell = Array.isArray(boardRow) ? boardRow[c] : '';
      const cls = ['gomokuCell'];
      if (isGomokuStarPoint(displayRow, displayCol)) cls.push('is-star');
      if (cell === 'BLACK') cls.push('is-black');
      if (cell === 'WHITE') cls.push('is-white');
      if (ruleAlert && ruleAlert.cell && ruleAlert.cell.row === r && ruleAlert.cell.col === c) cls.push('is-rule-blocked');
      cells.push(`<button class="${cls.join(' ')}" data-board="gomoku" data-row="${r}" data-col="${c}" data-display-row="${displayRow}" data-display-col="${displayCol}" ${disabled ? 'disabled' : ''}><span class="gomokuStone"></span>${renderGomokuLastMoveMarker(marker, r, c)}</button>`);
    }
  }
  return `<div class="gomokuBoard">
    ${cells.join('')}
  </div>`;
}

function renderStaticGomokuBoard(board, marker = null) {
  const rows = normalizeBoard(board);
  return `<div class="gomokuBoard">
    ${rows.map((row, r) => row.map((cell, c) => `<button class="gomokuCell ${isGomokuStarPoint(r, c) ? 'is-star' : ''} ${cell === 'BLACK' ? 'is-black' : ''} ${cell === 'WHITE' ? 'is-white' : ''}" disabled><span class="gomokuStone"></span>${renderGomokuLastMoveMarker(marker, r, c)}</button>`).join('')).join('')}
  </div>`;
}

function renderPlayableBoardByGameType(game, options = {}) {
  if (!game || !isSupportedGameType(game.gameType)) {
    return renderUnsupportedBoard(game ? game.gameType : '', 'game');
  }
  if (game.gameType === 'XIANGQI') {
    return renderXiangqiBoard(game, options);
  }
  return renderGomokuBoard(game, options);
}

function renderAnalysisBoardByGameType(gameType, board, marker = null) {
  if (gameType === 'XIANGQI') {
    return renderStaticXiangqiBoard(board, marker);
  }
  if (gameType === 'GOMOKU') {
    return renderStaticGomokuBoard(board, marker);
  }
  return renderUnsupportedBoard(gameType, 'analysis');
}

function renderUnsupportedBoard(gameType, surface) {
  const typeText = escapeHtml(gameType || 'UNKNOWN');
  const sceneText = surface === 'analysis' ? '分析页' : '对局页';
  return `
    <div class="boardUnsupported" data-unsupported-board="${surface}">
      <strong>${sceneText}暂不支持该棋种渲染</strong>
      <div class="muted">gameType: ${typeText}</div>
    </div>
  `;
}

function normalizeBoard(board) {
  if (!Array.isArray(board)) return [];
  return board.map(row => Array.isArray(row) ? row : []);
}

function isGomokuStarPoint(row, col) {
  return (row === 3 && col === 3)
    || (row === 3 && col === 11)
    || (row === 7 && col === 7)
    || (row === 11 && col === 3)
    || (row === 11 && col === 11);
}

function isXiangqiMarkerPoint(row, col) {
  return (row === 2 && (col === 1 || col === 7))
    || (row === 7 && (col === 1 || col === 7))
    || (row === 3 && [0, 2, 4, 6, 8].includes(col))
    || (row === 6 && [0, 2, 4, 6, 8].includes(col));
}

function renderXiangqiPalaceLayer() {
  return `
    <div class="xiangqiPalaceLayer" aria-hidden="true">
      <span class="xiangqiPalaceLine xiangqiPalaceLine--top-a"></span>
      <span class="xiangqiPalaceLine xiangqiPalaceLine--top-b"></span>
      <span class="xiangqiPalaceLine xiangqiPalaceLine--bottom-a"></span>
      <span class="xiangqiPalaceLine xiangqiPalaceLine--bottom-b"></span>
    </div>
  `;
}

function renderXiangqiCellLines(row, col) {
  const hasUp = row > 0 && !(row === 5 && col >= 1 && col <= 7);
  const hasDown = row < 9 && !(row === 4 && col >= 1 && col <= 7);
  const hasLeft = col > 0;
  const hasRight = col < 8;
  return `
    <span class="xiangqiLines" aria-hidden="true">
      ${hasUp ? '<span class="xiangqiLine xiangqiLine--up"></span>' : ''}
      ${hasDown ? '<span class="xiangqiLine xiangqiLine--down"></span>' : ''}
      ${hasLeft ? '<span class="xiangqiLine xiangqiLine--left"></span>' : ''}
      ${hasRight ? '<span class="xiangqiLine xiangqiLine--right"></span>' : ''}
    </span>
  `;
}

function renderXiangqiMarkerGlyph(row, col) {
  if (!isXiangqiMarkerPoint(row, col)) {
    return '';
  }
  const hasLeft = col > 0;
  const hasRight = col < 8;
  return `
    <span class="xiangqiMarker" aria-hidden="true">
      ${hasLeft ? '<span class="xiangqiMarkerCorner xiangqiMarkerCorner--lt"></span><span class="xiangqiMarkerCorner xiangqiMarkerCorner--lb"></span>' : ''}
      ${hasRight ? '<span class="xiangqiMarkerCorner xiangqiMarkerCorner--rt"></span><span class="xiangqiMarkerCorner xiangqiMarkerCorner--rb"></span>' : ''}
    </span>
  `;
}

function getLastMove(game) {
  if (!game || !Array.isArray(game.moves) || !game.moves.length) {
    return null;
  }
  return game.moves[game.moves.length - 1];
}

function currentMoveMarker(game) {
  if (state.moveInFlight
    && state.pendingMoveMarker
    && game
    && game.gameId
    && state.pendingMoveGameId === game.gameId) {
    return state.pendingMoveMarker;
  }
  return createMoveMarker(game.gameType, getLastMove(game), game.viewerSide || '');
}

function createPendingMoveMarker(game, payload) {
  if (!game || !payload) {
    return null;
  }
  if (game.gameType === 'XIANGQI' && isXiangqiMovePayload(payload)) {
    return {
      gameType: 'XIANGQI',
      fromRow: payload.fromRow,
      fromCol: payload.fromCol,
      toRow: payload.toRow,
      toCol: payload.toCol,
      owner: 'self',
      pending: true
    };
  }
  if (game.gameType === 'GOMOKU' && isGomokuMovePayload(payload)) {
    return {
      gameType: 'GOMOKU',
      row: payload.row,
      col: payload.col,
      owner: 'self',
      pending: true
    };
  }
  return null;
}

function clearPendingMoveMarker() {
  state.pendingMoveMarker = null;
  state.pendingMoveGameId = '';
}

function applyOptimisticPracticeMove(game, payload) {
  if (!game || !game.isTraining || !payload) {
    return null;
  }
  const optimistic = JSON.parse(JSON.stringify(game));
  const board = normalizeBoard(optimistic.board).map(row => row.slice());
  const viewerSide = optimistic.viewerSide || inferViewerSide(optimistic);
  if (game.gameType === 'XIANGQI' && isXiangqiMovePayload(payload)) {
    const fromRow = payload.fromRow;
    const fromCol = payload.fromCol;
    const toRow = payload.toRow;
    const toCol = payload.toCol;
    const sourceRow = Array.isArray(board[fromRow]) ? board[fromRow].slice() : [];
    const targetRow = fromRow === toRow
      ? sourceRow
      : (Array.isArray(board[toRow]) ? board[toRow].slice() : []);
    const movingPiece = sourceRow[fromCol];
    if (!movingPiece) {
      return null;
    }
    sourceRow[fromCol] = '';
    targetRow[toCol] = movingPiece;
    board[fromRow] = sourceRow;
    board[toRow] = targetRow;
  } else if (game.gameType === 'GOMOKU' && isGomokuMovePayload(payload)) {
    const row = payload.row;
    const col = payload.col;
    const stone = viewerSide === 'WHITE' ? 'WHITE' : 'BLACK';
    const targetRow = Array.isArray(board[row]) ? board[row].slice() : [];
    targetRow[col] = stone;
    board[row] = targetRow;
  } else {
    return null;
  }
  optimistic.board = board;
  optimistic.updatedAt = new Date().toISOString();
  optimistic.aiPending = false;
  optimistic.inCheckSide = '';
  optimistic.checkTactic = '';
  if (Array.isArray(optimistic.moves)) {
    const nextIndex = optimistic.moves.length + 1;
    optimistic.moves = optimistic.moves.slice();
    optimistic.moves.push({
      index: nextIndex,
      side: viewerSide || optimistic.currentTurn || '',
      notation: optimisticMoveNotation(game.gameType, payload, game),
      payload: Object.assign({}, payload, viewerSide ? { side: viewerSide } : {}),
      actorUserId: state.me && state.me.id ? state.me.id : '',
      createdAt: optimistic.updatedAt
    });
    optimistic.moveCount = optimistic.moves.length;
  } else {
    optimistic.moves = [];
    optimistic.moveCount = 0;
  }
  const opponentSide = resolveOpponentSide(optimistic, viewerSide);
  if (opponentSide) {
    optimistic.currentTurn = opponentSide;
  }
  return enrichGame(optimistic);
}

function playOptimisticPracticeMoveSound(game) {
  if (!game || !game.gameId || !game.isTraining) {
    return;
  }
  const latestIndex = Number(game.moveCount || (Array.isArray(game.moves) ? game.moves.length : 0));
  if (!Number.isFinite(latestIndex) || latestIndex <= 0) {
    return;
  }
  state.lastMoveSoundGameId = game.gameId;
  state.lastMoveSoundIndex = latestIndex;
  playOnlineSound(onlineMoveAudio);
}

function optimisticMoveNotation(gameType, payload, game = null) {
  if (gameType === 'XIANGQI' && isXiangqiMovePayload(payload)) {
    let pieceName = '';
    if (game && Array.isArray(game.board)) {
      const cell = game.board[payload.fromRow] && game.board[payload.fromRow][payload.fromCol];
      if (cell) {
        pieceName = normalizeXiangqiPiece(cell);
      }
    }
    const prefix = pieceName ? `${pieceName} ` : '';
    return `${prefix}${payload.fromRow},${payload.fromCol} -> ${payload.toRow},${payload.toCol}`;
  }
  if (gameType === 'GOMOKU' && isGomokuMovePayload(payload)) {
    return `${payload.row},${payload.col}`;
  }
  return 'pending';
}

function createMoveMarker(gameType, move, viewerSide) {
  if (!move) {
    return null;
  }
  const payload = move.payload || move;
  const side = String(move.side || payload.side || '').trim();
  const owner = moveOwnerClass(side, viewerSide);
  if (gameType === 'XIANGQI' && isXiangqiMovePayload(payload)) {
    return {
      gameType: 'XIANGQI',
      fromRow: payload.fromRow,
      fromCol: payload.fromCol,
      toRow: payload.toRow,
      toCol: payload.toCol,
      owner: owner
    };
  }
  if (gameType === 'GOMOKU' && isGomokuMovePayload(payload)) {
    return {
      gameType: 'GOMOKU',
      row: payload.row,
      col: payload.col,
      owner: owner
    };
  }
  return null;
}

function moveOwnerClass(side, viewerSide) {
  if (viewerSide && side && side === viewerSide) {
    return 'self';
  }
  if (side) {
    return 'opponent';
  }
  return 'neutral';
}

function renderXiangqiLastMoveMarker(marker, row, col) {
  if (!marker || marker.gameType !== 'XIANGQI') {
    return '';
  }
  const owner = marker.owner || 'neutral';
  const pendingClass = marker.pending ? ' xiangqiLastMove--pending' : '';
  let html = '';
  if (marker.fromRow === row && marker.fromCol === col) {
    html += `<span class="xiangqiLastMove xiangqiLastMove--from xiangqiLastMove--${owner}${pendingClass}"></span>`;
  }
  if (marker.toRow === row && marker.toCol === col) {
    html += `<span class="xiangqiLastMove xiangqiLastMove--to xiangqiLastMove--${owner}${pendingClass}"></span>`;
  }
  return html;
}

function renderGomokuLastMoveMarker(marker, row, col) {
  if (!marker || marker.gameType !== 'GOMOKU') {
    return '';
  }
  if (marker.row !== row || marker.col !== col) {
    return '';
  }
  const owner = marker.owner || 'neutral';
  const pendingClass = marker.pending ? ' gomokuLastMove--pending' : '';
  return `<span class="gomokuLastMove gomokuLastMove--${owner}${pendingClass}"></span>`;
}

function normalizeXiangqiPiece(cell) {
  const raw = String(cell || '').trim();
  if (!raw) return '';
  if (isRedPiece(raw)) {
    if (raw === '帥') return '帅';
    if (raw === '馬') return '马';
    if (raw === '車') return '车';
    if (raw === '砲') return '炮';
    if (raw === '卒') return '兵';
    return raw;
  }
  if (raw === '兵') return '卒';
  if (raw === '馬') return '马';
  if (raw === '車') return '车';
  if (raw === '砲') return '炮';
  return raw;
}

function isRedPiece(text) {
  return ['帥', '帅', '仕', '相', '馬', '車', '砲', '卒'].includes(String(text || '').trim());
}

function isViewerOwnXiangqiPiece(piece, viewerSide) {
  const normalized = String(piece || '').trim();
  if (!normalized) {
    return false;
  }
  const redPiece = isRedPiece(normalized);
  if (viewerSide === 'RED') {
    return redPiece;
  }
  if (viewerSide === 'BLACK') {
    return !redPiece;
  }
  return false;
}

function bindCommon(route) {
  bindNavClicks();
  document.querySelectorAll('[data-action="retry-route"]').forEach(el => {
    if (el.dataset.boundRetry === '1') return;
    el.dataset.boundRetry = '1';
    el.addEventListener('click', () => {
      const type = el.getAttribute('data-retry-type');
      const id = el.getAttribute('data-retry-id');
      clearRouteError(type, id);
      if (type === 'room') loadRoom(id);
      else if (type === 'game') loadGame(id);
      else if (type === 'practice') loadPractice(id);
      else if (type === 'analysis') loadAnalysis(id);
      else render();
    });
  });
  if (!window.__onlineGlobalKeysBound) {
    window.__onlineGlobalKeysBound = true;
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.showAuthModal) {
        event.preventDefault();
        closeAuthModal();
      }
    });
  }
  document.querySelectorAll('[data-auth-mode]').forEach(el => el.addEventListener('click', () => {
    state.authMode = el.getAttribute('data-auth-mode');
    openAuthModal('');
  }));
  const authForm = document.querySelector('[data-auth-form]');
  if (authForm && authForm.dataset.boundAuthForm !== '1') {
    authForm.dataset.boundAuthForm = '1';
    authForm.addEventListener('submit', (event) => {
      event.preventDefault();
      submitAuth();
    });
  }
  document.querySelectorAll('[data-action="close-auth"]').forEach(el => {
    if (el.dataset.boundCloseAuth === '1') return;
    el.dataset.boundCloseAuth = '1';
    el.addEventListener('click', (event) => {
      if (el.hasAttribute('data-auth-overlay') && event.target !== el) return;
      event.preventDefault();
      event.stopPropagation();
      closeAuthModal();
    });
  });
  document.querySelectorAll('[data-auth-card]').forEach(el => {
    if (el.dataset.boundAuthCard === '1') return;
    el.dataset.boundAuthCard = '1';
    el.addEventListener('click', (event) => event.stopPropagation());
  });
  document.querySelectorAll('[data-learn-field]').forEach(el => el.addEventListener('change', event => updateLearnConfig(event.currentTarget)));
  document.querySelectorAll('[data-watch-filter]').forEach(el => el.addEventListener('change', event => {
    const field = event.currentTarget.getAttribute('data-watch-filter');
    state.watchFilters[field] = event.currentTarget.value;
    render();
  }));
  document.querySelectorAll('[data-watch-game-type]').forEach(el => el.addEventListener('click', () => {
    state.watchFilters.gameType = el.getAttribute('data-watch-game-type') || 'ALL';
    render();
  }));
  document.querySelectorAll('[data-community-tab]').forEach(el => el.addEventListener('click', () => {
    state.communityTab = el.getAttribute('data-community-tab');
    render();
  }));
  document.querySelectorAll('[data-community-game-type]').forEach(el => el.addEventListener('click', () => {
    state.leaderboardGameType = el.getAttribute('data-community-game-type');
    render();
  }));
  document.querySelectorAll('[data-learn-complete]').forEach(el => el.addEventListener('click', () => {
    markLearnCompleted(el.getAttribute('data-learn-complete'), el.getAttribute('data-id'));
  }));
  document.querySelectorAll('[data-action="start-practice-preset"]').forEach(el => el.addEventListener('click', startPracticeFromPreset));
  document.querySelectorAll('[data-action="start-puzzle-practice"]').forEach(el => el.addEventListener('click', startPracticeFromPuzzle));
  on('[data-action="logout"]', logout);
  on('[data-action="show-auth"]', () => openAuthModal(''));
  on('[data-action="toggle-sound"]', toggleOnlineSound);
  on('[data-action="copy-diagnostics"]', copyDiagnostics);
  document.querySelectorAll('[data-profile-more]').forEach(el => el.addEventListener('click', () => {
    const key = el.getAttribute('data-profile-more');
    if (!state.profileListLimits[key]) return;
    state.profileListLimits[key] += 6;
    render();
  }));
  on('[data-action="open-mobile-quick-start"]', () => {
    notifyNative('haptic', { style: 'medium' });
    state.mobileQuickStartOpen = true;
    render();
  });
  on('[data-action="close-mobile-quick-start"]', (event) => {
    if (event.currentTarget.hasAttribute('data-mobile-sheet')) return;
    state.mobileQuickStartOpen = false;
    render();
  });
  document.querySelectorAll('[data-mobile-sheet]').forEach(el => el.addEventListener('click', event => event.stopPropagation()));
  on('[data-action="select-mobile-game"]', (event) => {
    state.mobileQuickStartGameType = event.currentTarget.getAttribute('data-game-type') === 'GOMOKU' ? 'GOMOKU' : 'XIANGQI';
    render();
  });
  on('[data-action="refresh-lobby"]', loadLobby);
  on('[data-action="mobile-version-tap"]', () => {
    notifyNative('versionTap');
  });
  on('[data-action="share-room"]', shareCurrentRoom);
  on('[data-action="submit-auth"]', (event) => {
    event.preventDefault();
    submitAuth();
  });
  on('[data-action="quick-start-ai-practice"]', quickStartAiPractice);
  on('[data-action="quick-start-gomoku-practice"]', quickStartGomokuPractice);
  on('[data-action="quick-start-public-match"]', (event) => {
    const gameType = (event.currentTarget && event.currentTarget.getAttribute('data-game-type')) || 'XIANGQI';
    const seconds = Number((event.currentTarget && event.currentTarget.getAttribute('data-time-seconds')) || 300);
    quickStartPublicMatch(gameType, seconds);
  });
  on('[data-action="create-room"]', createRoom);
  on('[data-action="create-room-xiangqi"]', () => createRoomWithPreset({ gameType: 'XIANGQI', initialTimeSeconds: 900, isPublic: false }));
  on('[data-action="create-room-gomoku"]', () => createRoomWithPreset({ gameType: 'GOMOKU', initialTimeSeconds: 600, isPublic: false }));
  on('[data-action="start-xiangqi-game"]', () => quickStartPublicMatch('XIANGQI', 300));
  on('[data-action="start-gomoku-game"]', () => quickStartPublicMatch('GOMOKU', 300));
  on('[data-action="join-by-code"]', joinByCode);
  on('[data-action="daily-signin"]', () => {
    showToast('今日签到成功，已连续签到 3 天！', 'success');
  });
  document.querySelectorAll('[data-action="view-tutorial-detail"]').forEach(el => {
    if (el.dataset.boundTutorialDetail === '1') return;
    el.dataset.boundTutorialDetail = '1';
    el.addEventListener('click', async () => {
      const id = el.getAttribute('data-id') || '';
      if (state.expandedTutorialId === id) {
        state.expandedTutorialId = '';
        render();
        return;
      }
      state.expandedTutorialId = id;
      render();
      try {
        await loadLearnItem(id);
      } catch (error) {
        showToast(error.message || '完整棋谱加载失败', 'error');
      }
      render();
    });
  });
  on('[data-action="join-room"]', joinCurrentRoom);
  on('[data-action="toggle-ready"]', toggleReady);
  on('[data-action="rematch-offer"]', () => sendRematchAction('offer'));
  on('[data-action="rematch-accept"]', () => sendRematchAction('accept'));
  on('[data-action="rematch-decline"]', () => sendRematchAction('decline'));
  on('[data-action="rematch-cancel"]', () => sendRematchAction('cancel'));
  on('[data-action="close-room"]', closeCurrentRoom);
  on('[data-action="leave-room"]', leaveCurrentRoom);
  on('[data-action="create-practice"]', createPracticeGame);
  on('[data-action="refresh-watch"]', () => loadWatchOverview(true));
  document.querySelectorAll('[data-board-pane]').forEach(el => el.addEventListener('click', () => {
    const pane = el.getAttribute('data-board-pane');
    if (pane !== 'board' && pane !== 'moves') {
      return;
    }
    if (state.boardPaneTab === pane) {
      return;
    }
    state.boardPaneTab = pane;
    render();
  }));
  bindBoardCellEvents();
  bindInlineOnlineGameActions();
  document.querySelectorAll('[data-action="practice-rematch"]').forEach(el => {
    if (el.dataset.boundPracticeRematch === '1') {
      return;
    }
    el.dataset.boundPracticeRematch = '1';
    el.addEventListener('click', startPracticeRematch);
  });
  document.querySelectorAll('[data-action="undo-practice"]').forEach(el => {
    if (el.dataset.boundPracticeUndo === '1') {
      return;
    }
    el.dataset.boundPracticeUndo = '1';
    el.addEventListener('click', undoPracticeMove);
  });
  document.querySelectorAll('[data-action="close-end-modal"]').forEach(el => {
    if (el.dataset.boundCloseModal === '1') {
      return;
    }
    el.dataset.boundCloseModal = '1';
    el.addEventListener('click', closeEndGameModal);
  });
  if (!document.documentElement.dataset.boundDismissRuleAlert) {
    document.documentElement.dataset.boundDismissRuleAlert = '1';
    document.addEventListener('click', event => {
      const btn = event.target && event.target.closest ? event.target.closest('[data-action="dismiss-rule-alert"]') : null;
      if (btn) {
        clearRuleAlert();
      }
    });
  }
  document.querySelectorAll('[data-end-game-card]').forEach(el => el.addEventListener('click', event => event.stopPropagation()));
  document.querySelectorAll('[data-action="cancel-confirm"]').forEach(el => {
    if (el.dataset.boundConfirmCancel === '1') return;
    el.dataset.boundConfirmCancel = '1';
    el.addEventListener('click', () => {
      if (state.confirmModal && typeof state.confirmModal.resolve === 'function') {
        state.confirmModal.resolve(false);
      }
      state.confirmModal = null;
      render();
    });
  });
  document.querySelectorAll('[data-action="ok-confirm"]').forEach(el => {
    if (el.dataset.boundConfirmOk === '1') return;
    el.dataset.boundConfirmOk = '1';
    el.addEventListener('click', () => {
      if (state.confirmModal && typeof state.confirmModal.resolve === 'function') {
        state.confirmModal.resolve(true);
      }
      state.confirmModal = null;
      render();
    });
  });
  document.querySelectorAll('[data-confirm-card]').forEach(el => el.addEventListener('click', event => event.stopPropagation()));
  document.querySelectorAll('[data-analysis-step]').forEach(el => el.addEventListener('click', () => {
    state.analysisStep = Number(el.getAttribute('data-analysis-step'));
    render();
  }));
  if ((route.page === 'play' || route.page === 'home') && !state.lobby) {
    loadLobby();
  }
  if ((route.page === 'play' || route.page === 'home' || route.page === 'community') && !state.communityLeaderboard) {
    loadCommunityLeaderboard();
  }
  
  // 绑定对局右栏 Tab 切换
  document.querySelectorAll('[data-game-tab]').forEach(el => {
    if (el.dataset.boundGameTab === '1') return;
    el.dataset.boundGameTab = '1';
    el.addEventListener('click', () => {
      state.gameRightTab = el.getAttribute('data-game-tab');
      render();
    });
  });

  // 绑定对局设置选项
  document.querySelectorAll('[data-action="toggle-theme"]').forEach(el => {
    if (el.dataset.boundToggleTheme === '1') return;
    el.dataset.boundToggleTheme = '1';
    el.addEventListener('click', () => {
      state.boardTheme = state.boardTheme === 'ink' ? 'wood' : 'ink';
      saveProfilePreferences({ boardTheme: state.boardTheme }).catch(() => null);
      showToast(state.boardTheme === 'ink' ? '已切换清雅水墨' : '已切换古雅木纹', 'info', 1400);
      render();
    });
  });

  document.querySelectorAll('[data-action="flip-board"]').forEach(el => {
    if (el.dataset.boundFlipBoard === '1') return;
    el.dataset.boundFlipBoard = '1';
    el.addEventListener('click', () => {
      state.boardFlipped = !state.boardFlipped;
      saveProfilePreferences({ boardFlipped: !!state.boardFlipped }).catch(() => null);
      showToast(state.boardFlipped ? '棋盘已翻转' : '棋盘已恢复正位', 'info', 1400);
      render();
    });
  });

  const searchInput = document.getElementById('lobbySearchInput');
  if (searchInput) {
    searchInput.addEventListener('compositionstart', () => {
      state.lobbySearchComposing = true;
    });
    searchInput.addEventListener('compositionend', event => {
      state.lobbySearchComposing = false;
      commitLobbySearch(event.currentTarget.value);
    });
    searchInput.addEventListener('input', event => {
      const value = event.target.value;
      state.lobbySearch.query = value;
      if (event.isComposing || state.lobbySearchComposing) return;
      commitLobbySearch(value);
    });
    if (state.lobbySearch.query) {
      searchInput.focus();
      searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
    }
  }

  // 绑定学习/棋谱过滤Tab
  document.querySelectorAll('[data-learn-filter]').forEach(el => {
    if (el.dataset.boundLearnFilter === '1') return;
    el.dataset.boundLearnFilter = '1';
    el.addEventListener('click', () => {
      state.learnFilter = el.getAttribute('data-learn-filter');
      state.learnCatalogKey = '';
      if (window.location.hash.includes('/practice')) {
        window.location.hash = '#/learn/puzzles/ALL';
      } else {
        render();
      }
    });
  });

  on('[data-action="load-more-learn"]', () => {
    const route = currentRoute();
    const filter = route.learnTab === 'puzzles' && resolvePuzzleTheme(route.puzzleTheme) === 'ENDGAME_FEN'
      ? 'endgames'
      : (state.learnFilter || 'all');
    loadLearnContent({ filter, query: state.learnSearchQuery || '', append: true });
  });
  on('[data-action="retry-learn"]', () => {
    state.learnCatalogKey = '';
    render();
  });

  // 绑定学习/棋谱页面搜索框
  const learnSearchInput = document.getElementById('learnSearchInput');
  if (learnSearchInput) {
    if (learnSearchInput.dataset.boundLearnSearch !== '1') {
      learnSearchInput.dataset.boundLearnSearch = '1';
      learnSearchInput.addEventListener('compositionstart', () => {
        state.learnSearchComposing = true;
      });
      learnSearchInput.addEventListener('compositionend', event => {
        state.learnSearchComposing = false;
        commitLearnSearch(event.currentTarget.value);
      });
      learnSearchInput.addEventListener('input', event => {
        state.learnSearchQuery = event.target.value;
        if (event.isComposing || state.learnSearchComposing) return;
        commitLearnSearch(event.target.value);
      });
    }
    if (state.learnSearchQuery) {
      learnSearchInput.focus();
      learnSearchInput.setSelectionRange(learnSearchInput.value.length, learnSearchInput.value.length);
    }
  }
}

function commitLobbySearch(value) {
  state.lobbySearch.query = value;
  if (state.lobbySearchTimer) window.clearTimeout(state.lobbySearchTimer);
  state.lobbySearchTimer = window.setTimeout(() => loadLobbySearch(value, true), 300);
}

function commitLearnSearch(value) {
  state.learnSearchQuery = value;
  if (state.learnSearchTimer) window.clearTimeout(state.learnSearchTimer);
  state.learnSearchTimer = window.setTimeout(() => {
    const route = currentRoute();
    const filter = route.learnTab === 'puzzles' && resolvePuzzleTheme(route.puzzleTheme) === 'ENDGAME_FEN'
      ? 'endgames'
      : (state.learnFilter || 'all');
    loadLearnContent({ filter, query: value });
  }, 260);
}

function updateLearnConfig(input) {
  const field = input.getAttribute('data-learn-field');
  if (!field) return;
  if (field === 'humanFirst') {
    state.learnConfig.humanFirst = input.value === 'true';
  } else {
    state.learnConfig[field] = input.value;
  }
  if (field === 'gameType') {
    state.learnConfig.difficulty = input.value === 'GOMOKU' ? 'EASY' : 'MEDIUM';
    const allowed = engineOptions(state.learnConfig.gameType).map(item => item.value);
    if (!allowed.includes(state.learnConfig.preferredEngine)) {
      state.learnConfig.preferredEngine = allowed[0];
    }
  }
  state.status = '';
  render();
}

function on(selector, handler) {
  document.querySelectorAll(selector).forEach(element => {
    const boundKey = 'bound_' + selector.replace(/[^a-zA-Z0-9]/g, '_');
    if (element.dataset[boundKey] === '1') {
      return;
    }
    element.dataset[boundKey] = '1';
    element.addEventListener('click', handler);
  });
}

async function submitAuth() {
  if (isActionBusy('auth')) return;
  const usernameEl = document.getElementById('authUsername');
  const passwordEl = document.getElementById('authPassword');
  const username = usernameEl ? usernameEl.value.trim() : '';
  const password = passwordEl ? passwordEl.value : '';
  state.authError = '';
  if (!username || password.length < 8) {
    state.authError = !username ? '请输入用户名' : '密码至少 8 位';
    render();
    return;
  }
  const authSucceeded = await withActionBusy('auth', state.authMode === 'login' ? '正在登录…' : '正在注册…', async () => {
    try {
      const url = state.authMode === 'login' ? `${API_BASE}/auth/login` : `${API_BASE}/auth/register`;
      const data = await fetchJson(url, { method: 'POST', body: JSON.stringify({ username, password }) });
      state.me = data.user;
      state.showAuthModal = false;
      state.authError = '';
      await refreshBootstrapAndProfile();
      await Promise.all([loadLearnProgress(), loadProfilePreferences(), loadProfileDashboard(false)]);
      showToast(state.authMode === 'login' ? `欢迎回来，${username}` : `注册成功，已登录 ${username}`, 'success');
      const activeRoute = currentRoute();
      if (activeRoute.page === 'room' && activeRoute.id) {
        delete state.routeLoadError[`room:${activeRoute.id}`];
        await handleRoute();
      } else {
        render();
      }
      return true;
    } catch (error) {
      state.authError = friendlyAuthErrorMessage(error, state.authMode);
      return false;
    }
  });
  if (authSucceeded === false) {
    render();
    window.requestAnimationFrame(() => {
      const nextUsername = document.getElementById('authUsername');
      const nextPassword = document.getElementById('authPassword');
      if (nextUsername) nextUsername.value = username;
      if (nextPassword) nextPassword.focus();
    });
  }
}

function friendlyAuthErrorMessage(error, mode) {
  const raw = String(error && error.message ? error.message : '').trim();
  if (/[\u3400-\u9fff]/.test(raw)) return raw;
  const normalized = raw.toLowerCase();
  if (normalized.includes('invalid credentials') || normalized.includes('unauthorized')) {
    return '用户名或密码不正确';
  }
  if (normalized.includes('already exists') || normalized.includes('already registered')) {
    return '用户名已被使用，请更换后重试';
  }
  if (normalized.includes('failed to fetch') || normalized.includes('network')) {
    return '无法连接服务，请检查网络后重试';
  }
  if (normalized.includes('429') || normalized.includes('too many')) {
    return '操作过于频繁，请稍后重试';
  }
  return mode === 'register' ? '注册失败，请稍后重试' : '登录失败，请稍后重试';
}

async function logout() {
  if (isActionBusy('logout')) return;
  await withActionBusy('logout', '正在退出…', async () => {
    closeSocket();
    stopPracticePolling();
    await fetchJson(`${API_BASE}/auth/logout`, { method: 'POST' }).catch(() => null);
    state.me = null;
    state.profile = null;
    state.profileDashboard = null;
    state.room = null;
    state.game = null;
    state.moveInFlight = false;
    state.analysis = null;
    state.learnProgress = null;
    state.bootstrap = null;
    state.showAuthModal = false;
    state.authError = '';
    state.selectedFrom = null;
    state.endGameModal = null;
    state.endGameModalShownKey = '';
    state.lastMoveSoundGameId = '';
    state.lastMoveSoundIndex = 0;
    state.lastFinishSoundKey = '';
    clearAiMoveHint();
    state.status = '';
    location.replace('#/home');
    await loadBootstrap();
    showToast('已退出登录', 'success', 1800);
    render();
  });
}

function bindNavClicks(root = document) {
  root.querySelectorAll('[data-nav]').forEach(el => {
    if (el.dataset.boundNav === '1') {
      return;
    }
    el.dataset.boundNav = '1';
    el.addEventListener('click', () => navTo(el.getAttribute('data-nav')));
  });
}

function bindBoardCellEvents(root = document) {
  root.querySelectorAll('[data-board="xiangqi"]').forEach(el => {
    if (el.dataset.boundBoard === '1') {
      return;
    }
    el.dataset.boundBoard = '1';
    el.addEventListener('click', onXiangqiCellClick);
  });
  root.querySelectorAll('[data-board="gomoku"]').forEach(el => {
    if (el.dataset.boundBoard === '1') {
      return;
    }
    el.dataset.boundBoard = '1';
    el.addEventListener('click', onGomokuCellClick);
  });
}

function bindInlineOnlineGameActions(root = document) {
  root.querySelectorAll('[data-action="offer-draw"]').forEach(el => {
    if (el.dataset.boundInlineAction === '1') {
      return;
    }
    el.dataset.boundInlineAction = '1';
    el.addEventListener('click', offerDraw);
  });
  root.querySelectorAll('[data-action="accept-draw"]').forEach(el => {
    if (el.dataset.boundInlineAction === '1') {
      return;
    }
    el.dataset.boundInlineAction = '1';
    el.addEventListener('click', () => respondDraw(true));
  });
  root.querySelectorAll('[data-action="reject-draw"]').forEach(el => {
    if (el.dataset.boundInlineAction === '1') {
      return;
    }
    el.dataset.boundInlineAction = '1';
    el.addEventListener('click', () => respondDraw(false));
  });
  root.querySelectorAll('[data-action="resign"]').forEach(el => {
    if (el.dataset.boundInlineAction === '1') {
      return;
    }
    el.dataset.boundInlineAction = '1';
    el.addEventListener('click', resignGame);
  });
}

async function createRoom() {
  const gameTypeEl = document.getElementById('createGameType');
  const timeEl = document.getElementById('createTime');
  const publicEl = document.getElementById('createPublic');
  if (!gameTypeEl || !timeEl || !publicEl) {
    await createRoomWithPreset({ gameType: 'XIANGQI', initialTimeSeconds: 600, isPublic: false });
    return;
  }
  try {
    state.status = '';
    const room = await fetchJson(`${API_BASE}/rooms`, {
      method: 'POST',
      body: JSON.stringify({
        gameType: gameTypeEl.value,
        initialTimeSeconds: Number(timeEl.value),
        isPublic: publicEl.value === 'true'
      })
    });
    state.room = room;
    state.lobby = null;
    await refreshBootstrapAndProfile();
    navTo(`room/${room.roomId}`);
  } catch (error) {
    state.status = error.message;
    render();
  }
}

async function quickStartPublicMatch(gameType = 'XIANGQI', initialTimeSeconds = 300) {
  if (!state.me) {
    openAuthModal('请先登录，再进行真人快速匹配。');
    return;
  }
  const normalizedType = String(gameType || 'XIANGQI').toUpperCase() === 'GOMOKU' ? 'GOMOKU' : 'XIANGQI';
  await withActionBusy('quick-match', '正在匹配对手…', async () => {
    try {
      state.status = '正在匹配对手…';
      render();
      const result = await fetchJson(`${API_BASE}/rooms/quick-match`, {
        method: 'POST',
        body: JSON.stringify({
          gameType: normalizedType,
          initialTimeSeconds: Number(initialTimeSeconds) || 300
        })
      });
      const room = result.room || result;
      state.room = room;
      state.lobby = null;
      state.status = result.matched
        ? '已匹配到对手，在线对局已准备就绪。'
        : '已创建公开候场房，等待棋友加入。';
      showToast(state.status, result.matched ? 'success' : 'info', 2600);
      await refreshBootstrapAndProfile();
      if (room.gameId) {
        navTo(`game/${room.gameId}`);
      } else {
        navTo(`room/${room.roomId}`);
      }
    } catch (error) {
      state.status = error.message;
      showToast(error.message || '匹配失败', 'error');
      render();
    }
  });
}

async function createRoomWithPreset(preset) {
  if (!state.me) {
    openAuthModal('请先登录，再创建或发起对局。');
    return;
  }
  await withActionBusy('create-room', '正在创建房间…', async () => {
    try {
      state.status = '';
      const room = await fetchJson(`${API_BASE}/rooms`, {
        method: 'POST',
        body: JSON.stringify({
          gameType: preset.gameType,
          initialTimeSeconds: Number(preset.initialTimeSeconds || 600),
          isPublic: preset.isPublic !== false
        })
      });
      state.room = room;
      state.lobby = null;
      showToast('房间已创建', 'success', 1800);
      await refreshBootstrapAndProfile();
      navTo(`room/${room.roomId}`);
    } catch (error) {
      state.status = error.message;
      showToast(error.message || '创建房间失败', 'error');
      render();
    }
  });
}

async function createPracticeGame(overrideConfig = null) {
  const payload = overrideConfig ? { ...state.learnConfig, ...overrideConfig } : state.learnConfig;
  if (!state.me) {
    openAuthModal('请先登录，再进入 AI 练习。');
    return;
  }
  await withActionBusy('practice', '正在进入 AI 练习…', async () => {
    try {
      state.status = '';
      stopPracticePolling();
      const game = await fetchJson(`${API_BASE}/learn/practice-games`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      state.game = applyServerGameSnapshot(game);
      showToast('AI 练习局已开始', 'success', 1600);
      await refreshBootstrapAndProfile();
      navTo(`practice/${game.gameId}`);
    } catch (error) {
      state.status = error.message;
      showToast(error.message || '创建练习失败', 'error');
      render();
    }
  });
}

async function quickStartAiPractice() {
  if (!state.me) {
    openAuthModal('请先登录，再直接进入 AI 对局。');
    return;
  }
  state.learnConfig = {
    gameType: 'XIANGQI',
    difficulty: 'MEDIUM',
    humanFirst: true,
    preferredEngine: 'PIKAFISH'
  };
  await createPracticeGame();
}

async function quickStartGomokuPractice() {
  if (!state.me) {
    openAuthModal('请先登录，再直接进入 AI 对局。');
    return;
  }
  state.learnConfig = {
    gameType: 'GOMOKU',
    difficulty: 'EASY',
    humanFirst: true,
    preferredEngine: 'RAPFI'
  };
  await createPracticeGame();
}

async function startPracticeFromPreset(event) {
  if (!state.me) {
    openAuthModal('登录后可按推荐配置开始练习');
    return;
  }
  const presetId = event.currentTarget.getAttribute('data-preset-id');
  const presets = (state.learnContent && state.learnContent.recommendedPractice) || [];
  const preset = presets.find(item => item.id === presetId);
  if (!preset) {
    state.status = '未找到练习配置。';
    render();
    return;
  }
  state.learnConfig = {
    gameType: preset.gameType || 'XIANGQI',
    difficulty: preset.difficulty || 'MEDIUM',
    humanFirst: preset.humanFirst !== false,
    preferredEngine: preset.preferredEngine || defaultEnginePreference(preset.gameType)
  };
  await createPracticeGame();
}

async function startPracticeFromPuzzle(event) {
  if (!state.me) {
    openAuthModal('登录后可按题目局面直接开始练习');
    return;
  }
  const puzzleId = event.currentTarget.getAttribute('data-puzzle-id');
  let puzzle = state.learnDetails[puzzleId];
  if (!puzzle) {
    try {
      puzzle = await loadLearnItem(puzzleId);
    } catch (error) {
      state.status = error.message || '题目详情加载失败。';
      render();
      return;
    }
  }
  if (!puzzle) {
    state.status = '未找到对应题目。';
    render();
    return;
  }
  const fen = normalizeFenText(puzzle.fen);
  if (!canStartPuzzlePractice(puzzle)) {
    state.status = '该题目 FEN 暂不可用于在线开局，请先选择其他题目或推荐练习。';
    render();
    return;
  }
  state.learnConfig = {
    gameType: 'XIANGQI',
    difficulty: puzzle.difficulty || 'MEDIUM',
    humanFirst: true,
    preferredEngine: 'PIKAFISH'
  };
  await createPracticeGame({ gameType: 'XIANGQI', initialFen: fen });
}

async function markLearnCompleted(kind, id) {
  if (!state.me) {
    state.showAuthModal = true;
    state.authError = '登录后才能记录学习进度';
    render();
    return;
  }
  const normalizedKind = (kind || '').toLowerCase();
  const endpoint = normalizedKind === 'tutorial'
    ? `${API_BASE}/learn/tutorials/${id}/complete`
    : `${API_BASE}/learn/puzzles/${id}/complete`;
  try {
    await fetchJson(endpoint, { method: 'POST', body: '{}' });
    await loadLearnProgress();
    showToast('学习进度已记录', 'success', 1600);
  } catch (error) {
    state.status = error.message;
    showToast(error.message || '记录失败', 'error');
    render();
  }
}

async function startPracticeRematch() {
  const game = state.game;
  if (!game || !game.isTraining) {
    return;
  }
  closeEndGameModal();
  const ai = practiceAiMeta(game);
  const rematch = {
    gameType: game.gameType || state.learnConfig.gameType || 'XIANGQI',
    difficulty: game.difficulty || ai.difficulty || state.learnConfig.difficulty || 'MEDIUM',
    humanFirst: inferPracticeHumanFirst(game),
    preferredEngine: ai.preferredEngine || ai.engineId || game.aiEngine || state.learnConfig.preferredEngine || 'BUILTIN'
  };
  if (rematch.gameType === 'XIANGQI' && game.initialFen) {
    rematch.initialFen = game.initialFen;
  }
  await createPracticeGame(rematch);
}

async function joinByCode() {
  if (!state.me) {
    openAuthModal('请先登录，再通过房间码加入。');
    return;
  }
  const input = document.getElementById('joinCode');
  let roomCode = input ? String(input.value || '').trim() : '';
  if (!roomCode) {
    roomCode = String(window.prompt('请输入房间码') || '').trim();
  }
  if (!roomCode) {
    state.status = '请输入房间码。';
    showToast('请输入房间码', 'error', 2200);
    if (input) {
      input.classList.add('input-invalid');
      input.focus();
      window.setTimeout(() => input.classList.remove('input-invalid'), 1200);
    }
    return;
  }
  await withActionBusy('join-code', '正在加入房间…', async () => {
    try {
      state.status = '';
      const room = await fetchJson(`${API_BASE}/rooms/join-by-code`, {
        method: 'POST',
        body: JSON.stringify({ roomCode })
      });
      state.room = room;
      showToast(`已加入房间 ${room.roomCode || roomCode}`, 'success');
      await refreshBootstrapAndProfile();
      navTo(`room/${room.roomId}`);
    } catch (error) {
      state.status = error.message;
      showToast(error.message || '加入失败', 'error');
      render();
    }
  });
}

async function joinCurrentRoom() {
  const route = currentRoute();
  try {
    state.room = await fetchJson(`${API_BASE}/rooms/${route.id}/join`, { method: 'POST', body: '{}' });
    await refreshBootstrapAndProfile();
    render();
  } catch (error) {
    state.status = error.message;
    render();
  }
}

async function toggleReady() {
  const route = currentRoute();
  try {
    state.room = await fetchJson(`${API_BASE}/rooms/${route.id}/ready`, {
      method: 'POST',
      body: JSON.stringify({ ready: !isViewerReady(state.room) })
    });
    await refreshBootstrapAndProfile();
    if (state.room.gameId) navTo(`game/${state.room.gameId}`);
    else render();
  } catch (error) {
    state.status = error.message;
    render();
  }
}

async function closeCurrentRoom() {
  const room = state.room;
  if (!room || !isRoomHost(room)) return;
  const ok = await showConfirmModal({
    title: '关闭房间',
    message: '关闭后所有成员将退出此房间，确定关闭吗？',
    confirmText: '确定关闭',
    cancelText: '取消',
    danger: true
  });
  if (!ok) return;
  try {
    await fetchJson(`${API_BASE}/rooms/${room.roomId}`, { method: 'DELETE' });
    state.room = null;
    state.game = null;
    closeSocket();
    await refreshBootstrapAndProfile();
    showToast('房间已关闭', 'success');
    navTo('play');
  } catch (error) {
    state.status = error.message;
    render();
  }
}

function isRoomHost(room) {
  return !!(room && room.host && state.me && room.host.id === state.me.id);
}

function isViewerReady(room) {
  if (!room || !state.me) return false;
  if (room.host && room.host.id === state.me.id) return !!room.hostReady;
  if (room.guest && room.guest.id === state.me.id) return !!room.guestReady;
  return false;
}

async function offerDraw() {
  await sendGameAction(`${gameActionBase(state.game)}/draw-offer`, {});
}

async function respondDraw(accept) {
  await sendGameAction(`${gameActionBase(state.game)}/draw-response`, { accept });
}

async function undoPracticeMove() {
  const game = state.game;
  const reason = practiceUndoDisabledReason(game);
  if (reason) {
    setBoardInteractionError(reason);
    return;
  }
  await sendGameAction(`${API_BASE}/learn/practice-games/${game.gameId}/undo`, {});
}

async function resignGame() {
  if (!state.game || state.game.status !== 'PLAYING') {
    return;
  }
  const prompt = state.game.isTraining ? '确定要在当前 AI 练习局认输吗？' : '确定要在当前在线对局认输吗？';
  const ok = await showConfirmModal({
    title: '认输确认',
    message: prompt,
    confirmText: '确认认输',
    cancelText: '继续对弈',
    danger: true
  });
  if (!ok) {
    return;
  }
  await sendGameAction(`${gameActionBase(state.game)}/resign`, {});
}

async function sendGameAction(url, body) {
  try {
    state.status = '';
    state.ruleAlert = null;
    state.game = applyServerGameSnapshot(await fetchJson(url, { method: 'POST', body: JSON.stringify(body) }));
    if (!isPracticeAiPending(state.game) || state.game.status !== 'PLAYING') {
      stopPracticePolling();
    } else {
      startPracticePolling(state.game.gameId, false);
    }
    render();
    refreshBootstrapAndProfile().catch(() => null);
  } catch (error) {
    setBoardInteractionError(error.message);
    render();
  }
}

async function loadLobby() {
  state.lobby = await fetchJson(`${API_BASE}/lobby/overview`).catch(() => ({ rooms: [] }));
  render();
}

async function loadRoom(roomId) {
  const key = `room:${roomId}`;
  if (state.routeLoading[key]) return;
  state.routeLoading[key] = true;
  delete state.routeLoadError[key];
  try {
    let data;
    try {
      data = await fetchJson(`${API_BASE}/rooms/${roomId}`);
    } catch (firstErr) {
      if (firstErr && firstErr.status === 403 && state.me) {
        data = await fetchJson(`${API_BASE}/rooms/${roomId}/join`, { method: 'POST', body: '{}' });
      } else {
        throw firstErr;
      }
    }
    if (!data || !data.roomId) {
      throw new Error('room not found');
    }
    if (state.me && !data.guest && data.status === 'WAITING' && (!data.host || data.host.id !== state.me.id)) {
      try {
        const joined = await fetchJson(`${API_BASE}/rooms/${roomId}/join`, { method: 'POST', body: '{}' });
        if (joined && joined.roomId) {
          data = joined;
        }
      } catch (_) {
        // Keep readable room snapshot so user can see status or retry joining manually.
      }
    }
    state.room = data;
    delete state.routeLoading[key];
    delete state.routeLoadError[key];
    render();
  } catch (error) {
    state.room = null;
    delete state.routeLoading[key];
    const isAuth = error && error.status === 401;
    const isJoinBlocked = error && (error.status === 400 || error.status === 403 || error.status === 409);
    state.routeLoadError[key] = {
      type: 'room',
      id: roomId,
      status: error && error.status ? error.status : 0,
      title: isAuth ? '请先登录后加入房间' : (isJoinBlocked ? '无法加入该房间' : '该房间不存在或已关闭'),
      message: isAuth
        ? '您当前尚未登录，登录后即可通过此分享链接加入好友房间。'
        : (error.message === 'room not found' ? '该房间不存在或已解散' : (error.message || '房间加载失败'))
    };
    render();
  }
}

async function loadGame(gameId) {
  const key = `game:${gameId}`;
  if (state.routeLoading[key]) return;
  state.routeLoading[key] = true;
  delete state.routeLoadError[key];
  stopPracticePolling();
  if (state.endGameModal && (!state.endGameModal.game || state.endGameModal.game.gameId !== gameId)) {
    state.endGameModal = null;
  }
  try {
    const raw = await fetchJson(`${API_BASE}/games/${gameId}`);
    if (!raw || !raw.gameId) {
      throw new Error('game not found');
    }
    state.game = applyServerGameSnapshot(raw);
    delete state.routeLoading[key];
    delete state.routeLoadError[key];
    render();
  } catch (error) {
    state.game = null;
    delete state.routeLoading[key];
    state.routeLoadError[key] = {
      type: 'game',
      id: gameId,
      message: error.message === 'game not found' ? '该对局不存在或已归档' : (error.message || '对局加载失败')
    };
    render();
  }
}

async function loadPractice(gameId) {
  const key = `practice:${gameId}`;
  if (state.routeLoading[key]) return;
  state.routeLoading[key] = true;
  delete state.routeLoadError[key];
  if (state.endGameModal && (!state.endGameModal.game || state.endGameModal.game.gameId !== gameId)) {
    state.endGameModal = null;
  }
  try {
    const raw = await fetchJson(`${API_BASE}/learn/practice-games/${gameId}`);
    if (!raw || !raw.gameId) {
      throw new Error('practice game not found');
    }
    state.game = applyServerGameSnapshot(raw);
    delete state.routeLoading[key];
    delete state.routeLoadError[key];
    render();
  } catch (error) {
    state.game = null;
    delete state.routeLoading[key];
    state.routeLoadError[key] = {
      type: 'practice',
      id: gameId,
      message: error.message || '练习局不存在或已失效'
    };
    render();
  }
}

async function loadAnalysis(gameId) {
  const key = `analysis:${gameId}`;
  if (state.routeLoading[key]) return;
  state.routeLoading[key] = true;
  delete state.routeLoadError[key];
  try {
    const raw = await fetchJson(`${API_BASE}/games/${gameId}/analysis`);
    if (!raw || !raw.gameId) {
      throw new Error('analysis not found');
    }
    state.analysis = raw;
    state.analysisStep = Math.max(0, ((state.analysis && state.analysis.historyBoards) || []).length - 1);
    delete state.routeLoading[key];
    delete state.routeLoadError[key];
    render();
  } catch (error) {
    state.analysis = null;
    delete state.routeLoading[key];
    state.routeLoadError[key] = {
      type: 'analysis',
      id: gameId,
      message: error.message || '对局分析不存在'
    };
    render();
  }
}

async function loadProfile() {
  await loadProfileDashboard(true);
}

async function loadProfileDashboard(renderAfter = true) {
  if (!state.me) {
    state.profileDashboard = null;
    state.profile = null;
    if (renderAfter) render();
    return;
  }
  const dash = await fetchJson(`${API_BASE}/profile/dashboard`).catch(() => null);
  if (dash) {
    state.profileDashboard = dash;
    state.profile = {
      user: dash.user,
      summary: dash.summary,
      recentGames: dash.recentGames,
      activity: dash.activity
    };
    if (dash.learnProgress) {
      state.learnProgress = dash.learnProgress;
    }
    applyPreferencesToState(dash.preferences || {});
  } else {
    state.profile = await fetchJson(`${API_BASE}/profile/summary`).catch(() => null);
  }
  if (renderAfter) render();
}

async function loadProfilePreferences() {
  if (!state.me) return;
  const prefs = await fetchJson(`${API_BASE}/profile/preferences`).catch(() => null);
  if (prefs) {
    applyPreferencesToState(prefs);
  }
}

function applyPreferencesToState(prefs) {
  if (!prefs || typeof prefs !== 'object') return;
  if (typeof prefs.soundEnabled === 'boolean') {
    state.soundEnabled = prefs.soundEnabled;
    persistOnlineSoundEnabled(prefs.soundEnabled);
  }
  if (prefs.boardTheme === 'ink' || prefs.boardTheme === 'wood') {
    state.boardTheme = prefs.boardTheme;
  }
  if (typeof prefs.boardFlipped === 'boolean') {
    state.boardFlipped = prefs.boardFlipped;
  }
}

async function saveProfilePreferences(patch) {
  if (!state.me || !patch) return null;
  try {
    const saved = await fetchJson(`${API_BASE}/profile/preferences`, {
      method: 'POST',
      body: JSON.stringify(patch)
    });
    applyPreferencesToState(saved);
    if (state.profileDashboard) {
      state.profileDashboard = { ...state.profileDashboard, preferences: saved };
    }
    return saved;
  } catch (error) {
    state.status = error.message || '偏好同步失败';
    return null;
  }
}

async function refreshBootstrapAndProfile() {
  await loadBootstrap();
  if (state.me) {
    await loadProfileDashboard(false);
  }
}

function refreshLiveBoardSurface(route = currentRoute()) {
  if (!state.game || !isBoardRoutePage(route.page)) {
    return false;
  }
  const host = document.querySelector('[data-live-board-host]');
  if (!host) {
    return false;
  }
  const previousBoard = host.querySelector('.xiangqiBoard, .gomokuBoard');
  const previousXiCell = previousBoard ? parseFloat(getComputedStyle(previousBoard).getPropertyValue('--xi-cell-size')) : 0;
  const previousGoCell = previousBoard ? parseFloat(getComputedStyle(previousBoard).getPropertyValue('--go-cell-size')) : 0;
  host.innerHTML = renderPlayableBoardByGameType(state.game, resolveBoardRenderOptions(state.game, route));
  const board = host.querySelector('.xiangqiBoard, .gomokuBoard');
  if (board) {
    if (board.classList.contains('xiangqiBoard') && previousXiCell > 0) {
      board.style.setProperty('--xi-cell-size', `${previousXiCell}px`, 'important');
    }
    if (board.classList.contains('gomokuBoard') && previousGoCell > 0) {
      board.style.setProperty('--go-cell-size', `${previousGoCell}px`, 'important');
    }
  }
  if (board && isBoardFitRoute(route)) {
    fitBoardToViewport(route, false);
  }
  bindBoardCellEvents(host);
  return true;
}

function refreshLiveStatusLine(route = currentRoute()) {
  if (!state.game || !isBoardRoutePage(route.page)) {
    return false;
  }
  const statusEl = document.querySelector('[data-live-status]');
  if (!statusEl) {
    return false;
  }
  if (state.interactionError && Date.now() < state.interactionErrorExpireAt) {
    statusEl.textContent = state.interactionError;
    statusEl.classList.add('status--error');
    statusEl.classList.remove('status--check');
    return true;
  }
  statusEl.classList.remove('status--error');
  if (route.page === 'game' && !state.game.isTraining) {
    statusEl.textContent = onlineGameStatusText(state.game);
    statusEl.classList.toggle('status--check', !!onlineCheckNotice(state.game));
    return true;
  }
  if (route.page === 'practice' || (route.page === 'game' && state.game.isTraining)) {
    statusEl.textContent = practiceStatusText(state.game);
    statusEl.classList.toggle('status--check', !!onlineCheckNotice(state.game));
    return true;
  }
  return false;
}

function refreshOnlineGameMetaPills() {
  const route = currentRoute();
  if (route.page !== 'game' || !state.game || state.game.isTraining) {
    return false;
  }
  const viewerSide = state.game.viewerSide || inferViewerSide(state.game);
  const opponentSide = resolveOpponentSide(state.game, viewerSide);
  const sideSelf = document.querySelector('[data-live-side-self]');
  const sideOpponent = document.querySelector('[data-live-side-opponent]');
  const turn = document.querySelector('[data-live-turn]');
  const status = document.querySelector('[data-live-game-status]');
  const termination = document.querySelector('[data-live-game-termination]');
  if (sideSelf) sideSelf.textContent = liveViewerSideLabel(state.game, viewerSide);
  if (sideOpponent) sideOpponent.textContent = liveOpponentSideLabel(state.game, viewerSide, opponentSide);
  if (turn) {
    turn.textContent = `轮到 ${turnTextForViewer(state.game, viewerSide)}`;
    turn.style.display = state.game.status === 'PLAYING' ? '' : 'none';
  }
  if (status) {
    status.textContent = liveGameStatusLabel(state.game.status);
    status.style.display = state.game.status === 'PLAYING' ? 'none' : '';
  }
  if (termination) {
    const term = state.game.terminationReason ? liveTerminationLabel(state.game.terminationReason) : '';
    termination.textContent = term;
    termination.style.display = term ? '' : 'none';
  }
  return !!(sideSelf || sideOpponent || turn || status || termination);
}

function refreshGameInteractionUi(route = currentRoute()) {
  const board = refreshLiveBoardSurface(route);
  const status = refreshLiveStatusLine(route);
  const ruleAlert = refreshLiveRuleAlert(route);
  const meta = refreshOnlineGameMetaPills();
  return board || status || ruleAlert || meta;
}

function patchOnlineGameRealtimeView() {
  const route = currentRoute();
  if (route.page !== 'game' || !state.game || state.game.isTraining) {
    return false;
  }
  let patched = refreshGameInteractionUi(route);
  const viewerSide = state.game.viewerSide || inferViewerSide(state.game);
  const clockHost = document.querySelector('[data-live-clock-grid]');
  if (clockHost) {
    const firstPlayer = (state.game.players && state.game.players.first) || {};
    const isViewerFirst = viewerSide ? (viewerSide === firstPlayer.side) : true;
    const opponentSlot = isViewerFirst ? 'second' : 'first';
    const selfSlot = isViewerFirst ? 'first' : 'second';
    clockHost.innerHTML = `${renderClockCard(state.game, opponentSlot)}${renderClockCard(state.game, selfSlot)}`;
    patched = true;
  }
  const railNoteHost = document.querySelector('[data-live-rail-note]');
  if (railNoteHost) {
    railNoteHost.innerHTML = `
      <div>局时规则: <strong>${formatClock(state.game.initialTimeSeconds || 900)}（包干）</strong></div>
      <div>步时规则: <strong>不限（无单步限时）</strong></div>
      <div>当前扣时: <strong>${activeDeductingSideText(state.game)}</strong></div>
      <div>视角: <strong>${viewerSide ? sideLabel(state.game.gameType, viewerSide) : '观战'}</strong></div>
    `;
    patched = true;
  }
  const movesHost = document.querySelector('[data-live-moves]');
  if (movesHost) {
    movesHost.innerHTML = renderMovesTableHtml(state.game, false);
    patched = true;
  }
  const drawOffer = state.game.drawOffer;
  const canRespondDraw = drawOffer && drawOffer.side !== viewerSide;
  const drawHost = document.querySelector('[data-live-draw-offer]');
  if (drawHost) {
    drawHost.innerHTML = drawOffer ? renderDrawOfferBanner(drawOffer, canRespondDraw) : '';
    patched = true;
  }
  const actionsHost = document.querySelector('[data-live-game-actions]');
  if (actionsHost) {
    const canOfferDraw = state.game.status === 'PLAYING' && !drawOffer;
    actionsHost.innerHTML = renderOnlineGameActions(state.game, canOfferDraw);
    patched = true;
  }
  if (patched) {
    bindNavClicks();
    bindInlineOnlineGameActions();
  }
  return patched;
}

function onXiangqiCellClick(event) {
  if (!canInteractWithBoard(state.game)) return;
  markBoardTap(event.currentTarget);
  if (!state.game || state.game.gameType !== 'XIANGQI') {
    setBoardInteractionError('当前对局并非中国象棋，无法使用象棋落子。');
    return;
  }
  const row = Number(event.currentTarget.dataset.row);
  const col = Number(event.currentTarget.dataset.col);
  const boardRow = Array.isArray(state.game.board) ? state.game.board[row] : [];
  const clickedCell = Array.isArray(boardRow) ? boardRow[col] : '';
  if (!state.selectedFrom) {
    if (!clickedCell) {
      return;
    }
    if (!isViewerOwnXiangqiPiece(clickedCell, state.game.viewerSide)) {
      setBoardInteractionError('请先选择己方棋子。');
      return;
    }
    state.interactionError = '';
    state.interactionErrorExpireAt = 0;
    state.status = '';
    state.selectedFrom = { row, col };
    if (!refreshGameInteractionUi()) {
      render();
    }
    return;
  }
  if (state.selectedFrom.row === row && state.selectedFrom.col === col) {
    state.interactionError = '';
    state.interactionErrorExpireAt = 0;
    state.status = '';
    state.selectedFrom = null;
    if (!refreshGameInteractionUi()) {
      render();
    }
    return;
  }
  if (clickedCell && isViewerOwnXiangqiPiece(clickedCell, state.game.viewerSide)) {
    state.interactionError = '';
    state.interactionErrorExpireAt = 0;
    state.status = '';
    state.selectedFrom = { row, col };
    if (!refreshGameInteractionUi()) {
      render();
    }
    return;
  }
  const move = { fromRow: state.selectedFrom.row, fromCol: state.selectedFrom.col, toRow: row, toCol: col };
  state.interactionError = '';
  state.interactionErrorExpireAt = 0;
  state.status = '';
  state.selectedFrom = null;
  sendMove(move);
}

function onGomokuCellClick(event) {
  if (!canInteractWithBoard(state.game)) return;
  markBoardTap(event.currentTarget);
  if (!state.game || state.game.gameType !== 'GOMOKU') {
    setBoardInteractionError('当前对局并非五子棋，无法使用五子棋落子。');
    return;
  }
  state.interactionError = '';
  state.interactionErrorExpireAt = 0;
  state.status = '';
  sendMove({ row: Number(event.currentTarget.dataset.row), col: Number(event.currentTarget.dataset.col) });
}

async function sendMove(payload) {
  const gameBeforeMove = state.game;
  const routeBeforeMove = currentRoute();
  if (state.moveInFlight) {
    showToast('正在提交走子，请稍候...', 'info', 1600);
    return;
  }
  const moveUrl = `${gameActionBase(gameBeforeMove)}/move`;
  const payloadError = validateMovePayload(gameBeforeMove, payload);
  if (payloadError) {
    setBoardInteractionError(payloadError);
    return;
  }
  const optimisticGame = applyOptimisticPracticeMove(gameBeforeMove, payload);
  const prevMoveSoundGameId = state.lastMoveSoundGameId;
  const prevMoveSoundIndex = state.lastMoveSoundIndex;
  const requestToken = ++state.moveRequestToken;
  state.moveInFlight = true;
  state.interactionError = '';
  state.interactionErrorExpireAt = 0;
  state.status = '';
  state.pendingMoveGameId = gameBeforeMove && gameBeforeMove.gameId ? gameBeforeMove.gameId : '';
  state.pendingMoveMarker = createPendingMoveMarker(gameBeforeMove, payload);
  if (optimisticGame) {
    state.game = optimisticGame;
    playOptimisticPracticeMoveSound(optimisticGame);
  }
  if (!refreshGameInteractionUi(routeBeforeMove)) {
    render();
  }
  try {
    const snapshot = applyServerGameSnapshot(await fetchJson(moveUrl, { method: 'POST', body: JSON.stringify(payload) }));
    if (requestToken !== state.moveRequestToken) {
      return;
    }
    state.game = snapshot;
    state.moveInFlight = false;
    if (state.ruleAlert && state.ruleAlert.level !== 'tactic') {
      state.ruleAlert = null;
    }
    clearPendingMoveMarker();
    if (isPracticeAiPending(state.game)) {
      startPracticePolling(state.game.gameId, false);
    } else {
      stopPracticePolling();
    }
    render();
    refreshBootstrapAndProfile().catch(() => null);
  } catch (error) {
    if (requestToken !== state.moveRequestToken) {
      return;
    }
    state.lastMoveSoundGameId = prevMoveSoundGameId;
    state.lastMoveSoundIndex = prevMoveSoundIndex;
    if (optimisticGame) {
      state.game = gameBeforeMove;
    }
    state.moveInFlight = false;
    clearPendingMoveMarker();
    const errorMessage = (error && error.message) ? error.message : '落子失败，请重试';
    const parsedRuleAlert = parseRuleAlertFromError(gameBeforeMove, payload, errorMessage);
    if (parsedRuleAlert) {
      setRuleAlert(parsedRuleAlert, 4200, { refresh: false });
      setBoardInteractionError(errorMessage, 4200, { toast: false, refreshStatus: false });
    } else {
      setBoardInteractionError(errorMessage, 2600, { toast: true, refreshStatus: false });
    }
    if (!refreshGameInteractionUi(currentRoute())) {
      render();
    }
  } finally {
    if (requestToken === state.moveRequestToken && state.moveInFlight) {
      state.moveInFlight = false;
      clearPendingMoveMarker();
      refreshGameInteractionUi(currentRoute());
    }
  }
}

async function syncRealtime(route) {
  if (route.page === 'room' && getRouteError('room', route.id)) {
    closeSocket();
    return;
  }
  if (route.page === 'game' && getRouteError('game', route.id)) {
    closeSocket();
    return;
  }
  const lobbyRoute = route.page === 'play' || route.page === 'home';
  const desiredRoom = route.page === 'room'
    ? route.id
    : (route.page === 'game' && state.game && !state.game.isTraining ? state.game.roomId : '');
  const desiredSubscription = lobbyRoute ? 'lobby' : desiredRoom;
  if (!desiredSubscription) {
    closeSocket();
    return;
  }
  if (state.ws && state.wsRoomId === desiredSubscription) return;
  closeSocket();
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${protocol}//${location.host}${WS_BASE}`);
  state.ws = socket;
  state.wsRoomId = desiredSubscription;
  socket.onopen = async () => {
    const wasDisconnected = state.connectionStatus === 'reconnecting' || state.connectionStatus === 'offline';
    if (wasDisconnected) {
      setConnectionStatus('reconnected');
      if (state.reconnectedNoticeTimer) clearTimeout(state.reconnectedNoticeTimer);
      state.reconnectedNoticeTimer = window.setTimeout(() => {
        if (state.connectionStatus === 'reconnected') {
          setConnectionStatus('connected');
        }
      }, 2500);
    } else {
      setConnectionStatus('connected');
    }
    try {
      socket.send(JSON.stringify(
        lobbyRoute ? { type: 'subscribe_lobby' } : { type: 'subscribe', roomId: desiredRoom }
      ));
    } catch (_) {}
    const rNow = currentRoute();
    if (rNow.page === 'game' && rNow.id && (!state.game || !state.game.isTraining)) {
      try {
        const freshGame = await fetchJson(`${API_BASE}/games/${rNow.id}`);
        if (freshGame && freshGame.gameId) {
          state.game = applyServerGameSnapshot(freshGame);
          if (state.game.status === 'FINISHED') {
            maybeOpenEndGameModal(state.game);
          }
          render();
        }
      } catch (_) {}
    }
  };
  socket.onerror = () => {
    try { socket.close(); } catch (_) {}
  };
  socket.onmessage = async event => {
    const data = JSON.parse(event.data);
    if (data.type === 'ping' || data.type === 'heartbeat') {
      try {
        socket.send(JSON.stringify({ type: 'pong' }));
      } catch (_) {}
      return;
    }
    if (data.type === 'lobby' && data.lobby) {
      state.lobby = data.lobby;
      render();
      return;
    }
    if (data.type === 'room_closed') {
      state.room = null;
      state.game = null;
      closeSocket();
      await refreshBootstrapAndProfile();
      showToast(data.message || '房间已关闭', 'info');
      navTo('play');
      return;
    }
    const previousGame = state.game;
    if (data.room) state.room = data.room;
    if (data.game) {
      const incomingGame = data.game;
      if (previousGame && incomingGame && previousGame.gameId === incomingGame.gameId) {
        const currentStateId = Number(previousGame.stateId || 0);
        const incomingStateId = Number(incomingGame.stateId || 0);
        if (incomingStateId > 0 && currentStateId > 0) {
          if (incomingStateId <= currentStateId) {
            return;
          }
          if (incomingStateId > currentStateId + 1) {
            try {
              state.game = applyServerGameSnapshot(await fetchJson(`${API_BASE}/games/${incomingGame.gameId}`));
            } catch (error) {
              state.game = applyServerGameSnapshot(incomingGame);
            }
          } else {
            state.game = applyServerGameSnapshot(incomingGame);
          }
        } else {
          state.game = applyServerGameSnapshot(incomingGame);
        }
      } else {
        state.game = applyServerGameSnapshot(incomingGame);
      }
      if (state.game && state.game.status === 'FINISHED') {
        maybeOpenEndGameModal(state.game);
      }
      const routeNow = currentRoute();
      if (previousGame
        && state.game
        && previousGame.gameId === state.game.gameId
        && routeNow.page === 'game'
        && !state.game.isTraining
        && state.game.status !== 'FINISHED'
        && !state.endGameModal
        && patchOnlineGameRealtimeView()) {
        return;
      }
    }
    if (state.room && state.room.status === 'PLAYING' && state.room.gameId && currentRoute().page === 'room') {
      await refreshBootstrapAndProfile();
      navTo(`game/${state.room.gameId}`);
      return;
    }
    if (state.room
      && state.room.status === 'PLAYING'
      && state.room.gameId
      && previousGame
      && previousGame.status === 'FINISHED'
      && previousGame.gameId !== state.room.gameId
      && currentRoute().page === 'game') {
      state.endGameModal = null;
      navTo(`game/${state.room.gameId}`);
      return;
    }
    render();
  };
  socket.onclose = () => {
    if (state.ws !== socket) return;
    state.ws = null;
    state.wsRoomId = '';
    const currentR = currentRoute();
    const isLobby = currentR.page === 'play' || currentR.page === 'home';
    const hasDesiredRoom = (currentR.page === 'room' && currentR.id) ||
      (currentR.page === 'game' && state.game && !state.game.isTraining);
    if (isLobby || hasDesiredRoom) {
      setConnectionStatus(navigator.onLine ? 'reconnecting' : 'offline');
    }
    window.setTimeout(() => syncRealtime(currentRoute()), 1000);
  };
}

function closeSocket() {
  if (state.ws) state.ws.close();
  state.ws = null;
  state.wsRoomId = '';
  setConnectionStatus('connected');
}

function syncGameTransitionFeedback(previousGame, nextGame) {
  if (!nextGame || !nextGame.gameId) {
    return;
  }
  if (state.endGameModal
    && state.endGameModal.game
    && state.endGameModal.game.gameId === nextGame.gameId
    && nextGame.status !== 'FINISHED') {
    state.endGameModal = null;
  }
  if (nextGame.status === 'FINISHED') {
    state.ruleAlert = null;
  } else if (nextGame.gameType === 'XIANGQI' && nextGame.status === 'PLAYING') {
    const viewerSide = nextGame.viewerSide || inferViewerSide(nextGame);
    if (nextGame.inCheckSide && viewerSide && nextGame.inCheckSide === viewerSide) {
      if (state.ruleAlert && state.ruleAlert.level === 'tactic') {
        state.ruleAlert = null;
      }
    } else if (nextGame.isTraining
      && nextGame.inCheckSide
      && viewerSide
      && nextGame.inCheckSide !== viewerSide
      && nextGame.checkTactic
      && nextGame.checkTactic !== '将军'
      && (!previousGame
        || previousGame.gameId !== nextGame.gameId
        || previousGame.inCheckSide !== nextGame.inCheckSide
        || previousGame.checkTactic !== nextGame.checkTactic)) {
      const tactic = String(nextGame.checkTactic).trim();
      const alreadyShowingSameTactic = state.ruleAlert
        && state.ruleAlert.level === 'tactic'
        && state.ruleAlert.gameId === nextGame.gameId
        && state.ruleAlert.title === tactic
        && Date.now() < state.ruleAlert.expireAt;
      if (!alreadyShowingSameTactic) {
        setRuleAlert({
          title: tactic,
          detail: `已对对手形成「${tactic}」将军！`,
          level: 'tactic',
          gameId: nextGame.gameId,
          cell: null,
          blockerCell: null
        }, 2400, { refresh: false });
      }
    }
  }
  maybeNotifyOpponentMove(previousGame, nextGame);
  maybeNotifyCheck(previousGame, nextGame);
  maybePlayMoveSound(previousGame, nextGame);
  maybePlayFinishSound(previousGame, nextGame);
  maybeOpenEndGameModal(nextGame);
}

async function leaveCurrentRoom() {
  const room = state.room;
  if (!room) return;
  const ok = await showConfirmModal({
    title: '离开房间',
    message: '离开后本次连战房间将结束，确定离开吗？',
    confirmText: '确定离开',
    cancelText: '取消',
    danger: true
  });
  if (!ok) return;
  try {
    await fetchJson(`${API_BASE}/rooms/${room.roomId}/leave`, { method: 'POST' });
    state.room = null;
    state.game = null;
    state.endGameModal = null;
    closeSocket();
    await refreshBootstrapAndProfile();
    showToast('已离开房间', 'success');
    navTo('play');
  } catch (error) {
    state.status = error.message;
    render();
  }
}

async function sendRematchAction(action) {
  const roomId = (state.room && state.room.roomId) || (state.game && state.game.roomId) || '';
  if (!roomId || !state.me) return;
  try {
    state.status = '';
    const previousGameId = state.game && state.game.gameId;
    state.room = await fetchJson(`${API_BASE}/rooms/${roomId}/rematch`, {
      method: 'POST',
      body: JSON.stringify({ action })
    });
    if (state.room.status === 'PLAYING' && state.room.gameId && state.room.gameId !== previousGameId) {
      state.endGameModal = null;
      showToast('再战开始，双方已交换先后手', 'success');
      navTo(`game/${state.room.gameId}`);
      return;
    }
    const messages = {
      offer: '再战请求已发出',
      decline: '已婉拒本次再战',
      cancel: '已取消再战请求'
    };
    showToast(messages[action] || '再战状态已更新', 'info');
    render();
  } catch (error) {
    if (action === 'accept') {
      try {
        state.room = await fetchJson(`${API_BASE}/rooms/${roomId}/ready`, {
          method: 'POST',
          body: JSON.stringify({ ready: true })
        });
        showToast('再战请求已失效，已为你切换到准备状态', 'info');
        if (state.room.status === 'PLAYING' && state.room.gameId) {
          state.endGameModal = null;
          navTo(`game/${state.room.gameId}`);
          return;
        }
      } catch (_) {
        // Keep the original rematch error when the legacy ready fallback also fails.
      }
    }
    state.status = error.message || '再战操作失败';
    showToast(state.status, 'error');
    render();
  }
}

function maybeNotifyCheck(previousGame, nextGame) {
  if (!nextGame
    || nextGame.gameType !== 'XIANGQI'
    || nextGame.status !== 'PLAYING'
    || !nextGame.inCheckSide
    || (previousGame
      && previousGame.gameId === nextGame.gameId
      && previousGame.inCheckSide === nextGame.inCheckSide)) {
    return;
  }
  notifyOpponentMoveHaptic();
}

function maybeNotifyOpponentMove(previousGame, nextGame) {
  if (!previousGame
    || !nextGame
    || previousGame.gameId !== nextGame.gameId
    || nextGame.isTraining
    || gameHasAiOpponent(nextGame)
    || !Array.isArray(nextGame.moves)
    || !nextGame.moves.length) {
    return;
  }
  const latest = getLastMove(nextGame);
  const previousLatest = getLastMove(previousGame);
  const latestIndex = Number(latest && latest.index ? latest.index : nextGame.moves.length);
  const previousIndex = Number(previousLatest && previousLatest.index
    ? previousLatest.index
    : (previousGame.moves || []).length);
  if (!Number.isFinite(latestIndex) || latestIndex <= previousIndex) {
    return;
  }
  const viewerSide = nextGame.viewerSide || inferViewerSide(nextGame);
  const moveSide = String(latest && (latest.side || (latest.payload && latest.payload.side)) || '').trim();
  if (!viewerSide || !moveSide || moveSide === viewerSide) {
    return;
  }
  if (state.lastOpponentMoveNoticeGameId === nextGame.gameId
    && state.lastOpponentMoveNoticeIndex === latestIndex) {
    return;
  }
  state.lastOpponentMoveNoticeGameId = nextGame.gameId;
  state.lastOpponentMoveNoticeIndex = latestIndex;
  const isViewerTurn = nextGame.status === 'PLAYING' && nextGame.currentTurn === viewerSide;
  showToast(isViewerTurn ? '对手已落子，轮到你了' : '对手已落子', 'move', 2400);
  notifyOpponentMoveHaptic();
}

function notifyOpponentMoveHaptic() {
  if (notifyNative('haptic', { style: 'medium' })) {
    return;
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([70, 35, 90]);
    }
  } catch (_) {
    // Browsers may deny vibration; the visual notice remains available.
  }
}

function maybePlayMoveSound(previousGame, nextGame) {
  if (!nextGame || !Array.isArray(nextGame.moves) || !nextGame.moves.length) {
    return;
  }
  const latest = getLastMove(nextGame);
  const latestIndex = Number(latest && latest.index ? latest.index : nextGame.moves.length);
  if (!Number.isFinite(latestIndex) || latestIndex <= 0) {
    return;
  }
  if (!previousGame || previousGame.gameId !== nextGame.gameId) {
    state.lastMoveSoundGameId = nextGame.gameId;
    state.lastMoveSoundIndex = latestIndex;
    return;
  }
  const prevLast = getLastMove(previousGame);
  const prevIndex = Number(prevLast && prevLast.index ? prevLast.index : (previousGame.moves || []).length);
  if (latestIndex <= prevIndex) {
    state.lastMoveSoundGameId = nextGame.gameId;
    state.lastMoveSoundIndex = latestIndex;
    return;
  }
  if (state.lastMoveSoundGameId === nextGame.gameId && state.lastMoveSoundIndex === latestIndex) {
    return;
  }
  state.lastMoveSoundGameId = nextGame.gameId;
  state.lastMoveSoundIndex = latestIndex;
  playOnlineSound(onlineMoveAudio);
}

function maybePlayFinishSound(previousGame, nextGame) {
  if (!nextGame || nextGame.status !== 'FINISHED') {
    return;
  }
  const key = endModalGameKey(nextGame);
  if (!key || state.lastFinishSoundKey === key) {
    return;
  }
  const becameFinished = !previousGame
    || previousGame.gameId !== nextGame.gameId
    || previousGame.status !== 'FINISHED';
  state.lastFinishSoundKey = key;
  if (becameFinished) {
    playOnlineSound(onlineMateAudio);
  }
}

function maybeOpenEndGameModal(game) {
  const route = currentRoute();
  if (!game || game.status !== 'FINISHED') {
    return;
  }
  if (route.page !== 'game' && route.page !== 'practice') {
    return;
  }
  const key = endModalGameKey(game);
  if (!key || state.endGameModalShownKey === key) {
    return;
  }
  state.endGameModalShownKey = key;
  state.endGameModal = { key: key, game: game };
}

function endModalGameKey(game) {
  if (!game || !game.gameId) {
    return '';
  }
  return `${game.gameId}|${game.status || ''}|${game.moveCount || 0}|${game.winnerSide || ''}|${game.terminationReason || ''}|${game.resultText || ''}`;
}

function closeEndGameModal() {
  state.endGameModal = null;
  render();
}

function initOnlineAudio() {
  window.addEventListener('pointerdown', unlockOnlineAudio, { once: true, capture: true });
  window.addEventListener('keydown', unlockOnlineAudio, { once: true, capture: true });
}

function readOnlineSoundEnabled() {
  try {
    return (localStorage.getItem('xq_online_sound_enabled') ?? '1') !== '0';
  } catch (error) {
    return true;
  }
}

function persistOnlineSoundEnabled(value) {
  try {
    localStorage.setItem('xq_online_sound_enabled', value ? '1' : '0');
  } catch (error) {
    // ignore storage write failures
  }
}

function toggleOnlineSound() {
  state.soundEnabled = !state.soundEnabled;
  persistOnlineSoundEnabled(state.soundEnabled);
  saveProfilePreferences({ soundEnabled: !!state.soundEnabled }).catch(() => null);
  showToast(state.soundEnabled ? '音效已开启' : '音效已关闭', 'info', 1400);
  render();
}

function createOnlineAudio(url) {
  try {
    const audio = new Audio(url);
    audio.preload = 'auto';
    return audio;
  } catch (error) {
    return null;
  }
}

function unlockOnlineAudio() {
  if (state.audioUnlocked) {
    return;
  }
  state.audioUnlocked = true;
  [onlineMoveAudio, onlineMateAudio].forEach(audio => {
    if (!audio) {
      return;
    }
    try {
      const pending = audio.play();
      if (pending && pending.then) {
        pending.then(() => {
          audio.pause();
          audio.currentTime = 0;
        }).catch(() => null);
      } else {
        audio.pause();
        audio.currentTime = 0;
      }
    } catch (error) {
      // ignore
    }
  });
}

function playOnlineSound(audio) {
  if (!audio || !state.soundEnabled || !state.audioUnlocked) {
    return;
  }
  try {
    audio.pause();
    audio.currentTime = 0;
    const pending = audio.play();
    if (pending && pending.catch) {
      pending.catch(() => null);
    }
  } catch (error) {
    // ignore
  }
}

function applyServerGameSnapshot(game) {
  const previousGame = state.game;
  state.selectedFrom = null;
  if (!state.moveInFlight) {
    clearPendingMoveMarker();
  }
  const snapshot = enrichGame(game);
  syncGameTransitionFeedback(previousGame, snapshot);
  maybeRememberAiMove(previousGame, snapshot);
  if (!snapshot || snapshot.gameId !== state.aiMoveHintGameId) {
    clearAiMoveHint();
  }
  return snapshot;
}

function syncPracticePolling(route) {
  if (!state.me || !isPracticeRouteActive(route)) {
    stopPracticePolling();
    return;
  }
  if (!state.game
    || !state.game.isTraining
    || state.game.status !== 'PLAYING'
    || !state.game.aiPending) {
    stopPracticePolling();
    return;
  }
  startPracticePolling(state.game.gameId, false);
}

function startPracticePolling(gameId, immediate) {
  if (!gameId) {
    return;
  }
  if (state.practicePollGameId !== gameId) {
    stopPracticePolling();
  }
  state.practicePollGameId = gameId;
  if (!state.practicePollStartedAtMs) {
    state.practicePollStartedAtMs = Date.now();
  }
  if (state.practicePollTimeout || state.practicePollInFlight) {
    return;
  }
  schedulePracticePoll(gameId, !!immediate);
}

function stopPracticePolling() {
  if (state.practicePollTimeout) {
    window.clearTimeout(state.practicePollTimeout);
  }
  state.practicePollTimeout = null;
  state.practicePollGameId = '';
  state.practicePollStartedAtMs = 0;
  state.practicePollInFlight = false;
}

function schedulePracticePoll(gameId, immediate) {
  if (!gameId) {
    return;
  }
  if (state.practicePollTimeout) {
    window.clearTimeout(state.practicePollTimeout);
    state.practicePollTimeout = null;
  }
  const elapsed = Math.max(0, Date.now() - (state.practicePollStartedAtMs || Date.now()));
  const delay = immediate
    ? 0
    : (elapsed < PRACTICE_POLL_FAST_WINDOW_MS ? PRACTICE_POLL_FAST_MS : PRACTICE_POLL_SLOW_MS);
  state.practicePollTimeout = window.setTimeout(() => {
    state.practicePollTimeout = null;
    pollPracticeGame(gameId);
  }, delay);
}

async function pollPracticeGame(gameId) {
  if (state.practicePollInFlight || !gameId || state.practicePollGameId !== gameId) {
    return;
  }
  const route = currentRoute();
  if (!isPracticeRouteActive(route) || !state.game || state.game.gameId !== gameId) {
    stopPracticePolling();
    return;
  }
  state.practicePollInFlight = true;
  try {
    const snapshot = applyServerGameSnapshot(await fetchJson(`${API_BASE}/learn/practice-games/${gameId}`));
    if (!snapshot || snapshot.gameId !== gameId) {
      stopPracticePolling();
      return;
    }
    state.game = snapshot;
    if (!snapshot.aiPending || snapshot.status !== 'PLAYING') {
      stopPracticePolling();
    } else {
      schedulePracticePoll(gameId, false);
    }
    render();
  } catch (error) {
    state.status = error.message;
    render();
    if (state.practicePollGameId === gameId && isPracticeRouteActive(currentRoute())) {
      schedulePracticePoll(gameId, false);
    }
  } finally {
    state.practicePollInFlight = false;
  }
}

function isPracticeRouteActive(route) {
  if (!route || !state.game) {
    return false;
  }
  if (route.page === 'practice') {
    return true;
  }
  return route.page === 'game' && state.game.isTraining === true;
}

function enrichGame(game) {
  if (!game) return null;
  if (!game.viewerSide) {
    game.viewerSide = inferViewerSide(game);
  }
  return game;
}

function inferViewerSide(game) {
  if (!game || !state.me || !game.players) return '';
  if (game.players.first && game.players.first.id === state.me.id) return game.players.first.side;
  if (game.players.second && game.players.second.id === state.me.id) return game.players.second.side;
  return '';
}

function effectiveRemaining(game, remaining, side) {
  if (!game || game.status !== 'PLAYING' || game.clockState !== 'RUNNING' || game.currentTurn !== side || !game.lastTickAt) {
    return remaining || 0;
  }
  const elapsed = Math.floor((Date.now() - Date.parse(game.lastTickAt)) / 1000);
  return Math.max(0, (remaining || 0) - Math.max(0, elapsed));
}

function formatClock(totalSeconds) {
  const safe = Math.max(0, Number(totalSeconds) || 0);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function tickLiveGameClock(route) {
  if (!route || route.page !== 'game') {
    return;
  }
  const game = state.game;
  if (!game || game.isTraining || game.status !== 'PLAYING' || game.clockState !== 'RUNNING') {
    return;
  }
  updateClockValue(game, 'first');
  updateClockValue(game, 'second');
}

function updateClockValue(game, slot) {
  if (!game || !game.players) {
    return;
  }
  const player = slot === 'first' ? game.players.first : game.players.second;
  if (!player || !player.side) {
    return;
  }
  const side = player.side;
  const remaining = slot === 'first'
    ? effectiveRemaining(game, game.firstRemainingSeconds, side)
    : effectiveRemaining(game, game.secondRemainingSeconds, side);
  const target = document.querySelector(`[data-clock-value="${side}"]`);
  if (target) {
    target.textContent = formatClock(remaining);
  }
}

function markBoardTap(target) {
  if (!target) {
    return;
  }
  target.classList.add('is-tapped');
  window.setTimeout(() => {
    target.classList.remove('is-tapped');
  }, 110);
}

function engineOptions(gameType) {
  if (gameType === 'GOMOKU') {
    return [
      { value: 'RAPFI', label: 'Rapfi' },
      { value: 'AUTO', label: '自动选择' },
      { value: 'BUILTIN', label: '内置 AI' },
      { value: 'ALPHAGOMOKU', label: 'AlphaGomoku' }
    ];
  }
  return [
    { value: 'PIKAFISH', label: 'Pikafish' },
    { value: 'AUTO', label: '自动选择' },
    { value: 'BUILTIN', label: '内置 AI' }
  ];
}

function practiceDifficultyOptions(gameType) {
  if (gameType === 'GOMOKU') {
    return [
      { value: 'NOVICE', label: '入门', description: '第一次下也没关系；内置 AI 会留出明显机会。' },
      { value: 'EASY', label: '简单', description: '休闲练习；会防直接取胜点，也会偶尔走次优。' },
      { value: 'MEDIUM', label: '中等', description: '内置深搜；会主动制造双三与活四压力。' },
      { value: 'HARD', label: '困难', description: '优先使用 Rapfi 中强档，外部引擎不可用时安全降级。' },
      { value: 'MASTER', label: '大师', description: 'Rapfi 高强度搜索，适合稳定棋力挑战。' }
    ];
  }
  return [
    { value: 'EASY', label: '简单', description: '适合熟悉象棋规则与基本走法。' },
    { value: 'MEDIUM', label: '中等', description: '兼顾响应速度与战术强度。' },
    { value: 'HARD', label: '困难', description: '更长搜索时间，适合进阶挑战。' }
  ];
}

function defaultEnginePreference(gameType) {
  return gameType === 'GOMOKU' ? 'RAPFI' : 'PIKAFISH';
}

function gameActionBase(game) {
  return game && game.isTraining
    ? `${API_BASE}/learn/practice-games/${game.gameId}`
    : `${API_BASE}/games/${game.gameId}`;
}

function inferPracticeHumanFirst(game) {
  const viewerSide = game && game.viewerSide ? game.viewerSide : inferViewerSide(game);
  if (game && game.gameType === 'GOMOKU') {
    return viewerSide === 'BLACK';
  }
  return viewerSide !== 'BLACK';
}

function latestHumanMoveIndex(game) {
  if (!game || !Array.isArray(game.moves) || !game.moves.length) {
    return -1;
  }
  const viewerSide = game.viewerSide || inferViewerSide(game);
  for (let idx = game.moves.length - 1; idx >= 0; idx -= 1) {
    const move = game.moves[idx] || {};
    const side = String(move.side || (move.payload && move.payload.side) || '').trim();
    if (side && side === viewerSide) {
      return idx;
    }
  }
  return -1;
}

function practiceUndoDisabledReason(game) {
  if (!game || !game.isTraining) {
    return '仅 AI 练习局支持悔棋。';
  }
  if (game.status !== 'PLAYING') {
    return '对局结束后不可悔棋。';
  }
  if (state.moveInFlight) {
    return '正在提交走子，请稍候。';
  }
  if (isPracticeAiPending(game)) {
    return 'AI 思考中不可悔棋。';
  }
  if (latestHumanMoveIndex(game) < 0) {
    return '至少完成一步走子后可悔棋。';
  }
  return '';
}

function canInteractWithBoard(game) {
  return !!(game
    && isSupportedGameType(game.gameType)
    && game.status === 'PLAYING'
    && game.viewerSide
    && game.currentTurn === game.viewerSide
    && !state.moveInFlight
    && !isPracticeAiPending(game));
}

function isSupportedGameType(gameType) {
  return gameType === 'XIANGQI' || gameType === 'GOMOKU';
}

function practiceStatusText(game) {
  const checkNotice = onlineCheckNotice(game);
  if (checkNotice) {
    return checkNotice;
  }
  if (state.moveInFlight) {
    if (game && game.isTraining && state.pendingMoveGameId && game.gameId === state.pendingMoveGameId) {
      return '你的落子已落下，等待进入 AI 思考...';
    }
    return '正在提交走子...';
  }
  if (state.status) {
    return state.status;
  }
  const hint = activeAiMoveHint(game);
  if (hint) {
    return hint;
  }
  if (isPracticeAiPending(game)) {
    return 'AI 思考中...';
  }
  if (game && game.status === 'FINISHED') {
    return formatGameResultText(game) || '对局已结束';
  }
  return (game && game.resultText) || '执子对弈，落子无悔。';
}

function isPracticeAiPending(game) {
  return !!(game && game.isTraining && game.aiPending);
}

function activeAiMoveHint(game) {
  if (!game || !state.aiMoveHintText) {
    return '';
  }
  if (game.gameId !== state.aiMoveHintGameId) {
    return '';
  }
  if (Date.now() > state.aiMoveHintExpireAt) {
    clearAiMoveHint();
    return '';
  }
  return state.aiMoveHintText;
}

function clearAiMoveHint() {
  state.aiMoveHintText = '';
  state.aiMoveHintExpireAt = 0;
  state.aiMoveHintGameId = '';
  state.aiMoveHintMoveIndex = 0;
}

function maybeRememberAiMove(previousGame, nextGame) {
  if (!nextGame || !nextGame.gameId || !Array.isArray(nextGame.moves) || !nextGame.moves.length) {
    return;
  }
  const move = getLastMove(nextGame);
  if (!move) {
    return;
  }
  const previousLast = getLastMove(previousGame);
  const previousIndex = previousLast ? Number(previousLast.index || (previousGame.moves || []).length || 0) : 0;
  const nextIndex = Number(move.index || nextGame.moves.length || 0);
  if (previousGame
    && previousGame.gameId === nextGame.gameId
    && previousIndex === nextIndex
    && state.aiMoveHintMoveIndex === nextIndex) {
    return;
  }
  const viewerSide = nextGame.viewerSide || inferViewerSide(nextGame);
  const moveSide = String(move.side || (move.payload && move.payload.side) || '').trim();
  if (!moveSide || !viewerSide || moveSide === viewerSide) {
    return;
  }
  if (!nextGame.isTraining && !gameHasAiOpponent(nextGame)) {
    return;
  }
  const notation = String(move.notation || '').trim() || fallbackMoveNotation(nextGame.gameType, move.payload);
  state.aiMoveHintText = notation ? `AI 已落子：${notation}` : 'AI 已落子';
  state.aiMoveHintExpireAt = Date.now() + 2600;
  state.aiMoveHintGameId = nextGame.gameId;
  state.aiMoveHintMoveIndex = nextIndex;
}

function gameHasAiOpponent(game) {
  if (!game || !game.players) {
    return false;
  }
  const first = game.players.first;
  const second = game.players.second;
  return !!((first && first.opponentType === 'AI') || (second && second.opponentType === 'AI'));
}

function fallbackMoveNotation(gameType, payload) {
  if (!payload) {
    return '';
  }
  if (gameType === 'XIANGQI' && isXiangqiMovePayload(payload)) {
    return `${payload.fromRow},${payload.fromCol}→${payload.toRow},${payload.toCol}`;
  }
  if (gameType === 'GOMOKU' && isGomokuMovePayload(payload)) {
    return `${payload.row},${payload.col}`;
  }
  return '';
}

function validateMovePayload(game, payload) {
  if (!game) {
    return '当前对局不存在，无法落子。';
  }
  if (!isSupportedGameType(game.gameType)) {
    return `暂不支持 ${game.gameType || 'UNKNOWN'} 的落子操作。`;
  }
  if (game.gameType === 'XIANGQI') {
    return isXiangqiMovePayload(payload) ? '' : '象棋走法参数不合法，必须包含 fromRow/fromCol/toRow/toCol。';
  }
  return isGomokuMovePayload(payload) ? '' : '五子棋走法参数不合法，必须包含 row/col。';
}

function isXiangqiMovePayload(payload) {
  return !!(payload
    && Number.isInteger(payload.fromRow)
    && Number.isInteger(payload.fromCol)
    && Number.isInteger(payload.toRow)
    && Number.isInteger(payload.toCol));
}

function isGomokuMovePayload(payload) {
  return !!(payload
    && Number.isInteger(payload.row)
    && Number.isInteger(payload.col));
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function gameLabel(game) {
  const typeLabel = gameTypeDisplayLabel(game && game.gameType);
  return game && game.isTraining ? `${typeLabel} · AI 练习` : typeLabel;
}

function practiceDifficultyLabel(difficulty) {
  const key = String(difficulty || 'MEDIUM').trim().toUpperCase();
  return {
    NOVICE: '入门',
    EASY: '简单',
    MEDIUM: '中等',
    HARD: '困难',
    MASTER: '大师',
    EXPERT: '大师'
  }[key] || difficulty || '中等';
}

function practiceAiMeta(game) {
  return game.ai || {
    engineId: game.aiEngine || '-',
    engineText: game.aiEngine || 'AI',
    difficulty: game.difficulty || '-',
    side: game.aiSide || ''
  };
}

function practiceOpponent(game) {
  if (game.players && game.players.first && game.players.second) {
    if (game.players.first.opponentType === 'AI') return game.players.first.username;
    if (game.players.second.opponentType === 'AI') return game.players.second.username;
  }
  return game.opponentUsername || 'AI';
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    credentials: 'same-origin',
    ...options
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const err = new Error(data && (data.error || data.message) ? (data.error || data.message) : `Request failed (${response.status})`);
    err.status = response.status;
    err.code = data && data.code ? data.code : '';
    throw err;
  }
  return data;
}


/* ==================== Guofeng Water Ink Rendering Functions ==================== */

function renderWelcomePage() {
  return `
    <div class="welcomePane">
      <div class="welcomeHeader">
        <div class="stampLogo">棋</div>
        <h1 class="welcomeTitle">轻棋局<span class="onlineStamp">Online</span></h1>
      </div>
      <div class="illustCircle bg-welcome_illust"></div>
      <div class="welcomeText">
        <h2>落子之间，自有风雅</h2>
        <p>在线象棋与五子棋对局，轻松开局，随时对弈</p>
      </div>
      <div class="sliderDots">
        <span class="dot active"></span>
        <span class="dot"></span>
        <span class="dot"></span>
      </div>
      <div class="welcomeActions">
        <button class="btn welcomeBtn" data-nav="home">开始对局</button>
        <div class="loginHint">已有账号？<a href="#/me">登录</a></div>
      </div>
    </div>
  `;
}

function leaderboardRowsHtml(items, emptyText) {
  const list = (items || []).slice(0, 4);
  if (!list.length) {
    return `<div class="banner" style="padding:12px;font-size:13px">${escapeHtml(emptyText || '暂无榜单数据。')}</div>`;
  }
  return list.map((item, index) => {
    const initial = escapeHtml((item.username || '棋').slice(0, 1));
    return `
      <div class="deskRankRow">
        <span class="rankNum num-${index + 1}">${index + 1}</span>
        <span class="rankAvatar">${initial}</span>
        <strong class="rankUser">${escapeHtml(item.username || '-')}</strong>
        <span class="rankScore">${item.wins != null ? item.wins : (item.score || 0)}</span>
      </div>
    `;
  }).join('');
}

function leaderboardBucket(board, gameType) {
  const root = board || {};
  const byType = root.byGameType && root.byGameType[gameType];
  if (byType && Array.isArray(byType.winBoard)) {
    return byType.winBoard;
  }
  return root.winBoard || [];
}

function renderHomePageGuofeng() {
  const b = state.bootstrap || { recentGames: [], activeRooms: 0, totalUsers: 0, totalGames: 0 };
  if (!state.communityLeaderboard) {
    loadCommunityLeaderboard();
  }
  const leaderboard = state.communityLeaderboard || { winBoard: [], activityBoard: [], byGameType: {} };
  const xqBoard = leaderboardBucket(leaderboard, 'XIANGQI');
  const gmBoard = leaderboardBucket(leaderboard, 'GOMOKU');
  return `
    <div class="deskHome">
      <section class="deskHero panel">
        <div class="deskHeroIllustLeft bg-welcome_illust"></div>
        <div class="deskHeroCopy">
          <h1>落子之间，自有风雅</h1>
          <p>在线象棋 · 五子棋对局，随时开局，随时对弈</p>
          <div class="deskHeroActions">
            <button class="deskModeCard deskModeCard--red" data-nav="play/xiangqi">
              <strong>象棋对局</strong>
              <span>楚河汉界，智策对决</span>
            </button>
            <button class="deskModeCard deskModeCard--green" data-nav="play/gomoku">
              <strong>五子棋对局</strong>
              <span>黑白相间，落子无悔</span>
            </button>
          </div>
        </div>
        <div class="deskHeroIllustRight bg-detail_gomoku"></div>
      </section>
      
      <div class="deskQuickGrid">
        <button class="deskQuickItem" data-action="quick-start-public-match" data-game-type="XIANGQI" data-time-seconds="300">
          <div class="deskQuickIconWrap"><span class="icon">⚡</span></div>
          <div class="text"><strong>快速匹配</strong><span>智能分配对手</span></div>
        </button>
        <button class="deskQuickItem" data-action="create-room-xiangqi">
          <div class="deskQuickIconWrap"><span class="icon">👥</span></div>
          <div class="text"><strong>好友对弈</strong><span>邀请好友对局</span></div>
        </button>
        <button class="deskQuickItem" data-action="quick-start-ai-practice">
          <div class="deskQuickIconWrap"><span class="icon">🤖</span></div>
          <div class="text"><strong>人机对战</strong><span>象棋 AI 练习</span></div>
        </button>
        <button class="deskQuickItem" data-nav="learn/puzzles/ALL">
          <div class="deskQuickIconWrap"><span class="icon">📖</span></div>
          <div class="text"><strong>棋谱库</strong><span>提升棋谱学习</span></div>
        </button>
      </div>
      
      <div class="deskHomeThreeCol">
        <section class="panel deskHomeCard col-signin">
          <div class="deskSectionHeader"><h3>每日签到</h3></div>
          <div class="deskSigninContent">
            <div class="signinSeal" aria-hidden="true">印</div>
            <div class="signinMeta">
              <div class="signinDays">已连续签到 <strong>3</strong> 天</div>
              <button class="btn btn-secondary btn-small signinBtn" data-action="daily-signin">签到领取</button>
            </div>
          </div>
        </section>
        
        <section class="panel deskHomeCard col-tasks">
          <div class="deskSectionHeader"><h3>每日任务</h3></div>
          <div class="taskList">
            <div class="taskRow">
              <span class="taskTypeBadge">局</span>
              <div class="taskInfo">
                <strong>完成1局对局</strong>
              </div>
              <span class="taskReward"><span class="rewardCoin">🪙</span>+10</span>
              <button class="ghost btn-tiny taskActionBtn" data-nav="play">去完成</button>
            </div>
            <div class="taskRow">
              <span class="taskTypeBadge">谱</span>
              <div class="taskInfo">
                <strong>观看1次棋谱</strong>
              </div>
              <span class="taskReward"><span class="rewardCoin">🪙</span>+5</span>
              <button class="ghost btn-tiny taskActionBtn" data-nav="learn/puzzles/ALL">去完成</button>
            </div>
            <div class="taskRow">
              <span class="taskTypeBadge">习</span>
              <div class="taskInfo">
                <strong>研究1道题目</strong>
              </div>
              <span class="taskReward"><span class="rewardCoin">🪙</span>+5</span>
              <button class="ghost btn-tiny taskActionBtn" data-nav="learn/puzzles/ALL">去完成</button>
            </div>
          </div>
        </section>
        
        <section class="panel deskHomeCard col-ranks">
          <div class="deskRankSplit">
            <div class="deskRankSubCol">
              <div class="deskSectionHeader">
                <h3>象棋排行榜</h3>
                <span class="deskRankTag">总榜</span>
              </div>
              <div class="deskRankList">
                ${leaderboardRowsHtml(xqBoard, '暂无象棋榜单数据。')}
              </div>
            </div>
            <div class="deskRankSubCol">
              <div class="deskSectionHeader">
                <h3>五子棋排行榜</h3>
                <span class="deskRankTag">总榜</span>
              </div>
              <div class="deskRankList">
                ${leaderboardRowsHtml(gmBoard, '暂无五子棋榜单数据。')}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
}

async function shareCurrentRoom(event) {
  const roomCode = String(event.currentTarget?.getAttribute('data-room-code') || state.room?.roomCode || '').trim();
  const url = window.location.href;
  if (notifyNative('shareRoom', { roomCode, url })) {
    notifyNative('haptic', { style: 'light' });
    return;
  }
  const title = roomCode ? `轻棋局 · 房间 ${roomCode}` : '轻棋局好友对弈';
  try {
    if (navigator.share) {
      await navigator.share({ title, text: roomCode ? `房间码：${roomCode}` : title, url });
      return;
    }
    await navigator.clipboard.writeText(roomCode ? `${title}\n${url}` : url);
    showToast('房间邀请已复制', 'success');
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    showToast('暂时无法分享，请手动复制房间码', 'error');
  }
}

function mobileIcon(name) {
  const paths = {
    home: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1Z"/>',
    play: '<path d="M7 4h10l3 6-3 10h-4l-1-3-1 3H7L4 10Zm1.5 6H6m10 0h2m-8-2v4m-2-2h4"/>',
    swords: '<path d="m14.5 4 5.5 5.5M9.5 4 4 9.5M12 12l7 7M12 12 5 19M8 8l8 8"/>',
    learn: '<path d="M4 5.5A3.5 3.5 0 0 1 7.5 2H11v17H7.5A3.5 3.5 0 0 0 4 22Zm16 0A3.5 3.5 0 0 0 16.5 2H13v17h3.5A3.5 3.5 0 0 1 20 22Z"/>',
    watch: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
    spark: '<path d="m13 2-8 11h6l-1 9 9-12h-6Z"/>',
    robot: '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M8 12h.01M16 12h.01M8 16h8"/>',
    friends: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20a6 6 0 0 1 12 0m0-5a5 5 0 0 1 6 5"/>',
    refresh: '<path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M6.1 8.5A7 7 0 0 1 18.4 6L20 8m-16 8 1.6 2A7 7 0 0 0 17.9 15.5"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>',
    bell: '<path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 7 9-7"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/>',
    flag: '<path d="M5 21V4m0 0h9l-1.5 3L17 10H5"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    handshake: '<path d="M8 13 4.5 9.5a2 2 0 0 1 0-3L7 4l4 4"/><path d="m16 13 3.5-3.5a2 2 0 0 0 0-3L17 4l-4 4"/><path d="M9 14c1.5 1.5 4.5 1.5 6 0"/><path d="M8 17h8"/>',
    leave: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="m15 16 4-4-4-4"/><path d="M10 12h9"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1"/>',
    chart: '<path d="M4 19h16M7 16V9m5 7V5m5 11v-6"/>',
    mortar: '<path d="M4 14h16l-2 6H6l-2-6Z"/><path d="M12 3v5m-4 0h8"/>',
    disc: '<circle cx="12" cy="12" r="8" fill="rgba(255,255,255,.2)" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
    seal: '<circle cx="12" cy="12" r="9"/><text x="12" y="16" text-anchor="middle" font-size="11" fill="currentColor" stroke="none" font-family="serif">棋</text>'
  };
  return `<svg class="mobileIcon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.chevron}</svg>`;
}

function renderMobilePageHeader({ eyebrow, title, subtitle = '', backPath = 'home', backLabel = '返回首页', rightBtn = null }) {
  const rightBtnHtml = rightBtn
    ? `<button data-nav="${escapeHtml(rightBtn.nav)}" aria-label="${escapeHtml(rightBtn.label)}">${rightBtn.icon}</button>`
    : `<button data-nav="me" aria-label="打开个人中心">${mobileIcon('me')}</button>`;
  return `
    <header class="mobileContentHeader">
      <button data-nav="${backPath}" aria-label="${backLabel}">${mobileIcon('back')}</button>
      <div><span>${eyebrow}</span><h1>${title}</h1>${subtitle ? `<p class="mobileHeaderSubtitle">${subtitle}</p>` : ''}</div>
      ${rightBtnHtml}
    </header>
  `;
}

function renderMobileContentPage(route, content) {
  const meSubTitles = {
    overview: ['我的', '个人总览', '落子之间，自有风雅'],
    records: ['我的', '对局记录', '棋局留痕，步步为营'],
    study: ['我的', '学习档案', '格物致知，积微成著'],
    achievements: ['我的', '我的成就', '弈林印记，勋章辉映'],
    inbox: ['我的', '消息通知', '系统消息与棋局动态'],
    settings: ['我的', '偏好设置', '个性棋局与音画调适'],
    help: ['我的', '帮助与反馈', '常见问题与诊断支持']
  };
  const titles = {
    learn: ['学习', '残局与教程'],
    watch: ['观战', '正在进行的对局'],
    community: ['棋友', '排行榜与动态'],
    room: ['对局', '房间等候'],
    help: ['帮助', '使用说明']
  };

  let eyebrow = '轻棋局';
  let title = '棋局中心';
  let subtitle = '';
  let backPath = route.page === 'room' ? 'play' : 'home';
  let backLabel = backPath === 'home' ? '返回首页' : '返回对局大厅';
  let rightBtn = null;

  if (route.page === 'me') {
    const meTab = route.meTab || 'overview';
    const tabMeta = meSubTitles[meTab] || meSubTitles.overview;
    eyebrow = tabMeta[0];
    title = tabMeta[1];
    subtitle = tabMeta[2];
    if (meTab !== 'overview') {
      backPath = 'me';
      backLabel = '返回个人总览';
      rightBtn = { nav: 'me/inbox', label: '消息通知', icon: mobileIcon('bell') };
    } else {
      rightBtn = { nav: 'me/settings', label: '偏好设置', icon: mobileIcon('settings') };
    }
  } else {
    const [pageEyebrow, pageTitle] = titles[route.page] || ['轻棋局', '棋局中心'];
    eyebrow = pageEyebrow;
    title = pageTitle;
  }

  return `
    <section class="mobileContentPage mobileContentPage--${route.page}">
      ${renderMobilePageHeader({ eyebrow, title, subtitle, backPath, backLabel, rightBtn })}
      <div class="mobileContentBody">${content}</div>
    </section>
  `;
}

function renderMobileModePage(route) {
  const isGomoku = route.id === 'gomoku';
  const title = isGomoku ? '五子棋模式' : '中国象棋模式';
  const content = isGomoku ? renderPlayGomoku() : renderPlayXiangqi();
  return `
    <section class="mobileModePage">
      ${renderMobilePageHeader({ eyebrow: '选择棋种', title, backPath: 'play', backLabel: '返回对局大厅' })}
      <div class="mobileContentBody">${content}</div>
    </section>
  `;
}

function renderMobileHomePage() {
  const b = state.bootstrap || { recentGames: [], activeRooms: 0, totalUsers: 0, totalGames: 0, activity: {} };
  const recent = (b.recentGames || []).slice(0, 6);
  const initial = state.me ? escapeHtml(getInitialSealChar(state.me.username, '棋')) : '客';

  return `
    <div class="mobileHome mobileHome--strict">
      <header class="mobileAppHeader mobileAppHeader--strict">
        <a class="mobileBrand" href="#/home" aria-label="轻棋局首页">
          <span class="mobileBrandSeal">棋</span>
          <span><strong>轻棋局</strong><small>落子之间，自有风雅</small></span>
        </a>
        <div class="mobileHeaderActions">
          <button class="mobileIconBtn" data-nav="me/inbox" aria-label="通知">${mobileIcon('bell')}<span class="mobileBadgeDot" aria-hidden="true"></span></button>
          <button class="mobileProfileButton" data-nav="me" aria-label="进入个人中心">${initial}</button>
        </div>
      </header>

      <section class="mobileHero mobileHero--strict" aria-labelledby="mobile-home-title">
        <div class="mobileHeroWash" aria-hidden="true"></div>
        <div class="mobileHeroCopy">
          <h1 id="mobile-home-title">落子之间，自有风雅</h1>
          <p>在棋枰中，遇见更好的自己</p>
          <button class="mobilePrimaryAction mobilePrimaryAction--cta" data-action="quick-start-ai-practice">
            <span class="mobileCtaGlyph" aria-hidden="true">${mobileIcon('disc')}</span>
            <span>人机练习</span>
            <span class="mobileCtaArrow" aria-hidden="true">›</span>
          </button>
        </div>
      </section>

      <section class="mobileDualEntry" aria-label="常用入口">
        <button class="mobileEntryCard" data-nav="play">
          <span class="mobileEntryIcon">${mobileIcon('swords')}</span>
          <span><strong>在线对局</strong><small>与各路棋友切磋</small></span>
          <span class="mobileCardArrow" aria-hidden="true">›</span>
        </button>
        <button class="mobileEntryCard" data-action="quick-start-public-match" data-game-type="XIANGQI" data-time-seconds="300">
          <span class="mobileEntryIcon">${mobileIcon('friends')}</span>
          <span><strong>快速匹配</strong><small>立即开始对局</small></span>
          <span class="mobileCardArrow" aria-hidden="true">›</span>
        </button>
      </section>

      <section class="mobileSection mobileGamePick">
        <div class="mobileSectionHead">
          <div><h2>选择棋类</h2></div>
          <button data-nav="play">查看全部 ›</button>
        </div>
        <div class="mobileGamePickGrid">
          <article class="mobileGamePickCard mobileGamePickCard--xiangqi">
            <div class="mobileGamePickArt" aria-hidden="true"></div>
            <h3>象棋</h3>
            <p>楚河汉界，纵横捭阖</p>
            <button class="mobileGamePickBtn is-cinnabar" data-nav="play/xiangqi">进入象棋 ›</button>
          </article>
          <article class="mobileGamePickCard mobileGamePickCard--gomoku">
            <div class="mobileGamePickArt" aria-hidden="true"></div>
            <h3>五子棋</h3>
            <p>黑白相间，落子无悔</p>
            <button class="mobileGamePickBtn is-pine" data-nav="play/gomoku">进入五子棋 ›</button>
          </article>
        </div>
      </section>

      <section class="mobileToolGrid" aria-label="工具入口">
        <button data-nav="learn/tutorials"><span class="mobileToolIcon">${mobileIcon('mortar')}</span><strong>新手教学</strong><small>快速入门</small></button>
        <button data-nav="learn/puzzles/ALL"><span class="mobileToolIcon">${mobileIcon('learn')}</span><strong>棋谱库</strong><small>名局赏析</small></button>
        <button data-nav="watch"><span class="mobileToolIcon">${mobileIcon('trophy')}</span><strong>赛事活动</strong><small>线上赛事</small></button>
        <button data-nav="community"><span class="mobileToolIcon">${mobileIcon('chart')}</span><strong>排行榜</strong><small>高手云集</small></button>
      </section>

      <section class="mobileSection mobileRecentSection">
        <div class="mobileSectionHead">
          <div><h2>最近对局</h2></div>
          <button data-nav="me/records">查看更多 ›</button>
        </div>
        <div class="mobileRecentList mobileRecentList--strict">
          ${recent.length ? recent.map(game => {
            const isGomoku = game.gameType === 'GOMOKU';
            const result = formatGameResultText(game) || '已完赛';
            const isWin = /胜|赢/.test(result) && !/认输|超时|负|败/.test(result);
            const isLoss = /负|败|认输|超时/.test(result);
            const resultClass = isWin ? 'is-win' : (isLoss ? 'is-loss' : '');
            const opponent = escapeHtml(game.firstUsername || game.secondUsername || '棋友');
            const when = formatMobileRecentTime(game.finishedAt || game.updatedAt || game.createdAt || game.endedAt);
            return `
            <button data-nav="analysis/${escapeHtml(game.gameId || '')}">
              <span class="mobileRecentAvatar">${(game.firstUsername || '棋').slice(0, 1)}</span>
              <span class="mobileRecentMain">
                <strong>${opponent}</strong>
                <span class="mobileRecentTag ${isGomoku ? 'is-gomoku' : 'is-xiangqi'}">${isGomoku ? '五子棋' : '象棋'}</span>
              </span>
              <span class="mobileRecentResult ${resultClass}">${escapeHtml(result)}</span>
              <span class="mobileRecentTime">${escapeHtml(when)}</span>
              ${mobileIcon('chevron')}
            </button>`;
          }).join('') : '<div class="mobileEmptyState"><strong>还没有棋局记录</strong><span>从人机练习或快速匹配落下第一子。</span></div>'}
        </div>
      </section>
      ${renderMobileQuickStartSheet()}
    </div>
  `;
}

function renderMobileQuickStartSheet() {
  if (!state.mobileQuickStartOpen) return '';
  const gameType = state.mobileQuickStartGameType === 'GOMOKU' ? 'GOMOKU' : 'XIANGQI';
  return `
    <div class="mobileSheetOverlay" data-action="close-mobile-quick-start">
      <section class="mobileQuickStartSheet" role="dialog" aria-modal="true" aria-labelledby="quick-start-title" data-mobile-sheet>
        <span class="mobileSheetHandle" aria-hidden="true"></span>
        <div class="mobileSheetHeading"><span>快速开始</span><h2 id="quick-start-title">这一局，怎么下？</h2></div>
        <div class="mobileGameToggle" role="group" aria-label="选择棋种">
          <button class="${gameType === 'XIANGQI' ? 'is-active' : ''}" data-action="select-mobile-game" data-game-type="XIANGQI">中国象棋</button>
          <button class="${gameType === 'GOMOKU' ? 'is-active' : ''}" data-action="select-mobile-game" data-game-type="GOMOKU">五子棋</button>
        </div>
        <div class="mobileStartModes">
          <button data-action="quick-start-public-match" data-game-type="${gameType}" data-time-seconds="300">${mobileIcon('spark')}<span><strong>真人快速匹配</strong><small>5 分钟场，匹配在线棋友</small></span>${mobileIcon('chevron')}</button>
          <button data-action="${gameType === 'GOMOKU' ? 'quick-start-gomoku-practice' : 'quick-start-ai-practice'}">${mobileIcon('robot')}<span><strong>人机练习</strong><small>立即开局，磨练棋力</small></span>${mobileIcon('chevron')}</button>
          <button data-action="${gameType === 'GOMOKU' ? 'create-room-gomoku' : 'create-room-xiangqi'}">${mobileIcon('friends')}<span><strong>好友约棋</strong><small>创建房间并分享房间码</small></span>${mobileIcon('chevron')}</button>
        </div>
        <button class="mobileSheetCancel" data-action="close-mobile-quick-start">暂不开始</button>
      </section>
    </div>
  `;
}

function renderMobileLobby() {
  const rooms = ((state.lobby && state.lobby.rooms) || []).slice(0, 8);
  return `
    <div class="mobileLobby mobileLobby--strict">
      ${renderMobilePageHeader({ eyebrow: '对局', title: '开始一盘棋' })}
      <section class="mobileLobbyLead">
        <span class="mobileEyebrow">常用入口</span>
        <h2>三步之内，直接开局</h2>
        <div class="mobileLobbyPrimaryActions">
          <button class="mobilePrimaryAction" data-action="quick-start-public-match" data-game-type="XIANGQI" data-time-seconds="300">
            <span class="mobilePrimaryIcon">${mobileIcon('spark')}</span>
            <span class="mobileActionTexts"><strong>快速匹配</strong><small>默认中国象棋 · 5 分钟</small></span>
            <span class="mobileActionArrow">${mobileIcon('chevron')}</span>
          </button>
          <button class="mobileLobbyCta mobileLobbyCta--bamboo" data-action="quick-start-ai-practice">
            <span class="mobileCtaIcon">${mobileIcon('robot')}</span>
            <span class="mobileActionTexts"><strong>人机练习</strong><small>立即开始中等象棋练习</small></span>
            <span class="mobileActionArrow">${mobileIcon('chevron')}</span>
          </button>
          <div class="mobileRoomComposer">
            <button class="mobileCreateRoomBtn" data-action="create-room-xiangqi">
              <span class="mobileComposerIcon">${mobileIcon('friends')}</span>
              <span class="mobileActionTexts"><strong>创建好友房</strong><small>生成房间码邀请棋友</small></span>
              <span class="mobilePieceDeco">帥</span>
            </button>
            <label>
              <span>已有房间码</span>
              <span class="mobileJoinRow"><input id="joinCode" type="text" placeholder="输入房间码" autocomplete="off"><button data-action="join-by-code">加入</button></span>
            </label>
          </div>
        </div>
      </section>
      <details class="mobileRoomDisclosure mobileRoomDisclosure--ink">
        <summary>
          <span class="mobileDisclosureLeft">
            <span class="mobileDisclosureIcon">${mobileIcon('friends')}</span>
            <span class="mobileActionTexts"><small>公开候场</small><strong>${rooms.length ? `${rooms.length} 间房可查看` : '暂时没有候场'}</strong></span>
          </span>
          <span class="mobileDisclosureDeco" aria-hidden="true"></span>
          <span class="mobileActionArrow">${mobileIcon('chevron')}</span>
        </summary>
        <section class="mobileSection">
          <div class="mobileSectionHead"><div><span>公开房间</span><h2>正在等候</h2></div><button data-action="refresh-lobby" aria-label="刷新大厅">${mobileIcon('refresh')}<span>刷新</span></button></div>
          <div class="mobileRoomList">
            ${rooms.length ? rooms.map(room => `
              <button data-nav="room/${escapeHtml(room.roomId || '')}">
                <span class="mobileGameSeal ${room.gameType === 'GOMOKU' ? 'is-green' : ''}">${room.gameType === 'GOMOKU' ? '五' : '象'}</span>
                <span><strong>${escapeHtml(room.hostUsername || '棋友')} 的${room.gameType === 'GOMOKU' ? '五子棋' : '象棋'}房</strong><small>${escapeHtml(room.roomCode || '')} · ${room.guestUsername ? '对局中' : '等待加入'}</small></span>
                ${mobileIcon('chevron')}
              </button>
            `).join('') : '<div class="mobileEmptyState"><strong>暂时没有公开房间</strong><span>创建一间棋室，邀请好友先来一局。</span></div>'}
          </div>
        </section>
      </details>
    </div>
  `;
}

function renderPlayLobbyDesk() {
  const b = state.bootstrap || { recentGames: [], activeRooms: 0, totalUsers: 0, totalGames: 0 };
  const recentGames = ((state.bootstrap && state.bootstrap.recentGames) || []).slice(0, 5);
  if (!state.communityLeaderboard) {
    loadCommunityLeaderboard();
  }
  const leaderboard = state.communityLeaderboard || { winBoard: [], byGameType: {} };
  const xqBoard = leaderboardBucket(leaderboard, 'XIANGQI');
  const xqStats = (b.gameStats && b.gameStats.XIANGQI) || {};
  const gmStats = (b.gameStats && b.gameStats.GOMOKU) || {};
  const xqActiveRooms = Number(xqStats.activeRooms || 0);
  const gmActiveRooms = Number(gmStats.activeRooms || 0);
  const activeXqLabel = xqActiveRooms > 0 ? `${xqActiveRooms} 间活跃房间` : `累计 ${Number(xqStats.totalGames || 0)} 局`;
  const activeGmLabel = gmActiveRooms > 0 ? `${gmActiveRooms} 间活跃房间` : `累计 ${Number(gmStats.totalGames || 0)} 局`;
  return `
    <div class="deskLobby">
      <aside class="panel deskSidebar">
        <div class="sidebarUser">
          <img class="avatar" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%238c2e21'/%3E%3Ctext x='20' y='25' text-anchor='middle' font-size='18' fill='white'%3E${escapeHtml((state.me && state.me.username || '棋').slice(0,1))}%3C/text%3E%3C/svg%3E" />
          <div class="userMeta">
            <strong>${escapeHtml(state.me && state.me.username || '未登录')}</strong>
            <span class="vipBadge">${state.me ? '棋友' : '游客'}</span>
          </div>
        </div>
        <button class="deskSidebarItem" data-nav="home"><span class="sidebarIcon">🏠</span>首页</button>
        <button class="deskSidebarItem is-active" data-action="quick-start-public-match" data-game-type="XIANGQI"><span class="sidebarIcon">⚡</span>快速匹配</button>
        <button class="deskSidebarItem" data-action="quick-start-ai-practice"><span class="sidebarIcon">🤖</span>人机对战</button>
        <button class="deskSidebarItem" data-action="create-room-xiangqi"><span class="sidebarIcon">👥</span>好友对弈</button>
        <button class="deskSidebarItem" data-action="create-room-xiangqi"><span class="sidebarIcon">➕</span>创建房间</button>
        <button class="deskSidebarItem" data-nav="watch"><span class="sidebarIcon">👁️</span>观战大厅</button>
        <button class="deskSidebarItem" data-nav="learn/puzzles/ALL"><span class="sidebarIcon">📖</span>棋谱题库</button>
        <button class="deskSidebarItem" data-nav="me/settings"><span class="sidebarIcon">⚙️</span>设置</button>
      </aside>
      <section class="deskLobbyMain">
        <div class="panel deskLobbySearch">
          <label class="searchFieldLabel" for="lobbySearchInput">搜索大厅</label>
          <div class="searchBar searchBar--lobby">
            <span class="searchIcon" aria-hidden="true">🔍</span>
            <input type="search" id="lobbySearchInput" name="lobbySearch" placeholder="搜索对手、房间、棋谱、赛事..." value="${escapeHtml(state.lobbySearch.query)}" autocomplete="off" />
          </div>
          <div class="deskLobbyTabs">
            <button class="pill is-active">全部</button>
            <button class="pill" data-nav="play/xiangqi">象棋</button>
            <button class="pill" data-nav="play/gomoku">五子棋</button>
            <button class="pill" data-nav="learn/practice">人机</button>
            <button class="pill" data-nav="watch">观战</button>
          </div>
        </div>
        <div class="deskLobbyCards">
          <div class="panel deskModePanel deskModePanel--red" data-nav="play/xiangqi">
            <div class="deskModePanelCopy">
              <div class="meta">在线象棋</div>
              <h3>在线象棋</h3>
              <p>楚河汉界，智策对决</p>
              <div class="deskModePanelMeta">
                <span class="onlineCountTag"><span class="onlineDot">●</span> ${escapeHtml(activeXqLabel)}</span>
              </div>
              <button class="btn btn-red" data-nav="play/xiangqi">进入大厅</button>
            </div>
            <div class="deskModePanelBg bg-detail_xiangqi"></div>
          </div>
          <div class="panel deskModePanel deskModePanel--green" data-nav="play/gomoku">
            <div class="deskModePanelCopy">
              <div class="meta">五子棋</div>
              <h3>五子棋</h3>
              <p>黑白相间，落子无悔</p>
              <div class="deskModePanelMeta">
                <span class="onlineCountTag"><span class="onlineDot">●</span> ${escapeHtml(activeGmLabel)}</span>
              </div>
              <button class="btn btn-charcoal" data-nav="play/gomoku">进入大厅</button>
            </div>
            <div class="deskModePanelBg bg-detail_gomoku"></div>
          </div>
        </div>
        <section class="panel deskLobbyRecent">
          <div class="deskSectionHeader"><h3>${state.lobbySearch.query ? '搜索结果' : '最近对局'}</h3></div>
          <div class="recentList">
            ${state.lobbySearch.query ? (
              state.lobbySearch.loading ? '<div class="banner">正在搜索中...</div>' : (
                state.lobbySearch.error ? `<div class="banner error">${escapeHtml(state.lobbySearch.error)}</div>` : (
                  (state.lobbySearch.rooms.length || state.lobbySearch.players.length) ? (
                    [
                      ...state.lobbySearch.rooms.map(room => `
                        <div class="recentRow" data-nav="room/${room.roomId}">
                          <span class="gameBadge ${room.gameType === 'XIANGQI' ? 'red' : 'green'}">${room.gameType === 'XIANGQI' ? '帅' : '五'}</span>
                          <div class="gameDetails">
                            <strong>${room.gameType === 'XIANGQI' ? '中国象棋' : '五子棋'} (${room.roomCode})</strong>
                            <span class="muted">${escapeHtml(room.hostUsername)}${room.guestUsername ? ` vs ${room.guestUsername}` : ' · 等待加入'}</span>
                          </div>
                          <span class="gameTime">${escapeHtml(room.status)}</span>
                        </div>
                      `),
                      ...state.lobbySearch.players.map(player => `
                        <div class="recentRow">
                          <span class="gameBadge red">人</span>
                          <div class="gameDetails">
                            <strong>${escapeHtml(player.username)} (玩家)</strong>
                            <span class="muted">当前在线</span>
                          </div>
                          <span class="gameTime">在线</span>
                        </div>
                      `)
                    ].join('')
                  ) : '<div class="banner">未找到匹配的公开房间或玩家。</div>'
                )
              )
            ) : (
              recentGames.map(game => {
                const resultText = formatGameResultText(game) || '已完赛';
                const isWin = resultText.includes('胜') || resultText.includes('赢');
                const isLoss = resultText.includes('负') || resultText.includes('败');
                const tagClass = isWin ? 'is-win' : (isLoss ? 'is-loss' : 'is-draw');
                return `
                  <div class="recentRow" data-nav="analysis/${game.gameId}">
                    <span class="gameBadge ${game.gameType === 'XIANGQI' ? 'red' : 'green'}">${game.gameType === 'XIANGQI' ? '帅' : '五'}</span>
                    <div class="gameDetails">
                      <strong>${game.gameType === 'XIANGQI' ? '中国象棋' : '五子棋'} · ${escapeHtml(game.firstUsername || '-')} vs ${escapeHtml(game.secondUsername || '-')}</strong>
                      <span class="muted">积分场 · 已归档</span>
                    </div>
                    <span class="recentResultTag ${tagClass}">${escapeHtml(resultText)}</span>
                    ${resultText === '已完赛' ? '' : '<span class="gameTime">已完赛</span>'}
                    <button class="ghost btn-tiny recentActionBtn" data-nav="analysis/${game.gameId}">回顾</button>
                  </div>
                `;
              }).join('') || '<div class="banner">暂无近期对局。</div>'
            )}
          </div>
        </section>
      </section>
      <aside class="panel deskLobbyAside">
        <div class="deskSectionHeader"><h3>创建房间 & 邀请好友</h3></div>
        <div class="lobbyActionGrid">
          <button class="actionBtn actionBtn--create" data-action="create-room-xiangqi">
            <span class="actionIcon">➕</span>
            <div class="actionText">
              <strong>创建房间</strong>
              <span>自定义规则 邀请好友</span>
            </div>
          </button>
          <div class="joinCodeBlock">
            <label class="searchFieldLabel" for="joinCode">房间码</label>
            <div class="searchBar searchBar--join">
              <span class="searchIcon" aria-hidden="true">#</span>
              <input id="joinCode" type="text" name="joinCode" placeholder="输入房间码，例如 AB12CD" autocomplete="off" spellcheck="false" />
            </div>
            <button class="actionBtn actionBtn--join" data-action="join-by-code" style="width:100%;margin-top:10px">
              <span class="actionIcon">🏠</span>
              <div class="actionText">
                <strong>加入房间</strong>
                <span>输入房间码 快速加入</span>
              </div>
            </button>
          </div>
        </div>
        <div class="deskSectionHeader">
          <h3>推荐高手（象棋）</h3>
          <div class="deskRankTabs">
            <span class="pill is-active">象棋</span>
            <span class="pill" data-nav="community">五子棋</span>
          </div>
        </div>
        <div class="deskRankList">
          ${leaderboardRowsHtml(xqBoard, '暂无榜单数据。')}
        </div>
        <button class="ghost btn-block" data-nav="community">查看全部高手 &gt;</button>
        ${state.status ? `<div class="status" style="margin-top:10px">${escapeHtml(state.status)}</div>` : ''}
      </aside>
    </div>
  `;
}

function renderProfileHelp() {
  return `
    <section class="panel profileHelp">
      <span class="meta">弈事指南</span>
      <h2 class="sectionTitle">帮助与反馈</h2>
      <p class="profileHelpLead">按你现在要做的事找到入口；遇到异常时，可复制一份不含账号、Cookie 的环境摘要。</p>
      <div class="profileHelpGrid">
        <article><span>对</span><div><h3>创建或加入房间</h3><p>公开匹配、好友房间与房间码入口都在对局大厅。</p></div><button class="ghost" data-nav="play">去对局</button></article>
        <article><span>谱</span><div><h3>棋谱与残局</h3><p>按棋种、主题搜索，展开时才加载完整参考着法。</p></div><button class="ghost" data-nav="learn/puzzles/ALL">去棋谱</button></article>
        <article><span>习</span><div><h3>AI 练习</h3><p>选择难度和先后手，或从残局题目直接开始研究。</p></div><button class="ghost" data-nav="learn/practice">去练习</button></article>
        <article><span>复</span><div><h3>对局复盘</h3><p>在对局记录中打开任意已结束棋局，逐步回看局面。</p></div><button class="ghost" data-nav="me/records">看记录</button></article>
      </div>
      <div class="profileFaq">
        <details><summary>为什么看不到对手刚落的棋？</summary><p>确认网络连接正常并保持对局页打开；新着会实时同步并在棋盘上标出。</p></details>
        <details><summary>为什么暂时无法落子？</summary><p>只有轮到你、棋局进行中且所选棋子属于你时才能落子。</p></details>
        <details><summary>搜索框输入中文异常怎么办？</summary><p>请先完成输入法候选上屏；页面会在组词结束后执行一次搜索。</p></details>
      </div>
      <div class="profileDiagnostic">
        <div><strong>仍需协助？</strong><p>复制诊断摘要后随问题描述一并发送，不会包含账号和登录凭据。</p></div>
        <button class="btn" data-action="copy-diagnostics">复制诊断信息</button>
      </div>
    </section>
  `;
}

async function copyDiagnostics() {
  const route = currentRoute();
  const summary = [
    '轻棋局网页诊断',
    `route=${route.page}/${route.id || ''}`,
    `viewport=${window.innerWidth}x${window.innerHeight}`,
    `language=${navigator.language || ''}`,
    `online=${navigator.onLine}`,
    `time=${new Date().toISOString()}`
  ].join('\n');
  try {
    await navigator.clipboard.writeText(summary);
    showToast('诊断信息已复制（不含账号和 Cookie）', 'success');
  } catch (_) {
    window.prompt('请复制以下诊断信息', summary);
  }
}

function renderPlayXiangqi() {
  return `
    <div class="modeSelectPage xiangqiTheme">
      <div class="modeTopIllust bg-detail_xiangqi">
        <div class="modeHeaderNav">
          <div class="btn-back-custom" data-nav="home">ㄑ</div>
          <div class="btn-star-custom">☆</div>
        </div>
        <div class="stampTitleWrap">
          <h1 class="stampTitle">楚河 汉界</h1>
          <span class="stampTextDecor">象棋模式</span>
        </div>
      </div>
      
      <div class="modeDetailCard">
        <h2>在线象棋</h2>
        <p class="subtitle">真人匹配，好友对弈，残局练习，享受从容对弈之趣。</p>
        
        <div class="quickActions">
          <button class="actionBox" data-action="quick-start-public-match" data-game-type="XIANGQI">
            ⚡
            <span>实时匹配</span>
          </button>
          <button class="actionBox" data-action="create-room-xiangqi">
            👥
            <span>好友约战</span>
          </button>
          <button class="actionBox" data-action="quick-start-ai-practice">
            🤖
            <span>人机练习</span>
          </button>
          <button class="actionBox" data-nav="learn/puzzles/ALL">
            📖
            <span>残局练习</span>
          </button>
        </div>
      </div>
      
      <div class="modeContentSplit">
        <div class="benefitList">
          <h4>你将获得</h4>
          <ul>
            <li><span>🛡️</span> 公开匹配与私密房，覆盖不同场景</li>
            <li><span>⚖️</span> 同棋种公开候场匹配，先到先得</li>
            <li><span>🧩</span> 残局题库与 AI 练习，提升棋力</li>
            <li><span>📈</span> 战绩与排行榜记录成长（非段位系统）</li>
          </ul>
        </div>
        <div class="modeOptions">
          <h4>选择模式</h4>
          <button class="optionCard active" data-action="quick-start-public-match" data-game-type="XIANGQI" data-time-seconds="600">
            <h5>标准匹配</h5>
            <span>10 分钟场，从容对弈</span>
          </button>
          <button class="optionCard" data-action="quick-start-public-match" data-game-type="XIANGQI" data-time-seconds="300">
            <h5>快棋匹配</h5>
            <span>5 分钟场，节奏明快</span>
          </button>
          <button class="optionCard" data-action="create-room-xiangqi">
            <h5>友谊对局</h5>
            <span>邀请好友，切磋对决</span>
          </button>
        </div>
      </div>
      
      <div class="modeBottomActions">
        <button class="btn-block btn-red" data-action="quick-start-public-match" data-game-type="XIANGQI">立即匹配</button>
      </div>
    </div>
  `;
}

function renderPlayGomoku() {
  return `
    <div class="modeSelectPage gomokuTheme">
      <div class="modeTopIllust bg-detail_gomoku">
        <div class="modeHeaderNav">
          <div class="btn-back-custom" data-nav="home">ㄑ</div>
          <div class="btn-star-custom">☆</div>
        </div>
        <div class="stampTitleWrap">
          <h1 class="stampTitle" style="color:var(--brand-green);">黑白 乾坤</h1>
          <span class="stampTextDecor" style="background:var(--brand-green);">五子棋模式</span>
        </div>
      </div>
      
      <div class="modeDetailCard">
        <h2>五子棋</h2>
        <p class="subtitle">轻松上手，节奏明快，随时开启一局黑白之间的思考较量。</p>
        
        <div class="statsGrid">
          <div class="statBox">
            <strong>5 分</strong>
            <span>默认匹配时长</span>
          </div>
          <div class="statBox">
            <strong>多级</strong>
            <span>AI 难度</span>
          </div>
          <div class="statBox">
            <strong>联机</strong>
            <span>房间对战</span>
          </div>
          <div class="statBox">
            <strong>复盘</strong>
            <span>局后分析</span>
          </div>
        </div>
      </div>
      
      <div>
        <h4>核心功能</h4>
        <div class="featuresGrid">
          <button class="featureCard" data-action="quick-start-public-match" data-game-type="GOMOKU">
            <div class="cardIcon green">⚡</div>
            <div class="cardInfo">
              <h5>快速匹配</h5>
              <p>真人公开候场匹配</p>
            </div>
          </button>
          <button class="featureCard" data-action="quick-start-gomoku-practice">
            <div class="cardIcon green">🤖</div>
            <div class="cardInfo">
              <h5>人机对战</h5>
              <p>挑战智能 AI 练习</p>
            </div>
          </button>
          <button class="featureCard" data-action="create-room-gomoku">
            <div class="cardIcon green">👥</div>
            <div class="cardInfo">
              <h5>双人联机</h5>
              <p>好友随时对局</p>
            </div>
          </button>
          <button class="featureCard" data-nav="me/records">
            <div class="cardIcon green">📜</div>
            <div class="cardInfo">
              <h5>复盘记录</h5>
              <p>对局复盘回顾</p>
            </div>
          </button>
        </div>
      </div>
      
      <div class="modeBottomActions">
        <button class="btn-block btn-green" data-action="quick-start-public-match" data-game-type="GOMOKU">立即匹配</button>
      </div>
    </div>
  `;
}

function renderBottomNav(activePage) {
  if (isBoardRoutePage(activePage) || activePage === 'welcome') {
    return '';
  }
  return renderMobileBottomNav(activePage);
}

function renderMobileBottomNav(activePage) {
  const matchActive = activePage === 'play' || activePage === 'game' || activePage === 'practice' || activePage === 'room';
  const homeActive = activePage === 'home';
  return `
    <nav class="mobileBottomNav mobileBottomNav--strict" aria-label="主要导航">
      <a href="#/home" data-mobile-nav="home" class="${homeActive ? 'is-active' : ''}">${mobileIcon('home')}<span>首页</span></a>
      <a href="#/play" data-mobile-nav="play" class="${matchActive ? 'is-active' : ''}">${mobileIcon('swords')}<span>对局</span></a>
      <a href="#/learn/puzzles/ALL" data-mobile-nav="learn" class="${activePage === 'learn' || activePage === 'analysis' ? 'is-active' : ''}">${mobileIcon('learn')}<span>棋谱</span></a>
      <a href="#/watch" data-mobile-nav="watch" class="${activePage === 'watch' ? 'is-active' : ''}">${mobileIcon('watch')}<span>观战</span></a>
      <a href="#/me" data-mobile-nav="me" class="${activePage === 'me' ? 'is-active' : ''}">${mobileIcon('me')}<span>我的</span></a>
    </nav>
  `;
}

function renderMobileMatchChrome(game, opts = {}) {
  const isGomoku = game && game.gameType === 'GOMOKU';
  const backNav = opts.backNav || (opts.mode === 'practice' ? 'home' : 'play');
  const titleLine = isGomoku
    ? `<div class="mobileMatchTitleRow">
         <div class="mobileMatchTitleLeft">
           <h2>五子棋对局</h2>
           <span class="mobileOnlineDot" aria-hidden="true"></span>
           <span class="mobileOnlineLabel">${opts.mode === 'practice' ? '人机练习' : '在线对战'}</span>
         </div>
         <div class="mobileMatchTitleTools">
           <button class="mobileIconBtn" data-nav="me/settings" aria-label="设置">${mobileIcon('settings')}</button>
         </div>
       </div>`
    : `<p class="mobileMatchSlogan"><span></span>落子之间，自有风雅<span></span></p>`;

  return `
    <div class="mobileMatchChrome ${isGomoku ? 'is-gomoku' : 'is-xiangqi'}" data-mobile-match-chrome>
      <header class="mobileMatchHeader">
        <button class="mobileIconBtn mobileMatchBack" data-nav="${backNav}" aria-label="返回">${mobileIcon('back')}</button>
        <a class="mobileBrand mobileBrand--compact" href="#/home" aria-label="轻棋局首页">
          <span class="mobileBrandSeal">棋</span>
          <span><strong>轻棋局</strong>${isGomoku ? '<small>落子之间，自有风雅</small>' : ''}</span>
        </a>
        <div class="mobileHeaderActions">
          <button class="mobileIconBtn" data-nav="me/inbox" aria-label="通知">${mobileIcon('bell')}</button>
          <button class="mobileProfileButton" data-nav="me" aria-label="个人中心">${state.me ? escapeHtml(getInitialSealChar(state.me.username, '棋')) : '客'}</button>
        </div>
      </header>
      ${titleLine}
    </div>
  `;
}




