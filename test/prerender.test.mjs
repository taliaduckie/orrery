import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('prerender populates the static text index even from another directory', t => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-prerender-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of ['package.json', 'prerender.js', 'content.js', 'a11y.js', 'index.html']) {
    copyFileSync(new URL('../' + file, import.meta.url), join(dir, file));
  }

  const run = () => execFileSync(process.execPath, [join(dir, 'prerender.js')], { cwd: tmpdir() });
  const html = () => readFileSync(join(dir, 'index.html'), 'utf8');
  run();
  const first = html();
  const outline = first.match(/<main id="a11y"[^>]*>([\s\S]*?)<\/main>/)?.[1];
  assert.match(outline, /<h1>Talia Honikman<\/h1>/);
  assert.match(outline, /<h2>.*<\/h2>/);
  run();
  assert.equal(html(), first);
});
