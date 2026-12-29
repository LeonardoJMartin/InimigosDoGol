import { setImmediate } from 'node:timers/promises';
import type { CalibrationEntry, CalibrationMetric, CalibrationStatus, Match, Player, Result } from '@idg/shared';
import { searchDraw } from './draw.js';
import { expectedResult, model, sides, strength } from './rating.js';
import { DomainError, validateComposition } from './validation.js';

type FinalMatch = Match & { result: Result };
const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

function metric(value: number | null, count: number, target: number, limit: number, lowerIsBetter = false, minimum = 5): CalibrationMetric {
  const reaches = (boundary: number) => value !== null && (lowerIsBetter ? value <= boundary : value >= boundary);
  const grade = count < minimum || value === null ? 'insufficient' : reaches(target) ? 'pass' : reaches(limit) ? 'watch' : 'fail';
  return { value, count, target, limit, lowerIsBetter, minimum, grade };
}

export function favoritism(difference: number): CalibrationEntry['favoritism'] {
  const distance = Math.abs(difference);
  return distance <= 3 ? 'balanced' : distance <= 5 ? 'slight' : distance <= 10 ? 'moderate' : 'strong';
}

export function summarizeCalibration(sample: CalibrationEntry[], changes: number[]) {
  const balanced = sample.filter((entry) => entry.favoritism === 'balanced');
  const favorites = sample.filter((entry) => entry.favoritism !== 'balanced');
  const simulations = sample.filter((entry) => !('skipped' in entry.simulation));
  const proportion = (entries: CalibrationEntry[], test: (entry: CalibrationEntry) => boolean) =>
    entries.length ? 100 * entries.filter(test).length / entries.length : null;
  const modelError = mean(sample.map((entry) => (entry.predictedA - entry.actualA) ** 2));
  const neutralError = mean(sample.map((entry) => (50 - entry.actualA) ** 2));
  // Com empates em toda a amostra, o erro neutro é zero e não existe ganho relativo definido.
  const improvement = neutralError && modelError !== null ? 100 * (neutralError - modelError) / neutralError : null;
  const metrics = {
    favorites: metric(mean(favorites.map((entry) => entry.difference > 0 ? entry.actualA : 100 - entry.actualA)), favorites.length, 60, 50),
    balanced: metric(proportion(balanced, (entry) => Math.abs(entry.margin) <= 2), balanced.length, 70, 50),
    blowouts: metric(proportion(balanced, (entry) => Math.abs(entry.margin) >= 5), balanced.length, 15, 30, true),
    stability: metric(mean(changes), changes.length, 5, 8, true),
    improvement: metric(improvement, sample.length, 5, 0),
    simulation: metric(proportion(simulations, (entry) => 'difference' in entry.simulation), simulations.length, 100, 100, false, 1),
  };
  const grades = Object.values(metrics).map((entry) => entry.grade);
  const recommendation: CalibrationStatus['recommendation'] = sample.length < model.calibrationGames ? 'collect'
    : grades.includes('fail') ? 'recalibrate'
    : grades.includes('insufficient') || metrics.improvement.grade !== 'pass' || metrics.simulation.grade !== 'pass' ? 'review'
    : 'ready';
  const nextReview = [10, 15, 20, 30, 50].find((count) => count > sample.length) ?? (Math.floor(sample.length / 25) + 1) * 25;
  return { metrics, recommendation, nextReview, modelError, neutralError };
}

function simulate(match: FinalMatch, roster: Map<number, Player>, recent: Result[]): CalibrationEntry['simulation'] {
  const { composition, participants } = match.result;
  if (composition.A.keeper !== null && composition.A.keeper === composition.B.keeper) {
    return { skipped: 'O mesmo goleiro atuou pelos dois times.' };
  }
  const selected = participants.map((entry) => entry.player);
  const players = new Map<number, Player>();
  // As forças efetivas já contêm o valor do goleiro antes do jogo, inclusive na estreia.
  for (const id of selected) {
    const published = match.lastPublished?.ratings.find((row) => row.id === id);
    const athlete = published ?? roster.get(id);
    const snapshot = match.ratings.find((row) => row.player === id);
    if (!athlete || !snapshot) return { error: 'Histórico individual incompleto.' };
    const side = sides.find((key) => composition[key].keeper === id);
    // Preferências editadas depois do jogo não podem mudar o desempate histórico.
    const recorded = sides.flatMap((key) => composition[key].positions?.[id] ?? []);
    players.set(id, { ...athlete, active: true, hired: !!side && composition[side].mode === 'hired',
      positions: published?.positions ?? recorded,
      rating: snapshot.before, keeperByMode: undefined, keeperRating: side ? match.effectiveStrength![side].keeper : null });
  }
  // Bloqueios manuais não ficam no histórico. Exercitar um bloqueio reproduzível em cada partida.
  const locked = composition.A.players.find((id) => id !== composition.A.keeper && id !== composition.B.keeper)!;
  try {
    const { minimum, suggestion } = searchDraw({ date: match.date, selected, composition, automaticKeepers: false,
      locks: [{ side: 'A', player: locked }] }, players, recent);
    const draw = suggestion.composition;
    validateComposition(draw, selected, true);
    if (draw.format !== composition.format || !draw.A.players.includes(locked)) return { error: 'Formato ou bloqueio incorreto.' };
    if (sides.some((side) => draw[side].mode !== composition[side].mode || draw[side].keeper !== composition[side].keeper)) {
      return { error: 'Configuração dos goleiros alterada.' };
    }
    const difference = strength(draw, players).difference;
    if (difference === null || difference > minimum + model.drawTolerance) return { error: 'Diferença fora da tolerância.' };
    return { difference, minimum };
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

export async function calibrationReport(matches: FinalMatch[], players: Player[]) {
  const roster = new Map(players.map((player) => [player.id, player]));
  const recent: Result[] = [];
  const changes: number[] = [];
  const sample: CalibrationEntry[] = [];
  for (const match of matches) {
    // Deixe o servidor atender o placar entre simulações da mesma amostra.
    await setImmediate();
    const { score, composition } = match.result;
    const margin = score.A - score.B;
    const teams = match.effectiveStrength!;
    const difference = teams.A.total! - teams.B.total!;
    const simulation = simulate(match, roster, recent);
    recent.push(match.result);
    if (recent.length > model.recentGames) recent.shift();
    for (const row of match.ratings) {
      if (row.appearances > model.provisionalGames) changes.push(Math.abs(row.after - row.before));
    }
    sample.push({ id: match.id, date: match.date, format: composition.format, difference, score, margin, simulation,
      favoritism: favoritism(difference), predictedA: expectedResult(difference, (match.model ?? model).expectationScale),
      actualA: margin > 0 ? 100 : margin < 0 ? 0 : 50 });
  }
  const keeperScenarios = [15, 20, 25, 30, 35].map((weight) => ({
    weight, error: mean(matches.map((match, index) => {
      const { A, B } = match.effectiveStrength!;
      const difference = ((100 - weight) * (A.line! - B.line!) + weight * (A.keeper! - B.keeper!)) / 100;
      return (expectedResult(difference, (match.model ?? model).expectationScale) - sample[index]!.actualA) ** 2;
    })),
  }));
  return { sample, ...summarizeCalibration(sample, changes), keeperScenarios, keeperWeight: 100 * model.weights.goalkeeper,
    drawTolerance: model.drawTolerance, provisionalGames: model.provisionalGames };
}
