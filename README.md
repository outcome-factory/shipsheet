# shipsheet

One change, one Markdown file under `.shipsheet/changes/`:

```
---
kind: feature
title: Export a board
sentence: Export a board as CSV from its menu.
picture: .github/notes/export.svg
---
Free text for developers.
```

Fields: `kind` (`feature` or `fix`), `title`, `sentence`, `picture` (an .svg), or `no-note: <why>` for a feature only a developer feels. `src/change.mjs` reads it (`parseChangeFile`) and also the old pull request lines `Kind:`, `Title:`, `Note:`, `Picture:`, `No note:` (`parseDescription`), giving the same record. A missing or unknown field is refused with its name.

## Release

`scripts/release.mjs --repo <owner/name> [--also <owner/name>] [--done ids] [--cancelled ids] [--upload] [tags]` picks the version (`src/version.mjs`: a feature raises the middle number, a fix the last), writes `release-notes.md`, the feed `notes.json`, `shipsheet.json` (`{ version, notes: [{ title, sentence, kind, from }] }`, an empty list when nothing is new) and `held.json`, and with `--upload` adds them to the release. `--also` reads a second repository's merged pull requests; a note whose `Outcome:` line names an outcome not in `--done` is held until it is done.

## Status

`.github/workflows/status.yml` runs on each merge to main and once a day. It runs `scripts/status.mjs` and writes `status.json` on the branch `status`: `{ writtenAt, lines: { <name>: { value, items: [{ name, ok }] } } }`. A line whose part fails has `value` 0, no items and an `error`. The job keeps every line it does not own. Add a line by adding a function to `LINES` in `src/status.mjs`. `pastNotes` replays the 51 notes saved in `src/fixtures/past-notes.json`; `value` is how many came out equal.

## Checking a change

`src/check.mjs` (`checkChange`) checks one pull request with no import from the engine. Each rule gives `pass`, `fail` or `skipped`, and a failed rule gives one plain sentence that names the rule and the fix:

- `change-file`: a pull request that changes shipped files needs a change file. Bot pull requests, and pull requests that change only files in the not-shipped list, need none.
- `change-fields`: the change file reads and holds the fields it needs.
- `wording`: a feature people see has a title of 2 to 6 words and one active sentence of at most 25 words, with no developer term.
- `title-unique`: no title repeats one already in the notes feed.
- `picture`: the picture is a still .svg whose smallest text is at least 10 px at 1440, 1000 and 700 px.
- `private-words`: no private word is in the text. The caller passes the word list, read from a repository secret and never kept in a file. A message never shows the word. With no list the rule is `skipped` and says it did not run; the release step checks it again.
