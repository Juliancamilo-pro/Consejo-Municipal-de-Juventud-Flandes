import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarIcsContent,
  formatOfflineCacheAge,
  getLiteModePreference,
  loadChatRoomMessagesCache,
  loadChatRoomsCache,
  loadPublicStateSnapshot,
  saveChatRoomMessagesCache,
  saveChatRoomsCache,
  savePublicStateSnapshot,
  setLiteModePreference,
} from '../src/lib/offlineLiteStore.ts';
import { APP_VERSION, getLatestChangelog } from '../src/lib/changelog.ts';
import type { ChatMessage, ChatRoom } from '../src/types/cmj.ts';

function createMemoryWindow() {
  const store = new Map<string, string>();
  const localStorage = {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
    removeItem(k: string) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };
  const listeners = new Map<string, Array<(e: unknown) => void>>();
  const win = {
    localStorage,
    addEventListener(name: string, fn: (e: unknown) => void) {
      const list = listeners.get(name) || [];
      list.push(fn);
      listeners.set(name, list);
    },
    removeEventListener(name: string, fn: (e: unknown) => void) {
      const list = listeners.get(name) || [];
      listeners.set(
        name,
        list.filter((f) => f !== fn)
      );
    },
    dispatchEvent(ev: { type?: string }) {
      const name = ev?.type || 'cmj-lite-mode-change';
      for (const fn of listeners.get(name) || []) fn(ev);
      return true;
    },
  };
  return { win, store };
}

test('v1.8.0: changelog registra versión actual 3.0.0 como release más reciente', () => {
  assert.equal(APP_VERSION, '3.0.0');
  const latest = getLatestChangelog();
  assert.equal(latest.version, '3.0.0');
  assert.ok(latest.highlights.length >= 4);
});

test('v1.8.0: buildCalendarIcsContent genera VCALENDAR válido en zona America/Bogota con texto escapado', () => {
  const ics = buildCalendarIcsContent({
    id: 'evt-plenary-1',
    title: 'Sesión Ordinaria, Mesa Directiva; CMJ',
    dateIso: '2026-12-15',
    startTime: '15:30',
    location: 'Casa de la Juventud, Flandes',
    description: 'Punto 1: Quórum\nPunto 2: Agenda juvenil',
  });

  assert.match(ics, /^BEGIN:VCALENDAR/m);
  assert.match(ics, /^BEGIN:VEVENT/m);
  assert.match(ics, /DTSTART;TZID=America\/Bogota:20261215T153000/);
  assert.match(ics, /DTEND;TZID=America\/Bogota:20261215T173000/);
  assert.match(ics, /SUMMARY:Sesión Ordinaria\\, Mesa Directiva\\; CMJ/);
  assert.match(ics, /LOCATION:Casa de la Juventud\\, Flandes/);
  assert.match(ics, /DESCRIPTION:Punto 1: Quórum\\nPunto 2: Agenda juvenil/);
  assert.match(ics, /END:VCALENDAR$/m);
});

test('v1.8.0: buildCalendarIcsContent respeta hora de cierre explícita cuando se provee', () => {
  const ics = buildCalendarIcsContent({
    id: 'evt-explicit-end',
    title: 'Reunión Comisión Salud',
    dateIso: '2026-12-20',
    startTime: '09:00',
    endTime: '10:45',
  });
  assert.match(ics, /DTSTART;TZID=America\/Bogota:20261220T090000/);
  assert.match(ics, /DTEND;TZID=America\/Bogota:20261220T104500/);
});

test('v1.8.0: caché offline de portal y modo Lite persisten y omiten mensajes temporales de cola', () => {
  const prevWindow = (globalThis as unknown as { window?: unknown }).window;
  const { win } = createMemoryWindow();
  (globalThis as unknown as { window: unknown }).window = win;

  try {
    setLiteModePreference(true);
    assert.equal(getLiteModePreference(), true);
    setLiteModePreference(false);
    assert.equal(getLiteModePreference(), false);

    savePublicStateSnapshot({ sessionsCount: 4, municipality: 'Flandes' });
    const pubSnap = loadPublicStateSnapshot<{ sessionsCount: number; municipality: string }>();
    assert.equal(pubSnap?.data.municipality, 'Flandes');
    assert.equal(pubSnap?.data.sessionsCount, 4);

    const sampleRoom: ChatRoom = {
      id: 'room-general',
      type: 'general',
      name: 'Plenaria CMJ',
      commissionId: '',
      myRole: 'member',
      muted: false,
      lastReadAt: '',
      otherLastReadAt: '',
      unreadCount: 0,
      pinnedCount: 0,
      memberCount: 12,
      lastMessageAt: '2026-12-08T10:00:00.000Z',
      lastMessagePreview: 'Convocatoria de mañana',
      createdAt: '2026-12-01T10:00:00.000Z',
    };
    saveChatRoomsCache('u-1', [sampleRoom]);
    const roomsCache = loadChatRoomsCache('u-1');
    assert.equal(roomsCache?.data.length, 1);
    assert.equal(roomsCache?.data[0].id, 'room-general');

    const msgs: ChatMessage[] = [
      {
        id: 'm-ok',
        roomId: 'room-general',
        senderUid: 'u-1',
        senderName: 'Laura Gómez',
        senderRoleLabel: 'Presidente',
        kind: 'meeting',
        body: 'Sesión plenaria diciembre',
        attachments: [],
        mentions: [],
        reactions: [],
        meetingData: {
          title: 'Sesión plenaria diciembre',
          dateIso: '2026-12-12',
          startTime: '16:00',
          location: 'Casa de la Juventud',
          rsvps: {},
        },
        createdAt: '2026-12-08T09:00:00.000Z',
      },
      {
        id: 'loc-queued',
        roomId: 'room-general',
        senderUid: 'u-1',
        senderName: 'Laura Gómez',
        senderRoleLabel: 'Presidente',
        kind: 'text',
        body: 'Mensaje aún en cola',
        attachments: [],
        mentions: [],
        reactions: [],
        clientStatus: 'queued',
        createdAt: '2026-12-08T09:05:00.000Z',
      },
    ];

    saveChatRoomMessagesCache('u-1', 'room-general', {
      messages: msgs,
      members: [],
      pins: [],
    });

    const cachedRoom = loadChatRoomMessagesCache('u-1', 'room-general');
    assert.equal(cachedRoom?.data.messages.length, 1);
    assert.equal(cachedRoom?.data.messages[0].id, 'm-ok');
    assert.equal(formatOfflineCacheAge(new Date().toISOString()), 'hace un momento');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as unknown as { window?: unknown }).window;
    } else {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
    }
  }
});
