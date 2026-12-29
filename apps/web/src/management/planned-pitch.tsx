import { useId, useLayoutEffect, useRef, useState } from 'react';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable,
  useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { GripVertical, Shirt, Undo2 } from 'lucide-react';
import type { Composition, Player, Side, TeamNames } from '@idg/shared';
import { Button } from '../components/ui/button';
import { lineupSummary } from '../lib/lineup-summary';
import { playerName } from './players';

type Zone = Side | 'pool';
type Props = {
  composition: Composition;
  selected: number[];
  players: Player[];
  teamNames: TeamNames;
  conflicts: (id: number, side: Side) => boolean;
  assign: (id: number, sides: Side[]) => void;
};

function PlayerFace({ player, label }: { player: Player; label?: string }) {
  const name = player.nickname || player.name;
  const initials = name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
  return <>
    {player.photo ? <img className="lineup-avatar" src={player.photo} alt="" referrerPolicy="no-referrer" draggable={false} /> :
      <span className="lineup-avatar" aria-hidden="true">{initials}</span>}
    <span className="lineup-name"><strong>{name}</strong>
      <small>#{player.id}{label && ' · ' + label}</small></span>
    <GripVertical size={15} aria-hidden="true" />
  </>;
}

function PlayerTile({ player, zone, zoneName, label, choose }: {
  player: Player; zone: Zone; zoneName: string; label: string; choose: (player: Player) => void;
}) {
  const description = useId();
  const drag = useDraggable({ id: player.id, attributes: { roleDescription: 'botão arrastável' } });
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners}
    aria-label={'Mover ' + playerName(player)} aria-haspopup="dialog" data-zone={zone} data-player={player.id}
    aria-describedby={description + ' ' + drag.attributes['aria-describedby']}
    className={'lineup-tile' + (zone === 'pool' ? '' : ' pitch-player') + (drag.isDragging ? ' is-dragging' : '')}
    onClick={() => choose(player)}>
    <PlayerFace player={player} label={label} />
    <span id={description} hidden>{zoneName}, {label}.</span>
  </button>;
}

function DropZone({ zone, title, count, format, children, blocked }: {
  zone: Zone; title: string; count: number; format: Composition['format']; children: React.ReactNode; blocked?: boolean;
}) {
  const { isOver, setNodeRef } = useDroppable({ id: zone });
  const pool = zone === 'pool';
  const highlight = isOver ? (blocked ? ' drop-blocked' : ' drop-active') : '';
  return <section ref={setNodeRef} aria-label={title} className={(pool ? 'lineup-pool' : 'pitch-team') + highlight}>
    <h3>{!pool && <Shirt size={17} fill={zone === 'A' ? 'var(--lime)' : 'white'} strokeWidth={1.5} aria-hidden="true" />}
      {title}{pool && <span>{count}</span>}</h3>
    {count > 0 ? <div className="lineup-cards">{children}</div> :
      <p className="lineup-empty">{pool ? 'Arraste para cá para deixar sem time' : 'Solte aqui'}</p>}
    {!pool && <p>{blocked ? 'Já tem goleiro de aluguel' : lineupSummary(count, format)}</p>}
  </section>;
}

export function PlannedPitch({ composition, selected, players, teamNames, conflicts, assign }: Props) {
  const [dragging, setDragging] = useState<Player>();
  const [chosen, setChosen] = useState<Player>();
  const [notice, setNotice] = useState('');
  const [movement, setMovement] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  );
  useLayoutEffect(() => { setNotice(''); }, [composition]);
  useLayoutEffect(() => {
    if (chosen) dialog.current?.showModal();
  }, [chosen]);
  const roster = new Map(players.map((player) => [player.id, player]));
  const zones = { ...teamNames, pool: 'Sem time' };
  const zoneOf = (id: number): Zone => composition.A.players.includes(id) ? 'A' : composition.B.players.includes(id) ? 'B' : 'pool';
  const pool = selected.filter((id) => zoneOf(id) === 'pool');

  function move(player: Player, target: Zone) {
    if (!selected.includes(player.id) || zoneOf(player.id) === target) return;
    if (target !== 'pool' && conflicts(player.id, target)) {
      setNotice(zones[target] + ' já tem um goleiro de aluguel.');
      return;
    }
    setNotice('');
    setMovement(playerName(player) + ' · ' + zones[target]);
    assign(player.id, target === 'pool' ? [] : [target]);
  }
  function drop({ active, over }: DragEndEvent) {
    setDragging(undefined);
    const player = roster.get(Number(active.id));
    if (player && (over?.id === 'pool' || over?.id === 'A' || over?.id === 'B')) move(player, over.id);
  }
  function chooseZone(target: Zone, keyboard: boolean) {
    dialog.current?.close();
    if (!chosen) return;
    move(chosen, target);
    requestAnimationFrame(() => {
      const card = board.current?.querySelector<HTMLButtonElement>('[data-player="' + chosen.id + '"]');
      card?.focus({ preventScroll: true });
      if (keyboard) card?.scrollIntoView({ block: 'nearest' });
    });
  }
  function cards(ids: number[], zone: Zone) {
    const team = zone === 'pool' ? null : composition[zone];
    const ordered = team?.keeper == null ? ids : [team.keeper, ...ids.filter((id) => id !== team.keeper)];
    return ordered.map((id, index) => {
      const player = roster.get(id);
      if (!player) return <p key={id} role="alert">Cadastro #{id} indisponível. Reabra a partida salva.</p>;
      const label = id === team?.keeper ? 'Goleiro' : team && index >= composition.format ? 'Reserva'
        : player.hired ? 'Goleiro de aluguel' : team?.positions?.[id] || player.positions.join(' / ') || 'Linha';
      return <PlayerTile key={id} player={player} zone={zone} zoneName={zones[zone]} label={label} choose={setChosen} />;
    });
  }
  return <div ref={board} className="planned-board">
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragEnd={drop} onDragCancel={() => setDragging(undefined)}
      accessibility={{ screenReaderInstructions: { draggable: 'Pressione Enter ou espaço para escolher o time.' },
        announcements: {
          onDragStart: ({ active }) => 'Movendo ' + playerName(roster.get(Number(active.id))),
          onDragOver: ({ over }) => over ? 'Sobre ' + zones[over.id as Zone] : 'Fora da área de escalação',
          onDragEnd: ({ over }) => over ? undefined : 'Movimento cancelado',
          onDragCancel: () => 'Movimento cancelado',
        } }}
      onDragStart={({ active }) => { setNotice(''); setDragging(roster.get(Number(active.id))); }}>
      <div className="management-pitch">
        {(['A', 'B'] as const).map((side) => <DropZone key={side} zone={side} title={zones[side]}
          count={composition[side].players.length} format={composition.format} blocked={dragging && conflicts(dragging.id, side)}>
          {cards(composition[side].players, side)}
        </DropZone>)}
      </div>
      {selected.length > 0 ? <>
        <p className="muted">Arraste os cards para a quadra. No celular, segure para arrastar ou toque para escolher o time.</p>
        <DropZone zone="pool" title={zones.pool} count={pool.length} format={composition.format}>
          {cards(pool, 'pool')}
        </DropZone>
      </> : <p className="muted">Marque os participantes acima para montar os times.</p>}
      <DragOverlay dropAnimation={null}>{dragging &&
        <div className="lineup-tile lineup-floating"><PlayerFace player={dragging} /></div>}</DragOverlay>
    </DndContext>
    <span className="sr-only" role="status">{movement}</span>
    {notice && <p className="form-error" role="alert">{notice}</p>}
    <dialog className="lineup-chooser" ref={dialog} aria-label="Escolher time" onClose={() => setChosen(undefined)}>
      {chosen && <div className="form-stack">
        <h3>{playerName(chosen)}</h3>
        {(['A', 'B', 'pool'] as const).filter((zone) => zone !== zoneOf(chosen.id)).map((zone) => {
          const blocked = zone !== 'pool' && conflicts(chosen.id, zone);
          return <Button key={zone} type="button" variant={zone === 'A' ? 'default' : 'outline'}
            disabled={blocked} onClick={(event) => chooseZone(zone, event.detail === 0)}>
            {zone === 'pool' ? <Undo2 size={16} /> : <Shirt size={16} />}{zones[zone]}{blocked && ' · Já tem goleiro de aluguel'}
          </Button>;
        })}
        <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>Cancelar</Button>
      </div>}
    </dialog>
  </div>;
}
