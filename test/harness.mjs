// Headless harness for the Revision Village Gamifier extension (v0.2,
// single-writer background architecture).
//
// Loads the unpacked extension into Chrome for Testing (puppeteer's bundled
// browser) and serves the test/fixtures/* pages *as* revisionvillage.com pages
// via --host-resolver-rules, so the manifest's `*://*.revisionvillage.com/*`
// content-script match fires unmodified.
//
// The fixtures are served over HTTPS with a throwaway self-signed certificate:
// revisionvillage.com is HSTS/HTTPS-upgraded by Chrome, so a plain http://
// navigation is rewritten to https:// and fails with ERR_BLOCKED_BY_CLIENT.
//
// Nothing here edits extension source; the harness only observes.
// Commands: `pnpm smoke`, `pnpm hammer` (run `pnpm build` first).

import https from "node:https";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..");
const FIXTURE_DIR = path.join(HERE, "fixtures");

export const STORAGE_KEY = "rv_gamifier_state";
export const DISABLED_KEY = "rv_gamifier_disabled";
export const HOST = "www.revisionvillage.com";

// Fixture routes. Paths are shaped like real RV questionbank subtopic URLs and
// must match the `query` inside each fixture's __NEXT_DATA__ (rv-page.js only
// trusts __NEXT_DATA__ when its route resolves to the current path).
export const PAGES = {
  main: {
    urlPath: "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs/",
    file: "rv-question-page.html",
    pageKey: "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs"
  },
  nodata: {
    urlPath: "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/binomial-theorem/",
    file: "rv-question-page-nodata.html",
    pageKey: "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/binomial-theorem"
  },
  churn: {
    urlPath: "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/sequences-and-series/",
    file: "rv-question-page-churn.html",
    pageKey: "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/sequences-and-series"
  }
};

// Question ids as they appear in the fixtures.
export const QUESTIONS = {
  preCompleted: "rv:9351ef6e-3aab-486e-a465-788bd877be72", // AA835, already ticked on load
  medium: "rv:1b7c0f31-5a2d-4f19-9d44-0c6b2a71e8aa",       // AA1157, medium 60, 6 marks, calculator
  hard: "rv:4d2e9a88-71bf-4c0e-8f6a-2d9f1c4b7e55"          // AA037, hard 80, 7 marks, no calculator
};
export const SUBTOPIC_NAME = "Proof by Deduction, Contradiction, and Counterexample";
export const SKILL_KEY = "ib-math/analysis-and-approaches-hl/proofs";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function localDayKey(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// ---------------------------------------------------------------- fixture server

function ensureCertificate() {
  const dir = path.join(os.tmpdir(), "rv-gamifier-harness-cert");
  fs.mkdirSync(dir, { recursive: true });
  const key = path.join(dir, "key.pem");
  const cert = path.join(dir, "cert.pem");
  const fresh = fs.existsSync(cert) && fs.existsSync(key) && Date.now() - fs.statSync(cert).mtimeMs < 20 * 24 * 3600 * 1000;
  if (!fresh) {
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-keyout", key, "-out", cert, "-days", "30",
      "-subj", "/CN=*.revisionvillage.com",
      "-addext", "subjectAltName=DNS:*.revisionvillage.com,DNS:revisionvillage.com,IP:127.0.0.1"
    ], { stdio: "ignore" });
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

export async function startFixtureServer() {
  const html = new Map(
    Object.values(PAGES).map((page) => [page.urlPath, fs.readFileSync(path.join(FIXTURE_DIR, page.file), "utf8")])
  );
  const toggleJs = fs.readFileSync(path.join(FIXTURE_DIR, "toggle.js"), "utf8");

  const server = https.createServer(ensureCertificate(), (req, res) => {
    const url = (req.url ?? "/").split("?")[0];
    if (url === "/favicon.ico") {
      res.writeHead(204).end(); // 204 keeps the page console clean
      return;
    }
    if (url === "/__fixture__/toggle.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
      res.end(toggleJs);
      return;
    }
    const withSlash = url.endsWith("/") ? url : `${url}/`;
    const body = html.get(withSlash);
    if (!body) {
      res.writeHead(404, { "content-type": "text/html; charset=utf-8" }).end("<!doctype html><title>404</title>");
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(body);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return { port, close: () => new Promise((resolve) => server.close(resolve)) };
}

// ---------------------------------------------------------------- browser

export async function launchBrowser(port, { devtoolsLog = false } = {}) {
  const map = `MAP *.revisionvillage.com 127.0.0.1:${port},MAP revisionvillage.com 127.0.0.1:${port}`;
  return puppeteer.launch({
    headless: true, // new headless — supports extensions
    args: [
      `--disable-extensions-except=${REPO_ROOT}`,
      `--load-extension=${REPO_ROOT}`,
      // Chrome >=137 gates --load-extension behind this feature flag.
      "--disable-features=DisableLoadExtensionCommandLineSwitch",
      `--host-resolver-rules=${map}`,
      "--ignore-certificate-errors",
      "--allow-insecure-localhost",
      "--no-sandbox",
      "--no-first-run",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--autoplay-policy=no-user-gesture-required",
      "--mute-audio",
      "--window-size=1280,900"
    ],
    dumpio: devtoolsLog
  });
}

export async function getExtensionId(browser, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const target = browser
      .targets()
      .find((t) => ["service_worker", "background_page"].includes(t.type()) && t.url().startsWith("chrome-extension://"));
    if (target) return new URL(target.url()).host;
    await sleep(200);
  }
  throw new Error("extension service worker target never appeared (extension failed to load?)");
}

// ---------------------------------------------------------------- storage access

async function getWorker(browser, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const target = browser.targets().find((t) => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"));
    if (target) {
      const worker = await target.worker();
      if (worker) return worker;
    }
    await sleep(200);
  }
  throw new Error("extension service worker unavailable");
}

/** Read chrome.storage.local through the extension service worker. */
export async function storageGet(browser, keys = null) {
  const worker = await getWorker(browser);
  return worker.evaluate((k) => chrome.storage.local.get(k ?? null), keys);
}

/** Test-only seeding. Production code never writes storage outside the background. */
export async function storageSet(browser, items) {
  const worker = await getWorker(browser);
  return worker.evaluate((i) => chrome.storage.local.set(i), items);
}

export async function storageClear(browser) {
  const worker = await getWorker(browser);
  return worker.evaluate(() => chrome.storage.local.clear());
}

export async function readState(browser) {
  const all = await storageGet(browser, STORAGE_KEY);
  return all?.[STORAGE_KEY] ?? null;
}

// ---------------------------------------------------------------- console capture

export function createErrorCollector() {
  const errors = [];
  const attach = (page, label) => {
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push({ label, kind: "console", text: msg.text() });
    });
    page.on("pageerror", (err) => errors.push({ label, kind: "pageerror", text: String(err?.message ?? err) }));
    page.on("requestfailed", (req) => {
      const url = req.url();
      if (url.endsWith("/favicon.ico")) return;
      errors.push({ label, kind: "requestfailed", text: `${url} ${req.failure()?.errorText ?? ""}` });
    });
  };
  return { errors, attach };
}

export function summarizeErrors(errors) {
  return errors.map((e) => `${e.label}/${e.kind}: ${e.text}`).join(" | ").slice(0, 600);
}

// ---------------------------------------------------------------- pages

/**
 * Open a fixture page served as a real revisionvillage.com URL.
 * Focus emulation keeps background tabs "visible" so the content script's
 * visibility-gated time tracking keeps running (the semantics the code intends
 * for several open study tabs). Pass `focus: false` to leave a tab genuinely
 * backgroundable (used by the visibility test).
 */
export async function openFixtureTab(browser, collector, { label, page: pageName = "main", focus = true } = {}) {
  const target = PAGES[pageName];
  if (!target) throw new Error(`unknown fixture page ${pageName}`);
  const page = await browser.newPage();
  if (collector) collector.attach(page, label ?? pageName);
  await page.setViewport({ width: 1280, height: 1000 });
  const client = await page.createCDPSession();
  if (focus) await client.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.__rvCdp = client;
  await page.goto(`https://${HOST}${target.urlPath}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__rvFixtureReady === true, { timeout: 10000 });
  return page;
}

export async function setFocusEmulation(page, enabled) {
  const client = page.__rvCdp ?? (await page.createCDPSession());
  page.__rvCdp = client;
  await client.send("Emulation.setFocusEmulationEnabled", { enabled });
}

export async function openExtensionPage(browser, collector, extensionId, relPath) {
  const page = await browser.newPage();
  if (collector) collector.attach(page, relPath);
  // Big enough that nothing needs scrolling: these pages re-render on every
  // storage change, which resets scroll and makes coordinate clicks land on the
  // wrong element.
  await page.setViewport({ width: 1400, height: 1200 });
  const client = await page.createCDPSession();
  await client.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.__rvCdp = client;
  await page.goto(`chrome-extension://${extensionId}/${relPath}`, { waitUntil: "load" });
  return page;
}

// ---------------------------------------------------------------- content-script interactions

export async function waitForBadge(page, timeout = 15000) {
  await page.waitForSelector("#rv-gamifier-badge", { timeout });
}

export async function dismissWelcome(page, timeout = 15000) {
  await page.waitForSelector("#rv-welcome .rv-wc__dismiss", { timeout });
  await page.$eval("#rv-welcome .rv-wc__dismiss", (el) => el.click());
  await page.waitForFunction(() => !document.getElementById("rv-welcome"), { timeout });
}

/** Click the desktop completion toggle of the question with this uuid. */
export async function toggleQuestion(page, questionId) {
  await page.$eval(
    `[data-analytics-name="toggleQuestionCompletion"][data-analytics-attrs^="questionId:${questionId}"]`,
    (el) => el.click()
  );
}

export async function waitForRatingPopup(page, timeout = 10000) {
  await page.waitForSelector("#rv-difficulty-popup .rv-diff__submit", { timeout });
}

export async function readPopup(page) {
  return page.evaluate(() => {
    const popup = document.getElementById("rv-difficulty-popup");
    if (!popup) return null;
    return {
      chips: [...popup.querySelectorAll(".rv-diff__chip")].map((el) => el.textContent.trim()),
      hasSlider: Boolean(popup.querySelector(".rv-diff__slider")),
      verdict: popup.querySelector(".rv-diff__verdict")?.textContent.replace(/\s+/g, " ").trim() ?? null,
      xp: popup.querySelector(".rv-diff__xp-val")?.textContent.trim() ?? null,
      queue: popup.querySelector(".rv-diff__queue")?.textContent.trim() ?? ""
    };
  });
}

/** Fill in and submit the rating popup. */
export async function submitRating(page, { understood = true, firstTry = true, selfRating = null } = {}) {
  await waitForRatingPopup(page);
  await page.evaluate(
    (wantUnderstood, wantFirstTry, wantSelf) => {
      const popup = document.getElementById("rv-difficulty-popup");
      const slider = popup.querySelector(".rv-diff__slider");
      if (slider && Number.isFinite(wantSelf)) {
        slider.value = String(wantSelf);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const press = (key, want) => {
        const btn = popup.querySelector(`.rv-diff__toggle[data-key="${key}"]`);
        if (!btn) return;
        const on = btn.getAttribute("aria-pressed") === "true";
        if (on !== want) btn.click();
      };
      press("firstTry", wantFirstTry);
      press("understood", wantUnderstood);
    },
    understood,
    firstTry,
    selfRating
  );
  await page.$eval("#rv-difficulty-popup .rv-diff__submit", (el) => el.click());
}

export async function waitForPopupClosed(page, timeout = 10000) {
  await page.waitForFunction(() => !document.getElementById("rv-difficulty-popup"), { timeout });
}

export function totalXp(state) {
  return Number(state?.progression?.totalXp ?? 0);
}

// ---------------------------------------------------------------- reporting

export class Report {
  constructor(title) {
    this.title = title;
    this.rows = [];
  }

  check(name, ok, detail = "") {
    this.rows.push({ name, ok: Boolean(ok), detail: String(detail) });
    console.log(`  [${ok ? "PASS" : "FAIL"}] ${name}${detail ? ` — ${detail}` : ""}`);
    return Boolean(ok);
  }

  note(name, detail) {
    this.rows.push({ name, ok: null, detail: String(detail) });
    console.log(`  [INFO] ${name} — ${detail}`);
  }

  print() {
    const width = Math.max(...this.rows.map((r) => r.name.length), 10);
    const line = "=".repeat(width + 60);
    console.log(`\n${line}\n${this.title}\n${line}`);
    for (const row of this.rows) {
      const status = row.ok === null ? "INFO" : row.ok ? "PASS" : "FAIL";
      console.log(`${status.padEnd(5)} | ${row.name.padEnd(width)} | ${row.detail}`);
    }
    const failed = this.rows.filter((r) => r.ok === false);
    console.log(line);
    console.log(`${this.rows.filter((r) => r.ok === true).length} passed, ${failed.length} failed, ${this.rows.filter((r) => r.ok === null).length} info`);
    return failed.length;
  }
}
