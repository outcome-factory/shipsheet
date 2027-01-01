# Picture style

How the picture of a release note is drawn. One idea, drawn as a still .svg: a pane skeleton, a diagram or a logo pair. Never a recording, a terminal or a screenshot.

- One amber accent, room on the dot grid, no ring round the focus.
- The smallest text is at least 10 px on the smallest card at 1440, 1000 and 700 px wide.

The limits below are what the check reads. `colours` is a list of allowed colours (`#rrggbb`); `null` sets no limit.

```json
{
  "minTextPx": 10,
  "viewports": [1440, 1000, 700],
  "cardWidth": { "1440": 480, "1000": 420, "700": 340 },
  "colours": null
}
```
