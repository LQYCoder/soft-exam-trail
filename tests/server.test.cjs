'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const { constants } = require('node:fs');
const { createHandler, loadKey } = require('../server.cjs');

const VALID_BODY = JSON.stringify({ prompt: '如何理解二进制？' });
const GLM_REQUEST = { url: '/api/glm' };
const TEST_TOKEN = 'offline-placeholder';
const MOCK_USER = 123;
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

/** 只在内存中构造配置描述符，避免触碰个人目录、实际凭据、环境变量或网络。 */
test('优先使用环境值，密钥只允许单行可打印字符，配置缺失时保持本机可用', async () => {
    let opens = 0;
    const unavailable = async () => {
        opens += 1;
        throw new Error('模拟文件不存在');
    };
    assert.equal(await loadKey(TEST_TOKEN, 'mock', unavailable, MOCK_USER), TEST_TOKEN);
    assert.equal(await loadKey('bad\nvalue', 'mock', unavailable, MOCK_USER), '');
    assert.equal(opens, 0);
    assert.equal(await loadKey(undefined, 'mock', unavailable, MOCK_USER), '');
    let calls = 0;
    const handler = createHandler(async () => {
        calls += 1;
        return Response.json({ message: { content: '本机仍可用' } });
    });
    const output = await send(handler, GLM_REQUEST);
    assert.equal(output.status, 503);
    assert.match(JSON.parse(output.body).userMessage, /智谱密钥/);
    assert.equal(calls, 0);
    assert.equal((await send(handler)).status, 200);
    assert.equal(calls, 1);
});

test('拒绝过宽权限、其他用户文件及异常大小，检查后始终释放描述符',
    { skip: !constants.O_NOFOLLOW }, async () => {
        const data = Buffer.from(TEST_TOKEN + '\n');
        const metadata = { uid: MOCK_USER, size: data.length, mode: 0o600, isFile: () => true };
        const cases = [
            [{}, true], [{ mode: 0o400 }, true], [{ mode: 0o640 }, false], [{ mode: 0o604 }, false],
            [{ uid: MOCK_USER + 1 }, false], [{ size: 2048 }, false], [{ isFile: () => false }, false]
        ];
        for (const [overrides, valid] of cases) {
            let reads = 0;
            let closed = false;
            let flags;
            const openMock = async (path, mode) => {
                flags = mode;
                return {
                    stat: async () => ({ ...metadata, ...overrides }),
                    read: async buffer => {
                        reads += 1;
                        return { bytesRead: data.copy(buffer) };
                    },
                    close: async () => {
                        closed = true;
                    }
                };
            };
            const token = await loadKey('', 'mock', openMock, MOCK_USER);
            assert.equal(token, valid ? TEST_TOKEN : '');
            assert.ok(flags & constants.O_NOFOLLOW);
            assert.equal(reads, valid ? 1 : 0);
            assert.ok(closed);
        }
    });

test('智谱端点、关闭思考和输出上限由服务端指定，密钥绝不进入本机请求', async () => {
    const calls = [];
    const handler = createHandler(async (url, options) => {
        calls.push({ url, options });
        return Response.json({
            message: { content: '本机回复' },
            choices: [{ finish_reason: 'stop', message: { content: ' 云端回复 ', reasoning_content: '内部字段' } }]
        });
    }, undefined, TEST_TOKEN);

    const cloud = await send(handler, GLM_REQUEST);
    const local = await send(handler);
    assert.deepEqual(JSON.parse(cloud.body), { answer: '云端回复' });
    assert.deepEqual(JSON.parse(local.body), { answer: '本机回复' });
    assert.equal(calls.length, 2);
    const [{ url, options }, localCall] = calls;
    assert.equal(url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer ' + TEST_TOKEN);
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.ok(!options.body.includes(TEST_TOKEN));
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'glm-4.7-flash');
    assert.deepEqual(body.thinking, { type: 'disabled' });
    assert.equal(body.stream, false);
    assert.equal(body.max_tokens, 768);
    assert.deepEqual(body.messages[1], { role: 'user', content: JSON.parse(VALID_BODY).prompt });
    assert.equal(localCall.url, 'http://127.0.0.1:11434/api/chat');
    assert.ok(!JSON.stringify(localCall).includes(TEST_TOKEN));
});

test('云端只允许同源精确路径和 prompt 字段，外部无法要求更换模型或传入密钥', async () => {
    let calls = 0;
    const handler = createHandler(async () => {
        calls += 1;
    }, undefined, TEST_TOKEN);
    const invalid = [
        [403, { headers: { host: 'localhost:4173' } }],
        [403, { headers: { origin: 'null' } }],
        [403, { headers: { 'sec-fetch-site': 'cross-site' } }],
        [415, { headers: { 'content-type': 'text/plain' } }],
        [404, { method: 'GET' }],
        [404, { url: '/api/glm?x=1' }],
        [404, { method: 'GET', url: '/zhipu.key' }],
        [400, { body: JSON.stringify({ prompt: '讲解', apiKey: TEST_TOKEN }) }],
        [400, { body: JSON.stringify({ prompt: '讲解', model: 'other' }) }],
        [400, { body: JSON.stringify({ prompt: '树'.repeat(2001) }) }]
    ];
    for (const [code, options] of invalid) {
        const output = await send(handler, { ...GLM_REQUEST, ...options });
        assert.equal(output.status, code);
        assert.ok(!output.body.includes(TEST_TOKEN));
    }
    assert.equal(calls, 0);
});

test('智谱鉴权、限流、截断和异常回复均转换为脱敏错误，禁止静默重试', async () => {
    const failures = [
        [503, () => new Response(TEST_TOKEN, { status: 401 })],
        [503, () => new Response(TEST_TOKEN, { status: 403 })],
        [429, () => new Response(TEST_TOKEN, { status: 429 })],
        [503, () => new Response(TEST_TOKEN, { status: 502 })],
        [503, () => Promise.reject(new Error(TEST_TOKEN))],
        [503, () => Response.json({ choices: [{ message: { content: TEST_TOKEN } }] })],
        [503, () => Response.json({ choices: [{ finish_reason: 'length', message: { content: '未完成' } }] })],
        [503, () => Response.json({ choices: [{ message: { reasoning_content: TEST_TOKEN } }] })]
    ];
    for (const [status, produce] of failures) {
        let calls = 0;
        const handler = createHandler(async () => {
            calls += 1;
            return produce();
        }, undefined, TEST_TOKEN);
        const result = await send(handler, GLM_REQUEST);
        assert.equal(calls, 1);
        assert.equal(result.status, status);
        assert.match(JSON.parse(result.body).userMessage, /智谱/);
        assert.ok(!result.body.includes(TEST_TOKEN));
    }
});

test('每分钟最多十次智谱请求，超限时本机推理不受影响', async () => {
    const limit = 10;
    let calls = 0;
    const handler = createHandler(async () => {
        calls += 1;
        return Response.json({ choices: [{ message: { content: '云端' } }], message: { content: '本机' } });
    }, undefined, TEST_TOKEN);
    for (let index = 0; index < limit; index += 1) {
        assert.equal((await send(handler, GLM_REQUEST)).status, 200);
    }
    assert.equal((await send(handler, GLM_REQUEST)).status, 429);
    assert.equal(calls, limit);
    assert.equal((await send(handler)).status, 200);
});

test('智谱请求超时主动取消，计时期间禁止并发占用本机推理名额', async () => {
    let begin;
    const started = new Promise(resolve => {
        begin = resolve;
    });
    const handler = createHandler(async (url, { signal }) => {
        begin();
        return new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
    }, 20, TEST_TOKEN);

    const pending = send(handler, GLM_REQUEST);
    await started;
    assert.equal((await send(handler)).status, 429);
    const result = await pending;
    assert.equal(result.status, 504);
    assert.match(JSON.parse(result.body).userMessage, /智谱响应超时/);
});

test('首页引用的站内样式和脚本均在静态路由清单内', async () => {
    const handler = createHandler(async () => assert.fail('静态请求不应触发模型'));
    const page = await send(handler, { method: 'GET', url: '/' });
    const resources = [...page.body.toString().matchAll(/(?:src|href)="([a-z-]+\.(?:css|js))"/gu)];
    assert.ok(resources.length > 0);
    for (const [, path] of resources) {
        const result = await send(handler, { method: 'GET', url: '/' + path });
        assert.equal(result.status, 200, path);
    }
});

test('区分智谱访问量过大与本机限频，忽略上游错误原文', async () => {
    const upstream = () => Response.json({ error: { code: '1305', message: TEST_TOKEN } }, { status: 429 });
    const result = await send(createHandler(upstream, undefined, TEST_TOKEN), GLM_REQUEST);
    assert.equal(result.status, 429);
    assert.match(JSON.parse(result.body).userMessage, /访问量过大/);
    assert.ok(!result.body.includes(TEST_TOKEN));
});
