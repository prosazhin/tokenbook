/** Подключается только в тестовом приложении или preview Storybook. */
export function connectTokenbook(origin: string, { pbstyles = false } = {}) {
  const parent = new URL(origin);
  if (
    !['http:', 'https:'].includes(parent.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(parent.hostname)
  )
    throw new Error('Use a local Tokenbook origin.');
  const root = document.documentElement;
  const previous = new Map<string, [string, string]>();
  const theme = root.getAttribute('data-theme');
  const restore = () => {
    for (const [name, [value, priority]] of previous) root.style.setProperty(name, value, priority);
    previous.clear();
    if (theme === null) root.removeAttribute('data-theme');
    else root.dataset.theme = theme;
  };
  const receive = (event: MessageEvent) => {
    if (
      window.parent === window ||
      event.source !== window.parent ||
      event.origin !== parent.origin
    )
      return;
    const message = event.data;
    if (
      message?.type !== 'tokenbook:preview' ||
      typeof message.id !== 'string' ||
      typeof message.mode !== 'string' ||
      !message.variables ||
      typeof message.variables !== 'object' ||
      Array.isArray(message.variables)
    )
      return;
    const entries = Object.entries(message.variables);
    if (
      entries.some(([key, value]) => !/^--[\p{L}\p{N}_-]+$/u.test(key) || typeof value !== 'string')
    )
      return;
    restore();
    root.dataset.theme = message.mode;
    for (const [variable, value] of entries) {
      const key =
        pbstyles && variable.startsWith('--color-') ? '--theme-' + variable.slice(2) : variable;
      if (previous.has(key)) continue;
      previous.set(key, [root.style.getPropertyValue(key), root.style.getPropertyPriority(key)]);
      root.style.setProperty(key, String(value));
    }
    window.parent.postMessage(
      { type: 'tokenbook:applied', id: message.id, mode: message.mode },
      parent.origin
    );
  };
  window.addEventListener('message', receive);
  return () => {
    window.removeEventListener('message', receive);
    restore();
  };
}
