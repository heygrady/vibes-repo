# Domain review pattern catalog

Concrete examples of the six pattern classes, the domain blocker that pressured earlier code into
each compromise, and the structural fix. Names come from real passes (API integrations and
multi-stage data pipelines); the shapes repeat in every monorepo.

## 1. Identity & keying drift

| Symptom | Domain blocker that caused it | Structural fix |
| --- | --- | --- |
| Same concept (`Person`, `Player`, `Team`) drifted into 4–5 local shapes; domain normalizers flattened objects to bare strings and bolted on shadow `*_ids` arrays. | Missing dependency edge: the domain package didn't depend on the identity/directory package, so each module wrote its own parser. | Promote one canonical ref (`{ id?, name, ... }`) into the identity package, add the dependency edge, delete all local copies and shadow `*_ids` arrays. |
| Downstream grouping split one entity across two buckets (e.g., `v:301` and `c:acme`) or re-keyed records by display name. | Upstream normalizer dropped the entity's ID (`readRefName` returning `string \| null`), forcing downstream code to match by string. | Replace ID-dropping helpers with ref-preserving helpers (`EntityRef`, `SpecSectionRef`); join by ID first, falling back to folded text only when the upstream source truly sent no ID. |
| Numeric string ID (`"42"`) fell through to substring-matching names containing `"42"`, or blank string `""` coerced to ID `0`. | Inconsistent ID parsing (`typeof q === "number"` in one matcher, `Number(id)` without blank/finite guard in another). | Centralize `isRecordId` and strict numeric ID parsing; an ID only ever matches as an ID. |

## 2. Middle-format churn & entity mutation

| Symptom | Domain blocker that caused it | Structural fix |
| --- | --- | --- |
| One record reshaped 4 times (`Raw -> Normalized -> Card -> HeldWorkItem -> WorkItem`) with subtly different null rules at each hop. | Composition layer couldn't read IDs off `WorkItem`, so it invented a private bridge type (`HeldWorkItem`). | Make detail types extend summary types (`Card extends Summary`), keep canonical refs on `WorkItem`, and delete the bridge type. |
| Write responses had different JSON shapes from read responses (`due_date: null` disappeared on create/update). | Write guardrail ran a recursive `dropBlanks()` over the whole outcome including `record`. | Strip blanks only from previews and top-level optional metadata (`warnings`, `not_saved`); preserve `record` verbatim. |
| Eager display strings (`local_time`, `local_date`) computed inside domain normalizers even when callers only needed raw ISO instants for sorting/filtering. | No clear boundary between domain normalization and presentation edge. | Keep domain normalizers wire-faithful (ISO dates/instants, numeric values, ID refs); format for humans at the rendering edge. |

## 3. Fallback footguns & magic sentinels

| Symptom | Domain blocker that caused it | Structural fix |
| --- | --- | --- |
| Normalizers replaced missing titles/statuses with `"(no title)"`, `"unknown"`, `"User #4"`, or `{ id: 0, name: "Unknown" }`. Write verification then had to patch `{ ...record, name: saved.name }` back to raw fields so `unsavedFields` wouldn't be fooled. | Fear of nullable fields in consumers; no shared honesty rule. | Return honest `null` when upstream omits a field. Remove every raw-field patch hack in write verification. |
| A failed or 403 read came back as `[]` or `0` ("0 overdue items", "$0 cost exposure", `total_reported: items.length` when truncated). | Hand-rolled `try/catch` returning `[]` and per-tool envelope assembly. | Route every multi-source read through one `SourceReads` collector returning `null` on failure plus `completeness`; report `total_reported: null` whenever total is unknown or truncated. |
| Assumed timezone/locale silently applied with no note, or unconditionally emitted even when every project had a known zone. | Default clock constructed with `undefined` instead of the entity's own zone. | Construct the clock from the entity's zone; attach a note only when an assumption was actually made, and propagate it through every wrapper. |

## 4. Shadow & hidden mechanics

| Symptom | Domain blocker that caused it | Structural fix |
| --- | --- | --- |
| 9 different page readers; counts and searches only saw page 1. | No shared paging package. | Extract one list-reader package with honest truncation, `Total` handling, and page-cap protection. |
| Company/vendor bucketing duplicated across two rollup modules; post-write ID verification (`sent-links.ts`) split from scalar write verification (`save-check`); ID-or-number resolution copied in 3 tool files; list envelopes hand-built in 7 tools. | Each feature solved its immediate need inline; no one stopped after the 2nd copy to name the shared mechanic. | Consolidate into the owning package (`save-check`, `company-bucket.ts`, `resolveRecordId`, `listMeta`) — only create a new package when multiple workspaces need it. |

## 5. External boundary & protocol blind spots

| Symptom | Domain blocker that caused it | Structural fix |
| --- | --- | --- |
| Write tools sent undocumented field names that upstream silently dropped; assignee writes hit 403 because callers picked from the general directory instead of eligible-assignee endpoints. | Relying on memory or hand-written fixtures instead of upstream OpenAPI specs and option endpoints. | Guard every write payload in CI against a spec-derived field fixture; wire and cache upstream option/lookup endpoints (`potential_assignees`, `locations`, `statuses`) with `isRefusal`-only fallback. |
| Unbounded stream-to-blob buffering risked Worker OOM; redirect followed with `Authorization` header; `String.fromCharCode(...bytes)` risked V8 stack overflow above 64 KB. | Ad-hoc `fetch()` helpers written per tool. | One shared download helper enforcing `https:` on initial URL and redirect, `redirect: "manual"` with auth stripped, dual `Content-Length` + streaming byte cap, and chunked base64. |

## 6. Downstream echoes (caught by Phase 5 audit)

These are the bugs that slip past even a clean burn-down—and why Phase 5's read-only echo sweep is
worth its weight in gold:

- A new write field (`drawing_revision_ids`) was wired into the request body, but forgotten in the
  post-write `not_saved` verifier.
- A new honesty field (`time_zone_note`) was computed in the briefing builder, then silently
  dropped when the app layer rebuilt the response with `compactObject({ ... })`.
- A `scheduled()` upkeep handler was exported in `worker.ts` and unit-tested, but `triggers.crons`
  was never added to `cloudflare.config.ts`.
- A background refresh counter incremented even when `SwrCache.read()` swallowed a 5xx refresh
  error inside `.catch(() => undefined)`.
- A webhook regex (`.*logs?`) matched `"Submittal Logs"` and invalidated `daily_logs` instead of
  `submittals`.
