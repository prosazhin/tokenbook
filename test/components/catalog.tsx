import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { modelFrom, px, srgb } from '../helpers.ts';
import { modelTokens } from '../../src/core/tree.ts';
import { getMessages } from '../../src/i18n.ts';
import TokenCard from '../../src/ui/TokenCard.tsx';
import TokensPage, { tokenCardData } from '../../src/ui/TokensPage.tsx';
import Overview from '../../src/ui/Overview.tsx';
import Sidebar from '../../src/ui/Sidebar.tsx';
import AgentsPage from '../../src/ui/AgentsPage.tsx';
import AuditPage from '../../src/ui/AuditPage.tsx';
import { DashLine, DeprecatedBadge, deprecationNote, ValueSwatch } from '../../src/ui/parts.tsx';
import { TokenName, TokenTable } from '../../src/ui/views/shared.tsx';
import { loadTokenbook } from '../../src/core/load.ts';
import Rules, { RuleAdd } from '../../src/ui/Rules.tsx';
import { TokenPreview, previewStage } from '../../src/ui/views/previews.tsx';
import { EasingCurve, keyframesFrom } from '../../src/ui/views/motion-parts.tsx';
import CssPage from '../../src/ui/CssPage.tsx';
import { t, Site } from './site.tsx';

it('maps catalog sections to public anchors, audit links and documented rules', async () => {
  const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
  const props = { model, route: '/docs', t: getMessages(model) };
  const overview = renderToStaticMarkup(
    <Site>
      <Overview {...props} />
      <Sidebar
        {...props}
        active='tokens'
      />
    </Site>
  );
  for (const section of model.sections) assert.ok(overview.includes('#' + section.id), section.id);
  const cards = tokenCardData(
    model,
    props.route,
    undefined,
    modelTokens(model).map(({ token }) => token),
    {}
  );
  assert.ok(cards.tokens['color.primary.300']);
  const audit = renderToStaticMarkup(<Site>{await AuditPage({ ...props, usage: null })}</Site>);
  assert.match(audit, /token=color/);
  const rules = renderToStaticMarkup(
    <Site>{await Rules({ ...props, markdown: '[Tokens](/docs/tokens)' })}</Site>
  );
  assert.match(rules, /\/docs\/tokens/);
});

it('hides unpublished guides in both public menus and offers setup in an empty preview', async () => {
  const model = await modelFrom(
    { 'tokens/a.json': { gap: { $value: 3, $type: 'number' } } },
    { publish: { agents: false, audit: false, css: false, rules: false } }
  );
  const props = { model, route: '/docs', t };
  const page = renderToStaticMarkup(
    <Site>
      <Overview {...props} />
      <Sidebar {...props} />
    </Site>
  );
  assert.doesNotMatch(page, /href="\/docs\/(audit|ai|css|settings|rules)/);
  model.preview = true;
  model.count = 0;
  model.sections = [];
  const empty = renderToStaticMarkup(
    <Site>
      <Sidebar
        {...props}
        edit
        active='help'
      />
      <Overview {...props} />
      <TokensPage {...props} />
    </Site>
  );
  assert.match(empty, /\/docs\/settings/);
  assert.match(empty, /\/docs\/help/);
  assert.match(empty, /\/docs\/tokens/);
});

it('shows MCP connection examples only for public tools and retains a custom context URL', async () => {
  const model = await modelFrom({ 'tokens/a.json': { gap: { $value: 3, $type: 'number' } } });
  const props = { model, route: '/docs', t };
  model.mcp = 'off';
  const offline = renderToStaticMarkup(<Site>{await AgentsPage(props)}</Site>);
  assert.doesNotMatch(offline, /claude mcp add/);
  model.mcp = 'public';
  model.mcpTools.get_impact = false;
  for (const contextUrl of ['https://docs.example/api/', '/docs/']) {
    const html = renderToStaticMarkup(<Site>{await AgentsPage({ ...props, contextUrl })}</Site>);
    assert.ok(html.includes(contextUrl + 'llms.txt'));
    assert.doesNotMatch(html, /get_impact/);
  }
});

it('distinguishes deprecated tokens, swatches and default dash values', async () => {
  const model = await modelFrom({ 'tokens/a.json': { gap: { $value: 3, $type: 'number' } } });
  const token = modelTokens(model)[0].token;
  for (const deprecated of [undefined, true as const, 'Use new']) {
    const item = { ...token, deprecated };
    assert.equal(
      deprecationNote(item, 'Old'),
      deprecated === 'Use new' ? 'Old: Use new' : deprecated ? 'Old' : undefined
    );
    const html = renderToStaticMarkup(
      <DeprecatedBadge
        token={item}
        label='Old'
      />
    );
    assert.equal(html.includes('Old'), Boolean(deprecated));
    assert.equal(html.includes('Use new'), typeof deprecated === 'string');
  }
  for (const [type, css, style] of [
    ['color', 'red', 'background'],
    ['gradient', 'linear-gradient(red,blue)', 'background'],
    ['border', '1px solid red', 'border'],
    ['shadow', '0 0 1px red', 'box-shadow'],
  ]) {
    assert.ok(
      renderToStaticMarkup(
        <ValueSwatch
          type={type}
          css={css}
        />
      ).includes(style + ':' + css)
    );
  }
  assert.equal(
    renderToStaticMarkup(
      <ValueSwatch
        type='number'
        css='1'
      />
    ),
    ''
  );
  const defaults = renderToStaticMarkup(<DashLine fields={{}} />);
  assert.match(defaults, /stroke-width:2/);
  assert.match(defaults, /stroke-linecap:butt/);
  assert.match(
    renderToStaticMarkup(
      <DashLine fields={{ width: '0.25rem', color: 'red', lineCap: 'round' }} />
    ),
    /stroke:red;stroke-width:4;stroke-linecap:round/
  );
});

it('keeps table columns aligned for aliases and missing theme values', async () => {
  const model = await modelFrom({
    'tokens/a.json': {
      count: { $type: 'number', base: { $value: 1 }, alias: { $value: '{count.base}' } },
    },
  });
  const section = model.sections[0],
    group = section.groups[0];
  const view = { section, model, t, route: '' };
  const plain = renderToStaticMarkup(
    <Site>
      <TokenTable
        view={view}
        group={group}
        base={[]}
      />
    </Site>
  );
  assert.match(plain, /\{count.base\}/);
  assert.equal(plain.match(/<th /g)?.length, 3);
  model.modes = ['light', 'dark'];
  model.preview = true;
  for (const token of group.tokens) {
    token.themed = true;
    token.modes = { light: Object.values(token.modes)[0] };
  }
  const themed = renderToStaticMarkup(
    <Site>
      <TokenTable
        view={view}
        group={group}
        base={[]}
      />
    </Site>
  );
  assert.equal(themed.match(/<th /g)?.length, 4);
  assert.match(themed, /Dark/);
  assert.equal(themed.match(/\{count.base\}/g)?.length, 1);
});

it('renders color transparency, motion curves and spacing samples inside token cards', async () => {
  const model = await modelFrom({
    'tokens/a.json': {
      color: { $type: 'color', ink: { $value: srgb(0, 0, 0, 0.5) } },
      motion: {
        fast: { $type: 'duration', $value: { value: 300, unit: 'ms' } },
        ease: { $type: 'cubicBezier', $value: [0, 0, 1, 1] },
      },
      radius: { $type: 'dimension', small: { $value: px(6) } },
      opacity: { $type: 'number', muted: { $value: 0.4 } },
      font: {
        body: {
          $type: 'typography',
          $value: {
            fontFamily: 'Arial',
            fontWeight: 400,
            fontSize: px(14),
            letterSpacing: px(1),
            lineHeight: 1.5,
          },
        },
      },
      gradient: {
        fade: {
          $type: 'gradient',
          $value: [
            { color: srgb(0, 0, 0), position: 0 },
            { color: srgb(1, 1, 1), position: 1 },
          ],
        },
      },
    },
  });
  const page = renderToStaticMarkup(
    <Site>
      <Overview
        model={model}
        route=''
        t={t}
      />
      <TokensPage
        model={model}
        route=''
        t={t}
      />
    </Site>
  );
  assert.match(page, /linear-gradient/);
  for (const { section, token } of modelTokens(model)) {
    const card = renderToStaticMarkup(
      <Site>
        <TokenCard
          token={token}
          context={{
            locale: 'en',
            modes: model.modes,
            surfaces: {},
            route: '',
            view: section.view,
            sectionOf: {},
            info: {},
            rules: {},
          }}
        />
      </Site>
    );
    assert.ok(card.includes(token.cssVar), token.id);
    if (token.type === 'color') assert.match(card, /tb-checker/);
    if (token.type === 'cubicBezier') assert.match(card, /<path/);
  }
});

it('uses percentage widths and opacity, clamps columns and preserves stroke dashes and font styles', async () => {
  const html = renderToStaticMarkup(
    <>
      <TokenPreview
        type='number'
        css='35%'
        view='opacity'
        sample='A'
      />
      <TokenPreview
        type='number'
        css='0'
        view='column'
        sample='A'
      />
      <TokenPreview
        type='dimension'
        css='90%'
        view='container'
        sample='A'
      />
      <TokenPreview
        type='dimension'
        css='800px'
        view='container'
        sample='A'
      />
      <TokenPreview
        type='fontWeight'
        css='600'
        family='Arial'
        sample='A'
      />
      <TokenPreview
        type='fontFamily'
        css='Inter'
        sample='A'
      />
      <TokenPreview
        type='border'
        css='2px dashed'
        fields={{ dashArray: '3 1' }}
        sample='A'
      />
    </>
  );
  for (const style of [
    'opacity:0.35',
    'repeat(1,',
    'width:90%',
    'width:80%',
    'font-weight:600',
    'font-family:Inter',
    'stroke-dasharray:3 1',
  ])
    assert.ok(html.includes(style), style);
  assert.equal(previewStage('shadow'), previewStage('dimension', 'shadow'));
  assert.equal(renderToStaticMarkup(<EasingCurve value={[1, 2]} />), '');
});

it('groups declarations at a numeric frame and omits invalid frame names and CSS', async () => {
  const model = await modelFrom({
    'tokens/a.json': { fade: { $value: 1, $type: 'number', $deprecated: 'Use alpha' } },
  });
  const token = modelTokens(model)[0].token;
  const result = keyframesFrom(
    [
      [],
      ['keyframes'],
      ['keyframes', 'fade'],
      ['keyframes', 'fade', 'from'],
      ['keyframes', 'fade', 'bad', 'opacity'],
      ['keyframes', 'bad;name', '50', 'opacity'],
      ['keyframes', 'fade', '50', 'opacity'],
      ['keyframes', 'fade', '50', 'zIndex'],
      ['keyframes', 'fade', '50', 'bad;prop'],
    ].map((path) => ({ ...token, path }))
  );
  assert.equal(result.css, '@keyframes tb-kf-fade{50%{opacity:1;z-index:1}}');
  assert.match(
    renderToStaticMarkup(
      <TokenName
        token={token}
        base={[]}
      />
    ),
    /line-through/
  );
  assert.match(
    renderToStaticMarkup(
      <TokenName
        token={token}
        t={t}
        base={[]}
      />
    ),
    /fade/
  );
});

it('offers only unused rule targets and renders custom CSS filenames', async () => {
  const model = await modelFrom({ 'tokens/a.json': { gap: { $type: 'number', $value: 1 } } });
  model.preview = true;
  model.rules = { gap: 'Keep it small' };
  const choices = [{ key: 'gap', title: 'Gap' }];
  assert.equal(await RuleAdd({ model, ruleKey: 'gap' }), null);
  assert.equal(await RuleAdd({ model, ruleKey: 'gap', choices }), null);
  assert.ok(
    await RuleAdd({
      model,
      ruleKey: 'gap',
      choices: [...choices, { key: 'other', title: 'Other' }],
    })
  );
  const html = renderToStaticMarkup(
    <Site>{await Rules({ model, route: '', ruleKey: 'gap', markdown: model.rules.gap })}</Site>
  );
  assert.match(html, /Keep it small/);
  model.generate = [
    { format: 'css', path: 'dist/custom.css' },
    { format: 'scss', path: '' },
  ];
  const css = renderToStaticMarkup(<Site>{await CssPage({ model, route: '', t })}</Site>);
  assert.match(css, /custom.css/);
});
