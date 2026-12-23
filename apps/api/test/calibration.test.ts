import type { CalibrationEntry } from '@idg/shared';
import { describe, expect, it } from 'vitest';
import { favoritism, summarizeCalibration } from '../src/domain/calibration.js';

function game(difference: number, margin: number): CalibrationEntry {
  return { date: '2027-01-01', id: 1, format: 5, difference, margin, favoritism: favoritism(difference),
    actualA: margin > 0 ? 100 : margin < 0 ? 0 : 50, predictedA: 50 + difference,
    score: { A: Math.max(0, margin), B: Math.max(0, -margin) }, simulation: { minimum: 0, difference: .25 } };
}
const changes = [5, 5, 5, 5, 5];
const balanced = [0, 1, -1, 2, -2].map((margin) => game(0, margin));
const favorites = [game(10, 1), game(-10, -1), game(10, 1), game(-10, -1), game(-10, 0)];

describe('Painel de calibração', () => {
  it('não aprova amostras vazias ou categorias com menos de cinco observações', () => {
    const empty = summarizeCalibration([], []);
    expect(empty.recommendation).toBe('collect');
    for (const entry of Object.values(empty.metrics)) expect(entry).toMatchObject({ count: 0, grade: 'insufficient', value: null });
    const small = summarizeCalibration([...balanced, ...favorites.slice(0, 4)], changes);
    expect(small.metrics.favorites).toMatchObject({ grade: 'insufficient', value: 100 });
    expect(small.recommendation).toBe('collect');
    expect(summarizeCalibration([...favorites, ...favorites], changes).recommendation).toBe('review');
  });

  it('separa as faixas pelo módulo e calcula o aproveitamento inclusive para B e empates', () => {
    expect([3, -3.01, 5, -5.01, 10, -10.01].map(favoritism)).toEqual(['balanced', 'slight', 'slight', 'moderate', 'moderate', 'strong']);
    const sample = [...balanced, ...favorites];
    const result = summarizeCalibration(sample, changes);
    expect(result.metrics.favorites).toMatchObject({ value: 90, count: 5, grade: 'pass' });
    expect(result.metrics.stability).toMatchObject({ value: 5, grade: 'pass' });
    expect(result.modelError).toBe(1650);
    expect(result.neutralError).toBe(2000);
    expect(result.metrics.improvement.value).toBe(17.5);
    expect(result.recommendation).toBe('ready');
    expect(result.nextReview).toBe(15);
    expect(summarizeCalibration(sample, [8, 8, 8, 8, 8]).recommendation).toBe('ready');
    expect(summarizeCalibration(sample, [8, 8, 8, 8, 8.01]).recommendation).toBe('recalibrate');
    sample[0] = { ...sample[0]!, simulation: { error: 'Falha de simulação' } };
    expect(summarizeCalibration(sample, changes).metrics.simulation).toMatchObject({ grade: 'fail', value: 90 });
    expect(summarizeCalibration(sample, changes).recommendation).toBe('recalibrate');
  });

  it('permite ressalvas sem dispensar a redução mínima de 5% no erro de previsão', () => {
    const check = (difference: number) => summarizeCalibration([
      ...[1, 1, 1, 3, 4].map((margin) => game(0, margin)),
      ...Array<CalibrationEntry>(5).fill(game(difference, 1)),
    ], changes);
    const ready = check(10);
    expect(ready.metrics.balanced).toMatchObject({ value: 60, grade: 'watch' });
    expect(ready.metrics.improvement.value).toBe(18);
    expect(ready.recommendation).toBe('ready');
    const smallGain = summarizeCalibration([...balanced, game(4, -1), ...Array<CalibrationEntry>(4).fill(game(4, 1))], changes);
    expect(smallGain.metrics.improvement.grade).toBe('watch');
    expect(smallGain.recommendation).toBe('review');
  });

  it('usa somente as partidas previstas como equilibradas para medir saldo e goleadas', () => {
    const sample = [...Array<CalibrationEntry>(14).fill(game(3, -2)), ...Array<CalibrationEntry>(3).fill(game(-3, 4)),
      ...Array<CalibrationEntry>(3).fill(game(0, -5)), game(-4, -7)];
    const result = summarizeCalibration(sample, changes);
    expect(result.metrics.balanced).toMatchObject({ count: 20, value: 70, grade: 'pass' });
    expect(result.metrics.blowouts).toMatchObject({ count: 20, value: 15, grade: 'pass' });
    expect(result.nextReview).toBe(30);
    const other = summarizeCalibration([game(0, 0), game(0, 2), game(0, 5), game(0, -6), game(0, 4)], []);
    expect(other.metrics.balanced.grade).toBe('fail');
    expect(other.metrics.blowouts.grade).toBe('fail');
  });

  it('distingue erro neutro zero, empate com a referência e piora', () => {
    const repeat = (entry: CalibrationEntry) => summarizeCalibration(Array<CalibrationEntry>(50).fill(entry), changes);
    expect(repeat(game(4, 0)).metrics.improvement).toMatchObject({ value: null, grade: 'insufficient' });
    expect(repeat(game(0, 1)).metrics.improvement).toMatchObject({ value: 0, grade: 'watch' });
    expect(repeat(game(-10, 1)).metrics.improvement).toMatchObject({ value: -44, grade: 'fail' });
    expect(repeat(game(-10, 1)).nextReview).toBe(75);
  });
});
