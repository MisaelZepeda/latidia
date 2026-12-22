/* Latidia — núcleo compartido (página + service worker).
   Script clásico: se carga con <script> en la página y con importScripts() en sw.js */
(function (g) {
  'use strict';

  // Bases locales. La principal se queda en versión 1: subirla exigiría cerrar las conexiones de
  // versiones anteriores de la app (p. ej. el service worker instalado) y podría bloquear el arranque.
  // Las colecciones nuevas van en bases aparte.
  const DATABASES = [
    { name: 'medicsoft', version: 1, stores: ['vitals', 'meds', 'intakes', 'appts', 'kv'] },
    { name: 'latidia-labs', version: 1, stores: ['labs'] },
    { name: 'latidia-water', version: 1, stores: ['water'] },
    { name: 'latidia-habits', version: 1, stores: ['habits'] },
    { name: 'latidia-copias', version: 1, stores: ['copias'] } // copias automáticas; solo en este dispositivo
  ];
  const STORES = ['vitals', 'meds', 'intakes', 'appts', 'labs', 'water', 'habits', 'kv'];
  const dbOf = store => DATABASES.find(d => d.stores.includes(store));

  const dbPromises = {};
  function open(def) {
    if (dbPromises[def.name]) return dbPromises[def.name];
    dbPromises[def.name] = new Promise((resolve, reject) => {
      const req = indexedDB.open(def.name, def.version);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of def.stores) {
          if (!db.objectStoreNames.contains(s)) {
            db.createObjectStore(s, { keyPath: s === 'kv' ? 'key' : 'id' });
          }
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); delete dbPromises[def.name]; };
        resolve(db);
      };
      req.onerror = () => { delete dbPromises[def.name]; reject(req.error); };
    });
    return dbPromises[def.name];
  }

  function tx(store, mode, fn) {
    return open(dbOf(store)).then(db => new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const os = t.objectStore(store);
      const res = fn(os);
      t.oncomplete = () => resolve(res && 'result' in res ? res.result : res);
      t.onerror = () => reject(t.error);
    }));
  }

  const DB = {
    all: store => tx(store, 'readonly', os => os.getAll()),
    get: (store, id) => tx(store, 'readonly', os => os.get(id)),
    put: (store, obj) => tx(store, 'readwrite', os => { os.put(obj); return obj; }),
    del: (store, id) => tx(store, 'readwrite', os => { os.delete(id); }),
    clear: store => tx(store, 'readwrite', os => { os.clear(); }),
    async getKV(key, def) {
      const r = await DB.get('kv', key);
      return r ? r.value : def;
    },
    setKV: (key, value) => DB.put('kv', { key, value }),
    async exportAll() {
      const out = { app: 'medicsoft', version: 1, exported: new Date().toISOString() };
      for (const s of STORES) out[s] = await DB.all(s);
      out.kv = out.kv.filter(x => x.key === 'settings'); // las claves de notificaciones son de cada dispositivo
      return out;
    },
    async importAll(data) {
      if (!data || data.app !== 'medicsoft') throw new Error('Archivo no válido');
      for (const s of STORES) {
        if (!Array.isArray(data[s])) continue;
        if (s === 'kv') {
          const st = data.kv.find(x => x && x.key === 'settings');
          if (st) await DB.put('kv', st);
          continue;
        }
        // Primero se guarda lo nuevo y después se quita lo que no venía: si algo falla a medias no se pierde nada
        const items = data[s].filter(x => x && x.id != null);
        const ids = new Set(items.map(x => String(x.id)));
        for (const item of items) await DB.put(s, item);
        for (const old of await DB.all(s)) if (!ids.has(String(old.id))) await DB.del(s, old.id);
      }
    },
    // Copias automáticas (las últimas 7) para poder deshacer un borrado o una importación equivocada
    async snapshot(reason) {
      const data = await DB.exportAll();
      const n = STORES.reduce((t, s) => t + (s === 'kv' ? 0 : data[s].length), 0);
      if (!n) return null;
      const snap = { id: Date.now(), at: new Date().toISOString(), reason: reason || 'auto', n, data };
      await DB.put('copias', snap);
      const all = (await DB.all('copias')).sort((a, b) => b.id - a.id);
      for (const old of all.slice(7)) await DB.del('copias', old.id);
      return snap;
    }
  };

  // ---------- Utilidades de fecha ----------
  const pad = n => String(n).padStart(2, '0');
  const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timeKey = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function at(dateStr, timeStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const [hh, mm] = (timeStr || '00:00').split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, 0, 0);
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // Medicamento por intervalo ("cada N horas" desde la primera toma) o por horarios fijos (formato original)
  const isInterval = med => med.mode === 'interval' && Number(med.every) > 0;

  // Medicamento "solo cuando lo necesite": sin horario ni recordatorios
  const isPRN = med => med.mode === 'prn';

  // Esquema vigente en una fecha. Al cambiar horarios se guarda el anterior en `versions`
  // ([{until, s:{…}}], ordenado) para que las tomas pasadas se midan con el horario que tenían.
  const SCHED = ['mode', 'every', 'firstTime', 'times', 'days', 'start', 'end', 'active'];
  function schedOf(med) { const o = {}; for (const k of SCHED) if (med[k] !== undefined) o[k] = med[k]; return o; }
  function verOn(med, dateStr) {
    const v = (med.versions || []).find(x => dateStr < x.until);
    return v ? Object.assign({}, v.s) : med;
  }
  // Devuelve `versions` para el medicamento nuevo si el esquema cambió respecto al anterior
  function nextVersions(prev, next, dateStr) {
    const list = (prev.versions || []).slice();
    if (JSON.stringify(schedOf(prev)) === JSON.stringify(schedOf(next))) return list;
    if (list.length && list[list.length - 1].until === dateStr) return list; // ya cambió hoy: se conserva el de ayer
    if (prev.start && prev.start >= dateStr) return list;                    // aún no empezaba
    return list.concat({ until: dateStr, s: schedOf(prev) }).slice(-30);
  }

  // ¿Le toca este medicamento en esta fecha?
  function medScheduledOn(med, dateStr) {
    if (med.deleted && dateStr >= med.deleted) return false;
    med = verOn(med, dateStr);
    if (med.active === false || isPRN(med)) return false;
    if (med.start && dateStr < med.start) return false;
    if (med.end && dateStr > med.end) return false;
    if (!isInterval(med) && med.days && med.days.length && med.days.length < 7) {
      const dow = at(dateStr).getDay();
      if (!med.days.includes(dow)) return false;
    }
    return true;
  }

  // Horas de toma de un medicamento en una fecha (HH:MM)
  function medTimesOn(med, dateStr) {
    med = verOn(med, dateStr);
    if (isPRN(med)) return [];
    if (!isInterval(med)) return med.times || [];
    const step = Number(med.every) * 3600000;
    const anchor = at(med.start || dateStr, med.firstTime || '08:00').getTime();
    const dayStart = at(dateStr).getTime();
    const dayEnd = at(dateStr).setDate(at(dateStr).getDate() + 1);
    if (dayEnd <= anchor) return [];
    const out = [];
    let t = anchor + Math.max(0, Math.ceil((dayStart - anchor) / step)) * step;
    for (; t < dayEnd; t += step) out.push(timeKey(new Date(t)));
    return [...new Set(out)];
  }

  // Dosis programadas de un día: [{med, time, key}]
  function dosesForDate(meds, dateStr) {
    const out = [];
    for (const med of meds) {
      if (!medScheduledOn(med, dateStr)) continue;
      for (const t of medTimesOn(med, dateStr)) out.push({ med, time: t, key: `${med.id}|${dateStr}|${t}` });
    }
    return out.sort((a, b) => a.time.localeCompare(b.time));
  }

  // Próximas N tomas a partir de un momento: [{date, time, when}]
  function nextDoses(med, from, count) {
    const out = [];
    let ds = dateKey(from);
    for (let i = 0; i < 400 && out.length < count; i++, ds = dateKey(new Date(at(ds).setDate(at(ds).getDate() + 1)))) {
      if (med.end && ds > med.end) break;
      if (!medScheduledOn(Object.assign({}, med, { active: true }), ds)) continue;
      for (const t of medTimesOn(med, ds)) {
        const when = at(ds, t);
        if (when >= from && out.length < count) out.push({ date: ds, time: t, when });
      }
    }
    return out;
  }

  // ---------- Clasificación de presión arterial (AHA/ACC 2017) ----------
  function bpCategory(sys, dia) {
    if (!sys || !dia) return null;
    if (sys > 180 || dia > 120) return { id: 'crisis', label: 'Crisis hipertensiva', color: 'var(--bp-crisis)' };
    if (sys >= 140 || dia >= 90) return { id: 'h2', label: 'Hipertensión grado 2', color: 'var(--bp-h2)' };
    if (sys >= 130 || dia >= 80) return { id: 'h1', label: 'Hipertensión grado 1', color: 'var(--bp-h1)' };
    if (sys < 90 || dia < 60) return { id: 'low', label: 'Presión baja', color: 'var(--bp-low)' };
    if (sys >= 120) return { id: 'elev', label: 'Elevada', color: 'var(--bp-elev)' };
    return { id: 'normal', label: 'Normal', color: 'var(--bp-normal)' };
  }

  // ---------- Inventario de un medicamento ----------
  // stock = unidades que tenías en stockAt; se descuenta la cantidad por toma de cada dosis marcada como tomada después
  function medStock(med, intakes) {
    if (med.stock == null || med.stock === '') return null;
    const per = +med.qty || 1;
    const since = med.stockAt || '';
    const used = intakes.filter(i => i.medId === med.id && i.status === 'taken' && (i.at || '') >= since).length * per;
    const left = Math.max(0, Math.round((+med.stock - used) * 100) / 100);
    const perDay = isPRN(med) ? 0 : isInterval(med) ? 24 / (+med.every || 24) * per
      : (med.times || []).length * ((med.days && med.days.length) || 7) / 7 * per;
    const days = perDay ? Math.floor(left / perDay) : null;
    return { left, perDay, days, low: days != null && days <= (+med.refillDays || 5) };
  }

  // ---------- Recordatorios ----------
  const WINDOW_MS = 60 * 60 * 1000; // una notificación atrasada sigue valiendo hasta 1 h
  const MED_ACTIONS = [{ action: 'taken', title: '✔ Tomada' }, { action: 'snooze', title: '⏰ 10 min' }];

  // Todos los recordatorios programados entre dos momentos (Date): [{tag, when, title, body, data, actions}]
  async function remindersBetween(from, to) {
    const settings = await DB.getKV('settings', {});
    if (settings.notify === false) return [];
    const [meds, intakes, appts, water, vitals] = await Promise.all([DB.all('meds'), DB.all('intakes'), DB.all('appts'), DB.all('water').catch(() => []), DB.all('vitals')]);
    const taken = new Set(intakes.map(i => i.id));
    const out = [];
    const inRange = when => when >= from && when <= to;

    for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d <= to; d.setDate(d.getDate() + 1)) {
      const ds = dateKey(d);
      if (settings.notifyMeds !== false) {
        for (const x of dosesForDate(meds, ds)) {
          const when = at(ds, x.time);
          if (taken.has(x.key) || !inRange(when)) continue;
          out.push({
            tag: 'med:' + x.key, when,
            title: '💊 Hora de tu medicamento',
            body: `${x.med.name}${x.med.dose ? ' — ' + x.med.dose : ''} (${x.time})`,
            data: { kind: 'med', key: x.key, medId: x.med.id, date: ds, time: x.time, url: './#/medicamentos' },
            actions: MED_ACTIONS
          });
        }
      }
      if (settings.notifyWater !== false) out.push(...waterSlots(ds, settings, water).filter(n => inRange(n.when)));
      // Medicamento por acabarse: un aviso al día (10:00) mientras alcance para pocos días
      if (settings.notifyStock !== false) {
        const ahead = Math.round((at(ds) - at(dateKey(new Date()))) / 86400000);
        for (const m of meds) {
          if (m.active === false || m.deleted || (m.end && m.end < ds)) continue;
          const st = medStock(m, intakes);
          if (!st || st.days == null) continue;
          const left = st.days - Math.max(0, ahead);
          if (left > (+m.refillDays || 5) || left < 0) continue;
          const when = at(ds, settings.stockTime || '10:00');
          if (!inRange(when)) continue;
          out.push({
            tag: `stock:${m.id}:${ds}`, when,
            title: `💊 Se te está acabando ${m.name}`,
            body: left <= 0 ? 'Ya casi no te queda. Pide tu receta o resurte hoy.' : `Te alcanza para unos ${left} día${left === 1 ? '' : 's'}. Pide tu receta o resurte.`,
            data: { kind: 'stock', medId: m.id, url: './#/medicamentos' }
          });
        }
      }
      // Resumen semanal: domingo 19:00
      if (settings.weeklySummary !== false && d.getDay() === 0) {
        const when = at(ds, '19:00');
        if (inRange(when)) out.push({
          tag: `week:${ds}`, when, title: '📊 Tu resumen de la semana',
          body: 'Toca para ver tu presión, dosis, agua y hábitos de los últimos 7 días.',
          data: { kind: 'week', url: './#/resumen' }
        });
      }
      if (settings.notifyBP !== false) {
        for (const t of settings.bpTimes || []) {
          const when = at(ds, t);
          if (!inRange(when)) continue;
          // Si ya te mediste en los 90 minutos anteriores, el aviso sobra
          if (vitals.some(v => v.date === ds && v.sys && at(ds, v.time) <= when && when - at(ds, v.time) <= 90 * 60000)) continue;
          out.push({
            tag: `bp:${ds}|${t}`, when,
            title: '❤️ Toma tu presión',
            body: `Es momento de registrar tu presión arterial y pulso (${t}).`,
            data: { kind: 'bp', url: './#/signos?nuevo=1' }
          });
        }
      }
    }

    if (settings.notifyAppts !== false) {
      for (const a of appts) {
        if (a.done) continue;
        const start = at(a.date, a.time || '08:00');
        const mins = [Number(a.remind ?? 60)];
        if (a.remindDayBefore !== false) mins.push(24 * 60);
        for (const m of mins) {
          const when = new Date(start.getTime() - m * 60000);
          if (!inRange(when) || when > start) continue;
          const label = a.type === 'examen' ? '🧪 Examen' : a.type === 'consulta' ? '🩺 Cita médica' : '📅 Evento';
          const hrs = m >= 1440 ? 'mañana' : m >= 60 ? `en ${Math.round(m / 60)} h` : m ? `en ${m} min` : 'ahora';
          out.push({
            tag: `appt:${a.id}:${m}`, when,
            title: `${label} ${hrs}`,
            body: `${a.title}${a.time ? ' a las ' + a.time : ''}${a.place ? ' — ' + a.place : ''}`,
            data: { kind: 'appt', id: a.id, url: './#/agenda' }
          });
        }
      }
    }
    return out.sort((x, y) => x.when - y.when);
  }

  // Agua: cada N minutos dentro del horario; se salta si registraste agua hace poco y se detiene al cumplir la meta
  const WATER_ACTIONS = [{ action: 'water', title: '💧 +250 ml' }];
  const fmtL = ml => (Math.round(ml / 100) / 10).toString().replace('.', ',') + ' L';
  function waterSlots(ds, settings, water) {
    const goal = +settings.waterMin || 2500;
    const every = Math.max(30, +settings.waterEvery || 120);
    const day = water.filter(w => w.date === ds);
    const total = day.reduce((t, w) => t + (+w.ml || 0), 0);
    if (total >= goal) return [];
    const last = day.reduce((m, w) => (w.at > m ? w.at : m), '');
    const lastAt = last ? at(ds, last.slice(11, 16)).getTime() : 0;
    const out = [];
    const end = at(ds, settings.waterTo || '21:00').getTime();
    for (let t = at(ds, settings.waterFrom || '09:00').getTime(); t <= end; t += every * 60000) {
      if (lastAt && t < lastAt + every * 60000) continue;
      const when = new Date(t);
      out.push({
        tag: `water:${ds}|${timeKey(when)}`, when,
        title: '💧 Hora de tomar agua',
        body: total ? `Llevas ${fmtL(total)} de ${fmtL(goal)}. ¿Un vaso más?` : `Tu meta de hoy es ${fmtL(goal)}. Empieza con un vaso.`,
        data: { kind: 'water', date: ds, url: './#/inicio' },
        actions: WATER_ACTIONS
      });
    }
    return out;
  }

  // Registra agua desde la notificación (service worker) y devuelve los avisos que ya no aplican
  async function addWaterFromNotification(ml) {
    const now = new Date(), ds = dateKey(now);
    const endOfDay = at(ds, '23:59');
    const before = (await remindersBetween(now, endOfDay)).filter(n => n.data.kind === 'water').map(n => n.tag);
    const rec = { id: uid(), date: ds, at: ds + 'T' + timeKey(now), ml };
    await DB.put('water', rec);
    const after = new Set((await remindersBetween(now, endOfDay)).filter(n => n.data.kind === 'water').map(n => n.tag));
    const water = (await DB.all('water')).filter(w => w.date === ds);
    return { rec, cancel: before.filter(t => !after.has(t)), total: water.reduce((t, w) => t + (+w.ml || 0), 0) };
  }

  // Recordatorios que tocan ahora (avisos locales, con la app abierta)
  async function computeDue(now) {
    now = now || new Date();
    const sent = await DB.getKV('sent', {});
    const due = (await remindersBetween(new Date(now.getTime() - WINDOW_MS), now)).filter(n => !sent[n.tag]);

    // Recordatorios pospuestos
    const intakes = await DB.all('intakes');
    const taken = new Set(intakes.map(i => i.id));
    const snoozed = await DB.getKV('snoozed', []);
    const keep = [];
    for (const s of snoozed) {
      if (new Date(s.at) <= now) {
        if (!taken.has(s.data && s.data.key)) due.push(Object.assign({}, s, { tag: s.tag + ':s' + s.at }));
      } else keep.push(s);
    }
    if (keep.length !== snoozed.length) await DB.setKV('snoozed', keep);
    return due;
  }

  // Lista para el servidor de notificaciones (los próximos `days` días)
  async function pushReminders(days) {
    const now = Date.now();
    const settings = await DB.getKV('settings', {});
    const list = await remindersBetween(new Date(now - 90 * 60000), new Date(now + days * 86400000));
    return list.map(n => ({
      id: n.tag, at: n.when.getTime(), title: n.title, body: n.body, data: n.data, actions: n.actions || [],
      requireInteraction: n.data.kind === 'med', repeatMin: n.data.kind === 'med' && settings.pushRepeat !== false ? 30 : 0
    }));
  }

  // Con el servidor activo (sincronizado en las últimas 36 h) no se duplican los avisos locales
  async function serverPushActive() {
    const last = await DB.getKV('pushActive', 0);
    return last && Date.now() - last < 36 * 3600000;
  }

  async function markSent(tags) {
    const sent = await DB.getKV('sent', {});
    const limit = Date.now() - 3 * 86400000;
    for (const k of Object.keys(sent)) if (sent[k] < limit) delete sent[k];
    for (const t of tags) sent[t] = Date.now();
    await DB.setKV('sent', sent);
  }

  // Revisa y muestra notificaciones usando el registro del service worker
  async function runReminders(registration) {
    if (!registration || typeof Notification === 'undefined' || Notification.permission !== 'granted') return 0;
    if (await serverPushActive()) return 0; // el servidor ya envía los recordatorios
    const due = await computeDue(new Date());
    for (const n of due) {
      await registration.showNotification(n.title, {
        body: n.body,
        tag: n.tag,
        data: n.data,
        actions: n.actions || [],
        icon: 'icons/icon-192.png',
        badge: 'icons/badge-96.png',
        vibrate: [200, 100, 200],
        requireInteraction: n.data && n.data.kind === 'med',
        renotify: true
      });
    }
    if (due.length) {
      await markSent(due.map(n => n.tag));
      await logNotifications(due);
    }
    return due.length;
  }

  // Historial local para el centro de notificaciones (últimos 50)
  async function logNotifications(list) {
    const log = await DB.getKV('notiflog', []);
    const nowIso = new Date().toISOString();
    for (const n of list) log.unshift({ title: n.title, body: n.body, kind: n.data && n.data.kind, at: nowIso });
    await DB.setKV('notiflog', log.slice(0, 50));
  }

  async function markTaken(key, status) {
    const [medId, date, time] = key.split('|');
    await DB.put('intakes', { id: key, medId, date, time, status: status || 'taken', at: new Date().toISOString() });
  }

  // Número en el ícono de la app: dosis de hoy que ya tocaban y no se han marcado
  async function updateBadge() {
    const nav = g.navigator;
    if (!nav || !nav.setAppBadge) return;
    try {
      const [meds, intakes, settings] = await Promise.all([DB.all('meds'), DB.all('intakes'), DB.getKV('settings', {})]);
      const done = new Set(intakes.map(i => i.id)), now = new Date(), ds = dateKey(now);
      const n = settings.badge === false ? 0 : dosesForDate(meds, ds).filter(d => !done.has(d.key) && at(ds, d.time) <= now).length;
      if (n) await nav.setAppBadge(n); else await nav.clearAppBadge();
    } catch (_) {}
  }

  async function snooze(n, minutes) {
    const list = await DB.getKV('snoozed', []);
    list.push({ tag: n.tag || 'snooze', title: n.title, body: n.body, data: n.data, actions: n.actions,
      at: new Date(Date.now() + minutes * 60000).toISOString() });
    await DB.setKV('snoozed', list);
  }

  g.MS = { DB, pad, dateKey, timeKey, at, uid, medScheduledOn, medTimesOn, nextDoses, isInterval, dosesForDate, bpCategory, computeDue, runReminders, markTaken, snooze,
    markSent, logNotifications, pushReminders, serverPushActive, addWaterFromNotification, medStock,
    isPRN, nextVersions, updateBadge };
})(typeof self !== 'undefined' ? self : window);
