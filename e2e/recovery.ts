import { expect, type Page } from '@playwright/test';
import type { Match, Result } from '../packages/shared/src/index';

export async function exerciseRecovery(page: Page, admin: string, source: Match) {
  const url = admin + '/api/admin/matches';
  await Promise.all([page.waitForResponse(url), page.goto(admin + '/partidas')]);
  await page.getByLabel('Data local').fill('2029-03-0' + source.planned.format);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const save = button('Salvar preparação');
  const reason = page.getByLabel('Motivo (opcional)');
  const reopen = button('Reabrir partida salva');
  const composition = source.planned;
  let endpoint = '';

  // Outra tela edita o rascunho antes de a primeira perceber que perdeu a resposta.
  await page.route(url, async (route) => {
    const created = await route.fetch();
    expect(created.status()).toBe(201);
    const match = await created.json() as Match;
    endpoint = url + '/' + match.id;
    const remote = await page.request.put(endpoint, { headers: { origin: admin }, data: {
      ...route.request().postDataJSON(), revision: match.revision, selected: source.selected,
      planned: composition, cancellation: 'Outra tela',
    } });
    expect(remote.status()).toBe(200);
    await route.fulfill({ status: 503, json: { message: 'Resposta interrompida.' } });
  }, { times: 1 });
  await save.click();
  await expect(page.getByText('Resposta interrompida.')).toBeVisible();
  await reason.fill('Edição local');
  await save.click();
  await expect(page.getByRole('alert').filter({ hasText: 'foi alterada após a criação' })).toBeVisible();
  await expect(reason).toHaveValue('Edição local');
  await expect(save).toBeDisabled();
  await expect(button('Confirmar escalação')).toBeDisabled();
  await expect(button('Cancelar partida')).toBeDisabled();
  page.once('dialog', (dialog) => dialog.dismiss());
  await reopen.click();
  await expect(save).toBeDisabled();
  await expect(reason).toHaveValue('Edição local');

  // Simula na leitura uma atuação em branco que a API atual já não permite criar.
  const result: Result = { composition, score: { A: 1, B: 0 }, goals: [],
    participants: (['A', 'B'] as const).flatMap((side) => composition[side].players.map((player) => ({
      player, reference: side, sides: [side], role: 'line' as const,
    }))),
    counts: [{ side: 'A', player: composition.A.players[0]!, goals: 1, assists: 0, ownGoals: 0 }],
    keepers: [{ side: 'A', player: 0, full: false, minutes: null }],
  };
  await page.route(endpoint, async (route) => {
    const match = await (await route.fetch()).json() as Match;
    await route.fulfill({ json: { ...match, result } });
  }, { times: 1 });
  page.once('dialog', (dialog) => dialog.accept());
  await reopen.click();
  await expect(reason).toHaveValue('Outra tela');
  await expect(save).toBeEnabled();
  const finish = button('Finalizar partida');
  const remove = button('Remover atuação provisória');
  await expect(finish).toBeDisabled();
  page.once('dialog', (dialog) => dialog.dismiss());
  await remove.click();
  await expect(finish).toBeDisabled();
  page.once('dialog', (dialog) => dialog.accept());
  await remove.click();
  await expect(finish).toBeEnabled();
  await save.click();
  await expect(page.getByText(/^Partida salva\./)).toBeVisible();
  const stored = await (await page.request.get(endpoint)).json() as Match;
  expect(stored.result).toMatchObject({ score: result.score, counts: result.counts, keepers: [] });
}
