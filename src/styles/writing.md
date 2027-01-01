# Writing style

How a release note is written. One plain sentence a user reads in the release, on what they can now do.

- The title has 2 to 6 words and says what the user can now do.
- The note is one sentence of at most 25 words, in the active voice.
- The note uses no developer term (the banned words below).

The limits below are what the check reads. Do not change the block format.

```json
{
  "titleWords": [2, 6],
  "sentenceWords": 25,
  "bannedWords": ["api", "json", "regex", "sha", "hash", "endpoint", "refactor", "middleware", "config", "schema", "payload", "cli", "sdk", "yaml", "webhook", "repo", "commit", "lint"]
}
```
