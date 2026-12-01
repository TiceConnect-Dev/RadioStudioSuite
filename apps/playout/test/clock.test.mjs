import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countdown, programmeState, remainingToHour } from '../src/clock-state.js';

test('le décompte attend la fin réelle et bascule à la prochaine heure', () => {
  assert.equal(countdown(null), '—:—');
  assert.equal(countdown(1), '00:01');
  assert.equal(countdown(-10), '00:00');
  assert.equal(countdown(remainingToHour(new Date(2026, 11, 1, 23, 59, 59, 990))), '00:01');
  assert.equal(remainingToHour(new Date(2026, 11, 2, 0, 0)), 3_600_000);
});

test('l’horloge distingue les sources programme de la préécoute et de l’état inconnu', () => {
  assert.equal(programmeState(null).state, 'unknown');
  assert.equal(programmeState({ decks: { cue: { state: 'playing' } } }).state, 'idle');
  assert.equal(programmeState({ decks: { a: { state: 'starting' } } }).state, 'starting');
  const snapshot = {
    decks: {
      a: { state: 'playing', path: 'C:\\Audio\\Titre.wav', duration_ms: 10_000, position_ms: 3490 },
      b: { state: 'idle', path: '/media/Précédent.wav' },
      cue: { state: 'playing', path: '/media/Casque.wav' },
    },
    carts: { intro: { state: 'playing', path: '/media/Jingle.wav' } },
    fallback: { state: 'idle' },
    automation: { next: '/media/Suivant.wav' },
  };
  const programme = programmeState(snapshot);
  assert.equal(programme.state, 'playing');
  assert.equal(programme.next, 'Suivant.wav');
  assert.deepEqual(programme.tracks.map(track => [track.title, track.remaining]), [
    ['Titre.wav', 6510], ['Jingle.wav', null],
  ]);
});
