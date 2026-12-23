import type { Composition, Goal, KeeperAppearance, MatchStrength, Participation, Player, RatingModel, Result, Side, Strength, Team } from '@idg/shared';

export const model: RatingModel = {
  version: '1.1.0', initial: 50, provisionalGames: 5, recentGames: 5, calibrationGames: 10,
  initialAfterCollection: 'active-consolidated-role-average',
  weights: { result: .6, margin: .2, individual: .2, lineGoal: .1, lineAssist: .1, goalkeeper: .25, line: .75 },
  keeperReferences: { hired: 70, fixed: 50, rotation: 40 },
  marginScale: 5, goalsTarget: 3, assistsTarget: 3, concededScale: 5,
  learningRate: .18, provisionalRate: .35, recentWeight: .4, expectationScale: 50,
  explanation: 'Resultado = 50 + (resultado de 0, 50 ou 100 − expectativa) ÷ 2, com expectativa = 50 + diferença de força, limitado a 0–100 (60%), saldo limitado a ±5 gols (20%) e desempenho individual (20%, gols e assistências com 10% cada, até 3 por jogo). No gol, desempenho = 100 − 20 × gols sofridos por 60 minutos, limitado a 0–100. Se a atribuição ou duração estiver incompleta, usa-se 50 como componente neutro. Atualização: rating anterior + taxa × (60% desempenho atual + 40% média dos últimos cinco desempenhos, incluindo o atual − rating anterior). Taxa de 35% nas cinco primeiras partidas e 18% depois. Ratings limitados a 0–100.',
};
export const sides: Side[] = ['A', 'B'];
export const opposite = (side: Side): Side => side === 'A' ? 'B' : 'A';
const clamp = (value: number) => Math.max(0, Math.min(100, value));
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function teamStrength(team: Team, format: number, players: Map<number, Player>): Strength {
  const line = team.players.filter((id) => team.mode === 'rotation' || id !== team.keeper)
    .map((id) => players.get(id)?.rating ?? model.initial);
  const keeper = team.mode === 'rotation' ? model.keeperReferences.rotation :
    team.keeper !== null && team.players.includes(team.keeper)
      ? players.get(team.keeper)?.keeperRating ?? model.keeperReferences[team.mode] : null;
  const average = line.length ? mean(line) : null;
  return { line: average, keeper, complete: team.players.length >= format && keeper !== null,
    total: average === null || keeper === null ? null : model.weights.line * average + model.weights.goalkeeper * keeper };
}

export function strength(composition: Composition, players: Map<number, Player>): MatchStrength {
  const A = teamStrength(composition.A, composition.format, players);
  const B = teamStrength(composition.B, composition.format, players);
  return { A, B, difference: A.total === null || B.total === null ? null : Math.abs(A.total - B.total) };
}

function keeperPerformance(result: Result, player: Participation): number | null {
  const appearances = result.keepers.filter((entry) => entry.player === player.player);
  const measures: number[] = [];
  for (const entry of appearances) {
    const conceded = result.goals.filter((goal) => goal.side === opposite(entry.side));
    const duration = entry.full ? 60 : entry.minutes;
    if (!duration || (!entry.full && (result.counts ? result.score[opposite(entry.side)] > 0 : conceded.some((goal) => goal.concededBy === null)))) continue;
    const count = entry.full ? result.score[opposite(entry.side)] : conceded.filter((goal) => goal.concededBy === entry.player).length;
    measures.push(clamp(100 - (100 / model.concededScale) * count * 60 / duration));
  }
  return measures.length ? mean(measures) : null;
}

export function evaluate(result: Result, player: Participation, teams: MatchStrength, previous: Player, recent: number[]) {
  const side = player.reference;
  const margin = result.score[side] - result.score[opposite(side)];
  const actual = margin > 0 ? 100 : margin < 0 ? 0 : 50;
  const expected = clamp(50 + ((teams[side].total ?? 50) - (teams[opposite(side)].total ?? 50)) * 50 / model.expectationScale);
  const outcome = clamp(50 + (actual - expected) / 2);
  const collective = clamp(50 + 50 * margin / model.marginScale);
  const goals = result.counts ? result.counts.filter((row) => row.player === player.player).reduce((sum, row) => sum + row.goals, 0) : result.goals.filter((goal) => !goal.own && goal.author === player.player).length;
  const assists = result.counts ? result.counts.filter((row) => row.player === player.player).reduce((sum, row) => sum + row.assists, 0) : result.goals.filter((goal) => !goal.own && goal.assist === player.player).length;
  const keeper = keeperPerformance(result, player);
  const individual = player.role === 'keeper' ? (keeper ?? 50) * model.weights.individual :
    clamp(goals * 100 / model.goalsTarget) * model.weights.lineGoal + clamp(assists * 100 / model.assistsTarget) * model.weights.lineAssist;
  const performance = outcome * model.weights.result + collective * model.weights.margin + individual;
  const rate = previous.appearances < model.provisionalGames ? model.provisionalRate : model.learningRate;
  const history = [...recent, performance].slice(-model.recentGames);
  const target = (1 - model.recentWeight) * performance + model.recentWeight * mean(history);
  const after = clamp(previous.rating + rate * (target - previous.rating));
  const keeperTeam = result.keepers.find((entry) => entry.player === player.player && entry.side === side) ?? result.keepers.find((entry) => entry.player === player.player);
  const teamMode = keeperTeam ? result.composition[keeperTeam.side].mode : result.composition[side].mode;
  const keeperBefore = previous.keeperRating ?? model.keeperReferences[teamMode];
  return { player: player.player, before: previous.rating, after,
    keeperBefore: keeper === null ? previous.keeperRating : keeperBefore,
    keeperAfter: keeper === null ? previous.keeperRating : clamp(keeperBefore + rate * (keeper - keeperBefore)),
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
