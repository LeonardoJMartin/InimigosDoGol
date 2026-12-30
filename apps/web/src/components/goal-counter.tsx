import { useEffect, useState, useRef } from 'react';
import { Navigate } from 'react-router-dom';
import type { Composition, CountField, LiveChange, LiveMatch, PlayerCount, Side, TeamNames } from '@idg/shared';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { api, message, poll } from '../management/api';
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

export function GoalCounter({ composition, counts, players, names = defaultTeamNames, score, onAdjust, pending = false, reduceOnly = false }: {
  composition: Composition; counts: PlayerCount[]; players: Roster; names?: TeamNames; score?: Record<Side, number>;
  onAdjust?: (side: Side, player: number, field: CountField, delta: 1 | -1) => void; pending?: boolean; reduceOnly?: boolean;
}) {
  const namesById = new Map(players.map((p) => [p.id, p.nickname || p.name]));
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
        const label = namesById.get(id);
        const duplicate = composition[side].players.some((other) => other !== id && namesById.get(other) === label);
        const name = !label ? '#' + id : duplicate ? label + ' · #' + id : label;
        const row = counts.find((entry) => entry.side === side && entry.player === id) ?? empty(side, id);
        return <div className="counter-player" key={id}>
          <strong>{name}</strong>
          {fields.map(({ field, label }) => <div className="counter-step" key={field} data-label={label}>
            {onAdjust && <Button variant="outline" disabled={pending || !canAdjust(side, id, field, -1)} aria-label={'Diminuir ' + label.toLowerCase() + ' de ' + name + ' (' + names[side] + ')'} onClick={() => onAdjust(side, id, field, -1)}>−</Button>}
            <span aria-label={label + ' de ' + name}>{row[field]}</span>
            {onAdjust && !reduceOnly && <Button variant="outline" disabled={pending || !canAdjust(side, id, field, 1)} aria-label={'Aumentar ' + label.toLowerCase() + ' de ' + name + ' (' + names[side] + ')'} onClick={() => onAdjust(side, id, field, 1)}>+</Button>}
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
  const [checking, setChecking] = useState(false);
  const [warning, setWarning] = useState('');
  const path = admin ? 'admin/live' : 'public/live';
  const [updated, setUpdated] = useState<Date>();
  useEffect(() => poll(3000, async (signal) => {
    if (changing.current) return;
    const request = sequence.current;
    try {
      const data = await api<LiveMatch[]>(path, 'GET', undefined, signal);
      if (!signal.aborted && request === sequence.current) {
        setMatches(data); setChecking(false); setError(''); setLoaded(true); setUpdated(new Date());
      }
    } catch (failure) {
      if (request === sequence.current && signal.reason?.name !== 'AbortError') {
        setError(signal.aborted ? 'O placar demorou a responder. Tentando novamente…' : message(failure));
      }
    }
  }, 'live-updated'), [path]);
  async function adjust({ id, revision, liveRevision }: LiveMatch, side: Side, player: number, field: CountField, delta: 1 | -1) {
    if (!admin || checking || changing.current) return;
    changing.current = true; ++sequence.current; setPending(true); setError(''); setWarning('');
    try {
      const change: LiveChange = { actionId: crypto.randomUUID(), revision, liveRevision, side, player, field, delta };
      const send = () => api<LiveMatch>('admin/live/' + id, 'POST', change, AbortSignal.timeout(10000));
      const match = await send().catch((failure: unknown) => {
        // Uma resposta perdida pode corresponder a uma ação já gravada.
        if (failure instanceof TypeError || (failure instanceof DOMException && failure.name === 'TimeoutError')) return send();
        throw failure;
      });
      setUpdated(new Date());
      setMatches((current) => current.map((entry) => entry.id === id ? match : entry));
    } catch (failure) {
      setWarning('Não foi possível confirmar o lançamento. Confira os totais atualizados antes de repetir. ' + message(failure));
      setChecking(true);
      changing.current = false;
      window.dispatchEvent(new Event('live-updated'));
    }
    finally { changing.current = false; setPending(false); }
  }
  return { matches, error, warning, pending: pending || checking, adjust, loaded, updated };
}
export function LivePage({ live, admin = false }: { live: ReturnType<typeof useLiveMatches>; admin?: boolean }) {
  if (live.loaded && !live.matches.length) return <Navigate to="/" replace />;
  if (!live.loaded && !live.error) return <p role="status">Carregando placar.</p>;
  return <><h1 className="page-title">Placar ao vivo</h1><p className="page-description">{admin ? 'Registre os gols antes das assistências. Para corrigir, diminua primeiro as assistências quando necessário.' : 'Acompanhe os gols e as assistências registrados pela gestão.'}</p>
    {live.updated && <p className="muted">Última atualização às {live.updated.toLocaleTimeString('pt-BR')}</p>}
    {live.error && <p role="alert" className="form-error">{live.error}</p>}
    {live.warning && <p role="alert" className="form-error">{live.warning}</p>}
    <div className="public-stack">{live.matches.map((match) => <Card className="management-card" key={match.id}>
      <h2>{match.date.split('-').reverse().join('/')}</h2>
      <div className="public-score"><span>{defaultTeamNames.A}</span><strong>{countScore(match.counts, 'A')} × {countScore(match.counts, 'B')}</strong><span>{defaultTeamNames.B}</span></div>
      <GoalCounter composition={match.composition} counts={match.counts} players={match.players} pending={live.pending}
        onAdjust={admin ? (side, player, field, delta) => void live.adjust(match, side, player, field, delta) : undefined} />
      <p className="muted">Placar provisório até o registro do resultado final.</p>
    </Card>)}</div></>;
}
