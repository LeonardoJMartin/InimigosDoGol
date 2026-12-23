import { useEffect, useState, useRef } from 'react';
import { Navigate } from 'react-router-dom';
import type { Composition, CountField, Goal, LiveMatch, PlayerCount, Side, TeamNames } from '@idg/shared';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { api, message } from '../management/api';
import { defaultTeamNames } from '../lib/team-names';

const sides = ['A', 'B'] as const;
const opposite = (side: Side): Side => side === 'A' ? 'B' : 'A';
export const countScore = (counts: PlayerCount[], side: Side) => counts.reduce((sum, row) => sum + (row.side === side ? row.goals : row.ownGoals), 0);
const teamSum = (counts: PlayerCount[], side: Side, field: CountField) => counts.filter((row) => row.side === side).reduce((sum, row) => sum + row[field], 0);
const empty = (side: Side, player: number): PlayerCount => ({ side, player, goals: 0, assists: 0, ownGoals: 0 });
export function adjustCount(counts: PlayerCount[], side: Side, player: number, field: CountField, delta: number) {
  const row = counts.find((entry) => entry.side === side && entry.player === player) ?? empty(side, player);
  return [...counts.filter((entry) => entry !== row), { ...row, [field]: row[field] + delta }].filter((row) => row.goals || row.assists || row.ownGoals);
}
export function fromGoals(goals: Goal[]): PlayerCount[] {
  let counts: PlayerCount[] = [];
  for (const goal of goals) {
    if (goal.author) counts = adjustCount(counts, goal.own ? opposite(goal.side) : goal.side, goal.author, goal.own ? 'ownGoals' : 'goals', 1);
    if (goal.assist !== null) counts = adjustCount(counts, goal.side, goal.assist, 'assists', 1);
  }
  return counts;
}
export function countsFit(counts: PlayerCount[], score: Record<Side, number>, complete: boolean) {
  return counts.every((row) => row.goals >= 0 && row.assists >= 0 && row.ownGoals >= 0) && sides.every((side) => {
    const allocated = countScore(counts, side);
    const regular = complete ? teamSum(counts, side, 'goals') : score[side] - teamSum(counts, opposite(side), 'ownGoals');
    return allocated <= score[side] && (!complete || allocated === score[side]) &&
      teamSum(counts, side, 'assists') <= regular && counts.filter((row) => row.side === side).every((row) => row.goals + row.assists <= regular);
  });
}
const fields: { field: CountField; label: string }[] = [{ field: 'goals', label: 'Gols' }, { field: 'assists', label: 'Assistências' }, { field: 'ownGoals', label: 'Gols contra' }];
type Roster = LiveMatch['players'];

export function GoalCounter({ composition, counts, players, names = defaultTeamNames, score, onAdjust, pending = false }: {
  composition: Composition; counts: PlayerCount[]; players: Roster; names?: TeamNames; score?: Record<Side, number>;
  onAdjust?: (side: Side, player: number, field: CountField, delta: 1 | -1) => void; pending?: boolean;
}) {
  function canAdjust(side: Side, player: number, field: CountField, delta: number) {
    if (score && delta === -1) return (counts.find((row) => row.side === side && row.player === player)?.[field] ?? 0) > 0;
    const next = adjustCount(counts, side, player, field, delta);
    const limit = score ?? { A: countScore(next, 'A'), B: countScore(next, 'B') };
    return limit.A <= 200 && limit.B <= 200 && countsFit(next, limit, !score);
  }
  return <div className="counter-teams">{sides.map((side) => <section className="counter-team" key={side}>
    <h3>{names[side]}</h3>
    <p className="muted">{countScore(counts, side)}{score ? ' / ' + score[side] : ''} gols no placar · {teamSum(counts, side, 'assists')} assistências</p>
    <div className="counter-grid">
      <span>Jogador</span>{fields.map(({ label }) => <span key={label}>{label}</span>)}
      {composition[side].players.map((id) => {
        const player = players.find((p) => p.id === id);
        const name = player?.nickname || player?.name || '#' + id;
        const row = counts.find((entry) => entry.side === side && entry.player === id) ?? empty(side, id);
        return <div className="counter-player" key={id}>
          <strong>{name}</strong>
          {fields.map(({ field, label }) => <div className="counter-step" key={field}>
            {onAdjust && <Button variant="outline" disabled={pending || !canAdjust(side, id, field, -1)} aria-label={'Diminuir ' + label.toLowerCase() + ' de ' + name + ' (' + names[side] + ')'} onClick={() => onAdjust(side, id, field, -1)}>−</Button>}
            <span aria-label={label + ' de ' + name}>{row[field]}</span>
            {onAdjust && <Button variant="outline" disabled={pending || !canAdjust(side, id, field, 1)} aria-label={'Aumentar ' + label.toLowerCase() + ' de ' + name + ' (' + names[side] + ')'} onClick={() => onAdjust(side, id, field, 1)}>+</Button>}
          </div>)}
        </div>;
      })}
    </div>
  </section>)}</div>;
}

export function useLiveMatches(admin = false) {
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState(false);
  const sequence = useRef(0);
  const changing = useRef(false);
  const path = admin ? 'admin/live' : 'public/live';
  useEffect(() => {
    let active = true;
    function refresh() {
      if (changing.current) return;
      const request = ++sequence.current;
      void api<LiveMatch[]>(path).then((data) => {
        if (active && request === sequence.current) { setMatches(data); setError(''); setLoaded(true); }
      }).catch((failure: unknown) => { if (active && request === sequence.current) setError(message(failure)); });
    }
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('live-updated', refresh);
    const timer = window.setInterval(refresh, 3000);
    return () => { active = false; window.removeEventListener('focus', refresh); window.removeEventListener('live-updated', refresh); window.clearInterval(timer); };
  }, [path]);
  async function adjust(id: number, side: Side, player: number, field: CountField, delta: 1 | -1) {
    if (!admin || changing.current) return;
    changing.current = true; ++sequence.current; setPending(true); setError('');
    try {
      const match = await api<LiveMatch>('admin/live/' + id, 'POST', { side, player, field, delta });
      setMatches((current) => current.map((entry) => entry.id === id ? match : entry));
    } catch (failure) { setError(message(failure)); }
    finally { changing.current = false; setPending(false); }
  }
  return { matches, error, pending, adjust, loaded };
}
export function LivePage({ live, admin = false }: { live: ReturnType<typeof useLiveMatches>; admin?: boolean }) {
  if (live.loaded && !live.matches.length) return <Navigate to="/" replace />;
  if (!live.loaded && !live.error) return <p role="status">Carregando placar.</p>;
  return <><h1 className="page-title">Placar ao vivo</h1><p className="page-description">{admin ? 'Registre os gols antes das assistências. Para corrigir, diminua primeiro as assistências quando necessário.' : 'Acompanhe os gols e as assistências registrados pela gestão.'}</p>
    {live.error && <p role="alert" className="form-error">{live.error}</p>}
    <div className="public-stack">{live.matches.map((match) => <Card className="management-card" key={match.id}>
      <h2>{match.date.split('-').reverse().join('/')}</h2>
      <div className="public-score"><span>{defaultTeamNames.A}</span><strong>{countScore(match.counts, 'A')} × {countScore(match.counts, 'B')}</strong><span>{defaultTeamNames.B}</span></div>
      <GoalCounter composition={match.composition} counts={match.counts} players={match.players} pending={live.pending}
        onAdjust={admin ? (side, player, field, delta) => void live.adjust(match.id, side, player, field, delta) : undefined} />
      <p className="muted">Placar provisório até o registro do resultado final.</p>
    </Card>)}</div></>;
}
