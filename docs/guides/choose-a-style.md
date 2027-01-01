# Choose a style

Back to the [README](../../README.md).

`.shipsheet/settings.json` picks how notes are written and drawn. A missing file means both `default`.

## Keep the default style

```json
{ "writing": "default", "pictures": "default" }
```

The default writing guide is `src/styles/writing.md`: a title of 2 to 6 words and one sentence of at most 25 words, with no developer term. The default picture guide is `src/styles/pictures.md`: a still .svg whose smallest text is at least 10 px at 1440, 1000 and 700 px.

## Use your own writing style

Give the path of a Markdown file. It holds one json block of limits:

```json
{ "writing": "docs/my-writing.md", "pictures": "default" }
```

The block keys are `titleWords` (fewest and most), `sentenceWords` and `bannedWords`. Copy `src/styles/writing.md` and change the numbers.

## Use your own picture style

```json
{ "writing": "default", "pictures": "docs/my-pictures.md" }
```

The block keys are `minTextPx`, `viewports`, `cardWidth` (a width for each viewport) and `colours` (a list of allowed `#rrggbb` values, or `null`). Copy `src/styles/pictures.md` and change the numbers.

## Turn pictures off

```json
{ "writing": "default", "pictures": "off" }
```

A feature then needs no picture. The check and the release pass without one, and no note carries one.

## What no style changes

Every style keeps the kind, a title and a sentence on a feature people see, no private words and no repeated title. A settings file that cannot be read fails the check with the `style` rule.

The status line `styleTests` tries each mix of writing and pictures: see [status](../reference/status.md).
