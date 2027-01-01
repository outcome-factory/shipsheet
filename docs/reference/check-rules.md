# Check rules

Back to the [README](../../README.md).

`src/check.mjs` (`checkChange`) checks one pull request with no import from the engine. Each rule gives `pass`, `fail` or `skipped`, and a failed rule gives one plain sentence that names the rule and the fix.

| Rule | What it holds |
|---|---|
| `change-file` | A pull request that changes shipped files needs a change file. Bot pull requests, and pull requests that change only not-shipped files, need none. |
| `change-fields` | The change file reads and holds the fields it needs. |
| `wording` | A feature people see has a title of 2 to 6 words and one active sentence of at most 25 words, with no developer term. |
| `title-unique` | No title repeats one already in the notes feed. |
| `picture` | The picture is a still .svg whose smallest text is at least 10 px at 1440, 1000 and 700 px. |
| `private-words` | No private word is in the text. With no list the rule is left out. |
| `style` | The settings file reads. |

## In the gate

`src/run.mjs` runs `checkChange` on a pull request in the `gate` workflow. It reads the pull request event, the files changed against the base, the change file and its picture, and the titles already in `.shipsheet/changes/` on the base. A failed rule is an error line, and a skipped rule is a notice.

- `.shipsheet/not-shipped` lists the globs, one a line, that need no change file. `#` starts a comment.
- The repository secret `SHIPSHEET_PRIVATE_WORDS`, one word a line, gives the word list. It is never kept in a file, and a message never shows a word. A product that sets no list skips the rule. The release step stops when a merged note holds a listed word.
