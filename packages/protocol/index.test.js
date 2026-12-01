import { test } from 'node:test';
import { deepEqual } from 'node:assert/strict';
import { studioSnapshot } from './index.js';

test('a station snapshot carries its revision and protocol version', () => {
  deepEqual(studioSnapshot('station-1', '12', { onAir: null }), {
    type: 'studio.snapshot', protocolVersion: 1, stationId: 'station-1', revision: '12',
    state: { onAir: null },
  });
});
