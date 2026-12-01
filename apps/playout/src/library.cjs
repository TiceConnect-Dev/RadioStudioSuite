const { createHash, randomUUID } = require('node:crypto');
const { readFile, readdir, realpath, rename, rm, stat, writeFile } = require('node:fs/promises');
const { basename, extname, join } = require('node:path');

const extensions = ['wav', 'flac', 'mp3', 'ogg', 'opus', 'm4a', 'aac', 'aiff'];
const audio = path => extensions.includes(extname(path).slice(1).toLowerCase());

async function readLibrary(database) {
  try {
    return JSON.parse(await readFile(database, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveLibrary(database, tracks) {
  const temp = `${database}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(tracks), { mode: 0o600, flag: 'wx' });
    await rename(temp, database);
  } finally {
    await rm(temp, { force: true });
  }
}

async function* audioFiles(path, errors) {
  let info;
  try {
    info = await stat(path);
    if (info.isDirectory()) {
      const entries = await readdir(path, { withFileTypes: true });
      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'fr'))) {
        if (entry.isDirectory() || (entry.isFile() && audio(entry.name))) {
          yield* audioFiles(join(path, entry.name), errors);
        }
      }
      return;
    }
  } catch (error) {
    errors.push({ path, message: error.message });
    return;
  }
  if (info.isFile() && audio(path)) yield path;
}

async function importTracks(database, paths) {
  const { parseFile } = await import('music-metadata');
  const tracks = await readLibrary(database);
  const known = new Set(tracks.map(track => track.id));
  const errors = [];
  let duplicates = 0;
  let imported = 0;
  for (const selected of paths) {
    for await (const candidate of audioFiles(selected, errors)) {
      try {
        const path = await realpath(candidate);
        const id = createHash('sha256').update(process.platform === 'win32' ? path.toLowerCase() : path).digest('hex');
        if (known.has(id)) {
          duplicates++;
          continue;
        }
        const { common, format } = await parseFile(path, { duration: true, skipCovers: true });
        if (!format.hasAudio) throw new Error('Aucune piste audio détectée.');
        tracks.push({
          id, path,
          title: common.title?.trim() || basename(path, extname(path)),
          artist: common.artist || '',
          album: common.album || '',
          genres: common.genres ?? [],
          year: common.year ?? null,
          durationMs: Number.isFinite(format.duration) ? Math.round(format.duration * 1000) : null,
        });
        known.add(id);
        imported++;
      } catch (error) {
        errors.push({ path: candidate, message: error.message });
      }
    }
  }
  if (imported > 0) await saveLibrary(database, tracks);
  return { tracks, imported, duplicates, errors };
}

async function removeTrack(database, id) {
  const tracks = (await readLibrary(database)).filter(track => track.id !== id);
  await saveLibrary(database, tracks);
  return tracks;
}

module.exports = { extensions, readLibrary, importTracks, removeTrack };
