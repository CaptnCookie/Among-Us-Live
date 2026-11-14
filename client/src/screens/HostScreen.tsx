import { useCallback, useEffect, useRef, useState } from 'react';
import type { HostView, Lang, OptionalRole } from '@aul/shared';
import { OPTIONAL_ROLES, STATIONS, stationLabel } from '@aul/shared';
import QRCode from 'qrcode';
import { socket } from '../socket';
import Crewmate from '../components/Crewmate';
import InfoTip from '../components/InfoTip';
import SpaceShooter from '../components/SpaceShooter';
import { sound } from '../sound';
import { copyText } from '../clipboard';

type T = (key: string) => string;

function fmt(ms: number | null): string {
  if (!ms || ms <= 0) return '0:00';
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function NumberField({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (v: number) => void }) {
  return (
    <div className="row" style={{ margin: '8px 0' }}>
      <span>{label}</span>
      <div className="spacer" />
      <button className="btn ghostbtn" style={{ width: 40, margin: 0, padding: '8px 0' }} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <span style={{ width: 40, textAlign: 'center', fontWeight: 700 }}>{value}</span>
      <button className="btn ghostbtn" style={{ width: 40, margin: 0, padding: '8px 0' }} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

export default function HostScreen({ t, lang, setLang }: { t: T; lang: Lang; setLang: (l: Lang) => void }) {
  const [view, setView] = useState<HostView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [shooting, setShooting] = useState(false);
  const [joinQr, setJoinQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lanUrl, setLanUrl] = useState<string | null>(null);
  const [stationDraft, setStationDraft] = useState<string[]>(['', '', '', '', '', '', '', '']);

  useEffect(() => {
    fetch('/api/lan')
      .then((res) => res.json())
      .then((data: { port: number; addresses: string[] }) => {
        if (data.addresses?.length > 0) setLanUrl(`http://${data.addresses[0]}:${data.port}`);
      })
      .catch(() => {});
  }, []);
  const [settings, setSettings] = useState(view?.settings ?? null);
  const [newTask, setNewTask] = useState('');

  const attach = useCallback((code: string, hostToken: string | null, save: boolean) => {
    socket.emit('host:attach', code, hostToken, (res: { ok: boolean; error?: string; data?: HostView }) => {
      if (res.ok && res.data) {
        setView(res.data);
        setSettings(res.data.settings);
        setStationDraft(STATIONS.map((s, i) => res.data!.settings.stationNames?.[i] ?? ''));
        if (save && hostToken) localStorage.setItem('aul-host', JSON.stringify({ code, hostToken }));
      } else {
        setError(t('err_ROOM_NOT_FOUND') === 'err_ROOM_NOT_FOUND' ? 'Room not found' : t('err_ROOM_NOT_FOUND'));
      }
    });
  }, [t]);

  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    const saved = localStorage.getItem('aul-host');
    if (saved) {
      try {
        const { code, hostToken } = JSON.parse(saved);
        if (code && hostToken) attach(code, hostToken, false);
      } catch {
        localStorage.removeItem('aul-host');
      }
    }
  }, [attach]);

  useEffect(() => {
    const onConnect = () => {
      if (!viewRef.current) return;
      const saved = localStorage.getItem('aul-host');
      if (!saved) return;
      try {
        const { code, hostToken } = JSON.parse(saved);
        if (code && hostToken) attach(code, hostToken, false);
      } catch {
        localStorage.removeItem('aul-host');
      }
    };
    socket.on('connect', onConnect);
    return () => {
      socket.off('connect', onConnect);
    };
  }, [attach]);

  const create = () => {
    socket.emit('host:create', (res: { ok: boolean; error?: string; data?: { code: string; hostToken: string } }) => {
      if (res.ok && res.data) {
        setError(null);
        attach(res.data.code, res.data.hostToken, true);
      } else {
        setError(t('err_default'));
      }
    });
  };

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    sound.setMusicEnabled(true);
    return () => sound.setMusicEnabled(false);
  }, []);

  useEffect(() => {
    const onUpdate = (v: HostView) => {
      setView(v);
      setSettings(v.settings);
      if (!v.alarmFixStation || v.phase !== 'playing') sound.stopAlarm();
      if (document.activeElement?.getAttribute('data-station-input') !== '1') {
        setStationDraft(STATIONS.map((s, i) => v.settings.stationNames?.[i] ?? ''));
      }
    };
    const onHackWindow = () => sound.play('reveal');
    const onClose = () => {
      setView(null);
      localStorage.removeItem('aul-host');
    };
    socket.on('host:update', onUpdate);
    socket.on('hack:window', onHackWindow);
    socket.on('room:close', onClose);
    return () => {
      socket.off('host:update', onUpdate);
      socket.off('hack:window', onHackWindow);
      socket.off('room:close', onClose);
    };
  }, []);

  useEffect(() => {
    if (!view) return setJoinQr(null);
    const url = `${lanUrl ?? window.location.origin}/?room=${view.code}`;
    QRCode.toDataURL(url, { width: 200, margin: 1 })
      .then(setJoinQr)
      .catch(() => setJoinQr(null));
  }, [view?.code, lanUrl]);

  const patch = (key: string, value: number | boolean | OptionalRole[] | string[]) => {
    if (!settings) return;
    setSettings({ ...settings, [key]: value } as typeof settings);
    socket.emit('settings:update', { [key]: value }, (res: { ok: boolean; error?: string }) => {
      if (!res.ok) {
        setError(t(`err_${res.error ?? ''}`) === `err_${res.error ?? ''}` ? t('err_default') : t(`err_${res.error ?? ''}`));
        if (view) setSettings(view.settings);
      }
    });
  };

  const addTask = () => {
    if (!settings) return;
    const text = newTask.trim();
    if (!text) return;
    setNewTask('');
    patch('customTasks', [...settings.customTasks, text].slice(0, 20));
  };

  const start = () => {
    socket.emit('game:start', (res: { ok: boolean; error?: string }) => {
      if (!res.ok) setError(t(`err_${res.error ?? ''}`) === `err_${res.error ?? ''}` ? t('err_default') : t(`err_${res.error ?? ''}`));
    });
  };

  const backToLobby = () => {
    socket.emit('game:lobby', () => {});
  };

  if (!view) {
    return (
      <div className="center">
        <h1>{t('hostTitle')}</h1>
        <div className="panel">
          <button className="btn primary" onClick={create}>
            {t('hostCreate')}
          </button>
          <p className="muted" style={{ marginTop: 12 }}>{t('hostSaved')}</p>
          {error && <p className="muted">{error}</p>}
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
  const canStart = view.players.length >= 3;

  return (
    <div className={`host-screen ${alarm ? 'host-alarm' : ''} ${hacked ? 'host-hacked' : ''}`}>
      <div className="row">
        <h1 className="spacer">
          {t('hostTitle')} — {view.code}
        </h1>
        <button className="btn ghostbtn" style={{ width: 'auto', padding: '8px 14px' }} onClick={() => setLang(lang === 'en' ? 'de' : 'en')}>
          {lang.toUpperCase()}
        </button>
      </div>

      {view.phase === 'lobby' && (
        <>
          <div className="panel center">
            <p className="muted">{t('shareCode')}</p>
            <div className="code-big">{view.code}</div>
            <button
              className="btn ghostbtn"
              style={{ width: 'auto', padding: '8px 14px', marginBottom: 12 }}
              onClick={async () => {
                const ok = await copyText(view.code);
                setCopied(ok);
                if (ok) setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? `✓ ${t('copied')}` : t('copyCode')}
            </button>
            {joinQr && (
              <div className="join-qr">
                <img src={joinQr} alt={t('scanToJoin')} width={200} height={200} />
                <p className="muted">{t('scanToJoin')}</p>
                {lanUrl && (
                  <p className="muted" style={{ fontSize: '0.9rem' }}>
                    {lanUrl}/?room={view.code}
                  </p>
                )}
              </div>
            )}
            <p className="muted">{t('hostStartHint')}</p>
          </div>

          {settings && (
            <div className="panel">
              <h2>{t('settings')}</h2>
              <NumberField label={t('impostorCount')} value={settings.impostorCount} min={1} onChange={(v) => patch('impostorCount', v)} />
              <NumberField label={t('tasksPerCrew')} value={settings.tasksPerCrew} min={1} onChange={(v) => patch('tasksPerCrew', v)} />
              <NumberField label={t('coopTasks')} value={settings.coopTasks} min={0} onChange={(v) => patch('coopTasks', v)} />
              <NumberField label={t('commonTasks')} value={settings.commonTasks} min={0} onChange={(v) => patch('commonTasks', v)} />
              <NumberField label={t('sessionMinutes')} value={Math.round(settings.sessionSeconds / 60)} min={1} onChange={(v) => patch('sessionSeconds', v * 60)} />
              <NumberField label={t('discussionSeconds')} value={settings.discussionSeconds} min={15} onChange={(v) => patch('discussionSeconds', v)} />
              <NumberField label={t('votingSeconds')} value={settings.votingSeconds} min={15} onChange={(v) => patch('votingSeconds', v)} />
              <NumberField label={t('killCooldown')} value={settings.killCooldownSeconds} min={0} onChange={(v) => patch('killCooldownSeconds', v)} />
              <h2>{t('specialRoles')}</h2>
              {OPTIONAL_ROLES.map((role: OptionalRole) => (
                <div key={role} className="row" style={{ margin: '8px 0' }}>
                  <span>
                    {t(`roleBadge${role.charAt(0).toUpperCase()}${role.slice(1)}`)}
                    <InfoTip text={t(`${role}Goal`)} />
                  </span>
                  <div className="spacer" />
                  <button
                    className={`btn ${settings.enabledSpecials.includes(role) ? 'info' : 'ghostbtn'}`}
                    style={{ width: 110, margin: 0, padding: '8px 0' }}
                    onClick={() =>
                      patch('enabledSpecials', settings.enabledSpecials.includes(role)
                        ? settings.enabledSpecials.filter((r) => r !== role)
                        : [...settings.enabledSpecials, role])
                    }
                  >
                    {settings.enabledSpecials.includes(role) ? 'ON' : 'OFF'}
                  </button>
                </div>
              ))}
              <h2>{t('stationNames')}</h2>
              <p className="muted">{t('stationNamesHint')}</p>
              <div className="station-names-grid">
                {STATIONS.map((s, i) => (
                  <div key={s.id} className="row" style={{ margin: '4px 0' }}>
                    <span className="badge">{s.label}</span>
                    <input
                      className="input"
                      style={{ margin: 0 }}
                      data-station-input="1"
                      maxLength={30}
                      placeholder={s.label}
                      value={stationDraft[i] ?? ''}
                      onChange={(e) => {
                        const next = [...stationDraft];
                        next[i] = e.target.value;
                        setStationDraft(next);
                      }}
                      onBlur={() => patch('stationNames', stationDraft)}
                    />
                  </div>
                ))}
              </div>
              <div className="row" style={{ margin: '8px 0' }}>
                <span>
                  {t('confirmEjects')}
                  <InfoTip text={t('confirmEjectsHint')} />
                </span>
                <div className="spacer" />
                <button
                  className={`btn ${settings.confirmEjects ? 'info' : 'ghostbtn'}`}
                  style={{ width: 110, margin: 0, padding: '8px 0' }}
                  onClick={() => patch('confirmEjects', !settings.confirmEjects)}
                >
                  {settings.confirmEjects ? 'ON' : 'OFF'}
                </button>
              </div>
              <h2>{t('customTasks')}</h2>
              <p className="muted">{t('customTasksHint')}</p>
              <ul className="custom-task-list">
                {settings.customTasks.map((task, i) => (
                  <li key={`${i}-${task}`}>
                    <span>{task}</span>
                    <div className="spacer" />
                    <button
                      className="btn ghostbtn"
                      style={{ width: 'auto', padding: '4px 10px', margin: 0 }}
                      onClick={() => patch('customTasks', settings.customTasks.filter((_, j) => j !== i))}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
              <div className="row" style={{ marginTop: 8 }}>
                <input
                  className="input"
                  value={newTask}
                  maxLength={80}
                  placeholder={t('taskPlaceholder')}
                  onChange={(e) => setNewTask(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addTask()}
                />
                <button className="btn info" style={{ width: 'auto', padding: '8px 16px', margin: 0 }} onClick={addTask}>
                  {t('add')}
                </button>
              </div>
            </div>
          )}

          <button className="btn primary" disabled={!canStart} onClick={start}>
            {t('startGame')}
          </button>
          {!canStart && <p className="center muted">{t('needPlayers')}</p>}
        </>
      )}

      {view.phase === 'gameover' && (
        <div className="panel center">
          <h2>{t('hostGameover')}</h2>
          <button className="btn primary" onClick={backToLobby}>
            {t('backToLobby')}
          </button>
        </div>
      )}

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
              {shooting ? (
                <SpaceShooter
                  t={t}
                  onWin={() => {
                    socket.emit('hack:fix', (res: { ok: boolean }) => {
                      setShooting(false);
                      if (res.ok) sound.play('task');
                    });
                  }}
                  onClose={() => setShooting(false)}
                />
              ) : (
                <>
                  <p>{t('hackedBlocks')}</p>
                  <div style={{ fontSize: '2.4rem', fontWeight: 900 }}>{fmt(view.hackUntil! - now)}</div>
                  <button className="btn primary" style={{ fontSize: '1.2rem' }} onClick={() => setShooting(true)}>
                    {t('defendLaptop')}
                  </button>
                </>
              )}
            </div>
          )}

          {alarm && (
            <div className="panel center alarm-banner">
              <h2>{t('alarm')}</h2>
              <p>
                {t('alarmFixHint')}{' '}
                <strong style={{ fontSize: '2rem' }}>
                  {view.alarmFixStation ? stationLabel(view.settings, view.alarmFixStation) : ''}
                </strong>
              </p>
            </div>
          )}

          {hackWindowOpen && !hacked && (
            <div className="panel center hack-window">
              <p>{t('hackWindowOpenInfo')}</p>
              <div style={{ fontSize: '1.8rem', fontWeight: 900 }}>{fmt(view.hackWindowUntil! - now)}</div>
            </div>
          )}

          {!hackWindowOpen && !hacked && view.nextHackWindowAt && (
            <p className="center muted">
              {t('hackWindowIn')} {fmt(view.nextHackWindowAt - now)}
            </p>
          )}
        </>
      )}

      <h2>
        {t('players')} ({alive.length})
        <span className="muted" style={{ fontSize: '1rem', fontWeight: 400 }}>
          {' \u2014 '}
          {t('aliveGhosts').replace('{a}', String(alive.length)).replace('{g}', String(ghosts.length))}
        </span>
      </h2>
      <ul className="player-list panel">
        {alive.map((p) => (
          <li key={p.id}>
            <Crewmate color={p.color} size={34} walk />
            <span>{p.name}</span>
            <div className="spacer" />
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
