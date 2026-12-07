import {
  ANSWER_CORRECT_FILL,
  ANSWER_LETTER_PATTERN,
  COMPLETE_ICON_SELECTOR,
  DIFFICULTY_POINTS_PER_STAR,
  DIFFICULTY_STARS_SELECTOR,
  NEXT_DATA_SELECTOR,
  QUESTION_TOGGLE_SELECTOR
} from "./constants.js";
import { normalizePath, parseAnalyticsAttrs, prettifySlug } from "./utils/url.js";

const DIFFICULTY_WORDS = new Set(["easy", "medium", "hard"]);

let nextDataCache;        // undefined = not parsed yet, null = absent/invalid
let contextCache = null;  // { pageKey, context }

// Contract §4.
export function getPageKey() {
  return normalizePath(window.location.pathname);
}

// Called on SPA route change: the cached page context belongs to the previous route.
export function resetPageContext() {
  contextCache = null;
}

function readNextData() {
  if (nextDataCache !== undefined) return nextDataCache;
  nextDataCache = null;
  try {
    const node = document.querySelector(NEXT_DATA_SELECTOR);
    if (node?.textContent) nextDataCache = JSON.parse(node.textContent);
  } catch (error) {
    nextDataCache = null;
  }
  return nextDataCache;
}

// __NEXT_DATA__ is server-rendered once and NOT refreshed on soft navigation, so it is
// only trusted while its own route (page template + query) still resolves to this path.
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
    if (value === undefined || value === null || value === "") {
      if (segment.startsWith("[[")) continue; // optional catch-all, absent from the URL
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

// Mirrors `composeShortName` in rv-api.js so a skill keeps the same display name whether
// it was created from a visited page or from the account sync: group label + qualifier
// ("Biology SL", "Math AA HL"). The page has no group short_name, so it comes from the
// route slug: `ib-biology` → "Biology", `ib-math` → "Math".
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
      const matches =
        (subtopicId && subtopic?.id === subtopicId) ||
        (!subtopicId && subtopicSlug && subtopic?.slug === subtopicSlug);
      if (matches && Number.isFinite(subtopic?.num_questions)) return subtopic.num_questions;
    }
  }
  return null;
}

function readQuestionsFromData(pageProps) {
  const questions = new Map();
  const queries = Array.isArray(pageProps?.dehydratedState?.queries)
    ? pageProps.dehydratedState.queries
    : [];

  for (const query of queries) {
    const list = query?.state?.data?.questions;
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item?.id) continue;
      const difficultyValue = item.difficulty?.value;
      questions.set(String(item.id), {
        ref: item.reference ?? null,
        subtopicId: item.subtopicId ?? null,
        difficultyLevel: typeof item.difficulty?.difficultyLevel === "string"
          ? item.difficulty.difficultyLevel.toLowerCase()
          : null,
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
    questions: new Map(),
    skillKey: null,
    source: "url"
  };

  const data = readNextData();
  if (data && nextDataMatchesLocation(data)) {
    const pageProps = data.props?.pageProps ?? {};
    const inner = pageProps.pageProps ?? {};
    const subject = pageProps.subjectPageLayoutProps?.subject;

    if (subject) {
      // Identity (slug) stays URL-derived so it cannot change between a hard load and
      // an SPA navigation; __NEXT_DATA__ only enriches the display names.
      context.subject.name = subject.name ?? context.subject.name;
      context.subject.shortName = subject.short_name ?? null;
      context.subject.displayName =
        composeSubjectDisplayName(route.subjectGroup, context.subject.shortName) ??
        context.subject.displayName;
    }
    if (inner.topic) {
      context.topic = { id: inner.topic.id ?? null, name: inner.topic.name ?? context.topic.name };
    }
    if (inner.subtopic) {
      const total = Number.isFinite(inner.subtopic.num_questions)
        ? inner.subtopic.num_questions
        : findSubtopicTotal(inner.subjectTree, inner.subtopic.id ?? null, context.subtopic.slug);
      context.subtopic.id = inner.subtopic.id ?? null;
      context.subtopic.name = inner.subtopic.name ?? context.subtopic.name;
      context.subtopic.total = Number.isFinite(total) ? total : null;
    }
    context.questions = readQuestionsFromData(pageProps);
    context.source = "next-data";
  }

  // skillKey is always route-derived: `${subjectGroup}/${subject}/${lastRouteSegment}`.
  context.skillKey = context.subject.slug && context.subtopic.slug
    ? `${context.subject.slug}/${context.subtopic.slug}`
    : null;
  return context;
}

export function readPageContext() {
  const pageKey = getPageKey();
  if (contextCache && contextCache.pageKey === pageKey) return contextCache.context;
  const context = buildContext(pageKey);
  contextCache = { pageKey, context };
  return context;
}

// pageProgress `skill` payload (contract §5), or null when this page is not a skill surface.
export function getSkillPayload(context = readPageContext()) {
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

// One entry per RV question on the page, deduped across the desktop + mobile action bars.
export function collectQuestions(pageKey = getPageKey()) {
  const toggles = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
  const questions = new Map();

  toggles.forEach((toggle, index) => {
    const attrs = parseAnalyticsAttrs(toggle.getAttribute("data-analytics-attrs"));
    const questionId = attrs.questionId || null;
    const ref = attrs.questionRef || null;
    const key = questionId
      ? `rv:${questionId}`
      : ref
        ? `ref:${ref}`
        : `${pageKey}#${index}`;
    // Audit M10: read the tick inside the toggle itself, never from a shared MUI ancestor.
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

  // The dots beside the label round RV's 0-100 difficulty up to half a star, so this is
  // within 5 points of the real value: close enough to spare the student a self-rating
  // when the page data is stale (soft navigation) or missing.
  const stars = Number.parseFloat(
    card.querySelector(DIFFICULTY_STARS_SELECTOR)?.getAttribute("aria-label") ?? ""
  );
  if (Number.isFinite(stars) && stars > 0 && stars <= 5) {
    meta.difficultyValue = stars * DIFFICULTY_POINTS_PER_STAR;
  }

  const nodes = [...card.querySelectorAll("p, span")].slice(0, 60);
  for (const node of nodes) {
    const text = (node.textContent ?? "").trim().toLowerCase();
    if (!text || text.length > 20) continue;
    if (meta.difficultyLevel === null && DIFFICULTY_WORDS.has(text)) meta.difficultyLevel = text;
    if (meta.calculatorAllowed === null) {
      if (text === "no calculator") meta.calculatorAllowed = false;
      else if (text === "calculator") meta.calculatorAllowed = true;
    }
  }
  return meta;
}

// Accepts a questionKey or an entry from collectQuestions().
export function getQuestionMeta(entry) {
  const context = readPageContext();
  const resolved = typeof entry === "string"
    ? collectQuestions(context.pageKey).get(entry) ?? null
    : entry ?? null;

  const questionId = resolved?.questionId ?? null;
  const fromData = questionId ? context.questions.get(questionId) ?? null : null;
  const fromDom = fromData && fromData.difficultyLevel !== null && fromData.calculatorAllowed !== null
    ? { difficultyLevel: null, difficultyValue: null, calculatorAllowed: null }
    : readCardMeta(questionId, resolved?.element ?? null);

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

// How RV itself marked a multiple-choice question, or null when no answer is selected
// (or the question is not multiple choice). RV decrypts the mark scheme client-side, so
// its own marking in the card is the only place the verdict is visible.
export function readAnswerOutcome(entry) {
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
