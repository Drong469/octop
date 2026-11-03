-- 主动关心的界面入口已隐藏，存量开启状态统一关闭：
-- 否则后台仍会定时推送，而用户没有地方可以关掉它。
-- 恢复入口时由用户在界面上重新开启即可。
UPDATE proactive_care_config SET enabled = 0;
