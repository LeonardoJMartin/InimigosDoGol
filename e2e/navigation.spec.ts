import { expect, test } from '@playwright/test';

const publicUrl = 'http://127.0.0.1:4173';
const adminUrl = 'http://127.0.0.1:4174';

test('navegação pública, rota direta e troféus ocultos', async ({ page }) => {
  await page.goto(publicUrl);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('A nossa temporada');
  await expect(page).toHaveTitle('Inimigos do Gol');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Ir para o conteúdo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  const navigation = page.getByRole('navigation', { name: 'Navegação pública' });
  await expect(navigation.getByRole('link', { name: 'Troféus' })).toHaveCount(0);
  await expect(navigation.getByRole('link', { name: 'Configurações' })).toHaveCount(0);
  await navigation.getByRole('link', { name: 'Ranking' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ranking');
  await expect(page).toHaveTitle('Ranking | Inimigos do Gol');
  await expect(page.getByRole('main')).toBeFocused();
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

test('navegação de gestão e API na mesma origem', async ({ page }) => {
  await page.goto(adminUrl);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Acesso à gestão');
  await page.getByLabel('E-mail').fill('qa@example.test');
  await page.getByLabel('Senha').fill('local-e2e-password-2027');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gestão do futebol');
  await expect(page).toHaveTitle('Gestão | Inimigos do Gol');
  const navigation = page.getByRole('navigation', { name: 'Navegação administrativa' });
  await navigation.getByRole('link', { name: 'Jogadores' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jogadores');
  await expect(page).toHaveTitle('Jogadores | Gestão | Inimigos do Gol');
  await expect(page.getByRole('main')).toBeFocused();
  await navigation.getByRole('link', { name: 'Troféus' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Troféus');
  await expect(page.getByRole('heading', { name: 'Área em preparação' })).toBeVisible();
  const health = await page.request.get(`${adminUrl}/api/health`);
  expect(await health.json()).toEqual({ status: 'ok' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('os dois pontos de entrada funcionam no servidor de desenvolvimento', async ({ page }) => {
  await page.goto('http://127.0.0.1:4183');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('A nossa temporada');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto('http://127.0.0.1:4184');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Acesso à gestão');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
