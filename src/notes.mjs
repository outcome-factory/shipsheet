// The release text and the two feeds of a release.
//   notes.json:     { entries: [{ version, date, title, sentence, picture? }] }, newest first, the feed of the release before carried forward.
//   shipsheet.json: { version, notes: [{ title, sentence, kind, from }] }, the notes of this release only ([] when nothing is new);
//                   `from` is the full repository name the note came from.
// A change is { kind, title, sentence, picture, noNote, from, outcome?, merged? } (src/change.mjs, plus where it came from).
// A note whose outcome is not done yet is held: it ships with its code and is announced in the first release after its outcome is
// done; a cancelled outcome drops it. states: outcome id -> 'done' | 'cancelled' | 'open' (missing: could not be read, held).
export const same = (a, b) => a.sentence === b.sentence || (a.title && b.title && a.title.toLowerCase() === b.title.toLowerCase());
// A title or line the feed already holds keeps only its oldest entry.
export const once = entries => entries.filter((e, i) => !entries.slice(i + 1).some(o => same(o, e)));

// The feed entry of one change, or null when it is no feature or has no note.
export function noteOf(change, { version, date }) {
  if (change.kind !== 'feature' || change.noNote || !change.sentence || !change.title) return null;
  return { version, date, title: change.title, sentence: change.sentence, ...(change.picture && { picture: change.picture }) };
}

export function buildRelease({ version, date, changes = [], feed = null, held = [], states = {} }) {
  const made = changes.map(c => {
    const entry = noteOf(c, { version, date });
    return entry && { entry, from: c.from, kind: c.kind, outcome: c.outcome ?? null, merged: c.merged ?? '' };
  }).filter(Boolean);
  const keep = [], dropped = [], unread = new Set(), now = [];
  for (const m of [...held.map(h => ({ ...h, entry: { ...h.entry, version, date } })), ...made]) {
    const state = m.outcome ? states[m.outcome] : 'done';
    if (state === 'done') now.push(m);
    else if (state === 'cancelled') dropped.push({ outcome: m.outcome, title: m.entry.title });
    else {
      if (!state) unread.add(m.outcome);
      const { version: _v, date: _d, ...entry } = m.entry;
      keep.push({ outcome: m.outcome, merged: m.merged, from: m.from, kind: m.kind, entry });
    }
  }
  now.sort((a, b) => String(b.merged).localeCompare(String(a.merged)));
  // The same note from two changes (such as a late note and the pull request that names it) counts once: the newest stays.
  for (let i = now.length - 1; i > 0; i--) if (now.slice(0, i).some(o => same(o.entry, now[i].entry))) now.splice(i, 1);
  const entries = now.map(m => m.entry);
  const shown = e => `- **${e.title}.** ${e.sentence}${e.picture ? ` [Picture](${e.picture})` : ''}`;
  return {
    text: entries.length ? `## What's new in v${version}\n\n${entries.map(shown).join('\n')}\n` : '',
    feed: { entries: once([...entries, ...(feed?.entries ?? [])]) },
    shipsheet: { version, notes: now.map(m => ({ title: m.entry.title, sentence: m.entry.sentence, kind: m.kind, from: m.from })) },
    held: keep, dropped, unread: [...unread],
  };
}
