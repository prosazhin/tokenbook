import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { modelFrom, px, srgb } from '../helpers.ts';
import AuditPage from '../../src/ui/AuditPage.tsx';
import { getAuditMessages } from '../../src/i18n-audit.ts';
import { ApcaBlock, NonTextBlock } from '../../src/ui/audit/Contrast.tsx';
import { SystemBlock, GridBlock } from '../../src/ui/audit/Structure.tsx';
import TokenChecks from '../../src/ui/audit/TokenChecks.tsx';
import { apcaUse } from '../../src/core/audit.ts';
import { t, Site } from './site.tsx';

it('separates unavailable contrast from failures and shows both directions of WCAG and APCA disagreement', async () => {
  const model = await modelFrom({
    'tokens/a.json': {
      ink: { $type: 'color', $value: srgb(0, 0, 0) },
      paper: { $type: 'color', $value: srgb(1, 1, 1) },
    },
  });
  const a = getAuditMessages(model);
  const props = { model, a, link: () => undefined };
  model.modes = ['light', 'dark'];
  model.contrast = [
    {
      text: 'ink',
      background: 'paper',
      label: 'Muted',
      results: {
        light: { text: '#aaa', background: '#fff', ratio: 2.32 },
        dark: { text: 'var(--ink)', background: 'transparent', ratio: null, translucent: true },
      },
    },
    {
      text: 'caption',
      background: 'paper',
      results: { light: { text: '#999', background: '#fff', ratio: 2.85 } },
    },
  ];
  const audit = renderToStaticMarkup(
    <Site>{await AuditPage({ model, t, route: '', usage: null })}</Site>
  );
  assert.ok(audit.includes(a.checks.text.translucent));
  assert.match(audit, /2.32:1/);
  const pairs = [null, 10, 35, 60, 80].map((lc, index) => ({
    text: 'ink' + index,
    background: 'paper',
    results: {
      light: {
        text: '#aaa',
        background: '#fff',
        ratio: lc === null ? null : lc === 35 ? 5 : 3,
        lc,
        use: lc === null ? null : apcaUse(lc),
        diverges:
          lc === 35 ? ('wcag-softer' as const) : lc === 80 ? ('apca-softer' as const) : null,
      },
    },
  }));
  const html = renderToStaticMarkup(
    <Site>
      <ApcaBlock
        {...props}
        data={{ level: 'info', pairs, fontSizes: [12, 18, 24], diverging: 2 }}
      />
      <NonTextBlock
        {...props}
        data={{
          level: 'warning',
          surfaces: { light: '#fff', dark: '#000' },
          failing: 1,
          items: [
            {
              id: 'outline',
              min: 1,
              strict: true,
              passes: false,
              modes: { light: { css: '#fff', ratio: 1 } },
            },
            {
              id: 'icon',
              min: 1,
              strict: false,
              passes: false,
              modes: { dark: { css: 'var(--icon)', ratio: null } },
            },
          ],
        }}
      />
    </Site>
  );
  for (const label of [
    a.checks.apca.unfit,
    a.checks.apca.labelsOnly,
    a.checks.apca.wcagSofter,
    a.checks.apca.apcaSofter,
    'outline',
    'icon',
    '—',
  ])
    assert.ok(html.includes(label), label);
});

it('lists system and typography issues without broken audit links', async () => {
  const model = await modelFrom({ 'tokens/a.json': { count: { $value: 1, $type: 'number' } } });
  const props = { model, a: getAuditMessages(model), link: () => undefined };
  const html = renderToStaticMarkup(
    <Site>
      <SystemBlock
        {...props}
        data={{
          level: 'warning',
          states: [{ id: 'button', has: ['hover'], missing: ['disabled'] }],
          themes: ['ink'],
          focus: [{ id: 'ring', px: 1 }],
          motion: { tokens: 2, reduced: false },
          shadows: ['raised'],
        }}
      />
      <GridBlock
        {...props}
        data={{
          level: 'warning',
          space: null,
          type: {
            sizes: [{ ids: ['tiny'], px: 10 }],
            ratios: [],
            modular: null,
            small: ['tiny'],
            tight: [{ id: 'caption', size: 10, ratio: 1 }],
          },
        }}
      />
      <TokenChecks
        findings={[
          { level: 'warning', check: 'system', kind: 'thinFocus', value: 1.25 },
          { level: 'info', check: 'system', kind: 'states', with: ['pressed'] },
          { level: 'warning', check: 'cvd', kind: 'cvd', with: ['success', 'custom'] },
        ]}
      />
    </Site>
  );
  for (const name of ['button', 'ink', 'ring', 'raised', 'caption', 'tiny', '1.25', 'custom'])
    assert.ok(html.includes(name), name);
  assert.doesNotMatch(html, /href=/);
});

it('respects disabled checks and empty catalogs in audit summaries', async () => {
  const model = await modelFrom({
    'tokens/a.json': {
      space: {
        $type: 'dimension',
        small: { $value: px(7) },
        large: { $value: px(11) },
        a: { $value: px(4) },
        b: { $value: px(8) },
        c: { $value: px(12) },
      },
    },
  });
  const content = renderToStaticMarkup(
    <Site>{await AuditPage({ model, t, route: '', usage: null })}</Site>
  );
  assert.match(content, /space.small/);
  for (const key of Object.keys(model.audit) as (keyof typeof model.audit)[])
    model.audit[key] = false;
  const empty = renderToStaticMarkup(
    <Site>{await AuditPage({ model, t, route: '', usage: null })}</Site>
  );
  assert.doesNotMatch(empty, /space.small/);
});
