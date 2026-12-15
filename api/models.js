/**
 * GET /api/models
 * 返回 modelConfigMap 中的所有模型，并标记密钥是否已配置
 * 前端下拉框直接消费这个接口，新增模型只需改 api/name.js 里的配置表
 */
const { modelConfigMap } = require('./name.js');

module.exports = function handler(req, res) {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: '只支持 GET 请求' }));
  }
  const list = Object.entries(modelConfigMap).map(([key, cfg]) => ({
    key,
    label: cfg.label,
    model: cfg.model,
    ready: Boolean(process.env[cfg.apiKeyEnv]),
  }));
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ models: list }));
};
