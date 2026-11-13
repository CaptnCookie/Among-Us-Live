import { useEffect, useRef, useState } from 'react';
import type { Lang, RoomView, Task } from '@aul/shared';
import { stationCode } from '@aul/shared';
import { socket } from '../socket';
import Crewmate from '../components/Crewmate';
import { QRScanner } from '../components/QRScanner';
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
  const [scanningTask, setScanningTask] = useState<Task | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [tagTarget, setTagTarget] = useState<string | null>(null);
  const [tagged, setTagged] = useState(false);

  useEffect(() => {
    const onTagged = () => setTagged(true);
    socket.on('tagged:you', onTagged);
    return () => {
      socket.off('tagged:you', onTagged);
    };
  }, []);

  const complete = (task: Task, code: string) => {
    socket.emit('task:complete', task.id, code, (res: { ok: boolean; error?: string }) => {
      if (res.ok) {
        notify(t('allDone'));
        setScanningTask(null);
      } else {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const sabotage = (type: 'alarm' | 'lock') => {
    socket.emit('sabotage:trigger', type, (res: { ok: boolean; error?: string }) => {
      if (!res.ok) notify(t('err_default'));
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

  const sendTag = () => {
    if (!tagTarget) return;
    socket.emit('tag:player', tagTarget, (res: { ok: boolean }) => {
      if (res.ok) notify(t('tagHint'));
      setTagTarget(null);
    });
  };

  const confirmTag = () => {
    socket.emit('tag:confirm', () => setTagged(false));
  };

  const openTasks = room.you.tasks.filter((task) => !task.done);
  const doneCount = room.you.tasks.length - openTasks.length;

  return (
    <div>
      <div className={`role-banner ${isImpostor ? 'impostor' : 'crew'}`}>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Crewmate color={room.players.find((p) => p.id === room.you.id)?.color ?? 0} ghost={room.you.ghost} size={64} float />
        </div>
        <strong>{isImpostor ? t('impostorYou') : t('crewYou')}</strong>
        <div className="muted">{isImpostor ? t('impostorGoal') : t('crewGoal')}</div>
        {isImpostor && (
          <div style={{ marginTop: 6 }}>
            {t('impostorsAre')}{' '}
            {room.players
              .filter((p) => p.role === 'impostor' && p.id !== room.you.id)
              .map((p) => p.name)
              .join(', ') || '—'}
          </div>
        )}
      </div>

      {room.you.ghost && <div className="panel center">{t('ghostMode')}</div>}

      {!isImpostor && (
        <>
          <h2>
            {t('yourTasks')} ({doneCount}/{room.you.tasks.length})
          </h2>
          {openTasks.length === 0 && <p className="center muted">{t('allDone')}</p>}
          {room.you.tasks.map((task) => {
            const locked = !!task.lockedUntil && task.lockedUntil > Date.now();
            return (
              <div key={task.id} className={`task ${task.done ? 'done' : ''} ${locked ? 'locked' : ''}`}>
                <div className="station">{task.stationId}</div>
                <div>
                  <div>{task.text[lang]}</div>
                  {!task.done && (
                    <button className="btn info" style={{ width: 'auto', padding: '8px 14px' }} onClick={() => setScanningTask(task)}>
                      {t('scan')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </>
      )}

      {isImpostor && (
        <>
          <h2>{t('sabotage')}</h2>
          <button className="btn danger" onClick={() => sabotage('alarm')}>
            {t('fakeAlarm')}
          </button>
          <button className="btn danger" onClick={() => sabotage('lock')}>
            {t('lockTask')}
          </button>
          <h2>{t('tagPlayer')}</h2>
          <p className="muted">{t('tagHint')}</p>
          {room.players
            .filter((p) => !p.ghost && p.id !== room.you.id && p.role !== 'impostor')
            .map((p) => (
              <button key={p.id} className="btn" onClick={() => setTagTarget(p.id)}>
                {p.name}
              </button>
            ))}
        </>
      )}

      {!room.you.ghost && (
        <div style={{ position: 'fixed', bottom: 12, left: 12, right: 12, maxWidth: 528, margin: '0 auto' }}>
          <div className="row">
            <button className="btn danger" style={{ margin: 0 }} onClick={() => callMeeting('report')}>
              {t('report')}
            </button>
            <button className="btn" style={{ margin: 0 }} onClick={() => callMeeting('emergency')}>
              {t('emergency')}
            </button>
          </div>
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
              placeholder={stationCode(room.code, 'A')}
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
        </div>
      )}
    </div>
  );
}
