// Fixture behaviour shared by every RV page fixture: clicking any completion
// toggle flips the icon on BOTH action bars of that question (desktop +
// mobile), exactly like the real app re-rendering the card.
(function () {
  const COMPLETE = "CheckCircleIcon";
  const INCOMPLETE = "CheckCircleOutlineOutlinedIcon";
  const SELECTOR = '[data-analytics-name="toggleQuestionCompletion"]';

  function iconsFor(button) {
    const attrs = button.getAttribute("data-analytics-attrs") || "";
    return [...document.querySelectorAll(SELECTOR)]
      .filter((other) => (other.getAttribute("data-analytics-attrs") || "") === attrs)
      .map((other) => other.querySelector("svg[data-testid]"))
      .filter(Boolean);
  }

  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest(SELECTOR) : null;
    if (!button) return;
    const icons = iconsFor(button);
    const nowComplete = icons[0]?.getAttribute("data-testid") === COMPLETE;
    const next = nowComplete ? INCOMPLETE : COMPLETE;
    for (const icon of icons) {
      // Replace the node (React-style) instead of only mutating the attribute.
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "MuiSvgIcon-root");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("data-testid", next);
      icon.replaceWith(svg);
    }
  });

  // Debounce-starvation harness: an attribute the content script's
  // MutationObserver filter watches, churning every 100 ms.
  if (document.body.dataset.fixtureChurn === "1") {
    const churn = document.createElement("div");
    churn.id = "rv-fixture-churn";
    churn.setAttribute("data-testid", "ChurnIcon0");
    document.body.appendChild(churn);
    let tick = 0;
    window.__rvFixtureChurnTicks = 0;
    window.setInterval(() => {
      tick += 1;
      window.__rvFixtureChurnTicks = tick;
      churn.setAttribute("data-testid", `ChurnIcon${tick}`);
    }, 100);
  }

  window.__rvFixtureReady = true;
})();
