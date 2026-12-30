import { useState } from 'react';
import type { Composition, Goal, Match, Participation, Player, Result, Side } from '@idg/shared';
import { Button } from '../components/ui/button';
import { CompositionEditor, sides } from './composition';
import { playerName } from './players';
import { defaultTeamNames, teamNamesFor } from '../lib/team-names';
import { adjustCount, countScore, countsFit, GoalCounter } from '../components/goal-counter';

function membership(composition: Composition, old: Participation[], references: Partial<Record<number, Side>> = {}): Participation[] {
  return [...new Set([...composition.A.players, ...composition.B.players])].map((player) => {
    const assigned = sides.filter((side) => composition[side].players.includes(player));
    const previous = old.find((p) => p.player === player);
    const reference = references[player] ?? previous?.reference;
    const fixed = assigned.some((side) => composition[side].mode !== 'rotation' && composition[side].keeper === player);
    return { player, sides: assigned, reference: reference && assigned.includes(reference) ? reference : assigned[0]!,
      role: fixed ? 'keeper' : 'line' };
  });
}
export function initialResult(composition: Composition): Result {
  return { teamNames: { ...defaultTeamNames }, composition: structuredClone(composition), participants: membership(composition, []),
    score: { A: 0, B: 0 }, goals: [], counts: [], keepers: [] };
}

export function importLiveResult(result: Result, match: Match): Result {
  const counts = match.liveCounts ?? [];
  const liveSource = { date: match.date, counts, liveRevision: match.liveRevision };
  if (!result.counts) return { ...result, liveSource };
  return { ...result, score: { A: countScore(counts, 'A'), B: countScore(counts, 'B') }, counts, liveSource };
}
const opposite = (side: Side): Side => side === 'A' ? 'B' : 'A';

export function unassignedResultEntries({ composition, counts, keepers }: Result) {
  return {
    counts: counts?.filter((row) => !composition[row.side].players.includes(row.player)) ?? [],
    keepers: keepers.filter((entry) => {
      const team = composition[entry.side];
      return !team.players.includes(entry.player) || (entry.full && (team.mode === 'rotation' || team.keeper !== entry.player));
    }),
  };
}

function PlayerSelect({ label, value, ids, players, onChange, emptyLabel = 'Selecionar', disabled }: {
  disabled?: boolean;
  label: string; value: number | null; ids: number[]; players: Player[]; onChange: (id: number | null) => void; emptyLabel?: string;
}) {
  return <label>{label}<select disabled={disabled} aria-label={label} value={value || ''} onChange={(event) => onChange(Number(event.target.value) || null)}>
    <option value="">{emptyLabel}</option>
    {!!value && !ids.includes(value) && <option value={value}>{playerName(players.find((p) => p.id === value), value)} (fora da escalação)</option>}
    {ids.map((id) => <option key={id} value={id}>{playerName(players.find((p) => p.id === id), id)}</option>)}
  </select></label>;
}

type KeeperHistory = { keepers: Result['keepers']; goals: Pick<Goal, 'side' | 'concededBy'>[] };

function LegacyGoals({ result, players, historicalResult, onChange }: {
  result: Result; players: Player[]; historicalResult?: KeeperHistory | null; onChange: (result: Result) => void;
}) {
  const teamNames = teamNamesFor(result);
  function update(index: number, goal: Goal) {
    onChange({ ...result, goals: result.goals.map((entry, i) => i === index ? goal : entry) });
  }
  return <>
    <p className="muted">Edite cada evento para preservar a autoria, a assistência e o goleiro que sofreu o gol.</p>
    {result.goals.map((goal, index) => {
      const team = result.composition[goal.own ? opposite(goal.side) : goal.side];
      const defendingSide = opposite(goal.side);
      const attributed = (record: KeeperHistory) => record.goals.filter((other) =>
        other.side === goal.side && other.concededBy === goal.concededBy).length;
      const preserve = historicalResult?.keepers.some((entry) =>
        !entry.full && entry.side === defendingSide && entry.player === goal.concededBy)
        && attributed(result) <= attributed(historicalResult);
      const keeper = result.composition[defendingSide].keeper;
      const keepers = [...new Set([...result.keepers.filter((entry) => entry.side === defendingSide).map((entry) => entry.player),
        ...(keeper === null ? [] : [keeper])])].filter((id) => id > 0);
      return <fieldset className="event-card" key={index}><legend>Gol {index + 1}</legend>
        <label>Time beneficiado<select disabled={preserve} value={goal.side} onChange={(e) => update(index, { ...goal, side: e.target.value as Side })}>
          {sides.map((side) => <option key={side} value={side}>{teamNames[side]}</option>)}
        </select></label>
        <label className="check-label"><input type="checkbox" checked={goal.own} onChange={(e) => update(index, {
          ...goal, own: e.target.checked, assist: e.target.checked ? null : goal.assist,
        })} />Gol contra</label>
        <PlayerSelect label="Autor do gol" value={goal.author} ids={team.players} players={players}
          onChange={(author) => update(index, { ...goal, author: author ?? 0 })} />
        {!goal.own && <PlayerSelect label="Assistência" emptyLabel="Sem assistência" value={goal.assist} players={players}
          ids={team.players.filter((id) => id !== goal.author)} onChange={(assist) => update(index, { ...goal, assist })} />}
        <PlayerSelect label="Goleiro que sofreu o gol" disabled={preserve} emptyLabel="Não informado" value={goal.concededBy}
          ids={keepers} players={players} onChange={(concededBy) => update(index, { ...goal, concededBy })} />
        <Button disabled={preserve} variant="outline" onClick={() => onChange({ ...result, goals: result.goals.filter((_, i) => i !== index) })}>Remover gol</Button>
      </fieldset>;
    })}
    <Button variant="outline" onClick={() => onChange({ ...result, goals: [...result.goals, {
      side: 'A', author: 0, assist: null, own: false, concededBy: null,
    }] })}>Adicionar gol</Button>
  </>;
}

export function ResultEditor({ result, selected, players, historicalResult, onChange }: {
  result: Result; historicalResult?: KeeperHistory | null; selected: number[]; players: Player[]; onChange: (result: Result) => void;
}) {
  const provisional = !historicalResult;
  const [removedParticipants, setRemovedParticipants] = useState<Participation[]>([]);
  const [references, setReferences] = useState<Partial<Record<number, Side>>>({});
  const teamNames = teamNamesFor(result);
  const counts = result.counts;
  const unassigned = unassignedResultEntries(result);
  const historical = result.keepers.filter((entry) => !entry.full);
  function compChange(composition: Composition) {
    const previous = [...result.participants, ...removedParticipants];
    const choices = { ...references };
    for (const participant of result.participants) {
      if (participant.sides.length === 2) choices[participant.player] = participant.reference;
    }
    const participants = membership(composition, previous, choices);
    setRemovedParticipants(previous.filter((entry) => !participants.some((participant) => participant.player === entry.player)));
    setReferences(choices);
    onChange({ ...result, composition, participants, keepers: historical });
  }
  return <div className="form-stack">
    <h3>Nomes dos times</h3>
    <div className="team-grid">{sides.map((side) => <label key={side}>Nome do {defaultTeamNames[side]}
      <input type="text" maxLength={60} placeholder={defaultTeamNames[side]} value={result.teamNames?.[side] ?? defaultTeamNames[side]}
        onChange={(e) => onChange({ ...result, teamNames: { ...defaultTeamNames, ...result.teamNames, [side]: e.target.value } })} /></label>)}</div>
    <h3>Escalação final</h3>
    <p className="muted">Marque ausências, trocas de time e o formato realmente disputado. O rodízio conta como participação.</p>
    <CompositionEditor prefix="efetivo" effective composition={result.composition} selected={selected} players={players} onChange={compChange} teamNames={teamNames} />
    <p className="muted">Goleiros fixos e de aluguel jogam a partida inteira e recebem os gols sofridos pelo time. No revezamento, todos contam como jogadores de linha.</p>
    {historical.length > 0 && !provisional && <p className="muted">Este resultado conserva as atuações parciais do registro original.</p>}
    {provisional && result.keepers.map((entry, index) => {
      if (entry.full && !unassigned.keepers.includes(entry)) return null;
      const name = entry.player ? playerName(players.find((p) => p.id === entry.player), entry.player) : 'Sem jogador';
      return <div className="event-card" key={index}>
        <p>Atuação provisória antiga · {teamNames[entry.side]} · {name}</p>
        <Button variant="outline" onClick={() => {
          if (!window.confirm('Remover esta atuação provisória de ' + name + '? O placar e os eventos serão mantidos.')) return;
          onChange({ ...result, keepers: result.keepers.filter((_, i) => i !== index) });
        }}>Remover atuação provisória</Button>
      </div>;
    })}
    {result.participants.map((entry, index) => entry.sides.length === 2 && <div className="participation-row" key={entry.player}>
      <strong>{playerName(players.find((p) => p.id === entry.player), entry.player)}</strong>
      <label>Time de referência<select value={entry.reference} onChange={(e) => onChange({ ...result, participants: result.participants.map((p, i) => i === index ? { ...p, reference: e.target.value as Side } : p) })}>
        {sides.map((side) => <option key={side} value={side}>{teamNames[side]}</option>)}</select></label>
    </div>)}
    <h3>Placar final</h3><div className="score-grid">{sides.map((side) => <label key={side}>Gols - {teamNames[side]}<input type="number" min={0} max={200} value={result.score[side]} onChange={(e) => { const value = Math.max(0, Math.min(200, Math.trunc(Number(e.target.value)))); onChange({ ...result, score: { ...result.score, [side]: value } }); }} /></label>)}</div>
    <h3>Gols e assistências</h3>
    {counts ? <>
      <p className="muted">Distribua os gols conforme o placar final. Assistências são opcionais e gols contra contam para a equipe adversária.</p>
      <GoalCounter composition={result.composition} counts={counts.filter((row) => !unassigned.counts.includes(row))} players={players} names={teamNames} score={result.score}
        onAdjust={(side, player, field, delta) => onChange({ ...result, counts: adjustCount(counts, side, player, field, delta) })} />
      {unassigned.counts.length > 0 && <fieldset className="event-card"><legend>Contadores fora da escalação</legend>
        <p className="form-error">Recoloque o jogador no time indicado ou remova seus contadores antes de finalizar.</p>
        {unassigned.counts.map((row) => <div className="row" key={row.side + ':' + row.player}>
          <p>{playerName(players.find((p) => p.id === row.player), row.player)} · {teamNames[row.side]} · {row.goals} gol(s) · {row.assists} assistência(s) · {row.ownGoals} gol(s) contra</p>
          <Button variant="outline" onClick={() => onChange({ ...result, counts: counts.filter((entry) => entry !== row) })}>Remover contadores</Button>
        </div>)}
      </fieldset>}
      {!countsFit(counts, result.score, true) && <p className="form-error">Ajuste os contadores para corresponder ao placar e às assistências válidas antes de finalizar.</p>}
    </> : <>
      {!!result.liveSource?.counts.length && <details className="info-panel" open>
        <summary>Placar ao vivo consultado</summary>
        <GoalCounter composition={result.composition} counts={result.liveSource.counts} players={players} names={teamNames} />
      </details>}
      <LegacyGoals result={result} players={players} historicalResult={historicalResult} onChange={onChange} />
    </>}
    {unassigned.keepers.length > 0 && <p className="form-error">{provisional
      ? 'Confira a escalação ou remova a atuação provisória sem jogador válido antes de finalizar.'
      : 'Preserve os goleiros do registro histórico.'}</p>}
  </div>;
}
