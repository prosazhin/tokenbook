import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { JSDOM } from 'jsdom';
import ts from 'typescript';

// Node strips types in .ts, but needs JSX compilation and Next's extension resolution.
registerHooks({
  resolve(name, context, next) {
    return next(/^next\/[\w-]+$/.test(name) ? name + '.js' : name, context);
  },
  load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (!url.endsWith('.tsx')) return next(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      fileName: url,
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        verbatimModuleSyntax: true,
      },
    }).outputText;
    return { format: 'module', source, shortCircuit: true };
  },
});

const { window } = new JSDOM('', { url: 'http://localhost/', pretendToBeVisual: true });
for (const name of [
  'window',
  'document',
  'history',
  'location',
  'localStorage',
  'sessionStorage',
  'getComputedStyle',
  'Element',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLTextAreaElement',
  'FileReader',
  'HTMLAnchorElement',
  'HTMLDialogElement',
  'SVGElement',
  'Node',
  'MutationObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'Event',
  'CustomEvent',
  'MouseEvent',
] as const)
  Object.defineProperty(globalThis, name, { value: window[name], configurable: true });
window.HTMLDialogElement.prototype.show = function () {
  this.open = true;
};
window.HTMLDialogElement.prototype.showModal = window.HTMLDialogElement.prototype.show;
window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
window.HTMLElement.prototype.scrollIntoView = () => {};
window.matchMedia = (media) =>
  Object.assign(new window.EventTarget(), {
    media,
    matches: false,
    onchange: null,
    addListener() {},
    removeListener() {},
  });
Object.assign(globalThis, {
  self: window,
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});
await import('./components/catalog.tsx');
await import('./components/comparison.tsx');
await import('./components/navigation.tsx');
await import('./components/settings.tsx');
await import('./components/editor.tsx');
await import('./components/assistant.tsx');
await import('./components/audit.tsx');
