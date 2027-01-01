import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextVersion, newestTag } from './version.mjs';

const tags = ['v0.2.9', 'v0.3.4', 'v0.3.10', 'nightly', 'v1'];

test('the newest tag is read by number, other tags are ignored', () => {
  assert.equal(newestTag(tags), '0.3.10');
  assert.equal(newestTag(['nightly']), null);
});

test('a fix alone raises the last number', () => {
  assert.equal(nextVersion(tags, ['fix']), '0.3.11');
  assert.equal(nextVersion(tags, ['fix', 'fix']), '0.3.11');
  assert.equal(nextVersion(tags, []), '0.3.11');
});

test('a feature raises the middle number and zeroes the last', () => {
  assert.equal(nextVersion(tags, ['fix', 'feature']), '0.4.0');
  assert.equal(nextVersion(['v1.2.7'], ['feature', 'feature']), '1.3.0');
});

test('the first release has the given version', () => {
  assert.equal(nextVersion([], ['feature']), '0.1.0');
  assert.equal(nextVersion([], ['fix'], '0.0.1'), '0.0.1');
});
