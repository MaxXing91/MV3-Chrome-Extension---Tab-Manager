// field constants
const numInput = document.getElementById('limitInput');
const tabLimitButton = document.getElementById('setLimit');
const unlimitedButton = document.getElementById('unlimited');
const tabsLimited = document.getElementById('numLimited');
const wlModeButton = document.getElementById("wlMode");
const blModeButton = document.getElementById("blMode");
const wlToggle = document.getElementById("wlToggle");
const blToggle = document.getElementById("blToggle");

// Keys
const KEY_WL = "wlMode";
const KEY_BL = "blMode";

// Set toggles
document.addEventListener("DOMContentLoaded", () => {
  chrome.storage.local.get(KEY_WL, (data) => {
    const mode = !!data[KEY_WL]; // true/false
    wlToggle.checked = mode;
  });
  chrome.storage.local.get(KEY_BL, (data) => {
    const mode = !!data[KEY_BL]; // true/false
    blToggle.checked = mode;
  });
});

let updating = false;

// Toggle wl
wlToggle.addEventListener("change", async () => {
  if (updating) return;
  updating = true;

  const on = wlToggle.checked;      // true/false
  blToggle.checked = false;         // WL on => BL off
  await chrome.storage.local.set({ [KEY_WL]: on, [KEY_BL]: false });

  updating = false;
});

// Toggle blacklist
blToggle.addEventListener("change", async () => {
  if (updating) return;
  updating = true;

  const on = blToggle.checked;      // true/false
  wlToggle.checked = false;         // BL on => WL off
  await chrome.storage.local.set({ [KEY_BL]: on, [KEY_WL]: false });

  updating = false;
});


//when popup opens           
chrome.storage.local.get("numTabs", (data) => {
  if (data.numTabs == 0) {
    tabsLimited.innerHTML = "unlimited";  
  } else {
    tabsLimited.innerHTML = data.numTabs;
  }
});


// When save button is pressed, update number of tabs limited
tabLimitButton.addEventListener('click', () => {
  if (numInput.value == 0) {
    tabsLimited.innerHTML = "unlimited";
  } else {
    tabsLimited.innerHTML = numInput.value;
  }
  chrome.storage.local.set({ numTabs: parseInt(numInput.value) });
});

unlimitedButton.addEventListener('click', () => {
  tabsLimited.innerHTML = "unlimited";
  chrome.storage.local.set({ numTabs: 0 });
})

// Whitelist mode
wlModeButton.addEventListener('click', () => {
  window.location.href = "whitelist.html";
});

blModeButton.addEventListener('click', () => {
  window.location.href = "blacklist.html";
});

