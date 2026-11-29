import { readable, type Readable } from 'svelte/store';
import type { Seat } from '@wwd/engine';
import { isRulesSection, rulesHref, type RulesSection } from './rules/sections.js';

export type Route =
  | { name: 'home' }
  | { name: 'local-host' }
  /** `code` is as written in the address, not yet checked. */
  | { name: 'local-join'; code?: string }
  | { name: 'online-new' }
  | { name: 'settings' }
  | { name: 'about' }
  | { name: 'how-to-play' }
  | { name: 'rules'; section: RulesSection }
  | { name: 'tutorial' }
  | { name: 'history' }
  | { name: 'stats' }
  /** `id` is a history record's id, decoded. */
  | { name: 'replay'; id: string }
  /** `code` and `server` are as written in the address, not yet checked. */
  | { name: 'join'; code?: string; server?: string; seat?: Seat }
  | { name: 'rejoin'; code?: string; seat?: Seat; server?: string }
  /** Development builds only: a gallery entry by its id, or the list of entries when null. */
  | { name: 'gallery'; id: string | null };

export type RouteName = Route['name'];

/** The routes the app links to; the gallery has no address in production builds. */
export type PageName = Exclude<RouteName, 'gallery'>;

const STATIC: Readonly<Record<string, Exclude<PageName, 'replay' | 'rules'>>> = {
  '#/local/host': 'local-host',
  '#/local/join': 'local-join',
  '#/online/new': 'online-new',
  '#/settings': 'settings',
  '#/about': 'about',
  '#/how-to-play': 'how-to-play',
  '#/tutorial': 'tutorial',
  '#/history': 'history',
  '#/stats': 'stats',
  '#/join': 'join',
  '#/rejoin': 'rejoin',
};

const PATHS: Readonly<Record<PageName, string>> = {
  home: '#/',
  'local-host': '#/local/host',
  'local-join': '#/local/join',
  'online-new': '#/online/new',
  settings: '#/settings',
  about: '#/about',
  'how-to-play': '#/how-to-play',
  rules: rulesHref('goal'),
  tutorial: '#/tutorial',
  history: '#/history',
  stats: '#/stats',
  replay: '#/history',
  join: '#/join',
  rejoin: '#/rejoin',
};

const JOIN_WITH_CODE = /^#\/join\/([^/]+)$/;
const REPLAY_WITH_ID = /^#\/history\/([^/]+)$/;
const RULES_SECTION = /^#\/rules(?:\/([^/]*))?$/;

/** Reads a route from `hash`, such as `#/join/K7Q2MX?server=…`; anything unknown is home. */
export function routeFor(hash: string): Route {
  const mark = hash.indexOf('?');
  const path = mark === -1 ? hash : hash.slice(0, mark);
  const params = new URLSearchParams(mark === -1 ? '' : hash.slice(mark + 1));
  const server = params.get('server') ?? undefined;
  const withServer = server === undefined ? {} : { server };
  const seat = params.get('seat');
  const withSeat: { seat?: Seat } = seat === 'p0' || seat === 'p1' ? { seat } : {};
  if (import.meta.env.DEV) {
    const gallery = /^#\/dev\/gallery(?:\/([^/]+))?$/.exec(path);
    if (gallery !== null) return { name: 'gallery', id: gallery[1] ?? null };
  }
  const joinCode = JOIN_WITH_CODE.exec(path)?.[1];
  if (joinCode !== undefined) return { name: 'join', code: joinCode, ...withServer, ...withSeat };
  const replayId = REPLAY_WITH_ID.exec(path)?.[1];
  if (replayId !== undefined) {
    try {
      return { name: 'replay', id: decodeURIComponent(replayId) };
    } catch {
      return { name: 'history' };
    }
  }
  const rules = RULES_SECTION.exec(path);
  if (rules !== null) {
    const section = rules[1] ?? '';
    return isRulesSection(section) ? { name: 'rules', section } : { name: 'how-to-play' };
  }
  const name = STATIC[path];
  if (name === 'join') return { name, ...withServer };
  const code = params.get('code') ?? undefined;
  const withCode = code === undefined ? {} : { code };
  if (name === 'local-join') return { name, ...withCode };
  if (name === 'rejoin') return { name, ...withCode, ...withSeat, ...withServer };
  return { name: name ?? 'home' };
}

// The tutorial always starts afresh from a link, so a page opened on it, as by a reload, opens How to play.
if (routeFor(location.hash).name === 'tutorial') {
  history.replaceState(history.state, '', PATHS['how-to-play']);
}

/** The current route, following `location.hash`. */
export const route: Readable<Route> = readable(routeFor(location.hash), (set) => {
  const update = (): void => set(routeFor(location.hash));
  // The address may have changed while nothing was following it.
  update();
  window.addEventListener('hashchange', update);
  return () => window.removeEventListener('hashchange', update);
});

/** The address of the replay of history record `id`. */
export const replayHref = (id: string): string => `#/history/${encodeURIComponent(id)}`;

/** The address that joins local room `code` in this browser. */
export const localJoinHash = (code: string): string =>
  `${PATHS['local-join']}?code=${encodeURIComponent(code)}`;

export const hrefFor = (name: PageName): string => PATHS[name];

export function navigate(name: PageName): void {
  location.hash = hrefFor(name);
}

/** The key under which each history entry records the address of the entry before it. */
const PREVIOUS = 'wwdPrevious';

interface Entry {
  [PREVIOUS]?: string | null;
}

const entryState = (): Entry | null =>
  typeof history.state === 'object' ? (history.state as Entry | null) : null;

/** The address of the entry before the current one in the history, or null when there is none. */
export function previousHash(): string | null {
  return entryState()?.[PREVIOUS] ?? null;
}

const markEntry = (previous: string | null): void => {
  history.replaceState({ ...entryState(), [PREVIOUS]: previous }, '');
};

/** Records `from` as the address before the current entry, unless the entry already has one. */
export function recordArrival(from: string): void {
  if (entryState()?.[PREVIOUS] === undefined) markEntry(from || hrefFor('home'));
}

window.addEventListener('hashchange', (event) => {
  // A change reported after the address has moved on describes an entry that is no longer current.
  if (new URL(event.newURL).hash !== location.hash) return;
  recordArrival(new URL(event.oldURL).hash);
});
if (entryState()?.[PREVIOUS] === undefined) markEntry(null);

/** Shows `hash` in place of the current entry in the history, keeping what came before it. */
export function replaceHash(hash: string): void {
  if (hash === location.hash) return;
  const previous = previousHash();
  location.replace(hash);
  markEntry(previous);
}

/** Shows page `name` in place of the current entry in the history. */
export const replaceWith = (name: PageName): void => replaceHash(hrefFor(name));

/**
 * Goes up to page `name`: back in the history when it is the entry before this one, so that entry
 * is not visited twice, and otherwise by showing it in place of this entry.
 */
export function goUpTo(name: PageName): void {
  if (previousHash() === hrefFor(name)) history.back();
  else replaceWith(name);
}

/** Returns to the previous screen in the app, or to home when no screen of the app came before. */
export function goBack(): void {
  if (previousHash() !== null) history.back();
  else navigate('home');
}
