import { useLayoutEffect, useRef } from 'react';

/** Elements publishing their height, by element written on and by name (the tallest one is written). */
const publishers = new Map<HTMLElement, Map<string, HTMLElement[]>>();

/**
 * Writes the height of the tallest element published under a name on an element in its CSS variable (removed without
 * any): the room reserved fits whichever of them is shown.
 * @param {HTMLElement} target Element the variable is written on.
 * @param {string} name CSS variable (« --onoko-view-tabs-height »).
 * @returns {void}
 */
function write(target: HTMLElement, name: string): void {
  const elements = publishers.get(target)?.get(name) ?? [];
  if (elements.length) target.style.setProperty(name, `${Math.ceil(Math.max(...elements.map((element) => element.getBoundingClientRect().height)))}px`);
  else target.style.removeProperty(name);
}

/**
 * Changes the elements publishing under a name on an element (none left: the name, then the element, forgotten).
 * @param {HTMLElement} target Element the variable is written on.
 * @param {string} name CSS variable.
 * @param {(elements: HTMLElement[]) => HTMLElement[]} change New list from the current one.
 * @returns {void}
 */
function change(target: HTMLElement, name: string, change: (elements: HTMLElement[]) => HTMLElement[]): void {
  const names = publishers.get(target) ?? new Map<string, HTMLElement[]>();
  const elements = change(names.get(name) ?? []);
  if (elements.length) names.set(name, elements);
  else names.delete(name);
  // An element no longer written on is forgotten (a panel closed).
  if (names.size) publishers.set(target, names);
  else publishers.delete(target);
}

/**
 * Publishes the height of an element in a CSS variable, kept up to date (what other elements size or place
 * themselves from: the tabs of a page, the bar of a table, the footer of a panel). Written on the page
 * (`document.documentElement`) by default, or on the element `target` gives (its scrolling area: a footer of a panel);
 * `target` giving null, nothing is published (a bar inside a panel does not size the page).
 * @template T
 * @param {string} name CSS variable (« --onoko-view-tabs-height »).
 * @param {{ target?: (element: T) => HTMLElement | null }} [options] Where it is written, read once mounted. Optional.
 * @returns {React.RefObject<T | null>} Element to measure.
 */
export function usePublishedHeight<T extends HTMLElement>(name: string, options: { target?: (element: T) => HTMLElement | null } = {}) {
  const ref = useRef<T>(null);
  const targetOf = useRef(options.target);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const target = targetOf.current ? targetOf.current(element) : document.documentElement;
    if (!target) return;
    change(target, name, (elements) => [...elements, element]);
    write(target, name);
    const observer = new ResizeObserver(() => write(target, name));
    observer.observe(element);
    return () => {
      observer.disconnect();
      change(target, name, (elements) => elements.filter((other) => other !== element));
      write(target, name);
    };
  }, [name]);
  return ref;
}
