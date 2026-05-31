/**
 * ECER - Binance Futures API Proxy
 * Railway.app üzerinde çalışır, sabit IP sağlar.
 * Telefon IP'si değişse bile bu proxy üzerinden Binance'e erişilir.
 */

const http  = require('http');
const https = require('https');
const url   = require('url');

const PORT         = process.env.PORT || 3000;
const BINANCE_BASE = 'https://fapi.binance.com';

// Güvenlik: İzin verilen origin'ler (isteğe bağlı, boş bırakırsan herkese açık)
// Örnek: ['https://senin-netlify-adresin.netlify.app']
const ALLOWED_ORIGINS = [];

// ── CORS Headers ──
function setCORS(res, origin) {
  const allow = ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(origin)
    ? (origin || '*')
    : 'null';
  res.setHeader('Access-Control-Allow-Origin',  allow);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-MBX-APIKEY');
  res.setHeader('Access-Control-Max-Age',       '86400');
}

// ── Binance'e istek ilet ──
function forwardRequest(req, res, body) {
  const parsed  = url.parse(req.url);
  const target  = `${BINANCE_BASE}${parsed.path}`;
  const tParsed = url.parse(target);

  const options = {
    hostname: tParsed.hostname,
    path:     tParsed.path,
    method:   req.method,
    headers:  {
      'Content-Type': req.headers['content-type'] || 'application/x-www-form-urlencoded',
    }
  };

  // X-MBX-APIKEY header'ını ilet
  if (req.headers['x-mbx-apikey']) {
    options.headers['X-MBX-APIKEY'] = req.headers['x-mbx-apikey'];
  }

  if (body) {
    options.headers['Content-Length'] = Buffer.byteLength(body);
  }

  const proxyReq = https.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, {
      'Content-Type': 'application/json',
    });
    proxyRes.pipe(res);
  });

  proxyReq.on('error', (e) => {
    console.error('Proxy hata:', e.message);
    res.writeHead(502);
    res.end(JSON.stringify({ code: -1, msg: 'Proxy hatası: ' + e.message }));
  });

  if (body) proxyReq.write(body);
  proxyReq.end();
}

// ── Ana Sunucu ──
const server = http.createServer((req, res) => {
  const origin = req.headers.origin || '';
  setCORS(res, origin);

  // OPTIONS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Sağlık kontrolü
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'Ecer Proxy', time: Date.now() }));
    return;
  }

  // Sadece /fapi/ ile başlayan istekleri ilet
  if (!req.url.startsWith('/fapi/')) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: -1, msg: 'Geçersiz endpoint' }));
    return;
  }

  // Body topla (POST için)
  let body = '';
  req.on('data', chunk => { body += chunk.toString(); });
  req.on('end',  ()    => { forwardRequest(req, res, body || null); });
});

server.listen(PORT, () => {
  console.log(`Ecer Proxy çalışıyor: http://localhost:${PORT}`);
  console.log(`Binance hedef: ${BINANCE_BASE}`);
});
