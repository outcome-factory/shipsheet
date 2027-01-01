// Checks one change in a pull request: the change file, its wording and its picture.
// No import from the engine. The private word list is given by the caller (the product keeps it in a repository secret).
// Each rule returns { rule, status: 'pass' | 'fail' | 'skipped', message } where the message is one plain sentence naming the rule and the fix.
// A message never shows a private word.
import { parseChangeFile, parseDescription, ChangeError } from './change.mjs';
import { defaultStyle } from './style.mjs';


const words = s => String(s ?? '').trim().split(/\s+/).filter(Boolean);
const res = (rule, status, message = '') => ({ rule, status, message });
const pass = rule => res(rule, 'pass');
const fail = (rule, message) => res(rule, 'fail', message);

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// "src/**" , "docs/*.md" , "LICENSE": a tiny glob.
const glob = p => new RegExp('^' + p.split('**').map(a => a.split('*').map(esc).join('[^/]*')).join('.*') + '$');

// The files of a change that the product ships: the ones no not-shipped glob matches.
export function shippedFiles(files = [], notShipped = []) {
  const skip = notShipped.map(glob);
  return files.filter(f => !skip.some(re => re.test(f)));
}

// Rule: a pull request needs a change file, unless a bot opened it or it changes only files the product does not ship.
export function ruleChangeFile({ files = [], notShipped = [], bot = false, hasChange }) {
  const rule = 'change-file';
  if (bot) return pass(rule);
  const shipped = shippedFiles(files, notShipped);
  if (!shipped.length || hasChange) return pass(rule);
  return fail(rule, 'Rule change-file: this pull request changes shipped files and has no change file; add one Markdown file under .shipsheet/changes/.');
}

const PASSIVE = /\b(is|are|was|were|be|been|being)\s+(\w+ed|built|made|done|given|shown|seen|sent|kept|held|written|taken|found)\b/i;

// Rule: a feature that people see has a title and a one-sentence note in plain words.
export function ruleWording(rec, limits = defaultStyle().writing) {
  const rule = 'wording';
  if (rec.kind !== 'feature' || rec.noNote) return pass(rule);
  const t = words(rec.title).length;
  const [lo, hi] = limits.titleWords;
  if (t < lo || t > hi) return fail(rule, `Rule wording: the title has ${t} words; write ${lo} to ${hi} words on what the user can now do.`);
  const s = String(rec.sentence).trim();
  if ((s.match(/[.!?](\s|$)/g) || []).length > 1 || /[.!?]\s+\S/.test(s)) return fail(rule, 'Rule wording: the note is more than one sentence; write one sentence.');
  const n = words(s).length;
  if (n > limits.sentenceWords) return fail(rule, `Rule wording: the note has ${n} words; cut it to ${limits.sentenceWords} or fewer.`);
  if (PASSIVE.test(s)) return fail(rule, 'Rule wording: the note uses the passive voice; say who does what, such as "Export a board as CSV".');
  const banned = limits.bannedWords.length && new RegExp(`(^|[^a-z0-9])(${limits.bannedWords.map(esc).join('|')})([^a-z0-9]|$)`, 'i');
  if (banned && banned.test(`${rec.title} ${s}`)) return fail(rule, 'Rule wording: the note uses a developer term; say it in words a user knows.');
  return pass(rule);
}

// Rule: no title repeats one that the notes feed already holds.
export function ruleTitleUnique(rec, existing = []) {
  const rule = 'title-unique';
  if (rec.kind !== 'feature' || rec.noNote || !rec.title) return pass(rule);
  const key = t => words(t).join(' ').toLowerCase();
  if (existing.some(t => key(t) === key(rec.title))) return fail(rule, 'Rule title-unique: this title is already in the notes feed; choose a different title.');
  return pass(rule);
}

// Rule: the picture is a still .svg whose smallest text stays at least 10 px at 1440, 1000 and 700 px.
export function rulePicture(rec, svg, limits = defaultStyle().pictures) {
  const rule = 'picture';
  if (rec.kind !== 'feature' || rec.noNote || limits === 'off') return pass(rule);
  if (svg == null) return fail(rule, 'Rule picture: the picture file is not in the pull request; add the .svg at the path you named.');
  if (/<(animate\w*|set|script|foreignObject)\b|@keyframes|\banimation\s*:|<image\b/i.test(svg)) return fail(rule, 'Rule picture: the picture moves or embeds another file; draw a still picture in plain shapes and text.');
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+[\d.]+\s*["']/i.exec(svg);
  const w = vb ? Number(vb[1]) : Number((/<svg\b[^>]*\bwidth\s*=\s*["']([\d.]+)/i.exec(svg) || [])[1]);
  if (!w) return fail(rule, 'Rule picture: the picture has no viewBox; add a viewBox so it scales.');
  const sizes = [...svg.matchAll(/font-size\s*[=:]\s*["']?\s*([\d.]+)/gi)].map(m => Number(m[1]));
  if (/<text\b/i.test(svg) && !sizes.length) return fail(rule, 'Rule picture: the text has no font-size; set one on each text.');
  const small = Math.min(...sizes);
  for (const vp of limits.viewports) {
    const px = small * limits.cardWidth[vp] / w;
    if (sizes.length && px < limits.minTextPx) return fail(rule, `Rule picture: the smallest text is ${px.toFixed(1)} px at ${vp} px wide; make it at least ${limits.minTextPx} px.`);
  }
  if (limits.colours) {
    const ok = limits.colours.map(c => c.toLowerCase());
    const used = [...svg.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(m => m[0].toLowerCase());
    if (used.some(c => !ok.includes(c))) return fail(rule, 'Rule picture: the picture uses a colour the picture guide does not list; use only the listed colours.');
  }
  return pass(rule);
}

// Rule: no private word in the text. `privateWords` is null when no list is configured.
export function rulePrivateWords(rec, privateWords, extra = '') {
  const rule = 'private-words';
  if (!privateWords) return res(rule, 'skipped', 'Rule private-words has no word list to check against.');
  const text = [rec.title, rec.sentence, rec.noNote, rec.developer, extra].filter(Boolean).join('\n');
  const hit = privateWords.find(w => w && new RegExp(`(^|[^a-z0-9])${esc(w)}([^a-z0-9]|$)`, 'i').test(text));
  if (hit) return fail(rule, 'Rule private-words: the text holds a private word; take it out and use a made-up name.');
  return pass(rule);
}

// Runs every rule on one pull request.
// input: { changeText?, description?, files, notShipped, bot, picture (svg text or null), existingTitles, privateWords (array or null) }
export function checkChange(input) {
  const { changeText, description = '', files = [], notShipped = [], bot = false, picture = null, existingTitles = [], privateWords = null, style = defaultStyle(), styleError = null } = input;
  const out = [ruleChangeFile({ files, notShipped, bot, hasChange: changeText != null || /^\s*Kind:/im.test(description) })];
  if (changeText == null && !/^\s*Kind:/im.test(description)) return out;
  if (styleError) { out.push(fail('style', styleError)); return out; }
  const opts = { pictures: style.pictures !== 'off' };
  let rec;
  try {
    rec = changeText != null ? parseChangeFile(changeText, opts) : parseDescription(description, opts);
  } catch (e) {
    if (!(e instanceof ChangeError)) throw e;
    out.push(fail('change-fields', `Rule change-fields: ${e.message}; fix that field in the change file.`));
    return out;
  }
  out.push(ruleWording(rec, style.writing), ruleTitleUnique(rec, existingTitles), rulePicture(rec, picture, style.pictures));
  // With no list configured the rule is left out: private words are checked before the push, not in GitHub.
  if (privateWords) out.push(rulePrivateWords(rec, privateWords));
  return out;
}

export const failed = results => results.filter(r => r.status === 'fail');
