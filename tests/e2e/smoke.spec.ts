import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { MockGitHub } from '../mock-github';
import type { Meal } from '../../src/core/types';
import { syntheticExport } from '../fixtures/health/synthetic-export';
import { collectErrors, fixtures, ROUTES, setup, TODAY, TREADMILL, waitReady } from './harness';

const RUN_ID = 'Running_20261028T084946Z';

test.describe('accessibility (axe, WCAG 2 AA)', () => {
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [390, 1440]) {
      // Three parts per theme and width, so they run side by side.
      for (const part of [0, 1, 2]) test(`${theme} ${width} part ${part + 1}`, async ({ page }) => {
        test.setTimeout(240_000);
        await page.setViewportSize({ width, height: 900 });
        await setup(page, { theme });
        const problems: string[] = [];
        for (const [name, path] of ROUTES.filter((_, i) => i % 3 === part)) {
          await page.goto(`/#${path}`);
          await waitReady(page);
          const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
          for (const v of res.violations) problems.push(`${name}: ${v.id} (${v.nodes.length}) ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')}`);
        }
        expect(problems).toEqual([]);
      });
    }
  }
});

test('legacy #today link and home-screen start_url open Today', async ({ page }) => {
  await setup(page);
  await page.goto('/#today');
  await waitReady(page);
  await expect(page).toHaveURL(/#\/today$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
});

test('adds a meal: saved to food.json with the v1 id format and file format', async ({ page }) => {
  const errors = await collectErrors(page);
  const gh = await setup(page);
  await page.goto('/#/food');
  await waitReady(page);
  await page.getByRole('button', { name: 'Log meal' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('What').fill('Test wrap');
  await dialog.getByLabel('Calories (kcal)').fill('612');
  await dialog.getByLabel('Protein (g)').fill('41.5');
  await dialog.getByRole('button', { name: 'Add meal' }).click();
  await page.getByRole('button', { name: /612 kcal/ }).click();
  await expect(page.getByText('Test wrap')).toBeVisible();
  await expect.poll(() => gh.read<{ meals: Meal[] }>('food.json').meals.find(m => m.items === 'Test wrap')).toBeTruthy();
  const m = gh.read<{ meals: Meal[] }>('food.json').meals.find(x => x.items === 'Test wrap')!;
  expect(m.id).toMatch(new RegExp(`^${TODAY}_[a-z0-9]+$`));
  expect(m).toMatchObject({ date: TODAY, kcal: 612, protein: 41.5 });
  expect(gh.raw('food.json')).toMatch(/^\{\n "meals": \[\n  \{/);
  await expect(page.getByRole('link', { name: /Sync status: Synced/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('409 conflict: the nightly task’s meal and the app’s meal both survive', async ({ page }) => {
  const gh = new MockGitHub(fixtures());
  await setup(page, { gh });
  await page.goto('/#/food');
  await waitReady(page);
  let once = true;
  gh.beforePut = name => {
    if (name !== 'food.json' || !once) return;
    once = false;
    const cur = gh.read<{ meals: Meal[] }>('food.json');
    cur.meals.push({ id: `${TODAY}_chat_02`, date: TODAY, time: '19:00', meal: 'Dinner', items: 'From the nightly task', kcal: 700, protein: 50 });
    gh.write('food.json', JSON.stringify(cur, null, 1) + '\n');
  };
  await page.getByRole('button', { name: 'Log meal' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Calories (kcal)').fill('300');
  await dialog.getByLabel('Protein (g)').fill('20');
  await dialog.getByRole('button', { name: 'Add meal' }).click();
  await expect.poll(() => gh.puts().map(p => p.status)).toEqual([409, 200]);
  const ids = gh.read<{ meals: Meal[] }>('food.json').meals.map(m => m.id);
  expect(ids).toContain(`${TODAY}_chat_02`);
  expect(ids.filter(i => i.startsWith(TODAY)).length).toBeGreaterThanOrEqual(5);
  await page.getByRole('button', { name: /^19:00 Dinner/ }).click();
  await expect(page.getByText('From the nightly task')).toBeVisible();
});

test('first screen: each graph has its sentence, opens its page, and the range switch covers all three', async ({ page }) => {
  const errors = await collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto('/#/today');
  await waitReady(page);
  const weight = page.getByRole('region', { name: /^Waist down 1.5 cm since .*weight/ });
  await expect(weight.getByRole('img', { name: /^Weight: \d/ })).toBeVisible();
  await expect(weight.getByRole('img', { name: /^Waist: 90.5 cm/ })).toBeVisible();
  await expect(weight.getByText('Lean out: on track')).toBeVisible();
  await expect(page.getByRole('region', { name: /kcal a day/ })).toBeVisible();
  await expect(page.getByRole('region', { name: /of sleep a night/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Pull-ups 10 of 16/ })).toBeVisible();
  // a week opens its days, and a day its meals
  const weeks = page.getByRole('button', { name: /^Week of/ });
  const four = await weeks.count();
  await weeks.nth(1).click();
  await page.getByRole('list', { name: /^Days in the week/ }).getByRole('link').first().click();
  await expect(page).toHaveURL(/#\/food\/2026-/);
  await page.goBack();
  await page.getByRole('radio', { name: '3 months' }).click();
  await expect(page).toHaveURL(/range=3m$/);
  await expect.poll(() => weeks.count()).toBeGreaterThan(four);
  // tapping the graph itself opens its page, and back keeps the range
  await page.getByRole('img', { name: /^Weight: \d/ }).click();
  await expect(page).toHaveURL(/#\/health\/weight$/);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/range=3m$/);
  expect(errors).toEqual([]);
});

test('the + button logs a weigh-in; the phase switch saves without touching the targets', async ({ page }) => {
  const gh = await setup(page);
  await page.goto('/#/today');
  await waitReady(page);
  await page.getByRole('button', { name: 'Add a meal or weigh-in' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Meal', 'Weight']);
  await page.getByRole('menuitem', { name: 'Weight' }).click();
  await page.getByRole('dialog').getByLabel('Weight (kg)').fill('84.2');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: /^Weight\s*84.2/ })).toBeVisible();
  await expect.poll(() => gh.read<{ weighins: { date: string; kg: number }[] }>('body.json').weighins.find(w => w.date === TODAY)?.kg).toBe(84.2);
  const before = gh.read<Record<string, unknown>>('settings.json');
  await page.goto('/#/settings');
  await waitReady(page);
  await expect(page.getByText(/^about 2,\d{3}$/)).toBeVisible();
  await page.getByRole('radio', { name: 'Build' }).click();
  await expect.poll(() => gh.read<{ phase?: string }>('settings.json').phase).toBe('build');
  expect(gh.read<Record<string, unknown>>('settings.json')).toEqual({ ...before, phase: 'build' });
});

test('removed features leave nothing behind: logger links go to Train, no log buttons, pull-ups first', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const files = fixtures();
  files['training.json'].sessions[0]!.exercises.push({ name: 'Archer push-up', kind: 'bw', sets: [{ reps: 5 }] });
  await setup(page, { gh: new MockGitHub(files) });
  await page.goto('/#/train/log');
  await expect(page).toHaveURL(/#\/train$/);
  await waitReady(page);
  await expect(page.getByRole('button', { name: /start|resume/i })).toHaveCount(0);
  await page.keyboard.press('w');
  await expect(page).toHaveURL(/#\/train$/);
  await page.getByRole('link', { name: /^Upper A/ }).first().click();
  await expect(page).toHaveURL(/#\/train\/session\//);
  await expect(page.getByRole('button', { name: /repeat|edit/i })).toHaveCount(0);
  await page.goto('/#/train/progress');
  await waitReady(page);
  await expect(page.getByRole('combobox', { name: 'Exercise' })).toHaveValue('Pull-ups');
  await page.goto('/#/activity');
  await waitReady(page);
  await expect(page.getByRole('button', { name: /log/i })).toHaveCount(0);
});

test('chart bars open that day', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setup(page);
  await page.goto('/#/health/metric/steps');
  await waitReady(page);
  await page.locator('.recharts-bar-rectangle').last().click();
  await page.getByRole('button', { name: 'Open day' }).click();
  await expect(page).toHaveURL(/#\/health\/day\/\d{4}-\d{2}-\d{2}$/);
});

test('estimated meals carry an est. tag and their note', async ({ page }) => {
  const files = fixtures();
  Object.assign(files['food.json'].meals.find(m => m.id.endsWith('_chat_01'))!, { est: true, note: 'Portion guessed from a photo' });
  await setup(page, { gh: new MockGitHub(files) });
  await page.goto('/#/food');
  await waitReady(page);
  await expect(page.getByTitle('Estimated, not weighed')).toHaveCount(1);
  await page.getByRole('button', { name: /^13:05 Snack/ }).click();
  await expect(page.getByText('Portion guessed from a photo')).toBeVisible();
});

test('meals can carry carbs, fat and other nutrients', async ({ page }) => {
  const gh = await setup(page);
  await page.goto('/#/food');
  await waitReady(page);
  await page.getByRole('button', { name: 'Log meal' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Calories (kcal)').fill('500');
  await dialog.getByLabel('Protein (g)').fill('30');
  await dialog.getByRole('button', { name: /More nutrients/ }).click();
  await dialog.getByLabel('Carbs (g)').fill('55.5');
  await dialog.getByLabel('Fat (g)', { exact: true }).fill('12');
  await dialog.getByRole('button', { name: 'Add meal' }).click();
  await expect.poll(() => gh.read<{ meals: Meal[] }>('food.json').meals.find(m => m.kcal === 500 && m.carbs === 55.5)).toMatchObject({ protein: 30, fat: 12 });
  const saved = gh.read<{ meals: Meal[] }>('food.json').meals.find(m => m.carbs === 55.5)!;
  expect(saved).not.toHaveProperty('sugar');
});

test('keyboard: skip link and visible focus', async ({ page }) => {
  await setup(page);
  await page.goto('/#/today');
  await waitReady(page);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe('none');
});

test('offline: last-loaded data still shows after a reload', async ({ page, context }) => {
  await setup(page);
  await page.goto('/#/today');
  await waitReady(page);
  await page.evaluate(async () => { await navigator.serviceWorker?.ready; });
  await page.reload();
  await waitReady(page);
  await context.setOffline(true);
  await page.reload();
  await waitReady(page);
  await expect(page.getByRole('img', { name: /^Weight: \d/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Sleep, by night: \d/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Calories, by week: \d/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Sync status: Offline/ })).toBeVisible();
  await context.setOffline(false);
});

test('demo mode without a token, with a clear way to connect', async ({ page }) => {
  await setup(page, { connected: false });
  await page.goto('/#/today');
  await waitReady(page);
  await expect(page.getByText('Demo data.')).toBeVisible();
  await page.getByRole('link', { name: 'Connect your data' }).click();
  await expect(page).toHaveURL(/#\/settings$/);
});

test('old Body, Move and metric links redirect into Health', async ({ page }) => {
  await setup(page);
  for (const [from, to] of [['/body/weight', /#\/health\/weight$/], ['/move', /#\/health\/activity$/], ['/metric/stress', /#\/health\/metric\/stress$/], ['/metric/sleepH', /#\/health\/sleep$/]] as const) {
    await page.goto(`/#${from}`);
    await waitReady(page);
    await expect(page).toHaveURL(to);
  }
});

test('health summary links to categories, sleep stages and metrics', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setup(page);
  await page.goto('/#/health');
  await waitReady(page);
  await page.getByRole('link', { name: /^Sleep Sleep, stages and schedule/ }).click();
  await expect(page).toHaveURL(/#\/health\/sleep$/);
  await expect(page.getByRole('heading', { name: 'Sleep stages' })).toBeVisible();
  await expect(page.getByText('Deep').first()).toBeVisible();
  await page.goto('/#/health/heart');
  await waitReady(page);
  await page.getByRole('link', { name: /^HRV/ }).click();
  await expect(page).toHaveURL(/#\/health\/metric\/hrv$/);
});

test('Apple Health import: one commit of workout files, the 12 Oct duplicate collapses, today’s run has map, splits and HR chart', async ({ page }) => {
  const errors = await collectErrors(page);
  const files = fixtures();
  // health.json as it is in the data repo today: the same run twice, written with two UTC offsets
  files['health.json'].workouts.push(
    { type: 'Running', start: '2026-10-12 10:11:41 +0100', durationMin: 6.8, distanceKm: 1.14, activeKcal: 79, avgHr: null },
    { type: 'Running', start: '2026-10-12 11:11:41 +0200', durationMin: 6.8, distanceKm: 1.14, activeKcal: 79, avgHr: null },
  );
  const before = files['health.json'].workouts.length;
  const gh = new MockGitHub(files);
  await setup(page, { gh });
  await page.goto('/#/activity');
  await waitReady(page);
  await page.getByRole('button', { name: 'Import' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'export.zip', mimeType: 'application/zip', buffer: Buffer.from(syntheticExport()) });
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect.poll(() => gh.commits.flatMap(c => c.paths)).toContain(`workouts/${RUN_ID}.json`);
  await expect.poll(() => gh.read<{ workouts: { id?: string }[] }>('health.json').workouts.some(w => w.id === RUN_ID)).toBe(true);
  const ws = gh.read<{ workouts: { id?: string; start: string; type: string }[] }>('health.json').workouts;
  // every earlier workout is still there, the 12 Oct pair is one row, today's run is added once
  expect(ws).toHaveLength(before - 1 + 1);
  expect(ws.filter(w => w.start.startsWith('2026-10-12'))).toHaveLength(1);
  expect(ws.filter(w => w.id === RUN_ID)).toHaveLength(1);
  const detail = gh.read<{ route: unknown[]; hrSeries: unknown[] }>(`workouts/${RUN_ID}.json`);
  expect(detail.route.length).toBeGreaterThan(200);
  expect(detail.hrSeries.length).toBeGreaterThan(95);

  await page.goto(`/#/activity/${RUN_ID}`);
  await waitReady(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Morning Run' })).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByRole('img', { name: 'Pace and heart rate over the workout' })).toBeVisible();
  await expect(page.getByText('Heart-rate zones')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Activity: feed filters, treadmill run without GPS, legacy workout links redirect', async ({ page }) => {
  await setup(page);
  await page.goto('/#/activity?type=walk');
  await waitReady(page);
  await expect(page.getByRole('link', { name: /Evening walk/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Morning run/i })).toHaveCount(0);
  await page.goto(`/#/activity/${TREADMILL}`);
  await waitReady(page);
  await expect(page.getByText(/No GPS for this workout \(indoor\)/)).toBeVisible();
  await expect(page.locator('.leaflet-container')).toHaveCount(0);
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(3);
  await page.goto('/#/health/workouts');
  await expect(page).toHaveURL(/#\/activity$/);
  await page.goto('/#/health/workout/2026-10-21_sa5');
  await expect(page).toHaveURL(/#\/activity\/2026-10-21_sa5$/);
});

test('the newest Shortcut export shows as live data', async ({ page }) => {
  const gh = new MockGitHub(fixtures());
  gh.write('inbox/health_test.json', JSON.stringify({ message: 'hi' }));
  gh.write(`inbox/health_${TODAY}_101500.json`, JSON.stringify({
    exported_at: `${TODAY}T10:15:00+02:00`,
    today: { date: TODAY, steps: '4000\n2345', flights: '2\n3', heart_rate: '60\n90', sleep: 'Core\nDeep\nREM', sleep_duration: '3:00:00\n1:00:00\n1:30:00' },
  }));
  await setup(page, { gh });
  await page.goto('/#/today');
  await waitReady(page);
  await expect(page.getByRole('status').filter({ hasText: /Apple Health 09:15$/ })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Sleep, by night: 5:30 h, last night' })).toBeVisible();
  // no sources in this export: iPhone and Watch are added together, and the page says so
  await page.goto('/#/health');
  await waitReady(page);
  await expect(page.getByText(/iPhone \+ Watch, may be too high/).first()).toBeVisible();
});

test('old readings show their date, partial days say so, and sets carry their tags', async ({ page }) => {
  const files = fixtures();
  const days = files['health.json'].days;
  for (const d of Object.keys(days)) if (d > '2026-10-21') delete days[d];
  days['2026-10-22'] = { sleepH: 7, activeKcal: 120 };
  Object.assign(files['health.json'], { importedAt: '2026-10-21T22:30:00+02:00', shortcut: { '2026-10-22': { keys: ['activeKcal', 'sleepH'], at: '2026-10-22T07:40:00+02:00' } } });
  const s = files['training.json'].sessions.find(x => x.id === '2026-10-21_t0')!;
  s.exercises.push({ name: 'Push-up', kind: 'bw', sets: [{ noReps: true, toFailure: true }, { reps: 20, toFailure: true }] });
  const gh = new MockGitHub(files);
  await setup(page, { gh });
  await page.goto('/#/today');
  await waitReady(page);
  await expect(page.getByRole('img', { name: 'Sleep, by night: 7:00 h, Thursday' })).toBeVisible();
  await page.goto('/#/health/metric/activeKcal');
  await waitReady(page);
  await expect(page.getByText(/1 partial day is left out of averages/)).toBeVisible();
  await page.goto('/#/train/session/2026-10-21_t0');
  await waitReady(page);
  await expect(page.getByText('Reps not recorded').or(page.getByTitle('Reps not recorded'))).toBeVisible();
  await expect(page.getByTitle('Taken to failure')).toHaveCount(2);
  await expect(page.getByText(/1 without reps, not counted/)).toBeVisible();
});
