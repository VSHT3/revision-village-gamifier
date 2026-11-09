const SHIELD_COST = window.RVPopupState.QSS_COST;

const SHOP_CATALOG = [
  {
    code: "QSS",
    title: "Question Streak Shield",
    tag: "Protection",
    cost: SHIELD_COST,
    status: "Available",
    purchasable: true,
    description: "Consumed automatically instead of breaking your question streak once."
  },
  {
    code: "DSS",
    title: "Daily Streak Shield",
    tag: "Protection",
    cost: null,
    status: "Coming soon",
    purchasable: false,
    description: "Will protect a missed study day without resetting the daily streak. Not implemented yet."
  },
  {
    code: "BST",
    title: "Focus Booster",
    tag: "Boost",
    cost: null,
    status: "Coming soon",
    purchasable: false,
    description: "Will multiply XP for a timed study block. Not implemented yet."
  }
];

let currentState = null;
let selectedCode = "QSS";
let statusTimer = null;
let purchaseInFlight = false;
let catalogBuilt = false;

function escapeHtml(value) {
  return window.RVPopupState.escapeHtml(value);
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
    statusTimer = null;
  }, 2800);
}

function renderWallet(state) {
  const wallet = document.getElementById("shop-wallet");
  if (!wallet) return;

  const levelInfo = window.RVPopupState.getLevelInfo(state);
  const profileName = window.RVPopupState.getProfileName(state) || "Anonymous";
  const activeTitle = window.RVPopupState.getActiveTitle(state, levelInfo);

  wallet.innerHTML = `
    <div class="shop-wallet__row">
      <span>Customer</span>
      <strong>${escapeHtml(profileName)}</strong>
    </div>
    <div class="shop-wallet__row">
      <span>Title</span>
      <strong>${escapeHtml(activeTitle)} · Lv ${levelInfo.level}</strong>
    </div>
    <div class="shop-wallet__row">
      <span>Balance</span>
      <strong>${getBraincells(state)} BC</strong>
    </div>
    <div class="shop-wallet__row">
      <span>Qn Shields</span>
      <strong>${getQuestionStreakShields(state)}</strong>
    </div>
  `;
}

/** Built once; later state changes only patch prices/labels so clicks are never swallowed. */
function buildCatalog() {
  const catalog = document.getElementById("shop-catalog");
  if (!catalog || catalogBuilt) return;

  catalog.innerHTML = SHOP_CATALOG.map((item) => `
    <article class="shop-item${item.code === selectedCode ? " shop-item--selected" : ""}" data-code="${escapeHtml(item.code)}">
      <div class="shop-item__top">
        <span class="shop-item__tag">${escapeHtml(item.tag)}</span>
        <span class="shop-item__status">${escapeHtml(item.status)}</span>
      </div>
      <h3>${escapeHtml(item.title)}</h3>
      <p>${escapeHtml(item.description)}</p>
      <div class="shop-item__bottom">
        <span class="shop-item__price" data-price="${escapeHtml(item.code)}">${item.cost === null ? "—" : `${item.cost} BC`}</span>
        <button class="shop-buy-btn" type="button" data-buy="${escapeHtml(item.code)}"${item.purchasable ? "" : " disabled"}>${item.purchasable ? "Buy" : "Coming soon"}</button>
      </div>
    </article>
  `).join("");

  catalogBuilt = true;
}

function patchCatalog(state) {
  const braincells = getBraincells(state);

  for (const item of SHOP_CATALOG) {
    const card = document.querySelector(`.shop-item[data-code="${item.code}"]`);
    if (!card) continue;
    card.classList.toggle("shop-item--selected", item.code === selectedCode);

    const button = card.querySelector("[data-buy]");
    if (!button || !item.purchasable) continue;

    const canAfford = braincells >= item.cost;
    const label = purchaseInFlight ? "Buying…" : (canAfford ? "Buy" : "Need BC");
    if (button.textContent !== label) button.textContent = label;
    button.disabled = purchaseInFlight || !canAfford;
  }
}

function renderCounter(state) {
  const syncState = document.getElementById("shop-sync-state");
  const counter = document.getElementById("shop-counter");
  const selected = SHOP_CATALOG.find((item) => item.code === selectedCode) || SHOP_CATALOG[0];
  const braincells = getBraincells(state);
  const shields = getQuestionStreakShields(state);
  const canAfford = selected.cost !== null && braincells >= selected.cost;

  if (syncState) syncState.textContent = state ? "Synced" : "Waiting";
  if (!counter) return;

  counter.innerHTML = `
    <article class="shop-counter__card shop-counter__card--focus">
      <span>Selected</span>
      <strong>${escapeHtml(selected.title)}</strong>
      <p>${escapeHtml(selected.purchasable ? "Ready to buy with Braincells." : "Coming soon — this item does nothing yet and cannot be bought.")}</p>
    </article>
    <article class="shop-counter__card">
      <span>Balance</span>
      <strong>${braincells} BC</strong>
      <p>${escapeHtml(selected.purchasable && !canAfford
        ? `Need ${selected.cost - braincells} more BC for this item.`
        : "Earn 1 BC for every level gained.")}</p>
    </article>
    <article class="shop-counter__card">
      <span>Question Shields</span>
      <strong>${shields}</strong>
      <p>Consumed automatically before a question streak would break.</p>
    </article>
  `;
}

function render(state) {
  currentState = state;
  renderWallet(state);
  buildCatalog();
  patchCatalog(state);
  renderCounter(state);
}

async function buyQuestionStreakShield() {
  if (purchaseInFlight) return;
  purchaseInFlight = true;
  patchCatalog(currentState);

  try {
    const { state } = await window.RVPopupState.dispatch({ type: "purchase", code: "QSS" });
    purchaseInFlight = false;
    render(state);
    setShopStatus("Question Streak Shield added to inventory.", "success");
  } catch (error) {
    purchaseInFlight = false;
    patchCatalog(currentState);
    const message = String(error?.message ?? "");
    setShopStatus(
      message === "insufficient" ? "Not enough Braincells for that." : `Purchase failed. ${message}`.trim(),
      "error"
    );
  }
}

function bindShopEvents() {
  const catalog = document.getElementById("shop-catalog");
  if (!catalog) return;

  catalog.addEventListener("click", (event) => {
    const buyTarget = event.target instanceof Element ? event.target.closest("[data-buy]") : null;
    if (buyTarget) {
      event.preventDefault();
      if (buyTarget.disabled) return;
      selectedCode = buyTarget.dataset.buy || selectedCode;
      renderCounter(currentState);
      patchCatalog(currentState);
      if (selectedCode === "QSS") {
        buyQuestionStreakShield().catch((error) => {
          console.error("Revision Village Gamifier shop purchase failed:", error);
          purchaseInFlight = false;
          setShopStatus("Unable to complete purchase.", "error");
        });
      }
      return;
    }

    const item = event.target instanceof Element ? event.target.closest("[data-code]") : null;
    if (!item) return;
    selectedCode = item.dataset.code || selectedCode;
    patchCatalog(currentState);
    renderCounter(currentState);
  });
}

async function initialize() {
  render(await window.RVPopupState.loadState());
  bindShopEvents();

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    const stateChange = changes?.[window.RVPopupState.RV_STORAGE_KEY];
    if (!stateChange) return;
    render(window.RVPopupState.normalizeState(stateChange.newValue ?? null));
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initialize().catch((error) => {
    console.error("Revision Village Gamifier shop failed:", error);
    render(null);
    setShopStatus("Unable to load the shop state.", "error");
  });
});
