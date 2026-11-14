import { useMemo } from 'react';
import type { Lang, RoomView } from '@aul/shared';
import { stationLabel } from '@aul/shared';
import Crewmate from '../components/Crewmate';

type T = (key: string) => string;

export default function GameOver({
  t,
  room,
  lang,
  onLeave,
}: {
  t: T;
  room: RoomView;
  lang: Lang;
  onLeave: () => void;
}) {
  const jesterWon = room.winner === 'jester';
  const executionerWon = room.winner === 'executioner';
  const crewWon = room.winner === 'crew';
  const title = jesterWon
    ? t('jesterWinTitle')
    : executionerWon
      ? t('executionerWinTitle')
      : crewWon
        ? t('crewWin')
        : t('impostorWin');
  const titleClass = jesterWon ? 'win-jester' : executionerWon ? 'win-jester' : crewWon ? 'win-crew' : 'win-impostor';
  const reasonKey =
    room.winReason === 'tasks'
      ? 'winTasks'
      : room.winReason === 'ejected'
        ? 'winEjected'
        : room.winReason === 'timer'
          ? 'winTimer'
          : room.winReason === 'shot'
            ? 'winShot'
            : room.winReason === 'jester_voted'
              ? 'winJester'
              : room.winReason === 'executioner_target'
                ? 'winExecutioner'
                : 'winEqual';

  const confetti = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: (i * 37 + 13) % 100,
        delay: (i % 12) * 0.35,
        duration: 2.6 + ((i * 7) % 18) / 10,
        color: ['#c51111', '#132ed2', '#11802d', '#ed54ba', '#f07d0d', '#f5f557'][i % 6],
        size: 7 + (i % 4) * 3,
      })),
    [],
  );

  const statLine = (s: RoomView['stats'][number]) => {
    const station = s.stationId ? stationLabel(room.settings, s.stationId) : '';
    if (s.type === 'tag') return t('statTag').replace('{by}', s.by).replace('{target}', s.target).replace('{station}', station);
    if (s.type === 'shot_hit') return t('statShotHit').replace('{by}', s.by).replace('{target}', s.target);
    if (s.type === 'shot_miss') return t('statShotMiss').replace('{by}', s.by).replace('{target}', s.target);
    if (s.type === 'eject') return t('statEject').replace('{target}', s.target);
    if (s.type === 'noisemaker') return t('statNoisemaker').replace('{target}', s.target).replace('{station}', station);
    return '';
  };

  return (
    <div className="center">
      <div className="confetti" aria-hidden>
        {confetti.map((c, i) => (
          <span
            key={i}
            style={{
              left: `${c.left}%`,
              background: c.color,
              width: c.size,
              height: c.size * 1.6,
              animationDelay: `${c.delay}s`,
              animationDuration: `${c.duration}s`,
            }}
          />
        ))}
      </div>
      <div className={`big-title ${titleClass}`}>{title}</div>
      <p className="muted">{t(reasonKey)}</p>
      <div className="gameover-crew">
        {room.players.map((p) => (
          <Crewmate key={p.id} color={p.color} ghost={p.ghost} size={40} float={p.ghost} walk={!p.ghost} />
        ))}
      </div>

      <div className="panel">
        <ul className="player-list">
          {room.players.map((p) => (
            <li key={p.id} style={{ justifyContent: 'center' }}>
              <Crewmate color={p.color} ghost={p.ghost} size={26} />
              <span>{p.name}</span>
              {p.role === 'impostor' && <span className="badge impostor">{lang === 'de' ? 'Verr\u00e4ter' : 'Impostor'}</span>}
              {p.role === 'jester' && <span className="badge jester">{t('roleBadgeJester')}</span>}
              {p.role === 'executioner' && <span className="badge jester">{t('roleBadgeExecutioner')}</span>}
              {p.role === 'crew' && p.special === 'doctor' && <span className="badge">{t('roleBadgeDoctor')}</span>}
              {p.role === 'crew' && p.special === 'sheriff' && <span className="badge">{t('roleBadgeSheriff')}</span>}
              {p.role === 'crew' && p.special === 'scientist' && <span className="badge">{t('roleBadgeScientist')}</span>}
              {p.role === 'crew' && p.special === 'guard' && <span className="badge">{t('roleBadgeGuard')}</span>}
              {p.role === 'crew' && p.special === 'engineer' && <span className="badge">{t('roleBadgeEngineer')}</span>}
              {p.role === 'crew' && p.special === 'noisemaker' && <span className="badge">{t('roleBadgeNoisemaker')}</span>}
              {p.role === 'crew' && !p.special && <span className="badge">Crew</span>}
            </li>
          ))}
        </ul>
      </div>

      {room.stats.length > 0 && (
        <div className="panel">
          <h2>{t('statsTitle')}</h2>
          <ul className="stats-list">
            {room.stats.map((s, i) => (
              <li key={i}>{statLine(s)}</li>
            ))}
          </ul>
        </div>
      )}
      {room.stats.length === 0 && <p className="muted">{t('statsEmpty')}</p>}

      <p className="center muted">{t('waitingForHost')}</p>
      <button className="btn ghostbtn" onClick={onLeave}>
        {t('backHome')}
      </button>
    </div>
  );
}
