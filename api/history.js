/**
 * GET /api/history          -> 最新 20 条起名记录
 * GET /api/history?id=123   -> 单条记录详情
 */
const { createClient } = require('@supabase/supabase-js');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    res.statusCode = 500;
    return res.end(JSON.stringify({ error: 'Supabase 环境变量未配置' }));
  }

  const supabase = createClient(url, key);
  const id = req.query?.id;

  if (id) {
    const { data, error } = await supabase
      .from('name_history')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) {
      res.statusCode = 500;
      return res.end(JSON.stringify({ error: error.message }));
    }
    return res.end(JSON.stringify({ record: data }));
  }

  const { data, error } = await supabase
    .from('name_history')
    .select('id, user_requirement, model_name, created_at, name_result')
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    res.statusCode = 500;
    return res.end(JSON.stringify({ error: error.message }));
  }
  res.end(JSON.stringify({ records: data }));
};
