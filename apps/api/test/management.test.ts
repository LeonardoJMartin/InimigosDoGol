import { historicalMatch } from './historical-match.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Composition, MatchInput, PlayerInput, Result } from '@idg/shared';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { verifyConnection } from '../src/db/backup.js';
import { matches } from '../src/db/schema.js';
import { Management } from '../src/domain/service.js';
import { buildApp } from '../src/app.js';
import { provisionAdmin } from '../src/auth.js';
import { evaluate, model, strength } from '../src/domain/rating.js';

const origin = 'http://127.0.0.1:5174';
const config = { origin, secret: 'integration-secret-with-more-than-32-characters', trustedOrigins: [] };
const player: PlayerInput = { name: 'Atleta', nickname: '', photo: '', positions: [], hired: false, active: true };
const team = (players: number[], mode: 'rotation' | 'fixed' | 'hired' = 'rotation', keeper: number | null = null) => ({ players, mode, keeper });
const composition: Composition = { format: 4, A: team([1, 2, 3, 4, 9]), B: team([5, 6, 7, 8], 'hired', 5) };
function match(date = '2027-01-05', planned = composition): MatchInput {
  return { date, status: 'draft', selected: [...planned.A.players, ...planned.B.players], planned: structuredClone(planned), result: null, cancellation: '' };
}
function result(planned = composition): Result {
  return { composition: planned, participants: [...new Set([...planned.A.players, ...planned.B.players])].map((id) => ({
    player: id, sides: planned.A.players.includes(id) && planned.B.players.includes(id) ? ['A', 'B'] : [planned.A.players.includes(id) ? 'A' : 'B'],
    reference: planned.A.players.includes(id) ? 'A' : 'B', role: id === planned.B.keeper || id === planned.A.keeper ? 'keeper' : 'line',
  })), score: { A: 1, B: 0 }, goals: [{ side: 'A', author: 1, assist: null, own: false, concededBy: null }], keepers: [] };
}

describe('Gestão e reprocessamento', () => {
  let database: ReturnType<typeof openDatabase>;
  let management: Management;
  beforeEach(() => {
    database = openDatabase(':memory:'); applyMigrations(database);
    management = new Management(database.db, undefined, () => '2028-12-31');
    for (let i = 1; i <= 11; i++) management.savePlayer({ ...player, name: 'Atleta ' + i });
  });
  afterEach(() => database.sqlite.close());

  it.each(['correção', 'recuperação'])('3AE-R2 preserva o aluguel parcial nos dois times na %s', scenario => {
    const planned: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([5, 6, 7, 8]) };
    const shared = { ...planned, A: team([1, 2, 3, 4], 'hired', 1), B: team([1, 5, 6, 7, 8], 'hired', 1) };
    const partial = result(shared);
    partial.goals[0]!.author = 2;
    partial.goals[0]!.concededBy = 1;
    partial.keepers = [{ player: 1, side: 'A', full: false, minutes: 30 }, { player: 1, side: 'B', full: false, minutes: 30 }];
    const input = { ...match(undefined, planned), status: 'finalized' as const, result: partial };
    const old = historicalMatch(database, management, input);
    expect(verifyConnection(database.sqlite)).toBe('a0-j11-p1');
    expect(() => management.preview(input.date, shared, undefined, true)).toThrow(/aluguel/);
    expect(() => management.saveMatch(input)).toThrow(/períodos históricos/);
    const saved = scenario === 'correção' ? old : management.cancelMatch(old.id, old.revision, '', []);
    expect.soft(() => management.preview(input.date, shared, saved.id, true)).not.toThrow();
    const edit = { ...input, result: { ...partial, teamNames: { A: 'Verde', B: 'Branco' } } };
    const save = (data: Result) => management.saveMatch({ ...edit, result: data }, saved.id, saved.revision);
    expect(() => save({ ...partial, keepers: partial.keepers.slice(1) })).toThrow(/períodos históricos/);
    expect(() => save({ ...partial, goals: [{ ...partial.goals[0]!, concededBy: null }] })).toThrow(/gols atribuídos/);
    expect(() => save(edit.result)).not.toThrow();
    const updated = management.match(saved.id);
    expect(updated.result).toEqual(edit.result);
    expect(updated.ratings).toEqual(old.ratings);
    expect(management.preview(input.date, shared, saved.id, true).strength).toEqual(old.effectiveStrength);
    expect(verifyConnection(database.sqlite)).toBe('a0-j11-p1');
  });

  it.each(['linha', 'gol'])('3AE-R4 verifica a nota de estreia pela amostra histórica de %s', async role => {
    await provisionAdmin(database, config, 'qa@example.test', 'test-only-password', 'QA');
    const normal: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([5, 6, 7, 8]) };
    if (role === 'gol') normal.B = team([5, 6, 7, 8], 'fixed', 5);
    function play(day: number, planned = normal) {
      const data = result(planned);
      data.goals[0]!.author = 2;
      return management.saveMatch({ ...match('2027-01-' + String(day).padStart(2, '0'), planned), status: 'finalized', result: data });
    }
    for (let day = 1; day <= 10; day++) play(day);
    const debut = { ...normal, A: role === 'gol' ? team([1, 2, 3, 4, 9], 'fixed', 9) : team([1, 2, 3, 4, 9]) };
    const game = play(11, debut);
    const before = game.ratings.find(p => p.player === 9)!.before;
    const preview = () => management.preview(game.date, debut, game.id, true).players.find(p => p.id === 9)!.rating;
    const verify = () => verifyConnection(database.sqlite, { restore: true });
    expect(verify()).toBe('a1-j11-p11');
    expect(preview()).toBe(before);
    const sample = role === 'gol' ? '[1,2,3,4,9]' : '[5,6,7,8,9]';
    database.sqlite.exec(`SAVEPOINT defect;
      UPDATE opening_cohorts SET active_ids='${sample}' WHERE player_id=9;
      UPDATE rating_history SET snapshot=json_set(snapshot,'$.openingActiveIds',json('${sample}')) WHERE player_id=9`);
    expect(preview()).not.toBeCloseTo(before);
    expect.soft(verify).toThrow(/estreia.*#11.*#9/i);
    database.sqlite.exec("UPDATE rating_history SET snapshot=json_remove(snapshot,'$.openingActiveIds') WHERE player_id=9");
    expect.soft(verify).toThrow(/estreia.*#11.*#9/i);
    database.sqlite.exec(`UPDATE matches SET opening_roster='${sample}' WHERE id=11;
      UPDATE opening_cohorts SET source_date=NULL WHERE player_id=9`);
    expect.soft(verify).toThrow(/estreia.*#11.*#9/i);
    database.sqlite.exec('ROLLBACK TO defect; RELEASE defect');
    // A amostra individual da data prevalece sobre a lista geral e o cadastro atual.
    database.sqlite.exec(`UPDATE matches SET opening_roster='${sample}' WHERE id=11; UPDATE players SET active=0 WHERE id=5`);
    expect(verify()).toBe('a1-j11-p11');
    play(12);
    expect(management.match(game.id).ratings).toEqual(game.ratings);
    expect(verify()).toBe('a1-j11-p12');
  });

  it('3AE-R4 confere antes da migração a amostra que a 0010 vinculará à data da finalização', () => {
    const planned = { ...composition, A: team([1, 2, 3, 4]) };
    for (let i = 0; i < 10; i++) {
      management.saveMatch({ ...match(undefined, planned), status: 'finalized', result: result(planned) });
    }
    const game = management.saveMatch({ ...match(), status: 'finalized', result: result() });
    const { sqlite } = database;
    // Reconstitui o esquema 0009 apenas no SQLite em memória, sem source_date.
    sqlite.exec(`DROP TABLE newcomer_estimates;
      DROP TABLE player_creations;
      ALTER TABLE matches DROP COLUMN opening_roster;
      ALTER TABLE matches DROP COLUMN opening_review;
      ALTER TABLE matches DROP COLUMN history_review;
      ALTER TABLE matches DROP COLUMN historical_lineups;
      ALTER TABLE opening_cohorts DROP COLUMN source_date;
      DELETE FROM __drizzle_migrations WHERE created_at IN
        (SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 4)`);
    const verify = () => verifyConnection(sqlite);
    expect(verify()).toBe('a0-j11-p11');
    sqlite.exec('SAVEPOINT defect');
    expect(sqlite.prepare("UPDATE opening_cohorts SET active_ids='[6,7,8,9]' WHERE player_id=9").run().changes).toBe(1);
    expect.soft(verify).toThrow(/estreia.*#11.*#9/i);
    sqlite.exec('ROLLBACK TO defect; RELEASE defect');
    applyMigrations(database);
    expect(verify()).toBe('a0-j11-p11');
    expect(management.match(game.id).ratings).toEqual(game.ratings);
  });

  it('3AE-R5 aceita inativo na publicação original após substituição e mudança dos ratings', () => {
    const input = { ...match(), status: 'confirmed' as const };
    const original = management.saveMatch(input);
    const planned = { ...composition, A: team([1, 2, 3, 4, 10]) };
    management.saveMatch({ ...match(undefined, planned), status: 'confirmed' }, original.id, original.revision);
    management.saveMatch({ ...match('2027-01-02', planned), status: 'finalized', result: result(planned) });
    database.sqlite.exec('UPDATE players SET active=0 WHERE id=9');
    expect(verifyConnection(database.sqlite)).toBe('a0-j11-p2');
    expect(management.match(original.id).published).toEqual(original.published);
  });

  it('3AE-R5b confere a força no gol com a estimativa publicada da modalidade', () => {
    management.saveMatch({ ...match(), status: 'finalized', result: result() });
    const game = management.saveMatch({ ...match('2027-01-06'), status: 'confirmed' });
    expect(verifyConnection(database.sqlite)).toBe('a0-j11-p2');
    const publication = game.published!;
    const keeper = publication.ratings.find(p => p.id === 5)!;
    expect(keeper.keeperByMode!.hired).toBe(publication.strength.B.keeper);
    keeper.keeperByMode!.hired = 1;
    database.sqlite.prepare('UPDATE matches SET published=? WHERE id=?').run(JSON.stringify(publication), game.id);
    expect(() => verifyConnection(database.sqlite)).toThrow(/publicação.*#2/i);
  });

  it('B129-R03 corrige e recupera o período parcial de aluguel sem permitir novos períodos', () => {
    const partial = result();
    partial.keepers.push({ player: 5, side: 'B', full: false, minutes: 30 });
    partial.goals[0]!.concededBy = 5;
    const input = { ...match(), status: 'finalized' as const, result: partial };
    const old = historicalMatch(database, management, input);
    expect(old.result).toEqual(partial);
    expect(() => management.saveMatch(input)).toThrow(/períodos históricos/);
    const edit = { ...input, result: { ...partial, teamNames: { A: 'Laranja', B: 'Azul' } } };
    expect(() => management.saveMatch(edit, old.id, old.revision)).not.toThrow();
    const corrected = management.match(old.id);
    expect(corrected.result).toEqual(edit.result);
    expect(corrected.ratings).toEqual(old.ratings);
    const stopped = management.cancelMatch(old.id, corrected.revision, '', []);
    const draft = management.saveMatch({ ...edit, status: 'draft' }, old.id, stopped.revision);
    const changed = { ...partial, keepers: partial.keepers.map(entry => ({ ...entry, minutes: 45 })) };
    expect(() => management.saveMatch({ ...edit, result: changed }, old.id, draft.revision)).toThrow(/períodos históricos/);
    const restored = management.saveMatch(edit, old.id, draft.revision);
    expect(restored.ratings).toEqual(old.ratings);
    expect(restored.result).toEqual(edit.result);
  });

  it('I3 impede o goleiro fixo nos dois times já na prévia efetiva e preserva períodos antigos', () => {
    const planned: Composition = { format: 4, A: team([1, 2, 3, 4], 'fixed', 1), B: team([5, 6, 7, 8]) };
    const actual = { ...planned, B: team([5, 6, 7, 8, 1]) };
    const input = { ...match(undefined, planned), status: 'finalized' as const, result: result(actual) };
    expect(() => management.saveMatch(input)).toThrow(/goleiro fixo/);
    const legacy = historicalMatch(database, management, { ...input, result: { ...input.result,
      keepers: [{ player: 1, side: 'A', full: false, minutes: 30 }] } });
    expect(management.preview(input.date, actual, legacy.id, true).strength).toEqual(legacy.effectiveStrength);
    expect(() => management.preview(input.date, actual, undefined, true)).toThrow(/goleiro fixo/);
  });

  it.each(['draft', 'confirmed', 'cancelled'] as const)('permite descartar uma atuação antiga em branco de %s sem alterar o histórico', (status) => {
    const original = management.saveMatch({ ...match(), status: status === 'cancelled' ? 'draft' : status });
    const blank = { player: 0, side: 'A' as const, full: false, minutes: null };
    const valid = { ...blank, player: 2, minutes: 20 };
    const legacy = result();
    legacy.goals[0]!.assist = 2;
    legacy.keepers = [blank, valid];
    database.db.update(matches).set({ result: legacy }).run();
    const draft = status === 'cancelled' ? management.cancelMatch(original.id, original.revision, '', []) : original;

    const finish = (keepers: Result['keepers']) => management.saveMatch({
      ...match(), status: 'finalized', result: { ...legacy, keepers },
    }, draft.id, draft.revision);
    expect(() => finish(legacy.keepers)).toThrow(/participação efetiva/);
    expect(() => finish([{ ...valid, minutes: 21 }])).toThrow(/integral/);
    expect(() => finish([valid, valid])).toThrow(/integral/);
    const saved = finish([valid]);
    expect(saved.result).toMatchObject({ score: legacy.score, goals: legacy.goals });
    expect(saved.result?.keepers).toContainEqual(valid);
    expect(saved.result?.keepers).toHaveLength(2);
    expect(() => management.saveMatch({ ...match(), status: 'finalized', result: { ...legacy, keepers: [] } },
      saved.id, saved.revision)).toThrow(/integral/);
  });

  it('exige goleiro de aluguel integral e exclusivo desde a escalação até o resultado', () => {
    management.updatePlayer({ ...player, hired: true }, 5, 0);
    const planned = { ...composition, B: team([5, 6, 7, 8]) };
    expect(() => management.preview('2027-01-05', planned)).toThrow(/aluguel/);
    expect(() => management.saveMatch({ ...match(undefined, planned), status: 'confirmed' })).toThrow(/aluguel/);
    expect(() => management.saveMatch({ ...match(), status: 'finalized', result: result(planned) })).toThrow(/aluguel/);
    const partial = result();
    partial.keepers.push({ side: 'B', player: 5, full: false, minutes: 30 });
    expect(() => management.saveMatch({ ...match(), status: 'finalized', result: partial })).toThrow(/integral/);
    const other = result();
    other.keepers.push({ side: 'B', player: 6, full: false, minutes: 10 });
    expect(() => management.saveMatch({ ...match(), status: 'finalized', result: other })).toThrow(/integral/);
    const saved = management.saveMatch({ ...match(), status: 'finalized', result: result() });
    expect(saved.effectiveStrength?.B.keeper).toBe(70);
    expect(saved.result?.keepers).toEqual([{ player: 5, side: 'B', full: true, minutes: 60 }]);
  });

  it('pondera evidência anterior pela referência da modalidade atual após mudança no cadastro', () => {
    const rotation = { ...composition, B: team([5, 6, 7, 8]) };
    const partial: Result = { ...result(rotation), score: { A: 0, B: 0 }, goals: [],
      keepers: [{ side: 'B', player: 5, full: false, minutes: 1 }] };
    const first = historicalMatch(database, management, { ...match(undefined, rotation), status: 'finalized', result: partial });
    const next = '2027-01-12';
    const fixed = { ...composition, B: team([5, 6, 7, 8], 'fixed', 5) };
    expect(management.preview(next, fixed).strength.B.keeper).toBeCloseTo(50 + 50 / 241);
    management.updatePlayer({ ...player, hired: true }, 5, 0);
    const preview = management.preview(next, composition);
    expect(preview.strength.B.keeper).toBeCloseTo(70 + 30 / 241);
    const second = management.saveMatch({ ...match(next), status: 'finalized', result: result() });
    expect(second.effectiveStrength).toEqual(preview.strength);
    expect(second.ratings.find((r) => r.player === 5)?.keeperBefore).toBe(preview.strength.B.keeper);
    expect(management.match(first.id).ratings).toEqual(first.ratings);
    expect(management.preview(first.date, rotation, first.id, true).strength).toEqual(first.effectiveStrength);
    const corrected = management.saveMatch({ ...match(first.date, rotation), status: 'finalized', result: { ...result(rotation), keepers: partial.keepers } }, first.id);
    expect(corrected.result?.score).toEqual({ A: 1, B: 0 });
    expect(management.match(second.id).ratings.find((r) => r.player === 5)?.keeperBefore).toBe(70);
    expect(() => management.preview(next, rotation, second.id, true)).toThrow(/aluguel/);
    expect(() => management.saveMatch({ ...match(next, rotation), status: 'finalized', result: result(rotation) })).toThrow(/aluguel/);
  });

  it('mantém a linha neutra no 0 × 0 entre iguais e bonifica gols e assistências', () => {
    const planned = { ...composition, B: team([5, 6, 7, 8]) };
    const zero = { ...result(planned), score: { A: 0, B: 0 }, goals: [] };
    const record = { ...match(undefined, planned), status: 'finalized' as const };
    const saved = management.saveMatch({ ...record, result: zero });
    expect(saved.ratings.every((r) => r.after === 50)).toBe(true);
    const goal = result(planned);
    goal.goals[0]!.assist = 2;
    const corrected = management.saveMatch({ ...record, result: goal }, saved.id);
    const rating = (id: number) => corrected.ratings.find((r) => r.player === id)!.after;
    expect(rating(1)).toBeGreaterThan(rating(3));
    expect(rating(2)).toBeCloseTo(rating(1));
  });

  it('pondera cinco minutos no gol e não infere desempenho parcial pelo contador', () => {
    const partial: Result = { ...result(), keepers: [{ side: 'A', player: 1, full: false, minutes: 1 }] };
    for (let i = 1; i <= 5; i++) {
      const saved = historicalMatch(database, management, { ...match('2027-01-0' + i), status: 'finalized', result: partial });
      const snapshot = saved.ratings.find((r) => r.player === 1)!;
      expect(snapshot.keeperMinutes).toBe(1);
      expect(snapshot.keeperAfter).toBeGreaterThan(40);
      expect(snapshot.keeperAfter).toBeLessThan(42);
    }
    const counted = { ...partial, goals: [], counts: [{ side: 'A' as const, player: 1, goals: 1, assists: 0, ownGoals: 0 }] };
    const saved = historicalMatch(database, management, { ...match('2027-01-06'), status: 'finalized', result: counted });
    const snapshot = saved.ratings.find((r) => r.player === 1)!;
    expect(snapshot.keeperAfter).toBe(snapshot.keeperBefore);
    expect(snapshot.keeperMinutes).toBeUndefined();
  });

  it('ajusta a referência pelo ataque adversário e pelos jogos anteriores do mesmo formato', () => {
    const five: Composition = { format: 5, A: team([1, 2, 3, 4, 9]), B: team([5, 6, 7, 8, 10]) };
    management.saveMatch({ ...match('2027-01-01', five), status: 'finalized',
      result: { ...result(five), score: { A: 0, B: 0 }, goals: [] } });
    const first = management.saveMatch({ ...match('2027-01-02'), status: 'finalized', result: result() });
    const second = management.saveMatch({ ...match('2027-01-03'), status: 'finalized', result: result() });
    expect(first.ratings.find((r) => r.player === 5)?.keeperExpectedGoals).toBe(5);
    const attack = second.effectiveStrength!.A.line!;
    expect(attack).toBeGreaterThan(50);
    expect(second.ratings.find((r) => r.player === 5)?.keeperExpectedGoals).toBeCloseTo(4.1 * (1 + .01 * (attack - 50)));
    management.saveMatch({ ...match('2027-01-02'), status: 'cancelled' }, first.id);
    expect(management.match(second.id).ratings).toEqual(first.ratings);
  });

  it('preserva uma referência estável após cinco empates por 5 a 5 com goleiro de aluguel', () => {
    const tied: Result = { ...result(), score: { A: 5, B: 5 }, goals: [], counts: [
      { player: 1, side: 'A', goals: 5, assists: 0, ownGoals: 0 },
      { player: 6, side: 'B', goals: 5, assists: 0, ownGoals: 0 },
    ] };
    for (let i = 1; i <= 5; i++) {
      const saved = management.saveMatch({ ...match('2027-01-0' + i), status: 'finalized', result: tied });
      const keeper = saved.ratings.find((r) => r.player === 5)!;
      if (i === 1) expect(keeper.keeperAfter).toBe(66);
      expect(keeper.keeperAfter).toBeGreaterThan(55);
      expect(keeper.keeperAfter).toBeLessThan(70);
    }
  });

  it('exclui o próprio resultado ao prever uma correção para data posterior, inclusive com jogo intermediário', () => {
    const saved = management.saveMatch({ ...match('2027-01-05'), status: 'finalized', result: result() });
    management.saveMatch({ ...match('2027-01-08'), status: 'finalized', result: result() });
    const preview = management.preview('2027-01-10', composition, saved.id, true);
    expect(preview.validMatches).toBe(1);
    const corrected = management.saveMatch({ ...match('2027-01-10'), status: 'finalized', result: result() }, saved.id);
    expect(preview.strength).toEqual(corrected.effectiveStrength);
    expect(corrected.ratings.every((r) => r.appearances === 2)).toBe(true);
  });

  it('atualiza o histórico antigo uma vez e mantém as publicações e a aprovação vinculadas à sua versão', () => {
    const confirmed = management.saveMatch({ ...match(), status: 'confirmed' });
    const saved = management.saveMatch({ ...match(), status: 'finalized', result: result() }, confirmed.id);
    const legacy = { ...model, version: '1.1.0' };
    const published = { ...saved.published!, parameters: legacy, version: legacy.version };
    database.db.update(matches).set({ model: legacy, published, lastPublished: published, effectiveStrength: null }).run();
    const service = new Management(database.db, legacy.version, () => '2028-01-01');
    service.prepareHistory();
    const updated = service.match(saved.id);
    expect(updated).toMatchObject({ published, lastPublished: published, model, effectiveStrength: saved.effectiveStrength });
    expect(service.drawStatus().approved).toBe(false);
    service.prepareHistory();
    expect(service.match(saved.id)).toEqual(updated);
  });

  it('exige atletas ativos mesmo após salvar uma preparação e permite o histórico retroativo', () => {
    management.updatePlayer({ ...player, active: false }, 1, 0);
    const draft = management.saveMatch(match());
    const confirmed = { ...match(), status: 'confirmed' as const };
    expect(() => management.saveMatch(confirmed)).toThrow(/ativos/);
    expect(() => management.saveMatch(confirmed, draft.id)).toThrow(/ativos/);
    expect(management.saveMatch({ ...match(), status: 'finalized', result: result() }, draft.id).ratings).toHaveLength(9);
  });

  it('deriva as funções da escalação e rejeita novas atuações parciais e goleiro nos dois times', () => {
    const fixed: Composition = { ...composition, B: team([5, 6, 7, 8], 'fixed', 5) };
    const final = result(fixed);
    for (const entry of final.participants) entry.role = entry.role === 'line' ? 'keeper' : 'line';
    const record = { ...match(undefined, fixed), result: final, status: 'finalized' as const };
    const saved = management.saveMatch(record);
    expect(saved.result?.participants.filter((p) => p.role === 'keeper').map((p) => p.player)).toEqual([5]);
    expect(saved.result?.keepers).toEqual([{ player: 5, side: 'B', full: true, minutes: 60 }]);
    expect(saved.ratings.find((r) => r.player === 1)?.keeperAfter).toBeNull();
    for (const side of ['A', 'B'] as const) {
      const keepers = [{ side, player: side === 'A' ? 1 : 5, full: false, minutes: 30 }];
      expect(() => management.saveMatch({ ...record, result: { ...final, keepers } })).toThrow(/integral/);
    }
    const both = { ...fixed, A: team([1, 2, 3, 4, 5, 9]) };
    expect(() => management.saveMatch({ ...record, result: result(both) })).toThrow(/única equipe/);
  });

  it('mantém o resultado ao repetir a criação e sinaliza um placar diferente', () => {
    const initial = { ...match(), requestKey: crypto.randomUUID(), status: 'finalized' as const, result: result() };
    const first = management.saveMatch(initial);
    expect(management.saveMatch(initial).id).toBe(first.id);
    const amended = structuredClone(initial);
    amended.result.goals.push({ ...amended.result.goals[0]! });
    amended.result.score.A = 2;
    expect(() => management.saveMatch(amended)).toThrow(/já foi criada/);
    expect(management.match(first.id).result?.score.A).toBe(1);
    const corrected = management.saveMatch(amended, first.id, first.revision);
    expect(corrected.result?.score.A).toBe(2);
    expect(management.saveMatch(initial)).toEqual(corrected);
    expect(management.matches()).toHaveLength(1);
  });

  it('admite preparação insuficiente e valida vagas, duplicatas e goleiros na confirmação', () => {
    const incomplete = match();
    incomplete.planned.A.players = [1, 2];
    const draft = management.saveMatch(incomplete);
    expect(draft.status).toBe('draft');
    expect(() => management.saveMatch({ ...incomplete, status: 'confirmed' }, draft.id)).toThrow(/vagas/);
    expect(() => management.saveMatch({ ...match(), selected: [1, 1], status: 'confirmed' })).toThrow();
    expect(management.matches()).toHaveLength(1);
  });

  it.each([4, 5] as const)('confere jogadores únicos na prévia efetiva do formato %i', (format) => {
    const ids = Array.from({ length: 2 * format }, (_, i) => i + 1);
    const planned = { format, A: team(ids.slice(0, format)), B: team(ids.slice(format)) };
    const short = { ...planned, B: team(ids.slice(format - 1, -1)) };
    const day = '2027-03-01';
    expect(() => management.saveMatch({ ...match(day, planned), status: 'finalized', result: result(short) }))
      .toThrow(/únicos insuficientes/);
    const preview = (teams: Composition) => management.preview(day, teams, undefined, true).strength;
    expect(preview(short)).toMatchObject({ A: { complete: false, total: 47.5 }, B: { complete: false, total: 47.5 } });
    const swapped = { ...planned, B: team(ids.slice(format - 1)) };
    const valid = preview(swapped);
    expect(valid).toMatchObject({ A: { complete: true }, B: { complete: true } });
    expect(management.saveMatch({ ...match(day, planned), status: 'finalized', result: result(swapped) }).effectiveStrength)
      .toEqual(valid);
  });

  it('sinaliza excesso de jogadores únicos na prévia efetiva', () => {
    for (const id of [12, 13]) management.savePlayer({ ...player, name: 'Atleta ' + id });
    const teams: Composition = { format: 4, A: team([1, 2, 3, 4, 5, 6, 7]), B: team([8, 9, 10, 11, 12, 13]) };
    expect(management.preview('2027-03-01', teams, undefined, true).strength)
      .toMatchObject({ A: { complete: false }, B: { complete: false } });
  });

  it('calcula as forças de 4x4/5x5 e todos os jogadores de rodízio', () => {
    const preview = management.preview('2027-01-05', composition);
    expect(preview.strength.A.total).toBe(47.5);
    expect(preview.strength.B.total).toBe(55);
    const five: Composition = { format: 5, A: team([1, 2, 3, 4, 9, 10]), B: team([5, 6, 7, 8, 11], 'fixed', 5) };
    expect(management.saveMatch({ ...match('2027-02-02', five), status: 'confirmed' }).published?.strength.B.total).toBe(50);
    const incomplete = management.preview('2027-01-05', { format: 5, A: team([1]), B: team([], 'fixed') });
    expect(incomplete.strength.A.complete).toBe(false);
    expect(incomplete.strength.A.total).toBe(47.5);
    expect(incomplete.strength.B.total).toBeNull();
  });

  it('finaliza gols sem assistência e contra, troca de equipe, ausência e preserva composição divulgada', () => {
    const initial = match();
    const confirmed = management.saveMatch({ ...initial, status: 'confirmed' });
    const actual: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([2, 5, 6, 7, 8], 'hired', 5) };
    const final = result(actual);
    final.score = { A: 1, B: 1 };
    final.goals.push({ side: 'B', author: 2, own: true, assist: null, concededBy: null });
    const saved = management.saveMatch({ ...initial, status: 'finalized', result: final }, confirmed.id);
    expect(saved.ratings).toHaveLength(8);
    expect(saved.published).toEqual(confirmed.published);
    expect(saved.result?.keepers).toEqual([{ player: 5, side: 'B', full: true, minutes: 60 }]);
    expect(management.players().find((p) => p.id === 9)?.appearances).toBe(0);
    expect(management.players().find((p) => p.id === 2)?.appearances).toBe(1);
    expect(management.saveMatch({ ...initial, status: 'finalized', result: final }, confirmed.id).ratings).toHaveLength(8);
  });

  it('rejeita correção inválida atomicamente e recalcula ordem cronológica entre temporadas', () => {
    const earlier = match('2027-12-28');
    const later = match('2028-01-04');
    const late = management.saveMatch({ ...later, status: 'finalized', result: result() });
    const first = management.saveMatch({ ...earlier, status: 'finalized', result: result() });
    const old = management.match(late.id);
    expect(old.ratings[0]?.before).not.toBe(50);
    expect(() => management.saveMatch({ ...earlier, status: 'finalized', result: { ...result(), score: { A: 8, B: 0 } } }, first.id)).toThrow(/Placar/);
    expect(management.match(late.id)).toEqual(old);
    management.saveMatch({ ...earlier, status: 'cancelled', cancellation: 'Não houve jogo' }, first.id);
    expect(management.match(late.id).ratings[0]?.before).toBe(50);
    expect(management.players()[0]?.appearances).toBe(1);
    expect(management.match(first.id).result).toEqual(first.result);
    expect(() => management.saveMatch({ ...earlier, date: '2028-02-01' }, first.id)).toThrow(/limpeza/);
    const rescheduled = management.saveMatch({ ...earlier, date: '2028-02-01', status: 'draft', resetResult: true }, first.id);
    expect(rescheduled.season).toBe(2028);
    expect(management.matches()).toHaveLength(2);
    expect(management.seasons()).toEqual([2027, 2028]);
  });

  it('permite agendar no futuro e recupera resultados já finalizados prematuramente sem perder o registro', () => {
    const future = match('2029-01-01');
    const scheduled = management.saveMatch({ ...future, status: 'confirmed' });
    const attempted = { ...future, status: 'finalized' as const, result: result() };
    expect(() => management.saveMatch(attempted, scheduled.id)).toThrow(/na data do jogo/);
    expect(management.match(scheduled.id)).toEqual(scheduled);

    const legacy = new Management(database.db, undefined, () => future.date).saveMatch(attempted, scheduled.id);
    expect(management.players().find((p) => p.id === 1)?.appearances).toBe(1);
    management.prepareHistory();
    expect(management.match(legacy.id)).toMatchObject({ status: 'draft', result: legacy.result, ratings: [], effectiveStrength: null, published: scheduled.published });
    expect(management.players().find((p) => p.id === 1)?.appearances).toBe(0);
  });

  it('cancela somente a versão salva e restaura os eventos e equipes sem incorporar uma edição parcial', () => {
    const first = management.saveMatch({ ...match(), status: 'finalized', result: result() });
    const edited = { ...match(), selected: [], planned: { format: 4 as const, A: team([]), B: team([]) },
      status: 'cancelled' as const, result: { ...result(), score: { A: 0, B: 0 } }, cancellation: 'Engano' };
    const cancelled = management.saveMatch(edited, first.id, first.revision);
    expect(cancelled).toMatchObject({ status: 'cancelled', result: first.result, planned: first.planned,
      selected: first.selected, ratings: [], cancellation: 'Engano' });
    expect(() => management.cancelMatch(first.id, first.revision, '', [])).toThrow(/outra tela/);
    const restored = management.saveMatch({ ...match(), status: 'finalized', result: cancelled.result }, first.id, cancelled.revision);
    expect(restored.ratings).toEqual(first.ratings);
  });

  it('restaura a função histórica após mudança de cadastro sem isentar jogos novos ou rascunhos cancelados', () => {
    const original = { ...match(), status: 'finalized' as const, result: result() };
    const first = management.saveMatch(original);
    const next = management.saveMatch({ ...original, date: '2027-01-12' });
    const draft = management.saveMatch({ ...original, status: 'draft' });
    management.updatePlayer({ ...player, hired: true }, 2, 0);
    const cancelled = management.cancelMatch(first.id, first.revision, '', []);
    const provisional = management.cancelMatch(draft.id, draft.revision, '', []);
    expect(provisional.historicalLineups).toBeNull();
    expect(() => management.saveMatch(original, draft.id, provisional.revision)).toThrow(/aluguel/);
    expect(() => management.saveMatch(original)).toThrow(/aluguel/);
    const restarted = new Management(database.db, undefined, () => '2028-12-31');
    for (const effective of [true, false]) {
      expect(restarted.preview(first.date, composition, first.id, effective).strength).toEqual(first.effectiveStrength);
      expect(() => restarted.preview('2027-03-01', composition, first.id, effective)).toThrow(/aluguel/);
    }
    const restored = restarted.saveMatch({ ...original, result: cancelled.result }, first.id, cancelled.revision);
    expect(restored.result).toEqual(first.result);
    expect(restored.ratings).toEqual(first.ratings);
    expect(restarted.match(next.id).ratings).toEqual(next.ratings);
    const stopped = restarted.cancelMatch(first.id, restored.revision, '', []);
    const reopened = restarted.saveMatch({ ...original, status: 'draft' }, first.id, stopped.revision);
    expect(restarted.saveMatch(original, first.id, reopened.revision).ratings).toEqual(first.ratings);
  });

  it.each(['draft', 'confirmed'] as const)('QA-H1 desfaz apenas a atribuição provisória após salvar em %s', (status) => {
    const rotation = { ...composition, B: team([5, 6, 7, 8]) };
    const original = result(rotation);
    original.keepers.push({ side: 'B', player: 5, full: false, minutes: 30 });
    const game = match(undefined, rotation);
    const first = historicalMatch(database, management, { ...game, status: 'finalized', result: original });
    const cancelled = management.cancelMatch(first.id, first.revision, '', []);
    const changed = structuredClone(original);
    changed.goals[0]!.concededBy = 5;
    const saved = management.saveMatch({ ...game, status, result: changed }, first.id, cancelled.revision);
    const reopened = management.cancelMatch(first.id, saved.revision, '', []);
    const restarted = new Management(database.db, undefined, () => '2028-12-31');
    expect(restarted.match(first.id).result?.goals[0]?.concededBy).toBe(5);
    const restore = () => restarted.saveMatch({ ...game, status: 'finalized', result: original }, first.id, reopened.revision);
    expect(restore).not.toThrow();
    expect(restarted.match(first.id).result).toEqual(first.result);
    expect(restarted.match(first.id).ratings).toEqual(first.ratings);
  });

  it('QA-H1 conserva a atribuição antiga e permite desfazer a nova em uma recuperação anterior à atualização', () => {
    const rotation = { ...composition, B: team([5, 6, 7, 8]) };
    const original = result(rotation);
    original.keepers.push({ side: 'B', player: 5, full: false, minutes: 30 });
    original.goals.push({ ...original.goals[0]!, concededBy: 5 });
    original.score.A++;
    const game = match(undefined, rotation);
    const first = historicalMatch(database, management, { ...game, status: 'finalized', result: original });
    const cancelled = management.cancelMatch(first.id, first.revision, '', []);
    database.sqlite.prepare("UPDATE matches SET historical_lineups=json_remove(historical_lineups,'$.protectedGoals') WHERE id=?").run(first.id);
    const edited = structuredClone(original);
    edited.goals[0]!.concededBy = 5;
    const saved = management.saveMatch({ ...game, result: edited }, first.id, cancelled.revision);
    const restore = (result: Result) => management.saveMatch({ ...game, status: 'finalized', result }, first.id, saved.revision);
    expect(() => restore({ ...original, goals: original.goals.map(goal => ({ ...goal, concededBy: null })) }))
      .toThrow(/gols atribuídos/);
    expect(() => restore(original)).not.toThrow();
    expect(management.match(first.id).result).toEqual(first.result);
  });

  it.each(['draft', 'confirmed'] as const)('protege o período e o gol atribuído após cancelar e reabrir em %s', (status) => {
    const rotation = { ...composition, B: team([5, 6, 7, 8]) };
    const partial = result(rotation);
    partial.keepers.push({ side: 'B', player: 5, full: false, minutes: 30 });
    partial.goals[0]!.concededBy = 5;
    const game = { ...match(undefined, rotation), result: partial };
    const first = historicalMatch(database, management, { ...game, status: 'finalized' });
    const stopped = management.cancelMatch(first.id, first.revision, '', []);
    const reopened = management.saveMatch({ ...game, status }, first.id, stopped.revision);
    expect(reopened.historicalLineups?.effective).toEqual(rotation);
    const save = (result: Result | null, state: MatchInput['status'] = 'finalized') =>
      management.saveMatch({ ...game, status: state, result }, first.id, reopened.revision);
    const stripped = { ...partial, goals: [{ ...partial.goals[0]!, concededBy: null }] };
    expect(() => save({ ...stripped, keepers: [] })).toThrow(/períodos históricos/);
    expect(() => save(stripped)).toThrow(/gols atribuídos/);
    expect(() => save({ ...partial, goals: [] }, status)).toThrow(/gols atribuídos/);
    expect(() => save({ ...partial, keepers: [] }, status)).toThrow(/períodos históricos/);
    expect(management.match(first.id)).toEqual(reopened);
    const restored = save(partial);
    expect(restored.ratings).toEqual(first.ratings);
    expect(restored.result).toEqual(first.result);
    const cancelled = management.cancelMatch(first.id, restored.revision, '', []);
    const moved = management.saveMatch({ ...game, date: '2027-02-01', status, resetResult: true }, first.id, cancelled.revision);
    expect(moved).toMatchObject({ historicalLineups: null, result: null });
  });

  it.each([true, false])('mantém o formato do 0 × 0 com atuação parcial até a remarcação (contador = %s)', (counted) => {
    const partial: Result = { ...result(), score: { A: 0, B: 0 }, goals: [], ...(counted && { counts: [] }),
      keepers: [{ side: 'A', player: 1, full: false, minutes: 30 }] };
    const game = historicalMatch(database, management, { ...match(), status: 'finalized', result: partial });
    const changed = { ...partial, counts: counted ? undefined : [] };
    const save = (status: MatchInput['status']) => management.saveMatch({ ...match(), status, result: changed }, game.id);
    expect(() => save('finalized')).toThrow(/formato de registro/);
    expect(management.match(game.id)).toEqual(game);
    management.cancelMatch(game.id, game.revision, '', []);
    for (const status of ['draft', 'confirmed', 'finalized'] as const) expect(() => save(status)).toThrow(/formato de registro/);
    const restored = management.saveMatch({ ...match(), status: 'finalized', result: partial }, game.id);
    expect(restored.ratings).toEqual(game.ratings);
    management.cancelMatch(game.id, restored.revision, '', []);
    expect(management.saveMatch({ ...match('2027-02-12'), resetResult: true }, game.id).result).toBeNull();
  });

  it('não apaga uma atuação parcial histórica ao limpar o resultado sem remarcar um 0 × 0', () => {
    const partial = { ...result(), score: { A: 0, B: 0 }, goals: [], keepers: [{ side: 'A' as const, player: 1, full: false, minutes: 30 }] };
    const game = historicalMatch(database, management, { ...match(), status: 'finalized', result: partial });
    const stopped = management.cancelMatch(game.id, game.revision, '', []);
    expect(() => management.saveMatch(match(), game.id, stopped.revision)).toThrow(/períodos históricos/);
    expect(management.match(game.id)).toEqual(stopped);
  });

  function debutAfterTenGames() {
    const regular: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([5, 6, 7, 8]) };
    for (let day = 1; day <= 10; day++) {
      management.saveMatch({ ...match('2027-01-' + String(day).padStart(2, '0'), regular), status: 'finalized', result: result(regular) });
    }
    return { ...regular, A: team([1, 2, 3, 4, 9]) };
  }

  it.each([true, false])('mantém a amostra ao transferir a estreia por cancelamento (inativar antes = %s)', (before) => {
    const debut = debutAfterTenGames();
    const game = { ...match('2027-01-11', debut), status: 'finalized' as const, result: result(debut) };
    const first = management.saveMatch(game);
    const next = management.saveMatch({ ...game, date: '2027-01-12' });
    const deactivate = () => management.updatePlayer({ ...player, active: false }, 8, 0);
    if (before) deactivate();
    management.cancelMatch(first.id, first.revision, '', []);
    if (!before) deactivate();
    const shifted = management.match(next.id);
    expect(shifted.ratings).toEqual(first.ratings);
    expect(shifted.openingReview).toBe(false);
    expect(management.preview(next.date, debut, next.id, true).strength).toEqual(shifted.effectiveStrength);
  });

  it('inclui um estreante em correção com a referência da primeira finalização', () => {
    const debut = debutAfterTenGames();
    const first = management.saveMatch({ ...match('2027-01-11', debut), status: 'finalized', result: result(debut) });
    management.updatePlayer({ ...player, active: false }, 8, 0);
    const corrected = { ...debut, A: team([...debut.A.players, 10]) };
    const preview = management.preview(first.date, corrected, first.id, true);
    const saved = management.saveMatch({ ...match(first.date, corrected), status: 'finalized', result: result(corrected) }, first.id);
    expect(saved.effectiveStrength).toEqual(preview.strength);
    const ninth = saved.ratings.find(r => r.player === 9)!;
    expect(ninth.openingActiveIds).toContain(8);
    expect(saved.ratings.find(r => r.player === 10)).toMatchObject({ before: ninth.before, openingActiveIds: ninth.openingActiveIds });
  });

  it.each([false, true])('recupera a estreia devolvida automaticamente à preparação (remarcar = %s)', (move) => {
    let date = '2027-01-12';
    management = new Management(database.db, undefined, () => date);
    const debut = debutAfterTenGames();
    const game = { ...match(date, debut), status: 'finalized' as const, result: result(debut) };
    const first = management.saveMatch(game);
    date = '2027-01-11';
    expect(management.prepareHistory()).toBe(1);
    const draft = management.match(first.id);
    expect(draft).toMatchObject({ status: 'draft', historicalLineups: { planned: debut, effective: debut } });
    management.updatePlayer({ ...player, active: false }, 8, 0);
    date = move ? '2027-01-13' : game.date;
    if (move) management.saveMatch({ ...match(date, debut), resetResult: true }, first.id, draft.revision);
    const preview = management.preview(date, debut, first.id, true);
    const saved = management.saveMatch({ ...game, date }, first.id);
    const rating = saved.ratings.find((r) => r.player === 9)!;
    expect(rating.before).toBe(preview.players.find((p) => p.id === 9)!.rating);
    expect(saved.effectiveStrength).toEqual(preview.strength);
    expect(rating.openingActiveIds!.includes(8)).toBe(!move);
    if (!move) expect(saved.ratings).toEqual(first.ratings);
    const correctedDate = '2027-01-11';
    const correctedPreview = management.preview(correctedDate, debut, first.id, true);
    const corrected = management.saveMatch({ ...game, date: correctedDate }, first.id);
    expect(corrected.ratings).toEqual(saved.ratings);
    expect(corrected.effectiveStrength).toEqual(correctedPreview.strength);
  });

  it('renova a amostra de estreia ao remarcar com limpeza, preservando a publicação original', () => {
    const debut = debutAfterTenGames();
    const game = match('2027-01-12', debut);
    const published = management.saveMatch({ ...game, status: 'confirmed' });
    const first = management.saveMatch({ ...game, status: 'finalized', result: result(debut) }, published.id);
    const cancelled = management.cancelMatch(first.id, first.revision, '', []);
    management.updatePlayer({ ...player, active: false }, 8, 0);
    const newTeams = { ...debut, B: team([5, 6, 7, 10]) };
    const moved = match('2027-03-12', newTeams);
    const reconfirmed = management.saveMatch({ ...moved, status: 'confirmed', resetResult: true }, first.id, cancelled.revision);
    expect(reconfirmed.historicalLineups).toBeNull();
    expect(reconfirmed.published).toEqual(published.published);
    const preview = management.preview(moved.date, newTeams, first.id, true);
    const saved = management.saveMatch({ ...moved, status: 'finalized', result: result(newTeams) }, first.id, reconfirmed.revision);
    const rating = saved.ratings.find(row => row.player === 9)!;
    expect(rating.before).not.toBe(first.ratings.find(row => row.player === 9)!.before);
    expect(rating.openingActiveIds).not.toContain(8);
    expect(rating.openingActiveIds).toEqual(saved.ratings.find(row => row.player === 10)!.openingActiveIds);
    expect(rating.before).toBe(reconfirmed.lastPublished!.ratings.find(p => p.id === 9)!.rating);
    expect(saved.effectiveStrength).toEqual(preview.strength);
    expect(saved.effectiveStrength).toEqual(reconfirmed.lastPublished!.strength);
  });

  it('desvincula o placar ao cancelar e preserva os contadores para recuperar um resultado provisório', () => {
    const live = management.saveMatch({ ...match(), status: 'confirmed' });
    const goal = { actionId: crypto.randomUUID(), liveRevision: 0, revision: live.revision,
      side: 'A', player: 1, field: 'goals', delta: 1 } as const;
    const { counts } = management.changeLiveCount(live.id, goal);
    const provisional = { ...result(), goals: [], counts, liveSource: { date: live.date, counts, liveRevision: 1 } };
    const draft = management.saveMatch({ ...match(), result: provisional }, live.id, live.revision);
    const cancelled = management.cancelMatch(live.id, draft.revision, '', counts, draft.liveRevision);
    expect(cancelled.result?.liveSource).toBeUndefined();
    expect(cancelled.result?.counts).toEqual(counts);
    expect(cancelled.liveCounts).toEqual([]);
    const final = { ...match(), result: cancelled.result, status: 'finalized' as const };
    expect(management.saveMatch(final, live.id, cancelled.revision).result?.score).toEqual({ A: 1, B: 0 });
    const stopped = management.cancelMatch(live.id, cancelled.revision + 1, '', []);
    const again = management.saveMatch({ ...match(), status: 'confirmed', result: stopped.result }, live.id, stopped.revision);
    management.changeLiveCount(live.id, { ...goal, actionId: crypto.randomUUID(), revision: again.revision, liveRevision: again.liveRevision });
    expect(() => management.saveMatch(final, live.id, again.revision)).toThrow(/placar ao vivo mudou/);
  });

  it('deduplica lançamentos inclusive após reabrir o serviço e rejeita uma segunda tela desatualizada', () => {
    const match1 = management.saveMatch({ ...match(), status: 'confirmed' });
    const send = (field: 'goals' | 'assists', delta: 1 | -1, liveRevision: number) => {
      const change = { actionId: crypto.randomUUID(), revision: match1.revision, side: 'A' as const,
        player: field === 'goals' ? 1 : 2, liveRevision, field, delta };
      const first = management.changeLiveCount(match1.id, change);
      const second = new Management(database.db).changeLiveCount(match1.id, change);
      expect(first).toEqual(second);
      expect(first.liveRevision).toBe(liveRevision + 1);
      expect(() => management.changeLiveCount(match1.id, { ...change, actionId: crypto.randomUUID() })).toThrow(/placar foi alterado/);
      return first.counts;
    };
    send('goals', 1, 0);
    expect(send('goals', 1, 1)[0]?.goals).toBe(2);
    expect(send('assists', 1, 2)[1]?.assists).toBe(1);
    expect(send('assists', -1, 3)).toHaveLength(1);
    expect(send('goals', -1, 4)[0]?.goals).toBe(1);
  });

  it.each(['cancelar', 'remarcar', 'finalizar'])('exige nova leitura para %s mesmo se o gol tiver sido retirado', (operation) => {
    const game = management.saveMatch({ ...match(), status: 'confirmed' });
    const goal = { actionId: crypto.randomUUID(), revision: game.revision, liveRevision: 0, side: 'A', player: 1, field: 'goals', delta: 1 } as const;
    management.changeLiveCount(game.id, goal);
    management.changeLiveCount(game.id, { ...goal, actionId: crypto.randomUUID(), liveRevision: 1, delta: -1 });
    const submit = (revision?: number) => {
      if (operation === 'cancelar') return management.cancelMatch(game.id, game.revision, '', [], revision);
      if (operation === 'remarcar') return management.saveMatch({ ...match('2027-03-01'), resetResult: true,
        resetCounts: [], expectedLiveRevision: revision }, game.id, game.revision);
      return management.saveMatch({ ...match(), status: 'finalized', result: { ...result(), liveSource: {
        date: game.date, counts: [], liveRevision: revision } } }, game.id, game.revision);
    };
    expect(() => submit()).toThrow(/placar ao vivo mudou/);
    expect(() => submit(0)).toThrow(/placar ao vivo mudou/);
    const latest = management.match(game.id);
    expect(latest).toMatchObject({ liveCounts: [], liveRevision: 2, status: 'confirmed' });
    expect(submit(latest.liveRevision)).toMatchObject({ revision: 1, liveRevision: 0, liveCounts: [] });
  });

  it.each([true, false])('corrige contador de inativo sem divulgar a preparação, inativação anterior = %s', (before) => {
    const game = management.saveMatch({ ...match(), status: 'confirmed' });
    const goal = { actionId: crypto.randomUUID(), revision: game.revision, liveRevision: 0, side: 'A', player: 1, field: 'goals', delta: 1 } as const;
    management.changeLiveCount(game.id, goal);
    management.changeLiveCount(game.id, { ...goal, actionId: crypto.randomUUID(), liveRevision: 1, player: 2 });
    const deactivate = () => management.updatePlayer({ ...player, active: false }, 1, 0);
    if (before) deactivate();
    const draft = management.saveMatch(match(), game.id, game.revision);
    if (!before) deactivate();
    const change = { ...goal, actionId: crypto.randomUUID(), revision: draft.revision, liveRevision: draft.liveRevision, delta: -1 } as const;
    expect(() => management.reduceDraftCount(game.id, { ...change, delta: 1 })).toThrow(/diminuir/);
    expect(() => management.reduceDraftCount(game.id, { ...change, revision: game.revision })).toThrow(/alterada/);
    expect(() => management.changeLiveCount(game.id, change)).toThrow(/confirmadas/);
    const updated = management.reduceDraftCount(game.id, change);
    expect(management.reduceDraftCount(game.id, change)).toEqual(updated);
    expect(() => management.reduceDraftCount(game.id, { ...change, actionId: crypto.randomUUID() })).toThrow(/alterado/);
    expect(management.liveMatches()).toEqual([]);
    expect(updated.liveCounts).toEqual([{ side: 'A', player: 2, goals: 1, assists: 0, ownGoals: 0 }]);
    const replacement = { ...composition, A: team([2, 3, 4, 9]) };
    const confirmed = management.saveMatch({ ...match(game.date, replacement), status: 'confirmed' }, game.id, draft.revision);
    expect(confirmed.liveCounts).toEqual(updated.liveCounts);
    expect(() => management.reduceDraftCount(game.id, { ...change, revision: confirmed.revision })).toThrow(/preparação/);
  });

  it('exige confirmação para limpar os dados provisórios de uma remarcação', () => {
    const confirmed = management.saveMatch({ ...match(), status: 'confirmed' });
    management.changeLiveCount(confirmed.id, { actionId: crypto.randomUUID(), liveRevision: 0, revision: confirmed.revision, side: 'A', player: 1, field: 'goals', delta: 1 });
    const live = management.match(confirmed.id);
    const finalized = { ...result(), goals: [], counts: live.liveCounts, liveSource: { date: live.date, counts: live.liveCounts! } };
    const saved = management.saveMatch({ ...match(), result: finalized }, confirmed.id);
    const update = { ...match('2027-02-02'), result: saved.result };
    expect(() => management.saveMatch(update, confirmed.id)).toThrow(/remarcar/);
    expect(management.match(confirmed.id)).toEqual(saved);
    expect(() => management.saveMatch({ ...update, resetResult: true }, confirmed.id)).toThrow(/placar ao vivo mudou/);
    const rescheduled = management.saveMatch({ ...update, resetResult: true, resetCounts: saved.liveCounts, expectedLiveRevision: saved.liveRevision }, confirmed.id);
    expect(rescheduled).toMatchObject({ date: update.date, liveCounts: [], result: null, published: confirmed.published });
    expect(management.saveMatch({ ...update, status: 'confirmed', result: null }, confirmed.id).liveCounts).toEqual([]);
  });

  it.each(['draft', 'confirmed'] as const)('protege o placar entre consulta e remarcação para %s', (status) => {
    const saved = management.saveMatch({ ...match(), status: 'confirmed' });
    const goal = { actionId: crypto.randomUUID(), liveRevision: 0, revision: saved.revision, side: 'A', player: 1, field: 'goals', delta: 1 } as const;
    const first = management.changeLiveCount(saved.id, goal);
    const input = { ...match('2027-03-02'), status, resetResult: true, resetCounts: first.counts, expectedLiveRevision: first.liveRevision };
    const latest = management.changeLiveCount(saved.id, { ...goal, actionId: crypto.randomUUID(), liveRevision: first.liveRevision });
    expect(() => management.saveMatch(input, saved.id, saved.revision)).toThrow(/placar ao vivo mudou/);
    expect(management.match(saved.id)).toMatchObject({ date: saved.date, revision: saved.revision, liveCounts: latest.counts });
    const updated = management.saveMatch({ ...input, resetCounts: latest.counts, expectedLiveRevision: latest.liveRevision }, saved.id, saved.revision);
    expect(updated).toMatchObject({ date: input.date, status, liveCounts: [] });
    expect(updated).not.toHaveProperty('resetCounts');
  });

  it('bloqueia remover ou trocar o time do autor de um lançamento mesmo ao salvar a preparação', () => {
    const saved = management.saveMatch({ ...match(), status: 'confirmed' });
    const change = { actionId: crypto.randomUUID(), liveRevision: 0, revision: saved.revision, side: 'A', player: 1, field: 'ownGoals', delta: 1 } as const;
    management.changeLiveCount(saved.id, change);
    const before = management.match(saved.id);
    const removed = { ...composition, A: team([2, 3, 4, 9]) };
    const moved = { ...removed, B: team([5, 6, 7, 8, 1], 'hired', 5) };
    for (const planned of [removed, moved]) {
      expect(() => management.saveMatch(match(saved.date, planned), saved.id, saved.revision)).toThrow(/jogador #1/);
      expect(management.match(saved.id)).toEqual(before);
    }
    management.changeLiveCount(saved.id, { ...change, actionId: crypto.randomUUID(), liveRevision: before.liveRevision, delta: -1 });
    expect(management.saveMatch(match(saved.date, removed), saved.id, saved.revision).status).toBe('draft');
  });

  it('protege assistências novas mesmo quando o placar exibido na remarcação não mudou', () => {
    const saved = management.saveMatch({ ...match(), status: 'confirmed' });
    const goal = { actionId: crypto.randomUUID(), liveRevision: 0, revision: saved.revision, side: 'A', player: 1, field: 'goals', delta: 1 } as const;
    const first = management.changeLiveCount(saved.id, goal);
    const latest = management.changeLiveCount(saved.id, { ...goal, actionId: crypto.randomUUID(), liveRevision: first.liveRevision, field: 'assists', player: 2 });
    const input = { ...match('2027-03-02'), resetResult: true, resetCounts: first.counts };
    expect(() => management.saveMatch(input, saved.id, saved.revision)).toThrow(/placar ao vivo mudou/);
    expect(management.match(saved.id).liveCounts).toEqual(latest.counts);
  });

  it('exige salvar a remarcação antes de finalizar um resultado em preparação', () => {
    const draft = management.saveMatch({ ...match(), result: result() });
    const final = { ...match('2027-02-02'), status: 'finalized' as const, result: draft.result };
    for (const resetResult of [false, true]) {
      expect(() => management.saveMatch({ ...final, resetResult }, draft.id, draft.revision)).toThrow(/nova data/);
    }
    expect(() => management.saveMatch({ ...final, status: 'cancelled' }, draft.id, draft.revision)).toThrow(/data salva/);
    expect(management.match(draft.id)).toEqual(draft);
    const updated = management.saveMatch({ ...final, status: 'draft', resetResult: true }, draft.id, draft.revision);
    expect(updated.result).toBeNull();
    expect(management.saveMatch(final, updated.id, updated.revision).status).toBe('finalized');
  });

  it('valida os vínculos da prévia e preserva publicação original e última confirmação', () => {
    const original = match();
    const saved = management.saveMatch({ ...original, status: 'confirmed' });
    const changed = structuredClone(original);
    changed.date = '2028-01-11';
    changed.planned.A.players = [2, 3, 4, 9];
    changed.planned.B.players.push(1);
    const updated = management.saveMatch({ ...changed, status: 'confirmed' }, saved.id);
    expect(updated.published).toEqual(saved.published);
    expect(updated.lastPublished?.date).toBe('2028-01-11');
    expect(updated.lastPublished?.composition).toEqual(changed.planned);
    expect(() => management.preview('2027-01-05', { ...composition, A: team([999]) })).toThrow(/fora da lista/);
    expect(() => management.preview('2027-01-05', { ...composition, A: team([1, 1]) })).toThrow(/repetido/);
  });

  it('valida gols, assistências, goleiros integrais e minutos por atleta', () => {
    const initial = match();
    const final = result();
    final.goals[0]!.assist = 1;
    expect(() => management.saveMatch({ ...initial, status: 'finalized', result: final })).toThrow(/Assistência/);
    final.goals[0]!.assist = 2;
    final.keepers = [{ player: 1, side: 'A', full: true, minutes: 60 }];
    expect(() => management.saveMatch({ ...initial, status: 'finalized', result: final })).toThrow(/integral/);
    const crossover = { ...composition, B: team([1, 5, 6, 7, 8], 'rotation') };
    const mixed = result(crossover);
    mixed.keepers = [{ player: 1, side: 'A', full: false, minutes: 40 }, { player: 1, side: 'B', full: false, minutes: 40 }];
    expect(() => management.saveMatch({ ...initial, status: 'finalized', result: mixed })).toThrow(/jogador/);
    expect(management.matches()).toHaveLength(0);
  });

  it('salva rascunhos de resultado incompletos e finaliza empate sem gols nos dois formatos', () => {
    const initial = match();
    const draft = management.saveMatch({ ...initial, result: { ...result(), goals: [{ side: 'A', author: 0, own: false, assist: null, concededBy: null }] } });
    expect(draft.status).toBe('draft');
    expect(() => management.saveMatch({ ...initial, result: draft.result, status: 'finalized' }, draft.id)).toThrow(/Autor/);
    const eight: Composition = { format: 4, A: team([1, 2, 3, 4]), B: team([5, 6, 7, 8]) };
    const ten: Composition = { format: 5, A: team([1, 2, 3, 4, 5]), B: team([6, 7, 8, 9, 10]) };
    for (const [index, planned] of [eight, ten].entries()) {
      const actual = { ...result(planned), score: { A: 0, B: 0 }, goals: [] };
      const saved = management.saveMatch({ ...match('2027-03-0' + (index + 1), planned), status: 'finalized', result: actual });
      expect(saved.ratings).toHaveLength(planned.format * 2);
    }
  });

  it('usa a modalidade real do gol e o desempenho recente; dados incompletos não atribuem gols por suposição', () => {
    const state = new Map(management.players().map((p) => [p.id, p]));
    const mixed: Composition = { format: 4, A: team([1, 2, 3, 4, 9]), B: team([1, 5, 6, 7, 8], 'hired', 5) };
    const actual = result(mixed);
    actual.keepers = [{ side: 'A', player: 1, full: false, minutes: 30 }, { side: 'B', player: 5, full: true, minutes: 60 }];
    const participant = actual.participants.find((p) => p.player === 1)!;
    participant.reference = 'B';
    participant.role = 'keeper';
    const player = state.get(1)!;
    const teams = strength(mixed, state);
    const previous = evaluate(actual, participant, teams, player, []);
    expect(previous.keeperBefore).toBe(model.keeperReferences.rotation);
    expect(previous.keeperAfter).toBeGreaterThan(previous.keeperBefore!);
    const recent = evaluate(actual, participant, teams, player, [0, 0, 0, 0]);
    expect(recent.after).toBeLessThan(previous.after);
    actual.score = { A: 1, B: 1 };
    actual.goals.push({ side: 'B', author: 5, assist: null, own: false, concededBy: null });
    expect(evaluate(actual, participant, teams, player, []).keeperAfter).toBeNull();
  });
  it('preserva rating e histórico ao inativar e reativar e encerra a condição provisória no quinto jogo', () => {
    for (let i = 1; i <= 5; i++) management.saveMatch({ ...match('2027-01-0' + i), status: 'finalized', result: result() });
    const athlete = management.players().find((p) => p.id === 1)!;
    expect(athlete.provisional).toBe(false);
    expect(athlete.appearances).toBe(5);
    const inactive = management.updatePlayer({ ...player, active: false }, 1, athlete.revision);
    expect(inactive.rating).toBe(athlete.rating);
    expect(management.updatePlayer(player, 1, inactive.revision).appearances).toBe(5);
  });
});

describe('Autenticação administrativa', () => {
  it('bloqueia origens e sessões indevidas e permite operação após login controlado', async () => {
    const database = openDatabase(':memory:'); applyMigrations(database);
    await provisionAdmin(database, config, 'qa@example.test', 'valid-password-for-qa', 'Administrador');
    const app = buildApp(database, false, config);
    const headers = { host: '127.0.0.1:5174', origin };
    try {
      expect((await app.inject({ url: '/api/admin/players', headers })).statusCode).toBe(401);
      expect((await app.inject({ url: '/api/%61dmin/players', headers })).statusCode).toBe(401);
      expect((await app.inject({ method: 'POST', url: '/api/%61dmin/players', headers, payload: player })).statusCode).toBe(401);
      expect((await app.inject({ url: '/api/admin/players', headers: { ...headers, host: '127.0.0.1:5173' } })).statusCode).toBe(403);
      expect((await app.inject({ url: '/api/admin/players', headers: { ...headers, origin: 'https://evil.example' } })).statusCode).toBe(403);
      const signup = await app.inject({ method: 'POST', url: '/api/auth/sign-up/email', headers, payload: { email: 'new@example.test', password: 'valid-password-for-qa', name: 'Outro' } });
      expect(signup.statusCode).toBe(404);
      const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers, payload: { email: 'qa@example.test', password: 'valid-password-for-qa' } });
      expect(login.statusCode, login.body).toBe(200);
      const cookie = login.cookies.map((c) => c.name + '=' + c.value).join('; ');
      const session = { ...headers, cookie };
      const createPlayer = (payload: object) => app.inject({ method: 'POST', url: '/api/admin/players', headers: session, payload });
      expect((await createPlayer(player)).statusCode).toBe(400);
      const registration = { ...player, requestKey: '597b8227-96a3-47c4-a85c-13897006ed41' };
      const created = await createPlayer(registration);
      expect(created.statusCode).toBe(201);
      expect(created.json()).not.toHaveProperty('creationHash');
      expect(created.json()).not.toHaveProperty('requestKey');
      expect((await createPlayer(registration)).json().id).toBe(1);
      expect((await createPlayer({ ...registration, nickname: 'Outro' })).statusCode).toBe(409);
      expect((await app.inject({ url: '/api/admin/players', headers: session })).json()).toHaveLength(1);
      const edit = (payload: object) => app.inject({ method: 'PUT', url: '/api/admin/players/1', headers: session, payload });
      expect((await edit(player)).statusCode).toBe(400);
      expect((await edit({ ...player, revision: 0, active: false })).json()).toMatchObject({ active: false, revision: 1 });
      expect((await edit({ ...player, revision: 0, nickname: 'Outro' })).statusCode).toBe(409);
      expect((await createPlayer(registration)).json()).toMatchObject({ id: 1, revision: 1, active: false });
      expect((await createPlayer({ ...player, requestKey: '9c75089b-93c3-4212-90b4-2100db52241a' })).json().id).toBe(2);
      expect((await app.inject({ url: '/api/admin/players', headers: session })).json()[0])
        .toMatchObject({ active: false, nickname: '', revision: 1 });
      const draft = { date: '2027-02-02', status: 'draft', selected: [], planned: { format: 4, A: team([]), B: team([]) }, result: null, cancellation: '' };
      expect((await app.inject({ method: 'POST', url: '/api/admin/matches', headers: session, payload: draft })).statusCode).toBe(400);
      const payload = { ...draft, requestKey: '597b8227-96a3-47c4-a85c-13897006ed41' };
      const first = await app.inject({ method: 'POST', url: '/api/admin/matches', headers: session, payload });
      const repeated = await app.inject({ method: 'POST', url: '/api/admin/matches', headers: session, payload });
      expect(first.statusCode).toBe(201);
      expect(repeated.json().id).toBe(first.json().id);
      const changed = await app.inject({ method: 'POST', url: '/api/admin/matches', headers: session, payload: { ...payload, date: '2027-02-03' } });
      expect(changed.statusCode).toBe(409);
      expect(changed.json().matchId).toBe(first.json().id);
      expect(first.json()).not.toHaveProperty('creationHash');
      expect((await app.inject({ url: '/api/admin/matches', headers: session })).json()).toHaveLength(1);
      expect((await app.inject({ url: '/api/admin/players', headers: { ...session, cookie: 'invalid' } })).statusCode).toBe(401);
      expect((await app.inject({ method: 'POST', url: '/api/auth/sign-out', headers: session, payload: {} })).statusCode).toBe(200);
      expect((await app.inject({ url: '/api/admin/players', headers: session })).statusCode).toBe(401);
    } finally { await app.close(); }
  });
});
