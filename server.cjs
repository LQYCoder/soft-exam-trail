'use strict';

/**
 * 个人学习站的可选本机入口。只提供公开课件及单轮提示，不记录问题和回答。
 * @author Codex
 * @since 2026/12/23
 */
const http = require('node:http');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');

const HOST = '127.0.0.1';
const PORT = 4173;
const AUTHORITY = `${HOST}:${PORT}`;
const ORIGIN = `http://${AUTHORITY}`;
const MODEL_URL = 'http://127.0.0.1:11434/api/chat';
const MODEL_NAME = 'qwen3:4b';
const MODEL_TIMEOUT_MS = 60_000;
const MAX_PROMPT_LENGTH = 2_000;
const MAX_REQUEST_BYTES = 32 * 1024;
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_REPLY_TOKENS = 384;
const JSON_TYPE = /^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?$/i;
const INSTRUCTION = '你是软件设计师软考入门助教。用中文小例子分步引导，先提示下一步，再问一个自检问题。'
    + '不代做、不判分，不确定的地方请明说。限 200 字，纯文本。';
const FILE_TYPES = new Map([
    ['/index.html', 'text/html; charset=utf-8'],
    ...['styles', 'cases', 'study', 'labs'].map(name => ['/' + name + '.css', 'text/css; charset=utf-8']),
    ...['app', 'course', 'engine', 'icons', 'archive', 'questions', 'cases', 'exam', 'labs', 'study']
        .map(name => ['/' + name + '.js', 'text/javascript; charset=utf-8']),
    ['/assets/trail.png', 'image/png'],
    ['/assets/mark.svg', 'image/svg+xml']
]);

/** 划分输入、站点和本地模型错误，既不回显提问，也不转发底层异常。 */
const ERRORS = {
    denied: [403, 'A0001', 'Origin rejected', '请从本机学习站打开页面后重试。'],
    missing: [404, 'A0001', 'Resource not found', '没有找到这个资源。'],
    format: [415, 'A0001', 'Expected JSON', '请使用 JSON 格式提交问题。'],
    large: [413, 'A0001', 'Body too large', '提交内容过大，请缩短问题。'],
    prompt: [400, 'A0001', 'Invalid prompt', '请提交 1 到 2000 个字的问题。'],
    busy: [429, 'A0001', 'Model busy', '上一个问题仍在处理，请稍后再试。'],
    site: [500, 'B0001', 'Site unavailable', '暂时无法读取课件，请检查站点文件。'],
    model: [503, 'C0001', 'Model unavailable', '请确认本机已启动 Ollama 并安装 qwen3:4b，也可以先看课程解析。'],
    timeout: [504, 'C0001', 'Model timeout', '本机模型响应超时，请稍后重试或先看课程解析。']
};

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

/** URL、模型和生成上限只由服务端指定，拒绝重定向，避免把学习内容发到别处。 */
async function getHint(fetchModel, prompt, signal) {
    const result = await fetchModel(MODEL_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal,
        body: JSON.stringify({
            model: MODEL_NAME,
            stream: false,
            think: false,
            options: { num_predict: MAX_REPLY_TOKENS },
            messages: [{ role: 'system', content: INSTRUCTION }, { role: 'user', content: prompt }]
        })
    });

    if (!result.ok) {
        await result.body?.cancel();
        return undefined;
    }
    const payload = await getJson(result.body, MAX_RESPONSE_BYTES);
    const content = payload?.message?.content;
    return typeof content === 'string' ? content.trim() : undefined;
}

/** 本机模型通常独占较多内存，单实例只允许一次推理。页面中止请求时同步取消推理。 */
function createHintHandler(fetchModel, timeoutMs) {
    let busy = false;
    return async function sendHint(request, response) {
        if (request.headers.origin !== ORIGIN) {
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
        if (!valid || Object.keys(data).length !== 1) {
            return fail(response, ERRORS.prompt);
        }
        if (busy) {
            return fail(response, ERRORS.busy);
        }

        const controller = new AbortController();
        const cancel = () => controller.abort();
        const timer = setTimeout(cancel, timeoutMs);
        response.once('close', cancel);
        busy = true;
        try {
            const answer = await getHint(fetchModel, input.trim(), controller.signal);
            if (!answer) {
                return fail(response, ERRORS.model);
            }
            response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            response.end(JSON.stringify({ answer }));
        } catch {
            // 连接失败、模型返回非法数据、超时均可退回预置解析，禁止自动改用云服务。
            if (!response.destroyed) {
                fail(response, controller.signal.aborted ? ERRORS.timeout : ERRORS.model);
            }
        } finally {
            busy = false;
            clearTimeout(timer);
            response.off('close', cancel);
        }
    };
}

/** 将网络调用注入处理函数，单元测试直接使用内存流，无需端口、外网或模型。 */
function createHandler(fetchModel = fetch, timeoutMs = MODEL_TIMEOUT_MS) {
    const sendHint = createHintHandler(fetchModel, timeoutMs);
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
            if (request.method === 'POST' && request.url === '/api/hints') {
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
    http.createServer(createHandler()).listen(PORT, HOST);
}

module.exports = { createHandler };
