import { useEffect, useState } from 'react';
import type { Lang } from '@aul/shared';
import { STATIONS, stationCode } from '@aul/shared';
import QRCode from 'qrcode';

type T = (key: string) => string;

const LABELS: Record<Lang, T> = {
  en: ((key: string) => (key === 'qrSheetHint' ? 'Print these codes and place them around the play area. Each code belongs to a station.' : key)) as T,
  de: ((key: string) => (key === 'qrSheetHint' ? 'Drucke diese Codes und verteile sie im Spielgebiet. Jeder Code gehoert zu einer Station.' : key)) as T,
};

export default function QrSheet({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const [code, setCode] = useState('');
  const [cells, setCells] = useState<{ label: string; dataUrl: string; payload: string }[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setCode((params.get('code') ?? '').toUpperCase());
  }, []);

  useEffect(() => {
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      setCells([]);
      return;
    }
    let cancelled = false;
    Promise.all(
      STATIONS.map(async (station) => {
        const payload = stationCode(code, station.id);
        const dataUrl = await QRCode.toDataURL(payload, { width: 320, margin: 2 });
        return { label: station.label, dataUrl, payload };
      }),
    ).then((result) => {
      if (!cancelled) setCells(result);
    });
    return () => {
      cancelled = true;
    };
  }, [code]);

  return (
    <div className="app">
      <div className="no-print">
        <div className="row">
          <h1 className="spacer">QR codes</h1>
          <button className="btn ghostbtn" style={{ width: 'auto', padding: '8px 14px' }} onClick={() => setLang(lang === 'en' ? 'de' : 'en')}>
            {lang.toUpperCase()}
          </button>
        </div>
        <div className="panel">
          <label className="muted">Room code</label>
          <input
            className="input"
            value={code}
            maxLength={4}
            style={{ textTransform: 'uppercase', fontSize: '1.4rem', letterSpacing: '0.3em' }}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <p className="muted">{LABELS[lang]('qrSheetHint')}</p>
          {cells.length > 0 && (
            <button className="btn primary" onClick={() => window.print()}>
              Print
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}>
        {cells.map((cell) => (
          <div key={cell.label} className="panel qr-cell center">
            <div className="qr-label" style={{ fontSize: '2rem', fontWeight: 900 }}>{cell.label}</div>
            <img src={cell.dataUrl} alt={`Station ${cell.label}`} style={{ width: '100%' }} />
            <div className="muted qr-label">{cell.payload}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
