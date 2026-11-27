package com.xiangqi.model;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 棋盘类 - 管理棋盘状态和棋子移动规则
 */
public class Board {
    public static final int ROWS = 10;
    public static final int COLS = 9;
    public static final int NO_CAPTURE_DRAW_HALF_MOVES = 120;

    private Piece[][] board;
    private PieceColor currentTurn;
    private int moveCount;
    private int noCaptureHalfMoves;
    private List<Move> moveHistory;
    private long zobristHash;
    private final Map<Long, Integer> positionCounts = new HashMap<>();

    public Board() {
        board = new Piece[ROWS][COLS];
        currentTurn = PieceColor.RED;
        moveCount = 0;
        noCaptureHalfMoves = 0;
        moveHistory = new ArrayList<>();
        initializeBoard();
    }

    public Board(Board other) {
        this.board = new Piece[ROWS][COLS];
        this.currentTurn = other.currentTurn;
        this.moveCount = other.moveCount;
        this.noCaptureHalfMoves = other.noCaptureHalfMoves;
        this.moveHistory = copyMoveHistory(other.moveHistory);
        this.zobristHash = other.zobristHash;
        this.positionCounts.putAll(other.positionCounts);
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) {
                Piece piece = other.board[row][col];
                if (piece != null) {
                    this.board[row][col] = piece.copy();
                }
            }
        }
    }

    public void initializeBoard() {
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) {
                board[row][col] = null;
            }
        }
        currentTurn = PieceColor.RED;

        // 初始化黑方棋子 (上方)
        board[0][0] = new Piece(PieceType.CHE, PieceColor.BLACK, 0, 0);
        board[0][1] = new Piece(PieceType.MA, PieceColor.BLACK, 0, 1);
        board[0][2] = new Piece(PieceType.XIANG, PieceColor.BLACK, 0, 2);
        board[0][3] = new Piece(PieceType.SHI, PieceColor.BLACK, 0, 3);
        board[0][4] = new Piece(PieceType.JIANG, PieceColor.BLACK, 0, 4);
        board[0][5] = new Piece(PieceType.SHI, PieceColor.BLACK, 0, 5);
        board[0][6] = new Piece(PieceType.XIANG, PieceColor.BLACK, 0, 6);
        board[0][7] = new Piece(PieceType.MA, PieceColor.BLACK, 0, 7);
        board[0][8] = new Piece(PieceType.CHE, PieceColor.BLACK, 0, 8);
        board[2][1] = new Piece(PieceType.PAO, PieceColor.BLACK, 2, 1);
        board[2][7] = new Piece(PieceType.PAO, PieceColor.BLACK, 2, 7);
        for (int i = 0; i < 9; i += 2) {
            board[3][i] = new Piece(PieceType.ZU, PieceColor.BLACK, 3, i);
        }

        // 初始化红方棋子 (下方)
        board[9][0] = new Piece(PieceType.CHE_RED, PieceColor.RED, 9, 0);
        board[9][1] = new Piece(PieceType.MA_RED, PieceColor.RED, 9, 1);
        board[9][2] = new Piece(PieceType.XIANG_RED, PieceColor.RED, 9, 2);
        board[9][3] = new Piece(PieceType.SHI_RED, PieceColor.RED, 9, 3);
        board[9][4] = new Piece(PieceType.SHUAI, PieceColor.RED, 9, 4);
        board[9][5] = new Piece(PieceType.SHI_RED, PieceColor.RED, 9, 5);
        board[9][6] = new Piece(PieceType.XIANG_RED, PieceColor.RED, 9, 6);
        board[9][7] = new Piece(PieceType.MA_RED, PieceColor.RED, 9, 7);
        board[9][8] = new Piece(PieceType.CHE_RED, PieceColor.RED, 9, 8);
        board[7][1] = new Piece(PieceType.PAO_RED, PieceColor.RED, 7, 1);
        board[7][7] = new Piece(PieceType.PAO_RED, PieceColor.RED, 7, 7);
        for (int i = 0; i < 9; i += 2) {
            board[6][i] = new Piece(PieceType.ZU_RED, PieceColor.RED, 6, i);
        }

        moveCount = 0;
        noCaptureHalfMoves = 0;
        moveHistory.clear();
        recomputePositionState();
    }

    public Piece getPiece(int row, int col) {
        if (row < 0 || row >= ROWS || col < 0 || col >= COLS) {
            return null;
        }
        return board[row][col];
    }

    public void setPiece(int row, int col, Piece piece) {
        if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
            setCellInternal(row, col, piece);
            recomputePositionState();
        }
    }

    private void setCellInternal(int row, int col, Piece piece) {
        if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
            if (piece != null) {
                piece.setPosition(row, col);
            }
            board[row][col] = piece;
        }
    }

    private void recomputePositionState() {
        zobristHash = Zobrist.compute(this);
        if (moveHistory.isEmpty()) {
            positionCounts.clear();
            positionCounts.put(zobristHash, 1);
            noCaptureHalfMoves = 0;
        }
    }

    public synchronized void movePiece(Move move) {
        Piece piece = board[move.getFromRow()][move.getFromCol()];
        if (piece == null) {
            throw new IllegalArgumentException("illegal move");
        }
        Piece captured = board[move.getToRow()][move.getToCol()];

        // 记录走子前的 Zobrist hash 与无吃子步数
        move.setHashBefore(zobristHash);
        move.setNoCaptureHalfMovesBefore(noCaptureHalfMoves);

        // 设置被吃掉的棋子
        move.setCapturedPiece(captured);

        // 更新 Zobrist 哈希：移除被吃的棋子
        if (captured != null) {
            zobristHash = Zobrist.remove(zobristHash, captured, move.getToRow(), move.getToCol());
            move.setCapture();
            noCaptureHalfMoves = 0;
        } else {
            noCaptureHalfMoves++;
        }

        // 更新 Zobrist 哈希：移动棋子
        zobristHash = Zobrist.move(zobristHash, piece, move.getFromRow(), move.getFromCol(), move.getToRow(), move.getToCol());

        setCellInternal(move.getToRow(), move.getToCol(), piece);
        setCellInternal(move.getFromRow(), move.getFromCol(), null);

        // 切换走棋方
        zobristHash = Zobrist.flipTurn(zobristHash);

        moveHistory.add(move);
        moveCount++;
        currentTurn = currentTurn.opposite();

        // 记录局面出现次数
        positionCounts.merge(zobristHash, 1, Integer::sum);
    }

    /**
     * 悔棋 - 撤销最后一步
     */
    public synchronized void undoMove() {
        if (moveHistory.isEmpty()) {
            return;
        }

        Move lastMove = moveHistory.remove(moveHistory.size() - 1);
        moveCount--;
        noCaptureHalfMoves = lastMove.getNoCaptureHalfMovesBefore();

        // 移除当前局面计数
        positionCounts.merge(zobristHash, -1, Integer::sum);

        // 恢复 Zobrist hash
        zobristHash = lastMove.getHashBefore();

        // 将棋子移回原位
        Piece piece = board[lastMove.getToRow()][lastMove.getToCol()];
        setCellInternal(lastMove.getFromRow(), lastMove.getFromCol(), piece);

        // 恢复被吃的棋子
        if (lastMove.getCapturedPiece() != null) {
            setCellInternal(lastMove.getToRow(), lastMove.getToCol(), lastMove.getCapturedPiece());
        } else {
            setCellInternal(lastMove.getToRow(), lastMove.getToCol(), null);
        }

        // 切换回上一步的回合
        currentTurn = currentTurn.opposite();
    }

    /**
     * 恢复到指定步数的棋盘状态
     */
    public void restoreToMove(int targetMoveCount) {
        if (targetMoveCount < 0 || targetMoveCount > moveCount) {
            return;
        }

        int movesToUndo = moveCount - targetMoveCount;
        for (int i = 0; i < movesToUndo; i++) {
            undoMove();
        }
    }

    /**
     * 获取指定步数的棋盘状态副本（用于棋盘回顾）
     */
    public Board getBoardAtMove(int targetMoveCount) {
        if (targetMoveCount < 0 || targetMoveCount > moveCount) {
            return null;
        }

        // 创建当前棋盘的深拷贝（含棋子）并复制移动历史
        Board result = new Board(this);
        result.moveHistory = copyMoveHistory(this.moveHistory);
        result.moveCount = this.moveCount;
        result.currentTurn = this.currentTurn;

        // 撤销到目标步数
        while (result.moveCount > targetMoveCount) {
            result.undoMove();
        }

        return result;
    }

    private List<Move> copyMoveHistory(List<Move> source) {
        List<Move> copy = new ArrayList<>(source.size());
        for (Move move : source) {
            copy.add(move.copy());
        }
        return copy;
    }

    /**
     * 检查是否可以悔棋
     */
    public boolean canUndo() {
        return !moveHistory.isEmpty();
    }

    public boolean isValidMove(Move move) {
        return getIllegalMoveReason(move).isEmpty();
    }

    public String getIllegalMoveReason(Move move) {
        if (move == null) {
            return "illegal move";
        }
        int fromRow = move.getFromRow();
        int fromCol = move.getFromCol();
        int toRow = move.getToRow();
        int toCol = move.getToCol();
        if (toRow < 0 || toRow >= ROWS || toCol < 0 || toCol >= COLS
                || fromRow < 0 || fromRow >= ROWS || fromCol < 0 || fromCol >= COLS) {
            return "illegal move";
        }
        Piece piece = getPiece(fromRow, fromCol);
        if (piece == null || piece.getColor() != currentTurn) {
            return "illegal move";
        }
        if (fromRow == toRow && fromCol == toCol) {
            return "illegal move";
        }

        Piece captured = getPiece(toRow, toCol);
        if (captured != null && captured.getColor() == piece.getColor()) {
            return "不能吃己方棋子";
        }

        String pieceReason = getIllegalPieceMoveReason(piece, toRow, toCol);
        if (!pieceReason.isEmpty()) {
            return pieceReason;
        }

        // 检查移动后是否会被将军
        Board testBoard = new Board(this);
        testBoard.moveWithoutValidation(move);

        // 检查将帅是否在同一直线上直接对面
        if (testBoard.areGeneralsFacing()) {
            return "触发「将帅照面」规则：两方将帅不可在同一直线上直接面对";
        }

        // 检查自己是否被将军
        if (testBoard.isInCheck(piece.getColor())) {
            if (isInCheck(piece.getColor())) {
                return "触发「必须应将」规则：当前正被将军，该步未能解除将军状态";
            }
            return "触发「不能送将」规则：走此步后己方将帅将被将军";
        }

        // 检查是否触犯连续长将同一局面（第3次重复且为单方长将）
        if (testBoard.isInCheck(piece.getColor().opposite())) {
            long nextHash = computeHashAfterMove(move, piece, captured);
            if (positionCounts.getOrDefault(nextHash, 0) >= 2 && isPerpetualCheckOnCycle(piece.getColor(), nextHash)) {
                return "触发「禁止长将」规则：不允许连续长将同一局面，请变着";
            }
        }

        return "";
    }

    private long computeHashAfterMove(Move move, Piece piece, Piece captured) {
        long nextHash = zobristHash;
        if (captured != null) {
            nextHash = Zobrist.remove(nextHash, captured, move.getToRow(), move.getToCol());
        }
        nextHash = Zobrist.move(nextHash, piece, move.getFromRow(), move.getFromCol(), move.getToRow(), move.getToCol());
        return Zobrist.flipTurn(nextHash);
    }

    private boolean isPerpetualCheckOnCycle(PieceColor attackerColor, long targetHash) {
        PieceColor defenderColor = attackerColor.opposite();
        Board probe = new Board(this);
        int attackerMovesInCycle = 0;
        boolean defenderAlwaysChecked = true;
        while (probe.canUndo()) {
            if (probe.getCurrentTurn() == attackerColor) {
                if (!probe.isInCheck(attackerColor)) {
                    defenderAlwaysChecked = false;
                }
            } else {
                if (!probe.isInCheck(defenderColor)) {
                    return false;
                }
                attackerMovesInCycle++;
            }
            probe.undoMove();
            if (probe.getZobristHash() == targetHash && attackerMovesInCycle >= 1) {
                return !defenderAlwaysChecked;
            }
        }
        return false;
    }

    private String getIllegalPieceMoveReason(Piece piece, int toRow, int toCol) {
        int fromRow = piece.getRow();
        int fromCol = piece.getCol();
        PieceColor color = piece.getColor();
        switch (piece.getType()) {
            case CHE:
            case CHE_RED:
                if (fromRow != toRow && fromCol != toCol) {
                    return "车走直线：车只能横行或竖行";
                }
                if (countPiecesBetween(fromRow, fromCol, toRow, toCol) != 0) {
                    return "触发「车行不越子」规则：行进路径上有棋子阻挡";
                }
                return "";
            case MA:
            case MA_RED: {
                int dRow = Math.abs(toRow - fromRow);
                int dCol = Math.abs(toCol - fromCol);
                if (!((dRow == 2 && dCol == 1) || (dRow == 1 && dCol == 2))) {
                    return "马走日字：马只能沿日字对角线跳跃";
                }
                int legRow = dRow == 2 ? fromRow + (toRow > fromRow ? 1 : -1) : fromRow;
                int legCol = dRow == 2 ? fromCol : fromCol + (toCol > fromCol ? 1 : -1);
                if (board[legRow][legCol] != null) {
                    return "触发「蹩马腿」规则：马腿处有棋子阻挡，无法跳向该位置";
                }
                return "";
            }
            case XIANG:
            case XIANG_RED: {
                int dRow = Math.abs(toRow - fromRow);
                int dCol = Math.abs(toCol - fromCol);
                if (dRow != 2 || dCol != 2) {
                    return "相/象走田字：只能沿田字对角线移动";
                }
                if ((color == PieceColor.RED && toRow < 5) || (color == PieceColor.BLACK && toRow > 4)) {
                    return "触发「象不过河」规则：相/象不能越过楚河汉界";
                }
                int eyeRow = (fromRow + toRow) / 2;
                int eyeCol = (fromCol + toCol) / 2;
                if (board[eyeRow][eyeCol] != null) {
                    return "触发「塞象眼」规则：象眼处有棋子阻挡，无法飞过";
                }
                return "";
            }
            case SHI:
            case SHI_RED: {
                int dRow = Math.abs(toRow - fromRow);
                int dCol = Math.abs(toCol - fromCol);
                if (dRow != 1 || dCol != 1) {
                    return "仕/士走斜线：每次只能沿九宫斜线走一格";
                }
                if (!isInPalace(toRow, toCol, color)) {
                    return "触发「九宫限制」规则：仕/士不能离开己方九宫";
                }
                return "";
            }
            case JIANG:
            case SHUAI: {
                Piece target = board[toRow][toCol];
                if (target != null && target.getType().isGeneral()
                        && fromCol == toCol && countPiecesBetween(fromRow, fromCol, toRow, toCol) == 0) {
                    return "触发「将帅照面」规则：两方将帅不可在同一直线上直接面对";
                }
                int dRow = Math.abs(toRow - fromRow);
                int dCol = Math.abs(toCol - fromCol);
                if (dRow + dCol != 1) {
                    return "将/帅步幅限制：每次只能横走或竖走一格";
                }
                if (!isInPalace(toRow, toCol, color)) {
                    return "触发「九宫限制」规则：将/帅不能离开己方九宫";
                }
                return "";
            }
            case PAO:
            case PAO_RED: {
                if (fromRow != toRow && fromCol != toCol) {
                    return "炮走直线：炮只能横行或竖行";
                }
                Piece target = board[toRow][toCol];
                int between = countPiecesBetween(fromRow, fromCol, toRow, toCol);
                if (target == null && between != 0) {
                    return "触发「炮行不越子」规则：炮不吃子时路径上不能有棋子";
                }
                if (target != null && between != 1) {
                    return "触发「炮隔山打牛」规则：炮吃子必须恰好隔一个棋子（炮架）";
                }
                return "";
            }
            case ZU:
            case ZU_RED: {
                int dRow = toRow - fromRow;
                int dCol = Math.abs(toCol - fromCol);
                boolean crossedRiver = (color == PieceColor.RED) ? (fromRow <= 4) : (fromRow >= 5);
                if ((color == PieceColor.RED && dRow > 0) || (color == PieceColor.BLACK && dRow < 0)) {
                    return "触发「兵卒不退」规则：兵/卒只能前进，不能后退";
                }
                if (!crossedRiver && dCol != 0) {
                    return "触发「未过河兵卒」规则：兵/卒过河前只能直行前进，不能横走";
                }
                if (!isValidZuMove(color, fromRow, fromCol, toRow, toCol)) {
                    return "兵/卒步幅限制：每次只能走一格";
                }
                return "";
            }
            default:
                return "该走法不符合棋子行棋规则";
        }
    }

    private void moveWithoutValidation(Move move) {
        Piece piece = board[move.getFromRow()][move.getFromCol()];
        setPiece(move.getToRow(), move.getToCol(), piece);
        setPiece(move.getFromRow(), move.getFromCol(), null);
        currentTurn = currentTurn.opposite();
    }

    public boolean isValidMoveForPiece(Piece piece, int toRow, int toCol) {
        int fromRow = piece.getRow();
        int fromCol = piece.getCol();

        switch (piece.getType()) {
            case CHE:
            case CHE_RED:
                return isValidCheMove(fromRow, fromCol, toRow, toCol);
            case MA:
            case MA_RED:
                return isValidMaMove(fromRow, fromCol, toRow, toCol);
            case XIANG:
            case XIANG_RED:
                return isValidXiangMove(piece.getColor(), fromRow, fromCol, toRow, toCol);
            case SHI:
            case SHI_RED:
                return isValidShiMove(piece.getColor(), fromRow, fromCol, toRow, toCol);
            case JIANG:
            case SHUAI:
                return isValidJiangMove(piece.getColor(), fromRow, fromCol, toRow, toCol);
            case PAO:
            case PAO_RED:
                return isValidPaoMove(fromRow, fromCol, toRow, toCol);
            case ZU:
            case ZU_RED:
                return isValidZuMove(piece.getColor(), fromRow, fromCol, toRow, toCol);
        }
        return false;
    }

    // 帅/将：九宫内横竖走一步
    private boolean isValidJiangMove(PieceColor color, int fromRow, int fromCol, int toRow, int toCol) {
        int dRow = Math.abs(toRow - fromRow);
        int dCol = Math.abs(toCol - fromCol);

        // 每一步只可以水平或垂直移动一点
        if (dRow + dCol != 1) {
            return false;
        }

        // 只能在九宫内移动
        if (!isInPalace(toRow, toCol, color)) {
            return false;
        }

        return true;
    }

    // 仕/士：九宫内斜走一步
    private boolean isValidShiMove(PieceColor color, int fromRow, int fromCol, int toRow, int toCol) {
        int dRow = Math.abs(toRow - fromRow);
        int dCol = Math.abs(toCol - fromCol);

        // 每一步只可以沿对角线方向移动一点
        if (dRow != 1 || dCol != 1) {
            return false;
        }

        // 只能在九宫内移动
        if (!isInPalace(toRow, toCol, color)) {
            return false;
        }

        return true;
    }

    // 相/象：田字移动，不能过河，塞象眼
    private boolean isValidXiangMove(PieceColor color, int fromRow, int fromCol, int toRow, int toCol) {
        int dRow = Math.abs(toRow - fromRow);
        int dCol = Math.abs(toCol - fromCol);

        // 每一步只可以沿对角线方向移动两点（田字）
        if (dRow != 2 || dCol != 2) {
            return false;
        }

        // 只能在河界的一侧移动
        if (color == PieceColor.RED && toRow < 5) {
            return false;
        }
        if (color == PieceColor.BLACK && toRow > 4) {
            return false;
        }

        // 塞象眼：田字中心有棋子则不能通过
        int eyeRow = (fromRow + toRow) / 2;
        int eyeCol = (fromCol + toCol) / 2;
        if (board[eyeRow][eyeCol] != null) {
            return false;
        }

        return true;
    }

    // 馬：日字移动，蹩马腿
    private boolean isValidMaMove(int fromRow, int fromCol, int toRow, int toCol) {
        int dRow = Math.abs(toRow - fromRow);
        int dCol = Math.abs(toCol - fromCol);

        // 马走日字：横向1步纵向2步，或横向2步纵向1步
        if (!((dRow == 2 && dCol == 1) || (dRow == 1 && dCol == 2))) {
            return false;
        }

        // 蹩马腿：第一步直行或横行处有棋子挡住则不能通过
        int legRow, legCol;
        if (dRow == 2) {
            legRow = fromRow + (toRow > fromRow ? 1 : -1);
            legCol = fromCol;
        } else {
            legRow = fromRow;
            legCol = fromCol + (toCol > fromCol ? 1 : -1);
        }

        if (board[legRow][legCol] != null) {
            return false;
        }

        return true;
    }

    // 車：横竖任意走，不能越子
    private boolean isValidCheMove(int fromRow, int fromCol, int toRow, int toCol) {
        if (fromRow != toRow && fromCol != toCol) {
            return false;
        }

        return countPiecesBetween(fromRow, fromCol, toRow, toCol) == 0;
    }

    // 炮/砲：走法同车，吃子需翻山
    private boolean isValidPaoMove(int fromRow, int fromCol, int toRow, int toCol) {
        if (fromRow != toRow && fromCol != toCol) {
            return false;
        }

        Piece target = board[toRow][toCol];
        int piecesBetween = countPiecesBetween(fromRow, fromCol, toRow, toCol);

        if (target == null) {
            // 移动时不能越子
            return piecesBetween == 0;
        } else {
            // 吃子时必须跳过一个棋子（翻山）
            return piecesBetween == 1;
        }
    }

    // 兵/卒：过河前只能前行，过河后可横走，不能后退
    private boolean isValidZuMove(PieceColor color, int fromRow, int fromCol, int toRow, int toCol) {
        int dRow = toRow - fromRow;
        int dCol = Math.abs(toCol - fromCol);

        // 是否已过河
        boolean crossedRiver;
        if (color == PieceColor.RED) {
            crossedRiver = fromRow <= 4;
        } else {
            crossedRiver = fromRow >= 5;
        }

        if (color == PieceColor.RED) {
            // 红方只能向上（行数减小）
            if (dRow > 0) {
                return false; // 不能后退
            }
            if (crossedRiver) {
                // 过河后：只能前行或横走一步
                return ((dRow == -1 && dCol == 0) || (dRow == 0 && dCol == 1));
            } else {
                // 过河前：只能前行一步
                return (dRow == -1 && dCol == 0);
            }
        } else {
            // 黑方只能向下（行数增加）
            if (dRow < 0) {
                return false; // 不能后退
            }
            if (crossedRiver) {
                // 过河后：只能前行或横走一步
                return ((dRow == 1 && dCol == 0) || (dRow == 0 && dCol == 1));
            } else {
                // 过河前：只能前行一步
                return (dRow == 1 && dCol == 0);
            }
        }
    }

    private boolean isInPalace(int row, int col, PieceColor color) {
        // 九宫范围：列3-5，红方行7-9，黑方行0-2
        if (col < 3 || col > 5) {
            return false;
        }
        if (color == PieceColor.RED) {
            return row >= 7 && row <= 9;
        } else {
            return row >= 0 && row <= 2;
        }
    }

    private int countPiecesBetween(int fromRow, int fromCol, int toRow, int toCol) {
        int count = 0;
        int dRow = Integer.signum(toRow - fromRow);
        int dCol = Integer.signum(toCol - fromCol);

        int row = fromRow + dRow;
        int col = fromCol + dCol;

        while (row != toRow || col != toCol) {
            if (board[row][col] != null) {
                count++;
            }
            row += dRow;
            col += dCol;
        }

        return count;
    }

    // 检查将帅是否在同一直线上直接对面（中间无棋子）
    public boolean areGeneralsFacing() {
        Piece redGeneral = findGeneral(PieceColor.RED);
        Piece blackGeneral = findGeneral(PieceColor.BLACK);

        if (redGeneral == null || blackGeneral == null) {
            return false;
        }

        // 必须在同一列
        if (redGeneral.getCol() != blackGeneral.getCol()) {
            return false;
        }

        // 检查中间是否有棋子
        int piecesBetween = countPiecesBetween(
            redGeneral.getRow(), redGeneral.getCol(),
            blackGeneral.getRow(), blackGeneral.getCol()
        );

        return piecesBetween == 0;
    }

    public Piece findGeneral(PieceColor color) {
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) {
                Piece piece = board[row][col];
                if (piece != null && piece.getColor() == color && piece.getType().isGeneral()) {
                    return piece;
                }
            }
        }
        return null;
    }

    // 检查某方是否被将军
    public boolean isInCheck(PieceColor color) {
        Piece general = findGeneral(color);
        if (general == null) {
            return false;
        }

        PieceColor opponent = color.opposite();
        List<Move> opponentMoves = getAllValidMovesForPieceCheck(opponent);

        for (Move move : opponentMoves) {
            if (move.getToRow() == general.getRow() && move.getToCol() == general.getCol()) {
                return true;
            }
        }

        return areGeneralsFacing();
    }

    // 获取某方所有可能的移动（用于检查将军）
    private List<Move> getAllValidMovesForPieceCheck(PieceColor color) {
        List<Move> moves = new ArrayList<>();
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) {
                Piece piece = board[row][col];
                if (piece != null && piece.getColor() == color) {
                    moves.addAll(getValidMovesForPieceWithoutCheck(piece));
                }
            }
        }
        return moves;
    }

    private List<Move> getValidMovesForPieceWithoutCheck(Piece piece) {
        List<Move> moves = new ArrayList<>();
        int fromRow = piece.getRow();
        int fromCol = piece.getCol();

        for (int toRow = 0; toRow < ROWS; toRow++) {
            for (int toCol = 0; toCol < COLS; toCol++) {
                if (isValidMoveForPiece(piece, toRow, toCol)) {
                    Piece target = board[toRow][toCol];
                    if (target == null || target.getColor() != piece.getColor()) {
                        moves.add(new Move(fromRow, fromCol, toRow, toCol));
                    }
                }
            }
        }
        return moves;
    }

    public List<Move> getAllValidMoves(PieceColor color) {
        List<Move> moves = new ArrayList<>();
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) {
                Piece piece = board[row][col];
                if (piece != null && piece.getColor() == color) {
                    int fromRow = piece.getRow();
                    int fromCol = piece.getCol();

                    for (int toRow = 0; toRow < ROWS; toRow++) {
                        for (int toCol = 0; toCol < COLS; toCol++) {
                            Move move = new Move(fromRow, fromCol, toRow, toCol);
                            if (isValidMove(move)) {
                                moves.add(move);
                            }
                        }
                    }
                }
            }
        }
        return moves;
    }

    // 检查是否被将死
    public boolean isCheckmate(PieceColor color) {
        if (!isInCheck(color)) {
            return false;
        }

        List<Move> allMoves = getAllValidMoves(color);
        return allMoves.isEmpty();
    }

    // 检查是否被困毙（无子可动但未被将军）
    public boolean isStalemate(PieceColor color) {
        if (isInCheck(color)) {
            return false;
        }

        List<Move> allMoves = getAllValidMoves(color);
        return allMoves.isEmpty();
    }

    public PieceColor getCurrentTurn() {
        return currentTurn;
    }

    public void setCurrentTurn(PieceColor color) {
        this.currentTurn = color;
        recomputePositionState();
    }

    public int getMoveCount() {
        return moveCount;
    }

    public int getNoCaptureHalfMoves() {
        return noCaptureHalfMoves;
    }

    public boolean isNoCaptureDraw() {
        return noCaptureHalfMoves >= NO_CAPTURE_DRAW_HALF_MOVES;
    }

    public List<Move> getMoveHistory() {
        return new ArrayList<>(moveHistory);
    }

    public Move getLastMove() {
        return moveHistory.isEmpty() ? null : moveHistory.get(moveHistory.size() - 1);
    }

    public boolean isGameOver() {
        PieceColor currentColor = getCurrentTurn();

        // 检查是否被将死
        if (isCheckmate(currentColor)) {
            return true;
        }

        // 检查是否被困毙（无子可动）
        if (isStalemate(currentColor)) {
            return true;
        }

        // 检查将/帅是否被吃
        if (findGeneral(PieceColor.RED) == null || findGeneral(PieceColor.BLACK) == null) {
            return true;
        }

        // 三次重复局面或连续 60 回合无吃子（自然限着）
        if (isThreefoldRepetition() || isNoCaptureDraw()) {
            return true;
        }

        return false;
    }

    public PieceColor getWinner() {
        PieceColor currentColor = getCurrentTurn();

        // 将死：当前走棋方输了
        if (isCheckmate(currentColor)) {
            return currentColor.opposite();
        }

        // 困毙：当前走棋方输了（无子可动）
        if (isStalemate(currentColor)) {
            return currentColor.opposite();
        }

        // 将/帅被吃
        if (findGeneral(PieceColor.RED) == null) {
            return PieceColor.BLACK;
        }
        if (findGeneral(PieceColor.BLACK) == null) {
            return PieceColor.RED;
        }

        return null;
    }

    public String getGameResult() {
        PieceColor currentColor = getCurrentTurn();

        if (isCheckmate(currentColor)) {
            return "将死！" + (currentColor == PieceColor.RED ? "黑方" : "红方") + "获胜";
        }

        if (isStalemate(currentColor)) {
            return "困毙！" + (currentColor == PieceColor.RED ? "黑方" : "红方") + "获胜";
        }

        if (findGeneral(PieceColor.RED) == null) {
            return "红帅被吃！黑方获胜";
        }
        if (findGeneral(PieceColor.BLACK) == null) {
            return "黑将被吃！红方获胜";
        }

        if (isThreefoldRepetition()) {
            return "三次重复局面，双方和棋";
        }

        if (isNoCaptureDraw()) {
            return "连续60回合无吃子，双方和棋";
        }

        return "";
    }

    public long getZobristHash() {
        return zobristHash;
    }

    public boolean isThreefoldRepetition() {
        return positionCounts.getOrDefault(zobristHash, 0) >= 3;
    }

    /**
     * 生成当前走棋方的所有合法走法
     */
    public List<Move> generateAllLegalMoves() {
        return getAllValidMoves(currentTurn);
    }

    /**
     * perft 测试 - 统计指定深度的合法走法数
     * 用于验证棋规实现的正确性
     */
    public long perft(int depth) {
        if (depth == 0) return 1;
        long nodes = 0;
        List<Move> moves = generateAllLegalMoves();
        for (Move move : moves) {
            movePiece(move);
            nodes += perft(depth - 1);
            undoMove();
        }
        return nodes;
    }

    /**
     * perft 分解 - 返回每步走法对应的子节点数
     */
    public Map<String, Long> perftDivide(int depth) {
        Map<String, Long> result = new HashMap<>();
        List<Move> moves = generateAllLegalMoves();
        for (Move move : moves) {
            movePiece(move);
            long nodes = depth > 1 ? perft(depth - 1) : 1;
            undoMove();
            String key = String.format("(%d,%d)->(%d,%d)",
                move.getFromRow(), move.getFromCol(), move.getToRow(), move.getToCol());
            result.put(key, nodes);
        }
        return result;
    }
}

