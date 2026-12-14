// Tipos de shared/chess960.js (el código es JS para que lo use también el servidor).
import type { Chess } from 'chess.js';

export declare const STANDARD_ID: number;
export declare function backRank(n: number): string;
export declare function startFen960(n: number): string;
export declare function random960(random?: () => number): number;

/**
 * Chess960 tiene la misma forma que chess.js en lo que usa la app, así que
 * se trata como un Chess. Lo que no tiene: undo, load, put/remove, ascii.
 */
export declare function createChess(variant?: string, startFen?: string): Chess;
export declare function engineFen(chess: Chess): string;
