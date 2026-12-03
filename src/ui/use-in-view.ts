'use client';

import { useEffect, useState, type RefObject } from 'react';

// Один наблюдатель на страницу: на странице токенов сотни плиток.
const callbacks = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | null = null;

const observe = (element: Element, onSeen: () => void) => {
  if (typeof IntersectionObserver === 'undefined') {
    onSeen();
    return () => {};
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        callbacks.get(entry.target)?.();
        callbacks.delete(entry.target);
        observer?.unobserve(entry.target);
      }
    },
    // С запасом в пару экранов: кнопки появляются до того, как плитка видна.
    { rootMargin: '800px 0px' }
  );
  callbacks.set(element, onSeen);
  observer.observe(element);
  return () => {
    callbacks.delete(element);
    observer?.unobserve(element);
  };
};

/**
 * Элемент хоть раз был у экрана. Тяжёлые части плиток (кнопка «Скопировать») рисуются только тогда:
 * в HTML страницы их нет, и он весит вдвое меньше.
 */
export function useInView(ref: RefObject<Element | null>) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || seen) return;
    return observe(element, () => setSeen(true));
  }, [ref, seen]);
  return seen;
}
