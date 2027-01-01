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
