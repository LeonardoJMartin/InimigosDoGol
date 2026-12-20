import { expect, test } from '@playwright/test';
import type { Player } from '../packages/shared/src/index';
import { exerciseDraw } from './draw-flow';

test('gestão completa escalação, finalização, correção e sorteio inteligente', async ({ page }, info) => {
  test.setTimeout(90_000);
  const admin = 'http://127.0.0.1:4174';
  const prefix = 'QA-' + info.project.name;
  const format = info.project.name === 'desktop' ? 5 : 4;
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
  for (let i = 2; i <= participantCount; i++) {
    const response = await page.request.post(admin + '/api/admin/players', { headers, data: {
      name: prefix + '-' + i, nickname: '', photo: '', positions: [], hired: false, active: true,
    } });
    expect(response.status()).toBe(201);
  }
  const response = await page.request.get(admin + '/api/admin/players', { headers });
  const players: Player[] = (await response.json() as Player[]).filter((p) => p.name.startsWith(prefix)).sort((a, b) => a.name.localeCompare(b.name));
  expect(players).toHaveLength(participantCount);
  await page.getByRole('navigation', { name: 'Navegação administrativa' }).getByRole('link', { name: 'Escalação' }).click();
  await page.getByLabel('Data local').fill(info.project.name === 'desktop' ? '2027-01-05' : '2027-01-12');
  await page.getByLabel('Buscar na lista').fill(prefix);
  for (const player of players) await page.getByLabel(player.name + ' · #' + player.id, { exact: true }).check();
  await page.getByLabel('Formato planejado').selectOption(String(format));
  for (let i = 0; i < players.length; i++) {
    const player = players[i]!;
    await page.getByLabel('planejado - ' + player.name + ' · #' + player.id).selectOption(i < format + 1 ? 'A' : 'B');
  }
  await expect(page.getByText((format + 1) + ' atletas · 1 em rodízio')).toBeVisible();
  await page.getByText('Como os times são calculados?', { exact: true }).click();
  await expect(page.getByText('75% × média', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar escalação' }).click();
  await expect(page.getByText('Partida salva. Confirmada.', { exact: true })).toBeVisible();
  const visitorContext = await page.context().browser()!.newContext({ viewport: page.viewportSize()! });
  const visitor = await visitorContext.newPage();
  await visitor.goto('http://127.0.0.1:4173/escalacao');
  await expect(visitor.getByText(prefix + '-1', { exact: true })).toBeVisible();
  await visitor.getByText('Como os times são calculados?', { exact: true }).first().click();
  await expect(visitor.getByText('75% × média', { exact: false }).first()).toBeVisible();
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Registrar resultado (inclusive retroativo)' }).click();
  await page.getByRole('button', { name: 'Finalizar partida' }).click();
  await expect(page.getByText('Partida salva. Finalizada.', { exact: true })).toBeVisible();
  await page.getByLabel('Gols equipe A').fill('1');
  await page.getByRole('button', { name: 'Adicionar gol' }).click();
  await page.getByLabel('Autor', { exact: true }).selectOption(String(players[0]!.id));
  await page.getByRole('button', { name: 'Concluir correção' }).click();
  await expect(page.getByText('Partida salva. Finalizada.', { exact: true })).toBeVisible();
  const dateLabel = info.project.name === 'desktop' ? '05/01/2027' : '12/01/2027';
  await expect(page.getByRole('button', { name: new RegExp(dateLabel) }).getByText('Placar 1 × 0', { exact: true })).toBeVisible();
  await page.getByText('Ratings históricos', { exact: true }).click();
  await expect(page.getByText('Recalculado em', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await visitor.goto('http://127.0.0.1:4173/partidas');
  await expect(visitor.getByRole('heading', { name: dateLabel })).toBeVisible();
  await expect(visitor.getByText('1 × 0', { exact: true }).first()).toBeVisible();
  await visitor.goto('http://127.0.0.1:4173/ranking');
  await visitor.getByLabel('Classificação por').selectOption('goals');
  await visitor.getByRole('link', { name: prefix + '-1', exact: true }).click();
  await expect(visitor.getByRole('heading', { name: prefix + '-1', exact: true })).toBeVisible();
  await visitor.getByText('Como o rating é calculado?', { exact: true }).click();
  await expect(visitor.getByText('Modelo 1.1.0', { exact: false })).toBeVisible();
  await expect(visitor.getByText('50 + 50 × saldo da equipe ÷ 5', { exact: false })).toBeVisible();
  await expect(visitor.getByRole('heading', { name: 'Histórico de partidas e rating' })).toBeVisible();
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await visitorContext.close();
  await exerciseDraw(page, info);
});
