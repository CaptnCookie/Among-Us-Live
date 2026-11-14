import { useEffect, useRef, useState } from 'react';

type T = (key: string) => string;

type Asteroid = { x: number; y: number; r: number; vy: number };
type Bullet = { x: number; y: number; vy: number };

const KILLS_NEEDED = 8;

export default function SpaceShooter({ t, onWin, onClose }: { t: T; onWin: () => void; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [kills, setKills] = useState(0);
  const [lives, setLives] = useState(3);
  const [won, setWon] = useState(false);
  const onWinRef = useRef(onWin);
  const onCloseRef = useRef(onClose);
  onWinRef.current = onWin;
  onCloseRef.current = onClose;
  const state = useRef({
    shipX: 150,
    asteroids: [] as Asteroid[],
    bullets: [] as Bullet[],
    lives: 3,
    kills: 0,
    lastShot: 0,
    running: true,
  });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    let raf = 0;
    const keys = new Set<string>();

    const s = state.current;
    s.running = true;

    const move = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      s.shipX = ((e.clientX - rect.left) / rect.width) * W;
    };
    const keyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'a', 'd', 'A', 'D'].includes(e.key)) {
        keys.add(e.key);
        e.preventDefault();
      }
    };
    const keyUp = (e: KeyboardEvent) => keys.delete(e.key);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerdown', move);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    let last = performance.now();
    const loop = (now: number) => {
      if (!s.running) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (keys.has('ArrowLeft') || keys.has('a') || keys.has('A')) s.shipX = Math.max(16, s.shipX - 320 * dt);
      if (keys.has('ArrowRight') || keys.has('d') || keys.has('D')) s.shipX = Math.min(W - 16, s.shipX + 320 * dt);

      if (now - s.lastShot > 280) {
        s.bullets.push({ x: s.shipX, y: H - 40, vy: -420 });
        s.lastShot = now;
      }
      if (Math.random() < dt * 1.4) {
        const r = 12 + Math.random() * 14;
        s.asteroids.push({ x: r + Math.random() * (W - 2 * r), y: -r, r, vy: 90 + Math.random() * 120 });
      }

      for (const b of s.bullets) b.y += b.vy * dt;
      for (const a of s.asteroids) a.y += a.vy * dt;
      s.bullets = s.bullets.filter((b) => b.y > -10);
      s.asteroids = s.asteroids.filter((a) => a.y < H + 30);

      for (const a of [...s.asteroids]) {
        for (const b of [...s.bullets]) {
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          if (dx * dx + dy * dy < (a.r + 4) * (a.r + 4)) {
            s.asteroids = s.asteroids.filter((x) => x !== a);
            s.bullets = s.bullets.filter((x) => x !== b);
            s.kills++;
            setKills(s.kills);
            if (s.kills >= KILLS_NEEDED) {
              s.running = false;
              setWon(true);
              onWinRef.current();
              return;
            }
          }
        }
      }

      for (const a of [...s.asteroids]) {
        const dy = a.y - (H - 30);
        if (dy < a.r && Math.abs(a.x - s.shipX) < a.r + 16 && dy > -a.r) {
          s.asteroids = s.asteroids.filter((x) => x !== a);
          s.lives--;
          setLives(s.lives);
          if (s.lives <= 0) {
            s.lives = 3;
            setLives(3);
            s.asteroids = [];
            s.bullets = [];
          }
        }
      }

      ctx.fillStyle = '#0b0d17';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#4dd0e1';
      ctx.beginPath();
      ctx.moveTo(s.shipX, H - 44);
      ctx.lineTo(s.shipX - 16, H - 14);
      ctx.lineTo(s.shipX + 16, H - 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff5c5c';
      for (const a of s.asteroids) {
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffe066';
      for (const b of s.bullets) ctx.fillRect(b.x - 2, b.y - 8, 4, 10);

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      s.running = false;
      cancelAnimationFrame(raf);
      keys.clear();
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerdown', move);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
    };
  }, []);

  return (
    <div className="shooter">
      <p className="center">
        {t('shooterKills')}: {kills} / {KILLS_NEEDED} &nbsp;·&nbsp; {'❤'.repeat(Math.max(0, lives))}
      </p>
      <canvas ref={canvasRef} width={320} height={380} className="shooter-canvas" />
      {won ? (
        <p className="center win-text">{t('shooterWin')}</p>
      ) : (
        <button className="btn ghostbtn" style={{ width: 'auto', margin: '8px auto 0' }} onClick={() => onCloseRef.current()}>
          ✕
        </button>
      )}
    </div>
  );
}
