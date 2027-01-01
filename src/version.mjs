// The version the next release gets. A feature raises the middle number and zeroes the last; a fix (or nothing new) raises the last.
export const compare = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

// The newest version among tags such as v0.3.0; other tags are ignored. null for none.
export const newestTag = tags => tags.map(t => /^v(\d+\.\d+\.\d+)$/.exec(String(t).trim())?.[1]).filter(Boolean).sort(compare).at(-1) ?? null;

// kinds: the kind of each change merged since the newest tag. first: the version of the first release, when no tag exists yet.
export function nextVersion(tags, kinds, first = '0.1.0') {
  const released = newestTag(tags);
  if (!released) return first;
  const [major, minor, patch] = released.split('.').map(Number);
  return kinds.includes('feature') ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
}
