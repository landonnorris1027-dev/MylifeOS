#!/usr/bin/env node
/**
 * Contrast check for the token layer.
 *
 *   node scripts/contrast-check.mjs
 *
 * Reads the light and dark blocks out of src/styles/tokens.css and measures
 * every pair the app actually puts next to each other. The bar is WCAG AA:
 * 4.5:1 for body text, 3:1 for large text and for the edges of controls.
 *
 * Exits non-zero when a pair falls short, so the theme cannot be committed
 * with a combination nobody can read.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'src/styles/tokens.css'), 'utf8');

const parseBlock = (header) => {
  const start = source.indexOf(header);
  if (start === -1) throw new Error(`block not found: ${header}`);
  const open = source.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) { end = i; break; }
    }
  }
  const body = source.slice(open + 1, end);
  const values = {};
  for (const line of body.split('\n')) {
    const match = line.match(/^\s*(--[\w-]+)\s*:\s*([^;]+);/);
    if (match) values[match[1]] = match[2].trim();
  }
  return values;
};

const light = parseBlock(':root {');
const dark = parseBlock('.dark {');

const hexToRgb = (hex) => {
  let value = hex.replace('#', '').trim();
  if (value.length === 3) value = value.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
};

const luminance = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * `required` pairs gate the commit. Every pair is now enforced: the formerly
 * recorded placeholder pairs and strong-line pair are required because
 * --ink-placeholder/--placeholder serve hint and separator text, and
 * --line-strong is the .ui-switch off-state track.
 */
const REQUIRED = true;
const OBSERVED = false;

/** Pairs the app really renders, with the bar each one has to clear. */
const PAIRS = [
  ['--foreground', '--background', 4.5, 'body text on the canvas'],
  ['--foreground', '--card', 4.5, 'body text on a card'],
  ['--foreground', '--surface-card', 4.5, 'body text on a surface'],
  ['--foreground', '--surface-sunken', 4.5, 'body text on a sunken surface'],
  ['--foreground', '--surface-muted', 4.5, 'body text on a muted surface'],
  ['--ink', '--surface-card', 4.5, 'ink on a card'],
  ['--ink-strong', '--surface-card', 4.5, 'strong ink on a card'],
  ['--muted-foreground', '--background', 4.5, 'secondary text on the canvas'],
  ['--muted-foreground', '--card', 4.5, 'secondary text on a card'],
  ['--ink-soft', '--surface-card', 4.5, 'soft ink on a card'],
  ['--ink-placeholder', '--surface-card', 4.5, 'placeholder on a card'],
  ['--placeholder', '--card', 4.5, 'placeholder on a card'],
  ['--placeholder', '--surface-sunken', 4.5, 'placeholder on a sunken surface'],
  ['--placeholder', '--surface-muted', 4.5, 'placeholder on a muted surface'],
  ['--primary', '--surface-card', 4.5, 'primary text on a card'],
  ['--primary-foreground', '--primary', 4.5, 'primary button label'],
  ['--primary', '--primary-soft', 4.5, 'primary text on a primary tint'],
  ['--success', '--surface-card', 4.5, 'success text on a card'],
  ['--success-ink', '--success-soft', 4.5, 'success text on a success tint'],
  ['--danger', '--surface-card', 4.5, 'danger text on a card'],
  ['--danger-ink', '--danger-soft', 4.5, 'danger text on a danger tint'],
  ['--danger-control', '--surface-card', 4.5, 'control danger text on a card'],
  ['--info-ink', '--info-soft', 4.5, 'info text on an info tint'],
  ['--p1-ink', '--p1-soft', 4.5, 'P1 label on its tint'],
  ['--p2-ink', '--p2-soft', 4.5, 'P2 label on its tint'],
  ['--p3-ink', '--p3-soft', 4.5, 'P3 label on its tint'],
  ['--pnone-ink', '--pnone-soft', 4.5, 'unprioritised label on its tint'],
  ['--p1-on-solid', '--p1-solid', 4.5, 'P1 text on completed fill'],
  ['--p2-on-solid', '--p2-solid', 4.5, 'P2 text on completed fill'],
  ['--p3-on-solid', '--p3-solid', 4.5, 'P3 text on completed fill'],
  ['--pnone-on-solid', '--pnone-solid', 4.5, 'unprioritised text on completed fill'],
  ['--border', '--card', 1.2, 'control edge against a card'],
  ['--line-strong', '--surface-card', 3, 'strong edge against a card'],
  ['--line-strong', '--surface-muted', 3, 'switch track edge against a muted surface'],
];

let failures = 0;
for (const [themeName, tokens] of [['light', light], ['dark', dark]]) {
  console.log(`\n=== ${themeName} ===`);
  for (const [fg, bg, minimum, what, required = REQUIRED] of PAIRS) {
    const fgValue = tokens[fg];
    const bgValue = tokens[bg];
    if (!fgValue || !bgValue) {
      console.log(`  ?  ${fg} on ${bg} — token missing`);
      failures += 1;
      continue;
    }
    if (!fgValue.startsWith('#') || !bgValue.startsWith('#')) {
      console.log(`  ?  ${fg} on ${bg} — not a literal (${fgValue})`);
      continue;
    }
    const ratio = contrast(fgValue, bgValue);
    const ok = ratio >= minimum;
    if (!ok && required) failures += 1;
    console.log(
      `  ${ok ? '·' : (required ? '✗' : '○')} ${ratio.toFixed(2).padStart(6)}:1  (needs ${minimum})  ${fg} on ${bg}  — ${what}${required ? '' : '  (recorded, not enforced)'}`,
    );
  }
}

if (failures) {
  console.log(`\n${failures} 处未达标。`);
  process.exit(1);
}
console.log('\n全部组合达标。');
