'use strict';

/**
 * 个人学习站的可选本机入口。按请求路径区分离线和在线提示，不记录密钥、问题或回答。
 * @author Codex
 * @since 2026/12/23
 */
const http = require('node:http');
const { constants } = require('node:fs');
const { open, readFile } = require('node:fs/promises');
const { homedir } = require('node:os');
const { join } = require('node:path');

const HOST = '127.0.0.1';
const PORT = 4173;
const AUTHORITY = `${HOST}:${PORT}`;
const ORIGIN = `http://${AUTHORITY}`;
const MODEL_URL = 'http://127.0.0.1:11434/api/chat';
const MODEL_NAME = 'qwen3:4b';
const LOCAL_ROUTE = '/api/hints';
const GLM_ROUTE = '/api/glm';
const GLM_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
const GLM_NAME = 'glm-4.7-flash';
const GLM_REPLY_TOKENS = 768;
const GLM_WINDOW_MS = 60_000;
const GLM_WINDOW_LIMIT = 10;
const PROVIDER_BUSY = '1305';
const MAX_KEY_BYTES = 1024;
const PRIVATE_MODES = new Set([0o400, 0o600]);
const PERMISSION_MASK = 0o777;
const VISIBLE_ASCII = /^[!-~]+$/;
const MODEL_TIMEOUT_MS = 60_000;
const MAX_PROMPT_LENGTH = 2_000;
const MAX_REQUEST_BYTES = 32 * 1024;
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_REPLY_TOKENS = 384;
const JSON_TYPE = /^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?$/i;
const INSTRUCTION = '你是软件设计师软考助教，面向有开发基础的考生。用中文小例子分步引导，先提示下一步，再问一个自检问题。'
    + '不代做、不判分，不确定的地方请明说。限 200 字，纯文本。';
const FILE_TYPES = new Map([
    ['/index.html', 'text/html; charset=utf-8'],
    ...['styles', 'cases', 'study', 'labs', 'teaching', 'map']
        .map(name => ['/' + name + '.css', 'text/css; charset=utf-8']),
    ...['app', 'course', 'engine', 'icons', 'archive', 'questions', 'cases', 'exam', 'labs', 'study',
        'teaching', 'tutor', 'lessons-applied', 'lessons-system', 'lessons-design', 'lessons-data',
        'lessons-chapters', 'assistant']
        .map(name => ['/' + name + '.js', 'text/javascript; charset=utf-8']),
    ['/assets/trail.png', 'image/png'],
    ['/assets/mark.svg', 'image/svg+xml']
]);

/** 分离站点限频和上游限流。固定错误信息不携带请求头、配置路径或供应商返回的原始文本。 */
const ERRORS = {
    denied: [403, 'A0001', 'Origin rejected', '请从本机学习站打开页面后重试。'],
    missing: [404, 'A0001', 'Resource not found', '没有找到这个资源。'],
    format: [415, 'A0001', 'Expected JSON', '请使用 JSON 格式提交问题。'],
    large: [413, 'A0001', 'Body too large', '提交内容过大，请缩短问题。'],
    prompt: [400, 'A0001', 'Invalid prompt', '请提交 1 到 2000 个字的问题。'],
    busy: [429, 'A0001', 'Model busy', '上一个问题仍在处理，请稍后再试。'],
    site: [500, 'B0001', 'Site unavailable', '暂时无法读取课件，请检查站点文件。'],
    key: [503, 'B0001', 'GLM not configured', '未配置可用的智谱密钥，请检查本机密钥和文件权限后重启服务。'],
    limit: [429, 'A0001', 'Local rate limit', `本站每分钟最多向智谱提问 ${GLM_WINDOW_LIMIT} 次，请稍后再试。`],
    auth: [503, 'C0001', 'GLM access denied', '智谱未授权本次请求，请核对本机密钥和模型访问权限。'],
    crowded: [429, 'C0001', 'GLM overloaded', '智谱 GLM-4.7-Flash 当前访问量过大，请稍后再试。'],
    quota: [429, 'C0001', 'GLM rate limit', '智谱当前请求受限，请稍后再试或先看预置解析。'],
    cloud: [503, 'C0001', 'GLM unavailable', '暂时无法获取智谱回复，请稍后再试或先看预置解析。'],
    cloudTimeout: [504, 'C0001', 'GLM timeout', '智谱响应超时，请稍后再试或先看预置解析。'],
    model: [503, 'C0001', 'Model unavailable', '请确认本机已启动 Ollama 并安装 qwen3:4b，也可以先看课程解析。'],
    timeout: [504, 'C0001', 'Model timeout', '本机模型响应超时，请稍后重试或先看课程解析。']
};

/** 仅允许单行可打印凭证，避免换行混入 HTTP 头。无配置或格式异常时仅停用智谱。 */
function normalizeKey(value) {
    const token = typeof value === 'string' ? value.trim() : '';
    return token.length <= MAX_KEY_BYTES && VISIBLE_ASCII.test(token) ? token : '';
}

/**
 * 只在启动时读取配置。文件和元数据都使用同一描述符，防止检查后文件被替换。
 * 无法校验 POSIX 所有者及权限的平台可以使用环境变量。测试只传入模拟文件句柄。
 */
async function loadKey(environmentValue, filePath, openFile = open, userId = process.getuid?.()) {
    if (environmentValue?.trim()) {
        return normalizeKey(environmentValue);
    }
    if (userId === undefined || !constants.O_NOFOLLOW) {
        return '';
    }
    let file;
    try {
        file = await openFile(filePath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        const info = await file.stat();
        if (!info.isFile() || info.uid !== userId || !PRIVATE_MODES.has(info.mode & PERMISSION_MASK)
            || info.size < 1 || info.size > MAX_KEY_BYTES) {
            return '';
        }
        // 即便检查后文件继续增长，也不会无界读入内容或把被截断的密钥用于鉴权。
        const buffer = Buffer.alloc(MAX_KEY_BYTES + 1);
        const { bytesRead } = await file.read(buffer);
        return bytesRead === info.size ? normalizeKey(buffer.toString('utf8', 0, bytesRead)) : '';
    } catch {
        // 缺失、不安全或不可读均不泄漏错误详情，用户仍可打开全部课件和本机助教。
        return '';
    } finally {
        await file?.close();
    }
}

/** 失败时关闭连接，防止未读完的请求体影响下一次访问。 */
function fail(response, [status, errorCode, errorMessage, userMessage]) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', Connection: 'close' });
    response.end(JSON.stringify({ status, errorCode, errorMessage, userMessage }));
}

/** 只从固定清单取路径，禁止直接把任意请求路径拼进磁盘地址。 */
async function serveFile(path, response) {
    const resource = path === '/' ? '/index.html' : path;
    const type = FILE_TYPES.get(resource);
    if (!type) {
        return fail(response, ERRORS.missing);
    }

    const content = await readFile(join(__dirname, resource));
    response.writeHead(200, { 'Content-Type': type });
    response.end(content);
}

/** 对分块传输也逐块计数，超出上限返回 undefined。输入和模型输出分别设置预算。 */
async function getJson(stream, limit) {
    let length = 0;
    const chunks = [];
    for await (const chunk of stream) {
        length += chunk.byteLength;
        if (length > limit) {
            return undefined;
        }
        chunks.push(chunk);
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
}

/** 云端协议与本机协议分离。只有智谱请求头包含凭证，密钥不会出现在提示词、响应或 URL 中。 */
async function getHint(fetchModel, prompt, signal, cloud, apiKey) {
    const headers = { 'Content-Type': 'application/json' };
    const messages = [{ role: 'system', content: INSTRUCTION }, { role: 'user', content: prompt }];
    let body;
    if (cloud) {
        // https://docs.bigmodel.cn/cn/guide/models/free/glm-4.7-flash
        // https://docs.bigmodel.cn/cn/guide/capabilities/thinking-mode
        headers.Authorization = 'Bearer ' + apiKey;
        body = {
            model: GLM_NAME, stream: false, thinking: { type: 'disabled' }, max_tokens: GLM_REPLY_TOKENS, messages
        };
    } else {
        body = { model: MODEL_NAME, stream: false, think: false, options: { num_predict: MAX_REPLY_TOKENS }, messages };
    }

    const result = await fetchModel(cloud ? GLM_URL : MODEL_URL, {
        method: 'POST',
        headers,
        redirect: 'error',
        signal,
        body: JSON.stringify(body)
    });

    const unavailable = cloud ? ERRORS.cloud : ERRORS.model;
    if (!result.ok) {
        if (cloud && result.status === 429) {
            // 上游可能只返回 HTML 或空响应。只读取已知状态码，不展示服务商原文。
            const errorBody = await getJson(result.body, MAX_RESPONSE_BYTES).catch(() => null);
            return { error: String(errorBody?.error?.code) === PROVIDER_BUSY ? ERRORS.crowded : ERRORS.quota };
        }
        await result.body?.cancel();
        if (cloud && [401, 403].includes(result.status)) {
            return { error: ERRORS.auth };
        }
        return { error: unavailable };
    }
    const payload = await getJson(result.body, MAX_RESPONSE_BYTES);
    const choice = payload?.choices?.[0];
    const content = cloud ? choice?.message?.content : payload?.message?.content;
    // 不把截断、策略拦截或包含凭证的响应当作完整答案展示，也不透传模型的思考字段。
    const incomplete = cloud && choice?.finish_reason && choice.finish_reason !== 'stop';
    if (payload?.error || incomplete || typeof content !== 'string' || !content.trim()
        || (cloud && content.includes(apiKey))) {
        return { error: unavailable };
    }
    return { answer: content.trim() };
}

/** 每个服务实例共用一个滑动时间窗，限制向智谱发出的请求。窗口上限与供应商动态额度无关。 */
function createCloudBudget() {
    const recent = [];
    return function reserve() {
        const now = performance.now();
        while (recent.length && now - recent[0] >= GLM_WINDOW_MS) {
            recent.shift();
        }
        if (recent.length >= GLM_WINDOW_LIMIT) {
            return false;
        }
        recent.push(now);
        return true;
    };
}

/** 两条路径合计只允许一次推理。页面中止时立即取消，不自动重试或切换供应商。 */
function createHintHandler(fetchModel, timeoutMs, apiKey) {
    let busy = false;
    const reserve = createCloudBudget();
    return async function sendHint(request, response) {
        const site = request.headers['sec-fetch-site'];
        if (request.headers.origin !== ORIGIN || (site && site !== 'same-origin')) {
            return fail(response, ERRORS.denied);
        }
        if (!JSON_TYPE.test(request.headers['content-type'])) {
            return fail(response, ERRORS.format);
        }

        let data;
        try {
            // 提前返回时保留连接，确保 413 响应能发回浏览器。
            data = await getJson(request.iterator({ destroyOnReturn: false }), MAX_REQUEST_BYTES);
        } catch (error) {
            if (error instanceof SyntaxError || error instanceof TypeError) {
                return fail(response, ERRORS.prompt);
            }
            throw error;
        }
        if (data === undefined) {
            return fail(response, ERRORS.large);
        }
        const input = data?.prompt;
        const valid = typeof input === 'string' && input.isWellFormed()
            && input.trim().length > 0 && [...input].length <= MAX_PROMPT_LENGTH;
        if (!valid || !Object.hasOwn(data, 'prompt') || Object.keys(data).length !== 1) {
            return fail(response, ERRORS.prompt);
        }
        const cloud = request.url === GLM_ROUTE;
        if (cloud && !apiKey) {
            return fail(response, ERRORS.key);
        }
        if (busy) {
            return fail(response, ERRORS.busy);
        }
        if (cloud && !reserve()) {
            return fail(response, ERRORS.limit);
        }

        const controller = new AbortController();
        const cancel = () => controller.abort();
        const timer = setTimeout(cancel, timeoutMs);
        response.once('close', cancel);
        busy = true;
        try {
            const { answer, error } = await getHint(fetchModel, input.trim(), controller.signal, cloud, apiKey);
            if (error) {
                return fail(response, error);
            }
            response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            response.end(JSON.stringify({ answer }));
        } catch {
            if (!response.destroyed) {
                const timeout = cloud ? ERRORS.cloudTimeout : ERRORS.timeout;
                const unavailable = cloud ? ERRORS.cloud : ERRORS.model;
                fail(response, controller.signal.aborted ? timeout : unavailable);
            }
        } finally {
            busy = false;
            clearTimeout(timer);
            response.off('close', cancel);
        }
    };
}

/** 密钥必须由入口显式注入。被测试或被其他脚本导入时不会读取环境变量和个人配置。 */
function createHandler(fetchModel = fetch, timeoutMs = MODEL_TIMEOUT_MS, apiKey = '') {
    const sendHint = createHintHandler(fetchModel, timeoutMs, normalizeKey(apiKey));
    return async function handle(request, response) {
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");

        // 即使恶意域名被解析到环回地址，也不能用该域名读取本站或请求模型。
        if (request.headers.host !== AUTHORITY) {
            return fail(response, ERRORS.denied);
        }
        try {
            if (request.method === 'GET') {
                return await serveFile(request.url, response);
            }
            if (request.method === 'POST' && [LOCAL_ROUTE, GLM_ROUTE].includes(request.url)) {
                return await sendHint(request, response);
            }
            fail(response, ERRORS.missing);
        } catch {
            if (!response.destroyed && !response.headersSent) {
                fail(response, ERRORS.site);
            }
        }
    };
}

if (require.main === module) {
    const filePath = join(homedir(), '.config', 'soft-exam-trail', 'zhipu.key');
    loadKey(process.env.ZHIPU_API_KEY, filePath).catch(() => '').then(apiKey => {
        http.createServer(createHandler(fetch, MODEL_TIMEOUT_MS, apiKey)).listen(PORT, HOST);
    });
}

module.exports = { createHandler, loadKey };
