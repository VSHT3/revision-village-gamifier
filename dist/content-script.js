(() => {
  var __defProp = Object.defineProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // src/core/constants.js
  var RV_STORAGE_KEY = "rv_gamifier_state";
  var RV_DISABLED_KEY = "rv_gamifier_disabled";
  var MAX_LEVEL = 50;
  var MAX_TIME_DELTA_MS = 6e4;
  var IDLE_TIMEOUT_MS = 3e5;
  var DEFAULT_DAILY_GOAL = 5;
  var MAX_XP_MULTIPLIER = 3;

  // src/content/constants.js
  var QUESTION_TOGGLE_SELECTOR = '[data-analytics-name="toggleQuestionCompletion"]';
  var COMPLETE_ICON_SELECTOR = '[data-testid="CheckCircleIcon"]';
  var NEXT_DATA_SELECTOR = "script#__NEXT_DATA__";
  var ANSWER_LETTER_PATTERN = /^[A-H]$/;
  var ANSWER_CORRECT_FILL = "#12b76a";
  var DIFFICULTY_STARS_SELECTOR = '[role="img"][aria-label$=" Stars"]';
  var DIFFICULTY_POINTS_PER_STAR = 20;
  var SESSION_FLUSH_INTERVAL_MS = 15e3;
  var MIN_FLUSH_MS = 1e3;
  var ACTIVITY_EVENTS = ["keydown", "pointerdown", "scroll", "wheel"];
  var QUESTION_POLL_INTERVAL_MS = 2e3;
  var QUESTION_SYNC_DEBOUNCE_MS = 180;
  var QUESTION_SYNC_MAX_WAIT_MS = 1500;
  var SESSION_DISABLED_KEY = "rv_gamifier_session_disabled";

  // src/content/utils/errors.js
  function isInvalidatedError(error) {
    const message = String(error?.message ?? error ?? "").toLowerCase();
    return message.includes("extension context invalidated") || message.includes("context invalidated") || message.includes("receiving end does not exist") || message.includes("message port closed");
  }
  function stopTrackingOnContextLoss() {
    try {
      if (typeof window.__rvGamifierStopTracking === "function") {
        window.__rvGamifierStopTracking();
      }
    } catch (error) {
      console.warn("RV Gamifier: teardown after context loss failed", error);
    }
  }

  // src/content/messaging.js
  async function dispatch(event) {
    try {
      const response = await chrome.runtime.sendMessage({ type: "rv:dispatch", event });
      if (!response) return { ok: false, error: "no response" };
      if (!response.ok) {
        console.warn("RV Gamifier: event rejected", event?.type, response.error);
      }
      return response;
    } catch (error) {
      if (isInvalidatedError(error)) {
        stopTrackingOnContextLoss();
        return { ok: false, error: "extension context invalidated" };
      }
      console.warn("RV Gamifier: dispatch failed", event?.type, error);
      return { ok: false, error: String(error?.message ?? error) };
    }
  }
  async function readState() {
    try {
      const result = await chrome.storage.local.get(RV_STORAGE_KEY);
      return result?.[RV_STORAGE_KEY] ?? null;
    } catch (error) {
      if (isInvalidatedError(error)) stopTrackingOnContextLoss();
      else console.warn("RV Gamifier: state read failed", error);
      return null;
    }
  }
  async function readDisabledFlag() {
    try {
      const result = await chrome.storage.local.get(RV_DISABLED_KEY);
      return result?.[RV_DISABLED_KEY] === true;
    } catch (error) {
      if (!isInvalidatedError(error)) console.warn("RV Gamifier: disabled-flag read failed", error);
      return true;
    }
  }
  var SESSION_PORT_NAME = "rv:session";
  var PORT_RECONNECT_MS = 1e3;
  function openSessionPort(sessionId) {
    let port = null;
    let closed = false;
    let lastConnectAt = 0;
    let retryTimer = null;
    function contextAlive() {
      try {
        return Boolean(chrome.runtime?.id);
      } catch (error) {
        return false;
      }
    }
    function connect() {
      if (closed) return;
      if (!contextAlive()) {
        closed = true;
        stopTrackingOnContextLoss();
        return;
      }
      const wait = PORT_RECONNECT_MS - (Date.now() - lastConnectAt);
      if (wait > 0) {
        if (retryTimer === null) {
          retryTimer = setTimeout(() => {
            retryTimer = null;
            connect();
          }, wait);
        }
        return;
      }
      lastConnectAt = Date.now();
      try {
        const opened = chrome.runtime.connect({ name: SESSION_PORT_NAME });
        port = opened;
        opened.onDisconnect.addListener(() => {
          if (port === opened) port = null;
          connect();
        });
        opened.postMessage({ type: "start", sessionId });
      } catch (error) {
        port = null;
        if (isInvalidatedError(error)) {
          closed = true;
          stopTrackingOnContextLoss();
          return;
        }
        console.warn("RV Gamifier: session port failed", error);
      }
    }
    function disconnect() {
      closed = true;
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      const open = port;
      port = null;
      if (!open) return null;
      return open;
    }
    connect();
    return {
      // Deliberate stop (disable, session disable, context loss): no streak break.
      detach() {
        const open = disconnect();
        if (!open) return;
        try {
          open.postMessage({ type: "detach" });
        } catch (error) {
        }
        try {
          open.disconnect();
        } catch (error) {
        }
      },
      close() {
        const open = disconnect();
        if (!open) return;
        try {
          open.disconnect();
        } catch (error) {
        }
      }
    };
  }

  // src/content/utils/url.js
  function isRevisionVillagePage() {
    return /(^|\.)revisionvillage\.com$/i.test(window.location.hostname);
  }
  function normalizePath(pathname) {
    const raw = String(pathname ?? "/").split("?")[0].split("#")[0];
    const trimmed = raw.replace(/\/+$/, "").toLowerCase();
    return trimmed || "/";
  }
  function prettifySlug(slug) {
    if (!slug) return null;
    return String(slug).split(/[-_]/).filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") || null;
  }
  function parseAnalyticsAttrs(rawAttrs) {
    if (!rawAttrs) return {};
    return String(rawAttrs).split(",").reduce((accumulator, entry) => {
      const separator = entry.indexOf(":");
      if (separator < 0) return accumulator;
      const key = entry.slice(0, separator).trim();
      const value = entry.slice(separator + 1).trim();
      if (key && value) accumulator[key] = value;
      return accumulator;
    }, {});
  }

  // src/content/rv-page.js
  var DIFFICULTY_WORDS = /* @__PURE__ */ new Set(["easy", "medium", "hard"]);
  var nextDataCache;
  var contextCache = null;
  function getPageKey() {
    return normalizePath(window.location.pathname);
  }
  function resetPageContext() {
    contextCache = null;
  }
  function readNextData() {
    if (nextDataCache !== void 0) return nextDataCache;
    nextDataCache = null;
    try {
      const node = document.querySelector(NEXT_DATA_SELECTOR);
      if (node?.textContent) nextDataCache = JSON.parse(node.textContent);
    } catch (error) {
      nextDataCache = null;
    }
    return nextDataCache;
  }
  function nextDataMatchesLocation(data) {
    if (!data || typeof data.page !== "string") return false;
    const query = data.query && typeof data.query === "object" ? data.query : {};
    const segments = [];
    for (const segment of data.page.split("/").filter(Boolean)) {
      const dynamic = /^\[{1,2}(?:\.\.\.)?([^\]]+)\]{1,2}$/.exec(segment);
      if (!dynamic) {
        segments.push(segment);
        continue;
      }
      const value = query[dynamic[1]];
      if (value === void 0 || value === null || value === "") {
        if (segment.startsWith("[[")) continue;
        return false;
      }
      if (Array.isArray(value)) segments.push(...value.map((part) => String(part)));
      else segments.push(String(value));
    }
    return normalizePath(`/${segments.join("/")}`) === getPageKey();
  }
  function parseRoute(pageKey) {
    const segments = pageKey.split("/").filter(Boolean);
    const subjectGroup = segments[0] ?? null;
    const subjectSegment = segments[1] ?? null;
    return {
      subjectGroup,
      subjectSegment,
      // URL fallback only: `/ib-physics/hl` and `/ib-chemistry/hl` must not collide.
      subjectSlug: subjectGroup && subjectSegment ? `${subjectGroup}/${subjectSegment}` : subjectGroup,
      section: segments[2] ?? null,
      topicSlug: segments.length >= 5 ? segments[3] : null,
      subtopicSlug: segments.length >= 4 ? segments[segments.length - 1] : null
    };
  }
  function groupLabel(groupSlug) {
    if (!groupSlug) return null;
    const base = String(groupSlug).replace(/^ib-/i, "");
    if (!base) return null;
    if (base.toLowerCase() === "math") return "Math";
    return prettifySlug(base);
  }
  function composeSubjectDisplayName(groupSlug, shortName) {
    const short = typeof shortName === "string" && shortName.trim() ? shortName.trim() : null;
    const prefix = groupLabel(groupSlug);
    if (!short) return prefix;
    if (!prefix) return short;
    const normalized = short.toLowerCase();
    const normalizedPrefix = prefix.toLowerCase();
    if (normalized === normalizedPrefix || normalized.startsWith(`${normalizedPrefix} `)) return short;
    return `${prefix} ${short}`;
  }
  function findSubtopicTotal(subjectTree, subtopicId, subtopicSlug) {
    const topics = Array.isArray(subjectTree?.topics) ? subjectTree.topics : [];
    for (const topic of topics) {
      const subtopics = Array.isArray(topic?.subtopics) ? topic.subtopics : [];
      for (const subtopic of subtopics) {
        const matches = subtopicId && subtopic?.id === subtopicId || !subtopicId && subtopicSlug && subtopic?.slug === subtopicSlug;
        if (matches && Number.isFinite(subtopic?.num_questions)) return subtopic.num_questions;
      }
    }
    return null;
  }
  function readQuestionsFromData(pageProps) {
    const questions = /* @__PURE__ */ new Map();
    const queries = Array.isArray(pageProps?.dehydratedState?.queries) ? pageProps.dehydratedState.queries : [];
    for (const query of queries) {
      const list = query?.state?.data?.questions;
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item?.id) continue;
        const difficultyValue = item.difficulty?.value;
        questions.set(String(item.id), {
          ref: item.reference ?? null,
          subtopicId: item.subtopicId ?? null,
          difficultyLevel: typeof item.difficulty?.difficultyLevel === "string" ? item.difficulty.difficultyLevel.toLowerCase() : null,
          difficultyValue: Number.isFinite(difficultyValue) ? difficultyValue : null,
          maximumMark: Number.isFinite(item.maximumMark) ? item.maximumMark : null,
          calculatorAllowed: typeof item.calculatorAllowed === "boolean" ? item.calculatorAllowed : null
        });
      }
    }
    return questions;
  }
  function buildContext(pageKey) {
    const route = parseRoute(pageKey);
    const context = {
      pageKey,
      subject: {
        slug: route.subjectSlug,
        name: prettifySlug(route.subjectGroup),
        shortName: null,
        // Skill display name; the route-only fallback uses the subject slug as qualifier.
        displayName: composeSubjectDisplayName(route.subjectGroup, prettifySlug(route.subjectSegment))
      },
      topic: { id: null, name: prettifySlug(route.topicSlug) },
      subtopic: {
        id: null,
        slug: route.subtopicSlug,
        name: prettifySlug(route.subtopicSlug),
        total: null
      },
      questions: /* @__PURE__ */ new Map(),
      skillKey: null,
      source: "url"
    };
    const data = readNextData();
    if (data && nextDataMatchesLocation(data)) {
      const pageProps = data.props?.pageProps ?? {};
      const inner = pageProps.pageProps ?? {};
      const subject = pageProps.subjectPageLayoutProps?.subject;
      if (subject) {
        context.subject.name = subject.name ?? context.subject.name;
        context.subject.shortName = subject.short_name ?? null;
        context.subject.displayName = composeSubjectDisplayName(route.subjectGroup, context.subject.shortName) ?? context.subject.displayName;
      }
      if (inner.topic) {
        context.topic = { id: inner.topic.id ?? null, name: inner.topic.name ?? context.topic.name };
      }
      if (inner.subtopic) {
        const total = Number.isFinite(inner.subtopic.num_questions) ? inner.subtopic.num_questions : findSubtopicTotal(inner.subjectTree, inner.subtopic.id ?? null, context.subtopic.slug);
        context.subtopic.id = inner.subtopic.id ?? null;
        context.subtopic.name = inner.subtopic.name ?? context.subtopic.name;
        context.subtopic.total = Number.isFinite(total) ? total : null;
      }
      context.questions = readQuestionsFromData(pageProps);
      context.source = "next-data";
    }
    context.skillKey = context.subject.slug && context.subtopic.slug ? `${context.subject.slug}/${context.subtopic.slug}` : null;
    return context;
  }
  function readPageContext() {
    const pageKey = getPageKey();
    if (contextCache && contextCache.pageKey === pageKey) return contextCache.context;
    const context = buildContext(pageKey);
    contextCache = { pageKey, context };
    return context;
  }
  function getSkillPayload(context = readPageContext()) {
    if (!context.skillKey) return null;
    return {
      key: context.skillKey,
      subjectSlug: context.subject.slug,
      subjectName: context.subject.displayName ?? context.subject.name,
      topicName: context.topic.name,
      subtopicName: context.subtopic.name,
      total: context.subtopic.total
    };
  }
  function collectQuestions(pageKey = getPageKey()) {
    const toggles = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
    const questions = /* @__PURE__ */ new Map();
    toggles.forEach((toggle, index) => {
      const attrs = parseAnalyticsAttrs(toggle.getAttribute("data-analytics-attrs"));
      const questionId = attrs.questionId || null;
      const ref = attrs.questionRef || null;
      const key = questionId ? `rv:${questionId}` : ref ? `ref:${ref}` : `${pageKey}#${index}`;
      const completed = Boolean(toggle.querySelector(COMPLETE_ICON_SELECTOR));
      const existing = questions.get(key);
      if (existing) {
        if (completed) existing.completed = true;
        return;
      }
      questions.set(key, { key, questionId, ref, completed, index, element: toggle });
    });
    return questions;
  }
  function findCard(questionId, toggleElement) {
    const card = questionId ? document.getElementById(questionId) : null;
    if (card) return card;
    return toggleElement ? toggleElement.closest("[id]") : null;
  }
  function readCardMeta(questionId, toggleElement) {
    const meta = { difficultyLevel: null, difficultyValue: null, calculatorAllowed: null };
    const card = findCard(questionId, toggleElement);
    if (!card) return meta;
    const stars = Number.parseFloat(
      card.querySelector(DIFFICULTY_STARS_SELECTOR)?.getAttribute("aria-label") ?? ""
    );
    if (Number.isFinite(stars) && stars > 0 && stars <= 5) {
      meta.difficultyValue = stars * DIFFICULTY_POINTS_PER_STAR;
    }
    const nodes = [...card.querySelectorAll("p, span")].slice(0, 60);
    for (const node of nodes) {
      const text2 = (node.textContent ?? "").trim().toLowerCase();
      if (!text2 || text2.length > 20) continue;
      if (meta.difficultyLevel === null && DIFFICULTY_WORDS.has(text2)) meta.difficultyLevel = text2;
      if (meta.calculatorAllowed === null) {
        if (text2 === "no calculator") meta.calculatorAllowed = false;
        else if (text2 === "calculator") meta.calculatorAllowed = true;
      }
    }
    return meta;
  }
  function getQuestionMeta(entry) {
    const context = readPageContext();
    const resolved = typeof entry === "string" ? collectQuestions(context.pageKey).get(entry) ?? null : entry ?? null;
    const questionId = resolved?.questionId ?? null;
    const fromData = questionId ? context.questions.get(questionId) ?? null : null;
    const fromDom = fromData && fromData.difficultyLevel !== null && fromData.calculatorAllowed !== null ? { difficultyLevel: null, difficultyValue: null, calculatorAllowed: null } : readCardMeta(questionId, resolved?.element ?? null);
    return {
      ref: resolved?.ref ?? fromData?.ref ?? null,
      subjectSlug: context.subject.slug,
      subtopicId: fromData?.subtopicId ?? context.subtopic.id ?? null,
      skillKey: context.skillKey,
      difficultyLevel: fromData?.difficultyLevel ?? fromDom.difficultyLevel,
      difficultyValue: fromData?.difficultyValue ?? fromDom.difficultyValue,
      maximumMark: fromData?.maximumMark ?? null,
      calculatorAllowed: fromData?.calculatorAllowed ?? fromDom.calculatorAllowed
    };
  }
  function readAnswerOutcome(entry) {
    const card = findCard(entry?.questionId ?? null, entry?.element ?? null);
    if (!card) return null;
    const marks = [];
    for (const button of card.querySelectorAll("button")) {
      const letter = (button.textContent ?? "").trim();
      if (!ANSWER_LETTER_PATTERN.test(letter)) continue;
      const icon = button.querySelector("svg");
      if (icon) marks.push({ letter, fill: (icon.getAttribute("fill") ?? "").toLowerCase() });
    }
    if (marks.length === 0) return null;
    if (marks.length === 1) {
      return { correct: true, selected: marks[0].letter, answer: marks[0].letter };
    }
    const right = marks.filter((mark) => mark.fill === ANSWER_CORRECT_FILL);
    const known = marks.length === 2 && right.length === 1;
    return {
      correct: false,
      selected: known ? marks.find((mark) => mark !== right[0]).letter : null,
      answer: known ? right[0].letter : null
    };
  }

  // src/content/rv-api.js
  var API_ORIGIN = "https://api.revisionvillage.com";
  var REQUEST_TIMEOUT_MS = 15e3;
  var PAGE_SIZE = 99;
  var ID_CHUNK = 100;
  var MAX_PAGES = 300;
  var COOKIE_PREFIX = "CognitoIdentityServiceProvider.";
  var RvApiError = class extends Error {
    // kind: "unauthorized" | "timeout" | "network" | "http" | "parse" | "no-token"
    constructor(kind, message) {
      super(message);
      this.name = "RvApiError";
      this.kind = kind;
    }
  };
  function parseCookies() {
    const raw = typeof document !== "undefined" ? document.cookie : "";
    const out = /* @__PURE__ */ new Map();
    if (!raw) return out;
    for (const part of raw.split(";")) {
      const eq = part.indexOf("=");
      if (eq < 1) continue;
      const name = part.slice(0, eq).trim();
      let value = part.slice(eq + 1).trim();
      if (!name || !value) continue;
      try {
        value = decodeURIComponent(value);
      } catch (error) {
      }
      out.set(name, value);
    }
    return out;
  }
  function readAccessToken() {
    const cookies = parseCookies();
    const candidates = [];
    for (const [name, value] of cookies) {
      if (!name.startsWith(COOKIE_PREFIX) || !name.endsWith(".accessToken")) continue;
      const middle = name.slice(COOKIE_PREFIX.length, -".accessToken".length);
      const dot = middle.indexOf(".");
      if (dot < 1) continue;
      const clientId = middle.slice(0, dot);
      const loginId = middle.slice(dot + 1);
      if (!clientId || !loginId || !value) continue;
      const lastAuthUser = cookies.get(`${COOKIE_PREFIX}${clientId}.LastAuthUser`) || null;
      candidates.push({ token: value, current: lastAuthUser != null && lastAuthUser === loginId });
    }
    if (!candidates.length) return null;
    const preferred = candidates.find((entry) => entry.current) || candidates[0];
    return preferred.token || null;
  }
  async function apiPost(path, body) {
    const token = readAccessToken();
    if (!token) throw new RvApiError("no-token", "not signed in to Revision Village");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response;
    try {
      response = await fetch(`${API_ORIGIN}${path}`, {
        method: "POST",
        credentials: "omit",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body ?? {}),
        signal: controller.signal
      });
    } catch (error) {
      if (controller.signal.aborted) throw new RvApiError("timeout", `${path} timed out`);
      throw new RvApiError("network", `${path} unreachable`);
    } finally {
      clearTimeout(timer);
    }
    if (response.status === 401 || response.status === 403) {
      throw new RvApiError("unauthorized", `${path} rejected the session`);
    }
    if (!response.ok) {
      throw new RvApiError("http", `${path} answered ${response.status}`);
    }
    try {
      return await response.json();
    } catch (error) {
      throw new RvApiError("parse", `${path} returned invalid JSON`);
    }
  }
  async function searchAll(path, filter) {
    const rows = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const payload = await apiPost(path, { filter, pagination: { page, per_page: PAGE_SIZE } });
      const data = Array.isArray(payload?.data) ? payload.data : [];
      rows.push(...data);
      if (data.length < PAGE_SIZE) break;
      const total = Number(payload?.pagination?.total);
      if (Number.isFinite(total) && rows.length >= total) break;
    }
    return rows;
  }
  function chunk(list, size) {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }
  function text(value) {
    return typeof value === "string" && value.trim() ? value.trim() : null;
  }
  function isoOrNull(value) {
    if (typeof value !== "string" || !value) return null;
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString();
  }
  function composeShortName(group, subject) {
    const short = text(subject?.short_name);
    const full = text(subject?.name);
    const prefix = text(group?.shortName) || text(group?.name);
    if (!short) return full;
    if (!prefix) return full || short;
    const normalized = short.toLowerCase();
    const normalizedPrefix = prefix.toLowerCase();
    if (normalized === normalizedPrefix || normalized.startsWith(`${normalizedPrefix} `)) return short;
    return `${prefix} ${short}`;
  }
  async function fetchProgressPercentages(entities) {
    const byEntity = /* @__PURE__ */ new Map();
    for (const batch of chunk(entities, ID_CHUNK)) {
      let rows;
      try {
        rows = await apiPost("/users/v1/progress/entities", { entities: batch });
      } catch (error) {
        if (error instanceof RvApiError && error.kind === "unauthorized") throw error;
        return byEntity;
      }
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        const id = text(row?.entity_id);
        const value = Number(row?.progress_percentage);
        if (id && Number.isFinite(value)) byEntity.set(id, value);
      }
    }
    return byEntity;
  }
  async function collectSyncPayload() {
    if (!readAccessToken()) return null;
    const completedRows = await searchAll("/users/v1/questionbank/question_state/search", {
      withStatuses: ["complete"]
    });
    const completed = [];
    const subjectIds = /* @__PURE__ */ new Set();
    const subtopicSubject = /* @__PURE__ */ new Map();
    for (const row of completedRows) {
      const questionId = text(row?.question_id);
      if (!questionId) continue;
      const subjectId = text(row?.subject_id);
      const topicId = text(row?.topic_id);
      const subtopicId = text(row?.subtopic_id);
      completed.push({
        questionId,
        subjectId,
        topicId,
        subtopicId,
        completedAt: isoOrNull(row?.updated_at) || isoOrNull(row?.created_at)
      });
      if (subjectId) subjectIds.add(subjectId);
      if (subtopicId && subjectId && !subtopicSubject.has(subtopicId)) {
        subtopicSubject.set(subtopicId, subjectId);
      }
    }
    const quizRows = await searchAll("/users/v1/quiz/question_state/search", {});
    const quizCompleted = quizRows.reduce(
      (count, row) => row?.status === "complete" ? count + 1 : count,
      0
    );
    const flagRows = await searchAll("/users/v1/question_flag/search", { withFlagTypes: ["revisit"] });
    const revisitSet = /* @__PURE__ */ new Set();
    for (const row of flagRows) {
      const questionId = text(row?.question_id);
      if (questionId) revisitSet.add(questionId);
    }
    const [subjectRows, groupRows] = await Promise.all([
      searchAll("/content/v1/subjects/search", {}),
      searchAll("/content/v1/subject_groups/search", {})
    ]);
    const groupById = /* @__PURE__ */ new Map();
    for (const group of groupRows) {
      const id = text(group?.id);
      if (!id) continue;
      groupById.set(id, { slug: text(group?.slug), shortName: text(group?.short_name), name: text(group?.name) });
    }
    const subjects = {};
    const involvedSubjectIds = [];
    for (const subject of subjectRows) {
      const id = text(subject?.id);
      if (!id || !subjectIds.has(id)) continue;
      involvedSubjectIds.push(id);
      const group = groupById.get(text(subject?.subject_group_id)) ?? null;
      subjects[id] = {
        name: text(subject?.name),
        shortName: composeShortName(group, subject),
        slug: text(subject?.slug),
        groupSlug: group?.slug ?? null
      };
    }
    const topicRows = involvedSubjectIds.length ? await searchAll("/content/v1/topics/search", { withSubjectIds: involvedSubjectIds }) : [];
    const topics = /* @__PURE__ */ new Map();
    for (const topic of topicRows) {
      const id = text(topic?.id);
      if (!id) continue;
      topics.set(id, { name: text(topic?.name), slug: text(topic?.slug), subjectId: text(topic?.subject_id) });
    }
    const topicIds = [...topics.keys()];
    const subtopicRows = [];
    for (const batch of chunk(topicIds, ID_CHUNK)) {
      subtopicRows.push(...await searchAll("/content/v1/subtopics/search", { withTopicIds: batch }));
    }
    const neededSubtopicIds = new Set(subtopicSubject.keys());
    const subtopicMeta = /* @__PURE__ */ new Map();
    for (const subtopic of subtopicRows) {
      const id = text(subtopic?.id);
      if (!id || !neededSubtopicIds.has(id)) continue;
      const topicId = text(subtopic?.topic_id);
      const topic = topicId ? topics.get(topicId) : null;
      subtopicMeta.set(id, {
        name: text(subtopic?.name),
        slug: text(subtopic?.slug),
        topicId,
        topicName: topic?.name ?? null,
        topicSlug: topic?.slug ?? null,
        subjectId: topic?.subjectId ?? subtopicSubject.get(id) ?? null
      });
    }
    const progressEntities = [];
    for (const [subtopicId, meta] of subtopicMeta) {
      const subjectId = meta.subjectId || subtopicSubject.get(subtopicId);
      if (!subjectId) continue;
      progressEntities.push({
        subject_id: subjectId,
        entity_type: "questionbank_subtopic",
        entity_id: subtopicId
      });
    }
    const progressById = await fetchProgressPercentages(progressEntities);
    const subtopics = {};
    for (const [id, meta] of subtopicMeta) {
      const percentage = progressById.has(id) ? progressById.get(id) : null;
      subtopics[id] = { ...meta, progressPercentage: percentage };
    }
    return {
      type: "rvSync",
      syncedAt: (/* @__PURE__ */ new Date()).toISOString(),
      subjects,
      subtopics,
      completed,
      quizCompleted,
      revisitQuestionIds: [...revisitSet]
    };
  }

  // src/content/tracking/questions.js
  function createQuestionTracker({ send: send2, ui, onPathChange }) {
    let currentPageKey = getPageKey();
    let observedPath = window.location.pathname;
    let observer = null;
    let debounceTimer = null;
    let pollTimer = null;
    let lastRunAt = 0;
    let stopped = true;
    let paused = false;
    let syncing2 = false;
    let resyncQueued = false;
    let knownCompleted = null;
    let lastProgress = null;
    async function handleCompletion(entry) {
      const meta = getQuestionMeta(entry);
      const response = await send2({
        type: "questionCompleted",
        questionKey: entry.key,
        pageKey: currentPageKey,
        meta
      });
      if (!response?.ok) return false;
      if (!response.effects?.awaitRating) return true;
      try {
        ui.queueRatingPopup({
          questionKey: entry.key,
          meta,
          // RV's own right/wrong marking for multiple choice; null → the student self-reports.
          answer: readAnswerOutcome(entry),
          state: response.state,
          onSubmit: (rating) => {
            const event = {
              type: "rateQuestion",
              questionKey: entry.key,
              understood: rating?.understood === true,
              firstTry: rating?.firstTry === true
            };
            if (Number.isFinite(rating?.selfRating)) event.selfRating = rating.selfRating;
            send2(event).catch(() => {
            });
          },
          onSkip: () => {
          }
        });
      } catch (error) {
        console.warn("RV Gamifier: rating popup failed", error);
      }
      return true;
    }
    async function sync() {
      if (stopped || paused) return;
      if (syncing2) {
        resyncQueued = true;
        return;
      }
      syncing2 = true;
      lastRunAt = Date.now();
      try {
        const questions = collectQuestions(currentPageKey);
        if (questions.size === 0) {
          if (knownCompleted === null) knownCompleted = /* @__PURE__ */ new Set();
          return;
        }
        const completedEntries = [...questions.values()].filter((entry) => entry.completed);
        const completedKeys = completedEntries.map((entry) => entry.key);
        if (knownCompleted === null) {
          knownCompleted = new Set(completedKeys);
        } else {
          const newlyCompleted = completedEntries.filter((entry) => !knownCompleted.has(entry.key));
          const nextKnown = new Set(completedKeys);
          knownCompleted = nextKnown;
          for (const entry of newlyCompleted) {
            const delivered = await handleCompletion(entry);
            if (!delivered) nextKnown.delete(entry.key);
            if (stopped) return;
          }
        }
        const completed = completedKeys.length;
        const total = questions.size;
        if (lastProgress && lastProgress.completed === completed && lastProgress.total === total) return;
        lastProgress = { completed, total };
        const context = readPageContext();
        const skill = getSkillPayload(context);
        const event = { type: "pageProgress", pageKey: currentPageKey, completed, total };
        if (skill) event.skill = skill;
        await send2(event);
      } finally {
        syncing2 = false;
        if (resyncQueued && !stopped) {
          resyncQueued = false;
          sync().catch(() => {
          });
        }
      }
    }
    function runSync2() {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      sync().catch((error) => console.warn("RV Gamifier: question sync failed", error));
    }
    function scheduleSync() {
      if (stopped || paused) return;
      if (Date.now() - lastRunAt >= QUESTION_SYNC_MAX_WAIT_MS) {
        runSync2();
        return;
      }
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(runSync2, QUESTION_SYNC_DEBOUNCE_MS);
    }
    async function checkPathChange() {
      const path = window.location.pathname;
      if (path === observedPath) return false;
      observedPath = path;
      const nextPageKey = getPageKey();
      if (nextPageKey === currentPageKey) return false;
      const previousPageKey = currentPageKey;
      currentPageKey = nextPageKey;
      knownCompleted = null;
      lastProgress = null;
      resetPageContext();
      if (typeof onPathChange === "function") {
        await onPathChange({ previousPageKey, pageKey: nextPageKey });
      }
      return true;
    }
    function start() {
      if (!stopped) return;
      stopped = false;
      paused = false;
      observer = new MutationObserver(scheduleSync);
      observer.observe(document.body ?? document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-testid", "data-analytics-attrs"]
      });
      pollTimer = window.setInterval(() => {
        checkPathChange().then(() => runSync2()).catch((error) => console.warn("RV Gamifier: question poll failed", error));
      }, QUESTION_POLL_INTERVAL_MS);
      runSync2();
    }
    function pause() {
      paused = true;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
        debounceTimer = null;
      }
    }
    function resume() {
      if (stopped) return;
      paused = false;
      runSync2();
    }
    function stop() {
      stopped = true;
      paused = false;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    }
    return { start, stop, pause, resume, syncNow: runSync2, getPageKey: () => currentPageKey };
  }

  // src/content/tracking/time.js
  function createTimeTracker({ send: send2, pageKey }) {
    let currentPageKey = pageKey;
    let pendingMs = 0;
    let lastTick = Date.now();
    let lastInputAt = Date.now();
    let accruing = document.visibilityState === "visible";
    let suspended = false;
    let stopped = false;
    let flushTimer = null;
    const markActivity = () => {
      lastInputAt = Date.now();
    };
    function collect() {
      const now = Date.now();
      const since = lastTick;
      lastTick = now;
      if (stopped || suspended || !accruing) return;
      const idleBoundary = lastInputAt + IDLE_TIMEOUT_MS;
      if (since >= idleBoundary) return;
      let delta = Math.min(now, idleBoundary) - since;
      if (!Number.isFinite(delta) || delta <= 0) return;
      if (delta > MAX_TIME_DELTA_MS) delta = MAX_TIME_DELTA_MS;
      pendingMs += delta;
    }
    async function flush({ force = false } = {}) {
      collect();
      if (pendingMs <= 0) return;
      if (pendingMs < MIN_FLUSH_MS && !force) return;
      const targetPageKey = currentPageKey;
      while (pendingMs > 0) {
        const elapsedMs = Math.min(Math.round(pendingMs), MAX_TIME_DELTA_MS);
        pendingMs -= elapsedMs;
        if (elapsedMs <= 0) break;
        await send2({ type: "time", pageKey: targetPageKey, elapsedMs });
      }
      pendingMs = 0;
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        lastTick = Date.now();
        lastInputAt = Date.now();
        accruing = true;
        return;
      }
      collect();
      accruing = false;
      flush({ force: true }).catch(() => {
      });
    };
    function start() {
      if (flushTimer !== null) return;
      lastTick = Date.now();
      lastInputAt = Date.now();
      accruing = document.visibilityState === "visible";
      for (const eventName of ACTIVITY_EVENTS) {
        window.addEventListener(eventName, markActivity, { passive: true, capture: true });
      }
      document.addEventListener("visibilitychange", handleVisibilityChange);
      flushTimer = window.setInterval(() => {
        flush().catch(() => {
        });
      }, SESSION_FLUSH_INTERVAL_MS);
    }
    async function setPageKey(nextPageKey) {
      if (nextPageKey === currentPageKey) return;
      await flush({ force: true });
      currentPageKey = nextPageKey;
      lastTick = Date.now();
    }
    function pause() {
      collect();
      suspended = true;
    }
    function resume() {
      suspended = false;
      lastTick = Date.now();
      lastInputAt = Date.now();
      accruing = document.visibilityState === "visible";
    }
    function stop() {
      stopped = true;
      if (flushTimer !== null) {
        window.clearInterval(flushTimer);
        flushTimer = null;
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, markActivity, { capture: true });
      }
    }
    return { start, stop, flush, pause, resume, setPageKey, getPageKey: () => currentPageKey };
  }

  // src/content/ui/index.js
  var ui_exports = {};
  __export(ui_exports, {
    attachStyles: () => attachStyles2,
    presentEffects: () => presentEffects,
    queueRatingPopup: () => queueRatingPopup2,
    removeBadge: () => removeBadge2,
    renderBadge: () => renderBadge2,
    showWelcome: () => showWelcome2,
    teardownUI: () => teardownUI
  });

  // src/content/ui/styles.js
  var STYLE_ID = "rv-gamifier-panel-style";
  var CSS = `
    /* \u2500\u2500 Badge \u2500\u2500 */
    #rv-gamifier-badge {
      position: fixed;
      bottom: 16px;
      right: 16px;
      z-index: 2147483647;
      padding: 10px 12px;
      border-radius: 999px;
      background: rgba(17, 24, 39, 0.94);
      color: #ffffff;
      font-family: system-ui, sans-serif;
      font-size: 12px;
      line-height: 1;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
      pointer-events: none;
    }

    /* \u2500\u2500 Glass toast \u2500\u2500 */
    .rv-glass-toast {
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 2147483646;
      font-family: system-ui, sans-serif;
      pointer-events: none;
    }
    .rv-glass-toast__card {
      width: min(360px, calc(100vw - 40px));
      border-radius: 24px;
      color: #ecfeff;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(8, 47, 73, 0.88), rgba(15, 118, 110, 0.72));
      box-shadow:
        0 18px 42px rgba(2, 6, 23, 0.28),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.22);
      padding: 16px 16px 14px;
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      overflow: hidden;
      transform-origin: top right;
      opacity: 0;
      position: relative;
      will-change: transform, opacity, filter;
    }
    .rv-glass-toast__header {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 12px;
      position: relative;
      z-index: 1;
    }
    .rv-glass-toast__eyebrow {
      margin: 0 0 4px;
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(236, 254, 255, 0.78);
      font-weight: 700;
    }
    .rv-glass-toast h2 {
      margin: 0;
      font-size: 18px;
      line-height: 1.15;
      color: #ffffff;
    }
    .rv-glass-toast__close {
      border: 0;
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      border-radius: 999px;
      width: 32px;
      height: 32px;
      cursor: pointer;
      font-size: 20px;
      line-height: 1;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
      pointer-events: auto;
      flex-shrink: 0;
    }
    .rv-glass-toast__lede {
      margin: 12px 0 14px;
      color: rgba(226, 232, 240, 0.92);
      font-size: 13px;
      line-height: 1.45;
      position: relative;
      z-index: 1;
      min-height: 19px;
    }
    .rv-glass-toast__grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
      gap: 10px;
      position: relative;
      z-index: 1;
    }
    .rv-glass-toast__grid:empty { display: none; }
    .rv-glass-toast__metric {
      padding: 10px;
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.12);
    }
    .rv-glass-toast__metric span {
      display: block;
      font-size: 11px;
      color: rgba(226, 232, 240, 0.75);
      margin-bottom: 6px;
    }
    .rv-glass-toast__metric strong {
      font-size: 18px;
      color: #ffffff;
    }
    .rv-glass-toast__shine {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at top left, rgba(255, 255, 255, 0.36), transparent 28%),
        radial-gradient(circle at bottom right, rgba(255, 255, 255, 0.12), transparent 35%);
      pointer-events: none;
    }
    .rv-glass-toast--teal .rv-glass-toast__card {
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(8, 47, 73, 0.88), rgba(15, 118, 110, 0.72));
    }
    .rv-glass-toast--amber .rv-glass-toast__card {
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(92, 40, 0, 0.88), rgba(245, 158, 11, 0.72));
      box-shadow:
        0 20px 48px rgba(120, 53, 15, 0.3),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
    }
    .rv-glass-toast--violet .rv-glass-toast__card {
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(49, 10, 101, 0.9), rgba(139, 92, 246, 0.72));
      box-shadow:
        0 20px 48px rgba(76, 29, 149, 0.32),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
    }
    .rv-glass-toast--enter .rv-glass-toast__card {
      animation: rv-glass-toast-enter 540ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .rv-glass-toast--exit .rv-glass-toast__card {
      animation: rv-glass-toast-exit 320ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }
    @keyframes rv-glass-toast-enter {
      0% {
        opacity: 0;
        transform: translate3d(24px, -18px, 0) scale(0.9) rotate(2deg);
        filter: blur(8px);
      }
      60% {
        opacity: 1;
        transform: translate3d(0, 2px, 0) scale(1.015) rotate(0deg);
        filter: blur(0);
      }
      100% {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
        filter: blur(0);
      }
    }
    @keyframes rv-glass-toast-exit {
      0% {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
        filter: blur(0);
      }
      100% {
        opacity: 0;
        transform: translate3d(18px, -10px, 0) scale(0.94);
        filter: blur(6px);
      }
    }

    /* \u2500\u2500 Level-up \u2500\u2500 */
    @keyframes rv-levelup-badge-pulse {
      0%   { box-shadow: 0 0 0 0 rgba(234, 179, 8, 0.85); transform: scale(1); }
      30%  { box-shadow: 0 0 0 10px rgba(234, 179, 8, 0.4); transform: scale(1.18); }
      60%  { box-shadow: 0 0 0 20px rgba(234, 179, 8, 0); transform: scale(1.08); }
      100% { box-shadow: 0 0 0 0 rgba(234, 179, 8, 0); transform: scale(1); }
    }
    .rv-levelup-badge-pulse {
      animation: rv-levelup-badge-pulse 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    #rv-levelup-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(2, 6, 23, 0.72);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      font-family: system-ui, sans-serif;
      opacity: 0;
      animation: rv-overlay-fade-in 400ms ease forwards;
    }
    @keyframes rv-overlay-fade-in {
      to { opacity: 1; }
    }
    .rv-levelup-overlay__card {
      position: relative;
      width: min(420px, calc(100vw - 40px));
      max-height: 94vh;
      overflow: hidden;
      border-radius: 28px;
      color: #fefce8;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.26), rgba(255, 255, 255, 0.04)),
        linear-gradient(160deg, rgba(60, 30, 0, 0.96), rgba(161, 98, 7, 0.88));
      box-shadow:
        0 32px 72px rgba(100, 60, 0, 0.5),
        0 0 0 1px rgba(234, 179, 8, 0.4),
        inset 0 1px 0 rgba(255, 255, 255, 0.3);
      border: 1px solid rgba(234, 179, 8, 0.3);
      padding: 36px 32px 28px;
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      text-align: center;
      transform: scale(0.82) translateY(20px);
      animation: rv-overlay-card-in 560ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    @keyframes rv-overlay-card-in {
      to { transform: scale(1) translateY(0); }
    }
    .rv-levelup-overlay__shine {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at top left, rgba(255, 255, 255, 0.38), transparent 30%),
        radial-gradient(circle at bottom right, rgba(255, 220, 50, 0.18), transparent 38%);
      pointer-events: none;
    }
    .rv-levelup-overlay__particles {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .rv-levelup-overlay__particle {
      position: absolute;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #fbbf24;
      bottom: 20%;
      animation: rv-particle-burst var(--dur, 900ms) cubic-bezier(0.25, 0.46, 0.45, 0.94) var(--delay, 0ms) forwards;
      opacity: 0;
    }
    @keyframes rv-particle-burst {
      0%   { opacity: 1; transform: translate(0, 0) scale(1); }
      100% { opacity: 0; transform: translate(var(--tx, 0px), var(--ty, -120px)) scale(0.3); }
    }
    .rv-levelup-overlay__eyebrow {
      margin: 0 0 8px;
      font-size: 11px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: rgba(254, 240, 138, 0.82);
      font-weight: 700;
      position: relative;
      z-index: 1;
    }
    .rv-levelup-overlay__level-num {
      display: block;
      font-size: 88px;
      font-weight: 900;
      line-height: 1;
      color: #fef08a;
      text-shadow: 0 0 40px rgba(250, 204, 21, 0.6), 0 4px 16px rgba(0, 0, 0, 0.4);
      position: relative;
      z-index: 1;
      animation: rv-num-pop 600ms cubic-bezier(0.16, 1, 0.3, 1) 200ms both;
    }
    @keyframes rv-num-pop {
      0%   { transform: scale(0.5); opacity: 0; }
      60%  { transform: scale(1.1); opacity: 1; }
      100% { transform: scale(1); }
    }
    .rv-levelup-overlay__label {
      font-size: 13px;
      color: rgba(254, 240, 138, 0.7);
      margin: 0 0 8px;
      position: relative;
      z-index: 1;
    }
    .rv-levelup-overlay__title {
      font-size: 22px;
      font-weight: 700;
      color: #ffffff;
      margin: 0 0 24px;
      position: relative;
      z-index: 1;
    }
    .rv-levelup-overlay__dismiss {
      position: relative;
      z-index: 1;
      border: 1px solid rgba(234, 179, 8, 0.5);
      background: rgba(234, 179, 8, 0.18);
      color: #fef08a;
      border-radius: 999px;
      padding: 10px 28px;
      font-size: 14px;
      font-weight: 600;
      font-family: inherit;
      cursor: pointer;
      letter-spacing: 0.04em;
      transition: background 180ms, transform 100ms;
    }
    .rv-levelup-overlay__dismiss:hover {
      background: rgba(234, 179, 8, 0.32);
      transform: scale(1.04);
    }

    /* \u2500\u2500 Rating popup \u2500\u2500 */
    #rv-difficulty-popup {
      position: fixed;
      inset: 0;
      z-index: 2147483646;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: rgba(2, 6, 23, 0.55);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      font-family: system-ui, sans-serif;
    }
    .rv-diff__card {
      position: relative;
      width: min(400px, calc(100vw - 40px));
      max-height: calc(100vh - 32px);
      overflow-y: auto;
      border-radius: 24px;
      color: #ecfeff;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(8, 47, 73, 0.92), rgba(15, 118, 110, 0.80));
      box-shadow:
        0 24px 56px rgba(2, 6, 23, 0.36),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.22);
      padding: 20px 20px 18px;
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      will-change: transform, opacity, filter;
      outline: none;
    }
    .rv-diff__shine {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      background:
        radial-gradient(circle at top left, rgba(255, 255, 255, 0.32), transparent 30%),
        radial-gradient(circle at bottom right, rgba(255, 255, 255, 0.10), transparent 36%);
      pointer-events: none;
    }
    .rv-diff__header {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 12px;
      position: relative;
      z-index: 1;
    }
    .rv-diff__eyebrow {
      margin: 0 0 4px;
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(236, 254, 255, 0.78);
      font-weight: 700;
    }
    .rv-diff__header h2 {
      margin: 0;
      font-size: 18px;
      line-height: 1.15;
      color: #ffffff;
    }
    .rv-diff__close {
      border: 0;
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      border-radius: 999px;
      width: 32px;
      height: 32px;
      cursor: pointer;
      font-size: 20px;
      line-height: 1;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
      flex-shrink: 0;
    }
    .rv-diff__chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 14px 0 0;
      position: relative;
      z-index: 1;
    }
    .rv-diff__chip {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      padding: 5px 10px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(255, 255, 255, 0.08);
      color: rgba(226, 232, 240, 0.86);
      white-space: nowrap;
    }
    .rv-diff__chip--easy {
      color: #86efac;
      border-color: rgba(134, 239, 172, 0.45);
      background: rgba(34, 197, 94, 0.14);
    }
    .rv-diff__chip--medium {
      color: #fcd34d;
      border-color: rgba(252, 211, 77, 0.45);
      background: rgba(245, 158, 11, 0.14);
    }
    .rv-diff__chip--hard {
      color: #fca5a5;
      border-color: rgba(252, 165, 165, 0.45);
      background: rgba(239, 68, 68, 0.16);
    }
    .rv-diff__chip--ref {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: 0.04em;
      color: rgba(165, 243, 252, 0.92);
      border-color: rgba(103, 232, 249, 0.32);
      background: rgba(8, 145, 178, 0.18);
    }
    .rv-diff__lede {
      margin: 14px 0 12px;
      color: rgba(226, 232, 240, 0.88);
      font-size: 13px;
      line-height: 1.45;
      position: relative;
      z-index: 1;
    }
    .rv-diff__val-display {
      display: flex;
      align-items: baseline;
      justify-content: center;
      gap: 4px;
      margin-bottom: 10px;
      position: relative;
      z-index: 1;
    }
    .rv-diff__val {
      font-size: 42px;
      font-weight: 800;
      color: #4ade80;
      line-height: 1;
      letter-spacing: -0.04em;
      transition: color 220ms ease;
    }
    .rv-diff__val-label {
      font-size: 16px;
      color: rgba(226, 232, 240, 0.5);
      font-weight: 500;
    }
    .rv-diff__slider-row {
      position: relative;
      z-index: 1;
    }
    .rv-diff__slider {
      width: 100%;
      display: block;
      -webkit-appearance: none;
      appearance: none;
      height: 6px;
      border-radius: 999px;
      background: linear-gradient(to right, var(--rv-diff-fill, #4ade80) 0%, var(--rv-diff-fill, #4ade80) var(--rv-diff-pct, 50%), rgba(255, 255, 255, 0.22) var(--rv-diff-pct, 50%), rgba(255, 255, 255, 0.22) 100%);
      transition: background 180ms ease;
      outline-offset: 6px;
      cursor: pointer;
    }
    .rv-diff__slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 2px 8px rgba(2, 6, 23, 0.32);
      cursor: grab;
    }
    .rv-diff__slider::-moz-range-thumb {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: none;
      background: #ffffff;
      box-shadow: 0 2px 8px rgba(2, 6, 23, 0.32);
      cursor: grab;
    }
    .rv-diff__toggles {
      display: grid;
      gap: 8px;
      margin: 14px 0 10px;
      position: relative;
      z-index: 1;
    }
    .rv-diff__toggle {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 10px 14px;
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.06);
      color: rgba(226, 232, 240, 0.72);
      font-size: 13px;
      font-family: inherit;
      cursor: pointer;
      text-align: left;
      transition: border-color 200ms ease, background 200ms ease, color 200ms ease;
    }
    .rv-diff__toggle--on {
      border-color: rgba(52, 211, 153, 0.6);
      background: rgba(52, 211, 153, 0.1);
      color: #ffffff;
      box-shadow: 0 0 14px rgba(52, 211, 153, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.12);
    }
    .rv-diff__toggle-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 1.5px solid rgba(255, 255, 255, 0.3);
      background: transparent;
      flex-shrink: 0;
      transition: background 200ms ease, border-color 200ms ease, box-shadow 200ms ease;
    }
    .rv-diff__toggle--on .rv-diff__toggle-dot {
      background: #34d399;
      border-color: #34d399;
      box-shadow: 0 0 6px rgba(52, 211, 153, 0.7);
    }
    .rv-diff__verdict {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 14px;
      border: 1px solid rgba(52, 211, 153, 0.45);
      background: rgba(52, 211, 153, 0.1);
      color: rgba(236, 253, 245, 0.92);
      font-size: 13px;
    }
    .rv-diff__verdict strong { font-weight: 700; color: #ffffff; }
    .rv-diff__verdict-mark {
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #34d399;
      color: #022c22;
      font-size: 11px;
      font-weight: 800;
      flex-shrink: 0;
    }
    .rv-diff__verdict--wrong {
      border-color: rgba(248, 113, 113, 0.45);
      background: rgba(248, 113, 113, 0.1);
      color: rgba(254, 242, 242, 0.92);
    }
    .rv-diff__verdict--wrong .rv-diff__verdict-mark {
      background: #f87171;
      color: #450a0a;
    }
    .rv-diff__xp-preview {
      text-align: center;
      font-size: 13px;
      color: rgba(226, 232, 240, 0.6);
      margin-bottom: 14px;
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
    }
    .rv-diff__xp-row {
      display: flex;
      align-items: center;
      gap: 3px;
    }
    .rv-diff__xp-formula {
      font-size: 11px;
      color: rgba(226, 232, 240, 0.42);
      letter-spacing: 0.02em;
      min-height: 14px;
    }
    .rv-diff__xp-label {
      font-size: 13px;
      color: rgba(226, 232, 240, 0.6);
      line-height: 1;
    }
    .rv-diff__xp-val {
      display: inline-block;
      font-weight: 700;
      color: #34d399;
      font-size: 18px;
      line-height: 1;
      transform-origin: center;
      margin: 0 2px;
    }
    .rv-diff__xp-val.rv-diff__xp-pop {
      animation: rv-diff-xp-pop 320ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes rv-diff-xp-pop {
      0%   { transform: scale(1); }
      35%  { transform: scale(1.5); }
      100% { transform: scale(1); }
    }
    .rv-diff__actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      position: relative;
      z-index: 1;
    }
    .rv-diff__submit {
      padding: 9px 20px;
      border-radius: 999px;
      border: 0;
      background: rgba(255, 255, 255, 0.92);
      color: #082f49;
      font-size: 13px;
      font-weight: 700;
      font-family: inherit;
      cursor: pointer;
    }
    .rv-diff__skip {
      padding: 9px 16px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.28);
      background: transparent;
      color: rgba(226, 232, 240, 0.78);
      font-size: 13px;
      font-family: inherit;
      cursor: pointer;
    }
    .rv-diff__queue {
      margin: 10px 0 0;
      text-align: center;
      font-size: 11px;
      color: rgba(226, 232, 240, 0.45);
      position: relative;
      z-index: 1;
    }
    #rv-difficulty-popup.rv-diff--enter .rv-diff__card {
      animation: rv-diff-enter 480ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    #rv-difficulty-popup.rv-diff--exit .rv-diff__card {
      animation: rv-diff-exit 280ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }
    @keyframes rv-diff-enter {
      0%   { opacity: 0; transform: scale(0.88); filter: blur(6px); }
      60%  { opacity: 1; transform: scale(1.02); filter: blur(0); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes rv-diff-exit {
      0%   { opacity: 1; transform: scale(1); filter: blur(0); }
      100% { opacity: 0; transform: scale(0.92); filter: blur(4px); }
    }

    /* \u2500\u2500 Welcome screen \u2500\u2500 */
    #rv-welcome {
      position: fixed;
      inset: 0;
      z-index: 2147483645;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: radial-gradient(circle at 50% 46%, rgba(7, 30, 40, 0.7), rgba(2, 9, 16, 0.9) 70%);
      backdrop-filter: blur(18px) saturate(130%);
      -webkit-backdrop-filter: blur(18px) saturate(130%);
      opacity: 0;
      transition: opacity 420ms ease;
      font-family: system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      overflow-y: auto;
    }
    #rv-welcome.rv-wc--enter { opacity: 1; }
    #rv-welcome.rv-wc--exit  { opacity: 0; }
    .rv-wc__card {
      position: relative;
      width: min(860px, calc(100vw - 32px), calc(96vh - 32px));
      height: min(860px, calc(100vw - 32px), calc(96vh - 32px));
      overflow: visible;
      border-radius: 50%;
      border: 1px solid rgba(153, 246, 228, 0.14);
      background:
        radial-gradient(circle at 50% 50%, rgba(94, 234, 212, 0.09), transparent 44%),
        radial-gradient(ellipse at 28% 8%, rgba(255, 255, 255, 0.08), transparent 40%),
        linear-gradient(180deg, #0c1f2a, #06131c);
      box-shadow:
        0 50px 120px rgba(1, 14, 22, 0.75),
        0 0 0 12px rgba(94, 234, 212, 0.025),
        inset 0 1px 0 rgba(255, 255, 255, 0.12),
        inset 0 -40px 80px rgba(1, 10, 16, 0.45);
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      transform: scale(0.9) translateY(24px);
      transition:
        transform 560ms cubic-bezier(0.16, 1, 0.3, 1),
        opacity 420ms ease;
      outline: none;
    }
    #rv-welcome.rv-wc--enter .rv-wc__card {
      opacity: 1;
      transform: scale(1) translateY(0);
    }
    #rv-welcome.rv-wc--exit .rv-wc__card {
      opacity: 0;
      transform: scale(0.94) translateY(12px);
    }
    .rv-wc__blob {
      position: absolute;
      border-radius: 50%;
      filter: blur(60px);
      pointer-events: none;
      will-change: transform, opacity;
    }
    .rv-wc__blob--a {
      width: 260px;
      height: 260px;
      background: rgba(45, 212, 191, 0.12);
      top: -80px;
      left: -60px;
      animation: rv-wc-blob-a 18s ease-in-out infinite;
    }
    .rv-wc__blob--b {
      width: 220px;
      height: 220px;
      background: rgba(94, 234, 212, 0.08);
      bottom: -60px;
      right: -40px;
      animation: rv-wc-blob-b 22s ease-in-out infinite;
    }
    @keyframes rv-wc-blob-a {
      0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.8; }
      40%  { transform: translate(80px, 60px) scale(1.15); opacity: 1; }
      70%  { transform: translate(140px, 120px) scale(0.9); opacity: 0.6; }
    }
    @keyframes rv-wc-blob-b {
      0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.7; }
      35%  { transform: translate(-70px, -50px) scale(1.2); opacity: 1; }
      65%  { transform: translate(-30px, -100px) scale(0.85); opacity: 0.5; }
    }
    /* The circle the bubbles sit on: inset = bubble radius (60) + gutter (10), see orbitRadius. */
    .rv-wc__orbit {
      position: absolute;
      inset: 70px;
      border-radius: 50%;
      border: 1px dashed rgba(153, 246, 228, 0.14);
      pointer-events: none;
      animation: rv-wc-orbit-spin 240s linear infinite;
    }
    @keyframes rv-wc-orbit-spin {
      to { transform: rotate(360deg); }
    }
    .rv-wc__orbital {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1;
    }
    .rv-wc__center-top {
      position: absolute;
      top: 9.5%;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      max-width: 380px;
      z-index: 2;
      white-space: nowrap;
    }
    .rv-wc__clock {
      padding: 5px 13px;
      border-radius: 999px;
      border: 1px solid rgba(94, 234, 212, 0.24);
      background: rgba(94, 234, 212, 0.07);
      color: #5eead4;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.16em;
      line-height: 1;
    }
    .rv-wc__colon {
      animation: rv-wc-blink 2s steps(1, end) infinite;
    }
    @keyframes rv-wc-blink {
      50% { opacity: 0.25; }
    }
    .rv-wc__hero {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 27px;
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.2;
      color: rgba(226, 232, 240, 0.66);
    }
    .rv-wc__hero-name { color: #f8fafc; }

    /* Centre piece: level ring over the dimmed ASCII texture. */
    .rv-wc__core {
      position: relative;
      width: 304px;
      height: 304px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: radial-gradient(circle, rgba(6, 19, 28, 0.2), rgba(6, 19, 28, 0.75) 72%);
      box-shadow: inset 0 0 60px rgba(94, 234, 212, 0.06);
    }
    .rv-wc__ascii {
      position: absolute;
      inset: 0;
      margin: 0;
      display: grid;
      place-content: center;
      overflow: hidden;
      border-radius: 50%;
      font-family: "Courier New", Courier, monospace;
      font-size: 9.5px;
      line-height: 1.28;
      letter-spacing: 0;
      white-space: pre;
      text-align: left;
      color: #5eead4;
      opacity: 0.2;
      user-select: none;
      pointer-events: none;
      -webkit-mask-image: radial-gradient(circle, #000 34%, transparent 70%);
      mask-image: radial-gradient(circle, #000 34%, transparent 70%);
    }
    .rv-wc__ring {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transform: rotate(-90deg);
      overflow: visible;
    }
    .rv-wc__ring-track,
    .rv-wc__ring-fill {
      fill: none;
      stroke-width: 3;
    }
    .rv-wc__ring-track { stroke: rgba(255, 255, 255, 0.08); }
    .rv-wc__ring-fill {
      stroke: #5eead4;
      stroke-linecap: round;
      stroke-dasharray: 100 100;
      stroke-dashoffset: 100;
      filter: drop-shadow(0 0 3px rgba(94, 234, 212, 0.55));
      transition: stroke-dashoffset 1200ms cubic-bezier(0.16, 1, 0.3, 1) 300ms;
    }
    #rv-welcome.rv-wc--enter .rv-wc__ring-fill {
      stroke-dashoffset: calc(100 - var(--rv-wc-progress, 0));
    }
    .rv-wc__core-text {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      max-width: 230px;
    }
    .rv-wc__core-label {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.24em;
      text-indent: 0.24em;
      text-transform: uppercase;
      color: rgba(203, 213, 225, 0.55);
    }
    .rv-wc__core-level {
      font-size: 104px;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.05em;
      color: #f8fafc;
      text-shadow: 0 8px 36px rgba(94, 234, 212, 0.28);
    }
    .rv-wc__core-sub {
      margin-top: 8px;
      font-size: 12px;
      font-weight: 500;
      color: rgba(203, 213, 225, 0.6);
    }
    .rv-wc__hero-title {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 19px;
      font-weight: 700;
      letter-spacing: -0.01em;
      line-height: 1.3;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      -webkit-background-clip: text;
      background: linear-gradient(135deg, #99f6e4, #5eead4);
    }
    .rv-wc__hero-title--bronze {
      background: linear-gradient(135deg, #cd7f32, #e8a96a);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    }
    .rv-wc__hero-title--silver {
      background: linear-gradient(135deg, #c0c0c0, #e8edf0);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    }
    .rv-wc__hero-title--gold {
      background: linear-gradient(135deg, #ffe27a, #ffc94d);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      filter: drop-shadow(0 0 6px rgba(255, 210, 80, 0.55));
    }
    .rv-wc__hero-title--platinum {
      background: linear-gradient(135deg, #bae6fd, #93c5fd, #dbeafe, #bae6fd);
      background-size: 200% auto;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rv-wc-shimmer-ice 3.4s linear infinite;
    }
    .rv-wc__hero-title--diamond {
      background: linear-gradient(135deg, #a5f3fc, #e0f2fe, #67e8f9, #a5f3fc);
      background-size: 200% auto;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rv-wc-shimmer-ice 4s linear infinite;
    }
    .rv-wc__hero-title--grandmaster {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 24px;
      background: linear-gradient(135deg, #22d3ee, #818cf8, #22d3ee);
      background-size: 200% auto;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rv-wc-shimmer-ice 4.8s linear infinite;
    }
    @keyframes rv-wc-shimmer-ice {
      0%   { background-position: 0% center; }
      100% { background-position: 200% center; }
    }

    .rv-wc__bubbles {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .rv-wc__bubble {
      position: absolute;
      top: 50%;
      left: 50%;
      margin-top: -60px;
      margin-left: -60px;
      width: 120px;
      height: 120px;
      padding: 12px;
      box-sizing: border-box;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.1);
      background:
        radial-gradient(circle at 30% 18%, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.02) 62%),
        #0b1f2a;
      box-shadow:
        0 16px 32px rgba(1, 14, 22, 0.6),
        inset 0 1px 0 rgba(255, 255, 255, 0.16);
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      cursor: default;
      opacity: 0;
      transform: translate(var(--rv-wc-x, 0), var(--rv-wc-y, 0)) scale(0.6);
      transition:
        transform 640ms cubic-bezier(0.16, 1, 0.3, 1),
        opacity 380ms ease;
      transition-delay: calc(140ms + var(--rv-wc-i, 0) * 55ms);
    }
    #rv-welcome.rv-wc--enter .rv-wc__bubble {
      opacity: 1;
      transform: translate(var(--rv-wc-x, 0), var(--rv-wc-y, 0)) scale(1);
    }
    #rv-welcome.rv-wc--exit .rv-wc__bubble { transition-delay: 0ms; }
    .rv-wc__bubble-label {
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-indent: 0.16em;
      text-transform: uppercase;
      color: #5eead4;
      opacity: 0.8;
    }
    .rv-wc__bubble-value {
      max-width: 100%;
      font-size: 21px;
      font-weight: 800;
      color: #f8fafc;
      letter-spacing: -0.025em;
      line-height: 1.1;
      overflow-wrap: break-word;
      text-wrap: balance;
    }
    .rv-wc__bubble-value--long {
      font-size: 15px;
      letter-spacing: -0.01em;
      line-height: 1.15;
    }
    .rv-wc__bubble-sub {
      font-style: normal;
      font-size: 10.5px;
      color: rgba(203, 213, 225, 0.55);
      line-height: 1.3;
    }
    .rv-wc__actions {
      position: absolute;
      bottom: 6.5%;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      white-space: nowrap;
    }
    .rv-wc__dismiss {
      padding: 13px 34px;
      border-radius: 999px;
      border: 0;
      background: #f1f5f9;
      color: #06202b;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      letter-spacing: -0.01em;
      box-shadow:
        0 12px 30px rgba(94, 234, 212, 0.16),
        inset 0 -2px 0 rgba(6, 32, 43, 0.14);
      transition: transform 160ms ease, background 160ms ease, box-shadow 160ms ease;
      font-family: inherit;
    }
    .rv-wc__dismiss:hover {
      background: #ffffff;
      transform: translateY(-2px);
      box-shadow:
        0 16px 36px rgba(94, 234, 212, 0.26),
        inset 0 -2px 0 rgba(6, 32, 43, 0.14);
    }
    .rv-wc__dismiss:active { transform: translateY(0) scale(0.98); }
    .rv-wc__disable {
      padding: 2px 4px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: rgba(203, 213, 225, 0.5);
      font-size: 12px;
      font-weight: 500;
      text-decoration: underline;
      text-decoration-color: rgba(203, 213, 225, 0.25);
      text-underline-offset: 3px;
      cursor: pointer;
      font-family: inherit;
      transition: color 160ms ease, text-decoration-color 160ms ease;
    }
    .rv-wc__disable:hover {
      color: rgba(241, 245, 249, 0.9);
      text-decoration-color: rgba(241, 245, 249, 0.6);
    }
    .rv-wc__dismiss:focus-visible,
    .rv-wc__disable:focus-visible {
      outline: 2px solid #5eead4;
      outline-offset: 3px;
    }

    /* Compact welcome: the orbit does not fit \u2014 stack it. */
    @media (max-width: 860px), (max-height: 860px) {
      #rv-welcome { align-items: flex-start; }
      .rv-wc__card {
        width: min(520px, calc(100vw - 24px));
        height: auto;
        max-height: none;
        flex-direction: column;
        gap: 20px;
        border-radius: 32px;
        padding: 26px 20px 22px;
        margin: auto;
      }
      .rv-wc__orbit { display: none; }
      .rv-wc__orbital {
        flex-direction: column;
        gap: 18px;
        height: auto;
      }
      .rv-wc__center-top {
        position: static;
        transform: none;
        white-space: normal;
      }
      .rv-wc__hero { font-size: 22px; }
      .rv-wc__core {
        width: 196px;
        height: 196px;
      }
      .rv-wc__ascii { display: none; }
      .rv-wc__core-level { font-size: 64px; }
      .rv-wc__hero-title { font-size: 16px; }
      .rv-wc__core-sub { margin-top: 4px; font-size: 11px; }
      .rv-wc__bubbles {
        position: static;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
        width: 100%;
      }
      .rv-wc__bubble,
      #rv-welcome.rv-wc--enter .rv-wc__bubble {
        position: static;
        transform: none;
        margin: 0;
        width: auto;
        height: auto;
        min-height: 78px;
        border-radius: 18px;
        padding: 10px 8px;
      }
      .rv-wc__actions {
        position: static;
        transform: none;
        white-space: normal;
      }
    }
    @media (max-width: 420px) {
      .rv-wc__hero { font-size: 19px; }
      .rv-wc__bubbles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .rv-diff__card { padding: 16px 14px 14px; }
      .rv-levelup-overlay__level-num { font-size: 64px; }
    }

    @media (prefers-reduced-motion: reduce) {
      #rv-levelup-overlay, #rv-levelup-overlay *,
      #rv-difficulty-popup, #rv-difficulty-popup *,
      #rv-welcome, #rv-welcome *,
      .rv-glass-toast, .rv-glass-toast *,
      #rv-gamifier-badge {
        animation: none !important;
        transition: none !important;
      }
      #rv-welcome,
      #rv-levelup-overlay,
      .rv-wc__card,
      .rv-glass-toast__card,
      .rv-levelup-overlay__card,
      .rv-levelup-overlay__level-num {
        opacity: 1 !important;
        transform: none !important;
      }
      #rv-welcome.rv-wc--exit,
      #rv-welcome.rv-wc--exit .rv-wc__card {
        opacity: 0 !important;
      }
      .rv-levelup-overlay__particles { display: none !important; }
    }
`;
  function attachStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.documentElement.appendChild(style);
  }
  function removeStyles() {
    document.getElementById(STYLE_ID)?.remove();
  }
  function prefersReducedMotion() {
    try {
      return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    } catch {
      return false;
    }
  }

  // src/content/ui/badge.js
  var BADGE_ID = "rv-gamifier-badge";
  var PULSE_CLASS = "rv-levelup-badge-pulse";
  var pulseTimer = null;
  function renderBadge() {
    if (document.getElementById(BADGE_ID)) return;
    attachStyles();
    const badge = document.createElement("div");
    badge.id = BADGE_ID;
    badge.textContent = "RV Gamifier active";
    document.documentElement.appendChild(badge);
  }
  function removeBadge() {
    if (pulseTimer !== null) {
      window.clearTimeout(pulseTimer);
      pulseTimer = null;
    }
    document.getElementById(BADGE_ID)?.remove();
  }
  function pulseBadge() {
    const badge = document.getElementById(BADGE_ID);
    if (!badge) return;
    if (pulseTimer !== null) window.clearTimeout(pulseTimer);
    badge.classList.remove(PULSE_CLASS);
    void badge.offsetWidth;
    badge.classList.add(PULSE_CLASS);
    pulseTimer = window.setTimeout(() => {
      pulseTimer = null;
      document.getElementById(BADGE_ID)?.classList.remove(PULSE_CLASS);
    }, 900);
  }

  // src/content/ui/html.js
  var HTML_ESCAPES = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };
  function escapeHtml(value) {
    if (value === null || value === void 0) return "";
    return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
  }

  // src/content/ui/toast.js
  var queue = [];
  var active = null;
  var blockCount = 0;
  var seq = 0;
  function blockToasts() {
    blockCount += 1;
  }
  function unblockToasts() {
    blockCount = Math.max(0, blockCount - 1);
    pump();
  }
  function queueToast(spec) {
    if (!spec) return;
    queue.push(spec);
    pump();
  }
  function clearToasts() {
    queue = [];
    if (active) {
      const current = active;
      active = null;
      current.destroy();
    }
  }
  function pump() {
    if (active || blockCount > 0 || queue.length === 0) return;
    const spec = queue.shift();
    active = mountToast(spec, () => {
      active = null;
      pump();
    });
    if (!active) pump();
  }
  function buildToast({ eyebrow, title, lede, metrics = [], accent = "teal" }) {
    seq += 1;
    const panel = document.createElement("div");
    panel.id = `rv-glass-toast-${seq}`;
    panel.className = `rv-glass-toast rv-glass-toast--${escapeHtml(accent)}`;
    const metricsHtml = metrics.map(
      (metric) => `
        <div class="rv-glass-toast__metric">
          <span>${escapeHtml(metric.label)}</span>
          <strong>${escapeHtml(metric.value)}</strong>
        </div>`
    ).join("");
    panel.innerHTML = `
    <div class="rv-glass-toast__card" role="status" aria-live="polite">
      <div class="rv-glass-toast__shine"></div>
      <div class="rv-glass-toast__header">
        <div>
          <p class="rv-glass-toast__eyebrow">${escapeHtml(eyebrow)}</p>
          <h2></h2>
        </div>
        <button type="button" aria-label="Dismiss" class="rv-glass-toast__close">\xD7</button>
      </div>
      <p class="rv-glass-toast__lede"></p>
      <div class="rv-glass-toast__grid">${metricsHtml}</div>
    </div>
  `;
    return { panel, title: title ?? "", lede: lede ?? "" };
  }
  function mountToast(spec, onDone) {
    attachStyles();
    const { panel, title, lede } = buildToast(spec);
    const autoDismissMs = Number(spec.autoDismissMs) > 0 ? Number(spec.autoDismissMs) : 4200;
    let removalTimer = null;
    let autoDismissTimer = null;
    let fillFrame = null;
    let finished = false;
    const cleanup = () => {
      if (autoDismissTimer !== null) window.clearTimeout(autoDismissTimer);
      if (removalTimer !== null) window.clearTimeout(removalTimer);
      if (fillFrame !== null) window.cancelAnimationFrame(fillFrame);
      autoDismissTimer = null;
      removalTimer = null;
      fillFrame = null;
      window.removeEventListener("keydown", onKeyDown);
      panel.removeEventListener("animationend", onAnimationEnd);
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      cleanup();
      panel.remove();
      onDone();
    };
    const dismiss = () => {
      if (finished || panel.classList.contains("rv-glass-toast--exit")) return;
      panel.classList.remove("rv-glass-toast--enter");
      panel.classList.add("rv-glass-toast--exit");
      if (autoDismissTimer !== null) window.clearTimeout(autoDismissTimer);
      removalTimer = window.setTimeout(finish, 340);
    };
    function onKeyDown(event) {
      if (event.key === "Escape") dismiss();
    }
    function onAnimationEnd(event) {
      if (event.animationName === "rv-glass-toast-exit") finish();
    }
    panel.querySelector(".rv-glass-toast__close")?.addEventListener("click", dismiss);
    panel.addEventListener("animationend", onAnimationEnd);
    window.addEventListener("keydown", onKeyDown);
    panel.classList.add("rv-glass-toast--enter");
    document.documentElement.appendChild(panel);
    fillFrame = window.requestAnimationFrame(() => {
      fillFrame = null;
      const heading = panel.querySelector(".rv-glass-toast__card h2");
      const ledeEl = panel.querySelector(".rv-glass-toast__lede");
      if (heading) heading.textContent = title;
      if (ledeEl) ledeEl.textContent = lede;
    });
    autoDismissTimer = window.setTimeout(dismiss, autoDismissMs);
    return {
      dismiss,
      destroy: () => {
        if (finished) return;
        finished = true;
        cleanup();
        panel.remove();
      }
    };
  }

  // src/core/xp.js
  var RANKS = [
    { id: "bronze", name: "Bronze", minLevel: 1 },
    { id: "silver", name: "Silver", minLevel: 10 },
    { id: "gold", name: "Gold", minLevel: 20 },
    { id: "platinum", name: "Platinum", minLevel: 30 },
    { id: "diamond", name: "Diamond", minLevel: 40 },
    { id: "grandmaster", name: "Grandmaster", minLevel: 50 }
  ];
  function finite(value, fallback = 0) {
    const num = Number(value);
    return Number.isFinite(num) ? num : fallback;
  }
  function xpForLevel(level) {
    const safe = Math.min(MAX_LEVEL, Math.max(1, Math.floor(finite(level, 1))));
    return 100 + (safe - 1) * 20;
  }
  function rankForLevel(level) {
    const safe = Math.min(MAX_LEVEL, Math.max(1, Math.floor(finite(level, 1))));
    let index = 0;
    for (let i = 0; i < RANKS.length; i += 1) {
      if (safe >= RANKS[i].minLevel) index = i;
    }
    const rank = RANKS[index];
    const next = RANKS[index + 1] ?? null;
    return {
      id: rank.id,
      name: rank.name,
      minLevel: rank.minLevel,
      nextName: next ? next.name : null,
      nextMinLevel: next ? next.minLevel : null
    };
  }
  function calcQuestionXP({
    rvDifficulty = null,
    maximumMark = null,
    selfRating = null,
    understood = null,
    firstTry = null,
    questionStreak = 0,
    dayStreak = 0
  } = {}) {
    const rv = finite(rvDifficulty, NaN);
    const self = finite(selfRating, NaN);
    let difficultyPoints;
    let source;
    if (Number.isFinite(rv) && rv > 0) {
      difficultyPoints = Math.min(100, Math.max(0, rv));
      source = "rv";
    } else if (Number.isFinite(self) && self > 0) {
      difficultyPoints = Math.min(100, Math.max(0, self * 20));
      source = "self";
    } else {
      difficultyPoints = 20;
      source = "default";
    }
    const mark = finite(maximumMark, NaN);
    const markFactor = Number.isFinite(mark) && mark > 0 ? Math.min(1.5, Math.max(0.75, 0.75 + mark / 16)) : 1;
    const base = Math.max(1, Math.round(difficultyPoints * markFactor));
    const firstTryMult = firstTry === true ? 1.5 : 1;
    const understoodMult = understood === false ? 0.5 : 1;
    const qStreak = Math.max(0, Math.floor(finite(questionStreak, 0)));
    const dStreak = Math.max(0, Math.floor(finite(dayStreak, 0)));
    const questionStreakMult = 1 + qStreak * 0.1;
    const dayStreakMult = 1 + dStreak * 0.1;
    const rawMultiplier = firstTryMult * understoodMult * questionStreakMult * dayStreakMult;
    const multiplier = Math.min(MAX_XP_MULTIPLIER, rawMultiplier);
    const total = Math.max(1, Math.round(base * multiplier));
    return {
      base,
      difficultyPoints,
      difficultySource: source,
      markFactor,
      firstTryMult,
      understoodMult,
      questionStreakMult,
      dayStreakMult,
      multiplier,
      rawMultiplier,
      capped: rawMultiplier > MAX_XP_MULTIPLIER,
      questionStreak: qStreak,
      dayStreak: dStreak,
      total
    };
  }

  // src/content/ui/difficulty-popup.js
  var POPUP_ID = "rv-difficulty-popup";
  var FOCUSABLE = 'button, input, [href], select, textarea, [tabindex]:not([tabindex="-1"])';
  var queue2 = [];
  var active2 = null;
  function queueRatingPopup(entry) {
    if (!entry || !entry.questionKey) return;
    if (active2?.questionKey === entry.questionKey) return;
    if (queue2.some((pending) => pending.questionKey === entry.questionKey)) return;
    queue2.push(entry);
    pump2();
    updateQueueHint();
  }
  function clearRatingPopups() {
    queue2 = [];
    if (active2) {
      const current = active2;
      active2 = null;
      current.destroy();
    }
    document.getElementById(POPUP_ID)?.remove();
  }
  function pump2() {
    if (active2 || queue2.length === 0) return;
    const entry = queue2.shift();
    active2 = mountRatingPopup(entry, () => {
      active2 = null;
      pump2();
      updateQueueHint();
    });
    if (!active2) pump2();
  }
  function updateQueueHint() {
    const hint = document.querySelector(`#${POPUP_ID} .rv-diff__queue`);
    if (!hint) return;
    hint.textContent = queue2.length > 0 ? `${queue2.length} more question${queue2.length === 1 ? "" : "s"} waiting` : "";
  }
  function difficultyClass(level) {
    if (level === "easy" || level === "medium" || level === "hard") return level;
    return "";
  }
  function sliderColor(value) {
    const stops = [
      [0, [74, 222, 128]],
      [2.5, [251, 146, 60]],
      [5, [220, 38, 38]]
    ];
    const clamped = Math.max(0, Math.min(5, Number(value) || 0));
    let lower = stops[0];
    let upper = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i += 1) {
      if (clamped >= stops[i][0] && clamped <= stops[i + 1][0]) {
        lower = stops[i];
        upper = stops[i + 1];
        break;
      }
    }
    const span = upper[0] - lower[0] || 1;
    const t = (clamped - lower[0]) / span;
    const channel = (index) => Math.round(lower[1][index] + (upper[1][index] - lower[1][index]) * t);
    return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
  }
  function buildChips(meta) {
    const chips = [];
    const level = difficultyClass(meta.difficultyLevel);
    const hasValue = meta.difficultyValue !== null && meta.difficultyValue !== void 0 && Number.isFinite(Number(meta.difficultyValue));
    if (level) {
      const value = hasValue ? ` \xB7 ${Number(meta.difficultyValue)}` : "";
      chips.push(`<span class="rv-diff__chip rv-diff__chip--${level}">${escapeHtml(level)}${escapeHtml(value)}</span>`);
    } else if (hasValue) {
      chips.push(`<span class="rv-diff__chip">difficulty ${escapeHtml(Number(meta.difficultyValue))}</span>`);
    }
    const marks = Number(meta.maximumMark);
    if (Number.isFinite(marks) && marks > 0) {
      chips.push(`<span class="rv-diff__chip">${escapeHtml(marks)} mark${marks === 1 ? "" : "s"}</span>`);
    }
    if (meta.calculatorAllowed === true) {
      chips.push('<span class="rv-diff__chip">calculator</span>');
    } else if (meta.calculatorAllowed === false) {
      chips.push('<span class="rv-diff__chip">no calculator</span>');
    }
    if (meta.ref) {
      chips.push(`<span class="rv-diff__chip rv-diff__chip--ref">${escapeHtml(meta.ref)}</span>`);
    }
    return chips.join("");
  }
  function buildVerdict(answer) {
    const picked = answer.selected ? `you picked ${escapeHtml(answer.selected)}` : "";
    if (answer.correct) {
      return `
        <div class="rv-diff__verdict rv-diff__verdict--right">
          <span class="rv-diff__verdict-mark" aria-hidden="true">\u2713</span>
          <span><strong>Correct first try</strong>${picked ? ` \xB7 ${picked}` : ""}</span>
        </div>`;
    }
    const detail = [picked, answer.answer ? `the answer is ${escapeHtml(answer.answer)}` : ""].filter(Boolean).join(", ");
    return `
        <div class="rv-diff__verdict rv-diff__verdict--wrong">
          <span class="rv-diff__verdict-mark" aria-hidden="true">\u2715</span>
          <span><strong>Wrong answer</strong>${detail ? ` \xB7 ${detail}` : ""}</span>
        </div>`;
  }
  function mountRatingPopup(entry, onDone) {
    attachStyles();
    const meta = entry.meta ?? {};
    const state = entry.state ?? {};
    const reduced = prefersReducedMotion();
    const needsSelfRating = meta.difficultyValue === null || meta.difficultyValue === void 0;
    const questionStreak = Number(state.questionStreak?.current) || 0;
    const dayStreak = Number(state.streak?.currentStreak) || 0;
    const alreadyAwarded = Number(state.questions?.[entry.questionKey]?.xp) || 0;
    const answer = entry.answer ?? null;
    const toggles = { firstTry: answer ? answer.correct === true : false, understood: false };
    let selfRating = 3;
    const titleId = "rv-diff-title";
    const sliderHtml = needsSelfRating ? `
      <div class="rv-diff__val-display">
        <span class="rv-diff__val">3</span>
        <span class="rv-diff__val-label">/ 5</span>
      </div>
      <div class="rv-diff__slider-row">
        <input class="rv-diff__slider" type="range" min="0" max="5" step="1" value="3"
          aria-label="How hard was this question, 0 easiest to 5 hardest" aria-valuetext="3 of 5" />
      </div>` : "";
    const popup = document.createElement("div");
    popup.id = POPUP_ID;
    popup.innerHTML = `
    <div class="rv-diff__card" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
      <div class="rv-diff__shine"></div>
      <div class="rv-diff__header">
        <div>
          <p class="rv-diff__eyebrow">Question complete</p>
          <h2 id="${titleId}">How did it go?</h2>
        </div>
        <button type="button" class="rv-diff__close" aria-label="Skip rating">\xD7</button>
      </div>
      <div class="rv-diff__chips">${buildChips(meta)}</div>
      <p class="rv-diff__lede">${needsSelfRating ? "Revision Village did not publish a difficulty for this one \u2014 rate it yourself." : answer ? "Revision Village marked your answer \u2014 one tap and your XP is banked." : "Two quick taps and your XP is banked."}</p>
      ${sliderHtml}
      <div class="rv-diff__toggles">
        ${answer ? buildVerdict(answer) : `
        <button type="button" class="rv-diff__toggle" data-key="firstTry" aria-pressed="false">
          <span class="rv-diff__toggle-dot"></span><span>Got it first try?</span>
        </button>`}
        <button type="button" class="rv-diff__toggle" data-key="understood" aria-pressed="false">
          <span class="rv-diff__toggle-dot"></span><span>Understood it?</span>
        </button>
      </div>
      <div class="rv-diff__xp-preview">
        <div class="rv-diff__xp-row">
          <span class="rv-diff__xp-label">You earn</span>
          <span class="rv-diff__xp-val">+0</span>
          <span class="rv-diff__xp-label">XP</span>
        </div>
        <div class="rv-diff__xp-formula"></div>
      </div>
      <div class="rv-diff__actions">
        <button type="button" class="rv-diff__skip">Skip</button>
        <button type="button" class="rv-diff__submit">Save &amp; earn XP</button>
      </div>
      <p class="rv-diff__queue"></p>
    </div>
  `;
    const card = popup.querySelector(".rv-diff__card");
    const slider = popup.querySelector(".rv-diff__slider");
    const valDisplay = popup.querySelector(".rv-diff__val");
    const xpVal = popup.querySelector(".rv-diff__xp-val");
    const xpFormula = popup.querySelector(".rv-diff__xp-formula");
    const toggleButtons = [...popup.querySelectorAll(".rv-diff__toggle")];
    const previousFocus = document.activeElement;
    let finished = false;
    let exitTimer = null;
    let enterFrame = null;
    let popTimer = null;
    const computeTotal = () => {
      try {
        const result = calcQuestionXP({
          rvDifficulty: needsSelfRating ? null : Number(meta.difficultyValue),
          maximumMark: Number.isFinite(Number(meta.maximumMark)) ? Number(meta.maximumMark) : null,
          selfRating: needsSelfRating ? selfRating : null,
          understood: toggles.understood,
          firstTry: toggles.firstTry,
          questionStreak,
          dayStreak
        });
        const total = Number(result?.total);
        return Number.isFinite(total) ? total : null;
      } catch {
        return null;
      }
    };
    let lastShown = null;
    const updatePreview = () => {
      const total = computeTotal();
      if (total === null) {
        if (xpVal) xpVal.textContent = "+?";
        if (xpFormula) xpFormula.textContent = "";
        return;
      }
      const gain = Math.max(0, Math.round(total - alreadyAwarded));
      if (xpVal) {
        xpVal.textContent = `+${gain}`;
        if (!reduced && lastShown !== null && lastShown !== gain) {
          if (popTimer !== null) window.clearTimeout(popTimer);
          xpVal.classList.remove("rv-diff__xp-pop");
          void xpVal.offsetWidth;
          xpVal.classList.add("rv-diff__xp-pop");
          popTimer = window.setTimeout(() => xpVal.classList.remove("rv-diff__xp-pop"), 340);
        }
      }
      lastShown = gain;
      if (xpFormula) {
        xpFormula.textContent = alreadyAwarded > 0 ? `${Math.round(total)} XP total \xB7 ${Math.round(alreadyAwarded)} already banked` : `${Math.round(total)} XP total for this question`;
      }
    };
    const updateSliderVisuals = () => {
      if (!slider) return;
      const value = Number(slider.value);
      const color = sliderColor(value);
      slider.style.setProperty("--rv-diff-fill", color);
      slider.style.setProperty("--rv-diff-pct", `${value / 5 * 100}%`);
      slider.setAttribute("aria-valuetext", `${value} of 5`);
      if (valDisplay) {
        valDisplay.textContent = String(value);
        valDisplay.style.color = color;
      }
    };
    const focusables = () => [...card.querySelectorAll(FOCUSABLE)].filter(
      (el) => !el.disabled && el.getClientRects().length > 0
    );
    const finish = (callback) => {
      if (finished) return;
      finished = true;
      try {
        if (typeof callback === "function") callback();
      } catch {
      }
      window.removeEventListener("keydown", onWindowKey, true);
      window.removeEventListener("keyup", onWindowKey, true);
      window.removeEventListener("keypress", onWindowKey, true);
      if (popTimer !== null) window.clearTimeout(popTimer);
      if (enterFrame !== null) window.cancelAnimationFrame(enterFrame);
      popup.classList.remove("rv-diff--enter");
      popup.classList.add("rv-diff--exit");
      exitTimer = window.setTimeout(() => popup.remove(), reduced ? 0 : 300);
      unblockToasts();
      if (previousFocus && typeof previousFocus.focus === "function" && previousFocus.isConnected) {
        try {
          previousFocus.focus({ preventScroll: true });
        } catch {
        }
      }
      onDone();
    };
    const submit = () => finish(() => {
      if (typeof entry.onSubmit === "function") {
        entry.onSubmit({
          understood: toggles.understood,
          firstTry: toggles.firstTry,
          ...needsSelfRating ? { selfRating } : {}
        });
      }
    });
    const skip = () => finish(entry.onSkip);
    function onWindowKey(event) {
      if (finished) return;
      if (event.type === "keydown" && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        skip();
        return;
      }
      if (popup.contains(event.target)) {
        if (event.type === "keydown" && event.key === "Tab") {
          const items = focusables();
          if (items.length === 0) return;
          const first = items[0];
          const last = items[items.length - 1];
          const current = document.activeElement;
          if (event.shiftKey && (current === first || current === card)) {
            event.preventDefault();
            last.focus({ preventScroll: true });
          } else if (!event.shiftKey && current === last) {
            event.preventDefault();
            first.focus({ preventScroll: true });
          }
        }
        return;
      }
      if (event.key === " " || event.key === "Spacebar" || event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        event.stopPropagation();
        const items = focusables();
        (items[0] ?? card).focus({ preventScroll: true });
      }
    }
    toggleButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.key;
        toggles[key] = !toggles[key];
        button.classList.toggle("rv-diff__toggle--on", toggles[key]);
        button.setAttribute("aria-pressed", String(toggles[key]));
        updatePreview();
      });
    });
    if (slider) {
      slider.addEventListener("input", () => {
        selfRating = Number(slider.value);
        updateSliderVisuals();
        updatePreview();
      });
    }
    popup.querySelector(".rv-diff__submit").addEventListener("click", submit);
    popup.querySelector(".rv-diff__skip").addEventListener("click", skip);
    popup.querySelector(".rv-diff__close").addEventListener("click", skip);
    window.addEventListener("keydown", onWindowKey, true);
    window.addEventListener("keyup", onWindowKey, true);
    window.addEventListener("keypress", onWindowKey, true);
    updateSliderVisuals();
    updatePreview();
    blockToasts();
    document.documentElement.appendChild(popup);
    enterFrame = window.requestAnimationFrame(() => {
      enterFrame = null;
      popup.classList.add("rv-diff--enter");
      (slider ?? toggleButtons[0] ?? card).focus({ preventScroll: true });
    });
    return {
      questionKey: entry.questionKey,
      destroy: () => {
        if (!finished) {
          finished = true;
          window.removeEventListener("keydown", onWindowKey, true);
          window.removeEventListener("keyup", onWindowKey, true);
          window.removeEventListener("keypress", onWindowKey, true);
          unblockToasts();
        }
        if (popTimer !== null) window.clearTimeout(popTimer);
        if (enterFrame !== null) window.cancelAnimationFrame(enterFrame);
        if (exitTimer !== null) window.clearTimeout(exitTimer);
        popup.remove();
      }
    };
  }

  // src/content/ui/levelup.js
  var OVERLAY_ID = "rv-levelup-overlay";
  var activeOverlay = null;
  function getLevelUpTier(level) {
    if (level >= 50) return {
      name: "Legendary",
      emoji: "\u{1F451}",
      particleCount: 40,
      particleDist: [100, 200],
      colors: ["#fef08a", "#fbbf24", "#ffffff", "#f0abfc", "#c084fc", "#818cf8"],
      cardBg: "linear-gradient(160deg, rgba(60,0,80,0.96), rgba(139,92,246,0.88))",
      glow: "rgba(192,132,252,0.6)",
      border: "rgba(192,132,252,0.5)",
      numColor: "#f0abfc",
      numShadow: "0 0 60px rgba(192,132,252,0.8), 0 4px 20px rgba(0,0,0,0.5)",
      autoDismiss: 9e3
    };
    if (level >= 30) return {
      name: "Elite",
      emoji: "\u{1F48E}",
      particleCount: 30,
      particleDist: [80, 160],
      colors: ["#7dd3fc", "#38bdf8", "#ffffff", "#bae6fd", "#fef08a"],
      cardBg: "linear-gradient(160deg, rgba(0,30,70,0.96), rgba(14,116,144,0.88))",
      glow: "rgba(56,189,248,0.5)",
      border: "rgba(56,189,248,0.4)",
      numColor: "#7dd3fc",
      numShadow: "0 0 50px rgba(56,189,248,0.7), 0 4px 16px rgba(0,0,0,0.5)",
      autoDismiss: 8e3
    };
    if (level >= 15) return {
      name: "Advanced",
      emoji: "\u{1F525}",
      particleCount: 22,
      particleDist: [70, 130],
      colors: ["#fb923c", "#fbbf24", "#ffffff", "#fde68a", "#f97316"],
      cardBg: "linear-gradient(160deg, rgba(70,20,0,0.96), rgba(194,65,12,0.88))",
      glow: "rgba(251,146,60,0.5)",
      border: "rgba(251,146,60,0.4)",
      numColor: "#fdba74",
      numShadow: "0 0 44px rgba(251,146,60,0.65), 0 4px 16px rgba(0,0,0,0.4)",
      autoDismiss: 7e3
    };
    return {
      name: "Milestone",
      emoji: "\u2B50",
      particleCount: 14,
      particleDist: [60, 110],
      colors: ["#fbbf24", "#fef08a", "#f59e0b", "#ffffff"],
      cardBg: "linear-gradient(160deg, rgba(60,30,0,0.96), rgba(161,98,7,0.88))",
      glow: "rgba(234,179,8,0.4)",
      border: "rgba(234,179,8,0.35)",
      numColor: "#fef08a",
      numShadow: "0 0 40px rgba(250,204,21,0.6), 0 4px 16px rgba(0,0,0,0.4)",
      autoDismiss: 6e3
    };
  }
  function buildParticles(tier) {
    return Array.from({ length: tier.particleCount }, (_, i) => {
      const angle = i / tier.particleCount * 360 + Math.random() * 15;
      const rad = angle * Math.PI / 180;
      const [minD, maxD] = tier.particleDist;
      const dist = minD + Math.random() * (maxD - minD);
      const tx = Math.round(Math.cos(rad) * dist);
      const ty = Math.round(-Math.abs(Math.sin(rad) * dist) - 30);
      const color = tier.colors[i % tier.colors.length];
      const size = 4 + Math.random() * 5 | 0;
      const dur = 700 + Math.floor(Math.random() * 500);
      const delay = Math.floor(Math.random() * 300);
      return `<div class="rv-levelup-overlay__particle" style="left:calc(50% + ${tx / 2}px);--tx:${tx}px;--ty:${ty}px;--dur:${dur}ms;--delay:${delay}ms;background:${color};width:${size}px;height:${size}px;"></div>`;
    }).join("");
  }
  function showLevelUpOverlay(level, { from = null } = {}) {
    const newLevel = Number(level) || 1;
    if (activeOverlay || document.getElementById(OVERLAY_ID)) return;
    attachStyles();
    const reduced = prefersReducedMotion();
    const tier = getLevelUpTier(newLevel);
    const gained = Number.isFinite(Number(from)) ? Math.max(0, newLevel - Number(from)) : 0;
    const label = gained > 1 ? `+${gained} levels` : "Level reached";
    const particles = reduced ? "" : buildParticles(tier);
    const overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    overlay.innerHTML = `
    <div class="rv-levelup-overlay__card" role="dialog" aria-modal="true" aria-label="Level ${escapeHtml(newLevel)} reached" style="
      background: linear-gradient(135deg, rgba(255,255,255,0.22), rgba(255,255,255,0.04)), ${tier.cardBg};
      box-shadow: 0 32px 72px ${tier.glow}, 0 0 0 1px ${tier.border}, inset 0 1px 0 rgba(255,255,255,0.28);
      border-color: ${tier.border};
    ">
      <div class="rv-levelup-overlay__shine"></div>
      <div class="rv-levelup-overlay__particles">${particles}</div>
      <p class="rv-levelup-overlay__eyebrow">${escapeHtml(tier.emoji)} ${escapeHtml(tier.name)} milestone</p>
      <span class="rv-levelup-overlay__level-num" style="color:${tier.numColor};text-shadow:${tier.numShadow}">${escapeHtml(newLevel)}</span>
      <p class="rv-levelup-overlay__label">${escapeHtml(label)}</p>
      <p class="rv-levelup-overlay__title">Keep pushing.</p>
      <button class="rv-levelup-overlay__dismiss" style="border-color:${tier.border};color:${tier.numColor}" type="button">Continue \u2192</button>
    </div>
  `;
    const previousFocus = document.activeElement;
    const button = overlay.querySelector(".rv-levelup-overlay__dismiss");
    let dismissed = false;
    let autoTimer = null;
    let removeTimer = null;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      if (autoTimer !== null) window.clearTimeout(autoTimer);
      if (removeTimer !== null) window.clearTimeout(removeTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      overlay.style.transition = reduced ? "none" : "opacity 280ms ease";
      overlay.style.opacity = "0";
      removeTimer = window.setTimeout(() => overlay.remove(), reduced ? 0 : 300);
      activeOverlay = null;
      unblockToasts();
      if (previousFocus && typeof previousFocus.focus === "function" && previousFocus.isConnected) {
        try {
          previousFocus.focus({ preventScroll: true });
        } catch {
        }
      }
    };
    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        button?.focus({ preventScroll: true });
      }
    }
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) dismiss();
    });
    button?.addEventListener("click", dismiss);
    window.addEventListener("keydown", onKeyDown, true);
    blockToasts();
    (document.body ?? document.documentElement).appendChild(overlay);
    button?.focus({ preventScroll: true });
    autoTimer = window.setTimeout(dismiss, tier.autoDismiss);
    activeOverlay = { destroy: dismiss };
  }
  function clearLevelUpOverlay() {
    if (activeOverlay) activeOverlay.destroy();
    document.getElementById(OVERLAY_ID)?.remove();
  }

  // src/content/ui/welcome/helpers.js
  function timeSince(iso) {
    if (!iso) return "First visit!";
    const then = new Date(iso).getTime();
    if (!Number.isFinite(then)) return "First visit!";
    const diff = Date.now() - then;
    if (diff < 0) return "Just now";
    const mins = Math.floor(diff / 6e4);
    if (mins < 2) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) {
      const rem = mins % 60;
      return rem > 0 ? `${hrs}h ${rem}m ago` : `${hrs}h ago`;
    }
    const days = Math.floor(hrs / 24);
    return days === 1 ? "Yesterday" : `${days}d ago`;
  }
  function formatTimeWc(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!total) return "0m";
    const h = Math.floor(total / 3600);
    const m = Math.floor(total % 3600 / 60);
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }
  function getTopSubject(state) {
    const pageTime = state?.pageTime ?? {};
    let topPath = null;
    let topMs = 0;
    for (const [path, ms] of Object.entries(pageTime)) {
      const value = Number(ms) || 0;
      if (value > topMs) {
        topMs = value;
        topPath = path;
      }
    }
    if (!topPath || topMs < 1e4) return null;
    const parts = topPath.split("/").filter(Boolean);
    const raw = parts[parts.length - 1] ?? parts[parts.length - 2] ?? topPath;
    const label = raw.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return { label, time: topMs };
  }
  function greetingFor(date) {
    const hour = date.getHours();
    if (hour >= 5 && hour < 12) return "Good morning";
    if (hour >= 12 && hour < 18) return "Good afternoon";
    return "Good evening";
  }
  function orbitRadius(cardRect, bubbleRadius = 60, gutter = 10) {
    const diameter = Math.min(cardRect.width, cardRect.height);
    return Math.max(0, diameter / 2 - bubbleRadius - gutter);
  }
  var WC_DEER = `                      ____
                 ____ \\__ \\
                 \\__ \\__/ / __
                 __/ ____ \\ \\ \\    ____
                / __ \\__ \\ \\/ / __ \\__ \\
           ____ \\ \\ \\__/ / __ \\/ / __/ / __
      ____ \\__ \\ \\/ ____ \\/ / __/ / __ \\ \\ \\
      \\__ \\__/ / __ \\__ \\__/ / __ \\ \\ \\ \\/
      __/ ____ \\ \\ \\__/ ____ \\ \\ \\ \\/ / __
     / __ \\__ \\ \\/ ____ \\__ \\ \\/ / __ \\/ /
     \\ \\ \\__/ / __ \\__ \\__/ / __ \\ \\ \\__/
      \\/ ____ \\/ / __/ ____ \\ \\ \\ \\/ ____
         \\__ \\__/ / __ \\__ \\ \\/ / __ \\__ \\
         __/ ____ \\ \\ \\__/ / __ \\/ / __/ / __
        / __ \\__ \\ \\/ ____ \\/ / __/ / __ \\/ /
        \\/ / __/ / __ \\__ \\__/ / __ \\/ / __/
        __/ / __ \\ \\ \\__/ ____ \\ \\ \\__/ / __
       / __ \\ \\ \\ \\/ ____ \\__ \\ \\/ ____ \\/ /
       \\ \\ \\ \\/ / __ \\__ \\__/ / __ \\__ \\__/
        \\/ / __ \\/ / __/ ____ \\ \\ \\__/
           \\ \\ \\__/ / __ \\__ \\ \\/
            \\/      \\ \\ \\__/ / __
                     \\/ ____ \\/ /
                        \\__ \\__/
                        __/`;

  // src/core/dates.js
  function pad(value) {
    return String(value).padStart(2, "0");
  }
  function localDayKey(date = /* @__PURE__ */ new Date()) {
    const value = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(value.getTime())) return null;
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }

  // src/content/ui/welcome/index.js
  var WELCOME_ID = "rv-welcome";
  var RANK_TIERS = /* @__PURE__ */ new Set(["bronze", "silver", "gold", "platinum", "diamond", "grandmaster"]);
  var LONG_VALUE_LENGTH = 8;
  var activeWelcome = null;
  function clearWelcome() {
    if (activeWelcome) activeWelcome.dismiss();
    document.getElementById(WELCOME_ID)?.remove();
  }
  function buildBubbles(state, previousSeenAt) {
    const streak = Number(state.streak?.currentStreak) || 0;
    const longestStreak = Number(state.streak?.longestStreak) || 0;
    const achievements = (state.achievements ?? []).length;
    const focusMilestones = Number(state.focusMilestones) || 0;
    const topSubject = getTopSubject(state);
    const todayQuestions = Number(state.daily?.[localDayKey()]?.questions) || 0;
    const dailyGoal = Number(state.settings?.dailyGoal) || DEFAULT_DAILY_GOAL;
    return [
      {
        label: "Today",
        value: `${todayQuestions}/${dailyGoal}`,
        sub: todayQuestions >= dailyGoal ? "goal reached" : "daily goal",
        deg: 312
      },
      {
        label: "Streak",
        value: streak > 0 ? `${streak} day${streak === 1 ? "" : "s"}` : "0 days",
        sub: streak > 0 ? `best ${longestStreak}d` : "complete a question",
        deg: 48
      },
      {
        label: "Badges",
        value: String(achievements),
        sub: focusMilestones > 0 ? `${focusMilestones} focus blocks` : "unlocked",
        deg: 90
      },
      {
        label: "Subject",
        value: topSubject ? topSubject.label : "None yet",
        sub: topSubject ? formatTimeWc(Math.floor(topSubject.time / 1e3)) : "study to unlock",
        deg: 132
      },
      { label: "Time", value: formatTimeWc(state.timeSpentSeconds ?? 0), sub: "studied", deg: 228 },
      { label: "Seen", value: timeSince(previousSeenAt), sub: "last session", deg: 270 }
    ];
  }
  function showWelcome(state, { previousSeenAt = null, onDisableSession = null } = {}) {
    const existing = document.getElementById(WELCOME_ID);
    if (existing || activeWelcome) return activeWelcome ? activeWelcome.dismiss : () => {
    };
    attachStyles();
    const safeState = state ?? {};
    const level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(Number(safeState.progression?.level) || 1)));
    const maxed = level >= MAX_LEVEL;
    const progress = maxed ? 100 : Math.min(100, Math.max(0, Math.round(Number(safeState.progression?.progressPercent) || 0)));
    const xpLeft = Math.max(0, xpForLevel(level) - (Number(safeState.progression?.xp) || 0));
    const rank = rankForLevel(level);
    const override = safeState.profile?.titleOverride;
    const heroTitle = override ? String(override) : rank.name;
    const tier = RANK_TIERS.has(rank.id) ? rank.id : "bronze";
    const name = safeState.profile?.name;
    const bubbles = buildBubbles(safeState, previousSeenAt);
    const bubbleHtml = bubbles.map(
      ({ label, value, sub, deg }, index) => `
        <div class="rv-wc__bubble" data-deg="${deg}" style="--rv-wc-i: ${index}">
          <span class="rv-wc__bubble-label">${escapeHtml(label)}</span>
          <strong class="rv-wc__bubble-value${value.length > LONG_VALUE_LENGTH ? " rv-wc__bubble-value--long" : ""}">${escapeHtml(value)}</strong>
          <em class="rv-wc__bubble-sub">${escapeHtml(sub)}</em>
        </div>`
    ).join("");
    const screen = document.createElement("div");
    screen.id = WELCOME_ID;
    screen.innerHTML = `
    <div class="rv-wc__card" role="dialog" aria-modal="true" aria-label="Revision Village Gamifier welcome" tabindex="-1">
      <div class="rv-wc__blob rv-wc__blob--a"></div>
      <div class="rv-wc__blob rv-wc__blob--b"></div>
      <div class="rv-wc__orbit"></div>
      <div class="rv-wc__orbital">
        <div class="rv-wc__center-top">
          <div class="rv-wc__clock"><span class="rv-wc__hhmm">00</span><span class="rv-wc__colon">:</span><span class="rv-wc__hhmm">00</span></div>
          <div class="rv-wc__hero">
            <span class="rv-wc__hero-greet">${escapeHtml(greetingFor(/* @__PURE__ */ new Date()))}${name ? "," : ""}</span>
            ${name ? `<span class="rv-wc__hero-name">${escapeHtml(name)}</span>` : ""}
          </div>
        </div>
        <div class="rv-wc__core">
          <pre class="rv-wc__ascii" aria-hidden="true">${escapeHtml(WC_DEER)}</pre>
          <svg class="rv-wc__ring" viewBox="0 0 120 120" aria-hidden="true">
            <circle class="rv-wc__ring-track" cx="60" cy="60" r="56"></circle>
            ${progress > 0 ? `<circle class="rv-wc__ring-fill" cx="60" cy="60" r="56" pathLength="100" style="--rv-wc-progress: ${progress}"></circle>` : ""}
          </svg>
          <div class="rv-wc__core-text">
            <span class="rv-wc__core-label">Level</span>
            <strong class="rv-wc__core-level">${level}</strong>
            <span class="rv-wc__hero-title rv-wc__hero-title--${escapeHtml(tier)}">${escapeHtml(heroTitle)}</span>
            <span class="rv-wc__core-sub">${maxed ? "Max level" : `${xpLeft} XP to level ${level + 1}`}</span>
          </div>
        </div>
        <div class="rv-wc__bubbles">${bubbleHtml}</div>
      </div>
      <div class="rv-wc__actions">
        <button class="rv-wc__dismiss" type="button">Let's go \u2192</button>
        <button class="rv-wc__disable" type="button">Disable for this session</button>
      </div>
    </div>
  `;
    const card = screen.querySelector(".rv-wc__card");
    const bubbleNodes = [...screen.querySelectorAll(".rv-wc__bubble")];
    const clockParts = screen.querySelectorAll(".rv-wc__hhmm");
    const dismissButton = screen.querySelector(".rv-wc__dismiss");
    const previousFocus = document.activeElement;
    let dismissed = false;
    let clockInterval = null;
    let removeTimer = null;
    let layoutFrame = null;
    const updateClock = () => {
      const now = /* @__PURE__ */ new Date();
      if (clockParts[0]) clockParts[0].textContent = String(now.getHours()).padStart(2, "0");
      if (clockParts[1]) clockParts[1].textContent = String(now.getMinutes()).padStart(2, "0");
    };
    const layoutBubbles = () => {
      layoutFrame = null;
      const radius = orbitRadius({ width: card.offsetWidth, height: card.offsetHeight });
      bubbleNodes.forEach((node) => {
        const deg = Number(node.dataset.deg) || 0;
        const rad = (deg - 90) * Math.PI / 180;
        node.style.setProperty("--rv-wc-x", `${Math.round(radius * Math.cos(rad))}px`);
        node.style.setProperty("--rv-wc-y", `${Math.round(radius * Math.sin(rad))}px`);
      });
    };
    const scheduleLayout = () => {
      if (layoutFrame !== null) return;
      layoutFrame = window.requestAnimationFrame(layoutBubbles);
    };
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      activeWelcome = null;
      if (clockInterval !== null) window.clearInterval(clockInterval);
      if (layoutFrame !== null) window.cancelAnimationFrame(layoutFrame);
      if (removeTimer !== null) window.clearTimeout(removeTimer);
      clockInterval = null;
      layoutFrame = null;
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", scheduleLayout);
      screen.classList.remove("rv-wc--enter");
      screen.classList.add("rv-wc--exit");
      removeTimer = window.setTimeout(() => screen.remove(), 420);
      if (previousFocus && typeof previousFocus.focus === "function" && previousFocus.isConnected) {
        try {
          previousFocus.focus({ preventScroll: true });
        } catch {
        }
      }
    };
    function onKeyDown(event) {
      if (dismissed) return;
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
        return;
      }
      if (event.key === "Tab" && !screen.contains(event.target)) {
        event.preventDefault();
        dismissButton?.focus({ preventScroll: true });
      }
    }
    dismissButton?.addEventListener("click", dismiss);
    screen.querySelector(".rv-wc__disable")?.addEventListener("click", () => {
      dismiss();
      if (typeof onDisableSession === "function") onDisableSession();
    });
    screen.addEventListener("click", (event) => {
      if (event.target === screen) dismiss();
    });
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", scheduleLayout);
    updateClock();
    clockInterval = window.setInterval(updateClock, 3e4);
    document.documentElement.appendChild(screen);
    layoutBubbles();
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (!dismissed) screen.classList.add("rv-wc--enter");
      });
    });
    dismissButton?.focus({ preventScroll: true });
    activeWelcome = { dismiss };
    return dismiss;
  }

  // src/content/utils/audio.js
  function playExtensionSound(fileName, volume = 0.55) {
    try {
      if (typeof chrome === "undefined" || typeof chrome.runtime?.getURL !== "function") return;
      const url = chrome.runtime.getURL(fileName);
      if (!url) return;
      const audio = new Audio(url);
      audio.volume = volume;
      const played = audio.play();
      if (played && typeof played.catch === "function") {
        played.catch(() => {
        });
      }
    } catch {
    }
  }

  // src/content/ui/index.js
  function attachStyles2() {
    attachStyles();
  }
  function renderBadge2() {
    renderBadge();
  }
  function removeBadge2() {
    removeBadge();
  }
  function showWelcome2(state, options = {}) {
    return showWelcome(state, options);
  }
  function queueRatingPopup2(entry) {
    queueRatingPopup(entry);
  }
  function achievementToast(achievement) {
    queueToast({
      eyebrow: "Achievement unlocked",
      title: achievement.title || "Achievement unlocked",
      lede: achievement.description || "",
      accent: "violet",
      autoDismissMs: 4600
    });
  }
  function focusMilestoneToast(effects, state) {
    const minutes = Number(effects.focusMilestone?.minutes);
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    const blocks = Number(state?.focusMilestones) || 0;
    const metrics = [{ label: "Focus", value: `${minutes}m` }];
    if (blocks > 0) metrics.push({ label: "Blocks", value: String(blocks) });
    queueToast({
      eyebrow: "Focus milestone",
      title: `${minutes} minutes of focus`,
      lede: "Another block of real study time on Revision Village. Keep going.",
      metrics,
      accent: "amber",
      autoDismissMs: 4200
    });
  }
  function shieldToast(state) {
    const left = Number(state?.inventory?.questionStreakShields) || 0;
    queueToast({
      eyebrow: "Streak shield",
      title: "Question streak protected",
      lede: "A shield absorbed that miss \u2014 your question streak is still alive.",
      metrics: [
        { label: "Streak", value: String(Number(state?.questionStreak?.current) || 0) },
        { label: "Shields left", value: String(left) }
      ],
      accent: "teal",
      autoDismissMs: 4200
    });
  }
  function streakLostToast(state) {
    queueToast({
      eyebrow: "Question streak",
      title: "Streak reset",
      lede: "That one broke the run. Next first-try answer starts a new streak.",
      metrics: [{ label: "Best", value: String(Number(state?.questionStreak?.best) || 0) }],
      accent: "amber",
      autoDismissMs: 4200
    });
  }
  function levelUpToast(to) {
    queueToast({
      eyebrow: "Level up",
      title: `Level ${to} reached`,
      lede: "Your XP curve just ticked over. Braincells credited.",
      accent: "violet",
      autoDismissMs: 4200
    });
  }
  function syncToast(effects) {
    const sync = effects.sync || {};
    const totalCompleted = Number(sync.totalCompleted) || 0;
    const revisitCount = Number(sync.revisitCount) || 0;
    const imported = Number(sync.imported) || 0;
    const quizCompleted = Number(sync.quizCompleted) || 0;
    const unlocked = Array.isArray(effects.achievements) ? effects.achievements.length : 0;
    const parts = [`${totalCompleted} question${totalCompleted === 1 ? "" : "s"} completed`];
    if (revisitCount > 0) parts.push(`${revisitCount} to revisit`);
    if (unlocked > 0) parts.push(`${unlocked} new achievement${unlocked === 1 ? "" : "s"}`);
    const metrics = [{ label: "Imported", value: String(imported) }];
    if (quizCompleted > 0) metrics.push({ label: "Quiz", value: String(quizCompleted) });
    if (revisitCount > 0) metrics.push({ label: "Revisit", value: String(revisitCount) });
    queueToast({
      eyebrow: "Account sync",
      title: "Synced with Revision Village",
      lede: `${parts.join(" \xB7 ")}.`,
      metrics,
      accent: "teal",
      autoDismissMs: 5200
    });
  }
  function presentEffects(effects, state) {
    if (!effects) return;
    if (effects.awaitRating) {
      setTimeout(() => renderEffects(effects, state), 0);
      return;
    }
    renderEffects(effects, state);
  }
  function renderEffects(effects, state) {
    if (effects.sync) {
      try {
        syncToast(effects);
      } catch {
      }
      return;
    }
    try {
      const achievements = Array.isArray(effects.achievements) ? effects.achievements : [];
      for (const achievement of achievements) {
        if (achievement) achievementToast(achievement);
      }
    } catch {
    }
    try {
      if (effects.focusMilestone) focusMilestoneToast(effects, state);
    } catch {
    }
    try {
      if (effects.shieldUsed) shieldToast(state);
    } catch {
    }
    try {
      if (effects.questionStreakLost) {
        playExtensionSound("lost-streak.mp3", 0.5);
        streakLostToast(state);
      }
    } catch {
    }
    try {
      const levelUp = effects.levelUp;
      if (levelUp) {
        pulseBadge();
        playExtensionSound("levelup.mp3", 0.55);
        if (levelUp.overlay) {
          showLevelUpOverlay(levelUp.to, { from: levelUp.from });
        } else {
          levelUpToast(levelUp.to);
        }
      }
    } catch {
    }
  }
  function teardownUI() {
    clearRatingPopups();
    clearLevelUpOverlay();
    clearToasts();
    clearWelcome();
    removeBadge();
    removeStyles();
  }

  // src/content/index.js
  var SYNC_MIN_INTERVAL_MS = 10 * 60 * 1e3;
  var syncing = false;
  var starting = false;
  var instance = null;
  var welcomeShown = false;
  function isSessionDisabled() {
    try {
      return window.sessionStorage.getItem(SESSION_DISABLED_KEY) === "1";
    } catch (error) {
      return false;
    }
  }
  function markSessionDisabled() {
    try {
      window.sessionStorage.setItem(SESSION_DISABLED_KEY, "1");
    } catch (error) {
      console.warn("RV Gamifier: session disable could not be stored", error);
    }
  }
  function newSessionId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `rv-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
  async function send(event) {
    const response = await dispatch(event);
    if (response?.ok && response.effects) {
      try {
        presentEffects(response.effects, response.state);
      } catch (error) {
        console.warn("RV Gamifier: effect rendering failed", error);
      }
    }
    return response;
  }
  async function runSync({ force = false } = {}) {
    if (syncing) return null;
    syncing = true;
    try {
      if (!readAccessToken()) return null;
      if (!force) {
        const state = await readState();
        const lastSyncedAt = Date.parse(state?.rvSync?.syncedAt ?? "");
        if (Number.isFinite(lastSyncedAt) && Date.now() - lastSyncedAt < SYNC_MIN_INTERVAL_MS) {
          return null;
        }
      }
      const event = await collectSyncPayload();
      if (!event) return null;
      return await send(event);
    } catch (error) {
      console.info("RV Gamifier: Revision Village sync skipped", error?.kind || error?.message || "failed");
      return null;
    } finally {
      syncing = false;
    }
  }
  function startTracking() {
    let sessionId = newSessionId();
    let currentPageKey = getPageKey();
    let tornDown = false;
    let dismissWelcome = null;
    let sessionPort = openSessionPort(sessionId);
    const timeTracker = createTimeTracker({ send, pageKey: currentPageKey });
    const questionTracker = createQuestionTracker({
      send,
      ui: ui_exports,
      onPathChange: async ({ pageKey }) => {
        currentPageKey = pageKey;
        await timeTracker.setPageKey(pageKey);
        await send({ type: "visit", pageKey });
      }
    });
    function closeSessionPort({ detach }) {
      try {
        if (detach) sessionPort.detach();
        else sessionPort.close();
      } catch (error) {
      }
    }
    function stop({ detach = true } = {}) {
      if (tornDown) return;
      tornDown = true;
      closeSessionPort({ detach });
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
      questionTracker.stop();
      timeTracker.flush({ force: true }).catch(() => {
      });
      timeTracker.stop();
      if (typeof dismissWelcome === "function") {
        try {
          dismissWelcome();
        } catch (error) {
        }
        dismissWelcome = null;
      }
      try {
        teardownUI();
      } catch (error) {
        console.warn("RV Gamifier: UI teardown failed", error);
      }
      if (window.__rvGamifierStopTracking === stop) delete window.__rvGamifierStopTracking;
      if (instance?.stop === stop) instance = null;
    }
    function handlePageHide(event) {
      timeTracker.flush({ force: true }).catch(() => {
      });
      if (event?.persisted) {
        timeTracker.pause();
        questionTracker.pause();
        return;
      }
      stop({ detach: false });
    }
    function handlePageShow(event) {
      if (!event?.persisted || tornDown) return;
      closeSessionPort({ detach: false });
      sessionId = newSessionId();
      sessionPort = openSessionPort(sessionId);
      timeTracker.resume();
      questionTracker.resume();
    }
    instance = { stop };
    window.__rvGamifierStopTracking = stop;
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
    try {
      attachStyles2();
      renderBadge2();
    } catch (error) {
      console.warn("RV Gamifier: UI bootstrap failed", error);
    }
    timeTracker.start();
    questionTracker.start();
    return (async () => {
      const response = await send({ type: "visit", pageKey: currentPageKey });
      if (!tornDown) {
        runSync().catch(() => {
        });
      }
      if (tornDown || !response?.ok || welcomeShown) return;
      welcomeShown = true;
      try {
        dismissWelcome = showWelcome2(response.state, {
          // Audit M11: the pre-visit timestamp, not the one `visit` just wrote.
          previousSeenAt: response.effects?.previousSeenAt ?? null,
          onDisableSession: () => {
            markSessionDisabled();
            stop();
          }
        });
      } catch (error) {
        console.warn("RV Gamifier: welcome screen failed", error);
      }
    })();
  }
  async function initialize() {
    if (!isRevisionVillagePage()) return;
    if (instance || starting) return;
    starting = true;
    try {
      if (isSessionDisabled()) return;
      if (await readDisabledFlag()) return;
      if (instance) return;
      await startTracking();
    } finally {
      starting = false;
    }
  }
  window.__rvGamifierSyncNow = () => runSync({ force: true });
  try {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local" || !changes[RV_DISABLED_KEY]) return;
      if (changes[RV_DISABLED_KEY].newValue === true) {
        instance?.stop();
        return;
      }
      initialize().catch((error) => {
        console.error("RV Gamifier: re-enable failed", error);
      });
    });
  } catch (error) {
    console.warn("RV Gamifier: could not watch the disabled flag", error);
  }
  initialize().catch((error) => {
    console.error("Revision Village Gamifier content script failed:", error);
  });
})();
