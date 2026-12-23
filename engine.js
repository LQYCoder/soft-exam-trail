'use strict';

/**
 * 无 DOM 依赖的题目判定、复习状态和交互演示，单元测试直接复用浏览器中的实现。
 * @author Codex
 * @since 2026/12/23
 */
const StudyEngine = (() => {
    const FIELD_SEPARATOR = /[,、，+＋和与\s]+/u;
    const OUTER_KEY_MARKS = /^[（({【]|[】})）]$/gu;
    const FIELD_SPACES = /\s+/gu;
    const SPLIT_IDENTIFIER = /[a-z]\s+[a-z]/u;
    const BYTE_RANGE = 256;
    const SIGN_MASK = BYTE_RANGE / 2;
    const MAX_COUNT = 1_000_000;
    const DIAGNOSIS = 0;
    const VARIANT = 1;
    const NOT_PENDING = -1;

    /** 自由输入不作为表达式执行，有限题型只接受确认过的等价写法。 */
    function matchesField(value, expected) {
        const trimmed = value.normalize('NFKC').trim();
        if (expected.includes(',')) {
            const names = trimmed.replace(OUTER_KEY_MARKS, '').trim().split(FIELD_SEPARATOR);
            return names.sort().join(',') === expected.split(',').sort().join(',');
        }

        if (expected.startsWith('mid') && SPLIT_IDENTIFIER.test(trimmed)) {
            return false;
        }
        const compact = trimmed.replace(FIELD_SPACES, '');
        switch (expected) {
            case 'mid+1':
                return ['mid+1', '1+mid', '(mid+1)', '(1+mid)'].includes(compact);
            case 'mid':
                return ['mid', '(mid)'].includes(compact);
            case '<':
                // 半开区间一直满足 low <= high，两端不等也能排除空区间。
                return ['<', '!=', '≠'].includes(trimmed);
            case '<=':
                return ['<=', '≤'].includes(trimmed);
            case '选课表':
                return ['选课表', '选课'].includes(compact);
            case '2NF':
                return ['2NF', '第二范式', '第2范式'].includes(compact.toUpperCase());
            default:
                return compact === expected;
        }
    }

    /** 每空独立返回结果，保留部分得分信息，避免把整道案例简单记为全错。 */
    function grade(question, values) {
        if (question.options) {
            return [values[0] === String(question.answer)];
        }
        return question.fields.map((field, index) => matchesField(values[index] ?? '', field[1]));
    }

    /** 不存原始作答。首次原题的答对数固定，只有另一个版本答对才能解除待复习标志。 */
    function record(previous, version, marks, unsure = false) {
        const points = marks.filter(Boolean).length;
        let pending = previous?.pending ?? NOT_PENDING;
        const correct = points === marks.length;
        if (!correct || unsure) {
            pending = version === DIAGNOSIS ? VARIANT : DIAGNOSIS;
        } else if (version === pending) {
            pending = NOT_PENDING;
        }

        return {
            first: previous?.first ?? (version === DIAGNOSIS ? points : null),
            attempts: Math.min(MAX_COUNT, (previous?.attempts ?? 0) + 1),
            pending,
            mistakes: (previous?.mistakes ?? false) || !correct,
            unsure: pending !== NOT_PENDING && (correct && (unsure || Boolean(previous?.unsure)))
        };
    }

    /** 浏览器缓存按不可信数据读取，异常分数与非法版本不进入题目索引。 */
    function readRecord(raw, maxPoints) {
        if (!raw || !Number.isInteger(raw.attempts) || raw.attempts < 1 || raw.attempts > MAX_COUNT) {
            return null;
        }
        const points = raw.first;
        if (points !== null && (!Number.isInteger(points) || points < 0 || points > maxPoints)) {
            return null;
        }
        if (![NOT_PENDING, DIAGNOSIS, VARIANT].includes(raw.pending) || typeof raw.mistakes !== 'boolean') {
            return null;
        }
        return {
            first: points,
            attempts: raw.attempts,
            pending: raw.pending,
            mistakes: raw.mistakes,
            unsure: raw.unsure === true
        };
    }

    /** 8 位补码正负分界是 1000 0000，最高位置位时扣掉一个完整的模。 */
    function signedByte(byte) {
        return byte >= SIGN_MASK ? byte - BYTE_RANGE : byte;
    }

    /** 按递归定义产生访问轨迹，同一份结点关系同时供图形与三种顺序使用。 */
    function traverse(nodes, order, id = 'A') {
        if (!id) {
            return [];
        }
        const [left, right] = nodes[id];
        const leftPath = traverse(nodes, order, left || null);
        const rightPath = traverse(nodes, order, right || null);
        switch (order) {
            case 'pre':
                return [id, ...leftPath, ...rightPath];
            case 'in':
                return [...leftPath, id, ...rightPath];
            case 'post':
                return [...leftPath, ...rightPath, id];
            default:
                throw new RangeError('不支持的遍历顺序');
        }
    }

    /** 操作历史很短，回放比同时维护三个可变指针更方便撤销和复位。 */
    function replayStack(history) {
        const input = Array.from('ABCD');
        const stack = [];
        const output = [];
        for (const operation of history) {
            if (operation === 'push' && input.length) {
                stack.push(input.shift());
            } else if (operation === 'pop' && stack.length) {
                output.push(stack.pop());
            }
        }
        return { input, stack, output };
    }

    /** 只标出样本中重复的投影，样本唯一并不能替代业务约束。 */
    function duplicateRows(rows, columns) {
        const keys = rows.map(row => JSON.stringify(columns.map(column => row[column])));
        return keys.map(key => keys.indexOf(key) !== keys.lastIndexOf(key));
    }

    return { grade, record, readRecord, signedByte, traverse, replayStack, duplicateRows };
})();

if (typeof module !== 'undefined') {
    module.exports = StudyEngine;
}
