'use strict';

/**
 * 互动课支持独立链接，也可叠在未交的练习上方。两种入口使用相同课件和自测记录。
 * @author Codex
 * @since 2026/12/23
 */
const Tutor = (() => {
    const CATALOG = TeachingKit.buildCatalog({
        topics: TOPICS, choices: MOCK_CHOICES, papers: CASE_PAPERS, pairs: PAST_PAIRS,
        chapters: CHAPTER_LESSONS, core: CORE_LESSONS, cases: CASE_LESSONS,
        system: SYSTEM_LESSONS, design: DESIGN_LESSONS, data: DATA_LESSONS
    });
    const DIALOG = document.querySelector('#tutor');
    const ROUTE = '#learn/';
    const RESUME = 'lesson.last';
    const PASSED = 'lesson.passed.';
    const FRAME_TIME = 9000;
    const PERCENT = 100;
    const TREE_POINTS = [[151, 22], [95, 82], [211, 82], [40, 143], [151, 143]];
    const OPTIONS = 'ABC';
    const completed = new Set();
    let last;
    let timer;
    let state;

    /** 每节课单独写入通过标记，避免多个标签页完成不同课时相互覆盖。 */
    function refresh() {
        completed.clear();
        CATALOG.lessons.forEach(({ id }) => {
            if (readSaved(PASSED + id) === true) {
                completed.add(id);
            }
        });
        last = CATALOG.byId.get(readSaved(RESUME));
        if (StudyHub.running()) {
            DIALOG.close();
            stop();
        }
    }

    function getLesson(id) {
        return CATALOG.byId.get(id);
    }

    function routed() {
        return location.hash.startsWith(ROUTE) && getLesson(location.hash.slice(ROUTE.length));
    }

    function link(id) {
        return `<button type="button" class="quiet teaching-link" data-teach="${id}">${icon('book', 16)}图解课</button>`;
    }

    function listLinks(lessons) {
        return lessons.map(item => {
            const label = completed.has(item.id) ? icon('check', 15) + ' 已通过' : item.kind;
            return `<a class="class-row" href="${ROUTE}${item.id}">
                <small>${label}</small><strong>${escapeText(item.name)}</strong>${icon('chevron', 17)}</a>`;
        }).join('');
    }

    function chapterList(index) {
        const lessons = CATALOG.groups[index];
        return `<h3>图解课 · ${lessons.length} 节</h3><div class="class-list">${listLinks(lessons)}</div>`;
    }

    /** 课后题答对后优先推荐下一节未通过的课程。进度与诊断、模拟考试完全分开。 */
    function overview() {
        const { lessons, groups } = CATALOG;
        const next = lessons.find(item => !completed.has(item.id));
        const current = last && !completed.has(last.id) ? last : next || last || lessons[0];
        const action = current === last ? '继续学习' : completed.size ? '下一课' : '开始学习';
        const cards = CHAPTERS.map((chapter, index) => {
            const group = groups[index];
            const count = group.filter(item => completed.has(item.id)).length;
            return `<button class="panel chapter" data-action="chapter" data-value="${index}">
                <span>第 ${index + 1} 章 · 已通过 ${count} / ${group.length} 课</span>
                <strong>${chapter.name} ${icon('chevron', 17)}</strong><small>${chapter.goal}</small>
                <progress value="${count}" max="${group.length}" aria-label="本章进度"></progress></button>`;
        });
        return `<div class="page-title"><h1>知识地图</h1>
            <p>按第 6 版教程分章。每课从一个情境开始，分步推演，最后换个条件自测。答对即记为通过。</p></div>
            <section class="study-guide panel">
                <div>${icon('book', 28)}<div><small>图解课 · 已通过 ${completed.size} / ${lessons.length} 课</small>
                    <h2>${escapeText(current.name)}</h2></div></div>
                <a href="${ROUTE}${current.id}" class="primary">${action}${icon('arrow', 18)}</a>
                <label>${icon('list', 18)}<input type="search" id="lesson-search" maxlength="60"
                    placeholder="搜索考点，如死锁、UML、背包" aria-label="搜索图解课程"></label>
            </section>
            <section id="matches" class="panel" hidden></section>
            <div class="chapter-grid">${cards.join('')}</div>`;
    }

    function search(keyword) {
        const results = MAIN.querySelector('#matches');
        const active = Boolean(keyword.trim());
        MAIN.querySelector('.chapter-grid').hidden = active;
        results.hidden = !active;
        if (active) {
            const matches = TeachingKit.listMatches(CATALOG.lessons, CHAPTERS, keyword);
            const count = matches.length ? `找到 ${matches.length} 节图解课` : '没有匹配的课程，请换个关键词。';
            results.innerHTML = `<h3 role="status">${count}</h3><div class="class-list">${listLinks(matches)}</div>`;
        }
    }

    /** 树的连线由父节点索引计算，读屏时给出每个节点相对父节点的方位。 */
    function tree(cells) {
        const edges = TREE_POINTS.slice(1).map(([x, y], index) => {
            const parent = TREE_POINTS[Math.floor(index / 2)];
            return `M${parent.join(' ')}L${x} ${y}`;
        });
        const labels = ['根', '左孩子', '右孩子', '左子树的左孩子', '左子树的右孩子'];
        const description = cells.map((cell, index) => labels[index] + escapeText(cell.value)).join('，');
        const nodes = cells.map(({ value, mark }, index) => {
            const [x, y] = TREE_POINTS[index];
            return `<g class="${mark}"><circle cx="${x}" cy="${y}" r="18"/>
                <text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central"
                    >${escapeText(value)}</text></g>`;
        });
        return `<svg class="draw-tree" role="img" aria-label="${description}" viewBox="0 0 300 165">
            <path d="${edges.join('')}"/>${nodes.join('')}</svg>`;
    }

    function bars(cells) {
        const peak = Math.max(1, ...cells.map(cell => Number(cell.value) || 0));
        const items = cells.map(({ label, value, mark }) => {
            const width = (Number(value) || 0) / peak * PERCENT;
            return `<div class="${mark}"><span>${escapeText(label)}</span><i><b style="width:${width}%"></b></i>
                <strong>${escapeText(value)}</strong></div>`;
        });
        return `<div class="draw-bars">${items.join('')}</div>`;
    }

    function picture(frame, hidden) {
        const { kind, rows, cells } = TeachingKit.getPicture(frame, hidden);
        if (kind === 'tree') {
            return tree(cells);
        }
        if (kind === 'bars') {
            return bars(cells);
        }
        if (kind === 'grid') {
            const items = rows.map((line, row) => line.map(({ value, mark }, column) => {
                const tag = row && column ? 'td' : 'th';
                return `<${tag} class="${mark}">${escapeText(value)}</${tag}>`;
            }).join(''));
            return `<table class="draw-grid"><tbody><tr>${items.join('</tr><tr>')}</tr></tbody></table>`;
        }
        const items = cells.map(cell => `<span class="${cell.mark}">${escapeText(cell.value)}</span>`);
        return `<div class="draw-${kind}">${items.join(kind === 'flow' ? icon('arrow', 17) : '')}</div>`;
    }

    function control(key, title, style = 'quiet') {
        return `<button type="button" class="${style}" data-tutor="${key}">${title}</button>`;
    }

    function practiceLinks(lesson) {
        if (DIALOG.open || state.modal) {
            return control('return', '返回上一页', 'soft');
        }
        const experiment = lesson.lab ? button('lab', '动手实验', 'soft', lesson.lab) : '';
        const drill = lesson.id.startsWith('chapter-') ? '' : control('drill', '练对应题目', 'primary');
        return drill + experiment + control('chapter', '本章目录');
    }

    function classroom(lesson) {
        const { frames, scene, trap, check } = lesson;
        const steps = frames.map(([title], position) => `<button type="button" data-frame="${position}">
            <b>${position + 1}</b><span>${escapeText(title)}</span></button>`);
        const options = check.slice(1, 1 + OPTIONS.length).map((answer, index) =>
            `<button type="button" data-pick="${index}"><b>${OPTIONS[index]}</b><span>${escapeText(answer)}</span>
            </button>`);
        return `<div class="classroom">
            <section class="panel demonstration">
                <div class="section-head">${sectionTitle('book', '情境推演')}
                    ${control('ask', icon('spark', 16) + ' 问 AI 助教')}</div>
                <p class="scene">${escapeText(scene)}</p>
                <div class="frame-list" aria-label="演示步骤">${steps.join('')}</div>
                <div class="frame-body" aria-live="polite"></div>
                <div class="playback">
                    ${control('play', '自动演示')}${control('guess', '先猜再看')}
                    ${control('prev', '上一步', 'soft')}${control('next', '下一步', 'primary')}</div>
            </section>
            <aside class="panel challenge">
                <div class="pitfall"><b>考场易错点</b><p>${escapeText(trap)}</p></div>
                ${sectionTitle('flag', '换个条件试试')}<p class="challenge-text">${escapeText(check[0])}</p>
                <div class="challenge-options">${options.join('')}</div>
                <div role="status" class="challenge-note"></div>
                <div class="actions">${practiceLinks(lesson)}</div>
            </aside></div>`;
    }

    function nextLesson(lesson) {
        const { lessons } = CATALOG;
        const position = lessons.indexOf(lesson);
        const next = lessons[position + 1];
        return next ? `<a class="soft" href="${ROUTE}${next.id}">下一课 · ${escapeText(next.name)}
            ${icon('arrow', 16)}</a>` : '<a class="soft" href="#map">查看全部进度</a>';
    }

    /** 重绘同一节课保留当前位置。刷新浏览器后从第一步开始，遮挡和试答不写磁盘。 */
    function prepare(lesson, modal) {
        if (state?.lesson !== lesson || modal !== state.modal) {
            stop();
            state = { lesson, index: 0, hidden: false, guessing: false, modal };
            if (last !== lesson && !StudyHub.running()) {
                last = lesson;
                save(RESUME, lesson.id);
            }
        }
    }

    function page() {
        const lesson = routed();
        prepare(lesson, false);
        const label = completed.has(lesson.id) ? ' · 已通过' : '';
        return `<article class="lesson-page"><div class="learn-heading">
            <a class="quiet" href="#map">${icon('back', 17)}知识地图</a>
            <span>第 ${lesson.chapter} 章 · ${lesson.kind} · 教程 ${lesson.ref}${label}</span>
            <h1>${escapeText(lesson.name)}</h1></div>
            ${classroom(lesson)}
            <div class="lesson-footer"><a class="quiet" href="#map">${icon('back', 16)}全部章节</a>
                ${nextLesson(lesson)}</div></article>`;
    }

    function root() {
        return state?.modal ? DIALOG : MAIN;
    }

    /** 复用按钮以保留键盘焦点。只重绘当前步骤的图形和说明。 */
    function draw() {
        if (!state || StudyHub.running()) {
            return;
        }
        const { lesson, index, hidden } = state;
        const host = root();
        const area = host.querySelector('.frame-body');
        if (!area) {
            return;
        }
        const frame = lesson.frames[index];
        const end = index === lesson.frames.length - 1;
        const explanation = hidden ? '试着推断问号处的内容，再点“揭晓”核对推理。' : escapeText(frame[3]);
        area.innerHTML = `<div class="illustration">${picture(frame, hidden)}</div>
            <p class="explanation">${explanation}</p>`;
        host.querySelectorAll('[data-frame]').forEach(step => {
            step.setAttribute('aria-current', Number(step.dataset.frame) === index ? 'step' : 'false');
        });
        host.querySelector('[data-tutor="prev"]').disabled = index === 0;
        host.querySelector('[data-tutor="next"]').textContent = hidden ? '揭晓' : end ? '从头重播' : '下一步';
        host.querySelector('[data-tutor="guess"]').setAttribute('aria-pressed', String(state.guessing));
        host.querySelector('[data-tutor="play"]').setAttribute('aria-pressed', String(Boolean(timer)));
        host.querySelector('[data-tutor="play"]').textContent = timer ? '暂停演示' : '自动演示';
    }

    function stop() {
        clearInterval(timer);
        timer = undefined;
        const play = root().querySelector('[data-tutor="play"]');
        if (play) {
            play.setAttribute('aria-pressed', 'false');
            play.textContent = '自动演示';
        }
    }

    function play() {
        if (timer) {
            stop();
            return;
        }
        state.guessing = false;
        state.hidden = false;
        if (state.index >= state.lesson.frames.length - 1) {
            state.index = 0;
        }
        timer = setInterval(() => {
            state.index++;
            if (state.index >= state.lesson.frames.length - 1) {
                stop();
            }
            draw();
        }, FRAME_TIME);
        draw();
    }

    function afterRender() {
        if (routed() && !StudyHub.running()) {
            draw();
        } else if (!DIALOG.open) {
            stop();
            state = undefined;
        }
    }

    /** 作答中的讲解在独立对话框内，不销毁用户已填写的表单。求助后默认勾选复习。 */
    function open(id) {
        const lesson = getLesson(id);
        if (!lesson || StudyHub.running()) {
            return;
        }
        if (!LESSON.open && !OVERLAY.open) {
            location.hash = ROUTE + lesson.id;
            return;
        }
        const unsure = LESSON.querySelector('#unsure, #uncertain');
        if (unsure && !unsure.matches(':disabled')) {
            unsure.checked = true;
        }
        prepare(lesson, true);
        openPanel(DIALOG, escapeText(lesson.name), classroom(lesson));
        draw();
    }

    function grade(selected) {
        const { lesson } = state;
        const correct = TeachingKit.judge(lesson, selected);
        const host = root();
        const note = host.querySelector('.challenge-note');
        if (correct) {
            completed.add(lesson.id);
            save(PASSED + lesson.id, true);
            markLearningDay();
        }
        const title = correct ? '答对了 · 本课已通过' : '再想一想';
        const reason = correct ? escapeText(lesson.check.at(-1)) : '回看推演，特别留意题目改动的条件，再选一次。';
        for (const option of host.querySelectorAll('[data-pick]')) {
            const current = Number(option.dataset.pick) === selected;
            option.classList.toggle('wrong', current && !correct);
            option.classList.toggle('right', current && correct);
            option.disabled = correct;
        }
        note.innerHTML = `<div class="feedback ${correct ? '' : 'missed'}">
            <b>${title}</b><p>${reason}</p>${correct ? control('retry', '再测一次') : ''}</div>`;
    }

    function practice() {
        const { id } = state.lesson;
        if (id.startsWith('topic-')) {
            startQuiz([Number(id.split('-')[1])], 'single');
        } else {
            StudyHub.drill([id]);
        }
    }

    function move(action) {
        const count = state.lesson.frames.length;
        // 揭晓只显示这一帧的答案。开启猜题后，进入下一帧会再次遮挡。
        if (action === 'guess') {
            state.guessing = !state.guessing;
            state.hidden = state.guessing;
        } else if (action === 'next' && state.hidden) {
            state.hidden = false;
        } else {
            state.index = action === 'prev' ? Math.max(0, state.index - 1) : (state.index + 1) % count;
            state.hidden = state.guessing;
        }
        draw();
    }

    function selectFrame(index) {
        if (state?.lesson.frames[index]) {
            state.index = index;
            draw();
        }
    }

    function ask() {
        if (state) {
            stop();
            Assistant.lesson(state.lesson, state.index);
        }
    }

    function handle(event) {
        // 同一课的锚点不会触发 hashchange，从本章目录选回当前课程时主动收起对话框。
        if (event.target.closest('.class-row')?.hash === location.hash && LESSON.open) {
            LESSON.close();
            return;
        }
        const button = event.target.closest('[data-teach], [data-frame], [data-pick], [data-tutor]');
        if (!button || StudyHub.running()) {
            return;
        }
        const { teach, frame, pick, tutor } = button.dataset;
        if (teach) {
            open(teach);
            return;
        }
        if (!state || !root().contains(button)) {
            return;
        }
        if (tutor === 'play') {
            play();
            return;
        }
        stop();
        if (frame !== undefined) {
            state.index = Number(frame);
            state.hidden = state.guessing;
            draw();
        } else if (pick !== undefined) {
            grade(Number(pick));
        } else if (tutor === 'retry') {
            root().querySelector('.challenge-note').replaceChildren();
            root().querySelectorAll('[data-pick]').forEach(option => {
                option.disabled = false;
                option.classList.remove('right');
            });
            root().querySelector('[data-pick]').focus();
        } else if (tutor === 'return') {
            DIALOG.close();
        } else if (tutor === 'ask') {
            ask();
        } else if (tutor === 'drill') {
            practice();
        } else if (tutor === 'chapter') {
            openChapter(state.lesson.chapter - 1);
        } else {
            move(tutor);
        }
    }

    DIALOG.addEventListener('close', () => {
        if (!DIALOG.open) {
            DIALOG.replaceChildren();
            if (state?.modal) {
                stop();
                state = undefined;
                render();
            }
        }
    });
    MAIN.addEventListener('input', event => {
        if (event.target.id === 'lesson-search') {
            search(event.target.value);
        }
    });
    document.addEventListener('click', handle);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            stop();
        }
    });
    window.addEventListener('pagehide', stop);
    return { selectFrame, ask, link, chapterList, overview, page, routed, getLesson, afterRender, refresh, stop };
})();
