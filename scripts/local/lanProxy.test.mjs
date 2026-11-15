import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createLanProxy, lanRequestAllowed } from './lanProxy.mjs';

test('lan proxy allows only listed addresses, status and load', () => {
    const allow = ['192.168.50.130'];
    assert.equal(lanRequestAllowed({ method: 'GET', url: '/status', remoteAddress: '::ffff:192.168.50.130' }, allow), null);
    assert.equal(lanRequestAllowed({ method: 'GET', url: '/status?x=1', remoteAddress: '192.168.50.130' }, allow), null);
    assert.equal(lanRequestAllowed({ method: 'POST', url: '/control/load', remoteAddress: '192.168.50.130' }, allow), null);
    assert.equal(lanRequestAllowed({ method: 'GET', url: '/status', remoteAddress: '192.168.50.20' }, allow), 'address');
    for (const [method, url] of [['POST', '/control/stop'], ['POST', '/control/unload'], ['GET', '/ui'], ['POST', '/ui/api/change'], ['POST', '/v1/chat/completions'], ['POST', '/v1/../control/stop']])
        assert.equal(lanRequestAllowed({ method, url, remoteAddress: '192.168.50.130' }, allow), 'route', `${method} ${url}`);
});

test('lan proxy forwards load and refuses a control route', async () => {
    const seen = [];
    const target = http.createServer((request, response) => { seen.push(`${request.method} ${request.url}`); response.writeHead(200, { 'content-type': 'text/plain' }).end('upstream'); });
    await new Promise((resolve) => target.listen(0, '127.0.0.1', resolve));
    const proxy = createLanProxy({ host: '127.0.0.1', port: 0, allow: ['127.0.0.1'], targetPort: target.address().port });
    await proxy.listen();
    const base = `http://127.0.0.1:${proxy.address().port}`;
    try {
        const ok = await fetch(`${base}/control/load`, { method: 'POST', body: '{}' });
        assert.equal(ok.status, 200);
        assert.equal(await ok.text(), 'upstream');
        const refused = await fetch(`${base}/control/stop`, { method: 'POST' });
        assert.equal(refused.status, 404);
        assert.deepEqual(seen, ['POST /control/load']);
    } finally {
        await proxy.close();
        await new Promise((resolve) => target.close(resolve));
    }
});
