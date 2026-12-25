package com.xiangqi.online;

import com.xiangqi.online.auth.AuthUser;
import com.xiangqi.online.auth.AuthService;
import com.xiangqi.online.auth.PasswordHasher;
import com.xiangqi.online.game.GameType;
import com.xiangqi.online.practice.CreatePracticeGameRequest;
import com.xiangqi.online.practice.PracticeGameHub;
import com.xiangqi.online.room.CreateRoomRequest;
import com.xiangqi.online.server.OnlineRoomHub;
import com.xiangqi.online.server.OnlineStore;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import java.time.Clock;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OnlineStoreTest {

    @Test
    void analysisContainsReplayBoardsAndProfileSummaryIsUserScoped() throws Exception {
        OnlineStore store = newStore();
        OnlineRoomHub hub = new OnlineRoomHub(store);
        AuthUser host = new AuthUser("u-host", "host");
        AuthUser guest = new AuthUser("u-guest", "guest");
        AuthUser otherA = new AuthUser("u-other-a", "other-a");
        AuthUser otherB = new AuthUser("u-other-b", "other-b");

        String firstGameId = startXiangqiGame(hub, host, guest);
        hub.applyMove(firstGameId, host, Map.of("fromRow", 6, "fromCol", 0, "toRow", 5, "toCol", 0));
        hub.offerDraw(firstGameId, host);
        hub.respondDraw(firstGameId, guest, true);

        String secondGameId = startGomokuGame(hub, otherA, otherB);
        hub.resign(secondGameId, otherA);

        Map<String, Object> analysis = store.loadGameAnalysis(firstGameId);
        Map<String, Object> summary = store.profileSummary(host.id());
        List<Map<String, Object>> recent = store.recentGamesForUser(host.id(), 10);

        assertTrue(analysis.containsKey("initialBoard"));
        assertEquals(2, ((List<?>) analysis.get("historyBoards")).size());
        assertEquals(1, summary.get("totalGames"));
        assertEquals(1, summary.get("draws"));
        assertEquals(1, recent.size());
        assertEquals(firstGameId, recent.get(0).get("gameId"));
    }

    @Test
    void profileRecordsFilterAndPageOnlyTheCurrentUsersGames() throws Exception {
        OnlineStore store = newStore();
        OnlineRoomHub hub = new OnlineRoomHub(store);
        AuthUser alice = new AuthUser("records-alice", "records-alice");
        AuthUser bob = new AuthUser("records-bob", "records-bob");
        AuthUser other = new AuthUser("records-other", "records-other");

        String active = startXiangqiGame(hub, alice, bob);
        assertEquals(0, store.profileSummary(alice.id()).get("totalGames"));
        assertEquals(0, store.profileSummary(alice.id()).get("losses"));
        assertTrue(store.gamesForUser(alice.id(), "ALL", "desc", 0, 10).isEmpty());

        String xiangqi = startXiangqiGame(hub, alice, bob);
        hub.resign(xiangqi, bob);
        String gomoku = startGomokuGame(hub, alice, bob);
        hub.resign(gomoku, bob);
        String unrelated = startGomokuGame(hub, bob, other);
        hub.resign(unrelated, other);

        assertEquals(xiangqi, store.gamesForUser(alice.id(), "XIANGQI", "desc", 0, 10).get(0).get("gameId"));
        assertEquals(gomoku, store.gamesForUser(alice.id(), "GOMOKU", "desc", 0, 10).get(0).get("gameId"));
        List<Map<String, Object>> firstPage = store.gamesForUser(alice.id(), "ALL", "asc", 0, 1);
        List<Map<String, Object>> secondPage = store.gamesForUser(alice.id(), "ALL", "asc", 1, 1);
        assertEquals(1, firstPage.size());
        assertEquals(1, secondPage.size());
        assertTrue(!firstPage.get(0).get("gameId").equals(secondPage.get(0).get("gameId")));
        assertTrue(!unrelated.equals(firstPage.get(0).get("gameId")));
        assertTrue(!unrelated.equals(secondPage.get(0).get("gameId")));
        assertTrue(!active.equals(firstPage.get(0).get("gameId")));
    }

    @Test
    void practiceGamesAreTaggedInRecentGamesAndRemainReplayable() throws Exception {
        OnlineStore store = newStore();
        PracticeGameHub hub = new PracticeGameHub(store);
        AuthUser user = new AuthUser("u-practice", "practice-user");

        Map<String, Object> created = hub.createGame(user, new CreatePracticeGameRequest(
            GameType.GOMOKU,
            "MEDIUM",
            false,
            "RAPFI",
            ""
        ));

        String gameId = asString(created.get("gameId"));
        waitUntil(() -> hub.gameSnapshotById(gameId, user), snapshot ->
            Boolean.FALSE.equals(snapshot.get("aiPending")) && ((Number) snapshot.get("moveCount")).intValue() >= 1
        );
        Map<String, Object> resigned = hub.resign(gameId, user);
        List<Map<String, Object>> recent = store.recentGamesForUser(user.id(), 10);
        Map<String, Object> analysis = store.loadGameAnalysis(gameId);

        assertEquals("FINISHED", resigned.get("status"));
        assertEquals(1, recent.size());
        assertEquals(Boolean.TRUE, recent.get(0).get("isTraining"));
        assertEquals("AI", recent.get(0).get("opponentType"));
        assertEquals("builtin", recent.get(0).get("aiEngine"));
        assertEquals("MEDIUM", recent.get(0).get("difficulty"));
        assertEquals(Boolean.TRUE, analysis.get("isTraining"));
        assertEquals("AI", analysis.get("opponentType"));
        assertEquals("builtin", analysis.get("aiEngine"));
        assertTrue(((List<?>) analysis.get("historyBoards")).size() >= 2);
    }

    @Test
    void watchableGamesOnlyReturnsFinishedPublicHumanMatches() throws Exception {
        OnlineStore store = newStore();
        OnlineRoomHub hub = new OnlineRoomHub(store);
        AuthUser host = new AuthUser("watch-host", "watch-host");
        AuthUser guest = new AuthUser("watch-guest", "watch-guest");

        String privateFinished = startXiangqiGame(hub, host, guest, false);
        hub.resign(privateFinished, guest);
        String publicFinished = startXiangqiGame(hub, host, guest, true);
        hub.resign(publicFinished, guest);
        startGomokuGame(hub, host, guest, true);

        List<Map<String, Object>> watchable = store.watchableGames(20);

        assertEquals(1, watchable.size());
        assertEquals(publicFinished, watchable.get(0).get("gameId"));
        assertEquals("FINISHED", watchable.get(0).get("status"));
        assertEquals(Boolean.TRUE, watchable.get(0).get("isPublic"));
        assertEquals(Boolean.FALSE, watchable.get(0).get("isTraining"));
    }

    @Test
    void communityLeaderboardUsesStableSortingForWinAndActivityBoards() throws Exception {
        OnlineStore store = newStore();
        AuthService auth = new AuthService(store.users(), store.sessions(), PasswordHasher.bcrypt(), Clock.systemUTC());
        OnlineRoomHub hub = new OnlineRoomHub(store);
        AuthUser alice = auth.register("alice", "Passw0rd123!").user();
        AuthUser bob = auth.register("bob", "Passw0rd123!").user();
        AuthUser carol = auth.register("carol", "Passw0rd123!").user();

        String g1 = startXiangqiGame(hub, alice, bob);
        hub.resign(g1, bob);
        String g2 = startGomokuGame(hub, alice, carol);
        hub.resign(g2, carol);
        String g3 = startXiangqiGame(hub, bob, carol);
        hub.resign(g3, carol);

        Map<String, Object> leaderboard = store.communityLeaderboard(30, 10);
        List<Map<String, Object>> winBoard = asMapList(leaderboard.get("winBoard"));
        List<Map<String, Object>> activityBoard = asMapList(leaderboard.get("activityBoard"));

        assertEquals(Boolean.FALSE, leaderboard.get("fallbackToAllTime"));
        assertEquals("alice", asString(winBoard.get(0).get("username")));
        assertEquals("bob", asString(winBoard.get(1).get("username")));
        assertEquals(2, ((Number) winBoard.get(0).get("wins")).intValue());
        assertEquals(1, ((Number) winBoard.get(1).get("wins")).intValue());

        assertEquals("alice", asString(activityBoard.get(0).get("username")));
        assertEquals("bob", asString(activityBoard.get(1).get("username")));
        assertEquals("carol", asString(activityBoard.get(2).get("username")));
        assertEquals(2, ((Number) activityBoard.get(0).get("activityGames")).intValue());
    }

    @Test
    void profilePreferencesPersistAndCommunityLeaderboardExposesBucketsByGameType() throws Exception {
        OnlineStore store = newStore();
        AuthService auth = new AuthService(store.users(), store.sessions(), PasswordHasher.bcrypt(), Clock.systemUTC());
        OnlineRoomHub hub = new OnlineRoomHub(store);
        AuthUser alice = auth.register("pref_alice", "Passw0rd123!").user();
        AuthUser bob = auth.register("pref_bob", "Passw0rd123!").user();
        AuthUser carol = auth.register("pref_carol", "Passw0rd123!").user();

        Map<String, Object> defaults = store.profilePreferences(alice.id());
        assertEquals(Boolean.TRUE, defaults.get("soundEnabled"));
        assertEquals("wood", defaults.get("boardTheme"));
        assertEquals(Boolean.FALSE, defaults.get("boardFlipped"));

        Map<String, Object> saved = store.saveProfilePreferences(alice.id(), Map.of(
            "soundEnabled", Boolean.FALSE,
            "boardTheme", "ink",
            "boardFlipped", Boolean.TRUE
        ));
        assertEquals(Boolean.FALSE, saved.get("soundEnabled"));
        assertEquals("ink", saved.get("boardTheme"));
        assertEquals(Boolean.TRUE, saved.get("boardFlipped"));
        assertTrue(asString(saved.get("updatedAt")).length() >= 10);

        String x1 = startXiangqiGame(hub, alice, bob);
        hub.resign(x1, bob);
        String x2 = startXiangqiGame(hub, alice, carol);
        hub.resign(x2, carol);
        String g1 = startGomokuGame(hub, bob, carol);
        hub.resign(g1, carol);

        Map<String, Object> leaderboard = store.communityLeaderboard(30, 10);
        Map<String, Object> byGameType = asMap(leaderboard.get("byGameType"));
        Map<String, Object> xiangqi = asMap(byGameType.get("XIANGQI"));
        Map<String, Object> gomoku = asMap(byGameType.get("GOMOKU"));
        List<Map<String, Object>> xiangqiWins = asMapList(xiangqi.get("winBoard"));
        List<Map<String, Object>> gomokuWins = asMapList(gomoku.get("winBoard"));

        assertEquals("XIANGQI", xiangqi.get("gameType"));
        assertEquals("GOMOKU", gomoku.get("gameType"));
        assertEquals("pref_alice", asString(xiangqiWins.get(0).get("username")));
        assertEquals(2, ((Number) xiangqiWins.get(0).get("wins")).intValue());
        assertEquals("pref_bob", asString(gomokuWins.get(0).get("username")));
        assertEquals(1, ((Number) gomokuWins.get(0).get("wins")).intValue());
    }

    @Test
    void searchUsersMatchesUsernamesCaseInsensitively() throws Exception {
        OnlineStore store = newStore();
        AuthService auth = new AuthService(store.users(), store.sessions(), PasswordHasher.bcrypt(), Clock.systemUTC());
        auth.register("RiverHorse", "Passw0rd123!");
        auth.register("riverStone", "Passw0rd123!");
        auth.register("cloudGo", "Passw0rd123!");

        List<Map<String, Object>> users = store.searchUsers("RIVER", 10);

        assertEquals(2, users.size());
        assertEquals("riverhorse", asString(users.get(0).get("username")));
        assertEquals("riverstone", asString(users.get(1).get("username")));
    }

    @Test
    void profileSummaryAndGameTypeStatsExposeDerivedMetrics() throws Exception {
        OnlineStore store = newStore();
        AuthService auth = new AuthService(store.users(), store.sessions(), PasswordHasher.bcrypt(), Clock.systemUTC());
        OnlineRoomHub hub = new OnlineRoomHub(store);
        AuthUser alice = auth.register("stats_alice", "Passw0rd123!").user();
        AuthUser bob = auth.register("stats_bob", "Passw0rd123!").user();
        AuthUser carol = auth.register("stats_carol", "Passw0rd123!").user();

        String xiangqiGame = startXiangqiGame(hub, alice, bob);
        hub.resign(xiangqiGame, bob);
        String gomokuGame = startGomokuGame(hub, alice, carol);
        hub.resign(gomokuGame, carol);

        Map<String, Object> summary = store.profileSummary(alice.id());
        Map<String, Object> stats = store.gameTypeStats();
        Map<String, Object> xiangqi = asMap(stats.get("XIANGQI"));
        Map<String, Object> gomoku = asMap(stats.get("GOMOKU"));
        List<Map<String, Object>> recent = store.recentGames(5);

        assertEquals(2, summary.get("totalGames"));
        assertEquals(2, summary.get("wins"));
        assertEquals(1020, ((Number) summary.get("ratingScore")).intValue());
        assertTrue(asString(summary.get("lastGameAt")).length() >= 10);

        assertEquals(1, ((Number) xiangqi.get("totalGames")).intValue());
        assertEquals(1, ((Number) xiangqi.get("completedGames")).intValue());
        assertEquals(2, ((Number) xiangqi.get("distinctPlayers")).intValue());

        assertEquals(1, ((Number) gomoku.get("totalGames")).intValue());
        assertEquals(1, ((Number) gomoku.get("completedGames")).intValue());
        assertEquals(2, ((Number) gomoku.get("distinctPlayers")).intValue());

        assertTrue(asString(recent.get(0).get("startedAt")).length() >= 10);
        assertTrue(asString(recent.get(0).get("finishedAt")).length() >= 10);
        assertTrue(asString(recent.get(0).get("updatedAt")).length() >= 10);
    }

    @Test
    void learnContentLoadsSeedAndReturnsSafeListDefaults() throws Exception {
        OnlineStore store = newStore();

        Map<String, Object> content = store.learnContent();

        assertNotNull(content);
        assertTrue(content.containsKey("tutorials"));
        assertTrue(content.containsKey("puzzles"));
        assertTrue(content.containsKey("recommendedPractice"));
        assertTrue(content.get("tutorials") instanceof List);
        assertTrue(content.get("puzzles") instanceof List);
        assertTrue(content.get("recommendedPractice") instanceof List);
        assertTrue(((List<?>) content.get("tutorials")).size() >= 1);
        assertTrue(((List<?>) content.get("puzzles")).size() >= 1);
        assertTrue(((List<?>) content.get("recommendedPractice")).size() >= 1);
    }

    @Test
    void xiangqiEndgamePracticeReplayStartsFromInitialFenAfterFinish() throws Exception {
        OnlineStore store = newStore();
        PracticeGameHub hub = new PracticeGameHub(store);
        AuthUser user = new AuthUser("u-endgame-red", "endgame-red");
        String endgameFen = "3ak4/4a4/9/9/9/9/9/9/3R5/4K4 w - - 0 1";

        Map<String, Object> created = hub.createGame(user, new CreatePracticeGameRequest(
            GameType.XIANGQI,
            "EASY",
            true,
            "BUILTIN",
            endgameFen
        ));
        String gameId = asString(created.get("gameId"));

        // Move Red Rook from (8,3) to (0,3) capturing Black Advisor and giving check / finishing or resigning.
        hub.applyMove(gameId, user, Map.of("fromRow", 8, "fromCol", 3, "toRow", 1, "toCol", 3));
        Map<String, Object> after = waitUntil(() -> hub.gameSnapshotById(gameId, user), snapshot ->
            "FINISHED".equals(snapshot.get("status")) || Boolean.FALSE.equals(snapshot.get("aiPending"))
        );
        if ("PLAYING".equals(after.get("status"))) {
            hub.resign(gameId, user);
        }
        assertTrue(!hub.hasActiveGame(gameId));

        Map<String, Object> analysis = store.loadGameAnalysis(gameId);
        assertEquals(endgameFen, analysis.get("initialFen"));
        @SuppressWarnings("unchecked")
        List<List<List<String>>> historyBoards = (List<List<List<String>>>) analysis.get("historyBoards");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> moves = (List<Map<String, Object>>) analysis.get("moves");
        assertEquals(moves.size() + 1, historyBoards.size());
        assertEquals(5, countNonEmptyCells(historyBoards.get(0)));
        assertEquals(analysis.get("initialBoard"), historyBoards.get(0));
        assertEquals(analysis.get("board"), historyBoards.get(historyBoards.size() - 1));
    }

    @Test
    void xiangqiBlackFirstEndgameReplayPreservesInitialFenAndMoves() throws Exception {
        OnlineStore store = newStore();
        PracticeGameHub hub = new PracticeGameHub(store);
        AuthUser user = new AuthUser("u-endgame-black", "endgame-black");
        String endgameFen = "3k5/9/9/9/9/9/9/9/3r5/4K4 b - - 0 1";

        Map<String, Object> created = hub.createGame(user, new CreatePracticeGameRequest(
            GameType.XIANGQI,
            "EASY",
            false,
            "BUILTIN",
            endgameFen
        ));
        String gameId = asString(created.get("gameId"));
        hub.applyMove(gameId, user, Map.of("fromRow", 8, "fromCol", 3, "toRow", 7, "toCol", 3));
        Map<String, Object> after = waitUntil(() -> hub.gameSnapshotById(gameId, user), snapshot ->
            "FINISHED".equals(snapshot.get("status")) || Boolean.FALSE.equals(snapshot.get("aiPending"))
        );
        if ("PLAYING".equals(after.get("status"))) {
            hub.resign(gameId, user);
        }

        Map<String, Object> analysis = store.loadGameAnalysis(gameId);
        assertEquals(endgameFen, analysis.get("initialFen"));
        @SuppressWarnings("unchecked")
        List<List<List<String>>> historyBoards = (List<List<List<String>>>) analysis.get("historyBoards");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> moves = (List<Map<String, Object>>) analysis.get("moves");
        assertEquals(moves.size() + 1, historyBoards.size());
        assertEquals(3, countNonEmptyCells(historyBoards.get(0)));
        assertEquals(analysis.get("board"), historyBoards.get(historyBoards.size() - 1));
    }

    @Test
    void legacyEndgameRecordWithoutInitialFenDoesNotShow32PieceOpeningBoard() throws Exception {
        OnlineStore store = newStore();
        String gameId = "legacy-endgame-1";
        List<List<String>> fourPieceBoard = new java.util.ArrayList<List<String>>();
        for (int r = 0; r < 10; r++) {
            List<String> row = new java.util.ArrayList<String>();
            for (int c = 0; c < 9; c++) {
                row.add("");
            }
            fourPieceBoard.add(row);
        }
        fourPieceBoard.get(0).set(4, "将");
        fourPieceBoard.get(8).set(3, "車");
        fourPieceBoard.get(9).set(1, "馬");
        fourPieceBoard.get(9).set(4, "帥");

        Map<String, Object> snapshot = new java.util.LinkedHashMap<String, Object>();
        snapshot.put("gameType", "XIANGQI");
        snapshot.put("isTraining", true);
        snapshot.put("opponentType", "AI");
        snapshot.put("aiEngine", "builtin");
        snapshot.put("difficulty", "EASY");
        snapshot.put("status", "FINISHED");
        snapshot.put("currentTurn", "");
        snapshot.put("winnerSide", "RED");
        snapshot.put("resultText", "绝杀");
        snapshot.put("board", fourPieceBoard);
        snapshot.put("initialFen", "");
        snapshot.put("moveCount", 1);
        snapshot.put("terminationReason", "CHECKMATE");
        snapshot.put("players", Map.of(
            "first", Map.of("id", "u1", "username", "u1", "side", "RED"),
            "second", Map.of("id", "ai-xiangqi", "username", "AI", "side", "BLACK")
        ));
        store.createGameRecord(gameId, "", false, snapshot);

        Map<String, Object> analysis = store.loadGameAnalysis(gameId);
        @SuppressWarnings("unchecked")
        List<List<List<String>>> historyBoards = (List<List<List<String>>>) analysis.get("historyBoards");
        assertEquals(1, historyBoards.size());
        assertEquals(4, countNonEmptyCells(historyBoards.get(0)));
        assertEquals(fourPieceBoard, historyBoards.get(0));
    }

    private int countNonEmptyCells(List<List<String>> board) {
        int count = 0;
        for (List<String> row : board) {
            for (String cell : row) {
                if (cell != null && !cell.isEmpty()) {
                    count++;
                }
            }
        }
        return count;
    }

    private String startXiangqiGame(OnlineRoomHub hub, AuthUser host, AuthUser guest) {
        return startXiangqiGame(hub, host, guest, false);
    }

    private String startXiangqiGame(OnlineRoomHub hub, AuthUser host, AuthUser guest, boolean publicRoom) {
        Map<String, Object> room = hub.createRoom(host, new CreateRoomRequest(GameType.XIANGQI, 600, publicRoom));
        hub.joinRoom(asString(room.get("roomId")), guest);
        hub.setReady(asString(room.get("roomId")), host.id(), true);
        room = hub.setReady(asString(room.get("roomId")), guest.id(), true);
        return asString(room.get("gameId"));
    }

    private String startGomokuGame(OnlineRoomHub hub, AuthUser host, AuthUser guest) {
        return startGomokuGame(hub, host, guest, false);
    }

    private String startGomokuGame(OnlineRoomHub hub, AuthUser host, AuthUser guest, boolean publicRoom) {
        Map<String, Object> room = hub.createRoom(host, new CreateRoomRequest(GameType.GOMOKU, 600, publicRoom));
        hub.joinRoom(asString(room.get("roomId")), guest);
        hub.setReady(asString(room.get("roomId")), host.id(), true);
        room = hub.setReady(asString(room.get("roomId")), guest.id(), true);
        return asString(room.get("gameId"));
    }

    private OnlineStore newStore() throws Exception {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        dataSource.setUser("sa");
        OnlineStore store = new OnlineStore(dataSource);
        store.initSchema();
        return store;
    }

    private String asString(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> asMap(Object value) {
        return value instanceof Map ? (Map<String, Object>) value : Map.of();
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> asMapList(Object value) {
        return value instanceof List ? (List<Map<String, Object>>) value : List.of();
    }

    private Map<String, Object> waitUntil(Supplier<Map<String, Object>> supplier, java.util.function.Predicate<Map<String, Object>> predicate) throws Exception {
        long deadline = System.currentTimeMillis() + 5000L;
        Map<String, Object> latest = supplier.get();
        while (System.currentTimeMillis() < deadline) {
            if (predicate.test(latest)) {
                return latest;
            }
            Thread.sleep(50L);
            latest = supplier.get();
        }
        return latest;
    }
}
