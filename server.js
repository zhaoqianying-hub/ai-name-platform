/**
 * 本地开发服务器（不用 vercel dev 也能跑）
 * 只做两件事：把 /api/* 交给 api 目录里的处理函数，其余走静态文件
 * 用法：npm run dev  ->  http://localhost:3000
 */
require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;

const routes = {
  '/api/name': require('./api/name.js'),
  '/api/models': require('./api/models.js'),
  '/api/history': require('./api/history.js'),
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://${req.headers.host}`);
  const pathname = parsed.pathname;

  const handler = routes[pathname];
  if (handler) {
    req.query = Object.fromEntries(parsed.searchParams.entries());
    try {
      await handler(req, res);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // 静态文件
  let filePath = pathname === '/' ? '/index.html' : pathname;
  filePath = path.join(__dirname, decodeURIComponent(filePath));
  if (!filePath.startsWith(__dirname)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.statusCode = 404;
      return res.end('Not Found');
    }
    res.setHeader('Content-Type', MIME[path.extname(filePath)] || 'application/octet-stream');
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`AI 起名平台本地预览： http://localhost:${PORT}`);
  const keys = ['DOUBAO_API_KEY', 'DEEPSEEK_API_KEY', 'QWEN_API_KEY', 'KIMI_API_KEY'];
  console.log('已配置的模型密钥：', keys.filter((k) => process.env[k]).join(', ') || '（无）');
  console.log('Supabase：', process.env.SUPABASE_URL || '（未配置）');
});
