import type { Meta, StoryObj } from '@storybook/react';
import { Chess, SQUARES } from 'chess.js';
import {
  Profiler,
  useRef,
  useState,
  type ProfilerOnRenderCallback,
} from 'react';
import { flushSync } from 'react-dom';

import {
  Chessboard,
  defaultPieces,
  type ChessboardOptions,
  type PieceRenderObject,
  type SquareRenderer,
} from '../../../src/index.js';

const scenarios = {
  S1: 'Replay 60 plies',
  S2: '100 parent renders with stable options',
  S3: '100 parent renders with inline options and callbacks',
  S4: '50 square highlight changes',
  S5: '10 drags across six squares',
  S6: 'Replay 60 plies, only the side to move can drag',
  S7: '100 parent renders with inline style objects',
};

type Scenario = keyof typeof scenarios;
type Measurement = {
  commits: number;
  actualDuration: number;
  squares: number;
  pieces: number;
};
type Point = { x: number; y: number };

// One commit can render two squares or all of them, so squares and pieces
// are counted on their own: a pass-through square renderer runs on every
// square render and a wrapped piece set on every piece image render. A piece
// keeps its image while only its cursor changes, so this counts images, not
// Piece renders.
const sample: { current: Measurement | null } = { current: null };

// The renderer replaces the square content that shows squareStyles, so it
// draws S4's highlight itself.
const highlight: React.CSSProperties = {
  boxShadow: 'inset 0 0 0 4px #646cff',
};
let highlightedSquare: string | null = null;

const countingSquareRenderer: SquareRenderer = ({ square, children }) => {
  if (sample.current) sample.current.squares++;
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        ...(square === highlightedSquare ? highlight : undefined),
      }}
    >
      {children}
    </div>
  );
};

const countingPieces: PieceRenderObject = Object.fromEntries(
  Object.entries(defaultPieces).map(([pieceType, renderPiece]) => [
    pieceType,
    (props) => {
      if (sample.current) sample.current.pieces++;
      return renderPiece(props);
    },
  ]),
);

// S6: a stable predicate that reads game state, as apps with a chess.js
// instance do. Pieces must follow the turn although the function stays the same.
let sideToMove = 'w';
const canDragSideToMove: ChessboardOptions['canDragPiece'] = ({ piece }) =>
  piece.pieceType[0] === sideToMove;

function checkDraggablePieces(board: HTMLElement, ply: number) {
  for (const piece of board.querySelectorAll<HTMLElement>('[data-piece]')) {
    const expected =
      piece.dataset.piece?.[0] === sideToMove ? 'grab' : 'pointer';
    if (piece.style.cursor !== expected) {
      throw new Error(
        `After ply ${ply}, ${piece.dataset.piece} shows the ${piece.style.cursor} cursor instead of ${expected}.`,
      );
    }
  }
}

// Kasparov–Topalov, Wijk aan Zee 1999, the first 30 moves.
const replayPgn = `
1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5
7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7
12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6
17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4
22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ Kb6 26. Qxd4+ Kxa5
27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4 *
`.trim();
const dragPath = ['e2', 'e3', 'd3', 'c3', 'c4', 'd4', 'e4'];
const dropPosition =
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

const baseOptions: ChessboardOptions = {
  id: 'render-counts',
  showAnimations: false,
  allowDrawingArrows: false,
  clearArrowsOnClick: false,
  canDragPiece: () => true,
  onPieceClick: () => {},
  pieces: countingPieces,
  squareRenderer: countingSquareRenderer,
};
const turnOptions: ChessboardOptions = {
  ...baseOptions,
  canDragPiece: canDragSideToMove,
};

function afterPaint() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        channel.port2.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });
  });
}

function dispatchDragEvent(
  target: EventTarget,
  phase: 'down' | 'move' | 'up',
  { x, y }: Point,
) {
  const options = {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: phase === 'up' ? 0 : 1,
  };
  // Match the browser's event sequence for either dnd-kit mouse activator.
  target.dispatchEvent(
    new PointerEvent(`pointer${phase}`, {
      ...options,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
    }),
  );
  target.dispatchEvent(new MouseEvent(`mouse${phase}`, options));
}

async function dragAcrossBoard(
  board: HTMLElement,
  step: (change: () => void) => Promise<void>,
) {
  const [source, ...targets] = dragPath.map((square) => {
    const cell = board.querySelector(`[data-square="${square}"]`);
    if (!cell) throw new Error(`Square ${square} was not found.`);
    return cell;
  });
  const piece = source.querySelector('[data-piece]');
  if (!piece) throw new Error('The pawn on e2 was not found.');

  function center(element: Element): Point {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  }

  const start = center(source);
  const points = targets.map(center);
  const document = board.ownerDocument;
  await step(() => {
    dispatchDragEvent(piece, 'down', start);
    // The first move past the activation distance starts the drag.
    dispatchDragEvent(document, 'move', { x: start.x + 2, y: start.y });
  });
  for (const point of points) {
    await step(() => dispatchDragEvent(document, 'move', point));
  }
  await step(() =>
    dispatchDragEvent(document, 'up', points[points.length - 1]),
  );
}

function RenderCountsBenchmark() {
  const board = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState<Scenario | null>(null);
  const [runNumber, setRunNumber] = useState(0);
  const [counter, setCounter] = useState(0);
  const [options, setOptions] = useState(baseOptions);
  const [results, setResults] = useState<
    Partial<Record<Scenario, Measurement>>
  >({});
  const [error, setError] = useState<string | null>(null);

  const onRender: ProfilerOnRenderCallback = (_, __, actualDuration) => {
    if (sample.current) {
      sample.current.commits++;
      sample.current.actualDuration += actualDuration;
    }
  };

  async function step(change: () => void) {
    if (!board.current) throw new Error('The story was closed.');
    change();
    await afterPaint();
  }

  async function run(scenario: Scenario) {
    const root = board.current;
    if (running || !root) return;

    const result: Measurement = {
      commits: 0,
      actualDuration: 0,
      squares: 0,
      pieces: 0,
    };
    let didDrop = false;
    const dragOptions: ChessboardOptions = {
      ...baseOptions,
      onPieceDrop: ({ sourceSquare, targetSquare }) => {
        didDrop = sourceSquare === 'e2' && targetSquare === 'e4';
        if (didDrop) setOptions({ ...dragOptions, position: dropPosition });
        return didDrop;
      },
    };

    try {
      await step(() =>
        flushSync(() => {
          setRunning(scenario);
          setError(null);
          setCounter(0);
          setRunNumber((previous) => previous + 1);
          sideToMove = 'w';
          setOptions(
            scenario === 'S5'
              ? dragOptions
              : scenario === 'S6'
                ? turnOptions
                : baseOptions,
          );
        }),
      );
      root.scrollIntoView({ block: 'nearest' });
      sample.current = result;

      if (scenario === 'S1' || scenario === 'S6') {
        const chess = new Chess();
        chess.loadPgn(replayPgn, { strict: true });
        const replayOptions = scenario === 'S6' ? turnOptions : baseOptions;
        const moves = chess.history({ verbose: true });
        for (const [index, { after: position }] of moves.entries()) {
          sideToMove = position.split(' ')[1];
          await step(() =>
            flushSync(() => setOptions({ ...replayOptions, position })),
          );
          if (scenario === 'S6') checkDraggablePieces(root, index + 1);
        }
      } else if (scenario === 'S2' || scenario === 'S3' || scenario === 'S7') {
        for (let update = 1; update <= 100; update++) {
          await step(() => flushSync(() => setCounter(update)));
        }
      } else if (scenario === 'S4') {
        for (const square of SQUARES.slice(0, 50)) {
          highlightedSquare = square;
          await step(() =>
            flushSync(() =>
              setOptions({
                ...baseOptions,
                squareStyles: { [square]: highlight },
              }),
            ),
          );
        }
      } else {
        for (let repeat = 0; repeat < 10; repeat++) {
          didDrop = false;
          await dragAcrossBoard(root, step);
          if (!didDrop) throw new Error('The pawn did not drop on e4.');

          // Exclude the position reset between drags from the profile.
          sample.current = null;
          await step(() => flushSync(() => setOptions(dragOptions)));
          sample.current = result;
        }
      }
      setResults((previous) => ({ ...previous, [scenario]: result }));
    } catch (failure) {
      if (board.current) {
        setError(`${scenario} failed. ${String(failure)}`);
      }
    } finally {
      sample.current = null;
      highlightedSquare = null;
      if (board.current) setRunning(null);
    }
  }

  const boardOptions =
    running === 'S3'
      ? { ...baseOptions, canDragPiece: () => true, onPieceClick: () => {} }
      : running === 'S7'
        ? {
            ...baseOptions,
            boardStyle: { borderRadius: 4 },
            lightSquareStyle: { backgroundColor: '#f0d9b5' },
            darkSquareStyle: { backgroundColor: '#b58863' },
            alphaNotationStyle: { fontSize: 11 },
            numericNotationStyle: { fontSize: 11 },
          }
        : options;

  return (
    <div style={{ maxWidth: 500, margin: '0 auto' }}>
      <table>
        <thead>
          <tr>
            <th scope="col">Scenario</th>
            <th scope="col">Commits</th>
            <th scope="col">Square renders</th>
            <th scope="col">Piece image renders</th>
            <th scope="col">Total actual duration (ms)</th>
          </tr>
        </thead>
        <tbody>
          {(Object.keys(scenarios) as Scenario[]).map((scenario) => (
            <tr key={scenario}>
              <th scope="row">
                <button
                  type="button"
                  onClick={() => void run(scenario)}
                  disabled={running !== null}
                >
                  {scenario} {scenarios[scenario]}
                </button>
              </th>
              <td>{results[scenario]?.commits ?? '—'}</td>
              <td>{results[scenario]?.squares ?? '—'}</td>
              <td>{results[scenario]?.pieces ?? '—'}</td>
              <td>{results[scenario]?.actualDuration.toFixed(2) ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p role="status">
        {running ? `Running ${running}…` : `Parent updates: ${counter}`}
      </p>
      {error && <p role="alert">{error}</p>}
      <div ref={board}>
        <Profiler key={runNumber} id="Chessboard" onRender={onRender}>
          <Chessboard options={boardOptions} />
        </Profiler>
      </div>
    </div>
  );
}

const meta = {
  title: 'stories/Performance/RenderCounts',
  component: RenderCountsBenchmark,
} satisfies Meta<typeof RenderCountsBenchmark>;

export default meta;

export const RenderCounts: StoryObj<typeof meta> = {};
