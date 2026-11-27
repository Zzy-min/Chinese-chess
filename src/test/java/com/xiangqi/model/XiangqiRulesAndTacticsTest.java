package com.xiangqi.model;

import com.xiangqi.online.practice.XiangqiFenParser;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class XiangqiRulesAndTacticsTest {

    private Board emptyBoard(PieceColor turn) {
        Board board = new Board();
        for (int r = 0; r < Board.ROWS; r++) {
            for (int c = 0; c < Board.COLS; c++) {
                board.setPiece(r, c, null);
            }
        }
        board.setPiece(0, 4, new Piece(PieceType.JIANG, PieceColor.BLACK, 0, 4));
        board.setPiece(9, 4, new Piece(PieceType.SHUAI, PieceColor.RED, 9, 4));
        board.setCurrentTurn(turn);
        return board;
    }

    @Test
    void enforcesAllPieceAndKingSafetySpecialRulesWithChineseReasons() {
        Board board = emptyBoard(PieceColor.RED);
        // Avoid accidental flying-general between (0,4) and (9,4)
        board.setPiece(5, 4, new Piece(PieceType.ZU, PieceColor.BLACK, 5, 4));
        // Red rook at (9,0) blocked at (7,0)
        board.setPiece(9, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 9, 0));
        board.setPiece(7, 0, new Piece(PieceType.ZU_RED, PieceColor.RED, 7, 0));
        // Red cannon at (7,1), mount at (7,4) already? Put mount at (7,3) and enemy at (7,6), extra at (7,5)
        board.setPiece(7, 1, new Piece(PieceType.PAO_RED, PieceColor.RED, 7, 1));
        board.setPiece(7, 3, new Piece(PieceType.ZU_RED, PieceColor.RED, 7, 3));
        board.setPiece(7, 5, new Piece(PieceType.ZU, PieceColor.BLACK, 7, 5));
        board.setPiece(7, 6, new Piece(PieceType.ZU, PieceColor.BLACK, 7, 6));
        // Red horse at (9,1) blocked at (8,1)
        board.setPiece(9, 1, new Piece(PieceType.MA_RED, PieceColor.RED, 9, 1));
        board.setPiece(8, 1, new Piece(PieceType.ZU_RED, PieceColor.RED, 8, 1));
        // Red elephant at (9,2) blocked at (8,3), another at (5,2) near river
        board.setPiece(9, 2, new Piece(PieceType.XIANG_RED, PieceColor.RED, 9, 2));
        board.setPiece(8, 3, new Piece(PieceType.ZU_RED, PieceColor.RED, 8, 3));
        board.setPiece(5, 2, new Piece(PieceType.XIANG_RED, PieceColor.RED, 5, 2));
        // Red advisor at (9,3), Red pawn before river at (6,6), after river at (4,6)
        board.setPiece(9, 3, new Piece(PieceType.SHI_RED, PieceColor.RED, 9, 3));
        board.setPiece(6, 6, new Piece(PieceType.ZU_RED, PieceColor.RED, 6, 6));
        board.setPiece(4, 6, new Piece(PieceType.ZU_RED, PieceColor.RED, 4, 6));
        // Black rook at (6,8), Red piece at (8,8) pinning? Put black rook at (9,8) to test self-check when moving shuai or blocker
        board.setPiece(8, 4, new Piece(PieceType.CHE, PieceColor.BLACK, 8, 4)); // checking Red? Wait: let's test self-check cleanly separately.
        board.setPiece(8, 4, null);
        // Black rook on row 8 col 0 pinning nothing; put black rook at (6,3) and red advisor at (8,4)
        board.setPiece(5, 3, new Piece(PieceType.CHE, PieceColor.BLACK, 5, 3));

        assertTrue(board.getIllegalMoveReason(new Move(9, 0, 5, 0)).contains("车行不越子"));
        assertTrue(board.getIllegalMoveReason(new Move(9, 1, 7, 2)).contains("蹩马腿"));
        assertTrue(board.getIllegalMoveReason(new Move(9, 2, 7, 4)).contains("塞象眼"));
        assertTrue(board.getIllegalMoveReason(new Move(5, 2, 3, 4)).contains("象不过河"));
        assertTrue(board.getIllegalMoveReason(new Move(9, 3, 8, 2)).contains("九宫限制"));
        assertTrue(board.getIllegalMoveReason(new Move(9, 4, 9, 3)).contains("不能吃己方棋子"));
        assertTrue(board.getIllegalMoveReason(new Move(7, 1, 7, 4)).contains("炮行不越子"));
        assertTrue(board.getIllegalMoveReason(new Move(7, 1, 7, 6)).contains("炮隔山打牛"));
        assertTrue(board.getIllegalMoveReason(new Move(6, 6, 7, 6)).contains("兵卒不退"));
        assertTrue(board.getIllegalMoveReason(new Move(6, 6, 6, 7)).contains("未过河兵卒"));
        assertTrue(board.getIllegalMoveReason(new Move(4, 6, 5, 6)).contains("兵卒不退"));
        assertTrue(board.isValidMove(new Move(4, 6, 4, 7)));
        // Self-check (不能送将): move Shuai to (9,5) while Black rook on col 5 attacks (9,5)
        board.setPiece(8, 5, new Piece(PieceType.CHE, PieceColor.BLACK, 8, 5));
        assertTrue(board.getIllegalMoveReason(new Move(9, 4, 9, 5)).contains("不能送将"));
        board.setPiece(8, 5, null);
        // Legal palace forward step for general
        board.setPiece(9, 5, new Piece(PieceType.SHI_RED, PieceColor.RED, 9, 5));
        board.setPiece(9, 6, null);
        assertTrue(board.getIllegalMoveReason(new Move(9, 4, 8, 4)).isEmpty());
        // Direct flying-general capture attempt along open file
        Board facingBoard = emptyBoard(PieceColor.RED);
        assertTrue(facingBoard.getIllegalMoveReason(new Move(9, 4, 0, 4)).contains("将帅照面"));
        // Uncovering generals facing
        facingBoard.setPiece(5, 4, new Piece(PieceType.CHE_RED, PieceColor.RED, 5, 4));
        assertTrue(facingBoard.getIllegalMoveReason(new Move(5, 4, 5, 5)).contains("将帅照面"));
        // Must resolve check (必须应将)
        Board checkBoard = emptyBoard(PieceColor.RED);
        checkBoard.setPiece(5, 4, new Piece(PieceType.CHE, PieceColor.BLACK, 5, 4));
        checkBoard.setPiece(9, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 9, 0));
        assertTrue(checkBoard.isInCheck(PieceColor.RED));
        assertTrue(checkBoard.getIllegalMoveReason(new Move(9, 0, 8, 0)).contains("必须应将"));
    }

    @Test
    void detectsCheckmateAndStalemateAccurately() {
        // Checkmate: Red rooks at (0,0) and (1,1) deliver checkmate to Black general at (0,4)
        Board mateBoard = emptyBoard(PieceColor.RED);
        mateBoard.setPiece(5, 3, new Piece(PieceType.ZU, PieceColor.BLACK, 5, 3));
        mateBoard.setPiece(1, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 1, 0));
        mateBoard.setPiece(2, 1, new Piece(PieceType.CHE_RED, PieceColor.RED, 2, 1));
        mateBoard.movePiece(new Move(1, 0, 0, 0)); // Black general at (0,4) cannot stay on row 0 or move to row 1? Wait: (1,4) is open unless rook at row 1!
        mateBoard.undoMove();
        mateBoard.setPiece(1, 1, new Piece(PieceType.CHE_RED, PieceColor.RED, 1, 1));
        mateBoard.setPiece(2, 1, null);
        mateBoard.movePiece(new Move(1, 0, 0, 0));

        assertTrue(mateBoard.isCheckmate(PieceColor.BLACK));
        assertFalse(mateBoard.isStalemate(PieceColor.BLACK));
        assertTrue(mateBoard.isGameOver());
        assertEquals(PieceColor.RED, mateBoard.getWinner());
        assertTrue(mateBoard.getGameResult().contains("将死"));
        assertEquals("绝杀", TacticDetector.detect(mateBoard));

        // Stalemate (困毙): Black general at (0,4) is NOT in check, but all 3 moves (0,3), (0,5), (1,4) are illegal!
        Board stalemateBoard = emptyBoard(PieceColor.RED);
        stalemateBoard.setPiece(9, 3, new Piece(PieceType.SHUAI, PieceColor.RED, 9, 3));
        stalemateBoard.setPiece(9, 4, null); // Red shuai at (9,3) covers col 3 (flying general)
        stalemateBoard.setPiece(2, 5, new Piece(PieceType.CHE_RED, PieceColor.RED, 2, 5)); // covers col 5
        stalemateBoard.setPiece(1, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 1, 0)); // will move to (1,1) covering row 1
        stalemateBoard.movePiece(new Move(1, 0, 1, 1));

        assertFalse(stalemateBoard.isInCheck(PieceColor.BLACK));
        assertTrue(stalemateBoard.isStalemate(PieceColor.BLACK));
        assertFalse(stalemateBoard.isCheckmate(PieceColor.BLACK));
        assertTrue(stalemateBoard.isGameOver());
        assertEquals(PieceColor.RED, stalemateBoard.getWinner());
        assertTrue(stalemateBoard.getGameResult().contains("困毙"));
    }

    @Test
    void enforcesPerpetualCheckBanAndAllowsNonCheckingThreefoldRepetitionDraw() {
        // Perpetual check (长将): Red rook repeatedly checks Black general on open rank while Black general toggles
        Board perp = emptyBoard(PieceColor.RED);
        perp.setPiece(9, 5, new Piece(PieceType.SHUAI, PieceColor.RED, 9, 5));
        perp.setPiece(9, 4, null);
        perp.setPiece(0, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 0, 0));
        // Black general at (0,4), Red rook checks at (0,0)? Already in check? No, move rook from (1,0) -> (0,0)
        perp.setPiece(0, 0, null);
        perp.setPiece(1, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 1, 0));
        // Also put a black advisor at (1,4) so Black general can only move (0,4)<->(0,3)? Wait: at (0,3), move (1,0)->(0,0) checks on row 0;
        // if Red rook at (1,3) vs (1,4) checks vertically!
        perp.setPiece(1, 0, null);
        perp.setPiece(2, 4, new Piece(PieceType.CHE_RED, PieceColor.RED, 2, 4)); // checks (0,4)
        // Let's start with Black general at (0,3) and Red rook at (2,4):
        perp.setPiece(0, 4, null);
        perp.setPiece(0, 3, new Piece(PieceType.JIANG, PieceColor.BLACK, 0, 3));
        perp.setPiece(0, 5, new Piece(PieceType.SHI, PieceColor.BLACK, 0, 5));
        perp.setPiece(1, 5, new Piece(PieceType.SHI, PieceColor.BLACK, 1, 5));
        // Cycle:
        // 1. Red: (2,4)->(2,3) [checks (0,3)]
        perp.movePiece(new Move(2, 4, 2, 3));
        // 2. Black: (0,3)->(0,4) [evades]
        perp.movePiece(new Move(0, 3, 0, 4));
        // 3. Red: (2,3)->(2,4) [checks (0,4)] -> Pos P1 (black turn, general at 0,4, rook at 2,4)
        perp.movePiece(new Move(2, 3, 2, 4));
        // 4. Black: (0,4)->(0,3)
        perp.movePiece(new Move(0, 4, 0, 3));
        // 5. Red: (2,4)->(2,3) [checks (0,3)]
        perp.movePiece(new Move(2, 4, 2, 3));
        // 6. Black: (0,3)->(0,4)
        perp.movePiece(new Move(0, 3, 0, 4));
        // 7. Red: (2,3)->(2,4) [checks (0,4)] -> Pos P1 occurrence #2
        perp.movePiece(new Move(2, 3, 2, 4));
        // 8. Black: (0,4)->(0,3)
        perp.movePiece(new Move(0, 4, 0, 3));
        // 9. Red: (2,4)->(2,3) [checks (0,3)] -> occurrence #3 of (0,3)/(2,3)! Must be rejected as 禁止长将!
        String reason = perp.getIllegalMoveReason(new Move(2, 4, 2, 3));
        assertTrue(reason.contains("禁止长将"), "Expected perpetual check rejection, got: " + reason);

        // Non-checking threefold repetition -> draw
        Board rep = emptyBoard(PieceColor.RED);
        rep.setPiece(5, 4, new Piece(PieceType.ZU, PieceColor.BLACK, 5, 4));
        rep.setPiece(8, 0, new Piece(PieceType.CHE_RED, PieceColor.RED, 8, 0));
        rep.setPiece(1, 8, new Piece(PieceType.CHE, PieceColor.BLACK, 1, 8));
        // Occurrence 1 after Red (8,0)->(8,1), Black (1,8)->(1,7), Red (8,1)->(8,0), Black (1,7)->(1,8)
        for (int cycle = 0; cycle < 2; cycle++) {
            assertFalse(rep.isGameOver());
            rep.movePiece(new Move(8, 0, 8, 1));
            rep.movePiece(new Move(1, 8, 1, 7));
            rep.movePiece(new Move(8, 1, 8, 0));
            rep.movePiece(new Move(1, 7, 1, 8));
        }
        assertTrue(rep.isThreefoldRepetition());
        assertTrue(rep.isGameOver());
        assertNull(rep.getWinner());
        assertTrue(rep.getGameResult().contains("三次重复"));
    }

    @Test
    void detectsAllSpecialCheckTacticsEvenWhenGeneralIsFlankedByAdvisors() {
        // 卧槽马 even with Black advisors at (0,3) and (0,5)
        Board horseTrap = emptyBoard(PieceColor.RED);
        horseTrap.setPiece(0, 3, new Piece(PieceType.SHI, PieceColor.BLACK, 0, 3));
        horseTrap.setPiece(0, 5, new Piece(PieceType.SHI, PieceColor.BLACK, 0, 5));
        horseTrap.setPiece(5, 4, new Piece(PieceType.ZU, PieceColor.BLACK, 5, 4)); // avoid flying general so (1,4) stays open
        horseTrap.setPiece(1, 5, new Piece(PieceType.CHE, PieceColor.BLACK, 1, 5)); // can escape or capture -> not mate
        horseTrap.setPiece(4, 2, new Piece(PieceType.MA_RED, PieceColor.RED, 4, 2));
        horseTrap.movePiece(new Move(4, 2, 2, 3)); // checks (0,4), general has 0 moves (flanked by advisors)
        assertEquals("卧槽马", TacticDetector.detect(horseTrap));

        // 重炮 (double cannon check without checkmate)
        Board dc = emptyBoard(PieceColor.RED);
        dc.setPiece(9, 4, null);
        dc.setPiece(9, 3, new Piece(PieceType.SHUAI, PieceColor.RED, 9, 3));
        dc.setPiece(0, 3, new Piece(PieceType.SHI, PieceColor.BLACK, 0, 3));
        dc.setPiece(1, 4, new Piece(PieceType.SHI, PieceColor.BLACK, 1, 4));
        dc.setPiece(0, 5, new Piece(PieceType.MA_RED, PieceColor.RED, 0, 5)); // mount on row 0; General can capture it to escape
        dc.setPiece(4, 4, new Piece(PieceType.PAO_RED, PieceColor.RED, 4, 4)); // file cannon over (1,4)
        dc.setPiece(1, 7, new Piece(PieceType.PAO_RED, PieceColor.RED, 1, 7));
        dc.movePiece(new Move(1, 7, 0, 7)); // rank cannon over (0,5), plus file cannon over (1,4)
        assertEquals("重炮", TacticDetector.detect(dc));

        // 铁门栓
        Board ironBolt = emptyBoard(PieceColor.RED);
        ironBolt.setPiece(0, 3, new Piece(PieceType.SHI, PieceColor.BLACK, 0, 3));
        ironBolt.setPiece(0, 5, new Piece(PieceType.SHI, PieceColor.BLACK, 0, 5));
        ironBolt.setPiece(1, 0, new Piece(PieceType.CHE, PieceColor.BLACK, 1, 0)); // can interpose at (1,4)
        ironBolt.setPiece(2, 3, new Piece(PieceType.CHE_RED, PieceColor.RED, 2, 3));
        ironBolt.movePiece(new Move(2, 3, 2, 4));
        assertEquals("铁门栓", TacticDetector.detect(ironBolt));

        // FEN Zobrist consistency check
        Board fenBoard = XiangqiFenParser.parse("4k4/9/9/9/9/4R4/9/9/9/4K4 b - - 0 1");
        assertEquals(Zobrist.compute(fenBoard), fenBoard.getZobristHash());
    }
}
