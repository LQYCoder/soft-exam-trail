'use strict';

/**
 * 课程目录与图解数据解析。只依赖随站课件，浏览器和离线测试使用同一份映射。
 * @author Codex
 * @since 2026/12/23
 */
const TeachingKit = (() => {
    const DESIGN_COUNT = 24;
    const DATA_COUNT = 19;
    const CASE_CHAPTER = 12;
    const CORRECT_INDEX = 4;
    const OPTION_COUNT = 3;
    const LAB_LINKS = new Map([
        ['topic-1', 'deadlock'], ['chapter-1', 'deadlock'], ['chapter-2', 'tree'],
        ['chapter-0', 'bits'], ['chapter-7', 'keys'], ['chapter-11', 'keys'],
        ['choice-8', 'schedule'], ['choice-18', 'tree'], ['choice-26', 'knapsack'],
        ['choice-53', 'keys'], ['case-0-1', 'keys'], ['case-0-3', 'knapsack'],
        ['case-0-4', 'strategy'], ['case-0-5', 'strategy']
    ]);

    // 题目为避免暗示答案而用场景作标题，搜索时仍需支持教材术语、实验名称和常见缩写。
    const KEYWORDS = new Map([
        ['chapter-5', 'DFD 数据流图 父子图平衡'], ['chapter-6', 'UML 组合 聚合'],
        ['topic-9', '二分查找 算法填空'], ['topic-7', 'RAG'], ['topic-6', '范式 2NF 3NF'],
        ['choice-8', '进程调度 时间片轮转 RR'], ['choice-9', 'PV 操作 信号量'],
        ['choice-10', '银行家算法 死锁避免'], ['choice-12', 'LRU 页面置换'],
        ['choice-13', '磁盘调度 SSTF'], ['choice-19', 'Huffman 霍夫曼编码'],
        ['choice-22', '散列表 哈希表 Hash'], ['choice-26', '动态规划 DP 0/1 背包 01背包'],
        ['choice-39', 'DFD 数据流图'], ['choice-40', 'DFD 数据流图'],
        ['choice-44', 'UML 用例图'], ['choice-45', 'UML 状态图'], ['choice-46', 'UML 时序图'],
        ['choice-47', '设计模式 抽象工厂'], ['choice-48', '设计模式 桥接模式'],
        ['choice-49', '设计模式 观察者模式'], ['choice-50', '设计模式 命令模式'],
        ['choice-56', 'SQL AVG NULL'], ['choice-57', '事务 隔离级别'],
        ['case-0-0', 'DFD'], ['case-1-0', 'DFD'], ['case-0-1', '数据库设计 SQL'],
        ['case-1-1', 'SQL 分组查询'], ['case-1-3', '算法填空 分治法'],
        ['case-0-3', '算法填空 动态规划 DP 0/1 背包 01背包'],
        ['case-0-4', '设计模式 策略模式'], ['case-0-5', '设计模式 策略模式'],
        ['case-1-4', '设计模式 装饰模式 装饰者'], ['case-1-5', '设计模式 装饰模式 装饰者']
    ]);

    /** 历年题和同源变式共享讲解，案例 A、B 卷各自保留语言与场景特有的讲解。 */
    function buildCatalog(source) {
        const { topics, choices, papers, pairs, chapters, core, system, design, data, cases } = source;
        const byId = new Map();
        const groups = chapters.map(() => []);
        const theory = [
            ...system, ...design.slice(0, DESIGN_COUNT), ...data.slice(0, DATA_COUNT), ...design.slice(DESIGN_COUNT)
        ];

        function add(id, info, content, kind, chapter = Number.parseInt(info.ref, 10)) {
            const name = content.name || info.name;
            const ref = info.ref || String(chapter);
            const lab = info.lab || LAB_LINKS.get(id);
            const lesson = { ...content, id, name, kind, ref, chapter, lab };
            byId.set(id, lesson);
            groups[chapter - 1].push(lesson);
        }

        chapters.forEach((entry, index) => add('chapter-' + index, {}, entry, '章节串讲', index + 1));
        topics.forEach((topic, index) => add('topic-' + index, topic, core[index], '专项考点'));
        choices.forEach((item, index) => add('choice-' + index, item, theory[index], '单选考点'));
        pairs.forEach((pair, index) => {
            const prefix = 'past-' + index + '-';
            add(prefix + '0', pair, data[DATA_COUNT + index], '历年考点');
            byId.set(prefix + '1', byId.get(prefix + '0'));
        });
        papers.forEach((paper, edition) => paper.forEach((item, index) => {
            const kind = edition ? '案例 B' : '案例 A';
            add(`case-${edition}-${index}`, item, cases[edition][index], kind, CASE_CHAPTER);
        }));
        return { groups, byId, lessons: groups.flat() };
    }

    /** 星号与感叹号仅在格首有特殊含义，保留公式乘号、多重性和代码中的运算符。 */
    function getCell(raw) {
        const mark = raw.startsWith('*') ? 'lit' : raw.startsWith('!') ? 'lost' : '';
        return { value: mark ? raw.slice(1) : raw, mark };
    }

    /** 遮住关键格时连同文本和可访问名称一起替换，柱形图还须移除可能提示数值的长度。 */
    function getPicture(frame, hide = false) {
        const [, kind, raw] = frame;
        const lines = kind === 'grid' ? raw.split(';') : [raw];
        const rows = lines.map(line => line.split('|').map(getCell));
        const cells = rows.flat();
        const marked = cells.filter(cell => cell.mark === 'lit');
        const focus = marked.length ? marked : cells.filter(cell => cell.mark === 'lost');
        const hidden = hide ? new Set(focus.length ? focus : [cells.at(-1)]) : new Set();
        for (const cell of cells) {
            if (kind === 'bars') {
                const [label, amount] = cell.value.split(':');
                cell.label = label;
                cell.value = amount;
            }
            if (hidden.has(cell)) {
                cell.value = '?';
                cell.mark = 'mystery';
            }
        }
        return { kind, rows, cells };
    }

    /** 只在 3 个合法选项内判定，空值、越界索引均不能成为有效自测。 */
    function judge(lesson, index) {
        return Number.isInteger(index) && index >= 0 && index < OPTION_COUNT && index === lesson.check[CORRECT_INDEX];
    }

    /** 搜索包含场景中的近义词，例如可通过“哈夫曼”或“编码”定位同一课。 */
    function listMatches(lessons, chapters, query) {
        const keyword = query.trim().toLowerCase();
        const matches = [];
        const related = [];
        for (const lesson of lessons) {
            const { chapter, name, id, kind, ref, scene, trap, frames } = lesson;
            const labels = [name, kind, ref, KEYWORDS.get(id)].join(' ');
            const details = [chapters[chapter - 1].name, scene, trap, ...frames.map(frame => frame[3])].join(' ');
            if (labels.toLowerCase().includes(keyword)) {
                matches.push(lesson);
            } else if (details.toLowerCase().includes(keyword)) {
                related.push(lesson);
            }
        }
        return matches.concat(related);
    }

    return { buildCatalog, getPicture, judge, listMatches };
})();

if (typeof module !== 'undefined') {
    module.exports = TeachingKit;
}
