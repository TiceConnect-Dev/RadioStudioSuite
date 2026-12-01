import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Cart from './Cart.jsx';
import Library from './Library.jsx';
import { useAgentStatus } from './useAgentStatus.js';

const controls = window.playout;
const moduleNames = { playout: 'Playout', cart: 'Cartouchier', library: 'Médiathèque' };
const storageKey = 'ticeconnect.playout.conductor.v1';
const readers = [
  { id: 'a', label: 'Lecteur A', detail: 'Programme' },
  { id: 'b', label: 'Lecteur B', detail: 'Programme' },
  { id: 'cue', label: 'Préécoute', detail: 'Casque' },
];
const stateLabels = { idle: 'Libre', starting: 'Chargement', playing: 'Lecture', error: 'Erreur' };
const active = reader => ['playing', 'starting'].includes(reader?.state);
const clock = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const today = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', month: 'long', day: 'numeric' });

function readConductor() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(saved) ? saved.filter(item =>
      typeof item?.id === 'string' && typeof item.path === 'string' && typeof item.title === 'string',
    ) : [];
  } catch {
    return [];
  }
}

function timecode(ms) {
  if (ms == null) return '—:—';
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const pad = value => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return [hours ? pad(hours) : null, pad(Math.floor(seconds / 60) % 60), pad(seconds % 60)]
    .filter(Boolean).join(':');
}

function Meter({ levels }) {
  return <section className="meters" aria-label="Niveaux du programme">
    <strong>Niveau programme</strong>
    <div className="meter-scale"><span>−60</span><span>−45</span><span>−30</span><span>−15</span><span>0 dBFS</span></div>
    {['G', 'D'].map((label, index) => {
      const reading = levels?.[index];
      const width = Number.isFinite(reading) ? Math.min(100, Math.max(0, (reading + 60) / .6)) : 0;
      return <div className="meter-row" key={label}>
        <span>{label}</span>
        <div className="meter-track" role="meter" aria-label={`Canal ${label}`} aria-valuemin={-60}
          aria-valuemax={0} aria-valuenow={Math.max(-60, Math.min(0, reading ?? -60))}>
          <div className="meter-fill" style={{ width: `${width}%` }} />
        </div>
      </div>;
    })}
  </section>;
}

const encoderLabels = {
  idle: 'À l’arrêt',
  connecting: 'Connexion Icecast en cours',
  streaming: 'Flux MP3 en cours',
  retrying: 'Reconnexion en cours',
};

function Encoder({ encoder, busy, onCommand }) {
  const running = encoder.state !== 'idle';
  const label = encoder.requested && !running ? encoderLabels.connecting
    : !encoder.requested && running ? 'Arrêt en cours' : encoderLabels[encoder.state];

  return <section className="studio-encoder" aria-label="Encodeur Icecast">
    <strong>Encodeur Icecast</strong>
    <p role="status">{label}</p>
    {encoder.error && <p className="deck-error">{encoder.error}</p>}
    <button type="button" disabled={busy || (!encoder.requested && running)}
      onClick={() => onCommand(encoder.requested ? controls.streamStop : controls.streamStart)}>
      {encoder.requested ? 'Arrêter le flux' : 'Démarrer le flux'}
    </button>
  </section>;
}

function Deck({ reader, state, selected, online, available, busy, onCommand }) {
  const title = state?.path?.split(/[/\\]/).pop();
  const remaining = state?.duration_ms == null || state?.position_ms == null ?
    null : state.duration_ms - state.position_ms;
  const progress = state?.duration_ms > 0 ? Math.min(1, (state.position_ms ?? 0) / state.duration_ms) : 0;
  const allowed = online && available && !busy;
  return <section className="deck" data-deck={reader.id} aria-label={reader.label}>
    <div className="deck-heading">
      <div><h2>{reader.label}</h2><span>{reader.detail}</span></div>
      <span className={`deck-state ${active(state) ? 'active' : ''}`}>
        {online ? (available ? stateLabels[state?.state] ?? 'Libre' : 'Indisponible') : 'Hors ligne'}
      </span>
    </div>
    <p className="track-title" title={title}>{title || 'Aucun titre en cours'}</p>
    <div className="timers">
      <div><span>Écoulé</span><time>{timecode(state?.position_ms)}</time></div>
      <div><span>Restant</span><time>{timecode(remaining)}</time></div>
    </div>
    <progress max={1} value={progress} aria-label={`Progression — ${reader.label}`} />
    <div className="deck-actions">
      <button className="transport" type="button" disabled={!allowed || active(state) || !selected}
        onClick={() => onCommand(reader.id, 'play')}>▶︎ {reader.id === 'cue' ? 'Écouter' : 'Lancer'}</button>
      <button type="button" disabled={!allowed || !active(state)}
        onClick={() => onCommand(reader.id, 'stop')}>■ Arrêter</button>
    </div>
    {state?.error && <p className="deck-error" role="status">{state.error}</p>}
  </section>;
}

function App() {
  const [module, setModule] = useState('playout');
  const [conductor, setConductor] = useState(readConductor);
  const [selection, setSelection] = useState(null);
  const { snapshot, setSnapshot, connection } = useAgentStatus(controls.status);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const selected = conductor.find(item => item.id === selection);
  const selectedIndex = conductor.findIndex(item => item.id === selection);

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  function updateConductor(next) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setConductor(next);
      return true;
    } catch {
      setActionError('Le conducteur n’a pas pu être enregistré sur ce poste.');
      return false;
    }
  }

  async function importFiles() {
    setActionError('');
    try {
      const files = await controls.files();
      if (files.length === 0) return;
      const entries = files.map(file => ({ ...file, id: crypto.randomUUID() }));
      if (updateConductor([...conductor, ...entries])) setSelection(entries[0].id);
    } catch (error) {
      setActionError(error.message);
    }
  }

  function addToConductor(track) {
    setActionError('');
    const entry = { id: crypto.randomUUID(), path: track.path, title: track.title };
    if (!updateConductor([...conductor, entry])) return false;
    setSelection(entry.id);
    return true;
  }

  function moveSelection(direction) {
    const reordered = [...conductor];
    const target = selectedIndex + direction;
    [reordered[target], reordered[selectedIndex]] = [reordered[selectedIndex], reordered[target]];
    updateConductor(reordered);
  }

  async function runCommand(action) {
    setBusy(true);
    setActionError('');
    try {
      await action();
      setSnapshot(await controls.status());
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const online = snapshot !== null;
  const automation = snapshot?.automation;
  const automatic = automation?.state === 'running';
  const canStart = Boolean(automation && !automatic && !busy && conductor.length &&
    !['a', 'b'].some(id => active(snapshot.decks[id])));
  const nextTitle = automation?.next?.split(/[/\\]/).pop();
  const programPlaying = ['a', 'b'].some(id => snapshot?.decks[id]?.state === 'playing') ||
    snapshot?.fallback?.state === 'playing' ||
    Object.values(snapshot?.carts ?? {}).some(cart => cart.state === 'playing');

  return <>
    <header className="studio-header">
      <div className="branding">
        <div className="logo" aria-hidden="true"><i /><i /><i /><i /></div>
        <div><span>TiceConnect Radio Suite</span><h1>{moduleNames[module]}</h1></div>
      </div>
      <div className="studio-status">
        <span className={`programme ${online && programPlaying ? 'playing' : ''}`} aria-live="polite">
          {!online ? 'État programme inconnu' : programPlaying ? 'Programme actif' : 'Programme à l’arrêt'}
        </span>
        <span className={`agent ${online ? 'online' : ''}`}>{online ? 'Agent connecté' : 'Agent déconnecté'}</span>
      </div>
      <div className="clock"><time>{clock.format(now)}</time><span>{today.format(now)}</span></div>
    </header>
    {(connection || actionError || snapshot?.headphones_error || snapshot?.fallback?.state === 'error') &&
      <div className="notice" role="status">{actionError || connection || snapshot?.headphones_error || snapshot?.fallback?.error}</div>}
    <nav className="studio-modules" aria-label="Modules du studio">
      <button type="button" aria-pressed={module === 'playout'} onClick={() => setModule('playout')}>Playout</button>
      <button type="button" aria-pressed={module === 'cart'} onClick={() => setModule('cart')}>Cartouchier</button>
      <button type="button" aria-pressed={module === 'library'} onClick={() => setModule('library')}>Médiathèque</button>
      <button type="button" onClick={() => controls.openClock().catch(error => setActionError(error.message))}>
        Ouvrir l’horloge
      </button>
    </nav>
    <div className="library-view" hidden={module !== 'library'}>
      <Library snapshot={snapshot} busy={busy} runCommand={runCommand} addToConductor={addToConductor} />
    </div>
    {module === 'cart' && <Cart snapshot={snapshot} busy={busy} runCommand={runCommand} />}
    {module === 'playout' &&
    <div className="workstation">
      <div className="decks">
        {readers.map(reader => <Deck key={reader.id} reader={reader}
          state={snapshot?.decks[reader.id]} selected={selected} online={online}
          available={reader.id !== 'cue' || snapshot?.cue_available}
          busy={busy || (automatic && reader.id !== 'cue')}
          onCommand={(deck, command) => runCommand(() =>
            command === 'play' ? controls.play(deck, selected.path) : controls.stop(deck))} />)}
      </div>
      <div className="conductor">
        <div className="conductor-header">
          <div><h2>Conducteur</h2><span>{conductor.length} {conductor.length === 1 ? 'titre' : 'titres'}</span></div>
          <div className="conductor-actions">
            <button type="button" disabled={selectedIndex <= 0} onClick={() => moveSelection(-1)} aria-label="Monter le titre">↑</button>
            <button type="button" disabled={selectedIndex < 0 || selectedIndex === conductor.length - 1}
              onClick={() => moveSelection(1)} aria-label="Descendre le titre">↓</button>
            <button type="button" disabled={!selected} onClick={() => {
              updateConductor(conductor.filter(item => item.id !== selection));
              setSelection(null);
            }}>Retirer</button>
            <button type="button" className="primary" onClick={importFiles}>+ Ajouter des fichiers</button>
          </div>
        </div>
        <section className="automation" aria-label="Diffusion automatique">
          <div className="automation-summary">
            <strong>{automatic ? 'Diffusion automatique' : 'Diffusion manuelle'}</strong>
            <span>{automatic
              ? (nextTitle ? `À suivre · ${nextTitle} (${automation.remaining})` : 'Dernier titre')
              : automation?.state === 'completed' ? 'Conducteur terminé' : null}</span>
            {automation?.last_error && <span className="deck-error" role="status">
              {automation.skipped} {automation.skipped === 1 ? 'fichier ignoré' : 'fichiers ignorés'} · {automation.last_error}
            </span>}
          </div>
          <div className="conductor-actions">
            {automatic ? <>
              <button type="button" disabled={busy || !automation.sequence}
                onClick={() => runCommand(() => controls.autoSkip(automation.sequence))}>Passer le titre</button>
              <button type="button" disabled={busy}
                onClick={() => runCommand(controls.autoStop)}>Reprendre en manuel</button>
            </> : <button type="button" disabled={!canStart}
              onClick={() => runCommand(() => controls.autoStart(conductor.map(item => item.path)))}>
              Lancer le conducteur
            </button>}
          </div>
        </section>
        <table>
          <thead><tr><th scope="col">Ordre</th><th scope="col">Titre</th><th scope="col">Lecteurs</th></tr></thead>
          <tbody>{conductor.map((item, index) => {
            const routed = readers.filter(reader => active(snapshot?.decks[reader.id]) &&
              snapshot.decks[reader.id].path === item.path).map(reader => reader.label);
            return <tr key={item.id} className={selection === item.id ? 'selected' : ''}>
              <td>{String(index + 1).padStart(2, '0')}</td>
              <td><button className="track-select" type="button" aria-pressed={selection === item.id}
                title={item.path} onClick={() => setSelection(item.id)}>{item.title}</button></td>
              <td>{routed.join(', ') || '—'}</td>
            </tr>;
          })}</tbody>
        </table>
        {conductor.length === 0 && <p className="empty">Ajoutez des fichiers audio pour préparer le conducteur.</p>}
        {conductor.length > 0 && <p className="selection" aria-live="polite">
          {selected ? `Titre sélectionné · ${selected.title}` : 'Sélectionnez un titre pour choisir son lecteur.'}
        </p>}
      </div>
    </div>
    }
    <footer className="studio-footer">
      <Meter levels={snapshot?.levels?.program} />
      {snapshot?.encoder && <Encoder encoder={snapshot.encoder} busy={busy} onCommand={runCommand} />}
      <div className="fallback">
        <strong>Secours local</strong>
        <span>{!online ? 'Agent indisponible' : snapshot.fallback?.state === 'playing' ? 'En lecture' :
          snapshot.fallback ? stateLabels[snapshot.fallback.state] : 'Désactivé'}</span>
      </div>
    </footer>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
