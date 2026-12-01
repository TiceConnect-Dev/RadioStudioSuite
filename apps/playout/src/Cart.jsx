import React, { useEffect, useState } from 'react';

const storageKey = 'ticeconnect.cart.v1';
const bankNames = ['Jingles', 'Habillages', 'Sons studio'];
const padCount = 8;
const isActive = state => ['starting', 'playing'].includes(state?.state);

function loadPads() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey));
  } catch {
    saved = null;
  }
  return bankNames.map((_, bank) => Array.from({ length: padCount }, (_, index) => {
    const pad = saved?.[bank]?.[index];
    return typeof pad?.id === 'string' && typeof pad.path === 'string' &&
      typeof pad.title === 'string' && typeof pad.gain === 'number' && pad.gain >= 0 && pad.gain <= 1 ? pad : null;
  }));
}

export default function Cart({ snapshot, busy, runCommand }) {
  const [banks, setBanks] = useState(loadPads);
  const [bank, setBank] = useState(0);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState('');
  const pads = banks[bank];
  const states = snapshot?.carts;
  const ready = Boolean(states) && !busy;
  const activeCount = Object.values(states ?? {}).filter(isActive).length;

  function save(index, pad) {
    const revised = banks.map((current, position) => position === bank ?
      current.map((value, slot) => slot === index ? pad : value) : current);
    try {
      localStorage.setItem(storageKey, JSON.stringify(revised));
      setBanks(revised);
      setEdit(null);
      setError('');
    } catch {
      setError('Impossible d’enregistrer la banque sur ce poste.');
    }
  }

  async function pickFile(index) {
    try {
      const [file] = await window.playout.cartFile();
      if (file) setEdit({ index, ...file, id: crypto.randomUUID(), gain: pads[index]?.gain ?? 1 });
    } catch (error) {
      setError(error.message);
    }
  }

  function play(pad) {
    return runCommand(() => window.playout.cartPlay(pad.id, pad.path, pad.gain));
  }

  useEffect(() => {
    function shortcuts(event) {
      if (!ready || edit || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
          event.target.closest('input,textarea,select,[contenteditable="true"]') ||
          !/^[1-8]$/.test(event.key)) return;
      const pad = pads[Number(event.key) - 1];
      if (!pad || isActive(states[pad.id]) || activeCount >= 2) return;
      event.preventDefault();
      void play(pad);
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  });

  return <section className="cart-module" aria-label="Cartouchier">
    <div className="cart-header">
      <div className="cart-banks" aria-label="Banques de cartouches">
        {bankNames.map((name, index) => <button key={name} type="button" aria-pressed={bank === index}
          onClick={() => { setBank(index); setEdit(null); }}>{name}</button>)}
      </div>
      <span>{states ? `${activeCount} / 2 en lecture` : 'Cartouches indisponibles'}</span>
    </div>
    {error && <p className="notice" role="status">{error}</p>}
    <div className="cart-grid">
      {pads.map((pad, index) => {
        const state = pad && states?.[pad.id];
        const playing = isActive(state);
        return <article className={`cart-pad ${playing ? 'is-playing' : ''}`} key={index}>
          {pad ? <button className="cart-trigger" type="button" disabled={!ready || playing || activeCount >= 2 || Boolean(edit)}
            onClick={() => play(pad)} aria-label={`Jouer ${pad.title}`}>
            <span>{index + 1}</span><strong>{pad.title}</strong>
          </button> : <button className="cart-trigger cart-empty" type="button" onClick={() => pickFile(index)}>
            <span>{index + 1}</span><strong>+ Assigner un fichier</strong>
          </button>}
          {pad && <div className="cart-pad-actions">
            <button type="button" disabled={playing} onClick={() => setEdit({ index, ...pad })}>Modifier</button>
            <button type="button" disabled={!ready || !playing}
              onClick={() => runCommand(() => window.playout.cartStop(pad.id))}>Arrêter</button>
          </div>}
          {state?.error && <p className="deck-error" role="status">{state.error}</p>}
        </article>;
      })}
    </div>
    {edit && <form className="cart-editor" onSubmit={event => {
      event.preventDefault();
      const { index, id, path, title, gain } = edit;
      if (title.trim()) save(index, { id, path, title: title.trim(), gain });
    }}>
      <h2>Cartouche {edit.index + 1}</h2>
      <label>Nom <input required maxLength={70} value={edit.title}
        onChange={event => setEdit({ ...edit, title: event.target.value })} /></label>
      <label>Niveau <input type="range" min="0" max="100" step="1" value={Math.round(edit.gain * 100)}
        onChange={event => setEdit({ ...edit, gain: Number(event.target.value) / 100 })} />
        <output>{Math.round(edit.gain * 100)} %</output></label>
      <p className="cart-file" title={edit.path}>{edit.path}</p>
      <div className="cart-pad-actions">
        <button className="primary" type="submit">Enregistrer</button>
        <button type="button" onClick={() => pickFile(edit.index)}>Changer le fichier</button>
        <button type="button" onClick={() => setEdit(null)}>Annuler</button>
        {pads[edit.index] && <button type="button" onClick={() => save(edit.index, null)}>Retirer</button>}
      </div>
    </form>}
  </section>;
}
