import { useDroppable } from '@dnd-kit/core';
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';

import type { DragOverStore } from './dragOverStore.js';
import { Square, type SquareProps } from './Square.js';

// Keep dnd-kit's context updates in the registration component.
const DroppableRegistration = memo(function DroppableRegistration({
  squareId,
  node,
}: {
  squareId: string;
  node: React.RefObject<HTMLDivElement | null>;
}) {
  const { setNodeRef } = useDroppable({ id: squareId });

  useEffect(() => {
    setNodeRef(node.current);
    return () => setNodeRef(null);
  }, [node, setNodeRef]);

  return null;
});

export const Droppable = memo(function Droppable({
  squareId,
  dragOverStore,
  ...square
}: Omit<SquareProps, 'isOver'> & { dragOverStore: DragOverStore }) {
  const node = useRef<HTMLDivElement>(null);
  const subscribe = useCallback(
    (listener: () => void) => dragOverStore.subscribe(squareId, listener),
    [dragOverStore, squareId],
  );
  const isOver = useSyncExternalStore(
    subscribe,
    () => dragOverStore.isOver(squareId),
    () => false,
  );

  return (
    <div ref={node}>
      <DroppableRegistration squareId={squareId} node={node} />
      <Square {...square} squareId={squareId} isOver={isOver} />
    </div>
  );
});
