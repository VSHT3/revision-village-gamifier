const SHOP_CATALOG = [
  {
    code: "QSS",
    title: "Question Streak Shield",
    tag: "Protection",
    cost: 2,
    status: "Available",
    purchasable: true,
    description: "Blocks one question streak break after an imperfect answer or session exit."
  },
  {
    code: "DSS",
    title: "Daily Streak Shield",
    tag: "Protection",
    cost: 3,
    status: "Coming soon",
    purchasable: false,
    description: "Protects one daily streak miss without resetting your visible study streak."
  },
  {
    code: "WKF",
    title: "One Week Freeze",
    tag: "Streak",
    cost: 8,
    status: "Coming soon",
    purchasable: false,
    description: "Freezes daily streak decay for seven days when life gets in the way."
  },
  {
    code: "TTL",
    title: "Title Packs",
    tag: "Identity",
    cost: 5,
    status: "Pricing pending",
    purchasable: false,
    description: "Alternate profile titles, elite suffixes, and progression naming packs."
  },
  {
    code: "RNK",
    title: "Rank Insignias",
    tag: "Rank",
    cost: 4,
    status: "Scaffolded",
    purchasable: false,
    description: "Badge skins and tier markers reserved for the future rank track."
  },
  {
    code: "SKL",
    title: "Loadout Slots",
    tag: "Utility",
    cost: 6,
    status: "Design pending",
    purchasable: false,
    description: "Extra capacity for planned skills, presets, and quick-swap builds."
  },
  {
    code: "BST",
    title: "Focus Boosters",
    tag: "Boost",
    cost: 3,
    status: "Inactive",
    purchasable: false,
    description: "Future XP multipliers and session bonuses for focused study blocks."
  },
  {
    code: "THM",
    title: "Interface Themes",
    tag: "Theme",
    cost: 7,
    status: "Online",
    purchasable: false,
    description: "Future shop skins for the extension surface and profile hero."
  }
];

let currentState = null;
let selectedCode = "QSS";
let statusTimer = null;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizeShopState(state) {
  const nextState = state ? { ...state } : {};
  nextState.economy = { braincells: 0, ...(nextState.economy ?? {}) };
  nextState.inventory = { questionStreakShields: 0, ...(nextState.inventory ?? {}) };
  return nextState;
}

function getBraincells(state) {
  return window.RVPopupState.getBraincells(state);
}

function getQuestionStreakShields(state) {
  return window.RVPopupState.getQuestionStreakShields(state);
}

function setShopStatus(message, tone = "neutral") {
  const status = document.getElementById("shop-action-status");
  if (!status) return;

  if (statusTimer) window.clearTimeout(statusTimer);
  status.textContent = message;
  status.dataset.tone = tone;
  status.classList.remove("shop-action-status--pulse");
  void status.offsetWidth;
  status.classList.add("shop-action-status--pulse");

  statusTimer = window.setTimeout(() => {
    status.textContent = "Select stock to inspect or buy.";
    status.dataset.tone = "neutral";
  }, 2800);
}

function renderWallet(state) {
  const wallet = document.getElementById("shop-wallet");
  if (!wallet) return;

  const levelInfo = window.RVPopupState.getLevelInfo(state);
  const profileName = window.RVPopupState.getProfileName(state) || "Anonymous";
  const activeTitle = window.RVPopupState.getActiveTitle(state, levelInfo);
  const braincells = getBraincells(state);
  const shields = getQuestionStreakShields(state);

  wallet.innerHTML = `
    <div class="shop-wallet__row">
      <span>Customer</span>
      <strong>${escapeHtml(profileName)}</strong>
    </div>
    <div class="shop-wallet__row">
      <span>Title</span>
      <strong>${escapeHtml(activeTitle)}</strong>
    </div>
    <div class="shop-wallet__row">
      <span>Balance</span>
      <strong>${braincells} BC</strong>
    </div>
    <div class="shop-wallet__row">
      <span>Qn Shields</span>
      <strong>${shields}</strong>
    </div>
  `;
}

function renderCatalog(state) {
  const catalog = document.getElementById("shop-catalog");
  if (!catalog) return;

  const braincells = getBraincells(state);
  catalog.innerHTML = SHOP_CATALOG.map((item, index) => {
    const isSelected = item.code === selectedCode;
    const canAfford = braincells >= item.cost;
    const buttonLabel = item.purchasable && !canAfford ? "Need BC" : (item.purchasable ? "Buy" : "Locked");

    return `
      <article class="shop-item${isSelected ? " shop-item--selected" : ""}" data-code="${escapeHtml(item.code)}">
        <div class="shop-item__top">
          <span class="shop-item__tag">${escapeHtml(item.tag)}</span>
          <span class="shop-item__status">${escapeHtml(item.status)}</span>
        </div>
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.description)}</p>
        <div class="shop-item__bottom">
          <span class="shop-item__price">${item.cost} BC</span>
          <button class="shop-buy-btn" type="button" data-buy="${escapeHtml(item.code)}" ${item.purchasable ? "" : "disabled"}>${buttonLabel}</button>
        </div>
      </article>
    `;
  }).join("");
}

function renderCounter(state) {
  const syncState = document.getElementById("shop-sync-state");
  const counter = document.getElementById("shop-counter");
  const selected = SHOP_CATALOG.find((item) => item.code === selectedCode) || SHOP_CATALOG[0];
  const braincells = getBraincells(state);
  const shields = getQuestionStreakShields(state);
  const canAfford = braincells >= selected.cost;

  if (syncState) syncState.textContent = state ? "Synced" : "Waiting";
  if (!counter) return;

  counter.innerHTML = `
    <article class="shop-counter__card shop-counter__card--focus">
      <span>Selected</span>
      <strong>${escapeHtml(selected.title)}</strong>
      <p>${escapeHtml(selected.purchasable ? "Ready to buy with Braincells." : "Preview only. Purchasing is not wired yet.")}</p>
    </article>
    <article class="shop-counter__card">
      <span>Balance</span>
      <strong>${braincells} BC</strong>
      <p>${selected.purchasable && !canAfford ? `Need ${selected.cost - braincells} more BC for this item.` : "Earn 1 BC for every level gained."}</p>
    </article>
    <article class="shop-counter__card">
      <span>Question Shields</span>
      <strong>${shields}</strong>
      <p>Consumed automatically before a question streak would break.</p>
    </article>
    <p class="shop-action-status" id="shop-action-status" data-tone="neutral">Select stock to inspect or buy.</p>
  `;
}

function render(state) {
  currentState = normalizeShopState(state);
  renderWallet(currentState);
  renderCatalog(currentState);
  renderCounter(currentState);
}

async function loadLatestState() {
  return normalizeShopState(await window.RVPopupState.loadState());
}

async function buyQuestionStreakShield() {
  const nextState = await loadLatestState();
  const cost = SHOP_CATALOG.find((item) => item.code === "QSS").cost;
  const braincells = getBraincells(nextState);

  if (braincells < cost) {
    setShopStatus(`Need ${cost - braincells} more BC.`, "error");
    return;
  }

  nextState.economy.braincells = braincells - cost;
  nextState.inventory.questionStreakShields = getQuestionStreakShields(nextState) + 1;

  await window.RVPopupState.saveState(nextState);
  render(nextState);
  setShopStatus("Question Streak Shield added to inventory.", "success");
}

function bindShopEvents() {
  const catalog = document.getElementById("shop-catalog");
  if (!catalog) return;

  catalog.addEventListener("click", (event) => {
    const buyTarget = event.target instanceof Element
      ? event.target.closest("[data-buy]")
      : null;
    if (buyTarget) {
      event.preventDefault();
      const code = buyTarget.dataset.buy;
      selectedCode = code || selectedCode;
      if (code === "QSS") {
        buyQuestionStreakShield().catch((error) => {
          console.error("Revision Village Gamifier shop purchase failed:", error);
          setShopStatus("Unable to complete purchase.", "error");
        });
      }
      return;
    }

    const item = event.target instanceof Element
      ? event.target.closest("[data-code]")
      : null;
    if (!item) return;

    selectedCode = item.dataset.code || selectedCode;
    render(currentState);
  });
}

async function initialize() {
  const state = await window.RVPopupState.loadState();
  render(state);
  bindShopEvents();

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (!changes?.rv_gamifier_state) return;

    render(changes.rv_gamifier_state.newValue ?? null);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initialize().catch((error) => {
    console.error("Revision Village Gamifier shop failed:", error);
    render(null);
  });
});
