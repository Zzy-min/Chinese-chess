package com.xiangqi.web;

import com.xiangqi.online.server.OnlineStore;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.io.IOException;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PublicSiteServerTest {

    @Test
    void redirectsRootToOnlineHomeAndKeepsLegacyHomepageOnDedicatedPath() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);

            HttpClient client = HttpClient.newHttpClient();
            HttpResponse<String> root = client.send(request(port, "/"), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> rootHead = client.send(headRequest(port, "/"), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> legacy = client.send(request(port, "/home-ai"), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> online = client.send(request(port, "/online"), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> mobileCss = client.send(
                request(port, "/online/assets/site/mobile.css?v=20260724m2"),
                HttpResponse.BodyHandlers.ofString()
            );
            HttpResponse<String> onlineBootstrap = client.send(request(port, "/online/api/site/bootstrap"), HttpResponse.BodyHandlers.ofString());

            assertEquals(302, root.statusCode());
            assertEquals("/online#/home", root.headers().firstValue("Location").orElse(""));
            assertEquals(302, rootHead.statusCode());
            assertEquals("/online#/home", rootHead.headers().firstValue("Location").orElse(""));

            assertEquals(200, legacy.statusCode());
            assertTrue(legacy.body().contains("/assets/ui/app.js"));

            assertEquals(200, online.statusCode());
            assertTrue(online.body().contains("/online/assets/site/app.js"));

            assertEquals(200, mobileCss.statusCode());
            assertEquals("text/css; charset=UTF-8", mobileCss.headers().firstValue("Content-Type").orElse(""));
            assertTrue(mobileCss.body().contains(".mobileHome"));

            assertEquals(200, onlineBootstrap.statusCode());
            assertTrue(onlineBootstrap.body().contains("\"siteName\""));
        } finally {
            server.stop();
        }
    }

    @Test
    void initializesSchemaForPublicSiteStoreAutomatically() throws Exception {
        OnlineStore store = newUninitializedStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);

            HttpClient client = HttpClient.newHttpClient();
            HttpResponse<String> bootstrap = client.send(request(port, "/online/api/site/bootstrap"), HttpResponse.BodyHandlers.ofString());

            assertEquals(200, bootstrap.statusCode());
            assertTrue(bootstrap.body().contains("\"totalUsers\""));
        } finally {
            server.stop();
        }
    }

    @Test
    void exposesLearnWatchCommunityReadApisForGuestAndProtectsProgressWrites() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            HttpResponse<String> learnContent = client.send(getRequest(port, "/online/api/learn/content", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> watch = client.send(getRequest(port, "/online/api/watch/overview", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> community = client.send(getRequest(port, "/online/api/community/leaderboard", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> progress = client.send(getRequest(port, "/online/api/learn/progress", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> tutorialComplete = client.send(postRequest(port, "/online/api/learn/tutorials/t-1/complete", "{}", ""), HttpResponse.BodyHandlers.ofString());

            assertEquals(200, learnContent.statusCode());
            assertTrue(learnContent.body().contains("\"tutorials\""));
            assertEquals(200, watch.statusCode());
            assertTrue(watch.body().contains("\"publicRooms\""));
            assertEquals(200, community.statusCode());
            assertTrue(community.body().contains("\"winBoard\""));
            assertEquals(401, progress.statusCode());
            assertEquals(401, tutorialComplete.statusCode());
        } finally {
            server.stop();
        }
    }

    @Test
    void exposesPagedLearnCatalogAndLazyItemDetails() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            HttpResponse<String> catalog = client.send(
                getRequest(port, "/online/api/learn/catalog?filter=xiangqi&offset=0&limit=12", ""),
                HttpResponse.BodyHandlers.ofString()
            );
            HttpResponse<String> searched = client.send(
                getRequest(port, "/online/api/learn/catalog?q=%E5%8F%8C%E8%BD%A6&offset=0&limit=12", ""),
                HttpResponse.BodyHandlers.ofString()
            );
            HttpResponse<String> detail = client.send(
                getRequest(port, "/online/api/learn/items/xq-puzzle-fork-001", ""),
                HttpResponse.BodyHandlers.ofString()
            );
            HttpResponse<String> missing = client.send(
                getRequest(port, "/online/api/learn/items/not-a-real-item", ""),
                HttpResponse.BodyHandlers.ofString()
            );

            assertEquals(200, catalog.statusCode());
            assertTrue(catalog.body().contains("\"items\""));
            assertTrue(catalog.body().contains("\"limit\":12"));
            assertTrue(catalog.body().contains("\"total\""));
            assertTrue(catalog.body().getBytes(java.nio.charset.StandardCharsets.UTF_8).length < 100_000);
            assertTrue(!catalog.body().contains("\"solutionLine\""));
            assertTrue(!catalog.body().contains("\"fen\""));

            assertEquals(200, searched.statusCode());
            assertTrue(searched.body().contains("双车"));

            assertEquals(200, detail.statusCode());
            assertTrue(detail.body().contains("\"id\":\"xq-puzzle-fork-001\""));
            assertTrue(detail.body().contains("\"fen\""));
            assertTrue(detail.body().contains("\"solutionLine\""));
            assertEquals(404, missing.statusCode());
        } finally {
            server.stop();
        }
    }

    @Test
    void writesAndReadsLearnProgressAfterLogin() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String username = "u_" + Instant.now().toEpochMilli();
            String registerBody = "{\"username\":\"" + username + "\",\"password\":\"Passw0rd123!\"}";

            HttpResponse<String> register = client.send(postRequest(port, "/online/api/auth/register", registerBody, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, register.statusCode());
            String authCookie = register.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            assertTrue(authCookie.startsWith("XQ_AUTH="));

            HttpResponse<String> before = client.send(getRequest(port, "/online/api/learn/progress", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, before.statusCode());

            HttpResponse<String> completeTutorial = client.send(postRequest(port, "/online/api/learn/tutorials/tutorial-001/complete", "{}", authCookie), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> completePuzzle = client.send(postRequest(port, "/online/api/learn/puzzles/puzzle-001/complete", "{}", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, completeTutorial.statusCode());
            assertEquals(200, completePuzzle.statusCode());

            HttpResponse<String> after = client.send(getRequest(port, "/online/api/learn/progress", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, after.statusCode());
            assertTrue(after.body().contains("tutorial-001"));
            assertTrue(after.body().contains("puzzle-001"));
        } finally {
            server.stop();
        }
    }

    @Test
    void profilePreferencesRequireLoginAndCanBeSavedAfterRegister() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            HttpResponse<String> guest = client.send(getRequest(port, "/online/api/profile/preferences", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, guest.statusCode());

            String username = "pref_" + Instant.now().toEpochMilli();
            String registerBody = "{\"username\":\"" + username + "\",\"password\":\"Passw0rd123!\"}";
            HttpResponse<String> register = client.send(postRequest(port, "/online/api/auth/register", registerBody, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, register.statusCode());
            String authCookie = register.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            HttpResponse<String> defaults = client.send(getRequest(port, "/online/api/profile/preferences", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, defaults.statusCode());
            assertTrue(defaults.body().contains("\"boardTheme\":\"wood\""));
            assertTrue(defaults.body().contains("\"soundEnabled\":true"));

            HttpResponse<String> saved = client.send(postRequest(port, "/online/api/profile/preferences",
                "{\"soundEnabled\":false,\"boardTheme\":\"ink\",\"boardFlipped\":true}", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, saved.statusCode());
            assertTrue(saved.body().contains("\"soundEnabled\":false"));
            assertTrue(saved.body().contains("\"boardTheme\":\"ink\""));
            assertTrue(saved.body().contains("\"boardFlipped\":true"));

            HttpResponse<String> invalid = client.send(postRequest(port, "/online/api/profile/preferences",
                "{\"boardTheme\":\"bad\"}", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(400, invalid.statusCode());
            assertTrue(invalid.body().contains("boardTheme must be wood or ink"));
        } finally {
            server.stop();
        }
    }

    @Test
    void createsPracticeGameFromInitialFenAndRejectsInvalidFenPayload() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String username = "u_" + Instant.now().toEpochMilli();
            String registerBody = "{\"username\":\"" + username + "\",\"password\":\"Passw0rd123!\"}";

            HttpResponse<String> register = client.send(postRequest(port, "/online/api/auth/register", registerBody, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, register.statusCode());
            String authCookie = register.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            String validFenBody = "{\"gameType\":\"XIANGQI\",\"difficulty\":\"MEDIUM\",\"humanFirst\":false,\"preferredEngine\":\"BUILTIN\",\"initialFen\":\"4k4/9/9/9/9/4R4/9/9/9/4K4 b - - 0 1\"}";
            HttpResponse<String> created = client.send(postRequest(port, "/online/api/learn/practice-games", validFenBody, authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, created.statusCode());
            assertTrue(created.body().contains("\"currentTurn\":\"BLACK\""));
            assertTrue(created.body().contains("\"initialFen\":\"4k4/9/9/9/9/4R4/9/9/9/4K4 b - - 0 1\""));

            String invalidFenBody = "{\"gameType\":\"XIANGQI\",\"difficulty\":\"MEDIUM\",\"humanFirst\":true,\"preferredEngine\":\"BUILTIN\",\"initialFen\":\"bad-fen\"}";
            HttpResponse<String> invalid = client.send(postRequest(port, "/online/api/learn/practice-games", invalidFenBody, authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(400, invalid.statusCode());
            assertTrue(invalid.body().contains("invalid initial FEN"));
        } finally {
            server.stop();
        }
    }

    @Test
    void practiceUndoRequiresLoginAndRewindsAfterAiReply() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String username = "undo_" + Instant.now().toEpochMilli();
            String registerBody = "{\"username\":\"" + username + "\",\"password\":\"Passw0rd123!\"}";

            HttpResponse<String> register = client.send(postRequest(port, "/online/api/auth/register", registerBody, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, register.statusCode());
            String authCookie = register.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            String createBody = "{\"gameType\":\"XIANGQI\",\"difficulty\":\"EASY\",\"humanFirst\":true,\"preferredEngine\":\"BUILTIN\"}";
            HttpResponse<String> created = client.send(postRequest(port, "/online/api/learn/practice-games", createBody, authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, created.statusCode());
            String gameId = extract(created.body(), "gameId");
            assertTrue(!gameId.isEmpty());

            HttpResponse<String> guestUndo = client.send(postRequest(port, "/online/api/learn/practice-games/" + gameId + "/undo", "{}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, guestUndo.statusCode());

            String moveBody = "{\"fromRow\":6,\"fromCol\":0,\"toRow\":5,\"toCol\":0}";
            HttpResponse<String> move = client.send(postRequest(port, "/online/api/learn/practice-games/" + gameId + "/move", moveBody, authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, move.statusCode());
            assertTrue(move.body().contains("\"aiPending\":true"));
            assertTrue(move.body().contains("\"moveCount\":1"));

            long deadline = System.currentTimeMillis() + 5000L;
            HttpResponse<String> snapshot = client.send(getRequest(port, "/online/api/learn/practice-games/" + gameId, authCookie), HttpResponse.BodyHandlers.ofString());
            while (System.currentTimeMillis() < deadline
                && (!snapshot.body().contains("\"aiPending\":false") || !snapshot.body().contains("\"moveCount\":2"))) {
                Thread.sleep(50L);
                snapshot = client.send(getRequest(port, "/online/api/learn/practice-games/" + gameId, authCookie), HttpResponse.BodyHandlers.ofString());
            }
            assertTrue(snapshot.body().contains("\"aiPending\":false"));

            HttpResponse<String> undone = client.send(postRequest(port, "/online/api/learn/practice-games/" + gameId + "/undo", "{}", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, undone.statusCode());
            assertTrue(undone.body().contains("\"moveCount\":0"));
            assertTrue(undone.body().contains("\"status\":\"PLAYING\""));
        } finally {
            server.stop();
        }
    }

    @Test
    void watchOverviewIncludesSideForPublicRooms() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        WebSocket spectatorSocket = null;
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            String u1 = "watch_u1_" + Instant.now().toEpochMilli();
            String u2 = "watch_u2_" + Instant.now().toEpochMilli();
            String registerU1 = "{\"username\":\"" + u1 + "\",\"password\":\"Passw0rd123!\"}";
            String registerU2 = "{\"username\":\"" + u2 + "\",\"password\":\"Passw0rd123!\"}";

            HttpResponse<String> r1 = client.send(postRequest(port, "/online/api/auth/register", registerU1, ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> r2 = client.send(postRequest(port, "/online/api/auth/register", registerU2, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, r1.statusCode());
            assertEquals(200, r2.statusCode());
            String c1 = r1.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String c2 = r2.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            HttpResponse<String> created = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":600,\"isPublic\":true}", c1), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, created.statusCode());
            String roomCode = extract(created.body(), "roomCode");
            String roomId = extract(created.body(), "roomId");
            assertTrue(!roomCode.isEmpty());
            assertTrue(!roomId.isEmpty());

            HttpResponse<String> joined = client.send(postRequest(port, "/online/api/rooms/join-by-code",
                "{\"roomCode\":\"" + roomCode + "\"}", c2), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, joined.statusCode());

            HttpResponse<String> ready1 = client.send(postRequest(port, "/online/api/rooms/" + roomId + "/ready",
                "{\"ready\":true}", c1), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> ready2 = client.send(postRequest(port, "/online/api/rooms/" + roomId + "/ready",
                "{\"ready\":true}", c2), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, ready1.statusCode());
            assertEquals(200, ready2.statusCode());
            String gameId = extract(ready2.body(), "gameId");
            assertTrue(!gameId.isEmpty());

            HttpResponse<String> spectator = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"watch_guest_" + Instant.now().toEpochMilli() + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, spectator.statusCode());
            String spectatorCookie = spectator.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            assertEquals(200, client.send(getRequest(port, "/online/api/games/" + gameId, spectatorCookie), HttpResponse.BodyHandlers.ofString()).statusCode());
            BlockingQueue<String> spectatorEvents = new LinkedBlockingQueue<String>();
            spectatorSocket = client.newWebSocketBuilder().header("Cookie", spectatorCookie)
                .buildAsync(URI.create("ws://127.0.0.1:" + port + "/online/ws"), new WebSocket.Listener() {
                    @Override
                    public void onOpen(WebSocket webSocket) {
                        webSocket.request(1);
                    }

                    @Override
                    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
                        spectatorEvents.offer(data.toString());
                        webSocket.request(1);
                        return CompletableFuture.completedFuture(null);
                    }
                }).get(5, TimeUnit.SECONDS);
            spectatorSocket.sendText("{\"type\":\"subscribe\",\"roomId\":\"" + roomId + "\"}", true).join();
            String initialEvent = spectatorEvents.poll(5, TimeUnit.SECONDS);
            assertNotNull(initialEvent);
            assertTrue(initialEvent.contains("\"type\":\"room_state\""));
            HttpResponse<String> forbiddenMove = client.send(postRequest(port, "/online/api/games/" + gameId + "/move",
                "{\"fromRow\":6,\"fromCol\":0,\"toRow\":5,\"toCol\":0}", spectatorCookie), HttpResponse.BodyHandlers.ofString());
            assertTrue(forbiddenMove.statusCode() >= 400);
            assertEquals(200, client.send(postRequest(port, "/online/api/games/" + gameId + "/move",
                "{\"fromRow\":6,\"fromCol\":0,\"toRow\":5,\"toCol\":0}", c1), HttpResponse.BodyHandlers.ofString()).statusCode());
            String moveEvent = spectatorEvents.poll(5, TimeUnit.SECONDS);
            assertNotNull(moveEvent);
            assertTrue(moveEvent.contains("\"moveCount\":1"));
            HttpResponse<String> spectatorState = client.send(getRequest(port, "/online/api/games/" + gameId, spectatorCookie), HttpResponse.BodyHandlers.ofString());
            assertTrue(spectatorState.body().contains("\"moveCount\":1"));

            HttpResponse<String> watch = client.send(getRequest(port, "/online/api/watch/overview", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, watch.statusCode());
            assertTrue(watch.body().contains("\"roomCode\":\"" + roomCode + "\""));
            assertTrue(watch.body().contains("\"side\":\"RED\""));
            assertTrue(watch.body().contains("\"side\":\"BLACK\""));
            client.send(postRequest(port, "/online/api/games/" + gameId + "/resign", "{}", c2), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> records = client.send(getRequest(port, "/online/api/profile/records", c1), HttpResponse.BodyHandlers.ofString());
            assertTrue(records.body().contains("\"gameId\":\"" + gameId + "\""));
        } finally {
            if (spectatorSocket != null) {
                spectatorSocket.sendClose(WebSocket.NORMAL_CLOSURE, "done").join();
            }
            server.stop();
        }
    }

    @Test
    void communityLeaderboardResponseIncludesPerGameTypeBuckets() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            String u1 = "lb_u1_" + Instant.now().toEpochMilli();
            String u2 = "lb_u2_" + Instant.now().toEpochMilli();
            String u3 = "lb_u3_" + Instant.now().toEpochMilli();
            HttpResponse<String> r1 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + u1 + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> r2 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + u2 + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> r3 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + u3 + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, r1.statusCode());
            assertEquals(200, r2.statusCode());
            assertEquals(200, r3.statusCode());
            String c1 = r1.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String c2 = r2.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String c3 = r3.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            String room1 = extract(client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":600,\"isPublic\":false}", c1), HttpResponse.BodyHandlers.ofString()).body(), "roomId");
            client.send(postRequest(port, "/online/api/rooms/" + room1 + "/join",
                "{\"roomId\":\"" + room1 + "\"}", c2), HttpResponse.BodyHandlers.ofString());
            client.send(postRequest(port, "/online/api/rooms/" + room1 + "/ready", "{\"ready\":true}", c1), HttpResponse.BodyHandlers.ofString());
            client.send(postRequest(port, "/online/api/rooms/" + room1 + "/ready", "{\"ready\":true}", c2), HttpResponse.BodyHandlers.ofString());
            String game1 = extract(client.send(getRequest(port, "/online/api/rooms/" + room1, c1), HttpResponse.BodyHandlers.ofString()).body(), "gameId");
            client.send(postRequest(port, "/online/api/games/" + game1 + "/resign", "{}", c2), HttpResponse.BodyHandlers.ofString());

            String room2 = extract(client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"GOMOKU\",\"initialTimeSeconds\":600,\"isPublic\":false}", c2), HttpResponse.BodyHandlers.ofString()).body(), "roomId");
            client.send(postRequest(port, "/online/api/rooms/" + room2 + "/join",
                "{\"roomId\":\"" + room2 + "\"}", c3), HttpResponse.BodyHandlers.ofString());
            client.send(postRequest(port, "/online/api/rooms/" + room2 + "/ready", "{\"ready\":true}", c2), HttpResponse.BodyHandlers.ofString());
            client.send(postRequest(port, "/online/api/rooms/" + room2 + "/ready", "{\"ready\":true}", c3), HttpResponse.BodyHandlers.ofString());
            String game2 = extract(client.send(getRequest(port, "/online/api/rooms/" + room2, c2), HttpResponse.BodyHandlers.ofString()).body(), "gameId");
            client.send(postRequest(port, "/online/api/games/" + game2 + "/resign", "{}", c3), HttpResponse.BodyHandlers.ofString());

            HttpResponse<String> community = client.send(getRequest(port, "/online/api/community/leaderboard", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, community.statusCode());
            assertTrue(community.body().contains("\"byGameType\""));
            assertTrue(community.body().contains("\"XIANGQI\""));
            assertTrue(community.body().contains("\"GOMOKU\""));
            assertTrue(community.body().contains("\"gameType\":\"XIANGQI\""));
            assertTrue(community.body().contains("\"gameType\":\"GOMOKU\""));
        } finally {
            server.stop();
        }
    }

    @Test
    void lobbySearchFindsMatchingPublicRoomsAndPlayers() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            String hostName = "SearchHost_" + Instant.now().toEpochMilli();
            String guestName = "RiverGuest_" + Instant.now().toEpochMilli();
            HttpResponse<String> host = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + hostName + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> guest = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + guestName + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, host.statusCode());
            assertEquals(200, guest.statusCode());
            String hostCookie = host.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String guestCookie = guest.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            HttpResponse<String> created = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":600,\"isPublic\":true}", hostCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, created.statusCode());
            String roomCode = extract(created.body(), "roomCode");
            String roomId = extract(created.body(), "roomId");
            assertTrue(!roomCode.isEmpty());

            HttpResponse<String> joined = client.send(postRequest(port, "/online/api/rooms/" + roomId + "/join", "{}", guestCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, joined.statusCode());

            HttpResponse<String> searchByCode = client.send(getRequest(port, "/online/api/lobby/search?q=" + roomCode, ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> searchByUser = client.send(getRequest(port, "/online/api/lobby/search?q=riverguest", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> empty = client.send(getRequest(port, "/online/api/lobby/search?q=", ""), HttpResponse.BodyHandlers.ofString());

            assertEquals(200, searchByCode.statusCode());
            assertTrue(searchByCode.body().contains("\"rooms\""));
            assertTrue(searchByCode.body().contains("\"roomCode\":\"" + roomCode + "\""));
            assertTrue(searchByCode.body().contains("\"hostUsername\":\"" + hostName.toLowerCase() + "\""));

            assertEquals(200, searchByUser.statusCode());
            assertTrue(searchByUser.body().contains("\"players\""));
            assertTrue(searchByUser.body().contains("\"username\":\"" + guestName.toLowerCase() + "\""));
            assertTrue(searchByUser.body().contains("\"guestUsername\":\"" + guestName.toLowerCase() + "\""));

            assertEquals(200, empty.statusCode());
            assertTrue(empty.body().contains("\"rooms\":[]"));
            assertTrue(empty.body().contains("\"players\":[]"));
        } finally {
            server.stop();
        }
    }

    @Test
    void quickMatchCreatesWaitingRoomThenMatchesSecondPlayerIntoGame() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            HttpResponse<String> guestQuickMatch = client.send(postRequest(port, "/online/api/rooms/quick-match",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":300}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, guestQuickMatch.statusCode());

            String u1 = "qm_u1_" + Instant.now().toEpochMilli();
            String u2 = "qm_u2_" + Instant.now().toEpochMilli();
            HttpResponse<String> r1 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + u1 + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> r2 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + u2 + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, r1.statusCode());
            assertEquals(200, r2.statusCode());
            String c1 = r1.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String c2 = r2.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            HttpResponse<String> first = client.send(postRequest(port, "/online/api/rooms/quick-match",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":300}", c1), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, first.statusCode());
            assertTrue(first.body().contains("\"matched\":false"));
            assertTrue(first.body().contains("\"isPublic\":true"));
            assertTrue(first.body().contains("\"hostReady\":true"));
            assertTrue(first.body().contains("\"guest\":null"));
            String roomId = extract(first.body(), "roomId");
            assertTrue(!roomId.isEmpty());

            HttpResponse<String> second = client.send(postRequest(port, "/online/api/rooms/quick-match",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":300}", c2), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, second.statusCode());
            assertTrue(second.body().contains("\"matched\":true"));
            assertTrue(second.body().contains("\"roomId\":\"" + roomId + "\""));
            // Ready flags are consumed when an episode starts so the next episode
            // always requires a fresh confirmation from both players.
            assertTrue(second.body().contains("\"guestReady\":false"));
            assertTrue(second.body().contains("\"status\":\"PLAYING\""));
            assertTrue(second.body().contains("\"game\""));
            String gameId = extract(second.body(), "gameId");
            assertTrue(!gameId.isEmpty());

            HttpResponse<String> room = client.send(getRequest(port, "/online/api/rooms/" + roomId, c1), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, room.statusCode());
            assertTrue(room.body().contains("\"gameId\":\"" + gameId + "\""));
        } finally {
            server.stop();
        }
    }

    @Test
    void bootstrapIncludesPerGameTypeStatsAndRecentGameTimes() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            String u1 = "boot_u1_" + Instant.now().toEpochMilli();
            String u2 = "boot_u2_" + Instant.now().toEpochMilli();
            HttpResponse<String> r1 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + u1 + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> r2 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + u2 + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, r1.statusCode());
            assertEquals(200, r2.statusCode());
            String c1 = r1.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String c2 = r2.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            HttpResponse<String> created = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"GOMOKU\",\"initialTimeSeconds\":600,\"isPublic\":true}", c1), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, created.statusCode());
            String roomCode = extract(created.body(), "roomCode");
            String roomId = extract(created.body(), "roomId");
            assertTrue(!roomCode.isEmpty());
            assertTrue(!roomId.isEmpty());

            HttpResponse<String> joined = client.send(postRequest(port, "/online/api/rooms/" + roomId + "/join", "{}", c2), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, joined.statusCode());
            client.send(postRequest(port, "/online/api/rooms/" + roomId + "/ready", "{\"ready\":true}", c1), HttpResponse.BodyHandlers.ofString());
            client.send(postRequest(port, "/online/api/rooms/" + roomId + "/ready", "{\"ready\":true}", c2), HttpResponse.BodyHandlers.ofString());
            String gameId = extract(client.send(getRequest(port, "/online/api/rooms/" + roomId, c1), HttpResponse.BodyHandlers.ofString()).body(), "gameId");
            assertTrue(!gameId.isEmpty());
            client.send(postRequest(port, "/online/api/games/" + gameId + "/resign", "{}", c2), HttpResponse.BodyHandlers.ofString());

            HttpResponse<String> bootstrap = client.send(getRequest(port, "/online/api/site/bootstrap", ""), HttpResponse.BodyHandlers.ofString());

            assertEquals(200, bootstrap.statusCode());
            assertTrue(bootstrap.body().contains("\"gameStats\""));
            assertTrue(bootstrap.body().contains("\"GOMOKU\""));
            assertTrue(bootstrap.body().contains("\"activePublicRooms\""));
            assertTrue(bootstrap.body().contains("\"startedAt\""));
            assertTrue(bootstrap.body().contains("\"updatedAt\""));
        } finally {
            server.stop();
        }
    }

    @Test
    void profileDashboardAggregatesNotificationsAchievementsAndPreferences() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String username = "dash_" + Instant.now().toEpochMilli();

            HttpResponse<String> guest = client.send(getRequest(port, "/online/api/profile/dashboard", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, guest.statusCode());
            assertEquals(401, client.send(getRequest(port, "/online/api/profile/records", ""), HttpResponse.BodyHandlers.ofString()).statusCode());

            HttpResponse<String> register = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + username + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, register.statusCode());
            String authCookie = register.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            client.send(postRequest(port, "/online/api/profile/preferences",
                "{\"soundEnabled\":false,\"boardTheme\":\"ink\",\"boardFlipped\":true}", authCookie), HttpResponse.BodyHandlers.ofString());
            client.send(postRequest(port, "/online/api/learn/tutorials/tutorial-001/complete", "{}", authCookie), HttpResponse.BodyHandlers.ofString());
            client.send(postRequest(port, "/online/api/learn/puzzles/puzzle-001/complete", "{}", authCookie), HttpResponse.BodyHandlers.ofString());

            HttpResponse<String> created = client.send(postRequest(port, "/online/api/learn/practice-games",
                "{\"gameType\":\"XIANGQI\",\"difficulty\":\"EASY\",\"humanFirst\":true,\"preferredEngine\":\"BUILTIN\"}", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, created.statusCode());
            String gameId = extract(created.body(), "gameId");
            assertTrue(!gameId.isEmpty());
            client.send(postRequest(port, "/online/api/learn/practice-games/" + gameId + "/resign", "{}", authCookie), HttpResponse.BodyHandlers.ofString());

            HttpResponse<String> dashboard = client.send(getRequest(port, "/online/api/profile/dashboard", authCookie), HttpResponse.BodyHandlers.ofString());

            assertEquals(200, dashboard.statusCode());
            assertTrue(dashboard.body().contains("\"preferences\""));
            assertTrue(dashboard.body().contains("\"learnProgress\""));
            assertTrue(dashboard.body().contains("\"achievements\""));
            assertTrue(dashboard.body().contains("\"notifications\""));
            assertTrue(dashboard.body().contains("\"path\":\"me/settings\""));
            assertTrue(dashboard.body().contains("\"path\":\"me/study\""));
            assertTrue(dashboard.body().contains("\"path\":\"analysis/" + gameId + "\""));
            assertTrue(dashboard.body().contains("\"boardTheme\":\"ink\""));
            assertTrue(dashboard.body().contains("\"earned\":true"));
            HttpResponse<String> records = client.send(getRequest(port,
                "/online/api/profile/records?gameType=XIANGQI&sort=desc&offset=0&limit=1", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, records.statusCode());
            assertTrue(records.body().contains("\"gameId\":\"" + gameId + "\""));
            assertTrue(records.body().contains("\"hasMore\":false"));
            assertEquals(400, client.send(getRequest(port,
                "/online/api/profile/records?gameType=UNKNOWN", authCookie), HttpResponse.BodyHandlers.ofString()).statusCode());
        } finally {
            server.stop();
        }
    }

    @Test
    void createRoomRequiresGameTypeWithReadableError() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String username = "room_" + Instant.now().toEpochMilli();
            String registerBody = "{\"username\":\"" + username + "\",\"password\":\"Passw0rd123!\"}";
            HttpResponse<String> register = client.send(postRequest(port, "/online/api/auth/register", registerBody, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, register.statusCode());
            String authCookie = register.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            HttpResponse<String> missing = client.send(postRequest(port, "/online/api/rooms", "{}", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(400, missing.statusCode());
            assertTrue(missing.body().contains("gameType is required"));
            assertTrue(!missing.body().contains("No enum constant"));

            HttpResponse<String> unsupported = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"BAD_TYPE\",\"isPublic\":false}", authCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(400, unsupported.statusCode());
            assertTrue(unsupported.body().contains("unsupported gameType: BAD_TYPE"));
        } finally {
            server.stop();
        }
    }

    @Test
    void servesAudioAssetsWithoutCorruptingBinaryBytes() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            HttpResponse<byte[]> audio = client.send(request(port, "/assets/audio/move.wav"), HttpResponse.BodyHandlers.ofByteArray());
            byte[] expected;
            try (InputStream input = PublicSiteServerTest.class.getResourceAsStream("/audio/move.wav")) {
                assertNotNull(input);
                expected = input.readAllBytes();
            }

            assertEquals(200, audio.statusCode());
            assertEquals("audio/wav", audio.headers().firstValue("Content-Type").orElse(""));
            assertArrayEquals(expected, audio.body());
        } finally {
            server.stop();
        }
    }

    @Test
    void roomHostCanCloseWaitingRoomThroughPublicApi() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String suffix = String.valueOf(Instant.now().toEpochMilli());
            HttpResponse<String> host = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"close_host_" + suffix + "\",\"password\":\"Password123!\"}", ""),
                HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> guest = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"close_guest_" + suffix + "\",\"password\":\"Password123!\"}", ""),
                HttpResponse.BodyHandlers.ofString());
            String hostCookie = host.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String guestCookie = guest.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            HttpResponse<String> created = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":600,\"isPublic\":true}", hostCookie),
                HttpResponse.BodyHandlers.ofString());
            String roomId = extract(created.body(), "roomId");

            HttpResponse<String> denied = client.send(deleteRequest(port, "/online/api/rooms/" + roomId, guestCookie),
                HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> closed = client.send(deleteRequest(port, "/online/api/rooms/" + roomId, hostCookie),
                HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> missing = client.send(getRequest(port, "/online/api/rooms/" + roomId, hostCookie),
                HttpResponse.BodyHandlers.ofString());

            assertEquals(403, denied.statusCode());
            assertEquals(200, closed.statusCode());
            assertTrue(closed.body().contains("\"closed\":true"));
            assertEquals(404, missing.statusCode());
        } finally {
            server.stop();
        }
    }

    @Test
    void guestLobbyWebSocketReceivesOnlyPublicRoomLifecycleUpdates() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        WebSocket socket = null;
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            BlockingQueue<String> messages = new LinkedBlockingQueue<String>();
            socket = client.newWebSocketBuilder()
                .buildAsync(URI.create("ws://127.0.0.1:" + port + "/online/ws"), new WebSocket.Listener() {
                    @Override
                    public void onOpen(WebSocket webSocket) {
                        webSocket.request(1);
                    }

                    @Override
                    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
                        messages.offer(data.toString());
                        webSocket.request(1);
                        return CompletableFuture.completedFuture(null);
                    }
                }).get(5, TimeUnit.SECONDS);
            socket.sendText("{\"type\":\"subscribe_lobby\"}", true).join();

            String initial = messages.poll(5, TimeUnit.SECONDS);
            assertNotNull(initial);
            assertTrue(initial.contains("\"type\":\"lobby\""));
            assertTrue(initial.contains("\"rooms\":[]"));

            String suffix = String.valueOf(Instant.now().toEpochMilli());
            HttpResponse<String> privateHost = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"ws_private_" + suffix + "\",\"password\":\"Password123!\"}", ""),
                HttpResponse.BodyHandlers.ofString());
            String privateHostCookie = privateHost.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            HttpResponse<String> privateRoom = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":600,\"isPublic\":false}", privateHostCookie),
                HttpResponse.BodyHandlers.ofString());
            String privateRoomId = extract(privateRoom.body(), "roomId");
            String privateUpdate = messages.poll(5, TimeUnit.SECONDS);
            assertNotNull(privateUpdate);
            assertTrue(!privateUpdate.contains(privateRoomId));

            HttpResponse<String> publicHost = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"ws_public_" + suffix + "\",\"password\":\"Password123!\"}", ""),
                HttpResponse.BodyHandlers.ofString());
            String publicHostCookie = publicHost.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            HttpResponse<String> publicRoom = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"GOMOKU\",\"initialTimeSeconds\":300,\"isPublic\":true}", publicHostCookie),
                HttpResponse.BodyHandlers.ofString());
            String publicRoomId = extract(publicRoom.body(), "roomId");
            String createdUpdate = messages.poll(5, TimeUnit.SECONDS);
            assertNotNull(createdUpdate);
            assertTrue(createdUpdate.contains(publicRoomId));

            client.send(deleteRequest(port, "/online/api/rooms/" + publicRoomId, publicHostCookie),
                HttpResponse.BodyHandlers.ofString());
            String closedUpdate = messages.poll(5, TimeUnit.SECONDS);
            assertNotNull(closedUpdate);
            assertTrue(!closedUpdate.contains(publicRoomId));
        } finally {
            if (socket != null) {
                socket.sendClose(WebSocket.NORMAL_CLOSURE, "done").join();
            }
            server.stop();
        }
    }

    private HttpRequest request(int port, String path) {
        return getRequest(port, path, "");
    }

    @Test
    void meEndpointReturns401AuthRequiredForAnonAndUserInfoForLoggedIn() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            // BE-01：未登录 /me 不再 200+null，改为 401 + code=AUTH_REQUIRED。
            HttpResponse<String> anonOnline = client.send(getRequest(port, "/online/api/auth/me", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> anonLegacy = client.send(getRequest(port, "/api/auth/me", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, anonOnline.statusCode());
            assertEquals(401, anonLegacy.statusCode());
            assertTrue(anonOnline.body().contains("\"code\":\"AUTH_REQUIRED\""));
            assertTrue(!anonOnline.body().contains("null"));

            String uname = "me_" + Instant.now().toEpochMilli();
            HttpResponse<String> reg = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + uname + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, reg.statusCode());
            String cookie = reg.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            HttpResponse<String> me = client.send(getRequest(port, "/online/api/auth/me", cookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, me.statusCode());
            assertTrue(me.body().contains(uname));
        } finally {
            server.stop();
        }
    }

    @Test
    void roomAndGameMissingReturn404WithCodeNotFoundAndPrivateOverage403() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String suffix = String.valueOf(Instant.now().toEpochMilli());

            HttpResponse<String> hostReg = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"bi_host_" + suffix + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> guestReg = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"bi_guest_" + suffix + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, hostReg.statusCode());
            assertEquals(200, guestReg.statusCode());
            String hostCookie = hostReg.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String guestCookie = guestReg.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            // 不存在 room -> 404 + NOT_FOUND。
            HttpResponse<String> missingRoom = client.send(getRequest(port, "/online/api/rooms/never-a-room-" + suffix, hostCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(404, missingRoom.statusCode());
            assertTrue(missingRoom.body().contains("\"code\":\"NOT_FOUND\""));

            // 私房非成员 -> 403 + FORBIDDEN。
            HttpResponse<String> created = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":600,\"isPublic\":false}", hostCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, created.statusCode());
            String roomId = extract(created.body(), "roomId");
            HttpResponse<String> outsider = client.send(getRequest(port, "/online/api/rooms/" + roomId, guestCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(403, outsider.statusCode());
            assertTrue(outsider.body().contains("\"code\":\"FORBIDDEN\""));
        } finally {
            server.stop();
        }
    }

    @Test
    void loginFailureMapsToChineseAndSecurityHeadersPresent() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            // BE-01：登录失败不吐内部英文 invalid credentials。
            HttpResponse<String> badLogin = client.send(postRequest(port, "/online/api/auth/login",
                "{\"username\":\"nobody\",\"password\":\"WrongPass99\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, badLogin.statusCode());
            assertTrue(badLogin.body().contains("\"code\":\"INVALID_CREDENTIALS\""));
            assertTrue(badLogin.body().contains("用户名或密码不正确"));
            assertTrue(!badLogin.body().contains("invalid credentials"));

            // BE-02：安全响应头基线在页面可见。
            HttpResponse<String> page = client.send(request(port, "/online/"), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, page.statusCode());
            assertEquals("nosniff", page.headers().firstValue("X-Content-Type-Options").orElse(""));
            assertEquals("SAMEORIGIN", page.headers().firstValue("X-Frame-Options").orElse(""));
            assertEquals("strict-origin-when-cross-origin", page.headers().firstValue("Referrer-Policy").orElse(""));
            assertEquals("text/html; charset=UTF-8", page.headers().firstValue("Content-Type").orElse(""));
        } finally {
            server.stop();
        }
    }

    @Test
    void onlineTrailingSlashServesIndexAndRegisterSetsSameSiteCookie() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            // BE-06：裸 /online/（尾斜杠）返回 200 index。
            HttpResponse<String> onlineSlash = client.send(request(port, "/online/"), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> onlineHead = client.send(headRequest(port, "/online/"), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, onlineSlash.statusCode());
            assertTrue(onlineSlash.body().contains("/online/assets/site/app.js"));
            assertEquals(200, onlineHead.statusCode());

            // BE-02：Set-Cookie 含 HttpOnly 与 SameSite。
            String uname = "cookie_" + Instant.now().toEpochMilli();
            HttpResponse<String> reg = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + uname + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, reg.statusCode());
            String setCookie = reg.headers().firstValue("Set-Cookie").orElse("");
            assertTrue(setCookie.contains("HttpOnly"));
            // Undertow 渲染 SameSite 的大小写可能随版本变化，按大小写不敏感校验。
            assertTrue(setCookie.toLowerCase().contains("samesite=lax"));
        } finally {
            server.stop();
        }
    }

    @Test
    void lobbySearchDoesNotExposeFullInternalUserUuid() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String name = "mask" + Instant.now().toEpochMilli();
            HttpResponse<String> reg = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"" + name + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, reg.statusCode());

            HttpResponse<String> search = client.send(getRequest(port, "/online/api/lobby/search?q=" + name, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, search.statusCode());
            assertTrue(search.body().contains("\"publicId\":\"u_"));
            assertTrue(!search.body().contains("\"id\":\""));
        } finally {
            server.stop();
        }
    }

    @Test
    void invalidRegisterReturnsChineseErrorBodyAndWeakPasswordRejected() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();

            // BE-03/04：弱密码/非法用户名返回中文错误体（code=BAD_REQUEST）。
            HttpResponse<String> weak = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"validuser\",\"password\":\"onlyletters\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(400, weak.statusCode());
            assertTrue(weak.body().contains("密码需同时包含字母和数字"));
            assertTrue(weak.body().contains("\"code\":\"BAD_REQUEST\""));

            HttpResponse<String> badName = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"ab\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(400, badName.statusCode());
            assertTrue(badName.body().contains("用户名长度需在 3 到 32 个字符之间"));
        } finally {
            server.stop();
        }
    }

    @Test
    void readOnlyRoomSnapshotRequiresLoginAndRespectsVisibility() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String suffix = String.valueOf(Instant.now().toEpochMilli());

            HttpResponse<String> hostReg = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"ro_host_" + suffix + "\",\"password\":\"Password123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> guestReg = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"ro_guest_" + suffix + "\",\"password\":\"Password123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, hostReg.statusCode());
            assertEquals(200, guestReg.statusCode());
            String hostCookie = hostReg.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String guestCookie = guestReg.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            // 未登录读取任意房间 -> 401。
            HttpResponse<String> anonRooms = client.send(getRequest(port, "/online/api/rooms/not-a-uuid", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, anonRooms.statusCode());

            // 私房：创建者登录可读，外人登录 403，未登录 401。
            HttpResponse<String> privateCreate = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":600,\"isPublic\":false}", hostCookie), HttpResponse.BodyHandlers.ofString());
            String privateRoomId = extract(privateCreate.body(), "roomId");
            assertTrue(!privateRoomId.isEmpty());

            HttpResponse<String> anonRoom = client.send(getRequest(port, "/online/api/rooms/" + privateRoomId, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, anonRoom.statusCode());
            HttpResponse<String> outsiderRoom = client.send(getRequest(port, "/online/api/rooms/" + privateRoomId, guestCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(403, outsiderRoom.statusCode());
            HttpResponse<String> ownerRoom = client.send(getRequest(port, "/online/api/rooms/" + privateRoomId, hostCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, ownerRoom.statusCode());
            assertTrue(ownerRoom.body().contains("\"roomId\":\"" + privateRoomId + "\""));

            // 公房：任意登录用户可读，未登录 401。
            HttpResponse<String> publicCreate = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"GOMOKU\",\"initialTimeSeconds\":300,\"isPublic\":true}", hostCookie), HttpResponse.BodyHandlers.ofString());
            String publicRoomId = extract(publicCreate.body(), "roomId");
            assertTrue(!publicRoomId.isEmpty());
            HttpResponse<String> anonPublic = client.send(getRequest(port, "/online/api/rooms/" + publicRoomId, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, anonPublic.statusCode());
            HttpResponse<String> loggedPublic = client.send(getRequest(port, "/online/api/rooms/" + publicRoomId, guestCookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, loggedPublic.statusCode());
        } finally {
            server.stop();
        }
    }

    @Test
    public void readOnlyGameByIdRequiresLoginAndParticipantScope() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String suffix = String.valueOf(Instant.now().toEpochMilli());

            HttpResponse<String> r1 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"g_host_" + suffix + "\",\"password\":\"Password123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> r2 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"g_guest_" + suffix + "\",\"password\":\"Password123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> r3 = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"g_out_" + suffix + "\",\"password\":\"Password123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, r3.statusCode());
            String c1 = r1.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String c2 = r2.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];
            String c3 = r3.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            // 未登录读取任意对局 -> 401。
            HttpResponse<String> anon = client.send(getRequest(port, "/online/api/games/not-a-uuid", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, anon.statusCode());

            // 私房对局：参与者可读，外人 403。
            HttpResponse<String> created = client.send(postRequest(port, "/online/api/rooms",
                "{\"gameType\":\"XIANGQI\",\"initialTimeSeconds\":600,\"isPublic\":false}", c1), HttpResponse.BodyHandlers.ofString());
            String roomId = extract(created.body(), "roomId");
            client.send(postRequest(port, "/online/api/rooms/" + roomId + "/join", "{}", c2), HttpResponse.BodyHandlers.ofString());
            client.send(postRequest(port, "/online/api/rooms/" + roomId + "/ready", "{\"ready\":true}", c1), HttpResponse.BodyHandlers.ofString());
            HttpResponse<String> ready2 = client.send(postRequest(port, "/online/api/rooms/" + roomId + "/ready", "{\"ready\":true}", c2), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, ready2.statusCode());
            String gameId = extract(ready2.body(), "gameId");
            assertTrue(!gameId.isEmpty());

            HttpResponse<String> anonGame = client.send(getRequest(port, "/online/api/games/" + gameId, ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(401, anonGame.statusCode());
            HttpResponse<String> outsiderGame = client.send(getRequest(port, "/online/api/games/" + gameId, c3), HttpResponse.BodyHandlers.ofString());
            assertEquals(403, outsiderGame.statusCode());
            HttpResponse<String> participantGame = client.send(getRequest(port, "/online/api/games/" + gameId, c2), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, participantGame.statusCode());
            assertTrue(participantGame.body().contains("\"gameId\":\"" + gameId + "\""));

            // 不存在对局：登录后 404。
            HttpResponse<String> missing = client.send(getRequest(port, "/online/api/games/never-a-game", c1), HttpResponse.BodyHandlers.ofString());
            assertEquals(404, missing.statusCode());
        } finally {
            server.stop();
        }
    }

    @Test
    public void reconnectedLobbyWebSocketReceivesHeartbeatPing() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        WebSocket socket = null;
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            BlockingQueue<String> messages = new LinkedBlockingQueue<String>();
            socket = client.newWebSocketBuilder()
                .buildAsync(URI.create("ws://127.0.0.1:" + port + "/online/ws"), new WebSocket.Listener() {
                    @Override
                    public void onOpen(WebSocket webSocket) {
                        webSocket.request(1);
                    }

                    @Override
                    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
                        messages.offer(data.toString());
                        webSocket.request(1);
                        return CompletableFuture.completedFuture(null);
                    }
                }).get(5, TimeUnit.SECONDS);
            socket.sendText("{\"type\":\"subscribe_lobby\"}", true).join();

            // 初次订阅即获得最新 lobby 快照。
            String initial = messages.poll(5, TimeUnit.SECONDS);
            assertNotNull(initial);
            assertTrue(initial.contains("\"type\":\"lobby\""));

            // 服务端周期心跳（type=ping），接到即代表连接与订阅活性被维持。
            assertTrue(messages.poll(40, TimeUnit.SECONDS).contains("\"type\":\"ping\""));
        } finally {
            if (socket != null) {
                socket.sendClose(WebSocket.NORMAL_CLOSURE, "done").join();
            }
            server.stop();
        }
    }


    @Test
    void legacyAudioAssetsReturn200() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        server.start("127.0.0.1", port);
        try {
            HttpClient client = HttpClient.newHttpClient();
            for (String path : new String[]{
                "/assets/audio/move.wav",
                "/assets/audio/capture.wav",
                "/assets/audio/check.wav",
                "/assets/audio/mate.wav"
            }) {
                HttpResponse<byte[]> resp = client.send(getRequest(port, path, ""), HttpResponse.BodyHandlers.ofByteArray());
                assertEquals(200, resp.statusCode(), "Expected 200 for " + path);
                assertTrue(resp.body().length > 0, "Expected non-empty body for " + path);
            }
        } finally {
            server.stop();
        }
    }

    @Test
    void xiangqiSpecialRuleErrorsAndCheckmateStateFlowThroughPublicHttpApis() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String suffix = String.valueOf(Instant.now().toEpochMilli());
            HttpResponse<String> reg = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"xq_http_" + suffix + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, reg.statusCode());
            String cookie = reg.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            // Practice game with checkmate FEN and special rule checks
            String fen = "4k4/1R7/R8/9/9/4p4/9/4p4/4N4/4K4 w - - 0 1";
            HttpResponse<String> created = client.send(postRequest(port, "/online/api/learn/practice-games",
                "{\"gameType\":\"XIANGQI\",\"difficulty\":\"EASY\",\"humanFirst\":true,\"preferredEngine\":\"BUILTIN\",\"initialFen\":\"" + fen + "\"}",
                cookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, created.statusCode());
            String gameId = extract(created.body(), "gameId");

            // Red knight at (8,4) blocked by black pawn at (7,3) -> moving to (6,3) triggers 蹩马腿
            HttpResponse<String> blockedHorse = client.send(postRequest(port, "/online/api/learn/practice-games/" + gameId + "/move",
                "{\"fromRow\":8,\"fromCol\":4,\"toRow\":6,\"toCol\":3}", cookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(400, blockedHorse.statusCode());
            assertTrue(blockedHorse.body().contains("蹩马腿"), blockedHorse.body());

            // Deliver checkmate: Red rook (2,0) -> (0,0)
            HttpResponse<String> mate = client.send(postRequest(port, "/online/api/learn/practice-games/" + gameId + "/move",
                "{\"fromRow\":2,\"fromCol\":0,\"toRow\":0,\"toCol\":0}", cookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, mate.statusCode());
            assertTrue(mate.body().contains("\"status\":\"FINISHED\""), mate.body());
            assertTrue(mate.body().contains("\"winnerSide\":\"RED\""), mate.body());
            assertTrue(mate.body().contains("\"terminationReason\":\"CHECKMATE\""), mate.body());
            assertTrue(mate.body().contains("\"checkTactic\":\"绝杀\""), mate.body());
        } finally {
            server.stop();
        }
    }

    @Test
    void finishedXiangqiEndgameAnalysisApiReturnsInitialFenAndEndgameBoards() throws Exception {
        OnlineStore store = newStore();
        PublicSiteServer server = new PublicSiteServer(store);
        int port = findFreePort();
        String endgameFen = "3k5/4R4/9/9/9/9/9/9/R8/4K4 w - - 0 1";
        try {
            server.start("127.0.0.1", port);
            HttpClient client = HttpClient.newHttpClient();
            String suffix = String.valueOf(Instant.now().toEpochMilli());
            HttpResponse<String> reg = client.send(postRequest(port, "/online/api/auth/register",
                "{\"username\":\"endgame_api_" + suffix + "\",\"password\":\"Passw0rd123!\"}", ""), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, reg.statusCode());
            String cookie = reg.headers().firstValue("Set-Cookie").orElse("").split(";", 2)[0];

            HttpResponse<String> created = client.send(postRequest(port, "/online/api/learn/practice-games",
                "{\"gameType\":\"XIANGQI\",\"difficulty\":\"EASY\",\"humanFirst\":true,\"preferredEngine\":\"BUILTIN\",\"initialFen\":\"" + endgameFen + "\"}", cookie),
                HttpResponse.BodyHandlers.ofString());
            assertEquals(200, created.statusCode());
            String gameId = extract(created.body(), "gameId");

            // Red rook (8,0) -> (0,0) checkmate
            HttpResponse<String> mate = client.send(postRequest(port, "/online/api/learn/practice-games/" + gameId + "/move",
                "{\"fromRow\":8,\"fromCol\":0,\"toRow\":0,\"toCol\":0}", cookie), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, mate.statusCode());
            assertTrue(mate.body().contains("\"status\":\"FINISHED\""), mate.body());

            HttpResponse<String> analysis = client.send(getRequest(port, "/online/api/games/" + gameId + "/analysis", cookie),
                HttpResponse.BodyHandlers.ofString());
            assertEquals(200, analysis.statusCode());
            assertTrue(analysis.body().contains("\"initialFen\":\"" + endgameFen + "\""), analysis.body());
            com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
            com.fasterxml.jackson.databind.JsonNode root = mapper.readTree(analysis.body());
            com.fasterxml.jackson.databind.JsonNode historyBoards = root.get("historyBoards");
            assertEquals(2, historyBoards.size());
            assertEquals(4, countNonEmptyJsonCells(historyBoards.get(0)));
            assertEquals(4, countNonEmptyJsonCells(historyBoards.get(1)));
            assertEquals(root.get("board"), historyBoards.get(1));
        } finally {
            server.stop();
        }
    }

    private int countNonEmptyJsonCells(com.fasterxml.jackson.databind.JsonNode boardNode) {
        int count = 0;
        for (com.fasterxml.jackson.databind.JsonNode row : boardNode) {
            for (com.fasterxml.jackson.databind.JsonNode cell : row) {
                if (cell != null && cell.isTextual() && !cell.asText().isEmpty()) {
                    count++;
                }
            }
        }
        return count;
    }

    private HttpRequest headRequest(int port, String path) {
        return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
            .method("HEAD", HttpRequest.BodyPublishers.noBody())
            .build();
    }

    private HttpRequest getRequest(int port, String path, String cookie) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).GET();
        if (cookie != null && !cookie.isEmpty()) {
            builder.header("Cookie", cookie);
        }
        return builder.build();
    }

    private HttpRequest postRequest(int port, String path, String body, String cookie) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body == null ? "" : body));
        if (cookie != null && !cookie.isEmpty()) {
            builder.header("Cookie", cookie);
        }
        return builder.build();
    }

    private HttpRequest deleteRequest(int port, String path, String cookie) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
            .DELETE();
        if (cookie != null && !cookie.isEmpty()) {
            builder.header("Cookie", cookie);
        }
        return builder.build();
    }

    private String extract(String json, String field) {
        String key = "\"" + field + "\":\"";
        int start = json.indexOf(key);
        if (start < 0) {
            return "";
        }
        int from = start + key.length();
        int end = json.indexOf('"', from);
        if (end < 0) {
            return "";
        }
        return json.substring(from, end);
    }

    private int findFreePort() throws IOException {
        try (ServerSocket socket = new ServerSocket(0)) {
            return socket.getLocalPort();
        }
    }

    private OnlineStore newStore() throws Exception {
        OnlineStore store = newUninitializedStore();
        store.initSchema();
        return store;
    }

    private OnlineStore newUninitializedStore() {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        dataSource.setUser("sa");
        return new OnlineStore(dataSource);
    }
}
