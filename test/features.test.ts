import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { auditEntries, auditTokens } from '../src/core/audit.ts';
import { contextFile, contextFiles, enabledContextFiles } from '../src/core/context.ts';
import { MCP_TOOLS } from '../src/core/features.ts';
import { handleMcpMessage } from '../src/core/mcp.ts';
import { existsSync } from 'node:fs';
import { writeContext } from '../src/core/project-assets.ts';
import { patchSettings, readSettings, writeSettings } from '../src/core/settings.ts';
import { fixture, modelFrom, srgb } from './helpers.ts';

const files = {
  'tokens/a.json': {
    color: {
      $type: 'color',
      black: { $value: srgb(0, 0, 0) },
      white: { $value: srgb(1, 1, 1) },
      text: { primary: { $value: '{color.black}' } },
      bg: { $value: '{color.white}' },
    },
  },
  'rules/index.md': 'General rule.',
};
const base = { title: 'Demo', links: [{ title: 'GitHub', url: 'https://example.com' }] };

describe('switches', () => {
  it('turns everything on by default', async () => {
    const model = await modelFrom(files, base);
    assert.ok(Object.values(model.audit).every(Boolean));
    assert.ok(Object.values(model.site).every(Boolean));
    assert.ok(Object.values(model.mcpTools).every(Boolean));
    assert.ok(Object.values(model.context.files).every(Boolean));
    assert.ok(Object.values(model.context.include).every(Boolean));
  });

  it('skips the audit checks switched off in the config', async () => {
    const all = auditEntries(auditTokens(await modelFrom(files, base))).map((entry) => entry.id);
    assert.ok(all.includes('graph'));
    const model = await modelFrom(files, { ...base, audit: { graph: false, grid: false } });
    const ids = auditEntries(auditTokens(model)).map((entry) => entry.id);
    assert.equal(ids.includes('graph'), false);
    assert.equal(ids.includes('grid'), false);
    assert.equal(auditTokens(model).graph, null);
  });

  it('leaves out context files and parts', async () => {
    const model = await modelFrom(files, {
      ...base,
      context: { files: { 'tokens.json': false }, include: { rules: false, links: false } },
    });
    assert.deepEqual(enabledContextFiles(model), [
      'llms.txt',
      'llms-full.txt',
      'tokens.md',
      'DESIGN.md',
    ]);
    const llms = contextFile(model, 'llms.txt');
    assert.equal(llms.includes('tokens.json'), false);
    assert.equal(llms.includes('GitHub'), false);
    assert.equal(contextFile(model, 'tokens.md').includes('General rule.'), false);
    // Правила остаются в модели сайта: выключены только в файлах.
    assert.equal(model.rules.index, 'General rule.');
    const on = await modelFrom(files, base);
    assert.ok(contextFile(on, 'tokens.md').includes('General rule.'));
    assert.deepEqual(Object.keys(contextFiles(model)).length, 5);
  });

  it('hides MCP tools that are switched off', async () => {
    const model = await modelFrom(files, { ...base, mcpTools: { get_audit: false } });
    const list = (await handleMcpMessage(async () => model, { id: 1, method: 'tools/list' })) as {
      result: { tools: { name: string }[] };
    };
    const names = list.result.tools.map((tool) => tool.name);
    assert.equal(names.includes('get_audit'), false);
    assert.deepEqual(
      names,
      MCP_TOOLS.filter((name) => name !== 'get_audit' && name !== 'get_impact')
    );
    const call = (await handleMcpMessage(async () => model, {
      id: 2,
      method: 'tools/call',
      params: { name: 'get_audit', arguments: {} },
    })) as { result: { isError?: boolean } };
    assert.equal(call.result.isError, true);
  });

  it('keeps in the config only what is switched off', async () => {
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': JSON.stringify({ source: ['tokens/*.json'], locale: 'en' }),
    });
    const file = join(dir, 'tokenbook.config.json');
    const settings = await readSettings(file);
    await writeSettings(file, {
      ...settings,
      audit: { ...settings.audit, apca: false },
      site: { ...settings.site, search: false },
      mcpTools: { ...settings.mcpTools, check_contrast: false },
      context: {
        files: { ...settings.context.files, 'llms-full.txt': false },
        include: { ...settings.context.include, changelog: false },
      },
    });
    const next = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(next.audit, { apca: false });
    assert.deepEqual(next.site, { search: false });
    assert.deepEqual(next.mcpTools, { check_contrast: false });
    assert.deepEqual(next.context, {
      files: { 'llms-full.txt': false },
      include: { changelog: false },
    });
    await writeSettings(
      file,
      await readSettings(file).then((s) => ({
        ...s,
        audit: { ...s.audit, apca: true },
        site: { ...s.site, search: true },
        mcpTools: { ...s.mcpTools, check_contrast: true },
        context: {
          files: { ...s.context.files, 'llms-full.txt': true },
          include: { ...s.context.include, changelog: true },
        },
      }))
    );
    const again = JSON.parse(readFileSync(file, 'utf8'));
    for (const key of ['ai', 'audit', 'site', 'mcpTools', 'context']) {
      assert.equal(again[key], undefined, key);
    }
  });
});

describe('copies of the context files', () => {
  it('writes into context.dir and falls back to output', async () => {
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': JSON.stringify({
        source: ['tokens/*.json'],
        locale: 'en',
        output: 'site',
      }),
    });
    const file = join(dir, 'tokenbook.config.json');
    assert.equal((await writeContext(file)).dir, 'site');
    await patchSettings(file, { contextDir: 'docs/ai' });
    const config = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(config.context, { dir: 'docs/ai' });
    assert.equal(config.output, 'site');
    const written = await writeContext(file);
    assert.equal(written.dir, 'docs/ai');
    assert.ok(existsSync(join(dir, 'docs/ai/tokens.json')));
    await patchSettings(file, { contextDir: '' });
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).context, undefined);
  });

  it('removes disabled copies and protects manual edits during auto sync', async () => {
    const dir = await fixture({ ...files, 'tokenbook.config.json': { source: ['tokens/*.json'] } });
    const config = join(dir, 'tokenbook.config.json');
    await writeContext(config, { automatic: true });
    const settings = await readSettings(config);
    settings.context.files['tokens.md'] = false;
    await writeSettings(config, settings);
    await writeContext(config, { automatic: true });
    assert.equal(existsSync(join(dir, 'tokenbook-static/tokens.md')), false);
    const file = join(dir, 'tokenbook-static/DESIGN.md');
    writeFileSync(file, 'Manual');
    await assert.rejects(writeContext(config, { automatic: true }), /Cannot update/);
    assert.equal(readFileSync(file, 'utf8'), 'Manual');
  });

  it('refuses a folder outside the config folder', async () => {
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': JSON.stringify({ source: ['tokens/*.json'], locale: 'en' }),
    });
    await assert.rejects(
      patchSettings(join(dir, 'tokenbook.config.json'), { contextDir: '../out' }),
      /inside the config folder/
    );
  });
});
