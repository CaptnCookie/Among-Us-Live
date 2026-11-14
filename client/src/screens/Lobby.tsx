import { useEffect, useState } from 'react';
import type { Lang, OptionalRole, RoomView } from '@aul/shared';
import { OPTIONAL_ROLES } from '@aul/shared';
import QRCode from 'qrcode';
import { socket } from '../socket';
import Crewmate from '../components/Crewmate';
import type { Notify } from '../App';

type T = (key: string) => string;

export default function Lobby({
  t,
  room,
  lang,
  setLang,
  notify,
  onLeave,
}: {
  t: T;
  room: RoomView;
  lang: Lang;
  setLang: (l: Lang) => void;
  notify: Notify;
  onLeave: () => void;
}) {
  const isHost = room.you.id === room.hostId;
  const canStart = room.players.length >= 3;
  const [settings, setSettings] = useState(room.settings);
  const [joinQr, setJoinQr] = useState<string | null>(null);
  const [newTask, setNewTask] = useState('');

  useEffect(() => setSettings(room.settings), [room.settings]);

  useEffect(() => {
    const url = `${window.location.origin}/?room=${room.code}`;
    QRCode.toDataURL(url, { width: 160, margin: 1 })
      .then(setJoinQr)
      .catch(() => setJoinQr(null));
  }, [room.code]);

  const addTask = () => {
    const text = newTask.trim();
    if (!text) return;
    const next = [...settings.customTasks, text].slice(0, 20);
    setSettings({ ...settings, customTasks: next });
    setNewTask('');
    socket.emit('settings:update', { customTasks: next }, (res: { ok: boolean }) => {
      if (!res.ok) notify(t('err_ONLY_HOST'));
    });
  };

  const removeTask = (index: number) => {
    const next = settings.customTasks.filter((_, i) => i !== index);
    setSettings({ ...settings, customTasks: next });
    socket.emit('settings:update', { customTasks: next }, (res: { ok: boolean }) => {
      if (!res.ok) notify(t('err_ONLY_HOST'));
    });
  };

  const patch = (key: keyof RoomView['settings'], value: number | OptionalRole[]) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    socket.emit('settings:update', { [key]: value }, (res: { ok: boolean; error?: string }) => {
      if (!res.ok) notify(t('err_ONLY_HOST'));
    });
  };

  const start = () => {
    socket.emit('game:start', (res: { ok: boolean; error?: string }) => {
      if (!res.ok) notify(t('err_ONLY_HOST'));
    });
  };

  return (
    <div>
      <div className="row">
        <button className="btn ghostbtn" style={{ width: 'auto', padding: '8px 14px' }} onClick={onLeave}>
          ←
        </button>
        <h1>{t('lobby')}</h1>
        <div className="spacer" />
        <button className="btn ghostbtn" style={{ width: 'auto', padding: '8px 14px' }} onClick={() => setLang(lang === 'en' ? 'de' : 'en')}>
          {lang.toUpperCase()}
        </button>
      </div>

      <div className="panel center">
        <p className="muted">{t('shareCode')}</p>
        <div className="code-big">{room.code}</div>
        {joinQr && (
          <div className="join-qr">
            <img src={joinQr} alt={t('scanToJoin')} width={160} height={160} />
            <p className="muted">{t('scanToJoin')}</p>
          </div>
        )}
        {isHost && (
          <a className="btn info" href={`/qr-sheet?code=${room.code}`} target="_blank" rel="noreferrer">
            {t('qrSheet')}
          </a>
        )}
      </div>

      <h2>
        {t('players')} ({room.players.length})
      </h2>
      <ul className="player-list panel">
        {room.players.map((p) => (
          <li key={p.id}>
            <Crewmate color={p.color} ghost={p.ghost} size={30} walk={!p.ghost} />
            <span>{p.name}</span>
            <div className="spacer" />
            {p.isHost && <span className="badge host">host</span>}
            {!p.connected && <span className="badge">offline</span>}
          </li>
        ))}
      </ul>

      {isHost ? (
        <>
          <h2>{t('settings')}</h2>
          <div className="panel">
            <NumberField label={t('impostorCount')} value={settings.impostorCount} min={1} onChange={(v) => patch('impostorCount', v)} />
            <NumberField label={t('tasksPerCrew')} value={settings.tasksPerCrew} min={1} onChange={(v) => patch('tasksPerCrew', v)} />
            <NumberField label={t('sessionMinutes')} value={Math.round(settings.sessionSeconds / 60)} min={1} onChange={(v) => patch('sessionSeconds', v * 60)} />
            <NumberField label={t('discussionSeconds')} value={settings.discussionSeconds} min={15} onChange={(v) => patch('discussionSeconds', v)} />
            <NumberField label={t('votingSeconds')} value={settings.votingSeconds} min={15} onChange={(v) => patch('votingSeconds', v)} />
            <h2>{t('specialRoles')}</h2>
            {OPTIONAL_ROLES.map((role: OptionalRole) => (
              <div key={role} className="row" style={{ margin: '8px 0' }}>
                <span>{t(`roleBadge${role.charAt(0).toUpperCase()}${role.slice(1)}`)}</span>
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
            <h2>{t('customTasks')}</h2>
            <p className="muted">{t('customTasksHint')}</p>
            <ul className="custom-task-list">
              {settings.customTasks.map((task, i) => (
                <li key={`${i}-${task}`}>
                  <span>{task}</span>
                  <div className="spacer" />
                  <button className="btn ghostbtn" style={{ width: 'auto', padding: '4px 10px', margin: 0 }} onClick={() => removeTask(i)}>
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
          <button className="btn primary" disabled={!canStart} onClick={start}>
            {t('startGame')}
          </button>
          {!canStart && <p className="center muted">{t('needPlayers')}</p>}
        </>
      ) : (
        <p className="center muted">{t('waitingForHost')}</p>
      )}
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="row" style={{ margin: '8px 0' }}>
      <span>{label}</span>
      <div className="spacer" />
      <button className="btn ghostbtn" style={{ width: 44, margin: 0 }} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <span style={{ minWidth: 34, textAlign: 'center', fontWeight: 700 }}>{value}</span>
      <button className="btn ghostbtn" style={{ width: 44, margin: 0 }} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}
