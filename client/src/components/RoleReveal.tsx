import { useEffect } from 'react';
import Crewmate from './Crewmate';

export default function RoleReveal({
  isImpostor,
  color,
  title,
  goal,
  onDone,
}: {
  isImpostor: boolean;
  color: number;
  title: string;
  goal: string;
  onDone: () => void;
}) {
  useEffect(() => {
    const id = setTimeout(onDone, 4500);
    return () => clearTimeout(id);
  }, [onDone]);

  return (
    <div className={`overlay reveal ${isImpostor ? 'reveal-impostor' : 'reveal-crew'}`} onClick={onDone}>
      <div className="reveal-inner">
        <div className="reveal-crewmate pop-in">
          <Crewmate color={color} size={110} float />
        </div>
        <div className={`reveal-title ${isImpostor ? 'title-impostor' : 'title-crew'}`}>{title}</div>
        <div className="reveal-goal">{goal}</div>
        <div className="reveal-hint">…</div>
      </div>
    </div>
  );
}
