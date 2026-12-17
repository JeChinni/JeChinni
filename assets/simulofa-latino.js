/* SimulOFA - Latino: il simulatore (progetti/simulofa-latino.html).
   Le domande arrivano da _data/ofa/*.yml: Jekyll le scrive nella pagina come window.OFA_DATI. */
(() => {
  'use strict';

  const D = window.OFA_DATI;
  const $ = id => document.getElementById(id);

  // Se le domande non sono arrivate (per esempio un errore nei file di _data/ofa), lo dice invece di restare vuota
  if (!D || !D.simulazioni || !D.argomenti) {
    $('home').innerHTML = '<p><b>Non riesco a caricare le domande.</b> Se sei tu a gestire il sito, controlla i file nella cartella <code>_data/ofa</code>.</p>';
    return;
  }

  const PUNTI_MORF = 10, PUNTI_SINT = 1;    // punti per risposta esatta
  const SOGLIA = 63;                         // punti per superare una simulazione
  const SOGLIA_ARG = 60, SOGLIA_SOLIDO = 80; // percentuali per un esercizio per argomento
  const MINUTI = 20;
  const N_MORF = 10, N_SINT = 5;             // la simulazione casuale: quante domande di ogni tipo

  const morf = q => q.tipo === 'morfologia';
  const NOMI = Object.fromEntries(D.argomenti.map(a => [a.sigla, a.nome]));
  const TUTTE = [...D.simulazioni.flatMap(s => s.domande), ...(D.extra || [])];
  // Ogni risposta sbagliata è {risposta, perche}: una riga semplice "testo" (senza spiegazione) funziona lo stesso
  for (const q of TUTTE) q.sbagliate = q.sbagliate.map(r => typeof r === 'string' ? { risposta: r, perche: '' } : r);
  // Perché la risposta scelta è sbagliata (vuoto se non c'è la spiegazione)
  const perche = x => (x.q.sbagliate.find(r => r.risposta === x.ans) || {}).perche || '';
  // Gli elenchi di domande usati più volte, calcolati una volta sola
  const MORF = TUTTE.filter(morf), SINT = TUTTE.filter(q => !morf(q));
  const PER_ARG = {};
  for (const q of TUTTE) (PER_ARG[q.argomento] = PER_ARG[q.argomento] || []).push(q);

  const mescola = a => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const punti = q => morf(q) ? PUNTI_MORF : PUNTI_SINT;
  const massimo = qs => qs.reduce((t, q) => t + punti(q), 0);
  const casuale = () => [...mescola(MORF).slice(0, N_MORF), ...mescola(SINT).slice(0, N_SINT)];
  const giudizio = pc => pc >= SOGLIA_SOLIDO ? 'Argomento solido' : pc >= SOGLIA_ARG ? 'Quasi: ripassa gli errori' : 'Da ripassare';
  const idSim = s => 'sim:' + (s.id || s.nome);   // l'id nel YAML resta uguale anche se cambi il nome
  const esatta = x => x.ans === x.q.esatta;   // x = una domanda della prova in corso

  let st = null, tick = null;

  function mostra(quale) {
    for (const id of ['home', 'test', 'res']) $(id).hidden = id !== quale;
    $('ofa').scrollIntoView();
  }

  /* ---------- Elenco delle simulazioni ---------- */

  // Per mettere un testo dentro un attributo HTML (data-id="...") anche se contiene virgolette
  const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  function voce(id, titolo, sotto) {
    return `<li><button type="button" class="link" data-id="${attr(id)}">${titolo}</button> - <i>${sotto}</i></li>`;
  }

  function renderHome() {
    $('sims').innerHTML =
      D.simulazioni.map(s => voce(idSim(s), s.nome, s.descrizione)).join('') +
      voce('r', 'Simulazione casuale', `${N_MORF} + ${N_SINT} domande pescate da tutte le simulazioni e dalle domande in più`);

    // Un argomento ancora senza domande non compare
    $('topics').innerHTML = D.argomenti.filter(a => (PER_ARG[a.sigla] || []).length)
      .map(a => voce('arg:' + a.sigla, a.nome, PER_ARG[a.sigla].length + ' domande')).join('');
  }

  // Un solo ascolto per i due elenchi, che vengono ridisegnati di continuo
  for (const el of [$('sims'), $('topics')]) el.onclick = e => {
    const b = e.target.closest('button[data-id]');
    if (b) start(b.dataset.id);
  };

  /* ---------- La prova ---------- */

  function start(id) {
    let qs, nome, arg = null;
    if (id === 'r') {
      qs = casuale();
      nome = 'Simulazione casuale';
    } else if (id.startsWith('arg:')) {
      arg = id.slice(4);
      qs = mescola(PER_ARG[arg] || []);
      nome = NOMI[arg];
    } else {
      const s = D.simulazioni.find(x => idSim(x) === id);
      qs = s ? s.domande : [];
      nome = s ? s.nome : '';
    }
    if (!qs.length) return;   // niente domande: resta sull'elenco
    st = {
      id, nome, arg, cur: 0, done: false,
      timed: !arg && !$('notime').checked,   // in allenamento (e negli esercizi per argomento) ogni risposta viene corretta subito
      t0: Date.now(),
      // visto: la risposta è già stata corretta, e non si può più cambiare
      items: qs.map(q => ({ q, opts: mescola([...new Set([q.esatta, ...q.sbagliate.map(r => r.risposta)])]), ans: null, visto: false }))
    };
    $('tname').textContent = nome;
    clearInterval(tick);
    tick = setInterval(aggiornaTimer, 500);
    aggiornaTimer();
    mostra('test');
    disegnaDomanda();
  }

  const mmss = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms % 60000 / 1000)).padStart(2, '0')}`;

  function aggiornaTimer() {
    const trascorso = Date.now() - st.t0, resto = Math.max(0, MINUTI * 60000 - trascorso);
    $('timer').textContent = st.timed ? mmss(resto) : mmss(trascorso) + (st.arg ? '' : ' (allenamento)');
    $('timer').classList.toggle('poco', st.timed && resto < 120000);
    if (st.timed && resto <= 0) finisci();
  }

  function disegnaNumeri() {
    const bottone = i => {
      const x = st.items[i], data = x.ans != null;
      const esito = x.visto ? (esatta(x) ? 'giusta' : 'sbagliata') : '';
      return `<button type="button" class="${data ? 'data' : ''} ${esito}" data-i="${i}"${i === st.cur ? ' aria-current="step"' : ''} aria-label="Domanda ${i + 1}${esito ? ', risposta ' + esito : data ? ', risposta data' : ''}">${i + 1}</button>`;
    };
    const idx = st.items.map((_, i) => i);
    if (st.arg) {
      $('grid').innerHTML = `<div class="gruppo">${idx.map(bottone).join('')}</div>`;
    } else {
      const m = idx.filter(i => morf(st.items[i].q)), s = idx.filter(i => !morf(st.items[i].q));
      $('grid').innerHTML =
        `<div class="gruppo"><span>Morfologia:</span>${m.map(bottone).join('')}</div>` +
        `<div class="gruppo"><span>Sintassi:</span>${s.map(bottone).join('')}</div>`;
    }
    for (const b of $('grid').querySelectorAll('button')) b.onclick = () => {
      st.cur = +b.dataset.i;
      disegnaDomanda();
      // La fila di numeri viene ridisegnata: rimette il cursore sul numero appena scelto
      const cur = $('grid').querySelector('[aria-current]');
      if (cur) cur.focus();
    };
  }

  // Ogni modifica alle risposte annulla l'avviso "N senza risposta: consegna?", così il numero è sempre giusto
  function rimettiConsegna() {
    $('submit').dataset.warn = '';
    $('submit').textContent = 'Consegna';
  }

  function disegnaDomanda() {
    const it = st.items[st.cur], q = it.q, N = st.items.length;
    rimettiConsegna();
    disegnaNumeri();
    $('kind').textContent = `Domanda ${st.cur + 1} di ${N}` +
      (st.arg ? '' : (morf(q) ? ' · Morfologia (10 punti)' : ' · Sintassi (1 punto)'));
    $('qtext').innerHTML = q.domanda;
    $('opts').innerHTML = it.opts.map((o, i) => {
      // Dopo la risposta (allenamento): la giusta in verde e quella scelta sbagliata in rosso e barrata
      const giusta = it.visto && o === q.esatta, sbagliata = it.visto && it.ans === o && o !== q.esatta;
      const cls = ['opt', giusta && 'giusta', sbagliata && 'sbagliata', it.visto && 'bloccata'].filter(Boolean).join(' ');
      return `<label class="${cls}"><input type="radio" name="risposta" value="${i}"${it.ans === o ? ' checked' : ''}${it.visto ? ' disabled' : ''}><span>${o}</span></label>`;
    }).join('');
    if (st.timed) {
      // Test a tempo: scegliere una risposta non ridisegna le opzioni, così con le frecce della tastiera non si perde il segno
      for (const r of $('opts').querySelectorAll('input')) r.onchange = () => {
        it.ans = it.opts[+r.value];
        rimettiConsegna();
        disegnaNumeri();
      };
    } else if (!it.visto) {
      // Allenamento: scegliere una risposta la corregge subito, poi si blocca
      const conferma = r => {
        if (it.visto) return;
        it.ans = it.opts[+r.value];
        it.visto = true;
        disegnaDomanda();
        $('next').focus();   // le risposte si bloccano: il cursore passa a "Successiva"
      };
      let freccia = false;   // con le frecce il browser sposta il segno da solo: lì si sceglie e basta, la conferma è Invio o Spazio
      $('opts').onkeydown = e => {
        freccia = e.key.startsWith('Arrow');
        const r = $('opts').querySelector('input:checked');
        if ((e.key === 'Enter' || e.key === ' ') && r) { e.preventDefault(); conferma(r); }
      };
      $('opts').onkeyup = () => { freccia = false; };
      for (const lab of $('opts').querySelectorAll('label')) lab.onclick = e => {
        if (e.detail > 0) conferma(lab.querySelector('input'));   // mouse o tocco, sul pallino o sul testo
      };
      for (const r of $('opts').querySelectorAll('input')) r.onchange = () => { if (!freccia) conferma(r); };
    } else {
      $('opts').onkeydown = $('opts').onkeyup = null;
    }
    disegnaAiuto();
    $('clear').hidden = !st.timed;
    $('prev').disabled = st.cur === 0;
    $('next').textContent = st.cur === N - 1 ? 'Fine' : 'Successiva >>';
  }

  // La riga sotto la domanda, in allenamento: esatta o sbagliata, e perché
  function disegnaAiuto() {
    const it = st.items[st.cur], q = it.q;
    if (!it.visto) { $('aiuto').innerHTML = ''; return; }
    $('aiuto').innerHTML =
      (esatta(it) ? '<p><span class="ok">Esatta!</span></p>'
          : `<p><span class="ko">Sbagliata.</span> La risposta esatta è: <b>${q.esatta}</b></p>` +
            (perche(it) ? `<p><b>${it.ans}</b> - ${perche(it)}</p>` : '')) +
      `<blockquote><p>${q.spiegazione}</p></blockquote>`;
  }

  $('prev').onclick = () => { st.cur--; disegnaDomanda(); };
  $('next').onclick = () => {
    if (st.cur < st.items.length - 1) { st.cur++; disegnaDomanda(); } else $('submit').focus();
  };
  $('clear').onclick = () => { st.items[st.cur].ans = null; disegnaDomanda(); };
  $('submit').onclick = () => {
    const vuote = st.items.filter(x => x.ans == null).length;
    // Se mancano risposte chiede conferma: al secondo clic consegna
    if (vuote && $('submit').dataset.warn !== '1') {
      $('submit').dataset.warn = '1';
      $('submit').textContent = `${vuote} senza risposta: consegna?`;
      return;
    }
    finisci();
  };

  /* ---------- Risultati ---------- */

  const riga = (titolo, valore) => `<tr><th>${titolo}</th><td><b>${valore}</b></td></tr>`;

  function finisci() {
    clearInterval(tick);
    st.done = true;
    const N = st.items.length;
    const esatte = st.items.filter(esatta);

    if (st.arg) {
      const vuote = st.items.filter(x => x.ans == null).length;
      const pc = Math.round(esatte.length / N * 100);
      $('score').innerHTML = riga('Risposte esatte', `${esatte.length} su ${N}`) + riga('Percentuale', pc + '%') + riga('Senza risposta', vuote);
      $('verdict').textContent = giudizio(pc);
      $('verdict').className = pc >= SOGLIA_ARG ? 'ok' : 'ko';
      $('tip').textContent = 'Rileggi le spiegazioni qui sotto, poi rifai l\'esercizio: le domande cambiano ordine ogni volta.';
    } else {
      const m = esatte.filter(x => morf(x.q)).length, s = esatte.length - m;
      const nm = st.items.filter(x => morf(x.q)).length, ns = N - nm;
      const pts = massimo(esatte.map(x => x.q)), max = massimo(st.items.map(x => x.q)), ok = pts >= SOGLIA;
      $('score').innerHTML = riga('Punti', `${pts} su ${max}`) + riga('Morfologia', `${m} su ${nm}`) + riga('Sintassi', `${s} su ${ns}`);
      $('verdict').textContent = ok ? 'Soglia superata!' : 'Soglia non superata';
      $('verdict').className = ok ? 'ok' : 'ko';
      $('tip').textContent = ok
        ? (m < 8 ? 'Superata, ma con poco margine: la morfologia vale quasi tutto il punteggio, ripassa le forme che hai sbagliato.'
                 : 'Buon risultato. Rileggi comunque le spiegazioni delle domande sbagliate.')
        : `Ti servono almeno ${SOGLIA} punti: con questo sistema servono 7 risposte esatte di morfologia, oppure 6 di morfologia e 3 di sintassi. Ne hai ${m} di morfologia e ${s} di sintassi.`;
    }

    $('review').innerHTML = st.items.map(x => {
      const ok = esatta(x), na = x.ans == null;
      const tipo = st.arg ? NOMI[st.arg] : (morf(x.q) ? 'Morfologia' : 'Sintassi');
      return `<li>
        <p><i>${tipo}</i> &middot; <span class="${na ? 'na' : ok ? 'ok' : 'ko'}">${na ? 'Non data' : ok ? 'Esatta' : 'Sbagliata'}</span></p>
        <p class="q">${x.q.domanda}</p>
        ${!ok && !na ? `<p>La tua risposta: <span class="ko">${x.ans}</span>${perche(x) ? ' - ' + perche(x) : ''}</p>` : ''}
        <p><b>Risposta esatta:</b> ${x.q.esatta}</p>
        <blockquote><p>${x.q.spiegazione}</p></blockquote>
      </li>`;
    }).join('');

    $('again').textContent = st.arg ? 'Rifai questo esercizio' : 'Rifai questa simulazione';
    mostra('res');
  }

  const tornaAllElenco = () => mostra('home');   // l'elenco non cambia mai
  $('again').onclick = () => start(st.id);
  $('home2').onclick = $('home3').onclick = tornaAllElenco;

  // Se chiudi o lasci la pagina a metà prova, il browser chiede conferma
  window.addEventListener('beforeunload', e => { if (st && !st.done) { e.preventDefault(); e.returnValue = ''; } });

  renderHome();
})();
