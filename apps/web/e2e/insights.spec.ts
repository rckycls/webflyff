// 2026-12-25: the Economy and Reports tabs, an account's history, the backups list and a send to many, against the
// demo server (made-up data in memory), logged in by login.setup.ts.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEMO_USER } from './codes';

const section = (page: Page, name: string) => page.locator(`section[aria-label="${name}"]`);

async function openTab(page: Page, name: string) {
  const menu = page.locator('.menu');
  if (await menu.isVisible()) {
    await menu.click();
    await expect(page.locator('body')).toHaveClass(/menu-open/);
  }
  const button = page.locator('.tabs').getByRole('button', { name, exact: true });
  await button.scrollIntoViewIfNeeded();
  await button.click();
  await expect(section(page, name)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  page.on('dialog', (dialog) => { throw new Error(`unexpected dialog: ${dialog.message()}`); });
  await page.goto('/');
  await expect(page.locator('.who')).toHaveText(DEMO_USER);
});

test('the Economy tab shows the penya, who gained the most, and who has an item', async ({ page }) => {
  await openTab(page, 'Economy');
  const economy = section(page, 'Economy');
  await expect(economy.locator('.stat').first()).toContainText('All penya');
  await expect(economy.getByText(/^Since /).first()).toBeVisible();   // 2026-12-28: the Red Chips card has its own
  await expect(economy.locator('.card', { hasText: 'Gained the most' }).getByRole('row')).not.toHaveCount(0);
  await economy.getByPlaceholder('Name or id of an item').fill('cap');
  await economy.getByRole('button', { name: 'Vagrant Cap (id 500)' }).click();
  await economy.getByRole('button', { name: 'Find who has it' }).click();
  await expect(economy.locator('.chosen').last()).toHaveText(/^60 × Vagrant Cap in the game, with 3 holders/);
  await expect(economy.getByRole('row').filter({ hasText: 'Hero' }).filter({ hasText: 'bag' })).toContainText('43');
});

// 2026-12-28 (owner: "include the Perins and Redchip in Watch log and Economy")
test('the Economy tab counts Perins and Red Chips, and the Watch finds them in a gain and in a trade', async ({ page }) => {
  await openTab(page, 'Economy');
  const economy = section(page, 'Economy');
  await expect(economy.locator('.stat', { hasText: 'Perins' }).first().locator('strong')).toHaveAttribute('title', /^[\d,]+ Perins, worth [\d,]+ penya$/);
  await expect(economy.locator('.stat', { hasText: 'Red Chips' }).locator('strong')).toHaveAttribute('title', /^[\d,]+ Red Chips$/);
  await expect(economy.locator('.stat', { hasText: 'Penya and Perins' })).toBeVisible();
  const richest = economy.locator('.card', { hasText: 'Richest characters' });
  await expect(richest.getByRole('columnheader')).toHaveText(['Name', 'Account', 'Lv', 'Rank', 'Penya', 'Perins', 'Together', 'Red Chips']);
  await expect(economy.locator('.card', { hasText: 'Gained the most' }).first().locator('.sub')).toContainText('Perins counted as 100,000,000 penya each');
  const chips = economy.locator('.card').filter({ has: page.getByRole('heading', { name: 'Red Chips', exact: true }) });
  await expect(chips.getByRole('cell', { name: '+1,200' }).first()).toBeVisible();

  await openTab(page, 'Watch');
  const watch = section(page, 'Watch');
  await expect(watch.locator('.finding', { hasText: 'gave 200,000,000 penya, 12 Perins (1,200,000,000 penya) and 2,500 Red Chips to Hero in one trade and got back 1 kind of item.' })).toBeVisible();
  await expect(watch.locator('.finding', { hasText: /gained 1,200 Red Chips since the day before/ }).first()).toBeVisible();
  await expect(watch.locator('.finding', { hasText: /That counts his Perins as 100,000,000 penya each/ }).first()).toBeVisible();
  await expect(watch.getByLabel('A character gains this many Red Chips in a day')).toHaveValue('1000');
  await expect(watch.getByLabel('Red Chips given in one trade')).toHaveValue('1000');
});

test('2026-12-25 (diagnostics): the Health tab shows why players dropped, the frame rate and the bad endings', async ({ page }) => {
  await openTab(page, 'Health');
  const health = section(page, 'Health');
  await expect(health.getByText(/^8 reports from 2 game pages, 2 accounts/)).toBeVisible();
  const drops = health.locator('.card', { hasText: 'Why players dropped' });
  await expect(drops.getByRole('row').filter({ hasText: 'The connection to the game was lost.' })).toContainText('1');
  await expect(drops).toContainText('1 came back by themselves, in about 4.2 s.');
  await expect(drops.getByRole('row').filter({ hasText: 'The world server did not answer.' })).toHaveCount(1);
  await expect(health.locator('.card', { hasText: 'Frame rate by graphics step' }).getByRole('row').filter({ hasText: 'Balanced' })).toContainText('30');
  await expect(health.locator('.card', { hasText: 'By graphics chip' }).getByRole('row').filter({ hasText: 'Mali-G52' })).toBeVisible();
  // a report's text is shown as text, never as markup
  await expect(health.locator('.card', { hasText: 'Errors' })).toContainText('<b>markup stays text</b>');
  await health.getByLabel('Time range').selectOption('168');
  await expect(health.getByText(/^8 reports from 2 game pages/)).toBeVisible();
});

test('the Reports tab draws its charts', async ({ page }) => {
  await openTab(page, 'Reports');
  const reports = section(page, 'Reports');
  await expect(reports.locator('.card', { hasText: 'When players log in' }).locator('rect.bars-bar')).toHaveCount(24);
  // the Support / VIP chart has bars only once a request was approved
  for (const title of ['Most players online', 'Accounts that played', 'New accounts']) {
    await expect(reports.locator('.card', { hasText: title }).locator('svg.bars')).toBeVisible();
  }
  await expect(reports.locator('.card', { hasText: 'Support / VIP by month' })).toBeVisible();
});

test('an account shows its history when asked, and Status lists the backups', async ({ page }) => {
  await expect(section(page, 'Status').locator('.backups')).toContainText('made-up-today');
  await openTab(page, 'Accounts');
  const accounts = section(page, 'Accounts');
  await accounts.getByPlaceholder('Account, email or character name').fill('tester1');
  await accounts.getByRole('button', { name: 'Find', exact: true }).click();
  await accounts.getByRole('cell', { name: 'tester1', exact: true }).click();
  await page.getByRole('button', { name: 'Show history' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'tester2' }).filter({ hasText: '203.0.113.9' })).toBeVisible();
});

test('a send to many shows who gets it first, asks once more, then sends to each', async ({ page }) => {
  await openTab(page, 'Send');
  const send = section(page, 'Send');
  await send.getByText('Send to many', { exact: true }).click();
  await send.getByPlaceholder('One name a line').fill('Alt\nHero\nNobodyHere');
  await send.getByPlaceholder('Name or id of the item').fill('cap');
  await send.getByRole('button', { name: 'Vagrant Cap (id 500)' }).click();
  const sendAll = send.getByRole('button', { name: 'Send to all of them' });
  await expect(sendAll).toBeDisabled();
  await send.getByRole('button', { name: 'See who gets it' }).click();
  await expect(send.getByText('2 characters would each get 1 × Vagrant Cap.')).toBeVisible();
  await expect(send.getByText(/Not found, left out: NobodyHere/)).toBeVisible();
  await sendAll.click();
  await expect(send.getByText('Send 1 × Vagrant Cap to each of 2 characters?')).toBeVisible();
  await send.getByRole('button', { name: 'Yes, send' }).click();
  await expect(send.locator('details .message.ok')).toHaveText(/Sent to 2 characters\./);
  await openTab(page, 'Log');
  await expect(section(page, 'Log').getByRole('cell', { name: 'sends.many', exact: true }).first()).toBeVisible();
});

test('the Watch tab shows what was found, and a finding opens the Trail with the trade', async ({ page }) => {
  await openTab(page, 'Watch');
  const watch = section(page, 'Watch');
  const trade = watch.locator('.finding', { hasText: 'Hero gave 1,500,000,000 penya to Alt in one trade and got nothing back.' });
  await expect(trade).toBeVisible();
  await expect(watch.locator('.finding', { hasText: '5 accounts played from the address 203.0.113.9' })).toBeVisible();
  await trade.getByRole('button', { name: 'Open trail' }).click();
  const trail = section(page, 'Trail');
  await expect(trail).toBeVisible();
  const row = trail.getByRole('row').filter({ hasText: '1,500,000,000 penya' });
  await expect(row).toContainText('one-sided');
  await expect(row).toContainText('same address');
  await expect(trail.getByRole('row').filter({ hasText: 'Sold to an NPC' })).toBeVisible();
});

test('the Trail follows an item from hand to hand', async ({ page }) => {
  await openTab(page, 'Trail');
  const trail = section(page, 'Trail');
  await trail.getByPlaceholder('Name or id to follow').fill('cap');
  await trail.getByRole('button', { name: 'Vagrant Cap (id 500)' }).click();
  await trail.getByRole('button', { name: 'Follow this item' }).click();
  const row = trail.locator('.card', { hasText: 'Vagrant Cap: trades' }).getByRole('row').filter({ hasText: 'Hero' });
  await expect(row).toContainText('Busy');
  await expect(row).toContainText('2,000,000 penya');
});

// 2026-12-25 (Invite Friends): the Invites tab
test('the Invites tab lists the top inviters, with the same-origin sign-ups marked', async ({ page }, info) => {
  await openTab(page, 'Invites');
  const invites = section(page, 'Invites');
  await expect(invites.getByText('Those never pay.')).toBeVisible();
  await expect(invites.getByRole('columnheader')).toHaveText(['Inviter', 'Friends', 'Same origin', 'Reached 100', 'Rewards paid']);
  const rows = invites.locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByRole('cell')).toHaveText(['player3', '6', '0', '3', '2']);
  await expect(rows.nth(1).locator('strong')).toHaveText('4');
  await page.screenshot({ path: info.outputPath('invites.png') });
});
