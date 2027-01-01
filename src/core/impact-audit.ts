import { isDeepStrictEqual } from 'node:util';
import { auditTokens, NON_TEXT_MIN, tokenFindings, type AuditLevel } from './audit.ts';
import { contrastLevel } from './contrast.ts';
import type { AuditCheckId } from './features.ts';
import type { TokenbookModel } from './types.ts';

interface Finding {
  check: AuditCheckId;
  kind: string;
  tokens: string[];
  mode?: string;
  state?: string;
  level: AuditLevel | 'unknown';
  value?: number;
}

// Для контраста сохраняем и прошедшие пары: отсутствие замера не означает исправление.
export function measurements(model: TokenbookModel) {
  const audit = auditTokens(model);
  const results = new Map<string, Finding>();
  const add = (item: Finding) => {
    results.set(JSON.stringify([item.check, item.kind, item.mode, item.tokens, item.state]), item);
  };
  for (const pair of audit.text?.pairs ?? []) {
    for (const [mode, result] of Object.entries(pair.results)) {
      const level = contrastLevel(result);
      add({
        check: 'text',
        kind: 'text',
        mode,
        tokens: [pair.text, pair.background],
        level:
          level === 'fail'
            ? 'warning'
            : level === 'large'
              ? 'info'
              : level === 'unknown'
                ? 'unknown'
                : 'ok',
        value: result.ratio ?? undefined,
      });
    }
  }
  for (const item of audit.nonText?.items ?? []) {
    for (const [mode, { ratio }] of Object.entries(item.modes)) {
      add({
        check: 'nonText',
        kind: 'nonText',
        mode,
        tokens: [item.id],
        level:
          ratio === null
            ? 'unknown'
            : ratio >= NON_TEXT_MIN
              ? 'ok'
              : item.strict
                ? 'warning'
                : 'info',
        value: ratio ?? undefined,
      });
    }
  }
  for (const item of audit.system?.states ?? []) {
    for (const state of item.missing)
      add({ check: 'system', kind: 'states', state, tokens: [item.id], level: 'info' });
  }
  if (audit.system?.motion && !audit.system.motion.reduced)
    add({ check: 'system', kind: 'reducedMotion', tokens: [], level: 'info' });
  for (const scale of audit.scale?.scales ?? []) {
    for (const [mode, indices] of Object.entries(scale.broken)) {
      for (const index of indices)
        add({
          check: 'scale',
          kind: 'scale',
          mode,
          tokens: [scale.id + '.' + scale.steps[index]],
          level: 'info',
        });
    }
  }
  for (const pair of audit.cvd?.pairs ?? []) {
    for (const [mode, result] of Object.entries(pair.modes))
      add({ check: 'cvd', kind: 'cvd', mode, tokens: [pair.a, pair.b], level: result.level });
  }
  for (const [id, items] of Object.entries(tokenFindings(audit, model))) {
    for (const item of items) {
      if (item.level === 'ok' || ['text', 'nonText', 'states', 'scale', 'cvd'].includes(item.kind))
        continue;
      add({
        check: item.check,
        kind: item.kind,
        tokens: [id, ...(item.with ?? [])].sort(),
        level: item.level,
        value: item.value,
      });
    }
  }
  return results;
}

export function compareAudit(from: TokenbookModel, to: TokenbookModel) {
  const before = measurements(from);
  const after = measurements(to);
  const findings = [];
  for (const key of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const a = before.get(key);
    const b = after.get(key);
    const { check, kind, mode, tokens, state } = (b ?? a)!;
    const oldIssue = a?.level === 'warning' || a?.level === 'info';
    const newIssue = b?.level === 'warning' || b?.level === 'info';
    const measured = check === 'text' || check === 'nonText' || check === 'cvd';
    const incomplete =
      from.audit[check] !== to.audit[check] ||
      (mode !== undefined && (!from.modes.includes(mode) || !to.modes.includes(mode))) ||
      a?.level === 'unknown' ||
      b?.level === 'unknown' ||
      (measured && (!a || !b));
    if (!oldIssue && !newIssue && !incomplete) continue;
    const status = incomplete
      ? 'uncompared'
      : !oldIssue || (b?.level === 'warning' && a?.level !== 'warning')
        ? 'new'
        : !newIssue || (a?.level === 'warning' && b?.level !== 'warning')
          ? 'resolved'
          : 'existing';
    findings.push({
      status,
      check,
      kind,
      mode,
      tokens,
      state,
      before: a ? { level: a.level, value: a.value } : null,
      after: b ? { level: b.level, value: b.value } : null,
    });
  }
  const pairs = (model: TokenbookModel) =>
    new Set(model.contrast.map(({ text, background }) => JSON.stringify([text, background])));
  return {
    settingsChanged:
      !isDeepStrictEqual(from.audit, to.audit) || !isDeepStrictEqual(pairs(from), pairs(to)),
    findings,
  };
}
