/**
 * POST /api/name
 * 多模型 AI 起名接口：SSE 流式输出 + Supabase 落库
 *
 * 设计要点：
 * 1. 所有模型都走 OpenAI 兼容的 /chat/completions 协议，所以只需要一段 fetch
 * 2. 模型差异全部收敛到 modelConfigMap（baseURL / 密钥环境变量 / model 名）
 * 3. 密钥只从环境变量读取，代码里不出现任何明文密钥
 */
const { createClient } = require('@supabase/supabase-js');

/* ----------------------------- 模型配置表 ----------------------------- */
const modelConfigMap = {
  doubao: {
    label: '豆包（火山方舟）',
    // 方舟现在统一走 v3；文档里的 /api/v1 已不可用于 chat/completions
    baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
    apiKeyEnv: 'DOUBAO_API_KEY',
    model: process.env.DOUBAO_MODEL || 'doubao-seed-2-2-turbo-261215',
    // Seed 2.x 是思考模型，起名场景关掉深度思考，只保留正文，响应更快更省额度
    extraBody: { thinking: { type: 'disabled' } },
  },
  deepseek: {
    label: 'DeepSeek',
    baseURL: 'https://api.deepseek.com/v1',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
  },
  qwen: {
    label: '通义千问（DashScope）',
    // 注意：必须用 compatible-mode 地址，普通 dashscope 地址协议不兼容
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKeyEnv: 'QWEN_API_KEY',
    model: process.env.QWEN_MODEL || 'qwen-plus',
  },
  kimi: {
    label: 'Kimi（月之暗面）',
    baseURL: 'https://api.moonshot.cn/v1',
    apiKeyEnv: 'KIMI_API_KEY',
    model: process.env.KIMI_MODEL || 'moonshot-v1-8k',
  },
};

/* ----------------------------- 提示词 ----------------------------- */
function buildMessages(requirement, style) {
  const styleLine = style && style !== 'auto' ? `起名风格：${style}` : '起名风格：由你根据需求判断';
  return [
    {
      role: 'system',
      content:
        '你是一位精通汉语言文学、音韵学与传统命名文化的起名专家。你给出的名字要好听、好写、寓意正向，避免生僻字与谐音歧义。',
    },
    {
      role: 'user',
      content: `用户起名需求：${requirement}
${styleLine}

请严格按下面结构输出 3 个起名方案（Markdown 格式，中文，不要任何开场白和总结语）：

### 方案一 · 名字
- **读音**：
- **字义拆解**：
- **寓意**：（60 字以内）
- **适配场景**：

### 方案二 · 名字
（同上结构）

### 方案三 · 名字
（同上结构）`,
    },
  ];
}

/* ----------------------------- Supabase ----------------------------- */
function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

/* ----------------------------- 工具函数 ----------------------------- */
function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string') return Promise.resolve(JSON.parse(req.body || '{}'));
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sse(res, obj) {
  res.write(`data: ${JSON.stringify(obj)}\n\n`);
}

/* ----------------------------- 主处理函数 ----------------------------- */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: '只支持 POST 请求' }));
  }

  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: '请求体不是合法 JSON' }));
  }

  const requirement = String(body.requirement || '').trim();
  const modelKey = String(body.model || 'doubao').trim();
  const style = String(body.style || 'auto').trim();

  if (!requirement) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: '请先填写起名需求' }));
  }

  const config = modelConfigMap[modelKey];
  if (!config) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: `不支持的模型：${modelKey}` }));
  }

  const apiKey = process.env[config.apiKeyEnv];
  if (!apiKey) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(
      JSON.stringify({ error: `环境变量 ${config.apiKeyEnv} 未配置，无法调用 ${config.label}` })
    );
  }

  // 开始 SSE 流
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  sse(res, { type: 'start', model: modelKey, modelLabel: config.label, modelName: config.model });

  let fullText = '';
  const startedAt = Date.now();

  try {
    const upstream = await fetch(`${config.baseURL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: buildMessages(requirement, style),
        stream: true,
        temperature: 1.0,
        ...(config.extraBody || {}),
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text().catch(() => '');
      sse(res, {
        type: 'error',
        message: `上游返回 ${upstream.status}：${errText.slice(0, 500) || '无响应内容'}`,
      });
      return res.end();
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;

        let json;
        try {
          json = JSON.parse(payload);
        } catch {
          continue;
        }

        const delta = json.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          sse(res, { type: 'delta', content: delta });
        }
        const finish = json.choices?.[0]?.finish_reason;
        if (finish) {
          sse(res, { type: 'finish', reason: finish });
        }
      }
    }

    // 落库：需求 + 结果 + 模型
    let saved = false;
    let saveError = null;
    const supabase = getSupabase();
    if (supabase && fullText.trim()) {
      // 长连接流式请求结束后偶发连接被回收，写入失败重试三次
      let lastErr = null;
      for (let attempt = 1; attempt <= 3 && !saved; attempt++) {
        try {
          const { error } = await supabase.from('name_history').insert({
            user_requirement: requirement,
            name_result: fullText,
            model_name: `${config.label} / ${config.model}`,
          });
          if (error) lastErr = error;
          else {
            saved = true;
            lastErr = null;
          }
        } catch (e) {
          lastErr = e;
          console.error('[supabase insert]', e && e.stack ? e.stack : e);
        }
        if (!saved) await new Promise((r) => setTimeout(r, 400 * attempt));
      }
      if (!saved && lastErr) {
        const cause = lastErr.cause ? lastErr.cause.code || lastErr.cause.message : '';
        saveError = `${lastErr.message || lastErr}${cause ? ` / ${cause}` : ''}`;
      }
    } else if (!supabase) {
      saveError = 'Supabase 环境变量未配置，本次结果未入库';
    }

    sse(res, {
      type: 'done',
      saved,
      saveError,
      elapsed: Date.now() - startedAt,
      length: fullText.length,
    });
    res.end();
  } catch (err) {
    sse(res, { type: 'error', message: `调用失败：${err.message}` });
    res.end();
  }
};

module.exports.modelConfigMap = modelConfigMap;
