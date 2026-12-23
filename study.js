'use strict';

/**
 * 历年题、案例和全卷模考共用同一份题目对象。模考期间只渲染试题，交卷后才生成解析。
 * @author Codex
 * @since 2026/12/23
 */
const StudyHub = (() => {
    const BANK = ExamKit.buildBank(MOCK_CHOICES, CASE_PAPERS, PAST_PAIRS);
    const ALL = Array.from(BANK.values());
    const SESSION_KEY = 'simulation.1';
    const HISTORY_KEY = 'workbook.1';
    const MAX_ATTEMPTS = 1_000_000;
    const PREVIEW_LENGTH = 46;
    const PAGE_SIZE = 12;
    const SECOND = 1000;
    const FINAL_LEVEL = ExamKit.REVIEW_DAYS.length;
    const FILTERS = {
        past: '历年真题', current: '新版适用', legacy: '旧题辨析', variant: '原创变式',
        case: '案例库', mock: '模考单选'
    };
    const REASONS = ['未分类', '概念混淆', '计算失误', '漏读条件', '表达不完整', '时间不足', '不确定'];
    const CATEGORIES = ['数据流图', '数据库设计', 'UML', 'C 算法', 'C++ 设计模式', 'Java 设计模式'];
    const TIMING_SOURCE = 'https://gxt.hunan.gov.cn/gxt/rkb/jsjtzgg/202610/t20261016_34082960.html';
    const FORMAT_SOURCE = 'https://m.cnitpm.com/pm1/188205jwiq2bwvwp.html';
    let state = ExamKit.restore(readSaved(SESSION_KEY), BANK);
    let history = readHistory();
    let filter = 'past';
    let selectedPaper = 'all';
    let pageIndex = 0;
    let reviewFilter = 'pending';
    let reportTab = 'missed';
    let practiceQueue = [];
    let practiceIndex = 0;
    let timer;
    let activeReview;
    let showingSetup = false;

    /** 本地只信任课件已知编号。原始作答仅在当前模考快照中保留。 */
    function readHistory() {
        const raw = readSaved(HISTORY_KEY);
        const result = {};
        for (const item of ALL) {
            const entry = raw?.[item.id];
            if (!Number.isInteger(entry?.attempts) || entry.attempts < 1 || entry.attempts > MAX_ATTEMPTS) {
                continue;
            }
            const task = entry.task;
            const valid = Number.isInteger(task?.level) && task.level >= 0 && task.level <= FINAL_LEVEL
                && Number.isSafeInteger(task.due) && task.due >= 0 && Number.isFinite(new Date(task.due).getTime());
            result[item.id] = {
                attempts: entry.attempts, task: valid ? { due: task.due, level: task.level } : null,
                reason: REASONS.includes(entry.reason) ? entry.reason : REASONS[0],
                lastPaper: Number.isSafeInteger(entry.lastPaper) ? entry.lastPaper : null
            };
        }
        return result;
    }

    function pending(item) {
        return history[item.id]?.task?.level < FINAL_LEVEL;
    }

    function due(item) {
        return pending(item) && history[item.id].task.due <= Date.now();
    }

    function counts() {
        return {
            pending: ALL.filter(pending).length, due: ALL.filter(due).length,
            attempts: Object.values(history).reduce((total, entry) => total + entry.attempts, 0)
        };
    }

    function updateEntry(id, correct, unsure, paper = null) {
        const old = history[id];
        if (paper !== null && old?.lastPaper === paper) {
            return;
        }
        const previous = old?.task;
        const task = ExamKit.schedule(previous, correct && !unsure, Date.now());
        history[id] = {
            task, reason: unsure ? '不确定' : old?.reason || REASONS[0],
            attempts: Math.min(MAX_ATTEMPTS, (old?.attempts || 0) + 1),
            lastPaper: paper ?? old?.lastPaper ?? null
        };
    }

    function storeHistory() {
        save(HISTORY_KEY, history);
        markLearningDay();
    }

    function trigger(action, text, value = '', style = 'soft') {
        return `<button type="button" data-study="${action}" class="${style}" data-key="${value}">${text}</button>`;
    }

    function source(item) {
        if (item.source === undefined) {
            return `第 6 版 · ${item.ref}`;
        }
        const [period, link, publisher] = PAPER_SOURCES[item.source];
        return `<a href="${link}" target="_blank" rel="noopener noreferrer">
            ${item.edition ? '关联' : '来源'} · ${period} 第 ${item.number} 题 · ${publisher} ↗</a>`;
    }

    function bankTitle(item) {
        if (!item.fields) {
            return item.name;
        }
        const title = item.name.split(' · ').at(-1);
        return `${CATEGORIES[item.number - 1]} · ${title}`;
    }

    function row(item, review = false) {
        const record = history[item.id];
        let stateLabel = record ? '已作答' : '';
        if (record?.task) {
            const day = new Date(record.task.due);
            const date = `${day.getMonth() + 1} 月 ${day.getDate()} 日`;
            const next = due(item) ? '今日到期' : date + '复习';
            stateLabel = pending(item) ? `${record.reason} · ${next}` : '已完成复习';
        }
        // 顺序练习卡片不提前展示答案中的术语，题解与错题列表才按具体考点定位。
        const preview = item.stem.length > PREVIEW_LENGTH ? item.stem.slice(0, PREVIEW_LENGTH) + '…' : item.stem;
        const caption = review || item.fields ? bankTitle(item) : escapeText(preview);
        const extra = review ? trigger('explain', '题解', item.id, 'quiet') : '';
        const variant = review && item.alternate ? trigger('one', '变式', item.alternate, 'quiet') : '';
        return `<article class="bank-row">
            <div><small>${item.label}　${stateLabel}</small><strong>${caption}</strong>
                <div class="muted">${source(item)}</div></div>
            <div class="actions">${Tutor.link(item.id)}${extra}${variant}
                ${trigger('one', review ? '重练' : '开始练习', item.id)}</div>
        </article>`;
    }

    function filteredItems() {
        return ALL.filter(item => {
            const match = filter === 'past' ? ['current', 'legacy'].includes(item.kind) : item.kind === filter;
            return match && (selectedPaper === 'all' || String(item.source) === selectedPaper);
        });
    }

    function bankPage() {
        const items = filteredItems();
        const filters = Object.entries(FILTERS).map(([key, text]) =>
            trigger('filter', text, key, key === filter ? 'primary' : 'soft'));
        const periods = PAPER_SOURCES.map(([label], index) =>
            `<option value="${index}" ${String(index) === selectedPaper ? 'selected' : ''}>${label}</option>`);
        const selection = ['mock', 'case'].includes(filter) ? ''
            : `<select id="paper-filter" aria-label="按年份筛选"><option value="all">全部年份</option>
                ${periods.join('')}</select>`;
        const note = filter === 'case' ? 'A、B 各 6 道大题，每题 15 分。独立练习时两种语言都能做。'
            : filter === 'mock' ? '这 75 题也用于整卷模考。若想保留首次模拟成绩的参考价值，建议先做模考。'
            : '历年题按原题意重新表述，选项以本站为准。新版适用为按第 6 版做的考点映射，旧题需结合当时条件理解。';
        const start = pageIndex * PAGE_SIZE;
        const pages = Math.ceil(items.length / PAGE_SIZE);
        return `<div class="page-title"><h1>真题与案例</h1><p>${note}</p>
            <div class="actions filters">${filters.join('')}</div></div>
            <section class="panel">
                <div class="bank-top"><strong>${FILTERS[filter]} · ${items.length} 题</strong>${selection}
                    ${items.length ? trigger('group', '连续练习', '', 'primary') : ''}</div>
                ${items.slice(start, start + PAGE_SIZE).map(item => row(item)).join('') || '<p>本期未收录此类题目。</p>'}
                ${pages > 1 ? `<div class="actions">
                    ${pageIndex ? trigger('page', '上一页', pageIndex - 1) : ''} ${pageIndex + 1} / ${pages}
                    ${pageIndex + 1 < pages ? trigger('page', '下一页', pageIndex + 1) : ''}</div>` : ''}
            </section>`;
    }

    /** 同时显示近期复习和已完成记录。答对后要在不同日期复测，避免当天重复刷题。 */
    function workbook() {
        const items = ALL.filter(item => history[item.id]?.task);
        const overdue = items.filter(due);
        const actions = [['pending', '待复习'], ['due', '今日到期'], ['done', '已完成']];
        const subset = items.filter(item => reviewFilter === 'done' ? !pending(item)
            : reviewFilter === 'due' ? due(item) : pending(item));
        subset.sort((left, right) => history[left.id].task.due - history[right.id].task.due);
        const buttons = actions.map(([key, label]) =>
            trigger('review-filter', label, key, key === reviewFilter ? 'primary' : 'soft'));
        return `<section class="panel workbook">
            <div class="section-head"><h2>题库与模考 · ${items.filter(pending).length} 项待复习</h2>
                ${overdue.length ? trigger('due', '复习到期题') : ''}</div>
            <p class="muted">错误、漏答和标记题从次日开始复习。到期答对后间隔 3 天、7 天再检验，提前练不跳级。</p>
            <div class="actions filters">${buttons.join('')}</div>
            ${subset.map(item => row(item, true)).join('') || '<p class="muted">此列表还没有记录。</p>'}</section>`;
    }

    /** 只有静态课件材料可直接插入页面。题干、缓存作答和代码片段都按文本转义。 */
    function inputs(item, answers) {
        if (item.options) {
            return item.options.map((option, index) => `<label class="option">
                <input type="radio" name="answer" value="${index}" ${String(index) === answers[0] ? 'checked' : ''}>
                <b>${LETTERS[index]}</b><span>${escapeText(option)}</span></label>`).join('');
        }
        return item.fields.map((field, index) => `<label class="field">
            ${escapeText(field.label)} <small>（${field.score} 分）</small>
            <input type="text" autocomplete="off" maxlength="${ExamKit.MAX_LENGTH}" data-field="${index}"
                value="${escapeText(answers[index] || '')}"></label>`).join('');
    }

    function questionBody(item, answers = []) {
        return `<h3 class="stem">${escapeText(item.stem)}</h3>${item.material || ''}
            <fieldset id="answer-area" aria-label="填写答案">${inputs(item, answers)}</fieldset>`;
    }

    function readValues(item) {
        const panel = document.querySelector('#answer-area');
        if (item.options) {
            return [panel.querySelector(':checked')?.value || ''];
        }
        return Array.from(panel.querySelectorAll('input'), control => control.value);
    }

    function explanation(item, values, detail) {
        const result = ExamKit.grade(item, values, gradeCase);
        if (item.options) {
            const choice = item.options[Number(values[0])];
            const response = values[0] && choice ? escapeText(choice) : '未答';
            return `<p>参考答案 · ${LETTERS[item.answer]}　${escapeText(item.options[item.answer])}</p>
                ${detail ? `<p>你的选择 · ${response}</p>` : ''}<p>${escapeText(item.why)}</p>`;
        }
        return item.fields.map((field, index) => {
            const score = result.marks[index] ? field.score : 0;
            const own = detail ? `<br>你的答案 · ${escapeText(values[index] || '未答')}　${score} / ${field.score} 分` : '';
            return `<p><b>${escapeText(field.label)}</b>${own}<br>参考 · ${escapeText(field.answers[0])}
                <br>${escapeText(field.why)}</p>`;
        }).join('') + '<p class="muted">本站按预设等价答案匹配，其他合理表述可能漏判，请逐空核对。</p>';
    }

    function showExplanation(id, values) {
        const item = BANK.get(id);
        const list = item.options?.map((text, index) => `<p>${LETTERS[index]}　${escapeText(text)}</p>`).join('') || '';
        openLesson(bankTitle(item), `<small>${source(item)}</small><p>${escapeText(item.stem)}</p>
            ${item.material || ''}${list}
            <div class="feedback">${explanation(item, values || [], Boolean(values))}</div>
            ${Tutor.link(id)}`);
    }

    function drill(ids) {
        if (ids.length) {
            practiceQueue = ids;
            practiceIndex = 0;
            openPractice();
        }
    }

    function openPractice() {
        const item = BANK.get(practiceQueue[practiceIndex]);
        activeReview = null;
        const title = item.fields ? CATEGORIES[item.number - 1] : '基础知识 · 单项选择';
        openLesson(title, `<div class="muted">${item.label} · ${practiceIndex + 1} / ${practiceQueue.length}
            <br>${source(item)}</div>${Tutor.link(item.id)}${questionBody(item)}
            <label class="unsure"><input type="checkbox" id="uncertain">不确定，加入复习</label>
            <div class="actions end">${trigger('grade', '提交答案', item.id, 'primary')}</div>
            <div id="drill-feedback" role="status"></div>`);
    }

    function reasonControl(id) {
        const choices = REASONS.map(reason =>
            `<option ${reason === history[id].reason ? 'selected' : ''}>${reason}</option>`);
        return `<label>我的错因　<select id="reason" data-id="${id}">${choices.join('')}</select></label>`;
    }

    function checkPractice(id) {
        if (activeReview === id) {
            return;
        }
        const item = BANK.get(id);
        const values = readValues(item).map(value => value.trim());
        const target = document.querySelector('#drill-feedback');
        if (!values.some(Boolean)) {
            target.textContent = '请先作答。';
            return;
        }
        activeReview = id;
        const result = ExamKit.grade(item, values, gradeCase);
        const uncertain = document.querySelector('#uncertain');
        updateEntry(id, result.correct, uncertain.checked);
        storeHistory();
        uncertain.disabled = true;
        LESSON.querySelector('fieldset').disabled = true;
        LESSON.querySelector('[data-study="grade"]').remove();
        const paired = item.alternate ? trigger('paired', '同考点变式', item.alternate) : '';
        const next = practiceIndex + 1 < practiceQueue.length ? trigger('next', '下一题', '', 'primary')
            : trigger('exit-drill', '结束练习', '', 'primary');
        const score = item.fields ? `本题 ${result.points} / 15 分` : result.correct ? '回答正确' : '回答错误';
        target.innerHTML = `<div tabindex="-1" class="feedback ${result.correct ? '' : 'missed'}">
            <b>${score} · ${item.name}</b>
            ${explanation(item, values, true)}</div>
            ${pending(item) ? reasonControl(id) : ''}<div class="actions end">${paired}${next}</div>`;
        target.firstElementChild.focus();
        render();
    }

    function running() {
        return Boolean(state && state.stage !== 'done');
    }

    function configuration() {
        const resume = state?.stage === 'done' ? trigger('back-report', '查看上次报告', '', 'quiet') : '';
        return `<div class="page-title"><h1>全卷模考</h1>
            <p>两科连考，各 75 分，单科参考线 45 分。使用原创题，成绩仅作练习参考。</p></div>
            <section class="panel setup">
                <h2>配置本次考试</h2>
                <div class="summary"><div class="result-tile">基础知识<strong>75 道单选</strong>每题 1 分</div>
                    <div class="result-tile">应用技术<strong>6 选 5</strong>前 4 题必答，C++ 与 Java 二选一</div></div>
                <fieldset><legend>计时方式</legend>
                    <label class="option"><input type="radio" name="mode" value="standard" checked>
                    <span><b>严格计时 · 2026 下半年规则</b><br>全场 240 分钟。第一科 90 分钟后可交卷，
                    120 分钟时自动切科，节余时间留给第二科。全场满 180 分钟后可交最终卷。</span></label>
                    <label class="option"><input type="radio" name="mode" value="practice">
                    <span><b>自由练习</b><br>相同题量和时间上限，允许随时交卷。</span></label></fieldset>
                <label>应用技术试卷　<select id="case-paper"><option value="0">案例卷 A</option>
                    <option value="1">案例卷 B</option></select></label>
                <p>两套共用基础知识卷。交卷后不能返回上一科。切换页面和关闭浏览器不会暂停计时。
                    草稿只存本浏览器，新一轮会替换上次试卷报告，错题保留。</p>
                <p class="muted"><a href="${TIMING_SOURCE}" target="_blank" rel="noopener noreferrer">考务时限依据 ↗</a>
                    · <a href="${FORMAT_SOURCE}" target="_blank" rel="noopener noreferrer">历年题型参考 ↗</a>。
                    教程按第 6 版，2027 年具体考务安排待核实。</p>
                <div class="actions">${trigger('start', '开始模考 ' + icon('arrow', 18), '', 'primary')}${resume}</div>
            </section>`;
    }

    function saveState() {
        save(SESSION_KEY, state);
        const warning = document.querySelector('#draft-status');
        if (warning) {
            warning.textContent = temporary ? '存储不可用，刷新会丢失进度' : '已保存到本浏览器';
        }
    }

    function begin() {
        const mode = MAIN.querySelector('input[name="mode"]:checked').value;
        state = ExamKit.start(mode, Number(MAIN.querySelector('#case-paper').value), Date.now());
        showingSetup = false;
        reportTab = 'missed';
        saveState();
        render();
        window.scrollTo(0, 0);
    }

    function activeIds() {
        return ExamKit.listIds(state)[state.stage];
    }

    function answered(id) {
        return ExamKit.complete(BANK.get(id), state.answers[id]);
    }

    function panelClasses(id, index) {
        return [answered(id) ? 'answered' : '', state.position === index ? 'viewing' : '',
            state.flags[id] ? 'flagged' : ''].join(' ');
    }

    function jumpPanel() {
        const ids = activeIds();
        const controls = ids.map((id, index) => {
            const label = state.stage === 'theory' ? String(index + 1) : CATEGORIES[BANK.get(id).number - 1];
            const status = answered(id) ? '已答' : '未完成';
            const mark = state.flags[id] ? '，已标记' : '';
            return `<button data-study="jump" data-key="${index}" class="${panelClasses(id, index)}"
                aria-label="${label}，${status}${mark}">${label}</button>`;
        });
        return `<h3>答题卡　${ids.filter(answered).length} / ${ids.length}</h3>
            <small>绿色已答 · 橙点标记 · 描边当前题</small>
            <div class="jump-grid ${state.stage}">${controls.join('')}</div>`;
    }

    function workingPage() {
        const ids = activeIds();
        const id = ids[state.position];
        const item = BANK.get(id);
        const theory = state.stage === 'theory';
        const title = theory ? '基础知识' : '应用技术';
        const status = state.mode === 'standard' ? '严格计时' : '自由练习';
        const type = theory ? '单选 · 1 分' : CATEGORIES[item.number - 1] + ' · 15 分';
        const previous = state.position ? trigger('jump', '上一题', state.position - 1) : '';
        const next = state.position < ids.length - 1 ? trigger('jump', '下一题', state.position + 1, 'primary') : '';
        const options = [4, 5].map(index =>
            trigger('language', CATEGORIES[index], index, state.language === index ? 'primary' : 'soft'));
        const selector = theory ? '' : `<div class="language"><b>选答题 · 仅计所选语言</b>
            <div class="actions">${options.join('')}</div></div>`;
        const flag = state.flags[id] ? '取消标记' : '标记此题';
        const mode = state.paper ? 'B' : 'A';
        return `<div class="exam-bar">
            <div><strong>${title} · ${status}</strong>　<small>${theory ? '共用卷' : '卷 ' + mode}</small></div>
            <div>本阶段剩余 <b id="exam-time" role="timer"></b></div>
            ${trigger('leave', '放弃本次', '', 'quiet')}</div>
            <div class="exam-layout"><section class="panel exam-sheet">
                <div class="section-head"><strong>第 ${item.number} 题 · ${type}</strong>
                    ${trigger('flag', icon('flag', 16) + flag, '', 'quiet')}</div>
                ${questionBody(item, state.answers[id])}
                <div class="actions end">${previous}${next}</div></section>
                <aside class="panel exam-side">${selector}<div id="jump-panel">${jumpPanel()}</div>
                    <small id="draft-status">${temporary ? '无法持久保存，请勿刷新' : '已保存到本浏览器'}</small>
                    <button id="exam-submit" class="primary" data-study="submit">
                        ${theory ? '交卷并进入应用技术' : '提交全卷'}</button>
                    <p class="muted" id="submit-note"></p></aside></div>`;
    }

    /** 刷新答题卡而不重建文本框，输入法组词过程与光标位置不受影响。 */
    function capture() {
        if (!running() || changeStage(false)) {
            return;
        }
        const id = activeIds()[state.position];
        state.answers[id] = readValues(BANK.get(id));
        saveState();
        document.querySelector('#jump-panel').innerHTML = jumpPanel();
    }

    function navigate(position) {
        if (changeStage(false) || !activeIds()[position]) {
            return;
        }
        state.position = position;
        saveState();
        render();
        MAIN.focus();
        window.scrollTo(0, 0);
    }

    function confirmation(leave) {
        if (changeStage(false)) {
            return;
        }
        const remaining = activeIds().filter(id => !answered(id)).length;
        const title = leave ? '放弃本次模考？' : state.stage === 'theory' ? '提交基础知识？' : '提交全部试卷？';
        const text = leave ? '本场草稿会被清除，不计成绩。已保存的错题不受影响。'
            : `本阶段还有 ${remaining} 题未完成。未答部分不计分，提交后不能回到本阶段修改。`;
        openPanel(OVERLAY, title, `<p>${text}</p><div class="actions end">
            ${button('close', '继续答题')}${trigger(leave ? 'abandon' : 'confirm', '确认' + (leave ? '放弃' : '交卷'),
                '', 'primary')}</div>`);
    }

    function recordExam() {
        const scores = ExamKit.report(state, BANK, gradeCase);
        for (const entry of [...scores.theory.results, ...scores.cases.results]) {
            updateEntry(entry.id, entry.correct, entry.flagged, state.started);
        }
        storeHistory();
    }

    /** 定时器、点击、重新打开页面都走同一个判定，禁止通过切换页面重置科目时间。 */
    function changeStage(manual) {
        if (!running()) {
            return false;
        }
        const next = ExamKit.advance(state, Date.now(), manual);
        if (next === state) {
            return false;
        }
        OVERLAY.close();
        state = next;
        if (state.stage === 'done') {
            recordExam();
        }
        saveState();
        render();
        window.scrollTo(0, 0);
        return true;
    }

    function tick() {
        if (!running() || changeStage(false)) {
            return;
        }
        const clock = ExamKit.clock(state, Date.now());
        const target = document.querySelector('#exam-time');
        if (!target) {
            return;
        }
        target.textContent = ExamKit.remainingText(clock.remaining);
        const text = clock.wait ? `${ExamKit.remainingText(clock.wait)} 后可交卷` : '当前可以交卷';
        const total = ExamKit.remainingText(clock.totalRemaining);
        document.querySelector('#submit-note').textContent = text + ' · 全场剩余 ' + total;
        document.querySelector('#exam-submit').disabled = clock.wait > 0;
    }

    function reportPage() {
        const results = ExamKit.report(state, BANK, gradeCase);
        const list = [...results.theory.results, ...results.cases.results];
        const passed = results.theory.passed && results.cases.passed;
        const tiles = [['基础知识', results.theory], ['应用技术', results.cases]].map(([title, section]) =>
            `<div class="result-tile">${title} · ${section.passed ? '达到参考线' : '需加强'}
                <strong>${section.score} / ${ExamKit.SCORE_LIMIT}</strong></div>`);
        const choices = [['missed', '错题与标记'], ['theory', '基础知识'], ['cases', '应用技术']];
        const tabs = choices.map(([key, text]) =>
            trigger('report-filter', text, key, key === reportTab ? 'primary' : 'soft'));
        const shown = reportTab === 'missed' ? list.filter(item => !item.correct || item.flagged)
            : results[reportTab].results;
        const rows = shown.map(entry => {
            const item = BANK.get(entry.id);
            const label = item.fields ? '案例' : '单选';
            const result = `${entry.points} / ${item.fields ? 15 : 1} 分`;
            return `<div class="bank-row"><div><strong>${label} ${item.number} · ${bankTitle(item)}</strong>
                <small>${result} ${entry.flagged ? ' · 已标记' : ''}</small></div>
                <div class="actions">${Tutor.link(item.id)}${trigger('report-item', '逐题解析', item.id)}</div></div>`;
        });
        const time = ExamKit.remainingText(state.submitted - state.started);
        return `<div class="page-title"><h1>模考报告</h1>
            <p>${passed ? '两科均达到练习参考线' : '两科需要分别达到 45 分'} · 用时 ${time}
                · ${state.mode === 'standard' ? '严格计时' : '自由练习'} · 案例卷 ${state.paper ? 'B' : 'A'}</p></div>
            <section class="panel"><div class="summary">${tiles.join('')}</div>
                <p>未答空按零分处理。案例按预设写法匹配，合理的其他写法可能漏判。此报告仅供练习。</p>
                <div class="actions filters">${trigger('setup', '再考一次')}
                    <a class="soft" href="#review">去错题本</a></div></section>
            <section class="panel workbook"><div class="actions filters">${tabs.join('')}</div>
                ${rows.join('') || '<p>本次没有错题或标记题。</p>'}</section>`;
    }

    function examPage() {
        if (running()) {
            return workingPage();
        }
        return state && !showingSetup ? reportPage() : configuration();
    }

    /** 页面重绘时始终先释放原定时器。试卷期间关闭讲解和跨页入口，只保留作答与显式放弃。 */
    function afterRender() {
        clearInterval(timer);
        document.body.classList.toggle('testing', running());
        if (running()) {
            timer = setInterval(tick, SECOND);
            tick();
        }
    }

    function resetFilter(key) {
        selectedPaper = 'all';
        filter = key;
        pageIndex = 0;
        render();
    }

    const COMMANDS = {
        filter: resetFilter,
        page: key => {
            pageIndex = Number(key);
            render();
            window.scrollTo(0, 0);
        },
        'review-filter': key => {
            reviewFilter = key;
            render();
        },
        group: () => drill(filteredItems().map(item => item.id)),
        one: id => drill([id]),
        due: () => drill(ALL.filter(due).map(item => item.id)),
        explain: id => showExplanation(id),
        grade: checkPractice,
        paired: id => {
            // 已在本轮队列内的配对题跳转到原位置，防止来回点击导致队列无限增长。
            const existing = practiceQueue.indexOf(id);
            if (existing >= 0) {
                practiceIndex = existing;
            } else {
                practiceIndex++;
                practiceQueue.splice(practiceIndex, 0, id);
            }
            openPractice();
        },
        next: () => {
            practiceIndex++;
            openPractice();
        },
        'exit-drill': () => LESSON.close(),
        start: begin,
        jump: key => navigate(Number(key)),
        flag: () => {
            const id = activeIds()[state.position];
            state.flags[id] = !state.flags[id];
            navigate(state.position);
        },
        language: key => {
            state.language = Number(key);
            navigate(ExamKit.REQUIRED_COUNT);
        },
        submit: () => confirmation(false),
        confirm: () => changeStage(true),
        leave: () => confirmation(true),
        abandon: () => {
            OVERLAY.close();
            state = null;
            saveState();
            render();
        },
        setup: () => {
            showingSetup = true;
            render();
            window.scrollTo(0, 0);
        },
        'back-report': () => {
            showingSetup = false;
            render();
        },
        'report-filter': key => {
            reportTab = key;
            render();
        },
        'report-item': id => showExplanation(id, state.answers[id] || [])
    };

    document.addEventListener('click', event => {
        const control = event.target.closest('[data-study]');
        if (control && Object.hasOwn(COMMANDS, control.dataset.study)) {
            // 在修改标记、选答语言或确认放弃前先处理过期，避免最后一秒的操作改变已截止的答卷。
            if (running() && changeStage(false)) {
                return;
            }
            COMMANDS[control.dataset.study](control.dataset.key);
        }
    });
    MAIN.addEventListener('input', event => {
        if (running() && event.target.closest('#answer-area')) {
            capture();
        }
    });
    MAIN.addEventListener('change', event => {
        if (event.target.id === 'paper-filter') {
            selectedPaper = event.target.value;
            pageIndex = 0;
            render();
        }
    });
    LESSON.addEventListener('change', event => {
        if (event.target.id === 'reason' && REASONS.includes(event.target.value)) {
            history[event.target.dataset.id].reason = event.target.value;
            save(HISTORY_KEY, history);
            render();
        }
    });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && running()) {
            tick();
        }
    });

    function refresh() {
        state = ExamKit.restore(readSaved(SESSION_KEY), BANK);
        history = readHistory();
        if (running()) {
            OVERLAY.close();
            LESSON.close();
        }
    }

    return { running, counts, drill, bankPage, workbook, examPage, afterRender, refresh };
})();
