import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Composition, MatchInput, PlayerInput, Result } from '@idg/shared';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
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

  it('admite preparação insuficiente e valida vagas, duplicatas e goleiros na confirmação', () => {
    const incomplete = match();
    incomplete.planned.A.players = [1, 2];
    const draft = management.saveMatch(incomplete);
    expect(draft.status).toBe('draft');
    expect(() => management.saveMatch({ ...incomplete, status: 'confirmed' }, draft.id)).toThrow(/vagas/);
    expect(() => management.saveMatch({ ...match(), selected: [1, 1], status: 'confirmed' })).toThrow();
    expect(management.matches()).toHaveLength(1);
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
    const rescheduled = management.saveMatch({ ...earlier, date: '2028-02-01', status: 'draft' }, first.id);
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
    management.restoreFutureResultsToDraft();
    expect(management.match(legacy.id)).toMatchObject({ status: 'draft', result: legacy.result, ratings: [], effectiveStrength: null, published: scheduled.published });
    expect(management.players().find((p) => p.id === 1)?.appearances).toBe(0);
  });

  it('exige confirmação para limpar os dados provisórios de uma remarcação', () => {
    const confirmed = management.saveMatch({ ...match(), status: 'confirmed' });
    management.changeLiveCount(confirmed.id, { revision: confirmed.revision, side: 'A', player: 1, field: 'goals', delta: 1 });
    const live = management.match(confirmed.id);
    const finalized = { ...result(), goals: [], counts: live.liveCounts, liveSource: { date: live.date, counts: live.liveCounts! } };
    const saved = management.saveMatch({ ...match(), result: finalized }, confirmed.id);
    const update = { ...match('2027-02-02'), result: saved.result };
    expect(() => management.saveMatch(update, confirmed.id)).toThrow(/remarcar/);
    expect(management.match(confirmed.id)).toEqual(saved);
    const rescheduled = management.saveMatch({ ...update, resetResult: true }, confirmed.id);
    expect(rescheduled).toMatchObject({ date: update.date, liveCounts: [], result: null, published: confirmed.published });
    expect(management.saveMatch({ ...update, status: 'confirmed', result: null }, confirmed.id).liveCounts).toEqual([]);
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
    expect(management.savePlayer({ ...player, active: false }, 1).rating).toBe(athlete.rating);
    expect(management.savePlayer(player, 1).appearances).toBe(5);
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
      expect((await app.inject({ method: 'POST', url: '/api/admin/players', headers: session, payload: player })).statusCode).toBe(201);
      expect((await app.inject({ url: '/api/admin/players', headers: session })).json()).toHaveLength(1);
      const draft = { date: '2027-02-02', status: 'draft', selected: [], planned: { format: 4, A: team([]), B: team([]) }, result: null, cancellation: '' };
      expect((await app.inject({ method: 'POST', url: '/api/admin/matches', headers: session, payload: draft })).statusCode).toBe(400);
      const payload = { ...draft, requestKey: '597b8227-96a3-47c4-a85c-13897006ed41' };
      const first = await app.inject({ method: 'POST', url: '/api/admin/matches', headers: session, payload });
      const repeated = await app.inject({ method: 'POST', url: '/api/admin/matches', headers: session, payload });
      expect(first.statusCode).toBe(201);
      expect(repeated.json().id).toBe(first.json().id);
      expect((await app.inject({ url: '/api/admin/matches', headers: session })).json()).toHaveLength(1);
      expect((await app.inject({ url: '/api/admin/players', headers: { ...session, cookie: 'invalid' } })).statusCode).toBe(401);
      expect((await app.inject({ method: 'POST', url: '/api/auth/sign-out', headers: session, payload: {} })).statusCode).toBe(200);
      expect((await app.inject({ url: '/api/admin/players', headers: session })).statusCode).toBe(401);
    } finally { await app.close(); }
  });
});
