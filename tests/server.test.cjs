'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const { createHandler } = require('../server.cjs');

const VALID_BODY = JSON.stringify({ prompt: '如何理解二进制？' });
const HEADERS = {
    host: '127.0.0.1:4173',
    origin: 'http://127.0.0.1:4173',
    'content-type': 'application/json; charset=UTF-8'
};

/** 用本地内存流模拟 HTTP 收发。允许传入分块请求以覆盖不携带 Content-Length 的场景。 */
async function send(handler, options = {}) {
    const { method = 'POST', url = '/api/hints', headers, body = VALID_BODY, chunks, response } = options;
    const request = Readable.from(chunks || [Buffer.from(body)]);
    const output = response || new EventEmitter();
    Object.assign(request, { method, url, headers: { ...HEADERS, ...headers } });
    output.headers = {};
    output.setHeader = (name, value) => {
        output.headers[name] = value;
    };
    output.writeHead = (status, fields) => {
        output.status = status;
        Object.assign(output.headers, fields);
    };
    output.end = content => {
        output.body = content;
    };
    await handler(request, output);
    return output;
}

/** 禁止测试开启网络连接，检查进程不会把用户输入作为上游配置。 */
test('模型仅收到固定本机请求，汉字与非 BMP 字符均按码点计数', async () => {
    const prompt = '树🌲'.repeat(1000);
    const handler = createHandler(async (url, options) => {
        assert.equal(url, 'http://127.0.0.1:11434/api/chat');
        assert.equal(options.redirect, 'error');
        const payload = JSON.parse(options.body);
        assert.equal(payload.model, 'qwen3:4b');
        assert.equal(payload.stream, false);
        assert.equal(payload.think, false);
        assert.deepEqual(payload.messages[1], { role: 'user', content: prompt });
        return Response.json({ message: { content: ' 先看最右边一位。 ', thinking: '内部字段' } });
    });

    const output = await send(handler, { body: JSON.stringify({ prompt }) });
    assert.equal(output.status, 200);
    assert.deepEqual(JSON.parse(output.body), { answer: '先看最右边一位。' });
});

test('来源、格式、大小和路径校验均在推理前完成', async () => {
    let calls = 0;
    const handler = createHandler(async () => {
        calls += 1;
    });
    const invalidRequests = [
        [403, { headers: { origin: undefined } }],
        [403, { headers: { origin: 'http://evil.invalid' } }],
        [403, { method: 'GET', url: '/', headers: { host: 'evil.invalid:4173' } }],
        [415, { headers: { 'content-type': 'text/plain' } }],
        [413, { chunks: [Buffer.alloc(32 * 1024), Buffer.alloc(1)] }],
        [404, { method: 'GET', url: '/server.cjs' }],
        [404, { method: 'GET', url: '/assets/../server.cjs' }],
        [404, { method: 'GET', url: '/api/hints' }],
        [404, { method: 'POST', url: '/api/hints?prompt=question' }]
    ];
    for (const [status, options] of invalidRequests) {
        const output = await send(handler, options);
        assert.equal(output.status, status);
        assert.equal(JSON.parse(output.body).status, status);
        assert.ok(JSON.parse(output.body).userMessage);
    }
    for (const body of ['{', 'null', '{}', '{"prompt":1}', '{"prompt":" "}', '{"prompt":"a","url":"b"}',
        JSON.stringify({ prompt: '树'.repeat(2001) })]) {
        assert.equal((await send(handler, { body })).status, 400);
    }
    assert.equal(calls, 0);
});

test('静态图片只从公开资源目录读取，禁止跨站嵌入', async () => {
    const output = await send(createHandler(), { method: 'GET', url: '/assets/trail.png' });
    assert.equal(output.status, 200);
    assert.equal(output.headers['Content-Type'], 'image/png');
    assert.equal(output.headers['Cross-Origin-Resource-Policy'], 'same-origin');
    assert.ok(Buffer.isBuffer(output.body));
});

test('不转发模型报错，模型异常后仍能请求', async () => {
    const results = [
        () => Promise.reject(new Error('private')),
        () => new Response('private', { status: 404 }),
        () => new Response('private'),
        () => Response.json({ message: { content: 42 } }),
        () => Response.json({ message: { content: 'x'.repeat(70_000) } }),
        () => Response.json({ message: { content: '恢复' } })
    ];
    const handler = createHandler(async () => results.shift()());
    while (results.length > 1) {
        const output = await send(handler);
        assert.equal(output.status, 503);
        assert.equal(JSON.parse(output.body).errorCode, 'C0001');
        assert.doesNotMatch(output.body, /private/);
    }
    assert.equal((await send(handler)).status, 200);
});

test('并发请求立刻收到忙碌提示，页面关闭后释放推理名额', async () => {
    const response = new EventEmitter();
    let started;
    const running = new Promise(resolve => {
        started = resolve;
    });
    let calls = 0;
    const handler = createHandler(async (url, { signal }) => {
        calls += 1;
        if (calls === 1) {
            started();
            return new Promise((resolve, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            });
        }
        return Response.json({ message: { content: '已恢复' } });
    });

    const firstRequest = send(handler, { response });
    await running;
    assert.equal((await send(handler)).status, 429);
    response.destroyed = true;
    response.emit('close');
    await firstRequest;
    assert.equal((await send(handler)).status, 200);
    assert.equal(calls, 2);
});

test('等待超过预算时中断生成，返回可读提示', async () => {
    const handler = createHandler(async (url, { signal }) => {
        return new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
    }, 5);
    const output = await send(handler);
    assert.equal(output.status, 504);
    assert.match(JSON.parse(output.body).userMessage, /超时/);
});
