const active = track => track?.state === 'playing' || track?.state === 'starting';
const filename = path => path?.split(/[/\\]/).pop();

export function countdown(ms) {
  if (!Number.isFinite(ms)) return '—:—';
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const pad = number => String(number).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return [hours ? pad(hours) : null, pad(Math.floor(seconds / 60) % 60), pad(seconds % 60)]
    .filter(Boolean).join(':');
}

export function remainingToHour(now) {
  return 3_600_000 - ((now.getMinutes() * 60 + now.getSeconds()) * 1000 + now.getMilliseconds());
}

export function programmeState(snapshot) {
  if (!snapshot) return { state: 'unknown', tracks: [], next: null };
  const tracks = [
    ['a', 'Lecteur A', snapshot.decks?.a],
    ['b', 'Lecteur B', snapshot.decks?.b],
    ['fallback', 'Secours', snapshot.fallback],
    ...Object.entries(snapshot.carts ?? {}).map(([id, cart]) => [`cart-${id}`, 'Cartouche', cart]),
  ].filter(([, , track]) => active(track)).map(([id, source, track]) => ({
    id, source, title: filename(track.path) || 'Titre indisponible',
    remaining: Number.isFinite(track.duration_ms) && Number.isFinite(track.position_ms)
      ? track.duration_ms - track.position_ms : null,
    playing: track.state === 'playing',
  }));
  const state = tracks.some(track => track.playing) ? 'playing' : tracks.length ? 'starting' : 'idle';
  return { state, tracks, next: filename(snapshot.automation?.next) ?? null };
}
