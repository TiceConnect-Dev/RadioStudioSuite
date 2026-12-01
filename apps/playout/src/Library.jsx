import React, { useEffect, useMemo, useState } from 'react';
import { countdown } from './clock-state.js';

const pageSize = 50;
const searchable = value => String(value ?? '').normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr');

export default function Library({ snapshot, busy, runCommand, addToConductor }) {
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const selected = tracks.find(track => track.id === selectedId);
  const cue = snapshot?.decks?.cue;
  const cueActive = ['starting', 'playing'].includes(cue?.state);

  useEffect(() => {
    let mounted = true;
    window.playout.library().then(value => {
      if (mounted) setTracks(value);
    }).catch(error => {
      if (mounted) setError(error.message);
    }).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => { mounted = false; };
  }, []);

  const genres = useMemo(() => [...new Set(tracks.flatMap(track => track.genres))]
    .sort((a, b) => a.localeCompare(b, 'fr')), [tracks]);
  const filtered = useMemo(() => {
    const terms = searchable(query).trim().split(/\s+/).filter(Boolean);
    return tracks.filter(track => {
      if (genre && !track.genres.includes(genre)) return false;
      const fields = searchable([track.title, track.artist, track.album, track.year, ...track.genres].join(' '));
      return terms.every(term => fields.includes(term));
    }).sort((a, b) => a.title.localeCompare(b.title, 'fr') || a.artist.localeCompare(b.artist, 'fr'));
  }, [tracks, query, genre]);
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const shownPage = Math.min(page, lastPage);

  async function importMedia(folders) {
    setLoading(true);
    setError('');
    setFeedback('');
    try {
      const result = await window.playout.importLibrary(folders);
      if (result) {
        setTracks(result.tracks);
        setReport(result);
      }
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function remove() {
    setLoading(true);
    setError('');
    setFeedback('');
    try {
      setTracks(await window.playout.removeFromLibrary(selected.id));
      setSelectedId(null);
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }

  return <section className="library-module" aria-label="Médiathèque locale">
    <div className="library-header">
      <div className="library-filters">
        <label>Titre, artiste, album ou année
          <input type="search" value={query} onChange={event => {
            setQuery(event.target.value);
            setPage(0);
            setSelectedId(null);
          }} />
        </label>
        <label>Genre <select value={genre} onChange={event => {
          setGenre(event.target.value);
          setPage(0);
          setSelectedId(null);
        }}>
          <option value="">Tous les genres</option>
          {genres.map(value => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      <div className="conductor-actions">
        <button type="button" disabled={loading} onClick={() => importMedia(true)}>Importer des dossiers</button>
        <button className="primary" type="button" disabled={loading} onClick={() => importMedia(false)}>Importer des fichiers</button>
      </div>
    </div>
    {loading && <p className="library-feedback" role="status">Lecture de la médiathèque…</p>}
    {error && <p className="notice" role="status">{error}</p>}
    {report && <div className="library-feedback">
      <p role="status">{report.imported} ajouté(s) · {report.duplicates} déjà présent(s) · {report.errors.length} non importé(s)</p>
      {report.errors.length > 0 && <details>
        <summary>Voir les erreurs d’import</summary>
        <ul>{report.errors.map(({ path, message }, index) => <li key={index}>{path} · {message}</li>)}</ul>
      </details>}
    </div>}
    <div className="conductor">
      <div className="conductor-header">
        <div><h2>Catalogue local</h2><span>{filtered.length} sur {tracks.length}</span></div>
        <div className="conductor-actions">
          <button type="button" disabled={!selected} onClick={() => {
            if (addToConductor(selected)) setFeedback(`${selected.title} ajouté au conducteur.`);
          }}>Ajouter au conducteur</button>
          <button type="button" disabled={!selected || !snapshot?.cue_available || cueActive || busy}
            onClick={() => runCommand(() => window.playout.play('cue', selected.path))}>Préécouter</button>
          <button type="button" disabled={!cueActive || busy}
            onClick={() => runCommand(() => window.playout.stop('cue'))}>Arrêter la préécoute</button>
          <button type="button" disabled={!selected || loading} onClick={remove}>Retirer du catalogue</button>
        </div>
      </div>
      {feedback && <p className="library-feedback" role="status">{feedback}</p>}
      <table className="library-table">
        <thead><tr>{['Titre', 'Artiste', 'Album', 'Genre', 'Année', 'Durée'].map(label =>
          <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{filtered.slice(shownPage * pageSize, (shownPage + 1) * pageSize).map(track =>
          <tr key={track.id} className={selectedId === track.id ? 'selected' : ''}>
            <td><button className="track-select" type="button" aria-pressed={selectedId === track.id}
              onClick={() => { setSelectedId(track.id); setFeedback(''); }} title={track.path}>{track.title}</button></td>
            <td title={track.artist}>{track.artist || '—'}</td>
            <td title={track.album}>{track.album || '—'}</td>
            <td title={track.genres.join(', ')}>{track.genres.join(', ') || '—'}</td>
            <td>{track.year ?? '—'}</td><td>{countdown(track.durationMs)}</td>
          </tr>)}</tbody>
      </table>
      {!loading && filtered.length === 0 && <p className="empty">
        {tracks.length ? 'Aucun titre ne correspond à la recherche.' : 'Importez vos fichiers audio pour constituer la médiathèque.'}
      </p>}
      {lastPage > 0 && <div className="library-pagination">
        <button type="button" disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)}>Précédente</button>
        <span>Page {shownPage + 1} sur {lastPage + 1}</span>
        <button type="button" disabled={shownPage === lastPage} onClick={() => setPage(shownPage + 1)}>Suivante</button>
      </div>}
    </div>
  </section>;
}
