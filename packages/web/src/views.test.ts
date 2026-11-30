// Every page, drawn in every complete language: no missing strings, one heading, valid links, labelled controls,
// the facts of each game present, and nothing a visitor should not see. No browser needed: views are functions.
import { describe, expect, it } from 'vitest';
import { textOf } from '../../core/ui/html.ts';
import { localized } from '../../core/ui/i18n/localized.ts';
import type { Lang } from '../../core/ui/i18n/index.ts';
import { SERVER_CAPABILITIES, type UiCapabilities } from '../../core/ui/capabilities.ts';
import { loadCatalogue } from '../catalogue/load.ts';
import type { ShellGame } from '../catalogue/types.ts';
import { copyProblems } from '../catalogue/copy.ts';
import { makeContext, type ContextInit } from './make-context.ts';
import { BRAND_CARD, EMPTY_STATE, renderPage, snippet, type Rendered } from './pages.ts';
import { REGION_ORDER, router, type RouteId } from './routes.ts';
import type { RoundResult } from './views/results.ts';
import { overlayHtml } from './views/play.ts';
import { defaultSetup, sanitizeSetup, setupFromQuery } from './views/setup.ts';
import { GAME_MOTION } from './motion.ts';

const games = loadCatalogue({ fixtures: 'only', requiredLangs: ['en', 'tr'] }).catalogue.games;
const LANGS: Lang[] = ['en', 'tr'];

function draw(lang: Lang, url: string, init: Partial<ContextInit> = {}, state = EMPTY_STATE): { r: Rendered; html: string; missing: string[] } {
  const missing: string[] = [];
  const ctx = makeContext({ lang, games, url, i18n: { onMissing: (k, l) => missing.push(`${l}:${k}`) }, ...init });
  const r = renderPage(ctx, router.match(url), state);
  return { r, html: r.body.value, missing };
}

const ids = (html: string): string[] => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string);
const hrefs = (html: string): string[] => [...html.matchAll(/\shref="([^"]*)"/g)].map((m) => m[1] as string);

const bigScreen: UiCapabilities = { device: 'desktop', platform: 'web', deviceClass: 'medium', landscape: true, touch: false, camera: true, secure: true, tv: false, keyboard: true, local2: true, local2Reason: 'ok' };

function pageUrls(lang: Lang): string[] {
  const p = lang === 'en' ? '' : `/${lang}`;
  return [
    `${p}/`,
    ...REGION_ORDER.map((r) => `${p}/workouts/${r}/`),
    ...games.map((g) => `${p}/games/${g.seo.slug}/`),
    `${p}/plans/`,
    `${p}/settings/`,
    `${p}/pro/`,
    `${p}/results/`,
    `${p}/welcome/`,
    `${p}/nope/`,
  ];
}

describe.each(LANGS)('every page in %s', (lang) => {
  const urls = pageUrls(lang);

  it('uses only strings that exist, and has no leftovers of code in the text', () => {
    for (const url of urls) {
      const { html, missing } = draw(lang, url);
      expect(missing, url).toEqual([]);
      const text = textOf(html);
      expect(text, url).not.toMatch(/undefined|\[object|NaN|\{[a-z]+\}/);
    }
  });

  it('has exactly one main heading and one main landmark, with unique ids and labelled references', () => {
    for (const url of urls) {
      const { r, html } = draw(lang, url);
      if (r.status === 404 && url.endsWith('/nope/')) { /* still a page */ }
      expect((html.match(/<h1[\s>]/g) ?? []).length, `${url} h1`).toBe(1);
      expect((html.match(/<main[\s>]/g) ?? []).length, `${url} main`).toBe(1);
      const all = ids(html);
      expect(new Set(all).size, `${url} duplicate ids`).toBe(all.length);
      for (const m of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) {
        for (const ref of (m[1] as string).split(' ')) expect(all, `${url} references #${ref}`).toContain(ref);
      }
    }
  });

  it('gives every image a text alternative, every button a name and every link a target', () => {
    for (const url of urls) {
      const { html } = draw(lang, url);
      for (const img of html.matchAll(/<img\b[^>]*>/g)) expect(img[0], `${url} img`).toMatch(/\salt="/);
      for (const b of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
        const label = /aria-label="[^"]+"/.test(b[1] as string) || textOf(b[2] as string).length > 0;
        expect(label, `${url} button ${b[0].slice(0, 80)}`).toBe(true);
      }
      for (const a of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
        expect(/\shref="[^"]+"/.test(a[1] as string), `${url} link without href`).toBe(true);
        const named = /aria-label="[^"]+"/.test(a[1] as string) || textOf(a[2] as string).length > 0 || /<img[^>]*\salt="[^"]+"/.test(a[2] as string);
        expect(named, `${url} link ${a[0].slice(0, 80)}`).toBe(true);
      }
    }
  });

  it("the footer's links to the site's own pages (privacy, terms, FAQ, delete account) go to the pages of the page's language: Turkish under /tr/, English at the root", () => {
    const root = lang === 'tr' ? '/tr' : '';
    let withFooter = 0;
    for (const url of urls) {
      const page = draw(lang, url).html;
      if (!page.includes('class="ba-footer"')) continue; // the paywall, the tour and the round are full-screen pages with no footer
      withFooter += 1;
      const links = hrefs(page);
      for (const name of ['privacy', 'terms', 'faq', 'delete-account']) {
        expect(links, `${url} ${name}`).toContain(`${root}/${name}`);
        // and never the other language's page
        expect(links, `${url} ${name}`).not.toContain(lang === 'tr' ? `/${name}` : `/tr/${name}`);
      }
    }
    expect(withFooter).toBeGreaterThan(10);
  });

  it('links only to pages that exist, in the same language', () => {
    const files = new Set(['/privacy', '/terms', '/refund', '/faq', '/delete-account', '/tr/privacy', '/tr/terms', '/tr/refund', '/tr/faq', '/tr/delete-account',
      // the search pages of the site that the footer links to (content/copy/seo-*.ts)
      '/fitness-games', '/seated-exercise-games', '/workout-games-with-friends', '/workout-games-by-body-area',
      '/tr/evde-spor-oyunlari', '/tr/oturarak-egzersiz-oyunlari', '/tr/arkadaslarla-spor-oyunlari', '/tr/bolgeye-gore-spor-oyunlari',
      // the prices and the release notes (content/copy/pricing.*.ts, changelog.*.ts)
      '/pricing', '/changelog', '/tr/fiyatlar', '/tr/guncellemeler',
      // the guide and the comparison pages the footer links to (views/chrome.ts SITE_COMPARE; content.test.ts checks they are pages)
      '/webcam-fitness-games', '/ring-fit-adventure-alternative', '/active-arcade-alternative', '/kinect-alternative-pc', '/exercise-games-for-pc',
      '/tr/kamera-ile-spor-oyunlari', '/tr/ring-fit-adventure-alternatifi', '/tr/active-arcade-alternatifi']);
    for (const url of urls) {
      const { html } = draw(lang, url);
      for (const h of hrefs(html)) {
        if (h.startsWith('#') || h.startsWith('mailto:') || h.startsWith('/assets/') || files.has(h)) continue;
        const m = router.match(h);
        expect(m, `${url} links to ${h}`).not.toBeNull();
        // The footer's language links are the one place a page links to another language.
        if (!/hreflang/.test(html.slice(html.indexOf(`href="${h}"`) - 40, html.indexOf(`href="${h}"`) + 200))) expect(m?.lang, `${url} -> ${h}`).toBe(lang);
      }
    }
  });

  it('follows the copy rules in every visible sentence', () => {
    for (const url of urls) {
      const text = textOf(draw(lang, url).html);
      const found = copyProblems(text.replace(/\s{2,}/g, ' '));
      expect(found, url).toEqual([]);
    }
  });

  it('a link or button whose name is set by hand keeps the words it shows in that name (WCAG 2.5.3, label in name)', () => {
    for (const url of urls) {
      const { html } = draw(lang, url);
      for (const m of html.matchAll(/<(a|button)\b([^>]*?)\saria-label="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g)) {
        const visible = textOf(m[5] as string).replace(/\s+/g, ' ').trim().toLowerCase();
        if (visible === '') continue;
        expect((m[3] as string).toLowerCase(), `${url}: <${m[1]}> "${m[3]}" does not hold its visible text "${visible}"`).toContain(visible);
      }
    }
  });
});

describe('home and region pages', () => {
  it('list every game once, free and Pro, with the Pro mark only for players without Pro', () => {
    const free = draw('en', '/').html;
    for (const g of games) expect(free).toContain(`data-game="${g.id}"`);
    const pro = draw('en', '/', { plan: 'pro' }).html;
    const tileBadges = (h: string): number => [...h.matchAll(/class="ba-tile"[\s\S]*?<\/a>/g)].filter((m) => m[0].includes('ba-badge--pro')).length;
    expect(tileBadges(free)).toBe(games.filter((g) => !g.free).length);
    expect(tileBadges(pro)).toBe(0);
  });

  it('shows four frames of the real games at the head of the games, each fetched when its turn comes, the Pro mark on a Pro world; the hero poster is the first picture', () => {
    const { r, html } = draw('en', '/');
    expect(html.match(/<div class="k-frame" data-frame=/g)).toHaveLength(4);
    // frames 2 to 4 lie over the first by design: the layout check takes them as layers
    expect(html.match(/<div class="k-frame" data-frame="[a-z]+" data-qa-layer>/g)).toHaveLength(3);
    expect(html).toMatch(/<div class="k-frame" data-frame="coast"><picture>/);
    // one picture is fetched first: the hero's poster (views/arena.ts); the reel sits under the hero and waits its turn
    expect(html.match(/fetchpriority="high"/g)).toHaveLength(1);
    expect(html).toMatch(/<img src="\/assets\/hero\/arena-wide-1280\.webp" alt="" width="1280" height="720" fetchpriority="high"/);
    expect(html.match(/loading="lazy" fetchpriority="low"/g)).toHaveLength(3);
    expect(html).toMatch(/<div class="k-reel" aria-hidden="true">/);
    expect(r.preloads?.map((p) => p.media)).toEqual(['not all and (max-aspect-ratio: 1/1) and (max-width: 599.98px)', '(max-aspect-ratio: 1/1) and (max-width: 599.98px)']);
    expect(r.preloads?.[0]?.srcset).toBe('/assets/hero/arena-wide-1280.avif');
    expect(r.preloads?.[1]?.srcset).toBe('/assets/hero/arena-tall-720.avif');
    const real = loadCatalogue({ fixtures: 'none', requiredLangs: ['en', 'tr'] }).catalogue.games;
    const tr = draw('tr', '/tr/', { games: real }).html;
    expect(tr).toContain('<span class="k-cap"><b>Road Run</b><span>Kıyı</span><span class="ba-badge ba-badge--pro">Pro</span></span>');
    expect(tr).toContain('<span class="k-cap"><b>Road Run</b><span>Alpler</span></span>');
    // A region page is the game list with its own heading: no showcase there.
    const region = draw('en', '/workouts/legs/');
    expect(region.html).not.toContain('k-reel');
    expect(region.r.preloads).toBeUndefined();
  });

  it('moves the four frames: a silent clip of the same game over each picture, with no address until the app plays it, under the caption and out of the layout', () => {
    const { r, html } = draw('en', '/');
    const frames = [...html.matchAll(/<div class="k-frame" data-frame="([a-z]+)"[^>]*>[\s\S]*?<\/div>/g)];
    expect(frames).toHaveLength(4);
    for (const [frame, id] of frames) {
      // the picture first (the poster, the page's largest picture), then the clip over it, then the caption on top
      expect(frame, id).toMatch(/<\/picture><video class="k-vid" [^>]*><\/video><span class="k-cap">/);
      expect(frame, id).toContain(`data-webm-wide="/assets/clips/hero-${id}-1280.webm 1280w, /assets/clips/hero-${id}-2000.webm 2000w" data-mp4-wide="/assets/clips/hero-${id}-1280.mp4 1280w, /assets/clips/hero-${id}-2000.mp4 2000w" data-webm-phone="/assets/clips/hero-${id}-m-960.webm 960w" data-mp4-phone="/assets/clips/hero-${id}-m-960.mp4 960w"`);
      expect(frame, id).toContain('muted loop playsinline disablepictureinpicture disableremoteplayback preload="none" aria-hidden="true" tabindex="-1" data-qa-layer></video>');
    }
    expect(html).not.toMatch(/<video[^>]*\ssrc=/);
    expect(html).not.toMatch(/<video[^>]*\s(autoplay|controls)/);
    // the head fetches the first frame's pictures only: no clip
    expect(r.preloads?.every((p) => !String(p.srcset).includes('/clips/'))).toBe(true);
    expect(html).not.toMatch(/<link[^>]+\/clips\//);
    // the first picture is still the page's largest, fetched first
    expect(html.match(/fetchpriority="high"/g)).toHaveLength(1);
    // no clip on a region page, which has no showcase
    expect(draw('en', '/workouts/legs/').html).not.toContain('class="k-vid"');
  });

  it("shows a real person doing each game's move on its tile, with our body line, a frame of the game in the corner, and no clip address until the app plays it", () => {
    const tiles = (h: string): Map<string, string> => new Map([...h.matchAll(/<a class="ba-tile" href="[^"]*" data-game="([a-z0-9-]+)">[\s\S]*?<\/a>/g)].map((m) => [m[1] as string, m[0]]));
    for (const url of ['/', '/tr/', '/workouts/legs/']) {
      const html = draw(url.startsWith('/tr') ? 'tr' : 'en', url).html;
      const shown = tiles(html);
      expect(shown.size, url).toBeGreaterThan(0);
      for (const [id, tile] of shown) {
        const m = GAME_MOTION[id] as string;
        expect(m, id).toBeDefined();
        // the poster first (the clip's first frame with its line: what stays when motion is reduced), then the frame of the game, then the
        // marks on top
        expect(tile).toContain(`<span class="art"><span class="k-mo k-mo--tile" data-mo="${m}" data-mo-webm="/assets/clips/mo-${m}-tile.webm" data-mo-mp4="/assets/clips/mo-${m}-tile.mp4" data-mo-pose="/assets/clips/mo-${m}-tile.json" data-mo-pops aria-hidden="true">`);
        expect(tile).toMatch(new RegExp(`<picture class="k-mo-poster"><source type="image/avif" srcset="/assets/hero/mo-${m}-tile.avif"><img src="/assets/hero/mo-${m}-tile.webp" alt="" width="640" height="480" loading="lazy" decoding="async"></picture>`));
        // no video and no canvas until the app plays the clip (a page that never plays one has none)
        expect(tile).not.toContain('<video');
        expect(tile).not.toContain('<canvas');
        expect(tile).toContain(`<span class="k-mo-game" data-qa-layer><img src="/assets/hero/cap-${id}-480.webp" alt="" width="480" height="360" loading="lazy" decoding="async"></span>`);
        expect(tile).not.toContain('<video class="clip"');
      }
      expect(html, url).not.toMatch(/<video[^>]*\ssrc=/);
      expect(html, url).not.toMatch(/<video[^>]*\sautoplay/);
      expect(html, url).not.toMatch(/<video[^>]*\scontrols/);
    }
    // a game hidden by the modes takes its clip with it
    expect(draw('en', '/', { settings: { quiet: true } }).html).not.toContain('data-game="road-run"');
  });

  it('marks the active region chip and lists only that region', () => {
    const { html } = draw('en', '/workouts/legs/');
    expect(html).toMatch(/href="\/workouts\/legs\/" aria-current="page"/);
    expect(html).toContain('data-game="squat-flap"');
    expect(html).not.toContain('data-game="pad-work"');
  });

  it('applies seated and quiet mode and says how many games it hid', () => {
    const { html } = draw('en', '/', { settings: { quiet: true } });
    expect(html).not.toContain('data-game="road-run"');
    expect(textOf(html)).toContain('2 games are hidden by your modes.');
    expect(html).toMatch(/data-mode="quiet" aria-pressed="true"/);
    expect(html).toMatch(/data-mode="seated" aria-pressed="false"/);
  });

  it('shows an empty state with a way out when the modes hide everything', () => {
    const { html } = draw('en', '/workouts/cardio/', { games: games.filter((g) => g.id === 'knee-sprint'), settings: { quiet: true } });
    expect(textOf(html)).toContain('No games match');
    expect(html).toContain('href="/"');
  });

  it('puts the games of the regions chosen in the tour first', () => {
    const { html } = draw('en', '/', { settings: { regions: ['core'] } });
    const order = [...html.matchAll(/class="ba-tile" href="\/games\/([a-z-]+)\//g)].map((m) => m[1]);
    expect(order.slice(0, 3).sort()).toEqual(['limbo-bend', 'pad-work', 'twist-turbine']);
  });

  it('the count line of a region page counts the free games of that region, not of the whole catalogue', () => {
    for (const lang of LANGS) {
      for (const region of REGION_ORDER) {
        const url = `${lang === 'en' ? '' : `/${lang}`}/workouts/${region}/`;
        const { r, html } = draw(lang, url);
        if (r.status !== 200) continue;
        const shown = [...html.matchAll(/class="ba-tile" href="[^"]*\/games\/([a-z0-9-]+)\//g)].map((m) => m[1]);
        const free = games.filter((g) => shown.includes(g.seo.slug) && g.free).length;
        const line = textOf(html.match(/<span class="ba-small" data-count>[\s\S]*?<\/span>/)?.[0] ?? '');
        expect(line, url).toBe(lang === 'en' ? `${shown.length} ${shown.length === 1 ? 'game' : 'games'}, ${free} free` : `${shown.length} oyun, ${free} ücretsiz`);
        // the title and the description say the region's own numbers too
        expect(r.description, url).toContain(lang === 'en' ? `, ${free} free.` : `, ${free} tanesi ücretsiz.`);
      }
    }
  });

  it('a page made without a visitor says what BodyArcade is, the live races, where it plays, the plans and the web prices, and links the plans and the prices', () => {
    for (const lang of LANGS) {
      const home = lang === 'en' ? '/' : '/tr/';
      const { html } = draw(lang, home, { server: true });
      const about = html.match(/<section class="ba-section k-about"[\s\S]*?<\/section>/)?.[0] ?? '';
      const text = textOf(about);
      // the prices are in the Pro section of the sports home page (views/arena.ts), just before what BodyArcade is
      const pro = html.match(/<section class="k-sec k-pro"[\s\S]*?<\/section>/)?.[0] ?? '';
      const free = games.filter((g) => g.free).length;
      expect(text).toContain(lang === 'en' ? `${free} of the ${games.length} games are free` : `${games.length} oyunun ${free} tanesi ücretsiz`);
      for (const g of games.filter((x) => x.modes.includes('duel'))) expect(text, g.id).toContain(localized(g.title, lang));
      expect(text).toContain('Chrome, Edge, Firefox');
      for (const price of ['7.99', '39.99', '59.99', '119.99']) expect(textOf(pro), price).toContain(lang === 'en' ? `$${price}` : price.replace('.', ','));
      expect(pro, 'the web prices are hidden inside the Android app by the page that knows it').toContain('data-web-pay');
      expect(about).toContain(`href="${lang === 'en' ? '' : '/tr'}/plans/"`);
      expect(about).toContain(`href="${lang === 'en' ? '/pricing' : '/tr/fiyatlar'}"`);
      expect(about, 'the web prices are hidden inside the Android app by the page that knows it').toContain('data-web-pay');
    }
  });

  it('the app draws the prices of where it runs: none while it does not know yet, Google Play’s own and no web price page in the Android app, none for a Pro player', () => {
    const neutral = draw('en', '/', { paywall: { mode: 'neutral', note: 'checking', keyEntry: { visible: false, wording: 'neutral' }, manageUrl: null, preview: false } }).html;
    expect(neutral).not.toContain('k-pro-prices');
    expect(draw('en', '/').html, 'on the web the plans of the web').toContain('href="/pricing"');
    const play = draw('en', '/', { paywall: { mode: 'play', note: null, keyEntry: { visible: false, wording: 'neutral' }, manageUrl: null, preview: false } }).html;
    expect(play).toContain('k-pro-prices');
    expect(play).not.toContain('href="/pricing"');
    expect(play).not.toContain('data-web-pay');
    expect(draw('en', '/', { plan: 'pro' }).html).not.toContain('k-pro-prices');
  });

  it('speaks Turkish with proper characters on the Turkish home page', () => {
    const t = textOf(draw('tr', '/tr/').html);
    expect(t).toContain('Tüm oyunlar');
    expect(draw('tr', '/tr/').html).toContain('href="/tr/games/squat-flap/"');
  });

  it('names every game page and every body-area list in the text of the home page, in both languages, also without a visitor', () => {
    for (const lang of LANGS) {
      const p = lang === 'en' ? '' : '/tr';
      const { html } = draw(lang, `${p}/`, { server: true });
      const about = html.match(/<p class="k-about-pages">[\s\S]*?<\/p>/)?.[0] ?? '';
      expect(about, lang).not.toBe('');
      for (const g of games) expect(about, `${lang} ${g.id}`).toContain(`<a href="${p}/games/${g.seo.slug}/">`);
      for (const r of REGION_ORDER) expect(about, `${lang} ${r}`).toContain(`<a href="${p}/workouts/${r}/">`);
      expect(textOf(about)).toContain(lang === 'en' ? 'Every game has a page of its own' : 'Her oyunun kendi sayfası var');
    }
  });
});

describe('the language bar', () => {
  it('offers the Turkish page on an English page, in Turkish, and leaves the links of the page English', () => {
    const { html } = draw('en', '/', { langOffer: 'tr' });
    const bar = html.match(/<aside class="ba-langnote"[\s\S]*?<\/aside>/)?.[0] ?? '';
    expect(bar).toContain('lang="tr"');
    expect(textOf(bar)).toContain('Bu sayfanın Türkçesi var.');
    expect(bar).toContain('href="/tr/" hreflang="tr" data-action="lang" data-lang="tr"');
    expect(bar).toContain('data-action="lang-keep"');
    expect(html).toContain('href="/games/squat-flap/"');
    expect(html).not.toMatch(/href="\/tr\/games\//);
  });

  it('keeps the address of the page it offers', () => {
    const { html } = draw('en', '/games/squat-flap/', { langOffer: 'tr' });
    expect(html).toContain('<aside class="ba-langnote"');
    expect(html).toContain('href="/tr/games/squat-flap/" hreflang="tr" data-action="lang"');
  });

  it('is not drawn without an offer, on the page of the offered language, or by the page generator', () => {
    expect(draw('en', '/').html).not.toContain('ba-langnote');
    expect(draw('tr', '/tr/', { langOffer: 'tr' }).html).not.toContain('ba-langnote');
    expect(draw('en', '/', { langOffer: 'tr', server: true }).html).not.toContain('ba-langnote');
  });
});

describe('game pages', () => {
  it('carry the facts of the manifest and nothing else', () => {
    for (const g of games) {
      const { html, r } = draw('en', `/games/${g.seo.slug}/`, { caps: bigScreen });
      const text = textOf(html.match(/<ul class="k-facts"[\s\S]*?<\/ul>/)?.[0] ?? '');
      const name = typeof g.title === 'string' ? g.title : g.title['en'];
      const kind = typeof g.catalogue.kind === 'string' ? undefined : g.catalogue.kind?.['en'];
      // What the game is, in the words people search with, when the manifest says it; else the general title.
      expect(r.title).toBe(kind ? `${name}: ${kind} for your webcam` : `${name}: a webcam fitness game in your browser`);
      expect(r.title.length, g.id).toBeLessThanOrEqual(60);
      expect(html.match(/<ol class="k-how">[\s\S]*?<\/ol>/)?.[0].match(/<li>/g)?.length, g.id).toBe(g.catalogue.how.length);
      expect(text.includes('2 players'), `${g.id} two players`).toBe(g.modes.includes('local2'));
      expect(text.includes('Seated version'), `${g.id} seated`).toBe(g.seated);
      expect(text.includes('Quiet mode'), `${g.id} quiet`).toBe(g.silentSafe);
      expect(text.includes('Low impact'), `${g.id} low impact`).toBe(g.lowImpact);
      expect(r.description.length, g.id).toBeLessThanOrEqual(160);
      expect(r.noindex).toBe(false);
    }
  });

  it('titles the page of every real game with what it is ("Pad Work: a boxing workout game for your webcam"): at most 60 characters, a different title each, the general Turkish title where there are no Turkish words', () => {
    const real = loadCatalogue({ fixtures: 'none', requiredLangs: ['en', 'tr'] }).catalogue.games;
    const titles = real.map((g) => draw('en', `/games/${g.seo.slug}/`, { games: real }).r.title);
    real.forEach((g, i) => {
      expect(titles[i], g.id).toMatch(/^[A-Za-z ]+: an? [a-z ]+ game for your webcam$/);
      expect((titles[i] as string).length, g.id).toBeLessThanOrEqual(60);
      expect(draw('tr', `/tr/games/${g.seo.slug}/`, { games: real }).r.title, `${g.id} Turkish`).toMatch(/: kamera ile oynanan spor oyunu$/);
    });
    expect(new Set(titles).size).toBe(real.length);
    expect(titles).toContain('Pad Work: a boxing workout game for your webcam');
    expect(titles).toContain('Firework Jacks: a jumping jack game for your webcam');
  });

  it('says "2 players" only where two players on one camera are offered: not on a phone, not in the Android app, not in the page made for a crawler', () => {
    const androidApp: UiCapabilities = { device: 'android_app', platform: 'android-app', deviceClass: 'large', landscape: true, touch: true, camera: true, secure: true, tv: false, keyboard: false, local2: false, local2Reason: 'android_app' };
    const phone: UiCapabilities = { device: 'phone', platform: 'web', deviceClass: 'phone', landscape: false, touch: true, camera: true, secure: true, tv: false, keyboard: false, local2: false, local2Reason: 'phone' };
    const narrow: UiCapabilities = { ...bigScreen, local2: false, local2Reason: 'narrow' };
    const facts = (html: string): string => textOf(html.match(/<ul class="k-facts"[\s\S]*?<\/ul>/)?.[0] ?? '');
    const duo = games.filter((g) => g.modes.includes('local2'));
    expect(duo.length, 'the catalogue has games for two players').toBeGreaterThan(0);
    for (const g of duo) {
      const url = `/games/${g.seo.slug}/`;
      expect(facts(draw('en', url, { caps: bigScreen }).html), `${g.id} on a big screen`).toContain('2 players');
      expect(facts(draw('tr', `/tr${url}`, { caps: bigScreen }).html), `${g.id} on a big screen, Turkish`).toContain('2 oyuncu');
      for (const [name, caps] of [['the Android app', androidApp], ['a phone', phone], ['a window too narrow for the split HUD', narrow], ['the page of a crawler', SERVER_CAPABILITIES]] as const) {
        const html = draw('en', url, { caps }).html;
        expect(facts(html), `${g.id} on ${name}`).not.toContain('2 players');
        expect(html, `${g.id} on ${name}: the setup does not offer it either`).not.toContain('name="players" value="2"');
        expect(facts(html), `${g.id} on ${name}: the other facts stay`).toContain('round');
      }
    }
  });

  it('offers Play for a free game once a day, sends a played day and every Pro game to Pro', () => {
    const free = draw('en', '/games/squat-flap/').html;
    // The form goes to the play address, so a round starts the same way with or without scripts.
    expect(free).toContain('<form data-form="setup" data-game="squat-flap" method="get" action="/play/squat-flap/"');
    expect(free).toContain('type="submit"');
    // the free plan is one round a day: once today's round is played the page offers Pro and the way back, no form
    const today = new Date();
    const pad = (n: number): string => String(n).padStart(2, '0');
    const day = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const spent = draw('en', '/games/squat-flap/', { settings: { freeDay: day } }).html;
    expect(spent).not.toContain('data-form="setup"');
    expect(spent).toContain('href="/pro/?from=limit"');
    expect(textOf(spent)).toContain("Today's free round is played");
    // a Pro game has no free round any more
    const pro1 = draw('en', '/games/pad-work/').html;
    expect(pro1).not.toContain('data-form="setup"');
    expect(pro1).toContain('href="/pro/?game=pad-work"');
    expect(textOf(pro1)).toContain('Pad Work is part of Pro.');
    const owner = draw('en', '/games/pad-work/', { plan: 'pro', settings: { freeDay: day } }).html;
    expect(owner).toContain('data-form="setup"');
    const ownerFree = draw('en', '/games/squat-flap/', { plan: 'pro', settings: { freeDay: day } }).html;
    expect(ownerFree).toContain('data-form="setup"');
  });

  it('has a breadcrumb in the structured data and an image for link previews', () => {
    const { r } = draw('en', '/games/squat-flap/');
    expect(JSON.stringify(r.jsonLd)).toContain('BreadcrumbList');
    expect(r.image).toBe('/assets/tiles/squat-flap.webp');
    expect(r.imageSize, 'the game tile is 800 by 600').toEqual({ width: 800, height: 600 });
  });

  it('shows the brand card, with its size, when the home page, a body region, the plans or the Pro page is shared, in both languages', () => {
    for (const lang of LANGS) {
      const p = lang === 'en' ? '' : `/${lang}`;
      for (const url of [`${p}/`, `${p}/workouts/legs/`, `${p}/workouts/seated/`, `${p}/plans/`, `${p}/pro/`]) {
        const { r } = draw(lang, url);
        expect(r.image, url).toBe(BRAND_CARD.path);
        expect(r.imageSize, url).toEqual({ width: BRAND_CARD.width, height: BRAND_CARD.height });
      }
    }
  });

  it('titles the home page with the search words: free fitness games (Turkish: ücretsiz spor oyunları), at most 60 characters', () => {
    expect(draw('en', '/').r.title).toBe('BodyArcade: free fitness games for your webcam or phone');
    expect(draw('tr', '/tr/').r.title).toBe('BodyArcade: kamera ile oynanan ücretsiz spor oyunları');
    for (const lang of LANGS) expect(draw(lang, lang === 'en' ? '/' : '/tr/').r.title.length).toBeLessThanOrEqual(60);
  });

  it('answers 404 for a game that does not exist and for a region without games', () => {
    expect(draw('en', '/games/nothing/').r.status).toBe(404);
    expect(draw('en', '/workouts/seated/', { games: games.filter((g) => !g.seated) }).r.status).toBe(404);
    expect(draw('en', '/workouts/kneecaps/').r.status).toBe(404);
  });

  it('escapes a hostile title', () => {
    const evil: ShellGame = { ...(games[0] as ShellGame), title: '<img src=x onerror=alert(1)>' };
    const { html } = draw('en', '/games/squat-flap/', { games: [evil, ...games.slice(1)] });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('meta descriptions', () => {
  it('end on a whole sentence when they can', () => {
    const s = snippet('One short sentence. Another sentence that is a little longer than the first. And a third sentence that goes past the limit of the description by quite a bit more than it should.', 100);
    expect(s).toBe('One short sentence. Another sentence that is a little longer than the first.');
  });
  it('cut at a word with a full stop when one sentence is too long', () => {
    const s = snippet(`${'word '.repeat(50)}`, 60);
    expect(s.length).toBeLessThanOrEqual(60);
    expect(s.endsWith('.')).toBe(true);
  });
});

describe('page state', () => {
  const route = (id: RouteId): boolean => ['home', 'region', 'game'].includes(id);

  it('indexes only the pages made for search: home, region and game', () => {
    for (const url of ['/', '/workouts/legs/', '/games/squat-flap/']) expect(draw('en', url).r.noindex, url).toBe(false);
    for (const url of ['/settings/', '/pro/', '/results/', '/play/squat-flap/', '/welcome/']) expect(draw('en', url).r.noindex, url).toBe(true);
    expect(route('home')).toBe(true);
  });

  it('shows the friends page only when the social flag is on', () => {
    expect(draw('en', '/friends/').r.status).toBe(404);
    const on = draw('en', '/friends/', { flags: { social: true } });
    expect(on.r.status).toBe(200);
    expect(textOf(on.html)).toContain('Loading your friends');
  });

  it('shows two players in the grid only where the device allows it', () => {
    expect(draw('en', '/').html).not.toContain('aria-label="2 players"');
    expect(draw('en', '/', { caps: bigScreen }).html).toContain('aria-label="2 players"');
  });
});

describe('results', () => {
  const sample: RoundResult = {
    gameId: 'squat-flap', setup: defaultSetup(makeContext({ lang: 'en', games, url: '/' }), games[0] as ShellGame), score: 42, seconds: 95,
    reps: 31, quality: 0.82, calories: null, personalBest: true, reasons: [{ text: 'Hips 4 cm above the line', count: 3 }], replay: { reason: 'Hips 4 cm above the line' },
  };

  it('asks to pick a game when there is no round', () => {
    expect(textOf(draw('en', '/results/').html)).toContain('There is no round to show.');
  });

  it('shows the score, the best badge, the clock, the share of clean moves and the reasons', () => {
    const t = textOf(draw('en', '/results/', {}, { ...EMPTY_STATE, result: sample }).html);
    expect(t).toContain('42');
    expect(t).toContain('New personal best');
    expect(t).toContain('1:35');
    expect(t).toContain('82%');
    expect(t).toContain('Hips 4 cm above the line');
    expect(t).toContain('Add your weight in Settings to see calories.');
  });

  it('shows calories only as an estimate, with the note', () => {
    const t = textOf(draw('en', '/results/', {}, { ...EMPTY_STATE, result: { ...sample, calories: 12.4 } }).html);
    expect(t).toContain('About 12 kcal');
    expect(t).toContain('An estimate from your weight');
  });

  it('says a round with the keyboard or touch is practice, and shows no calories and no progress for it', () => {
    const practice: RoundResult = { ...sample, practice: true, calories: null, personalBest: false, progress: { activeDay: true, weekGoalReached: false, weekDays: 1, weekStreak: 0, challengeDone: false, challengeBonus: false, achievements: [] } };
    for (const lang of ['en', 'tr'] as const) {
      const page = draw(lang, lang === 'en' ? '/results/' : '/tr/results/', {}, { ...EMPTY_STATE, result: practice }).html;
      expect(page, lang).toContain('data-practice');
      expect(textOf(page), lang).toContain(lang === 'en' ? 'it is practice' : 'yani antrenman');
      expect(page, lang).not.toContain('k-kcal');
      expect(page, lang).not.toContain('data-progress');
      expect(page, lang).not.toContain('data-first-saved');
    }
    // the same round with the camera has no such note
    expect(draw('en', '/results/', {}, { ...EMPTY_STATE, result: sample }).html).not.toContain('data-practice');
  });

  it('offers the clip of the round: a video, a way to share it and to save it, what it is made of, and nothing without one', () => {
    const clip = { url: 'blob:https://example.test/abc', name: 'bodyarcade-squat-flap-42.mp4', mime: 'video/mp4', seconds: 8.4 };
    for (const lang of ['en', 'tr'] as const) {
      const page = draw(lang, lang === 'en' ? '/results/' : '/tr/results/', {}, { ...EMPTY_STATE, result: { ...sample, clip } }).html;
      expect(page, lang).toContain('data-clip');
      expect(page, lang).toMatch(/<video[^>]*src="blob:https:\/\/example.test\/abc"[^>]*controls/);
      expect(page, lang).toContain('data-action="clip-share"');
      expect(page, lang).toContain('download="bodyarcade-squat-flap-42.mp4"');
      expect(textOf(page), lang).toContain(lang === 'en' ? 'without your camera picture' : 'kamera görüntün olmadan');
      expect(textOf(page), lang).not.toMatch(/undefined|\[object|results\.clip/);
    }
    expect(draw('en', '/results/', {}, { ...EMPTY_STATE, result: sample }).html).not.toContain('data-clip');
  });

  it('has the slot of the one second replay only when the round gave one: the picture, the reason in words, the button, the track and the length', () => {
    const withReplay: RoundResult = { ...sample, replay: { reason: 'Hips not low enough', ms: 933 } };
    for (const lang of ['en', 'tr'] as const) {
      const page = draw(lang, lang === 'en' ? '/results/' : '/tr/results/', {}, { ...EMPTY_STATE, result: withReplay }).html;
      expect(page, lang).toContain('data-replay');
      expect(page, lang).toMatch(/<div class="view" data-replay role="img" aria-label="[^"]*Hips not low enough[^"]*">/);
      expect(page, lang).toContain('<p class="k-replay-reason" data-replay-reason>Hips not low enough</p>');
      expect(page, lang).toContain('data-action="replay"');
      expect(page, lang).toContain('data-replay-track');
      expect(textOf(page), lang).toContain(lang === 'en' ? 'One second replay' : 'Bir saniyelik tekrar');
      expect(textOf(page), lang).toContain(lang === 'en' ? '0.9 s' : '0,9 sn');
      expect(textOf(page), lang).toContain(lang === 'en' ? 'never the video' : 'görüntü asla saklanmaz');
    }
    // no replay, no slot (a round with the keyboard, a round without a miss with a reason)
    const without = draw('en', '/results/', {}, { ...EMPTY_STATE, result: { ...sample, replay: null } }).html;
    expect(without).not.toContain('data-replay');
    expect(without).not.toContain('One second replay');
    expect(draw('en', '/results/', {}, { ...EMPTY_STATE, result: { ...sample, replay: undefined } }).html).not.toContain('data-replay');
  });

  it('names the winner of a two player round and shows both scores', () => {
    const duo: RoundResult = { ...sample, setup: { ...sample.setup, players: 2 }, players: [{ slot: 1, score: 10 }, { slot: 2, score: 14 }] };
    const t = textOf(draw('en', '/results/', {}, { ...EMPTY_STATE, result: duo }).html);
    expect(t).toContain('Player 2 wins');
    const tie = textOf(draw('en', '/results/', {}, { ...EMPTY_STATE, result: { ...duo, players: [{ slot: 1, score: 7 }, { slot: 2, score: 7 }] } }).html);
    expect(tie).toContain('Draw');
  });
});

describe('playing without the camera', () => {
  const phone: UiCapabilities = { device: 'phone', platform: 'web', deviceClass: 'phone', landscape: false, touch: true, camera: true, secure: true, tv: false, keyboard: false, local2: false, local2Reason: 'phone' };
  const squat = games.find((x) => x.id === 'squat-flap') as ShellGame;
  const mirror = games.find((x) => x.template === 'target') as ShellGame;
  const ctxOf = (caps: UiCapabilities, extra: Partial<ContextInit> = {}): ReturnType<typeof makeContext> => makeContext({ lang: 'en', games, url: '/', caps, ...extra });

  it('a phone is offered swipes and taps for a game that has them: the controls are on the game page, with what such a round is', () => {
    const { html } = draw('en', '/games/squat-flap/', { caps: phone });
    expect(html).toContain('value="keyboard"');
    expect(html).not.toContain('<input type="hidden" name="input" value="camera">');
    expect(textOf(html)).toContain('Keyboard or touch');
    expect(textOf(html)).toContain('Those rounds are practice');
    expect(html).toMatch(/name="input" value="camera"[^>]*checked/);
  });

  it('a mirror game on a phone has no way around the camera, and the page says so', () => {
    const { html } = draw('en', `/games/${mirror.seo.slug}/`, { caps: phone });
    expect(html).not.toContain('value="keyboard"');
    expect(html).toContain('<input type="hidden" name="input" value="camera">');
    expect(textOf(html)).toContain('plays with the camera');
    // on a laptop the keys move the cursor over the picture
    expect(draw('en', `/games/${mirror.seo.slug}/`, { caps: bigScreen }).html).toContain('value="keyboard"');
  });

  it('what a round starts with: the camera, unless there is none to use or the setting says otherwise, and only where there is a way', () => {
    expect(defaultSetup(ctxOf(phone), squat).input).toBe('camera');
    expect(defaultSetup(ctxOf(phone, { settings: { controls: 'keyboard' } }), squat).input).toBe('keyboard');
    expect(defaultSetup(ctxOf({ ...phone, camera: false }), squat).input).toBe('keyboard');
    expect(defaultSetup(ctxOf(bigScreen, { settings: { controls: 'keyboard' } }), squat).input).toBe('keyboard');
    // a mirror game on a phone has none: the setting and a missing camera change nothing
    expect(defaultSetup(ctxOf(phone, { settings: { controls: 'keyboard' } }), mirror).input).toBe('camera');
    expect(defaultSetup(ctxOf({ ...phone, camera: false }), mirror).input).toBe('camera');
    // two players need the camera
    expect(sanitizeSetup(ctxOf(bigScreen), squat, { ...defaultSetup(ctxOf(bigScreen), squat), players: 2, input: 'keyboard' }).input).toBe('camera');
  });

  it('an address that asks for swipes and taps gets them on a phone for a game that has them, and the camera for one that has not', () => {
    expect(setupFromQuery(ctxOf(phone), squat, new URLSearchParams('input=keyboard')).input).toBe('keyboard');
    expect(setupFromQuery(ctxOf(phone), mirror, new URLSearchParams('input=keyboard')).input).toBe('camera');
    expect(setupFromQuery(ctxOf(bigScreen), squat, new URLSearchParams('input=keyboard')).input).toBe('keyboard');
  });

  it('the camera explainer offers the way around it, on a phone too, and never to two players or for a game with no way', () => {
    const explainer = (c: ReturnType<typeof makeContext>, g: ShellGame, two = false): string => overlayHtml(c, g, { kind: 'camera-explainer', two }).value;
    const onPhone = explainer(ctxOf(phone), squat);
    expect(onPhone).toContain('data-action="use-keyboard"');
    expect(textOf(onPhone)).toContain('Play without the camera');
    expect(textOf(onPhone)).toContain('is practice');
    expect(onPhone).toContain('data-action="camera-continue"');
    expect(explainer(ctxOf(bigScreen), squat)).toContain('data-action="use-keyboard"');
    expect(explainer(ctxOf(phone), mirror)).not.toContain('data-action="use-keyboard"');
    expect(explainer(ctxOf(bigScreen), squat, true)).not.toContain('data-action="use-keyboard"');
    expect(textOf(overlayHtml(ctxOf(phone, { lang: 'tr' }), squat, { kind: 'camera-explainer' }).value)).toContain('Kamerasız oyna');
  });

  it('a camera that did not start: steps to allow it on a phone, and the way around it wherever there is one', () => {
    const panel = (c: ReturnType<typeof makeContext>, g: ShellGame, two = false): string => overlayHtml(c, g, { kind: 'camera-error', code: 'denied', two }).value;
    const onPhone = panel(ctxOf(phone), squat);
    expect(textOf(onPhone)).toContain('To allow the camera');
    expect(textOf(onPhone)).not.toContain('This game needs the camera');
    expect(onPhone).toContain('data-action="camera-retry"');
    expect(onPhone).toContain('data-action="use-keyboard"');
    // a mirror game on a phone says it needs the camera and offers no other way
    const needs = panel(ctxOf(phone), mirror);
    expect(textOf(needs)).toContain('This game needs the camera');
    expect(textOf(needs)).toContain('To allow the camera');
    expect(needs).toContain('data-action="camera-retry"');
    expect(needs).not.toContain('data-action="use-keyboard"');
    // a laptop has no steps (it is a matter of the address bar) and has the way around
    const onLaptop = panel(ctxOf(bigScreen), squat);
    expect(onLaptop).toContain('data-action="use-keyboard"');
    expect(textOf(onLaptop)).not.toContain('To allow the camera');
    // two players are not offered it
    expect(panel(ctxOf(bigScreen), squat, true)).not.toContain('data-action="use-keyboard"');
    expect(textOf(overlayHtml(ctxOf(phone, { lang: 'tr' }), mirror, { kind: 'camera-error', code: 'denied' }).value)).toContain('Bu oyun için kamera gerekli');
  });

  it('the clips of the settings are one switch: on to begin with, and the page says never the camera picture', () => {
    const page = (settings: Partial<ContextInit['settings'] & object>): string => draw('en', '/settings/', { settings }).html;
    expect(page({})).toMatch(/id="set-clips"[^>]*checked/);
    expect(page({ clips: false })).not.toMatch(/id="set-clips"[^>]*checked/);
    expect(page({})).not.toContain('set-clipcamera');
    expect(textOf(page({}))).toContain('Highlight clips');
    expect(textOf(page({}))).toContain('Never your camera picture');
    expect(textOf(draw('tr', '/tr/settings/').html)).toContain('Öne çıkan an klipleri');
  });

  it('the controls of the settings are the camera and the keyboard or touch, the one chosen marked', () => {
    const page = (controls: 'camera' | 'keyboard'): string => draw('en', '/settings/', { settings: { controls } }).html;
    expect(page('camera')).toMatch(/name="controls" value="camera"[^>]*checked/);
    expect(page('keyboard')).toMatch(/name="controls" value="keyboard"[^>]*checked/);
    expect(textOf(page('camera'))).toContain('What a round starts with');
    expect(textOf(draw('tr', '/tr/settings/').html)).toContain('Bir turun neyle başlayacağı');
  });
});

describe('the calibration screen', () => {
  const phone: UiCapabilities = { device: 'phone', platform: 'web', deviceClass: 'phone', landscape: false, touch: true, camera: true, secure: true, tv: false, keyboard: false, local2: false, local2Reason: 'phone' };
  const squat = games.find((x) => x.id === 'squat-flap') as ShellGame;
  const standing: ShellGame = { ...squat, seated: false };
  const base = { kind: 'calibrating', framing: 'full', two: false, message: 'Msg', checks: [{ part: 'head', ok: true }, { part: 'hips', ok: false }], progress: 0, slow: false, gauge: 'close', desk: 'none', stuck: false, headroom: false } as const;
  const draw2 = (lang: Lang, g: ShellGame, o: Partial<Extract<Parameters<typeof overlayHtml>[2], { kind: 'calibrating' }>>, caps = bigScreen): string =>
    overlayHtml(makeContext({ lang, games, url: lang === 'en' ? '/' : `/${lang}/`, caps }), g, { ...base, ...o } as Parameters<typeof overlayHtml>[2]).value;

  it('the title says what to show: the whole body, head and hips, head and shoulders at the desk, sideways, both of you', () => {
    expect(textOf(draw2('en', squat, { framing: 'full' }))).toContain('Get your whole body in view');
    expect(textOf(draw2('en', squat, { framing: 'upper' }))).toContain('head and hips');
    expect(textOf(draw2('en', squat, { framing: 'desk' }))).toContain('head and shoulders');
    expect(textOf(draw2('en', squat, { framing: 'side' }))).toContain('sideways');
    expect(textOf(draw2('en', squat, { two: true }))).toContain('Both of you');
    expect(textOf(draw2('tr', squat, { framing: 'desk' }))).toContain('Başın ve omuzların görünsün');
  });

  it('"Skip, play seated" is always on screen for a game that can be played seated, and the keyboard way when the player is stuck', () => {
    const html = draw2('en', squat, {});
    expect(html).toContain('data-calib-skip');
    expect(textOf(html)).toContain('Skip, play seated');
    expect(draw2('tr', squat, {})).toContain('Atla, oturarak oyna');
    // every state keeps the button, with or without the desk card
    for (const desk of ['none', 'offer', 'standing-only'] as const) expect(draw2('en', squat, { desk })).toContain('data-calib-skip');
    // on a laptop the keyboard is there but waits until the player has been at it a while
    expect(draw2('en', squat, { stuck: false })).toMatch(/data-calib-keyboard hidden/);
    expect(draw2('en', squat, { stuck: true })).not.toMatch(/data-calib-keyboard hidden/);
    expect(textOf(draw2('tr', squat, { stuck: true }))).toContain('Atla, klavyeyle oyna');
    // a phone has swipes for this game, so the way around the camera is there (waiting for the same moment); a mirror game has none on a phone
    expect(draw2('en', squat, { stuck: false }, phone)).toMatch(/data-calib-keyboard hidden/);
    expect(draw2('en', squat, { stuck: true }, phone)).not.toMatch(/data-calib-keyboard hidden/);
    expect(draw2('en', squat, { stuck: true }, phone)).toContain('data-calib-keyboard');
    const target = games.find((x) => x.template === 'target') as ShellGame;
    expect(draw2('en', target, { stuck: true }, phone)).not.toContain('data-calib-keyboard');
    expect(draw2('en', target, { stuck: true }, phone)).not.toContain('data-action="use-keyboard"');
    // two players on one camera cannot use it
    expect(draw2('en', squat, { stuck: true, two: true })).not.toContain('data-calib-keyboard');
  });

  it('a game that is played standing offers a way to another game instead of seated play', () => {
    const html = draw2('en', standing, {});
    expect(html).not.toContain('data-calib-skip');
    expect(textOf(html)).toContain('Pick another game');
    expect(html).toContain('href="/"');
    expect(textOf(draw2('tr', standing, {}))).toContain('Başka oyun seç');
    // at the desk, too, the way out is one press away
    expect(textOf(draw2('en', squat, { framing: 'desk' }))).toContain('Pick another game');
    expect(draw2('en', squat, { framing: 'desk' })).not.toContain('data-calib-skip');
  });

  it('the desk card is in the page but shown only when it is offered, and says what to do', () => {
    const none = draw2('en', squat, { desk: 'none' });
    expect(none).toMatch(/data-calib-desk="offer" hidden/);
    expect(none).toMatch(/data-calib-desk="standing-only" hidden/);
    const offer = draw2('en', squat, { desk: 'offer' });
    expect(offer).not.toMatch(/data-calib-desk="offer" hidden/);
    expect(textOf(offer)).toContain('Are you at a desk?');
    expect(textOf(offer)).toContain('Play at the desk');
    expect(offer).toContain('data-action="desk-play"');
    const tr = draw2('tr', squat, { desk: 'offer' });
    expect(textOf(tr)).toContain('Masada mısın?');
    expect(textOf(tr)).toContain('Masada oyna');
    const only = draw2('en', standing, { desk: 'standing-only' });
    expect(only).not.toMatch(/data-calib-desk="standing-only" hidden/);
    expect(textOf(only)).toContain('This game is played standing');
    expect(only).toContain('data-action="desk-games"');
  });

  it('a game that lifts the hands above the head says the hands must stay in view, and the others stay quiet', () => {
    const summit = games.find((x) => x.id === 'summit-climb') as ShellGame;
    expect(textOf(draw2('en', summit, { headroom: true }))).toContain('When you raise your arms, your hands should stay in view.');
    expect(textOf(draw2('tr', summit, { headroom: true }))).toContain('Kollarını kaldırınca ellerin görünsün.');
    expect(draw2('en', summit, { headroom: true })).toContain('data-calib-headroom');
    expect(draw2('en', squat, {})).not.toContain('data-calib-headroom');
  });

  it('shows no raw code or key in any state, in English or Turkish', () => {
    for (const lang of LANGS) {
      for (const framing of ['full', 'upper', 'side', 'desk'] as const) {
        const text = textOf(draw2(lang, squat, { framing, desk: 'offer', stuck: true }));
        expect(text, `${lang} ${framing}`).not.toMatch(/calib\.|_out\b|undefined|\[object/);
      }
    }
  });
});

describe('the language picker of the settings', () => {
  const options = (html: string): string[] => [...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1] as string);
  const select = (html: string): string => html.slice(html.indexOf('id="set-lang"'), html.indexOf('</select>', html.indexOf('id="set-lang"')));

  it('offers the languages that are finished (English, Turkish) and the one that follows the browser, never a draft', () => {
    for (const lang of LANGS) {
      const page = select(draw(lang, lang === 'en' ? '/settings/' : `/${lang}/settings/`).html);
      expect(options(page), lang).toEqual(['auto', 'en', 'tr']);
      expect(page, lang).not.toMatch(/Deutsch|Español|Français|draft|taslak/i);
    }
  });

  it('keeps showing a draft that is already the setting (a development build), marked as a draft, so the select never holds a value it has no option for', () => {
    const page = select(draw('en', '/settings/', { settings: { lang: 'de' } }).html);
    expect(options(page)).toEqual(['auto', 'en', 'tr', 'de']);
    expect(page).toMatch(/<option value="de"[^>]*selected[^>]*>Deutsch \(/);
  });
});
