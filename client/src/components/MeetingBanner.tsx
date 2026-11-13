import { useEffect } from 'react';

export default function MeetingBanner({ text, urgent, onDone }: { text: string; urgent: boolean; onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, 2400);
    return () => clearTimeout(id);
  }, [onDone]);

  return (
    <div className="overlay meeting-banner-overlay" onClick={onDone}>
      <div className={`meeting-banner ${urgent ? 'banner-danger' : 'banner-warn'}`}>
        {text.toUpperCase()}
      </div>
    </div>
  );
}
