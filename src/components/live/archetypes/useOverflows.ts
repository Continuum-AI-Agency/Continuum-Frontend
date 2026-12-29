'use client';

import { type RefObject, useEffect, useState } from 'react';

/**
 * Whether an element's content is taller than the element (it scrolls). A region that scrolls is
 * made a tab stop by its owner, so a keyboard can reach what is past its fold; one that does not
 * stays out of the tab order.
 */
export function useOverflows(ref: RefObject<HTMLElement | null>): boolean {
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    // No measure here: the observer reports every element once it is laid out, so reading the
    // box now would only force a layout of the whole canvas between commit and paint.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of Array.from(element.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [ref]);
  return overflows;
}
