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
      timed: !arg && !$('notime').checked,   // in allenamento (e negli esercizi per argomento) ogni risposta viene corretta subito, e se sbagli puoi riprovare
      t0: Date.now(),
      // provate: le risposte sbagliate già tentate (si azzerano con "Togli risposta"); errori: quante risposte sbagliate diverse hai dato in tutto; visto: la domanda è chiusa (trovata la giusta o mostrata la soluzione), non si cambia più
      items: qs.map(q => ({ q, opts: mescola([...new Set([q.esatta, ...q.sbagliate.map(r => r.risposta)])]), ans: null, provate: [], errori: 0, visto: false }))
    };
    $('solve').hidden = st.timed;   // "Mostra soluzione" c'è solo in allenamento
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
      const esito = data && (x.visto || x.provate.length) ? (esatta(x) ? 'giusta' : 'sbagliata') : '';   // solo in allenamento: nel test a tempo non c'è correzione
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

  const ultima = () => st.cur === st.items.length - 1;

  function disegnaDomanda() {
    const it = st.items[st.cur], q = it.q, N = st.items.length;
    const fuoco = document.activeElement;   // se il pulsante che ha il cursore sparisce o si disattiva, il cursore non va perso
    rimettiConsegna();
    disegnaNumeri();
    $('kind').textContent = `Domanda ${st.cur + 1} di ${N}` +
      (st.arg ? '' : (morf(q) ? ' · Morfologia (10 punti)' : ' · Sintassi (1 punto)'));
    $('qtext').innerHTML = q.domanda;
    $('opts').innerHTML = it.opts.map((o, i) => {
      // Allenamento: le risposte sbagliate già provate in rosso e barrate; a domanda chiusa anche la giusta in verde
      const giusta = it.visto && o === q.esatta, sbagliata = it.provate.includes(o);
      const cls = ['opt', giusta && 'giusta', sbagliata && 'sbagliata', it.visto && 'bloccata'].filter(Boolean).join(' ');
      return `<label class="${cls}"><input type="radio" name="risposta" value="${i}"${it.ans === o ? ' checked' : ''}${it.visto ? ' disabled' : ''}><span>${o}</span></label>`;
    }).join('');
    disegnaAiuto();
    $('clear').disabled = it.visto || (!st.timed && it.ans == null);   // in allenamento ha senso solo se c'è una risposta da togliere
    $('solve').disabled = it.visto;
    $('prev').disabled = st.cur === 0;
    $('next').hidden = ultima();   // all'ultima domanda non c'è altro: si finisce con "Consegna"
    if (fuoco === $('next') && $('next').hidden) $('prev').focus();
    else if (fuoco === $('prev') && $('prev').disabled) $('next').focus();
    else if (fuoco === $('clear') && $('clear').disabled) $('opts').querySelector('input').focus();
  }

  // Dopo la risposta il cursore passa a "Successiva" (all'ultima domanda a "Consegna")
  function vaiAvanti() {
    (ultima() ? $('submit') : $('next')).focus();
  }

  // La domanda è chiusa: trovata la risposta giusta, o mostrata la soluzione
  function chiudi(it) {
    it.visto = true;
    disegnaDomanda();
    vaiAvanti();
  }

  // Allenamento: scegliere una risposta la corregge subito. La giusta chiude la domanda; la sbagliata diventa rossa e puoi riprovare
  function valuta(r) {
    const it = st.items[st.cur], scelta = it.opts[+r.value];
    if (it.visto || scelta === it.ans) return;
    it.ans = scelta;
    if (scelta === it.q.esatta) return chiudi(it);
    if (!it.provate.includes(scelta)) { it.provate.push(scelta); it.errori++; }
    disegnaDomanda();
    $('opts').querySelector('input:checked').focus();   // le opzioni sono state ridisegnate: il cursore resta sulla risposta scelta
  }

  // Le risposte: un solo gruppo di gestori, che guarda sempre la domanda in corso
  let freccia = false;   // con le frecce il browser sposta il segno da solo: lì si sceglie e basta, la conferma è Invio o Spazio
  $('opts').onkeydown = e => {
    freccia = e.key.startsWith('Arrow');
    if (!st.timed && (e.key === 'Enter' || e.key === ' ') && e.target.type === 'radio') { e.preventDefault(); valuta(e.target); }
  };
  $('opts').onkeyup = () => { freccia = false; };
  $('opts').onchange = e => {
    if (!st.timed) { if (!freccia) valuta(e.target); return; }
    // Test a tempo: scegliere una risposta non ridisegna le opzioni, così con le frecce della tastiera non si perde il segno
    const it = st.items[st.cur];
    it.ans = it.opts[+e.target.value];
    rimettiConsegna();
    disegnaNumeri();
  };
  $('opts').onclick = e => {
    const lab = e.target.closest('label');
    if (!st.timed && lab && e.detail > 0) valuta(lab.querySelector('input'));   // mouse o tocco, sul pallino o sul testo
  };

  // "risposta - perché è sbagliata", se c'è la spiegazione
  function motivo(x) {
    const p = perche(x);
    return p ? `<p><b>${x.ans}</b> - ${p}</p>` : '';
  }

  // La riga sotto la domanda, in allenamento: se hai sbagliato ma puoi riprovare, solo il perché di quella risposta;
  // a domanda chiusa, esatta o sbagliata con la risposta giusta e la spiegazione
  function disegnaAiuto() {
    const it = st.items[st.cur], q = it.q;
    const ko = '<span class="ko">Sbagliata.</span>';
    if (!it.visto) {
      $('aiuto').innerHTML = it.provate.length ? `<p>${ko} Riprova, oppure premi "Mostra soluzione".</p>` + motivo(it) : '';
      return;
    }
    $('aiuto').innerHTML =
      (it.ans == null ? `<p>La risposta esatta è: <b>${q.esatta}</b></p>`
        : esatta(it) ? '<p><span class="ok">Esatta!</span></p>'
        : `<p>${ko} La risposta esatta è: <b>${q.esatta}</b></p>` + motivo(it)) +
      `<blockquote><p>${q.spiegazione}</p></blockquote>`;
  }

  $('prev').onclick = () => { st.cur--; disegnaDomanda(); };
  $('next').onclick = () => { st.cur++; disegnaDomanda(); };
  $('clear').onclick = () => { const it = st.items[st.cur]; it.ans = null; it.provate = []; disegnaDomanda(); };
  $('solve').onclick = () => chiudi(st.items[st.cur]);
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
    // In allenamento si può riprovare: il punteggio conta l'ultima risposta, e qui si vede quante erano giuste al primo colpo
    const primoTentativo = st.timed ? '' : riga('Giuste al primo tentativo', `${esatte.filter(x => !x.errori).length} su ${N}`);

    if (st.arg) {
      const vuote = st.items.filter(x => x.ans == null).length;
      const pc = Math.round(esatte.length / N * 100);
      $('score').innerHTML = riga('Risposte esatte', `${esatte.length} su ${N}`) + riga('Percentuale', pc + '%') + riga('Senza risposta', vuote) + primoTentativo;
      $('verdict').textContent = giudizio(pc);
      $('verdict').className = pc >= SOGLIA_ARG ? 'ok' : 'ko';
      $('tip').textContent = 'Rileggi le spiegazioni qui sotto, poi rifai l\'esercizio: le domande cambiano ordine ogni volta.';
    } else {
      const m = esatte.filter(x => morf(x.q)).length, s = esatte.length - m;
      const nm = st.items.filter(x => morf(x.q)).length, ns = N - nm;
      const pts = massimo(esatte.map(x => x.q)), max = massimo(st.items.map(x => x.q)), ok = pts >= SOGLIA;
      $('score').innerHTML = riga('Punti', `${pts} su ${max}`) + riga('Morfologia', `${m} su ${nm}`) + riga('Sintassi', `${s} su ${ns}`) + primoTentativo;
      $('verdict').textContent = ok ? 'Soglia superata!' : 'Soglia non superata';
      $('verdict').className = ok ? 'ok' : 'ko';
      $('tip').textContent = ok
        ? (m < 8 ? 'Superata, ma con poco margine: la morfologia vale quasi tutto il punteggio, ripassa le forme che hai sbagliato.'
                 : 'Buon risultato. Rileggi comunque le spiegazioni delle domande sbagliate.')
        : `Ti servono almeno ${SOGLIA} punti: con questo sistema servono 7 risposte esatte di morfologia, oppure 6 di morfologia e 3 di sintassi. Ne hai ${m} di morfologia e ${s} di sintassi.`;
    }

    $('review').innerHTML = st.items.map(x => {
      const ok = esatta(x), na = x.ans == null;
      const tentativi = ok && x.errori ? ` (dopo ${x.errori} ${x.errori === 1 ? 'risposta sbagliata' : 'risposte sbagliate'})` : '';
      const tipo = st.arg ? NOMI[st.arg] : (morf(x.q) ? 'Morfologia' : 'Sintassi');
      return `<li>
        <p><i>${tipo}</i> &middot; <span class="${na ? 'na' : ok ? 'ok' : 'ko'}">${na ? 'Non data' : ok ? 'Esatta' : 'Sbagliata'}</span>${tentativi}</p>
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
