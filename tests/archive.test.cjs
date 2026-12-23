'use strict';

/**
 * 检查历年题的溯源、题库绑定与真实试卷组合，不依赖网络或模型。
 * @author Codex
 * @since 2026/12/23
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { PAST_PAIRS, PAPER_SOURCES } = require('../archive.js');
const { CASE_PAPERS, gradeCase } = require('../cases.js');
const choices = require('../questions.js');
const exam = require('../exam.js');
const BANK = exam.buildBank(choices, CASE_PAPERS, PAST_PAIRS);
const EXPECTED = ['BC', 'AD', 'DB', 'CB', 'AC', 'AB', 'CD', 'AC', 'BC', 'AD', 'CB', 'BA'];

test('历年题均有期次、公开来源、题号和独立变式，分类与答案一致', () => {
    const keys = new Set();
    assert.equal(PAST_PAIRS.length, EXPECTED.length);
    for (const [index, pair] of PAST_PAIRS.entries()) {
        const [date, link] = PAPER_SOURCES[pair.source];
        assert.ok(date && link.startsWith('https://'));
        keys.add(date + '-' + pair.number);
        const base = BANK.get('past-' + index + '-0');
        const variant = BANK.get(base.alternate);
        assert.equal(base.kind, pair.legacy ? 'legacy' : 'current');
        assert.equal(variant.kind, 'variant');
        assert.equal(variant.alternate, base.id);
        assert.notEqual(base.stem, variant.stem);
        for (const [version, item] of [base, variant].entries()) {
            assert.equal(new Set(item.options).size, 4);
            assert.equal('ABCD'[item.answer], EXPECTED[index][version]);
            assert.ok(item.why && item.ref);
        }
    }
    assert.equal(keys.size, EXPECTED.length);
});

test('已发布课件包含每个考试编号，跨两卷和两种选答语言可恢复并准确评分', () => {
    assert.equal(BANK.size, choices.length + CASE_PAPERS.flat().length + PAST_PAIRS.length * 2);
    for (const paper of CASE_PAPERS.keys()) {
        for (const language of [4, 5]) {
            const state = exam.start('practice', paper, Date.now());
            state.language = language;
            const ids = exam.listIds(state);
            for (const id of [...ids.theory, ...ids.cases]) {
                const item = BANK.get(id);
                const values = item.fields ? item.fields.map(field => field.answers[0]) : [String(item.answer)];
                state.answers[id] = values;
                assert.ok(exam.complete(item, values));
            }
            const second = exam.advance(state, Date.now(), true);
            const done = exam.advance(second, Date.now(), true);
            const saved = exam.restore(JSON.parse(JSON.stringify(done)), BANK);
            const scores = exam.report(saved, BANK, gradeCase);
            assert.equal(scores.theory.score, exam.SCORE_LIMIT);
            assert.equal(scores.cases.score, exam.SCORE_LIMIT);
            assert.equal(scores.cases.results.at(-1).id, 'case-' + paper + '-' + language);
        }
    }
});

test('模考用空白答卷也能出报告，所有空均为零分', () => {
    const state = exam.start('practice', 0, Date.now());
    const done = exam.advance(exam.advance(state, Date.now(), true), Date.now(), true);
    const scores = exam.report(done, BANK, gradeCase);
    assert.equal(scores.theory.score, 0);
    assert.equal(scores.cases.score, 0);
});
