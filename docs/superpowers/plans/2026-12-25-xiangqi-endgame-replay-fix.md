# 象棋残局复盘修复实现计划

1. 更新 `src/main/resources/online/schema.sql`，为 `games` 表增加 `initial_fen` 列与幂等迁移语句。
2. 更新 `src/main/java/com/xiangqi/online/server/OnlineStore.java`：
   - `createGameRecord` 持久化 `initial_fen`；
   - `loadGameAnalysis` 查询并输出 `initialFen`；
   - `attachReplayData` / `buildXiangqiHistory` 按 `initialFen` 重建残局回放，并为无 `initial_fen` 的历史残局增加 `storedBoard` 不一致兜底。
3. 更新 `src/main/resources/online/app.js`（残局第 0 步文案）与 `src/main/resources/online/index.html`（统一 `?v=20261225r1`）。
4. 在 `OnlineStoreTest.java` 与 `PublicSiteServerTest.java` 补充回归测试。
5. 运行 `node --check`、`mvn test` 与隔离环境 Playwright 浏览器复盘验证。
