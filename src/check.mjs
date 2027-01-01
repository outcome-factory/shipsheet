// Checks one change in a pull request: the change file, its wording and its picture.
// No import from the engine. The private word list is given by the caller (the product keeps it in a repository secret).
// Each rule returns { rule, status: 'pass' | 'fail' | 'skipped', message } where the message is one plain sentence naming the rule and the fix.
// A message never shows a private word.
import { parseChangeFile, parseDescription, ChangeError } from './change.mjs';

export const VIEWPORTS = [1440, 1000, 700];
// Width in pixels of the smallest card that shows the picture at each viewport width.
export const CARD_WIDTH = { 1440: 480, 1000: 420, 700: 340 };
export const MIN_TEXT_PX = 10;
export const MAX_SENTENCE_WORDS = 25;
export const TITLE_WORDS = [2, 6];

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
const JARGON = /\b(api|json|regex|sha|hash|endpoint|refactor|middleware|config|schema|payload|cli|sdk|yaml|webhook|repo|commit|lint)\b/i;

// Rule: a feature that people see has a title and a one-sentence note in plain words.
export function ruleWording(rec) {
  const rule = 'wording';
  if (rec.kind !== 'feature' || rec.noNote) return pass(rule);
  const t = words(rec.title).length;
  if (t < TITLE_WORDS[0] || t > TITLE_WORDS[1]) return fail(rule, `Rule wording: the title has ${t} words; write 2 to 6 words on what the user can now do.`);
  const s = String(rec.sentence).trim();
  if ((s.match(/[.!?](\s|$)/g) || []).length > 1 || /[.!?]\s+\S/.test(s)) return fail(rule, 'Rule wording: the note is more than one sentence; write one sentence.');
  const n = words(s).length;
  if (n > MAX_SENTENCE_WORDS) return fail(rule, `Rule wording: the note has ${n} words; cut it to ${MAX_SENTENCE_WORDS} or fewer.`);
  if (PASSIVE.test(s)) return fail(rule, 'Rule wording: the note uses the passive voice; say who does what, such as "Export a board as CSV".');
  if (JARGON.test(`${rec.title} ${s}`)) return fail(rule, 'Rule wording: the note uses a developer term; say it in words a user knows.');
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
export function rulePicture(rec, svg) {
  const rule = 'picture';
  if (rec.kind !== 'feature' || rec.noNote) return pass(rule);
  if (svg == null) return fail(rule, 'Rule picture: the picture file is not in the pull request; add the .svg at the path you named.');
  if (/<(animate\w*|set|script|foreignObject)\b|@keyframes|\banimation\s*:|<image\b/i.test(svg)) return fail(rule, 'Rule picture: the picture moves or embeds another file; draw a still picture in plain shapes and text.');
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+[\d.]+\s*["']/i.exec(svg);
  const w = vb ? Number(vb[1]) : Number((/<svg\b[^>]*\bwidth\s*=\s*["']([\d.]+)/i.exec(svg) || [])[1]);
  if (!w) return fail(rule, 'Rule picture: the picture has no viewBox; add a viewBox so it scales.');
  const sizes = [...svg.matchAll(/font-size\s*[=:]\s*["']?\s*([\d.]+)/gi)].map(m => Number(m[1]));
  if (/<text\b/i.test(svg) && !sizes.length) return fail(rule, 'Rule picture: the text has no font-size; set one on each text.');
  const small = Math.min(...sizes);
  for (const vp of VIEWPORTS) {
    const px = small * CARD_WIDTH[vp] / w;
    if (sizes.length && px < MIN_TEXT_PX) return fail(rule, `Rule picture: the smallest text is ${px.toFixed(1)} px at ${vp} px wide; make it at least ${MIN_TEXT_PX} px.`);
  }
  return pass(rule);
}

// Rule: no private word in the text. `privateWords` is null when the secret could not be read.
export function rulePrivateWords(rec, privateWords, extra = '') {
  const rule = 'private-words';
  if (!privateWords) return res(rule, 'skipped', 'Rule private-words did not run because the word list could not be read; the release step checks it again.');
  const text = [rec.title, rec.sentence, rec.noNote, rec.developer, extra].filter(Boolean).join('\n');
  const hit = privateWords.find(w => w && new RegExp(`(^|[^a-z0-9])${esc(w)}([^a-z0-9]|$)`, 'i').test(text));
  if (hit) return fail(rule, 'Rule private-words: the text holds a private word; take it out and use a made-up name.');
  return pass(rule);
}

// Runs every rule on one pull request.
// input: { changeText?, description?, files, notShipped, bot, picture (svg text or null), existingTitles, privateWords (array or null) }
export function checkChange(input) {
  const { changeText, description = '', files = [], notShipped = [], bot = false, picture = null, existingTitles = [], privateWords = null } = input;
  const out = [ruleChangeFile({ files, notShipped, bot, hasChange: changeText != null || /^\s*Kind:/im.test(description) })];
  if (changeText == null && !/^\s*Kind:/im.test(description)) return out;
  let rec;
  try {
    rec = changeText != null ? parseChangeFile(changeText) : parseDescription(description);
  } catch (e) {
    if (!(e instanceof ChangeError)) throw e;
    out.push(fail('change-fields', `Rule change-fields: ${e.message}; fix that field in the change file.`));
    return out;
  }
  out.push(ruleWording(rec), ruleTitleUnique(rec, existingTitles), rulePicture(rec, picture), rulePrivateWords(rec, privateWords));
  return out;
}

export const failed = results => results.filter(r => r.status === 'fail');
