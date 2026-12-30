import { expect, type Page, type TestInfo } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Composition, Match, Player, Side } from '../packages/shared/src/index';
import { localOrigin, ports } from './origins';
import { assignments, moveTo, tile } from './planned-pitch';

export async function exerciseDraw(page: Page, info: TestInfo) {
  const admin = localOrigin(ports.admin);
  const prefix = 'DRAW-' + info.project.name;
  const year = info.project.name === 'desktop' ? '2028' : '2029';
  const headers = { origin: admin };
  const players: Player[] = [];
  for (let i = 0; i < 12; i++) {
    const response = await page.request.post(admin + '/api/admin/players', { headers, data: {
      requestKey: randomUUID(), name: prefix + '-' + i, nickname: '', photo: '', positions: ['fixo'], hired: i === 0, active: true,
    } });
    expect(response.status()).toBe(201);
    players.push(await response.json() as Player);
  }
  const selected = players.map((player) => player.id);
  const composition: Composition = { format: 5, A: { players: selected.slice(0, 6), mode: 'hired', keeper: selected[0]! },
    B: { players: selected.slice(6), mode: 'rotation', keeper: null } };
  for (let i = 1; i <= 10; i++) {
    const response = await page.request.post(admin + '/api/admin/matches', { headers, data: {
      requestKey: randomUUID(), date: year + '-01-' + String(i).padStart(2, '0'), selected, planned: composition, status: 'finalized', cancellation: '',
      result: { composition, participants: (['A', 'B'] as Side[]).flatMap((side) => composition[side].players.map((player) =>
        ({ player, reference: side, sides: [side], role: composition[side].keeper === player ? 'keeper' : 'line' }))),
      score: { A: 0, B: 0 }, goals: [], keepers: [] },
    } });
    expect(response.status()).toBe(201);
  }
  await page.goto(admin + '/escalacao');
  await page.getByLabel('Data local').fill(year + '-02-01');
  await page.getByLabel('Buscar na lista').fill(prefix);
  for (const player of players) await page.getByLabel(player.name + ' · #' + player.id, { exact: true }).check();
  await page.getByText('Bloquear jogadores em um time', { exact: true }).click();
  const locked = players[0]!;
  await page.locator('details').filter({ hasText: 'Bloquear jogadores em um time' }).getByLabel(locked.name + ' · #' + locked.id).selectOption('A');
  // Interrompa a primeira resposta para editar o formulário antes da sugestão chegar.
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  const started = page.waitForRequest('**/api/admin/draw');
  await page.route('**/api/admin/draw', async (route) => {
    const response = await route.fetch();
    await delayed;
    await route.fulfill({ response });
  }, { times: 1 });
  await page.getByRole('button', { name: 'Gerar escalação' }).click();
  await started;
  await page.getByLabel('Data local').fill(year + '-02-02');
  await page.getByLabel('Data local').fill(year + '-02-01');
  release();
  await expect(page.getByRole('button', { name: 'Gerar escalação' })).toBeEnabled();
  await expect(page.getByText('Combinações vistas nesta rodada: 0.', { exact: false })).toBeVisible();
  await expect(page.locator('.pitch-player')).toHaveCount(0);
  await page.getByRole('button', { name: 'Gerar escalação' }).click();
  await expect(tile(page, locked)).toHaveAttribute('data-zone', 'A');
  await expect(page.getByText('5 jogadores · 1 reserva', { exact: true })).toHaveCount(2);
  const keeperMode = page.getByRole('group', { name: 'Gol - Time colete', exact: true }).getByLabel('Modalidade');
  const keeper = page.getByRole('group', { name: 'Gol - Time colete', exact: true }).getByRole('combobox', { name: 'Goleiro', exact: true });
  await expect(keeperMode.locator('option')).toHaveText(['Goleiro fixo', 'Goleiro de aluguel', 'Revezamento']);
  await expect(keeperMode).toHaveValue('hired');
  await expect(keeperMode).toBeDisabled();
  await expect(keeper).toBeDisabled();
  await moveTo(page, locked, 'pool');
  await expect(keeper).toHaveValue('');
  await moveTo(page, locked, 'A');
  await expect(keeper).toHaveValue(String(locked.id));
  const before = await assignments(page, players);
  await page.getByRole('button', { name: 'Nova combinação' }).click();
  await expect.poll(() => assignments(page, players)).not.toEqual(before);
  await expect(page.getByText('Combinações vistas nesta rodada: 2.', { exact: false })).toBeVisible();
  const second = await assignments(page, players);
  const automatic = page.getByLabel('Distribuir automaticamente os goleiros de aluguel disponíveis');
  await automatic.uncheck();
  await page.getByRole('button', { name: 'Salvar preparação', exact: true }).click();
  await expect(page.getByText('Partida salva. Em preparação.', { exact: true })).toBeVisible();
  await expect(automatic).not.toBeChecked();
  await expect(page.getByText('Combinações vistas nesta rodada: 2.', { exact: false })).toBeVisible();
  await expect(page.locator('details').filter({ hasText: 'Bloquear jogadores em um time' })
    .getByLabel(locked.name + ' · #' + locked.id)).toHaveValue('A');
  await page.getByRole('button', { name: 'Nova combinação' }).click();
  await expect(page.getByText('Combinações vistas nesta rodada: 3.', { exact: false })).toBeVisible();
  await expect(tile(page, locked)).toHaveAttribute('data-zone', 'A');
  const assignedSides = await assignments(page, players);
  expect(assignedSides).not.toEqual(before);
  expect(assignedSides).not.toEqual(second);
  const teamA = players.filter((_, index) => assignedSides[index] === 'A');
  const excluded = teamA.find((player) => player.id !== locked.id)!;
  const positions = page.getByText('Indicar posições no time', { exact: true });
  const excludedPosition = page.getByRole('group', { name: 'Posições - Time colete', exact: true })
    .getByRole('combobox', { name: excluded.name + ' · #' + excluded.id, exact: true });
  await positions.click();
  await excludedPosition.selectOption('pivô');
  const excludedRoster = page.getByRole('checkbox', { name: excluded.name + ' · #' + excluded.id, exact: true });
  await excludedRoster.uncheck();
  const locks = page.locator('details').filter({ hasText: 'Bloquear jogadores em um time' });
  await expect(page.getByRole('button', { name: 'Gerar escalação' })).toBeEnabled();
  if ((await locks.getAttribute('open')) === null) await locks.getByText('Bloquear jogadores em um time', { exact: true }).click();
  for (const [index, player] of players.entries()) {
    if (player.id !== excluded.id) {
      await locks.getByLabel(player.name + ' · #' + player.id).selectOption(assignedSides[index]!);
    }
  }
  await page.getByRole('button', { name: 'Gerar escalação' }).click();
  await expect(positions.locator('..')).not.toHaveAttribute('open', '');
  await expect(page.getByText('Combinações vistas nesta rodada: 1.', { exact: false })).toBeVisible();
  await excludedRoster.check();
  await moveTo(page, excluded, 'A');
  const markers = page.locator('.pitch-team').filter({ has: page.getByRole('heading', { name: 'Time colete', exact: true }) })
    .locator('.pitch-player strong');
  await expect(markers).toHaveText([...teamA.filter((player) => player.id !== excluded.id), excluded].map((player) => player.name));
  await positions.click();
  await expect(excludedPosition).toHaveValue('');
  const moved = players[1]!;
  const original = (await tile(page, moved).getAttribute('data-zone')) as Side;
  const other = original === 'A' ? 'B' : 'A';
  const candidates = players.slice(2);
  const swap = candidates[(await assignments(page, candidates)).indexOf(other)]!;
  await moveTo(page, moved, other);
  await moveTo(page, swap, original);
  await expect(keeperMode).toBeDisabled();
  await moveTo(page, locked, 'pool');
  await expect(keeper).toHaveValue('');
  await moveTo(page, locked, 'A');
  await expect(keeper).toHaveValue(String(locked.id));
  await expect(page.getByText('Escalação incompleta', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirmar escalação' }).click();
  await expect(page.getByText('Partida salva. Confirmada.', { exact: true })).toBeVisible();
  const matches = await (await page.request.get(admin + '/api/admin/matches', { headers })).json() as Match[];
  expect(matches.find((match) => match.date === year + '-02-01' && match.selected.includes(locked.id))?.planned.A)
    .toMatchObject({ mode: 'hired', keeper: locked.id });
  await page.getByRole('button', { name: 'Registrar resultado (inclusive retroativo)' }).click();
  await expect(page.getByLabel('efetivo - ' + locked.name + ' · #' + locked.id).locator('option[value="AB"]')).toHaveCount(0);
  await expect(page.getByLabel('Função predominante')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Adicionar atuação no gol' })).toHaveCount(0);
  const date = page.getByLabel('Data local');
  const totals = page.locator('.strength-panel strong');
  const unavailable = page.getByRole('button', { name: 'Sorteio inteligente indisponível' });
  await expect(totals).toHaveCount(6);
  await expect(totals.filter({ hasText: 'Indisponível' })).toHaveCount(0);
  // Parta de uma prévia já exibida. Uma nova consulta válida limparia os valores
  // e esconderia a regressão ao apagar a data.
  for (const invalid of ['', '2026-12-31']) {
    await date.fill(invalid);
    await expect(totals.filter({ hasText: 'Indisponível' })).toHaveCount(6);
    await expect(unavailable).toBeDisabled();
    await date.fill(year + '-02-01');
    await expect(page.getByRole('button', { name: 'Gerar escalação' })).toBeEnabled();
    await expect(totals.filter({ hasText: 'Indisponível' })).toHaveCount(0);
  }
  let resume!: () => void;
  const paused = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/api/admin/preview', async route => {
    const response = await route.fetch();
    await paused;
    await route.fulfill({ response });
  }, { times: 2 });
  const pendingPreview = page.waitForRequest('**/api/admin/preview');
  await date.fill(year + '-02-03');
  await pendingPreview;
  await date.fill('');
  resume();
  await expect(totals.filter({ hasText: 'Indisponível' })).toHaveCount(6);
  await expect(unavailable).toBeDisabled();
  await date.fill(year + '-02-01');
  await expect(page.getByRole('button', { name: 'Gerar escalação' })).toBeEnabled();
  await expect(totals.filter({ hasText: 'Indisponível' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}
