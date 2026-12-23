'use strict';

/**
 * 第二阶段实验的离线单元测试，逐项核对手算结果与运行边界。
 * @author Codex
 * @since 2026/12/23
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { schedule, lockTrace, knapsack, strategy } = require('../labs.js');

test('非抢占调度只在进程完成时选下一个，不能让后到的短进程抢占 A', () => {
    const first = schedule('fcfs');
    assert.deepEqual(first.jobs.map(job => job.wait), [0, 4, 7, 7]);
    const shortest = schedule('sjf');
    assert.equal(shortest.runs.map(run => run.name).join(''), 'ACDB');
    assert.deepEqual(shortest.jobs.map(job => job.wait), [0, 7, 3, 3]);
    const simultaneous = schedule('sjf', 2, true);
    assert.equal(simultaneous.runs.map(run => run.name).join(''), 'CDBA');
});

test('片末先安排新到达者，再把未完成进程加入队尾，等待包含第二次排队', () => {
    const { jobs, runs } = schedule('rr', 2);
    assert.equal(runs.map(run => run.name).join(''), 'ABCADBA');
    assert.deepEqual(runs.map(run => run.start), [0, 2, 4, 5, 7, 9, 11]);
    assert.deepEqual(jobs.map(job => job.wait), [7, 6, 2, 4]);
});

test('各时间片下均不丢失服务时间，拒绝非法策略、零时间片和小数', () => {
    for (const together of [false, true]) {
        for (const duration of [1, 2, 3]) {
            const { runs, jobs, clock } = schedule('rr', duration, together);
            assert.equal(clock, 12);
            for (const job of jobs) {
                const parts = runs.filter(part => part.name === job.name);
                assert.equal(parts.reduce((total, part) => total + part.duration, 0), job.burst);
                assert.ok(parts.every(part => part.start >= job.arrival && part.duration <= duration));
                assert.ok(job.wait >= 0);
            }
        }
    }
    assert.throws(() => schedule('invalid'), RangeError);
    assert.throws(() => schedule('rr', 0), RangeError);
    assert.throws(() => schedule('rr', 1.5), RangeError);
});

test('单边等待不构成死锁，双向等待后回滚任意一方均可唤醒另一方', () => {
    const waiting = lockTrace('opposite', 3);
    assert.deepEqual(waiting.wait, { T1: 'B' });
    assert.equal(waiting.blocked, false);
    assert.equal(lockTrace('opposite', 4).blocked, true);
    for (const [victim, successor] of [['T1', 'T2'], ['T2', 'T1']]) {
        const restored = lockTrace('opposite', 4, victim);
        assert.equal(restored.blocked, false);
        assert.deepEqual(restored.owner, { A: successor, B: successor });
        assert.deepEqual(restored.wait, {});
        assert.equal(restored.finished[victim], '已回滚');
    }
    assert.throws(() => lockTrace('opposite', 3, 'T1'), RangeError);
    assert.throws(() => lockTrace('opposite', 4, 'T3'), RangeError);
});

test('统一加锁顺序允许短暂等待，但所有事务最终提交且不持有锁', () => {
    for (let step = 0; step <= 6; step++) {
        assert.equal(lockTrace('ordered', step).blocked, false);
    }
    const result = lockTrace('ordered', 6);
    assert.deepEqual(result.owner, {});
    assert.deepEqual(result.wait, {});
    assert.deepEqual(result.finished, { T1: '已提交', T2: '已提交' });
    assert.throws(() => lockTrace('ordered', 7), RangeError);
    assert.throws(() => lockTrace('ordered', -1), RangeError);
});

test('背包只选一次物品，不能把第一行容量 4 的价值算成 6', () => {
    const result = knapsack(5);
    assert.deepEqual(result.table, [
        [0, 0, 0, 0, 0, 0],
        [0, 0, 3, 3, 3, 3],
        [0, 0, 3, 4, 4, 7],
        [0, 0, 3, 4, 5, 7]
    ]);
    assert.equal(result.steps.length, 15);
    assert.deepEqual(result.selected, ['A', 'B']);
    assert.deepEqual(knapsack(4).selected, ['C']);
    assert.deepEqual(knapsack(6).selected, ['A', 'C']);
    assert.deepEqual(knapsack(0).selected, []);
    assert.equal(knapsack(1).value, 0);
    assert.throws(() => knapsack(-1), RangeError);
    assert.throws(() => knapsack(1000), RangeError);
});

test('切换策略后仍委托同一接口，具体路线随比较指标变化', () => {
    const shortest = strategy('distance');
    const fastest = strategy('minutes');
    assert.match(shortest.at(-1)[2], /山路/);
    assert.match(fastest.at(-1)[2], /隧道/);
    assert.equal(shortest[3][1], 'return policy.choose(routes)');
    assert.equal(shortest[3][1], fastest[3][1]);
    assert.throws(() => strategy('unknown'), RangeError);
});
