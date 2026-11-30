// Build-time constants and the virtual catalogue module (see packages/web/vite.config.ts).
declare const __BA_VERSION__: string;
declare const __BA_DEMO__: boolean;
/** A build made to look at the design before the Gumroad products exist: made-up offers where the real ones are missing (BA_PLACEHOLDER_PLANS=1). */
declare const __BA_PLACEHOLDER_PLANS__: boolean;
/** A build made to test Paddle's checkout before its switch is on (BA_PADDLE=1; core/entitlements/paddle.ts). */
declare const __BA_PADDLE__: boolean;

declare module 'virtual:catalogue' {
  import type { Catalogue } from '../catalogue/types.ts';
  const catalogue: Catalogue;
  export default catalogue;
}

/** The 3D stage of the welcome tour (design/onboarding/scene.mjs, the art director's file, plain JavaScript). */
declare module '*/onboarding/scene.mjs' {
  export interface StageStats { frames: number; p50: number; p95: number; calls: number; triangles: number; tier: number }
  /** Where the labels of the space page sit, as fractions of the stage (x to the right, y downwards). */
  export interface StageLabels { players: number; distance: { x: number; y: number }; device: { x: number; y: number }; space: { x: number; y: number } }
  export interface StageOptions {
    theme?: 'light' | 'dark';
    step?: number;
    /** A picture for capture: the drawing buffer is kept and the background is opaque. */
    capture?: boolean;
    tier?: number;
    reducedMotion?: boolean;
    onLabels?: (labels: StageLabels | null) => void;
  }
  export interface Stage {
    start(): void;
    stop(): void;
    setStep(n: number, o?: { instant?: boolean; logoBand?: boolean }): void;
    setRegions(list: readonly string[]): void;
    setDevice(kind: string): void;
    setPlayers(n: number): void;
    setTier(n: number): void;
    readonly tier: number;
    renderAt(t: number): void;
    resetStats(): void;
    stats(): StageStats;
    dispose(): void;
  }
  export function createStage(canvas: HTMLCanvasElement, opts?: StageOptions): Stage;
}

interface Window {
  /** Development and test builds only: the running app and the hooks tests use. */
  __BA__?: import('./app/app.ts').App;
  /** Development and test builds only: the friends ports the app runs on (the real ones carry the social client as `client`). */
  __BA_SOCIAL_PORTS__?: import('./social/port.ts').SocialServices & { client?: unknown };
  __BA_TEST__?: { timeScale?: number; roundSeconds?: number; social?: boolean | string;
    /** Pins the 3D quality tier (Settings' Low, Medium, High) instead of the governor's guess. */
    quality?: 'low' | 'medium' | 'high';
    /** The moving game tiles of the home page play in this scripted browser too (they never do for a script otherwise). */
    clips?: boolean;
    /** What a quick match finds in the practice friends port: a lobby at once, or nobody. */
    socialQuick?: 'lobby' | 'never'; plan?: 'free' | 'pro' | 'family'; /** the free plan's one round a day and the offer after a round (both off in hooked tests unless asked) */ dailyLimit?: boolean; offer?: boolean; forceDemo?: boolean; keyboard?: boolean; desk?: boolean;
    /** Let the game signal (app/signal.ts) go out from an automated browser too: the signal tests, which look at what a round sends. */
    signals?: boolean;
    /** The player is in the last days of a free trial: it ends this many hours from now. */
    trial?: { endsInHours: number; where?: 'web' | 'play'; cancelled?: boolean; email?: 'offer' | 'none' };
    /** What a published build shows while nothing can be bought: no offers, a note. */
    billing?: 'unavailable' | 'checking';
    /** The welcome tour: 'static' draws the stage once, still (pictures and tests), 'fallback' shows the pre-rendered pictures, 'first' is a first-timer for whom the hero's "Play free" opens the tour (a script never is one, in a published build). */
    tour?: 'static' | 'fallback' | 'first';
    /** How long a race against a recording lasts, in seconds, at least 15 (tests; a published build has the game's round, half a minute to a minute and a half). */
    raceSeconds?: number;
    /** A score duel of the practice session (duel links): about how many points a second the practice player makes. */
    scorePerSec?: number;
    /** The signed Pro token a room shows the Worker (tests whose Worker holds the key it was signed with): a build that keeps the plan in memory has none of its own. */
    proToken?: string;
    /** Players added to a fresh device before the app starts (the plan must be 'family'); `active` is the one that plays. */
    players?: { name: string; kid?: boolean; avatar?: string; active?: boolean }[] };
}
