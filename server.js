/**
 * ECER - Binance Futures API Proxy
 * Railway.app — sabit IP ile Binance erişimi
 */

const http  = require('http');
const https = require('https');
const url   = require('url');

const PORT         = process.env.PORT || 8080;
const BINANCE_BASE = 'https://fapi.binance.com';

function setCORS(res) {
  res.setHeader('Access-Control-Allow-Origin',  '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-MBX-APIKEY');
}

function forwardToBinance(method, path, headers, body, res) {
  const target  = url.parse(BINANCE_BASE + path);
  const options = {
    hostname: target.hostname,
    path:     target.path,
    method:   method,
    headers:  {}
  };

  if (headers['x-mbx-apikey']) {
    options.headers['X-MBX-APIKEY'] = headers['x-mbx-apikey'];
  }
  if (method === 'POST' && body) {
    options.headers['Content-Type']   = 'application/x-www-form-urlencoded';
    options.headers['Content-Length'] = Buffer.byteLength(body);
  }

  const req = https.request(options, (proxyRes) => {
    setCORS(res);
    res.writeHead(proxyRes.statusCode, { 'Content-Type': 'application/json' });
    proxyRes.pipe(res, { end: true });
  });

  req.on('error', (e) => {
    setCORS(res);
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: -1, msg: 'Proxy hata: ' + e.message }));
  });

  req.setTimeout(10000, () => {
    req.destroy();
    setCORS(res);
    res.writeHead(504, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: -1, msg: 'Proxy timeout' }));
  });

  if (body) req.write(body);
  req.end();
}

const server = http.createServer((req, res) => {
  // OPTIONS preflight
  if (req.method === 'OPTIONS') {
    setCORS(res);
    res.writeHead(204);
    res.end();
    return;
  }

  // Health check
  if (req.url === '/' || req.url === '/health') {
    setCORS(res);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'Ecer Proxy', time: Date.now() }));
    return;
  }

  // Proxy IP
  if (req.url === '/myip') {
    https.get('https://api.ipify.org?format=json', (r) => {
      let d = '';
      r.on('data', c => d += c);
      r.on('end', () => {
        setCORS(res);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(d);
      });
    }).on('error', () => {
      setCORS(res);
      res.end(JSON.stringify({ ip: 'unknown' }));
    });
    return;
  }

  // Sadece /fapi/ ile başlayan istekler
  if (!req.url.startsWith('/fapi/')) {
    setCORS(res);
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: -1, msg: 'Geçersiz endpoint' }));
    return;
  }

  // Body topla
  let body = '';
  req.on('data', chunk => { body += chunk.toString(); });
  req.on('end',  ()    => {
    forwardToBinance(req.method, req.url, req.headers, body || null, res);
  });
  req.on('error', (e) => {
    res.writeHead(400);
    res.end(JSON.stringify({ code: -1, msg: e.message }));
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('Ecer Proxy çalışıyor: http://0.0.0.0:' + PORT);
  console.log('Binance hedef: ' + BINANCE_BASE);
});
