/* Latidia — funciones adicionales: tu día, medición guiada, «cuando lo necesite», síntomas, hallazgos,
   buscador, PIN, copias automáticas, colores y novedades.
   app.js crea este módulo con LatidiaPlus(contexto) y usa lo que devuelve. */
window.LatidiaPlus = function (c) {
  'use strict';
  const { state, DB, $, $$, esc, icon, modal, toast, confirmDlg, today, addDays, at, uid, dateKey, timeKey, fmtDate, cap, relDay, avg,
    haptic, saveSettings, emptyState } = c;
  const reload = async () => { await c.load(); c.render(); };
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

  // ======================================================
  //  TU DÍA: tres anillos (dosis, presión y agua)
  // ======================================================
  function ring(pct, color, ic, value, label, done, aria) {
    const r = 30, len = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
    return `<div class="ring ${done ? 'done' : ''}" role="img" aria-label="${aria || label}: ${value}">
      <div class="ring-g"><svg viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r="${r}" fill="none" stroke="var(--ring-track)" stroke-width="8"/>
        ${p ? `<circle cx="38" cy="38" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(len * p).toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90 38 38)"/>` : ''}</svg>
        <span style="color:${color}">${icon(done ? 'check' : ic)}</span></div>
      <b class="num">${value}</b><small>${label}</small></div>`;
  }
  function dayCard() {
    const d = today(), im = c.intakeMap();
    const doses = c.dosesForDate(state.meds, d), taken = doses.filter(x => im.get(x.key)?.status === 'taken').length;
    const bpGoal = Math.max(1, (state.settings.bpTimes || []).length);
    const bp = state.vitals.filter(v => v.date === d && v.sys).length;
    const { min } = c.waterGoal(), water = c.waterSum(d);
    const list = [
      doses.length ? ring(taken / doses.length, 'var(--primary)', 'pill', `${taken}/${doses.length}`, 'Dosis', taken === doses.length) : '',
      ring(bp / bpGoal, 'var(--sys)', 'heart', `${bp}/${bpGoal}`, 'Presión', bp >= bpGoal),
      ring(water / min, '#0ea5e9', 'droplet', c.liters(water), `de ${c.liters(min)}`, water >= min, 'Agua')
    ].filter(Boolean);
    return `<div class="card day-card"><div class="rings">${list.join('')}</div></div>`;
  }

  // ======================================================
  //  MEDICIÓN GUIADA DE PRESIÓN
  // ======================================================
  let guideTimer = null, wake = null, audio = null;
  function beep() {
    haptic([60, 80, 60]);
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 660; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.0001, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.7);
      o.start(); o.stop(audio.currentTime + 0.75);
    } catch (_) {}
  }
  function stopGuide() {
    clearInterval(guideTimer); guideTimer = null;
    if (wake) { wake.release().catch(() => {}); wake = null; }
  }
  function guidedBP() {
    const reads = [];
    let stage = 'prep';
    modal({
      title: 'Medición guiada', submit: 'Estoy listo', cancel: 'Cancelar',
      body: '<div id="guide" class="guide"></div>',
      onOpen: f => {
        const box = $('#guide', f), btn = $('.modal-foot [type=submit]', f);
        const countdown = (secs, title, text, next) => {
          const end = Date.now() + secs * 1000;
          const draw = () => {
            const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)), r = 54, len = 2 * Math.PI * r;
            box.innerHTML = `<h3>${title}</h3><div class="guide-clock"><svg viewBox="0 0 124 124" aria-hidden="true"><circle cx="62" cy="62" r="${r}" fill="none" stroke="var(--ring-track)" stroke-width="9"/>
              <circle cx="62" cy="62" r="${r}" fill="none" stroke="var(--primary)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(len * left / secs).toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90 62 62)"/></svg>
              <b class="num" role="timer">${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b></div><p class="muted">${text}</p>`;
            if (!left) { clearInterval(guideTimer); beep(); next(); }
          };
          clearInterval(guideTimer); guideTimer = setInterval(draw, 250); draw();
          btn.textContent = 'Saltar espera';
          f._next = () => { clearInterval(guideTimer); next(); };
        };
        const prep = () => {
          box.innerHTML = `<p>Una buena técnica evita lecturas falsamente altas. Antes de empezar:</p>
            <ul class="guide-list"><li>${icon('check')} Espera 30 minutos después de café, comida, cigarro o ejercicio</li><li>${icon('check')} Ve al baño si lo necesitas</li>
            <li>${icon('check')} Siéntate con la espalda recargada y los pies en el piso, sin cruzar las piernas</li>
            <li>${icon('check')} Brazo descubierto, apoyado a la altura del corazón</li><li>${icon('check')} No hables durante la medición</li></ul>`;
          btn.textContent = 'Estoy listo';
          f._next = () => countdown(300, 'Descansa 5 minutos', 'Respira tranquilo. Te aviso cuando sea momento de medir.', () => reading(1));
        };
        const reading = n => {
          stage = 'read';
          box.innerHTML = `<h3>Lectura ${n} de 2</h3><p class="muted">Inicia tu baumanómetro y escribe el resultado.</p>
            <div class="fields" style="grid-template-columns:repeat(3,1fr)">
              <label class="field"><span style="color:var(--sys)">Sistólica</span><input class="big" type="number" inputmode="numeric" name="gsys" min="50" max="300" placeholder="120"></label>
              <label class="field"><span style="color:var(--dia)">Diastólica</span><input class="big" type="number" inputmode="numeric" name="gdia" min="30" max="200" placeholder="80"></label>
              <label class="field"><span style="color:var(--pulse)">Pulso</span><input class="big" type="number" inputmode="numeric" name="gpulse" min="20" max="250" placeholder="70"></label></div>
            ${reads.length ? `<p class="small muted">Lectura 1: <b>${reads[0].sys}/${reads[0].dia}</b></p>` : ''}`;
          btn.textContent = n === 1 ? 'Siguiente' : 'Terminar';
          f.gsys.focus();
          f._next = () => {
            const o = { sys: +f.gsys.value, dia: +f.gdia.value, pulse: +f.gpulse.value || null };
            if (!(o.sys >= 50 && o.sys <= 300 && o.dia >= 30 && o.dia <= 200 && o.sys > o.dia)) { toast('Revisa los valores: la sistólica es el número mayor'); return; }
            reads.push(o);
            if (n === 1) { stage = 'wait'; countdown(60, 'Espera 1 minuto', 'Quédate en la misma posición, con el brazo relajado.', () => reading(2)); } else finish();
          };
        };
        const finish = () => {
          stage = 'done'; stopGuide();
          $('#modal').close();
          const now = new Date();
          setTimeout(() => c.vitalForm({ date: dateKey(now), time: timeKey(now), readings: reads.slice(), position: 'Sentado' }), 0);
        };
        prep();
        if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { if (stage === 'done' || !$('#modal').open) w.release(); else wake = w; }).catch(() => {});
        const dlg = $('#modal');
        dlg.addEventListener('close', function off() { if (dlg.open && stage !== 'done') return; dlg.removeEventListener('close', off); stopGuide(); });
      },
      onSubmit: f => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {} f._next(); return false; }
    });
  }

  // ======================================================
  //  MEDICAMENTOS «SOLO CUANDO LO NECESITE»
  // ======================================================
  const prnMeds = () => state.meds.filter(m => c.isPRN(m) && m.active !== false && (!m.end || m.end >= today()));
  const prnTimes = m => state.intakes.filter(i => i.medId === m.id && i.status === 'taken').map(i => at(i.date, i.time)).sort((a, b) => b - a);
  function prnStatus(m) {
    const list = prnTimes(m), now = Date.now(), last = list[0] || null;
    const in24 = list.filter(t => now - t < 86400000 && t <= now + 60000).length;
    const wait = last && +m.prnHours ? Math.ceil((+last + m.prnHours * 3600000 - now) / 60000) : 0;
    return { last, in24, wait: Math.max(0, wait), full: !!(+m.prnMax && in24 >= +m.prnMax) };
  }
  const dur = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
  function ago(t) {
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    return m < 1 ? 'hace un momento' : m < 2880 ? 'hace ' + (m < 60 ? dur(m) : Math.round(m / 60) + ' h') : `${relDay(dateKey(t)).toLowerCase()}`;
  }
  function prnRow(m, inModal) {
    const st = prnStatus(m), warn = st.wait > 0 || st.full;
    const txt = [st.last ? `Última: ${ago(st.last)}` : 'Sin tomas registradas', st.in24 ? `${st.in24} en 24 h${+m.prnMax ? ` (máx. ${m.prnMax})` : ''}` : ''].filter(Boolean).join(' · ');
    return `<div class="item">${c.medIc(m)}<div class="item-body"><div class="item-title">${esc(m.name)}</div>
      <div class="item-sub">${esc(c.doseLabel(m))}</div><div class="item-sub">${txt}</div>
      ${warn ? `<div class="item-sub" style="color:var(--warn)">${st.full ? 'Llegaste al máximo de 24 h' : `Espera ${dur(st.wait)} más`}</div>` : ''}</div>
      <button type="button" class="btn small ${warn ? 'ghost' : ''}" ${inModal ? `data-prn="${m.id}"` : `data-act="prn-take" data-id="${m.id}"`}>${icon('check')} Tomé</button></div>`;
  }
  function prnCard() {
    const list = prnMeds();
    if (!list.length) return '';
    return `<div class="card"><div class="card-head"><h3>${icon('clock')} Cuando lo necesite</h3></div><div class="list">${list.map(m => prnRow(m)).join('')}</div></div>`;
  }
  async function takePRN(m) {
    const st = prnStatus(m);
    if (st.wait || st.full) {
      const why = st.full ? `Ya registraste <b>${st.in24}</b> en las últimas 24 horas y tu máximo es <b>${esc(m.prnMax)}</b>.`
        : `La última fue ${ago(st.last)} y debes esperar <b>${esc(m.prnHours)} h</b> entre tomas (faltan ${dur(st.wait)}).`;
      if (!(await confirmDlg('Antes de registrar', `${why}<br><br>Si aún no la tomas, consulta a tu médico o farmacéutico. ¿Registrar de todos modos?`, 'Registrar'))) return;
    }
    const now = new Date(), ds = dateKey(now), t = timeKey(now), id = `${m.id}|${ds}|${t}`;
    if (state.intakes.some(i => i.id === id)) { toast('Ya registraste esa toma'); return; }
    await DB.put('intakes', { id, medId: m.id, date: ds, time: t, status: 'taken', at: now.toISOString(), prn: true });
    await reload();
    toast(`${m.name}: registrada a las ${t}`, 'check', { label: 'Deshacer', fn: async () => { await DB.del('intakes', id); await reload(); } });
  }
  const prnUse = (from, to) => state.medsAll.map(m => {
    const l = state.intakes.filter(i => i.prn && i.medId === m.id && i.status === 'taken' && i.date >= from && i.date <= to);
    return { med: m, n: l.length, days: new Set(l.map(i => i.date)).size, last: l.map(i => i.date).sort().pop() };
  }).filter(x => x.n);

  // ======================================================
  //  SÍNTOMAS
  // ======================================================
  const SYMPTOMS = ['Dolor de cabeza', 'Mareo', 'Visión borrosa', 'Zumbido de oídos', 'Palpitaciones', 'Hinchazón de pies', 'Cansancio', 'Tos seca', 'Náusea', 'Dolor de pecho', 'Falta de aire', 'Debilidad de un lado'];
  const RED = ['Dolor de pecho', 'Falta de aire', 'Debilidad de un lado', 'Visión borrosa'];
  const LEVEL = { 1: ['Leve', 'var(--ok)'], 2: ['Moderado', 'var(--warn)'], 3: ['Fuerte', 'var(--danger)'] };
  const symptoms = (from, to) => state.habits.filter(h => h.type === 'symptom' && (!from || h.date >= from) && (!to || h.date <= to)).sort((a, b) => b.at.localeCompare(a.at));
  function symptomForm(h) {
    const now = new Date();
    h = h || { date: dateKey(now), at: dateKey(now) + 'T' + timeKey(now), value: 1, name: '' };
    const known = SYMPTOMS.includes(h.name);
    modal({
      title: h.id ? 'Editar síntoma' : 'Registrar síntoma',
      body: `<div class="field"><span>¿Qué sentiste?</span><div class="tagpick">${SYMPTOMS.map(s => `<label><input type="radio" name="sym" value="${s}" ${h.name === s ? 'checked' : ''}><span>${s}</span></label>`).join('')}</div></div>
        <label class="field"><span>Otro</span><input name="other" maxlength="60" value="${known ? '' : esc(h.name)}" placeholder="Escríbelo si no está en la lista"></label>
        <div class="field"><span>Intensidad</span><div class="tagpick">${[1, 2, 3].map(n => `<label><input type="radio" name="lvl" value="${n}" ${+h.value === n ? 'checked' : ''}><span>${LEVEL[n][0]}</span></label>`).join('')}</div></div>
        <div class="fields"><label class="field"><span>Fecha</span><input type="date" name="date" max="${today()}" value="${h.date}" required></label>
          <label class="field"><span>Hora</span><input type="time" name="time" value="${h.at.slice(11, 16)}" required></label></div>
        <label class="field"><span>Nota (opcional)</span><textarea name="note" rows="2" maxlength="300" placeholder="Ej. al levantarme rápido, duró 10 minutos…">${esc(h.note)}</textarea></label>`,
      onOpen: f => {
        f.other.addEventListener('input', () => { if (f.other.value.trim()) $$('input[name=sym]', f).forEach(r => { r.checked = false; }); });
        $$('input[name=sym]', f).forEach(r => r.addEventListener('change', () => { f.other.value = ''; }));
      },
      onSubmit: async f => {
        if (!f.reportValidity()) return false;
        const name = f.other.value.trim() || ($('input[name=sym]:checked', f) || {}).value;
        if (!name) { toast('Elige o escribe el síntoma'); return false; }
        const rec = { id: h.id || uid(), type: 'symptom', name, value: +($('input[name=lvl]:checked', f) || { value: 1 }).value, date: f.date.value, at: f.date.value + 'T' + f.time.value, note: f.note.value.trim() };
        await DB.put('habits', rec);
        await reload(); toast('Síntoma guardado', 'check');
        if (RED.includes(name) && rec.date === today() && !h.id) setTimeout(() => redFlag(name), 350);
      }
    });
  }
  function redFlag(name) {
    modal({
      title: 'Atención', submit: 'Medir mi presión', cancel: 'Cerrar',
      body: `<p><b>${esc(name)}</b> puede ser señal de una urgencia.</p>
        <p class="small">Si es intenso, apareció de repente o se acompaña de presión muy alta, sudor frío, confusión o dificultad para hablar, <b>llama al 911</b> o acude a urgencias ahora mismo. No esperes a que se quite.</p>
        <a class="btn danger block" href="tel:911">${icon('phone')} Llamar al 911</a>
        ${state.settings.emPhone ? `<a class="btn outline block" href="tel:${esc(String(state.settings.emPhone).replace(/[^\d+]/g, ''))}">${icon('phone')} Llamar a ${esc(state.settings.emName || 'mi contacto de emergencia')}</a>` : ''}`,
      onSubmit: () => { setTimeout(() => c.vitalForm(), 0); }
    });
  }
  function symptomsCard() {
    const list = symptoms(addDays(today(), -60)).slice(0, 5);
    return `<div class="card"><div class="card-head"><h3>${icon('chat')} Síntomas</h3><button class="btn ghost small" data-act="symptom-new">${icon('plus')} Registrar</button></div>
      ${list.length ? `<div class="list">${list.map(h => `<div class="item" style="padding:8px 0"><div class="bp-bar" style="background:${(LEVEL[h.value] || LEVEL[1])[1]}"></div>
        <div class="item-body"><div class="item-title" style="font-weight:500">${esc(h.name)}</div><div class="item-sub">${relDay(h.date)} ${h.at.slice(11, 16)} · ${(LEVEL[h.value] || LEVEL[1])[0]}</div>${h.note ? `<div class="item-sub">${esc(h.note)}</div>` : ''}</div>
        <button class="icon-btn" data-act="symptom-edit" data-id="${h.id}" aria-label="Editar">${icon('edit')}</button><button class="icon-btn danger" data-act="symptom-del" data-id="${h.id}" aria-label="Eliminar">${icon('trash')}</button></div>`).join('')}</div>`
        : '<div class="small muted">Anota mareos, dolor de cabeza, hinchazón… Se incluyen en el resumen para tu consulta.</div>'}</div>`;
  }
  // Agrupados: "Mareo: 3 veces (la última el 12 dic)"
  function symptomSummary(from, to) {
    const map = new Map();
    for (const h of symptoms(from, to)) { const x = map.get(h.name) || { name: h.name, n: 0, max: 0, last: h.date }; x.n++; x.max = Math.max(x.max, +h.value || 1); map.set(h.name, x); }
    return [...map.values()].sort((a, b) => b.n - a.n).map(x => `${x.name}: ${plural(x.n, 'vez', 'veces')}, ${LEVEL[x.max][0].toLowerCase()} (última: ${fmtDate(x.last, { day: 'numeric', month: 'short' })})`);
  }

  // ======================================================
  //  LO QUE DICEN TUS DATOS
  // ======================================================
  function insights() {
    const out = [], d = today();
    const bp = state.vitals.filter(v => v.sys && v.dia);
    const mean = l => ({ n: l.length, sys: avg(l.map(v => v.sys)), dia: avg(l.map(v => v.dia)) });
    const a = mean(bp.filter(v => v.date > addDays(d, -14))), b = mean(bp.filter(v => v.date > addDays(d, -28) && v.date <= addDays(d, -14)));
    if (a.n >= 4 && b.n >= 4) {
      const k = a.sys - b.sys;
      if (Math.abs(k) >= 3) out.push({ ic: 'trend', color: k > 0 ? 'var(--danger)' : 'var(--ok)', t: `Tu presión ${k > 0 ? 'subió' : 'bajó'} ${Math.abs(k)} mmHg`, s: `Promedio de ${a.sys}/${a.dia} en los últimos 14 días; antes era ${b.sys}/${b.dia}.` });
      else out.push({ ic: 'trend', color: 'var(--primary)', t: 'Tu presión se mantiene estable', s: `Promedio de ${a.sys}/${a.dia} en los últimos 14 días; antes ${b.sys}/${b.dia}.` });
    }
    const days = Array.from({ length: 60 }, (_, i) => addDays(d, -i - 1)), full = [], miss = [];
    for (const ds of days) {
      const day = bp.filter(v => v.date === ds);
      if (!day.length) continue;
      const ok = c.medsDayOk(ds);
      if (ok != null) (ok ? full : miss).push(mean(day));
    }
    if (full.length >= 4 && miss.length >= 4) {
      const f = mean(full), m = mean(miss), k = m.sys - f.sys;
      if (Math.abs(k) >= 3) out.push({ ic: 'pill', color: k > 0 ? 'var(--warn)' : 'var(--primary)', t: k > 0 ? 'Tomar todas tus dosis coincide con mejor presión' : 'Tu presión no fue más baja los días con todas tus dosis',
        s: `${f.sys}/${f.dia} los días con todas tus dosis (${f.n}) y ${m.sys}/${m.dia} cuando faltó alguna (${m.n}).` });
    }
    const slots = new Map(), im = c.intakeMap();
    for (let i = 1; i <= 30; i++) for (const x of c.dosesForDate(state.meds, addDays(d, -i))) {
      const k = x.med.id + x.time, o = slots.get(k) || { med: x.med, time: x.time, n: 0, miss: 0 };
      o.n++; if (im.get(x.key)?.status !== 'taken') o.miss++;
      slots.set(k, o);
    }
    const worst = [...slots.values()].filter(o => o.n >= 7 && o.miss >= 3).sort((x, y) => y.miss / y.n - x.miss / x.n)[0];
    if (worst) out.push({ ic: 'clock', color: 'var(--warn)', t: `La que más se te pasa: ${worst.med.name} de las ${worst.time}`, s: `Sin marcar como tomada ${worst.miss} de ${worst.n} veces en 30 días. ¿Te acomodaría otro horario? Pregúntale a tu médico.` });
    const l60 = bp.filter(v => v.date > addDays(d, -60)), we = mean(l60.filter(v => [0, 6].includes(at(v.date).getDay()))), wd = mean(l60.filter(v => ![0, 6].includes(at(v.date).getDay())));
    if (we.n >= 5 && wd.n >= 8 && Math.abs(we.sys - wd.sys) >= 5) out.push({ ic: 'calendar', color: 'var(--primary)', t: `Más alta ${we.sys > wd.sys ? 'en fin de semana' : 'entre semana'}`, s: `Fin de semana ${we.sys}/${we.dia}; entre semana ${wd.sys}/${wd.dia}.` });
    const g = state.settings.bpGoal, m30 = bp.filter(v => v.date > addDays(d, -30));
    if (g && m30.length >= 5) { const p = Math.round(m30.filter(v => v.sys < g.sys && v.dia < g.dia).length * 100 / m30.length); out.push({ ic: 'check', color: p >= 70 ? 'var(--ok)' : 'var(--warn)', t: `${p}% de tus tomas dentro de tu meta`, s: `Meta menor a ${g.sys}/${g.dia}, últimos 30 días (${m30.length} tomas).` }); }
    return out;
  }
  function insightsCard() {
    const l = insights();
    return `<div class="card"><div class="card-head"><h3>${icon('eye')} Lo que dicen tus datos</h3></div>
      ${l.length ? `<div class="list">${l.map(x => `<div class="item"><div class="item-ic" style="background:color-mix(in srgb, ${x.color} 15%, transparent);color:${x.color}">${icon(x.ic)}</div>
        <div class="item-body"><div class="item-title" style="white-space:normal">${esc(x.t)}</div><div class="item-sub">${esc(x.s)}</div></div></div>`).join('')}</div>
        <p class="small muted" style="margin:10px 0 0">Son coincidencias en tus registros, no un diagnóstico. No cambies tus medicamentos sin tu médico.</p>`
        : '<div class="small muted">Con unas dos semanas de tomas verás aquí tendencias y coincidencias útiles.</div>'}</div>`;
  }

  // ======================================================
  //  BUSCADOR
  // ======================================================
  const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function searchAll(q) {
    const t = norm(q).trim();
    if (t.length < 2) return [];
    const has = (...x) => norm(x.filter(Boolean).join(' ')).includes(t), out = [];
    const day = (d, y) => fmtDate(d, { day: 'numeric', month: 'short', year: y === false ? undefined : 'numeric' });
    const add = (group, ic, title, sub, go) => out.push({ group, ic, title, sub, go });
    for (const r of c.ROUTES) if (r.id !== 'mas' && has(r.label, r.title, r.sub)) add('Ir a', r.icon, r.title, r.sub || '', () => { location.hash = '#/' + r.id; });
    for (const [k, title, sub, act] of TASKS) if (has(title, sub, k)) add('Hacer', 'plus', title, sub, act);
    for (const m of state.medsAll) if (has(m.name, m.notes, m.look && m.look.brand)) add('Medicamentos', 'pill', m.name, [c.doseLabel(m), m.deleted && 'anterior'].filter(Boolean).join(' · '), () => m.deleted ? archived() : c.medForm(m));
    for (const a of state.appts.slice().reverse()) if (has(a.title, a.doctor, a.place, a.notes, a.outcome)) add('Citas y exámenes', 'calendar', a.title, [day(a.date), a.outcome || a.place].filter(Boolean).join(' · '), () => c.apptForm(a));
    for (const l of state.labs) for (const it of l.items || []) if (has(it.name)) add('Análisis', 'flask', `${it.name}: ${it.value} ${it.unit || ''}`, day(l.date), () => c.labView(l));
    for (const v of state.vitals) if (has(v.notes)) add('Notas de presión', 'heart', v.notes, `${v.sys ? v.sys + '/' + v.dia + ' · ' : ''}${day(v.date)} ${v.time}`, () => c.vitalForm(v));
    for (const h of symptoms()) if (has(h.name, h.note)) add('Síntomas', 'chat', h.name, [day(h.date), h.note].filter(Boolean).join(' · '), () => symptomForm(h));
    for (const x of state.settings.questions || []) if (has(x.text)) add('Preguntas', 'chat', x.text, x.done ? 'Resuelta' : 'Pendiente', () => { location.hash = '#/resumen'; });
    return out;
  }
  const TASKS = [
    ['presion baumanometro', 'Registrar presión', 'Nueva toma', () => c.vitalForm()], ['medir', 'Medición guiada', 'Con descanso y dos lecturas', () => guidedBP()],
    ['pastilla', 'Agregar medicamento', 'Con la biblioteca', () => c.medForm()], ['doctor consulta', 'Agendar cita o examen', 'Con recordatorio', () => c.apptForm(null, today())],
    ['malestar', 'Registrar síntoma', 'Mareo, dolor de cabeza…', () => symptomForm()], ['nombre alergias curp nss sangre', 'Editar datos del paciente', 'Aparecen en los reportes', () => c.fichaForm()],
    ['tema color oscuro letra tamano', 'Apariencia', 'Colores, estilo y tamaño del texto', () => { location.hash = '#/ajustes'; }]
  ];
  function search() {
    let list = [];
    modal({
      title: 'Buscar', submit: 'Cerrar', cancel: null,
      body: `<input type="search" name="q" placeholder="Medicamento, cita, análisis, síntoma…" autocomplete="off" aria-label="Buscar"><div id="found" class="found"><div class="small muted">Escribe al menos 2 letras.</div></div>`,
      onOpen: f => {
        const box = $('#found', f);
        f.q.addEventListener('input', () => {
          const all = searchAll(f.q.value), per = {};
          list = all.filter(x => (per[x.group] = (per[x.group] || 0) + 1) <= 8);
          let g = '';
          box.innerHTML = f.q.value.trim().length < 2 ? '<div class="small muted">Escribe al menos 2 letras.</div>' : list.length ? list.map((x, i) => {
            const head = x.group !== g ? `<div class="lib-group">${x.group}</div>` : ''; g = x.group;
            return `${head}<button type="button" class="lib-item" data-f="${i}"><span class="lib-ic">${icon(x.ic)}</span><span class="item-body"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span></button>`;
          }).join('') : '<div class="small muted">Sin resultados.</div>';
        });
        f.q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = $('[data-f]', box); if (b) b.click(); } });
        box.addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { const x = list[+b.dataset.f]; $('#modal').close(); setTimeout(x.go, 0); } });
        f.q.focus();
      },
      onSubmit: () => {}
    });
  }

  // ======================================================
  //  MEDICAMENTOS ANTERIORES (archivados al eliminar)
  // ======================================================
  const oldMeds = () => state.medsAll.filter(m => m.deleted).sort((a, b) => b.deleted.localeCompare(a.deleted));
  async function archiveMed(m) {
    if (!(await confirmDlg('Quitar medicamento', `<b>${esc(m.name)}</b> dejará de aparecer y de avisarte. Su historial se conserva en «Medicamentos anteriores» y podrás restaurarlo.`, 'Quitar'))) return;
    await DB.put('meds', Object.assign({}, m, { deleted: today() }));
    await reload();
    toast(`${m.name}: quitado`, 'trash', { label: 'Deshacer', fn: () => restoreMed(m) });
  }
  async function restoreMed(m) {
    const r = Object.assign({}, m); delete r.deleted;
    // Los días que estuvo archivado no cuentan como olvidos
    if (m.deleted && m.deleted < today()) {
      const off = Object.assign({}, r, { active: false });
      off.versions = window.MS.nextVersions(r, off, m.deleted);
      r.versions = window.MS.nextVersions(off, r, today());
    }
    await DB.put('meds', r); await reload();
  }
  function archived() {
    modal({
      title: 'Medicamentos anteriores', submit: 'Cerrar', cancel: null,
      body: oldMeds().length ? `<div class="list">${oldMeds().map(m => `<div class="item">${c.medIc(m)}<div class="item-body"><div class="item-title">${esc(m.name)}</div>
          <div class="item-sub">${esc(c.doseLabel(m))}</div><div class="item-sub">Hasta el ${fmtDate(m.deleted, { day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
          <button type="button" class="btn ghost small" data-back="${m.id}">Restaurar</button><button type="button" class="icon-btn danger" data-kill="${m.id}" aria-label="Eliminar definitivamente">${icon('trash')}</button></div>`).join('')}</div>`
        : '<div class="small muted">No hay medicamentos anteriores.</div>',
      onOpen: f => f.addEventListener('click', async e => {
        const b = e.target.closest('[data-back]'), k = e.target.closest('[data-kill]');
        if (!b && !k) return;
        const m = state.medsAll.find(x => x.id === (b ? b.dataset.back : k.dataset.kill));
        $('#modal').close();
        if (b) { await restoreMed(m); toast(`${m.name}: restaurado`, 'check'); return; }
        setTimeout(async () => {
          if (await confirmDlg('Eliminar definitivamente', `Se eliminará <b>${esc(m.name)}</b> y ya no contará en tus reportes anteriores. No se puede deshacer.`)) { await DB.del('meds', m.id); await reload(); toast('Eliminado'); }
        }, 0);
      }),
      onSubmit: () => {}
    });
  }

  // ======================================================
  //  COPIAS AUTOMÁTICAS
  // ======================================================
  async function autoCopy() {
    try {
      const l = await DB.all('copias'), last = l.reduce((t, x) => Math.max(t, x.id), 0);
      if (dateKey(new Date(last)) !== today()) await DB.snapshot('auto');
    } catch (e) { console.warn('copia', e); }
  }
  async function copies() {
    const l = (await DB.all('copias')).sort((a, b) => b.id - a.id);
    const why = { auto: 'Automática', import: 'Antes de importar', wipe: 'Antes de borrar todo', restore: 'Antes de restaurar' };
    modal({
      title: 'Copias automáticas', submit: 'Cerrar', cancel: null,
      body: `<p class="small muted" style="margin:0">Latidia guarda una copia al día en este dispositivo (las últimas 7). Se borran al cerrar sesión.</p>
        ${l.length ? `<div class="list">${l.map(x => { const t = new Date(x.at); return `<div class="item"><div class="item-body"><div class="item-title">${cap(fmtDate(dateKey(t), { weekday: 'long', day: 'numeric', month: 'short' }))}, ${timeKey(t)}</div>
          <div class="item-sub">${why[x.reason] || 'Copia'} · ${plural(x.n, 'registro', 'registros')}</div></div><button type="button" class="btn ghost small" data-copy="${x.id}">Restaurar</button></div>`; }).join('')}</div>` : '<div class="small muted">Aún no hay copias.</div>'}`,
      onOpen: f => f.addEventListener('click', e => {
        const b = e.target.closest('[data-copy]');
        if (!b) return;
        const x = l.find(y => y.id === +b.dataset.copy);
        $('#modal').close();
        setTimeout(async () => {
          if (!(await confirmDlg('Restaurar copia', `Tus datos volverán a como estaban ese día (${plural(x.n, 'registro', 'registros')})${window.Cloud.user ? ' en <b>todos tus dispositivos</b>' : ''}. Antes guardo una copia de lo actual.`, 'Restaurar'))) return;
          await DB.snapshot('restore'); await DB.importAll(x.data); await reload(); toast('Copia restaurada', 'check');
        }, 0);
      }),
      onSubmit: () => {}
    });
  }

  // ======================================================
  //  PIN (pantalla de privacidad en este dispositivo)
  // ======================================================
  const PIN_KEY = 'ms-pin';
  const pinGet = () => { try { return JSON.parse(localStorage.getItem(PIN_KEY)); } catch (_) { return null; } };
  const hashPin = async (pin, salt) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin))), x => x.toString(16).padStart(2, '0')).join('');
  let lockDlg = null, hiddenAt = 0;
  function pinPad(dlg, title, sub, onDone, foot) {
    let v = '';
    dlg.innerHTML = `<div class="lock"><span class="brand-logo">${c.LOGO}</span><h2>${title}</h2><p class="muted small" id="pinSub">${sub}</p>
      <div class="pin-dots" aria-hidden="true">${'<i></i>'.repeat(4)}</div>
      <div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, 'x'].map(k => k === '' ? '<span></span>' : `<button type="button" data-k="${k}" aria-label="${k === 'x' ? 'Borrar' : k}">${k === 'x' ? icon('left') : k}</button>`).join('')}</div>${foot || ''}</div>`;
    const dots = () => $$('.pin-dots i', dlg).forEach((d, i) => d.classList.toggle('on', i < v.length));
    const press = async k => {
      if (dlg._busy) return;
      if (k === 'x') v = v.slice(0, -1); else if (v.length < 4) v += k;
      dots();
      if (v.length === 4) { const pin = v; dlg._busy = true; await new Promise(r => setTimeout(r, 120)); v = ''; await onDone(pin, m => { $('#pinSub', dlg).textContent = m; $('.lock', dlg).classList.add('shake'); setTimeout(() => $('.lock', dlg)?.classList.remove('shake'), 400); }); dlg._busy = false; dots(); }
    };
    dlg.onclick = e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); };
    dlg.onkeydown = e => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('x'); };
  }
  function newDialog() {
    const d = document.createElement('dialog');
    d.className = 'lock-dlg'; document.body.appendChild(d); d.showModal();
    return d;
  }
  function lock() {
    const p = pinGet();
    if (!p || lockDlg) return Promise.resolve();
    lockDlg = newDialog();
    lockDlg.addEventListener('cancel', e => e.preventDefault());
    lockDlg.addEventListener('close', () => { if (lockDlg && !lockDlg._ok) lockDlg.showModal(); }); // Esc repetido no lo cierra
    return new Promise(res => {
      let bad = 0;
      const open = () => { lockDlg._ok = true; lockDlg.close(); lockDlg.remove(); lockDlg = null; res(); };
      pinPad(lockDlg, 'Latidia', 'Escribe tu PIN', async (pin, fail) => {
        if (await hashPin(pin, p.salt) === p.hash) return open();
        haptic([40, 40, 40]);
        if (++bad % 5) return fail('PIN incorrecto');
        fail('Demasiados intentos. Espera 30 segundos.');
        await new Promise(r => setTimeout(r, 30000));
        const sub = $('#pinSub', lockDlg); if (sub) sub.textContent = 'Escribe tu PIN';
      }, window.Cloud.user ? '<button type="button" class="link-btn" data-forgot>Olvidé mi PIN</button>' : '');
      const fg = $('[data-forgot]', lockDlg);
      if (fg) fg.onclick = async () => {
        if (!fg.dataset.armed) { fg.dataset.armed = '1'; fg.textContent = 'Se cerrará tu sesión y entrarás con tu cuenta. Toca otra vez para continuar.'; return; }
        fg.disabled = true;
        try { localStorage.removeItem(PIN_KEY); } catch (_) {}
        await c.pushUnsubscribe(); await window.Cloud.signOut(); location.reload();
      };
    });
  }
  function setPin() {
    const d = newDialog();
    const close = () => { d.close(); d.remove(); c.render(); };
    const foot = '<button type="button" class="link-btn" data-x>Cancelar</button>';
    const wire = () => { $('[data-x]', d).onclick = close; };
    d.addEventListener('cancel', e => { e.preventDefault(); close(); });
    const first = msg => {
      pinPad(d, 'Crea tu PIN', msg || 'Elige 4 dígitos', async pin => {
        pinPad(d, 'Confirma tu PIN', 'Escríbelo otra vez', async again => {
          if (again !== pin) return first('No coincidieron. Elige 4 dígitos.');
          const salt = uid() + uid();
          localStorage.setItem(PIN_KEY, JSON.stringify({ salt, hash: await hashPin(pin, salt) }));
          close(); toast('PIN activado en este dispositivo', 'lock');
        }, foot); wire();
      }, foot); wire();
    };
    first();
  }
  async function removePin() {
    await lock(); // pide el PIN actual
    localStorage.removeItem(PIN_KEY); c.render(); toast('PIN desactivado', 'check');
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 60000 && c.isStarted() && pinGet()) lock();
  });

  // ======================================================
  //  COLORES
  // ======================================================
  const ACCENTS = { azul: ['Azul océano', '#1d4ed8'], turquesa: ['Turquesa', '#0f766e'], verde: ['Verde', '#047857'], morado: ['Morado', '#6d28d9'], rosa: ['Rosa', '#be185d'], naranja: ['Naranja', '#c2410c'] };
  function applyAccent() {
    const a = state.settings.accent, on = ACCENTS[a] && a !== 'azul';
    if (on) document.documentElement.dataset.accent = a; else delete document.documentElement.dataset.accent;
    try { on ? localStorage.setItem('ms-accent', a) : localStorage.removeItem('ms-accent'); } catch (_) {}
  }
  const accentRGB = () => { const h = (ACCENTS[state.settings.accent] || ACCENTS.azul)[1]; return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const accentPicker = () => `<div class="small muted" style="margin:14px 0 6px">Color</div><div class="swatches">${Object.entries(ACCENTS).map(([k, [l, h]]) =>
    `<button type="button" class="accent ${(state.settings.accent || 'azul') === k ? 'on' : ''}" data-act="accent" data-v="${k}" title="${l}" aria-label="${l}" aria-pressed="${(state.settings.accent || 'azul') === k}" style="--c:${h}"></button>`).join('')}</div>`;

  // ======================================================
  //  AJUSTES: privacidad y copias
  // ======================================================
  const privacyCard = () => `<div class="card"><div class="card-head"><h3>${icon('lock')} Privacidad</h3>${pinGet() ? '<span class="chip" style="color:var(--ok)">PIN activo</span>' : ''}</div>
    <p class="small muted" style="margin-top:0">Pide un PIN de 4 dígitos al abrir Latidia en este dispositivo o al volver después de 1 minuto. Es para que nadie curiosee; la protección principal es el bloqueo de tu teléfono.</p>
    ${pinGet() ? `<div class="row"><button class="btn outline" data-act="pin-set">Cambiar PIN</button><button class="btn ghost" data-act="pin-off">Quitar PIN</button></div>` : `<button class="btn outline" data-act="pin-set">${icon('lock')} Activar PIN</button>`}</div>`;
  function backupNote() {
    let t = 0; try { t = +localStorage.getItem('ms-backup') || 0; } catch (_) {}
    const days = t ? Math.floor((Date.now() - t) / 86400000) : null;
    return `<p class="small" style="margin:0 0 10px;color:${days == null || days > 30 ? 'var(--warn)' : 'var(--muted)'}">${days == null ? 'Aún no has exportado un respaldo desde este dispositivo.' : days ? `Último respaldo exportado hace ${plural(days, 'día', 'días')}.` : 'Exportaste un respaldo hoy.'}${days == null || days > 30 ? ' Te recomiendo uno al mes, guardado fuera de la app.' : ''}</p>`;
  }

  // ======================================================
  //  NOVEDADES
  // ======================================================
  const NEWS_ID = '2026-12';
  const NEWS = [
    ['heart', 'Medición guiada', 'Te lleva paso a paso: postura, 5 minutos de descanso y dos lecturas. Está en el botón +.'],
    ['clock', 'Medicamentos «cuando lo necesite»', 'Para paracetamol y similares: registra cada toma y te avisa si es muy pronto o llegaste al máximo.'],
    ['chat', 'Síntomas', 'Anota mareos, dolor de cabeza o hinchazón; salen en el resumen de tu consulta.'],
    ['eye', 'Lo que dicen tus datos', 'En Resumen: tendencias, la dosis que más se te pasa y cómo va tu presión.'],
    ['file', 'PDF para tu consulta', 'Preguntas, síntomas, cambios y promedios desde tu última cita, en un solo documento.'],
    ['grid', 'Tu día en tres anillos', 'Dosis, presión y agua de un vistazo en Inicio.'],
    ['eye', 'Buscador', 'En Más: encuentra cualquier medicamento, cita, análisis o nota.'],
    ['sun', 'Colores', 'Seis colores para la app y tus reportes, en Ajustes → Apariencia.'],
    ['lock', 'PIN y copias automáticas', 'Más privacidad y una copia diaria para recuperar datos, en Ajustes.']
  ];
  function news() {
    modal({
      title: 'Novedades', submit: '¡Vamos!', cancel: null,
      body: `<div class="list">${NEWS.map(([ic, t, s]) => `<div class="item"><div class="item-ic" style="background:var(--primary-soft);color:var(--primary)">${icon(ic)}</div><div class="item-body"><div class="item-title">${t}</div><div class="item-sub">${s}</div></div></div>`).join('')}</div>`,
      onSubmit: () => {}
    });
  }
  async function maybeNews(isNew) {
    if (state.settings.news === NEWS_ID) return;
    if ($('#modal').open) return;
    state.settings.news = NEWS_ID; await saveSettings();
    if (!isNew) news();
  }

  // ---------- Borrar con "Deshacer" ----------
  async function removeItem(store, item, label) {
    if (!item) return;
    await DB.del(store, item.id); await reload();
    toast(label, 'trash', { label: 'Deshacer', fn: async () => { await DB.put(store, item); await reload(); } });
  }

  const actions = {
    'guided-bp': () => guidedBP(),
    'prn-take': el => takePRN(state.meds.find(m => m.id === el.dataset.id)),
    'symptom-new': () => symptomForm(),
    'symptom-edit': el => symptomForm(state.habits.find(h => h.id === el.dataset.id)),
    'symptom-del': el => removeItem('habits', state.habits.find(h => h.id === el.dataset.id), 'Síntoma eliminado'),
    'med-archived': () => archived(),
    search: () => search(),
    copies: () => copies(),
    'pin-set': async () => { if (pinGet()) await lock(); setPin(); },
    'pin-off': () => removePin(),
    accent: async el => { state.settings.accent = el.dataset.v; applyAccent(); await saveSettings(); c.render(); },
    news: () => news()
  };
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && c.isStarted() && !$('#modal').open && !lockDlg) { e.preventDefault(); search(); }
  });

  return { actions, dayCard, guidedBP, prnMeds, prnRow, prnCard, takePRN, prnUse, symptomForm, symptomsCard, symptomSummary, insights, insightsCard, search, archiveMed, oldMeds,
    autoCopy, lock, hasPin: () => !!pinGet(), clearPin: () => { try { localStorage.removeItem(PIN_KEY); } catch (_) {} }, applyAccent, accentRGB, accentPicker, privacyCard, backupNote, maybeNews, removeItem };
};
