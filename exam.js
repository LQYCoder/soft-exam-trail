'use strict';

/**
 * 双科计时和判卷。保存绝对时间戳而非倒计时的剩余值，后台节流及刷新不会延长考试。
 * 计时取自 2026 年下半年考务，试题结构为历年练习模板，新版大纲与考务规则独立维护。
 * @author Codex
 * @since 2026/12/23
 */
const ExamKit = (() => {
    const MINUTE = 60_000;
    const MINUTES_PER_HOUR = 60;
    const MAX_LENGTH = 128;
    const THEORY_COUNT = 75;
    const REQUIRED_COUNT = 4;
    const CASE_COUNT = 6;
    const JAVA_INDEX = 5;
    const PASS_SCORE = 45;
    const REVIEW_DAYS = [1, 3, 7];
    const SCORE_LIMIT = 75;
    const TIMINGS = {
        standard: { total: 240, earliest: 90, latest: 120, final: 180 },
        practice: { total: 240, earliest: 0, latest: 120, final: 0 }
    };

    /** 老题的出处、版本判断与配套变式相互独立，保留原期次和题号作为来源索引。 */
    function buildBank(choices, papers, pairs) {
        const bank = new Map();
        choices.forEach((item, index) => {
            const id = 'choice-' + index;
            bank.set(id, { ...item, id, kind: 'mock', label: '原创单选', number: index + 1 });
        });
        papers.forEach((paper, edition) => {
            paper.forEach((item, index) => {
                const id = `case-${edition}-${index}`;
                const alternate = `case-${1 - edition}-${index}`;
                const label = edition ? '原创变式 B' : '原创案例 A';
                bank.set(id, { ...item, id, kind: 'case', label, alternate, edition, number: index + 1 });
            });
        });
        pairs.forEach((item, index) => {
            item.pair.forEach(([stem, options, answer, why], edition) => {
                const kind = edition ? 'variant' : item.legacy ? 'legacy' : 'current';
                const label = edition ? '原创变式' : item.legacy ? '旧题辨析' : '新版适用';
                const id = `past-${index}-${edition}`;
                const alternate = `past-${index}-${1 - edition}`;
                bank.set(id, {
                    id, stem, options, answer, why, kind, label, alternate, edition,
                    ref: item.ref, name: item.name, source: item.source, number: item.number
                });
            });
        });
        return bank;
    }

    /** 选答题在交卷前可切换。两份草稿分开保存，只有选中的一个版本计分。 */
    function listIds(state) {
        const theory = Array.from({ length: THEORY_COUNT }, (value, index) => 'choice-' + index);
        const cases = Array.from({ length: REQUIRED_COUNT }, (value, index) => `case-${state.paper}-${index}`);
        cases.push(`case-${state.paper}-${state.language}`);
        return { theory, cases };
    }

    function start(mode, paper, now) {
        if (typeof mode !== 'string' || !Object.hasOwn(TIMINGS, mode) || ![0, 1].includes(paper)) {
            throw new RangeError('未配置的试卷或模式');
        }
        return {
            mode, paper, started: now, stage: 'theory', position: 0, language: JAVA_INDEX,
            answers: {}, flags: {}, submitted: null
        };
    }

    function clock(state, now) {
        const timing = TIMINGS[state.mode];
        const theory = state.stage === 'theory';
        const elapsed = Math.max(0, now - state.started);
        const deadline = (theory ? timing.latest : timing.total) * MINUTE;
        const allowed = (theory ? timing.earliest : timing.final) * MINUTE;
        return {
            remaining: Math.max(0, deadline - elapsed),
            wait: Math.max(0, allowed - elapsed),
            totalRemaining: Math.max(0, timing.total * MINUTE - elapsed)
        };
    }

    /** 过期时直接跨越所有已过节点，防止休眠超过全场时限后重新开启案例作答。 */
    function advance(state, now, submit = false) {
        if (state.stage === 'done') {
            return state;
        }
        const { wait, remaining, totalRemaining } = clock(state, now);
        if (remaining > 0 && (!submit || wait > 0)) {
            return state;
        }
        if (totalRemaining <= 0 || state.stage === 'cases') {
            const end = state.started + TIMINGS[state.mode].total * MINUTE;
            return { ...state, stage: 'done', submitted: Math.min(now, end), position: 0 };
        }
        return { ...state, stage: 'cases', position: 0 };
    }

    /** 缓存内容不能决定题目选项、分值或渲染标记。草稿仅接受已知题号及限长字符串。 */
    function restore(raw, bank) {
        if (!raw || typeof raw.mode !== 'string' || !Object.hasOwn(TIMINGS, raw.mode) || ![0, 1].includes(raw.paper)
            || !Number.isSafeInteger(raw.started) || raw.started < 0 || raw.started > Date.now()
            || !['theory', 'cases', 'done'].includes(raw.stage)) {
            return null;
        }
        const state = start(raw.mode, raw.paper, raw.started);
        state.stage = raw.stage;
        state.language = raw.language === REQUIRED_COUNT ? REQUIRED_COUNT : JAVA_INDEX;
        if (state.stage === 'done') {
            const timing = TIMINGS[raw.mode];
            if (!Number.isSafeInteger(raw.submitted) || raw.submitted < raw.started + timing.final * MINUTE
                || raw.submitted > raw.started + timing.total * MINUTE) {
                return null;
            }
            state.submitted = raw.submitted;
        }
        const limit = state.stage === 'theory' ? THEORY_COUNT : REQUIRED_COUNT + 1;
        if (Number.isInteger(raw.position) && raw.position >= 0 && raw.position < limit) {
            state.position = raw.position;
        }
        const ids = listIds(state);
        const optional = state.language === JAVA_INDEX ? REQUIRED_COUNT : JAVA_INDEX;
        const all = [...ids.theory, ...ids.cases, `case-${state.paper}-${optional}`];
        for (const id of all) {
            const item = bank.get(id);
            if (!item) {
                return null;
            }
            if (raw.flags?.[id] === true) {
                state.flags[id] = true;
            }
            const entries = raw.answers?.[id];
            if (Array.isArray(entries)) {
                if (item.options && !['0', '1', '2', '3'].includes(entries[0])) {
                    continue;
                }
                const fields = item.fields?.length || 1;
                state.answers[id] = entries.slice(0, fields).map(value =>
                    typeof value === 'string' && value.length <= MAX_LENGTH ? value : '');
            }
        }
        return state;
    }

    function grade(item, values, checkCase) {
        const marks = item.fields ? checkCase(item, values) : [String(item.answer) === values[0]];
        const points = marks.reduce((sum, mark, index) =>
            sum + (mark ? item.fields?.[index].score ?? 1 : 0), 0);
        return { marks, points, correct: marks.every(Boolean) };
    }

    /** 两科各自有成绩和门槛，不将两科相加或使用平均分。 */
    function report(state, bank, checkCase) {
        if (state.stage !== 'done') {
            throw new Error('交卷后方可查看参考解析');
        }
        const ids = listIds(state);
        const section = list => {
            const results = list.map(id => {
                const values = state.answers[id] || [];
                return { id, ...grade(bank.get(id), values, checkCase), flagged: Boolean(state.flags[id]) };
            });
            const score = results.reduce((sum, item) => sum + item.points, 0);
            return { results, score, passed: score >= PASS_SCORE };
        };
        return { theory: section(ids.theory), cases: section(ids.cases) };
    }

    function complete(item, values) {
        if (!Array.isArray(values)) {
            return false;
        }
        const count = item.fields?.length || 1;
        if (item.options) {
            return values?.length === count && ['0', '1', '2', '3'].includes(values[0]);
        }
        return values?.length === count && values.every(value => typeof value === 'string' && value.trim());
    }

    /** 复习间隔按本地日历推进。当天重复提交不累积间隔复习次数，避免背选项刷进度。 */
    function schedule(previous, success, now) {
        if (success && !previous) {
            return null;
        }
        if (success && previous.due > now) {
            return previous;
        }
        const level = success ? Math.min(previous.level + 1, REVIEW_DAYS.length) : 0;
        const due = new Date(now);
        due.setDate(due.getDate() + (REVIEW_DAYS[level] || 0));
        due.setHours(0, 0, 0, 0);
        return { level, due: level === REVIEW_DAYS.length ? 0 : due.getTime() };
    }

    function remainingText(ms) {
        const seconds = Math.ceil(ms / 1000);
        const minutes = Math.floor(seconds / MINUTES_PER_HOUR);
        const fields = [Math.floor(minutes / MINUTES_PER_HOUR), minutes % MINUTES_PER_HOUR,
            seconds % MINUTES_PER_HOUR];
        return fields.map(number => String(number).padStart(2, '0')).join(':');
    }

    return {
        buildBank, listIds, start, clock, advance, restore, grade, report, complete, schedule, remainingText,
        TIMINGS, MAX_LENGTH, THEORY_COUNT, REQUIRED_COUNT, CASE_COUNT, PASS_SCORE, SCORE_LIMIT, REVIEW_DAYS
    };
})();

if (typeof module !== 'undefined') {
    module.exports = ExamKit;
}
