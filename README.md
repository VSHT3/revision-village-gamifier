# Revision Village Progress Gamifier

Chrome extension that adds gamification layers to [Revision Village](https://revisionvillage.com) — achievements, XP, streaks, ranks, and time tracking.

## Features

- **Achievements** — unlock badges for completing questions, streaks, and milestones
- **XP & levels** — earn experience points for study activity
- **Streak tracking** — daily study calendar with streak counter
- **Ranks** — progress through rank tiers as you level up
- **Side panel** — view your stats without leaving RV

## Stack

- Vanilla JavaScript (no framework)
- Chrome Extension Manifest V3
- Side Panel API

## Structure

```
├── manifest.json           Chrome Extension Manifest V3
├── background.js           Service worker
├── content-script.js       Injected into RV pages
├── popup.html / .js / .css Extension popup UI
├── sidepanel.html          Side panel
├── pages/                  Settings / options page
├── views/                  Templated views
├── src/                    Source modules
└── dist/                   Built content script
```

## Development

```bash
npm install
# Build content script
# Load unpacked extension in Chrome → chrome://extensions
```

Load `dist/` or root as unpacked extension.
