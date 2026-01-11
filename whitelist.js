// const wlToggle = document.getElementById("modeToggle");
const backButton = document.getElementById("backButton");
const status = document.getElementById("modeState");
const siteInput = document.getElementById("siteInput");
const addButton = document.getElementById("addButton");
const siteList = document.getElementById("siteList");
const emptyState = document.getElementById("emptyState");

// Keys
const KEY_MODE = "wlMode";
const KEY_LIST = "wlList";

// On Start
document.addEventListener("DOMContentLoaded", async () => {
  chrome.storage.local.get(KEY_MODE, (data) => {
    const mode = !!data[KEY_MODE]; // true/false
    // wlToggle.checked = mode;
    status.textContent = mode ? "ON" : "OFF";
  });
renderWhitelist();
});

async function add(site) {
  const data = await chrome.storage.local.get(KEY_LIST);
  site = normalizeDomain(site)
  const list = Array.isArray(data[KEY_LIST]) ? data[KEY_LIST] : [];
  if (!list.includes(site)) list.push(site);
  await chrome.storage.local.set({ [KEY_LIST]: list });
  await renderWhitelist();
}

// Add Site
function normalizeDomain(site) {
  try {
    return (site.includes("://") ? new URL(site) : new URL("https://" + site))
      .hostname.toLowerCase();
  } catch {
    return String(site || "").trim().toLowerCase();
  }
}

// Draw the whitelist with remove buttons
async function renderWhitelist() {
  // get list
  const data = await chrome.storage.local.get(KEY_LIST);
  const list = Array.isArray(data[KEY_LIST]) ? data[KEY_LIST] : [];

  // if empty list
  siteList.innerHTML = "";
  if (list.length === 0) {
    emptyState.style.display = "block";
    return;
  }
  emptyState.style.display = "none";

  // if not empty go through each domain
  for (const d of list) {
    const li = document.createElement("li");

    const span = document.createElement("span");
    span.textContent = d;

    const rm = document.createElement("button");
    rm.textContent = "Remove";
    rm.addEventListener("click", async () => {
      const data2 = await chrome.storage.local.get(KEY_LIST);
      const arr = Array.isArray(data2[KEY_LIST]) ? data2[KEY_LIST] : [];
      const i = arr.indexOf(d);
      if (i >= 0) arr.splice(i, 1);
      await chrome.storage.local.set({ [KEY_LIST]: arr });
      await renderWhitelist(); // refresh list
    });

    li.appendChild(span);
    li.appendChild(rm);
    siteList.appendChild(li);
  }
}

// Add site click
addButton.addEventListener("click", async () => {
  const domain = normalizeDomain(siteInput.value);
  if (!domain) return;

  const data = await chrome.storage.local.get(KEY_LIST);
  const list = Array.isArray(data[KEY_LIST]) ? data[KEY_LIST] : [];
  if (!list.includes(domain)) list.push(domain);

  await chrome.storage.local.set({ [KEY_LIST]: list });
  siteInput.value = "";
  await renderWhitelist();
});

// Back
backButton.addEventListener('click', () => {
  window.location.href = "popup.html";
});

