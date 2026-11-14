import { useEffect, useRef } from 'react';

export default function MeetingBanner({ text, urgent, onDone }: { text: string; urgent: boolean; onDone: () => void }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const id = setTimeout(() => onDoneRef.current(), 2400);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className="overlay meeting-banner-overlay" onClick={onDone}>
      <div className={`meeting-banner ${urgent ? 'banner-danger' : 'banner-warn'}`}>
        {text.toUpperCase()}
      </div>
    </div>
  );
}
