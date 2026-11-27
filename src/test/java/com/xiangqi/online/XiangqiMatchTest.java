package com.xiangqi.online;

import com.xiangqi.online.game.MatchEvent;
import com.xiangqi.online.game.MatchPlayer;
import com.xiangqi.online.game.PlayerSide;
import com.xiangqi.online.game.XiangqiMatch;
import com.xiangqi.online.game.XiangqiMoveInput;
import com.xiangqi.model.Board;
import com.xiangqi.model.Piece;
import com.xiangqi.model.PieceColor;
import com.xiangqi.model.PieceType;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class XiangqiMatchTest {

    @Test
    void legalMoveAdvancesTurnAndIllegalMoveIsRejected() {
        XiangqiMatch match = new XiangqiMatch(
            new MatchPlayer("u-red", "red", PlayerSide.RED),
            new MatchPlayer("u-black", "black", PlayerSide.BLACK)
        );

        MatchEvent accepted = match.applyMove("u-red", new XiangqiMoveInput(6, 0, 5, 0));
        MatchEvent rejected = match.applyMove("u-red", new XiangqiMoveInput(6, 2, 5, 2));

        assertTrue(accepted.accepted());
        assertEquals(PlayerSide.BLACK, match.currentTurn());
        assertEquals("卒", match.board()[5][0]);
        assertFalse(rejected.accepted());
        assertEquals("not your turn", rejected.message());
    }

    @Test
    void exposesTheSideThatIsCurrentlyInCheck() {
        Board board = new Board();
        for (int row = 0; row < Board.ROWS; row++) {
            for (int col = 0; col < Board.COLS; col++) {
                board.setPiece(row, col, null);
            }
        }
        board.setPiece(0, 4, new Piece(PieceType.JIANG, PieceColor.BLACK, 0, 4));
        board.setPiece(9, 4, new Piece(PieceType.SHUAI, PieceColor.RED, 9, 4));
        board.setPiece(1, 3, new Piece(PieceType.CHE_RED, PieceColor.RED, 1, 3));
        XiangqiMatch match = new XiangqiMatch(
            new MatchPlayer("u-red", "red", PlayerSide.RED),
            new MatchPlayer("u-black", "black", PlayerSide.BLACK),
            board
        );

        MatchEvent accepted = match.applyMove("u-red", new XiangqiMoveInput(1, 3, 1, 4));

        assertTrue(accepted.accepted());
        assertEquals("BLACK", match.inCheckSide());
        assertFalse(match.checkTactic().isEmpty());
    }

    @Test
    void reportsSpecificRuleReasonsForBlockedHorseElephantRiverAndGeneralsFacing() {
        Board board = new Board();
        for (int row = 0; row < Board.ROWS; row++) {
            for (int col = 0; col < Board.COLS; col++) {
                board.setPiece(row, col, null);
            }
        }
        board.setPiece(0, 4, new Piece(PieceType.JIANG, PieceColor.BLACK, 0, 4));
        board.setPiece(9, 4, new Piece(PieceType.SHUAI, PieceColor.RED, 9, 4));
        // Red horse at (9,1) blocked by pawn at (8,1) -> moving to (7,2) triggers 蹩马腿
        board.setPiece(9, 1, new Piece(PieceType.MA_RED, PieceColor.RED, 9, 1));
        board.setPiece(8, 1, new Piece(PieceType.ZU_RED, PieceColor.RED, 8, 1));
        // Red elephant at (9,2) blocked at (8,3) -> moving to (7,4) triggers 塞象眼
        board.setPiece(9, 2, new Piece(PieceType.XIANG_RED, PieceColor.RED, 9, 2));
        board.setPiece(8, 3, new Piece(PieceType.ZU_RED, PieceColor.RED, 8, 3));
        // Red elephant at (5,2) -> moving to (3,4) triggers 象不过河
        board.setPiece(5, 2, new Piece(PieceType.XIANG_RED, PieceColor.RED, 5, 2));
        // Blocking piece between generals at (5,4); moving it off file 4 triggers 将帅照面
        board.setPiece(5, 4, new Piece(PieceType.CHE_RED, PieceColor.RED, 5, 4));

        XiangqiMatch match = new XiangqiMatch(
            new MatchPlayer("u-red", "red", PlayerSide.RED),
            new MatchPlayer("u-black", "black", PlayerSide.BLACK),
            board
        );

        MatchEvent horseBlocked = match.previewMove("u-red", new XiangqiMoveInput(9, 1, 7, 2));
        assertFalse(horseBlocked.accepted());
        assertTrue(horseBlocked.message().contains("蹩马腿"), horseBlocked.message());

        MatchEvent elephantBlocked = match.previewMove("u-red", new XiangqiMoveInput(9, 2, 7, 4));
        assertFalse(elephantBlocked.accepted());
        assertTrue(elephantBlocked.message().contains("塞象眼"), elephantBlocked.message());

        MatchEvent elephantRiver = match.previewMove("u-red", new XiangqiMoveInput(5, 2, 3, 4));
        assertFalse(elephantRiver.accepted());
        assertTrue(elephantRiver.message().contains("象不过河"), elephantRiver.message());

        MatchEvent generalsFacing = match.previewMove("u-red", new XiangqiMoveInput(5, 4, 5, 5));
        assertFalse(generalsFacing.accepted());
        assertTrue(generalsFacing.message().contains("将帅照面"), generalsFacing.message());
    }

    @Test
    void reportsCheckmateStalemateRepetitionAndBlackFirstFenMoveSides() {
        // 1. Checkmate
        Board mateBoard = new Board();
        clearBoard(mateBoard);
        mateBoard.setPiece(0, 4, new Piece(PieceType.JIANG, PieceColor.BLACK, 0, 4));
        mateBoard.setPiece(9, 4, new Piece(PieceType.SHUAI, PieceColor.RED, 9, 4));
        mateBoard.setPiece(1, 1, new Piece(PieceType.CHE_RED, PieceColor.RED, 1, 1));
        mateBoard.setPiece(2, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 2, 0));
        mateBoard.setPiece(5, 4, new Piece(PieceType.ZU, PieceColor.BLACK, 5, 4));
        XiangqiMatch mateMatch = new XiangqiMatch(
            new MatchPlayer("u-red", "red", PlayerSide.RED),
            new MatchPlayer("u-black", "black", PlayerSide.BLACK),
            mateBoard
        );
        assertTrue(mateMatch.applyMove("u-red", new XiangqiMoveInput(2, 0, 0, 0)).accepted());
        assertTrue(mateMatch.finished());
        assertEquals("RED", mateMatch.winnerSide());
        assertEquals("CHECKMATE", mateMatch.terminationReason());
        assertEquals("绝杀", mateMatch.checkTactic());
        assertTrue(mateMatch.resultText().contains("将死"));

        // 2. Stalemate (困毙)
        Board staleBoard = new Board();
        clearBoard(staleBoard);
        staleBoard.setPiece(0, 4, new Piece(PieceType.JIANG, PieceColor.BLACK, 0, 4));
        staleBoard.setPiece(9, 3, new Piece(PieceType.SHUAI, PieceColor.RED, 9, 3));
        staleBoard.setPiece(2, 5, new Piece(PieceType.CHE_RED, PieceColor.RED, 2, 5));
        staleBoard.setPiece(1, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 1, 0));
        XiangqiMatch staleMatch = new XiangqiMatch(
            new MatchPlayer("u-red", "red", PlayerSide.RED),
            new MatchPlayer("u-black", "black", PlayerSide.BLACK),
            staleBoard
        );
        assertTrue(staleMatch.applyMove("u-red", new XiangqiMoveInput(1, 0, 1, 1)).accepted());
        assertTrue(staleMatch.finished());
        assertEquals("RED", staleMatch.winnerSide());
        assertEquals("STALEMATE", staleMatch.terminationReason());
        assertEquals("", staleMatch.inCheckSide());
        assertTrue(staleMatch.resultText().contains("困毙"));

        // 3. Threefold repetition draw
        Board repBoard = new Board();
        clearBoard(repBoard);
        repBoard.setPiece(0, 4, new Piece(PieceType.JIANG, PieceColor.BLACK, 0, 4));
        repBoard.setPiece(9, 4, new Piece(PieceType.SHUAI, PieceColor.RED, 9, 4));
        repBoard.setPiece(5, 4, new Piece(PieceType.ZU, PieceColor.BLACK, 5, 4));
        repBoard.setPiece(8, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 8, 0));
        repBoard.setPiece(1, 8, new Piece(PieceType.CHE, PieceColor.BLACK, 1, 8));
        XiangqiMatch repMatch = new XiangqiMatch(
            new MatchPlayer("u-red", "red", PlayerSide.RED),
            new MatchPlayer("u-black", "black", PlayerSide.BLACK),
            repBoard
        );
        for (int i = 0; i < 2; i++) {
            assertTrue(repMatch.applyMove("u-red", new XiangqiMoveInput(8, 0, 8, 1)).accepted());
            assertTrue(repMatch.applyMove("u-black", new XiangqiMoveInput(1, 8, 1, 7)).accepted());
            assertTrue(repMatch.applyMove("u-red", new XiangqiMoveInput(8, 1, 8, 0)).accepted());
            assertTrue(repMatch.applyMove("u-black", new XiangqiMoveInput(1, 7, 1, 8)).accepted());
        }
        assertTrue(repMatch.finished());
        assertEquals("", repMatch.winnerSide());
        assertEquals("REPETITION", repMatch.terminationReason());
        assertFalse(repMatch.applyMove("u-red", new XiangqiMoveInput(8, 0, 8, 2)).accepted());

        // 4. Black-to-move initial board preserves BLACK as move #1 side
        Board blackFirst = com.xiangqi.online.practice.XiangqiFenParser.parse("4k4/9/9/9/9/4R4/9/9/9/4K4 b - - 0 1");
        XiangqiMatch blackFirstMatch = new XiangqiMatch(
            new MatchPlayer("u-red", "red", PlayerSide.RED),
            new MatchPlayer("u-black", "black", PlayerSide.BLACK),
            blackFirst
        );
        assertTrue(blackFirstMatch.applyMove("u-black", new XiangqiMoveInput(0, 4, 0, 3)).accepted());
        assertTrue(blackFirstMatch.applyMove("u-red", new XiangqiMoveInput(5, 4, 5, 3)).accepted());
        assertEquals("BLACK", blackFirstMatch.moves().get(0).get("side"));
        assertEquals("RED", blackFirstMatch.moves().get(1).get("side"));
    }

    private void clearBoard(Board board) {
        for (int row = 0; row < Board.ROWS; row++) {
            for (int col = 0; col < Board.COLS; col++) {
                board.setPiece(row, col, null);
            }
        }
    }
}
