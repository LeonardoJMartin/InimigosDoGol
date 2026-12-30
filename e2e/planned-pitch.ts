import { expect, type Page, type TestInfo } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Player, Side } from '../packages/shared/src/index';
import { localOrigin, ports } from './origins';

const zones = { A: 'Time colete', B: 'Time sem colete', pool: 'Sem time' };

export const tile = (page: Page, player: Player) =>
  page.getByRole('button', { name: 'Mover ' + player.name + ' · #' + player.id, exact: true });

export async function moveTo(page: Page, player: Player, zone: Side | 'pool', afterDrag = false) {
  // O dnd-kit suprime cliques por 50 ms após soltar o card. Simule um novo gesto completo.
  await tile(page, player).click({ delay: afterDrag ? 75 : 0 });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: zones[zone], exact: true }).click();
  await expect(tile(page, player)).toHaveAttribute('data-zone', zone);
}

export function assignments(page: Page, players: Player[]) {
  return Promise.all(players.map((player) => tile(page, player).getAttribute('data-zone')));
}

export async function exerciseCards(page: Page, info: TestInfo) {
  const admin = localOrigin(ports.admin);
  const prefix = 'Cards-' + info.project.name;
  const players: Player[] = [];
  for (let index = 0; index < 12; index++) {
    const response = await page.request.post(admin + '/api/admin/players', { headers: { origin: admin },
      data: { requestKey: randomUUID(), name: prefix + '-' + index, nickname: '', active: true, hired: index < 2, photo: '', positions: [] } });
    expect(response.status()).toBe(201);
    players.push(await response.json() as Player);
  }
  await page.goto(admin + '/escalacao');
  await page.getByLabel('Data local').fill(info.project.name === 'desktop' ? '2027-06-01' : '2027-06-08');
  await page.getByLabel('Buscar na lista').fill(prefix);
  const checkbox = (player: Player) => page.getByRole('checkbox', { name: player.name + ' · #' + player.id, exact: true });
  for (const player of players) await checkbox(player).check();
  const first = players[0]!;
  const second = players[1]!;
  const last = players.at(-1)!;
  const dialog = page.getByRole('dialog');
  await moveTo(page, first, 'A');
  await tile(page, second).click();
  await expect(dialog.getByRole('button', { name: /Time colete/ })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(tile(page, second)).toBeFocused();
  await expect(tile(page, second)).toHaveAttribute('data-zone', 'pool');
  await moveTo(page, second, 'B');
  await expect(tile(page, second)).toHaveAccessibleDescription(/Time sem colete, Goleiro/);
  await tile(page, second).dragTo(page.getByRole('region', { name: 'Time colete', exact: true }), { steps: 12 });
  await expect(page.getByRole('alert').filter({ hasText: 'já tem um goleiro de aluguel' })).toBeVisible();
  await expect(tile(page, second)).toHaveAttribute('data-zone', 'B');
  await expect(tile(page, first)).toHaveAttribute('data-zone', 'A');
  await moveTo(page, first, 'pool', true);
  await expect(checkbox(first)).toBeChecked();
  await moveTo(page, first, 'A');
  await checkbox(first).uncheck();
  await expect(tile(page, first)).toHaveCount(0);
  await checkbox(first).check();
  await expect(tile(page, first)).toHaveAttribute('data-zone', 'pool');
  await page.setViewportSize({ width: 340, height: 420 });
  await tile(page, last).scrollIntoViewIfNeeded();
  await tile(page, last).press('Space');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Time colete' }).press('Enter');
  await expect(tile(page, last)).toHaveAttribute('data-zone', 'A');
  await expect(tile(page, last)).toBeFocused();
  await expect(tile(page, last)).toBeInViewport();
  await expect(tile(page, last)).toHaveAccessibleDescription(/Time colete, Linha/);
  await expect(page.getByRole('status').filter({ hasText: last.name })).toHaveText(last.name + ' · #' + last.id + ' · Time colete');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Salvar preparação', exact: true }).click();
  await expect(page.getByText('Partida salva. Em preparação.', { exact: true })).toBeVisible();
  await expect(tile(page, first)).toHaveAttribute('data-zone', 'pool');
  await expect(tile(page, second)).toHaveAttribute('data-zone', 'B');
  await expect(tile(page, last)).toHaveAttribute('data-zone', 'A');
}
