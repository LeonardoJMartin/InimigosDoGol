import type { Composition, Goal, KeeperAppearance, Participation, Player, Result, Side } from '@idg/shared';
import { Button } from '../components/ui/button';
import { CompositionEditor, sides } from './composition';
import { playerName } from './players';
import { defaultTeamNames, teamNamesFor } from '../lib/team-names';

function membership(composition: Composition, old: Participation[]): Participation[] {
  return [...new Set([...composition.A.players, ...composition.B.players])].map((player) => {
    const assigned = sides.filter((side) => composition[side].players.includes(player));
    const previous = old.find((p) => p.player === player);
    const fixed = assigned.some((side) => composition[side].mode !== 'rotation' && composition[side].keeper === player);
    return { player, sides: assigned, reference: previous && assigned.includes(previous.reference) ? previous.reference : assigned[0]!,
      role: fixed ? 'keeper' : previous?.role ?? 'line' };
  });
}
export function initialResult(composition: Composition): Result {
  return { teamNames: { ...defaultTeamNames }, composition: structuredClone(composition), participants: membership(composition, []), score: { A: 0, B: 0 }, goals: [], keepers: [] };
}
const opposite = (side: Side): Side => side === 'A' ? 'B' : 'A';

function PlayerSelect({ label, value, ids, players, optional = false, onChange }: { label: string; value: number | null; ids: number[]; players: Player[]; optional?: boolean; onChange: (id: number | null) => void }) {
  return <label>{label}<select aria-label={label} value={value || ''} onChange={(event) => onChange(Number(event.target.value) || null)}>
    <option value="">{optional ? 'Não informado' : 'Selecionar'}</option>
    {ids.map((id) => <option key={id} value={id}>{playerName(players.find((p) => p.id === id), id)}</option>)}
  </select></label>;
}
export function ResultEditor({ result, selected, players, onChange }: { result: Result; selected: number[]; players: Player[]; onChange: (result: Result) => void }) {
  const teamNames = teamNamesFor(result);
  function updateGoal(index: number, goal: Goal) { onChange({ ...result, goals: result.goals.map((g, i) => i === index ? goal : g) }); }
  function updateKeeper(index: number, keeper: KeeperAppearance) { onChange({ ...result, keepers: result.keepers.map((k, i) => i === index ? keeper : k) }); }
  function compChange(composition: Composition) {
    const keepers = result.keepers.filter((keeper) => composition[keeper.side].players.includes(keeper.player) &&
      (!keeper.full || (composition[keeper.side].mode !== 'rotation' && composition[keeper.side].keeper === keeper.player)));
    const participants = membership(composition, result.participants).map((entry) => ({
      ...entry, role: entry.role === 'keeper' && !entry.sides.some((side) => composition[side].keeper === entry.player) &&
        !keepers.some((keeper) => keeper.player === entry.player) ? 'line' as const : entry.role,
    }));
    const goals = result.goals.map((goal) => ({
      ...goal,
      concededBy: goal.concededBy !== null && (composition[opposite(goal.side)].keeper === goal.concededBy ||
        keepers.some((keeper) => keeper.side === opposite(goal.side) && keeper.player === goal.concededBy)) ? goal.concededBy : null,
    }));
    onChange({ ...result, composition, participants, keepers, goals });
  }
  return <div className="form-stack">
    <h3>Nomes dos times</h3>
    <div className="team-grid">{sides.map((side) => <label key={side}>Nome do {defaultTeamNames[side]}
      <input type="text" maxLength={60} placeholder={defaultTeamNames[side]} value={result.teamNames?.[side] ?? defaultTeamNames[side]}
        onChange={(e) => onChange({ ...result, teamNames: { ...defaultTeamNames, ...result.teamNames, [side]: e.target.value } })} /></label>)}</div>
    <h3>Escalação final</h3>
    <p className="muted">Marque ausências, trocas de time e o formato realmente disputado. O rodízio conta como participação.</p>
    <CompositionEditor prefix="efetivo" effective composition={result.composition} selected={selected} players={players} onChange={compChange} teamNames={teamNames} />
    {result.participants.map((entry, index) => <div className="participation-row" key={entry.player}>
      <strong>{playerName(players.find((p) => p.id === entry.player), entry.player)}</strong>
      {entry.sides.length === 2 && <label>Time de referência<select value={entry.reference} onChange={(e) => onChange({ ...result, participants: result.participants.map((p, i) => i === index ? { ...p, reference: e.target.value as Side } : p) })}>
        {sides.map((side) => <option key={side} value={side}>{teamNames[side]}</option>)}</select></label>}
      <label>Função predominante<select value={entry.role} onChange={(e) => onChange({ ...result, participants: result.participants.map((p, i) => i === index ? { ...p, role: e.target.value as Participation['role'] } : p) })}>
        <option value="line">Linha / revezamento</option><option value="keeper">Goleiro</option></select></label>
    </div>)}
    <h3>Placar final</h3><div className="score-grid">{sides.map((side) => <label key={side}>Gols - {teamNames[side]}<input type="number" min={0} max={200} value={result.score[side]} onChange={(e) => onChange({ ...result, score: { ...result.score, [side]: Number(e.target.value) } })} /></label>)}</div>
    <h3>Eventos de gol</h3>
    {result.goals.map((goal, index) => {
      const concededTeam = opposite(goal.side);
      const keeperTeam = result.composition[concededTeam];
      const keeperIds = [...new Set([...result.keepers.filter((k) => k.side === concededTeam).map((k) => k.player), ...(keeperTeam.keeper ? [keeperTeam.keeper] : [])])];
      return <fieldset className="event-card" key={index}><legend>Gol {index + 1}</legend><div className="form-stack">
        <label>Time beneficiado<select value={goal.side} onChange={(e) => updateGoal(index, { ...goal, side: e.target.value as Side, author: 0, assist: null, concededBy: null })}>{sides.map((side) => <option key={side} value={side}>{teamNames[side]}</option>)}</select></label>
        <label className="check-label"><input type="checkbox" checked={goal.own} onChange={(e) => updateGoal(index, { ...goal, own: e.target.checked, author: 0, assist: null })} />Gol contra</label>
        <PlayerSelect label="Autor" value={goal.author} ids={result.composition[goal.own ? opposite(goal.side) : goal.side].players} players={players} onChange={(id) => updateGoal(index, { ...goal, author: id ?? 0 })} />
        {!goal.own && <PlayerSelect optional label="Assistência" value={goal.assist} ids={result.composition[goal.side].players.filter((id) => id !== goal.author)} players={players} onChange={(id) => updateGoal(index, { ...goal, assist: id })} />}
        <PlayerSelect optional label="Goleiro que sofreu o gol" value={goal.concededBy} ids={keeperIds} players={players} onChange={(id) => updateGoal(index, { ...goal, concededBy: id })} />
        <Button variant="outline" onClick={() => onChange({ ...result, goals: result.goals.filter((_, i) => i !== index) })}>Remover gol</Button>
      </div></fieldset>;
    })}
    <Button variant="outline" onClick={() => onChange({ ...result, goals: [...result.goals, { side: 'A', author: 0, assist: null, own: false, concededBy: null }] })}>Adicionar gol</Button>
    <h3>Atuações no gol</h3><p className="muted">Goleiros fixos sem lançamento adicional são considerados integrais. Informe revezamentos ou atuações parciais quando conhecidos.</p>
    {result.keepers.map((keeper, index) => <fieldset className="event-card" key={index}><legend>Atuação {index + 1}</legend>
      <label>Time<select value={keeper.side} onChange={(e) => updateKeeper(index, { ...keeper, side: e.target.value as Side, player: 0 })}>{sides.map((side) => <option key={side} value={side}>{teamNames[side]}</option>)}</select></label>
      <PlayerSelect label="Goleiro" value={keeper.player} ids={result.composition[keeper.side].players} players={players} onChange={(id) => updateKeeper(index, { ...keeper, player: id ?? 0 })} />
      <label className="check-label"><input type="checkbox" checked={keeper.full} onChange={(e) => updateKeeper(index, { ...keeper, full: e.target.checked, minutes: e.target.checked ? 60 : null })} />Atuação integral</label>
      <label>Minutos (opcional)<input type="number" min={1} max={60} value={keeper.minutes ?? ''} onChange={(e) => updateKeeper(index, { ...keeper, minutes: Number(e.target.value) || null })} /></label>
      <Button variant="outline" onClick={() => onChange({ ...result, keepers: result.keepers.filter((_, i) => i !== index) })}>Remover atuação</Button>
    </fieldset>)}
    <Button variant="outline" onClick={() => onChange({ ...result, keepers: [...result.keepers, { player: 0, side: 'A', full: false, minutes: null }] })}>Adicionar atuação no gol</Button>
  </div>;
}
