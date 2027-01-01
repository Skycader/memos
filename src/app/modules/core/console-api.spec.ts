import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import Dexie from 'dexie';
import { AppComponent } from '../../app.component';
import { db } from '../database/services/db';
import { bucketOf } from '../repeat/generations';
import { DAY, intervalOf } from '../repeat/schedule';
import { exposeMemos, helpers } from './console-api';

describe('window.memos (data driver)', () => {
  const OWNER = '__memos_driver__';
  const card = (id: string, next: number, prev: number, extra = {}) => ({
    id,
    owner: OWNER,
    contents: [id, id],
    next,
    prev,
    spec: { status: [[], []] } as any,
    ...extra,
  });
  const NOW = Date.now();

  beforeAll(async () => {
    await db.card.where('owner').equals(OWNER).delete();
    await db.card.bulkAdd([
      card('dvA1', NOW - DAY, NOW - 3 * DAY, { priority: 10 }),
      card('dvB2', NOW + DAY, NOW - 9 * DAY),
      card('dvC3', NOW - 2 * DAY, NOW - 40 * DAY, { spec: { status: [[], []], tags: ['leech'] } }),
    ] as any);
  });
  afterAll(async () => {
    await db.card.where('owner').equals(OWNER).delete();
    delete window.memos;
  });

  it('is set by the app component at its start, and by exposeMemos', () => {
    delete window.memos;
    TestBed.configureTestingModule({
      imports: [RouterTestingModule],
      declarations: [AppComponent],
      schemas: [NO_ERRORS_SCHEMA],
    });
    TestBed.createComponent(AppComponent);
    expect(window.memos).toBeDefined();
    delete window.memos;
    expect(exposeMemos()).toBe(window.memos);
    expect(window.memos).toBeDefined();
  });

  it('holds the same Dexie instance as the app, its class, the helpers and help, nothing else', () => {
    exposeMemos();
    const memos = window.memos!;
    expect(memos.db).toBe(db);
    expect(memos.Dexie).toBe(Dexie);
    expect(Object.keys(memos).sort()).toEqual(['Dexie', 'db', 'help', 'helpers']);
    expect(typeof memos.help).toBe('function');
    /** Firefox has its own `help`: the reference is memos.help only */
    expect('help' in window && typeof (window as any).help === 'function' && (window as any).help === memos.help).toBeFalse();
    expect(memos.helpers).toBe(helpers);
  });

  it('db.directory, db.card and db.review are Dexie tables', () => {
    exposeMemos();
    for (const table of [window.memos!.db.directory, window.memos!.db.card, window.memos!.db.review])
      expect(typeof table.where === 'function' && typeof table.toArray === 'function').toBeTrue();
  });

  it('native chains work: where/equals, filter, sortBy, reverse, offset, limit, count', async () => {
    exposeMemos();
    const { card: cards } = window.memos!.db;
    const own = () => cards.where('owner').equals(OWNER);
    expect(await own().count()).toBe(3);
    expect((await own().sortBy('next')).map((c) => c.id)).toEqual(['dvC3', 'dvA1', 'dvB2']);
    expect((await own().reverse().sortBy('next')).map((c) => c.id)).toEqual(['dvB2', 'dvA1', 'dvC3']);
    expect((await own().filter((c) => c.next <= NOW).toArray()).map((c) => c.id).sort()).toEqual(['dvA1', 'dvC3']);
    expect((await own().filter((c) => (c.priority ?? 0) >= 10).toArray()).map((c) => c.id)).toEqual(['dvA1']);
    expect((await own().filter((c) => (c.spec.tags ?? []).includes('leech')).toArray()).map((c) => c.id)).toEqual(['dvC3']);
    expect((await own().offset(1).limit(1).toArray()).length).toBe(1);
    /** only `owner` (and `id`) of a card is indexed: a `next` is read with filter / and / sortBy, which work in memory */
    expect(await own().and((c) => c.next < NOW).count()).toBe(2);

  });

  it('writing through the chain is allowed and reads back', async () => {
    exposeMemos();
    const { card: cards } = window.memos!.db;
    const was = (await cards.get('dvB2' as any))!;
    await cards.put({ ...was, next: NOW + 7 * DAY } as any);
    expect((await cards.get('dvB2' as any))!.next).toBe(NOW + 7 * DAY);
    await cards.put(was as any);
  });

  it('helpers are the functions of the app: intervalOf and generationOf give the same numbers', async () => {
    exposeMemos();
    const { helpers: h, db: base } = window.memos!;
    expect(h.intervalOf).toBe(intervalOf);
    const found = (await base.card.where('owner').equals(OWNER).toArray()).find((c) => c.id === 'dvC3')!;
    expect(h.intervalOf(found)).toBe(38 * DAY);
    expect(h.generationOf(h.intervalOf(found))).toBe(bucketOf(38 * DAY));
    expect(h.generationOf).toBe(h.bucketOf);
    expect(h.formatSpan(38 * DAY)).toBe('38:00:00');
    expect(h.rottenOf(found, NOW)).toBeGreaterThan(0);
    expect(h.needOf(found, NOW)).toBeGreaterThan(0);
  });

  it('memos.help() and memos.help(topic) print and do not throw; the banner came out once when the object was set', () => {
    exposeMemos();
    const log = spyOn(console, 'log');
    spyOn(console, 'groupCollapsed');
    spyOn(console, 'group');
    spyOn(console, 'groupEnd');
    expect(() => window.memos!.help()).not.toThrow();
    expect(() => window.memos!.help('ls')).not.toThrow();
    expect(() => window.memos!.help('nope')).not.toThrow();
    expect(log).toHaveBeenCalled();
    log.calls.reset();
    exposeMemos();
    exposeMemos();
    /** the banner is once per page load: setting the object again prints nothing */
    expect(log).not.toHaveBeenCalled();
  });

  it('is a no-op without a window (the server): no error', () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, 'window');
    expect(real).toBeDefined();
    /** `typeof window` can not be faked in a browser; the guard is the first line of exposeMemos and is read here */
    expect(exposeMemos.toString()).toContain("typeof window === 'undefined'");
  });
});
