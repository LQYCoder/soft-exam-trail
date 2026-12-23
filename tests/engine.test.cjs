'use strict';

/**
 * 软考练习的离线回归测试。独立列出预期答案，防止题库与判分实现一起变动时掩盖错误。
 * @author Codex
 * @since 2026/12/23
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const topics = require('../course.js');
const { grade, record, readRecord, signedByte, replayStack, traverse, duplicateRows } = require('../engine.js');

const DIAGNOSIS = 0;
const VARIANT = 1;
const NOT_PENDING = -1;
const CHOICES = 'ABCD';
const ANSWERS = ['BDCABCAD', 'DBCBDACB'];

for (const [version, answers] of ANSWERS.entries()) {
    test(`第 ${version + 1} 卷单选题逐一验证所有选项和漏答`, () => {
        const questions = topics.map(topic => topic.pair[version]).filter(question => question.options);
        assert.equal(questions.length, answers.length);
        questions.forEach((question, index) => {
            assert.equal(question.options.length, CHOICES.length);
            assert.deepEqual(grade(question, []), [false]);
            for (const [choice, letter] of [...CHOICES].entries()) {
                assert.deepEqual(grade(question, [String(choice)]), [letter === answers[index]], question.stem);
            }
        });
    });
}

test('联合主键允许换序和全角分隔，但不得少列、多列或重复列', () => {
    const [singleTerm, repeatable] = topics.find(topic => topic.name === '数据库设计').pair;
    assert.deepEqual(grade(singleTerm, ['（课程号，学号）', '选课']), [true, true]);
    assert.deepEqual(grade(singleTerm, ['学号+课程号+学期', '选课表']), [false, true]);
    assert.deepEqual(grade(singleTerm, ['课程号、学号', '学生表']), [true, false]);
    assert.deepEqual(grade(repeatable, ['学期 课程号 学号', '第二范式']), [true, true]);
    assert.deepEqual(grade(repeatable, ['学号，课程号', '2nf']), [false, true]);
    assert.deepEqual(grade(repeatable, ['学号,学期,学号', '3NF']), [false, false]);
});

test('折半查找的闭区间保留相等边界，半开区间排除上界，空白按空逐项判分', () => {
    const [closed, halfOpen] = topics.find(topic => topic.name === '折半查找').pair;
    assert.deepEqual(grade(closed, ['<=', 'mid + 1']), [true, true]);
    assert.deepEqual(grade(closed, ['≤', '(1 + mid)']), [true, true]);
    assert.deepEqual(grade(closed, ['< =', 'm id + 1']), [false, false]);
    assert.deepEqual(grade(closed, ['<', 'mid']), [false, false]);
    assert.deepEqual(grade(halfOpen, ['<', 'mid']), [true, true]);
    assert.deepEqual(grade(halfOpen, ['!=', '(mid)']), [true, true]);
    assert.deepEqual(grade(halfOpen, ['<=', 'mid - 1']), [false, false]);
    assert.deepEqual(grade(halfOpen, ['<']), [true, false]);
    assert.deepEqual(grade(halfOpen, []), [false, false]);
});

test('首次分只取第一次原题作答，重做同题不消除待复习状态', () => {
    const first = record(null, DIAGNOSIS, [true, false]);
    const retry = record(first, DIAGNOSIS, [true, true]);
    assert.equal(retry.first, 1);
    assert.equal(retry.pending, VARIANT);
    assert.equal(first.attempts, 1);
    const passed = record(retry, VARIANT, [true, true]);
    assert.deepEqual(passed, { first: 1, attempts: 3, pending: NOT_PENDING, mistakes: true, unsure: false });

    // 先做变式也不能提前占用首次诊断分，零分不能被后续成绩覆盖。
    const variant = record(null, VARIANT, [false]);
    assert.equal(variant.first, null);
    assert.equal(variant.pending, DIAGNOSIS);
    const missed = record(variant, DIAGNOSIS, [false]);
    assert.equal(record(missed, VARIANT, [true]).first, 0);
});

test('缓存缺失或字段越界时返回空，合法记录仅读取允许字段', () => {
    const valid = { first: 2, attempts: 1, pending: NOT_PENDING, mistakes: false, unsure: false };
    assert.deepEqual(readRecord({ ...valid, answer: '不应保存' }, 2), valid);
    for (const raw of [null, undefined, {}, { ...valid, first: 3 }, { ...valid, pending: 2 },
        { ...valid, attempts: 0 }, { ...valid, attempts: 1.5 }, { ...valid, mistakes: 'false' }]) {
        assert.equal(readRecord(raw, 2), null);
    }
});

test('8 位补码覆盖零、正负边界、全一位串和原题', () => {
    assert.deepEqual([0, 127, 128, 255, 0b11101100].map(signedByte), [0, 127, -128, -1, -20]);
});

test('栈回放允许交替操作，忽略空栈弹出与输入耗尽后的入栈', () => {
    const history = ['pop', 'push', 'push', 'pop', 'push', 'push', 'push'];
    assert.deepEqual(replayStack(history), { input: [], stack: ['A', 'C', 'D'], output: ['B'] });
    assert.equal(replayStack([...history, 'pop', 'pop', 'pop']).output.join(''), 'BDCA');
});

test('二叉树三种遍历区分单侧孩子，空树没有访问轨迹', () => {
    const nodes = { A: ['B', 'C'], B: ['D', 'E'], C: [null, 'F'], D: [], E: [], F: [] };
    assert.equal(traverse(nodes, 'pre').join(''), 'ABDECF');
    assert.equal(traverse(nodes, 'in').join(''), 'DBEACF');
    assert.equal(traverse(nodes, 'post').join(''), 'DEBFCA');
    assert.deepEqual(traverse(nodes, 'pre', null), []);
    assert.throws(() => traverse(nodes, 'invalid'), RangeError);
});

test('重修时原联合键两行都冲突，加入学期后每行唯一', () => {
    const rows = [['甲', '数学', '春'], ['乙', '数学', '春'], ['甲', '数学', '秋']];
    assert.deepEqual(duplicateRows(rows, [0, 1]), [true, false, true]);
    assert.deepEqual(duplicateRows(rows, [1, 0, 2]), [false, false, false]);
});

test('不确定的正确答案保留得分，只有独立答对另一版本后才离开复习队列', () => {
    const guess = record(null, DIAGNOSIS, [true], true);
    assert.equal(guess.first, 1);
    assert.equal(guess.pending, VARIANT);
    assert.equal(guess.unsure, true);
    assert.equal(readRecord(guess, 1).unsure, true);
    assert.equal(record(guess, DIAGNOSIS, [true]).pending, VARIANT);
    const passed = record(guess, VARIANT, [true]);
    assert.equal(passed.pending, NOT_PENDING);
    assert.equal(passed.unsure, false);
});
