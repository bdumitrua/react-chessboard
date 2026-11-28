import type { UniqueIdentifier } from '@dnd-kit/core';

export function createDragOverStore() {
  let overId: UniqueIdentifier | null = null;
  const listeners = new Map<UniqueIdentifier, Set<() => void>>();

  return {
    isOver: (id: UniqueIdentifier) => overId === id,
    setOver(id: UniqueIdentifier | null) {
      if (id === overId) {
        return;
      }

      const previous = overId;
      overId = id;
      if (previous !== null) {
        listeners.get(previous)?.forEach((listener) => listener());
      }
      if (id !== null) {
        listeners.get(id)?.forEach((listener) => listener());
      }
    },
    subscribe(id: UniqueIdentifier, listener: () => void) {
      const squareListeners = listeners.get(id) ?? new Set<() => void>();
      squareListeners.add(listener);
      listeners.set(id, squareListeners);

      return () => {
        squareListeners.delete(listener);
        if (squareListeners.size === 0) {
          listeners.delete(id);
        }
      };
    },
  };
}

export type DragOverStore = ReturnType<typeof createDragOverStore>;
