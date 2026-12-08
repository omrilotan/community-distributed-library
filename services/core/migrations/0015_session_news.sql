-- Where a browser session last read its news (routes-news.ts): an assistant
-- in the page (WebMCP whats_new) reads on from here, as one connected over
-- MCP does from access_tokens.news_seen. Null: from the start of the window.
ALTER TABLE sessions ADD COLUMN news_seen INTEGER;
