import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RoomView } from '@aul/shared';
import type { Lang } from '@aul/shared';
import { stationLabel } from '@aul/shared';
import { socket } from './socket';
import { makeT } from './i18n';
import { sound } from './sound';
import { vibrate } from './haptics';
import Starfield from './components/Starfield';
import RoleReveal from './components/RoleReveal';
import Ejection from './components/Ejection';
import MeetingBanner from './components/MeetingBanner';
import { QRScanner } from './components/QRScanner';
import Home from './screens/Home';
import Lobby from './screens/Lobby';
import Game from './screens/Game';
import Meeting from './screens/Meeting';
import GameOver from './screens/GameOver';
import QrSheet from './screens/QrSheet';
import HostScreen from './screens/HostScreen';

export type Notify = (message: string) => void;

type SavedSession = { code: string; token: string };

function loadSession(): SavedSession | null {
  try {
    return JSON.parse(localStorage.getItem('aul-session') ?? 'null');
  } catch {
    return null;
  }
}

function saveSession(session: SavedSession | null): void {
  if (session) localStorage.setItem('aul-session', JSON.stringify(session));
  else localStorage.removeItem('aul-session');
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('aul-lang') as Lang) ?? 'en');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [showReveal, setShowReveal] = useState(false);
  const [ejection, setEjection] = useState<{ name: string; color: number; text: string } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const prevPhase = useRef<string>('lobby');
  const prevVoteResult = useRef<string | null>(null);
  const prevMeeting = useRef<boolean>(false);
  const hydrated = useRef(false);
  const roomRef = useRef<RoomView | null>(null);
  roomRef.current = room;

  const t = useMemo(() => makeT(lang), [lang]);

  useEffect(() => {
    localStorage.setItem('aul-lang', lang);
  }, [lang]);

  useEffect(() => {
    const qrRoom = new URLSearchParams(window.location.search).get('room')?.toUpperCase();
    const saved = loadSession();
    if (qrRoom) {
      if (saved && saved.code !== qrRoom) saveSession(null);
      else if (saved?.token) {
        socket.emit('room:resume', saved.token, (res: { ok: boolean }) => {
          if (!res.ok) saveSession(null);
        });
      }
      return;
    }
    if (saved?.token) {
      socket.emit('room:resume', saved.token, (res: { ok: boolean }) => {
        if (!res.ok) saveSession(null);
      });
    }
  }, []);

  useEffect(() => {
    const ping = () => socket.emit('player:ping');
    socket.on('connect', ping);
    const id = setInterval(ping, 10000);
    return () => {
      clearInterval(id);
      socket.off('connect', ping);
    };
  }, []);

  useEffect(() => {
    const onAlarm = () => {
      if (window.location.pathname === '/qr-sheet' || window.location.pathname === '/host') return;
      sound.startAlarm();
      vibrate([300, 120, 300]);
    };
    const onNoisemaker = (data: { playerId: string; name: string; stationId: string | null }) => {
      if (data.playerId === roomRef.current?.you.id) {
        sound.play('alarm');
        vibrate([500, 150, 500]);
      }
      const settings = roomRef.current?.settings;
      const station = data.stationId && settings ? stationLabel(settings, data.stationId) : data.stationId ?? '?';
      setFlash(t('noisemakerAlert').replace('{name}', data.name).replace('{station}', station));
    };
    const onUpdate = (view: RoomView) => {
      if (view.yourToken) {
        const current = loadSession();
        if (!current || current.token !== view.yourToken) {
          saveSession({ code: view.code, token: view.yourToken });
        }
      }
      if (!hydrated.current) {
        hydrated.current = true;
        prevPhase.current = view.phase;
        prevVoteResult.current = view.voteResult?.ejected ?? null;
        prevMeeting.current = view.phase === 'meeting';
        setRoom(view);
        return;
      }
      if (prevPhase.current === 'lobby' && view.phase === 'playing') {
        setShowReveal(true);
        sound.play('reveal');
        vibrate([80, 60, 80]);
      }
      if (view.phase === 'gameover' && prevPhase.current !== 'gameover') {
        const you = view.players.find((p) => p.id === view.you.id);
        const role = you?.role;
        const won =
          view.winner === 'jester'
            ? role === 'jester'
            : view.winner === 'executioner'
              ? role === 'executioner'
              : view.winner === 'crew'
                ? role === 'crew'
                : role === 'impostor';
        sound.play(won ? 'victory' : 'defeat');
        vibrate(won ? [150, 80, 150, 80, 300] : 250);
      }
      if (view.voteResult?.ejected && view.voteResult.ejected !== prevVoteResult.current) {
        const ejected = view.players.find((p) => p.id === view.voteResult?.ejected);
        if (ejected) {
          const ejectedRole = view.voteResult.ejectedRole;
          const hintText = !ejectedRole
            ? t('ejected')
            : ejectedRole === 'impostor'
              ? t('roleHintImpostor')
              : ejectedRole === 'jester'
                ? t('roleHintJester')
                : ejectedRole === 'executioner'
                  ? t('roleHintExecutioner')
                  : t('roleHintNotImpostor');
          setEjection({ name: ejected.name, color: ejected.color, text: hintText });
          sound.play('ejection');
          vibrate(150);
        }
      }
      prevVoteResult.current = view.voteResult?.ejected ?? null;
      const inMeeting = view.phase === 'meeting';
      if (inMeeting && !prevMeeting.current && view.meeting) {
        setBanner(
          view.meeting.reason === 'report'
            ? t('meetingReport')
            : view.meeting.reason === 'emergency'
              ? t('meetingEmergency')
              : view.meeting.reason === 'shot'
                ? t('meetingShot')
                : t('meetingTag'),
        );
        sound.play('meeting');
        vibrate([120, 60, 120]);
      }
      prevMeeting.current = inMeeting;
      prevPhase.current = view.phase;
      setRoom(view);
    };
    const onClose = () => {
      saveSession(null);
      setRoom(null);
      setShowReveal(false);
      setEjection(null);
      setBanner(null);
      sound.stopAlarm();
    };
    roomRef.current = null;
    const onDisconnect = () => setDisconnected(true);
    const onConnect = () => {
      setDisconnected(false);
      const saved = loadSession();
      if (saved?.token) {
        socket.emit('room:resume', saved.token, (res: { ok: boolean }) => {
          if (!res.ok) {
            saveSession(null);
            setRoom(null);
          }
        });
      }
    };
    socket.on('room:update', onUpdate);
    socket.on('alarm', onAlarm);
    socket.on('noisemaker:alert', onNoisemaker);
    socket.on('room:close', onClose);
    socket.on('disconnect', onDisconnect);
    socket.on('connect', onConnect);
    return () => {
      socket.off('room:update', onUpdate);
      socket.off('alarm', onAlarm);
      socket.off('noisemaker:alert', onNoisemaker);
      socket.off('room:close', onClose);
      socket.off('disconnect', onDisconnect);
      socket.off('connect', onConnect);
    };
  }, [t]);

  useEffect(() => {
    let sentinel: { release: () => Promise<void> } | null = null;
    let released = false;
    const acquire = async () => {
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void>; released: boolean }> } };
        if (!nav.wakeLock || released || sentinel) return;
        sentinel = await nav.wakeLock.request('screen');
      } catch {}
    };
    const release = () => {
      const s = sentinel;
      sentinel = null;
      s?.release().catch(() => {});
    };
    if (room && room.phase !== 'gameover') acquire();
    else release();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && room && room.phase !== 'gameover') {
        release();
        acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVisible);
      release();
    };
  }, [room?.phase, room === null]);

  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), 3500);
    return () => clearTimeout(id);
  }, [flash]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('button')) sound.play('click');
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  const notify = useCallback<Notify>((message) => setFlash(message), []);
  const [muted, setMuted] = useState(sound.muted);
  const [fixingAlarm, setFixingAlarm] = useState(false);

  if (window.location.pathname === '/qr-sheet') {
    return <QrSheet lang={lang} setLang={setLang} />;
  }

  if (window.location.pathname === '/host') {
    return <HostScreen t={t} lang={lang} setLang={setLang} />;
  }

  const leave = () => {
    socket.emit('room:leave');
    saveSession(null);
    setRoom(null);
    setShowReveal(false);
    setEjection(null);
    setBanner(null);
    sound.stopAlarm();
  };

  const alarmActive = !!room?.alarmFixStation;

  useEffect(() => {
    if (alarmActive && room?.phase === 'playing') sound.startAlarm();
    if (!alarmActive || room?.phase === 'gameover') sound.stopAlarm();
    if (!alarmActive) setFixingAlarm(false);
  }, [alarmActive, room?.phase]);
  const progress = room ? (room.taskProgress.total > 0 ? room.taskProgress.done / room.taskProgress.total : 0) : 0;

  return (
    <>
      <Starfield />
      <button
        className="btn ghostbtn mute-btn"
        title={t('mute')}
        onClick={() => {
          sound.toggleMute();
          setMuted(sound.muted);
        }}
      >
        {muted ? '\u{1F507}' : '\u{1F50A}'}
      </button>
      <div className={`app ${alarmActive ? 'shake' : ''}`}>
        {room?.phase === 'playing' && (
          <div className="taskbar">
            <span className="taskbar-label">TASKS</span>
            <div className="taskbar-track">
              <div className="taskbar-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            {room.sessionEndsAt && <SessionTimer endsAt={room.sessionEndsAt} />}
          </div>
        )}
        {alarmActive && room?.phase === 'playing' && (
          <div className="alarm-overlay">
            <div>{t('alarm')}</div>
            {fixingAlarm ? (
              <QRScanner
                onError={(message) => notify(message)}
                onResult={(code) => {
                  socket.emit('sabotage:fix', code, (res: { ok: boolean; error?: string }) => {
                    if (res.ok) {
                      setFixingAlarm(false);
                      notify(t('alarmFixed'));
                    } else {
                      const key = `err_${res.error ?? ''}`;
                      notify(t(key) === key ? t('err_default') : t(key));
                    }
                  });
                }}
              />
            ) : (
              <>
                <p>
                  {t('alarmFixHint')}{' '}
                  <strong>{room?.alarmFixStation ? stationLabel(room.settings, room.alarmFixStation) : ''}</strong>
                </p>
                <button className="btn info" onClick={() => setFixingAlarm(true)}>
                  {t('fixAlarm')}
                </button>
              </>
            )}
          </div>
        )}

        {!room ? (
          <Home t={t} lang={lang} setLang={setLang} notify={notify} disconnected={disconnected} />
        ) : room.phase === 'lobby' ? (
          <Lobby t={t} room={room} lang={lang} setLang={setLang} onLeave={leave} />
        ) : room.phase === 'meeting' || room.phase === 'voting' ? (
          <Meeting t={t} room={room} lang={lang} notify={notify} />
        ) : room.phase === 'gameover' ? (
          <GameOver t={t} room={room} lang={lang} onLeave={leave} />
        ) : (
          <Game t={t} room={room} lang={lang} notify={notify} onLeave={leave} />
        )}

        {flash && <div className="panel flash-message">{flash}</div>}

        {showReveal && room && room.you.role && (
          <RoleReveal
            isImpostor={room.you.role === 'impostor'}
            color={room.players.find((p) => p.id === room.you.id)?.color ?? 0}
            title={
              room.you.role === 'impostor'
                ? t('impostorYou')
                : room.you.role === 'jester'
                  ? t('roleJester')
                  : room.you.special === 'doctor'
                    ? t('roleDoctor')
                    : room.you.special === 'sheriff'
                      ? t('roleSheriff')
                      : room.you.special === 'scientist'
                        ? t('roleScientist')
                        : room.you.special === 'guard'
                          ? t('roleGuard')
                          : t('crewYou')
            }
            goal={
              room.you.role === 'impostor'
                ? t('impostorGoal')
                : room.you.role === 'jester'
                  ? t('jesterGoal')
                  : room.you.special === 'doctor'
                    ? t('doctorGoal')
                    : room.you.special === 'sheriff'
                      ? t('sheriffGoal')
                      : room.you.special === 'scientist'
                        ? t('scientistGoal')
                        : room.you.special === 'guard'
                          ? t('guardGoal')
                          : t('crewGoal')
            }
            onDone={() => setShowReveal(false)}
          />
        )}

        {ejection && (
          <Ejection
            name={ejection.name}
            color={ejection.color}
            text={ejection.text}
            onDone={() => setEjection(null)}
          />
        )}

        {banner && <MeetingBanner text={banner} urgent onDone={() => setBanner(null)} />}
      </div>
    </>
  );
}

function SessionTimer({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const remaining = Math.max(0, Math.floor((endsAt - now) / 1000));
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');
  return (
    <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
      {mm}:{ss}
    </span>
  );
}
