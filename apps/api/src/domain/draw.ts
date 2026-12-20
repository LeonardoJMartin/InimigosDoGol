import type { Composition, DrawRequest, DrawSuggestion, Player, Team } from '@idg/shared';
import { sides, strength } from './rating.js';
import { DomainError } from './validation.js';

function keeperOptions(ids: number[], configuration: Team, players: Map<number, Player>): Team[] {
  if (configuration.mode === 'rotation') return [{ players: ids, mode: 'rotation', keeper: null }];
  const candidates = configuration.keeper !== null ? [configuration.keeper] :
    ids.filter((id) => configuration.mode === 'hired' ? players.get(id)!.hired : true);
  return candidates.filter((id) => ids.includes(id)).map((keeper) => ({ players: ids, mode: configuration.mode, keeper }));
}

function teamKey(team: Team) {
  return JSON.stringify([[...team.players].sort((a, b) => a - b), team.mode, team.keeper]);
}
function combinationKey(composition: Composition) {
  return [teamKey(composition.A), teamKey(composition.B)].sort().join('|');
}

function positionDifference(composition: Composition, players: Map<number, Player>) {
  const line = sides.map((side) => composition[side].players.filter((id) => id !== composition[side].keeper));
  const keeperPreferences = sides.filter((side) => {
    const id = composition[side].keeper;
    return id !== null && composition[side].mode === 'fixed' && !players.get(id)!.positions.includes('goleiro');
  }).length;
  return (['fixo', 'ala', 'pivô'] as const).reduce((penalty, position) => penalty + Math.abs(
    line[0]!.filter((id) => players.get(id)!.positions.includes(position)).length / line[0]!.length -
    line[1]!.filter((id) => players.get(id)!.positions.includes(position)).length / line[1]!.length), keeperPreferences);
}

export function suggestDraw(input: DrawRequest, players: Map<number, Player>): DrawSuggestion {
  const { selected, locks, composition, automaticKeepers, previous } = input;
  const { format } = composition;
  if (selected.length < format * 2 || selected.length > (format + 2) * 2) {
    throw new DomainError(`O formato ${format} × ${format} exige de ${format * 2} a ${(format + 2) * 2} participantes.`);
  }
  if (new Set(selected).size !== selected.length || !selected.every((id) => players.get(id)?.active)) {
    throw new DomainError('Selecione participantes ativos e únicos.');
  }
  if (new Set(locks.map((lock) => lock.player)).size !== locks.length || !locks.every((lock) => selected.includes(lock.player))) {
    throw new DomainError('Bloqueios devem identificar participantes únicos da lista.');
  }
  const automatic = automaticKeepers;
  const hired = selected.filter((id) => players.get(id)!.hired);
  const options = (ids: number[], team: Team) => automatic
    ? [{ players: ids, mode: 'rotation', keeper: null } as Team,
      ...keeperOptions(ids, { ...team, mode: 'hired', keeper: null }, players)]
    : keeperOptions(ids, team, players);
  const excluded = previous?.format === format ? combinationKey(previous) : null;
  let best: DrawSuggestion | undefined;
  let bestPositions = Infinity;
  let valid = false;
  const ids = [...selected].sort((a, b) => a - b);
  // Fourteen participants require at most 16,384 partitions, with balanced sizes pruning most.
  for (let mask = 0; mask < 2 ** ids.length; mask++) {
    const A = ids.filter((_, index) => mask & (1 << index));
    if (Math.abs(2 * A.length - ids.length) > 1) continue;
    if (!locks.every((lock) => A.includes(lock.player) === (lock.side === 'A'))) continue;
    const B = ids.filter((id) => !A.includes(id));
    for (const a of options(A, composition.A)) for (const b of options(B, composition.B)) {
      if (automatic && Number(a.mode === 'hired') + Number(b.mode === 'hired') !== Math.min(2, hired.length)) continue;
      const candidate: Composition = { format, A: a, B: b };
      valid = true;
      if (combinationKey(candidate) === excluded) continue;
      const measured = strength(candidate, players);
      const difference = measured.difference!;
      if (best && difference > best.strength.difference! + 1e-10) continue;
      const positions = positionDifference(candidate, players);
      if (!best || difference < best.strength.difference! - 1e-10 || positions < bestPositions - 1e-10) {
        best = { composition: candidate, strength: measured };
        bestPositions = positions;
      }
    }
  }
  if (!best) throw new DomainError(valid ? 'Não existe outra combinação válida com estas condições.' :
    'Os bloqueios ou a configuração dos goleiros impedem equipes válidas com rodízio equilibrado.');
  return best;
}
