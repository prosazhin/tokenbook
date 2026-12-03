import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { modeItem, themeScript } from '../src/ui/theme-script.ts';
import { cardHref, href } from '../src/ui/utils.ts';
import { modelFrom, px } from './helpers.ts';

describe('token theme marks', () => {
  it('marks elements of one theme', () => {
    assert.deepEqual(modeItem('dark'), { 'data-tb-mode-item': 'dark' });
    assert.deepEqual(modeItem(null), {});
  });

  it('restores only the site theme before hydration', () => {
    assert.match(themeScript, /tokenbook-theme/);
    assert.doesNotMatch(themeScript, /tbMode/);
  });
});

describe('motion view', () => {
  it('is chosen for duration, cubicBezier and transition groups', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        motion: {
          fast: { $type: 'duration', $value: { value: 100, unit: 'ms' } },
          ease: { $type: 'cubicBezier', $value: [0.4, 0, 0.2, 1] },
        },
        mixed: {
          fast: { $type: 'duration', $value: { value: 100, unit: 'ms' } },
          gap: { $type: 'dimension', $value: px(4) },
        },
      },
    });
    const views = Object.fromEntries(model.sections.map((s) => [s.id, s.view]));
    assert.equal(views.motion, 'motion');
    assert.equal(views.mixed, 'scale');
  });

  it('is chosen for animation groups with keyframes next to them', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        animation: { show: { $value: 'show 300ms ease-in forwards' } },
        keyframes: { $type: 'number', show: { from: { opacity: { $value: 0 } } } },
      },
    });
    const views = Object.fromEntries(model.sections.map((s) => [s.id, s.view]));
    assert.equal(views.animation, 'motion');
  });
});

describe('container and column views', () => {
  it('are chosen by the group name and value type', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        container: { $type: 'dimension', 736: { $value: px(736) } },
        column: { $type: 'number', 6: { $value: 6 } },
        gap: { $type: 'number', 1: { $value: 1 } },
      },
    });
    const views = Object.fromEntries(model.sections.map((s) => [s.id, s.view]));
    assert.equal(views.container, 'container');
    assert.equal(views.column, 'column');
    assert.equal(views.gap, 'table');
  });
});

describe('token card links', () => {
  it('open a dialog on the tokens page', () => {
    assert.equal(cardHref('', 'colors', 'color.blue.600'), '/tokens?token=color.blue.600');
    assert.equal(cardHref('/docs', 'colors', 'a b'), '/docs/tokens?token=a%20b');
    assert.equal(href('', undefined), '/');
  });
});
