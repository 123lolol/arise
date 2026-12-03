// Run with:  node --test supabase/functions/_shared/scoring/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDay,
  findComboBreaks,
  hunterRank,
  judge,
  liveStatus,
  percentileToZ,
  sanitizeMods,
  V1,
  weightedTotal,
} from './index.ts';
import type { DayInput, TaskInput } from './index.ts';

const H = 3_600_000;
const M = 60_000;
const WAKE = Date.UTC(2026, 11, 3, 7, 0);

function task(id: string, startMin: number, minutes: number, extra: Partial<TaskInput> = {}): TaskInput {
  const start = WAKE + startMin * M;
  return {
    id,
    stars: 4,
    estimatedMinutes: minutes,
    chunks: 1,
    completion: 1,
    quality: 1,
    proofAccepted: true,
    ranked: true,
    origin: 'planned',
    intervals: [{ start, end: start + minutes * M }],
    completedAt: start + minutes * M,
    skillWeights: { physical: 1 },
    goalLinked: false,
    ...extra,
  };
}

function day(tasks: TaskInput[], extra: Partial<DayInput> = {}): DayInput {
  return { wakeAt: WAKE, sleepAt: WAKE + 16 * H, sleepHours: 8, sleepGoalHours: 8, breaks: [], tasks, trust: 1, ...extra };
}

test('judgements & HR strictness', () => {
  assert.equal(judge(1, V1), 'perfect');
  assert.equal(judge(0.96, V1), 'perfect');
  assert.equal(judge(0.96, V1, ['HR']), 'good');
  assert.equal(judge(0.8, V1), 'good');
  assert.equal(judge(0.5, V1), 'meh');
  assert.equal(judge(0.1, V1), 'skipped');
});

test('back-to-back tasks keep combo → full combo', () => {
  const r = computeDay(day([task('a', 30, 60), task('b', 95, 60), task('c', 160, 60)]), V1);
  assert.equal(r.maxCombo, 3);
  assert.equal(r.currentCombo, 3);
  assert.equal(r.comboBreaks, 0);
  assert.equal(r.fullCombo, true);
  assert.equal(r.grade, 'SS');
});

test('idle gap longer than grace breaks combo', () => {
  const r = computeDay(day([task('a', 30, 60), task('b', 200, 60)]), V1);
  assert.equal(r.comboBreaks, 1);
  assert.equal(r.maxCombo, 1);
  assert.equal(r.fullCombo, false);
});

test('planned break covers the gap and preserves post-break grace in liveStatus', () => {
  const brk = { start: WAKE + 95 * M, end: WAKE + 195 * M };
  const d = day([task('a', 30, 60)], { breaks: [brk] });
  // 5 min after planned break ended: only 10 min total uncovered idle (5m before break + 5m after break) < 20m grace!
  const status = liveStatus(d, V1, WAKE + 200 * M);
  assert.equal(status.state, 'grace');
  assert.equal(status.currentCombo, 1);
  assert.equal(Math.round(status.graceRemainingMs / M), 10);
});

test('trailing idle past grace resets currentCombo in liveStatus while keeping maxCombo', () => {
  const d = day([task('a', 30, 60), task('b', 95, 60)]);
  const status = liveStatus(d, V1, WAKE + 220 * M);
  assert.equal(status.state, 'idle_broken');
  assert.equal(status.currentCombo, 0);
  assert.equal(status.maxCombo, 2);
  assert.equal(status.comboBreaks, 1);
});

test('live chunk taps increment preview combo before final submission', () => {
  const inProgress: TaskInput = {
    ...task('a', 30, 30),
    chunks: 3,
    completedChunks: 2,
    completedAt: null,
  };
  const status = liveStatus(day([inProgress]), V1, WAKE + 60 * M);
  assert.equal(status.currentCombo, 2);
  assert.ok(status.previewScore > 0);
});

test('skipping a task does not break combo but loses PP', () => {
  const skipped = task('b', 95, 60, { completion: 0.1, intervals: [{ start: WAKE + 95 * M, end: WAKE + 101 * M }] });
  const r = computeDay(day([task('a', 30, 60), skipped, task('c', 105, 60)]), V1);
  assert.equal(r.comboBreaks, 0);
  assert.equal(r.maxCombo, 2);
  assert.equal(r.counts.skipped, 1);
  assert.equal(r.tasks[1].pp, 0);
});

test('consistent imperfect chain beats perfect tasks with big gaps (score)', () => {
  const chain = [0, 1, 2, 3, 4, 5].map((i) => task(`c${i}`, 30 + i * 65, 60, { completion: 0.8 }));
  const gappy = [0, 1, 2, 3, 4, 5].map((i) => task(`g${i}`, 30 + i * 140, 60));
  assert.ok(computeDay(day(chain), V1).score > computeDay(day(gappy), V1).score);
});

test('retro-logged sudden task gets reduced PP and cannot protect combo', () => {
  const live = task('s', 30, 60, { origin: 'sudden' });
  const retro = { ...live, intervals: [], manualMinutes: 60 };
  const a = computeDay(day([live]), V1).tasks[0].pp;
  const b = computeDay(day([retro]), V1).tasks[0].pp;
  assert.ok(b < a * 0.65);
  const breaks = findComboBreaks(day([task('a', 30, 60), { ...retro, id: 'r' }, task('c', 300, 60)]), V1, WAKE + 16 * H);
  assert.equal(breaks.length, 1);
});

test('mods: HR+DT boost fast FC PP, SD penalizes combo break, NF removes HR/SD and sleep penalty', () => {
  assert.deepEqual(sanitizeMods(['HR', 'NF', 'DT']), ['NF', 'DT']);
  const fastTasks = [
    task('a', 30, 35, { estimatedMinutes: 45 }),
    task('b', 70, 35, { estimatedMinutes: 45 }),
  ];
  const base = computeDay(day(fastTasks), V1);
  const hrdt = computeDay(day(fastTasks, { mods: ['HR', 'DT'] }), V1);
  assert.ok(hrdt.pp > base.pp * 1.25);

  const sdBroken = computeDay(day([task('a', 30, 45), task('b', 180, 45)], { mods: ['SD'] }), V1);
  const noModBroken = computeDay(day([task('a', 30, 45), task('b', 180, 45)]), V1);
  assert.ok(sdBroken.pp < noModBroken.pp * 0.6);

  const nfShortSleep = computeDay(day([task('a', 30, 45)], { sleepHours: 4, mods: ['NF'] }), V1);
  assert.equal(nfShortSleep.factors.sleep, 1);
});

test('missed sleep goal lowers PP without NF', () => {
  const ok = computeDay(day([task('a', 30, 60)]), V1).pp;
  const bad = computeDay(day([task('a', 30, 60)], { sleepHours: 5 }), V1).pp;
  assert.ok(bad < ok);
});

test('weighted total uses top 100 with 0.95 decay', () => {
  assert.equal(weightedTotal([100, 100], V1), 195);
  assert.ok(weightedTotal(new Array(500).fill(10), V1) < 10 / (1 - 0.95));
});

test('rank helpers', () => {
  assert.equal(hunterRank(0.995, 50), 'S');
  assert.equal(hunterRank(0.7, 3), 'C');
  assert.equal(hunterRank(0.5, null), 'D');
  assert.equal(hunterRank(0.999, 3), 'National');
  assert.ok(Math.abs(percentileToZ(0.975) - 1.96) < 0.01);
});
