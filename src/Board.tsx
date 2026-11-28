import { DragOverlay } from '@dnd-kit/core';
import { snapCenterToCursor } from '@dnd-kit/modifiers';
import { memo, use } from 'react';

import { Arrows } from './Arrows.js';
import { Droppable } from './Droppable.js';
import { Piece } from './Piece.js';
import {
  ChessboardDraggingContext,
  ChessboardPositionContext,
  ChessboardSettingsContext,
  ChessboardSquareStylesContext,
} from './ChessboardProvider.js';
import { defaultBoardStyle } from './defaults.js';
import { preventDragOffBoard } from './modifiers.js';

export const Board = memo(function Board() {
  const { allowDragOffBoard, board, boardStyle, chessboardColumns, id } = use(
    ChessboardSettingsContext,
  )!.settings;
  const { currentPosition, positionDifferences } = use(
    ChessboardPositionContext,
  )!;
  const { draggingPiece } = use(ChessboardDraggingContext)!;
  const squareStyles = use(ChessboardSquareStylesContext)!;

  return (
    <>
      <div
        id={`${id}-board`}
        style={{ ...defaultBoardStyle(chessboardColumns), ...boardStyle }}
      >
        {board.map((row) =>
          row.map((square) => (
            <Droppable
              key={square.squareId}
              {...square}
              customSquareStyle={squareStyles[square.squareId]}
              pieceType={currentPosition[square.squareId]?.pieceType}
              ghost={draggingPiece?.position === square.squareId}
              moveTo={positionDifferences[square.squareId]}
            />
          )),
        )}

        <Arrows />
      </div>

      <DragOverlay
        dropAnimation={null}
        modifiers={[
          snapCenterToCursor,
          ...(allowDragOffBoard
            ? []
            : [preventDragOffBoard(id, draggingPiece?.position || '')]),
        ]}
      >
        {draggingPiece ? (
          <Piece
            clone
            position={draggingPiece.position}
            pieceType={draggingPiece.pieceType}
            moveTo={positionDifferences[draggingPiece.position]}
          />
        ) : null}
      </DragOverlay>
    </>
  );
});
