# Repository Guidelines

## Project Structure & Module Organization
This repository is a Chrome extension using Manifest V3 and plain JavaScript. The main files are at the repo root:

- `manifest.json` - extension config and permissions
- `background.js` - service worker
- `content-script.js` - Revision Village page integration and tracking
- `popup.html`, `popup.js`, `popup.css` - extension popup shell, routing, and styles
- `popup-state.js` - shared storage reads and format helpers
- `views/` - popup view modules such as `main.js`, `achievements.js`, and `time-spent.js`

Keep feature code close to the relevant runtime surface. For example, popup UI belongs in `views/`, while page instrumentation belongs in `content-script.js`.

## Build, Test, and Development Commands
There is no build step, package manager, or automated test suite in this repo.

- Load unpacked extension: open `chrome://extensions`, enable Developer mode, and select this directory.
- Reload extension: click the reload button on the extension card after edits.
- Optional manual checks: open Revision Village and the extension popup, then verify storage-backed state updates and UI rendering.

## Coding Style & Naming Conventions
Use vanilla JavaScript and keep modules small and explicit. Follow the existing style:

- Prefer 2-space indentation and semicolons.
- Use `camelCase` for variables, functions, and state fields.
- Use descriptive file names that match the runtime role, such as `time-spent.js` or `popup-state.js`.
- Keep popup view modules pure where possible: accept state and return HTML strings.

No formatter or linter is configured, so match the surrounding code closely.

## Testing Guidelines
No automated tests are defined yet. Validate changes manually in Chrome:

- Confirm the extension loads without console errors.
- Check `chrome.storage.local` updates when tracking runs.
- Verify popup routes render correctly and remain compact on narrow widths.

If you add tests later, document the runner and naming pattern near the new files.


## Git Workflow
- A PR means Pull Request: a GitHub page asking to merge one branch into another, usually a feature branch into `master`.
- Default flow: `git checkout -b feature-name`, make changes, `git add -A`, `git commit -m "Describe the change"`, `git push -u origin feature-name`, open a PR on GitHub, merge on GitHub, then `git checkout master && git pull origin master`.
- Prefer merging on GitHub, not locally, unless the work is tiny and intentionally solo.
- Keep `master` stable. Do new work on branches, not directly on `master`.
- Before committing, run the relevant checks. For UI work, at minimum run `npm run astro -- check` and `npm run build`.
- Do not commit generated output from `dist/` or `.astro/`.


## Security & Configuration Tips
This extension runs only on `revisionvillage.com` and uses `chrome.storage.local` under `rv_gamifier_state`. Avoid broadening host permissions unless required, and keep popup code read-only unless the feature specifically needs writes.
