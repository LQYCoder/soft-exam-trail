'use strict';

/**
 * 图解课离线验收。用原题库生成的实际编号逐一反查，防止增题后仍能运行却缺少教学入口。
 * @author Codex
 * @since 2026/12/23
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const teaching = require('../teaching.js');
const { buildBank } = require('../exam.js');
const { CASE_PAPERS } = require('../cases.js');
const { CORE_LESSONS, CASE_LESSONS } = require('../lessons-applied.js');
const { PAST_PAIRS } = require('../archive.js');
const TOPICS = require('../course.js');
const CHOICES = require('../questions.js');
const CHAPTERS = require('../lessons-chapters.js');
const SOURCE = {
    topics: TOPICS, choices: CHOICES, papers: CASE_PAPERS, pairs: PAST_PAIRS, chapters: CHAPTERS,
    core: CORE_LESSONS, cases: CASE_LESSONS, system: require('../lessons-system.js'),
    design: require('../lessons-design.js'), data: require('../lessons-data.js')
};
const CATALOG = teaching.buildCatalog(SOURCE);
const LESSON_COUNT = 121;
const FRAME_COUNT = 376;
const QUESTION_COUNT = 131;
const FORMATS = new Set(['grid', 'strip', 'formula', 'flow', 'bars', 'tree']);

/** 一章仅有一节串讲，每个案例版本和两种语言都应指向各自的讲解。 */
test('全部章节、两套诊断、历年题与变式、模拟单选与案例都能定位到课程', () => {
    const bank = buildBank(CHOICES, CASE_PAPERS, PAST_PAIRS);
    const diagnosticCount = TOPICS.reduce((count, topic) => count + topic.pair.length, 0);
    assert.equal(bank.size + diagnosticCount, QUESTION_COUNT);
    assert.equal(CATALOG.lessons.length, LESSON_COUNT);
    assert.equal(new Set(CATALOG.lessons.map(item => item.id)).size, LESSON_COUNT);
    assert.equal(CATALOG.groups.length, 12);
    CATALOG.groups.forEach((group, index) => {
        assert.equal(group[0].id, 'chapter-' + index);
        assert.ok(group.every(entry => entry.chapter === index + 1));
    });
    TOPICS.forEach((item, index) => {
        assert.equal(CATALOG.byId.get('topic-' + index).name, item.name);
    });
    for (const [id, item] of bank) {
        const lesson = CATALOG.byId.get(id);
        assert.ok(lesson?.scene && lesson?.name, id);
        assert.equal(lesson.ref, item.ref);
        if (id.startsWith('past-')) {
            assert.equal(lesson, CATALOG.byId.get(id.slice(0, -1) + '0'));
        } else {
            assert.equal(lesson.id, id);
        }
    }
});

test('分卷边界保持正确，英语、历史题、C++ 和 Java 的课件不串题', () => {
    for (const [id, subject] of [
        ['choice-26', /背包/], ['choice-27', /翻译/], ['choice-50', /撤销/],
        ['choice-51', /数据独立/], ['choice-69', /工具/], ['choice-70', /回归测试/],
        ['past-0-1', /累加器/], ['case-0-4', /C\+\+/], ['case-1-5', /Java/]
    ]) {
        assert.match(CATALOG.byId.get(id).name, subject);
    }
    assert.equal(CATALOG.byId.get('choice-70').frames, SOURCE.design[24].frames);
    assert.equal(CATALOG.byId.get('past-0-1').frames, SOURCE.data[19].frames);
});

test('所有演示均有标题、图形与推理，图表结构可以完整绘制', () => {
    const formats = new Set();
    const frames = CATALOG.lessons.flatMap(item => item.frames);
    assert.equal(frames.length, FRAME_COUNT);
    for (const frame of frames) {
        assert.equal(frame.length, 4);
        assert.ok(frame.every(part => typeof part === 'string' && part.trim()));
        const { kind, cells, rows } = teaching.getPicture(frame);
        formats.add(kind);
        assert.ok(rows.every(row => row.length === rows[0].length));
        assert.ok(cells.every(cell => cell.value.trim()));
        if (kind === 'bars') {
            assert.ok(cells.every(cell => cell.label && /^\d+$/.test(cell.value)));
        }
        if (kind === 'tree') {
            assert.equal(cells.length, 5);
        }
        const hidden = teaching.getPicture(frame, true).cells.filter(cell => cell.mark === 'mystery');
        assert.ok(hidden.length > 0 && hidden.every(cell => cell.value === '?'));
    }
    assert.deepEqual(formats, FORMATS);
});

test('遮挡不修改课件原文，保留多重性和公式中的星号', () => {
    const frame = ['读多重性', 'flow', '教师|*0..*|授课', '在关联端标出数量'];
    assert.equal(teaching.getPicture(frame, true).cells[1].value, '?');
    assert.equal(teaching.getPicture(frame).cells[1].value, '0..*');
    const items = teaching.getPicture(['', 'strip', '!无效|a*b'], true).cells;
    assert.equal(items[0].value, '?');
    assert.equal(items[1].value, 'a*b');
});

test('每节课有独立情境和自测，选项唯一，非法输入不能通过', () => {
    const { lessons } = CATALOG;
    assert.equal(new Set(lessons.map(item => item.scene)).size, LESSON_COUNT);
    assert.equal(new Set(lessons.map(item => item.check[0])).size, LESSON_COUNT);
    for (const lesson of lessons) {
        assert.ok(lesson.frames.length >= 3 && lesson.trap);
        assert.equal(lesson.check.length, 6);
        const choices = lesson.check.slice(1, 4);
        assert.equal(new Set(choices).size, 3);
        assert.ok(choices.every(option => typeof option === 'string' && option.trim()));
        assert.ok(lesson.check[5].length > 5);
        assert.equal([0, 1, 2].filter(index => teaching.judge(lesson, index)).length, 1);
        for (const invalid of [null, undefined, NaN, -1, 3, 0.5, String(lesson.check[4])]) {
            assert.equal(teaching.judge(lesson, invalid), false);
        }
    }
});

test('独立核算不同类型的代表题，防止选项调整后答案索引失效', () => {
    for (const [id, answer] of [
        ['topic-0', '−3'], ['topic-3', '8 6 2 ÷ −'], ['choice-0', '192 MB/s'], ['choice-11', '6480'],
        ['choice-19', '20 位'], ['past-3-0', '17 位'], ['choice-60', '630'], ['case-1-3', '1']
    ]) {
        const item = CATALOG.byId.get(id);
        const position = item.check.slice(1, 4).indexOf(answer);
        assert.equal(teaching.judge(item, position), true, id);
    }
});

test('搜索忽略大小写与外部空格，能处理空结果和特殊符号', () => {
    const search = keyword => teaching.listMatches(CATALOG.lessons, CHAPTERS, keyword);
    assert.ok(search('  uMl ').some(item => item.id === 'case-0-2'));
    assert.ok(search('C++').some(item => item.id === 'case-1-4'));
    assert.ok(search('死锁').some(item => item.id === 'topic-1'));
    assert.equal(search('进程调度')[0].id, 'choice-8');
    assert.equal(search('二分查找')[0].id, 'topic-9');
    assert.ok(search('动态规划').some(item => item.id === 'case-0-3'));
    assert.ok(search('设计模式').some(item => item.id === 'choice-49'));
    assert.ok(search('dfd').some(item => item.id === 'case-1-0'));
    assert.deepEqual(search('<script>'), []);
});
