'use strict';

/**
 * 四组实验的计算与绘制分离。只使用固定的课程样本和有限按钮值，示例代码仅展示，不执行用户输入。
 * @author Codex
 * @since 2026/12/23
 */
const ExtraLabs = (() => {
    const PROCESSES = [
        { name: 'A', arrival: 0, burst: 5 },
        { name: 'B', arrival: 1, burst: 4 },
        { name: 'C', arrival: 2, burst: 1 },
        { name: 'D', arrival: 3, burst: 2 }
    ];
    const POLICIES = {
        fcfs: ['FCFS', '按进入就绪队列的顺序运行，每次运行至结束。'],
        sjf: ['非抢占 SJF', '只在当前进程执行完时，从已到达的进程中挑耗时最短的。'],
        rr: ['时间片轮转', '片末先接纳新到达的进程，再让未完成的进程回到队尾。']
    };
    const QUANTA = [1, 2, 3];
    const DEFAULT_QUANTUM = 2;
    const TRANSACTIONS = ['T1', 'T2'];
    const LOCK_PLANS = {
        // 同步交错执行，申请失败时保留原持有锁。空资源表示事务完成并释放锁。
        opposite: [['T1', 'A'], ['T2', 'B'], ['T1', 'B'], ['T2', 'A']],
        ordered: [['T1', 'A'], ['T2', 'A'], ['T1', 'B'], ['T1'], ['T2', 'B'], ['T2']]
    };
    const ITEMS = [
        { name: 'A', weight: 2, value: 3 },
        { name: 'B', weight: 3, value: 4 },
        { name: 'C', weight: 4, value: 5 }
    ];
    const CAPACITIES = [4, 5, 6];
    const DEFAULT_CAPACITY = 5;
    const ROUTES = [
        { name: '山路', distance: 6, minutes: 24 },
        { name: '隧道', distance: 9, minutes: 15 }
    ];
    const STRATEGIES = {
        distance: ['距离最短', 'Shortest', 'km'],
        minutes: ['用时最少', 'Fastest', '分钟']
    };

    /** 固定样本中 CPU 不会空闲，进程只执行一次 CPU 突发，不计 I/O 与上下文切换时间。 */
    function schedule(policy, quantum = DEFAULT_QUANTUM, together = false) {
        if (!Object.hasOwn(POLICIES, policy) || !QUANTA.includes(quantum)) {
            throw new RangeError('调度策略或时间片不在演示范围内');
        }

        const jobs = PROCESSES.map(job => ({
            ...job, arrival: together ? 0 : job.arrival, remaining: job.burst
        }));
        const queue = [];
        const runs = [];
        let clock = 0;
        let upcoming = 0;

        // 同时到达时维持题目给出的 A、B、C、D 顺序，避免时间片边界产生歧义。
        function enqueue() {
            while (upcoming < jobs.length && jobs[upcoming].arrival <= clock) {
                queue.push(jobs[upcoming]);
                upcoming++;
            }
        }

        enqueue();
        while (queue.length) {
            if (policy === 'sjf') {
                queue.sort((left, right) => left.burst - right.burst);
            }
            const job = queue.shift();
            const duration = policy === 'rr' ? Math.min(job.remaining, quantum) : job.remaining;
            runs.push({ name: job.name, start: clock, duration });
            clock += duration;
            job.remaining -= duration;
            enqueue();
            if (job.remaining > 0) {
                queue.push(job);
            } else {
                job.completion = clock;
                job.wait = clock - job.arrival - job.burst;
            }
        }
        const mean = jobs.reduce((sum, job) => sum + job.wait, 0) / jobs.length;
        return { jobs, runs, mean, clock };
    }

    /** 回放加锁与释放。实线等待边由当前锁持有者决定，释放时将锁交给唯一的等待者。 */
    function lockTrace(plan, step, victim = '') {
        if (!Object.hasOwn(LOCK_PLANS, plan) || !Number.isInteger(step)
            || step < 0 || step > LOCK_PLANS[plan].length) {
            throw new RangeError('加锁步骤超出范围');
        }

        const owner = {};
        const wait = {};
        const finished = {};
        let message = 'A、B 各有一把排他锁。下一步由 T1 申请 A。';

        function release(transaction, label) {
            finished[transaction] = label;
            delete wait[transaction];
            message = `${transaction} ${label}，释放所持锁。`;
            for (const resource of Object.keys(owner)) {
                if (owner[resource] !== transaction) {
                    continue;
                }
                delete owner[resource];
                const next = TRANSACTIONS.find(id => wait[id] === resource);
                if (next) {
                    owner[resource] = next;
                    delete wait[next];
                    message += `${next} 获得 ${resource}，继续执行。`;
                }
            }
        }

        for (const [id, resource] of LOCK_PLANS[plan].slice(0, step)) {
            if (!resource) {
                release(id, '已提交');
            } else if (owner[resource]) {
                wait[id] = resource;
                message = `${id} 申请 ${resource}，等待 ${owner[resource]} 释放。`;
            } else {
                owner[resource] = id;
                message = `${id} 获得 ${resource} 锁。`;
            }
        }

        // 仅两个事务且每种锁只有一个实例时，双向等待可直接判为死锁。
        const cycle = () => owner[wait.T1] === 'T2' && owner[wait.T2] === 'T1';
        if (victim) {
            if (!cycle() || !TRANSACTIONS.includes(victim)) {
                throw new RangeError('只允许在死锁出现后回滚其中一个事务');
            }
            release(victim, '已回滚');
        }
        return { owner, wait, finished, message, blocked: cycle() };
    }

    /** 第 i 行只读取前一行，保证选入物品后不会在余量中重复选择它。平局统一保留旧方案。 */
    function knapsack(capacity) {
        if (!Number.isInteger(capacity) || capacity < 0 || capacity > Math.max(...CAPACITIES)) {
            throw new RangeError('背包容量必须为演示范围内的非负整数');
        }
        const table = [Array(capacity + 1).fill(0)];
        const steps = [];
        for (const item of ITEMS) {
            const row = table.length;
            const previous = table[row - 1];
            const values = [0];
            for (let space = 1; space <= capacity; space++) {
                const rest = space - item.weight;
                const skip = previous[space];
                const take = rest >= 0 ? previous[rest] + item.value : null;
                const chosen = take !== null && take > skip;
                values.push(chosen ? take : skip);
                steps.push({ row, space, rest, skip, take, chosen, item });
            }
            table.push(values);
        }

        // 用相邻行的差异回溯所选物品，容量为零时基础列保持零。
        let room = capacity;
        const selected = [];
        for (let row = ITEMS.length; row > 0; row--) {
            if (table[row][room] > table[row - 1][room]) {
                const item = ITEMS[row - 1];
                selected.unshift(item.name);
                room -= item.weight;
            }
        }
        return { table, steps, selected, value: table.at(-1)[capacity] };
    }

    /** 两个策略复用同一批路线和调用入口，只替换排序标准。源码片段按实际路径生成。 */
    function strategy(metric) {
        if (!Object.hasOwn(STRATEGIES, metric)) {
            throw new RangeError('未定义的导航策略');
        }
        const [name, implementation, unit] = STRATEGIES[metric];
        const route = ROUTES.reduce((best, next) => next[metric] < best[metric] ? next : best);
        const compare = ROUTES.map(item => item[metric] + ' ' + unit).join(' 与 ');
        return [
            ['客户端', `RoutePolicy policy = new ${implementation}()`, `客户端按“${name}”选择具体策略。`],
            ['上下文', 'navigator.setPolicy(policy)', '导航器持有 RoutePolicy 接口引用，可在运行期间换策略。'],
            ['上下文', 'navigator.plan(routes)', '客户端请求规划。导航器不需要自行判断采用哪一种算法。'],
            ['接口委托', 'return policy.choose(routes)', `运行时调用 ${implementation} 实现的 choose 方法。`],
            [implementation, `return minBy(routes, ${metric})`, `比较 ${compare}，选择${route.name}，结果返回客户端。`]
        ];
    }

    /** 所有控件都使用原生按钮，状态由本地课程常量生成，请勿将外部文本直接拼入模板。 */
    function control(action, label, pressed, disabled = false, name = '') {
        const title = name ? `aria-label="${name}"` : '';
        const checked = pressed === undefined ? '' : `aria-pressed="${pressed}"`;
        return `<button type="button" data-extra="${action}" ${title} ${checked}
            aria-disabled="${disabled}">${label}</button>`;
    }

    function navigation(step, last, finish = false, first = 0) {
        return `<div class="lab-tools">
            ${control('previous', '上一步', undefined, step <= first)}
            <span>${step} / ${last}</span>
            ${control('next', '下一步', undefined, step >= last)}
            ${finish ? control('finish', '填完整表', undefined, step >= last) : ''}
        </div>`;
    }

    function scheduleBoard(state) {
        const { policy, quantum, together } = state;
        const { jobs, runs, clock, mean } = schedule(policy, quantum, together);
        const modes = Object.entries(POLICIES).map(([key, [label]]) => {
            const average = schedule(key, quantum, together).mean;
            return control(key, `${label}<small>平均等待 ${average}</small>`, key === policy);
        });
        const intervals = QUANTA.map(value => control('slice' + value, value, value === quantum));
        const bars = runs.map(({ name, start, duration }) =>
            `<b class="job-${name}" style="flex:${duration}" aria-label="${name} 从 ${start} 到 ${start + duration}">
                ${name}<small>${start}</small></b>`).join('');
        const rows = jobs.map(job => `<tr><th scope="row">${job.name}</th><td>${job.arrival}</td>
            <td>${job.burst}</td><td>${job.completion}</td><td>${job.wait}</td></tr>`).join('');
        return `<p>单核、无 I/O，忽略切换开销。切换调度算法，观察每个进程最后一次离开 CPU 的时刻。</p>
            <div class="lab-canvas">
                <div class="sim-policies">${modes.join('')}</div>
                <div class="lab-tools">
                    ${control('together', '同时到达', together)}
                    <span>轮转时间片</span>${intervals.join('')}
                </div>
                <div class="sim-gantt">${bars}<span>${clock}</span></div>
                <table class="lab-table">
                    <thead><tr><th>进程</th><th>到达</th><th>服务</th><th>完成</th><th>等待</th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>
                <div class="sim-tip" role="status">${POLICIES[policy][1]} 同时到达按字母顺序入队。
                    <br>平均等待 = (${jobs.map(job => job.wait).join(' + ')}) ÷ ${jobs.length} = <b>${mean}</b>
                </div>
            </div>
            <p class="muted">等待 = 完成 − 到达 − 服务。时间片轮转可能多次排队，只算首次运行前的等待会漏掉后面的时间。</p>`;
    }

    function lockBoard(state) {
        const { plan, step, victim } = state;
        const { owner, wait, finished, message, blocked } = lockTrace(plan, step, victim);
        const cards = TRANSACTIONS.map(id => {
            const held = Object.keys(owner).filter(resource => owner[resource] === id);
            const status = finished[id] || (wait[id] ? '等待 ' + wait[id] : '可运行');
            return `<div><b>${id}</b>持有 ${held.join('、') || '无'}<strong>${status}</strong></div>`;
        });
        const release = TRANSACTIONS.map(id => control(id, '回滚 ' + id));
        return `<p>两个事务都需要锁住 A 和 B。比较相反顺序与统一顺序，观察箭头何时闭合成环。</p>
            <div class="lab-canvas">
                <div class="lab-tools">${control('opposite', '相反顺序', plan === 'opposite')}
                    ${control('ordered', '统一顺序', plan === 'ordered')}</div>
                <div class="sim-locks ${blocked ? 'blocked' : ''}">
                    ${cards[0]}<span>${wait.T1 ? '等待 →' : ''}<br>${wait.T2 ? '← 等待' : ''}</span>${cards[1]}
                </div>
                <div class="sim-tip" role="status"><b>${blocked ? '发生死锁' : '无死锁'}</b> · ${message}</div>
                ${navigation(step, LOCK_PLANS[plan].length)}
                ${blocked ? `<div class="lab-tools">${release.join('')}</div>` : ''}
            </div>
            <p class="muted">箭头从等待者指向持有者。统一申请顺序可以预防循环等待。形成死锁后，回滚一个事务可打破环路。</p>`;
    }

    /** 点击任一非基础格可跳回该步，保留已知前缀并标明两项依赖，避免一开始就看见最终答案。 */
    function bagBoard(state) {
        const { capacity, step } = state;
        const { table, steps, selected, value } = knapsack(capacity);
        const current = steps[step - 1];
        const labels = ITEMS.map(item => `${item.name}（${item.weight}，${item.value}）`);
        const capacityButtons = CAPACITIES.map(size => control('size' + size, size, size === capacity));
        const headings = table[0].map((cell, space) => `<th scope="col">${space}</th>`);
        const rows = table.map((values, row) => {
            const cells = values.map((score, space) => {
                const reference = current && row === current.row - 1
                    && (space === current.space || space === current.rest);
                const style = reference ? ' class="sim-reference"' : '';
                if (!row || !space) {
                    return `<td${style}>0</td>`;
                }
                const number = (row - 1) * capacity + space;
                const buttonLabel = number <= step ? score : '·';
                const title = `第 ${row} 行，容量 ${space}，${number <= step ? '价值 ' + score : '待填'}`;
                const cell = control('cell' + number, buttonLabel, step === number, false, title);
                return `<td${style}>${cell}</td>`;
            });
            const label = row ? ITEMS[row - 1].name : '空';
            return `<tr><th scope="row">${label}</th>${cells.join('')}</tr>`;
        });
        let explanation = '空背包或没有候选物品时，最大价值为 0。点击任意格跳到该步。';
        if (current) {
            const { row, space, rest, skip, take, item, chosen } = current;
            const alternative = take === null ? '容量不足，不能选'
                : `选它得 ${table[row - 1][rest]} + ${item.value} = ${take}`;
            explanation = `前 ${row} 件，容量 ${space}。不选 ${item.name} 得 ${skip}，${alternative}。
                <br>本格<b>${chosen ? '选' : '不选'} ${item.name}，填 ${table[row][space]}</b>。`;
        }
        if (step === steps.length) {
            explanation += `最优组合 ${selected.join(' + ')}，总价值 ${value}。`;
        }
        return `<p>每件最多选一次，无需装满。物品（重量，价值）为 ${labels.join('、')}。行是考虑到的物品，列是可用容量。</p>
            <div class="lab-canvas">
                <div class="lab-tools">背包容量 ${capacityButtons.join('')}</div>
                <table class="sim-bag">
                    <thead><tr><th scope="col">物品</th>${headings.join('')}</tr></thead>
                    <tbody>${rows.join('')}</tbody>
                </table>
                <div class="sim-tip" role="status">${explanation}</div>
                ${navigation(step, steps.length, true)}
            </div>
            <p class="muted">选入一件后，用上一行的剩余容量查值。在同一行继续取值，可能会把同一件物品重复装入。</p>`;
    }

    function strategyBoard(state) {
        const { metric, step } = state;
        const trace = strategy(metric);
        const [role, , note] = trace[step];
        const modes = Object.entries(STRATEGIES).map(([key, [name]]) => control(key, name, metric === key));
        const routes = ROUTES.map(route => `${route.name} ${route.distance} km / ${route.minutes} 分钟`);
        const listing = trace.map(([actor, line], index) =>
            `<code class="${index === step ? 'running' : ''}">${line}</code>`);
        return `<p>${routes.join('，')}。切换策略后，从第一行追踪同一导航请求如何得到不同结果。</p>
            <div class="lab-canvas">
                <div class="lab-tools">${modes.join('')}</div>
                <div class="sim-code" aria-label="调用轨迹伪代码">${listing.join('')}</div>
                <div class="sim-tip" role="status"><b>${role}</b> · ${note}</div>
                ${navigation(step + 1, trace.length, false, 1)}
            </div>
            <p class="muted">策略模式封装可互换的算法。题干若强调对象内部状态的转移改变行为，要考虑状态模式。</p>`;
    }

    /** 自测独立于正式诊断，使用固定参考答案与解释，结果不进入错题统计。 */
    const CHECKS = {
        schedule: {
            stem: '进程在 2 时刻到达，5 时刻首次运行，累计使用 CPU 4 个时间单位，12 时刻完成。无 I/O，等待多久？',
            options: ['3', '6', '10'], answer: 1,
            note: '周转时间是 12 − 2 = 10，再减去 4 个服务时间得到 6。3 只计了首次运行前的等待。'
        },
        knapsack: {
            stem: '只有一件重量为 2、价值为 3 的物品，背包容量为 4。按 0/1 背包规则，最大价值是多少？',
            options: ['0', '3', '6'], answer: 1,
            note: '选入一次后只剩没有候选物品的上一行。剩余空间可以留空，无法再装入同一件。'
        },
        strategy: {
            stem: '要新增“换乘最少”策略，应优先改动哪里？',
            options: ['新增 RoutePolicy 实现', '复制导航器', '把判断写进 plan'], answer: 0,
            note: '新增实现并在客户端选择它即可复用原有导航流程。把分支集中写入导航器会让它依赖具体算法。'
        }
    };
    const BOARDS = { schedule: scheduleBoard, deadlock: lockBoard, knapsack: bagBoard, strategy: strategyBoard };

    function initial(key) {
        return {
            key, step: 0, plan: 'opposite', victim: '', policy: 'fcfs', together: false,
            quantum: DEFAULT_QUANTUM, capacity: DEFAULT_CAPACITY, metric: 'distance', answer: null
        };
    }

    function display(state) {
        const check = CHECKS[state.key];
        const reset = control('reset', icon('reset', 16) + ' 重置');
        const board = BOARDS[state.key](state);
        if (!check) {
            return board + `<div class="lab-end">${reset}${button('topic', '随堂练习', 'primary', 1)}</div>`;
        }
        const options = check.options.map((text, index) => control('answer' + index, text, state.answer === index));
        const prompt = state.answer === check.answer ? '答对了。' : '再想一想。';
        const result = state.answer === null ? '' : prompt + check.note;
        return `${board}<div class="lab-end"><b>随堂自测 · 不计分</b>${reset}</div>
            <p>${check.stem}</p><div class="lab-tools">${options.join('')}</div>
            <div class="sim-tip sim-answer" role="status">${result}</div>`;
    }

    /** 控件只派发站内可见指令。切换不同题设时，从首步重算，避免沿用旧题的下标。 */
    function update(state, action) {
        const { key } = state;
        if (action === 'reset') {
            return initial(key);
        }
        if (action.startsWith('answer')) {
            state.answer = Number(action.slice('answer'.length));
        } else if (action === 'previous' || action === 'next') {
            state.step += action === 'next' ? 1 : -1;
            state.victim = '';
        } else if (key === 'schedule') {
            if (action === 'together') {
                state.together = !state.together;
            } else if (action.startsWith('slice')) {
                state.quantum = Number(action.slice('slice'.length));
                state.policy = 'rr';
            } else {
                state.policy = action;
            }
        } else if (key === 'deadlock') {
            if (TRANSACTIONS.includes(action)) {
                state.victim = action;
            } else {
                state.plan = action;
                state.step = 0;
                state.victim = '';
            }
        } else if (key === 'knapsack') {
            if (action.startsWith('size')) {
                state.capacity = Number(action.slice('size'.length));
                state.step = 0;
            } else {
                state.step = action === 'finish' ? ITEMS.length * state.capacity : Number(action.slice('cell'.length));
            }
        } else {
            state.metric = action;
            state.step = 0;
        }
        return state;
    }

    /** 监听器仅挂在当前弹窗内容上。关闭或切换题目后该节点与状态一同释放。 */
    function open(key) {
        const definition = LABS.find(item => item[0] === key);
        if (!definition || !Object.hasOwn(BOARDS, key)) {
            return;
        }
        let state = initial(key);
        openLesson(definition[1], `<div class="lab-demo sim-lab">${display(state)}</div>`);
        const area = LESSON.querySelector('.sim-lab');
        area.addEventListener('click', event => {
            const pressed = event.target.closest('button[data-extra]');
            if (!pressed || pressed.getAttribute('aria-disabled') === 'true') {
                return;
            }
            const action = pressed.dataset.extra;
            state = update(state, action);
            area.innerHTML = display(state);
            const controls = Array.from(area.querySelectorAll('[data-extra]'));
            const target = controls.find(item => item.dataset.extra === action);
            // 回滚后按钮会消失，焦点退到上一步，避免用户重新从弹窗标题开始操作。
            (target || area.querySelector('[data-extra="previous"]'))?.focus({ preventScroll: true });
            // 手机端出现解析后，滚至可见范围，不把键盘焦点移出刚选的选项。
            if (action.startsWith('answer')) {
                area.querySelector('.sim-answer').scrollIntoView({ block: 'nearest' });
            }
        });
    }

    return { open, schedule, lockTrace, knapsack, strategy };
})();

/** 供主页面的实验入口调用，与原有四个实验共享弹窗与关闭逻辑。 */
function showExtraLab(key) {
    ExtraLabs.open(key);
}

if (typeof module !== 'undefined') {
    module.exports = ExtraLabs;
}
