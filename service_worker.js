// ===== Keys / defaults =====
const KEY_TAB_LIMIT = "numTabs"; // 0/undefined => unlimited

// Whitelist
const KEY_WL_INIT = "wlInit";   // one-time flag
const KEY_WL_MODE = "wlMode";   // boolean
const KEY_WL_LIST = "wlList";   // array of domains

// Blacklist
const KEY_BL_MODE = "blMode";   // boolean
const KEY_BL_LIST = "blList";   // array of domains

const DEFAULT_SITES = [
  "chatgpt.com"
];


const state = {
  limit: null,     // null = unlimited
  wlMode: false,
  wlList: [],
  blMode: false,
  blList: [],
};

let initPromise = null;

function normalizeLimit(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.max(1, Math.floor(n));
}

async function initStateOnce() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const data = await chrome.storage.local.get([
      KEY_TAB_LIMIT,
      KEY_WL_MODE, KEY_WL_LIST,
      KEY_BL_MODE, KEY_BL_LIST,
    ]);

    state.limit = normalizeLimit(data[KEY_TAB_LIMIT]);
    state.wlMode = Boolean(data[KEY_WL_MODE]);
    state.wlList = Array.isArray(data[KEY_WL_LIST]) ? data[KEY_WL_LIST] : [];
    state.blMode = Boolean(data[KEY_BL_MODE]);
    state.blList = Array.isArray(data[KEY_BL_LIST]) ? data[KEY_BL_LIST] : [];
  })();
  return initPromise;
}


const windowRegularCount = new Map(); // windowId -> number of non-pinned tabs
const tabMeta = new Map();            // tabId -> { windowId, pinned, url }
const lastCheckedUrl = new Map();     // tabId -> last URL enforced against

function bumpWindowCount(windowId, delta) {
  if (!windowRegularCount.has(windowId)) return;
  const next = Math.max(0, (windowRegularCount.get(windowId) || 0) + delta);
  windowRegularCount.set(windowId, next);
}

async function computeWindowCount(windowId) {
  const tabs = await chrome.tabs.query({ windowId });
  let regular = 0;
  for (const t of tabs) {
    if (typeof t.id === "number") {
      tabMeta.set(t.id, {
        windowId: t.windowId,
        pinned: Boolean(t.pinned),
        url: (t.pendingUrl || t.url || ""),
      });
    }
    if (!t.pinned) regular++;
  }
  windowRegularCount.set(windowId, regular);
  return regular;
}

async function ensureWindowCount(windowId) {
  if (windowRegularCount.has(windowId)) return windowRegularCount.get(windowId);
  return computeWindowCount(windowId);
}


const closeQueue = new Set();
let closeScheduled = false;

function queueClose(tabId) {
  if (typeof tabId !== "number") return;
  closeQueue.add(tabId);
  if (closeScheduled) return;
  closeScheduled = true;

  // removes a ton of overhead when tabs are spammed open
  Promise.resolve().then(flushCloseQueue);
}

async function flushCloseQueue() {
  closeScheduled = false;
  if (!closeQueue.size) return;
  const ids = Array.from(closeQueue);
  closeQueue.clear();
  try {
    await chrome.tabs.remove(ids);
  } catch {
    // ignore (tabs may already be gone)
  }
}


async function enforceSingleNormalWindow() {
  const windows = await chrome.windows.getAll();
  const normals = windows.filter(w => !w.incognito && w.type === "normal");
  if (normals.length <= 1) return;

  normals.sort((a, b) => (a.id || 0) - (b.id || 0));
  const [keep, ...rest] = normals;
  void keep; // keep the first

  for (const w of rest) {
    if (!w.id) continue;
    try {
      await chrome.windows.remove(w.id);
    } catch {
      // ignore
    }
  }
}

chrome.windows.onCreated.addListener((window) => {
  // Nuke incognito immediately
  if (window.incognito) {
    chrome.windows.remove(window.id).catch(() => {});
    return;
  }
  // For normal windows, allow only one
  enforceSingleNormalWindow().catch(() => {});
});

chrome.windows.onRemoved.addListener((windowId) => {
  windowRegularCount.delete(windowId);
});

chrome.runtime.onStartup.addListener(() => {
  enforceSingleNormalWindow().catch(() => {});
});

// ===== URL helpers =====
function allow(url) {
  return !url ||
    url.startsWith("chrome://") ||
    url.startsWith("edge://") ||
    url.startsWith("chrome-extension://") ||
    url === "about:blank";
}

function getHost(u) {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function domainMatch(host, list) {
  if (!Array.isArray(list)) return false;
  for (let d of list) {
    d = String(d || "").toLowerCase().trim().replace(/^\.+/, "");
    if (!d) continue;
    if (host === d || host.endsWith("." + d)) return true;
  }
  return false;
}

async function redirectToNewTabOrBlank(tabId) {
  // Prefer your school login page; fallback to about:blank
  try {
    await chrome.tabs.update(tabId, { url: "https://courses.crania-schools.com/login/index.php" });
    return;
  } catch {
    // fall through
  }
  try {
    await chrome.tabs.update(tabId, { url: "about:blank" });
  } catch {
    // ignore
  }
}

async function enforceAccessRules(tabId, url, windowId, regularCount) {
  if (allow(url)) return;

  const host = getHost(url);
  if (!host) return;

  // BL wins (if a host is blacklisted, close regardless of whitelist)
  if (state.blMode && domainMatch(host, state.blList)) {
    if (regularCount <= 1) {
      await redirectToNewTabOrBlank(tabId);
    } else {
      queueClose(tabId);
    }
    return;
  }

  if (state.wlMode && !domainMatch(host, state.wlList)) {
    if (regularCount <= 1) {
      await redirectToNewTabOrBlank(tabId);
    } else {
      queueClose(tabId);
    }
  }
}

// ===== Install defaults =====
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  // Default tab limit
  if (reason === "install") {
    const data = await chrome.storage.local.get(KEY_TAB_LIMIT);
    if (data[KEY_TAB_LIMIT] === undefined) {
      await chrome.storage.local.set({ [KEY_TAB_LIMIT]: 1 });
    }
  }

  // One-time whitelist defaults (don’t toggle user choice)
  const wlInit = await chrome.storage.local.get([KEY_WL_INIT, KEY_WL_LIST, KEY_WL_MODE]);
  if (!wlInit[KEY_WL_INIT]) {
    const existingList = Array.isArray(wlInit[KEY_WL_LIST]) ? wlInit[KEY_WL_LIST] : [];
    const listToSave = existingList.length ? existingList : DEFAULT_SITES;
    const modeToSave = wlInit[KEY_WL_MODE] === undefined ? true : Boolean(wlInit[KEY_WL_MODE]);
    await chrome.storage.local.set({
      [KEY_WL_LIST]: listToSave,
      [KEY_WL_MODE]: modeToSave,
      [KEY_WL_INIT]: true,
    });
  }

  // Refresh cache after install/update
  initPromise = null;
  await initStateOnce();
});

// Keep cache hot when settings change
let sweepScheduled = false;
function scheduleSweepAllTabs() {
  if (sweepScheduled) return;
  sweepScheduled = true;
  setTimeout(async () => {
    sweepScheduled = false;
    try {
      await initStateOnce();
      const tabs = await chrome.tabs.query({});
      // Precompute window counts for windows we touch (once each)
      const windowIds = new Set(tabs.map(t => t.windowId));
      for (const wid of windowIds) {
        await ensureWindowCount(wid);
      }
      for (const t of tabs) {
        if (typeof t.id !== "number") continue;
        const regularCount = windowRegularCount.get(t.windowId) ?? 0;
        await enforceAccessRules(t.id, (t.url || t.pendingUrl || ""), t.windowId, regularCount);
      }
    } catch {
      // ignore
    }
  }, 0);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;

  if (changes[KEY_TAB_LIMIT]) {
    state.limit = normalizeLimit(changes[KEY_TAB_LIMIT].newValue);
  }
  if (changes[KEY_WL_MODE]) state.wlMode = Boolean(changes[KEY_WL_MODE].newValue);
  if (changes[KEY_WL_LIST]) state.wlList = Array.isArray(changes[KEY_WL_LIST].newValue) ? changes[KEY_WL_LIST].newValue : [];
  if (changes[KEY_BL_MODE]) state.blMode = Boolean(changes[KEY_BL_MODE].newValue);
  if (changes[KEY_BL_LIST]) state.blList = Array.isArray(changes[KEY_BL_LIST].newValue) ? changes[KEY_BL_LIST].newValue : [];

  // If allow/block lists or modes changed, sweep once.
  if (changes[KEY_WL_MODE] || changes[KEY_WL_LIST] || changes[KEY_BL_MODE] || changes[KEY_BL_LIST]) {
    scheduleSweepAllTabs();
  }
});

// ===== Fast tab-limit enforcement =====
chrome.tabs.onCreated.addListener((tab) => {
  void (async () => {
    await initStateOnce();

    if (!tab || typeof tab.id !== "number") return;
    const tabId = tab.id;
    const windowId = tab.windowId;

    // Ensure we have a count for this window (only once per window)
    const hadCount = windowRegularCount.has(windowId);
    let regularCount;
    if (!hadCount) {
      // One-time query to prime the counter for this window.
      regularCount = await computeWindowCount(windowId);
    } else {
      // Incremental update
      tabMeta.set(tabId, { windowId, pinned: Boolean(tab.pinned), url: (tab.pendingUrl || tab.url || "") });
      if (!tab.pinned) bumpWindowCount(windowId, +1);
      regularCount = windowRegularCount.get(windowId) || 0;
    }

    // If over the tab limit, close ASAP (batch removes for speed)
    let willClose = false;
    if (state.limit && !tab.pinned) {
      if (regularCount > 1 && regularCount > state.limit) {
        queueClose(tabId);
        willClose = true;
      }
    }

    // Only do the newtab->about:blank conversion if we’re keeping the tab.
    if (!willClose) {
      const raw = String(tab.pendingUrl || tab.url || "").toLowerCase();
      const hasOpener = typeof tab.openerTabId === "number";
      if (!hasOpener && (raw === "chrome://newtab/" || raw === "chrome://newtab" || raw === "")) {
        chrome.tabs.update(tabId, { url: "about:blank" }).catch(() => {});
      }
    }

    // Whitelist/blacklist check (skip if we’re closing anyway)
    if (!willClose) {
      const url = (tab.pendingUrl || tab.url || "");
      if (url && lastCheckedUrl.get(tabId) !== url) {
        lastCheckedUrl.set(tabId, url);
        await enforceAccessRules(tabId, url, windowId, regularCount);
      }
    }
  })();
});

// Update metadata + enforce access rules when a URL actually changes
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  // Track pin/unpin so our per-window counters stay correct
  if (typeof changeInfo.pinned === "boolean") {
    const meta = tabMeta.get(tabId);
    const windowId = meta?.windowId ?? tab?.windowId;
    const wasPinned = Boolean(meta?.pinned);
    const nowPinned = Boolean(changeInfo.pinned);
    if (windowId != null && wasPinned !== nowPinned) {
      tabMeta.set(tabId, { windowId, pinned: nowPinned, url: meta?.url || (tab?.url || "") });
      if (windowRegularCount.has(windowId)) {
        bumpWindowCount(windowId, nowPinned ? -1 : +1);
      }
    }
  }

  const url = changeInfo.url || tab?.url;
  if (!url) return;

  if (lastCheckedUrl.get(tabId) === url) return;
  lastCheckedUrl.set(tabId, url);

  void (async () => {
    await initStateOnce();
    const windowId = tab?.windowId ?? tabMeta.get(tabId)?.windowId;
    if (typeof windowId !== "number") return;
    const regularCount = await ensureWindowCount(windowId);
    await enforceAccessRules(tabId, url, windowId, regularCount);
  })();
});

// Keep counters accurate when tabs move between windows
chrome.tabs.onDetached.addListener((tabId, detachInfo) => {
  const meta = tabMeta.get(tabId);
  if (!meta) return;
  if (!meta.pinned) bumpWindowCount(detachInfo.oldWindowId, -1);
});

chrome.tabs.onAttached.addListener((tabId, attachInfo) => {
  const meta = tabMeta.get(tabId) || { windowId: attachInfo.newWindowId, pinned: false, url: "" };
  meta.windowId = attachInfo.newWindowId;
  tabMeta.set(tabId, meta);
  if (!meta.pinned) bumpWindowCount(attachInfo.newWindowId, +1);
});

// Cleanup + counter decrement
chrome.tabs.onRemoved.addListener((tabId) => {
  const meta = tabMeta.get(tabId);
  if (meta && !meta.pinned) bumpWindowCount(meta.windowId, -1);
  tabMeta.delete(tabId);
  lastCheckedUrl.delete(tabId);
});
