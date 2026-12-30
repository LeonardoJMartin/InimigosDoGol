import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Composition, MatchInput, Result } from '@idg/shared';
import { openDatabase } from '../src/db/client.js';
import { Management } from '../src/domain/service.js';
import { MatchConflict } from '../src/domain/validation.js';

const folder = new URL('../drizzle/', import.meta.url);
const migration = (tag: string) => readFileSync(new URL(tag + '.sql', folder), 'utf8');
const team = (players: number[]): Composition['A'] => ({ players, mode: 'rotation', keeper: null });
const regular: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([5, 6, 7, 8]) };
const debut = { ...regular, A: team([1, 2, 3, 4, 9]) };
const moved = { ...debut, B: team([5, 6, 7, 10]) };

function game(day: number, planned: Composition) {
  const result: Result = { composition: planned, score: { A: 1, B: 0 }, keepers: [],
    goals: [{ side: 'A', author: 1, assist: null, own: false, concededBy: null }],
    participants: (['A', 'B'] as const).flatMap((side) => planned[side].players.map((player) =>
      ({ player, reference: side, sides: [side], role: 'line' as const }))) };
  return { date: '2027-01-' + String(day).padStart(2, '0'), status: 'finalized' as const, planned,
    selected: [...planned.A.players, ...planned.B.players], cancellation: '', result };
}

describe('Atualização de partidas da 0009 até a 0012', () => {
  let database: ReturnType<typeof openDatabase>;

  function insert(input: MatchInput, revision: number) {
    const { date, status, selected, planned, result } = input;
    return Number(database.sqlite.prepare(`INSERT INTO matches
      (date, season, status, selected, planned, result, revision, cancellation)
      VALUES (?, 2027, ?, ?, ?, ?, ?, '')`).run(date, status, JSON.stringify(selected), JSON.stringify(planned),
      result && JSON.stringify(result), revision).lastInsertRowid);
  }

  beforeEach(() => {
    database = openDatabase(':memory:');
    const { sqlite } = database;
    const journal = JSON.parse(readFileSync(new URL('meta/_journal.json', folder), 'utf8'));
    for (const { tag } of journal.entries.slice(0, 10)) sqlite.exec(migration(tag));
    sqlite.exec('INSERT INTO seasons VALUES (2027)');
    for (let id = 1; id <= 10; id++) {
      sqlite.prepare(`INSERT INTO players(name,nickname,photo,positions,hired,active)
        VALUES (?,'','','[]',0,?)`).run('Atleta ' + id, Number(id !== 8));
    }
    for (let day = 1; day <= 10; day++) insert(game(day, regular), 0);
  });
  afterEach(() => database.sqlite.close());

  function upgrade(id: number) {
    // A amostra da estreia do nº 9 ainda incluía o nº 8 antes da inativação.
    database.sqlite.prepare("INSERT INTO opening_cohorts VALUES (?,9,'[1,2,3,4,5,6,7,8,9,10]')").run(id);
    database.sqlite.exec(migration('0010_historical_lineups'));
    database.sqlite.exec(migration('0011_player_creations_and_opening_review'));
    database.sqlite.exec(migration('0012_match_roster_and_estimates'));
    const management = new Management(database.db, undefined, () => '2027-12-31');
    management.prepareHistory();
    expect(database.sqlite.pragma('foreign_key_check')).toEqual([]);
    return management;
  }

  it('reutiliza uma lista histórica unânime ao incluir um estreante depois da migração', () => {
    const id = insert(game(11, debut), 0);
    const management = upgrade(id);
    const saved = management.saveMatch(game(11, moved), id, 0);
    expect(saved.openingReview).toBe(false);
    expect(saved.ratings.find(r => r.player === 10)?.openingActiveIds).toContain(8);
  });

  it('pede conferência se uma estreia passa a ocorrer em partida antiga sem referência', () => {
    const original = insert(game(11, debut), 0);
    const later = insert(game(12, debut), 0);
    const management = upgrade(original);
    expect(management.match(later).openingReview).toBe(false);
    management.cancelMatch(original, 0, '', []);
    const shifted = management.match(later);
    expect(shifted.openingReview).toBe(true);
    expect(shifted.ratings.find(r => r.player === 9)?.openingActiveIds).not.toContain(8);
    const active = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const reviewed = management.reviewOpenings(later, shifted.revision, active);
    const saved = management.saveMatch(game(12, moved), later, reviewed.revision);
    expect(saved.openingReview).toBe(false);
    expect(saved.ratings.find(r => r.player === 10)?.openingActiveIds).toEqual(active);
  });

  it.each(['confirmar', 'substituir'])('impede %s amostras após outra tela transferir uma estreia', (action) => {
    const first = insert(game(11, debut), 0);
    database.sqlite.exec("INSERT INTO players(name,nickname,photo,positions,hired,active) VALUES ('Atleta 11','','','[]',0,1)");
    const later = insert(game(12, { ...debut, B: team([5, 6, 7, 8, 10, 11]) }), 3);
    database.sqlite.prepare('INSERT INTO opening_cohorts VALUES (?,10,?), (?,11,?)')
      .run(later, '[1,2,3,4,5,6,7,8,9,10,11]', later, '[1,2,3,4,5,6,7,8,9,10]');
    const management = upgrade(first);
    const samples = () => management.match(later).ratings.filter(row => row.openingActiveIds).map(row => row.player).sort((a, b) => a - b);
    const old = management.match(later);
    expect(old.openingReview).toBe(true);
    expect(samples()).toEqual([10, 11]);
    const next = management.saveMatch(game(13, regular));
    expect(management.match(later).revision).toBe(old.revision);
    management.cancelMatch(first, 0, '', []);
    const updated = management.match(later);
    expect(samples()).toEqual([9, 10, 11]);
    const ids = action === 'confirmar' ? null : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    expect(() => management.reviewOpenings(later, old.revision, ids)).toThrow(MatchConflict);
    expect(management.match(later)).toEqual(updated);
    expect(management.reviewOpenings(later, updated.revision, ids).openingReview).toBe(false);
    expect(management.match(next.id).status).toBe('finalized');
  });

  it('preserva amostras divergentes já refinalizadas na 0009 até confirmar a lista histórica', () => {
    const input = game(15, moved);
    const id = insert(input, 3);
    const active = [1, 2, 3, 4, 5, 6, 7, 9, 10];
    database.sqlite.prepare('INSERT INTO opening_cohorts VALUES (?,10,?)').run(id, JSON.stringify(active));
    const later = insert(game(16, moved), 1);
    const management = upgrade(id);
    const old = management.match(id);
    expect(old.openingReview).toBe(true);
    expect(management.match(later).openingReview).toBe(false);
    const rating = (player: number) => management.match(id).ratings.find(r => r.player === player)!;
    expect(rating(9).before).not.toBe(rating(10).before);
    const before = management.match(later).ratings;
    const edited = management.saveMatch(input, id, 3);
    expect(edited.openingReview).toBe(true);
    expect(() => management.reviewOpenings(id, 3, active)).toThrow(/Reabra/);
    expect(() => management.reviewOpenings(id, 4, [1, 1])).toThrow(/repetições/);
    expect(() => management.reviewOpenings(id, 4, [999])).toThrow(/cadastrados/);
    expect(management.match(id)).toEqual(edited);
    expect(management.reviewOpenings(id, 4, active)).toMatchObject({ revision: 5, openingReview: false });
    expect(rating(9).before).toBe(rating(10).before);
    expect(rating(9).openingActiveIds).toEqual(active);
    expect(management.match(later).ratings).not.toEqual(before);
    expect(management.preview(input.date, moved, id, true).strength).toEqual(management.match(id).effectiveStrength);
    expect(() => management.reviewOpenings(id, 5, null)).toThrow(/Reabra/);
  });

  it('permite confirmar uma amostra legítima sem alterar o rating ou a data de recálculo', () => {
    const id = insert(game(15, moved), 4);
    const management = upgrade(id);
    const saved = management.match(id);
    expect(saved.openingReview).toBe(true);
    expect(management.reviewOpenings(id, 4, null)).toEqual({ ...saved, revision: 5, openingReview: false });
  });

  it.each(['draft', 'confirmed'] as const)('descarta a referência obsoleta da remarcação em %s', (status) => {
    const input = game(15, moved);
    const id = insert({ ...input, status, result: null }, 2);
    const management = upgrade(id);
    const sample = database.sqlite.prepare('SELECT source_date FROM opening_cohorts WHERE match_id = ? AND player_id = 9');
    expect(sample.get(id)).toBeUndefined();
    const preview = management.preview(input.date, moved, id, true);
    const saved = management.saveMatch(input, id);
    const rating = saved.ratings.find((r) => r.player === 9)!;
    expect(rating.openingActiveIds).not.toContain(8);
    expect(rating.before).toBe(preview.players.find((p) => p.id === 9)!.rating);
    expect(saved.effectiveStrength).toEqual(preview.strength);
    expect(sample.get(id)).toEqual({ source_date: input.date });
  });

  it('distingue um cancelamento recuperável de rascunhos e cancelamentos sem prova da origem', () => {
    const original = game(12, debut);
    const known = insert({ ...original, status: 'cancelled' }, 1);
    const unknown = insert({ ...game(13, regular), status: 'cancelled' }, 1);
    const replacement = game(15, moved);
    const draft = insert({ ...replacement, status: 'cancelled' }, 4);
    const partial = game(16, regular);
    partial.result.keepers.push({ player: 5, side: 'B', full: false, minutes: 30 });
    const unverified = insert({ ...partial, status: 'draft' }, 3);
    database.sqlite.exec(`UPDATE players SET hired = 1 WHERE id = 2;
      INSERT INTO opening_cohorts VALUES (${known},9,'[1,2,3,4,5,6,7,8,9,10]')`);
    const management = upgrade(draft);
    for (const id of [draft, unknown, unverified]) {
      const current = management.match(id);
      expect(current).toMatchObject({ historyReview: true, historicalLineups: null });
      for (const effective of [false, true]) {
        expect(() => management.preview(current.date, current.planned, id, effective)).toThrow(/aluguel/);
      }
      expect(() => management.saveMatch({ ...game(13, regular), date: current.date,
        selected: current.selected, planned: current.planned, result: current.result }, id)).toThrow(/aluguel/);
    }
    expect(management.match(known).historyReview).toBe(false);
    const preview = management.preview(original.date, debut, known, true);
    const saved = management.saveMatch(original, known);
    const rating = saved.ratings.find((r) => r.player === 9)!;
    expect(rating.openingActiveIds).toContain(8);
    expect(rating.before).toBe(preview.players.find((p) => p.id === 9)!.rating);
    expect(saved.effectiveStrength).toEqual(preview.strength);
  });
});
