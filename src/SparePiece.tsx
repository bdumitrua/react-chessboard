import { use } from 'react';

import { ChessboardDraggingContext } from './ChessboardProvider.js';
import { Draggable } from './Draggable.js';
import { Piece } from './Piece.js';

type SparePieceProps = {
  pieceType: string;
};

export function SparePiece({ pieceType }: SparePieceProps) {
  const { draggingPiece } = use(ChessboardDraggingContext)!;

  return (
    <Draggable isSparePiece position={pieceType} pieceType={pieceType}>
      <Piece
        isSparePiece
        pieceType={pieceType}
        position={pieceType}
        ghost={draggingPiece?.position === pieceType}
      />
    </Draggable>
  );
}
