import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { countdown, programmeState, remainingToHour } from './clock-state.js';
import { useAgentStatus } from './useAgentStatus.js';

const time = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'medium' });
const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full' });
const labels = {
  unknown: 'État programme inconnu',
  starting: 'Programme en préparation',
  idle: 'Programme à l’arrêt',
  playing: 'Programme local actif',
};

function StudioClock() {
  const { snapshot, connection } = useAgentStatus(window.studioClock.status);
  const [now, setNow] = useState(() => new Date());
  const [fullscreen, setFullscreen] = useState(false);
  const [displayError, setDisplayError] = useState('');
  const programme = programmeState(snapshot);
  const alert = connection || snapshot?.automation?.last_error || snapshot?.fallback?.error;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 200);
    const changed = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', changed);
    return () => {
      clearInterval(timer);
      document.removeEventListener('fullscreenchange', changed);
    };
  }, []);

  async function toggleFullscreen() {
    setDisplayError('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      setDisplayError(error.message);
    }
  }

  return <div className="clock-screen">
    <header className="clock-header">
      <h1>Horloge studio</h1>
      <span className={`programme ${programme.state === 'playing' ? 'playing' : ''}`} aria-live="polite">
        {labels[programme.state]}
      </span>
      <button type="button" onClick={toggleFullscreen}>{fullscreen ? 'Quitter le plein écran' : 'Plein écran'}</button>
    </header>
    {(alert || displayError) && <p className="notice" role="status">{displayError || alert}</p>}
    <section className="clock-face" aria-label="Heure du poste">
      <time dateTime={now.toISOString()}>{time.format(now)}</time>
      <p>{date.format(now)}</p>
    </section>
    <section className="clock-programme" aria-label="Programme local">
      {programme.tracks.length ? programme.tracks.map(track => <div className="clock-track" key={track.id}>
        <div><span>{track.source}</span><strong>{track.title}</strong></div>
        <div><span>{track.playing ? 'Restant' : 'Chargement'}</span><time>{countdown(track.remaining)}</time></div>
      </div>) : <p>{snapshot ? 'Aucun titre en cours sur le programme' : 'Agent audio indisponible'}</p>}
    </section>
    <footer className="clock-footer">
      <div><span>À suivre</span><strong>{programme.next || '—'}</strong></div>
      <div><span>Prochaine heure</span><time>{countdown(remainingToHour(now))}</time></div>
    </footer>
  </div>;
}

createRoot(document.getElementById('root')).render(<StudioClock />);
