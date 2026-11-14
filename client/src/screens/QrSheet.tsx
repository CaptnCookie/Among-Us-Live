import { useEffect, useState } from 'react';
import type { Lang } from '@aul/shared';
import { STATIONS, stationCode } from '@aul/shared';
import { TASK_PACK, COOP_TASK_PACK } from '@aul/shared/tasks';
import QRCode from 'qrcode';

type T = (key: string) => string;

const LABELS: Record<Lang, T> = {
  en: ((key: string) =>
    key === 'qrSheetHint'
      ? 'Print these codes and place them around the play area. Each code belongs to a station.'
      : key === 'qrStationTasks'
        ? 'Tasks at this station:'
        : key === 'qrCoopMark'
          ? 'Team task (2 players)'
          : key === 'qrCustomHint'
            ? 'Custom tasks are distributed randomly across stations.'
            : key) as T,
  de: ((key: string) =>
    key === 'qrSheetHint'
      ? 'Drucke diese Codes und verteile sie im Spielgebiet. Jeder Code gehört zu einer Station.'
      : key === 'qrStationTasks'
        ? 'Aufgaben an dieser Station:'
        : key === 'qrCoopMark'
          ? 'Team-Aufgabe (2 Spieler)'
          : key === 'qrCustomHint'
            ? 'Eigene Aufgaben werden zufällig auf die Stationen verteilt.'
            : key) as T,
};

type SheetTask = { text: Record<Lang, string>; coop: boolean };

export default function QrSheet({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const [cells, setCells] = useState<{ label: string; dataUrl: string; payload: string; tasks: SheetTask[] }[]>([]);

  useEffect(() => {
    let cancelled = false;
    let customNames: string[] = [];
    try {
      customNames = JSON.parse(localStorage.getItem('aul-station-names') ?? '[]');
    } catch {}
    const stationTasks = new Map<string, SheetTask[]>();
    const add = (stationId: string, task: SheetTask) => {
      const list = stationTasks.get(stationId) ?? [];
      list.push(task);
      stationTasks.set(stationId, list);
    };
    TASK_PACK.forEach((tpl, i) => {
      add(STATIONS[i % STATIONS.length].id, { text: tpl.text, coop: false });
    });
    COOP_TASK_PACK.forEach((tpl, i) => {
      add(STATIONS[i % STATIONS.length].id, { text: tpl.text, coop: true });
    });
    Promise.all(
      STATIONS.map(async (station, i) => {
        const payload = stationCode(station.id);
        const dataUrl = await QRCode.toDataURL(payload, { width: 320, margin: 2 });
        const custom = (customNames[i] ?? '').trim();
        return { label: custom ? `${custom} (${station.label})` : station.label, dataUrl, payload, tasks: stationTasks.get(station.id) ?? [] };
      }),
    ).then((result) => {
      if (!cancelled) setCells(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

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
          <p className="muted">{LABELS[lang]('qrSheetHint')}</p>
          <p className="muted">{LABELS[lang]('qrCustomHint')}</p>
          {cells.length > 0 && (
            <button className="btn primary" onClick={() => window.print()}>
              Print
            </button>
          )}
        </div>
      </div>

      <div className="qr-grid">
        {cells.map((cell) => (
          <div key={cell.label} className="panel qr-cell">
            <div className="qr-label" style={{ fontSize: '2rem', fontWeight: 900, textAlign: 'center' }}>{cell.label}</div>
            <img src={cell.dataUrl} alt={`Station ${cell.label}`} style={{ width: '60%', display: 'block', margin: '0 auto' }} />
            <div className="muted qr-label" style={{ textAlign: 'center' }}>{cell.payload}</div>
            {cell.tasks.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontWeight: 700 }}>{LABELS[lang]('qrStationTasks')}</div>
                <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
                  {cell.tasks.map((task, i) => (
                    <li key={i}>
                      {task.text[lang]}
                      {task.coop && <span className="muted"> 👥 {LABELS[lang]('qrCoopMark')}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
