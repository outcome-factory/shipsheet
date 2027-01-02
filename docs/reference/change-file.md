# Change file

Back to the [README](../../README.md).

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

| Field | Meaning |
|---|---|
| `kind` | `feature` or `fix` |
| `title` | What the user can now do |
| `sentence` | One plain sentence for the release note |
| `picture` | A still .svg, unless pictures are off |
| `no-note` | A reason, in place of the title, sentence and picture, for a feature only a developer feels |
| `pull` | The number of the pull request, for a late note whose merge is older than the last release |

`src/change.mjs` reads it (`parseChangeFile`), and also the old pull request lines `Kind:`, `Title:`, `Note:`, `Picture:` and `No note:` (`parseDescription`), giving the same record. The check and the release both read a change file with `parseChangeFile`: when a merged pull request adds a file under `.shipsheet/changes/`, the release reads it at the merge commit and uses it; the description is the fallback. A missing or unknown field is refused with its name.

## Late notes

A change file with `kind: feature`, a note and `pull` is a late note. The next release announces it once, even when its merge is older than the cursor of the last release. A note whose title or line the feed or the held notes already hold is left out, and the same note from two changes counts once.
