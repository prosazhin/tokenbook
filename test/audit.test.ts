import { scanUsage, formatUsageReport } from '../src/core/scan.ts';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  apcaUse,
  auditCheckIds,
  auditEntries,
  auditScore,
  auditFails,
  auditTokens,
  tokenFindings,
  systemNotes,
  auditFindings,
  formatAuditReport,
  CVD_HARD,
  GRID_STEP,
  toPx,
} from '../src/core/audit.ts';
import {
  apcaLc,
  CVD_MATRICES,
  deltaOk,
  hex,
  oklab,
  simulateCvd,
  solidColor,
  solidOver,
} from '../src/core/color-math.ts';
import { buildModel, loadTokenbook } from '../src/core/load.ts';
import { resolvedConfig } from './helpers.ts';
import { modelFrom, px, srgb } from './helpers.ts';

const gray = (value: number) => srgb(value, value, value);

/** Шкала из пяти ступеней: светлота падает, если `bump` не задан. */
const scale = (levels: number[]) =>
  Object.fromEntries(
    levels.map((value, index) => [String((index + 1) * 100), { $value: gray(value) }])
  );

const FILES = {
  'tokens/tokens.json': {
    $type: 'color',
    color: {
      gray: scale([0.95, 0.8, 0.6, 0.4, 0.2]),
      // Третья ступень светлее второй: шкала идёт против направления.
      blue: scale([0.95, 0.7, 0.85, 0.4, 0.22]),
      red: scale([0.95, 0.8, 0.6, 0.4, 0.2]),
      border: {
        default: { $value: gray(0.8) },
        input: { $value: gray(0.8) },
        strong: { $value: gray(0.2) },
        subtle: { $value: gray(0.95) },
        // Яркая граница статуса не должна подменять заливку статуса.
        success: { $value: srgb(0, 1, 0) },
        inset: { $value: gray(1) },
      },
      text: { primary: { $value: '{color.gray.500}' }, weak: { $value: gray(0.6) } },
      bg: { default: { $value: gray(1) } },
      status: {
        success: { $value: srgb(0.0, 0.6, 0.0) },
        danger: { $value: srgb(0.85, 0.2, 0.0) },
      },
      action: { primary: { $value: '{color.blue.500}' } },
    },
    space: {
      $type: 'dimension',
      '1': { $value: px(4) },
      '2': { $value: px(8) },
      '3': { $value: px(12) },
      '4': { $value: px(13) },
      '5': { $value: px(16) },
    },
    font: {
      size: {
        $type: 'dimension',
        small: { $value: px(11) },
        base: { $value: px(16) },
        large: { $value: px(30) },
      },
    },
    button: {
      bg: { $value: '{color.blue.500}', $type: 'color' },
      height: { $value: px(20), $type: 'dimension' },
      lg: { height: { $value: px(32), $type: 'dimension' } },
    },
  },
};

const CONTRAST = [
  { text: 'color.text.primary', background: 'color.bg.default' },
  { text: 'color.text.weak', background: 'color.bg.default' },
];

describe('color math', () => {
  it('measures APCA Lc against the published reference values', () => {
    assert.ok(Math.abs(apcaLc([0, 0, 0], [255, 255, 255]) - 106) < 1);
    assert.ok(Math.abs(apcaLc([255, 255, 255], [0, 0, 0]) + 108) < 1);
    assert.deepEqual(
      ['preferred', 'body', 'medium', 'large', 'spot', 'fail'],
      [apcaUse(95), apcaUse(-80), apcaUse(61), apcaUse(45), apcaUse(31), apcaUse(10)]
    );
  });

  it('keeps white and black white and black in every CVD simulation', () => {
    for (const matrix of Object.values(CVD_MATRICES)) {
      for (const row of matrix) assert.ok(Math.abs(row.reduce((a, b) => a + b) - 1) < 0.001);
    }
    for (const kind of Object.keys(CVD_MATRICES) as (keyof typeof CVD_MATRICES)[]) {
      assert.deepEqual(simulateCvd([255, 255, 255], kind).map(Math.round), [255, 255, 255]);
      assert.deepEqual(simulateCvd([0, 0, 0], kind).map(Math.round), [0, 0, 0]);
    }
  });

  it('computes OKLab lightness and distance', () => {
    assert.ok(Math.abs(oklab([255, 255, 255])[0] - 1) < 0.001);
    assert.equal(oklab([0, 0, 0])[0], 0);
    assert.equal(deltaOk([10, 20, 30], [10, 20, 30]), 0);
    assert.ok(deltaOk([0, 0, 0], [255, 255, 255]) > 0.9);
  });

  it('flattens translucent colors over a backdrop', () => {
    assert.deepEqual(solidOver('#00000080', [255, 255, 255]), [127, 127, 127]);
    assert.equal(hex(solidColor('#ff0000', '#ffffff')!), '#ff0000');
    assert.equal(hex(solidColor('color(display-p3 1 0 0)')!), '#ff0000');
  });

  it('reads px and rem', () => {
    assert.equal(toPx('16px'), 16);
    assert.equal(toPx('1.5rem'), 24);
    assert.equal(toPx('50%'), null);
  });
});

describe('audit checks', async () => {
  const model = await modelFrom(FILES, { contrast: CONTRAST });
  const audit = auditTokens(model);

  it('keeps audit results for theme names that overlap with object properties', async () => {
    const themed = await modelFrom(
      { ...FILES, 'theme.json': {} },
      {
        themes: { constructor: ['theme.json'], ['__proto__']: ['theme.json'] },
        contrast: CONTRAST,
      }
    );
    const report = auditTokens(themed);
    for (const mode of themed.modes) {
      assert.equal(Object.hasOwn(report.apca?.pairs[0].results ?? {}, mode), true);
      assert.equal(Object.hasOwn(report.nonText?.items[0].modes ?? {}, mode), true);
      assert.equal(Object.hasOwn(report.cvd?.pairs[0].modes ?? {}, mode), true);
      assert.equal(Object.hasOwn(report.scale?.scales[0].colors ?? {}, mode), true);
    }
  });

  it('flags borders weaker than 3:1 and skips decorative ones', () => {
    const { nonText } = audit;
    assert.ok(nonText);
    assert.deepEqual(nonText.items.map((item) => item.id).sort(), [
      'color.border.default',
      'color.border.input',
      'color.border.strong',
      'color.border.success',
    ]);
    assert.equal(nonText.failing, 3);
    assert.deepEqual(
      nonText.items
        .filter((item) => !item.passes)
        .map((item) => [item.id, item.strict])
        .sort(),
      [
        ['color.border.default', false],
        ['color.border.input', true],
        ['color.border.success', false],
      ]
    );
    assert.equal(nonText.level, 'warning');
  });

  it('treats a weak divider as a review item, not a violation', async () => {
    const files = structuredClone(FILES);
    delete (files['tokens/tokens.json'].color.border as Record<string, unknown>).input;
    const { nonText } = auditTokens(await modelFrom(files));
    assert.equal(nonText?.failing, 2);
    assert.equal(nonText?.level, 'info');
  });

  it('puts WCAG and APCA side by side for every contrast pair', () => {
    const { apca } = audit;
    assert.ok(apca);
    assert.equal(apca.pairs.length, 2);
    const [strong, weak] = apca.pairs.map((pair) => pair.results.default);
    assert.equal(strong.use !== 'fail', true);
    assert.ok(Math.abs(weak.lc!) < Math.abs(strong.lc!));
    assert.deepEqual(apca.fontSizes, [11, 16, 30]);
  });

  it('finds unused palette steps', () => {
    const { graph } = audit;
    assert.ok(graph);
    assert.ok(graph.palette.unused.includes('color.red.100'));
    assert.ok(!graph.palette.unused.includes('color.blue.500'));
    assert.equal(graph.level, 'info');
    // Дубли — только примитивы палитры: `color.text.weak` повторяет цвет ступени, но примитивом не считается.
    assert.ok(graph.duplicates.some((group) => group.includes('color.gray.300')));
    assert.ok(!graph.duplicates.flat().includes('color.text.weak'));
  });

  it('simulates color blindness for the status colors', () => {
    const { cvd } = audit;
    assert.ok(cvd);
    assert.deepEqual(cvd.families.map((family) => family.id).sort(), ['danger', 'success']);
    // Заливка статуса, а не его более яркая граница.
    assert.deepEqual(cvd.families.map((family) => family.modes.default.token).sort(), [
      'color.status.danger',
      'color.status.success',
    ]);
    const [pair] = cvd.pairs;
    const { distances, level, merges } = pair.modes.default;
    assert.ok(Math.min(distances.prot, distances.deut) < CVD_HARD);
    // Похожие статусы — совет (значок или подпись решают дело), а не нарушение WCAG: аудит из-за них не падает.
    assert.equal(merges, true);
    assert.equal(level, 'info');
    assert.equal(cvd.level, 'info');
  });

  it('finds colors that look the same but have different values', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        color: {
          $type: 'color',
          gray: {
            100: { $value: '#f4f4f5' },
            200: { $value: '#f4f4f6' },
            900: { $value: '#18181b' },
          },
          bg: { $value: '{color.gray.100}' },
          surface: { $value: '{color.gray.200}' },
          text: { $value: '{color.gray.900}' },
        },
      },
    });
    const graph = auditTokens(model).graph!;
    assert.deepEqual(
      graph.similar.map((pair) => pair.ids),
      [['color.gray.100', 'color.gray.200']]
    );
    assert.deepEqual(graph.duplicates, []);
    assert.equal(graph.level, 'info');
  });

  it('keeps APCA as a reference: no status of its own and no menu item', async () => {
    assert.equal(audit.apca?.level, 'ok');
    assert.ok(
      auditCheckIds(
        await modelFrom(FILES, { contrast: CONTRAST, audit: { text: false } })
      ).includes('apca')
    );
    assert.ok(!auditCheckIds(await modelFrom(FILES)).includes('apca'));
  });

  it('marks scales whose lightness runs against their direction', () => {
    const { scale: scales } = audit;
    assert.ok(scales);
    const blue = scales.scales.find((item) => item.id === 'color.blue');
    assert.deepEqual(blue?.broken.default, [2]);
    assert.deepEqual(scales.scales.find((item) => item.id === 'color.gray')?.broken.default, []);
    assert.equal(scales.cohorts.length, 1);
    assert.equal(scales.level, 'info');
  });

  it('measures the size grid and the type scale', () => {
    const { grid } = audit;
    assert.ok(grid?.space && grid.type);
    assert.deepEqual(
      grid.space.tokens.filter((token) => token.off).map((token) => token.id),
      ['space.4']
    );
    assert.equal(
      grid.space.tokens.every((token) => token.px % GRID_STEP === 0 || token.off),
      true
    );
    assert.deepEqual(grid.type.small, ['font.size.small']);
    assert.equal(grid.type.modular, null);
  });

  it('scores the audit from the share of passed items', () => {
    const score = auditScore(audit);
    assert.ok(score);
    assert.ok(score.score >= 0 && score.score <= 100);
    // В балл входят только проверки с понятным «прошло / не прошло».
    assert.deepEqual(Object.keys(score.parts).sort(), ['cvd', 'grid', 'nonText', 'scale', 'text']);
    for (const value of Object.values(score.parts)) assert.ok(value >= 0 && value <= 1);
    assert.match(formatAuditReport(model, audit), /^Score \d+\/100, /m);
  });

  it('lists only checks that have data, in order', () => {
    assert.deepEqual(
      auditEntries(audit).map((entry) => entry.id),
      ['text', 'nonText', 'apca', 'graph', 'cvd', 'scale', 'grid', 'system']
    );
  });

  it('returns nothing for a system without colors or sizes', async () => {
    const bare = await modelFrom({
      'tokens/a.json': { radius: { $type: 'dimension', sm: { $value: px(4) } } },
    });
    assert.deepEqual(
      auditEntries(auditTokens(bare)).map((entry) => entry.id),
      ['graph']
    );
  });
});

describe('audit report', () => {
  it('lists findings with WCAG failures marked and fails on them', async () => {
    const model = await modelFrom(FILES, {
      contrast: [{ text: 'color.text.weak', background: 'color.bg.default' }],
    });
    const audit = auditTokens(model);
    const report = formatAuditReport(model, audit);
    assert.match(report, /^✖ Text contrast/m);
    assert.match(report, /✖ color\.border\.input {2}1\.\d\d:1/);
    assert.match(report, /⚠ color\.border\.default {2}1\.\d\d:1/);
    assert.match(report, /\d+ failing, \d+ to review, 8 checks$/);
    assert.equal(auditFails(model, audit), true);
  });

  it('passes a system with nothing below WCAG', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        color: {
          $type: 'color',
          text: { primary: { $value: srgb(0, 0, 0) } },
          bg: { default: { $value: srgb(1, 1, 1) } },
          border: { input: { $value: srgb(0.3, 0.3, 0.3) } },
        },
      },
    });
    assert.equal(auditFails(model, auditTokens(model)), false);
  });
});

it('runs every enabled check on the pbstyles example', async () => {
  const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
  const entries = auditEntries(auditTokens(model));
  assert.ok(entries.length >= 4);
  for (const { level } of entries) assert.ok(['ok', 'info', 'warning'].includes(level));
});

describe('usage check without setup', () => {
  const files = {
    'tokens/a.json': { color: { $type: 'color', white: { $value: srgb(1, 1, 1) } } },
  };

  it('is offered in dev so the paths can be set on the page, and hidden in the build', async () => {
    const config = await resolvedConfig(files);
    assert.ok(!auditCheckIds(await buildModel(config)).includes('usage'));
    assert.ok(auditCheckIds(await buildModel(config, { preview: true })).includes('usage'));
    const set = await resolvedConfig(files, { usage: ['src'] });
    assert.ok(auditCheckIds(await buildModel(set)).includes('usage'));
    const off = await resolvedConfig(files, { audit: { usage: false } });
    assert.ok(!auditCheckIds(await buildModel(off, { preview: true })).includes('usage'));
  });
});

it('links the weakest contrast and independent palette, scale, size and grid findings to the affected tiles', async () => {
  const model = await modelFrom(FILES, {
    contrast: [
      ...CONTRAST,
      { text: 'color.text.primary', background: 'color.gray.400' },
      { text: 'color.text.primary', background: 'color.gray.500' },
    ],
  });
  const audit = auditTokens(model);
  const items = tokenFindings(audit, model);
  assert.deepEqual(
    items['color.text.primary'].filter((f) => f.kind === 'text'),
    [{ check: 'text', kind: 'text', level: 'warning', value: 1, with: ['color.gray.500'] }]
  );
  assert.ok(items['color.blue.300'].some((f) => f.kind === 'scale' && f.level === 'info'));
  assert.ok(
    items['color.red.100'].some((f) => f.kind === 'duplicate' && f.with?.includes('color.gray.100'))
  );
  assert.ok(items['color.status.danger'].some((f) => f.kind === 'cvd'));
  assert.ok(items['color.border.input'].some((f) => f.kind === 'nonText'));
  assert.ok(items['font.size.small'].some((f) => f.kind === 'smallText' && f.value === 11));
  assert.ok(items['space.4'].some((f) => f.kind === 'offGrid' && f.level === 'info'));
  assert.ok(items['space.1'].some((f) => f.kind === 'offGrid' && f.level === 'ok'));
  assert.match(formatAuditReport(model, audit, 1), /… \d+ more/);
  assert.equal(auditCheckIds(model), auditCheckIds(model));
});

it('flags shared shadows, thin focus and unchanged semantic colors while respecting shared disabled states', async () => {
  const model = await modelFrom(
    {
      'tokens/base.json': {
        color: {
          $type: 'color',
          text: {
            default: { $value: gray(0) },
            weak: { $value: gray(0.3) },
            link: { $value: gray(0.4) },
            inverse: { $value: gray(1) },
            muted: { $value: gray(0.5) },
            faint: { $value: gray(0.6) },
            hidden: { $value: srgb(0, 0, 0, 0) },
          },
        },
        button: {
          $type: 'color',
          bg: { hover: { $value: gray(0.2) }, rest: { $value: gray(0.3) } },
          disabled: { $value: gray(0.8) },
        },
        focus: { $type: 'dimension', width: { $value: px(1) }, offset: { $value: px(1) } },
        shadow: {
          $type: 'shadow',
          $value: { color: gray(0), offsetX: px(1), offsetY: px(2), blur: px(3), spread: px(0) },
        },
        duration: { $type: 'duration', $value: { value: 200, unit: 'ms' } },
      },
      'dark.json': {
        color: {
          text: {
            weak: { $value: gray(0.8) },
            link: { $value: gray(0.75) },
            muted: { $value: gray(0.73) },
            faint: { $value: gray(0.72) },
          },
        },
      },
    },
    { themes: { light: [], dark: ['dark.json'] } }
  );
  const audit = auditTokens(model);
  assert.ok(audit.system);
  assert.deepEqual(audit.system.themes, ['color.text.default']);
  assert.deepEqual(audit.system.states, [
    { id: 'button.bg.*', has: ['hover', 'rest'], missing: ['pressed'] },
  ]);
  assert.equal(systemNotes(audit.system), 5);
  const items = tokenFindings(audit, model);
  for (const [id, kind] of [
    ['focus.width', 'thinFocus'],
    ['shadow', 'darkShadow'],
    ['button.bg.hover', 'states'],
    ['button.bg.rest', 'states'],
    ['color.text.default', 'sameTheme'],
  ]) {
    assert.ok(
      items[id]?.some((f) => f.kind === kind),
      id
    );
  }
  assert.equal(items['button.bg'], undefined);
  assert.equal(items['focus.offset'], undefined);
  assert.equal(auditFindings('system', audit, model).length, 5);
  const disabled = {
    ...model,
    audit: {
      ...model.audit,
      text: false,
      apca: false,
      nonText: false,
      system: false,
      grid: false,
      scale: false,
      graph: false,
      cvd: false,
      usage: false,
    },
  };
  const empty = auditTokens(disabled);
  assert.deepEqual(tokenFindings(empty, disabled), {});
  for (const id of [
    'system',
    'usage',
    'text',
    'scale',
    'cvd',
    'nonText',
    'grid',
    'graph',
    'apca',
  ] as const)
    assert.deepEqual(auditFindings(id, empty, disabled), []);
});

it('reports tight paragraphs and separates actionable usage findings from unmatched literals', async () => {
  const config = await resolvedConfig({
    'tokens/base.json': {
      font: {
        size: {
          $type: 'dimension',
          small: { $value: px(14) },
          medium: { $value: px(16) },
          large: { $value: px(20) },
        },
      },
      paragraph: {
        $type: 'typography',
        $value: {
          fontFamily: 'Inter',
          fontSize: px(16),
          lineHeight: 1.1,
          fontWeight: 400,
          letterSpacing: px(0),
        },
      },
      space: {
        $type: 'dimension',
        old: { $value: px(8), $deprecated: true },
        other: { $value: px(4), $deprecated: true },
      },
      motion: { $type: 'duration', $value: { value: 250, unit: 'ms' } },
    },
    'src/a.css':
      '// #123\n.a{margin:var(--space-old);padding:var(--space-other);color:#112233;gap:8px}',
    'src/b.css': '.b{margin:var(--space-old)}',
  });
  const model = await buildModel(config);
  const usage = await scanUsage(model, { cwd: config.rootDir, paths: ['src'] });
  const report = formatUsageReport(usage);
  assert.match(report, /space.old  in 2 files/);
  assert.match(report, /space.other  in 1 file\n/);
  assert.match(report, /8px  → space.old/);
  assert.match(report, /src\/a.css:2  #112233\n/);
  assert.match(formatUsageReport(usage, 1), /… \+1 more/);
  const audit = auditTokens(model, usage);
  assert.ok(audit.system);
  assert.equal(systemNotes(audit.system), 1);
  assert.ok(tokenFindings(audit, model).paragraph.some((f) => f.kind === 'tightLine'));
  assert.match(auditFindings('grid', audit, model)[0].line, /line height 1.10/);
  const lines = auditFindings('usage', audit, model);
  assert.ok(lines.some((f) => f.tokens.length === 0 && f.line.includes('#112233')));
  assert.ok(lines.some((f) => f.tokens.includes('space.old') && f.line.includes('8px')));
  const empty = await scanUsage(model, { cwd: config.rootDir, paths: [] });
  assert.doesNotMatch(formatUsageReport(empty), /Deprecated|Hardcoded/);
  await assert.rejects(scanUsage(model, { cwd: config.rootDir, paths: ['missing'] }), /ENOENT/);
});
