import { formatRating } from '../lib/format-rating';
import { DndContext, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Composition, DrawSuggestion, Player, Position, Preview, Side, Team, MatchInput, TeamNames } from '@idg/shared';
import { playerName } from './players';
import { api, message } from './api';
import { Button } from '../components/ui/button';
import { defaultTeamNames } from '../lib/team-names';
import { lineupSummary } from '../lib/lineup-summary';
import { keeperModeLabels } from '../lib/keeper-modes';
import { PlannedPitch } from './planned-pitch';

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

type RememberedTeam = Pick<Team, 'mode' | 'keeper'> & { order: number[]; positions: NonNullable<Team['positions']> };

function rememberTeam(team: Team, previous?: RememberedTeam): RememberedTeam {
  const order = [...new Set([...(previous?.order ?? []), ...team.players])];
  const visible = order.filter((id) => team.players.includes(id));
  if (!visible.every((id, index) => id === team.players[index])) {
    // A nova ordem recebida, por exemplo de um sorteio, passa a ser a referência.
    return { order: team.players, positions: { ...team.positions }, mode: team.mode, keeper: team.keeper };
  }
  const positions = { ...previous?.positions };
  for (const id of team.players) {
    const position = team.positions?.[id];
    if (position) positions[id] = position;
    else delete positions[id];
  }
  const absentKeeper = previous?.mode === team.mode && previous.keeper !== null && !team.players.includes(previous.keeper)
    ? previous.keeper : null;
  return { order, positions, mode: team.mode, keeper: team.keeper ?? absentKeeper };
}

export function CompositionEditor({ composition, selected, players, onChange, effective = false, prefix, teamNames = defaultTeamNames }: {
  composition: Composition; selected: number[]; players: Player[]; onChange: (value: Composition) => void; effective?: boolean; prefix: string; teamNames?: TeamNames;
}) {
  const remembered = useRef<Partial<Record<Side, RememberedTeam>>>({});
  useLayoutEffect(() => {
    for (const side of sides) remembered.current[side] = rememberTeam(composition[side], remembered.current[side]);
  }, [composition]);

  function update(side: Side, team: Team) { onChange({ ...composition, [side]: team }); }
  function swapReserve(side: Side, starter: number, reserve: number) {
    const team = composition[side];
    const order = team.players.map((id) => id === starter ? reserve : id === reserve ? starter : id);
    update(side, { ...team, players: order });
  }
  const hired = new Set(players.filter((player) => player.hired).map((player) => player.id));
  const conflicts = (id: number, side: Side) => hired.has(id) &&
    composition[side].players.some((other) => other !== id && hired.has(other));
  const integral = (id: number) => sides.some((side) => composition[side].keeper === id);
  function assignments(id: number, values: Side[]) {
    if (values.some((side) => conflicts(id, side)) || (hired.has(id) && values.length > 1)) return;
    const next = { ...composition };
    for (const side of sides) {
      const team = composition[side];
      const joining = values.includes(side);
      if (team.players.includes(id) === joining) continue;
      const previous = remembered.current[side];
      const members = new Set(team.players);
      if (joining) members.add(id);
      else members.delete(id);
      const order = previous?.order.includes(id) ? previous.order : [...team.players, id];
      const players = order.filter((player) => members.has(player));
      const position = joining ? previous?.positions[id] : undefined;
      const positions = { ...team.positions };
      if (position) positions[id] = position;
      else delete positions[id];
      const keeper = joining && values.length === 1 && team.keeper === null && team.mode !== 'rotation' && previous?.keeper === id
        ? id : team.keeper;
      next[side] = { ...team, players, keeper: !joining && keeper === id ? null : keeper,
        ...(joining && hired.has(id) && { mode: 'hired', keeper: id }),
        ...((team.positions || position) && { positions }) };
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
    {!effective && (Math.abs(composition.A.players.length - composition.B.players.length) > 1 ||
      sides.some((side) => composition[side].players.length > composition.format + 2)) &&
      <p className="muted">Distribua o rodízio com até dois reservas por time e diferença máxima de um jogador.</p>}
    {!effective ? <PlannedPitch composition={composition} selected={selected} players={players}
      teamNames={teamNames} conflicts={conflicts} assign={assignments} /> : <>
    <DndContext onDragEnd={drop}><div className="management-pitch"><PitchSide side="A" composition={composition} players={players} teamNames={teamNames} /><PitchSide side="B" composition={composition} players={players} teamNames={teamNames} /></div></DndContext>
    <div className="lineup-assignments">{selected.map((id) => {
      const assigned = sides.filter((side) => composition[side].players.includes(id));
      return <label key={id} className="assignment">{playerName(players.find((p) => p.id === id), id)}
        <select aria-label={prefix + ' - ' + playerName(players.find((p) => p.id === id), id)} value={assigned.join('')} onChange={(e) => assignments(id, [...e.target.value] as Side[])}>
          <option value="">Ausente / não jogou</option>{sides.map((side) => <option key={side} value={side} disabled={conflicts(id, side)}>{teamNames[side]}</option>)}
          {(assigned.length === 2 || (!hired.has(id) && !integral(id))) && <option value="AB" disabled={hired.has(id)}>Jogou nos dois</option>}
        </select>
      </label>;
    })}</div>
    </>}
    {sides.some((side) => composition[side].players.length > composition.format) &&
      <details className="info-panel"><summary>Escolher reservas e titulares</summary>
        <p className="muted">Escolha quem começa no banco. A troca mantém as posições e o peso de cada jogador na força do time.</p>
        {sides.map((side) => {
          const team = composition[side];
          const line = team.players.filter((id) => id !== team.keeper);
          const slots = composition.format - Number(team.keeper !== null);
          const starters = line.slice(0, slots);
          const reserves = line.slice(slots);
          const name = (id: number) => playerName(players.find((p) => p.id === id), id);
          return reserves.length > 0 && <fieldset key={side} className="team-settings">
            <legend>{teamNames[side]}</legend>
            {reserves.map((reserve, index) => <label key={reserve}>Reserva {index + 1} · {teamNames[side]}
              <select aria-label={'Reserva ' + (index + 1) + ' · ' + teamNames[side] + ' (' + prefix + ')'}
                value={reserve} onChange={(event) => swapReserve(side, Number(event.target.value), reserve)}>
                <option value={reserve}>{name(reserve)}</option>
                {starters.map((id) => <option key={id} value={id}>{name(id)}</option>)}
              </select>
            </label>)}
          </fieldset>;
        })}
      </details>}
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
      const hiredKeeper = team.players.find((id) => hired.has(id));
      const locked = hiredKeeper !== undefined && team.mode === 'hired' && team.keeper === hiredKeeper;
      return <fieldset key={side} className="team-settings"><legend>Gol - {teamNames[side]}</legend>
        {locked && !(effective && composition.A.keeper === composition.B.keeper) &&
          <p className="muted">O goleiro de aluguel joga a partida inteira no gol, sem revezamento.</p>}
        <label>Modalidade<select disabled={locked} value={team.mode} onChange={(e) => {
          const mode = e.target.value as Team['mode'];
          update(side, { ...team, mode, keeper: mode === 'rotation' ? null : team.keeper });
        }}>
          {Object.entries(keeperModeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {team.mode !== 'rotation' && <label>Goleiro<select disabled={locked} value={team.keeper ?? ''} onChange={(e) => update(side, { ...team, keeper: Number(e.target.value) || null })}>
          <option value="">Selecionar</option>{team.players.map((id) => <option key={id} value={id} disabled={effective && composition[side === 'A' ? 'B' : 'A'].players.includes(id)}>{playerName(players.find((p) => p.id === id), id)}</option>)}
        </select></label>}
      </fieldset>;
    })}</div>
  </div>;
}

export function StrengthPanel({ preview, teamNames = defaultTeamNames, withoutTeam = 0 }: {
  preview: Preview | null; teamNames?: TeamNames; withoutTeam?: number;
}) {
  const strength = preview?.strength;
  const weights = preview?.model.weights ?? { line: .75, goalkeeper: .25 };
  const references = preview?.model.keeperReferences ?? { hired: 70, fixed: 50, rotation: 40 };
  return <section className="strength-panel" aria-live="polite">
    {preview?.sizeWarning && <p className="form-error">{preview.sizeWarning}</p>}
    {withoutTeam > 0 && <p className="text-sm font-semibold">Escalação incompleta. {withoutTeam} {withoutTeam === 1 ? 'jogador sem time' : 'jogadores sem time'}.
      {' '}Distribua todos para confirmar ou salve a preparação.</p>}
    <div className="row strength-row">{sides.map((side) => <div key={side}><small>Força - {teamNames[side]}</small><strong>{formatRating(strength?.[side].total)}</strong>
      <span>{strength?.[side].complete ? (withoutTeam ? 'Time completo' : 'Escalação completa') : 'Escalação incompleta'}</span></div>)}
    <div><small>Diferença</small><strong>{formatRating(strength?.difference)}</strong></div></div>
    <details className="info-panel"><summary>Como os times são calculados?</summary>
      <p>{weights.line * 100}% × média dos ratings de todos os jogadores de linha, incluindo rodízio + {weights.goalkeeper * 100}% × força do goleiro. No revezamento, todos entram na média de linha.</p>
      {sides.map((side) => <p key={side}>{teamNames[side]} · linha {formatRating(strength?.[side].line)} × {weights.line} + gol {formatRating(strength?.[side].keeper)} × {weights.goalkeeper} = {formatRating(strength?.[side].total)}</p>)}
      <p>Referências iniciais no gol: fixo {formatRating(references.fixed)} ({formatRating(references.hired)} para goleiro de aluguel), revezamento {formatRating(references.rotation)}. Modelo {preview?.model.version ?? '—'}.</p>
    </details>
    <p className="muted">{preview?.drawAvailable ? 'Modelo liberado' : 'Fase de calibração'} · {preview?.validMatches ?? 0} partidas válidas anteriores.</p>
  </section>;
}

export type DrawHistory = { scope: string; keys: number[] };

export function DrawPanel({ form, id, players, preview, onSuggestion }: {
  form: MatchInput & { drawHistory?: DrawHistory }; id?: number; players: Player[]; preview: Preview | null;
  onSuggestion: (composition: Composition, requested: MatchInput, history: DrawHistory) => void;
}) {
  const [locks, setLocks] = useState<Record<number, Side | ''>>({});
  const [automaticKeepers, setAutomaticKeepers] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const format = form.planned.format;
  const scope = JSON.stringify([form.date, format, [...form.selected].sort((a, b) => a - b)]);
  const seen = form.drawHistory?.scope === scope ? form.drawHistory.keys : [];
  const currentForm = useRef(form);
  useLayoutEffect(() => { currentForm.current = form; setError(''); }, [form]);
  const quantityValid = form.selected.length >= format * 2 && form.selected.length <= (format + 2) * 2;
  async function draw(again: boolean) {
    setPending(true); setError('');
    try {
      const result = await api<DrawSuggestion>('admin/draw', 'POST', { date: form.date, id, selected: form.selected,
        composition: form.planned, automaticKeepers, locks: form.selected.flatMap((player) =>
          locks[player] ? [{ player, side: locks[player] }] : []),
        ...(again ? { previous: form.planned, seen } : {}) });
      const keys = new Set(again ? seen : []);
      if (result.previousKey !== undefined) keys.add(result.previousKey);
      keys.add(result.key);
      onSuggestion(result.composition, form, { scope, keys: [...keys] });
    } catch (failure) { if (currentForm.current === form) setError(message(failure)); } finally { setPending(false); }
  }
  return <section className="form-stack">
    <h3>Sorteio inteligente</h3>
    {!quantityValid && <p className="muted">O formato {format} × {format} exige de {format * 2} a {(format + 2) * 2} participantes.</p>}
    {!preview?.drawAvailable ? <button type="button" className="disabled-draw" disabled>Sorteio inteligente indisponível</button> : <>
      <label className="check-label"><input type="checkbox" disabled={pending} checked={automaticKeepers} onChange={(e) => setAutomaticKeepers(e.target.checked)} />
        Distribuir automaticamente os goleiros de aluguel disponíveis</label>
      <p className="muted">Desmarque para respeitar as modalidades e os goleiros definidos na escalação.</p>
      <details className="info-panel"><summary>Bloquear jogadores em um time</summary>
        <div className="lineup-assignments">{form.selected.map((player) => <label key={player}>{playerName(players.find((p) => p.id === player), player)}
          <select disabled={pending} value={locks[player] ?? ''} onChange={(e) => setLocks({ ...locks, [player]: e.target.value as Side | '' })}>
            <option value="">Livre</option>{sides.map((side) => <option key={side} value={side}>{defaultTeamNames[side]}</option>)}
          </select></label>)}</div>
      </details>
      <div className="row"><Button disabled={pending || !quantityValid} onClick={() => void draw(false)}>Gerar escalação</Button>
        <Button variant="outline" disabled={pending || !quantityValid} onClick={() => void draw(true)}>Nova combinação</Button></div>
      <p className="muted">Combinações vistas nesta rodada: {seen.length}. Use “Nova combinação” para variar os times ou “Gerar escalação” para recomeçar.</p>
      <details className="info-panel"><summary>Como o sorteio escolhe os times?</summary>
        <p>Entre as opções ainda disponíveis até {preview.model.drawTolerance?.toLocaleString('pt-BR')} ponto acima da menor diferença,
          priorizamos a distribuição das posições, depois as duplas menos repetidas e, por fim, a menor diferença.</p>
        <p>Consideramos os últimos {preview.model.recentGames} jogos finalizados. Começa na reserva quem ficou menos vezes no banco nesse período,
          com sorteio em caso de empate. O goleiro definido sempre começa em quadra.</p>
      </details>
    </>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </section>;
}
