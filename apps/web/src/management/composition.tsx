import { DndContext, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core';
import { useState } from 'react';
import type { Composition, DrawSuggestion, Player, Position, Preview, Side, Team, MatchInput, TeamNames } from '@idg/shared';
import { playerName } from './players';
import { api, message } from './api';
import { Button } from '../components/ui/button';
import { defaultTeamNames } from '../lib/team-names';
import { lineupSummary } from '../lib/lineup-summary';
import { keeperModeForDisplay, keeperModeLabels } from '../lib/keeper-modes';

export const sides: Side[] = ['A', 'B'];
export const freshTeam = (): Team => ({ players: [], mode: 'rotation', keeper: null });
export const freshComposition = (): Composition => ({ format: 5, A: freshTeam(), B: freshTeam() });

function Marker({ id, name, side, label, photo }: { id: number; name: string; side: Side; label: string; photo?: string }) {
  const drag = useDraggable({ id: side + ':' + id, data: { player: id, side } });
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners} className="pitch-player"
    style={drag.transform ? { transform: 'translate(' + drag.transform.x + 'px,' + drag.transform.y + 'px)' } : undefined}>
    {photo && <img className="avatar pitch-avatar" src={photo} alt="" referrerPolicy="no-referrer" draggable={false} />}
    <strong>{name}</strong> <small>({label})</small>
  </button>;
}
function PitchSide({ side, composition, players, teamNames }: { side: Side; composition: Composition; players: Player[]; teamNames: TeamNames }) {
  const { setNodeRef, isOver } = useDroppable({ id: side });
  const team = composition[side];
  const crossed = team.players.filter((id) => composition[side === 'A' ? 'B' : 'A'].players.includes(id));
  const ordered = [...team.players].sort((a, b) => Number(b === team.keeper) - Number(a === team.keeper));
  return <div ref={setNodeRef} className={'pitch-team' + (isOver ? ' drop-active' : '')}>
    <h3>{teamNames[side]}</h3><div className="pitch-markers">{ordered.map((id, index) => {
      const player = players.find((p) => p.id === id);
      return <Marker key={id} id={id} side={side} name={player?.nickname || player?.name || '#' + id} photo={player?.photo}
        label={id === team.keeper ? 'Goleiro' : crossed.includes(id) ? 'Troca de time' : index >= composition.format ? 'Reserva' : team.positions?.[id] || player?.positions.join(' / ') || 'Linha'} />;
    })}</div>
    <p>{lineupSummary(team.players.length, composition.format)}</p>
  </div>;
}

export function CompositionEditor({ composition, selected, players, onChange, effective = false, prefix, teamNames = defaultTeamNames }: {
  composition: Composition; selected: number[]; players: Player[]; onChange: (value: Composition) => void; effective?: boolean; prefix: string; teamNames?: TeamNames;
}) {
  function update(side: Side, team: Team) { onChange({ ...composition, [side]: team }); }
  function assignments(id: number, values: Side[]) {
    const next = { ...composition };
    for (const side of sides) {
      const team = composition[side];
      const list = team.players.filter((player) => player !== id);
      if (values.includes(side)) list.push(id);
      next[side] = { ...team, players: list, keeper: list.includes(team.keeper ?? -1) ? team.keeper : null };
      if (team.positions) next[side].positions = Object.fromEntries(Object.entries(team.positions).filter(([player]) => list.includes(Number(player))));
    }
    onChange(next);
  }
  function drop(event: DragEndEvent) {
    const id = event.active.data.current?.player as number | undefined;
    const target = event.over?.id;
    if (id !== undefined && (target === 'A' || target === 'B')) assignments(id, [target]);
  }
  return <div className="form-stack">
    <label>Formato {prefix}<select value={composition.format} onChange={(e) => onChange({ ...composition, format: Number(e.target.value) as 4 | 5 })}>
      <option value={5}>5 × 5</option><option value={4}>4 × 4</option>
    </select></label>
    {!effective && selected.some((id) => !composition.A.players.includes(id) && !composition.B.players.includes(id)) &&
      <p className="muted">Escalação incompleta. Há participantes sem time.</p>}
    {!effective && (Math.abs(composition.A.players.length - composition.B.players.length) > 1 ||
      sides.some((side) => composition[side].players.length > composition.format + 2)) &&
      <p className="muted">Distribua o rodízio com até dois reservas por time e diferença máxima de um jogador.</p>}
    <DndContext onDragEnd={drop}><div className="management-pitch"><PitchSide side="A" composition={composition} players={players} teamNames={teamNames} /><PitchSide side="B" composition={composition} players={players} teamNames={teamNames} /></div></DndContext>
    <div className="lineup-assignments">{selected.map((id) => {
      const assigned = sides.filter((side) => composition[side].players.includes(id));
      return <label key={id} className="assignment">{playerName(players.find((p) => p.id === id), id)}
        <select aria-label={prefix + ' - ' + playerName(players.find((p) => p.id === id), id)} value={assigned.join('')} onChange={(e) => assignments(id, [...e.target.value] as Side[])}>
          <option value="">{effective ? 'Ausente / não jogou' : 'Sem time'}</option>{sides.map((side) => <option key={side} value={side}>{teamNames[side]}</option>)}{effective && <option value="AB">Jogou nos dois</option>}
        </select>
      </label>;
    })}</div>
    <details className="info-panel"><summary>Indicar posições no time</summary>
      {sides.map((side) => <fieldset key={side} className="team-settings"><legend>Posições - {teamNames[side]}</legend>
        {composition[side].players.filter((id) => id !== composition[side].keeper).map((id) =>
          <label key={id}>{playerName(players.find((p) => p.id === id), id)}
            <select value={composition[side].positions?.[id] ?? ''} onChange={(e) => {
              const team = composition[side];
              const positions = { ...team.positions };
              if (e.target.value) positions[id] = e.target.value as Position;
              else delete positions[id];
              update(side, { ...team, positions });
            }}>
              <option value="">Preferência do cadastro</option>
              <option value="fixo">Fixo</option><option value="ala">Ala</option><option value="pivô">Pivô</option><option value="goleiro">Goleiro</option>
            </select>
          </label>)}
      </fieldset>)}
    </details>
    <div className="team-grid">{sides.map((side) => {
      const team = composition[side];
      return <fieldset key={side} className="team-settings"><legend>Gol - {teamNames[side]}</legend>
        <label>Modalidade<select value={keeperModeForDisplay(team.mode)} onChange={(e) => update(side, { ...team, mode: e.target.value === 'rotation' ? 'rotation' : 'fixed', keeper: null })}>
          {Object.entries(keeperModeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {team.mode !== 'rotation' && <label>Goleiro<select value={team.keeper ?? ''} onChange={(e) => {
          const keeper = Number(e.target.value) || null;
          const mode = players.find((player) => player.id === keeper)?.hired ? 'hired' : 'fixed';
          update(side, { ...team, mode, keeper });
        }}>
          <option value="">Selecionar</option>{team.players.map((id) => <option key={id} value={id}>{playerName(players.find((p) => p.id === id), id)}</option>)}
        </select></label>}
      </fieldset>;
    })}</div>
  </div>;
}

const score = (value: number | null | undefined) => value == null ? 'Indisponível' : value.toFixed(1);
export function StrengthPanel({ preview, teamNames = defaultTeamNames }: { preview: Preview | null; teamNames?: TeamNames }) {
  const strength = preview?.strength;
  const weights = preview?.model.weights ?? { line: .75, goalkeeper: .25 };
  const references = preview?.model.keeperReferences ?? { hired: 70, fixed: 50, rotation: 40 };
  return <section className="strength-panel" aria-live="polite">
    <div className="row strength-row">{sides.map((side) => <div key={side}><small>Força - {teamNames[side]}</small><strong>{score(strength?.[side].total)}</strong>
      <span>{strength?.[side].complete ? 'Escalação completa' : 'Escalação incompleta'}</span></div>)}
    <div><small>Diferença</small><strong>{score(strength?.difference)}</strong></div></div>
    <details className="info-panel"><summary>Como os times são calculados?</summary>
      <p>{weights.line * 100}% × média dos ratings de todos os jogadores de linha, incluindo rodízio + {weights.goalkeeper * 100}% × força do goleiro. No revezamento, todos entram na média de linha.</p>
      {sides.map((side) => <p key={side}>{teamNames[side]} · linha {score(strength?.[side].line)} × {weights.line} + gol {score(strength?.[side].keeper)} × {weights.goalkeeper} = {score(strength?.[side].total)}</p>)}
      <p>Referências iniciais no gol: fixo {references.fixed} ({references.hired} para goleiro de aluguel), revezamento {references.rotation}. Modelo {preview?.model.version ?? '—'}.</p>
    </details>
    <p className="muted">{preview?.drawAvailable ? 'Modelo liberado' : 'Fase de calibração'} · {preview?.validMatches ?? 0} partidas válidas anteriores.</p>
  </section>;
}

export function DrawPanel({ form, id, players, preview, onSuggestion }: {
  form: MatchInput; id?: number; players: Player[]; preview: Preview | null;
  onSuggestion: (composition: Composition, requested: MatchInput) => void;
}) {
  const [locks, setLocks] = useState<Record<number, Side | ''>>({});
  const [automaticKeepers, setAutomaticKeepers] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const format = form.planned.format;
  const quantityValid = form.selected.length >= format * 2 && form.selected.length <= (format + 2) * 2;
  async function draw(again: boolean) {
    setPending(true); setError('');
    try {
      const result = await api<DrawSuggestion>('admin/draw', 'POST', { date: form.date, id, selected: form.selected,
        composition: form.planned, automaticKeepers, locks: form.selected.flatMap((player) =>
          locks[player] ? [{ player, side: locks[player] }] : []),
        ...(again ? { previous: form.planned } : {}) });
      onSuggestion(result.composition, form);
    } catch (failure) { setError(message(failure)); } finally { setPending(false); }
  }
  return <section className="form-stack">
    <h3>Sorteio inteligente</h3>
    {!quantityValid && <p className="muted">O formato {format} × {format} exige de {format * 2} a {(format + 2) * 2} participantes.</p>}
    {!preview?.drawAvailable ? <button type="button" className="disabled-draw" disabled>Sorteio inteligente indisponível</button> : <>
      <label className="check-label"><input type="checkbox" checked={automaticKeepers} onChange={(e) => setAutomaticKeepers(e.target.checked)} />
        Distribuir automaticamente os goleiros de aluguel disponíveis</label>
      <p className="muted">Desmarque para respeitar as modalidades e os goleiros definidos na escalação.</p>
      <details className="info-panel"><summary>Bloquear jogadores em um time</summary>
        <div className="lineup-assignments">{form.selected.map((player) => <label key={player}>{playerName(players.find((p) => p.id === player), player)}
          <select value={locks[player] ?? ''} onChange={(e) => setLocks({ ...locks, [player]: e.target.value as Side | '' })}>
            <option value="">Livre</option>{sides.map((side) => <option key={side} value={side}>{defaultTeamNames[side]}</option>)}
          </select></label>)}</div>
      </details>
      <div className="row"><Button disabled={pending || !quantityValid} onClick={() => void draw(false)}>Gerar escalação</Button>
        <Button variant="outline" disabled={pending || !quantityValid} onClick={() => void draw(true)}>Nova combinação</Button></div>
    </>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </section>;
}
