import type { Lang, RoomView } from '@aul/shared';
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
  const crewWon = room.winner === 'crew';
  const title = jesterWon ? t('jesterWinTitle') : crewWon ? t('crewWin') : t('impostorWin');
  const titleClass = jesterWon ? 'win-jester' : crewWon ? 'win-crew' : 'win-impostor';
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
              : 'winEqual';

  return (
    <div className="center">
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
              {p.role === 'impostor' && <span className="badge impostor">{lang === 'de' ? 'Verräter' : 'Impostor'}</span>}
              {p.role === 'jester' && <span className="badge jester">{t('roleBadgeJester')}</span>}
              {p.role === 'crew' && p.special === 'doctor' && <span className="badge">{t('roleBadgeDoctor')}</span>}
              {p.role === 'crew' && p.special === 'sheriff' && <span className="badge">{t('roleBadgeSheriff')}</span>}
              {p.role === 'crew' && p.special === 'scientist' && <span className="badge">{t('roleBadgeScientist')}</span>}
              {p.role === 'crew' && p.special === 'guard' && <span className="badge">{t('roleBadgeGuard')}</span>}
              {p.role === 'crew' && !p.special && <span className="badge">Crew</span>}
            </li>
          ))}
        </ul>
      </div>

      <p className="center muted">{t('waitingForHost')}</p>
      <button className="btn ghostbtn" onClick={onLeave}>
        {t('backHome')}
      </button>
    </div>
  );
}
