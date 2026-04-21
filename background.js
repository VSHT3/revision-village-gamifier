chrome.runtime.onInstalled.addListener(() => {
  console.log("Revision Village Gamifier initialized");
});

chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId });
});
