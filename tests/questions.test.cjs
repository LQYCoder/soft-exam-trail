'use strict';

/**
 * 原创基础卷的离线校验。答案表按题号手工维护，题干、选项顺序和判分约定变动时都需复核。
 * @author Codex
 * @since 2026/12/23
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const questions = require('../questions.js');
const topics = require('../course.js');
const { grade } = require('../engine.js');

const LETTERS = 'ABCD';
const QUESTION_COUNT = 75;
const ENGLISH_COUNT = 5;
const ANSWERS = [
    'CCBADCBBAC', 'BABCDCBAAD', 'CBCDDBDDAA', 'DCDCADBADB',
    'CBDCCBBABA', 'CBCDDCADAB', 'ADCAADBCBA', 'CABDA'
].join('');
const SECTION_PATTERN = /^(?:[1-9]|10|11)\.\d+(?:\.\d+)?$/u;
const CHINESE_CHARACTER = /\p{Script=Han}/u;

/** 按卷面题号核对正确选项的文本，避免只核对字母漏掉数值或单位错误。 */
function getAnswerText(number) {
    const item = questions[number - 1];
    return item.options[item.answer];
}

test('全卷 75 道，题干与入门题无重复，四个选项有实质文本且互不重复', () => {
    assert.equal(questions.length, QUESTION_COUNT);
    const stems = new Set(topics.flatMap(topic => topic.pair.map(item => item.stem)));
    for (const item of questions) {
        assert.equal(stems.has(item.stem), false, item.name);
        stems.add(item.stem);
        assert.equal(item.options.length, LETTERS.length, item.name);
        for (const value of [item.name, item.stem, item.why, ...item.options]) {
            assert.equal(typeof value, 'string', item.name);
            assert.ok(value.trim().length > 0, item.name);
        }
        assert.equal(new Set(item.options.map(option => option.trim())).size, LETTERS.length, item.name);
    }
});

test('章节覆盖教程 1 至 11 章，最后五道使用英文题干和选项', () => {
    const chapters = new Set();
    questions.forEach((item, index) => {
        assert.match(item.ref, SECTION_PATTERN);
        chapters.add(Number.parseInt(item.ref, 10));
        const english = index >= QUESTION_COUNT - ENGLISH_COUNT;
        assert.equal(item.name.startsWith('专业英语'), english);
        assert.equal(CHINESE_CHARACTER.test(item.stem), !english);
        if (english) {
            assert.doesNotMatch(item.options.join(' '), CHINESE_CHARACTER);
        }
    });
    assert.deepEqual(chapters, new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
});

test('逐题遍历所有可选项并检查空答，每题只有一个正确答案', () => {
    assert.equal(ANSWERS.length, QUESTION_COUNT);
    const counts = Array(LETTERS.length).fill(0);
    questions.forEach((item, index) => {
        const correct = LETTERS.indexOf(ANSWERS[index]);
        assert.ok(correct >= 0);
        assert.equal(item.answer, correct, item.name);
        counts[correct] += 1;
        assert.deepEqual(grade(item, []), [false]);
        for (const choice of item.options.keys()) {
            assert.deepEqual(grade(item, [String(choice)]), [choice === correct], item.name);
        }
    });
    assert.deepEqual(counts, [19, 19, 19, 18]);
});

test('复算流水线、地址位数、页偏移、索引块和回绕后的队列容量', () => {
    const pipelineCycles = 5 + (12 - 1);
    assert.equal(getAnswerText(2), pipelineCycles * 3 + ' ns');
    const groupCount = (32 * 1024) / 64 / 4;
    assert.equal(getAnswerText(3), 32 - Math.log2(groupCount) - Math.log2(64) + ' 位');
    const physicalAddress = 9 * 4096 + (0x3A86 % 4096);
    assert.equal(getAnswerText(12), '0x' + physicalAddress.toString(16).toUpperCase());
    assert.equal(getAnswerText(15), (8 + 4096 / 4) * 4 + ' KiB');
    const usedSlots = (4 - 9 + 12) % 12;
    assert.equal(getAnswerText(18), 12 - 1 - usedSlots + ' 次');
});

test('按最后使用时间复现缺页，命中也必须刷新次序', () => {
    const capacity = 3;
    const recent = [];
    let faults = 0;
    for (const page of [1, 2, 3, 1, 4, 2, 1, 3, 4]) {
        const index = recent.indexOf(page);
        if (index < 0) {
            faults += 1;
            if (recent.length === capacity) {
                recent.shift();
            }
        } else {
            recent.splice(index, 1);
        }
        recent.push(page);
    }
    assert.equal(getAnswerText(13), faults + ' 次');
});

test('背包逐件逆序更新，禁止重复选择同一件物品', () => {
    const capacity = 8;
    const values = Array(capacity + 1).fill(0);
    for (const [weight, value] of [[3, 6], [4, 9], [5, 10], [6, 13]]) {
        for (let limit = capacity; limit >= weight; limit -= 1) {
            values[limit] = Math.max(values[limit], values[limit - weight] + value);
        }
    }
    assert.equal(getAnswerText(27), String(values[capacity]));
});

test('检验 TCP 数据缺口、两跳存储转发及模型上下文的剩余空间', () => {
    assert.equal(getAnswerText(61), String(1000 + 200));
    const lengthInBits = 1500 * 8;
    const milliseconds = lengthInBits / 12_000 + lengthInBits / 6_000 + 2;
    assert.equal(getAnswerText(63), milliseconds + ' ms');
    const available = 8192 - 1560 - 432 - 1200;
    assert.equal(getAnswerText(69), Math.floor(available / 800) + ' 份');
});
