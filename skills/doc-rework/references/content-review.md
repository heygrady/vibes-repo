# Reviewing content before copy editing

This reference covers step 2 of [doc-rework](../SKILL.md): reading a document section by section
against its purpose card to decide what belongs, what moves, and what needs sharpening before any
sentences are rewritten.

## Contents

- [Build the section table](#build-the-section-table)
- [Working with a grown document](#working-with-a-grown-document)
- [Worked example](#worked-example)
- [Questions to ask of each section](#questions-to-ask-of-each-section)
- [Turning common finds into good writing](#turning-common-finds-into-good-writing)
- [Check the whole document](#check-the-whole-document)

## Build the section table

Read the source first (code, commands, decisions), keep the purpose card in view, and walk through
the existing document one heading at a time. Give every section one decision:

| Decision  | Meaning                                                                             |
| --------- | ----------------------------------------------------------------------------------- |
| `keep`    | Does the right job for this reader, in the right place                              |
| `sharpen` | Does the right job, but buries the point, lacks the reason, or reads unclearly      |
| `merge`   | Belongs with another section in this document so the reader sees one coherent piece |
| `move`    | True and useful, but owned by another document or a new reference file              |
| `cut`     | Does no job for this reader                                                         |

Use four columns: **Section**, **Job for this reader**, **Decision**, and **Note**. In practice,
`sharpen` is the most common decision; `cut` is reserved for sections that serve no job on the
purpose card.

## Working with a grown document

The most common document you will rework is one that grew over time as different authors each added
a paragraph at the end. Its headings reflect the order things happened, not the order a reader
needs them.

1. **Group by reader and reason to change.** Put every section beside the others that serve the
   same reader and change for the same reason. Distinct groups reveal the subjects hiding inside
   one file.
2. **Choose the one subject this document keeps.** Match it to the purpose card.
3. **Give the other subjects homes.** Route each outside group to an existing neighbour or a new
   file on the promotion ladder ([good-documents.md](good-documents.md#the-promotion-ladder)).
4. **Rebuild the order from the purpose card.** Arrange the remaining sections in the order the
   reader needs them, leaving the old heading sequence behind.

## Worked example

Purpose card for `packages/retry/README.md`:

- **Reader:** a TypeScript developer adding `@acme/retry` to an HTTP client.
- **Question:** is this the package I need, and how do I wrap one request?
- **Outcome:** one working retry call and a pointer to the full option reference.
- **Tasks:** (1) confirm Node version and `Retry-After` support; (2) wrap a `fetch` call with custom
  backoff; (3) find how to run the package tests locally.
- **Neighbours:** `docs/options.md` (every option and edge case), `CHANGELOG.md` (version history).

| Section                       | Job for this reader                                       | Decision  | Note                                                                   |
| ----------------------------- | --------------------------------------------------------- | --------- | ---------------------------------------------------------------------- |
| Introduction                  | Says the library is lightweight and reliable              | `cut`     | Sales copy; open with the one-line summary matching `package.json`     |
| Installation                  | Shows how to add the package                              | `keep`    | Matches `package.json` name and install command                        |
| Quick start                   | Shows one working `fetch` call wrapped in `retry()`       | `sharpen` | Add default retry count and why `429` is retried                       |
| Configuring backoff           | Explains how to pass a custom backoff function            | `merge`   | Fold into Quick start right after the basic call                       |
| API options (120 lines)       | Lists every flag, default, and jitter formula             | `move`    | Move full table to `docs/options.md`; keep a one-line link here        |
| Common errors                 | Shows how to inspect `RetryExhaustedError`                | `sharpen` | Keep last as troubleshooting; show which fields to read on the error   |
| Don't retry POST requests     | Warns against retrying non-idempotent writes              | `sharpen` | Lead with the `Idempotency-Key` pattern and why                        |
| Contributing and license      | Links to the repo's contributing guide and license        | `keep`    | Already links to root files instead of copying them                    |

**Missing:** how to run the package's tests locally, and what Node version it requires (from
`package.json` `engines`).

## Questions to ask of each section

- What concrete decision or action does this section enable for the reader on the purpose card?
- Could this reader finish the purpose card's tasks without it?
- Does another document already own this subject, or would it be a cleaner home?
- Is this current truth, or is it a dated record or story about how things used to be?
- Does the heading tell someone skimming what they will find inside?
- Does it state what to do and why, rather than only listing constraints?

## Turning common finds into good writing

When a section earns a `sharpen` or `cut`, reshape it around what the reader needs.

### How a document relates to its reader

Text that greets, cheers, sells, asks rhetorical questions, tells readers who they are, apologizes,
or talks about the document itself meets the reader in a way they did not come for. Open directly
with what they came for.

- Before:
  > Whether you're a hobbyist or a seasoned professional, step into the world of resilient HTTP
  > requests! Tired of flaky APIs ruining your day? You've come to the right place. In this README
  > we'll show you everything you need to get started.
- After:
  > `@acme/retry` retries failed async calls with exponential backoff, jitter, and `Retry-After`
  > support. Targets Node 24+ with zero runtime dependencies.

### Introduces what the heading already said

Open with the first useful fact or action so the reader gets value on line one.

- Before:
  > ## Configuration
  >
  > In this section, we will walk through the various configuration options available in
  > `@acme/retry` so you can customize its behavior to suit your application.
- After:
  > ## Configuration
  >
  > Pass an options object as the second argument to `retry()`. Every option is optional; the
  > defaults retry three times on network errors and `429`/`503` responses with exponential backoff.

### Benefits and sales copy in a technical document

Replace adjectives with what the package actually does, its interface, and its limits.

- Before:
  > Our blazing-fast, battle-tested, zero-bloat backoff scheduler gives modern TypeScript teams the
  > resilience they deserve.
- After:
  > Computes capped exponential delays with full or equal jitter and honours `Retry-After` headers
  > in seconds or HTTP-date format.

### History inside current truth

Write current behavior in the present tense. Keep past designs and migration notes in a changelog
or decision record.

- Before:
  > Originally `retry()` took a `delayMs` number, and in v2 we changed it to an options object
  > because teams needed jitter too. Pass `{ baseDelayMs: 200 }` now instead of a bare number.
- After:
  > Pass `{ baseDelayMs: 200 }` to set the initial delay. (Upgrading from v1? See the
  > [v2 migration note](CHANGELOG.md#200).)

### A rule with its incident

Keep the rule and the operational reason that helps a reader apply it. Move the incident story to
field notes or a ticket if it is worth keeping.

- Before:
  > After our checkout worker hung for 40 minutes in March when the upstream API returned 503s
  > without closing sockets, we require every call to set `timeoutMs`.
- After:
  > Set `timeoutMs` on every call so a stalled upstream socket cannot hold a worker open
  > indefinitely.

### Repeated setup instructions

Keep one authoritative setup section in the document that owns it, and link there so updates land
in one place.

- Before:
  > Run `yarn install`, copy `.env.example` to `.env`, set `API_URL`, and start the proxy with
  > `yarn dev:proxy` before running the example.
- After:
  > Start the local environment first (see [Local setup](../../docs/development.md#local-setup)),
  > then run `yarn example:retry`.

### A list of prohibitions

Lead with the working pattern and its reason. Save plain limits for safety, data loss, money, or
credentials, placed right next to what to do instead.

- Before:
  > Do not retry `POST` requests. Do not set `retries` to `0` to disable timeouts. Do not swallow
  > `RetryExhaustedError`.
- After:
  > Retry idempotent requests (`GET`, `HEAD`, `PUT`, `DELETE`). For `POST`, send an
  > `Idempotency-Key` header so a retry cannot duplicate a charge or record. Pass `timeoutMs` to
  > cap wait time, and handle `RetryExhaustedError` to log the last response status.

## Check the whole document

Once every section has a decision, step back and look at the outline you are about to build:

1. **Missing pieces:** list anything the purpose card's reader needs that is absent from the old
   document (required version, return type, link to a neighbour, a working example).
2. **Heading sequence:** read the kept, sharpened, and newly proposed headings alone from top to
   bottom. They should tell a complete, sensible story in the order the reader needs it.
3. **One owner:** verify that every `move` decision names a real destination, and that any newly
   created file follows the promotion ladder in
   [good-documents.md](good-documents.md#the-promotion-ladder).
