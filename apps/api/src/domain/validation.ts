import { z } from 'zod';
import type { Composition, Goal, HistoricalLineups, Match, MatchInput, Player, PlayerCount, Result, Side } from '@idg/shared';
import { effectiveKeepers, goalSide, opposite, sides, teamStrength } from './rating.js';

const id = z.number().int().positive().safe();
const side = z.enum(['A', 'B']);
const ids = z.array(id).max(100);
const draftId = z.number().int().nonnegative().safe();
const team = z.object({ players: ids, mode: z.enum(['hired', 'fixed', 'rotation']), keeper: id.nullable(),
  positions: z.record(z.string().regex(/^\d+$/), z.enum(['goleiro', 'fixo', 'ala', 'pivô'])).optional() }).strict();
export const compositionSchema = z.object({ format: z.union([z.literal(4), z.literal(5)]), A: team, B: team }).strict();
const count = z.number().int().min(0).max(200);
const countsSchema = z.array(z.object({ side, player: id, goals: count, assists: count, ownGoals: count }).strict()).max(200);
export const matchDate = z.iso.date().refine((value) => Number(value.slice(0, 4)) >= 2027, 'A temporada inicial é 2027.');
export const matchRevision = z.number().int().nonnegative();
export const externalBackupDate = z.iso.datetime({ offset: true }).refine(value => Number.isFinite(Date.parse(value))).nullable();
export const countChangeSchema = z.object({ actionId: z.uuid(), revision: matchRevision, liveRevision: matchRevision, side, player: id,
  field: z.enum(['goals', 'assists', 'ownGoals']), delta: z.union([z.literal(1), z.literal(-1)]) }).strict();
const participant = z.object({ player: id, sides: z.array(side).min(1).max(2), reference: side, role: z.enum(['line', 'keeper']) }).strict();
export const storedResultSchema = z.object({
  teamNames: z.object({ A: z.string().trim().max(60), B: z.string().trim().max(60) }).strict().optional(),
  composition: compositionSchema,
  participants: z.array(participant).max(100),
  score: z.object({ A: z.number().int().min(0).max(200), B: z.number().int().min(0).max(200) }).strict(),
  counts: countsSchema.optional(),
  liveSource: z.object({ date: matchDate, counts: countsSchema, liveRevision: matchRevision.optional() }).strict().optional(),
  goals: z.array(z.object({ side, author: draftId, assist: id.nullable(), own: z.boolean(), concededBy: id.nullable() }).strict()).max(400),
  keepers: z.array(z.object({ player: draftId, side, full: z.boolean(), minutes: z.number().int().min(1).max(60).nullable() }).strict()).max(200),
}).strict();
// Só a entrada do formulário pode omitir campos que a finalização preenche.
const resultSchema = storedResultSchema.extend({
  participants: z.array(participant.extend({ role: participant.shape.role.default('line') })).max(100),
  keepers: storedResultSchema.shape.keepers.default([]),
});

export const playerSchema = z.object({
  name: z.string().trim().min(1).max(150),
  nickname: z.string().trim().max(100),
  photo: z.string().max(500000).refine((value) => !value || /^https:\/\/[^\s]+$/i.test(value) || /^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(value), 'Foto inválida.'),
  positions: z.array(z.enum(['goleiro', 'fixo', 'ala', 'pivô'])).max(2).refine((values) => new Set(values).size === values.length),
  hired: z.boolean(), active: z.boolean(),
}).strict();
export const matchSchema = z.object({
  requestKey: z.uuid().optional(),
  date: matchDate,
  status: z.enum(['draft', 'confirmed', 'finalized', 'cancelled']),
  selected: ids, planned: compositionSchema, result: resultSchema.nullable(), cancellation: z.string().trim().max(500),
  resetResult: z.boolean().optional(),
  resetCounts: countsSchema.optional(),
  cancelCounts: countsSchema.optional(),
  expectedLiveRevision: matchRevision.optional(),
}).strict();
export const previewSchema = z.object({ date: matchSchema.shape.date, composition: compositionSchema, id: id.optional(),
  effective: z.boolean().optional() }).strict();
export const drawSchema = previewSchema.omit({ effective: true }).extend({
  selected: z.array(id).max(14),
  locks: z.array(z.object({ player: id, side }).strict()).max(14),
  automaticKeepers: z.boolean(),
  previous: compositionSchema.optional(),
  seen: z.array(z.number().int().min(0).max(0xffffff)).max(100000).optional(),
}).strict();

export class DomainError extends Error {}
export class PlayerConflict extends DomainError {}
export class MatchConflict extends DomainError {
  constructor(message: string, readonly matchId?: number) { super(message); }
}
function require(condition: unknown, message: string): asserts condition {
  if (!condition) throw new DomainError(message);
}
const unique = (values: unknown[]) => new Set(values).size === values.length;

// O cadastro atual não muda retroativamente a função em uma partida já encerrada.
export function hiredIds(players: Map<number, Player>, historical?: Composition) {
  const hired = new Set([...players.values()].filter((player) => player.hired).map((player) => player.id));
  if (historical) for (const side of sides) {
    const team = historical[side];
    for (const id of team.players) {
      if (team.mode !== 'hired' || team.keeper !== id) hired.delete(id);
    }
  }
  return hired;
}

export function validateHiredKeepers(composition: Composition, hired: Set<number>,
  historical?: Composition, periods: Result['keepers'] = []) {
  // A prévia e a edição só podem repetir os dois vínculos parciais já comprovados.
  const shared = composition.A.keeper;
  const legacy = shared !== null && historical && sides.every(side =>
    composition[side].mode === 'hired' && composition[side].keeper === shared &&
    historical[side].mode === 'hired' && historical[side].keeper === shared && historical[side].players.includes(shared) &&
    periods.some(entry => !entry.full && entry.side === side && entry.player === shared));
  for (const side of sides) {
    const team = composition[side];
    for (const id of team.players) {
      if (legacy && id === shared) continue;
      if (!hired.has(id) && !(team.mode === 'hired' && team.keeper === id)) continue;
      require(team.mode === 'hired' && team.keeper === id && !composition[opposite(side)].players.includes(id),
        'O goleiro de aluguel deve ficar exclusivamente no gol de um time, sem revezamento.');
    }
  }
}

export function effectiveSizeWarning({ format, A, B }: Composition) {
  const total = new Set([...A.players, ...B.players]).size;
  const min = 2 * format, max = 2 * (format + 2);
  if (total < min) return `Participantes efetivos únicos insuficientes para o formato. São ${total} de ${min} necessários.`;
  if (total > max) return `Participantes efetivos únicos acima do limite do formato. São ${total} para um máximo de ${max}.`;
  return null;
}

export function validateComposition(composition: Composition, selected: number[], complete: boolean, effective = false,
  publicationVersion?: string) {
  // O modelo 1.0.0 exigia times completos, mas ainda não limitava a distribuição das reservas.
  const checkReserves = complete && !effective && publicationVersion !== '1.0.0';
  for (const side of sides) {
    const team = composition[side];
    require(unique(team.players), 'Jogador repetido no time ' + side);
    require(team.players.every((player) => selected.includes(player)), 'Time contém jogador fora da lista.');
    require(team.keeper === null || team.players.includes(team.keeper), 'Goleiro precisa integrar o time ' + side);
    require(Object.keys(team.positions ?? {}).every((id) => team.players.includes(Number(id))), 'Posição indicada para jogador fora do time ' + side);
    require(team.mode !== 'rotation' || team.keeper === null, 'Revezamento não possui goleiro fixo.');
    if (complete) {
      require(team.players.length >= composition.format, 'Time ' + side + ' possui vagas insuficientes.');
      if (checkReserves) require(team.players.length <= composition.format + 2, 'Time ' + side + ' admite até dois jogadores em rodízio.');
      require(team.mode === 'rotation' || team.keeper !== null, 'Defina o goleiro do time ' + side);
    }
  }
  const assigned = [...composition.A.players, ...composition.B.players];
  if (!effective) require(unique(assigned), 'Jogador em dois times planejados.');
  if (complete) require(selected.every((player) => assigned.includes(player)), 'Todos os participantes devem integrar um time.');
  if (complete && effective) {
    const warning = effectiveSizeWarning(composition);
    if (warning) throw new DomainError(warning);
  }
  if (checkReserves) require(Math.abs(composition.A.players.length - composition.B.players.length) <= 1, 'Distribua o rodízio com diferença máxima de um jogador.');
}

export function countedScore(counts: PlayerCount[], side: Side) {
  return counts.reduce((sum, row) => sum + (row.side === side ? row.goals : row.ownGoals), 0);
}
export function validateCounts(counts: PlayerCount[], composition: Composition, score: Record<Side, number>) {
  require(unique(counts.map((row) => row.side + ':' + row.player)), 'Contador duplicado.');
  require(counts.every((row) => composition[row.side].players.includes(row.player) &&
    [row.goals, row.assists, row.ownGoals].every((n) => Number.isInteger(n) && n >= 0 && n <= 200)), 'Contador inválido ou jogador fora da escalação.');
  for (const side of sides) {
    const team = counts.filter((row) => row.side === side);
    const regular = team.reduce((sum, row) => sum + row.goals, 0);
    require(score[side] <= 200 && countedScore(counts, side) === score[side], 'Placar não corresponde aos gols do time ' + side);
    require(team.reduce((sum, row) => sum + row.assists, 0) <= regular &&
      team.every((row) => row.assists + row.goals <= regular), 'Assistências incompatíveis com os gols do time ' + side + '.');
  }
}
function validateResult(result: Result, selected: number[]) {
  const participants = result.participants;
  const actual = participants.map((entry) => entry.player);
  require(unique(actual), 'Participação duplicada.');
  require(actual.every((player) => selected.includes(player)), 'Participante não está na lista.');
  validateComposition(result.composition, actual, true, true);
  const belongs = (player: number, side: Side) => participants.some((entry) => entry.player === player && entry.sides.includes(side));
  for (const entry of participants) {
    require(unique(entry.sides) && entry.sides.includes(entry.reference), 'Time de referência deve corresponder à participação.');
    for (const side of sides) require(entry.sides.includes(side) === result.composition[side].players.includes(entry.player), 'Vínculos efetivos inconsistentes.');
  }

  const keepers = result.keepers;
  require(unique(keepers.map((entry) => entry.side + ':' + entry.player)), 'Atuação no gol duplicada.');
  for (const side of sides) {
    const team = result.composition[side];
    const entries = keepers.filter((entry) => entry.side === side);
    require(entries.every((entry) => belongs(entry.player, side)), 'Goleiro sem participação efetiva.');
    require(entries.every((entry) => !entry.full || entry.minutes === null || entry.minutes === 60), 'Atuação integral deve ter 60 minutos.');
    require(entries.every((entry) => entry.full || entry.minutes !== 60), 'Atuação parcial deve ter menos de 60 minutos.');
    require(entries.reduce((sum, entry) => sum + (entry.full ? 60 : entry.minutes ?? 0), 0) <= 60, 'Tempo total no gol superior a 60 minutos.');
    require(!entries.some((entry) => entry.full) || entries.length === 1, 'Uma atuação integral exclui outras atuações no gol do mesmo time.');
    require(entries.every((entry) => !entry.full || (team.mode !== 'rotation' && entry.player === team.keeper)), 'Atuação integral exige goleiro fixo identificado no time.');
    if (team.mode !== 'rotation') require(entries.some((entry) => entry.player === team.keeper), 'Atuação do goleiro fixo ausente.');
  }
  for (const entry of participants) {
    const acts = keepers.filter((keeper) => keeper.player === entry.player);
    require(acts.reduce((total, keeper) => total + (keeper.full ? 60 : keeper.minutes ?? 0), 0) <= 60, 'Tempo total do jogador no gol superior a 60 minutos.');
    require(!acts.some((keeper) => keeper.full) || entry.role === 'keeper', 'Confira o goleiro da escalação efetiva.');
    require(entry.role !== 'keeper' || acts.length > 0, 'Função goleiro exige atuação identificada.');
    require(!acts.some((keeper) => keeper.full) || entry.sides.length === 1, 'Goleiro integral não pode atuar nos dois lados.');
  }

  if (result.counts) {
    require(result.goals.length === 0, 'Use somente o contador ou os eventos de gol.');
    validateCounts(result.counts, result.composition, result.score);
    return result;
  }
  for (const goal of result.goals) {
    require(belongs(goal.author, goalSide(goal)), 'Autor incompatível com o time do gol.');
    require(!goal.own || goal.assist === null, 'Gol contra não possui assistência.');
    require(goal.assist === null || (goal.assist !== goal.author && belongs(goal.assist, goal.side)), 'Assistência inválida.');
    require(goal.concededBy === null || keepers.some((entry) => entry.player === goal.concededBy && entry.side === opposite(goal.side)), 'Goleiro que sofreu o gol não possui atuação no gol adversário.');
  }
  for (const side of sides) require(result.goals.filter((goal) => goal.side === side).length === result.score[side], 'Placar não corresponde aos eventos do time ' + side);
  return result;
}

const rating = z.number().min(0).max(100);
export const storedPlayerRatings = z.object({ rating, keeper_rating: rating.nullable() });
const sqliteBoolean = z.union([z.literal(0), z.literal(1)]);
export const storedPlayerFields = playerSchema.omit({ positions: true }).extend({
  hired: sqliteBoolean, active: sqliteBoolean,
}).strip();
export const storedEstimate = z.object({ year: z.number().int().min(2027).max(9999), rating });
const completeTeam = z.object({ line: rating, keeper: rating, total: rating, complete: z.literal(true) });
export const storedStrength = z.object({ A: completeTeam, B: completeTeam, difference: rating });
export const storedRating = z.object({ player: id, before: rating, after: rating, appearances: id });
export const storedLineups = z.object({
  planned: compositionSchema,
  effective: compositionSchema,
  protectedGoals: z.array(z.object({ side, concededBy: id })).max(400).optional(),
});
const weight = z.number().min(0).max(1);
const strengthParameters = z.object({
  version: z.string().min(1),
  weights: z.object({ line: weight, goalkeeper: weight }),
  keeperReferences: z.object({ fixed: rating, hired: rating, rotation: rating }),
});
// O histórico efetivo também alimenta a elegibilidade e a previsão da calibração.
export const storedModel = strengthParameters.extend({
  provisionalGames: z.number().int().positive(),
  expectationScale: z.number().positive(),
});
// Apenas os campos utilizados da publicação, inclusive nas versões antigas do modelo.
const publicationSchema = z.object({
  date: matchDate, composition: compositionSchema, strength: storedStrength, version: z.string().min(1),
  ratings: z.array(z.object({ id, positions: playerSchema.shape.positions, rating,
    keeperRating: rating.nullable(), keeperByMode: strengthParameters.shape.keeperReferences.optional() })),
  parameters: strengthParameters,
});

export function validateStoredPlan(planned: unknown, selected: unknown, confirmed: boolean, publicationVersion?: string) {
  const roster = ids.parse(selected);
  require(unique(roster), 'Participantes selecionados em duplicidade.');
  const composition = compositionSchema.parse(planned);
  validateComposition(composition, roster, confirmed, false, publicationVersion);
  return composition;
}

export function validateStoredLiveCounts(value: unknown, planned: Composition, status: string) {
  const counts = countsSchema.parse(value);
  if (!counts.length) return;
  require(status === 'draft' || status === 'confirmed', 'Partida encerrada com placar ao vivo.');
  validateCounts(counts, planned, { A: countedScore(counts, 'A'), B: countedScore(counts, 'B') });
}

export function validatePublication(value: unknown, registered: ReadonlySet<number>) {
  const publication = publicationSchema.parse(value);
  // A primeira divulgação pode ter atletas diferentes da lista atual.
  const roster = publication.ratings.map(row => row.id);
  require(unique(roster) && roster.every(id => registered.has(id)) &&
    publication.version === publication.parameters.version, 'Publicação inconsistente.');
  validateComposition(publication.composition, roster, true, false, publication.version);
  const { strength, composition, parameters } = publication;
  const players = new Map(publication.ratings.map(row => [row.id, row]));
  // Use os pesos da divulgação e tolere apenas ruído de ponto flutuante.
  for (const side of sides) {
    const { line, keeper, total } = strength[side];
    const expected = teamStrength(composition[side], composition.format, players, parameters);
    require(expected.line !== null && expected.keeper !== null && expected.total !== null &&
      Math.abs(line - expected.line) <= 1e-12 && Math.abs(keeper - expected.keeper) <= 1e-12 &&
      Math.abs(total - expected.total) <= 1e-12,
      'Força publicada incompatível com os componentes do time ' + side + '.');
  }
  require(Math.abs(strength.difference - Math.abs(strength.A.total - strength.B.total)) <= 1e-12,
    'Diferença incompatível com as forças publicadas.');
  return publication;
}

// O histórico usa as atuações gravadas, inclusive períodos parciais, sem aplicar
// a função do cadastro atual nem derivar novos papéis durante a restauração.
export function validateStoredResult(result: unknown, selected: unknown) {
  return validateResult(storedResultSchema.parse(result), ids.parse(selected));
}

export function validateFixedKeepers(composition: Composition, previous?: Result | null,
  periods = previous?.keepers ?? []) {
  for (const side of sides) {
    const team = composition[side];
    if (periods.some((entry) => !entry.full && entry.side === side)) {
      require(team.mode === previous?.composition[side].mode && team.keeper === previous.composition[side].keeper,
        'Preserve a modalidade e o goleiro do período histórico.');
    } else if (team.keeper !== null) {
      require(!composition[opposite(side)].players.includes(team.keeper),
        'O goleiro fixo joga a partida integral em uma única equipe.');
    }
  }
}

// Somente registros anteriores à simplificação podem conservar períodos parciais.
function automaticRoles(result: Result, saved?: Match): Result {
  const previous = saved?.result;
  const provisional = saved && saved.status !== 'finalized' && !saved.historicalLineups;
  const { composition, keepers } = result;
  const partial = keepers.filter((entry) => !entry.full);
  const old = previous?.keepers.filter((entry) => !entry.full) ?? [];
  // Mesmo num 0 × 0, só o registro por eventos permite medir períodos parciais.
  if (previous && old.length && (!provisional || partial.length)) {
    require((previous.counts === undefined) === (result.counts === undefined),
      'Preserve o formato de registro dos gols para manter a avaliação dos períodos históricos.');
  }
  // Antes da finalização, permite excluir lançamentos antigos, sem criar, duplicar
  // ou alterar os períodos mantidos. Cada linha original só pode ser usada uma vez.
  let retained = 0;
  for (const entry of old) {
    const next = partial[retained];
    if (next && entry.side === next.side && entry.player === next.player && entry.minutes === next.minutes) retained++;
  }
  require(retained === partial.length && (provisional || partial.length === old.length),
    'A atuação do jogador no gol é integral e automática. Não altere períodos históricos.');
  if (previous && !provisional) for (const entry of old) {
    require(composition[entry.side].players.includes(entry.player) &&
      result.participants.some((p) => p.player === entry.player && p.sides.includes(entry.side)),
      'Preserve a participação do goleiro do período histórico.');
    const attributed = (goals: Pick<Goal, 'side' | 'concededBy'>[]) => goals.filter((goal) =>
      goal.side === opposite(entry.side) && goal.concededBy === entry.player).length;
    const protectedGoals = saved?.historicalLineups?.protectedGoals ?? previous.goals;
    require(attributed(result.goals) >= attributed(protectedGoals), 'Preserve os gols atribuídos ao goleiro do período histórico.');
  }
  validateFixedKeepers(composition, previous, partial);
  const participants = result.participants.map((entry) => {
    const historical = partial.some((k) => k.player === entry.player);
    const fixed = sides.some((side) => composition[side].keeper === entry.player);
    const role = historical ? previous?.participants.find((p) => p.player === entry.player)?.role : undefined;
    return { ...entry, role: role ?? (fixed ? 'keeper' as const : 'line' as const) };
  });
  return { ...result, participants };
}

export function historicalLineups(match: Pick<Match, 'status' | 'planned' | 'result' | 'date' | 'historicalLineups'>, date: string) {
  const history: HistoricalLineups | null | undefined = match.status === 'finalized' && match.result
    ? { planned: match.planned, effective: match.result.composition }
    : match.date === date ? match.historicalLineups : null;
  // Em recuperações antigas sem referência separada, proteja o que já estava salvo.
  // Uma lista vazia também é uma referência e não deve incorporar edições provisórias.
  if (!history || history.protectedGoals || !match.result?.keepers.some(entry => !entry.full)) return history;
  const protectedGoals = match.result.goals.filter(goal => goal.concededBy !== null)
    .map(({ side, concededBy }) => ({ side, concededBy }));
  return { ...history, protectedGoals };
}

// Uma preparação admite campos em branco, mas todos os IDs preenchidos precisam
// estar disponíveis no editor. liveSource é a fotografia da consulta anterior.
export function validateDraftPlayers(result: Result, selected: number[]) {
  const members = sides.flatMap(side => {
    const team = result.composition[side];
    return [...team.players, team.keeper, ...Object.keys(team.positions ?? {}).map(Number)];
  });
  require([...members, ...result.participants.map(p => p.player),
    ...result.goals.flatMap(g => [g.author, g.assist, g.concededBy]),
    ...(result.counts ?? []).map(row => row.player), ...result.keepers.map(k => k.player)]
    .every(id => id === null || id === 0 || selected.includes(id)), 'Resultado possui jogador fora da lista.');
}

export function validateMatch(input: MatchInput, players: Map<number, Player>, previous?: Match): MatchInput {
  require(unique(input.selected), 'Participantes selecionados em duplicidade.');
  require(input.selected.every((player) => players.has(player)), 'Jogador desconhecido.');
  require(input.selected.every((player) => players.get(player)?.active || input.status !== 'confirmed'), 'Selecione apenas jogadores ativos.');
  validateComposition(input.planned, input.selected, input.status === 'confirmed');
  const historical = previous && historicalLineups(previous, input.date);
  if (historical && previous?.result?.keepers.some((entry) => !entry.full)) {
    require(input.result, 'Preserve o resultado com períodos históricos no gol.');
  }
  if (input.result) input = { ...input, result: automaticRoles(input.result, previous) };
  if (input.status !== 'cancelled') {
    validateHiredKeepers(input.planned, hiredIds(players, historical?.planned));
    if (input.result) {
      const { composition, keepers } = input.result;
      const hired = hiredIds(players, historical?.effective);
      validateHiredKeepers(composition, hired, historical?.effective, previous?.result?.keepers);
      for (const entry of keepers) {
        const team = composition[entry.side];
        // automaticRoles já conferiu jogador, lado, duração, modalidade e gols
        // dos períodos protegidos. A exceção não vale para um rascunho novo.
        if (!entry.full && historical?.effective[entry.side].mode === 'hired') continue;
        if (team.mode === 'hired' || hired.has(entry.player)) {
          require(team.mode === 'hired' && entry.player === team.keeper && entry.full,
            'Goleiro de aluguel atua a partida integral, sem revezamento.');
        }
      }
    }
  }
  if (input.status === 'finalized') {
    require(input.result, 'Registre o resultado antes de finalizar.');
    // Só o formulário pode omitir as atuações integrais. O recálculo usa a lista gravada.
    const result = { ...input.result, keepers: effectiveKeepers(input.result) };
    return { ...input, result: validateResult(result, input.selected) };
  }
  if (input.result) validateDraftPlayers(input.result, input.selected);
  return input;
}
