-- 练习模块多媒体支持：消息附件元数据（文件实体存于 Host 托管的 read-write 资源目录）。

ALTER TABLE practice_message ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]';
