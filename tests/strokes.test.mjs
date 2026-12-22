import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStrokeDurations,
  clientToStrokePoint,
  matchUserStroke,
  medianToSvgPath,
  polylineLength,
  resamplePolyline,
} from '../src/plugins/strokeMatcher.js';
import {
  StrokeOfflineError,
  createHanziStrokeProvider,
  isValidStrokePayload,
} from '../src/plugins/strokeProvider.js';

// Real stroke medians from hanzi-writer-data 女.json for deterministic tests.
const NV_MEDIANS = [
  [[442, 810], [475, 787], [498, 746], [453, 573], [373, 346], [365, 309], [498, 244], [675, 132], [740, 81], [787, 11]],
  [[628, 527], [652, 492], [651, 462], [587, 314], [549, 249], [520, 214], [452, 148], [384, 105], [321, 78], [238, 58]],
  [[70, 420], [138, 402], [383, 440], [857, 487], [913, 474], [950, 458]],
];

const SAMPLE_PAYLOAD = {
  strokes: ['M 0 0 L 1 1 Z', 'M 0 0 L 2 2 Z', 'M 0 0 L 3 3 Z'],
  medians: NV_MEDIANS,
};

function makeSharedMockIdb() {
  const map = new Map();
  const makeReq = (result) => {
    const req = { result, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  };
  return {
    map,
    openDatabase: async () => ({
      close() {},
      transaction() {
        return {
          objectStore() {
            return {
              get: (k) => makeReq(map.get(k)),
              put: (v) => {
                map.set(v.char, v);
                return makeReq(v.char);
              },
              clear: () => {
                map.clear();
                return makeReq(undefined);
              },
            };
          },
        };
      },
    }),
  };
}

test('coordinate conversion, path formatting, resampling, and durations', () => {
  const rect = { left: 100, top: 200, width: 300, height: 300 };
  assert.deepEqual(clientToStrokePoint(100, 200, rect), [0, 900]);
  assert.deepEqual(clientToStrokePoint(400, 500, rect), [1024, -124]);
  assert.equal(medianToSvgPath([[10, 20], [30, 40]]), 'M 10 20 L 30 40');
  assert.equal(polylineLength([[0, 0], [3, 4]]), 5);
  assert.equal(resamplePolyline([[0, 0], [100, 0]], 5).length, 5);

  const durations = buildStrokeDurations(NV_MEDIANS);
  assert.equal(durations.length, 3);
  assert.ok(durations.every((d) => d.durationMs >= 280 && d.durationMs <= 620));
});

test('matchUserStroke accepts jittered forward trace and rejects bad strokes', () => {
  const horizontal = NV_MEDIANS[2];
  const jittered = horizontal.map(([x, y], i) => [x + (i % 2 ? 12 : -10), y + 18]);
  assert.deepEqual(matchUserStroke(jittered, horizontal), { matched: true, reason: 'ok' });

  const reversed = [...horizontal].reverse();
  assert.deepEqual(matchUserStroke(reversed, horizontal), { matched: false, reason: 'wrong-direction' });

  const offPath = [[100, 820], [500, 820], [900, 820]];
  assert.deepEqual(matchUserStroke(offPath, horizontal), { matched: false, reason: 'off-path' });

  assert.deepEqual(matchUserStroke([[70, 420], [75, 421]], horizontal), { matched: false, reason: 'too-short' });

  const dotMedian = [[480, 740], [540, 690]];
  assert.deepEqual(matchUserStroke([[475, 745], [545, 685]], dotMedian), { matched: true, reason: 'ok' });
});

test('createHanziStrokeProvider caches in IndexedDB, handles 404, offline errors, and prefetch', async () => {
  assert.equal(isValidStrokePayload(SAMPLE_PAYLOAD), true);
  assert.equal(isValidStrokePayload({ strokes: ['a'], medians: [] }), false);

  const idb = makeSharedMockIdb();
  let fetchCount = 0;
  const fetchImpl = async (url) => {
    fetchCount += 1;
    if (url.includes(encodeURIComponent('冇'))) return { status: 404, ok: false };
    if (url.includes(encodeURIComponent('爆'))) throw new TypeError('network down');
    return {
      status: 200,
      ok: true,
      clone: () => ({}),
      json: async () => SAMPLE_PAYLOAD,
    };
  };

  const p1 = createHanziStrokeProvider({ openDatabase: idb.openDatabase, fetchImpl, cacheStorage: null });
  const first = await p1.getCharStrokes('女');
  assert.equal(first.fromCache, false);
  assert.equal(fetchCount, 1);
  assert.equal(idb.map.has('女'), true);

  // Fresh provider sharing the same IndexedDB must serve offline without fetching.
  const p2 = createHanziStrokeProvider({ openDatabase: idb.openDatabase, fetchImpl, cacheStorage: null });
  assert.equal(await p2.isCached('女'), true);
  const second = await p2.getCharStrokes('女');
  assert.equal(second.fromCache, true);
  assert.equal(fetchCount, 1);

  // 404 glyph returns null and is not persisted to IndexedDB.
  assert.equal(await p2.getCharStrokes('冇'), null);
  assert.equal(idb.map.has('冇'), false);

  // Network error on uncached char throws StrokeOfflineError.
  await assert.rejects(() => p2.getCharStrokes('爆'), (err) => err instanceof StrokeOfflineError);

  const prefetched = await p2.prefetchPhrase('靚女冇爆');
  assert.deepEqual(prefetched, { cached: 1, alreadyCached: 1, missing: 1, failed: 1 });
});
