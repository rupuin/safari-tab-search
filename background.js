// Remembers recently used tabs, newest first, so the popup can list them in that order.
// Kept in session storage because Safari unloads this script when idle.
const MAX_RECENT_TABS = 500; // Closed tabs stay listed until pushed out; the popup ignores them.
let pendingUpdate = Promise.resolve();

// Updates run one at a time so quick tab switches don't overwrite each other.
function rememberTab(findTabId) {
  pendingUpdate = pendingUpdate
    .then(async () => {
      const tabId = await findTabId();
      if (tabId == null) return;
      const { recentTabIds = [] } = await browser.storage.session.get("recentTabIds");
      await browser.storage.session.set({
        recentTabIds: [tabId, ...recentTabIds.filter((id) => id !== tabId)].slice(0, MAX_RECENT_TABS),
      });
    })
    .catch((error) => console.error("Could not remember tab", error));
}

async function activeTabId(windowQuery) {
  const [tab] = await browser.tabs.query({ active: true, ...windowQuery });
  return tab?.id;
}

browser.tabs.onActivated.addListener(({ tabId }) => rememberTab(() => tabId));

browser.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === browser.windows.WINDOW_ID_NONE) return;
  rememberTab(() => activeTabId({ windowId }));
});

// The tab already open when Safari starts sends no activation event.
rememberTab(() => activeTabId({ lastFocusedWindow: true }));
