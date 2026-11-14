import { useCallback, useEffect, useRef, useState } from 'react';
import type { HostView, Lang } from '@aul/shared';
import { socket } from '../socket';
import Crewmate from '../components/Crewmate';
import { sound } from '../sound';

type T = (key: string) => string;

function fmt(seconds: number | null): string {
  if (!seconds || seconds <= 0) return '0:00';
  const s = Math.max(0, Math.floor(seconds / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function HostScreen({ t, lang }: { t: T; lang: Lang }) {
  const [view, setView] = useState<HostView | null>(null);
  const [codeInput, setCodeInput] = useState(() => new URLSearchParams(window.location.search).get('room')?.toUpperCase() ?? '');
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [hackMsg, setHackMsg] = useState<string | null>(null);
  const viewRef = useRef<HostView | null>(null);

  const attach = useCallback(() => {
    const code = codeInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) return setError(t('roomCode'));
    setError(null);
    socket.emit('host:attach', code, (res: { ok: boolean; error?: string; data?: HostView }) => {
      if (res.ok && res.data) setView(res.data);
      else setError(t('err_ROOM_NOT_FOUND') === 'err_ROOM_NOT_FOUND' ? 'Room not found' : t('err_ROOM_NOT_FOUND'));
    });
  }, [codeInput, t]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onUpdate = (v: HostView) => setView(v);
    const onHackWindow = () => sound.play('reveal');
    socket.on('host:update', onUpdate);
    socket.on('hack:window', onHackWindow);
    socket.on('room:close', () => setView(null));
    return () => {
      socket.off('host:update', onUpdate);
      socket.off('hack:window', onHackWindow);
    };
  }, []);

  const pressHack = () => {
    const code = window.prompt(t('hackPrompt')) ?? '';
    if (!code.trim()) return;
    socket.emit('hack:press', code.trim(), (res: { ok: boolean; error?: string }) => {
      if (res.ok) {
        setHackMsg(null);
      } else {
        const key = `err_${res.error ?? ''}`;
        setHackMsg(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  if (!view) {
    return (
      <div className="center">
        <h1>{t('hostTitle')}</h1>
        <div className="panel">
          <label className="muted">{t('roomCode')}</label>
          <input
            className="input"
            value={codeInput}
            maxLength={4}
            style={{ textTransform: 'uppercase', fontSize: '1.8rem', letterSpacing: '0.3em', textAlign: 'center' }}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === 'Enter' && attach()}
          />
          {error && <p className="muted">{error}</p>}
          <button className="btn primary" onClick={attach}>
            {t('hostAttach')}
          </button>
        </div>
      </div>
    );
  }

  const hacked = !!view.hackUntil && view.hackUntil > now;
  const hackWindowOpen = !!view.hackWindowUntil && view.hackWindowUntil > now;
  const alarm = !!view.alarmFixStation && view.phase === 'playing';
  const alive = view.players.filter((p) => !p.ghost);
  const ghosts = view.players.filter((p) => p.ghost);
  const progress = view.taskProgress.total > 0 ? view.taskProgress.done / view.taskProgress.total : 0;

  return (
    <div className={`host-screen ${alarm ? 'host-alarm' : ''} ${hacked ? 'host-hacked' : ''}`}>
      <div className="row">
        <h1 className="spacer">
          {t('hostTitle')} — {view.code}
        </h1>
        <span className="badge">{lang.toUpperCase()}</span>
      </div>

      {view.phase === 'lobby' && <h2 className="center">{t('hostWaiting')}</h2>}

      {view.phase === 'playing' && (
        <>
          <div className="panel">
            <span className="taskbar-label">{t('taskProgress')}</span>
            <div className="taskbar-track" style={{ height: 22 }}>
              <div className="taskbar-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <p className="center" style={{ fontSize: '1.4rem', margin: '8px 0 0' }}>
              {view.taskProgress.done} / {view.taskProgress.total}
            </p>
          </div>

          <div className="panel center">
            <span className="muted">{t('sessionTimer')}</span>
            <div style={{ fontSize: '3rem', fontWeight: 900 }}>{fmt(view.sessionEndsAt ? view.sessionEndsAt - now : null)}</div>
          </div>

          {hacked && (
            <div className="panel center hacked-banner">
              <h2>{t('hackedTitle')}</h2>
              <p>{t('hackedBlocks')}</p>
              <div style={{ fontSize: '2.4rem', fontWeight: 900 }}>{fmt(view.hackUntil! - now)}</div>
            </div>
          )}

          {alarm && (
            <div className="panel center alarm-banner">
              <h2>{t('alarm')}</h2>
              <p>
                {t('alarmFixHint')} <strong style={{ fontSize: '2rem' }}>{view.alarmFixStation}</strong>
              </p>
            </div>
          )}

          {hackWindowOpen && !hacked && (
            <div className="panel center hack-window">
              <h2>{t('hackWindowTitle')}</h2>
              <button className="btn primary" style={{ fontSize: '1.4rem' }} onClick={pressHack}>
                {t('hackButton')}
              </button>
              {hackMsg && <p className="muted">{hackMsg}</p>}
            </div>
          )}
        </>
      )}

      <h2>
        {t('players')} ({alive.length})
      </h2>
      <ul className="player-list panel">
        {alive.map((p) => (
          <li key={p.id}>
            <Crewmate color={p.color} size={34} walk />
            <span>{p.name}</span>
            <div className="spacer" />
            {p.isHost && <span className="badge host">host</span>}
            {!p.connected && <span className="badge">offline</span>}
          </li>
        ))}
        {ghosts.map((p) => (
          <li key={p.id} style={{ opacity: 0.45 }}>
            <Crewmate color={p.color} size={34} ghost />
            <span>{p.name}</span>
            <div className="spacer" />
            <span className="badge">👻</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
