import { memo, use, useEffect, useRef } from 'react';

import {
  ChessboardDraggingContext,
  ChessboardPositionContext,
  ChessboardSettingsContext,
} from './ChessboardProvider.js';
import {
  defaultAlphaNotationStyle,
  defaultDarkSquareNotationStyle,
  defaultDarkSquareStyle,
  defaultDropSquareStyle,
  defaultLightSquareNotationStyle,
  defaultLightSquareStyle,
  defaultNumericNotationStyle,
  defaultSquareStyle,
} from './defaults.js';
import { Draggable } from './Draggable.js';
import { Piece } from './Piece.js';
import type { SquareDataType } from './types.js';
import { columnIndexToChessColumn, isTouchEndWithinSquare } from './utils.js';

export type SquareProps = SquareDataType & {
  isOver: boolean;
  pieceType?: string;
  customSquareStyle?: React.CSSProperties;
  ghost: boolean;
  moveTo?: string;
};

export const Square = memo(function Square({
  squareId,
  isLightSquare,
  isOver,
  pieceType,
  customSquareStyle,
  ghost,
  moveTo,
}: SquareProps) {
  // track if we are drawing an arrow so that onSquareRightClick is not fired when we finish drawing an arrow
  const isDrawingArrow = useRef(false);
  const touchStartDrags = useRef<number | null>(null);

  const { settings, liveRef, dragStarts } = use(ChessboardSettingsContext)!;
  const {
    id,
    allowDrawingArrows,
    boardOrientation,
    chessboardColumns,
    chessboardRows,
    squareStyle,
    darkSquareStyle,
    lightSquareStyle,
    dropSquareStyle,
    darkSquareNotationStyle,
    lightSquareNotationStyle,
    alphaNotationStyle,
    numericNotationStyle,
    showNotation,
    onMouseOutSquare,
    onMouseOverSquare,
    onSquareClick,
    onSquareMouseDown,
    onSquareMouseUp,
    onSquareRightClick,
    squareRenderer,
    setNewArrowStartSquare,
    setNewArrowOverSquare,
    drawArrow,
    clearArrows,
  } = settings;
  // Built from this square's own props, so a new position does not re-render
  // squares whose piece stayed, and handlers report the piece on screen.
  const piece = pieceType === undefined ? null : { pieceType };

  // Only the hovered square needs to report live position changes during a drag.
  const hoveredPosition = isOver
    ? use(ChessboardPositionContext)!.currentPosition
    : undefined;
  const hoveredPiece = isOver
    ? use(ChessboardDraggingContext)!.draggingPiece
    : null;

  // track previous isOver to only fire onMouseOutSquare on transition
  const prevIsOverRef = useRef(isOver);

  // handle firing onMouseOverSquare and onMouseOutSquare during drag operations
  // as onMouseOver and onMouseLeave do not fire during dragging
  useEffect(() => {
    if (isOver && hoveredPiece) {
      onMouseOverSquare?.({
        piece,
        square: squareId,
      });
    } else if (
      !isOver &&
      liveRef.current.draggingPiece &&
      prevIsOverRef.current
    ) {
      onMouseOutSquare?.({
        piece,
        square: squareId,
      });
    }
    prevIsOverRef.current = isOver;
  }, [hoveredPosition, hoveredPiece, isOver, squareId]);

  const children =
    pieceType !== undefined ? (
      <Draggable position={squareId} pieceType={pieceType}>
        <Piece
          pieceType={pieceType}
          position={squareId}
          ghost={ghost}
          moveTo={moveTo}
        />
      </Draggable>
    ) : null;

  const column = squareId.match(/^[a-z]+/)?.[0];
  const row = squareId.match(/\d+$/)?.[0];

  return (
    <div
      id={`${id}-square-${squareId}`}
      style={{
        ...defaultSquareStyle,
        ...squareStyle,
        ...(isLightSquare
          ? { ...defaultLightSquareStyle, ...lightSquareStyle }
          : { ...defaultDarkSquareStyle, ...darkSquareStyle }),
        ...(isOver ? { ...defaultDropSquareStyle, ...dropSquareStyle } : {}),
      }}
      data-column={column}
      data-row={row}
      data-square={squareId}
      onClick={(e) => {
        if (e.button === 0) {
          onSquareClick?.({
            piece,
            square: squareId,
          });
        }
      }}
      onPointerDownCapture={(e) => {
        // A drag starting before touchend disqualifies the gesture as a tap.
        // A touch sends pointerdown before touchstart, and with
        // dragActivationDistance 0 the piece's own pointerdown starts the
        // drag at once, so the counter is read in the capture phase before it.
        // A stylus sends touch events too. A second finger keeps the first
        // finger's count, so its drag still disqualifies the gesture.
        if (e.pointerType !== 'mouse' && e.isPrimary) {
          touchStartDrags.current = dragStarts.current;
        }
      }}
      onTouchStartCapture={() => {
        // touch events without pointer events
        if (touchStartDrags.current === null) {
          touchStartDrags.current = dragStarts.current;
        }
      }}
      onTouchEnd={(e) => {
        // Prevent default to avoid double-firing with onClick on some devices
        e.preventDefault();

        // we only want to fire onSquareClick if the touch event ended within the same square as it started
        const within = isTouchEndWithinSquare(id, squareId, e);

        if (within && touchStartDrags.current === dragStarts.current) {
          onSquareClick?.({
            piece,
            square: squareId,
          });
        }
        touchStartDrags.current = null;
      }}
      onTouchCancel={() => {
        touchStartDrags.current = null;
      }}
      onContextMenu={(e) => {
        e.preventDefault();

        if (!isDrawingArrow.current) {
          onSquareRightClick?.({
            piece,
            square: squareId,
          });
        }
        isDrawingArrow.current = false;
      }}
      onMouseDown={(e) => {
        // macOS and Linux open the context menu on mousedown, before the
        // mouseup that finishes an arrow, so a new press clears the flag
        isDrawingArrow.current = false;
        if (e.button === 0) {
          clearArrows();
        }
        if (e.button === 2 && allowDrawingArrows) {
          setNewArrowStartSquare(squareId);
        }
        onSquareMouseDown?.(
          {
            piece,
            square: squareId,
          },
          e,
        );
      }}
      onMouseUp={(e) => {
        const { newArrowStartSquare } = liveRef.current;
        if (e.button === 2) {
          if (
            allowDrawingArrows &&
            newArrowStartSquare &&
            newArrowStartSquare !== squareId
          ) {
            isDrawingArrow.current = true;
            drawArrow(squareId, {
              shiftKey: e.shiftKey,
              ctrlKey: e.ctrlKey,
              altKey: e.altKey,
              metaKey: e.metaKey,
            });
          } else if (newArrowStartSquare === squareId) {
            // right clicked the same square - clear the arrow start square
            setNewArrowStartSquare(null);
            setNewArrowOverSquare(null);
          }
        }
        onSquareMouseUp?.(
          {
            piece,
            square: squareId,
          },
          e,
        );
      }}
      onMouseOver={(e) => {
        const { draggingPiece, newArrowStartSquare } = liveRef.current;
        // right mouse button is held down and we are drawing an arrow
        if (
          e.buttons === 2 &&
          allowDrawingArrows &&
          newArrowStartSquare &&
          newArrowStartSquare !== squareId
        ) {
          setNewArrowOverSquare(squareId, {
            shiftKey: e.shiftKey,
            ctrlKey: e.ctrlKey,
            altKey: e.altKey,
            metaKey: e.metaKey,
          });
        } else if (newArrowStartSquare === squareId) {
          // hovering back over the starting square - clear the over square
          setNewArrowOverSquare(null);
        }

        // don't fire when dragging as that is handled by the useEffect
        if (!draggingPiece) {
          onMouseOverSquare?.({
            piece,
            square: squareId,
          });
        }
      }}
      onMouseLeave={() => {
        // don't fire when dragging as that is handled by the useEffect
        if (!liveRef.current.draggingPiece) {
          onMouseOutSquare?.({
            piece,
            square: squareId,
          });
        }
      }}
    >
      {showNotation ? (
        <span
          style={
            isLightSquare
              ? {
                  ...defaultLightSquareNotationStyle,
                  ...lightSquareNotationStyle,
                }
              : {
                  ...defaultDarkSquareNotationStyle,
                  ...darkSquareNotationStyle,
                }
          }
        >
          {row ===
            (boardOrientation === 'white'
              ? '1'
              : chessboardRows.toString()) && (
            <span
              style={{ ...defaultAlphaNotationStyle, ...alphaNotationStyle }}
            >
              {column}
            </span>
          )}
          {column ===
            (boardOrientation === 'white'
              ? 'a'
              : columnIndexToChessColumn(
                  0,
                  chessboardColumns,
                  boardOrientation,
                )) && (
            <span
              style={{
                ...defaultNumericNotationStyle,
                ...numericNotationStyle,
              }}
            >
              {row}
            </span>
          )}
        </span>
      ) : null}

      {squareRenderer?.({
        piece,
        square: squareId,
        children,
      }) || (
        <div
          style={{
            width: '100%',
            height: '100%',
            ...customSquareStyle,
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
});
