import type { Composition, Goal, KeeperAppearance, MatchStrength, Participation, Player, RatingModel, Result, Side, Strength, Team } from '@idg/shared';

export const model = {
  version: '1.2.1', initial: 50, provisionalGames: 5, recentGames: 5, calibrationGames: 10,
  initialAfterCollection: 'active-consolidated-role-average',
  weights: { result: .6, margin: .2, individual: .2, lineGoal: .1, lineAssist: .1, goalkeeper: .25, line: .75 },
  keeperReferences: { hired: 70, fixed: 50, rotation: 40 },
  marginScale: 5, goalsTarget: 3, assistsTarget: 3, concededScale: 5,
  learningRate: .18, provisionalRate: .35, recentWeight: .4, expectationScale: 50,
  lineBaseline: 50, drawTolerance: .25,
  keeperCalibration: { initialGoals: 5, priorMatches: 4, opponentAdjustment: .01, priorMinutes: 240, maxMinutes: 600 },
  explanation: 'Resultado ajustado pela expectativa (60%), saldo limitado a ±5 (20%) e desempenho individual (20%). Gols e assistências partem de 50 e atingem 100 com três de cada. Goleiros fixos são avaliados pelos gols esperados e sofridos na partida. No revezamento, todos são avaliados na linha. O rating geral usa 60% do desempenho atual e 40% da média dos últimos cinco, incluindo o atual. Taxa de 35% nas cinco primeiras partidas e 18% depois.',
} satisfies RatingModel;
export const sides: Side[] = ['A', 'B'];
export const opposite = (side: Side): Side => side === 'A' ? 'B' : 'A';
const clamp = (value: number) => Math.max(0, Math.min(100, value));
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function teamStrength(team: Team, format: number, players: Map<number, Player>): Strength {
  const line = team.players.filter((id) => team.mode === 'rotation' || id !== team.keeper)
    .map((id) => players.get(id)?.rating ?? model.initial);
  const goalie = team.keeper === null ? undefined : players.get(team.keeper);
  const keeper = team.mode === 'rotation' ? model.keeperReferences.rotation :
    team.keeper !== null && team.players.includes(team.keeper)
      ? goalie?.keeperByMode?.[team.mode] ?? goalie?.keeperRating ?? model.keeperReferences[team.mode] : null;
  const average = line.length ? mean(line) : null;
  return { line: average, keeper, complete: team.players.length >= format && keeper !== null,
    total: average === null || keeper === null ? null : model.weights.line * average + model.weights.goalkeeper * keeper };
}

export function strength(composition: Composition, players: Map<number, Player>): MatchStrength {
  const A = teamStrength(composition.A, composition.format, players);
  const B = teamStrength(composition.B, composition.format, players);
  return { A, B, difference: A.total === null || B.total === null ? null : Math.abs(A.total - B.total) };
}

export function expectedGoals(goals: number, matches: number) {
  const { initialGoals, priorMatches } = model.keeperCalibration;
  return (goals / 2 + initialGoals * priorMatches) / (matches + priorMatches);
}

export function keeperMeasurement(result: Result, entry: KeeperAppearance) {
  const minutes = entry.full ? 60 : entry.minutes;
  const opponent = opposite(entry.side);
  const goals = result.goals.filter((goal) => goal.side === opponent);
  const conceded = entry.full ? result.score[opponent] : goals.filter((goal) => goal.concededBy === entry.player).length;
  // Sem atribuição, incluir só os jogos sem gols enviesaria as médias e o rating.
  const attributionComplete = entry.full || (result.counts === undefined && goals.every((goal) => goal.concededBy !== null));
  return { conceded, minutes, attributionComplete, measuredMinutes: attributionComplete ? minutes : null };
}

function historicalKeeperPerformance(result: Result, player: Participation, teams: MatchStrength, average: number) {
  let minutes = 0, expected = 0, conceded = 0;
  for (const entry of result.keepers) {
    if (entry.player !== player.player) continue;
    const { measuredMinutes: duration, conceded: goals } = keeperMeasurement(result, entry);
    if (!duration) continue;
    const opponent = opposite(entry.side);
    const attack = (teams[opponent].line ?? model.initial) - model.initial;
    expected += average * (1 + attack * model.keeperCalibration.opponentAdjustment) * duration / 60;
    conceded += goals;
    minutes += duration;
  }
  if (!minutes) return null;
  const score = clamp(50 + (expected - conceded) * 60 / minutes * 50 / model.concededScale);
  return { minutes, games: minutes / 60, expected, score };
}

function keeperPerformance(result: Result, player: Participation, teams: MatchStrength, average: number) {
  const entry = result.keepers.find((keeper) => keeper.player === player.player);
  if (!entry) return null;
  if (!entry.full) return historicalKeeperPerformance(result, player, teams, average);
  const opponent = opposite(entry.side);
  const attack = (teams[opponent].line ?? model.initial) - model.initial;
  const expected = average * (1 + attack * model.keeperCalibration.opponentAdjustment);
  return { minutes: 60, games: 1, expected, score: clamp(50 + (expected - result.score[opponent]) * 50 / model.concededScale) };
}

export function expectedResult(difference: number, scale: number) {
  return clamp(50 + difference * 50 / scale);
}

export function evaluate(result: Result, player: Participation, teams: MatchStrength, previous: Player, recent: number[],
  average = model.keeperCalibration.initialGoals, priorKeeperGames = 0) {
  const side = player.reference;
  const margin = result.score[side] - result.score[opposite(side)];
  const actual = margin > 0 ? 100 : margin < 0 ? 0 : 50;
  const expected = expectedResult((teams[side].total ?? 50) - (teams[opposite(side)].total ?? 50), model.expectationScale);
  const outcome = clamp(50 + (actual - expected) / 2);
  const collective = clamp(50 + 50 * margin / model.marginScale);
  const goals = result.counts ? result.counts.filter((row) => row.player === player.player).reduce((sum, row) => sum + row.goals, 0) : result.goals.filter((goal) => !goal.own && goal.author === player.player).length;
  const assists = result.counts ? result.counts.filter((row) => row.player === player.player).reduce((sum, row) => sum + row.assists, 0) : result.goals.filter((goal) => !goal.own && goal.assist === player.player).length;
  const keeper = keeperPerformance(result, player, teams, average);
  const keeperComponent = keeper ? 50 + (keeper.score - 50) * keeper.games : 50;
  const contribution = (count: number, target: number) => clamp(model.lineBaseline + (100 - model.lineBaseline) * count / target);
  const individual = player.role === 'keeper' ? keeperComponent * model.weights.individual :
    contribution(goals, model.goalsTarget) * model.weights.lineGoal + contribution(assists, model.assistsTarget) * model.weights.lineAssist;
  const performance = outcome * model.weights.result + collective * model.weights.margin + individual;
  const rate = previous.appearances < model.provisionalGames ? model.provisionalRate : model.learningRate;
  const history = [...recent, performance].slice(-model.recentGames);
  const target = (1 - model.recentWeight) * performance + model.recentWeight * mean(history);
  const after = clamp(previous.rating + rate * (target - previous.rating));
  const keeperTeam = result.keepers.find((entry) => entry.player === player.player && entry.side === side) ?? result.keepers.find((entry) => entry.player === player.player);
  const teamMode = keeperTeam ? result.composition[keeperTeam.side].mode : result.composition[side].mode;
  const keeperBefore = previous.keeperByMode?.[teamMode] ?? previous.keeperRating ?? model.keeperReferences[teamMode];
  let keeperByMode = previous.keeperByMode;
  let keeperAfter = previous.keeperRating;
  // A mesma evidência atualiza cada estimativa a partir da sua própria referência.
  // A força coletiva do revezamento continua fixa, sem depender de quem iniciou no gol.
  if (keeper) {
    const calibration = model.keeperCalibration;
    // O contrato 1.2.1 guarda os limites equivalentes a 4 e 10 jogos em minutos.
    const keeperRate = keeper.games / Math.min(calibration.maxMinutes / 60, calibration.priorMinutes / 60 + priorKeeperGames + keeper.games);
    const update = (mode: Team['mode']) => {
      const before = previous.keeperByMode?.[mode] ?? (mode === teamMode ? keeperBefore : model.keeperReferences[mode]);
      return clamp(before + keeperRate * (keeper.score - before));
    };
    keeperByMode = { fixed: update('fixed'), hired: update('hired'), rotation: update('rotation') };
    keeperAfter = keeperByMode[teamMode];
  }
  return { player: player.player, before: previous.rating, after,
    keeperBefore: keeper === null ? previous.keeperRating : keeperBefore,
    keeperAfter,
    ...(keeperByMode && { keeperByMode }),
    ...(keeper && { keeperMinutes: keeper.minutes, keeperExpectedGoals: keeper.expected }),
    performance, appearances: previous.appearances + 1, version: model.version };
}

export function effectiveKeepers(result: Result): KeeperAppearance[] {
  const keepers = [...result.keepers];
  for (const side of sides) {
    const team = result.composition[side];
    if (team.mode !== 'rotation' && team.keeper !== null && !keepers.some((entry) => entry.side === side && entry.player === team.keeper)) {
      keepers.push({ player: team.keeper, side, full: true, minutes: 60 });
    }
  }
  return keepers;
}

export function goalSide(goal: Goal) { return goal.own ? opposite(goal.side) : goal.side; }
