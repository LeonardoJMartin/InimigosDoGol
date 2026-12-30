import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Match, Player, Result } from '../packages/shared/src/index';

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

  // A API não cria mais períodos parciais. Simule a leitura de um resultado
  // histórico já reaberto em preparação e confira o envio após desfazer a data.
  const keeper = composition.B.players[0]!;
  const legacy: Result = { ...result, counts: undefined,
    goals: [{ side: 'A', author: composition.A.players[0]!, assist: null, own: false, concededBy: keeper }],
    keepers: [{ side: 'B', player: keeper, full: false, minutes: 30 }] };
  await page.route(endpoint, (route) => route.fulfill({ json: { ...stored, result: legacy,
    historicalLineups: { planned: composition, effective: composition } } }), { times: 1 });
  page.once('dialog', (dialog) => dialog.accept());
  await reopen.click();
  const date = page.getByLabel('Data local');
  for (const value of ['2029-04-01', stored.date]) {
    await date.fill(value);
    await expect(page.getByText(/conserva as atuações parciais/)).toBeVisible();
    await expect(remove).toHaveCount(0);
    await expect(page.getByLabel('Goleiro que sofreu o gol')).toBeDisabled();
    await expect(page.getByLabel('Time beneficiado')).toBeDisabled();
    await expect(button('Remover gol')).toBeDisabled();
  }
  await button('Adicionar gol').click();
  const extra = page.getByRole('group', { name: 'Gol 2', exact: true });
  await extra.getByLabel('Goleiro que sofreu o gol').selectOption(String(keeper));
  await expect(extra.getByLabel('Goleiro que sofreu o gol')).toBeEnabled();
  await extra.getByRole('button', { name: 'Remover gol' }).click();
  await expect(button('Remover gol')).toBeDisabled();
  await page.route(endpoint, (route) => route.fulfill({ json: { ...stored, status: 'finalized', result: legacy } }), { times: 1 });
  const sent = page.waitForRequest((request) => request.url() === endpoint && request.method() === 'PUT');
  await finish.click();
  expect((await sent).postDataJSON()).toMatchObject({ date: stored.date, status: 'finalized',
    result: { keepers: legacy.keepers, goals: legacy.goals } });
  await expect(page.getByText('Partida salva. Finalizada.', { exact: true })).toBeVisible();
}

export async function exerciseConflicts(page: Page, admin: string, source: Match, player: Player) {
  const headers = { origin: admin };
  const api = admin + '/api/admin';
  const created = await page.request.post(api + '/matches', { headers, data: {
    requestKey: randomUUID(), date: '2029-10-01', status: 'confirmed', planned: source.planned,
    selected: source.selected, cancellation: '', result: null,
  } });
  expect(created.status()).toBe(201);
  const match = await created.json() as Match;
  const endpoint = api + '/matches/' + match.id;
  let liveRevision = 0;
  const goal = () => page.request.post(api + '/live/' + match.id, { headers, data: {
    actionId: randomUUID(), liveRevision: liveRevision++, revision: match.revision, side: 'A', player: player.id, field: 'goals', delta: 1,
  } });
  expect((await goal()).status()).toBe(200);
  await page.goto(admin + '/partidas');
  await page.getByRole('button', { name: new RegExp('#' + match.id + '\\b') }).click();
  const selected = page.getByLabel(player.name + ' · #' + player.id, { exact: true });
  const save = page.getByRole('button', { name: 'Salvar preparação', exact: true });
  await selected.uncheck();
  await save.click();
  await expect(page.getByRole('alert').filter({ hasText: 'tem lançamentos' })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Reabrir partida salva' }).click();
  await expect(selected).toBeChecked();
  const date = page.getByLabel('Data local');
  await date.fill('2029-10-02');
  await page.getByLabel(/Limpar o placar ao vivo/).check();
  // Outro administrador lança um gol após a leitura que gera a confirmação.
  const confirm = page.waitForEvent('dialog').then(async (dialog) => {
    expect((await goal()).status()).toBe(200);
    await dialog.accept();
    return dialog.message();
  });
  await save.click();
  expect(await confirm).toContain('1 × 0');
  await expect(page.getByRole('alert').filter({ hasText: 'O placar ao vivo mudou' })).toBeVisible();
  expect(await (await page.request.get(endpoint)).json()).toMatchObject({ date: match.date, liveCounts: [{ goals: 2 }] });

  let release!: () => void;
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  await page.route(endpoint, async (route) => {
    if (route.request().method() === 'PUT') await delayed;
    await route.continue();
  }, { times: 2 });
  const started = page.waitForRequest((req) => req.url() === endpoint && req.method() === 'PUT');
  const retry = page.waitForEvent('dialog').then(async (dialog) => { await dialog.accept(); return dialog.message(); });
  await save.click();
  expect(await retry).toContain('2 × 0');
  await started;
  try {
    await expect(date).toBeDisabled();
    await expect(selected).toBeDisabled();
    await expect(page.locator('.match-editor fieldset[inert]')).toHaveCount(1);
  } finally { release(); }
  await expect(page.getByText('Partida salva. Em preparação.', { exact: true })).toBeVisible();
  await expect(date).toBeEnabled();
  expect(await (await page.request.get(endpoint)).json()).toMatchObject({ date: '2029-10-02', liveCounts: [] });

  const guest = await (await page.request.post(api + '/players', { headers, data: {
    requestKey: randomUUID(), name: 'Convidado ' + match.id, nickname: '', positions: [], photo: '', active: true, hired: false,
  } })).json() as Player;
  const draft = await (await page.request.get(endpoint)).json() as Match;
  const { date: savedDate, planned, selected: rosterIds, revision: currentRevision } = draft;
  const remote = await page.request.put(endpoint, { headers, data: {
    date: savedDate, status: 'draft', selected: [...rosterIds, guest.id], result: null, cancellation: '',
    planned: { ...planned, B: { ...planned.B, players: [...planned.B.players, guest.id] } }, revision: currentRevision,
  } });
  expect(remote.status()).toBe(200);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Reabrir partida salva' }).click();
  const guestCard = page.locator('.planned-board [data-player="' + guest.id + '"]');
  await expect(guestCard).toContainText(guest.name);
  await expect(guestCard).toContainText('Reserva');
  await page.getByText('Escolher reservas e titulares', { exact: true }).click();
  const reserve = page.getByRole('combobox', { name: 'Reserva 1 · Time sem colete (planejado)', exact: true });
  const starter = planned.B.players.find(id => id !== planned.B.keeper)!;
  await reserve.selectOption(String(starter));
  await expect(guestCard).not.toContainText('Reserva');
  await save.click();
  await expect(page.getByText('Partida salva. Em preparação.', { exact: true })).toBeVisible();
  const swapped = await (await page.request.get(endpoint)).json() as Match;
  expect(swapped.planned.B.players.at(-1)).toBe(starter);
  expect(swapped.planned.B.keeper).toBe(planned.B.keeper);

  const original = { date: savedDate, planned, selected: rosterIds, result: null, cancellation: '' };
  const confirmed = await (await page.request.put(endpoint, { headers,
    data: { ...original, status: 'confirmed', revision: swapped.revision } })).json() as Match;
  expect(confirmed.status).toBe('confirmed');
  expect((await page.request.post(api + '/live/' + match.id, { headers, data: {
    actionId: randomUUID(), liveRevision: confirmed.liveRevision, revision: confirmed.revision,
    side: 'A', player: player.id, field: 'goals', delta: 1,
  } })).status()).toBe(200);
  expect((await page.request.put(endpoint, { headers,
    data: { ...original, status: 'draft', revision: confirmed.revision } })).status()).toBe(200);

  await page.goto(admin + '/jogadores');
  await page.getByLabel('Buscar jogador').fill('#' + player.id);
  await page.locator('.record').filter({ hasText: player.name + ' · #' + player.id }).getByText('Editar').click();
  await page.getByLabel('Apelido').fill('Edição local');
  const { name, positions, hired, revision } = player;
  const url = api + '/players/' + player.id;
  expect((await page.request.put(url, { headers, data: { name, positions, hired, revision, active: false, nickname: '' } })).status()).toBe(200);
  const savePlayer = page.getByRole('button', { name: 'Salvar jogador' });
  await savePlayer.click();
  await expect(page.getByRole('alert').filter({ hasText: 'O jogador foi alterado' })).toBeVisible();
  await expect(page.getByLabel('Apelido')).toHaveValue('Edição local');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Reabrir cadastro salvo' }).click();
  await expect(page.getByLabel('Ativo', { exact: true })).not.toBeChecked();
  await page.getByLabel('Apelido').fill('Edição revisada');
  await savePlayer.click();
  await expect(page.getByText(name + ' (Edição revisada) · #' + player.id, { exact: true })).toBeVisible();
  const roster = await (await page.request.get(api + '/players')).json() as Player[];
  expect(roster.find((p) => p.id === player.id)).toMatchObject({ nickname: 'Edição revisada', active: false, revision: revision + 2 });
  await page.goto(admin + '/partidas');
  await page.getByRole('button', { name: new RegExp('#' + match.id + '\\b') }).click();
  const correction = page.getByText('Corrigir placar em preparação', { exact: true });
  await correction.click();
  await expect(page.getByRole('button', { name: /Aumentar gols/ })).toHaveCount(0);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Diminuir gols de Edição revisada (Time colete)', exact: true }).click();
  await expect(page.getByText('Contador corrigido.', { exact: true })).toBeVisible();
  await expect(correction).toHaveCount(0);
  const inactive = page.getByLabel(player.name + ' (Edição revisada) · #' + player.id + ' (inativo)', { exact: true });
  await expect(inactive).toBeChecked();
  await inactive.click();
  await expect(inactive).toHaveCount(0);
  await save.click();
  await expect(page.getByText('Partida salva. Em preparação.', { exact: true })).toBeVisible();
  const corrected = await (await page.request.get(endpoint)).json() as Match;
  expect(corrected.liveCounts).toEqual([]);
  expect(corrected.selected).not.toContain(player.id);
}
