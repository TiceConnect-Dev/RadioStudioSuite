import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { importTracks, readLibrary, removeTrack } from '../src/library.cjs';

function pcmWave() {
  const size = 8_000 * 2;
  const file = Buffer.alloc(44 + size);
  file.write('RIFF', 0);

  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(8000, 24);
  file.writeUInt32LE(16000, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(size, 40);
  const tags = Object.entries({ IART: 'Camille', IPRD: 'Pilote', IGNR: 'Radio' }).map(([tag, value]) => {
    const text = Buffer.from(value + '\0');
    const chunk = Buffer.alloc(8 + text.length + (text.length % 2));
    chunk.write(tag);
    chunk.writeUInt32LE(text.length, 4);
    text.copy(chunk, 8);
    return chunk;
  });
  const list = Buffer.alloc(12);
  list.write('LIST');
  list.writeUInt32LE(4 + tags.reduce((size, tag) => size + tag.length, 0), 4);
  list.write('INFO', 8);
  const wave = Buffer.concat([file, list, ...tags]);
  wave.writeUInt32LE(wave.length - 8, 4);
  return wave;
}

test('la médiathèque importe un dossier, déduplique et conserve les fichiers après retrait', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ticeconnect-library-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const database = join(directory, 'library.json');
  const nested = join(directory, 'nested');
  await mkdir(nested);
  const title = join(nested, 'Émission.WAV');
  const bad = join(nested, 'Corrompu.wav');
  await writeFile(title, pcmWave());
  await writeFile(bad, 'fichier invalide');
  await writeFile(join(nested, 'notes.txt'), 'notes');
  assert.deepEqual(await readLibrary(database), []);
  const result = await importTracks(database, [directory, title]);
  assert.equal(result.imported, 1);
  assert.equal(result.duplicates, 1);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0].path, /Corrompu\.wav$/);
  const [track] = result.tracks;
  assert.equal(track.title, 'Émission');
  assert.equal(track.durationMs, 1000);
  assert.equal(track.artist, 'Camille');
  assert.equal(track.album, 'Pilote');
  assert.deepEqual(track.genres, ['Radio']);
  assert.deepEqual(await readLibrary(database), [track]);
  assert.deepEqual(await removeTrack(database, track.id), []);
  assert.deepEqual(await readLibrary(database), []);
  assert.deepEqual(await readFile(title), pcmWave());
});
