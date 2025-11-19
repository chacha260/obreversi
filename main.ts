// main.ts

import { App, Plugin, PluginSettingTab, Setting, MarkdownView, Notice, Modal } from 'obsidian';

// 型定義をコードの先頭に移動し、可読性を向上
type Cell = 'black' | 'white' | null;
type GameMode = 'pvp' | 'pvc-easy' | 'pvc-normal' | 'pvc-hard';
type AIDifficulty = 'easy' | 'normal' | 'hard';

interface GameState {
    board: Cell[][];
    currentPlayer: 'black' | 'white';
    blackCount: number;
    whiteCount: number;
    gameOver: boolean;
    winner: 'black' | 'white' | 'draw' | null;
    gameMode: GameMode;
    playerColor: 'black' | 'white'; // プレイヤーが操作する色
}

interface ObsiReversiSettings {
    boardSize: number;
    defaultGameMode: GameMode;
    defaultPlayerColor: 'black' | 'white';
}

const DEFAULT_SETTINGS: ObsiReversiSettings = {
    boardSize: 8,
    defaultGameMode: 'pvp',
    defaultPlayerColor: 'black'
}

export default class ObsiReversiPlugin extends Plugin {
    settings: ObsiReversiSettings;
    private aiThinking: boolean = false;

    async onload() {
        await this.loadSettings();

        this.addRibbonIcon('dice', 'Obsi-Reversi', () => {
            this.showGameModeSelection();
        });

        this.addCommand({
            id: 'start-obsi-reversi',
            name: 'Start New Game',
            callback: () => {
                this.showGameModeSelection();
            }
        });

        this.registerMarkdownCodeBlockProcessor('reversi', (source, el, ctx) => {
            const gameState = this.parseGameState(source);
            this.renderGame(el, gameState);
        });

        this.addSettingTab(new ObsiReversiSettingTab(this.app, this));

        console.log('Obsi-Reversi plugin loaded.');
    }

    onunload() {
        const style = document.getElementById('obsi-reversi-styles');
        if (style) {
            style.remove();
        }
        console.log('Obsi-Reversi plugin unloaded.');
    }

    async loadSettings() {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    parseGameState(source: string): GameState {
        try {
            if (!source.trim()) {
                return this.createInitialGameState();
            }
            const parsed = JSON.parse(source);
            // 既存のゲームにgameModeがない場合のフォールバック
            if (!parsed.gameMode) {
                parsed.gameMode = 'pvp';
                parsed.playerColor = 'black';
            }
            return parsed;
        } catch (e) {
            console.error("Obsi-Reversi: Failed to parse game state. Creating a new game.", e);
            return this.createInitialGameState();
        }
    }

    createInitialGameState(gameMode: GameMode = 'pvp', playerColor: 'black' | 'white' = 'black'): GameState {
        const size = this.settings.boardSize;
        const board: Cell[][] = Array(size).fill(null).map(() => Array(size).fill(null));

        const mid = size / 2;
        board[mid - 1][mid - 1] = 'white';
        board[mid][mid] = 'white';
        board[mid - 1][mid] = 'black';
        board[mid][mid - 1] = 'black';

        return {
            board,
            currentPlayer: 'black',
            blackCount: 2,
            whiteCount: 2,
            gameOver: false,
            winner: null,
            gameMode,
            playerColor
        };
    }

    renderGame(container: HTMLElement, gameState: GameState) {
        container.empty();
        container.addClass('obsi-reversi-container');
        this.addStyles();

        const info = container.createDiv({ cls: 'reversi-info' });

        // ゲームモード表示
        const modeText = this.getGameModeText(gameState.gameMode);
        info.createEl('div', { 
            text: modeText,
            cls: 'reversi-mode'
        });

        info.createEl('div', { 
            text: `⚫ 黒: ${gameState.blackCount}  ⚪ 白: ${gameState.whiteCount}`,
            cls: 'reversi-score'
        });

        if (!gameState.gameOver) {
            const turnText = `現在のターン: ${gameState.currentPlayer === 'black' ? '⚫ 黒' : '⚪ 白'}`;
            const aiThinkingText = this.aiThinking ? ' (AI思考中...)' : '';
            info.createEl('div', { 
                text: turnText + aiThinkingText,
                cls: 'reversi-turn'
            });
        } else {
            const winnerText = gameState.winner === 'draw' 
                ? '引き分け!' 
                : `勝者: ${gameState.winner === 'black' ? '⚫ 黒' : '⚪ 白'}!`;
            info.createEl('div', { text: winnerText, cls: 'reversi-winner' });
        }

        const boardEl = container.createDiv({ cls: 'reversi-board' });
        const isPlayerTurn = gameState.gameMode === 'pvp' || gameState.currentPlayer === gameState.playerColor;

        for (let i = 0; i < gameState.board.length; i++) {
            const row = boardEl.createDiv({ cls: 'reversi-row' });
            for (let j = 0; j < gameState.board[i].length; j++) {
                const cell = row.createDiv({ cls: 'reversi-cell' });
                const cellValue = gameState.board[i][j];

                if (cellValue === 'black') {
                    cell.createDiv({ cls: 'reversi-piece reversi-black' });
                } else if (cellValue === 'white') {
                    cell.createDiv({ cls: 'reversi-piece reversi-white' });
                } else if (!gameState.gameOver && isPlayerTurn && !this.aiThinking) {
                    const validMove = this.isValidMove(gameState, i, j);
                    if (validMove) {
                        cell.addClass('reversi-valid-move');
                        cell.onclick = () => {
                            this.makeMove(container, gameState, i, j);
                        };
                    }
                }
            }
        }

        const controls = container.createDiv({ cls: 'reversi-controls' });
        const newGameBtn = controls.createEl('button', { text: '新しいゲーム' });
        newGameBtn.onclick = () => { this.showGameModeSelection(); };

        const exportBtn = controls.createEl('button', { text: 'エクスポート' });
        exportBtn.onclick = () => { this.exportGame(gameState); };
    }

    getGameModeText(gameMode: GameMode): string {
        switch(gameMode) {
            case 'pvp': return '対戦モード: プレイヤー vs プレイヤー';
            case 'pvc-easy': return '対戦モード: プレイヤー vs AI (簡単)';
            case 'pvc-normal': return '対戦モード: プレイヤー vs AI (普通)';
            case 'pvc-hard': return '対戦モード: プレイヤー vs AI (難しい)';
            default: return '対戦モード: プレイヤー vs プレイヤー';
        }
    }

    isValidMove(gameState: GameState, row: number, col: number): boolean {
        if (gameState.board[row][col] !== null) return false;
        const directions = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
        const opponent = gameState.currentPlayer === 'black' ? 'white' : 'black';

        for (const [dx, dy] of directions) {
            let x = row + dx, y = col + dy;
            let hasOpponent = false;
            while (x >= 0 && x < gameState.board.length && y >= 0 && y < gameState.board.length) {
                if (gameState.board[x][y] === null) break;
                if (gameState.board[x][y] === opponent) {
                    hasOpponent = true;
                } else if (gameState.board[x][y] === gameState.currentPlayer) {
                    if (hasOpponent) return true;
                    break;
                }
                x += dx; y += dy;
            }
        }
        return false;
    }

    async makeMove(container: HTMLElement, gameState: GameState, row: number, col: number) {
        if (!this.isValidMove(gameState, row, col)) return;

        // AI思考中フラグを立てて、プレイヤーの連続クリックを防止
        if (this.aiThinking) return;

        gameState.board[row][col] = gameState.currentPlayer;
        this.flipPieces(gameState, row, col);
        this.updateCounts(gameState);

        // ターン切り替え前に現在の状態を保存
        const previousPlayer = gameState.currentPlayer;
        gameState.currentPlayer = gameState.currentPlayer === 'black' ? 'white' : 'black';

        // 次のプレイヤーに有効な手があるかチェック
        if (!this.hasValidMoves(gameState)) {
            // 次のプレイヤーにパスさせる
            gameState.currentPlayer = previousPlayer;

            // 元のプレイヤーにも有効な手がない場合はゲーム終了
            if (!this.hasValidMoves(gameState)) {
                gameState.gameOver = true;
                if (gameState.blackCount > gameState.whiteCount) gameState.winner = 'black';
                else if (gameState.whiteCount > gameState.blackCount) gameState.winner = 'white';
                else gameState.winner = 'draw';
            }
        }

        await this.updateCurrentGame(gameState);
        this.renderGame(container, gameState);

        // AI対戦モードで、次がAIのターンの場合
        if (!gameState.gameOver && 
            gameState.gameMode !== 'pvp' && 
            gameState.currentPlayer !== gameState.playerColor) {
            await this.makeAIMove(container, gameState);
        }
    }

    async makeAIMove(container: HTMLElement, gameState: GameState) {
        // 既にAI思考中の場合は何もしない
        if (this.aiThinking) return;

        this.aiThinking = true;
        this.renderGame(container, gameState);

        // AIの思考時間をシミュレート（300-800ms）
        await new Promise(resolve => setTimeout(resolve, 300 + Math.random() * 500));

        const difficulty = this.getDifficultyFromMode(gameState.gameMode);
        const move = this.getAIMove(gameState, difficulty);

        if (move) {
            // AIの手を実行（再帰を防ぐため、aiThinkingフラグは維持）
            gameState.board[move.row][move.col] = gameState.currentPlayer;
            this.flipPieces(gameState, move.row, move.col);
            this.updateCounts(gameState);

            const previousPlayer = gameState.currentPlayer;
            gameState.currentPlayer = gameState.currentPlayer === 'black' ? 'white' : 'black';

            // 次のプレイヤーに有効な手があるかチェック
            if (!this.hasValidMoves(gameState)) {
                gameState.currentPlayer = previousPlayer;

                if (!this.hasValidMoves(gameState)) {
                    gameState.gameOver = true;
                    if (gameState.blackCount > gameState.whiteCount) gameState.winner = 'black';
                    else if (gameState.whiteCount > gameState.blackCount) gameState.winner = 'white';
                    else gameState.winner = 'draw';
                }
            }

            await this.updateCurrentGame(gameState);
        }

        this.aiThinking = false;
        this.renderGame(container, gameState);
    }

    getDifficultyFromMode(gameMode: GameMode): AIDifficulty {
        if (gameMode === 'pvc-easy') return 'easy';
        if (gameMode === 'pvc-normal') return 'normal';
        if (gameMode === 'pvc-hard') return 'hard';
        return 'normal';
    }

    getAIMove(gameState: GameState, difficulty: AIDifficulty): {row: number, col: number} | null {
        const validMoves: {row: number, col: number, score: number}[] = [];

        for (let i = 0; i < gameState.board.length; i++) {
            for (let j = 0; j < gameState.board[i].length; j++) {
                if (this.isValidMove(gameState, i, j)) {
                    const score = this.evaluateMove(gameState, i, j, difficulty);
                    validMoves.push({row: i, col: j, score});
                }
            }
        }

        if (validMoves.length === 0) return null;

        // 難易度に応じた選択
        if (difficulty === 'easy') {
            // 簡単: ランダムに選択
            return validMoves[Math.floor(Math.random() * validMoves.length)];
        } else if (difficulty === 'normal') {
            // 普通: 70%の確率で最善手、30%でランダム
            if (Math.random() < 0.7) {
                validMoves.sort((a, b) => b.score - a.score);
                return validMoves[0];
            } else {
                return validMoves[Math.floor(Math.random() * validMoves.length)];
            }
        } else {
            // 難しい: 常に最善手
            validMoves.sort((a, b) => b.score - a.score);
            return validMoves[0];
        }
    }

    evaluateMove(gameState: GameState, row: number, col: number, difficulty: AIDifficulty): number {
        const size = gameState.board.length;
        let score = 0;

        // 位置による重み付け（角と辺を重視）
        const weights = this.getPositionWeights(size);
        score += weights[row][col];

        // 取れる石の数を計算
        const flippedCount = this.countFlippedPieces(gameState, row, col);
        score += flippedCount * 10;

        // 難易度が高い場合、より高度な評価を追加
        if (difficulty === 'hard') {
            // モビリティ（相手の合法手を減らす）
            const mobilityScore = this.evaluateMobility(gameState, row, col);
            score += mobilityScore * 5;
        }

        return score;
    }

    getPositionWeights(size: number): number[][] {
        const weights: number[][] = Array(size).fill(null).map(() => Array(size).fill(1));

        // 角は最重要
        weights[0][0] = weights[0][size-1] = weights[size-1][0] = weights[size-1][size-1] = 100;

        // 角の隣は避ける
        if (size >= 4) {
            weights[0][1] = weights[1][0] = weights[1][1] = -20;
            weights[0][size-2] = weights[1][size-1] = weights[1][size-2] = -20;
            weights[size-2][0] = weights[size-1][1] = weights[size-2][1] = -20;
            weights[size-2][size-1] = weights[size-1][size-2] = weights[size-2][size-2] = -20;
        }

        // 辺は重要
        for (let i = 2; i < size - 2; i++) {
            weights[0][i] = weights[size-1][i] = weights[i][0] = weights[i][size-1] = 20;
        }

        return weights;
    }

    countFlippedPieces(gameState: GameState, row: number, col: number): number {
        const directions = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
        const opponent = gameState.currentPlayer === 'black' ? 'white' : 'black';
        let totalFlipped = 0;

        for (const [dx, dy] of directions) {
            const toFlip: [number, number][] = [];
            let x = row + dx, y = col + dy;
            while (x >= 0 && x < gameState.board.length && y >= 0 && y < gameState.board.length) {
                if (gameState.board[x][y] === null) break;
                if (gameState.board[x][y] === opponent) {
                    toFlip.push([x, y]);
                } else if (gameState.board[x][y] === gameState.currentPlayer) {
                    totalFlipped += toFlip.length;
                    break;
                }
                x += dx; y += dy;
            }
        }
        return totalFlipped;
    }

    evaluateMobility(gameState: GameState, row: number, col: number): number {
        // この手を打った後の相手の合法手の数を推定
        const testState = JSON.parse(JSON.stringify(gameState));
        testState.board[row][col] = testState.currentPlayer;
        this.flipPieces(testState, row, col);
        testState.currentPlayer = testState.currentPlayer === 'black' ? 'white' : 'black';

        let opponentMoves = 0;
        for (let i = 0; i < testState.board.length; i++) {
            for (let j = 0; j < testState.board[i].length; j++) {
                if (this.isValidMove(testState, i, j)) opponentMoves++;
            }
        }

        // 相手の合法手が少ないほど良い
        return -opponentMoves;
    }

    flipPieces(gameState: GameState, row: number, col: number) {
        const directions = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
        const opponent = gameState.currentPlayer === 'black' ? 'white' : 'black';
        for (const [dx, dy] of directions) {
            const toFlip: [number, number][] = [];
            let x = row + dx, y = col + dy;
            while (x >= 0 && x < gameState.board.length && y >= 0 && y < gameState.board.length) {
                if (gameState.board[x][y] === null) break;
                if (gameState.board[x][y] === opponent) toFlip.push([x, y]);
                else if (gameState.board[x][y] === gameState.currentPlayer) {
                    toFlip.forEach(([fx, fy]) => gameState.board[fx][fy] = gameState.currentPlayer);
                    break;
                }
                x += dx; y += dy;
            }
        }
    }

    updateCounts(gameState: GameState) {
        let blackCount = 0, whiteCount = 0;
        gameState.board.forEach(row => row.forEach(cell => {
            if (cell === 'black') blackCount++;
            if (cell === 'white') whiteCount++;
        }));
        gameState.blackCount = blackCount;
        gameState.whiteCount = whiteCount;
    }

    hasValidMoves(gameState: GameState): boolean {
        for (let i = 0; i < gameState.board.length; i++) {
            for (let j = 0; j < gameState.board[i].length; j++) {
                if (this.isValidMove(gameState, i, j)) return true;
            }
        }
        return false;
    }

    async updateCurrentGame(gameState: GameState) {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view) return;

        const editor = view.editor;
        const content = editor.getValue();
        const regex = /```reversi\n[\s\S]*?\n```/;
        const newBlock = '```reversi\n' + JSON.stringify(gameState, null, 2) + '\n```';
        if (regex.test(content)) {
            const cursor = editor.getCursor();
            editor.setValue(content.replace(regex, newBlock));
            editor.setCursor(cursor);
        }
    }

    showGameModeSelection() {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view) {
            new Notice('リバーシを開始するには、まずノートを開いてください。');
            return;
        }

        const modal = new GameModeSelectionModal(this.app, (mode: 'pvp' | 'ai') => {
            if (mode === 'pvp') {
                this.startNewGame('pvp', 'black');
            } else {
                this.showAIGameSettings();
            }
        });
        modal.open();
    }

    showAIGameSettings() {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view) {
            new Notice('リバーシを開始するには、まずノートを開いてください。');
            return;
        }

        const modal = new AIGameSettingsModal(this.app, (difficulty, playerColor) => {
            let gameMode: GameMode;
            switch(difficulty) {
                case 'easy': gameMode = 'pvc-easy'; break;
                case 'normal': gameMode = 'pvc-normal'; break;
                case 'hard': gameMode = 'pvc-hard'; break;
                default: gameMode = 'pvc-normal';
            }

            this.startNewGame(gameMode, playerColor);
        });
        modal.open();
    }

    async startNewGame(gameMode: GameMode, playerColor: 'black' | 'white') {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view) {
            new Notice('リバーシを開始するには、まずノートを開いてください。');
            return;
        }

        const gameState = this.createInitialGameState(gameMode, playerColor);
        const gameBlock = '```reversi\n' + JSON.stringify(gameState, null, 2) + '\n```\n';
        view.editor.replaceSelection(gameBlock);

        // プレイヤーが白の場合、AIが先手
        if (gameMode !== 'pvp' && playerColor === 'white') {
            setTimeout(() => {
                const reversiBlocks = document.querySelectorAll('.obsi-reversi-container');
                if (reversiBlocks.length > 0) {
                    const container = reversiBlocks[reversiBlocks.length - 1] as HTMLElement;
                    this.makeAIMove(container, gameState);
                }
            }, 500);
        }
    }

    async exportGame(gameState: GameState) {
        const data = JSON.stringify(gameState, null, 2);
        await navigator.clipboard.writeText(data);
        new Notice('ゲームの状態がクリップボードにコピーされました。');
    }

    addStyles() {
        if (document.getElementById('obsi-reversi-styles')) return;
        const style = document.createElement('style');
        style.id = 'obsi-reversi-styles';
        style.textContent = `
            .obsi-reversi-container{padding:20px;background:var(--background-secondary);border-radius:10px;margin:10px 0}.reversi-info{text-align:center;margin-bottom:20px;font-size:16px}.reversi-mode{color:var(--text-accent);font-weight:600;margin-bottom:8px;font-size:14px}.reversi-score{font-weight:700;margin-bottom:10px}.reversi-turn{color:var(--text-muted)}.reversi-winner{color:var(--text-accent);font-weight:700;font-size:18px}.reversi-board{display:inline-block;background:#2d5016;padding:10px;border-radius:5px;box-shadow:0 4px 6px rgba(0,0,0,.3)}.reversi-row{display:flex}.reversi-cell{width:50px;height:50px;background:#4a7c2c;border:1px solid #2d5016;display:flex;align-items:center;justify-content:center;cursor:pointer;position:relative}.reversi-cell:hover{background:#5a8c3c}.reversi-valid-move:after{content:'';width:12px;height:12px;background:hsla(0,0%,100%,.3);border-radius:50%;position:absolute}.reversi-piece{width:40px;height:40px;border-radius:50%;box-shadow:0 2px 4px rgba(0,0,0,.3)}.reversi-black{background:radial-gradient(circle at 30% 30%,#444,#000)}.reversi-white{background:radial-gradient(circle at 30% 30%,#fff,#ccc)}.reversi-controls{margin-top:20px;text-align:center}.reversi-controls button{margin:0 5px;padding:8px 16px;background:var(--interactive-accent);color:#fff;border:none;border-radius:5px;cursor:pointer}.reversi-controls button:hover{background:var(--interactive-accent-hover)}
            .game-mode-modal,.ai-settings-modal{padding:20px}.game-mode-content,.ai-settings-content{display:flex;flex-direction:column;gap:20px}.mode-buttons{display:flex;flex-direction:column;gap:15px}.mode-button{padding:20px;border:2px solid var(--background-modifier-border);background:var(--background-primary);border-radius:8px;cursor:pointer;transition:all .2s;text-align:left}.mode-button:hover{background:var(--background-modifier-hover);border-color:var(--interactive-accent)}.mode-button-title{font-size:18px;font-weight:600;margin-bottom:5px}.mode-button-desc{color:var(--text-muted);font-size:14px}.ai-setting-group{display:flex;flex-direction:column;gap:10px}.ai-setting-label{font-weight:600;margin-bottom:5px}.ai-difficulty-buttons,.ai-color-buttons{display:flex;gap:10px}.ai-option-button{padding:10px 20px;border:2px solid var(--background-modifier-border);background:var(--background-primary);border-radius:5px;cursor:pointer;transition:all .2s}.ai-option-button:hover{background:var(--background-modifier-hover)}.ai-option-button.selected{border-color:var(--interactive-accent);background:var(--interactive-accent);color:#fff}.ai-start-button{padding:12px 24px;background:var(--interactive-accent);color:#fff;border:none;border-radius:5px;cursor:pointer;font-size:16px;font-weight:600;margin-top:10px}.ai-start-button:hover{background:var(--interactive-accent-hover)}
        `;
        document.head.appendChild(style);
    }
}

class GameModeSelectionModal extends Modal {
    private onSubmit: (mode: 'pvp' | 'ai') => void;

    constructor(app: App, onSubmit: (mode: 'pvp' | 'ai') => void) {
        super(app);
        this.onSubmit = onSubmit;
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.addClass('game-mode-modal');

        contentEl.createEl('h2', { text: 'ゲームモードを選択' });

        const content = contentEl.createDiv({ cls: 'game-mode-content' });
        const buttons = content.createDiv({ cls: 'mode-buttons' });

        // PvPモード
        const pvpButton = buttons.createDiv({ cls: 'mode-button' });
        pvpButton.createEl('div', { text: '👥 プレイヤー vs プレイヤー', cls: 'mode-button-title' });
        pvpButton.createEl('div', { text: '2人で対戦します', cls: 'mode-button-desc' });
        pvpButton.onclick = () => {
            this.onSubmit('pvp');
            this.close();
        };

        // AI対戦モード
        const aiButton = buttons.createDiv({ cls: 'mode-button' });
        aiButton.createEl('div', { text: '🤖 プレイヤー vs AI', cls: 'mode-button-title' });
        aiButton.createEl('div', { text: 'コンピュータと対戦します', cls: 'mode-button-desc' });
        aiButton.onclick = () => {
            this.onSubmit('ai');
            this.close();
        };
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
}

class AIGameSettingsModal extends Modal {
    private difficulty: AIDifficulty = 'normal';
    private playerColor: 'black' | 'white' = 'black';
    private onSubmit: (difficulty: AIDifficulty, playerColor: 'black' | 'white') => void;

    constructor(app: App, onSubmit: (difficulty: AIDifficulty, playerColor: 'black' | 'white') => void) {
        super(app);
        this.onSubmit = onSubmit;
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.addClass('ai-settings-modal');

        contentEl.createEl('h2', { text: 'AI対戦設定' });

        const content = contentEl.createDiv({ cls: 'ai-settings-content' });

        // 難易度選択
        const difficultyGroup = content.createDiv({ cls: 'ai-setting-group' });
        difficultyGroup.createEl('div', { text: '難易度', cls: 'ai-setting-label' });
        const difficultyButtons = difficultyGroup.createDiv({ cls: 'ai-difficulty-buttons' });

        const difficulties: {value: AIDifficulty, label: string}[] = [
            {value: 'easy', label: '簡単'},
            {value: 'normal', label: '普通'},
            {value: 'hard', label: '難しい'}
        ];

        difficulties.forEach(({value, label}) => {
            const btn = difficultyButtons.createEl('button', { 
                text: label, 
                cls: 'ai-option-button' 
            });
            if (value === this.difficulty) btn.addClass('selected');
            btn.onclick = () => {
                difficultyButtons.querySelectorAll('.ai-option-button').forEach((b: Element) => b.removeClass('selected'));
                btn.addClass('selected');
                this.difficulty = value;
            };
        });

        // 色選択
        const colorGroup = content.createDiv({ cls: 'ai-setting-group' });
        colorGroup.createEl('div', { text: 'あなたの色', cls: 'ai-setting-label' });
        const colorButtons = colorGroup.createDiv({ cls: 'ai-color-buttons' });

        const colors: {value: 'black' | 'white', label: string}[] = [
            {value: 'black', label: '⚫ 黒 (先手)'},
            {value: 'white', label: '⚪ 白 (後手)'}
        ];

        colors.forEach(({value, label}) => {
            const btn = colorButtons.createEl('button', { 
                text: label, 
                cls: 'ai-option-button' 
            });
            if (value === this.playerColor) btn.addClass('selected');
            btn.onclick = () => {
                colorButtons.querySelectorAll('.ai-option-button').forEach((b: Element) => b.removeClass('selected'));
                btn.addClass('selected');
                this.playerColor = value;
            };
        });

        // 開始ボタン
        const startBtn = content.createEl('button', { text: 'ゲーム開始', cls: 'ai-start-button' });
        startBtn.onclick = () => {
            this.onSubmit(this.difficulty, this.playerColor);
            this.close();
        };
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
}

class ObsiReversiSettingTab extends PluginSettingTab {
    plugin: ObsiReversiPlugin;

    constructor(app: App, plugin: ObsiReversiPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();
        containerEl.createEl('h2', { text: 'Obsi-Reversi Settings' });

        new Setting(containerEl)
            .setName('Board Size')
            .setDesc('ボードのサイズ (偶数、4〜12を推奨)')
            .addText(text => text
                .setPlaceholder('8')
                .setValue(this.plugin.settings.boardSize.toString())
                .onChange(async (value) => {
                    const size = parseInt(value, 10);
                    if (!isNaN(size) && size >= 4 && size <= 12 && size % 2 === 0) {
                        this.plugin.settings.boardSize = size;
                        await this.plugin.saveSettings();
                    }
                }));

        new Setting(containerEl)
            .setName('Default Game Mode')
            .setDesc('新規ゲームのデフォルトモード')
            .addDropdown(dropdown => dropdown
                .addOption('pvp', 'プレイヤー vs プレイヤー')
                .addOption('pvc-easy', 'vs AI (簡単)')
                .addOption('pvc-normal', 'vs AI (普通)')
                .addOption('pvc-hard', 'vs AI (難しい)')
                .setValue(this.plugin.settings.defaultGameMode)
                .onChange(async (value) => {
                    this.plugin.settings.defaultGameMode = value as GameMode;
                    await this.plugin.saveSettings();
                }));

        new Setting(containerEl)
            .setName('Default Player Color')
            .setDesc('AI対戦時のデフォルトプレイヤー色')
            .addDropdown(dropdown => dropdown
                .addOption('black', '黒 (先手)')
                .addOption('white', '白 (後手)')
                .setValue(this.plugin.settings.defaultPlayerColor)
                .onChange(async (value) => {
                    this.plugin.settings.defaultPlayerColor = value as 'black' | 'white';
                    await this.plugin.saveSettings();
                }));
    }
}
