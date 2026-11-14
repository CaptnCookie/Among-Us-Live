import { useEffect, useState } from 'react';
import type { Lang, RoomView } from '@aul/shared';
import QRCode from 'qrcode';
import Crewmate from '../components/Crewmate';

type T = (key: string) => string;

export default function Lobby({
  t,
  room,
  lang,
  setLang,
  onLeave,
}: {
  t: T;
  room: RoomView;
  lang: Lang;
  setLang: (l: Lang) => void;
  onLeave: () => void;
}) {
  const [joinQr, setJoinQr] = useState<string | null>(null);

  useEffect(() => {
    const url = `${window.location.origin}/?room=${room.code}`;
    QRCode.toDataURL(url, { width: 160, margin: 1 })
      .then(setJoinQr)
      .catch(() => setJoinQr(null));
  }, [room.code]);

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
        <a className="btn info" href={`/qr-sheet?code=${room.code}`} target="_blank" rel="noreferrer">
          {t('qrSheet')}
        </a>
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
            {!p.connected && <span className="badge">offline</span>}
          </li>
        ))}
      </ul>

      <p className="center muted">{t('waitingForHost')}</p>
    </div>
  );
}
