-- 定时任务的知识库选择：NULL = 未配置，'[]' = 关闭，JSON 数组 = 仅所选。
ALTER TABLE cron_jobs ADD COLUMN IF NOT EXISTS knowledge_base_ids TEXT;
