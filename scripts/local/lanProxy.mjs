import http from 'node:http';

const ALLOWED = [
    { method: 'GET', path: /^\/status$/ },
    { method: 'POST', path: /^\/control\/load$/ },
];

const normalAddress = (address) => String(address ?? '').replace(/^::ffff:/, '');

export function lanRequestAllowed({ method, url, remoteAddress }, allow) {
    if (!allow.includes(normalAddress(remoteAddress))) return 'address';
    const pathname = new URL(url ?? '/', 'http://lan').pathname;
    return ALLOWED.some((rule) => rule.method === method && rule.path.test(pathname)) ? null : 'route';
}

export function createLanProxy({ host, port, allow, targetPort }) {
    if (!host || !Number.isInteger(port) || !Array.isArray(allow) || !allow.length) throw new Error('lanProxy needs host, port and a non-empty allow list');
    const server = http.createServer((request, response) => {
        const refused = lanRequestAllowed({ method: request.method, url: request.url, remoteAddress: request.socket.remoteAddress }, allow);
        if (refused) { response.writeHead(refused === 'address' ? 403 : 404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: `lan proxy refused (${refused})` })); return; }
        const target = new URL(request.url ?? '/', 'http://lan');
        const headers = { ...request.headers, host: `127.0.0.1:${targetPort}` };
        delete headers.origin;
        const upstream = http.request({ host: '127.0.0.1', port: targetPort, method: request.method, path: `${target.pathname}${target.search}`, headers }, (reply) => {
            response.writeHead(reply.statusCode ?? 502, reply.headers);
            reply.pipe(response);
        });
        upstream.on('error', (error) => { if (!response.headersSent) response.writeHead(502, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: error.message })); });
        response.on('close', () => { if (!response.writableFinished) upstream.destroy(); });
        request.pipe(upstream);
    });
    return { listen: () => new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); }), close: () => new Promise((resolve) => server.close(() => resolve())), address: () => server.address() };
}
