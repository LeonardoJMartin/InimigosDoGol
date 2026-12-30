import { expect, test } from '@playwright/test';

import { localOrigin, ports } from './origins';

const publicUrl = localOrigin(ports.public);
const adminUrl = localOrigin(ports.admin);

test('3AE-R1 reconcilia a escalação com a primeira resposta vazia do placar', async ({ page }) => {
  let cancelled = false;
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/public/live', async route => {
    await first;
    await route.fulfill({ json: [] });
  });
  await page.route('**/api/public/season*', route => route.fulfill({ json: {
    season: 2027, seasons: [2027], players: [], validMatches: 0, model: { calibrationGames: 10 },
    matches: [{ id: 1, date: '2027-01-01', status: cancelled ? 'cancelled' : 'confirmed' }],
  } }));
  const live = page.waitForResponse('**/api/public/live');
  await page.goto(publicUrl + '/escalacao');
  const badge = page.locator('.public-match-heading .public-badge');
  await expect(badge).toHaveText('Escalação confirmada');
  cancelled = true;
  release();
  expect(await (await live).json()).toEqual([]);
  await expect(badge).toHaveText('Cancelada');
});

test('3AE-R2 mostra os dois vínculos do goleiro de aluguel histórico', async ({ page }) => {
  const selected = [1, 2, 3, 4, 5, 6, 7, 8];
  const players = selected.map(id => ({ id, name: 'Atleta ' + id, active: true, hired: id === 1, positions: [], rating: 50 }));
  const A = { players: [1, 2, 3, 4], mode: 'hired', keeper: 1 };
  const B = { players: [5, 6, 7, 8], mode: 'rotation', keeper: null };
  const composition = { format: 4, A, B: { ...A, players: [1, ...B.players] } };
  const game = { id: 1, date: '2027-01-02', season: 2027, status: 'finalized', revision: 0, selected,
    planned: { format: 4, A, B }, ratings: [], cancellation: '', result: { composition, score: { A: 0, B: 0 }, goals: [],
      participants: selected.map(player => ({ player, sides: player === 1 ? ['A', 'B'] : [player < 5 ? 'A' : 'B'],
        reference: player < 5 ? 'A' : 'B', role: player === 1 ? 'keeper' : 'line' })),
      keepers: ['A', 'B'].map(side => ({ player: 1, side, minutes: 30, full: false })) } };
  await page.route('**/api/auth/get-session', route => route.fulfill({ json: { user: { name: 'QA' } } }));
  await page.route('**/api/admin/**', route => {
    const endpoint = new URL(route.request().url()).pathname.split('/').pop();
    if (endpoint === 'matches') return route.fulfill({ json: [game] });
    if (endpoint === 'players') return route.fulfill({ json: players });
    return route.fulfill({ json: endpoint === 'status' ? { overdue: false } : endpoint === 'preview' ? null : [] });
  });
  await page.goto(adminUrl + '/partidas');
  await page.locator('.history-item').click();
  await expect(page.getByRole('button', { name: 'Concluir correção' })).toBeEnabled();
  await expect(page.getByLabel(/efetivo - Atleta 1 · #1/)).toHaveValue('AB');
});

for (const path of ['partidas', 'escalacao']) {
  test('3AE-R3 mantém o histórico acessível com motivo binário em ' + path, async ({ page }) => {
    const team = { players: [], mode: 'rotation', keeper: null };
    const game = { date: '2027-01-02', season: 2027, revision: 0, selected: [], result: null, ratings: [],
      planned: { format: 4, A: team, B: team } };
    await page.route('**/api/auth/get-session', route => route.fulfill({ json: { user: { name: 'QA' } } }));
    await page.route('**/api/admin/**', route => {
      const endpoint = new URL(route.request().url()).pathname.split('/').pop();
      if (endpoint === 'matches') return route.fulfill({ json: [
        { ...game, id: 1, status: 'cancelled', cancellation: { type: 'Buffer', data: [65, 66] } },
        { ...game, id: 2, status: 'confirmed', cancellation: '' },
      ] });
      return route.fulfill({ json: endpoint === 'status' ? { overdue: false } : endpoint === 'preview' ? null : [] });
    });
    await page.goto(adminUrl + '/' + path);
    const items = page.locator('.history-item');
    await expect(items).toHaveCount(2);
    await expect(items.filter({ hasText: '#1' })).toContainText('Motivo inválido');
    await items.filter({ hasText: '#2' }).click();
    await expect(page.getByRole('heading', { name: /Partida #2/ })).toBeVisible();
  });
}

for (const [path, trigger] of [['ranking', 'menu'], ['jogadores?atleta=1', 'foco'], ['trofeus', 'placar']] as const) {
  test('B129-R02 atualiza ' + path + ' após finalizar por ' + trigger, async ({ page }) => {
    let finished = false;
    const live = [{ id: 1, revision: 1, liveRevision: 0 }];
    await page.route('**/api/public/live', route => route.fulfill({ json: finished && trigger === 'placar' ? [] : live }));
    await page.route('**/api/public/visibility', route => route.fulfill({ json: { trophiesPublic: true } }));
    await page.route('**/api/public/season*', async route => {
      const data = await (await route.fetch()).json();
      const games = Number(finished);
      const player = { id: 1, name: 'Atleta da rodada', positions: [], active: true, rating: 50, history: [],
        statistics: { games, goals: games, rating: 50, recent: [] }, goalkeeper: { games: 0 } };
      const trophy = { id: 'goleador', name: 'Goleador do Ano', unit: 'gols',
        entries: finished ? [{ players: [1], value: 1, sample: 1, place: 1 }] : [] };
      await route.fulfill({ json: { ...data, season: 2027, seasons: [2027], players: [player], pairs: [], matches: [],
        validMatches: games, trophiesPublic: true, trophies: [trophy] } });
    });
    await page.goto(publicUrl + '/' + path);
    const nav = page.getByRole('navigation');
    await expect(nav.getByText('Placar ao vivo')).toBeVisible();
    const main = page.getByRole('main');
    const profile = main.locator('.public-stats > div').filter({ hasText: /^Partidas\d/ }).first();
    if (trigger === 'foco') {
      await expect(main.getByText('Conquistas na temporada')).toBeVisible();
      await expect(profile).toHaveText('Partidas0');
    } else await expect(main.getByText(trigger === 'menu' ? /Nenhum jogador com dados/ : 'Amostra insuficiente.')).toBeVisible();
    finished = true;
    if (trigger === 'menu') await nav.getByRole('link', { name: 'Ranking' }).click();
    if (trigger === 'foco') await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    if (trigger === 'placar') await expect(nav.getByText('Placar ao vivo')).toHaveCount(0, { timeout: 8000 });
    if (trigger === 'foco') await expect(profile).toHaveText('Partidas1');
    else await expect(main.locator('.ranking-list')).toContainText('Atleta da rodada');
  });
}

test('B129-R05 preserva a consulta com nome binário em um dos cadastros', async ({ page }) => {
  const player = { positions: [], active: true, statistics: { rating: 50 } };
  await page.route('**/api/public/season*', route => route.fulfill({ json: {
    season: 2027, seasons: [2027], players: [
      { ...player, id: 1, name: { type: 'Buffer', data: [65, 97] } },
      { ...player, id: 2, name: 'Atleta íntegro' },
    ],
  } }));
  await page.goto(publicUrl + '/jogadores');
  await expect(page.getByRole('link', { name: 'Atleta íntegro' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Jogador #1' })).toBeVisible();
});

test('bloqueia cancelamento com data alterada após falha ao atualizar o histórico', async ({ page }) => {
  let created = false;
  await page.route('**/api/auth/get-session', route => route.fulfill({ json: { user: { name: 'QA' } } }));
  await page.route('**/api/admin/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/admin/matches') {
      if (route.request().method() === 'POST') {
        const input = route.request().postDataJSON();
        expect(input.date).toBe('2027-02-01');
        created = true;
        return route.fulfill({ status: 201, json: { ...input, id: 1, revision: 0, liveRevision: 0, ratings: [], season: 2027 } });
      }
      if (created) return route.fulfill({ status: 502, json: { message: 'Consulta interrompida.' } });
    }
    if (path === '/api/admin/backup/status') return route.fulfill({ json: { overdue: false } });
    if (path === '/api/admin/preview') return route.fulfill({ json: null });
    return route.fulfill({ json: [] });
  });
  await page.goto(adminUrl + '/partidas');
  const date = page.getByLabel('Data local');
  const cancel = page.getByRole('button', { name: 'Cancelar partida' });
  await date.fill('2027-02-01');
  await page.getByRole('button', { name: 'Salvar preparação' }).click();
  await expect(page.getByText(/Consulta interrompida/)).toBeVisible();
  await expect(cancel).toBeEnabled();
  await date.fill('2027-02-08');
  await expect(cancel).toBeDisabled();
  await expect(page.getByLabel(/Limpar o placar ao vivo/)).toBeVisible();
  await date.fill('2027-02-01');
  await expect(cancel).toBeEnabled();
});

test('mantém o histórico e a navegação quando o gráfico falha', async ({ page }) => {
  await page.route('**/api/public/season*', async route => {
    const data = await (await route.fetch()).json();
    const player = { id: 1, name: 'Atleta 1', positions: [], active: true, rating: 51,
      statistics: { games: 1, rating: 51, ratingChange: 1, recent: ['win'] }, goalkeeper: { games: 0 },
      history: [{ matchId: 1, date: '2027-01-05', before: 50, after: 51 }] };
    await route.fulfill({ json: { ...data, players: [player], pairs: [], matches: [], trophiesPublic: false } });
  });
  await page.route('**/assets/rating-chart-*.js', route => route.fulfill({ status: 404, body: '' }));
  const failed = page.waitForResponse(response => response.url().includes('/rating-chart-') && response.status() === 404);
  await page.goto(publicUrl + '/jogadores?atleta=1&temporada=2027');
  await failed;
  await expect.soft(page.getByText(/Não foi possível carregar o gráfico/)).toBeVisible({ timeout: 2000 });
  await expect(page.getByRole('heading', { name: 'Histórico de partidas e rating' })).toBeVisible();
  await expect(page.getByText('Rating 50,00 → 51,00')).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Início' }).click();
  await expect(page).toHaveURL(publicUrl + '/');
});

test('mostra as posições originais após mudança de preferência', async ({ page }) => {
  await page.route('**/api/public/season*', async route => {
    const data = await (await route.fetch()).json();
    const players = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: 'Atleta ' + (i + 1), positions: ['goleiro'] }));
    const team = (players: number[]) => ({ players, mode: 'rotation', keeper: null });
    const composition = { format: 4, A: { ...team([1, 2, 3, 4]), positions: { 2: 'ala' } }, B: team([5, 6, 7, 8]) };
    const force = { total: 47.5, line: 50, keeper: 40, complete: true };
    const lineup = { date: '2027-01-12', model: data.model, composition, strength: { A: force, B: force, difference: 0 },
      preferences: { 1: ['pivô'] } };
    const originalLineup = { ...lineup, date: '2027-01-05', preferences: { 1: ['fixo', 'ala'], 2: ['fixo'], 3: [] } };
    const matches = [{ id: 1, date: lineup.date, status: 'confirmed', originalDate: originalLineup.date, lineup, originalLineup }];
    await route.fulfill({ json: { ...data, players, matches } });
  });
  await page.goto(publicUrl + '/escalacao?temporada=2027');
  await page.getByText(/Escalação original de/).click();
  const original = page.locator('details').filter({ hasText: 'Escalação original de' });
  await expect(original.locator('.public-marker').first()).toHaveText('Atleta 1 (fixo / ala)');
  await expect(original.locator('.public-marker').nth(1)).toHaveText('Atleta 2 (ala)');
  await expect(original.locator('.public-marker').nth(2)).toHaveText('Atleta 3 (Linha)');
  await expect(page.locator('.public-marker').first()).toHaveText('Atleta 1 (pivô)');
});

test('navegação pública, rota direta e troféus ocultos', async ({ page }) => {
  await page.goto(publicUrl);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('O futebol é amador. A resenha é profissional.');
  await expect(page).toHaveTitle('Inimigos do Gol');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Ir para o conteúdo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  const navigation = page.getByRole('navigation', { name: 'Navegação pública' });
  await expect(navigation.getByRole('link', { name: 'Troféus' })).toHaveCount(0);
  await expect(navigation.getByRole('link', { name: 'Configurações' })).toHaveCount(0);
  await expect(navigation.getByRole('link', { name: 'Retrospectiva' })).toHaveCount(0);
  await navigation.getByRole('link', { name: 'Ranking' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ranking');
  await expect(page).toHaveTitle('Ranking | Inimigos do Gol');
  await expect(page.getByRole('main')).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(navigation.getByRole('link', { name: 'Ranking' })).toHaveAttribute('aria-current', 'page');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ranking');
  await expect(page).toHaveTitle('Ranking | Inimigos do Gol');
  await page.goto(`${publicUrl}/trofeus`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Página indisponível');
  await expect(page).toHaveTitle('Página indisponível | Inimigos do Gol');
  const health = await page.request.get(`${publicUrl}/api/health`);
  expect(await health.json()).toEqual({ status: 'ok' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('atualiza o placar mesmo com latência acima do intervalo e distingue homônimos', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/public/live', async (route) => {
    const goals = ++requests;
    if (goals === 1) await new Promise((resolve) => setTimeout(resolve, 3600));
    await route.fulfill({ json: [{
      id: 1, date: '2027-01-05', revision: 0,
      composition: { format: 4, A: { players: [1, 2, 3, 4], mode: 'rotation', keeper: null },
        B: { players: [5, 6, 7, 8], mode: 'rotation', keeper: null } },
      players: [1, 2].map((id) => ({ id, name: 'Atleta ' + id, nickname: 'Léo' })),
      counts: [{ player: 1, side: 'A', goals, assists: 0, ownGoals: 0 }],
    }] });
  });
  await page.goto(publicUrl + '/ao-vivo');
  await expect(page.getByLabel('Gols de Léo · #1', { exact: true })).toHaveText('1', { timeout: 7000 });
  await expect(page.getByLabel('Gols de Léo · #2', { exact: true })).toHaveText('0');
  await expect(page.getByLabel('Gols de Léo · #1', { exact: true })).toHaveText('2');
});

test('abre as seções públicas no topo pelo menu e pelos atalhos da página inicial', async ({ page }) => {
  await page.goto(publicUrl);
  const navigation = page.getByRole('navigation', { name: 'Navegação pública' });
  for (const [label, path] of [['Jogadores', '/jogadores'], ['Escalação', '/escalacao'], ['Partidas', '/partidas']] as const) {
    const shortcut = page.getByRole('main').getByRole('link', { name: new RegExp(`^${label} `) });
    await shortcut.scrollIntoViewIfNeeded();
    await shortcut.click();
    await expect(page).toHaveURL(publicUrl + path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(label);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await navigation.getByRole('link', { name: 'Início', exact: true }).click();
    await expect(page).toHaveURL(publicUrl + '/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('O futebol é amador. A resenha é profissional.');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test('reconcilia a divulgação quando a resposta se perde e após alteração em outra aba', async ({ page, context }) => {
  let trophiesPublic = false;
  let unavailable = false;
  await context.route('**/api/auth/get-session', route => route.fulfill({ json: { user: { name: 'QA' } } }));
  await context.route('**/api/admin/live', route => route.fulfill({ json: [] }));
  await context.route('**/api/admin/backup/status', route => route.fulfill({ json: { overdue: false } }));
  await context.route('**/api/admin/visibility', route => {
    if (route.request().method() === 'PUT') {
      trophiesPublic = route.request().postDataJSON().trophiesPublic;
      return route.fulfill({ status: 502, json: { message: 'Resposta perdida.' } });
    }
    return unavailable ? route.abort() : route.fulfill({ json: { trophiesPublic } });
  });
  const other = await context.newPage();
  const label = 'Divulgar troféus no site público';
  const active = 'Divulgação pública habilitada.';
  const inactive = 'Divulgação pública desabilitada.';
  await page.goto(adminUrl + '/configuracoes');
  await expect(page.getByText(inactive)).toBeVisible();
  await other.goto(adminUrl + '/configuracoes');
  await other.getByLabel(label).click();
  await expect(other.getByText(active)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText(active)).toBeVisible();
  await expect(page.getByLabel(label)).toBeChecked();
  unavailable = true;
  await page.getByLabel(label).click();
  await expect(page.getByText('Não foi possível confirmar a visibilidade dos troféus.')).toBeVisible();
  await expect(page.getByLabel(label)).toBeDisabled();
  await expect(page.getByLabel(label)).toHaveJSProperty('indeterminate', true);
  await expect(page.getByText(active)).toHaveCount(0);
  await expect(page.getByText(inactive)).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button', { name: 'Consultar novamente' }).click();
  await expect(page.getByText(inactive)).toBeVisible();
  await expect(page.getByLabel(label)).not.toBeChecked();
});

test('navegação de gestão e API na mesma origem', async ({ page }, info) => {
  await page.goto(adminUrl);
  const greeting = page.getByRole('banner').getByText('Olá, Mariana Silva!', { exact: true });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Acesso à gestão');
  await expect(greeting).toHaveCount(0);
  await page.getByLabel('E-mail').fill('qa@example.test');
  await page.getByLabel('Senha').fill('local-e2e-password-2027');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gestão do futebol');
  await expect(greeting).toBeVisible();
  await expect(page).toHaveTitle('Gestão | Inimigos do Gol');
  const navigation = page.getByRole('navigation', { name: 'Navegação administrativa' });
  await expect(navigation.getByRole('link', { name: 'Retrospectiva' })).toHaveCount(0);
  await navigation.getByRole('link', { name: 'Jogadores' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jogadores');
  await expect(page).toHaveTitle('Jogadores | Gestão | Inimigos do Gol');
  await expect(page.getByRole('main')).toBeFocused();
  await page.reload();
  await expect(greeting).toBeVisible();
  await page.route('**/api/admin/statistics', async route => {
    const response = await route.fetch();
    const data = await response.json();
    for (const trophy of data.trophies) {
      if (trophy.id === 'craque' || trophy.id === 'revelacao') {
        trophy.entries = [{ players: [1], sample: 15, place: 1, value: trophy.id === 'craque' ? 50 : -1.5 }];
      }
    }
    await route.fulfill({ response, json: data });
  });
  await navigation.getByRole('link', { name: 'Troféus' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Troféus');
  await expect(page.getByRole('heading', { name: 'Goleador do Ano' })).toBeVisible();
  await expect(page.locator('.trophy-grid li > strong').filter({ hasText: /^50,00pontos de rating/ })).toBeVisible();
  await expect(page.locator('.trophy-grid li > strong').filter({ hasText: /^-1,50pontos de rating/ })).toBeVisible();
  await navigation.getByRole('link', { name: 'Configurações' }).click();
  await expect(page.getByRole('heading', { name: 'Backup manual' })).toBeVisible();
  const confirm = page.getByRole('button', { name: 'Confirmar backup externo' });
  await expect(confirm).toBeDisabled();
  if (info.project.name === 'desktop') {
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('link', { name: 'Baixar backup SQLite' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/-a1-j\d+-p\d+\.sqlite$/);
    expect(await download.failure()).toBeNull();
    await page.getByLabel('Salvei uma cópia do backup fora da VPS.').check();
    await confirm.click();
    await expect(page.getByText('Cópia externa confirmada.', { exact: true })).toBeVisible();
    await expect(page.getByText('Cópia de segurança externa', { exact: true })).toHaveCount(0);
    const toggle = page.getByLabel('Divulgar troféus no site público');
    const visitor = await page.context().newPage();
    try {
      await toggle.check();
      await expect(page.getByText('Divulgação pública habilitada.', { exact: true })).toBeVisible();
      await visitor.goto(publicUrl + '/trofeus');
      await expect(visitor.getByRole('heading', { name: 'Goleador do Ano' })).toBeVisible();
      await expect(visitor.getByRole('navigation').getByRole('link', { name: 'Troféus' })).toBeVisible();
      await visitor.goto(publicUrl + '/retrospectiva');
      await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('Página indisponível');
    } finally {
      await toggle.uncheck();
      await expect(page.getByText('Divulgação pública desabilitada.', { exact: true })).toBeVisible();
    }
    await visitor.goto(publicUrl + '/trofeus');
    await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('Página indisponível');
    await visitor.close();
  }
  const health = await page.request.get(`${adminUrl}/api/health`);
  expect(await health.json()).toEqual({ status: 'ok' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Sair da gestão' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Acesso à gestão');
  await expect(greeting).toHaveCount(0);
});

test('os dois pontos de entrada funcionam no servidor de desenvolvimento', async ({ page }) => {
  await page.goto(localOrigin(ports.publicDev));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('O futebol é amador. A resenha é profissional.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto(localOrigin(ports.adminDev));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Acesso à gestão');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
