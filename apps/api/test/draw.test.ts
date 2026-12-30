import { historicalMatch } from './historical-match.js';
import { describe, expect, it } from 'vitest';
import type { Composition, DrawRequest, Player, Result } from '@idg/shared';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { suggestDraw } from '../src/domain/draw.js';
import { model, strength } from '../src/domain/rating.js';
import { Management } from '../src/domain/service.js';
import { buildApp } from '../src/app.js';
import { provisionAdmin } from '../src/auth.js';
import { statistics } from '../src/domain/statistics.js';

const athletes = Array.from({ length: 14 }, (_, index): Player => ({
  id: index + 1, revision: 0, name: 'Sintético ' + (index + 1), nickname: '', photo: '',
  positions: [(['fixo', 'ala', 'pivô'] as const)[index % 3]!], active: true, hired: false,
  rating: 20 + index * 5, keeperRating: null, appearances: index % 6, provisional: index % 6 < 5,
}));
const state = new Map(athletes.map((player) => [player.id, player]));
const registration = ({ name, nickname, photo, positions, active, hired }: Player) =>
  ({ name, nickname, photo, positions, active, hired });
const team = (players: number[] = []): Composition['A'] => ({ players, mode: 'rotation', keeper: null });
function request(format: 4 | 5, size: number): DrawRequest {
  return { date: '2027-05-01', selected: athletes.slice(0, size).map((player) => player.id), locks: [],
    composition: { format, A: team(), B: team() }, automaticKeepers: true };
}
function result(composition: Composition, margin = 0): Result {
  return { composition, participants: (['A', 'B'] as const).flatMap((side) =>
    composition[side].players.map((player) => ({ player, sides: [side], reference: side,
      role: composition[side].keeper === player ? 'keeper' : 'line' }))),
    score: { A: margin, B: 0 }, goals: Array.from({ length: margin }, () =>
      ({ side: 'A', author: composition.A.players[0]!, assist: null, own: false, concededBy: null })), keepers: [] };
}
function input(composition: Composition, date: string, margin = 0) {
  return { date, selected: [...composition.A.players, ...composition.B.players],
    planned: composition, result: result(composition, margin), status: 'finalized' as const, cancellation: '' };
}

describe('Sugestão inteligente', () => {
  it('percorre as 35 divisões de oito jogadores sem repetir ou espelhar equipes', () => {
    const draw = request(4, 8);
    const seen: number[] = [];
    const teams = new Set<string>();
    for (let i = 0; i < 35; i++) {
      const suggestion = suggestDraw({ ...draw, seen }, state);
      const { A, B } = suggestion.composition;
      teams.add((A.players.includes(1) ? A : B).players.join(','));
      seen.push(suggestion.key);
    }
    expect(teams.size).toBe(35);
    expect(() => suggestDraw({ ...draw, seen }, state)).toThrow(/outra combinação/);
    expect(suggestDraw(draw, state).key).toBe(seen[0]);
  });

  it('equilibra fixos na margem e preserva a diferença mínima quando a alternativa passa da margem', () => {
    const draw = request(4, 8);
    const pick = (delta: number) => {
      const ratings = [50, 50, 50, 50, 50 + delta, 52, 53, 45 - delta];
      const players = new Map<number, Player>(athletes.slice(0, 8).map((p, i) =>
        [p.id, { ...p, rating: ratings[i]!, positions: [i < 2 ? 'fixo' : 'ala'] }]));
      return suggestDraw(draw, players);
    };
    const close = pick(.01);
    expect(close.strength.difference).toBeCloseTo(.00375);
    expect(close.composition.A.players.filter((id) => id <= 2)).toHaveLength(1);
    const far = pick(1);
    expect(far.strength.difference).toBe(0);
    expect(far.composition.A.players).toEqual([1, 2, 3, 4]);
  });

  it('varia as duplas entre partidas equilibradas usando o histórico efetivo', () => {
    const draw = request(4, 8);
    const players = new Map<number, Player>(athletes.map((p) => [p.id, { ...p, positions: [], rating: 50 }]));
    const first = suggestDraw(draw, players);
    const next = suggestDraw(draw, players, [result(first.composition)]);
    expect(next.composition.A.players.filter((id) => first.composition.A.players.includes(id))).toHaveLength(2);
    expect(next.strength.difference).toBe(0);
  });

  it('alterna reservas sem tirar o goleiro, mudar a força ou criar uma combinação duplicada', () => {
    const draw = request(5, 14);
    draw.automaticKeepers = false;
    draw.composition.A = { ...team(), mode: 'fixed', keeper: 7 };
    draw.locks = draw.selected.map((player) => ({ player, side: player <= 7 ? 'A' : 'B' }));
    const first = suggestDraw(draw, state);
    const next = suggestDraw(draw, state, [result(first.composition)]);
    for (const side of ['A', 'B'] as const) {
      const previousReserves = first.composition[side].players.slice(5);
      const reserves = next.composition[side].players.slice(5);
      expect(reserves).toHaveLength(2);
      expect(reserves.some((id) => previousReserves.includes(id) || id === 7)).toBe(false);
      expect(previousReserves).not.toContain(7);
    }
    expect(next.key).toBe(first.key);
    expect(next.strength).toEqual(first.strength);
    expect(() => suggestDraw({ ...draw, seen: [first.key] }, state)).toThrow(/outra combinação/);
  });

  for (const format of [4, 5] as const) for (let size = format * 2; size <= (format + 2) * 2; size++) {
    it(`equilibra e finaliza ${size} atletas em ${format} × ${format}, com rodízio e histórico`, () => {
      const draw = request(format, size);
      const suggested = suggestDraw(draw, state);
      const { A, B } = suggested.composition;
      expect([...A.players, ...B.players].sort((a, b) => a - b)).toEqual(draw.selected);
      expect(Math.abs(A.players.length - B.players.length)).toBeLessThanOrEqual(1);
      expect(suggested.strength).toEqual(strength(suggested.composition, state));
      expect(suggested.strength.difference).toBeLessThanOrEqual(2);
      expect(suggestDraw({ ...draw, previous: suggested.composition }, state).composition).not.toEqual(suggested.composition);
      const db = openDatabase(':memory:');
      try {
        applyMigrations(db);
        const management = new Management(db.db, undefined, () => '2027-12-31');
        athletes.forEach((player) => management.savePlayer(registration(player)));
        const record = input(suggested.composition, draw.date);
        const confirmed = management.saveMatch({ ...record, status: 'confirmed', result: null });
        const saved = management.saveMatch(record, confirmed.id);
        expect(saved.ratings).toHaveLength(size);
        expect(saved.published?.composition).toEqual(suggested.composition);
        expect(management.players().filter((player) => player.appearances === 1)).toHaveLength(size);
      } finally { db.sqlite.close(); }
    });
  }

  it('compensa goleiro de aluguel e respeita modos, goleiros e bloqueios', () => {
    const players = new Map(state);
    players.set(1, { ...players.get(1)!, hired: true, keeperRating: 82 });
    const draw = request(5, 12);
    const first = suggestDraw({ ...draw, locks: [{ player: 1, side: 'A' }] }, players);
    expect(first.composition.A.keeper).toBe(1);
    expect(first.composition.B.mode).toBe('rotation');
    expect(first.strength.A.keeper).toBe(82);
    expect(first.strength.A.line).toBeLessThan(first.strength.B.line!);
    const fixed = suggestDraw({ ...draw, automaticKeepers: false,
      composition: { ...draw.composition, A: { ...team(), mode: 'fixed', keeper: 2 }, B: { ...team(), mode: 'hired', keeper: 1 } } }, players);
    expect(fixed.composition.A.keeper).toBe(2);
    expect(fixed.composition.B.keeper).toBe(1);
    expect(() => suggestDraw({ ...draw, selected: draw.selected.slice(0, 9) }, players)).toThrow(/exige/);
    expect(() => suggestDraw({ ...draw, locks: draw.selected.slice(0, 7).map((player) => ({ player, side: 'A' })) }, players)).toThrow(/bloqueios/);
    const locks = draw.selected.map((player) => ({ player, side: player <= 6 ? 'A' as const : 'B' as const }));
    expect(() => suggestDraw({ ...draw, automaticKeepers: false, locks }, players)).toThrow(/goleiro de aluguel/);
    const manual = { ...draw, automaticKeepers: false, locks,
      composition: { ...draw.composition, A: { ...team(), mode: 'hired' as const, keeper: 1 } } };
    const only = suggestDraw(manual, players);
    expect(() => suggestDraw({ ...manual, previous: only.composition }, players)).toThrow(/outra combinação/);
    players.set(2, { ...players.get(2)!, hired: true });
    expect(() => suggestDraw({ ...draw, locks }, players)).toThrow(/bloqueios/);
    const both = suggestDraw(draw, players);
    expect([both.composition.A.keeper, both.composition.B.keeper].sort()).toEqual([1, 2]);
    players.set(3, { ...players.get(3)!, hired: true });
    expect(() => suggestDraw(draw, players)).toThrow(/máximo dois/);
  });

  it('preserva troca de equipe e contagem única com quatorze participantes', () => {
    const db = openDatabase(':memory:');
    try {
      applyMigrations(db);
      const management = new Management(db.db, undefined, () => '2027-12-31');
      athletes.forEach((player) => management.savePlayer(registration(player)));
      const planned: Composition = { format: 5, A: team([1, 2, 3, 4, 5, 6, 7]), B: team([8, 9, 10, 11, 12, 13, 14]) };
      const record = input(planned, '2027-02-01');
      const confirmed = management.saveMatch({ ...record, status: 'confirmed', result: null });
      record.result.composition = { ...planned, B: team([...planned.B.players, 1]) };
      record.result.participants.find((participant) => participant.player === 1)!.sides = ['A', 'B'];
      const saved = management.saveMatch(record, confirmed.id);
      expect(saved.ratings).toHaveLength(14);
      expect(saved.result?.composition.B.players).toHaveLength(8);
      expect(statistics(management.players(), management.matches(), 'all', management.currentSeason()).players.find((player) => player.id === 1)?.statistics.games).toBe(1);
      expect(management.saveMatch(record, confirmed.id).ratings).toHaveLength(14);
      const invalid = { ...planned, A: team([1, 2, 3, 4, 5]), B: team([6, 7, 8, 9, 10, 11, 12]) };
      expect(management.preview('2027-03-01', invalid).strength.A.complete).toBe(false);
      expect(() => management.saveMatch({ ...input(invalid, '2027-03-01'), status: 'confirmed' })).toThrow(/rodízio/);
    } finally { db.sqlite.close(); }
  });

  it('preserva as simulações retroativas quando mudam as preferências atuais dos atletas', async () => {
    const db = openDatabase(':memory:');
    try {
      applyMigrations(db);
      const management = new Management(db.db, undefined, () => '2027-12-31');
      const roster = athletes.slice(0, 8).map((player) =>
        management.savePlayer({ ...registration(player), positions: ['fixo'] }));
      const planned: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([5, 6, 7, 8]) };
      for (let i = 1; i <= 4; i++) {
        const match = input(planned, '2027-01-0' + i, 1);
        match.result.goals[0]!.author = i;
        management.saveMatch(match);
      }
      const before = await management.calibration();
      for (const player of roster.slice(0, 2)) {
        management.updatePlayer({ ...registration(player), positions: ['ala'] }, player.id, player.revision);
      }
      expect((await management.calibration()).sample).toEqual(before.sample);
    } finally { db.sqlite.close(); }
  });

  it('mantém o goleiro compartilhado no histórico sem reprovar o sorteio por uma configuração impossível', async () => {
    const db = openDatabase(':memory:');
    try {
      applyMigrations(db);
      const management = new Management(db.db, undefined, () => '2027-12-31');
      athletes.slice(0, 8).forEach((player) => management.savePlayer(registration(player)));
      const planned: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([5, 6, 7, 8]) };
      const match = input(planned, '2027-03-01');
      match.result.composition = { format: 4, A: { ...planned.A, mode: 'fixed', keeper: 1 },
        B: { players: [1, 5, 6, 7, 8], mode: 'fixed', keeper: 1 } };
      match.result.participants[0] = { player: 1, sides: ['A', 'B'], reference: 'A', role: 'keeper' };
      match.result.keepers = (['A', 'B'] as const).map((side) => ({ player: 1, side, minutes: 30, full: false }));
      historicalMatch(db, management, match);
      expect(statistics(management.players(), management.matches(), 2027, management.currentSeason()).trophyMetrics.get(1)?.lineGames).toBe(0);
      const first = await management.calibration();
      expect(first.validMatches).toBe(1);
      expect(first.metrics.balanced.count).toBe(1);
      expect(first.metrics.simulation).toMatchObject({ count: 0, value: null, grade: 'insufficient' });
      expect(first.sample[0]?.simulation).toHaveProperty('skipped');
      management.saveMatch(input(planned, '2027-03-08', 1));
      const second = await management.calibration();
      expect(second.validMatches).toBe(2);
      expect(second.metrics.simulation).toMatchObject({ count: 1, value: 100, grade: 'pass' });
    } finally { db.sqlite.close(); }
  });

  it('mantém a amostra de estreia após cancelar e refinalizar e atualiza estimativas de atletas ativos sem jogos', () => {
    const db = openDatabase(':memory:');
    try {
      applyMigrations(db);
      const management = new Management(db.db, undefined, () => '2027-12-31');
      athletes.slice(0, 8).forEach(p => management.savePlayer(registration(p)));
      const planned: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([5, 6, 7, 8]) };
      const games = Array.from({ length: 10 }, (_, i) => input(planned, '2027-01-' + String(i+1).padStart(2, '0'), 3));
      const saved = games.map(g => management.saveMatch(g));
      management.savePlayer(registration(athletes[8]!));
      const debut = input({ ...planned, A: team([1, 2, 3, 9]) }, '2027-01-11', 3);
      const first = management.saveMatch(debut);
      const later = management.saveMatch(input(planned, '2027-01-12'));
      management.updatePlayer({ ...registration(athletes[0]!), active: false }, 1, 0);
      const stopped = management.cancelMatch(first.id, first.revision, '', []);
      const restored = management.saveMatch(debut, first.id, stopped.revision);
      expect(restored.ratings).toEqual(first.ratings);
      expect(management.match(later.id).ratings).toEqual(later.ratings);
      const guest = management.savePlayer(registration(athletes[9]!));
      const estimate = () => management.players().find(p => p.id === guest.id)!.rating;
      const preview = () => management.preview('2027-02-01', { ...planned, A: team([2, 3, 4, guest.id]) })
        .players.find(p => p.id === guest.id)!.rating;
      expect(estimate()).not.toBe(50);
      management.cancelMatch(later.id, later.revision, '', []);
      management.cancelMatch(first.id, restored.revision, '', []);
      management.cancelMatch(saved[0]!.id, saved[0]!.revision, '', []);
      expect(estimate()).toBe(50);
      expect(preview()).toBe(estimate());
      management.saveMatch(games[0]!, saved[0]!.id);
      expect(estimate()).not.toBe(50);
      expect(preview()).toBe(estimate());
      management.updatePlayer(registration(athletes[0]!), 1, 1);
      expect(preview()).toBe(estimate());
      expect(management.updatePlayer({ ...registration(guest), positions: ['goleiro'] }, guest.id, 0).rating).toBe(50);
    } finally { db.sqlite.close(); }
  });

  it('compartilha o cálculo em andamento e descarta o relatório após corrigir ou cancelar', async () => {
    const db = openDatabase(':memory:');
    try {
      applyMigrations(db);
      const management = new Management(db.db, undefined, () => '2027-12-31');
      athletes.forEach(p => management.savePlayer(registration(p)));
      const planned: Composition = { format: 5, A: team([1,2,3,4,5,6,7]), B: team([8,9,10,11,12,13,14]) };
      for (let i = 1; i <= 3; i++) management.saveMatch(input(planned, '2027-01-0' + i));
      const report = management.calibration();
      expect(management.calibration()).toBe(report);
      const turn = new Promise<string>(resolve => setImmediate(() => resolve('livre')));
      expect(await Promise.race([turn, report])).toBe('livre');
      expect((await report).sample[0]?.margin).toBe(0);
      expect(management.calibration()).toBe(report);
      const edited = management.saveMatch(input(planned, '2027-01-01', 2), 1);
      expect((await management.calibration()).sample[0]?.margin).toBe(2);
      management.cancelMatch(1, edited.revision, '', []);
      expect((await management.calibration()).sample).toHaveLength(2);
    } finally { db.sqlite.close(); }
  });

  it('bloqueia a API antes da aprovação, libera após dez partidas e bloqueia após correção', async () => {
    const db = openDatabase(':memory:');
    applyMigrations(db);
    const management = new Management(db.db, model.version, () => '2027-05-01');
    const unapproved = new Management(db.db, undefined, () => '2027-05-01');
    athletes.forEach((player) => management.savePlayer(registration(player)));
    const draw = request(4, 8);
    const composition: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([5, 6, 7, 8]) };
    const records = Array.from({ length: 10 }, (_, i) => input(composition, '2027-01-' + String(i + 1).padStart(2, '0'), 1));
    const ids = records.slice(0, 9).map((record) => management.saveMatch(record).id);
    expect(() => management.draw(draw)).toThrow(/dez partidas/);
    const cancelled = management.saveMatch({ ...records[9]!, status: 'cancelled', result: null });
    expect((await management.calibration()).validMatches).toBe(9);
    management.saveMatch(records[9]!, cancelled.id);
    expect(new Management(db.db, model.version, () => '2027-01-09').drawStatus().drawAvailable).toBe(false);
    const report = await management.calibration();
    expect(report.sample).toHaveLength(10);
    expect(report.sample[0]).toMatchObject({ difference: 0, predictedA: 50, actualA: 100 });
    expect(report.metrics.simulation).toMatchObject({ grade: 'pass', count: 10, value: 100 });
    expect(report.metrics.stability.count).toBe(40);
    expect(report.keeperScenarios.find((scenario) => scenario.weight === 25)?.error).toBeCloseTo(report.modelError!);
    expect((await unapproved.calibration()).metrics).toEqual(report.metrics);
    expect((await unapproved.calibration()).drawAvailable).toBe(false);
    expect(new Management(db.db, '1.0.0', () => '2027-05-01').drawStatus().drawAvailable).toBe(false);
    expect(() => unapproved.draw(draw)).toThrow(/aprovação/);
    expect(management.draw(draw).strength).toEqual(management.preview(draw.date, management.draw(draw).composition).strength);
    expect(() => management.draw({ ...draw, date: '2027-01-05' })).toThrow(/anteriores/);
    const newPlayer = management.savePlayer({ ...registration(athletes[0]!), name: 'Convidado sintético' });
    expect(newPlayer.rating).not.toBe(50);
    expect(statistics(management.players(), management.matches(), 'all', management.currentSeason()).players.find((player) => player.id === newPlayer.id)?.statistics.rating).toBe(newPlayer.rating);
    const newComposition = { ...composition, A: team([1, 2, 3, 4, newPlayer.id]) };
    const saved = management.saveMatch(input(newComposition, '2027-01-20'));
    expect(saved.ratings.find((rating) => rating.player === newPlayer.id)?.before).toBe(newPlayer.rating);
    management.updatePlayer({ ...registration(athletes[0]!), active: false }, 1, 0);
    expect(management.preview(saved.date, newComposition, saved.id, true).strength).toEqual(saved.effectiveStrength);
    expect(management.saveMatch(input(newComposition, '2027-01-20'), saved.id).ratings).toEqual(saved.ratings);
    const idle = management.savePlayer({ ...registration(athletes[0]!), name: 'Outro convidado sintético' });
    management.updatePlayer({ ...registration(idle), active: false }, idle.id, idle.revision);
    management.saveMatch(input(composition, '2027-01-21', 1));
    expect(management.players().find((player) => player.id === idle.id)?.rating).toBe(idle.rating);
    const additional = management.matches().find((match) => match.date === '2027-01-21')!;
    management.saveMatch({ ...input(composition, '2027-01-21'), status: 'cancelled' }, additional.id);
    management.saveMatch({ ...input(newComposition, '2027-01-20'), status: 'cancelled' }, saved.id);
    management.saveMatch({ ...records[0]!, status: 'cancelled' }, ids[0]);
    expect((await management.calibration()).drawAvailable).toBe(false);
    expect((await management.calibration()).metrics.stability.count).toBe(32);
    expect(() => management.draw(draw)).toThrow(/dez partidas/);
    const config = { origin: 'http://127.0.0.1:5174', secret: 'synthetic-test-secret-longer-than-32-chars', trustedOrigins: [] };
    await provisionAdmin(db, config, 'draw@example.test', 'local-test-password', 'Administrador');
    const app = buildApp(db, false, config, model.version, () => '2027-05-01');
    try {
      const headers = { host: '127.0.0.1:5174', origin: config.origin };
      expect((await app.inject({ method: 'POST', url: '/api/admin/draw', headers, payload: draw })).statusCode).toBe(401);
      const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers, payload: { email: 'draw@example.test', password: 'local-test-password' } });
      const cookie = login.cookies.map(({ name, value }) => name + '=' + value).join('; ');
      expect((await app.inject({ method: 'POST', url: '/api/admin/draw', headers: { ...headers, cookie }, payload: draw })).statusCode).toBe(400);
      expect((await app.inject({ method: 'GET', url: '/api/admin/calibration', headers: { ...headers, cookie } })).json().validMatches).toBe(9);
    } finally { await app.close(); }
  });
});
