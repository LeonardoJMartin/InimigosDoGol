import { expect, test, type Page, type Route } from '@playwright/test';
import { localOrigin, ports } from './origins';

const admin = localOrigin(ports.admin);
const date = '2027-01-05';
const team = (players: number[]) => ({ players, mode: 'rotation', keeper: null });
const composition = { format: 4, A: { ...team([1, 2, 3, 4]), mode: 'fixed', keeper: 1 }, B: team([5, 6, 7, 8]) };
const players = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1, name: 'Atleta ' + (i + 1), positions: ['goleiro'], active: true, hired: false,
}));
const result = { composition, score: { A: 0, B: 0 }, counts: [], goals: [],
  keepers: [{ player: 1, side: 'A', full: true, minutes: 60 }],
  participants: players.map(({ id }) => {
    const side = id <= 4 ? 'A' : 'B';
    return { player: id, sides: [side], reference: side, role: id === 1 ? 'keeper' : 'line' };
  }) };

async function mockAdmin(page: Page, matches: unknown[] = []) {
  await page.route('**/api/auth/get-session', route => route.fulfill({ json: { user: { name: 'QA' } } }));
  await page.route('**/api/admin/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/backup/status')) return route.fulfill({ json: { overdue: false } });
    if (path.endsWith('/preview') || path.endsWith('/model')) return route.fulfill({ json: null });
    if (path.endsWith('/players')) return route.fulfill({ json: players });
    if (path.endsWith('/matches')) return route.fulfill({ json: matches });
    return route.fulfill({ json: [] });
  });
}

for (const area of ['jogadores', 'partidas']) {
  test('I1 preserva a lista atualizada de ' + area + ' quando a primeira resposta chega por último', async ({ page }) => {
    await mockAdmin(page);
    const target = '/api/admin/' + (area === 'jogadores' ? 'players' : 'matches');
    let delayed: Route | undefined;
    const rows: unknown[] = [];
    await page.route('**' + target, async route => {
      if (route.request().method() === 'POST') {
        const row = { ...route.request().postDataJSON(), id: 1, revision: 0, ratings: [], rating: 50, appearances: 0, season: 2027, liveRevision: 0 };
        rows.push(row);
        return route.fulfill({ status: 201, json: row });
      }
      if (!delayed) { delayed = route; return; }
      return route.fulfill({ json: rows });
    });
    await page.goto(admin + '/' + area);
    await expect.poll(() => !!delayed).toBe(true);
    if (area === 'jogadores') await page.getByLabel('Nome', { exact: true }).fill('Atleta teste');
    else await page.getByLabel('Data local').fill(date);
    await page.getByRole('button', { name: /Salvar jogador|Salvar preparação/ }).click();
    const records = page.locator(area === 'jogadores' ? '.record-list article' : '.history-item');
    await expect(records).toHaveCount(1);
    const finished = page.waitForEvent('requestfinished', req => req === delayed!.request());
    await delayed!.fulfill({ json: [] });
    await finished;
    // Espere a atualização do React após a entrega da lista antiga.
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    expect(rows).toHaveLength(1);
    await expect(records).toHaveCount(1, { timeout: 1500 });
  });
}

test('I2 preserva as posições efetivas após mudanças no cadastro', async ({ page }) => {
  await page.route('**/api/public/season*', async route => {
    const data = await (await route.fetch()).json();
    const force = { total: 50, line: 50, keeper: 50, complete: true };
    const lineup = { date, composition, preferences: { 2: ['ala'], 3: ['pivô'] },
      strength: { A: force, B: force, difference: 0 }, model: data.model };
    const played = { ...result, composition: { ...composition, A: { ...composition.A, positions: { 3: 'fixo' } } } };
    const matches = [{ id: 1, date, status: 'finalized', played, lineup }];
    await route.fulfill({ json: { ...data, matches, players } });
  });
  await page.goto(localOrigin(ports.public) + '/partidas');
  await page.getByRole('button', { name: 'Ver detalhes' }).click();
  const markers = page.locator('.management-pitch').first().locator('.public-marker');
  await expect(markers.first()).toHaveText('Atleta 1 (Goleiro)');
  await expect(markers.nth(2)).toHaveText('Atleta 3 (fixo)');
  await expect.soft(markers.nth(1)).toHaveText('Atleta 2 (ala)', { timeout: 1500 });
  await expect(markers.nth(3)).toHaveText('Atleta 4 (Linha)', { timeout: 1500 });
});

test('I3 não restaura o goleiro fixo ao escolher Jogou nos dois', async ({ page }) => {
  await mockAdmin(page, [{ id: 1, revision: 0, liveRevision: 0, season: 2027, date, status: 'finalized',
    selected: players.map(p => p.id), planned: composition, result, ratings: [], cancellation: '' }]);
  await page.goto(admin + '/partidas');
  await page.locator('.history-item').click();
  const player = page.getByLabel('efetivo - Atleta 1 · #1', { exact: true });
  await player.selectOption('B');
  await player.selectOption('AB');
  await expect(player).toHaveValue('AB');
  const keeper = page.locator('.team-settings').filter({ hasText: 'Gol - Time colete' }).last().getByLabel(/^Goleiro/);
  await expect(keeper).toHaveValue('', { timeout: 1500 });
  await expect(page.getByRole('button', { name: 'Concluir correção' })).toBeDisabled();
  await keeper.selectOption('2');
  await expect(page.getByRole('button', { name: 'Concluir correção' })).toBeEnabled();
});
