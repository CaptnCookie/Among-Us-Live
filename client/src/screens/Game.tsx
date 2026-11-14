import { useEffect, useState } from 'react';
import type { Lang, RoomView, Task } from '@aul/shared';
import { stationCode, stationLabel } from '@aul/shared';
import { socket } from '../socket';
import { sound } from '../sound';
import { vibrate } from '../haptics';
import Crewmate from '../components/Crewmate';
import { QRScanner } from '../components/QRScanner';
import RoleReveal from '../components/RoleReveal';
import type { Notify } from '../App';

type T = (key: string) => string;

export default function Game({
  t,
  room,
  lang,
  notify,
  onLeave,
}: {
  t: T;
  room: RoomView;
  lang: Lang;
  notify: Notify;
  onLeave: () => void;
}) {
  const isImpostor = room.you.role === 'impostor';
  const isJester = room.you.role === 'jester';
  const roleTitle =
    room.you.special === 'doctor'
      ? t('roleDoctor')
      : room.you.special === 'sheriff'
        ? t('roleSheriff')
        : room.you.special === 'scientist'
          ? t('roleScientist')
          : room.you.special === 'guard'
            ? t('roleGuard')
            : room.you.special === 'engineer'
              ? t('roleEngineer')
              : room.you.special === 'noisemaker'
                ? t('roleNoisemaker')
                : room.you.role === 'executioner'
                  ? t('roleExecutioner')
                  : isJester
                    ? t('roleJester')
                    : isImpostor
                      ? t('impostorYou')
                      : t('crewYou');
  const roleGoal =
    room.you.special === 'doctor'
      ? t('doctorGoal')
      : room.you.special === 'sheriff'
        ? t('sheriffGoal')
        : room.you.special === 'scientist'
          ? t('scientistGoal')
          : room.you.special === 'guard'
            ? t('guardGoal')
            : room.you.special === 'engineer'
              ? t('engineerGoal')
              : room.you.special === 'noisemaker'
                ? t('noisemakerGoal')
                : room.you.role === 'executioner'
                  ? t('executionerGoal')
                  : isJester
                    ? t('jesterGoal')
                    : isImpostor
                      ? t('impostorGoal')
                      : t('crewGoal');
  const [scanningTask, setScanningTask] = useState<Task | null>(null);
  const [tick, setTick] = useState(0);
  const [manualCode, setManualCode] = useState('');
  const [tagTarget, setTagTarget] = useState<string | null>(null);
  const [tagged, setTagged] = useState(false);
  const [shieldTarget, setShieldTarget] = useState<string | null>(null);
  const [shootTarget, setShootTarget] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [vitalsResult, setVitalsResult] = useState<{ alive: string[]; dead: string[] } | null>(null);
  const [guardLog, setGuardLog] = useState<{ name: string; stationId: string; at: number }[] | null>(null);
  const [showRole, setShowRole] = useState(false);
  const hacked = !!room.hackUntil && room.hackUntil > Date.now();
  const hackWindowOpen = !!room.hackWindowUntil && room.hackWindowUntil > Date.now();
  const tagCooldownLeft = room.you.tagReadyAt
    ? Math.max(0, Math.ceil((room.you.tagReadyAt - Date.now()) / 1000))
    : 0;
  const sabotageCooldownLeft = room.you.sabotageReadyAt
    ? Math.max(0, Math.ceil((room.you.sabotageReadyAt - Date.now()) / 1000))
    : 0;

  useEffect(() => {
    const id = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (room.phase !== 'playing') {
      setTagged(false);
      setReporting(false);
      setVitalsResult(null);
      setGuardLog(null);
    }
  }, [room.phase]);

  useEffect(() => {
    const onTagged = () => {
      setTagged(true);
      sound.play('tagged');
      vibrate([400, 100, 400]);
    };
    const onBlocked = () => notify(t('tagBlocked'));
    const onDenied = () => notify(t('tagDenied'));
    const onCoopScanned = () => notify(t('coopScanned'));
    socket.on('tagged:you', onTagged);
    socket.on('tag:blocked', onBlocked);
    socket.on('tag:denied', onDenied);
    socket.on('coop:scanned', onCoopScanned);
    return () => {
      socket.off('tagged:you', onTagged);
      socket.off('tag:blocked', onBlocked);
      socket.off('tag:denied', onDenied);
      socket.off('coop:scanned', onCoopScanned);
    };
  }, [notify, t]);

  const complete = (task: Task, code: string) => {
    socket.emit('task:complete', task.id, code, (res: { ok: boolean; data?: RoomView; error?: string }) => {
      if (res.ok && res.data) {
        const updated = res.data.you.tasks.find((x) => x.id === task.id);
        if (updated?.done) {
          notify(openTasks.length <= 1 ? t('allDone') : t('taskDone'));
          sound.play('task');
        } else {
          notify(t('coopWaiting'));
        }
        setScanningTask(null);
      } else {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const sabotage = (type: 'alarm' | 'lock') => {
    socket.emit('sabotage:trigger', type, (res: { ok: boolean; error?: string }) => {
      if (!res.ok) {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const callMeeting = (reason: 'report' | 'emergency') => {
    socket.emit('meeting:call', reason, (res: { ok: boolean; error?: string }) => {
      if (!res.ok) {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const remoteHack = () => {
    if (!room.you.hackCode) return;
    socket.emit('hack:press', room.you.hackCode, (res: { ok: boolean; error?: string }) => {
      if (!res.ok) {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      } else {
        notify(t('hackedTitle'));
      }
    });
  };

  const sendTag = () => {
    if (!tagTarget) return;
    socket.emit('tag:player', tagTarget, (res: { ok: boolean; error?: string }) => {
      if (res.ok) notify(t('tagHint'));
      else {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
      setTagTarget(null);
    });
  };

  const confirmTag = () => {
    socket.emit('tag:confirm', () => setTagged(false));
  };

  const denyTag = () => {
    socket.emit('tag:deny', () => setTagged(false));
  };

  const sendReport = (code: string) => {
    socket.emit('meeting:call', 'report', code.trim(), (res: { ok: boolean; error?: string }) => {
      if (res.ok) {
        setReporting(false);
        setManualCode('');
      } else {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const checkVitals = () => {
    socket.emit('vitals:check', (res: { ok: boolean; data?: { alive: string[]; dead: string[] }; error?: string }) => {
      if (res.ok && res.data) setVitalsResult(res.data);
      else {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const fetchGuardLog = () => {
    socket.emit('guard:log', (res: { ok: boolean; data?: { name: string; stationId: string; at: number }[]; error?: string }) => {
      if (res.ok && res.data) setGuardLog(res.data);
      else {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const engineerFix = () => {
    socket.emit('engineer:fix', (res: { ok: boolean; error?: string }) => {
      if (res.ok) {
        notify(t('sabotageFixed'));
        sound.play('task');
      } else {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const openTasks = room.you.tasks.filter((task) => !task.done);
  const doneCount = room.you.tasks.length - openTasks.length;

  return (
    <div>
      <div className={`role-banner ${isImpostor ? 'impostor' : 'crew'}`}>
        <div className="role-figure">
          <Crewmate color={room.players.find((p) => p.id === room.you.id)?.color ?? 0} ghost={room.you.ghost} size={64} float />
        </div>
        <strong>{roleTitle}</strong>
        <div className="muted">{roleGoal}</div>
        {room.you.role === 'executioner' && room.you.executionerTarget && (
          <div className="role-impostors">
            {t('executionerTarget')}:{' '}
            <strong>{room.players.find((p) => p.id === room.you.executionerTarget)?.name ?? '?'}</strong>
          </div>
        )}
        <button
          className="btn ghostbtn role-again"
          style={{ width: 'auto', padding: '4px 12px', margin: '8px auto 0' }}
          onClick={() => setShowRole(true)}
        >
          {t('myRole')}
        </button>
        {isImpostor && (
          <div className="role-impostors">
            {t('impostorsAre')}{' '}
            {room.players
              .filter((p) => p.role === 'impostor' && p.id !== room.you.id)
              .map((p) => p.name)
              .join(', ') || '—'}
          </div>
        )}
      </div>

      {room.you.ghost && <div className="panel center">{t('ghostMode')}</div>}

      {room.you.tasks.length > 0 && (
        <>
          <h2>
            {t('yourTasks')} ({doneCount}/{room.you.tasks.length})
          </h2>
          {openTasks.length === 0 && <p className="center muted">{t('allDone')}</p>}
          <div className="task-list">
          {room.you.tasks.map((task) => {
            const locked = !!task.lockedUntil && task.lockedUntil > Date.now();
            return (
              <div key={task.id} className={`task ${task.done ? 'done' : ''} ${locked ? 'locked' : ''}`}>
                <div className="station">{stationLabel(room.settings, task.stationId)}</div>
                <div>
                  <div>{task.text[lang]}</div>
                  {task.common && <div className="muted">🌍 {t('commonTaskMark')}</div>}
                  {task.coop && !task.done && task.scannedBy && task.scannedBy.length > 0 && (
                    <div className="muted">{t('coopWaiting')}</div>
                  )}
                  {!task.done && (
                    <button className="btn info" style={{ width: 'auto', padding: '8px 14px' }} onClick={() => setScanningTask(task)}>
                      {t('scan')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </>
      )}

      {isImpostor && (
        <>
          <h2>{t('sabotage')}</h2>
          {sabotageCooldownLeft > 0 && (
            <p className="muted">
              {t('sabotageReadyIn')} <strong>{sabotageCooldownLeft}s</strong>
            </p>
          )}
          <button className="btn danger" disabled={sabotageCooldownLeft > 0} onClick={() => sabotage('alarm')}>
            {t('fakeAlarm')}
          </button>
          <button className="btn danger" disabled={sabotageCooldownLeft > 0} onClick={() => sabotage('lock')}>
            {t('lockTask')}
          </button>
          {room.you.hackCode && !room.you.ghost && (
            <div className="panel center">
              <strong>{t('hackRemoteTitle')}</strong>
              <p className="muted">
                {t('hackCodeHint')} <strong style={{ fontSize: '1.4rem', letterSpacing: '0.2em' }}>{room.you.hackCode}</strong>
              </p>
              {hacked ? (
                <p className="muted">{t('hackedBlocks')}</p>
              ) : hackWindowOpen ? (
                <>
                  <p className="muted">{t('hackRemoteHint')}</p>
                  <button className="btn danger" style={{ fontSize: '1.2rem' }} onClick={remoteHack}>
                    {t('hackRemoteButton')}
                  </button>
                </>
              ) : (
                <p className="muted">
                  {room.nextHackWindowAt
                    ? `${t('hackWindowIn')} ${Math.max(0, Math.ceil((room.nextHackWindowAt - Date.now()) / 1000))}s`
                    : t('hackWindowClosed')}
                </p>
              )}
            </div>
          )}
          <h2>{t('tagPlayer')}</h2>
          {!room.you.ghost && (
            <>
              <p className="muted">{t('tagHint')}</p>
              {tagCooldownLeft > 0 && (
                <p className="muted">
                  {t('tagCooldown')} <strong>{tagCooldownLeft}s</strong>
                </p>
              )}
              {room.players
                .filter((p) => !p.ghost && p.connected && p.id !== room.you.id && p.role !== 'impostor')
                .map((p) => (
                  <button
                    key={p.id}
                    className="btn"
                    disabled={tagCooldownLeft > 0}
                    onClick={() => setTagTarget(p.id)}
                  >
                    {p.name}
                  </button>
                ))}
            </>
          )}
        </>
      )}

      {room.you.special === 'doctor' && !room.you.ghost && (
        <>
          <h2>{t('shield')}</h2>
          {room.you.shieldTargetId && (
            <p className="muted">
              {t('shieldActive')} {room.players.find((p) => p.id === room.you.shieldTargetId)?.name}
            </p>
          )}
          {room.you.canShield ? (
            room.players
              .filter((p) => !p.ghost)
              .map((p) => (
                <button key={p.id} className="btn" onClick={() => setShieldTarget(p.id)}>
                  {p.name}
                </button>
              ))
          ) : (
            <p className="muted">{t('shieldUsed')}</p>
          )}
          {shieldTarget && (
            <div className="panel">
              <p>{t('shield')} — {room.players.find((p) => p.id === shieldTarget)?.name}?</p>
              <button
                className="btn info"
                onClick={() => {
                  socket.emit('shield:player', shieldTarget, (res: { ok: boolean; error?: string }) => {
                    if (!res.ok) {
                      const key = `err_${res.error ?? ''}`;
                      notify(t(key) === key ? t('err_default') : t(key));
                    }
                  });
                  setShieldTarget(null);
                }}
              >
                {t('confirm')}
              </button>
              <button className="btn ghostbtn" onClick={() => setShieldTarget(null)}>
                {t('cancel')}
              </button>
            </div>
          )}
        </>
      )}

      {room.you.special === 'sheriff' && !room.you.ghost && (
        <>
          <h2>{t('shoot')}</h2>
          {room.you.canShoot ? (
            room.players
              .filter((p) => !p.ghost && p.id !== room.you.id)
              .map((p) => (
                <button key={p.id} className="btn" onClick={() => setShootTarget(p.id)}>
                  {p.name}
                </button>
              ))
          ) : (
            <p className="muted">{t('shotUsed')}</p>
          )}
          {shootTarget && (
            <div className="panel">
              <p>{t('shoot')} — {room.players.find((p) => p.id === shootTarget)?.name}?</p>
              <button
                className="btn danger"
                onClick={() => {
                  socket.emit('sheriff:shoot', shootTarget, (res: { ok: boolean; error?: string }) => {
                    if (!res.ok) {
                      const key = `err_${res.error ?? ''}`;
                      notify(t(key) === key ? t('err_default') : t(key));
                    }
                  });
                  setShootTarget(null);
                }}
              >
                {t('confirm')}
              </button>
              <button className="btn ghostbtn" onClick={() => setShootTarget(null)}>
                {t('cancel')}
              </button>
            </div>
          )}
        </>
      )}

      {room.you.special === 'scientist' && !room.you.ghost && (
        <>
          <h2>{t('vitalsTitle')}</h2>
          {vitalsResult && (
            <div className="panel">
              <div>✅ {t('vitalsAlive')}: {vitalsResult.alive.join(', ') || '—'}</div>
              <div>💀 {t('vitalsDead')}: {vitalsResult.dead.join(', ') || '—'}</div>
            </div>
          )}
          {room.you.vitalsLeft > 0 ? (
            <button className="btn info" onClick={checkVitals}>
              {t('vitalsCheck')} ({room.you.vitalsLeft})
            </button>
          ) : (
            <p className="muted">{t('vitalsEmpty')}</p>
          )}
        </>
      )}

      {room.you.special === 'guard' && !room.you.ghost && (
        <>
          <h2>{t('guardTitle')}</h2>
          {guardLog && (
            <div className="panel">
              {guardLog.length === 0 ? (
                <div className="muted">{t('guardEmpty')}</div>
              ) : (
                guardLog.map((entry, i) => (
                  <div key={i}>
                    <strong>{entry.name}</strong> @ {entry.stationId}
                    {' \u2014 '}
                    {t('guardAgo').replace('{s}', String(Math.max(0, Math.floor((Date.now() - entry.at) / 1000))))}
                  </div>
                ))
              )}
            </div>
          )}
          {room.you.guardLeft > 0 ? (
            <button className="btn info" onClick={fetchGuardLog}>
              {t('guardCheck')} ({room.you.guardLeft})
            </button>
          ) : (
            <p className="muted">{t('err_NO_GUARD_LEFT')}</p>
          )}
        </>
      )}

      {room.you.special === 'engineer' && !room.you.ghost && (
        <>
          <h2>{t('engineerTitle')}</h2>
          {room.you.engineerLeft > 0 ? (
            <button className="btn info" onClick={engineerFix}>
              {t('engineerFix')} ({room.you.engineerLeft})
            </button>
          ) : (
            <p className="muted">{t('engineerEmpty')}</p>
          )}
        </>
      )}

      {isJester && !room.you.ghost && (
        <div className="panel center">
          <strong>{t('jesterGoal')}</strong>
        </div>
      )}

      {!room.you.ghost && room.phase === 'playing' && (
        <div className="game-bottombar">
          <div className="row">
            <button className="btn danger" style={{ margin: 0 }} onClick={() => setReporting(true)}>
              {t('report')}
            </button>
            <button className="btn" style={{ margin: 0 }} onClick={() => callMeeting('emergency')}>
              {t('emergency')}
            </button>
          </div>
        </div>
      )}

      {hacked && !isImpostor && (
        <div className="overlay-center">
          <div className="panel center hacked-banner">
            <h2>{t('hackedTitle')}</h2>
            <p>{t('hackedBlocks')}</p>
            <div style={{ fontSize: '2rem', fontWeight: 900 }}>
              {Math.max(0, Math.ceil(((room.hackUntil ?? 0) - Date.now()) / 1000))}s
            </div>
          </div>
        </div>
      )}

      {reporting && (
        <div className="panel">
          <p>{t('reportScanHint')}</p>
          <QRScanner
            onResult={(code) => sendReport(code)}
            onError={(message) => notify(message)}
          />
          <div className="row">
            <input
              className="input"
              placeholder={stationCode('A')}
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
            />
            <button className="btn info" style={{ width: 'auto', margin: 0 }} onClick={() => sendReport(manualCode)}>
              {t('submit')}
            </button>
          </div>
          <button className="btn ghostbtn" onClick={() => setReporting(false)}>
            {t('cancel')}
          </button>
        </div>
      )}

      {scanningTask && (
        <div className="panel">
          <p>{scanningTask.text[lang]}</p>
          <p className="muted">{t('scanHint')}</p>
          <QRScanner
            onResult={(code) => complete(scanningTask, code)}
            onError={(message) => notify(message)}
          />
          <div className="row">
            <input
              className="input"
              placeholder={stationCode('A')}
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
            />
            <button className="btn info" style={{ width: 'auto', margin: 0 }} onClick={() => complete(scanningTask, manualCode.trim())}>
              {t('submit')}
            </button>
          </div>
          <button className="btn ghostbtn" onClick={() => setScanningTask(null)}>
            {t('cancel')}
          </button>
        </div>
      )}

      {tagTarget && (
        <div className="panel">
          <p>{t('tagHint')}</p>
          <button
            className="btn danger"
            onClick={sendTag}
          >
            {t('confirm')} — {room.players.find((p) => p.id === tagTarget)?.name}
          </button>
          <button className="btn ghostbtn" onClick={() => setTagTarget(null)}>
            {t('cancel')}
          </button>
        </div>
      )}

      {tagged && (
        <div className="panel">
          <h2>{t('taggedTitle')}</h2>
          <p className="muted">{t('taggedBody')}</p>
          <button className="btn primary" onClick={confirmTag}>
            {t('becomeGhost')}
          </button>
          <button className="btn ghostbtn" onClick={denyTag}>
            {t('denyTag')}
          </button>
        </div>
      )}

      {showRole && (
        <RoleReveal
          isImpostor={isImpostor}
          color={room.players.find((p) => p.id === room.you.id)?.color ?? 0}
          title={roleTitle}
          goal={roleGoal}
          onDone={() => setShowRole(false)}
        />
      )}
    </div>
  );
}
