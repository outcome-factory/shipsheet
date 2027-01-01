// One change, one record: { kind, title, sentence, picture, noNote, pull, developer }.
// `pull` (a change file only) is the number of the pull request that made the change when its merge is older than the last release's
// cursor: the next release announces the note once (src/release-run.mjs, lateChanges).
// Two forms give the same record:
//   - a Markdown file under .shipsheet/changes/ (parseChangeFile): a front matter block of "key: value" lines, then free text for developers;
//   - the old pull request description lines (parseDescription): Kind:, Title:, Note:, Picture:, No note:.
// No dependency. A refused input throws a ChangeError whose `field` names the field at fault.

export const KINDS = ['feature', 'fix'];
export const FIELDS = ['kind', 'title', 'sentence', 'picture', 'no-note', 'pull'];
export const PICTURE = /\.svg$/i;

export class ChangeError extends Error {
  constructor(field, message) {
    super(`${field}: ${message}`);
    this.name = 'ChangeError';
    this.field = field;
  }
}

const blank = () => ({ kind: null, title: null, sentence: null, picture: null, noNote: null, pull: null, developer: '' });

// Checks a record; returns it, or throws naming the field.
export function validate(rec, { pictures = true } = {}) {
  if (!rec.kind) throw new ChangeError('kind', 'missing (use feature or fix)');
  if (!KINDS.includes(rec.kind)) throw new ChangeError('kind', `unknown value "${rec.kind}" (use feature or fix)`);
  if (rec.pull != null && !/^[1-9]\d*$/.test(rec.pull)) throw new ChangeError('pull', 'must be the number of a pull request');
  if (rec.kind === 'fix') return rec;
  if (rec.noNote) {
    for (const [f, k] of [['title', 'title'], ['sentence', 'sentence'], ['picture', 'picture']]) {
      if (rec[k]) throw new ChangeError(f, 'not allowed together with no-note');
    }
    return rec;
  }
  if (!rec.title) throw new ChangeError('title', 'missing (a feature needs title, sentence and picture, or no-note)');
  if (!rec.sentence) throw new ChangeError('sentence', 'missing (a feature needs title, sentence and picture, or no-note)');
  if (!pictures) return rec;
  if (!rec.picture) throw new ChangeError('picture', 'missing (a feature needs title, sentence and picture, or no-note)');
  if (!PICTURE.test(rec.picture)) throw new ChangeError('picture', 'must be an .svg');
  return rec;
}

const KEY = { kind: 'kind', title: 'title', sentence: 'sentence', picture: 'picture', 'no-note': 'noNote', pull: 'pull' };

// A change file: "---", "key: value" lines, "---", then the text for developers.
// opts.pictures false: the style has no pictures, so a picture is neither needed nor kept.
export function parseChangeFile(text, opts = {}) {
  const src = String(text ?? '').replace(/\r\n?/g, '\n');
  const m = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n([\s\S]*))?$/.exec(src);
  if (!m) throw new ChangeError('front matter', 'missing (the file must open with a --- block of key: value lines)');
  const rec = blank();
  const seen = new Set();
  for (const line of m[1].split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const kv = /^([A-Za-z][A-Za-z0-9-]*)[ \t]*:[ \t]*(.*?)[ \t]*$/.exec(line);
    if (!kv) throw new ChangeError('front matter', `line is not "key: value": ${line}`);
    const key = kv[1].toLowerCase();
    if (!FIELDS.includes(key)) throw new ChangeError(kv[1], `unknown field (known: ${FIELDS.join(', ')})`);
    if (seen.has(key)) throw new ChangeError(key, 'given twice');
    seen.add(key);
    if (kv[2]) rec[KEY[key]] = kv[2];
  }
  rec.developer = (m[2] ?? '').trim();
  if (opts.pictures === false) rec.picture = null;
  return validate(rec, opts);
}

// The old description lines. Lines inside an HTML comment are ignored. A label given twice is refused.
export function parseDescription(body, opts = {}) {
  const text = String(body ?? '').replace(/<!--[\s\S]*?-->/g, '');
  const one = (label, key) => {
    const v = [...text.matchAll(new RegExp(`^[ \\t]*${label}:[ \\t]*(.*?)[ \\t]*\\r?$`, 'gim'))].map(x => x[1]).filter(Boolean);
    if (v.length > 1) throw new ChangeError(key, 'given twice');
    return v[0] ?? null;
  };
  const rec = blank();
  const kinds = new Set([...text.matchAll(/^[ \t]*Kind:[ \t]*(\S+)[ \t]*\r?$/gim)].map(m => m[1].toLowerCase()));
  if (kinds.size > 1) throw new ChangeError('kind', 'given twice with different values');
  rec.kind = [...kinds][0] ?? null;
  rec.title = one('Title', 'title');
  rec.sentence = one('Note', 'sentence');
  rec.picture = one('Picture', 'picture');
  rec.noNote = one('No note', 'no-note');
  if (opts.pictures === false) rec.picture = null;
  return validate(rec, opts);
}
