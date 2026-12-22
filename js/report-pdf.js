/* Latidia — reporte PDF profesional (tamaño carta) con jsPDF */
(function (g) {
  'use strict';
  const LIBS = [
    'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
    'https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.8/dist/jspdf.plugin.autotable.min.js'
  ];
  let loading = null;
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = false;
      s.onload = resolve;
      s.onerror = () => reject(new Error('No se pudo cargar el generador de PDF. Revisa tu conexión.'));
      document.head.appendChild(s);
    });
  }
  const ready = () => !!(g.jspdf && g.jspdf.jsPDF && (g.jspdf_autotable || (g.jspdf.jsPDF.API && g.jspdf.jsPDF.API.autoTable)));
  function load() {
    if (ready()) return Promise.resolve();
    if (!loading) loading = LIBS.reduce((p, src) => p.then(() => loadScript(src)), Promise.resolve()).catch(e => { loading = null; throw e; });
    return loading;
  }

  // ---------- Estilo ----------
  const C = {
    primary: [29, 78, 216], primarySoft: [219, 234, 254], text: [15, 26, 43], muted: [90, 102, 120],
    line: [214, 221, 232], zebra: [245, 248, 252], box: [241, 245, 251],
    sys: [225, 29, 72], dia: [37, 99, 235], pulse: [147, 51, 234], band: [222, 244, 228]
  };
  const CAT_RGB = { normal: [22, 163, 74], elev: [202, 138, 4], h1: [234, 88, 12], h2: [220, 38, 38], crisis: [127, 29, 29], low: [2, 132, 199] };
  // Las fuentes estándar de PDF solo cubren Latin-1
  const L = s => String(s ?? '').replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/₂/g, '2').replace(/[^\x00-\xFF]/g, '').trim();

  function build(R) {
    C.primary = R.accent || [29, 78, 216];
    const { jsPDF } = g.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'letter', compress: true });
    const autoTable = (opts) => {
      if (typeof doc.autoTable === 'function') doc.autoTable(opts);
      else (g.jspdf_autotable.autoTable || g.jspdf_autotable.default)(doc, opts);
      return doc.lastAutoTable.finalY;
    };
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    const M = 16, CW = W - 2 * M, BOTTOM = H - 18;
    doc.setProperties({ title: L(R.title), subject: 'Reporte de presión arterial', author: L(R.patient || 'Latidia'), creator: 'Latidia' });

    const color = (fn, c) => doc[fn](c[0], c[1], c[2]);
    // Estilo neumórfico: fondo gris azulado en todas las páginas y cajas en relieve
    const NEU = R.style === 'neu';
    const BG = [230, 235, 242], DARK = [190, 200, 214];
    const paintBg = () => { color('setFillColor', BG); doc.rect(0, 0, W, H, 'F'); };
    if (NEU) { paintBg(); doc.internal.events.subscribe('addPage', paintBg); }
    const alpha = a => { try { doc.setGState(new doc.GState({ opacity: a })); } catch (_) {} };
    // Caja en relieve: sombra oscura abajo-derecha y clara arriba-izquierda, en capas para suavizar
    const neuBox = (x, y0, w, h, r = 3, inset = false) => {
      const layers = [[1.6, .10], [1.1, .16], [0.6, .24]];
      for (const [d, a] of layers) {
        alpha(a);
        color('setFillColor', inset ? [255, 255, 255] : DARK); doc.roundedRect(x + d, y0 + d, w, h, r, r, 'F');
        color('setFillColor', inset ? DARK : [255, 255, 255]); doc.roundedRect(x - d, y0 - d, w, h, r, r, 'F');
      }
      alpha(1);
      color('setFillColor', BG); doc.roundedRect(x, y0, w, h, r, r, 'F');
    };
    const box = (x, y0, w, h) => { if (NEU) neuBox(x, y0, w, h, 3); else { color('setFillColor', C.box); doc.roundedRect(x, y0, w, h, 2, 2, 'F'); } };
    // Tablas: en neumórfico sin líneas, encabezado claro y renglones alternos más luminosos
    const T = NEU ? {
      head: { fillColor: [214, 225, 242], textColor: C.primary, fontStyle: 'bold' },
      zebra: { fillColor: [238, 242, 248] }, body: { fillColor: BG }, lines: { lineWidth: 0 }
    } : { head: { fillColor: C.primary, textColor: 255, fontStyle: 'bold' }, zebra: { fillColor: C.zebra }, body: {}, lines: {} };
    const font = (size, style = 'normal', c = C.text) => { doc.setFont('helvetica', style); doc.setFontSize(size); color('setTextColor', c); };
    let y = 0;
    const ensure = need => { if (y + need > BOTTOM) { doc.addPage(); y = M + 4; } };
    const section = (title) => {
      ensure(14);
      font(11, 'bold', C.primary);
      if (NEU) {
        color('setFillColor', C.primary); doc.roundedRect(M, y - 3.4, 1.6, 4.4, 0.8, 0.8, 'F');
        doc.text(L(title), M + 4, y);
      } else {
        doc.text(L(title), M, y);
        color('setDrawColor', C.primary); doc.setLineWidth(0.4);
        doc.line(M, y + 1.8, M + CW, y + 1.8);
      }
      y += 7;
    };

    // ---------- Encabezado ----------
    if (NEU) { neuBox(M - 4, 5, CW + 8, 22, 5); color('setFillColor', C.primary); doc.roundedRect(M, 7, 16, 16, 3.5, 3.5, 'F'); }
    else color('setFillColor', C.primary), doc.rect(0, 0, W, 30, 'F');
    // logotipo: corazón con línea de pulso
    if (!NEU) { doc.setFillColor(255, 255, 255); doc.roundedRect(M, 7, 16, 16, 3.5, 3.5, 'F'); }
    NEU ? doc.setFillColor(255, 255, 255) : color('setFillColor', C.primary);
    doc.circle(M + 5.6, 13.2, 2.9, 'F'); doc.circle(M + 10.4, 13.2, 2.9, 'F');
    doc.triangle(M + 2.85, 14.3, M + 13.15, 14.3, M + 8, 19.8, 'F');
    NEU ? color('setDrawColor', C.primary) : doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.7);
    doc.lines([[2, 0], [0.9, -1.6], [1.5, 3.2], [0.9, -1.6], [2.4, 0]], M + 3.5, 14.2);
    const hT = NEU ? C.primary : [255, 255, 255], hS = NEU ? C.muted : [219, 234, 254];
    font(17, 'bold', hT); doc.text('Latidia', M + 20, 14.5);
    font(9.5, 'normal', hS); doc.text(L(R.title), M + 20, 20.5);
    font(8, 'normal', hS);
    doc.text(L('Generado: ' + R.generated), W - M, 14.5, { align: 'right' });
    doc.text(L('Periodo: ' + R.periodLabel), W - M, 20.5, { align: 'right' });
    y = 38;

    // ---------- Datos del paciente ----------
    const info = [
      ['Paciente', R.patient || 'No especificado'],
      ['Periodo', R.periodLabel],
      ['Médico tratante', R.doctor || 'No especificado'],
      ['Registros', `${R.total} tomas en ${R.days} días`]
    ];
    if (R.age) info.splice(1, 0, ['Edad', R.age]);
    if (R.blood) info.push(['Tipo de sangre', R.blood]);
    if (R.conditions) info.push(['Padecimientos', R.conditions]);
    if (R.allergies) info.push(['Alergias', R.allergies]);
    const rows = Math.ceil(info.length / 2), boxH = 6 + rows * 9;
    box(M, y, CW, boxH);
    info.forEach(([k, v], i) => {
      const cx = M + 5 + (i % 2) * (CW / 2), cy = y + 7 + Math.floor(i / 2) * 9;
      font(7, 'normal', C.muted); doc.text(L(k.toUpperCase()), cx, cy);
      font(10, 'bold', k === 'Alergias' ? [185, 28, 28] : C.text);
      for (let fs = 10; fs > 7.5 && doc.getTextWidth(L(v)) > CW / 2 - 8; fs -= 0.5) doc.setFontSize(fs);
      const lines = doc.splitTextToSize(L(v), CW / 2 - 8);
      doc.text(lines.length > 1 ? lines[0].replace(/\s*\S*$/, '') + '...' : lines[0], cx, cy + 4.3);
    });
    y += boxH + 8;

    // ---------- Resumen ----------
    section('Resumen del periodo');
    const cards = [
      { k: 'Promedio de presión', v: R.avgBP ? `${R.avgBP} mmHg` : '-', sub: R.avgCat ? R.avgCat.label : '', subColor: R.avgCat ? CAT_RGB[R.avgCat.id] : null },
      { k: 'Pulso promedio', v: R.avgPulse ? `${R.avgPulse} lpm` : '-', sub: R.pulseRange ? `Rango ${R.pulseRange}` : '' },
      { k: 'Total de tomas', v: String(R.total), sub: `${R.days} días con registro` },
      { k: 'Presión más baja', v: R.minBP ? `${R.minBP} mmHg` : '-', sub: R.minBPDate || '' },
      { k: 'Presión más alta', v: R.maxBP ? `${R.maxBP} mmHg` : '-', sub: R.maxBPDate || '' },
      R.adherence ? { k: 'Adherencia a medicamentos', v: R.adherence.pct == null ? '-' : R.adherence.pct + '%', sub: `${R.adherence.taken} de ${R.adherence.scheduled} dosis` }
        : { k: 'Tomas en rango normal', v: R.bpCount ? Math.round((R.cats.normal || 0) * 100 / R.bpCount) + '%' : '-', sub: `${R.cats.normal || 0} de ${R.bpCount}` }
    ];
    const gap = NEU ? 5 : 4, cw = (CW - 2 * gap) / 3, ch = 19;
    cards.forEach((c, i) => {
      const cx = M + (i % 3) * (cw + gap), cy = y + Math.floor(i / 3) * (ch + gap);
      if (NEU) neuBox(cx, cy, cw, ch, 3);
      else {
        color('setDrawColor', C.line); doc.setLineWidth(0.3); doc.setFillColor(255, 255, 255);
        doc.roundedRect(cx, cy, cw, ch, 2, 2, 'FD');
        color('setFillColor', C.primary); doc.rect(cx, cy + 3, 0.9, ch - 6, 'F');
      }
      font(7, 'normal', C.muted); doc.text(L(c.k.toUpperCase()), cx + 4, cy + 5.5);
      font(14, 'bold'); doc.text(L(c.v), cx + 4, cy + 12.2);
      if (c.sub) { font(7.5, c.subColor ? 'bold' : 'normal', c.subColor || C.muted); doc.text(L(c.sub), cx + 4, cy + 16.4); }
    });
    y += 2 * ch + gap + 8;

    // ---------- Para la consulta ----------
    if (R.consult) {
      const K = R.consult;
      const block = (title, items, numbered) => {
        if (!items.length) return;
        section(title);
        items.forEach((t, i) => {
          font(9.5);
          const lines = doc.splitTextToSize(L(t), CW - 7);
          ensure(lines.length * 4.4 + 1);
          font(9.5); // un salto de página puede cambiar la fuente
          if (numbered) doc.text(`${i + 1}.`, M, y); else { color('setFillColor', C.primary); doc.circle(M + 1.2, y - 1.1, 0.7, 'F'); }
          doc.text(lines, M + 6, y);
          y += lines.length * 4.4 + 1;
        });
        y += 5;
      };
      block('Preguntas para el médico', K.questions, true);
      block('Síntomas reportados', K.symptoms);
      block('Cambios en medicamentos', K.changes);
      block('Indicaciones de la última consulta', K.last ? [K.last] : []);
    }

    // ---------- Gráfica ----------
    if (R.list.length) {
      ensure(86); // título y gráfica siempre juntos
      section('Evolución de la presión arterial y el pulso');
      if (NEU) neuBox(M - 2, y - 3, CW + 4, 70, 4);
      drawChart(doc, M, y, CW, 64, R.list, font, color);
      y += 72;
    }

    // ---------- Clasificación + horarios ----------
    if (R.bpCount) {
      ensure(52);
      const colW = (CW - 8) / 2, top = y;
      font(11, 'bold', C.primary);
      if (NEU) {
        color('setFillColor', C.primary); doc.roundedRect(M, y - 3.4, 1.6, 4.4, 0.8, 0.8, 'F'); doc.roundedRect(M + colW + 8, y - 3.4, 1.6, 4.4, 0.8, 0.8, 'F');
        doc.text('Clasificación de las tomas', M + 4, y); doc.text('Promedio por horario', M + colW + 12, y);
      } else {
        doc.text('Clasificación de las tomas', M, y);
        doc.text('Promedio por horario', M + colW + 8, y);
        color('setDrawColor', C.primary); doc.setLineWidth(0.4); doc.line(M, y + 1.8, M + CW, y + 1.8);
      }
      y += 7;
      // barra apilada
      let bx = M;
      const catList = R.catDefs.filter(c => R.cats[c.id]);
      catList.forEach(c => {
        const w = colW * R.cats[c.id] / R.bpCount;
        color('setFillColor', CAT_RGB[c.id]); doc.rect(bx, y, w, 5, 'F'); bx += w;
      });
      let ly = y + 10;
      R.catDefs.forEach(c => {
        const n = R.cats[c.id] || 0;
        color('setFillColor', CAT_RGB[c.id]); doc.circle(M + 1.5, ly - 1.1, 1.3, 'F');
        font(8.5, n ? 'normal' : 'normal', n ? C.text : C.muted); doc.text(L(c.label), M + 5, ly);
        font(8.5, 'bold', n ? C.text : C.muted); doc.text(`${n}  (${Math.round(n * 100 / R.bpCount)}%)`, M + colW, ly, { align: 'right' });
        ly += 5;
      });
      font(7, 'normal', C.muted); doc.text('Según la guía AHA/ACC 2017 para adultos.', M, ly + 1);
      // tabla por horario
      autoTable({
        startY: y - 1, margin: { left: M + colW + 8, right: M }, tableWidth: colW,
        head: [['Horario', 'Tomas', 'Presión', 'Pulso']],
        body: R.periods.map(p => [L(p.label), p.n, p.n ? `${p.sys}/${p.dia}` : '-', p.pulse ?? '-']),
        theme: NEU ? 'plain' : 'grid', styles: Object.assign({ font: 'helvetica', fontSize: 8.5, cellPadding: 1.8, lineColor: C.line, lineWidth: 0.2, textColor: C.text }, T.body, T.lines),
        headStyles: T.head, alternateRowStyles: NEU ? T.zebra : {},
        columnStyles: { 1: { halign: 'center' }, 2: { halign: 'center' }, 3: { halign: 'center' } }
      });
      y = Math.max(ly + 6, doc.lastAutoTable.finalY + 6);
      if (y < top) y = top + 50;
    }

    // ---------- Medicamentos ----------
    if (R.meds && R.meds.length) {
      ensure(26);
      section('Medicamentos en el periodo');
      y = autoTable({
        startY: y, margin: { left: M, right: M, bottom: 22 },
        head: [['Medicamento', 'Presentación / dosis', 'Esquema', 'Tomadas', 'Adherencia']],
        body: R.meds.map(m => [L(m.name), L(m.dose), L(m.schedule), `${m.taken}/${m.scheduled}`, `${m.pct}%`]),
        theme: 'striped', styles: Object.assign({ font: 'helvetica', fontSize: 8.5, cellPadding: 2, textColor: C.text }, T.body),
        headStyles: T.head, alternateRowStyles: T.zebra,
        columnStyles: { 3: { halign: 'center', cellWidth: 18 }, 4: { halign: 'center', cellWidth: 20 } }
      }) + 8;
    }

    if (R.prn && R.prn.length) {
      ensure(26);
      section('Medicamentos tomados solo cuando los necesitó');
      y = autoTable({
        startY: y, margin: { left: M, right: M, bottom: 22 },
        head: [['Medicamento', 'Presentación / dosis', 'Tomas', 'Días', 'Última']],
        body: R.prn.map(m => [L(m.name), L(m.dose), m.n, m.days, L(m.last)]),
        theme: 'striped', styles: Object.assign({ font: 'helvetica', fontSize: 8.5, cellPadding: 2, textColor: C.text }, T.body),
        headStyles: T.head, alternateRowStyles: T.zebra,
        columnStyles: { 2: { halign: 'center', cellWidth: 18 }, 3: { halign: 'center', cellWidth: 16 } }
      }) + 8;
    }

    // ---------- Análisis de laboratorio ----------
    const LAB_RGB = { high: [220, 38, 38], low: [2, 132, 199], ok: [22, 163, 74] };
    const LAB_TXT = { high: 'Alto', low: 'Bajo', ok: 'Normal' };
    (R.labs || []).forEach((lab, i) => {
      ensure(30);
      section(i === 0 ? 'Análisis de laboratorio' : 'Análisis de laboratorio (cont.)');
      font(9, 'bold', C.muted); doc.text(L(lab.title), M, y); y += 2.5;
      y = autoTable({
        startY: y, margin: { left: M, right: M, bottom: 22 },
        head: [['Parámetro', 'Resultado', 'Unidad', 'Referencia', 'Estado']],
        body: lab.items.map(it => [L(it.name), L(it.value), L(it.unit), L(it.ref), it.flag ? LAB_TXT[it.flag] : '-']),
        theme: 'striped', styles: Object.assign({ font: 'helvetica', fontSize: 8.5, cellPadding: 1.7, textColor: C.text }, T.body),
        headStyles: T.head, alternateRowStyles: T.zebra,
        columnStyles: { 1: { halign: 'center', fontStyle: 'bold' }, 2: { cellWidth: 20 }, 3: { cellWidth: 34 }, 4: { cellWidth: 20, halign: 'center' } },
        didParseCell: d => {
          if (d.section !== 'body') return;
          const f = lab.items[d.row.index].flag;
          if ((d.column.index === 4 || d.column.index === 1) && f && f !== 'ok') { d.cell.styles.textColor = LAB_RGB[f]; d.cell.styles.fontStyle = 'bold'; }
          if (d.column.index === 4 && f === 'ok') d.cell.styles.textColor = LAB_RGB.ok;
        }
      }) + 8;
    });

    // ---------- Detalle ----------
    if (!R.consult) { ensure(26); section('Detalle de tomas'); }
    if (!R.consult) autoTable({
      startY: y, margin: { left: M, right: M, top: M + 4, bottom: 22 },
      head: [['Fecha', 'Hora', 'Presión (mmHg)', 'Pulso', 'Clasificación', 'Otros', 'Notas']],
      body: R.list.map(v => [L(v.dateLabel), v.time, v.sys && v.dia ? `${v.sys}/${v.dia}` : '-', v.pulse ?? '-', L(v.cat ? v.cat.label : '-'), L(v.other), L(v.notes)]),
      theme: 'striped',
      styles: Object.assign({ font: 'helvetica', fontSize: 8, cellPadding: 1.7, textColor: C.text, overflow: 'linebreak', valign: 'middle' }, T.body),
      headStyles: T.head,
      alternateRowStyles: T.zebra,
      columnStyles: {
        0: { cellWidth: 25 }, 1: { cellWidth: 12, halign: 'center' },
        2: { cellWidth: 25, halign: 'center', fontStyle: 'bold' },
        3: { cellWidth: 12, halign: 'center' }, 4: { cellWidth: 32 }, 5: { cellWidth: 30 }
      },
      didParseCell: d => {
        if (d.section === 'body' && (d.column.index === 4 || d.column.index === 2)) {
          const v = R.list[d.row.index];
          if (v.cat) { d.cell.styles.textColor = CAT_RGB[v.cat.id]; d.cell.styles.fontStyle = 'bold'; }
        }
      }
    });

    // ---------- Pie de página ----------
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      color('setDrawColor', C.line); doc.setLineWidth(0.3); doc.line(M, H - 14, W - M, H - 14);
      font(7, 'normal', C.muted);
      doc.text(L(`Latidia · ${R.patient || ''}${R.patient ? ' · ' : ''}${R.periodLabel}`), M, H - 10);
      doc.text('Documento informativo generado por el paciente; no sustituye la valoración de un profesional de la salud.', M, H - 6.5);
      font(8, 'bold', C.muted); doc.text(`Página ${i} de ${pages}`, W - M, H - 10, { align: 'right' });
    }
    return doc.output('blob');
  }

  function drawChart(doc, x, y, w, h, list, font, color) {
    const bp = list.filter(v => v.sys && v.dia), pul = list.filter(v => v.pulse);
    const all = [...bp.flatMap(v => [v.sys, v.dia]), ...pul.map(v => v.pulse)];
    const ts = list.map(v => v.ts);
    let x0 = Math.min(...ts), x1 = Math.max(...ts);
    if (x0 === x1) { x0 -= 43200000; x1 += 43200000; }
    let lo = Math.min(...all, bp.length ? 90 : Infinity), hi = Math.max(...all, bp.length ? 120 : -Infinity);
    const raw = (hi - lo || 10) / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
    const step = (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
    lo = Math.floor((lo - step / 2) / step) * step; hi = Math.ceil((hi + step / 2) / step) * step;
    const pl = x + 10, pr = x + w, pt = y, pb = y + h - 8;
    const X = t => pl + (t - x0) / (x1 - x0) * (pr - pl);
    const Y = v => pb - (v - lo) / (hi - lo) * (pb - pt);
    // franja normal (sistólica 90-120)
    if (bp.length) { color('setFillColor', C.band); doc.rect(pl, Y(120), pr - pl, Y(90) - Y(120), 'F'); }
    // cuadrícula
    doc.setLineWidth(0.15);
    for (let v = lo; v <= hi + 1e-9; v += step) {
      color('setDrawColor', C.line); doc.line(pl, Y(v), pr, Y(v));
      font(7, 'normal', C.muted); doc.text(String(Math.round(v)), pl - 2, Y(v) + 1, { align: 'right' });
    }
    const ticks = 6;
    for (let i = 0; i <= ticks; i++) {
      const t = x0 + (x1 - x0) * i / ticks;
      const lbl = new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short' });
      font(7, 'normal', C.muted);
      doc.text(L(lbl), X(t), pb + 4.5, { align: i === 0 ? 'left' : i === ticks ? 'right' : 'center' });
    }
    const series = [
      { name: 'Sistólica', c: C.sys, pts: bp.map(v => [v.ts, v.sys]) },
      { name: 'Diastólica', c: C.dia, pts: bp.map(v => [v.ts, v.dia]) },
      { name: 'Pulso', c: C.pulse, pts: pul.map(v => [v.ts, v.pulse]), dash: true }
    ];
    for (const s of series) {
      if (!s.pts.length) continue;
      const pts = s.pts.slice().sort((a, b) => a[0] - b[0]);
      color('setDrawColor', s.c); doc.setLineWidth(0.5);
      if (s.dash) doc.setLineDashPattern([1.2, 0.9], 0);
      for (let i = 1; i < pts.length; i++) doc.line(X(pts[i - 1][0]), Y(pts[i - 1][1]), X(pts[i][0]), Y(pts[i][1]));
      doc.setLineDashPattern([], 0);
      if (pts.length <= 70) { color('setFillColor', s.c); pts.forEach(p => doc.circle(X(p[0]), Y(p[1]), 0.65, 'F')); }
    }
    // leyenda
    let lx = pl;
    const ly = y + h + 1;
    series.forEach(s => {
      color('setDrawColor', s.c); doc.setLineWidth(0.8);
      if (s.dash) doc.setLineDashPattern([1.2, 0.9], 0);
      doc.line(lx, ly - 1, lx + 6, ly - 1); doc.setLineDashPattern([], 0);
      font(8, 'normal'); doc.text(s.name, lx + 8, ly); lx += 30;
    });
    color('setFillColor', C.band); doc.rect(lx, ly - 2.6, 6, 3, 'F');
    font(8, 'normal'); doc.text('Sistólica normal (90-120)', lx + 8, ly);
  }

  g.ReportPDF = { load, build, ready };
})(window);
