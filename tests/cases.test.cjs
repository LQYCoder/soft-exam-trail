'use strict';

/**
 * 应用技术离线测试。答案按题干另行推导，防止把配置本身当作正确性证明。
 * @author Codex
 * @since 2026/12/23
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { CASE_PAPERS, gradeCase } = require('../cases.js');

const A = 0;
const B = 1;
const FLOW = 0;
const DATABASE = 1;
const UML = 2;
const ALGORITHM = 3;
const CPP = 4;
const JAVA = 5;
const CASE_SCORE = 15;
const PAPER_SCORE = 75;
const FIELD_COUNT = 6;
const PROHIBITED_HTML = /<(?:script|iframe|object|embed|style|link)\b|\s(?:on\w+|href|src|style)=/iu;
const EXPECTED = [
    [
        ['维修员', '设备台账', '派工单', '原工单', 'E1', '维修结果'],
        ['多对多', '工号', '仓库号,商品号,盘点日', '1NF', 'HAVING', 'DISTINCT'],
        ['组合', '泛化', '1..*', '0..*', '1', '2100'],
        ['capacity', 'weight[i]', 'j-weight[i]', 'value[i]', '13', '16'],
        ['策略模式', 'Checkout', 'override', '&next', '1129', '1055'],
        ['策略模式', 'Checkout', 'implements', 'next', '1129', '1055']
    ],
    [
        ['参与者', '报名库', '活动规则', '签到标记', 'E2', '核销回执'],
        ['队号,轮次,评委号', '一对多', '2NF', '导师号,学院号', 'AVG', 'WHERE'],
        ['通过', '已取消', '0<n≤m', '开门', '已取消', '已结束'],
        ['1', 'mid', '<=', 'mid-i', '6', 'O(n log n)'],
        ['装饰模式', 'Layer', 'Label', 'inner.text()', '![OK]', '[!OK]'],
        ['装饰模式', 'Layer', 'Label', 'inner.text()', '![OK]', '[!OK]']
    ]
];

/** 逐空断言既检查目标位置，也能发现判分函数误把相邻空互相影响的情况。 */
function checkSingleField(version, topic, position, submitted, expected) {
    const answers = [...EXPECTED[version][topic]];
    answers[position] = submitted;
    const marks = Array(FIELD_COUNT).fill(true);
    marks[position] = expected;
    assert.deepEqual(gradeCase(CASE_PAPERS[version][topic], answers), marks, String(submitted));
}

test('每卷四道必答加一个语言分支恰好 75 分，每案包含三个问题和六空', () => {
    assert.equal(CASE_PAPERS.length, EXPECTED.length);
    for (const paper of CASE_PAPERS) {
        assert.equal(paper.length, JAVA + 1);
        const totals = paper.map(item => {
            const questions = new Set(item.fields.map(field => field.label.split(' · ')[0]));
            assert.deepEqual([...questions], ['问题一', '问题二', '问题三']);
            assert.equal(item.fields.length, FIELD_COUNT);
            assert.ok(item.name && item.stem && item.ref);
            assert.match(item.material, /^<div class="case-material">/u);
            assert.match(item.material, /<(?:svg|table|code)\b/u);
            assert.doesNotMatch(item.material, PROHIBITED_HTML);
            for (const field of item.fields) {
                assert.ok(Number.isInteger(field.score) && field.score > 0);
                assert.ok(field.why && field.answers.length && field.answers.every(Boolean));
            }
            const score = item.fields.reduce((sum, field) => sum + field.score, 0);
            assert.equal(score, CASE_SCORE);
            return score;
        });
        for (const language of [CPP, JAVA]) {
            const required = totals.slice(FLOW, CPP).reduce((sum, score) => sum + score, 0);
            assert.equal(required + totals[language], PAPER_SCORE);
        }
    }
});

test('独立答案、所有明示等价写法、漏答和单空错误逐项判定', () => {
    for (const [version, paper] of CASE_PAPERS.entries()) {
        for (const [topic, item] of paper.entries()) {
            const expected = EXPECTED[version][topic];
            assert.deepEqual(item.fields.map(field => field.answers[0]), expected);
            assert.deepEqual(gradeCase(item, Object.freeze([...expected])), Array(FIELD_COUNT).fill(true));
            assert.deepEqual(gradeCase(item, []), Array(FIELD_COUNT).fill(false));
            for (const [position, field] of item.fields.entries()) {
                for (const alias of field.answers) {
                    checkSingleField(version, topic, position, alias, true);
                }
                checkSingleField(version, topic, position, '', false);
                checkSingleField(version, topic, position, '不确定', false);
            }
        }
    }
});

test('DFD 实体编号允许全角和小写，不能将两套试卷的输出终点混用', () => {
    checkSingleField(A, FLOW, 4, ' ｅ１ ', true);
    checkSingleField(B, FLOW, 4, 'e2', true);
    checkSingleField(B, FLOW, 4, 'E1', false);
    checkSingleField(B, FLOW, 3, '待核名单', false);
});

test('数据库题允许联合键换序，拒绝缺列、冗余列、重复列和 SQL 关键字拆分', () => {
    checkSingleField(A, DATABASE, 2, '（ 盘点日 、 仓库号 ， 商品号 ）', true);
    checkSingleField(B, DATABASE, 0, '评委号 + 队号 + 轮次', true);
    checkSingleField(B, DATABASE, 3, '{学院号 导师号}', true);
    checkSingleField(B, DATABASE, 1, '１：ｎ', true);
    checkSingleField(A, DATABASE, 4, 'Having', true);
    checkSingleField(A, DATABASE, 4, 'Hav ing', false);
    for (const wrong of ['仓库号,商品号', '仓库号,盘点日,仓库号', '商品号,仓库号,盘点日,工号', '仓库号,,盘点日,商品号']) {
        checkSingleField(A, DATABASE, 2, wrong, false);
    }
});

test('UML 多重性与闭区间边界不能颠倒，整数守卫可等价改写', () => {
    checkSingleField(A, UML, 2, '0..*', false);
    checkSingleField(A, UML, 3, '*', true);
    checkSingleField(B, UML, 2, 'm >= n >= 1', true);
    checkSingleField(B, UML, 2, '0 < n <= m', true);
    checkSingleField(B, UML, 2, '0 <= n <= m', false);
    checkSingleField(B, UML, 2, '0 < n < m', false);
});

test('C 填空允许算术空格和全角减号，操作符及标识符需完整', () => {
    checkSingleField(A, ALGORITHM, 2, '（j − weight[ i ]）', true);
    checkSingleField(A, ALGORITHM, 2, 'j - wei ght[i]', false);
    checkSingleField(B, ALGORITHM, 2, '< =', false);
    checkSingleField(B, ALGORITHM, 2, '<', false);
    checkSingleField(B, ALGORITHM, 3, 'mid - i', true);
});

test('归并时间复杂度区分大 O 和小 o，允许常见对数写法与交换因子', () => {
    const equivalent = [
        'O(n*lg(n))', 'O(n log₂ n)', 'O(n log_2(n))', 'Ｏ（ｎ × ｌｇ（ｎ））',
        'O(n·ln(n))', 'O(n ⋅ log(n))', 'O(log(n)*n)', 'O(nlog10n)'
    ];
    const different = [
        'o(n log n)', 'ｏ（ｎ×ｌｇ（ｎ））', 'O(n log² n)', 'O(n log_1 n)', 'O(n*lg(n)',
        'O(log n)', 'O(n)', 'O(n²)', 'O(n*lg(n)*n)', 'O(n+lg(n))', 'O(n log N)'
    ];
    for (const alias of equivalent) {
        checkSingleField(B, ALGORITHM, 5, alias, true);
    }
    for (const wrong of different) {
        checkSingleField(B, ALGORITHM, 5, wrong, false);
    }
});

test('语言选答区分指针、引用、方法名大小写和字符串顺序', () => {
    checkSingleField(A, CPP, 3, '& next', true);
    checkSingleField(A, CPP, 3, 'next', false);
    checkSingleField(A, JAVA, 3, '&next', false);
    checkSingleField(A, JAVA, 2, 'Implements', false);
    checkSingleField(B, CPP, 3, 'this->inner.text()', true);
    checkSingleField(B, JAVA, 3, 'this->inner.text()', false);
    checkSingleField(B, JAVA, 3, 'inner.Text()', false);
    checkSingleField(B, JAVA, 4, '[!OK]', false);
    checkSingleField(B, CPP, 4, '![ok]', false);
});

test('无效、超长及标记输入不执行也不计分，多余元素不影响已有答案', () => {
    const item = CASE_PAPERS[A][ALGORITHM];
    const invalid = [null, undefined, 13, {}, '13'.padEnd(1024), '<b>16</b>'];
    assert.deepEqual(gradeCase(null, []), []);
    assert.deepEqual(gradeCase(item, invalid), Array(FIELD_COUNT).fill(false));
    assert.deepEqual(gradeCase(item, null), Array(FIELD_COUNT).fill(false));
    assert.deepEqual(gradeCase(item, [...EXPECTED[A][ALGORITHM], '多余答案']), Array(FIELD_COUNT).fill(true));
    assert.match(CASE_PAPERS[A][CPP].material, /&amp;first/u);
    assert.match(CASE_PAPERS[B][CPP].material, /&lt;string&gt;/u);
});

test('穷举装箱样例的所有子集，再用直接两两比较独立核对逆序对数', () => {
    const weights = [2, 3, 4, 5];
    const values = [4, 5, 7, 8];
    const capacity = 8;
    let bestValue = 0;
    for (let mask = 0; mask < 2 ** weights.length; mask++) {
        let used = 0;
        let gained = 0;
        for (const [index, weight] of weights.entries()) {
            if (mask & (1 << index)) {
                used += weight;
                gained += values[index];
            }
        }
        if (used <= capacity) {
            bestValue = Math.max(bestValue, gained);
        }
    }
    checkSingleField(A, ALGORITHM, 4, String(bestValue), true);

    const sample = [4, 1, 3, 1, 2];
    const inversions = sample.reduce((total, current, index) => {
        return total + sample.slice(index + 1).filter(next => current > next).length;
    }, 0);
    checkSingleField(B, ALGORITHM, 4, String(inversions), true);
});
