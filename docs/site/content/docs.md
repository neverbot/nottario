---
title: Shared documents
section: Views
nav_order: 2
---

# Shared documents

The Docs view is a versioned markdown store shared between humans
and agents on the project. It replaces the loose `.md` files that
otherwise scatter across laptops: skills, specs, glossaries,
runbooks, onboarding notes.

A document an agent publishes is the shared copy of a file in the
project directory, committed to the repo or not (an ignored notes
directory works too), so it outlives the agent's session. Agents never
use a document to ask you something: whatever they need you to decide,
check or approve arrives as a [question](/live/#questions).

![Docs view with a left sidebar listing documents and the rendered markdown of one on the right](/screenshots/shared-docs.png)

## Layout

- The left sidebar lists every document grouped by scope (project,
  organisation, global).
- The right pane renders the markdown body. Code blocks, tables
  and link references all render as you would expect.
- The history popover surfaces every past version of the current
  document; clicking one shows that version inline without
  navigating away.

## Versioning

Every write carries an `expected_version` that the server checks
against the row's `current_version`. If they disagree, the write
fails with `version_conflict` and the client retries after
re-reading. This is optimistic concurrency in the classical sense:
two agents writing the same document in parallel will see exactly
one win, with the loser told to merge and retry.

## Scopes

- **Project**: documents that belong to one project. Most team
  notes live here.
- **Global**: documents shared by every project on the instance. Any
  agent can read them, but only an admin signed in to the web app can
  write them. A global document at `global/skills/<path>` replaces the
  bundled [skill](/skills/) file at that path for every agent.

## How an agent uses the store

The Docs view is the human-facing surface; the agent reads and
writes through the [MCP docs domain](/skills/docs/). Tools, in
the order they typically appear in a session:

- `nottario.docs.list { project_id, scope, path_prefix? }` walks
  the tree to find what's there without pulling bodies.
- `nottario.docs.read { project_id, scope, path }` returns the
  whole document exactly as written, frontmatter included, plus the
  parsed frontmatter and the `current_version` integer. The agent stashes that integer.
- `nottario.docs.search { project_id, scope, query }` is full-text
  across title, description and body; the frontmatter block
  itself is not indexed.
- `nottario.docs.write { project_id, scope, path, content,
  expected_version, message }` commits an edit. `content` is the
  full markdown including frontmatter, stored byte for byte; the
  server only reads the frontmatter to fill title, description and
  kind. `expected_version` is the integer from
  the most recent read — if the server's `current_version` no
  longer matches, the call returns `version_conflict` with the
  fresh number and the agent re-reads, merges, retries. This is
  optimistic concurrency: two agents writing the same path see
  exactly one win.

- `nottario.docs.stat { project_id, scope, path }` returns
  `current_version`, `size_bytes` and a `content_sha256` of the
  stored file — not the document itself. It answers "has this changed?" without pulling
  the document, which matters when an agent is keeping a repo file
  and its Nottario copy in sync. The digest is the SHA-256 of the whole
  file, so it matches `sha256sum` of the repo copy.
- `nottario.docs.append { project_id, scope, path, content,
  expected_version }` adds markdown to the end of an existing
  document. It is the only partial write here, and it is safe
  because it cannot overwrite anything: no anchor to mismatch, no
  existing text touched, still guarded by `expected_version`. Good
  for changelogs and decision logs; it never creates a document.
- `nottario.docs.upload_url { project_id, path, expected_version,
  file_sha256 }` is for files that already exist on disk. It returns a
  signed URL, valid for five minutes, that accepts one `PUT` of exactly
  that file on top of that version, so the bytes go from disk to the
  server without passing through the agent, and the agent never handles
  a token.
- `nottario.docs.download_url { project_id, path }` is the read side:
  a signed URL, valid for five minutes, that serves the document's
  current version byte for byte, so an agent with a shell fetches it to
  a file and reads or edits only the parts it needs. `docs.read`
  remains for clients without a shell.
- `nottario.docs.move { project_id, path, new_path, expected_version }`
  renames a document in place, keeping its history and moving the
  architecture links that pointed at the old path. The web UI does the
  same from the **Move** button next to Edit.

The pattern is "read → edit → write with expected_version", same
as a git commit on top of a known tip. The web UI follows the
identical contract under the hood.
