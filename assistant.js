'use strict';

/**
 * AI 只读用户核对过的提问。公开站到本机的入口仅传固定课号和步骤，不转送作答、编辑内容或凭据。
 * @author Codex
 * @since 2026/12/23
 */
const Assistant = (() => {
    const LOCAL = location.origin === LOCAL_SITE;
    const HANDOFF = '#ask/';
    const MODEL_LIMIT = 2000;
    const HANDOFF_PATTERN = /^#ask\/(lesson|hint|review)\/([a-z]+-\d+(?:-\d+)?)\/(\d)$/;
    const MODEL = 'GLM-4.7-Flash';
    let request;

    function cancel() {
        request?.abort();
        request = null;
    }

    /** 在线版只允许主动打开本机预览。用新标签隔离站点，避免访问原页面或继承其来源信息。 */
    function tools(path) {
        if (LOCAL) {
            return `<div class="actions">
                ${button('glm', '问智谱 ' + MODEL, 'primary')}
                ${button('send', '问本机 Ollama', 'soft')}
                ${button('copy', icon('copy', 16) + '复制问题', 'quiet')}</div>
                <p class="muted">“问智谱”会把上框内容发送到智谱开放平台。“问本机”使用本机 Ollama。
                    仅在点击时发送，请勿填写隐私信息。AI 回复不参与判分。</p>`;
        }
        return `<div class="actions">
            <a class="primary" href="${LOCAL_SITE}/${HANDOFF}${path}" rel="noopener noreferrer"
                referrerpolicy="no-referrer" target="_blank">在本机问智谱 ${MODEL} ↗</a>
            ${button('copy', icon('copy', 16) + '复制问题')}</div>
            <p class="muted">需要先在这台设备上启动
                <a href="https://github.com/LQYCoder/soft-exam-trail#glm" target="_blank"
                    rel="noopener noreferrer">本机助教服务</a>。新窗口只定位当前考点，请在那里编辑并确认发送。
                请对照教材核实 AI 回复，回答不参与判分。</p>`;
    }

    function panel(name, hint, prompt, path) {
        if (StudyHub.running()) {
            return;
        }
        cancel();
        openPanel(OVERLAY, 'AI 助教 · ' + escapeText(name), `
            <div class="feedback"><b>预置提示</b><p>${escapeText(hint)}</p></div>
            <label class="field">${LOCAL ? '编辑提问' : '可复制的提问'}
                <textarea id="prompt" maxlength="${MODEL_LIMIT}" rows="5"
                    ${LOCAL ? '' : 'readonly'}>${escapeText(prompt)}</textarea></label>
            ${tools(path)}
            <div role="status" id="model-result"></div>`);
    }

    /** 诊断交卷前只给题面，交卷后才加入参考解析。 */
    function topic(id, version, graded) {
        const entry = TOPICS[id];
        const question = entry.pair[version];
        const options = question.options?.join(' / ') || question.fields.map(field => field[0]).join('；');
        const reference = question.why || question.fields.map(field => field[2]).join(' ');
        const context = graded ? '参考解析为“' + reference + '”。' : '';
        const task = graded ? '用另一个例子讲解易错点' : '先只给一步提示，不直接给出答案';
        const prompt = `我在备考软考中级软件设计师，有软件开发基础。请围绕${entry.name}，${task}，最后问一个自测问题。
${question.stem}
${question.code || ''}
${options}
${context}`;
        panel(entry.name, entry.hint, prompt.trim(), `${graded ? 'review' : 'hint'}/topic-${id}/${version}`);
    }

    /** 把当前帧改写成自然语言上下文，避免把其他题或整份学习记录交给模型。 */
    function lesson(entry, index) {
        const frame = entry.frames[index];
        const { kind, rows } = TeachingKit.getPicture(frame);
        const separator = kind === 'flow' ? ' → ' : ' | ';
        const picture = rows.map(row => row.map(cell =>
            cell.label ? cell.label + ' ' + cell.value : cell.value).join(separator)).join('\n');
        const prompt = `我有软件开发基础，正在准备软考中级软件设计师。请用一个新例子讲清“${entry.name}”中这一步的原因。
场景：${entry.scene}
第 ${index + 1} 步：${frame[0]}
${picture}
${frame[3]}
提醒我一个容易误判的条件，最后给一道不带答案的变式题。`;
        panel(entry.name, entry.trap, prompt, `lesson/${entry.id}/${index}`);
    }

    /** URL 只识别目录内的课程编号和存在的帧号。任意外部链接都无法触发模型请求。 */
    function visit() {
        if (!LOCAL || StudyHub.running()) {
            return;
        }
        const match = HANDOFF_PATTERN.exec(location.hash);
        if (!match) {
            return;
        }
        const [, mode, id, step] = match;
        const entry = Tutor.getLesson(id);
        const index = Number(step);
        const topicId = Number(id.split('-')[1]);
        const valid = mode === 'lesson' ? entry?.frames[index]
            : id.startsWith('topic-') && TOPICS[topicId]?.pair[index];
        if (!entry || !valid) {
            return;
        }
        window.history.replaceState(null, '', '#learn/' + entry.id);
        render();
        if (mode === 'lesson') {
            Tutor.selectFrame(index);
            lesson(entry, index);
        } else {
            topic(topicId, index, mode === 'review');
        }
    }

    async function copy() {
        const box = OVERLAY.querySelector('#prompt');
        const result = OVERLAY.querySelector('#model-result');
        try {
            await navigator.clipboard.writeText(box.value);
            result.textContent = '已复制，可粘贴到你常用的 AI 对话中。';
        } catch {
            box.select();
            result.textContent = '浏览器限制自动复制，已选中问题，请手动复制。';
        }
    }

    /** 只允许本机版的显式点击，一次请求对应单一模型，关闭窗口会尝试取消。 */
    async function send(control, cloud) {
        const result = OVERLAY.querySelector('#model-result');
        const prompt = OVERLAY.querySelector('#prompt')?.value.trim();
        if (!result || !LOCAL || request || StudyHub.running()) {
            return;
        }
        if (!prompt || prompt.length > MODEL_LIMIT) {
            result.textContent = '请填写 1 至 2000 个字的问题。';
            return;
        }
        const controller = new AbortController();
        const name = cloud ? '智谱 ' + MODEL : '本机 Ollama';
        request = controller;
        const buttons = control.parentElement.querySelectorAll('button');
        buttons.forEach(button => {
            button.disabled = true;
        });
        result.textContent = name + ' 正在思考，关闭窗口可取消。';
        result.scrollIntoView({ block: 'nearest' });
        try {
            const response = await fetch(cloud ? '/api/glm' : '/api/hints', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
                body: JSON.stringify({ prompt }), signal: controller.signal
            });
            const data = await response.json();
            result.textContent = response.ok ? name + ' 回复（请核对）\n' + data.answer : data.userMessage;
            result.scrollIntoView({ block: 'nearest' });
        } catch {
            result.textContent = '没有收到' + name + '的回复，可以先看提示或复制问题。';
        } finally {
            buttons.forEach(button => {
                button.disabled = false;
            });
            if (request === controller) {
                request = null;
            }
        }
    }

    window.addEventListener('pagehide', cancel);
    return { lesson, topic, visit, copy, send, cancel };
})();
