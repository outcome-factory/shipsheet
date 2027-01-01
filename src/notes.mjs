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

// A repository path becomes the address of that file at a tag; an address that already opens stays as it is.
export const pictureAt = (picture, repo, ref) => (!picture || !repo || /^[a-z][a-z0-9+.-]*:/i.test(picture) ? picture : `https://raw.githubusercontent.com/${repo}/${ref}/${String(picture).replace(/^\.?\//, '')}`);
const withAddress = (e, repo, ref) => (e.picture ? { ...e, picture: pictureAt(e.picture, repo, ref) } : e);

// repo: the full name of the repository that is released; its pictures are read at the tag of the release that added them.
export function buildRelease({ version, date, changes = [], feed = null, held = [], states = {}, repo = null }) {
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
  const entries = now.map(m => withAddress(m.entry, repo && (m.from === repo || !m.from ? repo : m.from), m.from && m.from !== repo ? 'HEAD' : `v${version}`));
  const carried = (feed?.entries ?? []).map(e => withAddress(e, repo, `v${e.version}`));
  const shown = e => `- **${e.title}.** ${e.sentence}${e.picture ? ` [Picture](${e.picture})` : ''}`;
  return {
    text: entries.length ? `## What's new in v${version}\n\n${entries.map(shown).join('\n')}\n` : '',
    feed: { entries: once([...entries, ...carried]) },
    shipsheet: { version, notes: now.map(m => ({ title: m.entry.title, sentence: m.entry.sentence, kind: m.kind, from: m.from })) },
    held: keep, dropped, unread: [...unread],
  };
}
