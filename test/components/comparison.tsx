import assert from 'node:assert/strict';
import { it } from 'node:test';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { modelFrom, px } from '../helpers.ts';
import { modelTokens } from '../../src/core/tree.ts';
import type { ChangelogEntry } from '../../src/core/types.ts';
import ChangelogPage from '../../src/ui/ChangelogPage.tsx';
import TokenCard from '../../src/ui/TokenCard.tsx';
import { tokenCardData } from '../../src/ui/TokensPage.tsx';
import ImpactPanel from '../../src/ui/ImpactPanel.tsx';
import Playground from '../../src/ui/Playground.tsx';
import type { ImpactView } from '../../src/core/impact-view.ts';
import { t, Site } from './site.tsx';

const comparison = { route: '/docs', labels: t.impact, site: { ...t, usage: t.inCode } };
it('keeps links to existing tokens, groups automatic changes and preserves the full card history', async () => {
  const model = await modelFrom({
    'tokens/a.json': { gap: { $type: 'dimension', $value: px(8) } },
  });
  const token = modelTokens(model)[0].token;
  const entry: ChangelogEntry = {
    id: 'release',
    format: 1,
    from: { title: 'Alpha', count: 1 },
    to: { title: 'Beta', count: 1 },
    added: [],
    removed: [],
    changed: [],
  };
  const gap = { id: 'gap', cssVar: '--gap' };
  const type = { before: 'color', after: 'dimension' };
  const added = {
    ...gap,
    type: 'dimension',
    values: { default: { css: '4px' }, dark: { css: '8px', ref: 'unit' } },
  };
  const day = { ...entry, date: '2026-03-05', recordedAt: '2026-03-05T11:22:33Z' };
  model.changelog = [
    {
      ...day,
      id: 'restore',
      changed: [
        {
          ...gap,
          deprecated: { before: true, after: false },
          description: { before: 'Old gap', after: null },
          changes: [{ mode: 'default', before: { css: '4px' }, after: { css: '8px' } }],
        },
      ],
    },
    {
      ...day,
      id: 'switch',
      changed: [
        {
          ...gap,
          type,
          deprecated: { before: true, after: 'Use space' },
          description: { before: null, after: 'Old gap' },
          changes: [
            {
              mode: 'light',
              before: { css: '#fff' },
              after: { css: '4px', ref: 'unit' },
              type,
              definitionChanged: true,
            },
            { mode: 'dark', after: { css: '8px' }, resolvedValueChanged: true },
            { mode: 'custom', before: { css: '6px' } },
          ],
        },
      ],
    },
    {
      ...entry,
      id: 'retire',
      name: 'Retirement',
      changed: [{ ...gap, deprecated: { before: false, after: true }, changes: [] }],
    },
    {
      ...entry,
      id: 'rename',
      added: [{ ...added, replaces: 'old' }],
      removed: [{ ...added, id: 'old' }],
    },
    { ...entry, id: 'first', added: [added] },
    entry,
  ];
  const history = renderToStaticMarkup(
    <ChangelogPage
      model={model}
      route='/docs'
      t={t}
    />
  );
  assert.equal(history.match(/2026-03-05/g)?.length, 1);
  assert.match(history, /11:22:33/);
  assert.match(history, /Alpha → Beta/);
  assert.match(history, /token=gap/);
  assert.doesNotMatch(history, /token=old/);
  const card = tokenCardData(model, '/docs', undefined, [token], {});
  const html = renderToStaticMarkup(
    <Site>
      <TokenCard
        token={token}
        context={{
          ...card.context,
          locale: 'en',
          modes: model.modes,
          surfaces: {},
          route: '/docs',
          view: 'scale',
          sectionOf: { gap: 'gap' },
        }}
      />
    </Site>
  );
  for (const text of [
    'Old gap',
    'Use space',
    '{unit}',
    t.noLongerDeprecated,
    t.definitionChanged,
    t.resolvedValueChanged,
  ]) {
    assert.ok(history.includes(text), text);
    assert.ok(html.includes(text), text);
  }
});

it('shows removed tokens without links, changed paths, partial scans and warning filters', async () => {
  const warning = {
    check: 'text' as const,
    kind: 'text',
    tokens: ['ink', 'paper'],
    mode: 'dark',
    status: 'new',
    state: undefined,
    before: { level: 'ok' as const, value: 5 },
    after: { level: 'warning' as const, value: 2 },
  };
  const value = { type: 'color', css: '#fff', paths: [], fields: undefined };
  const gradient = { ...value, type: 'gradient', css: 'linear-gradient(red,blue)' };
  const report: ImpactView = {
    incomplete: true,
    warnings: [
      warning,
      { ...warning, check: 'nonText', tokens: ['outline'], mode: undefined, before: null },
    ],
    changes: [
      {
        mode: 'default',
        id: 'deleted',
        kind: 'removed',
        valueChanged: true,
        before: gradient,
        after: null,
      },
      {
        mode: 'light',
        id: 'ink',
        kind: 'direct',
        valueChanged: true,
        before: value,
        after: gradient,
      },
      {
        mode: 'dark',
        id: 'ink',
        kind: 'indirect',
        valueChanged: true,
        before: { ...value, paths: [['ink', 'base']] },
        after: { ...value, paths: [['ink', 'new']] },
      },
      {
        mode: 'custom',
        id: 'heading',
        kind: 'direct',
        valueChanged: true,
        before: { ...value, type: 'dimension', css: 'var(--size)' },
        after: {
          ...value,
          type: 'typography',
          css: '16px Arial',
          fields: { letterSpacing: '1px' },
        },
      },
    ],
    unchanged: [{ id: 'heading', mode: 'light', css: '14px Arial', paths: [['heading', 'text']] }],
    usage: {
      status: 'partial',
      paths: ['src'],
      unavailable: ['missing'],
      scanned: 3,
      locations: [1, 2, 3].map((line) => ({ id: 'ink', variable: '--ink', file: 'a.css', line })),
      literals: [],
    },
  };
  const { container, rerender } = render(
    <ImpactPanel
      {...comparison}
      initial={report}
    />
  );
  assert.equal(screen.getByText('deleted').closest('a'), null);
  for (const text of [
    'letter-spacing: 1px',
    '14px Arial',
    'ink ← base',
    '+1',
    t.impact.partial,
    t.impact.auditGap,
    gradient.css,
  ])
    assert.ok(container.textContent.includes(text), text);
  fireEvent.click(screen.getByText(t.impact.filters));
  fireEvent.click(screen.getByRole('checkbox'));
  assert.equal(screen.queryByText('deleted'), null);
  assert.equal(container.querySelectorAll('section').length, 1);
  rerender(
    <ImpactPanel
      key='empty'
      {...comparison}
      initial={{ ...report, changes: [], warnings: [] }}
    />
  );
  assert.ok(screen.getByText(t.impact.empty));
});

it('distinguishes missing Git, invalid bases, bad configs, network errors and obsolete comparisons', async (ctx) => {
  let reason = 'git';
  ctx.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('revision=')) return Response.json({ revision: 'a' });
    if (reason === 'offline') throw Error('offline');
    if (reason === 'stale') return Response.json({}, { headers: { 'x-tokenbook-revision': 'b' } });
    return Response.json({ error: reason }, { status: 400 });
  });
  const panel = () => (
    <Site editing>
      <ImpactPanel
        key={reason}
        {...comparison}
      />
    </Site>
  );
  const { rerender } = render(panel());
  for (const [code, message] of Object.entries({
    git: t.impact.git,
    base: t.impact.invalid,
    config: t.impact.config,
    unknown: t.impact.error,
    offline: t.impact.error,
    stale: t.impact.error,
  })) {
    reason = code;
    rerender(panel());
    assert.equal((await screen.findByRole('alert')).textContent, message);
  }
});

it('restores preview options from a shared link, falls back to English and maps CSS variables inside frames', async () => {
  history.replaceState(
    null,
    '',
    '/?preview=1&mode=custom&width=320&long&previewLang=unknown&state=disabled'
  );
  const vars = { '--color-primary-300': 'red', '--size-12': '12px', '--rounded-4': '4px' };
  const props = { ...comparison, language: 'ru', base: 'HEAD', stale: true };
  const data = {
    sha: 'abc',
    button: true,
    pages: [],
    revision: '1',
    versions: [
      { light: {}, dark: {}, default: {}, custom: vars },
      { light: {}, dark: {}, default: {}, custom: {} },
    ],
  };
  const { container, rerender } = render(
    <Playground
      {...props}
      data={data}
    />,
    { wrapper: Site }
  );
  const preview = container.querySelector('details')!;
  assert.equal(preview.dataset.lang, 'en');
  assert.equal(preview.dataset.width, '320');
  assert.ok(screen.getByText(t.impact.refresh));
  const frame = container.querySelector('iframe')!.contentDocument!;
  await waitFor(() => assert.ok(frame.querySelector('button')?.disabled));
  assert.match(frame.body.textContent, /Save changes and continue/);
  assert.equal(frame.documentElement.style.getPropertyValue('--pbc-radius-4'), '4px');
  assert.equal(frame.documentElement.style.getPropertyValue('--pbc-spacing-12'), '12px');
  rerender(
    <Playground
      key='page'
      {...props}
      data={{ ...data, button: false, pages: [{ url: 'http://localhost/docs', title: 'Docs' }] }}
    />
  );
  assert.equal(container.querySelector('details')?.dataset.example, 'http://localhost/docs');
  assert.equal(screen.queryByText(t.impact.long), null);
  rerender(
    <Playground
      {...props}
      data={{ ...data, button: false }}
    />
  );
  assert.equal(container.childElementCount, 0);
});
