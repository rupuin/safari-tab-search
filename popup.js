const queryInput = document.getElementById("query");
const resultsList = document.getElementById("results");
const message = document.getElementById("message");

let allTabs = []; // Last used first, current tab last.
let currentTabId = null;
let matches = [];
let selectedIndex = 0;
const iconsByTabId = new Map(); // Reused while typing so icons don't reload or flicker.

// Runs inside the page: returns the icon addresses it declares, best first.
function readPageIcons() {
  const links = [...document.querySelectorAll("link[rel~='icon' i]")]
    .filter((link) => link.href && (!link.media || matchMedia(link.media).matches));
  const quality = (link) =>
    link.type === "image/svg+xml" || link.sizes.contains("any")
      ? 1000
      : parseInt(link.getAttribute("sizes"), 10) || 0;
  return links.sort((a, b) => quality(b) - quality(a)).map((link) => link.href);
}

async function faviconUrls(tab) {
  if (tab.incognito) return []; // Don't request private tabs' sites from the popup.
  if (!/^https?:/.test(tab.url || "")) return [];
  let pageIcons = [];
  try {
    // Unloaded tabs may never answer, so stop waiting after a second.
    const results = await Promise.race([
      browser.scripting.executeScript({ target: { tabId: tab.id }, func: readPageIcons }),
      new Promise((resolve) => setTimeout(resolve, 1000, [])),
    ]);
    pageIcons = results[0]?.result || [];
  } catch (error) {
    console.debug("Could not read page icons for", tab.url, error);
  }
  return [...pageIcons, new URL("/favicon.ico", tab.url).href];
}

function loadImage(src) {
  return new Promise((resolve) => {
    const image = document.createElement("img");
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => resolve(null));
    image.src = src;
  });
}

// Safari may hold the popup back until it finishes loading, so a slow icon must not delay that.
const popupLoaded = new Promise((resolve) => {
  window.addEventListener("load", resolve, { once: true });
});

async function loadFavicon(tab, icon) {
  await popupLoaded;
  for (const src of await faviconUrls(tab)) {
    const image = await loadImage(src);
    if (image) {
      icon.classList.add("loaded");
      icon.replaceChildren(image);
      return;
    }
  }
}

// Loads icons only for rows in or near view, so many open tabs don't slow the popup.
const tabsByIcon = new WeakMap();
const iconObserver = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    iconObserver.unobserve(target);
    loadFavicon(tabsByIcon.get(target), target);
  }
}, { root: resultsList, rootMargin: "100px" });

// Shows a letter until the favicon loads, and keeps it if there is none.
function createIcon(tab) {
  const icon = document.createElement("div");
  icon.className = "icon";
  const site = hostname(tab) || tab.title || "?";
  icon.textContent = site.charAt(0).toUpperCase();
  tabsByIcon.set(icon, tab);
  iconObserver.observe(icon);
  return icon;
}

function iconFor(tab) {
  if (!iconsByTabId.has(tab.id)) iconsByTabId.set(tab.id, createIcon(tab));
  return iconsByTabId.get(tab.id);
}

function hostname(tab) {
  return /^https?:/.test(tab.url || "") ? new URL(tab.url).hostname.replace(/^www\./, "") : "";
}

// Lowercases and strips accents, so "sz" finds "Šž".
function normalizeText(text) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

// Higher is better; -1 means the tab does not match every typed word.
function scoreTab(tab, words) {
  const title = normalizeText(tab.title || "");
  const url = normalizeText(tab.url || "");
  const site = hostname(tab);
  let score = 0;
  for (const word of words) {
    if (site.startsWith(word)) score += 5;
    else if (title.startsWith(word)) score += 4;
    else if (title.includes(" " + word)) score += 3;
    else if (title.includes(word)) score += 2;
    else if (url.includes(word)) score += 1;
    else return -1;
  }
  return score;
}

function showMessage(text) {
  message.textContent = text;
  message.hidden = !text;
}

function isCurrent(tab) {
  return tab.id === currentTabId;
}

// Last used first, then tabs not used since Safari started, in their usual order.
// The current tab goes last, so Return switches back to the previous one.
function sortByLastUsed(tabs, recentTabIds) {
  const positions = new Map(recentTabIds.map((id, index) => [id, index]));
  const position = (tab) =>
    isCurrent(tab) ? recentTabIds.length + 1 : positions.get(tab.id) ?? recentTabIds.length;
  return [...tabs].sort((a, b) => position(a) - position(b));
}

// Best matches first. Equal scores keep the last used order of allTabs.
function updateMatches() {
  const words = normalizeText(queryInput.value).split(/\s+/).filter(Boolean);
  matches = allTabs
    .map((tab) => ({ tab, score: scoreTab(tab, words) }))
    .filter((match) => match.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map((match) => match.tab);
  selectedIndex = 0;
  renderMatches();
}

function renderMatches() {
  resultsList.replaceChildren(...matches.map((tab) => {
    const item = document.createElement("li");
    const text = document.createElement("div");
    const title = document.createElement("div");
    const url = document.createElement("div");
    title.className = "title";
    title.textContent = tab.title || "Untitled (allow website access to see names)";
    url.className = "url";
    url.textContent = tab.url || "";
    text.className = "text";
    text.append(title, url);
    item.append(iconFor(tab), text);
    if (isCurrent(tab)) {
      const currentLabel = document.createElement("span");
      currentLabel.className = "current-label";
      currentLabel.textContent = "Current";
      item.append(currentLabel);
    }
    item.addEventListener("click", () => openTab(tab));
    return item;
  }));
  showMessage(matches.length ? "" : "No matching tabs");
  highlightSelection();
}

function highlightSelection() {
  [...resultsList.children].forEach((item, index) => {
    item.classList.toggle("selected", index === selectedIndex);
  });
  resultsList.children[selectedIndex]?.scrollIntoView({ block: "nearest" });
}

async function openTab(tab) {
  try {
    await browser.tabs.update(tab.id, { active: true });
    await browser.windows.update(tab.windowId, { focused: true });
    window.close();
  } catch (error) {
    showMessage("Could not open tab: " + error.message);
  }
}

// Removes the row right away, so pressing again closes the next tab.
async function closeTab(tab) {
  allTabs = allTabs.filter((other) => other.id !== tab.id);
  matches = matches.filter((other) => other.id !== tab.id);
  selectedIndex = Math.max(0, Math.min(selectedIndex, matches.length - 1));
  renderMatches();
  try {
    await browser.tabs.remove(tab.id);
  } catch (error) {
    await loadTabs();
    showMessage("Could not close tab: " + error.message);
  }
}

queryInput.addEventListener("input", updateMatches);

// Return may be pressed before the tabs have loaded, so wait for them.
async function openSelectedTab() {
  await tabsLoaded;
  if (matches.length) openTab(matches[selectedIndex]);
}

document.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Enter") {
    event.preventDefault();
    openSelectedTab();
    return;
  }
  if (!matches.length) return;
  const moveDown = event.key === "ArrowDown" || (event.ctrlKey && event.key === "j");
  const moveUp = event.key === "ArrowUp" || (event.ctrlKey && event.key === "k");
  if (event.ctrlKey && event.key === "w") {
    event.preventDefault();
    // Holding the key down must not close one tab after another.
    if (!event.repeat) closeTab(matches[selectedIndex]);
  } else if (moveDown || moveUp) {
    event.preventDefault();
    const step = moveDown ? 1 : -1;
    selectedIndex = (selectedIndex + step + matches.length) % matches.length;
    highlightSelection();
  }
});

async function loadTabs() {
  try {
    const [[currentTab], tabs, { recentTabIds = [] }] = await Promise.all([
      browser.tabs.query({ active: true, currentWindow: true }),
      browser.tabs.query({}),
      browser.storage.session.get("recentTabIds"),
    ]);
    currentTabId = currentTab?.id ?? null;
    allTabs = sortByLastUsed(tabs, recentTabIds);
    updateMatches();
  } catch (error) {
    showMessage("Could not read tabs: " + error.message);
  }
}

queryInput.focus();
const tabsLoaded = loadTabs();
