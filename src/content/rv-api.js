// Thin client for Revision Village's own (private, undocumented) API.
// Endpoint reference and capture notes live in docs/rv-api.md — keep both in sync.
//
// This module is read-only against RV: it never writes question states, never
// refreshes tokens and never logs a token, an email or a user id. It produces the
// `rvSync` event (contract) for the background reducer; the caller decides when.

const API_ORIGIN = "https://api.revisionvillage.com";
const REQUEST_TIMEOUT_MS = 15000;
const PAGE_SIZE = 99; // the API rejects per_page >= 100 ("Per page must be less than 100")
const ID_CHUNK = 100;
const MAX_PAGES = 300; // ~30k rows — a hard stop so a broken `total` cannot loop forever.

const COOKIE_PREFIX = "CognitoIdentityServiceProvider.";

export class RvApiError extends Error {
  // kind: "unauthorized" | "timeout" | "network" | "http" | "parse" | "no-token"
  constructor(kind, message) {
    super(message);
    this.name = "RvApiError";
    this.kind = kind;
  }
}

function parseCookies() {
  const raw = typeof document !== "undefined" ? document.cookie : "";
  const out = new Map();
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
      /* leave the raw value: tokens are not URL-encoded in practice */
    }
    out.set(name, value);
  }
  return out;
}

// `CognitoIdentityServiceProvider.<clientId>.<loginId>.accessToken`. Several logins can
// linger in the cookie jar, so the one named by `<clientId>.LastAuthUser` wins.
export function readAccessToken() {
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

export async function apiPost(path, body) {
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

// List endpoints answer `{ data, pagination: { page, per_page, total } }`.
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

// RV's `subject.short_name` is only the qualifier for most subjects ("SL", "HL", "AA HL"),
// so on its own it reads as a nonsense skill label. The subject group carries the actual
// name ("Biology", "Math"), hence "Biology SL" / "Math AA HL".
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
  // Optional enrichment: a failure here must not lose the whole sync.
  const byEntity = new Map();
  for (const batch of chunk(entities, ID_CHUNK)) {
    let rows;
    try {
      rows = await apiPost("/users/v1/progress/entities", { entities: batch });
    } catch (error) {
      if (error instanceof RvApiError && error.kind === "unauthorized") throw error;
      return byEntity; // partial or empty → null percentages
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

// Builds the `rvSync` event. Returns null when the user is not signed in.
// Throws RvApiError on a failing required call (caller logs one line and skips).
export async function collectSyncPayload() {
  if (!readAccessToken()) return null;

  const completedRows = await searchAll("/users/v1/questionbank/question_state/search", {
    withStatuses: ["complete"]
  });

  const completed = [];
  const subjectIds = new Set();
  const subtopicSubject = new Map(); // subtopicId -> subjectId
  for (const row of completedRows) {
    const questionId = text(row?.question_id);
    if (!questionId) continue; // malformed row: skip, never throw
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
    (count, row) => (row?.status === "complete" ? count + 1 : count),
    0
  );

  const flagRows = await searchAll("/users/v1/question_flag/search", { withFlagTypes: ["revisit"] });
  const revisitSet = new Set();
  for (const row of flagRows) {
    const questionId = text(row?.question_id);
    if (questionId) revisitSet.add(questionId);
  }

  // Catalogue: whole lists are small and let us resolve group/subject slugs in one call each.
  const [subjectRows, groupRows] = await Promise.all([
    searchAll("/content/v1/subjects/search", {}),
    searchAll("/content/v1/subject_groups/search", {})
  ]);

  const groupById = new Map();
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

  const topicRows = involvedSubjectIds.length
    ? await searchAll("/content/v1/topics/search", { withSubjectIds: involvedSubjectIds })
    : [];
  const topics = new Map();
  for (const topic of topicRows) {
    const id = text(topic?.id);
    if (!id) continue;
    topics.set(id, { name: text(topic?.name), slug: text(topic?.slug), subjectId: text(topic?.subject_id) });
  }

  const topicIds = [...topics.keys()];
  const subtopicRows = [];
  for (const batch of chunk(topicIds, ID_CHUNK)) {
    subtopicRows.push(...(await searchAll("/content/v1/subtopics/search", { withTopicIds: batch })));
  }

  const neededSubtopicIds = new Set(subtopicSubject.keys());
  const subtopicMeta = new Map();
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
    syncedAt: new Date().toISOString(),
    subjects,
    subtopics,
    completed,
    quizCompleted,
    revisitQuestionIds: [...revisitSet]
  };
}
