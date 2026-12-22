import { expect, type Page, type TestInfo } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Composition, Player, Side } from '../packages/shared/src/index';

export async function exerciseDraw(page: Page, info: TestInfo) {
  const admin = 'http://127.0.0.1:4174';
  const prefix = 'DRAW-' + info.project.name;
  const year = info.project.name === 'desktop' ? '2028' : '2029';
  const headers = { origin: admin };
  const players: Player[] = [];
  for (let i = 0; i < 12; i++) {
    const response = await page.request.post(admin + '/api/admin/players', { headers, data: {
      name: prefix + '-' + i, nickname: '', photo: '', positions: ['fixo'], hired: i === 0, active: true,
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
  await page.getByRole('button', { name: 'Gerar escalação' }).click();
  await expect(page.getByLabel('planejado - ' + locked.name + ' · #' + locked.id)).toHaveValue('A');
  await expect(page.getByText('5 jogadores · 1 reserva', { exact: true })).toHaveCount(2);
  const keeperMode = page.getByRole('group', { name: 'Gol - Time colete', exact: true }).getByLabel('Modalidade');
  await expect(keeperMode.locator('option')).toHaveText(['Goleiro fixo', 'Revezamento']);
  await expect(keeperMode).toHaveValue('fixed');
  const before = await Promise.all(players.map((player) => page.getByLabel('planejado - ' + player.name + ' · #' + player.id).inputValue()));
  await page.getByRole('button', { name: 'Nova combinação' }).click();
  await expect.poll(async () => Promise.all(players.map((player) => page.getByLabel('planejado - ' + player.name + ' · #' + player.id).inputValue()))).not.toEqual(before);
  await expect(page.getByLabel('planejado - ' + locked.name + ' · #' + locked.id)).toHaveValue('A');
  const moved = players[1]!;
  const assignment = page.getByLabel('planejado - ' + moved.name + ' · #' + moved.id);
  const original = await assignment.inputValue();
  const other = original === 'A' ? 'B' : 'A';
  const candidates = players.slice(2);
  const assignments = await Promise.all(candidates.map((player) => page.getByLabel('planejado - ' + player.name + ' · #' + player.id).inputValue()));
  const swap = candidates[assignments.indexOf(other)]!;
  await assignment.selectOption(other);
  await expect(assignment).toHaveValue(other);
  await page.getByLabel('planejado - ' + swap.name + ' · #' + swap.id).selectOption(original);
  await expect(page.getByText('Escalação incompleta', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirmar escalação' }).click();
  await expect(page.getByText('Partida salva. Confirmada.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}
