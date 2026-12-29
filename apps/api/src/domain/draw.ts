import { randomInt } from 'node:crypto';
import type { Composition, DrawRequest, DrawSuggestion, Player, Result, Team } from '@idg/shared';
import { model, sides, strength } from './rating.js';
import { DomainError } from './validation.js';

function keeperOptions(ids: number[], configuration: Team, players: Map<number, Player>): Team[] {
  if (configuration.mode === 'rotation') return [{ players: ids, mode: 'rotation', keeper: null }];
  const candidates = configuration.keeper !== null ? [configuration.keeper] :
    ids.filter((id) => configuration.mode === 'hired' ? players.get(id)!.hired : true);
  return candidates.filter((id) => ids.includes(id)).map((keeper) => ({ players: ids, mode: configuration.mode, keeper }));
}

// Chave local à lista ordenada. Os 14 bits da equipe com o menor ID e 5 por goleiro
// identificam a combinação mesmo se inverterem os lados ou a ordem dos reservas.
function combinationKey(composition: Composition, ids: number[]) {
  const { A, B } = composition;
  const [first, second] = A.players.includes(ids[0]!) ? [A, B] : [B, A];
  const mask = ids.reduce((value, id, index) => first.players.includes(id) ? value | (1 << index) : value, 0);
  const keeper = (team: Team) => team.keeper === null ? 0 :
    ids.indexOf(team.keeper) + 1 + (team.mode === 'hired' ? 14 : 0);
  return (mask << 10) | (keeper(first) << 5) | keeper(second);
}

function drawHistory(results: Result[]) {
  const reserves = new Map<number, number>();
  const pairs: [number, number][] = [];
  for (const { composition, participants } of results) {
    for (const side of sides) {
      const team = composition[side];
      const line = team.players.filter((id) => id !== team.keeper);
      const starters = composition.format - Number(team.keeper !== null);
      const members = participants.filter((p) => p.reference === side);
      for (const [index, player] of members.entries()) {
        if (player.sides.length === 1 && line.indexOf(player.player) >= starters) {
          reserves.set(player.player, (reserves.get(player.player) ?? 0) + 1);
        }
        for (const other of members.slice(index + 1)) pairs.push([player.player, other.player]);
      }
    }
  }
  return { reserves, pairs };
}

function rotateReserves(team: Team, format: number, history: Map<number, number>): Team {
  const count = team.players.length - format;
  if (!count) return team;
  const candidates = team.players.filter((id) => id !== team.keeper);
  // Desempate por sorteio para não favorecer a ordem de cadastro.
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
  }
  candidates.sort((a, b) => (history.get(a) ?? 0) - (history.get(b) ?? 0));
  const reserves = candidates.slice(0, count);
  return { ...team, players: [...team.players.filter((id) => !reserves.includes(id)), ...reserves] };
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

export function suggestDraw(input: DrawRequest, players: Map<number, Player>, recent: Result[] = []): DrawSuggestion {
  return searchDraw(input, players, recent).suggestion;
}

export function searchDraw(input: DrawRequest, players: Map<number, Player>, recent: Result[]) {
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
  if (hired.length > 2) throw new DomainError('Selecione no máximo dois goleiros de aluguel, um por equipe.');
  const options = (ids: number[], team: Team): Team[] => {
    const goalies = hired.filter((id) => ids.includes(id));
    if (goalies.length > 1) return [];
    const keeper = goalies[0];
    if (keeper !== undefined) {
      if (!automatic && (team.mode !== 'hired' || (team.keeper !== null && team.keeper !== keeper))) return [];
      return [{ players: ids, mode: 'hired', keeper }];
    }
    return automatic ? [{ players: ids, mode: 'rotation', keeper: null }] : keeperOptions(ids, team, players);
  };
  let valid = false;
  const ids = [...selected].sort((a, b) => a - b);
  const used = new Set(input.seen);
  const previousKey = previous?.format === format &&
    previous.A.players.length + previous.B.players.length === ids.length &&
    ids.every((id) => previous.A.players.includes(id) || previous.B.players.includes(id)) &&
    sides.every((side) => previous[side].mode === 'rotation' || previous[side].keeper !== null)
    ? combinationKey(previous, ids) : undefined;
  if (previousKey !== undefined) used.add(previousKey);
  const { pairs, reserves } = drawHistory(recent);
  // Use a mesma máscara da divisão para testar as duplas sem percorrer o
  // elenco a cada comparação. Uma dupla repetida em vários jogos pesa mais.
  const frequency = new Map<number, number>();
  for (const [a, b] of pairs) {
    const x = ids.indexOf(a), y = ids.indexOf(b);
    if (x < 0 || y < 0) continue;
    const pair = (1 << x) | (1 << y);
    frequency.set(pair, (frequency.get(pair) ?? 0) + 1);
  }
  const relevant = [...frequency];
  const candidates: { composition: Composition; difference: number; key: number; repeats: number }[] = [];
  let minimum = Infinity;
  // Fourteen participants require at most 16,384 partitions, with balanced sizes pruning most.
  for (let mask = 0; mask < 2 ** ids.length; mask++) {
    const A = ids.filter((_, index) => mask & (1 << index));
    if (Math.abs(2 * A.length - ids.length) > 1) continue;
    if (!locks.every((lock) => A.includes(lock.player) === (lock.side === 'A'))) continue;
    const B = ids.filter((id) => !A.includes(id));
    let repeats = 0;
    for (const [pair, weight] of relevant) {
      const included = mask & pair;
      if (included === 0 || included === pair) repeats += weight;
    }
    const optionsB = options(B, composition.B);
    for (const a of options(A, composition.A)) for (const b of optionsB) {
      const candidate: Composition = { format, A: a, B: b };
      valid = true;
      const key = combinationKey(candidate, ids);
      if (used.has(key)) continue;
      used.add(key);
      const difference = strength(candidate, players).difference!;
      minimum = Math.min(minimum, difference);
      if (difference <= minimum + model.drawTolerance) candidates.push({ composition: candidate, key, difference, repeats });
    }
  }
  // Fixar a margem no mínimo global evita acumular tolerância a cada comparação.
  let best: typeof candidates[number] | undefined;
  let bestPositions = Infinity;
  for (const candidate of candidates) {
    if (candidate.difference > minimum + model.drawTolerance) continue;
    const positions = positionDifference(candidate.composition, players);
    if (!best || positions < bestPositions - 1e-10 ||
      (Math.abs(positions - bestPositions) < 1e-10 && (candidate.repeats < best.repeats ||
        (candidate.repeats === best.repeats && candidate.difference < best.difference - 1e-10)))) {
      best = candidate;
      bestPositions = positions;
    }
  }
  if (!best) throw new DomainError(valid ? 'Não existe outra combinação válida com estas condições. Use Gerar escalação para recomeçar.' :
    'Os bloqueios ou a configuração dos goleiros impedem times válidos com rodízio equilibrado. Cada goleiro de aluguel precisa ser o titular de um time.');
  const lineup = { format, A: rotateReserves(best.composition.A, format, reserves), B: rotateReserves(best.composition.B, format, reserves) };
  return { minimum, suggestion: { composition: lineup, strength: strength(lineup, players), key: best.key, previousKey } };
}
