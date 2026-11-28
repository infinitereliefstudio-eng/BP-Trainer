/** Whether a CSS media query matches now, kept up to date (rotation, resizing). */
import { useEffect, useState } from 'preact/hooks';

export function useMedia(query: string): boolean {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const update = () => setOn(m.matches);
    update();
    m.addEventListener('change', update);
    return () => m.removeEventListener('change', update);
  }, [query]);
  return on;
}

/**
 * Below this width (a phone, even in landscape), the editor keeps one side panel open at a time: My Blueprint at the
 * left and the lesson sheet at the right would leave too little of the graph between them (V7.90, F1).
 */
export const ONE_SIDE_PANEL = '(max-width: 1023px)';
