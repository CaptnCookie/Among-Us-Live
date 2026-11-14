import { useEffect, useRef, useState } from 'react';
import Crewmate from './Crewmate';

export default function Ejection({
  name,
  color,
  text,
  onDone,
}: {
  name: string;
  color: number;
  text: string;
  onDone: () => void;
}) {
  const [shown, setShown] = useState(0);
  const full = `${name} ${text}`.toUpperCase();
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const type = setInterval(() => setShown((n) => n + 1), 70);
    const done = setTimeout(() => onDoneRef.current(), 4200);
    return () => {
      clearInterval(type);
      clearTimeout(done);
    };
  }, []);

  return (
    <div className="overlay eject" onClick={onDone}>
      <div className="eject-track">
        <div className="eject-crewmate">
          <Crewmate color={color} size={90} float />
        </div>
      </div>
      <div className="eject-text">
        {full.slice(0, shown)}
        <span className="caret">_</span>
      </div>
    </div>
  );
}
