import { historicalMatch } from './historical-match.js';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Composition, MatchInput, PublicSeason, Result } from '@idg/shared';
import { buildApp } from '../src/app.js';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { Management } from '../src/domain/service.js';
import { provisionAdmin } from '../src/auth.js';
import { statistics } from '../src/domain/statistics.js';
import { seasonData } from '../src/public-routes.js';
import { matchSchema } from '../src/domain/validation.js';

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
  const today = () => '2030-01-01';
  app = buildApp(database, false, config, undefined, today);
  management = new Management(database.db, undefined, today);
  for (let i = 1; i <= 9; i++) management.savePlayer({ name: 'Atleta ' + i, nickname: '', photo: '', positions: [], active: true, hired: false });
});
afterEach(() => app.close());
async function read(season = '2027') {
  const response = await app.inject({ url: '/api/public/season?season=' + season, headers: { host: new URL(publicOrigin).host } });
  expect(response.statusCode).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  return response.json<PublicSeason>();
}
it('vira o ano no relógio da gestão, reinicia os totais e mantém o rating de encerramento', () => {
  let today = '2027-12-31';
  const service = new Management(database.db, undefined, () => today);
  service.saveMatch({ ...input, date: today, status: 'finalized', result });
  const last = seasonData(service);
  expect(last.season).toBe(2027);
  const closing = last.players.find(p => p.id === 1)!.statistics.rating;
  expect(closing).not.toBe(50);
  today = '2028-01-01';
  const next = seasonData(service);
  expect(next).toMatchObject({ season: 2028, currentSeason: 2028, matches: [] });
  expect(next.players.find(p => p.id === 1)!.statistics).toMatchObject({ games: 0, goals: 0, rating: closing });
  expect(seasonData(service, '2027').players.find(p => p.id === 1)!.statistics.games).toBe(1);
  const first = service.saveMatch({ ...input, date: today, status: 'finalized', result });
  expect(first.ratings.find(p => p.player === 1)!.before).toBe(closing);
});

it('conserva a estimativa anual sem estreia, inclusive após alteração cadastral e estreia no ano seguinte', () => {
  let today = '2027-12-31';
  const service = new Management(database.db, undefined, () => today);
  for (let i = 0; i < 10; i++) service.saveMatch({ ...input, status: 'finalized', result });
  const rating = () => seasonData(service, '2027').players.find(p => p.id === 9)!.statistics.rating;
  const closing = rating();
  expect(closing).not.toBe(50);
  expect(closing).not.toBeNull();
  today = '2028-01-01';
  expect(rating()).toBe(closing);
  service.updatePlayer({ name: 'Atleta 9', nickname: '', active: true, hired: false, positions: ['goleiro'] }, 9, 0);
  expect(service.players().find(p => p.id === 9)!.rating).not.toBe(closing);
  const added = service.savePlayer({ name: 'Novo', nickname: '', photo: '', active: true, hired: false, positions: [] });
  expect(seasonData(service, '2027').players.find(p => p.id === added.id)!.statistics.rating).toBeNull();
  service.saveMatch({ ...input, date: today, status: 'finalized', result: {
    ...result, composition: { ...result.composition, A: plan.A },
    participants: [...result.participants, { player: 9, reference: 'A', sides: ['A'], role: 'line' }],
  } });
  expect(rating()).toBe(closing);
});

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
it('resume a próxima partida publicada e o último resultado sem enviar o histórico nem os rascunhos', async () => {
  const home = () => app.inject({ url: '/api/public/home', headers: { host: new URL(publicOrigin).host } });
  expect((await app.inject({ url: '/api/public/home', headers: { host: new URL(origin).host } })).statusCode).toBe(403);
  management.saveMatch({ ...input, date: '2030-01-01', result });
  expect((await home()).json()).toMatchObject({ next: null, latest: null });
  const last = management.saveMatch({ ...input, result, status: 'finalized' });
  const next = management.saveMatch({ ...input, date: '2030-01-05', status: 'confirmed' });
  expect((await home()).json()).toEqual({ validMatches: 1, requiredMatches: 10, drawAvailable: false,
    next: { date: next.date, status: 'confirmed' }, latest: { date: last.date, id: last.id, played: { score: result.score } } });
  management.saveMatch({ ...input, date: '2031-02-03' }, next.id);
  expect((await home()).json().next).toEqual({ date: '2031-02-03', status: 'rescheduled' });
});

it('usa uma URL para a foto sem transportar o base64 na temporada ou no placar', async () => {
  management.updatePlayer({ name: 'Atleta 1', nickname: '', active: true, hired: false, positions: [], photo: 'data:image/png;base64,AQID' }, 1, 0);
  management.saveMatch({ ...input, status: 'confirmed' });
  const data = await read();
  const url = data.players.find((p) => p.id === 1)!.photo;
  expect(url).toBe('/api/public/players/1/photo');
  expect(JSON.stringify(data)).not.toContain('base64');
  expect(management.liveMatches()[0]!.players[0]).not.toHaveProperty('photo');
  const response = await app.inject({ url, headers: { host: new URL(publicOrigin).host } });
  expect(response.headers['content-type']).toBe('image/png');
  expect(response.rawPayload).toEqual(Buffer.from([1, 2, 3]));
  expect((await app.inject({ url, headers: { host: new URL(origin).host } })).statusCode).toBe(403);
});

it('lista fotos administrativas por URL e distingue manter, substituir e remover a foto', async () => {
  const host = new URL(origin).host;
  const account = { email: 'photo@example.test', password: 'test-only-password-2027' };
  await provisionAdmin(database, config, account.email, account.password, 'Administrador');
  const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers: { host, origin }, payload: account });
  const headers = { host, origin, cookie: login.cookies.map(c => c.name + '=' + c.value).join('; ') };
  const initial = Buffer.alloc(350000, 1);
  const fields = { name: 'Novo nome', active: true, positions: [], hired: false, nickname: '' };
  management.updatePlayer({ ...fields, photo: 'data:image/png;base64,' + initial.toString('base64') }, 1, 0);
  const roster = await app.inject({ url: '/api/admin/players', headers });
  expect(roster.body).not.toContain('base64');
  expect(roster.rawPayload.length).toBeLessThan(5000);
  const url = roster.json().find((p: { id: number }) => p.id === 1).photo;
  expect(url).toBe('/api/admin/players/1/photo?v=1');
  expect((await app.inject({ url, headers: { host } })).statusCode).toBe(401);
  expect((await app.inject({ url, headers: { ...headers, host: new URL(publicOrigin).host } })).statusCode).toBe(403);
  const edit = (revision: number, photo?: string) => app.inject({ method: 'PUT', url: '/api/admin/players/1',
    headers, payload: { ...fields, name: 'Editado', revision, photo } });
  expect((await edit(1, url)).statusCode).toBe(400);
  const kept = (await edit(1)).json();
  expect(kept.photo).toBe('/api/admin/players/1/photo?v=2');
  expect((await app.inject({ url: kept.photo, headers })).rawPayload).toEqual(initial);
  const changed = (await edit(2, 'data:image/webp;base64,AQID')).json();
  const replacement = await app.inject({ url: changed.photo, headers });
  expect(replacement.headers['content-type']).toBe('image/webp');
  expect(replacement.rawPayload).toEqual(Buffer.from([1, 2, 3]));
  expect((await edit(3, '')).json().photo).toBe('');
  expect((await app.inject({ url, headers })).statusCode).toBe(404);
});

it('conserva as preferências de cada publicação sem expor o cadastro interno', async () => {
  const player = { name: 'Atleta 1', nickname: '', hired: false, active: true };
  management.updatePlayer({ ...player, positions: ['fixo', 'ala'] }, 1, 0);
  const confirmed = { ...input, status: 'confirmed' as const };
  const saved = management.saveMatch(confirmed);
  management.updatePlayer({ ...player, positions: ['pivô'] }, 1, 1);
  management.saveMatch({ ...confirmed, date: '2027-01-12' }, saved.id, saved.revision);
  management.updatePlayer({ ...player, positions: ['goleiro'] }, 1, 2);
  const match = (await read()).matches[0]!;
  expect(match.originalLineup).toMatchObject({ preferences: { 1: ['fixo', 'ala'], 2: [] } });
  expect(match.lineup).toMatchObject({ preferences: { 1: ['pivô'], 2: [] } });
  expect(match.originalLineup).not.toHaveProperty('ratings');
  expect(match.lineup).not.toHaveProperty('ratings');
});

it.each([true, false])('reconfirma com força atual e preserva a original, passando pela preparação = %s', async (draft) => {
  const confirmed = management.saveMatch({ ...input, status: 'confirmed' });
  management.saveMatch({ ...input, status: 'finalized', date: '2027-01-01', result });
  if (draft) management.saveMatch(input, confirmed.id);
  const preview = management.preview(input.date, input.planned, confirmed.id);
  management.saveMatch({ ...input, status: 'confirmed' }, confirmed.id);
  const match = (await read()).matches.find((entry) => entry.id === confirmed.id)!;
  expect(match.originalLineup?.strength).toEqual(confirmed.published?.strength);
  expect(match.lineup?.strength).toEqual(preview.strength);
  expect(match.lineup?.strength).not.toEqual(match.originalLineup?.strength);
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
it('publica os nomes personalizados dos times somente após finalizar a partida', async () => {
  const teamNames = { A: 'Panelinha FC', B: 'Azar FC' };
  const draft = matchSchema.parse({ ...input, status: 'confirmed', result: { ...result, teamNames: { A: ' Panelinha FC ', B: 'Azar FC' } } });
  const confirmed = management.saveMatch(draft);
  expect(confirmed.result?.teamNames).toEqual(teamNames);
  expect((await read()).matches[0]?.played).toBeNull();
  const finalized = management.saveMatch({ ...draft, status: 'finalized' }, confirmed.id);
  expect(finalized.result?.teamNames).toEqual(teamNames);
  expect((await read()).matches[0]?.played?.teamNames).toEqual(teamNames);
  const renamed = { ...teamNames, B: 'Quase FC' };
  const corrected = management.saveMatch({ ...draft, status: 'finalized', result: { ...result, teamNames: renamed } }, confirmed.id);
  expect(corrected.ratings).toEqual(finalized.ratings);
  expect((await read()).matches[0]?.played?.teamNames).toEqual(renamed);
  expect(matchSchema.safeParse({ ...draft, result: { ...result, teamNames: { ...teamNames, A: 'a'.repeat(61) } } }).success).toBe(false);
});
it('separa domínios, origens e operações mesmo com sessão válida e mantém troféus indisponíveis', async () => {
  const adminHost = new URL(origin).host;
  const publicHost = new URL(publicOrigin).host;
  await provisionAdmin(database, config, 'qa@example.test', 'test-only-password-2027', 'Administrador');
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
  const unpublished = await read();
  expect(unpublished).not.toHaveProperty('trophies');
  expect(unpublished.players[0]?.statistics).not.toHaveProperty('losingGoals');
  expect(unpublished.players[0]?.statistics).not.toHaveProperty('bestDrought');
  expect((await app.inject({ url: '/api/admin/statistics', headers: { host: adminHost } })).statusCode).toBe(401);
  const hidden = await app.inject({ url: '/api/admin/statistics?season=2027', headers: { host: adminHost, cookie } });
  expect(hidden.json<PublicSeason>().trophies).toHaveLength(18);
  const settingsUrl = '/api/admin/visibility';
  expect((await app.inject({ method: 'PUT', url: settingsUrl, headers: { host: publicHost, cookie }, payload: { trophiesPublic: true } })).statusCode).toBe(403);
  expect((await app.inject({ method: 'PUT', url: settingsUrl, headers: { host: adminHost, origin, cookie }, payload: { trophiesPublic: true } })).statusCode).toBe(200);
  expect((await read()).trophies).toHaveLength(18);
  expect((await app.inject({ url: '/api/public/trophies?season=2027', headers: { host: publicHost } })).json().trophies).toHaveLength(18);
  expect((await app.inject({ method: 'PUT', url: settingsUrl, headers: { host: adminHost, origin, cookie }, payload: { trophiesPublic: false } })).statusCode).toBe(200);
  expect(await read()).not.toHaveProperty('trophies');
  expect((await app.inject({ url: '/api/public/trophies?season=2027', headers: { host: publicHost } })).statusCode).toBe(404);
  expect((await app.inject({ url: '/api/public/season?season=invalid', headers: { host: publicHost } })).statusCode).toBe(400);
});

it('calcula os 18 troféus, amostras, empates, rodízio e recálculo entre temporadas', async () => {
  management.setTrophiesPublic(true);
  const matches = Array.from({ length: 15 }, (_, index) => management.saveMatch({ ...input,
    date: `2027-01-${String(index + 1).padStart(2, '0')}`, status: 'finalized', result }));
  const data = await read();
  const trophy = (id: string) => data.trophies!.find((entry) => entry.id === id)!;
  expect(data.trophies).toHaveLength(18);
  expect(data.players.find((p) => p.id === 2)?.statistics).toMatchObject({ games: 15, goals: 15, assists: 15, scored: 30, conceded: 15,
    margin: 15, goalAverage: 1, assistAverage: 1, contributions: 30, pointsRate: 100, bestWinStreak: 15 });
  expect(data.players.find((p) => p.id === 5)?.goalkeeper).toMatchObject({ games: 15, fullGames: 15, conceded: 30, fullAverage: 2, average60: 2, cleanSheets: 0, pointsRate: 0 });
  expect(trophy('goleador').entries.filter((entry) => entry.place === 1).map((entry) => entry.players)).toEqual([[1], [2]]);
  const leaders = (id: string) => trophy(id).entries.filter((entry) => entry.place === 1).map((entry) => entry.players);
  expect(leaders('garcom')).toEqual([[2]]);
  expect(leaders('vencedor')).toEqual([[1], [2], [3], [4]]);
  expect(leaders('matador')).toEqual([[1], [2]]);
  expect(leaders('presenca')).toHaveLength(8);
  expect(leaders('inimigo')).toEqual([[3], [4], [6], [7], [8]]);
  expect(leaders('importante')).toEqual([[5], [6], [7], [8]]);
  expect(leaders('pe-frio')).toEqual([[5], [6], [7], [8]]);
  expect(leaders('garcom-ferias')).toEqual([[1], [3], [4], [6], [7], [8]]);
  expect(leaders('mao-alface')).toEqual([[5]]);
  expect(leaders('dupla-zica')).toHaveLength(6);
  expect(leaders('jejum')).toEqual([[3], [4], [6], [7], [8]]);
  expect(leaders('prejuizo')).toHaveLength(8);
  expect(leaders('empate')).toHaveLength(8);
  expect(trophy('muralha').entries).toEqual([{ players: [5], value: 2, place: 1, sample: 15 }]);
  expect(trophy('inimigo').entries.some((entry) => entry.players.includes(5))).toBe(false);
  expect(trophy('melhor-dupla').entries.filter((entry) => entry.place === 1)).toHaveLength(6);
  expect(data.pairs.find((pair) => pair.players.join(':') === '2:5')).toMatchObject({ together: { games: 0 }, against: { games: 15, firstWins: 15 } });
  expect(trophy('revelacao').entries.find((entry) => entry.players[0] === 2)?.value).toBeCloseTo(matches[14]!.ratings.find((r) => r.player === 2)!.after - matches[4]!.ratings.find((r) => r.player === 2)!.after);
  const next = management.saveMatch({ ...input, date: '2028-01-01', status: 'finalized', result });
  expect((await read('2028')).players.find((p) => p.id === 2)?.statistics.games).toBe(1);
  expect((await read('2028')).trophies?.find((t) => t.id === 'craque')?.entries).toEqual([]);
  management.saveMatch({ ...input, date: matches[0]!.date, status: 'cancelled' }, matches[0]!.id);
  expect((await read()).trophies?.find((t) => t.id === 'craque')?.entries).toEqual([]);
  expect((await read('2028')).players.find((p) => p.id === 2)?.history[0]?.before).not.toBe(next.ratings.find((r) => r.player === 2)?.before);
});

it('exclui minutos parciais do contador das médias e do rating mesmo em 0 × 0', async () => {
  for (const goals of [0, 1]) {
    const counted: Result = { ...result, keepers: [{ player: 1, side: 'A', full: false, minutes: 30 }],
      goals: [], counts: [{ player: 6, side: 'B', goals, assists: 0, ownGoals: 0 }], score: { A: 0, B: goals } };
    const saved = historicalMatch(database, management, { ...input, date: '2027-01-0' + (goals + 1), status: 'finalized', result: counted });
    expect(saved.ratings.find((r) => r.player === 1)?.keeperMinutes).toBeUndefined();
    expect(saved.ratings.find((r) => r.player === 5)?.keeperMinutes).toBe(60);
  }
  const data = await read();
  const partial = data.players.find((p) => p.id === 1)!.goalkeeper;
  expect(partial).toMatchObject({ partialGames: 2, measuredMinutes: 0, average60: null });
  expect(partial.history.map((entry) => entry.conceded)).toEqual([null, null]);
  expect(partial.history.map((entry) => [entry.minutes, entry.average60])).toEqual([[30, null], [30, null]]);
  expect(data.players.find((p) => p.id === 5)?.goalkeeper).toMatchObject({ measuredMinutes: 120, average60: 0 });
});

it('distingue zero de gols desconhecidos quando a atribuição é completa e a duração é desconhecida', async () => {
  const partial: Result = { ...result, keepers: [1, 3].map((player) => ({ player, side: 'A', full: false, minutes: null })),
    goals: result.goals.map((goal) => goal.side === 'B' ? { ...goal, concededBy: 3 } : goal) };
  const saved = historicalMatch(database, management, { ...input, status: 'finalized', result: partial });
  const data = await read();
  for (const [id, conceded] of [[1, 0], [3, 1]] as const) {
    const keeper = data.players.find((p) => p.id === id)!.goalkeeper;
    expect(keeper.history[0]).toMatchObject({ conceded, minutes: null, average60: null });
    expect(keeper).toMatchObject({ measuredMinutes: 0, average60: null });
    expect(saved.ratings.find((r) => r.player === id)?.keeperMinutes).toBeUndefined();
  }
});

it('registra gols atribuíveis e amostras parciais com duração e atribuição completas', async () => {
  const partial: Result = { ...result, keepers: [{ player: 1, side: 'A', full: false, minutes: 30 }],
    goals: result.goals.map((goal) => goal.side === 'B' ? { ...goal, concededBy: 1 } : goal) };
  const saved = historicalMatch(database, management, { ...input, status: 'finalized', result: partial });
  const counts = [
    { side: 'A' as const, player: 1, goals: 1, assists: 0, ownGoals: 0 },
    { side: 'A' as const, player: 2, goals: 1, assists: 1, ownGoals: 1 },
  ];
  expect(() => management.saveMatch({ ...input, status: 'finalized', result: { ...partial, goals: [], counts } }, saved.id)).toThrow(/histórico detalhado/);
  expect(management.match(saved.id).result).toEqual(saved.result);
  const corrected = management.saveMatch({ ...input, status: 'finalized', result: { ...partial, teamNames: { A: 'Coletes', B: 'Visitantes' } } }, saved.id);
  expect(corrected.result?.goals).toEqual(partial.goals);
  historicalMatch(database, management, { ...input, date: '2027-01-06', status: 'finalized', result: { ...partial, goals: result.goals } });
  const player = (await read()).players.find((p) => p.id === 1)!;
  expect(statistics(management.players(), management.matches(), 2027, management.currentSeason()).trophyMetrics.get(1)?.lineGames).toBe(2);
  expect(player.goalkeeper).toMatchObject({ games: 2, partialGames: 2, fullGames: 0, conceded: 1, fullAverage: null, measuredMinutes: 30, average60: 2, cleanSheets: 0 });
  expect(player.goalkeeper.history.map((entry) => entry.average60)).toEqual([2, null]);
});

it('atribui gol do prejuízo à equipe do evento e mantém sequências após cancelamento', async () => {
  management.setTrophiesPublic(true);
  const switched = { ...result, goals: result.goals.map((goal, index) => index === 2 ? { ...goal, own: false } : goal) };
  management.saveMatch({ ...input, status: 'finalized', result: switched });
  management.saveMatch({ ...input, date: '2027-01-06', status: 'cancelled' });
  management.saveMatch({ ...input, date: '2027-01-07', status: 'finalized', result });
  const data = await read();
  const player = data.players.find((p) => p.id === 2)!;
  expect(player.statistics).toMatchObject({ games: 2, goals: 3, wins: 2, bestWinStreak: 2, recent: ['win', 'win'] });
  expect(data.trophies?.find((t) => t.id === 'prejuizo')?.entries[0]).toMatchObject({ players: [2], place: 1, value: 1 });
});

it('protege o contador ao vivo, valida os totais e computa o resultado sem inventar eventos', async () => {
  const publicHeaders = { host: new URL(publicOrigin).host };
  const adminHeaders = { host: new URL(origin).host, origin };
  const live = async () => (await app.inject({ url: '/api/public/live', headers: publicHeaders })).json();
  const draft = management.saveMatch(input);
  const url = '/api/admin/live/' + draft.id;
  expect(await live()).toEqual([]);
  const goal = { actionId: crypto.randomUUID(), liveRevision: 0, revision: draft.revision, side: 'A', player: 1, field: 'goals', delta: 1 };
  expect((await app.inject({ method: 'POST', url, headers: adminHeaders, payload: goal })).statusCode).toBe(401);
  expect((await app.inject({ method: 'POST', url, headers: publicHeaders, payload: goal })).statusCode).toBe(403);
  await provisionAdmin(database, config, 'live@example.test', 'live-test-password-2027', 'Administrador');
  const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers: adminHeaders, payload: { email: 'live@example.test', password: 'live-test-password-2027' } });
  const headers = { ...adminHeaders, cookie: login.cookies.map((c) => c.name + '=' + c.value).join('; ') };
  const change = (payload: object) => app.inject({ method: 'POST', url, headers, payload });
  expect((await change(goal)).statusCode).toBe(400);
  const confirmed = management.saveMatch({ ...input, status: 'confirmed' }, draft.id);
  goal.revision = confirmed.revision;
  expect(await live()).toMatchObject([{ id: draft.id, revision: confirmed.revision, counts: [] }]);
  expect((await change({ ...goal, player: 5 })).statusCode).toBe(400);
  expect((await change({ ...goal, delta: -1 })).statusCode).toBe(400);
  expect((await change(goal)).statusCode).toBe(200);
  expect((await change(goal)).json().counts[0].goals).toBe(1);
  expect((await change({ ...goal, player: 2 })).statusCode).toBe(409);
  expect((await change({ ...goal, actionId: crypto.randomUUID() })).statusCode).toBe(409);
  goal.actionId = crypto.randomUUID();
  goal.liveRevision++;
  expect((await change({ ...goal, field: 'assists' })).statusCode).toBe(400);
  expect((await change({ ...goal, player: 2, field: 'assists' })).statusCode).toBe(200);
  goal.actionId = crypto.randomUUID();
  goal.liveRevision++;
  expect((await change({ ...goal, player: 3, field: 'assists' })).statusCode).toBe(400);
  expect((await change({ ...goal, delta: -1 })).statusCode).toBe(400);
  expect((await live())[0].counts).toHaveLength(2);
  expect((await read()).players[0]?.statistics.goals).toBe(0);
  const counts = management.match(draft.id).liveCounts!;
  const final = { ...result, score: { A: 1, B: 0 }, goals: [], counts, liveSource: { date: input.date, counts, liveRevision: goal.liveRevision } };
  const updateUrl = '/api/admin/matches/' + draft.id;
  const update = (payload: object) => app.inject({ method: 'PUT', url: updateUrl, headers, payload });
  const stale = { ...input, revision: confirmed.revision, status: 'finalized',
    result: { ...final, counts: [], score: { A: 0, B: 0 }, liveSource: { date: input.date, counts: [] } } };
  const beforeFinal = await update(stale);
  expect(beforeFinal.statusCode).toBe(409);
  expect(beforeFinal.json().message).toMatch(/placar ao vivo mudou/i);
  expect(management.match(draft.id)).toMatchObject({ status: 'confirmed', liveCounts: counts });
  expect(() => management.saveMatch({ ...input, status: 'finalized', result: { ...final, score: { A: 0, B: 0 } } }, draft.id)).toThrow(/Placar/);
  expect(await live()).toHaveLength(1);
  const response = await update({ ...stale, result: final });
  expect(response.statusCode).toBe(200);
  const saved = management.match(draft.id);
  expect(saved.liveCounts).toEqual([]);
  expect(saved.result?.liveSource).toBeUndefined();
  expect(await live()).toEqual([]);
  const late = await update(stale);
  expect(late.statusCode).toBe(409);
  expect(late.json().message).toMatch(/reabra a partida salva/i);
  expect(management.match(draft.id)).toEqual(saved);
  expect((await change({ ...goal, revision: saved.revision })).statusCode).toBe(400);
  const data = await read();
  expect(data.matches[0]?.played?.counts).toEqual(counts);
  expect(data.players.find((p) => p.id === 1)?.statistics.goals).toBe(1);
  expect(data.players.find((p) => p.id === 2)?.statistics.assists).toBe(1);
  expect(data.players.find((p) => p.id === 5)?.goalkeeper.conceded).toBe(1);
  const next = management.saveMatch({ ...input, date: '2027-01-12', status: 'confirmed' });
  expect(await live()).toMatchObject([{ id: next.id, counts: [] }]);
  const rescheduled = management.saveMatch({ ...input, date: '2027-01-19', status: 'confirmed' }, next.id);
  const nextCount = (revision: number, liveRevision = 0) => app.inject({ method: 'POST', url: '/api/admin/live/' + next.id, headers,
    payload: { ...goal, revision, liveRevision, actionId: crypto.randomUUID() } });
  expect((await nextCount(next.revision)).statusCode).toBe(409);
  expect(management.match(next.id)).toMatchObject({ date: rescheduled.date, liveCounts: [] });
  expect((await nextCount(rescheduled.revision)).statusCode).toBe(200);
  const cancel = { ...input, date: rescheduled.date, status: 'cancelled' as const };
  expect(() => management.saveMatch(cancel, next.id)).toThrow(/cancelamento/);
  const before = management.match(next.id).liveCounts;
  expect((await nextCount(rescheduled.revision, 1)).statusCode).toBe(200);
  expect(() => management.saveMatch({ ...cancel, cancelCounts: before }, next.id)).toThrow(/cancelamento/);
  const current = management.match(next.id);
  management.saveMatch({ ...cancel, cancelCounts: current.liveCounts, expectedLiveRevision: current.liveRevision }, next.id);
  expect(await live()).toEqual([]);
});
