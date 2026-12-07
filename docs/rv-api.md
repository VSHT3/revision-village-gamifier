# Revision Village private API (observed)

Revision Village has no public API. Everything below was observed on 2026-11-09 from the
site's own network traffic and its Next.js bundle (`_app-*.js`, `pages/dashboard-*.js`,
OpenAPI-generated axios clients). It can change without notice. If the sync stops working,
re-capture the site's requests (DevTools → Network, filter `api.revisionvillage.com`) and
update this file together with `src/content/rv-api.js`.

## Authentication

- Login is AWS Cognito (Amplify). The tokens live in **non-HttpOnly cookies** on
  `revisionvillage.com`:
  `CognitoIdentityServiceProvider.<clientId>.<loginId>.accessToken` (also `idToken`,
  `refreshToken`, `LastAuthUser`).
- API calls send `Authorization: Bearer <accessToken>`.
- The access token is a JWT that lives about one hour. The site refreshes it itself. The
  extension never refreshes tokens. It reads the current cookie for each sync and skips the
  sync when the cookie is missing or the API answers 401/403.
- CORS: the API answers preflights for `https://www.revisionvillage.com`, so a content
  script running on that origin can call it with `fetch` without extra host permissions.

## Base URLs

| Base | Contents |
|---|---|
| `https://api.revisionvillage.com/users/v1` | per-user state: question states, flags, progress, user profile |
| `https://api.revisionvillage.com/content/v1` | catalogue: subject groups, subjects, topics, subtopics |
| `https://api.revisionvillage.com/access/v1/graphql-v2` | subscriptions/access (not used) |

List/search endpoints are `POST …/search` with body `{ filter, pagination?, sort_by? }` and
return `{ data: [...], pagination: { page, per_page, total }, sort_by }`. Without
`pagination` the whole result set comes back in one page. When `pagination` is sent,
`per_page` must be below 100 (`400 InputValidationError: Per page must be less than 100`);
the extension pages with `per_page: 99`. Unknown filter keys are rejected
with `400 APIValidationError` naming the bad property.

## Endpoints used by the extension

### Questionbank completion states
`POST /users/v1/questionbank/question_state/search`

```json
{ "filter": { "withStatuses": ["complete"], "withSubjectIds": ["<subjectId>"], "withQuestionIds": ["<questionId>"] },
  "pagination": { "page": 1, "per_page": 99 } }
```
All filter keys are optional; `{ "filter": {} }` returns every state of the user.
Row: `{ id, user_id, question_id, subject_id, topic_id, subtopic_id, status: "complete"|"incomplete", created_at, updated_at, deleted_at, answer }`.
`answer` is the option the student picked on a multiple-choice question (`"C"`), `null` otherwise
— it does not say whether that option was right.
Un-ticking a question on the site leaves the row with `status: "incomplete"`.
The site itself writes with `PUT /users/v1/questionbank/question_state` (the extension never writes).

### Quiz completion states
`POST /users/v1/quiz/question_state/search` with `{ "filter": {} }`.
Row: `{ id, user_id, question_id, quiz_id, status, created_at, updated_at, deleted_at }`.
Siblings with the same shape exist for `revision_ladder`, `mock_exam_paper`,
`prediction_exam_paper`.

### Revisit bookmarks
`POST /users/v1/question_flag/search` with `{ "filter": { "withFlagTypes": ["revisit"] } }`.
Row: `{ id, user_id, question_id, flag_id, flag_type: "revisit", created_at, updated_at, deleted_at, subject_id, topic_id, subtopic_id }` (the subject/topic/subtopic fields are often `null`).

### Progress percentages
`POST /users/v1/progress/entities`

```json
{ "entities": [ { "subject_id": "<subjectId>", "entity_type": "questionbank_subtopic", "entity_id": "<subtopicId>" } ] }
```
`entity_type` ∈ `questionbank_topic, questionbank_subtopic, quiz, revision_ladder, mock_exam_paper, prediction_exam_paper, case_study, flashcard_deck`.
Response: `[ { entity_id, entity_type, progress_percentage } ]`.

`progress_percentage` is a **0–1 fraction despite its name** (live account: `0.06` for a subtopic with 1 completed question, i.e. 1/16 — reading it as 0–100 produced absurd subtopic sizes like 6190). It is also **frequently `0` for subtopics that do have completions**, so it is only a hint: the reducer derives a subtopic total as `round(count / pct)` when `0 < pct <= 1` (`round(count * 100 / pct)` for the rare `pct > 1`), never below the completed count, and derives nothing when `pct <= 0`. A real count from a visited questionbank page (`num_questions`) always wins and is recorded as the skill's `totalSource: "page"`.

### Catalogue
- `POST /content/v1/subjects/search` `{ "filter": {} }` → subjects `{ id, name, short_name, slug, subject_group_id, status, … }` (55 at capture time).
- `POST /content/v1/subject_groups/search` `{ "filter": {} }` → `{ id, name, short_name, slug: "ib-math", … }`.
- `POST /content/v1/topics/search` `{ "filter": { "withSubjectIds": [...] } }` → `{ id, name, subject_id, slug, label: "Topic 4", index, … }`.
- `POST /content/v1/subtopics/search` `{ "filter": { "withTopicIds": [...] } }` → `{ id, name, topic_id, slug, index, description, … }` (`withSubjectIds` is rejected here).

Website URLs are built from slugs: `/<group.slug>/<subject.slug>/questionbank/<topic.slug>/<subtopic.slug>`.

## Not available to students

`/content/v1/questions/search` and `/content/v1/questions/{id}` answer `403 Forbidden`, so
question difficulty, marks and calculator flags for imported history are unknown. They only
arrive through `__NEXT_DATA__` when the student opens the page.

## Page data and markup the extension reads

- Question objects in `__NEXT_DATA__` carry `type` (`MCQ`, `SAQ`, `ERQ`, `DBQ`) and `markScheme`,
  but the mark scheme is encrypted (`U2FsdGVkX1…`, decrypted client-side), so the correct option
  of a multiple-choice question cannot be read from data.
- The verdict is therefore read from the card: once an option is chosen, RV adds an `svg` mark
  inside the correct option's button (always) and inside the chosen button when it is wrong. One
  marked button = answered correctly, two = wrong. The answer buttons have no analytics
  attributes; they are found as single-letter `button`s inside the card (`#<questionId>`).
- `__NEXT_DATA__` is stale after a soft navigation. Difficulty then comes from the card: the
  Easy/Medium/Hard label plus the MUI rating `[role="img"][aria-label="1.5 Stars"]`, which is
  the 0–100 value divided by 20 and rounded up to half a star.
