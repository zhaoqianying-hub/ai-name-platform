# AI 起名平台（多模型 · 流式输出 · Supabase 历史记录）

一个跑在 Vercel 上的 Node 小站：输入起名需求，选择模型，AI 边生成边输出 3 组名字方案，结果自动存进 Supabase。

## 功能

- 4 个模型可切换：豆包（火山方舟）、DeepSeek、通义千问 DashScope、Kimi，全部走 OpenAI 兼容接口
- SSE 流式输出，字一个个出来，不用等整段生成完
- 起名历史存 Supabase `name_history` 表，右侧列表可点开回看
- 密钥全部走环境变量，`.env` 已在 `.gitignore` 里

## 目录

```
├─ api/
│  ├─ name.js       # 核心：modelConfigMap + 统一 fetch + SSE 转发 + 落库
│  ├─ models.js     # 模型列表接口（前端下拉框数据源）
│  └─ history.js    # 历史记录查询
├─ index.html       # 单页前端
├─ server.js        # 本地开发服务器（npm run dev，不依赖 vercel dev）
├─ supabase/
│  └─ schema.sql    # 建表 SQL + RLS 方案
├─ .env.example     # 环境变量模板
└─ package.json
```

## 本地运行

```bash
npm install
cp .env.example .env   # 填入真实密钥
npm run dev            # http://localhost:3000
```

或者用 Vercel 官方 CLI：

```bash
npm i -g vercel
vercel dev
```

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `SUPABASE_URL` | Supabase 项目地址，形如 `https://xxxx.supabase.co` |
| `SUPABASE_ANON_KEY` | 项目 API Keys → Legacy → anon public |
| `DOUBAO_API_KEY` | 火山方舟密钥 |
| `DEEPSEEK_API_KEY` | DeepSeek 密钥 |
| `QWEN_API_KEY` | 阿里云百炼（DashScope）密钥，必须用 compatible-mode 地址 |
| `KIMI_API_KEY` | 月之暗面密钥 |

## 加一个新模型（只改配置，不动主逻辑）

在 `api/name.js` 的 `modelConfigMap` 里加一项：

```js
grok: {
  label: 'Grok',
  baseURL: 'https://api.x.ai/v1',
  apiKeyEnv: 'GROK_API_KEY',
  model: 'grok-2-latest',
}
```

再在环境变量里加 `GROK_API_KEY`，前端下拉框会自动出现，不用改任何调用代码。

## 部署

1. 推到 GitHub（`.env` 不上传）
2. Vercel → Add New Project → 导入仓库
3. Settings → Environment Variables 里把 `.env` 的键值全填一遍
4. Redeploy，拿到公网域名

## 权限说明

调试期表上关掉了 RLS（`alter table name_history disable row level security;`），anon key 能读写，方便本地测试。
正式上线应打开 RLS，并建 `insert`/`select` 策略（见 `supabase/schema.sql` 方案 B），必要时把 `select` 限制为登录用户。
