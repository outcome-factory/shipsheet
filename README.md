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

Fields: `kind` (`feature` or `fix`), `title`, `sentence`, `picture` (an .svg), or `no-note: <why>` for a feature only a developer feels. An optional `pull: <number>` names the pull request that made the change when its merge is older than the last release's cursor (see Late notes). `src/change.mjs` reads it (`parseChangeFile`) and also the old pull request lines `Kind:`, `Title:`, `Note:`, `Picture:`, `No note:` (`parseDescription`), giving the same record. A missing or unknown field is refused with its name.

## Add it to a product

In the product's folder: `node <path to shipsheet>/scripts/setup.mjs [--notes old-notes.json]`. It writes `.shipsheet/settings.json` (writing `default`, pictures `default`), `.github/workflows/shipsheet.yml` (a check job on pull requests and a release step on main, both `uses: outcome-factory/shipsheet@<the commit the command runs from>` with `mode` and `trial`) and one pointer line in `AGENTS.md` (or `CLAUDE.md` when that is the file there). It asks nothing, keeps every file that is there, says what it wrote, and a second run changes nothing. A private repository is refused with one sentence. `--notes` is a list of old notes that fills `.shipsheet/feed.json`, which the first release starts its feed from.

## Release

`scripts/release.mjs --repo <owner/name> [--also <owner/name>] [--done ids] [--cancelled ids] [--upload] [tags]` picks the version (`src/version.mjs`: a feature raises the middle number, a fix the last), writes `release-notes.md`, the feed `notes.json`, `shipsheet.json` (`{ version, notes: [{ title, sentence, kind, from }] }`, an empty list when nothing is new) and `held.json`, and with `--upload` makes the release `v<version>` at `--target` (when it does not exist) and adds them to it. `--trial` makes the version, the notes and the files and publishes nothing. The logic is in `src/release-run.mjs`. `--also` reads a second repository's merged pull requests; a note whose `Outcome:` line names an outcome not in `--done` is held until it is done.

## Late notes

A change file with `kind: feature`, a note and `pull: <number>` is a late note: the next release announces it once, even when that merge is older than the cursor of the last release. The release reads these files in `.shipsheet/changes/` (`readLate` in `src/release-run.mjs`); a note whose title or line the feed or the held notes already hold is left out, so each is announced once. The same note from two changes counts once. This repository uses it for its own three features (the release step, the setup command and the settings file), with their pictures in `.github/notes/`; `src/own-notes.test.mjs` runs a trial release on this tree and reads 3 entries in `notes.json`.

## Status

`.github/workflows/status.yml` runs on each merge to main and once a day. It runs `scripts/status.mjs` and writes `status.json` on the branch `status`: `{ writtenAt, lines: { <name>: { value, items: [{ name, ok }] } } }`. A line whose part fails has `value` 0, no items and an `error`. The job keeps every line it does not own. Add a line by adding a function to `LINES` in `src/status.mjs`. `setupTests` runs the four cases of the setup command (first change, files kept, second run, private refused); `value` is how many passed. `drills` (`src/drills.mjs`) plants 12 bad notes, each breaking one rule, and one good note that must pass; an item is `ok` when the check refused its note, and `value` is how many bad notes got through. When the good note is refused, the line has no `value`, no items and an `error`, and the job fails after it publishes. The release workflow calls the status workflow as its last job, because a release made with the default token starts no other job. `pastNotes` replays the 51 notes saved in `src/fixtures/past-notes.json`; `value` is how many came out equal. `realReleases` (`src/realreleases.mjs`) reads the newest 10 releases that hold `shipsheet.json` across all products: each public repository of the owners named in the repository variable `SHIPSHEET_OWNERS` that holds `.shipsheet/settings.json` on its default branch, and this one. A release is right when its version fits its notes, each change file added since the release before it is in its notes, and each picture it adds to the feed opens. Each release is one item, `<product>: <version>`, with the fault after it when it is wrong; `value` is how many are wrong. A release that could not be read is left out of `items` and named in `error`. `realNotes` (`src/realnotes.mjs`) takes the newest 10 notes, across the same products as `realReleases`, from releases that hold `shipsheet.json`, and checks each with the newest rules and the settings of its own product. An item is named `<product>: <version> <title>`, with the broken rules after it; `value` is how many notes break a rule. The private word rule does not run there (its word list is a secret only the product holds) and a note that could not be read is left out of `items`.

## Checking a change

`src/check.mjs` (`checkChange`) checks one pull request with no import from the engine. Each rule gives `pass`, `fail` or `skipped`, and a failed rule gives one plain sentence that names the rule and the fix:

- `change-file`: a pull request that changes shipped files needs a change file. Bot pull requests, and pull requests that change only files in the not-shipped list, need none.
- `change-fields`: the change file reads and holds the fields it needs.
- `wording`: a feature people see has a title of 2 to 6 words and one active sentence of at most 25 words, with no developer term.
- `title-unique`: no title repeats one already in the notes feed.
- `picture`: the picture is a still .svg whose smallest text is at least 10 px at 1440, 1000 and 700 px.
- `private-words`: no private word is in the text. The caller passes the word list, read from a repository secret and never kept in a file. A message never shows the word. With no list the rule is left out, with no warning. A product that passes a list keeps the rule, and the release step stops when a merged note holds a listed word.

## Running the check in the gate

`src/run.mjs` runs `checkChange` on a pull request in the `gate` workflow (step after the tests). It reads the pull request event, the files changed against the base, the change file and its picture, and the titles already in `.shipsheet/changes/` on the base. A failed rule is an error line with its plain sentence; a skipped rule is a notice.

- Not shipped: `.shipsheet/not-shipped` lists the globs (one a line, `#` for a comment) that need no change file.
- Private words: the repository secret `SHIPSHEET_PRIVATE_WORDS`, one word a line, given to the step as an environment value. It is never kept in a file and a message never shows a word. A product that sets no list skips the rule with no warning. Private words are checked before the push, by the push screen on the machine that pushes, and not in GitHub; this repository keeps no word list in GitHub.

## The GitHub step

`action.yml` at the root runs Shipsheet as a step of a product's own jobs. Pin it to a commit:

```yaml
- uses: <owner>/shipsheet@<full commit>
  with:
    mode: check      # a pull request: checks its change file (give private-words from a secret)
```

```yaml
- uses: <owner>/shipsheet@<full commit>
  with:
    mode: release    # a merge to main: picks the version, makes the release, adds notes.json, shipsheet.json and held.json
    trial: false     # true: makes the version, the notes and the files and publishes nothing
```

Release mode needs only the default token of the repository (`contents: write`). A merge that changes only files in `.shipsheet/not-shipped`, or that brings no new change, makes no release. When the repository has no release yet, the step makes one release for each merged pull request, oldest first, so the feed starts with its own history. Each release holds `notes.json`, `shipsheet.json`, `held.json` and `cursor.json` (the time of the newest merge it covers; the next release counts merges after it). The default token cannot tag every old commit: the release then points at the tip of the default branch and the cursor keeps the order right. This repository uses it from its own checkout (`uses: ./`): the `gate` workflow checks each pull request and `.github/workflows/release.yml` releases each merge; run that workflow by hand with trial on to see a version and notes without publishing.

## Style

`.shipsheet/settings.json` picks the style: `{ "writing": "default" | "<path of an own guide>", "pictures": "default" | "<path of an own guide>" | "off" }`. A missing file means both `default`. The default guides are `src/styles/writing.md` and `src/styles/pictures.md`; an own guide is Markdown with one json block of limits that code reads (`src/style.mjs`):

- writing: `titleWords` (fewest and most), `sentenceWords`, `bannedWords`.
- pictures: `minTextPx`, `viewports`, `cardWidth` (a width for each viewport), `colours` (allowed `#rrggbb` list, or `null`).

The active style gives the limits of the `wording` and `picture` rules and of the release. With pictures `off`, a feature needs no picture, the check and the release pass without one, and no note carries one. Fixed in every style: the kind, a title and a sentence on a feature people see, no private words, no repeated title. A settings file that cannot be read fails the check with the `style` rule.

The status line `styleTests` (`src/styletests.mjs`) has 6 items, one for each mix of writing (`default`, `own`) and pictures (`default`, `own`, `off`); an item is `ok` when a change made under that mix passes the check and comes out as a note in a release. `value` is how many are `ok`.
