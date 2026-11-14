import { useEffect, useState } from 'react';
import type { Lang, RoomView } from '@aul/shared';
import { socket } from '../socket';
import type { Notify } from '../App';

type T = (key: string) => string;

function Countdown({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const remaining = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return <strong>{remaining}s</strong>;
}

export default function Meeting({
  t,
  room,
  lang,
  notify,
}: {
  t: T;
  room: RoomView;
  lang: Lang;
  notify: Notify;
}) {
  const meeting = room.meeting;
  const isVoting = room.phase === 'voting';
  const title = meeting
    ? meeting.reason === 'report'
      ? t('meetingReport')
      : meeting.reason === 'emergency'
        ? t('meetingEmergency')
        : meeting.reason === 'shot'
          ? t('meetingShot')
          : t('meetingTag')
    : '';

  const vote = (targetId: string | null) => {
    socket.emit('meeting:vote', targetId, (res: { ok: boolean; error?: string }) => {
      if (!res.ok) {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const skipDiscussion = () => {
    socket.emit('meeting:skipDiscussion', (res: { ok: boolean; error?: string }) => {
      if (!res.ok) {
        const key = `err_${res.error ?? ''}`;
        notify(t(key) === key ? t('err_default') : t(key));
      }
    });
  };

  const lastResult = room.voteResult;
  const myVotePending = isVoting && room.you.canVote && !(meeting?.votedPlayerIds.includes(room.you.id));

  return (
    <div>
      <h1 className="center">{title}</h1>

      {lastResult && !isVoting && room.phase === 'meeting' && (
        <div className="panel center">
          {lastResult.ejected ? (
            <p>
              <strong>{room.players.find((p) => p.id === lastResult.ejected)?.name}</strong>{' '}
              {lastResult.ejectedRole
                ? lastResult.ejectedRole === 'impostor'
                  ? t('roleHintImpostor')
                  : lastResult.ejectedRole === 'jester'
                    ? t('roleHintJester')
                    : lastResult.ejectedRole === 'executioner'
                      ? t('roleHintExecutioner')
                      : t('roleHintNotImpostor')
                : t('ejected')}
            </p>
          ) : (
            <p>{t('noEjection')}</p>
          )}
          {lastResult.tally.length > 0 && (
            <ul className="player-list" style={{ textAlign: 'left' }}>
              {lastResult.tally.map((entry) => (
                <li key={entry.playerId ?? 'skip'}>
                  <span>{entry.playerId ? room.players.find((p) => p.id === entry.playerId)?.name ?? '?' : t('tallySkip')}</span>
                  <div className="spacer" />
                  <strong>{entry.count}</strong>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!isVoting && (
        <div className="panel center">
          <h2>{t('discuss')}</h2>
          {meeting?.discussionEndsAt && <p>{t('voteNow')}: <Countdown endsAt={meeting.discussionEndsAt} /></p>}
          {!room.you.ghost && (
            <button className="btn info" onClick={skipDiscussion}>
              {t('voteNow')}
            </button>
          )}
        </div>
      )}

      {isVoting && (
        <div className="panel">
          <h2 className="center">{t('vote')}</h2>
          {meeting?.votingEndsAt && <p className="center">{t('vote')}: <Countdown endsAt={meeting.votingEndsAt} /></p>}
          {room.you.canVote ? (
            myVotePending ? (
              <>
                {room.players
                  .filter((p) => !p.ghost)
                  .map((p) => (
                    <button key={p.id} className="btn vote-btn" onClick={() => vote(p.id)}>
                      {p.name}
                    </button>
                  ))}
                <button className="btn ghostbtn" onClick={() => vote(null)}>
                  {t('skipVote')}
                </button>
              </>
            ) : (
              <p className="center muted">{t('voted')}</p>
            )
          ) : (
            <p className="center muted">{t('ghostMode')}</p>
          )}
        </div>
      )}
    </div>
  );
}
