import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Composition, MatchInput, PublicSeason, Result } from '@idg/shared';
import { buildApp } from '../src/app.js';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { Management } from '../src/domain/service.js';
import { provisionAdmin } from '../src/auth.js';

const origin = 'https://gestao.inimigosdogol.com.br';
const publicOrigin = 'https://inimigosdogol.com.br';
const config = { origin, publicOrigins: [publicOrigin], trustedOrigins: [], secret: 'test-only-production-configuration-secret' };
const plan: Composition = { format: 4,
  A: { players: [1, 2, 3, 4, 9], mode: 'rotation', keeper: null },
  B: { players: [5, 6, 7, 8], mode: 'fixed', keeper: 5 } };
const input: MatchInput = { date: '2027-01-05', status: 'draft', selected: [1, 2, 3, 4, 5, 6, 7, 8, 9], planned: plan, cancellation: '', result: null };
const result: Result = {
  composition: { ...plan, A: { ...plan.A, players: [1, 2, 3, 4] }, B: { ...plan.B, players: [2, 5, 6, 7, 8] } },
  participants: Array.from({ length: 8 }, (_, index) => {
    const player = index + 1;
    return { player, reference: player <= 4 ? 'A' : 'B', sides: player === 2 ? ['A', 'B'] : [player <= 4 ? 'A' : 'B'], role: player === 5 ? 'keeper' : 'line' };
  }),
  score: { A: 2, B: 1 }, goals: [
    { side: 'A', author: 1, assist: 2, own: false, concededBy: null },
    { side: 'A', author: 2, assist: null, own: false, concededBy: null },
    { side: 'B', author: 2, assist: null, own: true, concededBy: null },
  ], keepers: [],
};
let app: ReturnType<typeof buildApp>;
let management: Management;
let database: ReturnType<typeof openDatabase>;
beforeEach(() => {
  database = openDatabase(':memory:');
  applyMigrations(database);
  app = buildApp(database, false, config);
  management = new Management(database.db);
  for (let i = 1; i <= 9; i++) management.savePlayer({ name: 'Atleta ' + i, nickname: '', photo: '', positions: [], active: true, hired: false });
});
afterEach(() => app.close());
async function read(season = '2027') {
  const response = await app.inject({ url: '/api/public/season?season=' + season, headers: { host: new URL(publicOrigin).host } });
  expect(response.statusCode).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  return response.json<PublicSeason>();
}
it('divulga somente a publicação confirmada, remarcação e cancelamento sem vazar os rascunhos', async () => {
  const draft = management.saveMatch(input);
  expect((await read()).matches).toEqual([]);
  const published = management.saveMatch({ ...input, status: 'confirmed' }, draft.id);
  expect((await read()).matches[0]?.lineup?.strength).toEqual(published.lastPublished?.strength);
  management.saveMatch({ ...input, date: '2028-01-05', planned: { ...plan, A: { ...plan.A, players: [1] } } }, draft.id);
  expect((await read()).matches).toEqual([]);
  const remarcada = (await read('2028')).matches[0]!;
  expect(remarcada.status).toBe('rescheduled');
  expect(remarcada.originalDate).toBe(input.date);
  expect(remarcada.lineup?.composition).toEqual(plan);
  management.saveMatch({ ...input, date: '2028-01-05', status: 'cancelled', cancellation: 'Observação da gestão' }, draft.id);
  const cancelled = (await read('2028')).matches[0]!;
  expect(cancelled.status).toBe('cancelled');
  expect(cancelled).not.toHaveProperty('selected');
  expect(cancelled).not.toHaveProperty('requestKey');
  expect(cancelled).not.toHaveProperty('result');
  expect((await read('all')).validMatches).toBe(0);
});
it('contabiliza somente participações efetivas, gols válidos e rating do período após correções', async () => {
  const first = management.saveMatch({ ...input, status: 'finalized', result });
  management.saveMatch({ ...input, date: '2028-01-04', status: 'finalized', result });
  const data = await read();
  const p = data.players.find((p) => p.id === 2)!;
  expect(p.statistics).toMatchObject({ games: 1, wins: 1, losses: 0, draws: 0, goals: 1, assists: 1, provisional: true });
  expect(p.statistics.rating).toBe(first.ratings.find((r) => r.player === 2)?.after);
  expect(p.rating).not.toBe(p.statistics.rating);
  expect(p).not.toHaveProperty('keeperRating');
  expect(data.players.find((p) => p.id === 9)?.statistics.games).toBe(0);
  expect((await read('all')).players.find((p) => p.id === 2)?.statistics.games).toBe(2);
  expect(data.matches[0]?.played?.score).toEqual(result.score);
  expect(() => management.saveMatch({ ...input, status: 'finalized', result: { ...result, score: { A: 4, B: 1 } } }, first.id)).toThrow();
  expect((await read()).players.find((p) => p.id === 2)?.statistics).toEqual(p.statistics);
  management.saveMatch({ ...input, status: 'cancelled' }, first.id);
  expect((await read()).players.find((p) => p.id === 2)?.statistics.games).toBe(0);
  expect((await read()).matches[0]).toMatchObject({ id: first.id, status: 'cancelled', played: null, recalculatedAt: null });
  expect((await read('2028')).players.find((p) => p.id === 2)?.history[0]?.before).toBe(50);
});
it('separa domínios, origens e operações mesmo com sessão válida e mantém troféus indisponíveis', async () => {
  const adminHost = new URL(origin).host;
  const publicHost = new URL(publicOrigin).host;
  await provisionAdmin(database, config, 'qa@example.test', 'test-only-password-2027');
  const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers: { host: adminHost, origin }, payload: { email: 'qa@example.test', password: 'test-only-password-2027' } });
  expect(login.statusCode).toBe(200);
  const cookies = login.cookies;
  expect(cookies.some((cookie) => cookie.secure && !cookie.domain)).toBe(true);
  const cookie = cookies.map((entry) => entry.name + '=' + entry.value).join('; ');
  expect((await app.inject({ url: '/api/admin/players', headers: { host: adminHost, cookie } })).statusCode).toBe(200);
  expect((await app.inject({ url: '/api/admin/players', headers: { host: publicHost, cookie, 'x-forwarded-host': adminHost } })).statusCode).toBe(403);
  expect((await app.inject({ method: 'POST', url: '/api/admin/players', headers: { host: adminHost, origin: publicOrigin, cookie }, payload: {} })).statusCode).toBe(403);
  expect((await app.inject({ url: '/api/public/season', headers: { host: adminHost } })).statusCode).toBe(403);
  expect((await app.inject({ url: '/api/public/season', headers: { host: publicHost, origin: 'https://example.test' } })).statusCode).toBe(403);
  expect((await app.inject({ method: 'POST', url: '/api/public/season', headers: { host: publicHost } })).statusCode).toBe(404);
  expect((await app.inject({ url: '/api/public/trophies', headers: { host: publicHost } })).statusCode).toBe(404);
  expect((await app.inject({ url: '/api/public/season?season=invalid', headers: { host: publicHost } })).statusCode).toBe(400);
});
