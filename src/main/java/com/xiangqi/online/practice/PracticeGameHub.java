package com.xiangqi.online.practice;

import com.xiangqi.ai.BuiltinXiangqiEngine;
import com.xiangqi.ai.ConfigurableXiangqiEngine;
import com.xiangqi.ai.MinimaxAI;
import com.xiangqi.model.Board;
import com.xiangqi.model.Move;
import com.xiangqi.model.PieceColor;
import com.xiangqi.model.gomoku.ConfigurableGomokuEngine;
import com.xiangqi.model.gomoku.GomokuBoard;
import com.xiangqi.model.gomoku.GomokuDifficultyProfile;
import com.xiangqi.model.gomoku.GomokuStone;
import com.xiangqi.online.auth.AuthUser;
import com.xiangqi.online.game.GameType;
import com.xiangqi.online.game.GomokuMatch;
import com.xiangqi.online.game.MatchEvent;
import com.xiangqi.online.game.MatchPlayer;
import com.xiangqi.online.game.OnlineMatchEngine;
import com.xiangqi.online.game.PlayerSide;
import com.xiangqi.online.game.XiangqiMatch;
import com.xiangqi.online.server.OnlineStore;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.logging.Logger;

public final class PracticeGameHub implements AutoCloseable {
    private static final Logger LOG = Logger.getLogger(PracticeGameHub.class.getName());
    private static final Duration DEFAULT_IDLE_TIMEOUT = Duration.ofMinutes(15);
    private final ConcurrentHashMap<String, ActivePracticeGame> gamesById = new ConcurrentHashMap<String, ActivePracticeGame>();
    private final OnlineStore store;
    private final Clock clock;
    private final Duration idleTimeout;
    private final ExecutorService aiExecutor;
    private final ScheduledExecutorService sweeper;

    public PracticeGameHub(OnlineStore store) {
        this(store, Clock.systemUTC(), DEFAULT_IDLE_TIMEOUT, true);
    }

    public PracticeGameHub(OnlineStore store, Clock clock, Duration idleTimeout, boolean startSweeper) {
        this.store = store;
        this.clock = clock == null ? Clock.systemUTC() : clock;
        this.idleTimeout = idleTimeout == null ? DEFAULT_IDLE_TIMEOUT : idleTimeout;
        this.aiExecutor = Executors.newFixedThreadPool(
            Math.max(2, Runtime.getRuntime().availableProcessors() - 1),
            new ThreadFactory() {
                private int index = 0;

                @Override
                public synchronized Thread newThread(Runnable runnable) {
                    Thread thread = new Thread(runnable, "practice-ai-" + (++index));
                    thread.setDaemon(true);
                    return thread;
                }
            }
        );
        if (startSweeper) {
            this.sweeper = Executors.newSingleThreadScheduledExecutor(runnable -> {
                Thread thread = new Thread(runnable, "practice-idle-sweeper");
                thread.setDaemon(true);
                return thread;
            });
            this.sweeper.scheduleAtFixedRate(this::expireIdleGamesSafely, 1L, 1L, TimeUnit.MINUTES);
        } else {
            this.sweeper = null;
        }
    }

    public Map<String, Object> createGame(AuthUser user, CreatePracticeGameRequest request) {
        if (request == null || request.gameType() == null) {
            throw new IllegalArgumentException("game type is required");
        }
        if (request.gameType() == GameType.GO) {
            throw new IllegalArgumentException("GO practice is not yet available");
        }
        String initialFen = request.initialFen() == null ? "" : request.initialFen().trim();
        if (request.gameType() == GameType.GOMOKU && !initialFen.isEmpty()) {
            throw new IllegalArgumentException("initial FEN is only supported for XIANGQI");
        }

        ActivePracticeGame game = new ActivePracticeGame();
        game.gameId = UUID.randomUUID().toString();
        game.gameType = request.gameType();
        game.human = user;
        game.aiUser = new AuthUser(aiUserId(request.gameType()), "AI");
        if (request.gameType() == GameType.GOMOKU) {
            game.gomokuDifficulty = GomokuDifficultyProfile.from(request.difficulty());
            game.difficulty = game.gomokuDifficulty.builtinDifficulty();
            game.difficultyKey = game.gomokuDifficulty.name();
        } else {
            game.difficulty = difficultyOf(request.difficulty());
            game.difficultyKey = game.difficulty.name();
        }
        game.enginePreference = request.preferredEngine() == null ? "" : request.preferredEngine().trim();
        game.updatedAt = now();
        game.lastActivityAt = game.updatedAt;
        game.status = "PLAYING";
        game.opponentType = "AI";
        game.initialFen = initialFen;

        if (request.gameType() == GameType.GOMOKU) {
            if (request.humanFirst()) {
                game.humanSide = "BLACK";
                game.aiSide = "WHITE";
                game.match = new GomokuMatch(
                    new MatchPlayer(user.id(), user.username(), PlayerSide.BLACK),
                    new MatchPlayer(game.aiUser.id(), game.aiUser.username(), PlayerSide.WHITE)
                );
            } else {
                game.humanSide = "WHITE";
                game.aiSide = "BLACK";
                game.match = new GomokuMatch(
                    new MatchPlayer(game.aiUser.id(), game.aiUser.username(), PlayerSide.BLACK),
                    new MatchPlayer(user.id(), user.username(), PlayerSide.WHITE)
                );
            }
            game.gomokuEngine = new ConfigurableGomokuEngine();
            game.gomokuEngine.setPreferredEngine(game.enginePreference);
            game.gomokuEngine.setDifficultyProfile(game.gomokuDifficulty);
            game.initialGomokuBoard = new GomokuBoard(((GomokuMatch) game.match).boardState());
        } else {
            Board initialBoard = null;
            if (!initialFen.isEmpty()) {
                initialBoard = XiangqiFenParser.parse(initialFen);
            }
            if (request.humanFirst()) {
                game.humanSide = "RED";
                game.aiSide = "BLACK";
                game.match = new XiangqiMatch(
                    new MatchPlayer(user.id(), user.username(), PlayerSide.RED),
                    new MatchPlayer(game.aiUser.id(), game.aiUser.username(), PlayerSide.BLACK),
                    initialBoard
                );
            } else {
                game.humanSide = "BLACK";
                game.aiSide = "RED";
                game.match = new XiangqiMatch(
                    new MatchPlayer(game.aiUser.id(), game.aiUser.username(), PlayerSide.RED),
                    new MatchPlayer(user.id(), user.username(), PlayerSide.BLACK),
                    initialBoard
                );
            }
            game.xiangqiEngine = new ConfigurableXiangqiEngine();
            game.xiangqiEngine.setPreferredEngine(game.enginePreference);
            game.initialXiangqiBoard = new Board(((XiangqiMatch) game.match).boardState());
        }

        game.currentTurn = game.match.currentTurnKey();
        gamesById.put(game.gameId, game);
        store.createGameRecord(game.gameId, "", false, snapshot(game, user));
        LOG.info(() -> "practice.create gameId=" + game.gameId
            + " type=" + game.gameType
            + " difficulty=" + game.difficultyKey
            + " human=" + user.username()
            + " humanSide=" + game.humanSide
            + " aiSide=" + game.aiSide
            + " enginePref=" + game.enginePreference);

        if (!refreshOutcome(game) && game.aiSide.equals(game.currentTurn)) {
            scheduleAiMove(game);
        }
        return snapshot(game, user);
    }

    public boolean hasActiveGame(String gameId) {
        return gamesById.containsKey(gameId);
    }

    public Map<String, Object> gameSnapshotById(String gameId, AuthUser viewer) {
        ActivePracticeGame game = gamesById.get(gameId);
        if (game == null) {
            return decorateStoredSnapshot(store.loadGameAnalysis(gameId), viewer);
        }
        synchronized (game) {
            drainPendingAiIfReady(game);
            if (viewer != null && game.human.id().equals(viewer.id()) && "PLAYING".equals(game.status)) {
                touch(game);
            }
            return snapshot(game, viewer);
        }
    }

    public Map<String, Object> analysis(String gameId) {
        ActivePracticeGame game = gamesById.get(gameId);
        if (game == null) {
            return store.loadGameAnalysis(gameId);
        }
        synchronized (game) {
            drainPendingAiIfReady(game);
            return snapshot(game, null);
        }
    }

    public Map<String, Object> applyMove(String gameId, AuthUser actor, Map<String, Object> payload) {
        ActivePracticeGame game = game(gameId);
        synchronized (game) {
            ensureHumanParticipant(game, actor);
            ensurePlayable(game);
            touch(game);
            LOG.info(() -> "practice.move.request gameId=" + game.gameId
                + " actor=" + actor.username()
                + " side=" + game.humanSide
                + " payload=" + payload);
            MatchEvent preview = game.match.previewMove(actor.id(), payload);
            if (!preview.accepted()) {
                throw new IllegalArgumentException(preview.message());
            }
            MatchEvent event = game.match.applyMove(actor.id(), payload);
            if (!event.accepted()) {
                throw new IllegalArgumentException(event.message());
            }
            syncStateFromMatch(game);
            appendLatestMove(game, actor.id(), payloadWithSide(payload, game.humanSide));
            if (!refreshOutcome(game)) {
                scheduleAiMove(game);
            }
            return snapshot(game, actor);
        }
    }

    public Map<String, Object> resign(String gameId, AuthUser actor) {
        ActivePracticeGame game = game(gameId);
        synchronized (game) {
            ensureHumanParticipant(game, actor);
            ensurePlayable(game);
            touch(game);
            finalizeGame(game, game.aiSide, actor.username() + " resigned", "RESIGN");
            return snapshot(game, actor);
        }
    }

    public Map<String, Object> abandon(String gameId, AuthUser actor) {
        ActivePracticeGame game = gamesById.get(gameId);
        if (game == null) {
            Map<String, Object> stored = decorateStoredSnapshot(store.loadGameAnalysis(gameId), actor);
            if (stored.isEmpty()) {
                throw new IllegalArgumentException("game not found");
            }
            ensureStoredParticipant(stored, actor);
            if ("ABANDONED".equals(asString(stored.get("status")))) {
                return stored;
            }
            throw new IllegalArgumentException("only playing practice game can be abandoned");
        }
        synchronized (game) {
            ensureHumanParticipant(game, actor);
            if ("ABANDONED".equals(game.status)) {
                return snapshot(game, actor);
            }
            ensurePlayable(game);
            return abandonGame(game, "USER_ABANDONED", "练习已结束", actor);
        }
    }

    public Map<String, Object> undo(String gameId, AuthUser actor) {
        ActivePracticeGame game = game(gameId);
        synchronized (game) {
            ensureHumanParticipant(game, actor);
            touch(game);
            if (!"PLAYING".equals(game.status)) {
                throw new IllegalArgumentException("only playing practice game can undo");
            }
            if (game.aiPending) {
                throw new IllegalArgumentException("AI is thinking, cannot undo now");
            }
            int keepCount = keepMoveCountBeforeLatestHumanMove(game);
            if (keepCount < 0) {
                throw new IllegalArgumentException("at least one human move is required before undo");
            }
            rebuildPracticeGameToPrefix(game, keepCount);
            Map<String, Object> latest = snapshot(game, actor);
            store.rewriteGameMoves(game.gameId, game.moves, latest);
            LOG.info(() -> "practice.undo gameId=" + game.gameId
                + " actor=" + actor.username()
                + " keepMoves=" + keepCount
                + " remaining=" + game.moves.size());
            return latest;
        }
    }

    private void scheduleAiMove(ActivePracticeGame game) {
        if ("FINISHED".equals(game.status) || game.aiPending || !game.aiSide.equals(game.currentTurn)) {
            return;
        }
        game.aiPending = true;
        game.aiStartedAtNanos = System.nanoTime();
        game.updatedAt = now();
        final String aiSide = game.aiSide;
        if (game.gameType == GameType.GOMOKU) {
            final GomokuBoard snapshot = new GomokuBoard(((GomokuMatch) game.match).boardState());
            final ConfigurableGomokuEngine engine = game.gomokuEngine;
            final GomokuDifficultyProfile difficulty = game.gomokuDifficulty;
            game.aiFuture = CompletableFuture.supplyAsync(
                () -> computeGomokuAiPayload(snapshot, engine, difficulty, aiSide),
                aiExecutor
            );
            return;
        }
        final MinimaxAI.Difficulty difficulty = game.difficulty;
        final Board snapshot = new Board(((XiangqiMatch) game.match).boardState());
        final ConfigurableXiangqiEngine engine = game.xiangqiEngine;
        game.aiFuture = CompletableFuture.supplyAsync(
            () -> computeXiangqiAiPayload(snapshot, engine, difficulty, aiSide),
            aiExecutor
        );
    }

    private void drainPendingAiIfReady(ActivePracticeGame game) {
        if (!game.aiPending || game.aiFuture == null || !game.aiFuture.isDone() || "FINISHED".equals(game.status)) {
            return;
        }
        Map<String, Object> payload;
        try {
            payload = game.aiFuture.getNow(new LinkedHashMap<String, Object>());
        } catch (Exception ignored) {
            payload = new LinkedHashMap<String, Object>();
        }
        game.aiFuture = null;
        game.aiPending = false;
        if (refreshOutcome(game)) {
            return;
        }
        if (payload.isEmpty()) {
            finalizeGame(game, game.humanSide, "AI 无法继续行棋", "AI_NO_MOVE");
            return;
        }
        MatchEvent event = game.match.applyMove(game.aiUser.id(), payload);
        if (!event.accepted()) {
            if (refreshOutcome(game)) {
                return;
            }
            finalizeGame(game, game.humanSide, "AI 落子异常", "AI_ERROR");
            return;
        }
        syncStateFromMatch(game);
        appendLatestMove(game, game.aiUser.id(), payloadWithSide(payload, game.aiSide));
        long elapsedMs = game.aiStartedAtNanos <= 0L ? -1L : (System.nanoTime() - game.aiStartedAtNanos) / 1_000_000L;
        final String payloadText = String.valueOf(payload);
        LOG.info(() -> "practice.move.ai gameId=" + game.gameId
            + " side=" + game.aiSide
            + " engine=" + aiEngineId(game)
            + " payload=" + payloadText
            + " elapsedMs=" + elapsedMs);
        refreshOutcome(game);
    }

    private void appendLatestMove(ActivePracticeGame game, String actorUserId, Map<String, Object> payload) {
        List<Map<String, Object>> engineMoves = game.match.moves();
        Map<String, Object> base = engineMoves.isEmpty()
            ? new LinkedHashMap<String, Object>()
            : engineMoves.get(engineMoves.size() - 1);
        Map<String, Object> move = new LinkedHashMap<String, Object>();
        move.put("index", base.get("index"));
        move.put("side", base.get("side"));
        move.put("notation", base.get("notation"));
        move.put("payload", payload);
        move.put("actorUserId", actorUserId);
        move.put("createdAt", now().toString());
        game.moves.add(move);
        game.updatedAt = now();
        game.lastActivityAt = game.updatedAt;
        store.appendMove(
            game.gameId,
            game.moves.size(),
            actorUserId,
            asString(base.get("side")),
            asString(base.get("notation")),
            payload,
            snapshot(game, null)
        );
    }

    private boolean refreshOutcome(ActivePracticeGame game) {
        syncStateFromMatch(game);
        if (!game.match.finished()) {
            return false;
        }
        String reason = game.match.terminationReason();
        if (reason == null || reason.isEmpty()) {
            reason = "GAME_OVER";
        }
        finalizeGame(game, game.match.winnerSide(), game.match.resultText(), reason);
        return true;
    }

    private void finalizeGame(ActivePracticeGame game, String winnerSide, String resultText, String terminationReason) {
        game.status = "FINISHED";
        game.currentTurn = "";
        game.winnerSide = winnerSide == null ? "" : winnerSide;
        game.resultText = resultText == null ? "" : resultText;
        game.terminationReason = terminationReason == null ? "" : terminationReason;
        game.updatedAt = now();
        cancelPendingAi(game);
        store.updateGameRecord(snapshot(game, null));
        closeEngines(game);
        gamesById.remove(game.gameId, game);
        LOG.info(() -> "practice.finish gameId=" + game.gameId
            + " winner=" + game.winnerSide
            + " reason=" + game.terminationReason
            + " result=" + game.resultText);
    }

    private void syncStateFromMatch(ActivePracticeGame game) {
        boolean finished = game.match.finished();
        game.currentTurn = finished ? "" : game.match.currentTurnKey();
        game.status = finished ? "FINISHED" : "PLAYING";
        game.winnerSide = game.match.winnerSide();
        game.resultText = game.match.resultText();
        game.terminationReason = finished ? game.match.terminationReason() : "";
        game.updatedAt = now();
    }

    private int keepMoveCountBeforeLatestHumanMove(ActivePracticeGame game) {
        for (int idx = game.moves.size() - 1; idx >= 0; idx--) {
            Map<String, Object> move = game.moves.get(idx);
            if (game.humanSide.equals(asString(move.get("side")))) {
                return idx;
            }
        }
        return -1;
    }

    private void rebuildPracticeGameToPrefix(ActivePracticeGame game, int keepCount) {
        OnlineMatchEngine replay = createReplayMatch(game);
        List<Map<String, Object>> replayMoves = copyMovesPrefix(game.moves, keepCount);
        String firstSide = firstSide(game);
        String firstActor = firstUser(game).id();
        String secondActor = secondUser(game).id();
        for (Map<String, Object> move : replayMoves) {
            String actor = firstSide.equals(asString(move.get("side"))) ? firstActor : secondActor;
            MatchEvent event = replay.applyMove(actor, payloadOf(move));
            if (!event.accepted()) {
                throw new IllegalStateException("failed to replay move during undo: " + event.message());
            }
        }
        game.match = replay;
        game.moves.clear();
        game.moves.addAll(replayMoves);
        game.aiPending = false;
        game.aiFuture = null;
        game.aiStartedAtNanos = 0L;
        syncStateFromMatch(game);
        game.terminationReason = game.match.finished() ? game.match.terminationReason() : "";
    }

    private OnlineMatchEngine createReplayMatch(ActivePracticeGame game) {
        if (game.gameType == GameType.GOMOKU) {
            return game.initialGomokuBoard == null
                ? new GomokuMatch(
                    new MatchPlayer(firstUser(game).id(), firstUser(game).username(), "BLACK".equals(firstSide(game)) ? PlayerSide.BLACK : PlayerSide.WHITE),
                    new MatchPlayer(secondUser(game).id(), secondUser(game).username(), "BLACK".equals(secondSide(game)) ? PlayerSide.BLACK : PlayerSide.WHITE)
                )
                : new GomokuMatch(
                    new MatchPlayer(firstUser(game).id(), firstUser(game).username(), "BLACK".equals(firstSide(game)) ? PlayerSide.BLACK : PlayerSide.WHITE),
                    new MatchPlayer(secondUser(game).id(), secondUser(game).username(), "BLACK".equals(secondSide(game)) ? PlayerSide.BLACK : PlayerSide.WHITE),
                    new GomokuBoard(game.initialGomokuBoard)
                );
        }
        return game.initialXiangqiBoard == null
            ? new XiangqiMatch(
                new MatchPlayer(firstUser(game).id(), firstUser(game).username(), "RED".equals(firstSide(game)) ? PlayerSide.RED : PlayerSide.BLACK),
                new MatchPlayer(secondUser(game).id(), secondUser(game).username(), "RED".equals(secondSide(game)) ? PlayerSide.RED : PlayerSide.BLACK)
            )
            : new XiangqiMatch(
                new MatchPlayer(firstUser(game).id(), firstUser(game).username(), "RED".equals(firstSide(game)) ? PlayerSide.RED : PlayerSide.BLACK),
                new MatchPlayer(secondUser(game).id(), secondUser(game).username(), "RED".equals(secondSide(game)) ? PlayerSide.RED : PlayerSide.BLACK),
                new Board(game.initialXiangqiBoard)
            );
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> payloadOf(Map<String, Object> move) {
        Object payload = move.get("payload");
        if (payload instanceof Map) {
            return new LinkedHashMap<String, Object>((Map<String, Object>) payload);
        }
        return new LinkedHashMap<String, Object>();
    }

    private List<Map<String, Object>> copyMovesPrefix(List<Map<String, Object>> source, int keepCount) {
        int safeCount = Math.max(0, Math.min(source.size(), keepCount));
        List<Map<String, Object>> copied = new ArrayList<Map<String, Object>>(safeCount);
        for (int idx = 0; idx < safeCount; idx++) {
            Map<String, Object> src = source.get(idx);
            Map<String, Object> move = new LinkedHashMap<String, Object>();
            move.put("index", idx + 1);
            move.put("side", src.get("side"));
            move.put("notation", src.get("notation"));
            move.put("payload", payloadOf(src));
            move.put("actorUserId", src.get("actorUserId"));
            move.put("createdAt", src.get("createdAt"));
            copied.add(move);
        }
        return copied;
    }

    private void ensurePlayable(ActivePracticeGame game) {
        if ("FINISHED".equals(game.status)) {
            throw new IllegalArgumentException("game already finished");
        }
    }

    private void ensureHumanParticipant(ActivePracticeGame game, AuthUser actor) {
        if (actor == null || !game.human.id().equals(actor.id())) {
            throw new IllegalArgumentException("user is not in practice game");
        }
    }

    private ActivePracticeGame game(String gameId) {
        ActivePracticeGame game = gamesById.get(gameId);
        if (game == null) {
            throw new IllegalArgumentException("game not found");
        }
        return game;
    }

    private Map<String, Object> nextAiPayload(ActivePracticeGame game) {
        if (game.gameType == GameType.GOMOKU) {
            GomokuMatch match = (GomokuMatch) game.match;
            GomokuStone stone = "BLACK".equals(game.aiSide) ? GomokuStone.BLACK : GomokuStone.WHITE;
            int[] move = game.gomokuEngine.findBestMove(match.boardState(), stone, game.gomokuDifficulty);
            if (move == null || move.length < 2) {
                return new LinkedHashMap<String, Object>();
            }
            Map<String, Object> payload = new LinkedHashMap<String, Object>();
            payload.put("row", move[0]);
            payload.put("col", move[1]);
            return payload;
        }

        XiangqiMatch match = (XiangqiMatch) game.match;
        PieceColor color = "RED".equals(game.aiSide) ? PieceColor.RED : PieceColor.BLACK;
        Move move = game.xiangqiEngine.findBestMove(match.boardState(), color, game.difficulty);
        if (move == null) {
            return new LinkedHashMap<String, Object>();
        }
        Map<String, Object> payload = new LinkedHashMap<String, Object>();
        payload.put("fromRow", move.getFromRow());
        payload.put("fromCol", move.getFromCol());
        payload.put("toRow", move.getToRow());
        payload.put("toCol", move.getToCol());
        return payload;
    }

    private Map<String, Object> computeXiangqiAiPayload(Board snapshot, ConfigurableXiangqiEngine engine, MinimaxAI.Difficulty difficulty, String aiSide) {
        PieceColor color = "RED".equals(aiSide) ? PieceColor.RED : PieceColor.BLACK;
        Move move = null;
        try {
            move = engine.findBestMove(snapshot, color, difficulty);
        } catch (Exception ignored) {
            move = null;
        }
        if (move == null || !snapshot.isValidMove(move)) {
            try {
                move = new BuiltinXiangqiEngine().findBestMove(snapshot, color, difficulty);
            } catch (Exception ignored) {
                move = null;
            }
        }
        if (move == null || !snapshot.isValidMove(move)) {
            List<Move> legalMoves = snapshot.getAllValidMoves(color);
            move = legalMoves.isEmpty() ? null : legalMoves.get(0);
        }
        if (move == null) {
            return new LinkedHashMap<String, Object>();
        }
        Map<String, Object> payload = new LinkedHashMap<String, Object>();
        payload.put("fromRow", move.getFromRow());
        payload.put("fromCol", move.getFromCol());
        payload.put("toRow", move.getToRow());
        payload.put("toCol", move.getToCol());
        return payload;
    }

    private Map<String, Object> computeGomokuAiPayload(GomokuBoard snapshot, ConfigurableGomokuEngine engine, GomokuDifficultyProfile difficulty, String aiSide) {
        GomokuStone stone = "BLACK".equals(aiSide) ? GomokuStone.BLACK : GomokuStone.WHITE;
        int[] move = engine.findBestMove(snapshot, stone, difficulty);
        if (move == null || move.length < 2) {
            return new LinkedHashMap<String, Object>();
        }
        Map<String, Object> payload = new LinkedHashMap<String, Object>();
        payload.put("row", move[0]);
        payload.put("col", move[1]);
        return payload;
    }

    private Map<String, Object> snapshot(ActivePracticeGame game, AuthUser viewer) {
        Map<String, Object> snapshot = new LinkedHashMap<String, Object>();
        snapshot.put("gameId", game.gameId);
        snapshot.put("roomId", "");
        snapshot.put("gameType", game.gameType.name());
        snapshot.put("status", game.status);
        snapshot.put("currentTurn", nullToEmpty(game.currentTurn));
        snapshot.put("winnerSide", nullToEmpty(game.winnerSide));
        snapshot.put("resultText", nullToEmpty(game.resultText));
        snapshot.put("terminationReason", nullToEmpty(game.terminationReason));
        snapshot.put("initialTimeSeconds", 0);
        snapshot.put("firstRemainingSeconds", 0);
        snapshot.put("secondRemainingSeconds", 0);
        snapshot.put("clockState", "");
        snapshot.put("lastTickAt", "");
        snapshot.put("board", game.match.board());
        snapshot.put("moveCount", game.moves.size());
        snapshot.put("inCheckSide", game.match.inCheckSide());
        snapshot.put("checkTactic", game.match.checkTactic());
        snapshot.put("moves", new ArrayList<Map<String, Object>>(game.moves));
        snapshot.put("updatedAt", game.updatedAt.toString());
        snapshot.put("isTraining", true);
        snapshot.put("opponentType", game.opponentType);
        snapshot.put("aiPending", game.aiPending);
        snapshot.put("aiState", aiState(game));
        snapshot.put("engineFallback", engineFallback(game));
        snapshot.put("aiEngine", aiEngineId(game));
        snapshot.put("difficulty", game.difficultyKey);
        snapshot.put("ai", aiMap(game));
        snapshot.put("initialFen", game.initialFen);
        Map<String, Object> players = new LinkedHashMap<String, Object>();
        players.put("first", playerMap(game, firstUser(game), firstSide(game)));
        players.put("second", playerMap(game, secondUser(game), secondSide(game)));
        snapshot.put("players", players);
        if (viewer != null && game.human.id().equals(viewer.id())) {
            snapshot.put("viewerSide", game.humanSide);
        }
        attachReplayBoards(snapshot, game);
        return snapshot;
    }

    @SuppressWarnings("unchecked")
    private void attachReplayBoards(Map<String, Object> snapshot, ActivePracticeGame game) {
        List<Map<String, Object>> moves = (List<Map<String, Object>>) snapshot.get("moves");
        List<List<List<String>>> boards = buildReplayBoards(game, asString(snapshot.get("gameType")), moves);
        snapshot.put("initialBoard", boards.isEmpty() ? new ArrayList<List<String>>() : boards.get(0));
        snapshot.put("historyBoards", boards);
    }

    private List<List<List<String>>> buildReplayBoards(ActivePracticeGame game, String gameType, List<Map<String, Object>> moves) {
        if ("GOMOKU".equals(gameType)) {
            GomokuMatch replay = game.initialGomokuBoard == null
                ? new GomokuMatch(
                    new MatchPlayer("replay-black", "replay-black", PlayerSide.BLACK),
                    new MatchPlayer("replay-white", "replay-white", PlayerSide.WHITE)
                )
                : new GomokuMatch(
                    new MatchPlayer("replay-black", "replay-black", PlayerSide.BLACK),
                    new MatchPlayer("replay-white", "replay-white", PlayerSide.WHITE),
                    game.initialGomokuBoard
                );
            return replayBoards(replay, moves, "BLACK", "replay-black", "replay-white");
        }
        XiangqiMatch replay = game.initialXiangqiBoard == null
            ? new XiangqiMatch(
                new MatchPlayer("replay-red", "replay-red", PlayerSide.RED),
                new MatchPlayer("replay-black", "replay-black", PlayerSide.BLACK)
            )
            : new XiangqiMatch(
                new MatchPlayer("replay-red", "replay-red", PlayerSide.RED),
                new MatchPlayer("replay-black", "replay-black", PlayerSide.BLACK),
                game.initialXiangqiBoard
            );
        return replayBoards(replay, moves, "RED", "replay-red", "replay-black");
    }

    @SuppressWarnings("unchecked")
    private List<List<List<String>>> replayBoards(OnlineMatchEngine replay, List<Map<String, Object>> moves, String firstSide, String firstActor, String secondActor) {
        List<List<List<String>>> boards = new ArrayList<List<List<String>>>();
        boards.add(toBoardList(replay.board()));
        for (Map<String, Object> move : moves) {
            String actor = firstSide.equals(asString(move.get("side"))) ? firstActor : secondActor;
            Map<String, Object> payload = (Map<String, Object>) move.get("payload");
            replay.applyMove(actor, payload);
            boards.add(toBoardList(replay.board()));
        }
        return boards;
    }

    private List<List<String>> toBoardList(String[][] board) {
        List<List<String>> rows = new ArrayList<List<String>>();
        for (String[] row : board) {
            List<String> cells = new ArrayList<String>();
            for (String cell : row) {
                cells.add(cell == null ? "" : cell);
            }
            rows.add(cells);
        }
        return rows;
    }

    private Map<String, Object> aiMap(ActivePracticeGame game) {
        Map<String, Object> item = new LinkedHashMap<String, Object>();
        item.put("engineId", aiEngineId(game));
        item.put("engineText", aiEngineText(game));
        item.put("difficulty", game.difficultyKey);
        item.put("side", game.aiSide);
        item.put("preferredEngine", game.enginePreference);
        item.put("engineFallback", engineFallback(game));
        return item;
    }

    private Map<String, Object> playerMap(ActivePracticeGame game, AuthUser user, String side) {
        Map<String, Object> item = new LinkedHashMap<String, Object>();
        item.put("id", user.id());
        item.put("username", user.username());
        item.put("side", side);
        if (game.aiUser.id().equals(user.id())) {
            item.put("opponentType", "AI");
        } else {
            item.put("opponentType", "HUMAN");
        }
        return item;
    }

    private AuthUser firstUser(ActivePracticeGame game) {
        return firstSide(game).equals(game.humanSide) ? game.human : game.aiUser;
    }

    private AuthUser secondUser(ActivePracticeGame game) {
        return secondSide(game).equals(game.humanSide) ? game.human : game.aiUser;
    }

    private String firstSide(ActivePracticeGame game) {
        return game.gameType == GameType.GOMOKU ? "BLACK" : "RED";
    }

    private String secondSide(ActivePracticeGame game) {
        return game.gameType == GameType.GOMOKU ? "WHITE" : "BLACK";
    }

    private String aiEngineId(ActivePracticeGame game) {
        return game.xiangqiEngine != null ? game.xiangqiEngine.getEngineId() : game.gomokuEngine.getEngineId();
    }

    private String aiEngineText(ActivePracticeGame game) {
        return game.xiangqiEngine != null ? game.xiangqiEngine.getEngineText() : game.gomokuEngine.getEngineText();
    }

    private String aiUserId(GameType gameType) {
        return "ai-" + gameType.name().toLowerCase();
    }

    private MinimaxAI.Difficulty difficultyOf(String raw) {
        String value = raw == null ? "" : raw.trim().toUpperCase();
        if ("EASY".equals(value)) {
            return MinimaxAI.Difficulty.EASY;
        }
        if ("HARD".equals(value)) {
            return MinimaxAI.Difficulty.HARD;
        }
        return MinimaxAI.Difficulty.MEDIUM;
    }

    private Map<String, Object> payloadWithSide(Map<String, Object> payload, String side) {
        Map<String, Object> enriched = new LinkedHashMap<String, Object>();
        if (payload != null) {
            enriched.putAll(payload);
        }
        enriched.put("side", side);
        return enriched;
    }

    private void closeEngines(ActivePracticeGame game) {
        if (game.xiangqiEngine != null) {
            game.xiangqiEngine.close();
        }
        if (game.gomokuEngine != null) {
            game.gomokuEngine.close();
        }
    }

    public int expireIdleGames() {
        Instant cutoff = now().minus(idleTimeout);
        int expired = 0;
        for (ActivePracticeGame game : gamesById.values()) {
            synchronized (game) {
                if (!"PLAYING".equals(game.status) || game.lastActivityAt == null || game.lastActivityAt.isAfter(cutoff)) {
                    continue;
                }
                abandonGame(game, "IDLE_TIMEOUT", "练习因长时间无操作已结束", null);
                expired++;
            }
        }
        return expired;
    }

    @Override
    public void close() {
        if (sweeper != null) {
            sweeper.shutdownNow();
        }
        aiExecutor.shutdownNow();
        for (ActivePracticeGame game : gamesById.values()) {
            synchronized (game) {
                cancelPendingAi(game);
                closeEngines(game);
            }
        }
        gamesById.clear();
    }

    private void expireIdleGamesSafely() {
        try {
            int expired = expireIdleGames();
            if (expired > 0) {
                LOG.info(() -> "practice.cleanup expired=" + expired);
            }
        } catch (RuntimeException ex) {
            LOG.warning(() -> "practice.cleanup.failed type=" + ex.getClass().getSimpleName());
        }
    }

    private Map<String, Object> abandonGame(ActivePracticeGame game, String reason, String resultText, AuthUser viewer) {
        if (!"PLAYING".equals(game.status)) {
            return snapshot(game, viewer);
        }
        game.status = "ABANDONED";
        game.currentTurn = "";
        game.winnerSide = "";
        game.resultText = resultText;
        game.terminationReason = reason;
        game.updatedAt = now();
        cancelPendingAi(game);
        Map<String, Object> result = snapshot(game, viewer);
        store.updateGameRecord(result);
        closeEngines(game);
        gamesById.remove(game.gameId, game);
        LOG.info(() -> "practice.abandon gameId=" + game.gameId + " reason=" + reason);
        return result;
    }

    private void cancelPendingAi(ActivePracticeGame game) {
        CompletableFuture<Map<String, Object>> future = game.aiFuture;
        if (future != null) {
            future.cancel(true);
        }
        game.aiFuture = null;
        game.aiPending = false;
        game.aiStartedAtNanos = 0L;
    }

    private void touch(ActivePracticeGame game) {
        game.lastActivityAt = now();
    }

    private Instant now() {
        return clock.instant();
    }

    private String aiState(ActivePracticeGame game) {
        if (!game.aiPending) {
            return engineFallback(game) ? "FALLBACK" : "IDLE";
        }
        String state = game.xiangqiEngine != null
            ? game.xiangqiEngine.getExecutionState()
            : game.gomokuEngine.getExecutionState();
        return "IDLE".equals(state) ? "THINKING" : state;
    }

    private boolean engineFallback(ActivePracticeGame game) {
        return game.xiangqiEngine != null
            ? game.xiangqiEngine.isEngineFallback()
            : game.gomokuEngine.isEngineFallback();
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> decorateStoredSnapshot(Map<String, Object> stored, AuthUser viewer) {
        if (stored == null || stored.isEmpty()) {
            return stored == null ? new LinkedHashMap<String, Object>() : stored;
        }
        stored.put("aiPending", false);
        stored.put("aiState", "IDLE");
        stored.putIfAbsent("engineFallback", false);
        if (viewer != null) {
            Map<String, Object> players = (Map<String, Object>) stored.get("players");
            if (players != null) {
                for (Object value : players.values()) {
                    Map<String, Object> player = (Map<String, Object>) value;
                    if (viewer.id().equals(asString(player.get("id")))) {
                        stored.put("viewerSide", asString(player.get("side")));
                        break;
                    }
                }
            }
        }
        return stored;
    }

    @SuppressWarnings("unchecked")
    private void ensureStoredParticipant(Map<String, Object> stored, AuthUser actor) {
        if (actor == null) {
            throw new IllegalArgumentException("user is not in practice game");
        }
        Map<String, Object> players = (Map<String, Object>) stored.get("players");
        if (players != null) {
            for (Object value : players.values()) {
                Map<String, Object> player = (Map<String, Object>) value;
                if (actor.id().equals(asString(player.get("id")))) {
                    return;
                }
            }
        }
        throw new IllegalArgumentException("user is not in practice game");
    }

    private String asString(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private String nullToEmpty(String value) {
        return value == null ? "" : value;
    }

    private static final class ActivePracticeGame {
        private String gameId;
        private GameType gameType;
        private AuthUser human;
        private AuthUser aiUser;
        private OnlineMatchEngine match;
        private ConfigurableXiangqiEngine xiangqiEngine;
        private ConfigurableGomokuEngine gomokuEngine;
        private MinimaxAI.Difficulty difficulty;
        private GomokuDifficultyProfile gomokuDifficulty;
        private String difficultyKey;
        private String enginePreference;
        private String humanSide;
        private String aiSide;
        private String status;
        private String currentTurn;
        private String winnerSide;
        private String resultText;
        private String terminationReason;
        private String opponentType;
        private String initialFen;
        private Board initialXiangqiBoard;
        private GomokuBoard initialGomokuBoard;
        private Instant updatedAt;
        private Instant lastActivityAt;
        private boolean aiPending;
        private long aiStartedAtNanos;
        private CompletableFuture<Map<String, Object>> aiFuture;
        private final List<Map<String, Object>> moves = new ArrayList<Map<String, Object>>();
    }
}
