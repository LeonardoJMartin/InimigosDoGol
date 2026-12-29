import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Match, Player, Side } from '../packages/shared/src/index';
import { exerciseDraw } from './draw-flow';
import { exerciseConflicts, exerciseRecovery } from './recovery';
import { exerciseCards, moveTo, tile } from './planned-pitch';
import { localOrigin, ports } from './origins';

test('gestão completa escalação, finalização, correção e sorteio inteligente', async ({ page }, info) => {
  test.setTimeout(90_000);
  const admin = localOrigin(ports.admin);
  const publicSite = localOrigin(ports.public);
  const prefix = 'QA-' + info.project.name;
  const format = info.project.name === 'desktop' ? 5 : 4;
  const matchDate = format === 5 ? '2027-01-05' : '2027-01-12';
  const dateLabel = matchDate.split('-').reverse().join('/');
  const participantCount = format * 2 + 1;
  await page.goto(admin);
  await page.getByLabel('E-mail').fill('qa@example.test');
  await page.getByLabel('Senha').fill('local-e2e-password-2027');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByRole('navigation', { name: 'Navegação administrativa' }).getByRole('link', { name: 'Jogadores' }).click();
  await page.getByLabel('Nome', { exact: true }).fill(prefix + '-1');
  await page.getByRole('button', { name: 'Salvar jogador' }).click();
  await expect(page.getByText(prefix + '-1', { exact: false }).first()).toBeVisible();
  const headers = { origin: admin };
  const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jwioAAAAASUVORK5CYII=';
  for (let i = 2; i <= participantCount; i++) {
    const response = await page.request.post(admin + '/api/admin/players', { headers, data: {
      name: prefix + '-' + i, nickname: '', photo: i === 2 ? photo : '', positions: i === 2 ? ['pivô'] : [], hired: false, active: true,
    } });
    expect(response.status()).toBe(201);
  }
  const response = await page.request.get(admin + '/api/admin/players', { headers });
  const players: Player[] = (await response.json() as Player[]).filter((p) => p.name.startsWith(prefix)).sort((a, b) => a.name.localeCompare(b.name));
  expect(players).toHaveLength(participantCount);
  await page.getByRole('navigation', { name: 'Navegação administrativa' }).getByRole('link', { name: 'Escalação' }).click();
  await page.getByLabel('Data local').fill(matchDate);
  await page.getByLabel('Buscar na lista').fill(prefix);
  for (const player of players) await page.getByLabel(player.name + ' · #' + player.id, { exact: true }).check();
  await page.getByLabel('Formato planejado').selectOption(String(format));
  const plannedStarter = players[0]!;
  const first = tile(page, plannedStarter);
  const board = page.locator('.planned-board');
  await expect(board.locator('.lineup-pool button')).toHaveCount(participantCount);
  await expect(board.locator('img')).toHaveAttribute('src', photo);
  await board.scrollIntoViewIfNeeded();
  const colete = board.getByRole('region', { name: 'Time colete', exact: true });
  if (info.project.name === 'desktop') {
    await first.press('Enter');
    await page.getByRole('dialog').getByRole('button', { name: 'Time colete' }).press('Enter');
    await expect(first).toHaveAttribute('data-zone', 'A');
    // O primeiro movimento ativa o arraste. Os seguintes percorrem a quadra.
    await first.dragTo(board.getByRole('region', { name: 'Time sem colete', exact: true }), { steps: 12 });
    await expect(first).toHaveAttribute('data-zone', 'B');
    await first.dragTo(board.locator('.lineup-pool'), { steps: 12 });
    await expect(first).toHaveAttribute('data-zone', 'pool');
    await first.dragTo(colete, { steps: 12 });
  } else {
    const touch = await page.context().newCDPSession(page);
    const from = (await first.boundingBox())!;
    const to = (await colete.boundingBox())!;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x + from.width / 2, y: from.y + from.height / 2 }] });
    await expect(first).toHaveClass(/is-dragging/);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to.x + to.width / 2, y: to.y + to.height / 2 }] });
    await expect(colete).toHaveClass(/drop-active/);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
    await expect(first).toHaveAttribute('data-zone', 'A');
    await moveTo(page, plannedStarter, 'pool', true);
    await first.tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Time colete' }).tap();
  }
  await expect(first).toHaveAttribute('data-zone', 'A');
  await expect(colete.getByText('1 jogador · sem reservas')).toBeVisible();
  await expect(board.locator('.lineup-pool button')).toHaveCount(participantCount - 1);
  await moveTo(page, players[format + 1]!, 'B');
  for (let i = 1; i < players.length; i++) {
    if (i === format + 1) continue;
    await moveTo(page, players[i]!, i < format + 1 ? 'A' : 'B');
    if (i === 2) await board.screenshot({ path: info.outputPath('escalacao.png') });
  }
  await expect(board.locator('.lineup-pool button')).toHaveCount(0);
  await page.getByText('Indicar posições no time', { exact: true }).click();
  const plannedPosition = page.getByRole('group', { name: 'Posições - Time colete', exact: true })
    .getByRole('combobox', { name: plannedStarter.name + ' · #' + plannedStarter.id, exact: true });
  await plannedPosition.selectOption('fixo');
  await moveTo(page, plannedStarter, 'pool');
  // Os dois times têm titulares suficientes, mas ainda há um confirmado sem time.
  await expect(page.getByText('Time completo', { exact: true })).toHaveCount(2);
  await expect(page.getByText(/Escalação incompleta\. 1 jogador sem time/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar escalação' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Salvar preparação', exact: true })).toBeEnabled();
  await moveTo(page, players[2]!, 'pool');
  await moveTo(page, plannedStarter, 'A');
  await moveTo(page, players[2]!, 'A');
  await expect(plannedPosition).toHaveValue('fixo');
  await expect(page.getByText(format + ' jogadores · 1 reserva', { exact: true })).toBeVisible();
  await expect(page.getByText(format + ' jogadores · sem reservas', { exact: true })).toBeVisible();
  await page.getByText('Como os times são calculados?', { exact: true }).click();
  await expect(page.getByText('75% × média', { exact: false })).toBeVisible();
  // A gravação acontece, mas a primeira resposta se perde.
  await page.route('**/api/admin/matches', async (route) => {
    const created = await route.fetch();
    expect(created.status()).toBe(201);
    await route.fulfill({ status: 503, json: { message: 'Resposta interrompida.' } });
  }, { times: 1 });
  await page.getByRole('button', { name: 'Salvar preparação', exact: true }).click();
  await expect(page.getByText('Resposta interrompida.')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar escalação' }).click();
  await expect(page.getByText(/Suas edições continuam/)).toBeVisible();
  await expect(board.locator('.lineup-pool button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirmar escalação' }).click();
  await expect(page.getByText('Partida salva. Confirmada.', { exact: true })).toBeVisible();
  const visitorContext = await page.context().browser()!.newContext({ viewport: page.viewportSize()! });
  const visitor = await visitorContext.newPage();
  await visitor.goto(publicSite + '/escalacao');
  await expect(visitor.getByRole('heading', { name: 'Time colete', exact: true }).first()).toBeVisible();
  await expect(visitor.getByRole('heading', { name: 'Time sem colete', exact: true }).first()).toBeVisible();
  await expect(visitor.getByText(prefix + '-1', { exact: true })).toBeVisible();
  const photographedPlayer = visitor.getByRole('link', { name: prefix + '-2', exact: true });
  const lineupMarker = visitor.locator('.public-marker').filter({ has: photographedPlayer });
  await expect(lineupMarker).toHaveText(prefix + '-2 (pivô)');
  await expect(lineupMarker.locator('img:first-child')).toHaveAttribute('src', '/api/public/players/' + players.find((p) => p.name === prefix + '-2')!.id + '/photo');
  await expect(visitor.locator('.public-marker').filter({ has: visitor.getByRole('link', { name: prefix + '-1', exact: true }) }).locator('img')).toHaveCount(0);
  await visitor.getByText('Como os times são calculados?', { exact: true }).first().click();
  await expect(visitor.getByText('75% × média', { exact: false }).first()).toBeVisible();
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('navigation', { name: 'Navegação administrativa' }).getByRole('link', { name: 'Placar ao vivo' }).click();
  await expect(visitor.getByRole('navigation').getByRole('link', { name: 'Placar ao vivo' })).toBeVisible();
  await visitor.getByRole('navigation').getByRole('link', { name: 'Placar ao vivo' }).click();
  const liveGoal = 'Aumentar gols de ' + players[0]!.name + ' (Time colete)';
  const liveAssist = 'Aumentar assistências de ' + players[1]!.name + ' (Time colete)';
  const deliveries: string[] = [];
  await page.route('**/api/admin/live/*', async route => {
    deliveries.push(route.request().postDataJSON().actionId);
    if (deliveries.length === 1) {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort('failed');
    } else await route.continue();
  }, { times: 2 });
  await page.getByRole('button', { name: liveGoal, exact: true }).click();
  await page.getByRole('button', { name: liveAssist, exact: true }).click();
  expect(deliveries).toHaveLength(2);
  expect(deliveries[0]).toBeTruthy();
  expect(deliveries[0]).toBe(deliveries[1]);
  await expect(visitor.getByLabel('Gols de ' + players[0]!.name, { exact: true })).toHaveText('1');
  await expect(visitor.getByLabel('Assistências de ' + players[1]!.name, { exact: true })).toHaveText('1');
  await expect(visitor.getByRole('button', { name: liveGoal, exact: true })).toHaveCount(0);
  await page.getByRole('navigation').getByRole('link', { name: 'Partidas' }).click();
  await page.getByRole('button', { name: new RegExp(dateLabel) }).click();
  const dismiss = page.waitForEvent('dialog').then(async (dialog) => {
    await dialog.dismiss();
    return dialog.message();
  });
  await page.getByRole('button', { name: 'Cancelar partida', exact: true }).click();
  expect(await dismiss).toContain('1 × 0');
  await page.getByRole('button', { name: 'Registrar resultado (inclusive retroativo)' }).click();
  await expect(page.getByLabel('Gols - Time colete')).toHaveValue('1');
  await expect(page.getByLabel('Assistências de ' + players[1]!.name, { exact: true })).toHaveText('1');
  const matches = await (await page.request.get(admin + '/api/admin/matches', { headers })).json() as Match[];
  const liveMatch = matches.find((match) => match.date === matchDate && match.selected.includes(players[0]!.id))!;
  expect(liveMatch.planned.A.players).toEqual(players.slice(0, format + 1).map((player) => player.id));
  expect(liveMatch.planned.A.positions?.[plannedStarter.id]).toBe('fixo');
  const staleTab = await page.context().newPage();
  await staleTab.goto(admin + '/partidas');
  await staleTab.getByRole('button', { name: new RegExp(dateLabel) }).click();
  await staleTab.getByRole('button', { name: 'Registrar resultado (inclusive retroativo)' }).click();
  await expect(staleTab.getByLabel('Gols - Time colete')).toHaveValue('1');
  expect((await page.request.post(admin + '/api/admin/live/' + liveMatch.id, { headers,
    data: { actionId: randomUUID(), liveRevision: liveMatch.liveRevision, revision: liveMatch.revision, side: 'A', player: players[2]!.id, field: 'goals', delta: 1 },
  })).status()).toBe(200);
  await page.getByRole('button', { name: 'Finalizar partida' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'O placar ao vivo mudou' })).toBeVisible();
  await expect(page.getByLabel('Gols - Time colete')).toHaveValue('1');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Recarregar placar ao vivo' }).click();
  await expect(page.getByLabel('Gols - Time colete')).toHaveValue('2');
  await page.getByRole('button', { name: 'Diminuir gols de ' + players[2]!.name + ' (Time colete)', exact: true }).click();
  await page.getByRole('button', { name: 'Diminuir assistências de ' + players[1]!.name + ' (Time colete)', exact: true }).click();
  await page.getByRole('button', { name: 'Diminuir gols de ' + players[0]!.name + ' (Time colete)', exact: true }).click();
  await page.getByLabel('Gols - Time colete').fill('0');
  const teamName = page.getByLabel('Nome do Time colete', { exact: true });
  await expect(teamName).toHaveValue('Time colete');
  const longTeamName = 'W'.repeat(60);
  await teamName.fill(longTeamName);
  await page.getByLabel('Nome do Time sem colete', { exact: true }).fill('Azar FC');
  await page.getByRole('button', { name: 'Finalizar partida' }).click();
  await expect(page.getByText('Partida salva. Finalizada.', { exact: true })).toBeVisible();
  const historyMatch = page.getByRole('button', { name: new RegExp(dateLabel) });
  await expect(historyMatch.getByText(`Placar ${longTeamName} 0 × 0 Azar FC`, { exact: true })).toBeVisible();
  await staleTab.getByRole('button', { name: 'Finalizar partida' }).click();
  await expect(staleTab.getByRole('alert').filter({ hasText: 'Reabra a partida salva' })).toBeVisible();
  staleTab.once('dialog', (dialog) => dialog.accept());
  await staleTab.getByRole('button', { name: 'Reabrir partida salva' }).click();
  await expect(staleTab.getByLabel('Gols - Azar FC')).toHaveValue('0');
  await expect(staleTab.getByRole('button', { name: 'Concluir correção' })).toBeVisible();
  await staleTab.close();
  await expect(visitor.getByLabel('Gols de ' + players[0]!.name, { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await teamName.fill('Panelinha FC');
  await page.getByLabel('Gols - Panelinha FC').fill('1');
  await page.getByRole('button', { name: 'Aumentar gols de ' + players[0]!.name + ' (Panelinha FC)', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Aumentar gols de ' + players[0]!.name + ' (Panelinha FC)', exact: true })).toBeDisabled();
  const assistant = players.find((player) => player.name === prefix + '-2')!;
  const conclude = page.getByRole('button', { name: 'Concluir correção' });
  await page.getByText('Indicar posições no time', { exact: true }).last().click();
  const effectivePosition = page.getByRole('group', { name: 'Posições - Panelinha FC', exact: true })
    .getByRole('combobox', { name: assistant.name + ' · #' + assistant.id, exact: true });
  await effectivePosition.selectOption('ala');
  await page.getByRole('button', { name: 'Aumentar assistências de ' + assistant.name + ' (Panelinha FC)', exact: true }).click();
  await expect(page.getByLabel('Função predominante')).toHaveCount(0);
  await expect(page.getByLabel('Minutos (opcional)')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Adicionar atuação no gol' })).toHaveCount(0);
  const goalSettings = page.getByRole('group', { name: 'Gol - Azar FC', exact: true });
  await goalSettings.getByLabel('Modalidade').selectOption('fixed');
  const keeperId = liveMatch.planned.B.players[0]!;
  await goalSettings.getByRole('combobox', { name: 'Goleiro', exact: true }).selectOption(String(keeperId));
  await conclude.click();
  await expect(page.getByText('Partida salva. Finalizada.', { exact: true })).toBeVisible();

  const assistantAssignment = page.getByLabel('efetivo - ' + assistant.name + ' · #' + assistant.id, { exact: true });
  await assistantAssignment.selectOption('');
  await expect(page.getByRole('group', { name: 'Contadores fora da escalação' })).toContainText('1 assistência(s)');
  await expect(conclude).toBeDisabled();
  await assistantAssignment.selectOption('A');
  await expect(page.getByRole('group', { name: 'Contadores fora da escalação' })).toHaveCount(0);
  await expect(page.getByLabel('Assistências de ' + assistant.name, { exact: true })).toHaveText('1');
  await page.getByText('Indicar posições no time', { exact: true }).last().click();
  await expect(effectivePosition).toHaveValue('ala');
  await conclude.click();
  await expect(page.getByText('Partida salva. Finalizada.', { exact: true })).toBeVisible();
  const stored = await (await page.request.get(admin + '/api/admin/matches/' + liveMatch.id, { headers })).json() as Match;
  expect(stored.result?.counts).toContainEqual({ side: 'A', player: assistant.id, goals: 0, assists: 1, ownGoals: 0 });
  expect(stored.result?.keepers).toEqual([{ side: 'B', player: keeperId, full: true, minutes: 60 }]);
  expect(stored.result?.composition.A.players).toEqual(liveMatch.planned.A.players);
  expect(stored.result?.composition.A.positions?.[assistant.id]).toBe('ala');
  await expect(historyMatch.getByText('Placar Panelinha FC 1 × 0 Azar FC', { exact: true })).toBeVisible();
  await page.getByText('Ratings históricos', { exact: true }).click();
  await expect(page.getByText('Recalculado em', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await visitor.goto(publicSite + '/partidas');
  await expect(visitor.getByRole('heading', { name: dateLabel })).toBeVisible();
  await expect(visitor.getByText('1 × 0', { exact: true }).first()).toBeVisible();
  const matchCard = visitor.locator('[id^="partida-"]').filter({ has: visitor.getByRole('heading', { name: dateLabel, exact: true }) });
  await expect(matchCard.locator('.public-score').getByText('Panelinha FC', { exact: true })).toBeVisible();
  await expect(matchCard.locator('.public-score').getByText('Azar FC', { exact: true })).toBeVisible();
  const detailsToggle = matchCard.getByRole('button', { name: 'Ver detalhes' });
  await expect(detailsToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(matchCard.getByRole('heading', { name: 'Gols e assistências' })).toBeHidden();
  await detailsToggle.click();
  const hideDetails = matchCard.getByRole('button', { name: 'Ocultar detalhes' });
  await expect(hideDetails).toHaveAttribute('aria-expanded', 'true');
  await expect(matchCard.getByRole('heading', { name: 'Gols e assistências' })).toBeVisible();
  await expect(matchCard.getByRole('heading', { name: 'Panelinha FC', exact: true })).toBeVisible();
  const resultMarker = matchCard.locator('.public-marker:visible').filter({ has: photographedPlayer });
  await expect(resultMarker).toHaveText(prefix + '-2 (ala)');
  await expect(resultMarker.locator('img:first-child')).toBeVisible();
  await expect(matchCard.getByText('Formato efetivo', { exact: false })).toHaveCount(0);
  await hideDetails.click();
  await expect(detailsToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(matchCard.getByRole('heading', { name: 'Gols e assistências' })).toBeHidden();
  await visitor.goto(publicSite + '/ranking');
  const rankingFilter = visitor.getByLabel('Classificação por');
  await expect(rankingFilter).toHaveValue('goals');
  await expect(rankingFilter.locator('option')).toHaveText(['Gols', 'Vitórias', 'Assistências', 'Partidas', 'Melhor sequência de vitórias', 'Média de gols por jogo', 'Evolução no rating']);
  await expect(visitor.locator('.ranking-list').getByRole('img', { name: '1º lugar, medalha de ouro' }).first()).toBeVisible();
  const pairPanel = visitor.locator('.management-card').filter({ has: visitor.getByRole('heading', { name: 'Duplas e confrontos diretos' }) });
  await expect(pairPanel.locator('.record')).toHaveCount(5);
  await expect(pairPanel.locator('.ranking-medal').first()).toBeVisible();
  await pairPanel.getByLabel('Histórico de').selectOption('against');
  await expect(pairPanel.locator('.record')).toHaveCount(0);
  await expect(pairPanel.getByText('Selecione um jogador para consultar os confrontos diretos.')).toBeVisible();
  await pairPanel.getByLabel('Jogador').selectOption(String(players[0]!.id));
  await expect(pairPanel.locator('.record').first()).toBeVisible();
  await expect(pairPanel.locator('.record strong').first()).toContainText(players[0]!.name + ' vs ');
  await expect(pairPanel.locator('.ranking-place')).toHaveCount(0);
  await pairPanel.getByLabel('Jogador').selectOption('');
  await expect(pairPanel.locator('.record')).toHaveCount(0);
  await pairPanel.getByLabel('Histórico de').selectOption('together');
  await pairPanel.getByLabel('Jogador').selectOption(String(players[1]!.id));
  await expect(pairPanel.locator('.record strong').first()).toContainText(players[1]!.name + ' e ');
  await expect(pairPanel.locator('.ranking-place')).toHaveCount(0);
  await pairPanel.getByLabel('Jogador').selectOption('');
  await expect(pairPanel.locator('.ranking-medal').first()).toBeVisible();
  const keeperPanel = visitor.locator('.management-card').filter({ has: visitor.getByRole('heading', { name: 'Ranking de goleiros' }) });
  await expect(keeperPanel.getByLabel('Classificação de goleiros')).toBeHidden();
  await keeperPanel.getByRole('button', { name: 'Ver detalhes' }).click();
  const keeperFilter = keeperPanel.getByLabel('Classificação de goleiros');
  await expect(keeperFilter).toBeVisible();
  await expect(keeperFilter).toHaveValue('fullAverage');
  await expect(keeperFilter.locator('option')).toHaveText(['Partidas no gol', 'Gols sofridos', 'Média de gols sofridos por partida', 'Aproveitamento']);
  await expect(keeperPanel.getByText('Partidas integrais / parciais', { exact: true })).toHaveCount(0);
  await expect(keeperPanel.getByText('Minutos com dados completos', { exact: true })).toHaveCount(0);
  await keeperPanel.getByRole('button', { name: 'Ocultar detalhes' }).click();
  await expect(keeperFilter).toBeHidden();
  await visitor.getByRole('link', { name: prefix + '-1', exact: true }).click();
  await expect(visitor.getByRole('heading', { name: prefix + '-1', exact: true })).toBeVisible();
  await visitor.getByText('Como o rating é calculado?', { exact: true }).click();
  await expect(visitor.getByText('Modelo 1.2.1', { exact: false })).toBeVisible();
  await expect(visitor.getByText(/A força específica do goleiro se aproxima/)).toBeVisible();
  await expect(visitor.getByText('50 + 50 × saldo do time ÷ 5', { exact: false })).toBeVisible();
  await expect(visitor.getByRole('heading', { name: 'Histórico de partidas e rating' })).toBeVisible();
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await visitor.goto(publicSite + '/jogadores?atleta=' + keeperId + '&temporada=2027');
  await expect(visitor.getByText('Partidas completas sem sofrer gols')).toBeVisible();
  await expect(visitor.getByText(/Gols sofridos por 60 minutos/)).toHaveCount(0);
  // A API não permite criar novas atuações parciais. Simule a resposta de um perfil legado.
  await visitor.route('**/api/public/season?season=2027', async route => {
    const response = await route.fetch();
    const data = await response.json();
    const keeper = data.players.find((p: Player) => p.id === keeperId).goalkeeper;
    Object.assign(keeper, { partialGames: 1, measuredMinutes: 90, average60: 2 });
    await route.fulfill({ response, json: data });
  });
  await visitor.reload();
  await expect(visitor.getByText('Gols sofridos por 60 minutos (90 min avaliados)')).toBeVisible();
  await visitorContext.close();
  const composition = liveMatch.planned;
  const legacyComposition = { ...composition, B: { ...composition.B, mode: 'fixed' as const,
    keeper: keeperId, players: [...composition.B.players, assistant.id] } };
  const goals = [
    { side: 'A', author: players[0]!.id, assist: players[1]!.id, own: false, concededBy: keeperId },
    { side: 'A', author: players[1]!.id, assist: null, own: false, concededBy: keeperId },
  ];
  const legacyResponse = await page.request.post(admin + '/api/admin/matches', { headers, data: {
    requestKey: randomUUID(), date: format === 5 ? '2027-03-02' : '2027-03-09', selected: liveMatch.selected, planned: composition,
    status: 'finalized', cancellation: '', result: { composition: legacyComposition, goals, score: { A: 2, B: 0 },
      keepers: [{ player: keeperId, side: 'B', full: true, minutes: 60 }],
      participants: (['A', 'B'] as Side[]).flatMap((side) => composition[side].players.map((player) => (
        { player, sides: player === assistant.id ? ['A', 'B'] : [side],
          reference: player === assistant.id ? 'B' : side, role: player === keeperId ? 'keeper' : 'line' }
      ))),
    },
  } });
  expect(legacyResponse.status()).toBe(201);
  const legacy = await legacyResponse.json() as Match;
  await page.reload();
  await page.getByRole('button', { name: new RegExp('#' + legacy.id + '\\b') }).click();
  const legacyKeeper = players.find((player) => player.id === keeperId)!;
  const legacyAssignment = page.getByLabel('efetivo - ' + legacyKeeper.name + ' · #' + keeperId, { exact: true });
  await legacyAssignment.selectOption('');
  await expect(conclude).toBeDisabled();
  await legacyAssignment.selectOption('B');
  await assistantAssignment.selectOption('A');
  await assistantAssignment.selectOption('AB');
  await expect(page.getByRole('combobox', { name: 'Time de referência' })).toHaveValue('B');
  const secondGoal = page.getByRole('group', { name: 'Gol 2', exact: true });
  await secondGoal.getByLabel('Assistência', { exact: true }).selectOption(String(players[0]!.id));
  await page.getByRole('button', { name: 'Concluir correção' }).click();
  await expect(page.getByText('Partida salva. Finalizada.', { exact: true })).toBeVisible();
  const corrected = await (await page.request.get(admin + '/api/admin/matches/' + legacy.id, { headers })).json() as Match;
  expect(corrected.result?.goals).toEqual([goals[0], { ...goals[1], assist: players[0]!.id }]);
  expect(corrected.result?.keepers).toEqual([{ side: 'B', player: keeperId, full: true, minutes: 60 }]);
  expect(corrected.result?.composition.B.keeper).toBe(keeperId);
  expect(corrected.result?.participants.find((participant) => participant.player === keeperId)?.role).toBe('keeper');
  expect(corrected.result?.participants.find((participant) => participant.player === assistant.id)?.reference).toBe('B');
  await exerciseDraw(page, info);
  let analyses = 0;
  page.on('request', request => { if (request.url() === admin + '/api/admin/calibration') analyses++; });
  await page.goto(admin + '/configuracoes');
  const panel = page.locator('.calibration-panel');
  await expect(panel.getByRole('button', { name: 'Analisar partidas' })).toBeVisible();
  expect(analyses).toBe(0);
  await panel.getByRole('button', { name: 'Analisar partidas' }).click();
  await expect(panel.getByText('Sorteio liberado', { exact: true })).toBeVisible();
  await expect(panel.getByRole('article')).toHaveCount(6);
  await expect(panel.getByRole('article').filter({ hasText: 'Simulações válidas' }).locator('strong')).toHaveText('100%');
  await panel.getByText('Erro de previsão e peso dos goleiros', { exact: true }).click();
  await expect(panel.locator('.calibration-scenarios li')).toHaveCount(5);
  await panel.screenshot({ path: info.outputPath('calibracao.png') });
  await panel.getByText(/Histórico de partidas e simulações/).click();
  await expect(panel.locator('.calibration-history li').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await test.step('Verificar goleiros, foco dos cards e persistência da escalação incompleta', () => exerciseCards(page, info));
  await test.step('Recuperar uma criação alterada e corrigir um rascunho antigo', () => exerciseRecovery(page, admin, liveMatch));
  await test.step('Proteger o placar e o cadastro durante edições simultâneas', () => exerciseConflicts(page, admin, liveMatch, plannedStarter));
  await test.step('Cancelar sem gravar uma correção incompleta', async () => {
    await page.goto(admin + '/partidas');
    await page.getByRole('button', { name: new RegExp(dateLabel) }).click();
    await page.getByLabel('Gols - Panelinha FC').fill('0');
    await expect(page.getByRole('button', { name: 'Concluir correção' })).toBeDisabled();
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'Cancelar partida' }).click();
    await expect(page.getByText('Partida salva. Cancelada.')).toBeVisible();
    const after = await (await page.request.get(admin + '/api/admin/matches/' + stored.id)).json() as Match;
    expect(after.result).toEqual(stored.result);
  });
});
