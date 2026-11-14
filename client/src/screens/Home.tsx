import { useState } from 'react';
import type { Lang } from '@aul/shared';
import { socket } from '../socket';
import type { Notify } from '../App';

type T = (key: string) => string;

export default function Home({
  t,
  lang,
  setLang,
  notify,
  disconnected,
}: {
  t: T;
  lang: Lang;
  setLang: (l: Lang) => void;
  notify: Notify;
  disconnected: boolean;
}) {
  const [name, setName] = useState(localStorage.getItem('aul-name') ?? '');
  const [code, setCode] = useState(() => new URLSearchParams(window.location.search).get('room')?.toUpperCase() ?? '');

  const saveName = () => localStorage.setItem('aul-name', name.trim());

  const errText = (error?: string) => {
    const key = `err_${error ?? ''}`;
    const translated = t(key);
    return translated === key ? t('err_default') : translated;
  };

  const create = () => {
    if (!name.trim()) return notify(t('yourName'));
    saveName();
    socket.emit('room:create', name.trim(), (res: { ok: boolean; error?: string }) => {
      if (!res.ok) notify(errText(res.error));
    });
  };

  const join = () => {
    if (!name.trim()) return notify(t('yourName'));
    if (!code.trim()) return notify(t('roomCode'));
    saveName();
    socket.emit('room:join', code.trim().toUpperCase(), name.trim(), (res: { ok: boolean; error?: string }) => {
      if (!res.ok) notify(errText(res.error));
    });
  };

  return (
    <div>
      <h1 className="center">{t('appName')}</h1>
      <p className="center muted">{t('tagline')}</p>

      <div className="row" style={{ justifyContent: 'center' }}>
        <a className="btn ghostbtn" style={{ width: 'auto', padding: '8px 14px' }} href="/qr-sheet" target="_blank" rel="noreferrer">
          {t('qrSheet')}
        </a>
      </div>

      <div className="panel">
        <label className="muted">{t('yourName')}</label>
        <input className="input" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
        <div className="row">
          <span className="muted">{t('language')}</span>
          <div className="spacer" />
          <button className="btn ghostbtn" style={{ width: 'auto', padding: '8px 14px' }} onClick={() => setLang(lang === 'en' ? 'de' : 'en')}>
            {lang === 'en' ? 'EN -> DE' : 'DE -> EN'}
          </button>
        </div>
      </div>

      <button className="btn primary" onClick={create}>
        {t('createRoom')}
      </button>

      <div className="panel">
        <label className="muted">{t('roomCode')}</label>
        <input
          className="input"
          value={code}
          maxLength={4}
          autoCapitalize="characters"
          style={{ textTransform: 'uppercase', fontSize: '1.4rem', letterSpacing: '0.3em' }}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <button className="btn info" onClick={join}>
          {t('joinRoom')}
        </button>
      </div>

      {disconnected && <p className="center muted">{t('disconnected')}</p>}
    </div>
  );
}
