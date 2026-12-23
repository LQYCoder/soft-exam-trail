'use strict';

/**
 * 两套原创应用技术训练。每组前四题固定，末两题是同一业务的 C++ 与 Java 版本，只计一种语言。
 * 章号对应第六版教程的知识点，题干、分值和示意图由本站编写，不代表官方试卷。
 * @author Codex
 * @since 2026/12/23
 */
const CASE_PAPERS = (() => {
    const TWO_POINTS = 2;
    const THREE_POINTS = 3;
    const HTML_SYMBOLS = /[&<>"']/gu;
    const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    /** 代码示例、表格数据以及图内文字均作为纯文本处理，模板不接收作答内容。 */
    function encode(text) {
        return text.replace(HTML_SYMBOLS, symbol => ESCAPES[symbol]);
    }

    /** 图、表和代码共用局部滚动容器，窄屏可以用键盘阅读完整材料。 */
    function figure(title, markup) {
        return `<figure><figcaption>${encode(title)}</figcaption>`
            + `<div class="case-scroll" role="region" aria-label="${encode(title)}" tabindex="0">`
            + `${markup}</div></figure>`;
    }

    /** 只拼接当前模块生成的可信标记，禁止把题目输入和模型输出传入此处。 */
    function material(...parts) {
        return `<div class="case-material">${parts.join('')}</div>`;
    }

    /** 行首使用表头语义，读屏时能把关系模式与字段、约束对应起来。 */
    function table(title, rows) {
        const content = rows.map(([heading, detail]) => {
            return `<tr><th scope="row">${encode(heading)}</th><td>${encode(detail)}</td></tr>`;
        }).join('');
        return figure(title, `<table><tbody>${content}</tbody></table>`);
    }

    /** 填空符号仅用于阅读，网页不会编译或执行示例。 */
    function code(title, source) {
        return figure(title, `<pre><code>${encode(source)}</code></pre>`);
    }

    /** 第一个答案用于交卷后展示，后续条目只列出明确等价的写法。 */
    function field(label, score, answers, why) {
        return { label, score, answers, why };
    }

    /** 两个场景共用布局，左侧方框是外部实体，圆角框是加工，双横线是数据存储。 */
    function flowDiagram(first) {
        const labels = first
            ? ['E1 报修人', 'P1 登记报修', 'D2 工单库', 'D1 ②', 'E2 ①', 'P2 处理回执',
                '报修申请', '新工单', '设备档案', '③', '处理记录', '④', '完工更新']
            : ['E1 ①', 'P1 受理报名', 'D2 ②', 'D1 活动库', 'E2 签到员', 'P2 核销签到',
                '报名资料', '报名记录', '③', '签到清单', '到场信息', '待核名单', '④'];
        const [source, intake, log, directory, staff, finish, input, write, lookup, notice, result, read, update]
            = labels.map(encode);
        const description = `${source}经${input}到${intake}，${directory}经${lookup}到 P1，`
            + `P1 经${write}到${log}，P1 经${notice}到${staff}。${staff}经${result}到${finish}，`
            + `D2 经${read}到 P2，P2 经${update}到 D2。P2 另有输出⑥到外部实体⑤。`;
        return figure('图 1　分解后的数据流图，虚线为待补的数据流', `
            <svg viewBox="0 0 590 306" role="img" aria-label="${description}">
                <g class="case-nodes">
                    <rect x="10" y="15" width="112" height="44"/>
                    <rect x="226" y="15" width="138" height="44" rx="20"/>
                    <rect x="239" y="131" width="112" height="44"/>
                    <rect x="226" y="238" width="138" height="54" rx="22"/>
                    <rect x="10" y="243" width="112" height="44"/>
                    <path d="M468 15h112M468 59h112M10 131h112M10 175h112M468 238h112M468 292h112"/>
                </g>
                <g class="case-edges">
                    <path d="M122 37H226M364 37H468M66 131V94H263V59M327 59V131M295 175V238"/>
                    <path d="M468 251H364M364 278H468"/>
                    <path stroke-dasharray="5 4" d="M226 265H122"/>
                </g>
                <path class="case-arrows" d="M226 37l-9 -5v10zM468 37l-9 -5v10zM263 59l-5 9h10z
                    M327 131l-5 -9h10zM295 238l-5 -9h10zM364 251l9 -5v10zM468 278l-9 -5v10zM122 265l9 -5v10z"/>
                <g class="case-labels">
                    <text x="66" y="42">${source}</text><text x="295" y="42">${intake}</text>
                    <text x="524" y="42">${log}</text><text x="66" y="158">${directory}</text>
                    <text x="295" y="158">${staff}</text><text x="295" y="270">${finish}</text>
                    <text x="524" y="270">${log}</text><text x="66" y="270">⑤</text>
                </g>
                <text x="174" y="27">${input}</text><text x="416" y="27">${write}</text>
                <text x="164" y="85">${lookup}</text><text x="370" y="100">${notice}</text>
                <text x="337" y="212">${result}</text><text x="416" y="242">${read}</text>
                <text x="416" y="270">${update}</text><text x="174" y="255">⑥</text>
            </svg>`);
    }

    /** 对照父图边界和子图的内部读写，图区分同一存储的两处引用。 */
    const REPAIRS = {
        name: '设备报修数据流', ref: '6.2.2',
        stem: '报修人提交报修申请。登记时系统从设备台账读取设备档案，生成新工单写入工单库，同时给维修员发送派工单。'
            + '维修员提交处理记录后，系统从工单库读取原工单，写回完工更新，并向原申请者发送维修结果。'
            + '图中两个 D2 指同一存储。名称沿用题干，编号写 E1、E2 等。',
        material: material(flowDiagram(true), table('父图边界核对', [
            ['系统输入', '报修申请、处理记录'],
            ['系统输出', '派工单、维修结果']
        ])),
        fields: [
            field('问题一 · ① 外部实体 E2 名称', TWO_POINTS, ['维修员', '维修人员'],
                'E2 接收系统派发的任务，又向系统提交处理记录，对应维修员。'),
            field('问题一 · ② 数据存储 D1 名称', TWO_POINTS, ['设备台账', '设备台帐'],
                'P1 读取已有的设备档案，来源是设备台账。新报修事项才写入工单库。'),
            field('问题二 · ③ P1 发往 E2 的数据流名', THREE_POINTS, ['派工单'],
                'P1 既要存储新工单，也要通知维修员。跨系统边界的通知在父图中叫派工单。'),
            field('问题二 · ④ D2 发往 P2 的数据流名', THREE_POINTS, ['原工单', '原工单信息'],
                'P2 先读原工单，再写完工更新。箭头从存储指向加工表示读。'),
            field('问题三 · ⑤ 缺失输出的终点编号', TWO_POINTS, ['E1', 'E1报修人', '报修人E1'],
                '最终结果应通知原申请者，图中提交报修申请的是 E1。'),
            field('问题三 · ⑥ 缺失的数据流名', THREE_POINTS, ['维修结果', '维修结果通知'],
                '核对父图两项输出，除了已发给维修员的派工单，另一项就是维修结果。')
        ]
    };

    const ATTENDANCE = {
        name: '活动报名与签到', ref: '6.2.2',
        stem: '参与者向系统提交报名资料。系统查询活动库中的活动规则，审核通过后把报名记录写入报名库，'
            + '并把签到清单发给签到员。签到员提交到场信息，系统从报名库读出待核名单，'
            + '核对后将签到标记写回同一库，并把核销回执返回给提交到场信息的人。图中两个 D2 是同一存储。名称沿用题干。',
        material: material(flowDiagram(false), table('父图边界核对', [
            ['系统输入', '报名资料、到场信息'],
            ['系统输出', '签到清单、核销回执']
        ])),
        fields: [
            field('问题一 · ① 外部实体 E1 名称', TWO_POINTS, ['参与者', '报名者', '活动参与者'],
                '提交报名资料的是参与者，签到员负责提交到场信息。'),
            field('问题一 · ② 数据存储 D2 名称', TWO_POINTS, ['报名库'],
                'D2 既接收报名记录，也提供待核名单，因此应是报名库。'),
            field('问题二 · ③ D1 发往 P1 的数据流名', THREE_POINTS, ['活动规则'],
                '箭头表示 P1 读取审核依据。活动库是存放地点，实际传递的是活动规则。'),
            field('问题二 · ④ P2 发往 D2 的数据流名', THREE_POINTS, ['签到标记'],
                '读待核名单的方向从 D2 到 P2。反方向是把核验后的签到标记写回报名库。'),
            field('问题三 · ⑤ 虚线终点的实体编号', TWO_POINTS, ['E2', 'E2签到员', '签到员E2'],
                '提交到场信息的是签到员 E2。虚线返回同一个外部实体，图中可以重复画出该实体。'),
            field('问题三 · ⑥ 待补的父图输出名称', THREE_POINTS, ['核销回执'],
                '签到清单来自 P1。P2 完成核销后，还需把核销回执发回签到员。')
        ]
    };

    /** 关系模式题限定字段名和唯一性约束。字段组合忽略书写顺序，但不允许重复列。 */
    const INVENTORY = {
        name: '多仓商品盘点', ref: '12.2.4',
        stem: '一个仓库能存放多种商品，同种商品也可分布在多个仓库。每天同一仓库的同一种商品最多盘点一次，'
            + '每条记录由一名员工负责，一人可在一天内跨仓盘点多种商品。各字段均原子，除题述规则外无额外唯一约束。'
            + '按表中字段作答，联合键用逗号分隔。查询要找出曾在至少三个不同仓库盘点过的商品号。',
        material: material(table('表 1　关系模式，前三张表首列为主键', [
            ['仓库', '仓库号，地址'],
            ['商品', '商品号，商品名'],
            ['员工', '工号，姓名'],
            ['盘点', '仓库号，商品号，盘点日，工号，实盘量']
        ]), code('查询片段，每个空填一个 SQL 关键字', `SELECT 商品号
FROM 盘点
GROUP BY 商品号
① COUNT(② 仓库号) >= 3;`)),
        fields: [
            field('问题一 · 仓库与商品的联系类型', TWO_POINTS, ['多对多', 'M:N', 'N:M', 'M对N', 'N对M', 'N:N'],
                '从仓库看有多种商品，从商品看有多个仓库，两个方向的最大基数都是多。'),
            field('问题一 · 盘点表中引用员工表的外键', TWO_POINTS, ['工号', '盘点.工号'],
                '工号是员工表主键，盘点记录借它标明负责人。'),
            field('问题二 · 盘点表的候选键', THREE_POINTS, ['仓库号,商品号,盘点日'],
                '仓库、商品、日期一起确定一次盘点。任意删一列，都可能把两条合法盘点记录合并。'),
            field('问题二 · 若冗余商品名且仅由商品号决定，盘点表最高满足的范式', THREE_POINTS,
                ['1NF', '第一范式', '第1范式'], '商品名部分依赖联合键，达不到第二范式。各属性仍为原子值，满足第一范式。'),
            field('问题三 · ① 在分组后筛选', TWO_POINTS, ['HAVING'],
                '条件使用分组后的计数结果，WHERE 在分组前执行，无法在这里筛选聚合结果。'),
            field('问题三 · ② 避免同一仓库跨日重复计数', THREE_POINTS, ['DISTINCT'],
                '同一仓库可多次盘点同一种商品。按仓库号去重后，统计的才是不同仓库数。')
        ]
    };

    const REVIEWS = {
        name: '竞赛项目评审', ref: '12.2.4',
        stem: '每支队伍只有一名导师，一位导师可指导多支队伍，每名导师只隶属于一所学院。'
            + '每轮一支队伍由多名评委打分，同一评委可评多支队伍，也可跨轮复评，每轮每位评委对同一队只打一次分。'
            + '各列均原子且非空，除给定依赖外没有其他约束。用原字段名作答，联合键用逗号分隔。'
            + '查询每支队伍在决赛中的平均分，仅保留有三名及以上评委打分的队伍。',
        material: material(table('表 1　待检查的关系模式，前两表首列为主键', [
            ['队伍', '队号，队名，导师号，学院号'],
            ['评委', '评委号，评委名'],
            ['打分', '队号，轮次，评委号，分值']
        ]), code('查询片段，每空填一个关键字或函数名', `SELECT 队号, ①(分值)
FROM 打分
② 轮次 = '决赛'
GROUP BY 队号
HAVING COUNT(*) >= 3;`)),
        fields: [
            field('问题一 · 打分表的候选键', THREE_POINTS, ['队号,轮次,评委号'],
                '同一评委可以跨轮复评，同一队在同一轮也有多位评委，三列合起来才足够。'),
            field('问题一 · 导师与队伍的联系类型，按此顺序', TWO_POINTS,
                ['一对多', '1:N', '1:M', '1对多', '1对N', '1对M'],
                '一名导师能指导多支队伍，而一支队伍只归一名导师。'),
            field('问题二 · 队伍表当前最高满足的范式', THREE_POINTS, ['2NF', '第二范式', '第2范式'],
                '唯一候选键队号是单属性。队号经导师号决定学院号，存在非主属性对键的传递依赖，达不到第三范式。'),
            field('问题二 · 消除传递依赖时，新建导师表应包含哪两列', THREE_POINTS, ['导师号,学院号'],
                '将导师号决定学院号这条依赖单独保存，队伍表保留导师号，删除学院号。'),
            field('问题三 · ① 平均值聚合函数名', TWO_POINTS, ['AVG'],
                '按队号分组后对各组的分值取平均。每轮每位评委只给同一支队打一次分。'),
            field('问题三 · ② 在分组前选出决赛记录', TWO_POINTS, ['WHERE'],
                '先用 WHERE 保留决赛行，再按队号分组。HAVING 对分组后的评委人数做筛选。')
        ]
    };

    /** 图中省略待判断的关系标记。下方两种计费实现共享同一个抽象操作。 */
    const SHIPPING = {
        name: '包裹计费类图', ref: '7.2.3',
        stem: '一张运单至少包含一个包裹，每个包裹仅属于一张运单并随运单销毁。每个包裹必须采用一种计费方案，'
            + '同一个方案可暂未启用或供任意多个包裹共享。计费方案是抽象类，两个具体子类都重写了计费方法。'
            + '图中运单端多重性为 1，① 至 ③ 为其余多重性，整体与部分的菱形及继承箭头已省略。',
        material: material(figure('图 1　类图，数字标在它所约束的类旁', `
            <svg viewBox="0 0 600 226" role="img"
                aria-label="运单端为1，包裹靠运单端为①，包裹靠方案端为②，计费方案端为③。按重和固定均为方案子类。">
                <g class="case-edges">
                    <path d="M131 63H222M343 63H433M510 101V130H358V161M510 130V161"/>
                </g>
                <g class="case-nodes">
                    <rect x="10" y="25" width="121" height="76" rx="4"/>
                    <rect x="222" y="25" width="121" height="76" rx="4"/>
                    <rect x="433" y="25" width="154" height="76" rx="4"/>
                    <rect x="292" y="161" width="132" height="46" rx="4"/>
                    <rect x="444" y="161" width="132" height="46" rx="4"/>
                    <path d="M10 63H131M222 63H343M433 63H587"/>
                </g>
                <g class="case-labels">
                    <text x="70" y="50">运单</text><text x="282" y="50">包裹</text>
                    <text x="510" y="50" font-style="italic">计费方案</text>
                    <text x="358" y="189">按重方案</text><text x="510" y="189">固定方案</text>
                </g>
                <text x="70" y="87">计算总额()</text><text x="282" y="87">重量</text>
                <text x="510" y="87">计费(重量)</text>
                <text x="145" y="54">1</text><text x="208" y="54">①</text>
                <text x="357" y="54">②</text><text x="419" y="54">③</text>
            </svg>`), table('计费约定，按包裹分别调用实际方案并求和', [
            ['按重方案', '重量为整数千克，每千克 200 分，最低收 500 分'],
            ['固定方案', '每件 800 分，不随重量变化'],
            ['本次运单', '按重 2 千克、按重 4 千克、固定 6 千克各一件']
        ])),
        fields: [
            field('问题一 · 运单与包裹的整体部分关系名称', TWO_POINTS, ['组合', '组合关系', '合成', '强聚合', 'Composition'],
                '包裹只归一张运单，生命周期受运单约束。组合的实心菱形在运单端。'),
            field('问题一 · 按重方案与计费方案的 UML 关系名称', TWO_POINTS,
                ['泛化', '泛化关系', '继承', '继承关系', 'Generalization'],
                '具体子类继承抽象类，用实线空心三角指向计费方案。若目标是接口且类实现它，才用实现关系。'),
            field('问题二 · ① 包裹端多重性', THREE_POINTS, ['1..*', '1..n', '1..多'],
                '从一张运单出发，最少有一个包裹，最大数量不限。'),
            field('问题二 · ② 包裹端多重性', THREE_POINTS, ['0..*', '*', '0..n', '0..多'],
                '从一个方案出发，未启用时没有对应的包裹，启用后可服务很多件。'),
            field('问题二 · ③ 计费方案端多重性', TWO_POINTS, ['1', '1..1'],
                '每个包裹恰好采用一种方案，不能为零，也不能同时选两种。'),
            field('问题三 · 本次运单总额，填整数分', THREE_POINTS, ['2100', '2100分'],
                '三次动态调用依次得到 500、800 和 800 分。最低价单独用于第一件，最后再相加。')
        ]
    };

    /** 进入终态后事件序列结束，未启用的迁移按题干约定忽略。 */
    const BOOKING = {
        name: '会议室预约状态图', ref: '12.3.6',
        stem: '预约单创建后处于待审。审批通过进入已批，驳回进入已取消。已批时，签到人数大于零且不超过核定容量才进入使用中，'
            + '同时执行“开门”。已批后若发生超时则进入已取消。使用中接到签退进入已结束。'
            + '已取消和已结束均为业务终态。没有可用迁移的事件会被忽略，所有事件顺序到达。'
            + '图内用 n 表示签到人数，m 表示容量，二者均为整数，m 为正。',
        material: material(figure('图 1　预约单的状态迁移，边上按“事件 [守卫] / 动作”标注', `
            <svg viewBox="0 0 610 264" role="img"
                aria-label="初始到待审，待审经①到已批，待审经驳回到②，已批经超时到②，已批经签到且守卫③成立执行④到使用中，使用中经签退到已结束。">
                <g class="case-nodes">
                    <rect x="37" y="40" width="102" height="46" rx="12"/>
                    <rect x="217" y="40" width="102" height="46" rx="12"/>
                    <rect x="484" y="40" width="106" height="46" rx="12"/>
                    <rect x="217" y="190" width="102" height="46" rx="12"/>
                    <rect x="484" y="190" width="106" height="46" rx="12"/>
                </g>
                <g class="case-edges">
                    <path d="M14 63H37M139 63H217M319 63H484M88 86V213H217M268 86V190M537 86V190"/>
                </g>
                <circle class="case-arrows" cx="12" cy="63" r="7"/>
                <path class="case-arrows" d="M37 63l-9 -5v10zM217 63l-9 -5v10zM484 63l-9 -5v10z
                    M217 213l-9 -5v10zM268 190l-5 -9h10zM537 190l-5 -9h10z"/>
                <g class="case-labels">
                    <text x="88" y="68">待审</text><text x="268" y="68">已批</text>
                    <text x="537" y="68">使用中</text><text x="268" y="218">②</text>
                    <text x="537" y="218">已结束</text>
                </g>
                <text x="178" y="53">①</text><text x="402" y="53">签到 [③] / ④</text>
                <text x="119" y="141">驳回</text><text x="301" y="141">超时</text>
                <text x="566" y="141">签退</text>
            </svg>`), table('两次独立回放，初态均为待审，容量均为 6', [
            ['回放甲', '通过 → 签到(7) → 超时 → 签到(4)'],
            ['回放乙', '签到(2) → 通过 → 签到(0) → 签到(6) → 超时 → 签退']
        ])),
        fields: [
            field('问题一 · ① 事件名', TWO_POINTS, ['通过', '审批通过', '审核通过'],
                '从待审到已批需要审批通过。签到不是审批事件。'),
            field('问题一 · ② 状态名', TWO_POINTS, ['已取消', '取消'],
                '驳回与已批后超时指向同一终态，均取消预约。'),
            field('问题二 · ③ 用一个数学连写不等式表示守卫', THREE_POINTS,
                ['0<n≤m', 'm≥n>0', '1≤n≤m', 'm≥n≥1', '0<n<m+1', '1≤n<m+1', 'm+1>n>0', 'm+1>n≥1'],
                '人数必须为正，恰好等于容量时仍能签到。整数 n 大于零等价于至少为 1。'),
            field('问题二 · ④ 迁移动作名', TWO_POINTS, ['开门', '开门()'],
                '开门只随有效签到迁移执行。无效人数不会触发动作。'),
            field('问题三 · 甲的最终状态', THREE_POINTS, ['已取消', '取消'],
                '7 人超过容量，签到被忽略，预约仍是已批。超时后进入已取消，后续签到无效。'),
            field('问题三 · 乙的最终状态', THREE_POINTS, ['已结束', '结束'],
                '待审时的签到无效，审批后 0 人也无效。6 人签到成功后，超时已不适用，最后签退进入已结束。')
        ]
    };

    /** 样例数据特意区分「同件重复选」和「每件最多选一次」。 */
    const KNAPSACK = {
        name: '设备装箱优化', ref: '3.7.2',
        stem: '有 n 件设备，每件最多装一次。重量和价值均为正整数，容量为正整数，不要求装满，求总重量不超过容量的最大价值。'
            + '调用前 best 的 capacity + 1 项全为零，best[j] 表示容量上限为 j 时的最优值。'
            + '数组长度足够，所有运算均不溢出。请复用给定变量名，表达式不加分号。',
        material: material(code('C 代码 · 一维动态规划', `int pack(int n, int capacity, const int weight[],
         const int value[], int best[]) {
    for (int i = 0; i < n; ++i) {
        for (int j = ①; j >= ②; --j) {
            int candidate = best[③] + ④;
            if (candidate > best[j]) {
                best[j] = candidate;
            }
        }
    }
    return best[capacity];
}`), table('样例 · 容量为 8，各数组按下标从小到大排列', [
            ['weight', '2，3，4，5'], ['value', '4，5，7，8']
        ])),
        fields: [
            field('问题一 · ① 内层循环初值', TWO_POINTS, ['capacity'],
                '每件设备从最大容量开始向下更新，读取的较小容量仍保存上一轮结果。'),
            field('问题一 · ② 能装下当前设备的最小容量', TWO_POINTS, ['weight[i]'],
                '重量等于容量时也能装入，余量为零，此时读取 best[0]。'),
            field('问题二 · ③ 选中当前设备后的剩余容量下标', THREE_POINTS, ['j-weight[i]', 'j-(weight[i])'],
                '选中第 i 件后，之前的设备最多只能占用 j 减去当前重量。'),
            field('问题二 · ④ 选中该件带来的新增价值', TWO_POINTS, ['value[i]'],
                '状态值记录总价值，新增项应取本件价值，不能把重量加进去。'),
            field('问题三 · 样例的最大总价值', THREE_POINTS, ['13'],
                '选重量 3 和 5 得到 5＋8＝13。最轻的三件合重 9 已超限，其余合法组合都不超过 13。'),
            field('问题三 · 若把内层改为从当前重量递增到容量，样例返回多少', THREE_POINTS, ['16'],
                '递增会读到本轮刚更新的值，重量 2 的设备能被重复取四次。它的单位重量价值最高，最终得到 16。')
        ]
    };

    const INVERSIONS = {
        name: '归并统计逆序对', ref: '3.5.5',
        stem: '若 i < j 且 a[i] > a[j]，则这两个下标组成一个逆序对，相等不计。'
            + '下列 C 函数对左闭右开区间 [lo, hi) 递归排序并返回逆序对数，要求稳定归并。'
            + '入口为 countPairs(a, tmp, 0, n)，临时数组与原数组等长且独立，所有运算不溢出。',
        material: material(code('C 代码 · 补全递归边界和归并过程', `long long countPairs(int a[], int tmp[], int lo, int hi) {
    if (hi - lo <= ①) {
        return 0;
    }
    int mid = lo + (hi - lo) / 2;
    long long total = countPairs(a, tmp, lo, mid);
    total += countPairs(a, tmp, ②, hi);
    int i = lo, j = mid, k = lo;
    while (i < mid && j < hi) {
        if (a[i] ③ a[j]) {
            tmp[k++] = a[i++];
        } else {
            tmp[k++] = a[j++];
            total += ④;
        }
    }
    while (i < mid) {
        tmp[k++] = a[i++];
    }
    while (j < hi) {
        tmp[k++] = a[j++];
    }
    for (k = lo; k < hi; ++k) {
        a[k] = tmp[k];
    }
    return total;
}`), table('输入样例', [['初始数组', '4，1，3，1，2']])),
        fields: [
            field('问题一 · ① 递归结束时的最大区间长度', TWO_POINTS, ['1'],
                '零个或一个元素没有逆序对。若只处理空区间，长度为一的右半区间会反复递归。'),
            field('问题一 · ② 右半区间起点，填变量名', TWO_POINTS, ['mid'],
                '左区间不含 mid，右区间必须从 mid 开始，才能既无遗漏也无重叠。'),
            field('问题二 · ③ 比较运算符', THREE_POINTS, ['<=', '≤'],
                '相同值必须先取左侧，既保持稳定，也避免把相等元素误计为逆序对。'),
            field('问题二 · ④ 产生的跨段逆序对数，用 mid 和 i 表示', THREE_POINTS, ['mid-i'],
                '右侧当前值小于左侧当前值，左侧从 i 到 mid 之前的全部剩余元素都比它大。'),
            field('问题三 · 样例的逆序对总数', THREE_POINTS, ['6'],
                '4 与后面四项构成四对，3 与后面的 1、2 构成两对。两个 1 相等，不计入。'),
            field('问题三 · 最坏时间复杂度的紧确量级，用大 O 表示', TWO_POINTS,
                ['O(n log n)', 'O(nlog2n)', 'O(n*logn)', 'O(n*log2n)', 'O(nlgn)', 'O(nlnn)'],
                '递归有对数层，每层累计处理 n 个元素。换对数底只影响常数，但小 o 表示严格更低的增长阶。')
        ]
    };

    /** 同一组选答题共用业务条件和运行结果，只替换对应语言的语法与引用方式。 */
    const FEE_CPP = `struct Rule {
    virtual int charge(int cents) const = 0;
    virtual ~Rule() = default;
};
struct Sale : public Rule {
    int charge(int cents) const ① {
        return cents * 9 / 10;
    }
};
struct Coupon : public Rule {
    int charge(int cents) const override {
        return cents >= 1000 ? cents - 200 : cents;
    }
};
class Checkout {
    const Rule* rule;
public:
    explicit Checkout(const Rule& first) : rule(&first) {}
    void change(const Rule& next) {
        rule = ②;
    }
    int pay(int cents) const {
        return rule->charge(cents);
    }
};
// 在调用方的函数体内执行，对象在整个调用过程中均有效
Sale sale;
Coupon coupon;
Checkout checkout(sale);
int first = checkout.pay(1255);
checkout.change(coupon);
int second = checkout.pay(1255);`;

    const FEE_JAVA = `interface Rule {
    int charge(int cents);
}
class Sale ① Rule {
    @Override
    public int charge(int cents) {
        return cents * 9 / 10;
    }
}
class Coupon implements Rule {
    @Override
    public int charge(int cents) {
        return cents >= 1000 ? cents - 200 : cents;
    }
}
class Checkout {
    private Rule rule;
    Checkout(Rule first) {
        rule = first;
    }
    void change(Rule next) {
        rule = ②;
    }
    int pay(int cents) {
        return rule.charge(cents);
    }
}
// 在调用方的方法中执行
Checkout checkout = new Checkout(new Sale());
int first = checkout.pay(1255);
checkout.change(new Coupon());
int second = checkout.pay(1255);`;

    function getPricing(java) {
        const language = java ? 'Java' : 'C++';
        return {
            name: `${language} · 门店结算`, ref: '7.3.4',
            stem: '门店把多种可互换的计价算法封装到不同对象中，结算时由调用方选择其中一种，运行中也能切换。'
                + '金额单位均为分，按整数除法截去小数部分。同一笔原价分别试算两次，两种优惠不叠加。'
                + '代码是节选，补空时沿用变量名，不加分号。',
            material: material(code(`${language} · 结算类与两次调用`, java ? FEE_JAVA : FEE_CPP)),
            fields: [
                field('问题一 · 封装并切换算法的设计模式', THREE_POINTS,
                    ['策略模式', '策略', 'Strategy', 'Strategy Pattern', '策略设计模式'],
                    '调用方主动切换同一接口下的计价算法。选择依据来自外部，代码中没有对象自行发生的状态迁移。'),
                field('问题一 · 持有算法对象并委托计价的类名', TWO_POINTS, ['Checkout'],
                    'Checkout 保存 Rule，并把 pay 收到的金额转交给当前算法对象。'),
                java
                    ? field('问题二 · ① 实现接口的关键字', TWO_POINTS, ['implements'],
                        'Sale 是具体类，使用 implements 实现 Rule 接口。')
                    : field('问题二 · ① 显式检查重写的 C++ 说明符', TWO_POINTS, ['override'],
                        'override 让编译器检查本方法是否确实重写了基类虚函数，包括末尾的 const 限定。'),
                java
                    ? field('问题二 · ② 直接赋给成员的参数名', THREE_POINTS, ['next'],
                        'next 已是传入的接口引用，直接赋给成员即可替换算法。')
                    : field('问题二 · ② 对 next 取地址的表达式', THREE_POINTS, ['&next', '&(next)'],
                        'next 是常量引用，成员保存指针。取被引用对象地址即可，调用方持有对象并保证其生命周期。'),
                field('问题三 · first 的整数值', THREE_POINTS, ['1129', '1129分'],
                    '先算 1255 乘 9 得 11295，再做整数除法，舍去小数部分得到 1129。'),
                field('问题三 · second 的整数值', TWO_POINTS, ['1055', '1055分'],
                    '切换后仅执行 Coupon。原价 1255 满足门槛，减去 200 得到 1055。')
            ]
        };
    }

    const PRINT_CPP = `#include <string>
using std::string;
struct Label {
    virtual string text() const = 0;
    virtual ~Label() = default;
};
struct Note : public Label {
    string text() const override { return "OK"; }
};
class Layer : public ① {
protected:
    const Label& inner;
public:
    explicit Layer(const Label& item) : inner(item) {}
};
struct Box : public Layer {
    using Layer::Layer;
    string text() const override {
        return "[" + ② + "]";
    }
};
struct Alert : public Layer {
    using Layer::Layer;
    string text() const override {
        return "!" + inner.text();
    }
};
// 宿主方法内依次构造，所有被引用对象仍存活
Note note;
Box box(note);
Alert alert(note);
string first = Alert(box).text();
string second = Box(alert).text();`;

    const PRINT_JAVA = `interface Label {
    String text();
}
class Note implements Label {
    @Override
    public String text() { return "OK"; }
}
abstract class Layer implements ① {
    protected final Label inner;
    Layer(Label item) { inner = item; }
}
class Box extends Layer {
    Box(Label item) { super(item); }
    @Override
    public String text() {
        return "[" + ② + "]";
    }
}
class Alert extends Layer {
    Alert(Label item) { super(item); }
    @Override
    public String text() {
        return "!" + inner.text();
    }
}
// 在调用方的方法中执行
Label note = new Note();
Label box = new Box(note);
Label alert = new Alert(note);
String first = new Alert(box).text();
String second = new Box(alert).text();`;

    function getPrinting(java) {
        const language = java ? 'Java' : 'C++';
        const expression = java ? ['inner.text()', 'this.inner.text()'] : ['inner.text()', 'this->inner.text()'];
        return {
            name: `${language} · 标签排版`, ref: '7.3.3',
            stem: '打印程序保留标签统一接口，允许在运行中任意嵌套方框和提醒效果。每一层先取内部标签的文本，'
                + '只有 Box 在两侧添加方括号，只有 Alert 在最前面添加一个叹号。'
                + '请补全节选代码并计算结果。输出要保留英文大小写和标点，不加引号。',
            material: material(code(`${language} · 标签对象及调用次序`, java ? PRINT_JAVA : PRINT_CPP)),
            fields: [
                field('问题一 · 按层叠加职责的设计模式', THREE_POINTS,
                    ['装饰模式', '装饰器模式', '装饰者模式', '装饰', '装饰器', 'Decorator', 'Decorator Pattern'],
                    '包装对象与被包装对象遵守同一接口，新增效果可以一层层组合，每一层只负责一种变化。'),
                field('问题一 · 统一持有内部标签的抽象包装类名', TWO_POINTS, ['Layer'],
                    'Layer 保存共同的 inner 成员，具体子类在它的基础上附加输出格式。'),
                field('问题二 · ① 使包装类也能作为标签使用的类型名', TWO_POINTS, ['Label'],
                    '只有包装类也实现标签接口，下一个包装对象的构造参数才能继续接收它。'),
                field('问题二 · ② 调用内部标签的完整表达式', THREE_POINTS, expression,
                    '应对 inner 调用 text()。直接调用自己的 text() 会再次进入当前方法，无法到达内部标签。'),
                field('问题三 · first 的字符串内容', TWO_POINTS, ['![OK]', '"![OK]"'],
                    '先由 Box 把 OK 变成 [OK]，再由外层 Alert 在整个方框之前添加叹号。'),
                field('问题三 · second 的字符串内容', THREE_POINTS, ['[!OK]', '"[!OK]"'],
                    '先得到 !OK，再套方框。两层交换顺序会改变叹号相对方括号的位置。')
            ]
        };
    }

    return [
        [REPAIRS, INVENTORY, SHIPPING, KNAPSACK, getPricing(false), getPricing(true)],
        [ATTENDANCE, REVIEWS, BOOKING, INVERSIONS, getPrinting(false), getPrinting(true)]
    ];
})();

/**
 * 每一空独立比较，保留部分得分。仅处理有限长度的字符串，不解释表达式，也不执行考生代码。
 * @param {object} item 当前受信任的题库条目
 * @param {string[]} values 按 fields 顺序传入的答案，缺项或类型不符按未作答处理
 * @returns {boolean[]} 按原顺序返回逐空结果，非法题目返回空数组
 */
function gradeCase(item, values) {
    if (!Array.isArray(item?.fields)) {
        return [];
    }
    const inputs = Array.isArray(values) ? values : [];
    return item.fields.map((field, index) => matchesCaseAnswer(field, inputs[index]));
}

/** 静态规则只初始化一次。限制词法等价变换，避免把本来不同的代码标识符混在一起。 */
const matchesCaseAnswer = (() => {
    const MAX_ANSWER_LENGTH = 160;
    const SPACES = /\s+/gu;
    const KEY_SEPARATOR = /\s*[,、+和与]\s*|\s+/u;
    const KEY_GROUP = /^(?:\(([^()]+)\)|\{([^{}]+)\}|【([^【】]+)】)$/u;
    const TOKEN_BREAK = /[a-zA-Z0-9]\s+[a-zA-Z0-9]/u;
    const MINUS = /−/gu;
    const SOURCE_ANSWERS = new Set([
        'capacity', 'weight[i]', 'j-weight[i]', 'value[i]', 'mid', 'mid-i', '&next', 'next', 'inner.text()'
    ]);
    const EXACT_ANSWERS = new Set(['![OK]', '[!OK]', 'override', 'implements', 'Checkout', 'Layer', 'Label', '<=']);
    const SQL_TOKENS = new Set(['WHERE', 'AVG', 'HAVING', 'DISTINCT']);
    // 限定为 n 乘以对数的两种排列。对数可省略底数或指定至少为 2 的整数底数。
    const LOG_FACTOR = /(?:lg|ln|log(?:_?(?:[2-9]|[1-9]\d+))?)(?:n|\(n\))/u.source;
    const PRODUCT = /[*×·⋅]/u.source;
    const MERGE_TIME = new RegExp(
        `^O\\((?:n${PRODUCT}?${LOG_FACTOR}|${LOG_FACTOR}${PRODUCT}n)\\)$`, 'u');
    const SUPERSCRIPT = /[⁰¹²³⁴⁵⁶⁷⁸⁹]/u;

    /** 联合键允许交换列序；保留重复列和空列，防止先去重后把错误答案判对。 */
    function columnKey(text) {
        const group = text.match(KEY_GROUP);
        const names = group ? group.slice(1).find(Boolean).trim() : text;
        return names.split(KEY_SEPARATOR).sort().join(',');
    }

    /** 代码区分大小写和标识符边界。解答中的普通英文术语与 SQL 关键字允许大小写变化。 */
    return function matches(field, value) {
        if (typeof value !== 'string' || value.length > MAX_ANSWER_LENGTH || !value.trim()) {
            return false;
        }
        const [expected] = field.answers;
        const answer = value.normalize('NFKC').trim().replace(MINUS, '-');
        if (expected.includes(',')) {
            return columnKey(answer) === columnKey(expected);
        }
        if (EXACT_ANSWERS.has(expected)) {
            return field.answers.includes(answer);
        }
        if (SQL_TOKENS.has(expected)) {
            return answer.toUpperCase() === expected;
        }
        if (expected === 'O(n log n)') {
            // NFKC 会把 log² 和 log₂ 都转成 log2。检查原文中的上标并保留大小写，避免小 o 被判对。
            return !SUPERSCRIPT.test(value) && MERGE_TIME.test(answer.replace(SPACES, ''));
        }
        if (SOURCE_ANSWERS.has(expected)) {
            if (TOKEN_BREAK.test(answer)) {
                return false;
            }
            const compact = answer.replace(SPACES, '');
            return field.answers.some(alias => compact === alias || compact === `(${alias})`);
        }
        if (expected === '0<n≤m') {
            return field.answers.includes(answer.replace(SPACES, '').replaceAll('<=', '≤').replaceAll('>=', '≥'));
        }
        const comparison = answer.toLowerCase().replace(SPACES, '');
        return field.answers.some(alias => alias.toLowerCase().replace(SPACES, '') === comparison);
    };
})();

if (typeof module !== 'undefined') {
    module.exports = { CASE_PAPERS, gradeCase };
}
