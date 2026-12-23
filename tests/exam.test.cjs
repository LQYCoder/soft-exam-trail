'use strict';

/**
 * 双科模考离线回归。使用独立模拟卷和固定时间，无需真实计时器、浏览器或正式题库。
 * @author Codex
 * @since 2026/12/23
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const exam = require('../exam.js');

const START = Date.UTC(2025, 0, 1);
const MINUTE = 60_000;
const FIRST_ALLOWED = 90;
const FIRST_DEADLINE = 120;
const FINAL_ALLOWED = 180;
const FINAL_DEADLINE = 240;
const CHOICE_COUNT = 75;
const CASE_COUNT = 6;
const JAVA_INDEX = 5;
const CPP_INDEX = 4;
const OPTION_COUNT = 4;

/** 故意使用不等权重验证部分评分。两套案例答案不同，防止跨卷串题。 */
function createBank() {
    const choices = Array.from({ length: CHOICE_COUNT }, (entry, index) => ({
        stem: '单选 ' + index, options: ['甲', '乙', '丙', '丁'], answer: index % OPTION_COUNT
    }));
    const papers = ['甲', '乙'].map(name => Array.from({ length: CASE_COUNT }, (entry, index) => ({
        fields: [4, 5, 6].map(score => ({ score, expected: name + index + '-' + score }))
    })));
    const pairs = [true, false].map(legacy => ({
        legacy, pair: [['原题', ['甲', '乙'], 0, '原解'], ['变式', ['甲', '乙'], 1, '新解']]
    }));
    return exam.buildBank(choices, papers, pairs);
}

function checkCase(item, values) {
    return item.fields.map((field, index) => field.expected === values[index]);
}

function atMinute(minutes) {
    return START + minutes * MINUTE;
}

/** 模拟 JSON 持久化后的刷新，不能继续持有之前答案的数组引用。 */
function refresh(state, bank) {
    return exam.restore(JSON.parse(JSON.stringify(state)), bank);
}

/** 仅生成指定数量的正确答案，未作答项由阅卷逻辑处理。 */
function answeredPaper(bank, correctChoices, correctCases) {
    const state = exam.start('practice', 0, START);
    const ids = exam.listIds(state);
    for (const id of ids.theory.slice(0, correctChoices)) {
        state.answers[id] = [String(bank.get(id).answer)];
    }
    for (const id of ids.cases.slice(0, correctCases)) {
        state.answers[id] = bank.get(id).fields.map(field => field.expected);
    }
    return state;
}

function submitPractice(state) {
    const cases = exam.advance(state, START, true);
    return exam.advance(cases, START, true);
}

test('两卷题号独立映射，选答与必答合计五案，真题辨析和变式不混进模考', () => {
    const bank = createBank();
    const first = exam.listIds(exam.start('standard', 0, START));
    const second = exam.listIds(exam.start('standard', 1, START));
    assert.equal(first.theory.length, CHOICE_COUNT);
    assert.equal(new Set(first.theory).size, CHOICE_COUNT);
    assert.deepEqual(first.theory, second.theory);
    assert.deepEqual(first.cases, ['case-0-0', 'case-0-1', 'case-0-2', 'case-0-3', 'case-0-5']);
    assert.deepEqual(second.cases, first.cases.map(id => bank.get(id).alternate));
    assert.equal(bank.get('past-0-0').kind, 'legacy');
    assert.equal(bank.get('past-1-0').kind, 'current');
    assert.equal(bank.get('past-0-1').kind, 'variant');
    assert.equal(bank.get('past-1-1').alternate, 'past-1-0');
    assert.throws(() => exam.start('missing', 0, START), RangeError);
    assert.throws(() => exam.start('standard', 2, START), RangeError);
});

test('标准模式基础知识提前一毫秒禁止交卷，第 90 分钟可进入应用技术并保留节余', () => {
    const state = exam.start('standard', 0, START);
    const threshold = atMinute(FIRST_ALLOWED);
    assert.equal(exam.clock(state, threshold - 1).wait, 1);
    assert.equal(exam.advance(state, threshold - 1, true).stage, 'theory');
    assert.equal(exam.advance(state, threshold).stage, 'theory');
    const cases = exam.advance(state, threshold, true);
    assert.equal(cases.stage, 'cases');
    assert.equal(cases.started, START);
    assert.equal(exam.clock(cases, threshold).remaining, 150 * MINUTE);
    assert.equal(exam.clock(cases, threshold).wait, 90 * MINUTE);
    assert.equal(exam.remainingText(1), '00:00:01');
    assert.equal(exam.remainingText(0), '00:00:00');
    assert.equal(exam.remainingText(150 * MINUTE), '02:30:00');
});

test('刷新保留作答、标记、定位和截止时间，120 分钟到点自动跨科且重置题号', () => {
    const bank = createBank();
    const state = exam.start('standard', 1, START);
    state.position = CHOICE_COUNT - 1;
    state.answers['choice-74'] = ['2'];
    state.flags['choice-74'] = true;
    const saved = refresh(state, bank);
    assert.deepEqual(saved, state);
    const deadline = atMinute(FIRST_DEADLINE);
    assert.equal(exam.advance(saved, deadline - 1).stage, 'theory');
    assert.equal(exam.clock(saved, deadline - 1).remaining, 1);
    const cases = exam.advance(saved, deadline);
    assert.equal(cases.stage, 'cases');
    assert.equal(cases.position, 0);
    assert.equal(cases.flags['choice-74'], true);
    assert.deepEqual(cases.answers['choice-74'], ['2']);
    assert.equal(exam.clock(cases, deadline).remaining, 120 * MINUTE);
    assert.equal(exam.clock(refresh(cases, bank), atMinute(130)).remaining, 110 * MINUTE);
});

test('应用技术最早交卷时间从全场开始计，180 分钟主动交卷后不可回退或改时间', () => {
    const bank = createBank();
    const cases = exam.advance(exam.start('standard', 0, START), atMinute(FIRST_DEADLINE));
    const threshold = atMinute(FINAL_ALLOWED);
    assert.equal(exam.advance(cases, threshold - 1, true).stage, 'cases');
    assert.equal(exam.advance(cases, threshold).stage, 'cases');
    const result = exam.advance(cases, threshold, true);
    assert.equal(result.stage, 'done');
    assert.equal(result.submitted, threshold);
    assert.deepEqual(refresh(result, bank), result);
    assert.deepEqual(exam.advance(result, atMinute(FINAL_DEADLINE)), result);
});

test('第 240 分钟自动提交，跨越两科休眠后恢复也不得延长时间', () => {
    const first = exam.start('standard', 0, START);
    const last = atMinute(FINAL_DEADLINE);
    const late = exam.advance(first, last - 1);
    assert.equal(late.stage, 'cases');
    assert.equal(exam.clock(late, last - 1).totalRemaining, 1);
    const completed = exam.advance(late, last);
    assert.equal(completed.stage, 'done');
    assert.equal(completed.submitted, last);
    assert.deepEqual(exam.advance(first, last + MINUTE), completed);
    assert.equal(exam.clock(late, last + MINUTE).remaining, 0);
});

test('练习模式可立即提交，切换 C++ 与 Java 保留两份草稿且只给当前选择计分', () => {
    const bank = createBank();
    const state = answeredPaper(bank, CHOICE_COUNT, CASE_COUNT - 1);
    assert.equal(state.language, JAVA_INDEX);
    const java = exam.report(submitPractice(state), bank, checkCase);
    assert.equal(java.theory.score, 75);
    assert.equal(java.cases.score, 75);

    state.language = CPP_INDEX;
    state.answers['case-0-4'] = ['甲4-4', '错', '甲4-6'];
    state.flags['case-0-4'] = true;
    const saved = refresh(state, bank);
    assert.equal(saved.language, CPP_INDEX);
    assert.deepEqual(saved.answers['case-0-5'], ['甲5-4', '甲5-5', '甲5-6']);
    const cpp = exam.report(submitPractice(saved), bank, checkCase);
    assert.equal(cpp.cases.score, 70);
    assert.deepEqual(cpp.cases.results.at(-1), {
        id: 'case-0-4', marks: [true, false, true], points: 10, correct: false, flagged: true
    });
});

test('低于任一单科门槛均不能被另一科高分抵消，交卷前不可查分', () => {
    const bank = createBank();
    const border = answeredPaper(bank, 45, 3);
    assert.throws(() => exam.report(border, bank, checkCase), /交卷/);
    const passing = exam.report(submitPractice(border), bank, checkCase);
    assert.equal(passing.theory.passed && passing.cases.passed, true);
    const lowTheory = exam.report(submitPractice(answeredPaper(bank, 44, 5)), bank, checkCase);
    assert.equal(lowTheory.theory.score, 44);
    assert.equal(lowTheory.theory.passed, false);
    assert.equal(lowTheory.cases.passed, true);

    const partial = answeredPaper(bank, 75, 2);
    partial.answers['case-0-2'] = ['甲2-4', '', '甲2-6'];
    partial.answers['case-0-3'] = ['甲3-4'];
    const lowCases = exam.report(submitPractice(partial), bank, checkCase);
    assert.equal(lowCases.cases.score, 44);
    assert.equal(lowCases.theory.passed, true);
    assert.equal(lowCases.cases.passed, false);
    const blank = exam.report(submitPractice(answeredPaper(bank, 0, 0)), bank, checkCase);
    assert.equal(blank.theory.score + blank.cases.score, 0);
});

test('异常缓存拒绝未知试卷、非法阶段、缺失题目或不合法的交卷时间', () => {
    const bank = createBank();
    const valid = exam.start('standard', 0, START);
    for (const raw of [null, {}, { ...valid, mode: 'invalid' }, { ...valid, paper: 99 },
        { ...valid, started: -1 }, { ...valid, stage: 'other' }, { ...valid, stage: 'done' },
        { ...valid, stage: 'done', submitted: START - 1 }]) {
        assert.equal(exam.restore(raw, bank), null);
    }
    bank.delete('choice-0');
    assert.equal(exam.restore(valid, bank), null);
});

test('忽略外来题号、异常标记、越界位置和过长输入，空白案例不算完成', () => {
    const bank = createBank();
    const state = exam.start('standard', 0, START);
    state.position = CHOICE_COUNT;
    state.language = -1;
    state.answers = {
        'choice-1': ['2', '0'],
        'case-0-2': [null, 2, 'a'.repeat(exam.MAX_LENGTH + 1)],
        'case-0-3': ['a'.repeat(exam.MAX_LENGTH), '内容', '   '],
        'case-1-0': ['外卷'], unknown: ['非法题号']
    };
    state.flags = { 'choice-1': 'yes', 'choice-2': true, unknown: true };
    const result = refresh(state, bank);
    assert.equal(result.position, 0);
    assert.equal(result.language, JAVA_INDEX);
    assert.deepEqual(result.flags, { 'choice-2': true });
    assert.deepEqual(result.answers['choice-1'], ['2']);
    assert.deepEqual(result.answers['case-0-2'], ['', '', '']);
    assert.equal(result.answers['case-0-3'][0].length, exam.MAX_LENGTH);
    assert.equal(result.answers['case-1-0'], undefined);
    assert.equal(result.answers.unknown, undefined);
    const item = bank.get('case-0-3');
    assert.equal(exam.complete(item, result.answers['case-0-3']), false);
    assert.equal(exam.complete(item, ['只写一空']), false);
    assert.equal(exam.complete(item, ['甲', '乙', '丙']), true);
});

test('复习按本地日历跨闰日推进 1、3、7 天，同日重复答对不升级，再错回到首轮', () => {
    const now = new Date(2024, 1, 28, 23, 59).getTime();
    assert.equal(exam.schedule(null, true, now), null);
    const first = exam.schedule(null, false, now);
    assert.deepEqual(first, { level: 0, due: new Date(2024, 1, 29).getTime() });
    assert.deepEqual(exam.schedule(first, true, first.due - 1), first);
    const second = exam.schedule(first, true, first.due);
    assert.deepEqual(second, { level: 1, due: new Date(2024, 2, 3).getTime() });
    const third = exam.schedule(second, true, second.due);
    assert.deepEqual(third, { level: 2, due: new Date(2024, 2, 10).getTime() });
    assert.deepEqual(exam.schedule(third, true, third.due), { level: 3, due: 0 });
    assert.deepEqual(exam.schedule(third, false, third.due), { level: 0, due: new Date(2024, 2, 11).getTime() });
});

test('拒绝会被属性名自动转换的伪模式、未来开始时刻和不在交卷窗口内的缓存', () => {
    const valid = exam.start('standard', 0, START);
    const bank = createBank();
    assert.throws(() => exam.start(['standard'], 0, START), RangeError);
    for (const mode of [['standard'], null, 'constructor', 'toString', '']) {
        assert.equal(exam.restore({ ...valid, mode }, bank), null);
    }
    assert.equal(exam.restore({ ...valid, started: Number.MAX_SAFE_INTEGER }, bank), null);
    const done = { ...valid, stage: 'done' };
    const first = atMinute(FINAL_ALLOWED);
    const last = atMinute(FINAL_DEADLINE);
    assert.equal(exam.restore({ ...done, submitted: first - 1 }, bank), null);
    assert.equal(exam.restore({ ...done, submitted: first }, bank).stage, 'done');
    assert.equal(exam.restore({ ...done, submitted: last }, bank).stage, 'done');
    assert.equal(exam.restore({ ...done, submitted: last + 1 }, bank), null);
    assert.equal(exam.restore({ ...done, mode: 'practice', submitted: last + 1 }, bank), null);
});

test('单选草稿只允许一个合法选项，缓存清理和导航完成状态一致', () => {
    const bank = createBank();
    const state = exam.start('standard', 0, START);
    const id = 'choice-0';
    const question = bank.get(id);
    for (const invalid of [['4'], ['-1'], ['9'], [' 1'], ['00'], [''], [null], [3], [], undefined]) {
        state.answers[id] = invalid;
        const saved = refresh(state, bank);
        assert.equal(exam.complete(question, invalid), false);
        assert.equal(exam.complete(question, saved.answers[id]), false);
    }
    for (const valid of ['0', '1', '2', '3']) {
        state.answers[id] = [valid];
        const saved = refresh(state, bank);
        assert.equal(exam.complete(question, saved.answers[id]), true);
    }
    assert.equal(exam.complete(question, ['1', '2']), false);
});
