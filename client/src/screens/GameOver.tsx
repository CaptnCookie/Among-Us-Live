import type { Lang, RoomView } from '@aul/shared';
import { socket } from '../socket';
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
  const crewWon = room.winner === 'crew';
  const reasonKey =
    room.winReason === 'tasks'
      ? 'winTasks'
      : room.winReason === 'ejected'
        ? 'winEjected'
        : room.winReason === 'timer'
          ? 'winTimer'
          : 'winEqual';

  const again = () => {
    socket.emit('game:start', () => {});
  };

  return (
    <div className="center">
      <div className={`big-title ${crewWon ? 'win-crew' : 'win-impostor'}`}>
        {crewWon ? t('crewWin') : t('impostorWin')}
      </div>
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
              {p.role === 'crew' && <span className="badge">{lang === 'de' ? 'Crew' : 'Crew'}</span>}
            </li>
          ))}
        </ul>
      </div>

      {room.you.id === room.hostId && (
        <button className="btn primary" onClick={again}>
          {t('playAgain')}
        </button>
      )}
      <button className="btn ghostbtn" onClick={onLeave}>
        {t('backHome')}
      </button>
    </div>
  );
}
