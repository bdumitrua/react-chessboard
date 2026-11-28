import type { CSSProperties } from 'react';

type SquareStyles = Record<string, CSSProperties>;

export function createSquareStylesStore(initialStyles: SquareStyles) {
  let styles = initialStyles;
  const listeners = new Map<string, Set<() => void>>();

  return {
    get: (squareId: string): CSSProperties | undefined => styles[squareId],
    getInitial: (squareId: string): CSSProperties | undefined =>
      initialStyles[squareId],
    setStyles(next: SquareStyles) {
      if (styles === next) {
        return;
      }

      const previous = styles;
      styles = next;
      for (const [squareId, squareListeners] of listeners) {
        if (previous[squareId] !== next[squareId]) {
          squareListeners.forEach((listener) => listener());
        }
      }
    },
    subscribe(squareId: string, listener: () => void) {
      const squareListeners = listeners.get(squareId) ?? new Set<() => void>();
      squareListeners.add(listener);
      listeners.set(squareId, squareListeners);

      return () => {
        squareListeners.delete(listener);
        if (squareListeners.size === 0) {
          listeners.delete(squareId);
        }
      };
    },
  };
}

export type SquareStylesStore = ReturnType<typeof createSquareStylesStore>;
