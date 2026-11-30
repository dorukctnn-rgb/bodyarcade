// The browser app: it owns the settings, the language, the plan and the router, draws the page for each address with
// the same views the page generator uses, and handles what the player does (clicks, forms, the round).
import type { Plan, Session } from '../../../core/types/index.ts';
import { detectUiCapabilities, type UiCapabilities } from '../../../core/ui/capabilities.ts';
import { openDialog, type DialogHandle } from '../../../core/ui/dialog.ts';
import { firstRunHtml, parseFirstRun, unitsFor, type FirstRunNumbers, type FirstRunView, type Units } from './first-run.ts';
import { detectLang, isLang, LANG_INFO, type I18n, type Lang, type StringKey } from '../../../core/ui/i18n/index.ts';
import { createLiveRegion, type LiveRegion } from '../../../core/ui/live-region.ts';
import { createNavigation, type Matched, type Navigation, type RouteChange } from '../../../core/ui/router.ts';
import { describeOffer, shouldShowPaywallAfterRound, type PaywallInfo } from '../../../core/ui/plans.ts';
import { PADDLE_WEB_CHECKOUT, isPaddleKey } from '../../../core/entitlements/paddle.ts';
import { createPaddleCheckout, paddlePreview, type PaddleCheckout } from './paddle-checkout.ts';
import { applySettingsToDocument, createSettingsStore, type Settings, type SettingsStore } from '../../../core/ui/settings.ts';
import { createToaster, type Toaster } from '../../../core/ui/toast.ts';
import { createStore, type BodyArcadeStore, type StorageLike, type StoreNamespace } from '../../../core/store/store.ts';
import type { ProfileBook, ProfileDefaults, ProfileRules, ProfileSpace } from '../../../core/store/index.ts';
import type { Arcade, PlanStepReport, RunReport } from '../../../core/store/arcade.ts';
import type { AchievementDef } from '../../../core/store/achievements.ts';
import type { ChallengeResult } from '../../../core/store/daily-challenge.ts';
import type { HabitView } from '../../../core/store/habit.ts';
import { browserStorage } from '../../../core/store/store.ts';
import type { SyncPort } from '../../../core/store/sync-docs.ts';
import type { PlanProgress, PlanRunView, WorkoutPlan } from '../../../core/store/workout-plans.ts';
import { localized } from '../../../core/ui/i18n/localized.ts';
import { languageOffer } from './lang-offer.ts';
import { leanoOffer } from './leano-offer.ts';
import { readDeviceSignals } from '../../../core/device/capabilities.ts';
import type { Catalogue, ShellGame } from '../../catalogue/types.ts';
import { gameById, gameBySlug } from '../../catalogue/filter.ts';
import { mappedAssets, devAssets, type AssetResolver } from '../assets.ts';
import type { ViewContext } from '../context.ts';
import { accessOf, dayKey, hasPro, titleOf } from '../context.ts';
import { makeContext } from '../make-context.ts';
import { EMPTY_STATE, renderPage, SITE_ORIGIN, type PageState } from '../pages.ts';
import { INDEXED_LANGS, router, type RouteId } from '../routes.ts';
import type { GameData } from '../views/game.ts';
import type { HomeData } from '../views/home.ts';
import { confirmHtml, type ConfirmOptions } from '../views/misc.ts';
import { defaultPaywallState, selectedOffer, type KeyStatus, type PaywallState } from '../views/paywall.ts';
import { NO_HOME_DATA } from '../views/home.ts';
import { NO_PLANS_DATA, stepHref, type PlanPanel } from '../views/plans.ts';
import type { RoundProgress, RoundResult } from '../views/results.ts';
import { defaultSetup, lockedChoice, playHref, sanitizeSetup, setupFields, setupFromForm, setupFromQuery, type SetupState } from '../views/setup.ts';
import { worldAllowed } from '../views/worlds.ts';
import { applyHead, readAssetMap, swap } from './dom.ts';
import { localEntitlements } from './entitlements.ts';
import { checkoutWithSource, sourceOf } from './pro-source.ts';
import { hasPlayed, makeArcade, recentBests, runInputOf, secondsByDay, weekStats } from './arcade.ts';
import { hudModeFor, PlayController, type PlayHost } from './play.ts';
import { clipAllowed, createClipRecorder, type ClipFile } from './clip.ts';
import { browserPorts, OfflineController, warmEngine } from './offline.ts';
import { DEFAULT_REMINDER_TIME, parseTime, REMINDER_FILE, reminderCalendar } from '../../../core/ui/reminder.ts';
import { ReplayRecorder, type ReplayClip } from './replay.ts';
import { mountReplay, type ReplayPlayer } from './replay-view.ts';
import { WelcomeController, type WelcomeHost } from './welcome.ts';
import { askParentGate, ProfilesController, type ProfilesHost } from './profiles.ts';
import { factsOf, OPEN_RULES, type PlayerFacts } from './profiles-model.ts';
import { GhostBook } from '../../../core/net/ghost-book.ts';
import { GhostRace } from '../../../core/net/ghost-race.ts';
import { decodeRun, type GhostRun } from '../../../core/net/ghost.ts';
import { keyValueOf } from '../../../core/store/index.ts';
import { canRace } from './duel.ts';
import { openGhostDialog, type GhostDialogHost } from './ghost-dialog.ts';
import { ghostMenu, ghostParam, ghostRunOf, ghostSource, parseGhost, raceMsOf, type GhostMenu, type GhostSpec, type RaceOutcome, type RaceSource, type RaceStageMount, type RaceWorld } from './race.ts';
import { firstDifficulty, FIRST_GAME_ID, FIRST_SECONDS, initialTour, isAutomated, playFreeOpensTour, stepFrom, type TourState, type TourStep } from './welcome-model.ts';
import { startTileClips } from './tile-clips.ts';
import { startHeroReel } from './hero-reel.ts';
import { startHowScene } from './how-scene.ts';
import { startHeroLive } from './hero-live.ts';
import { startMotionCards } from './motion-cards.ts';
import { startHomeBand } from './home-band.ts';
import type { BillingPort, EntitlementsPort, SessionFactory } from './ports.ts';
import { ROUND_WORD_EVENTS, roundWord, sendSignal, type SignalEvent } from './signal.ts';
import type { RestoreOutcome } from '../../../core/entitlements/port.ts';
import { roomOfRoute, SocialController, SOCIAL_ROUTES, type SocialHost } from './social.ts';
import { liveSource } from './live-race.ts';
import { mountLiveStage } from './live-stage.ts';
import { lrText } from './live-strings.ts';
import type { SocialServices } from '../social/port.ts';
import { buildRoundResult, caloriesFor } from './results.ts';
import { ShareModes } from './share-modes.ts';
import { SHORT_VARIANT } from './short-round.ts';

/** What a session factory needs from the app: where the store is, the words, and the player's switches. */
export interface AppServices {
  store: BodyArcadeStore;
  i18n(): I18n;
  reducedMotion(): boolean;
  soundOn(): boolean;
  quiet(): boolean;
}

export interface AppOptions {
  win: Window & typeof globalThis;
  catalogue: Catalogue;
  version: string;
  /** Development and test builds: the practice session, test hooks and the demo license key. */
  demo: boolean;
  storage?: StorageLike | null;
  /** The page's own store, when there are no players (tests that build the app by hand); with `profiles` every record is the active player's. */
  store?: BodyArcadeStore;
  /** The players of this device and what each may do (core/store/profiles.ts). */
  profiles?: ProfileBook;
  /** The Family plan is sold: the players screen may offer to add players to a device that has none to add yet. */
  family?: boolean;
  /** The Room verifies the host's Pro before a Pro game starts: the paywall may say that rooms play the host's Pro games. */
  roomsPro?: boolean;
  /** Paddle's checkout in a build made to test it (BA_PADDLE=1); the published switch is PADDLE_WEB_CHECKOUT, and one browser can try it with #paddle-preview. */
  paddle?: boolean;
  /**
   * A round on this game is played by a stand-in for a person (the practice session of development and test builds): what it keeps is
   * kept like a camera round's, so the tests of the record, the habit and the plans do not need a camera. A published build has none.
   */
  bodyIsSimulated?: (gameId: string) => boolean;
  entitlements?: EntitlementsPort;
  /** The offers, what the paywall may say where the page runs, and the free trial: from core/entitlements (billing.ts). */
  billing: BillingPort;
  sessionFactory?: SessionFactory;
  /** Makes the session factory once the app's services exist (the real session needs the store and the words). */
  makeSessionFactory?: (s: AppServices) => SessionFactory;
  /**
   * The social client as the arcade's document sync wants it (its loadSync and updateSync), once there is a profile; null before.
   * Whoever wires the real social client (builder UX, in boot.ts) hands it over here: the streak, the daily challenge and the plans
   * then follow the player to a second device.
   */
  syncPort?: () => SyncPort | null;
  /** Friends, lobbies and rooms: the social client and the live client behind the ports. Off (null) until the social server exists. */
  social?: SocialServices | null;
  /**
   * The friends services are not there yet but will be: they are being started in the background, or they wait for the main player
   * (a page opened under a child's profile asks the service nothing). Their pages wait, or say who to ask, instead of looking missing;
   * attachSocial() and noSocial() end the wait.
   */
  socialComing?: boolean;
  /** The player pressed something that starts a round: the place to unlock the sound. */
  onPlayGesture?: () => void;
  /** Called when a round's page goes away, so the session factory can give back what it holds. */
  onRoundEnded?: () => void;
}

const PIP_ORDER = ['bottom-right', 'bottom-left', 'top-left', 'top-right', 'hidden'] as const;

/** What "Restore purchases" says when it found nothing to restore: the reason, not "checkout is not open". */
const RESTORE_FAILURE: Readonly<Record<Exclude<RestoreOutcome, 'restored'>, StringKey>> = {
  none: 'paywall.restore.none',
  network: 'paywall.restore.network',
  server: 'paywall.restore.server',
  refunded: 'paywall.key.err.refunded',
  ended: 'paywall.key.err.ended',
  limit: 'paywall.restore.limit',
};

/** The language a visitor gets when the address has no language and they never chose one: only complete translations. */
export function autoLang(preferred: readonly string[] | undefined): Lang {
  const l = detectLang(preferred);
  return INDEXED_LANGS.includes(l) ? l : 'en';
}

export class App {
  private readonly o: AppOptions;
  private readonly win: Window & typeof globalThis;
  private readonly doc: Document;
  private readonly host: HTMLElement;
  private store: BodyArcadeStore;
  private shell: StoreNamespace;
  private settings: SettingsStore;
  private offSettings: (() => void) | null = null;
  /** The players of this device, and the one that is playing. */
  private readonly book: ProfileBook | null;
  private space: ProfileSpace | null;
  private readonly profiles: ProfilesController | null;
  /** Offline play of the Android app (settings, "This app"): what body tracking is saved on this phone. Null on the web. */
  private readonly offline: OfflineController | null;
  private engineWarmed = false;
  /** The time in the daily reminder's field, kept while the page is drawn again. */
  private reminderTime = DEFAULT_REMINDER_TIME;
  private entitlements: EntitlementsPort;
  private billing: BillingPort;
  private offEntitlements: (() => void) | null = null;
  private offBilling: (() => void) | null = null;
  /** The notice of a free trial was closed for this visit: the next open shows it again. */
  private trialDismissed = false;
  private trialLoading = false;
  /** The Paddle checkout of the web build (paddle-checkout.ts); its restore link and unfinished claim are taken up once the real entitlements are there. */
  private readonly paddle: PaddleCheckout;
  /** Paddle sells here: the published switch, a test build (BA_PADDLE=1) or this browser's preview (#paddle-preview). */
  private readonly paddleSwitch: boolean;
  private paddleResumed = false;
  private readonly live: LiveRegion;
  private readonly toaster: Toaster;
  private readonly games: readonly ShellGame[];
  private readonly assets: AssetResolver;
  private readonly factory: SessionFactory | undefined;
  private nav!: Navigation<RouteId>;
  private caps: UiCapabilities;
  /** An iPhone or an iPad that is not the Android app's page: the Leano card may be drawn (app/leano-offer.ts, views/leano.ts). */
  private readonly leano: boolean;
  private lang: Lang = 'en';
  private route: Matched<RouteId> | null = null;
  private state: PageState = { ...EMPTY_STATE };
  /** Everything the player does, kept as facts: runs and bests, the habit, the challenge of the day, the workout plans. */
  private arcade: Arcade;
  /** What the page on the screen showed of the players when it was drawn (see shownOfPlayers). */
  private shown = '';
  /** The round that is on the stage is a game of the workout plan that is going. */
  private planRound = false;
  private restTimer: ReturnType<typeof setInterval> | null = null;
  private play: PlayController | null = null;
  /** The welcome tour that is on the screen. */
  private tour: WelcomeController | null = null;
  /** The first-visit window (first-run.ts), while it is open. */
  private firstRun: DialogHandle | null = null;
  /** The round on the stage is the first game of the welcome tour. */
  private firstRound = false;
  /** The round on the stage is a short round (the desk break's step, a family round): its length in seconds, else null. */
  private shortSec: number | null = null;
  /** The vertical clip and the two modes (share-modes.ts). */
  private modesCache: ShareModes | null = null;
  /** The clip of the last round, as a file (to share) and as an address for the page (to show and to save). One at a time. */
  private clipBlob: Blob | null = null;
  private clipUrl: string | null = null;
  /**
   * The skeleton replay of a miss: the recorder that collects the landmarks of a round with the camera (replay.ts), the window it hands over when the
   * round ends (kept only until the results screen is left), the player that draws it, and whether it has been played for this round.
   */
  private replayRec: ReplayRecorder | null = null;
  private replayClip: ReplayClip | null = null;
  private replayPlayer: ReplayPlayer | null = null;
  private replayPlayed = false;
  /** The recordings each player keeps, read once per player and let go when the player changes. */
  private readonly ghostBooks = new Map<string, GhostBook>();
  /** What the race on the stage was asked for (`?ghost=`): "Race again" asks for the same kind of race. */
  private raceParam: string | null = null;
  /** The room whose race is on the stage (`?room=`): the results go back to it, and its rematch is its next race. */
  private raceRoom: string | null = null;
  /** The stage of a room's race waits for the room (the friends services, or joining it again after a reload) before the round begins. */
  private stageWait: { code: string; token: number } | null = null;
  private stageToken = 0;
  /** The results of a room's race follow the room (who wants a rematch, who left) while they are on the screen. */
  private offRoomWatch: (() => void) | null = null;
  /** Stops the moving game tiles of the page on the screen (tile-clips.ts). */
  private stopClips: (() => void) | null = null;
  /** Back during a round: the page goes forward again and asks ('restoring'); a yes goes back for real ('leaving'). */
  private backGuard: 'idle' | 'restoring' | 'leaving' = 'idle';
  private social: SocialController | null;
  /** The friends services are on their way (see AppOptions.socialComing). */
  private socialComing: boolean;
  private plan: Plan;
  private capsTimer: ReturnType<typeof setTimeout> | null = null;
  /** The choices on each game's page, kept while the app is open. */
  private readonly setups = new Map<string, SetupState>();
  /** How many times the player moved inside the app: a close button goes back only when there is a back. */
  private moves = 0;
  private readonly cleanups: (() => void)[] = [];

  constructor(o: AppOptions) {
    this.o = o;
    this.win = o.win;
    this.doc = o.win.document;
    this.host = this.doc.getElementById('app') as HTMLElement;
    this.games = o.catalogue.games;
    this.book = o.profiles ?? null;
    this.space = this.book ? this.book.open() : null;
    this.store = this.space?.store ?? o.store ?? createStore({ ...(o.storage !== undefined ? { storage: o.storage } : {}) });
    this.shell = this.store.ns('shell');
    const first = !this.shell.has('settings');
    this.settings = createSettingsStore(this.shell);
    this.caps = this.detectCaps();
    this.leano = leanoOffer(readDeviceSignals(this.win));
    if (first && this.caps.tv) this.settings.set({ bigText: true });
    if (first && this.space) this.applyDefaults(this.space.profile.defaults);
    this.syncSeated(true);
    this.profiles = this.book ? new ProfilesController(this.profilesHost()) : null;
    this.offline = this.caps.platform === 'android-app' ? new OfflineController(browserPorts(this.win), this.offlineHost()) : null;
    this.entitlements = o.entitlements ?? localEntitlements({
      demo: o.demo,
      isFreeGame: (id) => this.games.find((g) => g.id === id)?.free === true,
      initial: this.shell.get('plan', { version: 1, parse: (r) => (r === 'pro' || r === 'family' || r === 'lifetime' || r === 'free' ? r : null) }, 'free' as Plan),
      save: (p) => this.shell.set('plan', p),
    });
    this.plan = this.entitlements.plan();
    this.billing = o.billing;
    const map = readAssetMap(this.doc);
    this.assets = Object.keys(map).length > 0 ? mappedAssets(map) : devAssets;
    this.arcade = this.buildArcade();
    this.live = createLiveRegion(this.doc as never);
    this.toaster = createToaster(this.doc as never, this.live);
    this.paddleSwitch = PADDLE_WEB_CHECKOUT || o.paddle === true || paddlePreview(this.win);
    this.paddle = createPaddleCheckout({
      win: this.win,
      t: (k, v) => this.ctx().i18n.t(k, v),
      lang: () => this.lang,
      activate: (key) => this.entitlements.activate(key),
      onPro: (plan, via) => {
        this.plan = plan as Plan;
        this.state = { ...this.state, paywall: null };
        this.rerender();
        if (via !== 'checkout') this.toaster.show(this.ctx().i18n.t('paddle.restore.applied'));
      },
      onRestoreFailed: () => this.toaster.show(this.ctx().i18n.t('paddle.restore.failed'), { kind: 'warn' }),
      source: () => sourceOf(this.win as never),
      onStep: (step, plan) => this.signal(step, plan, 'paddle'),
    });
    this.social = o.social ? new SocialController(this.socialHost(), o.social) : null;
    this.socialComing = !this.social && o.socialComing === true;
    // The games keep their own records in the store of whoever plays: a getter, so a round after a change of player writes to the new one.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.factory = o.sessionFactory ?? o.makeSessionFactory?.({
      get store(): BodyArcadeStore { return self.store; },
      i18n: () => this.ctx().i18n, reducedMotion: () => this.reducedMotion(), soundOn: () => this.currentSettings().sound, quiet: () => this.currentSettings().quiet,
    });
  }

  // ---- the players ----------------------------------------------------------------------------------------------------

  /** The arcade of the player that is playing: their record, their rules, their sync (only the main player syncs). */
  private buildArcade(): Arcade {
    const arcade = this.space
      ? this.space.arcade({ games: () => this.games, paid: () => this.plan !== 'free', syncPort: () => this.o.syncPort?.() ?? null })
      : makeArcade({
        store: this.store, games: () => this.games, can: (f) => this.entitlements.can?.(f) ?? false, paid: () => this.plan !== 'free',
        seated: () => this.currentSettings().seated, syncPort: () => this.o.syncPort?.() ?? null,
      });
    // A player who comes back from the live site brings the runner's record, once (only the main player's record takes it).
    const legacy = browserStorage();
    if (legacy) { try { arcade.importLegacy(legacy); } catch { /* the record starts empty */ } }
    return arcade;
  }

  /** What the rules of whoever plays allow. A device without players (a test) allows everything. */
  private rules(): ProfileRules { return this.space?.rules ?? OPEN_RULES; }

  private playerFacts(): PlayerFacts | null {
    const book = this.book;
    if (!book) return null;
    const cap = book.capacity();
    return factsOf(book.active(), { players: book.list().filter((p) => p.state === 'ready').length, capacity: { max: cap.max, used: cap.used } });
  }

  /** A new player starts from the defaults of their kind (a child: quiet, gentle, no weight), once, when they have no settings yet. */
  private applyDefaults(d: ProfileDefaults): void {
    this.settings.set({ seated: d.seated, quiet: d.quiet ?? false, ...(d.level ? { level: d.level } : {}), ...(d.weightKg === null ? { weightKg: null } : {}) });
  }

  /**
   * Sitting is the profile's own setting (the book keeps the one copy; the arcade's plans read it): the settings follow it, except
   * the first time the one-player version's choice is carried over to the main player.
   */
  private syncSeated(initial: boolean): void {
    const book = this.book;
    if (!book) return;
    const p = book.active();
    const carry = initial && (book.migration.kind === 'single' || book.migration.kind === 'fresh') && this.currentSettings().seated && !p.seated;
    if (carry) book.update(p.id, { seated: true });
    else if (this.currentSettings().seated !== p.seated) this.settings.set({ seated: p.seated });
  }

  /** The tour keeps its answers: the seat goes to the profile (its one copy), the rest to the settings. */
  private saveSettings(patch: Partial<Settings>): void {
    const { seated, ...rest } = patch;
    this.settings.set(rest);
    if (seated !== undefined) this.saveSeated(seated);
  }

  /** The settings changed the player's seat: the profile says so too. */
  private saveSeated(on: boolean): void {
    this.settings.set({ seated: on });
    const book = this.book;
    if (book) book.update(book.active().id, { seated: on });
  }

  /** A different player plays now, or the one that plays was cleared: everything the app holds of the old record is let go and built again from the new. */
  private played(space: ProfileSpace): void {
    if (!this.book) return;
    const first = !space.store.ns('shell').has('settings');
    this.space = space;
    this.store = space.store;
    this.shell = this.store.ns('shell');
    this.offSettings?.();
    this.settings = createSettingsStore(this.shell);
    if (first) this.applyDefaults(space.profile.defaults);
    this.syncSeated(false);
    this.offSettings = this.settings.subscribe(() => this.apply());
    this.arcade = this.buildArcade();
    this.setups.clear();
    this.ghostBooks.clear();
    this.state = { ...EMPTY_STATE };
    this.trialDismissed = false;
    this.endTour();
    this.apply();
    this.profiles?.refresh();
  }

  private profilesHost(): ProfilesHost {
    const book = this.book as ProfileBook;
    return {
      document: this.doc,
      context: () => this.ctx(),
      book,
      played: (space) => { this.played(space); },
      updated: () => { this.syncSeated(false); this.rerender(); },
      go: (href, o) => this.nav.go(href, o ?? {}),
      toast: (text, kind) => { this.toaster.show(text, kind ? { kind } : {}); },
      announce: (text) => this.live.announce(text),
      confirm: (o) => this.confirm(o),
      redraw: () => { this.rerender(); },
      now: () => Date.now(),
    };
  }

  /**
   * What the pages show of the players: who plays and what their rules say, how many there are, and on the players screen the cards.
   * A change of the book that leaves it as it was (a seat switched, the question at start) draws nothing again: the switch the player
   * just pressed stays the element they pressed, and focus stays where it was.
   */
  private shownOfPlayers(): string {
    const book = this.book;
    if (!book) return '';
    const cards = this.route?.id === 'profiles' ? book.picker().cards.map((c) => [c.id, c.name, c.avatar, c.kid, c.state, c.active, c.lastUsedAt]) : [];
    return JSON.stringify([this.playerFacts(), cards, this.route?.id === 'profiles' ? book.picker().notice : null]);
  }

  /** The book moved (another tab, the plan ended, the player's own action): follow it. */
  private onBookChange(e: { active: string }): void {
    if (!this.book || !this.space) return;
    if (e.active !== this.space.id) this.played(this.book.open());
    this.profiles?.refresh();
    if (this.route && this.route.id !== 'play' && this.shownOfPlayers() !== this.shown) this.render();
  }

  // ---- context -----------------------------------------------------------------------------------------------------

  /**
   * What this device offers. A test can say a keyboard is there (a phone-sized window in a test browser has none worth using), and in
   * development and test builds so does an address that asks for the keyboard (`?input=keyboard`): a tool that opens a round at a phone's
   * size reaches the round and its results without a keyboard to press. A published build ignores both: a phone has its touch screen
   * (swipes, for the games that have them) and no keys.
   */
  private detectCaps(): UiCapabilities {
    const hooks = this.o.demo ? this.win.__BA_TEST__ : undefined;
    const asked = this.o.demo && new URLSearchParams(this.win.location.search).get('input') === 'keyboard' ? true : undefined;
    const keyboard = hooks?.keyboard ?? asked;
    return detectUiCapabilities(this.win, keyboard !== undefined ? { keyboard } : {});
  }

  private currentSettings(): Readonly<Settings> { return this.settings.get(); }

  private context(url: string, lang: Lang = this.lang): ViewContext {
    const pay = this.billing.paywall();
    return makeContext({
      lang, games: this.games, url, settings: this.currentSettings(), caps: this.caps, plan: this.plan, plans: pay.plans, paywall: this.paddleOn(pay.info) ? { ...pay.info, paddle: { on: true, purchase: this.paddle.hasPurchase() } } : pay.info,
      // The notice of a trial and its reminder are about buying: a child's screens say nothing of it unless a grown-up has opened them.
      trial: this.trialDismissed || this.rules().purchase !== 'open' ? null : this.billing.trial.notice(), assets: this.assets,
      player: this.playerFacts(),
      // The bar that offers the Turkish page on an English one: only for a visitor who never chose a language.
      langOffer: languageOffer(this.currentSettings().lang, this.preferredLang(), lang),
      // The card of our body-measurement app for an iPhone or an iPad (views/leano.ts): decided once, from the device.
      leano: this.leano,
      // The friends pages exist when the services are there or on their way; whether the player may use them is the player's rules.
      flags: { social: this.hasSocial() && this.rules().online, family: this.o.family === true, socialChild: this.hasSocial() && !this.rules().online, roomsPro: this.o.roomsPro === true }, version: this.o.version, server: false,
    });
  }

  private ctx(): ViewContext { return this.context(this.urlNow()); }

  private hasSocial(): boolean { return this.social !== null || this.socialComing; }

  private urlNow(): string { return `${this.win.location.pathname}${this.win.location.search}`; }

  private reducedMotion(): boolean {
    const m = this.currentSettings().motion;
    return m === 'reduce' || (m === 'system' && !!this.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  private apply(): void {
    const s = this.currentSettings();
    const info = LANG_INFO.find((l) => l.code === this.lang);
    applySettingsToDocument(this.doc, s, this.lang, info?.tag ?? this.lang, this.reducedMotion());
  }

  // ---- start -------------------------------------------------------------------------------------------------------

  start(): void {
    this.nav = createNavigation<RouteId>({ win: this.win as never, router, onRoute: (c) => this.onRoute(c), onError: (e) => console.error(e) });
    this.on(this.doc, 'click', (e) => this.onClick(e as MouseEvent));
    this.on(this.doc, 'change', (e) => this.onChange(e));
    this.on(this.doc, 'input', (e) => this.onInput(e));
    this.on(this.doc, 'submit', (e) => this.onSubmit(e));
    this.on(this.win, 'offline', () => this.toaster.show(this.ctx().i18n.t('toast.offline'), { kind: 'warn' }));
    this.on(this.doc, 'visibilitychange', () => {
      if (this.doc.hidden) return;
      void this.arcade.sync.sync();
      // Back at the front: Google Play's plans may have been missing on the Pro page (it asks again, and the page says it is checking).
      if (this.plan === 'free' && this.billing.refresh?.() && this.route?.id === 'pro') this.render();
    });
    void this.arcade.sync.sync();
    this.on(this.win, 'resize', () => this.onResize());
    this.on(this.win, 'orientationchange', () => this.onResize());
    this.watchBilling();
    this.watchEntitlements();
    void this.offline?.refresh();
    this.offSettings = this.settings.subscribe(() => this.apply());
    if (this.book) this.cleanups.push(this.book.onChange((e) => this.onBookChange(e)));
    this.social?.start();
    this.apply();
    this.nav.start();
    // The real entitlements were there before the first page (the usual case): a restore link or an unfinished claim is taken
    // up now; when they come late, attach() does it. A restore link opened in a tab already on the site arrives as a new hash.
    if (this.o.entitlements) this.resumePaddle();
    this.on(this.win, 'hashchange', () => { if (/[#&]restore=/.test(this.win.location.hash) && this.paddleOn(this.billing.paywall().info)) void this.paddle.resume(); });
  }

  /** The friends services arrived after the page started (the first page does not wait long for them): the Friends tab appears. */
  attachSocial(svc: SocialServices): void {
    if (this.social) return;
    this.socialComing = false;
    this.social = new SocialController(this.socialHost(), svc);
    this.social.start();
    this.social.enter(this.route);
    this.rerender();
    // the stage of a room's race that waited for the friends services begins now
    if (this.route?.id === 'play' && this.stageWait) this.render();
  }

  /** The services will not come (this site has no friends service): their pages are not there, as before. */
  noSocial(): void {
    if (this.social || !this.socialComing) return;
    this.socialComing = false;
    this.rerender();
    if (this.route?.id === 'play' && this.stageWait) this.render();
  }

  private watchEntitlements(): void {
    this.offEntitlements?.();
    this.offEntitlements = this.entitlements.onChange((p) => { this.plan = p; this.state = { ...this.state, paywall: null }; this.rerender(); });
  }

  /** Google Play's plans arrive (or the looks for them end) after the Pro page was drawn: the Pro page is drawn again, and nothing else is. */
  private watchBilling(): void {
    this.offBilling?.();
    this.offBilling = this.billing.onChange?.(() => this.billingChanged()) ?? null;
  }

  private billingChanged(): void {
    if (this.route?.id !== 'pro') return;                    // the other pages ask the billing afresh whenever they are drawn
    // A redraw must not take away what someone is typing: the licence key box stays open with its text.
    const box = this.doc.querySelector<HTMLDetailsElement>('details.k-keybox');
    const typed = this.doc.querySelector<HTMLInputElement>('#pw-key')?.value ?? '';
    const showedPlans = this.doc.querySelector('[data-action="buy"]') !== null;
    const st = this.state.paywall;
    if (st) {
      // The plan "selected" before any plan was there is only the page's own guess: take the one the plans recommend now.
      const selected = showedPlans ? st.selected : defaultPaywallState(this.ctx(), st.gameId).selected;
      this.state = { ...this.state, paywall: { ...st, selected, keyOpen: st.keyOpen || box?.open === true } };
    }
    this.render();
    const field = this.doc.querySelector<HTMLInputElement>('#pw-key');
    if (field && typed) field.value = typed;
  }

  /**
   * The real entitlements arrive after the page started (checking a licence kept from the old site can take a moment): the
   * page was drawn from what was kept on the device, and is drawn again with the answer.
   */
  attach(o: { entitlements?: EntitlementsPort; billing: BillingPort }): void {
    if (o.entitlements) this.entitlements = o.entitlements;
    this.billing = o.billing;
    this.plan = this.entitlements.plan();
    this.watchEntitlements();
    this.watchBilling();
    this.state = { ...this.state, paywall: null };
    this.rerender();
    this.resumePaddle();
  }

  /** Once per visit: a restore link (#restore=...) or a payment whose Pro could not be turned on during the last visit. */
  private resumePaddle(): void {
    if (!this.paddleResumed && this.paddleOn(this.billing.paywall().info)) { this.paddleResumed = true; void this.paddle.resume(); }
  }

  /** Paddle sells Pro here: the web build, a real checkout (not a preview), the switch on. */
  private paddleOn(info: PaywallInfo): boolean {
    return this.paddleSwitch && info.mode === 'web' && !info.preview;
  }

  private on(target: EventTarget, type: string, cb: (e: Event) => void): void {
    target.addEventListener(type, cb);
    this.cleanups.push(() => target.removeEventListener(type, cb));
  }

  stop(): void {
    this.endPlay();
    this.endTour();
    this.endClips();
    this.social?.stop();
    this.nav.stop();
    for (const c of this.cleanups.splice(0)) c();
    this.offSettings?.();
    this.offEntitlements?.();
    this.offBilling?.();
    this.stopRestTimer();
    this.live.dispose();
    this.toaster.dispose();
  }

  // ---- routes ------------------------------------------------------------------------------------------------------

  private preferredLang(): Lang {
    const l = this.currentSettings().lang;
    return l === 'auto' ? autoLang(this.win.navigator.languages) : l;
  }

  private async onRoute(change: RouteChange<RouteId>): Promise<void> {
    const route = change.route;
    // An address without a language prefix is English, also for a visitor whose browser prefers Turkish: the page stays the
    // one they opened, and the bar under the header offers the Turkish page (context(), lang-offer.ts). Until 10 November
    // 2026 such a visitor was moved to the other language here, on arrival.
    // A device with two or more players asks who is playing when the app opens (and a child whose plan ended meets the gate first).
    if (change.initial && this.book && route && route.id !== 'profiles' && route.id !== 'play' && route.id !== 'welcome' && this.book.picker().ask) {
      this.nav.go(router.href('profiles', { lang: route.lang, query: { next: this.urlNow() } }), { replace: true });
      return;
    }
    // Whatever buys something is behind a grown-up for a child.
    if (route?.id === 'pro' && this.book && !this.book.canPurchase() && !(await askParentGate({ document: this.doc, context: () => this.ctx() }, this.book.gate))) {
      this.nav.go(router.href('home', { lang: route.lang }), { replace: true });
      return;
    }
    // The tour moves between its pages without being drawn again: its 3D stage stays and the panel follows the address.
    if (route?.id === 'welcome' && this.tour && this.route?.id === 'welcome' && route.lang === this.lang) {
      this.route = route;
      if (!change.initial && !change.replaced) this.moves += 1;
      this.tour.show(stepFrom(route.query.get('step')));
      return;
    }
    if (this.backGuard === 'restoring') { this.backGuard = 'idle'; return; }        // back at the round after the Back button: nothing changed
    if (change.popped && this.play?.isLive() && route?.id !== 'play') {
      if (this.backGuard === 'leaving') this.backGuard = 'idle';
      else { this.askToLeave(); return; }
    }
    if (!change.initial && !change.replaced) this.moves += 1;
    this.endPlay();
    this.route = route;
    // The Pro page opens: when Google Play's plans are not there yet (a slow first answer, or the looks ended with none) ask again now.
    // Only here, not in render(): the page is drawn again when the plans arrive or the looks end, and that must not start another look.
    if (route?.id === 'pro' && this.plan === 'free') this.billing.refresh?.();
    if (route?.id === 'profiles') this.profiles?.enter(route);
    this.lang = route && route.lang !== 'en' ? route.lang : (route ? 'en' : this.lang);
    this.social?.enter(route);
    this.apply();
    this.render();
    if (!change.initial) this.live.announce(this.doc.title);
    if (route?.id === 'results') this.afterResults();
  }

  private bestAnyLevel(gameId: string): number | null {
    const best = this.arcade.progress(gameId).best();
    return best > 0 ? best : null;
  }

  /** What the home page knows about this player: the week and its streaks, the challenge of the day, the plans. */
  private homeData(route: Matched<RouteId> | null): HomeData {
    const today = this.arcade.today();
    const played = hasPlayed(this.arcade, this.games);
    return {
      week: played ? weekStats(secondsByDay(this.arcade, this.games), today.day, today.habit) : null,
      recent: played ? recentBests(this.arcade, this.games) : [],
      duoOnly: this.caps.local2 && route?.query.get('players') === '2',
      challenge: today.challenge,
      plans: { cards: this.arcade.plans.list(), active: today.plan },
    };
  }

  private gameData(g: ShellGame, ctx: ViewContext): GameData {
    const today = this.arcade.challenge.today();
    return { best: this.bestAnyLevel(g.id), setup: this.setupFor(g, ctx), challenge: today.challenge?.game === g.id ? { done: today.done, bonus: today.bonus } : null, family: this.book ? this.book.family(g.id) : [], ghostOffer: this.ghostOfferFor(g, ctx) };
  }

  // ---- races against a recording -----------------------------------------------------------------------------------------

  /** The recordings of the player that plays (each player keeps their own, in their own record; without players, the device's). */
  private ghostBook(): GhostBook {
    const id = this.space?.id ?? 'device';
    let b = this.ghostBooks.get(id);
    if (!b) {
      b = new GhostBook(keyValueOf(this.store.ns('ghosts')));
      this.ghostBooks.set(id, b);
    }
    return b;
  }

  /** A look at the recordings of another player of this device, to read and never to write. */
  private familyBook(id: string): GhostBook | null {
    const look = this.book?.peek(id);
    return look ? new GhostBook(keyValueOf(look.store.ns('ghosts'))) : null;
  }

  /** What the address of the round carries besides the choices (the workout plan, the tour's first game, the race): a reload starts the same round. */
  private roundExtra(): Record<string, string | number> {
    return { ...(this.planRound ? { plan: 1 } : {}), ...(this.modes.isFamilyRound() ? { family: 1 } : {}), ...(this.firstRound ? { first: 1 } : {}), ...(this.raceParam ? { ghost: this.raceParam } : {}), ...(this.raceRoom ? { room: this.raceRoom } : {}) };
  }

  /** How long a race is: the game's round within half a minute and a minute and a half (a test can shorten it). */
  private raceLength(g: ShellGame): number {
    const s = this.o.demo ? this.win.__BA_TEST__?.raceSeconds : undefined;
    return typeof s === 'number' && s >= 15 ? Math.round(s) * 1000 : raceMsOf(g);
  }

  private raceWorld(g: ShellGame): RaceWorld {
    return { game: g, ghosts: this.ghostBook(), family: (id) => this.familyBook(id), now: () => Date.now(), seed: () => Math.floor(Math.random() * 0x1_0000_0000), durationMs: this.raceLength(g) };
  }

  /** What this player may race in this game now (their rules say whose recordings they may open). */
  private ghostMenuFor(g: ShellGame): GhostMenu {
    const book = this.book;
    const others = book ? book.list().filter((p) => p.id !== book.active().id && p.state === 'ready').flatMap((p) => {
      const ghosts = this.familyBook(p.id);
      return ghosts ? [{ id: p.id, name: p.name, avatar: p.avatar, ghosts }] : [];
    }) : [];
    return ghostMenu({ game: g, ghosts: this.ghostBook(), rules: this.rules(), others, durationMs: this.raceLength(g) });
  }

  private ghostHost(): GhostDialogHost {
    return {
      document: this.doc,
      context: () => this.ctx(),
      menu: (g) => this.ghostMenuFor(g),
      keep: (run) => { if (this.rules().ghosts === 'all') this.ghostBook().addFriend(run); },
      start: (g, ghost) => {
        this.o.onPlayGesture?.();
        const c = this.ctx();
        this.nav.go(playHref(c, g, { ...this.setupFor(g, c), players: 1, input: 'camera' }, { ghost }));
      },
    };
  }

  /** A friend's link opened on the page of a game: the recording in it, when it is of this game and this player may race a stranger's recording. */
  private ghostOfferFor(g: ShellGame, ctx: ViewContext): { run: GhostRun; startHref: string } | null {
    const spec = this.route ? parseGhost(this.route.query.get('ghost')) : null;
    if (!spec || spec.kind !== 'code' || !canRace(g) || this.rules().ghosts !== 'all') return null;
    const run = decodeRun(spec.text);
    if (!run || run.gameId !== g.id) return null;
    return { run, startHref: playHref(ctx, g, { ...this.setupFor(g, ctx), players: 1, input: 'camera' }, { ghost: ghostParam(spec) }) };
  }

  /** A race against the recording an address asks for. Null, with the reason said, when there is none to race. */
  private ghostRace(g: ShellGame, spec: GhostSpec): RaceSource | null {
    const t = this.ctx().i18n;
    const rules = this.rules();
    const run = spec.kind === 'code' && rules.ghosts !== 'all' ? null : ghostRunOf(spec, this.raceWorld(g));
    if (!run) {
      this.toaster.show(t.t(spec.kind === 'code' ? 'race.error.bad' : 'race.error.none'), { kind: 'warn' });
      return null;
    }
    // A test can speed the practice session up: the race's clock goes as fast (only where the practice session exists).
    const scale = this.o.demo ? Math.max(1, this.win.__BA_TEST__?.timeScale ?? 1) : 1;
    const ghost = new GhostRace(run, { name: this.playerFacts()?.name ?? '', book: this.ghostBook(), ...(scale > 1 ? { now: () => this.win.performance.now() * scale } : {}) });
    return ghostSource(ghost, { share: rules.share });
  }

  /** "Send my run": the link of the game's page with the run as a short code, to the share sheet or the clipboard. */
  private async sendRun(code: string): Promise<void> {
    const r = this.state.result;
    const g = r ? gameById(this.games, r.gameId) : undefined;
    if (!g || !code || !this.rules().share) return;
    const ctx = this.ctx();
    const link = `${this.win.location.origin}${ctx.href('game', { params: { slug: g.seo.slug }, query: { ghost: code } })}`;
    if (await this.shareText(link, { link: true })) this.toaster.show(ctx.i18n.t('race.result.sent'));
  }

  private setupFor(g: ShellGame, ctx: ViewContext): SetupState {
    let s = this.setups.get(g.id);
    if (!s) {
      // A link to a game's page may name a world (`?world=storm`, the old shared links too): it starts there when the player may play it.
      s = defaultSetup(ctx, g);
      const asked = this.route?.id === 'game' ? this.route.query.get('world') : null;
      if (asked) s = { ...s, world: asked };
    }
    return sanitizeSetup(ctx, g, s);
  }

  /** Keeps the world of a round for the next one on this device. A world this player may not play is never kept. */
  private rememberWorld(g: ShellGame, world: string | undefined): void {
    if (world === undefined || this.currentSettings().worlds[g.id] === world) return;
    if (!(this.entitlements.can?.(`world:${world}`) ?? worldAllowed(this.ctx(), world))) return;
    this.settings.set({ worlds: { ...this.currentSettings().worlds, [g.id]: world } });
  }

  /** The vertical clip and the two modes, made when first needed (the store follows the player: it is read at every call). */
  private get modes(): ShareModes {
    this.modesCache ??= new ShareModes({
      win: this.win, doc: this.doc,
      store: () => this.arcade.store,
      games: () => this.games,
      can: (f) => this.entitlements.can?.(f) ?? false,
      ctx: () => this.ctx(),
      go: (href) => this.nav.go(href),
      toast: (text, o) => this.toaster.show(text, o?.kind ? { kind: o.kind } : undefined),
      reducedMotion: () => this.reducedMotion(),
      share: () => this.rules().share,
      result: () => this.state.result,
      highlightUrl: () => this.clipUrl,
      rerender: () => this.rerender(),
      gesture: () => this.o.onPlayGesture?.(),
    });
    return this.modesCache;
  }

  private render(): void {
    const route = this.route;
    this.offRoomWatch?.();
    this.offRoomWatch = null;
    this.stageWait = null;
    // A clip is the results' own: it goes when the page goes on to anything else.
    if (route?.id !== 'results') { this.dropClip(); this.dropReplay(); this.modes.dropStory(); }
    this.replayPlayer?.dispose();
    this.replayPlayer = null;
    this.endPlay();
    this.endTour();
    this.endClips();
    if (route?.id === 'welcome') this.tour = new WelcomeController(this.welcomeHost(), stepFrom(route.query.get('step')));
    const ctx = this.ctx();
    if (route?.id === 'pro') {
      const gameId = route.query.get('game') ?? undefined;
      if (!this.state.paywall || this.state.paywall.gameId !== gameId) {
        const from = route.query.get('from');
        this.state = { ...this.state, paywall: { ...defaultPaywallState(ctx, gameId), ...(from === 'limit' || from === 'results' ? { limit: true } : {}) } };
        // the offer is on the screen of a player without Pro: what sent them (the results of a round, a locked game, the menu or a link)
        if (!hasPro(ctx)) this.signal('paywall_view', route.query.get('from') === 'results' ? 'results' : route.query.get('from') === 'limit' ? 'limit' : gameId ? 'locked' : 'direct');
      }
      if (hasPro(ctx) && !this.state.paywall?.trial) void this.loadTrial();
    }
    const game = route?.id === 'game' ? gameBySlug(this.games, route.params['slug'] ?? '') : undefined;
    const state: PageState = {
      ...this.state,
      reducedMotion: this.reducedMotion(),
      home: route?.id === 'home' || route?.id === 'region' ? this.homeData(route) : NO_HOME_DATA,
      game: game ? this.gameData(game, ctx) : this.state.game,
      plans: route?.id === 'plans' || route?.id === 'office' ? { cards: this.arcade.plans.list(), active: this.arcade.plans.active() } : NO_PLANS_DATA,
      ...(route?.id === 'family' ? { family: this.modes.familyData() } : {}),
      social: this.social && route && SOCIAL_ROUTES.has(route.id) ? this.social.pageState(route) : null,
      welcome: this.tour?.tour() ?? null,
      profiles: route?.id === 'profiles' && this.profiles ? this.profiles.state() : null,
      app: route?.id === 'settings' && this.caps.platform === 'android-app' ? { offline: this.offline?.get() ?? null, reminderTime: this.reminderTime } : null,
    };
    const page = renderPage(ctx, route, state);
    this.shown = this.shownOfPlayers();
    const keepPart = this.hashPartKeeper();
    swap(this.host, page.body.value);
    keepPart?.();
    const info = LANG_INFO.find((l) => l.code === this.lang);
    applyHead(this.doc, page, { tag: info?.tag ?? this.lang, canonicalHref: route ? `${SITE_ORIGIN}${this.win.location.pathname}` : null });
    if (route?.id === 'play' && page.status === 200) this.beginPlay(route);
    if (route?.id === 'home' && page.status === 200 && this.isNewcomer()) this.openFirstRun();
    if (route?.id === 'welcome') void this.tour?.begin();
    if (route?.id === 'results') { this.startRestTimer(); this.watchRoom(); this.mountReplay(); this.modes.restoreStory(); }
    if (route?.id === 'settings') void this.offline?.refresh();
    if (route?.id === 'home' || route?.id === 'region') this.startClips(route.id === 'home');
  }

  /**
   * The part of the page the address points to (/#duel), when it is on the screen: a function that puts it back at the same height
   * once the page is drawn again. The home page is drawn a second time when late data comes (the player book, the plan, the friends
   * services) and that adds cards above the duels; the new markup has no node for the browser to anchor on, so without this the
   * part a link or the Duel tab brought into view was pushed below the screen (12 Nov smoke test: 844 px on a phone).
   */
  private hashPartKeeper(): (() => void) | null {
    const hash = this.win.location.hash;
    if (hash.length < 2 || /[=&]/.test(hash)) return null;   // #restore=... and the like are not parts of the page
    let id = '';
    try { id = decodeURIComponent(hash.slice(1)); } catch { return null; }
    const part = this.doc.getElementById(id);
    if (!part) return null;
    const box = part.getBoundingClientRect();
    if (box.bottom <= 0 || box.top >= this.win.innerHeight) return null;   // the reader is elsewhere on the page: nothing to keep
    return () => {
      const now = this.doc.getElementById(id);
      if (!now) return;
      const moved = now.getBoundingClientRect().top - box.top;
      if (Math.abs(moved) >= 1) this.win.scrollBy(0, moved);
    };
  }

  // ---- the moving game tiles ------------------------------------------------------------------------------------------

  /** The tiles of the games (the home page and a region page), the real people in motion (motion-cards.ts) and, on the home page, the pictures at its top (hero-reel.ts). */
  private startClips(withReel: boolean): void {
    const env = {
      win: this.win,
      reducedMotion: this.reducedMotion(),
      automated: isAutomated({ userAgent: this.win.navigator.userAgent, webdriver: this.win.navigator.webdriver }),
      forced: this.o.demo && this.win.__BA_TEST__?.clips === true,
    };
    const stopTiles = startTileClips(this.host, env);
    const stopReel = withReel ? startHeroReel(this.host, env) : () => undefined;
    const stopHow = withReel ? startHowScene(this.host, env) : () => undefined;
    const stopLive = withReel ? startHeroLive(this.host, env) : () => undefined;
    const stopBand = withReel ? startHomeBand(this.host, env, this.ctx().lang) : () => undefined;
    const t = this.ctx().i18n;
    const stopMotion = startMotionCards(this.host, { ...env, words: { combo: t.t('home.hero.combo', { n: '{n}' }), perfect: t.t('home.hero.perfect'), lang: this.doc.documentElement.lang } });
    this.stopClips = () => { stopTiles(); stopReel(); stopHow(); stopBand(); stopLive(); stopMotion(); };
  }

  private endClips(): void {
    this.stopClips?.();
    this.stopClips = null;
  }

  // ---- the welcome tour -------------------------------------------------------------------------------------------------

  private tourHook(): 'static' | 'fallback' | 'first' | undefined { return this.o.demo ? this.win.__BA_TEST__?.tour : undefined; }

  /**
   * The hero's "Play free" of the home page: a first-timer (no tour seen, no round played, no script or crawler) goes into the welcome tour,
   * the quick way to a first real game; anyone else follows the link, which is the page of a game. Nobody is taken to the tour by the
   * address of the home page: it always shows the hero. The tour opens as a page on top of the home page, so Back returns to the hero.
   */
  private heroPlay(e: MouseEvent): void {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // a new tab or window takes the link as it is
    const forced = this.tourHook() === 'first';
    const opens = playFreeOpensTour({
      onboardingDone: this.currentSettings().onboardingDone, rounds: this.rounds(),
      automated: !forced && isAutomated({ userAgent: this.win.navigator.userAgent, webdriver: this.win.navigator.webdriver }),
    });
    if (!opens) return;
    e.preventDefault();
    this.openFirstRun();
  }

  /** A first-timer: no tour or first window seen, no round played, not a script or a crawler (the test hook can force it). */
  private isNewcomer(): boolean {
    const forced = this.tourHook() === 'first';
    return playFreeOpensTour({
      onboardingDone: this.currentSettings().onboardingDone, rounds: this.rounds(),
      automated: !forced && isAutomated({ userAgent: this.win.navigator.userAgent, webdriver: this.win.navigator.webdriver }),
    });
  }

  /**
   * The first-visit window (30 Nov 2026): height and weight, then Road Run at once. Its button and "Skip and play" start the first
   * round; closing it keeps the player on the home page. Either way it is not shown again (onboardingDone).
   */
  private openFirstRun(): void {
    if (this.firstRun) return;
    const s = this.currentSettings();
    let v: FirstRunView = { units: unitsFor(this.win.navigator.language), bad: false, heightCm: s.heightCm, weightKg: s.weightKg };
    const d = openDialog({ html: firstRunHtml(this.ctx(), v), labelledBy: 'fr-title', describedBy: 'fr-body', className: 'fr-modal' });
    this.firstRun = d;
    const read = (): FirstRunNumbers | 'bad' => {
      const form = d.el.querySelector<HTMLFormElement>('form[data-firstrun]');
      const val = (n: string): string | null => (form?.elements.namedItem(n) as HTMLInputElement | null)?.value ?? null;
      return parseFirstRun(v.units, { cm: val('cm'), kg: val('kg'), ft: val('ft'), inch: val('inch'), lb: val('lb') });
    };
    const start = (nums: FirstRunNumbers | null): void => {
      const patch: Partial<Settings> = { onboardingDone: true };
      if (nums?.heightCm != null) patch.heightCm = nums.heightCm;
      if (nums?.weightKg != null) patch.weightKg = nums.weightKg;
      this.saveSettings(patch);
      const href = this.firstGameHref(initialTour(this.currentSettings(), { bigScreen: false }));
      d.close('play');
      this.nav.go(href);
    };
    d.el.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-fr-units],[data-fr-skip]');
      if (!el) return;
      if (el.hasAttribute('data-fr-skip')) { start(null); return; }
      const units = el.getAttribute('data-fr-units') === 'imperial' ? 'imperial' : 'metric' as Units;
      if (units === v.units) return;
      const cur = read();
      v = { ...v, units, bad: false, ...(cur !== 'bad' ? { heightCm: cur.heightCm, weightKg: cur.weightKg } : {}) };
      d.setHtml(firstRunHtml(this.ctx(), v));
    });
    d.el.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = read();
      if (r === 'bad') { v = { ...v, bad: true }; d.setHtml(firstRunHtml(this.ctx(), v)); return; }
      start(r);
    });
    void d.closed.then((r) => {
      this.firstRun = null;
      if (r !== 'play') this.saveSettings({ onboardingDone: true });
    });
  }

  private endTour(): void {
    this.tour?.dispose();
    this.tour = null;
  }

  private welcomeHost(): WelcomeHost {
    return {
      document: this.doc,
      context: () => this.ctx(),
      settings: () => this.currentSettings(),
      saveSettings: (patch) => this.saveSettings(patch),
      stepHref: (step: TourStep) => this.ctx().href('welcome', step === 1 ? {} : { query: { step: String(step) } }),
      firstGameHref: (s: TourState) => this.firstGameHref(s),
      go: (href, o) => this.nav.go(href, o ?? {}),
      cameraExplained: () => this.shell.set('cameraExplained', true),
      announce: (text) => this.live.announce(text),
      reducedMotion: () => this.reducedMotion(),
      hook: () => this.tourHook(),
      homeHref: () => this.ctx().href('home'),
    };
  }

  /** The real first game: Squat Flap on the camera, played the way the tour was answered, for thirty seconds. */
  private firstGameHref(s: TourState): string {
    const ctx = this.ctx();
    const g = gameById(this.games, FIRST_GAME_ID) ?? this.games.find((x) => x.free) ?? this.games[0];
    if (!g) return ctx.href('home');
    const base = defaultSetup(ctx, g);
    this.o.onPlayGesture?.();
    return playHref(ctx, g, sanitizeSetup(ctx, g, { ...base, players: 1, input: 'camera', difficulty: firstDifficulty(s.level), seated: s.seated, quiet: s.quiet }), { first: 1 });
  }

  /** Redraws the page after something changed (the plan, the language of the page, the device). */
  private rerender(): void {
    if (this.route?.id === 'welcome') { this.tour?.refresh(); return; }
    if (this.route && this.route.id !== 'play') this.render();
  }

  private onResize(): void {
    if (this.capsTimer) clearTimeout(this.capsTimer);
    this.capsTimer = setTimeout(() => {
      const next = this.detectCaps();
      const changed = next.local2 !== this.caps.local2 || next.deviceClass !== this.caps.deviceClass || next.landscape !== this.caps.landscape;
      this.caps = next;
      if (changed) this.rerender();
    }, 150);
  }

  // ---- playing -----------------------------------------------------------------------------------------------------

  private beginPlay(route: Matched<RouteId>): void {
    const g = gameBySlug(this.games, route.params['slug'] ?? '');
    const stage = this.doc.querySelector<HTMLElement>('[data-stage]');
    if (!g || !stage) return;
    const ctx = this.ctx();
    // A race is one player's round (the other side is the recording, or the friends of a room), whatever the game's page had chosen,
    // and it is played with the camera: the platform's session does not start a race by keyboard (the moves are the race).
    // A room's race (`?room=`) is the room's: its clock, its course and its judge are the Room's (live-race.ts).
    // (a duel link plays any game: one without a course is a score duel, and roomRace() turns away a game its room cannot play)
    const room = roomOfRoute(route);
    const spec = room ? null : parseGhost(route.query.get('ghost'));
    const racing = room !== null || (spec !== null && canRace(g));
    const asked = setupFromQuery(ctx, g, route.query);
    const setup: SetupState = racing ? { ...asked, players: 1, input: 'camera' } : asked;
    this.rememberWorld(g, setup.world);
    this.planRound = route.query.get('plan') === '1' && this.arcade.plans.active()?.current?.game === g.id;
    // a short round: the desk break's step, or a round of the family evening (share-modes.ts); a race keeps its own length
    const short = racing ? { roundSec: null, family: false } : this.modes.roundOf(g, route.query, this.planRound ? this.arcade.plans.active()?.current ?? null : null);
    this.shortSec = short.roundSec;
    this.firstRound = route.query.get('first') === '1' && g.id === FIRST_GAME_ID;
    // A Pro game without Pro and without a free round left goes to the offer, not to a round that cannot count. In a room the Room
    // decides: a Pro game starts there only with the host's verified Pro, and then it is everybody's to play.
    // The free plan is one round a day: a free player whose round of today is played goes to the offer too. A race over a duel
    // link of a free game stays open to everyone (a friend's invitation is not the day's round).
    const access = accessOf(ctx, g);
    // a free plan, the family evening and the office break are one session of short rounds: the day's free round covers them
    const inSession = this.planRound || short.family || short.roundSec !== null;
    if (!room && !(racing && g.free) && (access === 'locked' || (access === 'today' && !inSession))) {
      this.nav.go(ctx.href('pro', { query: access === 'today' ? { from: 'limit' } : { game: g.id } }), { replace: true });
      return;
    }
    // A race against a recording: the address says which; a race needs a game that can be raced, and a recording that exists.
    let race: RaceSource | null = null;
    this.raceParam = null;
    this.raceRoom = null;
    if (room) {
      race = this.roomRace(g, room);
      if (!race) return;
      this.raceRoom = room;
    } else if (spec && racing) {
      race = this.ghostRace(g, spec);
      if (!race) {
        this.nav.go(ctx.href('game', { params: { slug: g.seo.slug } }), { replace: true });
        return;
      }
      this.raceParam = ghostParam(spec);
    }
    const factory = this.factory;
    const replay = this.replayTap(setup, race);
    // A solo round counts for the weekly board when the server saw it start (a race in a room has its own score).
    void this.social?.runBegan(g, setup.players === 1 && !route.query.get('room'));
    this.play = new PlayController({
      host: this.playHost(g), game: g, setup, stage,
      ...(this.o.bodyIsSimulated?.(g.id) ? { simulatedBody: true } : {}),
      makeClip: (canvas) => (this.clipsWanted(g) ? createClipRecorder(this.win, canvas, () => this.clipOverlay()) : null),
      makeSession: (handles, s): Session | null => factory?.({ game: g, setup: s, stage: handles, ...(this.firstRound ? { first: true } : {}), ...(race ? { race } : {}), ...(replay ? { replay } : {}), ...(short.roundSec ? { roundSec: short.roundSec } : {}) }) ?? null,
      ...(race ? { race } : {}),
      ...(this.o.onRoundEnded ? { release: this.o.onRoundEnded } : {}),
      ...(this.firstRound ? { explained: true } : {}),
    });
    void this.play.begin();
  }

  /**
   * The race of the room the address names (`?room=`), on the room's own client (the room is the app's: the player goes from its page to
   * its stage and back on one connection). Null while the stage waits for the room, which begins the round by itself once the room is
   * there (the friends services arrive, or the room is joined again after a reload), and when the room is not this player's to race
   * here: its page says why (no profile yet, a room that closed, another game chosen since).
   */
  private roomRace(g: ShellGame, code: string): RaceSource | null {
    const ctx = this.ctx();
    if (!this.social) {
      if (this.socialComing) { this.waitForRoom(code, false); return null; }
      this.nav.go(ctx.href('game', { params: { slug: g.seo.slug } }), { replace: true });
      return null;
    }
    const rooms = this.social.services().rooms;
    const st = rooms.state();
    const client = rooms.client?.() ?? null;
    if (!client || !st.info || st.info.code !== code || (st.phase !== 'lobby' && st.phase !== 'playing')) { this.waitForRoom(code, true); return null; }
    if (st.info.config.gameId !== g.id || (!canRace(g) && st.info.duel?.mode !== 'score')) {
      this.nav.go(ctx.href('room', { params: { code } }), { replace: true });
      return null;
    }
    const src = liveSource(client, { room: code, name: this.liveName(), book: this.ghostBook(), standIn: this.o.bodyIsSimulated?.(g.id) === true });
    // The stage opens clean: a toast of the room's page ("Invite link copied", pressed just before Ready) would lie over the hint
    // plate for its last seconds. Its words were already spoken through the live region.
    return Object.assign(src, { mount: (m: RaceStageMount) => { this.toaster.dismissAll(); return mountLiveStage(m, src); } });
  }

  /** The name the player has in rooms (their own run of a race carries it). */
  private liveName(): string {
    // the name the Room gave this seat first (a guest of a duel link has no profile; the Room may have told two equal names apart)
    const rooms = this.social?.services().rooms.state();
    const seat = rooms?.members.find((m) => m.seat === rooms.me)?.name;
    return seat ?? this.social?.services().social.state().profile?.name ?? this.playerFacts()?.name ?? '';
  }

  /**
   * The stage of a room's race says that it is joining the room, joins it (again) when asked to, and begins once the room has welcomed
   * this page. A room that cannot be joined from here goes to its page, which says why or asks for the profile first.
   */
  private waitForRoom(code: string, join: boolean): void {
    const token = ++this.stageToken;
    this.stageWait = { code, token };
    const overlay = this.doc.querySelector<HTMLElement>('[data-overlay]');
    if (overlay) {
      const panel = this.doc.createElement('div');
      panel.className = 'ba-sheetpanel lr-joining';
      panel.setAttribute('role', 'status');
      panel.setAttribute('data-room-joining', '');
      const p = this.doc.createElement('p');
      p.className = 'ba-lead';
      p.textContent = lrText(this.ctx().i18n)('joining');
      panel.append(p);
      overlay.replaceChildren(panel);
    }
    const social = this.social;
    if (!join || !social) return;                                  // attachSocial() and noSocial() draw the stage again
    const current = (): boolean => this.stageWait?.token === token && this.route?.id === 'play';
    const toRoom = (): void => { if (current()) this.nav.go(this.ctx().href('room', { params: { code } }), { replace: true }); };
    void (async () => {
      const r = await social.joinForStage(code);
      if (!current()) return;
      if (!r.ok) { toRoom(); return; }
      const rooms = social.services().rooms;
      const welcomed = await new Promise<boolean>((done) => {
        const check = (): boolean | null => {
          const st = rooms.state();
          if (st.info?.code === code && (st.phase === 'lobby' || st.phase === 'playing')) return true;
          return st.phase === 'closed' ? false : null;
        };
        const first = check();
        if (first !== null) { done(first); return; }
        let off: () => void = () => undefined;
        const timer = setTimeout(() => { off(); done(false); }, 15_000);
        off = rooms.subscribe(() => { const v = check(); if (v !== null) { clearTimeout(timer); off(); done(v); } });
      });
      if (!current()) return;
      if (welcomed) this.render(); else toRoom();
    })();
  }

  /** The results of a room's race follow the room: who wants a rematch, who left. */
  private watchRoom(): void {
    const live = this.state.result?.race?.live;
    const rooms = this.social?.services().rooms;
    if (!live || !rooms) return;
    const update = (): void => {
      const el = this.doc.querySelector<HTMLElement>('[data-rematch]');
      if (!el) return;
      const st = rooms.state();
      const t = lrText(this.ctx().i18n);
      let text = '';
      if (st.info?.code === live.room && st.phase !== 'closed') {
        const others = st.members.filter((m) => m.seat !== st.me);
        const ready = others.filter((m) => m.ready && m.online);
        const gone = live.seats.filter((x) => !x.you && !others.some((m) => m.seat === x.seat));
        if (others.length === 0) text = t('rematch.alone');
        else if (ready.length === 1) text = t('rematch.one', { name: ready[0]?.name ?? '' });
        else if (ready.length > 1) text = t('rematch.many', { n: ready.length });
        else if (gone.length > 0) text = t('rematch.left', { name: gone[0]?.name ?? '' });
      }
      if (el.textContent !== text) el.textContent = text;
    };
    update();
    this.offRoomWatch = rooms.subscribe(update);
  }

  /** "Keep the run of Bo": a friend's run of the race in the room goes into the player's book of recordings, to race it later. */
  private keepRun(seat: string): void {
    const r = this.state.result;
    const live = r?.race?.live;
    const s = live?.seats.find((x) => x.seat === seat && !x.you);
    if (!r || !r.race || !live || !s?.run || this.rules().ghosts !== 'all') return;
    this.ghostBook().addFriend(s.run);
    const seats = live.seats.map((x) => (x.seat === seat ? { ...x, kept: true } : x));
    this.state = { ...this.state, result: { ...r, race: { ...r.race, live: { ...live, seats } } } };
    this.toaster.show(lrText(this.ctx().i18n)('result.kept', { name: s.name }));
    this.rerender();
  }

  /** The Back button during a round is a way out like any other: the round is held, the page returns to it and asks. */
  private askToLeave(): void {
    const t = this.ctx().i18n;
    this.backGuard = 'restoring';
    this.win.history.forward();
    this.play?.holdForLeave();
    void this.confirm({ title: t.t('leave.title'), body: t.t('leave.body'), confirm: t.t('leave.confirm'), cancel: t.t('leave.keep'), danger: true }).then((yes) => {
      if (!yes) return;
      this.backGuard = 'leaving';
      this.win.history.back();
    });
  }

  private endPlay(): void {
    // what a round collected for the replay goes with the round (the window that was handed to the results is the app's, kept apart)
    this.replayRec?.dispose();
    this.replayRec = null;
    if (!this.play) return;
    this.play.dispose();
    this.play = null;
  }

  private playHost(g: ShellGame): PlayHost {
    return {
      document: this.doc,
      context: () => this.ctx(),
      announce: (t, a) => this.live.announce(t, a),
      toast: (t) => this.toaster.show(t),
      confirmLeave: () => {
        const t = this.ctx().i18n;
        // leaving a room's race leaves the room too (the others see it: in a race of two the other wins at once)
        if (this.raceRoom) { const lr = lrText(t); return this.confirm({ title: lr('leave.title'), body: lr('leave.body'), confirm: lr('leave.confirm'), cancel: t.t('leave.keep'), danger: true }); }
        return this.confirm({ title: t.t('leave.title'), body: t.t('leave.body'), confirm: t.t('leave.confirm'), cancel: t.t('leave.keep'), danger: true });
      },
      leave: () => this.nav.go(this.ctx().href('game', { params: { slug: g.seo.slug } }), { replace: true }),
      finish: (game, setup, summary, race, clip) => this.finishRound(game, setup, summary, race ?? null, clip ?? null),
      pipCorner: () => this.currentSettings().pipCorner,
      cyclePip: () => {
        const cur = this.currentSettings().pipCorner;
        const next = PIP_ORDER[(PIP_ORDER.indexOf(cur) + 1) % PIP_ORDER.length] ?? 'bottom-right';
        this.settings.set({ pipCorner: next });
        return next;
      },
      cameraExplained: () => this.shell.get('cameraExplained', { version: 1, parse: (r) => (typeof r === 'boolean' ? r : null) }, false),
      setCameraExplained: () => this.shell.set('cameraExplained', true),
      usedFreeRound: (game) => {
        if (hasPro(this.ctx())) return;
        // the free plan's round of the day (a race over a duel link or in a room does not use it)
        if (game.free && !this.raceParam && !this.raceRoom) {
          // a test build with hooks counts the day only when the test asks for it (dailyLimit), so tests of other things can play on
          const hooks = this.o.demo ? this.win.__BA_TEST__ : undefined;
          if (!hooks || hooks.dailyLimit === true) this.settings.set({ freeDay: dayKey() });
          return;
        }
        if (!game.free && !this.currentSettings().playedOnce.includes(game.id)) {
          this.settings.set({ playedOnce: [...this.currentSettings().playedOnce, game.id] });
        }
      },
      signal: (event, game, detail) => this.signal(event, game.id, detail ?? (ROUND_WORD_EVENTS.has(event) ? roundWord(this.rounds()) : undefined)),
      warmEngine: () => this.warmEngine(),
      setupChanged: (s) => {
        const c = this.ctx();
        this.setups.set(g.id, s);
        this.win.history.replaceState(this.win.history.state, '', playHref(c, g, s, this.roundExtra()));
      },
      deskChosen: () => {
        if (!this.currentSettings().seated) this.settings.set({ seated: true });
        this.toaster.show(this.ctx().i18n.t('calib.desk.on'));
      },
      home: () => this.nav.go(this.ctx().href('home'), { replace: true }),
      // The practice session runs faster in tests; the waits of the calibration screen follow it.
      now: () => this.win.performance.now() * (this.o.demo ? Math.max(1, this.win.__BA_TEST__?.timeScale ?? 1) : 1),
    };
  }

  // ---- friends and rooms --------------------------------------------------------------------------------------------

  private socialHost(): SocialHost {
    return {
      document: this.doc,
      context: () => this.ctx(),
      go: (href, o) => this.nav.go(href, o),
      toast: (text, kind) => this.toaster.show(text, kind ? { kind } : {}),
      announce: (text) => this.live.announce(text),
      rerender: () => this.rerender(),
      share: (text, o) => this.shareText(text, o),
      raceMs: (g) => this.raceLength(g),
    };
  }

  /** A link goes to the system share sheet on a touch device that has one; everything else is copied. */
  private async shareText(text: string, o: { link: boolean; text?: string }): Promise<boolean> {
    const nav = this.win.navigator;
    if (o.link && this.caps.touch && typeof nav.share === 'function') {
      try { await nav.share(o.text ? { url: text, text: o.text } : { url: text }); return true; } catch (e) { if ((e as { name?: string }).name === 'AbortError') return false; }
    }
    try { await nav.clipboard.writeText(text); return true; } catch { /* no clipboard permission: the older way below */ }
    try {
      const box = this.doc.createElement('textarea');
      box.value = text;
      box.setAttribute('readonly', '');
      box.className = 'ba-visually-hidden';
      this.doc.body.append(box);
      box.select();
      const ok = this.doc.execCommand('copy');
      box.remove();
      return ok;
    } catch { return false; }
  }

  /**
   * The body-tracking files start to download while the camera explainer is read (offline.ts warmEngine), once per page load. Not in the
   * practice session of development and test builds, which runs without them.
   */
  private warmEngine(): void {
    if (this.engineWarmed || this.o.demo) return;
    this.engineWarmed = true;
    let ports: ReturnType<typeof browserPorts> = null;
    try { ports = browserPorts({ caches: this.win.caches, fetch: (u) => this.win.fetch(u) }); } catch { ports = null; }
    const connection = (this.win.navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    void warmEngine(ports, connection);
  }

  /** One step of the anonymous game signal (signal.ts): the event, the game or plan or page, and a word where the event has one. */
  private signal(event: SignalEvent, key: string, detail?: string): void {
    sendSignal(this.win, event, key, { allowAutomated: this.win.__BA_TEST__?.signals === true, ...(detail ? { detail } : {}) });
  }

  private rounds(): number { return this.shell.get('rounds', { version: 1, parse: (r) => (typeof r === 'number' && r >= 0 ? r : null) }, 0); }

  /**
   * The round is over: it goes into the record (a plan's game moves the plan on), and the results screen is built from what the
   * record says happened. Two players on one camera add their minutes to the habit and set no personal record.
   */
  /** Whether this round's last seconds are kept for a clip: the player's setting, a profile that may share, and not a mirror game (its canvas has the camera picture). */
  private clipsWanted(g: ShellGame): boolean {
    const s = this.currentSettings();
    return clipAllowed({ clips: s.clips, share: this.rules().share, mirror: hudModeFor(g) === 'mirror' });
  }

  /** What the HUD shows now (the score and the time), for the picture of the clip; null when it shows none (two players have two scores). */
  private clipOverlay(): { score: string; time: string } | null {
    const root = this.doc.querySelector('[data-hud-root]');
    const score = root?.querySelector('[data-ref="score"]')?.textContent?.trim() ?? '';
    const time = root?.querySelector('[data-ref="timer"]')?.textContent?.trim() ?? '';
    return score || time ? { score, time } : null;
  }

  private dropClip(): void {
    if (this.clipUrl) { try { URL.revokeObjectURL(this.clipUrl); } catch { /* it was never made */ } }
    this.clipUrl = null;
    this.clipBlob = null;
  }

  /**
   * A round with the camera, one player and no race keeps the skeleton of its misses for the results (replay.ts): only landmarks, in memory. A round with the keyboard or
   * by touch, two players or a race has no body to show or no log of its own, and records nothing.
   */
  private replayTap(setup: SetupState, race: RaceSource | null): ReplayRecorder | null {
    this.replayRec?.dispose();
    this.replayRec = null;
    if (setup.input !== 'camera' || setup.players !== 1 || race) return null;
    // the practice session of development and test builds runs its clock faster: the second of a replay is a second of the game's own time
    const scale = this.o.demo ? Math.max(1, this.win.__BA_TEST__?.timeScale ?? 1) : 1;
    this.replayRec = new ReplayRecorder({ now: () => this.win.performance.now() * scale, reason: (kind) => this.ctx().i18n.has(`miss.${kind}`) });
    return this.replayRec;
  }

  /** The window of the most useful miss of the round that has just ended, for the results screen to draw; the recorder is empty after it. */
  private takeReplay(summary: Parameters<PlayHost['finish']>[2] | null): RoundResult['replay'] {
    this.dropReplay();
    const rec = this.replayRec;
    this.replayRec = null;
    // (no summary: the round is not one to show, and what was collected is let go of)
    const clip = summary ? rec?.take(summary) ?? null : (rec?.dispose(), null);
    if (!clip) return null;
    this.replayClip = clip;
    const t = this.ctx().i18n;
    return { reason: t.has(`miss.${clip.kind}`) ? t.tx(`miss.${clip.kind}`) : t.t('results.why.other'), ms: clip.ms };
  }

  /** The replay goes when the results screen does: its player, and the landmarks it was drawn from. */
  private dropReplay(): void {
    this.replayPlayer?.dispose();
    this.replayPlayer = null;
    this.replayClip = null;
    this.replayPlayed = false;
  }

  /** The results screen is on the page: the replay is drawn into its slot, and played once (a screen drawn again for another reason shows the last picture). */
  private mountReplay(): void {
    const clip = this.replayClip;
    const view = this.doc.querySelector<HTMLElement>('[data-replay]');
    if (!clip || !view) return;
    this.replayPlayer = mountReplay(
      this.win,
      { view, button: this.doc.querySelector<HTMLElement>('[data-action="replay"]'), track: this.doc.querySelector<HTMLElement>('[data-replay-track]') },
      { clip, still: this.reducedMotion(), autoplay: !this.replayPlayed },
    );
    this.replayPlayed = true;
  }

  /** The clip of a round that has just ended, made ready for the results page (null when there is none). */
  private takeClip(game: ShellGame, summary: Parameters<PlayHost['finish']>[2], clip: ClipFile | null): RoundResult['clip'] {
    this.dropClip();
    if (!clip) return null;
    try {
      this.clipBlob = clip.blob;
      this.clipUrl = URL.createObjectURL(clip.blob);
    } catch { this.dropClip(); return null; }
    return { url: this.clipUrl as string, name: `bodyarcade-${game.seo.slug}-${Math.max(0, Math.round(summary.score))}.${clip.ext}`, mime: clip.mime, seconds: clip.seconds };
  }

  /** The clip goes to the share sheet as a file where the browser takes one; anywhere else it is saved, which the player is told. */
  private async shareClip(): Promise<void> {
    const blob = this.clipBlob;
    const info = this.state.result?.clip;
    const result = this.state.result;
    if (!blob || !info || !result) return;
    const ctx = this.ctx();
    const g = gameById(this.games, result.gameId);
    const file = new File([blob], info.name, { type: info.mime });
    const data: ShareData = {
      files: [file], title: g ? titleOf(ctx, g) : 'BodyArcade',
      text: ctx.i18n.t('results.clip.text', { score: ctx.i18n.number(Math.round(result.score)), game: g ? titleOf(ctx, g) : 'BodyArcade' }),
      ...(g ? { url: `${this.win.location.origin}${ctx.href('game', { params: { slug: g.seo.slug } })}` } : {}),
    };
    const nav = this.win.navigator;
    try {
      if (typeof nav.canShare === 'function' && nav.canShare(data) && typeof nav.share === 'function') { await nav.share(data); return; }
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') return;
      /* the share sheet failed: the file is saved instead */
    }
    const a = this.doc.createElement('a');
    a.href = info.url;
    a.download = info.name;
    this.doc.body.append(a);
    a.click();
    a.remove();
    this.toaster.show(ctx.i18n.t('results.clip.saved'));
  }

  private finishRound(game: ShellGame, setup: SetupState, summary: Parameters<PlayHost['finish']>[2], race: RaceOutcome | null = null, clip: ClipFile | null = null): void {
    const ctx = this.ctx();
    // A child's profile has no weight and no calories.
    const weightKg = this.rules().calories ? this.currentSettings().weightKg : null;
    const first = this.firstRound;
    this.firstRound = false;
    const shortSec = this.shortSec;
    this.shortSec = null;
    const family = this.modes.isFamilyRound();
    const counted = runInputOf({ game: first ? { durationSec: FIRST_SECONDS } : shortSec ? { durationSec: shortSec } : game, setup, summary, kcal: caloriesFor(summary.metSeconds, weightKg) });
    // a short round keeps its bests apart from the game's full rounds (short-round.ts)
    const input = shortSec && !first ? { ...counted, variant: SHORT_VARIANT } : counted;
    // A round with the keyboard or by touch is practice: no body moved, so nothing of it goes into the record, the habit, the plan or the calories.
    const practice = setup.input !== 'camera' && !this.o.bodyIsSimulated?.(game.id);
    // A race is played for the time, like two players on one camera: its minutes count for the habit, and its score (the Room's sum, not the game's) is no personal best.
    const room = this.raceRoom;
    // a family round is the household's, like two players on one camera: its minutes count, it sets no personal best
    const solo = setup.players === 1 && !race && !room && !family;
    const before = this.arcade.plans.active();
    let report: RunReport | null = null;
    let step: PlanStepReport | null = null;
    let shared: { play: ReturnType<Arcade['habit']['addPlay']>; habit: HabitView } | null = null;
    if (practice) {
      // kept nowhere
    } else if (!solo) {
      shared = { play: this.arcade.habit.addPlay(summary.seconds), habit: this.arcade.habit.view() };
    } else if (this.planRound && before?.current?.game === game.id) {
      step = this.arcade.finishPlanStep(input);
      report = step?.report ?? this.arcade.recordRun(game.id, input);
    } else report = this.arcade.recordRun(game.id, input);
    this.planRound = false;
    const previous = report?.outcome.saved && report.outcome.previousBest > 0 ? report.outcome.previousBest : null;
    const progress = practice ? null : this.progressOf(report ? { play: report.play, challenge: report.challenge, habit: report.habit, news: report.outcome.news } : { play: shared?.play ?? null, challenge: null, habit: shared?.habit ?? this.arcade.habit.view(), news: [] });
    const plan = step?.progress && before ? this.panelOf(step.progress, before.plan, before.total) : null;
    // "Race again" is the same kind of race; after a room's race it is the room's next race (the rematch)
    const again = room ? playHref(ctx, game, setup, { room }) : this.raceParam ? playHref(ctx, game, setup, { ghost: this.raceParam }) : '';
    const raced = race?.live && room ? { ...race, live: { ...race.live, roomHref: ctx.href('room', { params: { code: room } }) } } : race;
    const clipOf = this.takeClip(game, summary, clip);
    const evening = family ? this.modes.finishFamily(summary) : null;
    // a round played with the keyboard or by touch moved no body: there is no skeleton to show, whatever the round began as
    const replay = practice ? this.takeReplay(null) : this.takeReplay(summary);
    const result: RoundResult = {
      ...buildRoundResult({ game, setup, summary, weightKg, i18n: ctx.i18n, previousBest: previous, practice, replay }), progress, plan, ...(first ? { first: true } : {}),
      ...(clipOf ? { clip: clipOf } : {}),
      ...(raced ? { score: raced.you, race: { ...raced, again } } : {}),
      ...(evening ? { family: evening } : {}),
      ...(this.modes.storyPossible() ? { story: true } : {}),
    };
    this.state = { ...this.state, result };
    if (!practice) {
      void this.social?.runEnded(game, summary.score);
      this.shell.set('rounds', this.rounds() + 1);
      void this.arcade.sync.sync();
    }
    // the results of a room's race belong to the room: it stays open under them (rematch, back to the room)
    this.nav.go(room ? ctx.href('results', { query: { room } }) : ctx.href('results'), { replace: true });
  }

  /** What the round did to the record, as the results screen tells it: only what happened. */
  private progressOf(r: { play: ReturnType<Arcade['habit']['addPlay']> | null; challenge: ChallengeResult | null; habit: HabitView; news: readonly AchievementDef[] }): RoundProgress | null {
    const activeDay = r.play?.becameActive === true;
    const weekGoalReached = activeDay && r.habit.week.met && r.habit.week.days === r.habit.week.goal;
    const challengeDone = r.challenge?.justDone === true;
    const challengeBonus = r.challenge?.justBonus === true;
    const achievements = r.news.map((a) => localized(a.name, this.lang));
    if (!activeDay && !weekGoalReached && !challengeDone && !challengeBonus && achievements.length === 0) return null;
    return { activeDay, weekGoalReached, weekDays: r.habit.week.days, weekStreak: r.habit.weekStreak, challengeDone, challengeBonus, achievements };
  }

  /** Where the plan stands after a game of it: the next game with its address and rest, or how it ended. */
  private panelOf(p: PlanProgress, plan: WorkoutPlan, total: number): PlanPanel {
    const view: PlanRunView | null = p.view;
    const ctx = this.ctx();
    const step = view?.current ?? null;
    const href = step ? stepHref(ctx, step) : null;
    return {
      plan, over: p.over, done: p.done, played: p.played, skipped: p.skipped, total, minutes: Math.max(1, Math.round(p.seconds / 60)),
      next: !p.over && view && step && href ? { game: step.game, href, number: view.number, restSec: view.restSec } : null,
    };
  }

  /** The player starts a plan: its first game opens, played the way the plan asks (its level, seated or not). */
  private startPlan(id: string): void {
    const ctx = this.ctx();
    const r = this.arcade.plans.start(id);
    if (!r.ok) {
      if (r.code === 'locked') this.nav.go(ctx.href('pro'));
      else this.toaster.show(ctx.i18n.t('plans.noGames'), { kind: 'warn' });
      return;
    }
    const href = r.view.current ? stepHref(ctx, r.view.current) : null;
    if (!href) { this.arcade.plans.abandon(); this.toaster.show(ctx.i18n.t('plans.noGames'), { kind: 'warn' }); return; }
    this.o.onPlayGesture?.();
    this.nav.go(href);
  }

  /** The player leaves out the game that is next: the plan moves on, and the panel shows the one after it (or the end). */
  private skipPlanStep(): void {
    const prev = this.state.result?.plan;
    if (!prev || prev.over) return;
    const progress = this.arcade.plans.skipStep();
    if (this.state.result) this.state = { ...this.state, result: { ...this.state.result, plan: this.panelOf(progress, prev.plan, prev.total) } };
    this.rerender();
  }

  private leavePlan(): void {
    this.arcade.plans.abandon();
    if (this.state.result) this.state = { ...this.state, result: { ...this.state.result, plan: null } };
    this.toaster.show(this.ctx().i18n.t('plan.left'));
    this.rerender();
  }

  /** The rest between two games of a plan counts down on the results screen; it only says when it is over, the player starts the next game. */
  private startRestTimer(): void {
    this.stopRestTimer();
    const note = this.doc.querySelector<HTMLElement>('[data-plan-rest]');
    if (!note) return;
    let left = Number(note.dataset['planRest']);
    const text = note.querySelector<HTMLElement>('[data-plan-rest-text]');
    const count = note.querySelector<HTMLElement>('[data-plan-count]');
    if (!Number.isFinite(left) || left <= 0 || !text || !count) return;
    const t = this.ctx().i18n;
    count.textContent = String(left);
    this.restTimer = setInterval(() => {
      left -= 1;
      if (left > 0) { count.textContent = String(left); return; }
      this.stopRestTimer();
      count.hidden = true;
      text.textContent = t.t('plan.restOver');
    }, 1000);
  }

  private stopRestTimer(): void {
    if (this.restTimer) clearInterval(this.restTimer);
    this.restTimer = null;
  }

  /** After the first good round (and then at most every three quiet days) the offer opens once, never mid-play. */
  private afterResults(): void {
    const r = this.state.result;
    // a practice round (keyboard or touch, no body moved) is no moment for the offer: the next round asks for it anyway; nor the
    // middle of a plan or a family evening, nor a race (the offer waits for the end of the session)
    if (!r || r.practice || r.race || r.family || (r.plan && !r.plan.over)) return;
    // a test build with hooks shows the offer on its own only when the test asks for it
    if (this.o.demo && this.win.__BA_TEST__ && this.win.__BA_TEST__.offer !== true) return;
    const s = this.currentSettings();
    const show = shouldShowPaywallAfterRound({
      now: Date.now(), entitlementPlan: this.plan, child: !this.rules().autoPaywall, lastShownAt: s.paywallShownAt, priorRounds: Math.max(0, this.rounds() - 1),
      round: { activeSeconds: r.seconds, completed: true, live: false },
      good: r.personalBest || (r.quality ?? 0) >= 0.8,
    });
    if (!show) return;
    this.settings.set({ paywallShownAt: Date.now() });
    setTimeout(() => { if (this.route?.id === 'results') this.nav.go(this.ctx().href('pro', { query: { from: 'results' } })); }, 900);
  }

  private confirm(o: ConfirmOptions): Promise<boolean> {
    const d = openDialog({ html: confirmHtml(o), labelledBy: 'confirm-title', describedBy: 'confirm-body' });
    return d.closed.then((r) => r === 'yes');
  }

  // ---- events ------------------------------------------------------------------------------------------------------

  private onClick(e: MouseEvent): void {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
    if (!el) return;
    const action = el.dataset['action'] ?? '';
    if (this.play?.action(action)) { e.preventDefault(); return; }
    if (this.tour?.action(action, el)) { e.preventDefault(); return; }
    if (this.profiles?.action(action, el)) { e.preventDefault(); return; }
    if (this.social?.click(action, el)) { e.preventDefault(); return; }
    if (this.offline?.action(action)) { e.preventDefault(); return; }
    switch (action) {
      case 'mode':
        this.toggleMode(el.dataset['mode'] ?? '');
        break;
      case 'hero-play':
        this.heroPlay(e);
        break;
      case 'close-paywall':
        e.preventDefault();
        if (this.moves > 0) this.win.history.back();
        else this.nav.go(this.ctx().href('home'), { replace: true });
        break;
      case 'lang': {
        const l = el.dataset['lang'];
        if (l && isLang(l)) { e.preventDefault(); this.chooseLang(l); }
        break;
      }
      case 'clear-data':
        e.preventDefault();
        void this.clearData();
        break;
      case 'reminder-add':
        e.preventDefault();
        this.addReminder();
        break;
      case 'buy':
        e.preventDefault();
        this.buy(el.dataset['plan'] ?? '');
        break;
      case 'activate-key':
        e.preventDefault();
        void this.activateKey();
        break;
      case 'restore':
        e.preventDefault();
        void this.restore();
        break;
      case 'paddle-restore':
        e.preventDefault();
        void this.paddleRestore();
        break;
      case 'paddle-manage':
        e.preventDefault();
        void this.paddle.manage().then((ok) => { if (!ok) this.toaster.show(this.ctx().i18n.t('paddle.manage.error'), { kind: 'warn' }); });
        break;
      case 'plan-start':
        e.preventDefault();
        this.startPlan(el.dataset['plan'] ?? '');
        break;
      case 'family-start':
      case 'family-again':
        e.preventDefault();
        this.modes.startFamily(el.dataset['familySet'] ?? '', el.dataset['familyMode'] ?? this.doc.querySelector<HTMLInputElement>('input[name="family-mode"]:checked')?.value ?? null);
        break;
      case 'family-leave':
        e.preventDefault();
        this.modes.leaveFamily();
        break;
      case 'story-make':
        e.preventDefault();
        void this.modes.makeStory();
        break;
      case 'story-share':
        e.preventDefault();
        void this.modes.shareStory();
        break;
      case 'plan-skip':
        e.preventDefault();
        this.skipPlanStep();
        break;
      case 'plan-leave':
        e.preventDefault();
        this.leavePlan();
        break;
      case 'ghost-open': {
        e.preventDefault();
        const g = gameById(this.games, el.dataset['game'] ?? '');
        if (g) openGhostDialog(this.ghostHost(), g);
        break;
      }
      case 'clip-share':
        e.preventDefault();
        void this.shareClip();
        break;
      case 'replay':
        e.preventDefault();
        this.replayPlayer?.play();
        break;
      case 'ghost-send':
        e.preventDefault();
        void this.sendRun(el.dataset['code'] ?? '');
        break;
      case 'race-keep':
        e.preventDefault();
        this.keepRun(el.dataset['seat'] ?? '');
        break;
      case 'trial-dismiss':
        e.preventDefault();
        this.trialDismissed = true;
        this.rerender();
        break;
      case 'lang-keep':
        // "Keep English" on the language bar: the page language becomes the chosen one, so the bar is not offered again.
        e.preventDefault();
        this.settings.set({ lang: this.lang });
        this.rerender();
        break;
      case 'trial-email':
        e.preventDefault();
        void this.leaveEmail();
        break;
      case 'trial-clear':
        e.preventDefault();
        void this.takeEmailBack();
        break;
      default:
        break;
    }
  }

  /** The chips on the home page: seated and quiet are the player's modes (kept), two players only filters the grid. */
  private toggleMode(mode: string): void {
    if (mode === 'seated') this.saveSeated(!this.currentSettings().seated);
    else if (mode === 'quiet') this.settings.set({ quiet: !this.currentSettings().quiet });
    else if (mode === 'duo') {
      const u = new URL(this.win.location.href);
      if (u.searchParams.get('players') === '2') u.searchParams.delete('players'); else u.searchParams.set('players', '2');
      this.win.history.replaceState(this.win.history.state, '', `${u.pathname}${u.search}`);
      this.route = router.match(this.urlNow());
    } else return;
    this.render();
    const chip = this.doc.querySelector<HTMLElement>(`[data-action="mode"][data-mode="${CSS.escape(mode)}"]`);
    chip?.focus({ preventScroll: true });
  }

  private onChange(e: Event): void {
    const t = e.target as HTMLInputElement | HTMLSelectElement | null;
    if (!t) return;
    if (this.social?.change(t)) return;
    if (t instanceof this.win.HTMLInputElement && t.name.startsWith('tour-') && this.tour?.change(t)) return;
    if (t instanceof this.win.HTMLInputElement && t.name === 'askOnStart' && this.profiles?.change(t)) return;
    if (t.closest('[data-form="settings"]')) this.onSettingChanged(t);
    else if (t.closest('[data-form="setup"]')) this.onSetupChanged(t.closest('form') as HTMLFormElement);
    else if (t.closest('[data-form="paywall"]') && (t as HTMLInputElement).name === 'plan') this.setPaywall({ selected: t.value as PaywallState['selected'] });
  }

  private onInput(e: Event): void {
    const t = e.target as HTMLInputElement | null;
    if (t && this.social?.input(t)) return;
    if (t?.name === 'weightKg' && t.closest('[data-form="settings"]')) this.onSettingChanged(t);
  }

  private onSubmit(e: Event): void {
    const form = e.target as HTMLFormElement | null;
    if (!form) return;
    if (form.matches('[data-form="friend-add"], [data-form="room-say"], [data-form="lobby"], [data-form="me-name"], [data-form="boards"]')) { e.preventDefault(); this.social?.submit(form); }
    else if (form.matches('[data-form="profile"]')) { e.preventDefault(); this.profiles?.submit(form); }
    else if (form.matches('[data-form="gate"]')) { /* the gate's own window answers it */ }
    else if (form.matches('[data-form="setup"]')) { e.preventDefault(); this.startRound(form); }
    else if (form.matches('[data-form="settings"], [data-form="paywall"]')) e.preventDefault();
  }

  private gameOfForm(form: HTMLFormElement): ShellGame | undefined {
    return gameById(this.games, form.dataset['game'] ?? '');
  }

  /** A choice on the game's page: the fields are drawn again from the new state; a Pro choice goes to the offer instead. */
  private onSetupChanged(form: HTMLFormElement): void {
    const g = this.gameOfForm(form);
    if (!g) return;
    const ctx = this.ctx();
    const prev = this.setupFor(g, ctx);
    const wanted = setupFromForm(ctx, g, new FormData(form), prev);
    const locked = lockedChoice(ctx, g, wanted) !== null;
    const next = locked ? prev : sanitizeSetup(ctx, g, wanted);
    this.setups.set(g.id, next);
    this.rememberWorld(g, next.world);
    const fields = form.querySelector<HTMLElement>('[data-setup-fields]');
    if (fields) {
      const open = fields.querySelector<HTMLDetailsElement>('details.k-more')?.open ?? false;
      swap(fields, setupFields(ctx, g, next).value);
      if (open) { const d = fields.querySelector<HTMLDetailsElement>('details.k-more'); if (d) d.open = true; }
    }
    if (locked) this.nav.go(ctx.href('pro', { query: { game: g.id } }));
  }

  private startRound(form: HTMLFormElement): void {
    const g = this.gameOfForm(form);
    if (!g) return;
    const ctx = this.ctx();
    const next = sanitizeSetup(ctx, g, setupFromForm(ctx, g, new FormData(form), this.setupFor(g, ctx)));
    this.setups.set(g.id, next);
    this.rememberWorld(g, next.world);
    this.o.onPlayGesture?.();
    this.nav.go(playHref(ctx, g, next));
  }

  private onSettingChanged(t: HTMLInputElement | HTMLSelectElement): void {
    const s = this.settings;
    const ctx = this.ctx();
    const checked = (t as HTMLInputElement).checked;
    switch (t.name) {
      case 'seated': this.saveSeated(checked); break;
      case 'quiet': s.set({ quiet: checked }); break;
      // What a round starts with: a game's page that was already opened keeps what it had, so the choice is made again from the new default.
      case 'controls': s.set({ controls: t.value === 'keyboard' ? 'keyboard' : 'camera' }); this.setups.clear(); break;
      case 'skeleton': s.set({ skeleton: checked }); break;
      case 'clips': s.set({ clips: checked }); break;
      case 'sound': s.set({ sound: checked }); break;
      case 'bigText': s.set({ bigText: checked }); break;
      case 'motion': s.set({ motion: checked ? 'reduce' : 'full' }); break;
      case 'theme': s.set({ theme: t.value as Settings['theme'] }); break;
      case 'pipCorner': s.set({ pipCorner: t.value as Settings['pipCorner'] }); break;
      case 'reminderTime': if (parseTime(t.value)) this.reminderTime = t.value.trim(); return;
      case 'weightKg': {
        const v = t.value.trim() === '' ? null : Number.parseFloat(t.value.replace(',', '.'));
        if (v === null || (Number.isFinite(v) && v >= 25 && v <= 300)) s.set({ weightKg: v });
        return;
      }
      case 'lang': {
        s.set({ lang: t.value as Settings['lang'] });
        const target: Lang = t.value === 'auto' ? autoLang(this.win.navigator.languages) : (t.value as Lang);
        this.nav.go(router.withLang(this.urlNow(), target), { replace: true });
        return;
      }
      default: return;
    }
    this.live.announce(ctx.i18n.t('settings.saved'));
  }

  // ---- the Android app's own rows (settings, "This app") ---------------------------------------------------------------

  private offlineHost(): ConstructorParameters<typeof OfflineController>[1] {
    return {
      redraw: () => { if (this.route?.id === 'settings') this.render(); },
      // A running save moves the number in place: drawing the page again for every percent would cost the button its focus.
      progress: (pct) => {
        const t = this.ctx().i18n;
        const status = this.doc.querySelector('[data-offline-status]');
        if (status) status.textContent = t.t('settings.offline.saving', { pct });
        const bar = this.doc.querySelector<HTMLProgressElement>('[data-offline-bar]');
        if (bar) bar.value = pct;
      },
      announce: (kind) => this.live.announce(this.ctx().i18n.t(kind === 'saved' ? 'settings.offline.announce.saved' : 'settings.offline.announce.failed')),
    };
  }

  /**
   * The daily reminder: a calendar file with one repeating event at the player's time, handed to the phone, whose calendar app then does the
   * reminding (core/ui/reminder.ts says why this and not a push message). Nothing is sent anywhere.
   */
  private addReminder(): void {
    const t = this.ctx().i18n;
    const typed = this.doc.querySelector<HTMLInputElement>('[data-reminder-time]')?.value ?? this.reminderTime;
    const ics = reminderCalendar({ time: typed, now: new Date(Date.now()), title: t.t('reminder.title'), body: t.t('reminder.body'), url: `${SITE_ORIGIN}/` });
    if (!ics) { this.toaster.show(t.t('settings.reminder.failed'), { kind: 'warn' }); return; }
    this.reminderTime = typed.trim();
    try {
      const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
      const a = this.doc.createElement('a');
      a.href = url;
      a.download = REMINDER_FILE;
      this.doc.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      this.toaster.show(t.t('settings.reminder.done'));
    } catch {
      this.toaster.show(t.t('settings.reminder.failed'), { kind: 'warn' });
    }
  }

  private chooseLang(l: Lang): void {
    this.settings.set({ lang: l });
    this.nav.go(router.withLang(this.urlNow(), l), { replace: true });
  }

  private async clearData(): Promise<void> {
    // With players the record that is cleared is the active player's (the main player's is cleared, any other's goes with the player), asked and gated by the book's own removal.
    if (this.profiles && this.book) { await this.profiles.remove(this.book.active().id); return; }
    const t = this.ctx().i18n;
    const yes = await this.confirm({ title: t.t('settings.data.confirm.title'), body: t.t('settings.data.confirm.body'), confirm: t.t('settings.data.confirm.yes'), cancel: t.t('common.cancel'), danger: true });
    if (!yes) return;
    const plan = this.plan;
    // The licence is the player's, not a setting: it stays, so Pro does too (the words of the question promise it).
    const kept: [string, string][] = [];
    try {
      const ls = this.win.localStorage;
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        const v = k?.startsWith('ba2.entitlements.') ? ls.getItem(k) : null;
        if (k && v !== null) kept.push([k, v]);
      }
    } catch { /* no storage to keep from */ }
    this.store.clearAll();
    try { for (const [k, v] of kept) this.win.localStorage.setItem(k, v); } catch { /* nothing to put back into */ }
    this.settings.reset();
    this.shell.set('plan', plan);
    this.setups.clear();
    this.state = { ...EMPTY_STATE };
    this.apply();
    this.rerender();
    this.toaster.show(this.ctx().i18n.t('settings.data.cleared'));
  }

  // ---- buying ------------------------------------------------------------------------------------------------------

  /** Updates the offer's state and draws it again where it is shown. */
  private setPaywall(patch: Partial<PaywallState>): void {
    const ctx = this.ctx();
    const st: PaywallState = { ...(this.state.paywall ?? defaultPaywallState(ctx)), ...patch };
    this.state = { ...this.state, paywall: st };
    if (this.route?.id === 'pro') this.render();
  }

  /**
   * The buy button does what the page it is on can do: Google Play inside the Android app, the Gumroad page on the web. A
   * plan that has no real address is not on the page at all, so the only offers that cannot be bought are the made-up ones of a
   * preview build, and those say so.
   */
  private buy(planId: string): void {
    const ctx = this.ctx();
    const t = ctx.i18n;
    const offer = selectedOffer(ctx, planId as PaywallState['selected']);
    if (!offer) return;
    // what this button does here, for the signal: Google Play in the app, Paddle's panel or the Gumroad page on the web, or nothing
    const via = ctx.paywall.mode === 'play' ? (offer.checkout.play && this.entitlements.purchase ? 'play' : 'none')
      : ctx.paywall.preview || !offer.checkout.web ? 'none' : this.paddleOn(ctx.paywall) ? 'paddle' : 'gumroad';
    this.signal('buy_click', offer.id, via);
    if (ctx.paywall.mode === 'play') {
      const id = offer.checkout.play;
      if (id && this.entitlements.purchase) {
        void this.entitlements.purchase(id).then((ok) => { if (!ok) this.toaster.show(t.t('paywall.notDone'), { kind: 'warn' }); });
        return;
      }
    } else if (ctx.paywall.preview) {
      this.toaster.show(t.t('paywall.preview'), { kind: 'warn' });
      return;
    } else if (offer.checkout.web && this.paddleOn(ctx.paywall)) {
      // Paddle's checkout opens in a panel on this page; when it cannot (its script blocked, our settings unreachable), the
      // Gumroad page still sells the plan, and a Gumroad key still activates here.
      const d = describeOffer(offer, t, ctx.plans);
      const gumroad = checkoutWithSource(offer.checkout.web, this.win);
      void this.paddle.open({ id: offer.id, name: d.name, priceLine: d.priceLine, trialLine: d.trialLine, recurring: offer.period !== 'once', period: offer.period }).then((opened) => {
        if (opened) return;
        this.signal('checkout_open', offer.id, 'gumroad');
        this.win.location.assign(gumroad);
      });
      return;
    } else if (offer.checkout.web) {
      // the address carries the kind of site that sent this browser, so the sale shows its channel in Gumroad (pro-source.ts)
      this.signal('checkout_open', offer.id, 'gumroad');
      this.win.open(checkoutWithSource(offer.checkout.web, this.win), '_blank', 'noopener,noreferrer');
      return;
    }
    this.toaster.show(t.t('paywall.unavailable'), { kind: 'warn' });
  }

  // ---- the free trial -----------------------------------------------------------------------------------------------

  /** The page of Pro asks what the free trial of an active membership looks like: its end and the box for the one reminder e-mail. */
  private async loadTrial(): Promise<void> {
    if (this.trialLoading) return;
    this.trialLoading = true;
    try {
      const view = await this.billing.trial.view();
      this.setPaywall({ trial: view });
    } finally {
      this.trialLoading = false;
    }
  }

  private async leaveEmail(): Promise<void> {
    const email = this.doc.querySelector<HTMLInputElement>('#tr-email')?.value ?? '';
    this.setPaywall({ emailBusy: true, emailNote: null });
    const r = await this.billing.trial.setEmail(email, this.lang);
    if (r.ok) {
      const view = await this.billing.trial.view();
      this.setPaywall({ trial: view, emailBusy: false, emailNote: { kind: 'saved' } });
      this.live.announce(this.ctx().i18n.t('trial.email.saved'));
    } else this.setPaywall({ emailBusy: false, emailNote: { kind: 'error', code: r.code } });
  }

  private async takeEmailBack(): Promise<void> {
    this.setPaywall({ emailBusy: true, emailNote: null });
    const r = await this.billing.trial.clearEmail();
    if (r.ok) {
      const view = await this.billing.trial.view();
      this.setPaywall({ trial: view, emailBusy: false, emailNote: { kind: 'cleared' } });
      this.live.announce(this.ctx().i18n.t('trial.email.cleared'));
    } else this.setPaywall({ emailBusy: false, emailNote: { kind: 'error', code: r.code } });
  }

  private async activateKey(): Promise<void> {
    const input = this.doc.querySelector<HTMLInputElement>('#pw-key');
    const key = input?.value ?? '';
    this.setPaywall({ keyOpen: true, keyStatus: 'busy' as KeyStatus });
    const r = await this.entitlements.activate(key);
    if (r.ok) {
      if (isPaddleKey(key)) this.paddle.remember(key);
      this.plan = r.plan;
      this.setPaywall({ keyStatus: 'ok', trial: null });
      this.live.announce(this.ctx().i18n.t('paywall.key.ok'));
    } else this.setPaywall({ keyOpen: true, keyStatus: r.code });
  }

  /** E-mails a restore link for a Paddle purchase. The answer is the same whether or not the address bought anything. */
  private async paddleRestore(): Promise<void> {
    const email = this.doc.querySelector<HTMLInputElement>('#pdl-email')?.value ?? '';
    this.setPaywall({ restoreOpen: true, restoreBusy: true, restoreNote: null });
    const r = await this.paddle.restoreByEmail(email);
    this.setPaywall({ restoreOpen: true, restoreBusy: false, restoreNote: r });
    this.live.announce(this.ctx().i18n.t(r === 'sent' ? 'paddle.restore.sent' : 'paddle.restore.error'));
    const field = this.doc.querySelector<HTMLInputElement>('#pdl-email');
    if (field && !field.value) field.value = email;
  }

  private async restore(): Promise<void> {
    const e = this.entitlements;
    // The port says why a look found nothing; one that only says yes or no gets the plain "no purchase found".
    const outcome: RestoreOutcome = e.restoreOutcome ? await e.restoreOutcome() : (await e.restore?.()) ? 'restored' : 'none';
    const t = this.ctx().i18n;
    if (outcome === 'restored') { this.toaster.show(t.t('paywall.active')); return; }
    this.toaster.show(t.t(RESTORE_FAILURE[outcome]), { kind: 'warn' });
  }

  /** For tests and tools: where the app is and what it holds. Development and test builds only. */
  debug(): { route: Matched<RouteId> | null; lang: Lang; plan: Plan; titleOf: (id: string) => string; result: RoundResult | null; playProblems: string[]; moves: number; replay: { recording: boolean; kept: number; clipFrames: number; player: string } } {
    return {
      route: this.route, lang: this.lang, plan: this.plan, result: this.state.result, playProblems: this.play?.problems() ?? [], moves: this.moves,
      replay: { recording: this.replayRec !== null, kept: this.replayRec?.kept ?? 0, clipFrames: this.replayClip?.frames.length ?? 0, player: this.replayPlayer?.current ?? 'none' },
      titleOf: (id) => { const g = gameById(this.games, id); return g ? titleOf(this.ctx(), g) : ''; },
    };
  }

  /** For tests: sets the plan the way a completed purchase would. */
  setPlanForTest(p: Plan): void {
    if (!this.o.demo) return;
    (this.entitlements as ReturnType<typeof localEntitlements>).set?.(p);
  }
}
