# 象棋残局复盘显示全量 32 子修复设计规范

- 日期：2026-12-25
- 仓库：`C:\Users\Lenovo\Chinese-chess`

## 1. 问题与根因

1. `src/main/resources/online/schema.sql` 中 `games` 表缺少 `initial_fen` 字段，`OnlineStore.createGameRecord()` 未持久化对局的 `initialFen`。
2. 象棋残局练习局结束后，`PracticeGameHub.finalizeGame()` 会将对局从内存 `gamesById` 移除。
3. 用户进入 `#/analysis/{gameId}` 复盘时，`PublicSiteServer.practiceOrRoomAnalysis()` 回落到 `OnlineStore.loadGameAnalysis()`；其中的 `buildXiangqiHistory(moves)` 无条件使用 `new XiangqiMatch(red, black)`（标准 32 子开局棋盘），导致残局初始局面丢失并显示全部 32 颗棋子。

## 2. 设计方案

1. **数据库持久化**：在 `schema.sql` 为 `games` 表新增 `initial_fen varchar(255) not null default ''` 及幂等 `alter table games add column if not exists initial_fen ...` 迁移（兼容 PostgreSQL 与 H2 PostgreSQL 模式）。
2. **保存与回放重建**：
   - `OnlineStore.createGameRecord()` 写入 `initial_fen`。
   - `OnlineStore.loadGameAnalysis()` 查询并返回 `initialFen`。
   - `buildXiangqiHistory(moves, initialFen, storedBoard)` 在 `initialFen` 非空时通过 `XiangqiFenParser.parse(initialFen)` 构建初始残局棋盘再逐步回放走法。
   - **历史存量兜底**：若旧记录 `initial_fen` 为空且按标准 32 子开局回放存在非法步或终局盘面与 `board_json` 不一致，则回退返回 `storedBoard`，避免将历史残局错误渲染为 32 子开局。
3. **前端文案与缓存令牌**：
   - `app.js` 的 `renderAnalysis()` 在 `step === 0` 且存在 `analysis.initialFen` 时显示「残局初始局面」。
   - `index.html` 统一更新 4 个静态资源版本令牌为 `?v=20261225r1`。

## 3. 验证标准

- `OnlineStoreTest` 覆盖：红先残局结束后复盘、黑先残局结束后复盘、无 `initial_fen` 的历史残局兜底。
- `PublicSiteServerTest` 覆盖 HTTP 端到端创建残局 → 终局 → `/online/api/games/{gameId}/analysis`。
- `node --check` 与全量 `mvn test` 通过。
- 隔离本地服务 Playwright 实测 `#/analysis/{gameId}` 第 0 步及终步棋子数与残局一致。
