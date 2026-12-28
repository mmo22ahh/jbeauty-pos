import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, RotateCcw, Trophy, X } from 'lucide-react';
import { Lang } from '../types';

interface SnakeGameModalProps {
  lang: Lang;
  onClose: () => void;
}

type Point = { x: number; y: number };
type Dir = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
type SpeedKey = 'slow' | 'normal' | 'fast';

const GRID_SIZE = 16;
const BEST_KEY = 'jbeauty_snake_best';

const SPEEDS: Record<SpeedKey, { ms: number; ar: string; en: string }> = {
  slow: { ms: 175, ar: 'هادي', en: 'Chill' },
  normal: { ms: 130, ar: 'عادي', en: 'Normal' },
  fast: { ms: 90, ar: 'سريع', en: 'Fast' },
};

const INITIAL_SNAKE: Point[] = [
  { x: 7, y: 8 },
  { x: 6, y: 8 },
  { x: 5, y: 8 },
];

const OPPOSITE: Record<Dir, Dir> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
};

function spawnFood(occupied: Point[]): Point {
  const taken = new Set(occupied.map((p) => `${p.x},${p.y}`));
  const free: Point[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (!taken.has(`${x},${y}`)) free.push({ x, y });
    }
  }
  if (free.length === 0) return { x: 0, y: 0 };
  return free[Math.floor(Math.random() * free.length)];
}

export function SnakeGameModal({ lang, onClose }: SnakeGameModalProps) {
  const isRtl = lang === 'ar';

  const [snake, setSnake] = useState<Point[]>(INITIAL_SNAKE);
  const [food, setFood] = useState<Point>(() => spawnFood(INITIAL_SNAKE));
  const [dir, setDir] = useState<Dir>('RIGHT');
  const [speed, setSpeed] = useState<SpeedKey>('normal');
  const [paused, setPaused] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(BEST_KEY) || 0) || 0;
    } catch {
      return 0;
    }
  });

  const dirRef = useRef<Dir>('RIGHT');
  const dirQueueRef = useRef<Dir[]>([]);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const enqueueDir = useCallback((next: Dir) => {
    const queue = dirQueueRef.current;
    const lastPlanned = queue.length > 0 ? queue[queue.length - 1] : dirRef.current;
    if (next === lastPlanned || OPPOSITE[lastPlanned] === next) return;
    if (queue.length < 2) {
      queue.push(next);
    }
  }, []);

  const resetGame = useCallback(() => {
    setSnake(INITIAL_SNAKE);
    setFood(spawnFood(INITIAL_SNAKE));
    dirRef.current = 'RIGHT';
    dirQueueRef.current = [];
    setDir('RIGHT');
    setScore(0);
    setGameOver(false);
    setPaused(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k)) {
        e.preventDefault();
      }
      if (k === 'Escape') {
        onClose();
        return;
      }
      if (k === ' ' || k === 'Enter') {
        if (gameOver) resetGame();
        else setPaused((p) => !p);
        return;
      }
      if (k === 'ArrowUp' || k === 'w' || k === 'W') enqueueDir('UP');
      else if (k === 'ArrowDown' || k === 's' || k === 'S') enqueueDir('DOWN');
      else if (k === 'ArrowLeft' || k === 'a' || k === 'A') enqueueDir('LEFT');
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') enqueueDir('RIGHT');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enqueueDir, gameOver, onClose, resetGame]);

  useEffect(() => {
    if (paused || gameOver) return;
    const timer = setInterval(() => {
      setSnake((prev) => {
        const nextDir = dirQueueRef.current.shift() ?? dirRef.current;
        dirRef.current = nextDir;
        setDir(nextDir);

        const head = prev[0];
        const nextHead: Point = {
          x: head.x + (nextDir === 'RIGHT' ? 1 : nextDir === 'LEFT' ? -1 : 0),
          y: head.y + (nextDir === 'DOWN' ? 1 : nextDir === 'UP' ? -1 : 0),
        };

        // Wall collision
        if (
          nextHead.x < 0 ||
          nextHead.x >= GRID_SIZE ||
          nextHead.y < 0 ||
          nextHead.y >= GRID_SIZE
        ) {
          setGameOver(true);
          return prev;
        }

        const ate = nextHead.x === food.x && nextHead.y === food.y;
        const bodyToCheck = ate ? prev : prev.slice(0, -1);
        if (bodyToCheck.some((seg) => seg.x === nextHead.x && seg.y === nextHead.y)) {
          setGameOver(true);
          return prev;
        }

        const nextSnake = ate ? [nextHead, ...prev] : [nextHead, ...prev.slice(0, -1)];
        if (ate) {
          setFood(spawnFood(nextSnake));
          setScore((s) => {
            const updated = s + 10;
            setBest((b) => {
              const nextBest = Math.max(b, updated);
              try {
                localStorage.setItem(BEST_KEY, String(nextBest));
              } catch {
                // ignore storage errors
              }
              return nextBest;
            });
            return updated;
          });
        }
        return nextSnake;
      });
    }, SPEEDS[speed].ms);

    return () => clearInterval(timer);
  }, [food, gameOver, paused, speed]);

  const segmentMap = new Map<string, number>();
  snake.forEach((p, idx) => segmentMap.set(`${p.x},${p.y}`, idx));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card page-enter"
        style={{
          maxWidth: 420,
          padding: '18px 18px 20px',
          borderRadius: 22,
          background: 'linear-gradient(180deg, #fffafc 0%, #fdf3f7 100%)',
          border: '1.5px solid #eccfd9',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <img
              src="/jbeauty-logo.png"
              alt="JBEAUTY"
              style={{ height: 24, width: 'auto', objectFit: 'contain' }}
            />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--accent)' }}>
                {isRtl ? 'استراحة — لعبة الثعبان' : 'Break Time — Snake'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="qty-btn"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            style={{ background: '#fff', border: '1px solid var(--border)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Score & Speed Row */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            <div
              style={{
                background: '#fff',
                border: '1px solid var(--border)',
                borderRadius: 11,
                padding: '6px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                {isRtl ? 'النقاط' : 'Score'}
              </span>
              <strong className="tabular" style={{ color: 'var(--burgundy)', fontSize: '1.02rem' }}>
                {score}
              </strong>
            </div>
            <div
              style={{
                background: '#fff',
                border: '1px solid var(--border)',
                borderRadius: 11,
                padding: '6px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Trophy size={13} color="#b87c4c" />
              <strong className="tabular" style={{ color: '#92400e', fontSize: '0.98rem' }}>
                {best}
              </strong>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 4, background: '#f5e8ed', padding: 3, borderRadius: 10 }}>
            {(['slow', 'normal', 'fast'] as SpeedKey[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setSpeed(k)}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  padding: '4px 9px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  background: speed === k ? '#7d1234' : 'transparent',
                  color: speed === k ? '#fff' : 'var(--text-muted)',
                }}
              >
                {isRtl ? SPEEDS[k].ar : SPEEDS[k].en}
              </button>
            ))}
          </div>
        </div>

        {/* Game Board (Always LTR so coordinates & arrows stay consistent) */}
        <div
          dir="ltr"
          onTouchStart={(e) => {
            const t = e.touches[0];
            touchStartRef.current = { x: t.clientX, y: t.clientY };
          }}
          onTouchEnd={(e) => {
            if (!touchStartRef.current) return;
            const t = e.changedTouches[0];
            const dx = t.clientX - touchStartRef.current.x;
            const dy = t.clientY - touchStartRef.current.y;
            touchStartRef.current = null;
            if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
            if (Math.abs(dx) > Math.abs(dy)) {
              enqueueDir(dx > 0 ? 'RIGHT' : 'LEFT');
            } else {
              enqueueDir(dy > 0 ? 'DOWN' : 'UP');
            }
          }}
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: '1 / 1',
            maxWidth: 360,
            margin: '0 auto',
            background: '#fdf5f8',
            borderRadius: 16,
            border: '2px solid #e6c8d4',
            boxShadow: 'inset 0 2px 10px rgba(74, 24, 43, 0.05)',
            display: 'grid',
            gridTemplateColumns: `repeat(${GRID_SIZE}, 1fr)`,
            gridTemplateRows: `repeat(${GRID_SIZE}, 1fr)`,
            padding: 4,
            gap: 1.5,
            touchAction: 'none',
            userSelect: 'none',
          }}
        >
          {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, idx) => {
            const x = idx % GRID_SIZE;
            const y = Math.floor(idx / GRID_SIZE);
            const segIndex = segmentMap.get(`${x},${y}`);
            const isHead = segIndex === 0;
            const isBody = segIndex !== undefined && segIndex > 0;
            const isFood = food.x === x && food.y === y;

            let bg = 'rgba(255, 255, 255, 0.55)';
            let radius = '4px';
            if (isHead) {
              bg = '#7d1234';
              radius = '6px';
            } else if (isBody) {
              const t = Math.min(1, segIndex / Math.max(8, snake.length));
              bg = t < 0.45 ? '#9e2148' : '#c96c8b';
              radius = '5px';
            } else if (isFood) {
              bg = 'radial-gradient(circle at 35% 35%, #f4c9d6 0%, #b87c4c 60%, #7d1234 100%)';
              radius = '999px';
            }

            return (
              <div
                key={idx}
                style={{
                  background: bg,
                  borderRadius: radius,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: isFood ? 'scale(0.88)' : undefined,
                  boxShadow: isHead ? '0 1px 4px rgba(125,18,52,0.35)' : undefined,
                }}
              >
                {isHead && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: dir === 'LEFT' || dir === 'RIGHT' ? 'column' : 'row',
                      gap: 3,
                    }}
                  >
                    <span style={{ width: 3, height: 3, borderRadius: '50%', background: '#fff' }} />
                    <span style={{ width: 3, height: 3, borderRadius: '50%', background: '#fff' }} />
                  </div>
                )}
              </div>
            );
          })}

          {(gameOver || paused) && (
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(253, 245, 248, 0.88)',
                backdropFilter: 'blur(4px)',
                borderRadius: 14,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                padding: 18,
                textAlign: 'center',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '1.15rem', color: 'var(--burgundy)' }}>
                {gameOver
                  ? isRtl
                    ? 'انتهت الجولة!'
                    : 'Game Over'
                  : isRtl
                    ? 'اللعبة متوقفة مؤقتاً'
                    : 'Paused'}
              </div>
              <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                {isRtl ? `نقاطك: ${score} • أفضل نتيجة: ${best}` : `Score: ${score} • Best: ${best}`}
              </div>
              <button
                type="button"
                className="btn btn-checkout-luxury"
                onClick={gameOver ? resetGame : () => setPaused(false)}
                style={{ minHeight: 42, padding: '8px 22px', borderRadius: 12 }}
              >
                {gameOver ? <RotateCcw size={16} /> : <Play size={16} />}
                <span>
                  {gameOver ? (isRtl ? 'العب تاني' : 'Play Again') : isRtl ? 'كمّل لعب' : 'Resume'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Ergonomic Controls + Action Bar */}
        <div
          style={{
            marginTop: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          {/* Compact D-Pad for Tablet / Mobile */}
          <div dir="ltr" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 40px)', gap: 5 }}>
            <div />
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 38, padding: 0, borderRadius: 10 }}
              onClick={() => enqueueDir('UP')}
              aria-label="Up"
            >
              <ArrowUp size={17} />
            </button>
            <div />
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 38, padding: 0, borderRadius: 10 }}
              onClick={() => enqueueDir('LEFT')}
              aria-label="Left"
            >
              <ArrowLeft size={17} />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 38, padding: 0, borderRadius: 10 }}
              onClick={() => enqueueDir('DOWN')}
              aria-label="Down"
            >
              <ArrowDown size={17} />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 38, padding: 0, borderRadius: 10 }}
              onClick={() => enqueueDir('RIGHT')}
              aria-label="Right"
            >
              <ArrowRight size={17} />
            </button>
          </div>

          <div style={{ display: 'grid', gap: 6, flex: 1 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                onClick={() => setPaused((p) => !p)}
                disabled={gameOver}
              >
                {paused ? <Play size={14} /> : <Pause size={14} />}
                <span>{paused ? (isRtl ? 'استكمال' : 'Resume') : isRtl ? 'إيقاف' : 'Pause'}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                onClick={resetGame}
              >
                <RotateCcw size={14} />
                <span>{isRtl ? 'إعادة' : 'Restart'}</span>
              </button>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textAlign: 'center', fontWeight: 600 }}>
              {isRtl ? 'اسحب بإصبعك أو استخدم الأسهم' : 'Swipe, D-pad, or Arrow keys'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
