// The balance report (Day 15): the bot (src/bot/bot.ts) plays whole runs on a
// few cities and prints how they went, for tuning the difficulty. Nothing is
// checked here (the bot's own tests are tests/unit/bot.test.ts); run it with
// `npm run balance`. Easy isn't played: the bot plays it exactly like hard.
import { it } from 'vitest';
import { LIMIT, playRun, type BotRun } from '../../src/bot/bot';

const SEEDS = [1225, 7, 42, 2024, 99];
const LEVELS = ['hard', 'oldschool'] as const;

const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const row = (cells: (string | number)[]) => cells.map((c, i) => String(c)[i < 2 ? 'padEnd' : 'padStart'](i < 2 ? 10 : 9)).join(' ');
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

it('balance report', () => {
  const lines = [row(['level', 'seed', 'score', 'delivered', 'missed', 'canisters', 'crashes', 'coal hits', 'boss', 'time', 'ended'])];
  for (const level of LEVELS) {
    const runs: BotRun[] = SEEDS.map((seed) => playRun(seed, level));
    for (const r of runs) lines.push(row([r.level, r.seed, r.score, r.deliveries, r.misses, `${r.catches}/${r.drops}`, r.crashes, r.coalHits, r.boss ?? '—', time(r.seconds), r.ended]));
    const scores = runs.map((r) => r.score);
    lines.push(`${level}: score ${Math.round(mean(scores))} on average (${Math.min(...scores)}–${Math.max(...scores)}), runs ${time(mean(runs.map((r) => r.seconds)))} on average, ${runs.filter((r) => r.ended === 'limit').length} of ${runs.length} stopped at the ${time(LIMIT)} limit`, '');
  }
  process.stdout.write(`\nThe bot's runs (canisters: caught/dropped; boss: Karjupukki won over, lost, unfinished when the run ended first, — never came)\n${lines.join('\n')}\n`);
}, 30 * 60_000);
