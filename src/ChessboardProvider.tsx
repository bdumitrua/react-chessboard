import {
  DndContext,
  DragEndEvent,
  DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  rectIntersection,
} from '@dnd-kit/core';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import {
  fenStringToPositionObject,
  generateBoard,
  getPromotionUpdates,
  getPositionUpdates,
} from './utils.js';
import {
  Arrow,
  SquareDataType,
  DraggingPieceDataType,
  PieceDropHandlerArgs,
  PieceHandlerArgs,
  PieceRenderObject,
  PositionDataType,
  SquareHandlerArgs,
  SquareRenderer,
} from './types.js';
import { defaultPieces } from './pieces.js';
import {
  defaultAlphaNotationStyle,
  defaultArrowOptions,
  defaultBoardStyle,
  defaultDarkSquareNotationStyle,
  defaultDarkSquareStyle,
  defaultDraggingPieceGhostStyle,
  defaultDraggingPieceStyle,
  defaultDropSquareStyle,
  defaultLightSquareNotationStyle,
  defaultLightSquareStyle,
  defaultNumericNotationStyle,
  defaultSquareStyle,
} from './defaults.js';
import { RightClickCancelSensor } from './RightClickCancelSensor.js';

type Defined<T> = T extends undefined ? never : T;

type ContextType = {
  // id
  id: Defined<ChessboardOptions['id']>;

  // chessboard options
  pieces: Defined<ChessboardOptions['pieces']>;

  boardOrientation: Defined<ChessboardOptions['boardOrientation']>;
  chessboardRows: Defined<ChessboardOptions['chessboardRows']>;
  chessboardColumns: Defined<ChessboardOptions['chessboardColumns']>;

  boardStyle: Defined<ChessboardOptions['boardStyle']>;
  squareStyle: Defined<ChessboardOptions['squareStyle']>;
  squareStyles: Defined<ChessboardOptions['squareStyles']>;
  darkSquareStyle: Defined<ChessboardOptions['darkSquareStyle']>;
  lightSquareStyle: Defined<ChessboardOptions['lightSquareStyle']>;
  dropSquareStyle: Defined<ChessboardOptions['dropSquareStyle']>;
  draggingPieceStyle: Defined<ChessboardOptions['draggingPieceStyle']>;
  draggingPieceGhostStyle: Defined<
    ChessboardOptions['draggingPieceGhostStyle']
  >;

  darkSquareNotationStyle: Defined<
    ChessboardOptions['darkSquareNotationStyle']
  >;
  lightSquareNotationStyle: Defined<
    ChessboardOptions['lightSquareNotationStyle']
  >;
  alphaNotationStyle: Defined<ChessboardOptions['alphaNotationStyle']>;
  numericNotationStyle: Defined<ChessboardOptions['numericNotationStyle']>;
  showNotation: Defined<ChessboardOptions['showNotation']>;

  animationDurationInMs: Defined<ChessboardOptions['animationDurationInMs']>;
  showAnimations: Defined<ChessboardOptions['showAnimations']>;

  allowDragging: Defined<ChessboardOptions['allowDragging']>;
  allowDragOffBoard: Defined<ChessboardOptions['allowDragOffBoard']>;

  allowDrawingArrows: Defined<ChessboardOptions['allowDrawingArrows']>;
  arrows: Defined<ChessboardOptions['arrows']>;
  arrowOptions: Defined<ChessboardOptions['arrowOptions']>;

  canDragPiece: ChessboardOptions['canDragPiece'];
  onMouseOutSquare: ChessboardOptions['onMouseOutSquare'];
  onMouseOverSquare: ChessboardOptions['onMouseOverSquare'];
  onPieceClick: ChessboardOptions['onPieceClick'];
  onSquareClick: ChessboardOptions['onSquareClick'];
  onSquareMouseDown: ChessboardOptions['onSquareMouseDown'];
  onSquareMouseUp: ChessboardOptions['onSquareMouseUp'];
  onSquareRightClick: ChessboardOptions['onSquareRightClick'];
  squareRenderer: ChessboardOptions['squareRenderer'];

  // internal state
  board: SquareDataType[][];
  isWrapped: boolean;
  draggingPiece: DraggingPieceDataType | null;
  currentPosition: PositionDataType;
  positionDifferences: ReturnType<typeof getPositionUpdates>;
  newArrowStartSquare: string | null;
  newArrowOverSquare: { square: string; color: string } | null;
  setNewArrowStartSquare: (square: string | null) => void;
  setNewArrowOverSquare: (
    square: string | null,
    modifiers?: {
      shiftKey: boolean;
      ctrlKey: boolean;
      altKey?: boolean;
      metaKey?: boolean;
    },
  ) => void;
  internalArrows: Arrow[];
  drawArrow: (
    newArrowEndSquare: string,
    modifiers?: {
      shiftKey: boolean;
      ctrlKey: boolean;
      altKey?: boolean;
      metaKey?: boolean;
    },
  ) => void;
  clearArrows: () => void;
};

type PositionState = Pick<
  ContextType,
  'currentPosition' | 'positionDifferences'
>;
type DraggingState = Pick<ContextType, 'draggingPiece'>;
type ArrowState = Pick<
  ContextType,
  | 'arrows'
  | 'arrowOptions'
  | 'internalArrows'
  | 'newArrowStartSquare'
  | 'newArrowOverSquare'
>;
type LiveState = PositionState & DraggingState & ArrowState;
type Settings = Omit<
  ContextType,
  keyof LiveState | 'allowDragging' | 'canDragPiece' | 'squareStyles'
>;

export const ChessboardSettingsContext = createContext<{
  settings: Settings;
  liveRef: React.RefObject<LiveState>;
  dragStarts: React.RefObject<number>;
} | null>(null);
// A move changes only the position, a drag only the dragged piece and an
// arrow only the arrows, so each one re-renders only its own readers.
export const ChessboardPositionContext = createContext<PositionState | null>(
  null,
);
export const ChessboardDraggingContext = createContext<DraggingState | null>(
  null,
);
export const ChessboardArrowContext = createContext<ArrowState | null>(null);
export const ChessboardSquareStylesContext = createContext<
  ContextType['squareStyles'] | null
>(null);
const ChessboardDragContext = createContext<{
  allowDragging: ContextType['allowDragging'];
  canDragPieceStore: ReturnType<typeof createCanDragPieceStore>;
} | null>(null);
// Consumers of the public hook can evaluate the predicate during render.
const ChessboardCanDragPieceContext =
  createContext<ContextType['canDragPiece']>(undefined);

export const useChessboardContext = () => {
  const settings = use(ChessboardSettingsContext)?.settings;
  const positionState = use(ChessboardPositionContext);
  const draggingState = use(ChessboardDraggingContext);
  const arrowState = use(ChessboardArrowContext);
  const allowDragging = use(ChessboardDragContext)?.allowDragging;
  const canDragPiece = use(ChessboardCanDragPieceContext);
  const squareStyles = use(ChessboardSquareStylesContext);

  return useMemo(() => {
    if (
      !settings ||
      !positionState ||
      !draggingState ||
      !arrowState ||
      allowDragging === undefined ||
      !squareStyles
    ) {
      return null;
    }

    return {
      ...settings,
      ...positionState,
      ...draggingState,
      ...arrowState,
      allowDragging,
      canDragPiece,
      squareStyles,
    };
  }, [
    settings,
    positionState,
    draggingState,
    arrowState,
    allowDragging,
    canDragPiece,
    squareStyles,
  ]) as ContextType;
};

// Inline handlers used to invalidate every square through the settings context.
function useLatestHandler<Args extends unknown[]>(
  handler: ((...args: Args) => void) | undefined,
) {
  const handlerRef = useRef(handler);
  useLayoutEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  const callHandler = useCallback((...args: Args) => {
    const current = handlerRef.current;
    current?.(...args);
  }, []);
  return handler ? callHandler : undefined;
}

function stylesEqual(
  previous: React.CSSProperties | undefined,
  next: React.CSSProperties | undefined,
) {
  if (previous === next) {
    return true;
  }
  if (!previous || !next) {
    return false;
  }
  const keys = Object.keys(previous) as (keyof React.CSSProperties)[];
  return (
    keys.length === Object.keys(next).length &&
    keys.every((key) => key in next && previous[key] === next[key])
  );
}

// Inline style objects are new on every parent render. An equal style keeps
// the previous object, so the settings context and every square stay as they are.
function useEqualStyle<Style extends React.CSSProperties | undefined>(
  style: Style,
) {
  const [previous, setPrevious] = useState(style);
  if (stylesEqual(previous, style)) {
    return previous;
  }
  setPrevious(style);
  return style;
}

// squareStyles is often rebuilt inline too (highlights, legal move dots).
// Entries with equal styles keep their previous objects, so only squares
// whose style changed re-render.
function useEqualSquareStyles(squareStyles: ContextType['squareStyles']) {
  const [previous, setPrevious] = useState(squareStyles);
  const squares = Object.keys(squareStyles);
  if (
    previous === squareStyles ||
    (squares.length === Object.keys(previous).length &&
      squares.every((square) =>
        stylesEqual(previous[square], squareStyles[square]),
      ))
  ) {
    return previous;
  }
  const next = Object.fromEntries(
    squares.map((square) => [
      square,
      stylesEqual(previous[square], squareStyles[square])
        ? previous[square]
        : squareStyles[square],
    ]),
  );
  setPrevious(next);
  return next;
}

function createCanDragPieceStore(predicate: ChessboardOptions['canDragPiece']) {
  const listeners = new Set<() => void>();

  return {
    // The answer is a snapshot, so it must be a boolean: a function that returns
    // a new object each time, such as a match() result, would re-render forever.
    canDragPiece: (piece: PieceHandlerArgs) =>
      predicate ? !!predicate(piece) : true,
    // Called after every provider render, even with the same function: the
    // predicate can read state that changed without a new function, such as
    // whose turn it is. Only pieces whose answer changed re-render.
    update(next: ChessboardOptions['canDragPiece']) {
      predicate = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function useCanDragPiece(piece: PieceHandlerArgs) {
  const { allowDragging, canDragPieceStore } = use(ChessboardDragContext)!;
  // Compare the result per piece so new predicates can change drag permission
  // without re-rendering pieces whose permission stayed the same.
  const getSnapshot = () =>
    allowDragging && canDragPieceStore.canDragPiece(piece);
  return useSyncExternalStore(
    canDragPieceStore.subscribe,
    getSnapshot,
    getSnapshot,
  );
}

// Pointer-based detection for mouse and touch, rectangle intersection for keyboards.
function collisionDetection(args: Parameters<typeof pointerWithin>[0]) {
  return args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);
}

function isSamePosition(
  position: PositionDataType,
  otherPosition: PositionDataType,
) {
  const squares = Object.keys(position);
  return (
    squares.length === Object.keys(otherPosition).length &&
    squares.every(
      (square) =>
        position[square].pieceType === otherPosition[square]?.pieceType,
    )
  );
}

// An object position rebuilt on every render with the same pieces keeps the
// previous object, so the position effect does not run again: running it
// cleared the user's arrows and restarted, or cut short, the animation.
function useSamePosition(position: string | PositionDataType) {
  const [previous, setPrevious] = useState(position);
  if (
    previous === position ||
    (typeof previous === 'object' &&
      typeof position === 'object' &&
      isSamePosition(previous, position))
  ) {
    return previous;
  }
  setPrevious(position);
  return position;
}

export type ChessboardOptions = {
  // id
  id?: string;

  // pieces and position
  pieces?: PieceRenderObject;
  position?: string | PositionDataType; // FEN string (or object position) to set up the board

  // board dimensions and orientation
  boardOrientation?: 'white' | 'black';
  chessboardRows?: number;
  chessboardColumns?: number;

  // board and squares styles
  boardStyle?: React.CSSProperties;
  squareStyle?: React.CSSProperties;
  squareStyles?: Record<string, React.CSSProperties>;
  darkSquareStyle?: React.CSSProperties;
  lightSquareStyle?: React.CSSProperties;
  dropSquareStyle?: React.CSSProperties;
  draggingPieceStyle?: React.CSSProperties;
  draggingPieceGhostStyle?: React.CSSProperties;

  // notation
  darkSquareNotationStyle?: React.CSSProperties;
  lightSquareNotationStyle?: React.CSSProperties;
  alphaNotationStyle?: React.CSSProperties;
  numericNotationStyle?: React.CSSProperties;
  showNotation?: boolean;

  // animation
  animationDurationInMs?: number;
  showAnimations?: boolean;

  // drag and drop
  allowDragging?: boolean;
  allowDragOffBoard?: boolean;
  allowAutoScroll?: boolean;
  dragActivationDistance?: number;

  // arrows
  allowDrawingArrows?: boolean;
  arrows?: Arrow[];
  arrowOptions?: typeof defaultArrowOptions;
  clearArrowsOnClick?: boolean;
  clearArrowsOnPositionChange?: boolean;

  // handlers
  canDragPiece?: ({ isSparePiece, piece, square }: PieceHandlerArgs) => boolean;
  onArrowsChange?: ({ arrows }: { arrows: Arrow[] }) => void;
  onMouseOutSquare?: ({ piece, square }: SquareHandlerArgs) => void;
  onMouseOverSquare?: ({ piece, square }: SquareHandlerArgs) => void;
  onPieceClick?: ({ isSparePiece, piece, square }: PieceHandlerArgs) => void;
  onPieceDrag?: ({ isSparePiece, piece, square }: PieceHandlerArgs) => void;
  onPieceDragCancel?: () => void;
  onPieceDrop?: ({
    piece,
    sourceSquare,
    targetSquare,
  }: PieceDropHandlerArgs) => boolean;
  onSquareClick?: ({ piece, square }: SquareHandlerArgs) => void;
  onSquareMouseDown?: (
    { piece, square }: SquareHandlerArgs,
    e: React.MouseEvent,
  ) => void;
  onSquareMouseUp?: (
    { piece, square }: SquareHandlerArgs,
    e: React.MouseEvent,
  ) => void;
  onSquareRightClick?: ({ piece, square }: SquareHandlerArgs) => void;
  squareRenderer?: SquareRenderer;
};

// Shared defaults keep the contexts unchanged when these options are omitted.
const emptySquareStyles: ContextType['squareStyles'] = {};
const emptyArrows: Arrow[] = [];

// Keeps the same empty object, so clearing nothing does not re-render the board.
function noPositionDifferences(
  previous: ReturnType<typeof getPositionUpdates>,
) {
  return Object.keys(previous).length > 0 ? {} : previous;
}

// The dropped piece has left its square for another square and a piece
// stands on the target square: the dropped one, its promotion, or a piece
// that captured it when the app applies a reply together with the drop. For a
// drop off the board, the source square is empty.
function positionShowsDrop(
  position: PositionDataType,
  drop: { piece: string; sourceSquare: string; targetSquare: string },
) {
  if (!drop.targetSquare) {
    return !position[drop.sourceSquare];
  }
  return (
    drop.targetSquare !== drop.sourceSquare &&
    position[drop.sourceSquare]?.pieceType !== drop.piece &&
    position[drop.targetSquare] !== undefined
  );
}

export function ChessboardProvider({
  children,
  options,
}: React.PropsWithChildren<{ options?: ChessboardOptions }>) {
  const {
    // id
    id = 'chessboard',

    // pieces and position
    pieces = defaultPieces,
    position: positionOption = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR',

    // board dimensions and orientation
    boardOrientation = 'white',
    chessboardRows = 8,
    chessboardColumns = 8,

    // board and squares styles
    boardStyle: boardStyleOption,
    squareStyle: squareStyleOption = defaultSquareStyle,
    squareStyles: squareStylesOption = emptySquareStyles,
    darkSquareStyle: darkSquareStyleOption = defaultDarkSquareStyle,
    lightSquareStyle: lightSquareStyleOption = defaultLightSquareStyle,
    dropSquareStyle: dropSquareStyleOption = defaultDropSquareStyle,
    draggingPieceStyle: draggingPieceStyleOption = defaultDraggingPieceStyle,
    draggingPieceGhostStyle:
      draggingPieceGhostStyleOption = defaultDraggingPieceGhostStyle,

    // notation
    darkSquareNotationStyle:
      darkSquareNotationStyleOption = defaultDarkSquareNotationStyle,
    lightSquareNotationStyle:
      lightSquareNotationStyleOption = defaultLightSquareNotationStyle,
    alphaNotationStyle: alphaNotationStyleOption = defaultAlphaNotationStyle,
    numericNotationStyle:
      numericNotationStyleOption = defaultNumericNotationStyle,
    showNotation = true,

    // animation
    animationDurationInMs = 300,
    showAnimations = true,

    // drag and drop
    allowDragging = true,
    allowDragOffBoard = true,
    allowAutoScroll = false,
    dragActivationDistance = 1,

    // arrows
    allowDrawingArrows = true,
    arrows = emptyArrows,
    arrowOptions = defaultArrowOptions,
    clearArrowsOnClick = true,
    clearArrowsOnPositionChange = true,

    // handlers
    canDragPiece: canDragPieceOption,

    // A new renderer can change the rendered content of every square.
    squareRenderer,
  } = options || {};

  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const onMouseOutSquare = useLatestHandler(options?.onMouseOutSquare);
  const onMouseOverSquare = useLatestHandler(options?.onMouseOverSquare);
  const onPieceClick = useLatestHandler(options?.onPieceClick);
  const onSquareClick = useLatestHandler(options?.onSquareClick);
  const onSquareMouseDown = useLatestHandler(options?.onSquareMouseDown);
  const onSquareMouseUp = useLatestHandler(options?.onSquareMouseUp);
  const onSquareRightClick = useLatestHandler(options?.onSquareRightClick);

  const squareStyles = useEqualSquareStyles(squareStylesOption);
  const squareStyle = useEqualStyle(squareStyleOption);
  const darkSquareStyle = useEqualStyle(darkSquareStyleOption);
  const lightSquareStyle = useEqualStyle(lightSquareStyleOption);
  const dropSquareStyle = useEqualStyle(dropSquareStyleOption);
  const draggingPieceStyle = useEqualStyle(draggingPieceStyleOption);
  const draggingPieceGhostStyle = useEqualStyle(draggingPieceGhostStyleOption);
  const darkSquareNotationStyle = useEqualStyle(darkSquareNotationStyleOption);
  const lightSquareNotationStyle = useEqualStyle(
    lightSquareNotationStyleOption,
  );
  const alphaNotationStyle = useEqualStyle(alphaNotationStyleOption);
  const numericNotationStyle = useEqualStyle(numericNotationStyleOption);
  const equalBoardStyleOption = useEqualStyle(boardStyleOption);

  const boardStyle = useMemo(
    () =>
      equalBoardStyleOption === undefined
        ? defaultBoardStyle(chessboardColumns)
        : equalBoardStyleOption,
    [equalBoardStyleOption, chessboardColumns],
  );
  const dragStarts = useRef(0);
  const position = useSamePosition(positionOption);

  // the piece currently being dragged
  const [draggingPiece, setDraggingPiece] =
    useState<DraggingPieceDataType | null>(null);

  // the current position of pieces on the chessboard
  const [currentPosition, setCurrentPosition] = useState(
    typeof position === 'string'
      ? fenStringToPositionObject(position, chessboardRows, chessboardColumns)
      : position,
  );

  // calculated differences between current and incoming positions
  const [positionDifferences, setPositionDifferences] = useState<
    ReturnType<typeof getPositionUpdates>
  >({});

  // if the latest move was a manual drop
  const [manuallyDroppedPieceAndSquare, setManuallyDroppedPieceAndSquare] =
    useState<{
      piece: string;
      sourceSquare: string;
      targetSquare: string;
    } | null>(null);

  // arrows
  const [newArrowStartSquare, setNewArrowStartSquare] = useState<string | null>(
    null,
  );
  const [newArrowOverSquare, setNewArrowOverSquare] = useState<{
    square: string;
    color: string;
  } | null>(null);
  const [internalArrows, setInternalArrows] = useState<Arrow[]>([]);

  const positionState = useMemo<PositionState>(
    () => ({ currentPosition, positionDifferences }),
    [currentPosition, positionDifferences],
  );
  const draggingState = useMemo<DraggingState>(
    () => ({ draggingPiece }),
    [draggingPiece],
  );
  const arrowState = useMemo<ArrowState>(
    () => ({
      arrows,
      arrowOptions,
      internalArrows,
      newArrowStartSquare,
      newArrowOverSquare,
    }),
    [
      arrows,
      arrowOptions,
      internalArrows,
      newArrowStartSquare,
      newArrowOverSquare,
    ],
  );
  // Event handlers read the committed state here, so squares do not
  // re-render to keep their handlers current.
  const liveRef = useRef<LiveState>({
    ...positionState,
    ...draggingState,
    ...arrowState,
  });
  useLayoutEffect(() => {
    liveRef.current = { ...positionState, ...draggingState, ...arrowState };
  }, [positionState, draggingState, arrowState]);

  // position we are animating to, if a new position comes in before the animation completes, we will use this to set the new position
  const [waitingForAnimationPosition, setWaitingForAnimationPosition] =
    useState<PositionDataType | null>(null);

  // the animation timeout whilst waiting for animation to complete
  const animationTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // unique id for dnd context, we need this to prevent hydration issues
  const dndId = `dnd-${id}`;

  // if the position changes, we need to recreate the pieces array
  useEffect(() => {
    const newPosition =
      typeof position === 'string'
        ? fenStringToPositionObject(position, chessboardRows, chessboardColumns)
        : position;

    // clear internal arrows on position change
    if (clearArrowsOnPositionChange) {
      setInternalArrows((prevArrows) =>
        prevArrows.length > 0 ? [] : prevArrows,
      );
      setNewArrowStartSquare(null);
      setNewArrowOverSquare(null);
    }

    // if no animation, just set the position
    if (!showAnimations) {
      setCurrentPosition(newPosition);
      // an animation cancelled by this position must not leave its moves behind
      setPositionDifferences(noPositionDifferences);
      setWaitingForAnimationPosition(null);
      // the drop is applied, so a later animated move must not be treated as one
      setManuallyDroppedPieceAndSquare(null);
      return;
    }

    // save copy of the waiting for animation position so we can use it later but clear it from state so we don't use it in the next animation
    const currentWaitingForAnimationPosition = waitingForAnimationPosition;

    // if we are waiting for an animation to complete from a previous move, set the saved position to immediately end the animation
    if (currentWaitingForAnimationPosition) {
      setCurrentPosition(currentWaitingForAnimationPosition);
      setWaitingForAnimationPosition(null);
    }

    // get list of position updates as pieces to potentially animate
    const positionUpdates = getPositionUpdates(
      currentWaitingForAnimationPosition ?? currentPosition, // use the saved position if it exists, otherwise use the current position
      newPosition,
      chessboardColumns,
      boardOrientation,
    );

    const multiplePiecesMoved = Object.keys(positionUpdates).length > 1;

    // A drop that onPieceDrop accepted counts only if this position shows it.
    // Otherwise the app undid or cancelled the move after accepting it (a
    // promotion dialog, a server check) and the flag is left over.
    const manualDrop =
      manuallyDroppedPieceAndSquare &&
      positionShowsDrop(newPosition, manuallyDroppedPieceAndSquare)
        ? manuallyDroppedPieceAndSquare
        : null;
    if (manuallyDroppedPieceAndSquare && !manualDrop) {
      setManuallyDroppedPieceAndSquare(null);
    }

    // manually dropped piece caused multiple pieces to move (e.g. castling)
    if (manualDrop && multiplePiecesMoved) {
      // create a new position with just the dropped piece moved, starting
      // from the end of an animation that may still be running
      const intermediatePosition = {
        ...(currentWaitingForAnimationPosition ?? currentPosition),
      };
      delete intermediatePosition[manualDrop.sourceSquare];
      intermediatePosition[manualDrop.targetSquare as string] = {
        pieceType: manualDrop.piece as string,
      };
      setCurrentPosition(intermediatePosition);

      // create position differences with only the other pieces' movements
      const otherPiecesUpdates = { ...positionUpdates };
      delete otherPiecesUpdates[manualDrop.sourceSquare];
      setPositionDifferences(otherPiecesUpdates);
      // a position that arrives before the animation ends starts from here
      setWaitingForAnimationPosition(newPosition);
      setManuallyDroppedPieceAndSquare(null);

      // animate the other pieces' movements
      const newTimeout = setTimeout(() => {
        setCurrentPosition(newPosition);
        setPositionDifferences({});
        setWaitingForAnimationPosition(null);
      }, animationDurationInMs);

      animationTimeoutRef.current = newTimeout;
      // a newer position must not be replaced by this one when the timeout fires
      return () => clearTimeout(newTimeout);
    }

    // new position was a result of a manual drop
    if (manualDrop) {
      // no animation needed, just set the position and reset the flag
      setCurrentPosition(newPosition);
      // an animation cancelled by this position must not leave its moves behind
      setPositionDifferences(noPositionDifferences);
      setManuallyDroppedPieceAndSquare(null);
      return;
    }

    // this extra position check will only run if the position HAS changed, but we have been unable to identify the pieces that have moved, reducing the impact of the performance overhead
    if (Object.keys(positionUpdates).length === 0) {
      const promotionUpdates = getPromotionUpdates(
        currentWaitingForAnimationPosition ?? currentPosition,
        newPosition,
        chessboardRows,
        chessboardColumns,
      );
      // Play the animation only if one promoting move was found and no updates were found
      // This does not animate in cases like:
      // - position changes where non promoting pieces moved
      // - multiple pawn promotions or promotion reversals
      // - removing one pawn from the board and promoting one nearby. would result in both pawns animating to the same promotion square
      if (Object.keys(promotionUpdates).length === 1) {
        setPositionDifferences(promotionUpdates);
        setWaitingForAnimationPosition(newPosition);

        const newTimeout = setTimeout(() => {
          setCurrentPosition(newPosition);
          setPositionDifferences({});
          setWaitingForAnimationPosition(null);
        }, animationDurationInMs);

        animationTimeoutRef.current = newTimeout;
        // a newer position must not be replaced by this one when the timeout fires
        return () => clearTimeout(newTimeout);
      }
    }

    // new position was a result of an external move

    setPositionDifferences(positionUpdates);
    setWaitingForAnimationPosition(newPosition);

    // start animation timeout
    const newTimeout = setTimeout(() => {
      setCurrentPosition(newPosition);
      setPositionDifferences({});
      setWaitingForAnimationPosition(null);
    }, animationDurationInMs);

    // update the ref to the new timeout
    animationTimeoutRef.current = newTimeout;

    // clear timeout on unmount
    return () => {
      if (animationTimeoutRef.current) {
        clearTimeout(animationTimeoutRef.current);
      }
    };
  }, [position]);

  // if the dimensions change, we need to recreate the pieces array
  useEffect(() => {
    setCurrentPosition(
      typeof position === 'string'
        ? fenStringToPositionObject(position, chessboardRows, chessboardColumns)
        : position,
    );
  }, [chessboardRows, chessboardColumns, boardOrientation]);

  // if the arrows change, call the onArrowsChange callback
  useEffect(() => {
    const onArrowsChange = optionsRef.current?.onArrowsChange;
    onArrowsChange?.({ arrows: internalArrows });
  }, [internalArrows]);

  // only redraw the board when the dimensions or board orientation change
  const board = useMemo(
    () => generateBoard(chessboardRows, chessboardColumns, boardOrientation),
    [chessboardRows, chessboardColumns, boardOrientation],
  );

  const drawArrow = useCallback(
    (
      newArrowEndSquare: string,
      modifiers?: {
        shiftKey: boolean;
        ctrlKey: boolean;
        altKey?: boolean;
        metaKey?: boolean;
      },
    ) => {
      if (!allowDrawingArrows) {
        return;
      }

      const { arrows, arrowOptions, internalArrows, newArrowStartSquare } =
        liveRef.current;
      const arrowExistsIndex = internalArrows.findIndex(
        (arrow) =>
          arrow.startSquare === newArrowStartSquare &&
          arrow.endSquare === newArrowEndSquare,
      );
      const arrowExistsExternally = arrows.some(
        (arrow) =>
          arrow.startSquare === newArrowStartSquare &&
          arrow.endSquare === newArrowEndSquare,
      );

      // if the arrow already exists externally, don't add it to the internal arrows
      if (arrowExistsExternally) {
        setNewArrowStartSquare(null);
        setNewArrowOverSquare(null);
        return;
      }

      // new arrow with different start and end square, add to internal arrows or remove if it already exists
      if (newArrowStartSquare && newArrowStartSquare !== newArrowEndSquare) {
        let arrowColor = arrowOptions.color;
        if (arrowOptions.colors) {
          if (modifiers?.altKey && arrowOptions.colors.alt)
            arrowColor = arrowOptions.colors.alt;
          else if (modifiers?.shiftKey && arrowOptions.colors.shift)
            arrowColor = arrowOptions.colors.shift;
          else if (modifiers?.ctrlKey && arrowOptions.colors.ctrl)
            arrowColor = arrowOptions.colors.ctrl;
          else if (modifiers?.metaKey && arrowOptions.colors.meta)
            arrowColor = arrowOptions.colors.meta;
          else arrowColor = arrowOptions.colors.default || arrowOptions.color;
        } else {
          // TODO: remove support for legacy arrow color props in future breaking version
          arrowColor = modifiers?.shiftKey
            ? arrowOptions.secondaryColor
            : modifiers?.ctrlKey
              ? arrowOptions.tertiaryColor
              : arrowOptions.color;
        }

        setInternalArrows((prevArrows) =>
          arrowExistsIndex === -1
            ? [
                ...prevArrows,
                {
                  startSquare: newArrowStartSquare,
                  endSquare: newArrowEndSquare,
                  color: arrowColor,
                },
              ]
            : prevArrows.filter((_, index) => index !== arrowExistsIndex),
        );
        setNewArrowStartSquare(null);
        setNewArrowOverSquare(null);
      }
    },
    [allowDrawingArrows],
  );

  const clearArrows = useCallback(() => {
    if (clearArrowsOnClick) {
      // a new empty array would report an arrows change when there were no arrows
      setInternalArrows((prevArrows) =>
        prevArrows.length > 0 ? [] : prevArrows,
      );
      setNewArrowStartSquare(null);
      setNewArrowOverSquare(null);
    }
  }, [clearArrowsOnClick]);

  const setNewArrowOverSquareWithModifiers = useCallback(
    (
      square: string | null,
      modifiers?: {
        shiftKey: boolean;
        ctrlKey: boolean;
        altKey?: boolean;
        metaKey?: boolean;
      },
    ) => {
      const { arrowOptions } = liveRef.current;
      // TODO: remove support for legacy arrow color props in future breaking version
      let color = arrowOptions.color;
      if (arrowOptions.colors) {
        if (modifiers?.altKey && arrowOptions.colors.alt)
          color = arrowOptions.colors.alt;
        else if (modifiers?.shiftKey && arrowOptions.colors.shift)
          color = arrowOptions.colors.shift;
        else if (modifiers?.ctrlKey && arrowOptions.colors.ctrl)
          color = arrowOptions.colors.ctrl;
        else if (modifiers?.metaKey && arrowOptions.colors.meta)
          color = arrowOptions.colors.meta;
        else color = arrowOptions.colors.default || arrowOptions.color;
      } else {
        // TODO: remove support for legacy arrow color props in future breaking version
        color = modifiers?.shiftKey
          ? arrowOptions.secondaryColor
          : modifiers?.ctrlKey
            ? arrowOptions.tertiaryColor
            : arrowOptions.color;
      }
      if (square) {
        // mouseover also bubbles up from the square's piece and notation
        setNewArrowOverSquare((previous) =>
          previous?.square === square && previous.color === color
            ? previous
            : { square, color },
        );
      } else {
        setNewArrowOverSquare(null);
      }
    },
    [],
  );

  const handleDragCancel = useCallback(() => {
    setDraggingPiece(null);
    const onPieceDragCancel = optionsRef.current?.onPieceDragCancel;
    onPieceDragCancel?.();
  }, []);

  const handleDragEnd = useCallback(function handleDragEnd(
    event: DragEndEvent,
  ) {
    const { draggingPiece } = liveRef.current;
    if (!draggingPiece) {
      return;
    }

    const dropSquare = event.over?.id.toString();
    const onPieceDrop = optionsRef.current?.onPieceDrop;

    // dropped outside of droppable area (e.g. off board)
    if (!dropSquare) {
      const isDropValid = onPieceDrop?.({
        piece: draggingPiece,
        sourceSquare: draggingPiece.position,
        targetSquare: null,
      });

      // set as manually dropped piece so that no animation is shown
      if (isDropValid) {
        setManuallyDroppedPieceAndSquare({
          piece: draggingPiece.pieceType,
          sourceSquare: draggingPiece.position,
          targetSquare: '',
        });
      }
      setDraggingPiece(null);
      return;
    }

    if (event.over) {
      const isDropValid = onPieceDrop?.({
        piece: draggingPiece,
        sourceSquare: draggingPiece.position,
        targetSquare: dropSquare,
      });

      // if the drop is valid, set the manually dropped piece and square
      if (isDropValid) {
        setManuallyDroppedPieceAndSquare({
          piece: draggingPiece.pieceType,
          sourceSquare: draggingPiece.position,
          targetSquare: dropSquare,
        });
      }
      setDraggingPiece(null);
    }
  }, []);

  const handleDragStart = useCallback(
    // active.id is the id of the piece being dragged
    function handleDragStart({ active }: DragStartEvent) {
      dragStarts.current++;
      const { currentPosition } = liveRef.current;
      // the id is either the position of the piece on the board if it's on the board (e.g. "a1", "b2", etc.), or the type of the piece if it's a spare piece (e.g. "wP", "bN", etc.)
      const isSparePiece = active.data.current?.isSparePiece;

      const onPieceDrag = optionsRef.current?.onPieceDrag;
      onPieceDrag?.({
        isSparePiece,
        piece: isSparePiece
          ? {
              pieceType: active.id as string,
            }
          : currentPosition[active.id],
        square: isSparePiece ? null : (active.id as string),
      });

      setDraggingPiece({
        isSparePiece,
        position: active.id as string,
        pieceType: isSparePiece
          ? (active.id as string)
          : currentPosition[active.id].pieceType,
      });
      return;
    },
    [],
  );

  const pointerSensorOptions = useMemo(
    () => ({
      activationConstraint:
        dragActivationDistance > 0
          ? { distance: dragActivationDistance }
          : undefined,
    }),
    [dragActivationDistance],
  );
  const sensors = useSensors(
    useSensor(RightClickCancelSensor, pointerSensorOptions),
    useSensor(KeyboardSensor),
    useSensor(TouchSensor, pointerSensorOptions),
    useSensor(MouseSensor),
  );

  const settingsContext = useMemo(
    () => ({
      settings: {
        // chessboard options
        id,

        pieces,

        boardOrientation,
        chessboardRows,
        chessboardColumns,

        boardStyle,
        squareStyle,
        darkSquareStyle,
        lightSquareStyle,
        dropSquareStyle,
        draggingPieceStyle,
        draggingPieceGhostStyle,

        darkSquareNotationStyle,
        lightSquareNotationStyle,
        alphaNotationStyle,
        numericNotationStyle,
        showNotation,

        animationDurationInMs,
        showAnimations,

        allowDragOffBoard,

        allowDrawingArrows,

        onMouseOutSquare,
        onMouseOverSquare,
        onPieceClick,
        onSquareClick,
        onSquareMouseDown,
        onSquareMouseUp,
        onSquareRightClick,
        squareRenderer,

        // internal state
        board,
        isWrapped: true,
        setNewArrowStartSquare,
        setNewArrowOverSquare: setNewArrowOverSquareWithModifiers,
        drawArrow,
        clearArrows,
      },
      liveRef,
      dragStarts,
    }),
    [
      id,
      pieces,
      boardOrientation,
      chessboardRows,
      chessboardColumns,
      boardStyle,
      squareStyle,
      darkSquareStyle,
      lightSquareStyle,
      dropSquareStyle,
      draggingPieceStyle,
      draggingPieceGhostStyle,
      darkSquareNotationStyle,
      lightSquareNotationStyle,
      alphaNotationStyle,
      numericNotationStyle,
      showNotation,
      animationDurationInMs,
      showAnimations,
      allowDragOffBoard,
      allowDrawingArrows,
      onMouseOutSquare,
      onMouseOverSquare,
      onPieceClick,
      onSquareClick,
      onSquareMouseDown,
      onSquareMouseUp,
      onSquareRightClick,
      squareRenderer,
      board,
      setNewArrowOverSquareWithModifiers,
      drawArrow,
      clearArrows,
    ],
  );
  const [canDragPieceStore] = useState(() =>
    createCanDragPieceStore(canDragPieceOption),
  );
  // No dependencies: pieces re-check a stable predicate after every render,
  // as they did when every piece re-rendered with the board.
  useLayoutEffect(() => {
    canDragPieceStore.update(canDragPieceOption);
  });
  const dragContext = useMemo(
    () => ({ allowDragging, canDragPieceStore }),
    [allowDragging, canDragPieceStore],
  );
  return (
    <ChessboardSettingsContext.Provider value={settingsContext}>
      <ChessboardPositionContext.Provider value={positionState}>
        <ChessboardDraggingContext.Provider value={draggingState}>
          <ChessboardArrowContext.Provider value={arrowState}>
            <ChessboardSquareStylesContext.Provider value={squareStyles}>
              <ChessboardCanDragPieceContext.Provider
                value={canDragPieceOption}
              >
                <ChessboardDragContext.Provider value={dragContext}>
                  <DndContext
                    autoScroll={allowAutoScroll}
                    collisionDetection={collisionDetection}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                    onDragCancel={handleDragCancel}
                    sensors={sensors}
                    id={dndId}
                  >
                    {children}
                  </DndContext>
                </ChessboardDragContext.Provider>
              </ChessboardCanDragPieceContext.Provider>
            </ChessboardSquareStylesContext.Provider>
          </ChessboardArrowContext.Provider>
        </ChessboardDraggingContext.Provider>
      </ChessboardPositionContext.Provider>
    </ChessboardSettingsContext.Provider>
  );
}
