import { DndContext, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core';
import type { Composition, KeeperMode, Player, Preview, Side, Team } from '@idg/shared';
import { playerName } from './players';

export const sides: Side[] = ['A', 'B'];
export const modes: Record<KeeperMode, string> = { hired: 'Goleiro de aluguel', fixed: 'Goleiro fixo do grupo', rotation: 'Revezamento' };
export const freshTeam = (): Team => ({ players: [], mode: 'rotation', keeper: null });
export const freshComposition = (): Composition => ({ format: 5, A: freshTeam(), B: freshTeam() });

function Marker({ id, name, side, label }: { id: number; name: string; side: Side; label: string }) {
  const drag = useDraggable({ id: side + ':' + id, data: { player: id, side } });
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners} className="pitch-player"
    style={drag.transform ? { transform: 'translate(' + drag.transform.x + 'px,' + drag.transform.y + 'px)' } : undefined}>
    <strong>{name}</strong><small>{label}</small>
  </button>;
}
function PitchSide({ side, composition, players }: { side: Side; composition: Composition; players: Player[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: side });
  const team = composition[side];
  const ordered = [...team.players].sort((a, b) => Number(b === team.keeper) - Number(a === team.keeper));
  return <div ref={setNodeRef} className={'pitch-team' + (isOver ? ' drop-active' : '')}>
    <h3>Equipe {side}</h3><div className="pitch-markers">{ordered.map((id, index) => {
      const player = players.find((p) => p.id === id);
      return <Marker key={id} id={id} side={side} name={player?.nickname || player?.name || '#' + id}
        label={id === team.keeper ? 'Gol' : index >= composition.format ? 'Rodízio' : player?.positions.join(' / ') || 'Linha'} />;
    })}</div>
    <p>{team.players.length} atletas · {Math.max(0, team.players.length - composition.format)} em rodízio</p>
  </div>;
}

export function CompositionEditor({ composition, selected, players, onChange, effective = false, prefix }: {
  composition: Composition; selected: number[]; players: Player[]; onChange: (value: Composition) => void; effective?: boolean; prefix: string;
}) {
  function update(side: Side, team: Team) { onChange({ ...composition, [side]: team }); }
  function assignments(id: number, values: Side[]) {
    const next = { ...composition };
    for (const side of sides) {
      const team = composition[side];
      const list = team.players.filter((player) => player !== id);
      if (values.includes(side)) list.push(id);
      next[side] = { ...team, players: list, keeper: list.includes(team.keeper ?? -1) ? team.keeper : null };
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
    <DndContext onDragEnd={drop}><div className="management-pitch"><PitchSide side="A" composition={composition} players={players} /><PitchSide side="B" composition={composition} players={players} /></div></DndContext>
    <div className="lineup-assignments">{selected.map((id) => {
      const assigned = sides.filter((side) => composition[side].players.includes(id));
      return <label key={id} className="assignment">{playerName(players.find((p) => p.id === id), id)}
        <select aria-label={prefix + ' - ' + playerName(players.find((p) => p.id === id), id)} value={assigned.join('')} onChange={(e) => assignments(id, [...e.target.value] as Side[])}>
          <option value="">{effective ? 'Ausente / não jogou' : 'Sem equipe'}</option><option value="A">Equipe A</option><option value="B">Equipe B</option>{effective && <option value="AB">Jogou nas duas</option>}
        </select>
      </label>;
    })}</div>
    <div className="team-grid">{sides.map((side) => {
      const team = composition[side];
      return <fieldset key={side} className="team-settings"><legend>Gol da equipe {side}</legend>
        <label>Modalidade<select value={team.mode} onChange={(e) => update(side, { ...team, mode: e.target.value as KeeperMode, keeper: null })}>
          {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {team.mode !== 'rotation' && <label>Goleiro<select value={team.keeper ?? ''} onChange={(e) => update(side, { ...team, keeper: Number(e.target.value) || null })}>
          <option value="">Selecionar</option>{team.players.map((id) => <option key={id} value={id}>{playerName(players.find((p) => p.id === id), id)}</option>)}
        </select></label>}
      </fieldset>;
    })}</div>
  </div>;
}

const score = (value: number | null | undefined) => value == null ? 'Indisponível' : value.toFixed(1);
export function StrengthPanel({ preview }: { preview: Preview | null }) {
  const strength = preview?.strength;
  return <section className="strength-panel" aria-live="polite">
    <div className="row strength-row">{sides.map((side) => <div key={side}><small>Força equipe {side}</small><strong>{score(strength?.[side].total)}</strong>
      <span>{strength?.[side].complete ? 'Composição completa' : 'Composição incompleta'}</span></div>)}
    <div><small>Diferença</small><strong>{score(strength?.difference)}</strong></div></div>
    <details className="info-panel"><summary>Como os times são calculados?</summary>
      <p>75% × média dos ratings de todos os jogadores de linha, incluindo rodízio + 25% × força do goleiro. No revezamento, todos entram na média de linha.</p>
      {sides.map((side) => <p key={side}>Equipe {side} · linha {score(strength?.[side].line)} × 0,75 + gol {score(strength?.[side].keeper)} × 0,25 = {score(strength?.[side].total)}</p>)}
      <p>Referências iniciais no gol: aluguel 70, fixo 50, revezamento 40. Modelo {preview?.model.version ?? '1.0.0'}.</p>
    </details>
    <p className="muted">Fase de calibração · {preview?.validMatches ?? 0} partidas válidas anteriores.</p>
    <button type="button" className="disabled-draw" disabled>Sorteio inteligente indisponível</button>
  </section>;
}
