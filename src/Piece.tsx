import { memo, use, useEffect, useMemo, useState } from 'react';

import {
  ChessboardSettingsContext,
  useCanDragPiece,
} from './ChessboardProvider.js';
import type { DraggingPieceDataType, PieceDataType } from './types.js';
import {
  defaultDraggingPieceGhostStyle,
  defaultDraggingPieceStyle,
} from './defaults.js';

type PieceProps = {
  clone?: boolean;
  isSparePiece?: DraggingPieceDataType['isSparePiece'];
  position: DraggingPieceDataType['position'];
  pieceType: PieceDataType['pieceType'];
  ghost?: boolean;
  moveTo?: string;
};

const noAnimation: React.CSSProperties = {};

export const Piece = memo(function Piece({
  clone,
  isSparePiece = false,
  position,
  pieceType,
  ghost = false,
  moveTo,
}: PieceProps) {
  const {
    id,
    animationDurationInMs,
    boardOrientation,
    draggingPieceStyle,
    draggingPieceGhostStyle,
    pieces,
    onPieceClick,
  } = use(ChessboardSettingsContext)!.settings;
  const canDrag = useCanDragPiece({
    piece: { pieceType },
    isSparePiece,
    square: position,
  });

  const [animationStyle, setAnimationStyle] = useState(noAnimation);

  const cursorStyle = canDrag ? (clone ? 'grabbing' : 'grab') : 'pointer';

  useEffect(() => {
    if (moveTo) {
      const sourceSquare = position;
      const targetSquare = moveTo;

      // getElementById, as a board id need not be a valid CSS selector (a
      // leading digit or a colon makes querySelector throw)
      const squareWidth = document
        .getElementById(`${id}-square-${sourceSquare}`)
        ?.getBoundingClientRect().width;

      if (!squareWidth) {
        return;
      }

      setAnimationStyle({
        transform: `translate(${
          (boardOrientation === 'black' ? -1 : 1) *
          (targetSquare.charCodeAt(0) - sourceSquare.charCodeAt(0)) *
          squareWidth
        }px, ${
          (boardOrientation === 'black' ? -1 : 1) *
          // the rank can have more than one digit, e.g. a10
          (Number(sourceSquare.match(/\d+$/)?.[0]) -
            Number(targetSquare.match(/\d+$/)?.[0])) *
          squareWidth
        }px)`,
        transition: `transform ${animationDurationInMs}ms`,
        position: 'relative', // creates a new stacking context so the piece stays above squares during animation
        zIndex: 10,
      });
    } else {
      setAnimationStyle(noAnimation);
    }
  }, [moveTo]);

  const PieceSvg = pieces[pieceType];
  // A new cursor or animation style changes only the wrapper. Keeping the same
  // element skips the SVG render: S6 in the Render Counts story drew every
  // piece image on every move only because drag permission flipped.
  const pieceImage = useMemo(
    () => <PieceSvg square={position} />,
    [PieceSvg, position],
  );

  return (
    <div
      id={`${id}-piece-${pieceType}-${position}`}
      data-piece={pieceType}
      style={{
        ...animationStyle,
        ...(clone
          ? { ...defaultDraggingPieceStyle, ...draggingPieceStyle }
          : {}),
        ...(!clone && ghost
          ? { ...defaultDraggingPieceGhostStyle, ...draggingPieceGhostStyle }
          : {}),
        width: '100%',
        height: '100%',
        cursor: cursorStyle,
        touchAction: 'none', // prevent zooming and scrolling on touch devices
      }}
      onClick={() =>
        onPieceClick?.({ isSparePiece, piece: { pieceType }, square: position })
      }
    >
      {pieceImage}
    </div>
  );
});
