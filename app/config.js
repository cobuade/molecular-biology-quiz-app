/*
 * 可选配置：Supabase 云端题库
 * 留空时使用站点内置题库（app/data/bank.js），完全离线可用。
 * 如果之后在 Supabase 建好表并灌入数据，把下面两项填上：
 *   SUPABASE_URL     形如 https://<project-ref>.supabase.co（火山引擎版以控制台「Data API」给的 URL 为准）
 *   SUPABASE_ANON_KEY  Data API 的 anon key（只读公开 key，切勿填 service_role key）
 * 前端会优先从 REST 接口拉取 chapters / choice_questions / subjective_questions，失败则自动回退内置题库。
 */
window.QUIZ_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: ''
};