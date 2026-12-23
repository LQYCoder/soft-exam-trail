'use strict';

/**
 * 个人备考页。所有内容来自随站课件，只有明确点击“向本机提问”才会产生模型请求。
 * @author Codex
 * @since 2026/12/23
 */
const MAIN = document.querySelector('#main');
const LESSON = document.querySelector('#lesson');
const OVERLAY = document.querySelector('#overlay');
const PREFIX = 'examTrail.2027.v1.';
const DAY_HISTORY = 366;
const WEEK_LENGTH = 7;
const MAX_FIELD = 48;
const TOPIC_IDS = TOPICS.map((topic, index) => index);
const CHOICES = TOPIC_IDS.filter(id => TOPICS[id].pair[0].options);
const CASES = TOPIC_IDS.filter(id => TOPICS[id].pair[0].fields);
const LABS = [
    ['bits', '补码转换', '切换二进制位'],
    ['stack', '入栈与出栈', '验证出栈顺序'],
    ['tree', '二叉树遍历', '逐步追踪节点'],
    ['keys', '联合主键', '找出重复记录'],
    ['schedule', '进程调度', '比较等待时间'],
    ['deadlock', '死锁检测', '拆开循环等待'],
    ['knapsack', '动态规划', '逐格填背包表'],
    ['strategy', '策略模式', '追踪对象调用']
];
const LETTERS = 'ABCD';
const LOCAL_SITE = 'http://127.0.0.1:4173';
const MILLISECONDS_PER_SECOND = 1000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const HTML_MARKS = /[&<>"']/g;
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
let temporary = false;
let records = TOPIC_IDS.map(loadRecord);
let days = readDays();
let quiz;
let currentLab;
let activeTopic = 0;
let weekOffset = 0;
let requestController;

/** 只有页面内固定课件和内部模板可以用作标记，作答、代码和模型回复均按纯文本处理。 */
function escapeText(value) {
    return String(value).replace(HTML_MARKS, character => ESCAPES[character]);
}

function readSaved(key) {
    try {
        return JSON.parse(localStorage.getItem(PREFIX + key));
    } catch (error) {
        // 单项损坏时忽略这一项，浏览器禁用存储时退到内存。
        temporary ||= !(error instanceof SyntaxError);
        return null;
    }
}

function save(key, value) {
    try {
        localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
        temporary = true;
    }
}

function loadRecord(id) {
    return StudyEngine.readRecord(readSaved('item.' + id), TOPICS[id].pair[0].fields?.length ?? 1);
}

function readDays() {
    const list = readSaved('days');
    if (!Array.isArray(list)) {
        return [];
    }
    return list.slice(-DAY_HISTORY).filter(day => typeof day === 'string' && DAY_PATTERN.test(day));
}

/** 按本地日历记学习日，午夜附近不按 UTC 把当天作答分到前一天。 */
function dayKey(date) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map(part => String(part).padStart(2, '0')).join('-');
}

function isAnswered(id) {
    return Number.isInteger(records[id]?.first);
}

function needsReview(id) {
    return records[id]?.pending >= 0;
}

function getDone(ids) {
    return ids.filter(isAnswered).length;
}

function sectionTitle(symbol, title) {
    return `<h2>${icon(symbol, 23)}${title}</h2>`;
}

function button(action, label, style = 'soft', value = '') {
    return `<button class="${style}" data-action="${action}" data-value="${value}">${label}</button>`;
}

/** 仅依据已作答的首套题统计进度。复习重复提交不提高首次诊断成绩。 */
function taskRow(symbol, title, note, ids, action) {
    const complete = ids && ids.every(isAnswered);
    const label = complete ? '查看结果' : ids?.some(isAnswered) ? '继续练习' : ids ? '开始练习' : '去复盘';
    return `<button class="task" data-action="${complete ? 'report' : action}">
        <span class="badge ${symbol}">${icon(symbol, 34)}</span>
        <span class="task-copy"><strong>${title}</strong><small>${note}</small></span>
        <span class="task-action">${complete ? icon('check', 16) : ''}${label}${icon('chevron', 15)}</span>
    </button>`;
}

function tasks() {
    const solved = getDone(TOPIC_IDS);
    const pending = TOPIC_IDS.filter(needsReview).length + StudyHub.counts().pending;
    const hint = pending ? `${pending} 项待复习，回顾失分原因` : '根据作答记录，针对薄弱考点练变式';
    return `<section class="panel tasks">
        <div class="section-head">${sectionTitle('list', '备考任务')}
            <span class="track"><progress value="${solved}" max="${TOPICS.length}"></progress>
                <b>${solved}</b> / ${TOPICS.length} 题</span></div>
        ${taskRow('study', '基础知识专项', '8 道单选题 · 约 8 分钟', CHOICES, 'choices')}
        ${taskRow('case', '应用技术案例', '2 道案例题 · 约 12 分钟', CASES, 'cases')}
        ${taskRow('review', '错题巩固', hint, null, 'review')}
    </section>`;
}

function calendar() {
    const today = new Date();
    const start = new Date(today);
    const monday = (today.getDay() + WEEK_LENGTH - 1) % WEEK_LENGTH;
    start.setDate(today.getDate() - monday + weekOffset * WEEK_LENGTH);
    const week = Array.from('一二三四五六日').map((day, index) => {
        const date = new Date(start);
        date.setDate(start.getDate() + index);
        const key = dayKey(date);
        const studied = days.includes(key);
        const active = key === dayKey(today) ? 'today' : '';
        return `<div class="${active} ${studied ? 'studied' : ''}" title="${key} ${studied ? '已学习' : ''}">
            <small>${day}</small><span>${date.getDate()}</span></div>`;
    }).join('');
    const stats = StudyHub.counts();
    const attempts = records.reduce((total, item) => total + (item?.attempts || 0), stats.attempts);
    const waiting = stats.pending + TOPIC_IDS.filter(needsReview).length;
    const metrics = [
        ['学习天数', days.length, '天'], ['累计答题', attempts, '题'], ['待复习', waiting, '项']
    ];
    return `<section class="panel calendar">
        <div class="section-head">${sectionTitle('calendar', '学习足迹')}
            <div class="pager">
                <button data-action="previous" aria-label="上一周">${icon('back', 15)}</button>
                ${weekOffset ? start.getMonth() + 1 + '月' + start.getDate() + '日起' : today.getMonth() + 1 + ' 月'}
                <button data-action="next-week" aria-label="下一周" ${weekOffset ? '' : 'disabled'}>
                    ${icon('chevron', 15)}</button>
            </div>
        </div>
        <div class="week">${week}</div>
        <div class="metrics">${metrics.map(([title, value, unit]) =>
            `<div><strong>${value}</strong> ${unit}<small>${title}</small></div>`).join('')}</div>
    </section>`;
}

function laboratories() {
    const cards = LABS.map(([key, title, note]) =>
        `<button class="lab-card ${key}" data-action="lab" data-value="${key}">
            <strong>${title}</strong><small>${note}</small>${icon('arrow', 17)}${icon(key, 103)}</button>`);
    return `<section class="labs"><div class="section-head">${sectionTitle('lab', '考点实验室')}
        <a href="#map">查看知识地图 ${icon('arrow', 17)}</a></div>
        <div class="lab-grid">${cards.join('')}</div></section>`;
}

function home() {
    const done = getDone(TOPIC_IDS);
    const finished = done === TOPICS.length;
    const title = finished ? '诊断完成，查看薄弱点' : '先测一轮，找准薄弱点';
    const label = finished ? '查看诊断' : done ? '继续诊断' : '开始诊断';
    const caption = finished ? '对照首次作答结果，练一组同考点变式题。' : '用 8 道单选和 2 道案例，定位两科的复习重点。';
    return `<section class="hero">
        <div class="kicker">${icon('flag', 19)} 软考中级 · 软件设计师 <i></i> 2027 新大纲</div>
        <h1>${title.slice(0, -3)}<span>${title.slice(-3)}</span></h1>
        <p>${caption}</p>
        <div class="hero-actions">${button(finished ? 'report' : 'start', label + icon('arrow'), 'primary')}
            <span>${icon('time', 17)} ${done ? '已完成 ' + done + ' / 10 题' : '约 20 分钟'}</span></div>
    </section>
    <div class="dashboard">${tasks()}${calendar()}</div>${laboratories()}`;
}

/** 教程目录和题库覆盖范围分开呈现，尚无训练题的章节仍可进行口述自测。 */
function chapterTopics(index) {
    return TOPIC_IDS.filter(id => TOPICS[id].ref.split(' · ').some(part => Number(part.split('.')[0]) === index + 1));
}

function chapterMap() {
    return `<div class="page-title"><h1>知识地图</h1>
        <p>按第 6 版教程整理的 12 章自测卡。点开章节，先口述解法，再核对答案。</p></div>
        <div class="chapter-grid">${CHAPTERS.map((chapter, index) => `
            <button class="panel chapter" data-action="chapter" data-value="${index}">
                <span>第 ${index + 1} 章 · ${chapterTopics(index).length ? '自测与练习' : '口述自测'}</span>
                <strong>${chapter.name} ${icon('chevron', 17)}</strong>
                <small>${chapter.goal}</small></button>`).join('')}</div>`;
}

function openChapter(index) {
    const chapter = CHAPTERS[index];
    const topics = chapterTopics(index);
    if (topics.length) {
        activeTopic = topics[0];
    }
    const links = topics.map(id => button('topic', TOPICS[id].name + '练习', 'soft', id));
    const law = index === 9 ? '<a href="https://xzfg.moj.gov.cn/mobile/law/detail?LawID=581" '
        + 'target="_blank" rel="noopener noreferrer">《计算机软件保护条例》第六条</a>' : '';
    openLesson(chapter.name, `<p class="muted">${chapter.sections}</p>
        <h3>口述自测</h3><p>${chapter.check}</p>
        <details><summary>核对参考答案</summary><p>${chapter.explain}</p></details>
        <h3>解题要点</h3><p>${chapter.story}</p>${law}
        <div class="actions">${links.join('')}</div>`);
}

function topicRow(id, review) {
    const topic = TOPICS[id];
    const item = records[id];
    const reviewLabel = item?.unsure ? '不确定' : '待复习';
    const status = needsReview(id) ? reviewLabel : item?.mistakes ? '已通过变式' : isAnswered(id) ? '已答对' : '';
    const action = review || needsReview(id) ? 'variant' : 'topic';
    const reference = review ? button('reference', '题解', 'quiet', id) : '';
    return `<div class="topic">
        <div><strong>${topic.name}</strong> <small>${status}</small>
            <p>${review ? '易错点 · ' + topic.trap : '第 6 版 · ' + topic.ref}</p></div>
        <div class="actions">${reference}${topic.lab ? button('lab', '做实验', 'quiet', topic.lab) : ''}
            ${button(action, action === 'variant' ? '练变式' : '做一题', 'soft', id)}</div>
    </div>`;
}

/** 复习时先回顾需要订正的那道题，保留另一道题供独立作答。 */
function showReference(id) {
    const topic = TOPICS[id];
    const variant = records[id]?.pending === 0;
    const question = topic.pair[variant ? 1 : 0];
    const code = question.code ? `<pre>${escapeText(question.code)}</pre>` : '';
    const choices = question.options?.map((text, index) =>
        `<p>${LETTERS[index]}　${escapeText(text)}</p>`).join('') ?? '';
    const points = question.fields?.map(([field, answer, explanation]) =>
        `<p>${field}<br><b>${escapeText(answer)}</b> · ${explanation}</p>`).join('');
    const reference = points || showResult(question, [true]);
    openPanel(OVERLAY, topic.name + (variant ? ' · 变式题解' : ' · 诊断题解'),
        `<p>${escapeText(question.stem)}</p>${code}${choices}<div class="feedback">${reference}</div>`);
}

function practice() {
    return `<div class="page-title"><h1>专项练习</h1>
        <p>10 个考点各有一道诊断题和一道变式。基础知识按题计，应用技术按空反馈。</p>
        <div class="actions">${button('start', '双科诊断', 'primary') + button('variants', '整组变式练习')}
        ${button('report', '查看首次诊断', 'quiet')}</div></div>
        <div class="practice-grid">${[CHOICES, CASES].map((ids, type) => `<section class="panel">
            ${sectionTitle(type ? 'book' : 'list', type ? '应用技术' : '基础知识')}
            ${ids.map(id => topicRow(id, false)).join('')}</section>`).join('')}</div>`;
}

function reviewPage() {
    const mistakes = TOPIC_IDS.filter(id => records[id]?.mistakes || needsReview(id));
    const pending = mistakes.filter(needsReview);
    const ordered = [...pending, ...mistakes.filter(id => !needsReview(id))];
    const empty = `<div class="empty">${icon('review', 60)}<h2>暂时没有错题</h2>
        <p>答错或标记为不确定的考点会出现在这里。</p>${button('start', '开始诊断', 'primary')}</div>`;
    const total = pending.length + StudyHub.counts().pending;
    const group = ordered.map(id => topicRow(id, true)).join('');
    return `<div class="page-title"><h1>错题本</h1><p>待复习 ${total} 项 · 诊断按变式巩固，题库与模考按日期复习。</p>
        ${pending.length ? button('redo', '开始错题巩固', 'primary') : ''}</div>
        ${group ? '<section class="panel"><h2>诊断错题</h2>' + group + '</section>' : total ? '' : empty}
        ${StudyHub.workbook()}`;
}

function render() {
    const routes = new Map([
        ['#map', chapterMap], ['#practice', practice], ['#review', reviewPage],
        ['#bank', StudyHub.bankPage], ['#exam', StudyHub.examPage]
    ]);
    if (StudyHub.running() && location.hash !== '#exam') {
        window.history.replaceState(null, '', '#exam');
    }
    const page = routes.get(location.hash) || home;
    document.querySelectorAll('nav a').forEach(link => {
        if (link.hash === (page === home ? '#home' : location.hash)) {
            link.setAttribute('aria-current', 'page');
        } else {
            link.removeAttribute('aria-current');
        }
    });
    const warning = temporary ? '<p class="notice">浏览器存储不可用，本次练习只在当前页面保留。</p>' : '';
    MAIN.innerHTML = warning + page();
    StudyHub.afterRender();
}

/** 原生对话框负责焦点约束、Esc 与关闭时的焦点恢复。 */
function openPanel(dialog, title, html) {
    const headingId = dialog.id + '-title';
    dialog.innerHTML = `<div class="dialog-title"><h2 id="${headingId}" tabindex="-1">${title}</h2>
        <button class="close" data-action="close" aria-label="关闭">${icon('close', 22)}</button></div>
        <div class="dialog-body">${html}</div>`;
    if (!dialog.open) {
        dialog.showModal();
    }
    dialog.scrollTop = 0;
    dialog.querySelector('h2').focus({ preventScroll: true });
}

function openLesson(title, html) {
    openPanel(LESSON, title, html);
}

function startQuiz(ids, mode = 'first') {
    const remaining = ids.filter(id => !isAnswered(id));
    const queue = mode === 'first' && remaining.length ? remaining : ids;
    if (!queue.length) {
        location.hash = 'review';
        return;
    }
    quiz = {
        queue, mode, resumed: remaining.length > 0, position: 0, results: [],
        versions: queue.map(id => {
            if (mode === 'review' && needsReview(id)) {
                return records[id].pending;
            }
            return mode === 'review' || mode === 'variant' ? 1 : 0;
        })
    };
    askQuestion();
}

function currentQuestion() {
    return TOPICS[quiz.queue[quiz.position]].pair[quiz.versions[quiz.position]];
}

/** 题目提交前隐藏考点标签和参考答案。既可练单题，也可连续诊断。 */
function askQuestion() {
    activeTopic = quiz.queue[quiz.position];
    const question = currentQuestion();
    const category = question.fields ? '应用技术 · 案例填空' : '基础知识 · 单项选择';
    const type = quiz.versions[quiz.position] ? '变式练习' : '原创练习';
    const code = question.code ? `<pre><code>${escapeText(question.code)}</code></pre>` : '';
    const fields = question.options ? question.options.map((option, index) => `
        <label class="option">
            <input type="radio" name="answer" value="${index}" required>
            <b>${LETTERS[index]}</b><span>${escapeText(option)}</span>
        </label>`).join('') : question.fields.map(([label], index) => `
        <label class="field">${label}
            <input name="field${index}" maxlength="${MAX_FIELD}" required autocomplete="off"
                placeholder="${label.includes('主键') ? '多个字段用逗号隔开' : '填写答案'}">
        </label>`).join('');
    openLesson(category, `<div class="section-head muted">
        <span>${type} · ${quiz.position + 1} / ${quiz.queue.length}</span>
        ${button('coach', icon('spark', 17) + ' 提示', 'quiet')}</div>
        <h3 class="stem">${escapeText(question.stem)}</h3>${code}
        <form id="question-form"><fieldset aria-label="作答">${fields}
            <label class="unsure"><input type="checkbox" id="unsure">不确定，加入复习</label>
        </fieldset>
        <div id="feedback" aria-live="polite"></div>
        <div class="actions end"><button class="primary" type="submit">提交答案 ${icon('arrow', 17)}</button>
        </div></form>`);
    quiz.graded = false;
    quiz.startedAt = performance.now();
}

function showResult(question, marks) {
    if (question.options) {
        const answer = question.answer;
        return `<p>参考答案 <b>${LETTERS[answer]} · ${escapeText(question.options[answer])}</b></p>
            <p>${question.why}</p>`;
    }
    const parts = question.fields.map(([, answer, reason], index) =>
        `<p><b>第 ${index + 1} 空 · ${marks[index] ? '正确' : '未匹配'} · ${escapeText(answer)}</b><br>${reason}</p>`);
    return parts.join('') + '<small>本地按预设答案匹配，等价写法可能漏判，请对照得分点自查。</small>';
}

function saveResult(id, version, marks, unsure) {
    // 刷新同一题及日期的记录，减少多标签页先后答题造成的覆盖。
    records[id] = StudyEngine.record(temporary ? records[id] : loadRecord(id), version, marks, unsure);
    save('item.' + id, records[id]);
    markLearningDay();
    render();
}

function markLearningDay() {
    const daySet = new Set(temporary ? days : readDays());
    daySet.add(dayKey(new Date()));
    days = Array.from(daySet).sort().slice(-DAY_HISTORY);
    save('days', days);
}

function submitAnswer(event) {
    event.preventDefault();
    if (event.target.id !== 'question-form' || quiz.graded) {
        return;
    }
    const form = event.target;
    const values = Array.from(new FormData(form).values(), entry => entry.trim());
    if (values.some(value => !value || value.length > MAX_FIELD)) {
        form.querySelector('#feedback').textContent = '请完整填写各空。';
        return;
    }

    const question = currentQuestion();
    const topic = TOPICS[activeTopic];
    const marks = StudyEngine.grade(question, values);
    const correct = marks.every(Boolean);
    const count = marks.filter(Boolean).length;
    quiz.graded = true;
    const unsure = form.querySelector('#unsure').checked;
    const elapsed = Math.ceil((performance.now() - quiz.startedAt) / MILLISECONDS_PER_SECOND);
    quiz.results.push({ id: activeTopic, count, correct, unsure });
    saveResult(activeTopic, quiz.versions[quiz.position], marks, unsure);
    form.querySelector('fieldset').disabled = true;
    const note = correct ? '回答正确' : question.options ? '需要复习' : `答对 ${count} / ${marks.length} 空`;
    const result = form.querySelector('#feedback');
    result.innerHTML = `<div class="feedback ${correct ? '' : 'missed'}" tabindex="-1">
        <b>${note} · ${topic.name} · ${elapsed} 秒</b>${showResult(question, marks)}
        <small>教程 ${topic.ref} ${correct ? '' : ' · 易错点 ' + topic.trap}</small></div>`;
    const nextText = quiz.position + 1 === quiz.queue.length ? '查看结果' : '下一题';
    form.querySelector('.actions').innerHTML = button('coach', '请 AI 讲解', 'quiet')
        + button('advance', nextText + icon('arrow', 17), 'primary');
    result.firstElementChild.focus();
}

function reportCard(entries, scope) {
    const totals = [CHOICES, CASES].map((ids, index) => {
        const subset = entries.filter(entry => ids.includes(entry.id));
        const points = subset.reduce((sum, entry) => sum + entry.count, 0);
        const total = subset.reduce((sum, entry) => sum + (TOPICS[entry.id].pair[0].fields?.length || 1), 0);
        const label = index ? '应用技术 · 答对空数' : '基础知识 · 答对题数';
        return `<div class="result-tile">${label}<strong>${total ? points + ' / ' + total : '未作答'}</strong></div>`;
    });
    const missed = entries.filter(entry => (!entry.correct || entry.unsure) && needsReview(entry.id));
    const message = !entries.length ? '还没有诊断记录。' : '仅统计已提交题目。练习结果不能换算为考试分数。';
    const review = missed.length ? '<h3>建议优先复习</h3>' + missed.map(item => topicRow(item.id, true)).join('') : '';
    const outstanding = getDone(TOPIC_IDS) < TOPIC_IDS.length;
    const followUp = outstanding ? button('start', '继续诊断', 'primary') : button('variants', '整组变式', 'primary');
    openLesson(scope, `<div class="summary">${totals.join('')}</div><p class="muted">${message}</p>${review}
        <div class="actions">${followUp}${button('review', '查看错题本', 'soft')}</div>`);
}

function firstReport() {
    const entries = TOPIC_IDS.filter(isAnswered).map(id => {
        const count = records[id].first;
        return { id, count, unsure: records[id].unsure, correct: count === (TOPICS[id].pair[0].fields?.length || 1) };
    });
    reportCard(entries, '首次诊断 · 两科进度');
}

function advance() {
    if (!quiz.graded) {
        return;
    }
    quiz.position++;
    if (quiz.position < quiz.queue.length) {
        askQuestion();
    } else if (quiz.mode === 'first' && quiz.resumed && getDone(TOPIC_IDS) === TOPIC_IDS.length) {
        firstReport();
    } else {
        reportCard(quiz.results, '本次练习结果');
    }
}

function coach() {
    const inQuestion = LESSON.open && LESSON.querySelector('#question-form');
    const id = inQuestion ? activeTopic : TOPIC_IDS.find(needsReview) ?? TOPIC_IDS.find(id => !isAnswered(id)) ?? 0;
    const topic = TOPICS[id];
    const question = inQuestion ? currentQuestion() : topic.pair[0];
    const options = question.options?.join(' / ') || question.fields.map(field => field[0]).join('；');
    // 请求提示即视为本题接受过辅助，用户可以在提交前取消复习标记。
    if (inQuestion && !quiz.graded) {
        inQuestion.querySelector('#unsure').checked = true;
    }
    const reference = question.why || question.fields.map(field => field[2]).join(' ');
    const context = inQuestion && quiz.graded ? '参考解析为“' + reference + '”。' : '';
    const task = inQuestion && quiz.graded ? '用另一个例子讲解我的易错点' : '先只给一步提示，不直接给出答案';
    const prompt = `我在备考软考中级软件设计师，有软件开发基础。请围绕${topic.name}，${task}，最后问一个自测问题。
${question.stem}
${question.code || ''}
${options}
${context}`;
    const local = location.origin === LOCAL_SITE;
    // 网页托管版与文件版都只提供可复制的文本，不能从公网页面访问访客的本机模型。
    const edition = location.protocol === 'file:' ? '离线文件版' : '在线版';
    const localControl = local ? button('send', '向本机提问', 'primary')
        : `<small>${edition}可复制问题给你常用的模型。直连 Ollama 需使用本机服务版。</small>`;
    openPanel(OVERLAY, 'AI 助教 · ' + topic.name, `
        <div class="feedback"><b>预置提示</b><p>${topic.hint}</p></div>
        <label class="field">编辑提问
            <textarea id="prompt" maxlength="2000" rows="6">${escapeText(prompt)}</textarea></label>
        <div class="actions">${button('copy', icon('copy', 16) + '复制问题')}${localControl}</div>
        <p class="muted">${local ? '仅手动提问时发送上框内容。' : '本站不会自动发送问题。'}
            请勿填写个人信息，AI 回答不参与判分。</p>
        <div role="status" id="model-result"></div>`);
}

async function copyPrompt() {
    const box = OVERLAY.querySelector('#prompt');
    try {
        await navigator.clipboard.writeText(box.value);
        OVERLAY.querySelector('#model-result').textContent = '已复制，可粘贴到你常用的 AI 对话中。';
    } catch {
        box.select();
        const result = OVERLAY.querySelector('#model-result');
        if (result) {
            result.textContent = '浏览器限制自动复制，已选中问题，请手动复制。';
        }
    }
}

/** 只把用户预览并主动提交的文本发给同源本机服务，模型返回值永远不进入 HTML。 */
async function askModel(control) {
    const result = OVERLAY.querySelector('#model-result');
    const prompt = OVERLAY.querySelector('#prompt').value.trim();
    if (!prompt || requestController || location.origin !== LOCAL_SITE) {
        result.textContent = '请检查问题内容与本机服务状态。';
        return;
    }
    const controller = new AbortController();
    requestController = controller;
    control.disabled = true;
    result.textContent = '本机模型正在思考，关闭窗口可取消。';
    try {
        const response = await fetch('/api/hints', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt }), signal: controller.signal
        });
        const data = await response.json();
        result.textContent = response.ok ? '模型回复（请核对）\n' + data.answer : data.userMessage;
    } catch {
        result.textContent = '没有收到本机回复，可以使用上方预置提示或复制问题。';
    } finally {
        control.disabled = false;
        if (requestController === controller) {
            requestController = null;
        }
    }
}

function about() {
    openPanel(OVERLAY, '内容与考试说明', `<p>本网站有 12 张章节卡、8 个实验和两科训练。
        20 分钟是入门诊断建议时长。模考采用历年题型和 2026 年下半年考务时限，试卷为原创。
        历年题按公开资料整理，出处见各题。</p>
        <p>知识点参照 <a href="https://www.tup.com.cn/booksCenter/book_11648901.html"
        target="_blank" rel="noopener noreferrer">《软件设计师教程》第 6 版</a>。
        <a href="https://www.tup.tsinghua.edu.cn/booksCenter/book_11648601.html"
        target="_blank" rel="noopener noreferrer">2026 年审定大纲</a>从 2027 年启用。</p>
        <p>考试批次、题型和时长以报考当期的考试说明与考务通知为准。两科分开复习，避免用平均数掩盖弱项。</p>`);
}

function profile() {
    openPanel(OVERLAY, '个人学习记录', `<p>软件设计师 · 中级　2027 备考</p>
        <p>首次诊断已完成 ${getDone(TOPIC_IDS)} / ${TOPICS.length} 题。日历中绿底为今天，橙点代表提交过答案。</p>
        <p>进度只保存在当前浏览器和站点。切换浏览器、切换文件与服务版或清除网站数据均可能让记录不可见。</p>
        <p>学习天数最多保留最近 ${DAY_HISTORY} 个学习日。模考在本浏览器保留最近一场作答，不保存模型对话。</p>
        <div class="actions">${button('summary', '查看首次诊断', 'primary')}${button('about', '内容说明')}</div>`);
}

function shiftWeek(direction) {
    const maxWeeks = Math.floor(DAY_HISTORY / WEEK_LENGTH);
    weekOffset = Math.min(0, Math.max(-maxWeeks, weekOffset + direction));
    render();
    const key = direction < 0 || !weekOffset ? 'previous' : 'next-week';
    MAIN.querySelector('[data-action="' + key + '"]').focus();
}

const ACTIONS = {
    start: () => startQuiz(TOPIC_IDS),
    choices: () => startQuiz(CHOICES),
    cases: () => startQuiz(CASES),
    variants: () => startQuiz(TOPIC_IDS, 'variant'),
    redo: () => startQuiz(TOPIC_IDS.filter(needsReview), 'review'),
    topic: value => startQuiz([Number(value)], 'single'),
    variant: value => startQuiz([Number(value)], 'review'),
    review: () => {
        LESSON.close();
        location.hash = 'review';
    },
    report: firstReport,
    reference: value => showReference(Number(value)),
    summary: () => {
        OVERLAY.close();
        firstReport();
    },
    close: (value, control) => control.closest('dialog').close(),
    chapter: value => openChapter(Number(value)),
    lab: value => showLab(value),
    coach, about, profile, advance,
    copy: copyPrompt,
    send: (value, control) => askModel(control),
    previous: () => shiftWeek(-1),
    'next-week': () => shiftWeek(1)
};

document.addEventListener('click', event => {
    const control = event.target.closest('[data-action]');
    if (control && Object.hasOwn(ACTIONS, control.dataset.action)) {
        event.preventDefault();
        ACTIONS[control.dataset.action](control.dataset.value, control);
    }
});
LESSON.addEventListener('submit', submitAnswer);
// 用户关闭诊断或帮助后清除控件，避免上次会话中的输入残留。
LESSON.addEventListener('close', () => {
    if (!LESSON.open) {
        LESSON.replaceChildren();
        currentLab = null;
        quiz = null;
    }
});
OVERLAY.addEventListener('close', () => {
    if (OVERLAY.open) {
        return;
    }
    OVERLAY.replaceChildren();
    requestController?.abort();
    requestController = null;
});
window.addEventListener('hashchange', () => {
    OVERLAY.close();
    LESSON.close();
    render();
    MAIN.focus();
    window.scrollTo(0, 0);
});
window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(PREFIX)) {
        records = TOPIC_IDS.map(loadRecord);
        days = readDays();
        StudyHub.refresh();
        render();
    }
});
document.querySelectorAll('[data-icon]').forEach(node => {
    node.innerHTML = icon(node.dataset.icon, node.dataset.icon === 'fox' ? 39 : 18);
});
// 等所有本地课件和拓展模块加载完毕后再读取模考续答状态。
document.addEventListener('DOMContentLoaded', render);

/** 实验只改变当前会话中的图解，不增加诊断分数或答题数。 */
const LAB_NODES = { A: ['B', 'C'], B: ['D', 'E'], C: [null, 'F'], D: [], E: [], F: [] };
const LAB_COORDINATES = { A: [156, 22], B: [89, 82], C: [223, 82], D: [31, 142], E: [147, 142], F: [281, 142] };
const LAB_ORDERS = { pre: ['前序', '根、左、右'], in: ['中序', '左、根、右'], post: ['后序', '左、右、根'] };
const LAB_WEIGHTS = [-128, 64, 32, 16, 8, 4, 2, 1];
const LAB_FIELDS = ['学号', '课程号', '成绩'];
const LAB_ENROLLMENTS = [
    ['S01', 'C01', '85'], ['S01', 'C02', '92'], ['S02', 'C01', '85'], ['S02', 'C03', '88']
];

/** 用 aria-disabled 标明边界，同时保留当前操作的键盘焦点，事件委托负责阻止越界。 */
function labButton(action, title, unavailable = false, pressed) {
    const selection = pressed === undefined ? '' : `aria-pressed="${pressed}"`;
    return `<button type="button" data-lab-action="${action}" aria-disabled="${unavailable}" ${selection}>
        ${title}</button>`;
}

/** 同一位串同时显示有符号和无符号结果，观察符号位的负权。 */
function bitsBoard(state) {
    const terms = [];
    const toggles = LAB_WEIGHTS.map((weight, index) => {
        const on = Boolean(state.byte & Math.abs(weight));
        if (on) {
            terms.push(weight);
        }
        return labButton('bit' + index, `<b>${Number(on)}</b><small>${weight}</small>`, false, on);
    });
    const signed = StudyEngine.signedByte(state.byte);
    return `<p>试着只翻转最高位。每个开关下方标着它在 8 位补码中的权值。</p>
        <div class="lab-canvas">
            <div class="lab-bits">${toggles.join('')}</div>
            <div class="lab-result" role="status">
                补码真值 <b>${signed}</b>　无符号数 <b>${state.byte}</b><br>
                ${terms.join(' + ') || '0'} = ${signed}
            </div>
        </div><p class="muted">补码最高位的权值是 −128。它为 1 时，真值等于无符号数减去 256。</p>`;
}

/** 三栏分别展示未入栈、当前在栈和已弹出的序列，栈顶始终在上方。 */
function stackBoard(state) {
    const { input, stack, output } = StudyEngine.replayStack(state.history);
    const renderTiles = values => values.map(letter => `<b>${letter}</b>`).join('') || '空';
    const top = stack.at(-1);
    const blocked = output.join('') === 'C' && top === 'B';
    const hint = blocked ? 'C 已出栈，B 还压在 A 上面。现在能直接弹出 A 吗？'
        : '按 A、B、C、D 入栈，可交替出入栈。试着让 C 和 A 成为前两个出栈的元素。';
    return `<p>${hint}</p><div class="lab-canvas">
        <div class="lab-stack" role="status">
            <div>待入栈<span>${renderTiles(input)}</span></div>
            <div>栈顶 ↓<span>${renderTiles(stack)}</span></div>
            <div>已出栈<span>${renderTiles(output)}</span></div>
        </div>
        <div class="lab-tools">
            ${labButton('push', input.length ? '入栈 ' + input[0] : '入栈', !input.length)}
            ${labButton('pop', top ? '出栈 ' + top : '出栈', !top)}
            ${labButton('undo', '撤销', !state.history.length)}
        </div></div>
        <p class="muted">只看当前栈顶和下一个待入栈的元素。弹出一个元素后，上一次压入的元素才会露出来。</p>`;
}

/** 连线取自同一棵树的孩子指针，递归顺序由 StudyEngine 计算，橙色代表本步访问。 */
function treeBoard(state) {
    const path = StudyEngine.traverse(LAB_NODES, state.order);
    const visited = path.slice(0, state.step);
    const edges = [];
    const nodes = Object.entries(LAB_COORDINATES).map(([id, [x, y]]) => {
        for (const child of LAB_NODES[id].filter(Boolean)) {
            const [childX, childY] = LAB_COORDINATES[child];
            edges.push(`<line x1="${x}" y1="${y}" x2="${childX}" y2="${childY}"/>`);
        }
        const style = visited.at(-1) === id ? 'current' : visited.includes(id) ? 'visited' : '';
        return `<g class="${style}"><circle cx="${x}" cy="${y}" r="18"/>
            <text x="${x}" y="${y + 5}" text-anchor="middle">${id}</text></g>`;
    });
    const modes = Object.entries(LAB_ORDERS).map(([order, [label]]) =>
        labButton(order, label, false, order === state.order));
    return `<p>每棵子树都按「${LAB_ORDERS[state.order][1]}」访问。先预判下一步，再点按钮核对。</p>
        <div class="lab-canvas">
            <div class="lab-tools">${modes.join('')}</div>
            <svg class="lab-tree" viewBox="0 0 312 164" role="img"
                aria-label="根 A 的左右孩子是 B 和 C，B 的左右孩子是 D 和 E，C 只有右孩子 F">
                ${edges.join('')}${nodes.join('')}</svg>
            <div class="lab-result" role="status">${state.step} / ${path.length}　
                <b>${visited.join(' → ') || '等待访问'}</b></div>
            <div class="lab-tools">
                ${labButton('prev', '上一步', !state.step)}
                ${labButton('next', '下一步', state.step >= path.length)}
            </div>
        </div>`;
}

/** 部分字段可能碰巧在样本内唯一，不能据此断言满足所有业务记录的唯一性。 */
function keysBoard(state) {
    const columns = state.columns;
    const conflicts = StudyEngine.duplicateRows(LAB_ENROLLMENTS, columns);
    const headings = LAB_FIELDS.map((name, index) => `<th scope="col">
        ${labButton('column' + index, name, false, columns.includes(index))}</th>`);
    const rows = LAB_ENROLLMENTS.map((row, index) => {
        const conflict = columns.length && conflicts[index];
        const cells = row.map((cell, column) =>
            `<td class="${columns.includes(column) ? 'picked' : ''}">${cell}</td>`);
        return `<tr class="${conflict ? 'conflict' : ''}">${cells.join('')}
            <td>${conflict ? '重复' : columns.length ? '唯一' : '—'}</td></tr>`;
    });
    let result = '请选择一个或多个字段。';
    if (columns.length && conflicts.includes(true)) {
        result = '有多条记录使用相同的键值，不能唯一标识一次选课。';
    } else if (columns.includes(0) && columns.includes(1)) {
        result = columns.length === LAB_FIELDS.length ? '唯一但不最小。去掉成绩仍然唯一。'
            : '学号、课程号共同构成候选键。成绩由这两个字段共同决定。';
    } else if (columns.length) {
        result = '样本中恰好唯一，但同一学生可能有多门课同分，同一课程也允许多人同分。';
    }
    return `<p>本学期每名学生每门课只选一次。点击表头组合字段，找出最小的唯一标识。</p>
        <div class="lab-canvas">
            <table class="lab-table"><thead><tr>${headings.join('')}<th scope="col">键值</th></tr></thead>
                <tbody>${rows.join('')}</tbody></table>
            <div class="lab-result" role="status">${result}</div>
        </div><p class="muted">找出一对重复行就能否定唯一性。要证明唯一，还得看业务规则。</p>`;
}

/** 每次重置都生成独立操作历史，补码默认值取自首道诊断题。 */
function createLabState(key) {
    return { key, byte: 0b11101100, history: [], order: 'post', step: 0, columns: [0] };
}

const LAB_BOARDS = { bits: bitsBoard, stack: stackBoard, tree: treeBoard, keys: keysBoard };

function showLab(key) {
    const definition = LABS.find(lab => lab[0] === key);
    if (!definition) {
        return;
    }

    if (!Object.hasOwn(LAB_BOARDS, key)) {
        showExtraLab(key);
        return;
    }
    currentLab = createLabState(key);
    const matching = TOPIC_IDS.filter(id => TOPICS[id].lab === key);
    // 联合主键默认衔接选课案例，而非关系规范化的选择题。
    activeTopic = matching.find(id => CASES.includes(id)) ?? matching[0];
    openLesson(definition[1], `<div class="lab-demo">
        <div id="lab-board">${LAB_BOARDS[key](currentLab)}</div>
        <div class="lab-end">${labButton('reset', icon('reset', 16) + ' 重置')}
            ${button('variant', '练一道变式', 'primary', activeTopic)}</div></div>`);
}

/** 所有指令来自本站原生按钮，状态更新保持在题中给出的有限范围内。 */
function updateLab(action) {
    const state = currentLab;
    if (action === 'reset') {
        currentLab = createLabState(state.key);
    } else if (state.key === 'bits') {
        state.byte ^= Math.abs(LAB_WEIGHTS[Number(action.slice('bit'.length))]);
    } else if (state.key === 'stack') {
        if (action === 'undo') {
            state.history.pop();
        } else {
            state.history.push(action);
        }
    } else if (state.key === 'keys') {
        const index = Number(action.slice('column'.length));
        state.columns = state.columns.includes(index)
            ? state.columns.filter(column => column !== index) : [...state.columns, index];
    } else if (Object.hasOwn(LAB_ORDERS, action)) {
        state.order = action;
        state.step = 0;
    } else {
        state.step += action === 'next' ? 1 : -1;
    }
}

/** 只刷新实验区，按钮维持在原位置，重复按空格即可连做多步。 */
LESSON.addEventListener('click', event => {
    const control = event.target.closest('[data-lab-action]');
    if (!control || control.getAttribute('aria-disabled') === 'true') {
        return;
    }
    const action = control.dataset.labAction;
    updateLab(action);
    LESSON.querySelector('#lab-board').innerHTML = LAB_BOARDS[currentLab.key](currentLab);
    const controls = Array.from(LESSON.querySelectorAll('[data-lab-action]'));
    controls.find(item => item.dataset.labAction === action)?.focus({ preventScroll: true });
});
