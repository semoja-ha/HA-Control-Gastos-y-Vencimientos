'use strict';
/* Mis Vencimientos. Suelta (PWA) guarda en este dispositivo; abierta desde la integración de Home Assistant, guarda allí. */

// Lo pone home_assistant/.../www/panel.js en el marco que abre la app dentro de Home Assistant.
const HA = new URLSearchParams(location.search).has('ha') ? window.frameElement?.puente : null;
document.documentElement.classList.toggle('en-ha', !!HA);

const K_ITEMS = 'mv-items-v1';
const K_CFG = 'mv-settings-v1';

const TIPOS = {
  suscripcion: { n: 'Suscripción', i: '📺', fecha: 'Próxima renovación / cobro', hecho: 'Renovada' },
  seguro:      { n: 'Seguro', i: '🛡️', fecha: 'Fecha de renovación', hecho: 'Renovado' },
  luz:         { n: 'Luz', i: '💡', fecha: 'Próxima factura', hecho: 'Pagada' },
  gas:         { n: 'Gas', i: '🔥', fecha: 'Próxima factura', hecho: 'Pagada' },
  agua:        { n: 'Agua', i: '💧', fecha: 'Próxima factura', hecho: 'Pagada' },
  telefono:    { n: 'Teléfono / Internet', i: '📶', fecha: 'Próxima factura', hecho: 'Pagada' },
  itv:         { n: 'ITV', i: '🚗', fecha: 'Fecha límite de la ITV', hecho: 'ITV pasada' },
  otro:        { n: 'Otro', i: '📄', fecha: 'Próxima fecha', hecho: 'Hecho' },
};
// "Otro" admite concepto e icono propios; cada concepto es un grupo más en los filtros y en el gasto.
const ICONOS = { '': '📄 Documento', '🏠': 'Casa', '🏢': 'Comunidad', '🎓': 'Estudios', '🏋️': 'Deporte', '🏥': 'Salud', '🐾': 'Mascota', '🚗': 'Vehículo',
  '🅿️': 'Garaje', '🏦': 'Banco', '💳': 'Tarjeta', '🏛️': 'Impuestos', '🌐': 'Web', '🔧': 'Mantenimiento', '✈️': 'Viajes', '🎁': 'Regalos' };
const tipoDe = it => {
  const t = TIPOS[it.tipo] || TIPOS.otro;
  return t === TIPOS.otro ? { ...t, n: it.concepto || t.n, i: it.icono || t.i } : t;
};
const grupoDe = it => TIPOS[it.tipo] && it.tipo !== 'otro' ? it.tipo : it.concepto ? 'otro:' + plano(it.concepto) : 'otro';
function grupos(lista) {
  const m = new Map(), orden = Object.keys(TIPOS), lugar = k => orden.indexOf(k.split(':')[0]);
  for (const it of lista) {
    const k = grupoDe(it);
    if (!m.has(k) || (k.includes(':') && it.icono && m.get(k).i === TIPOS.otro.i)) m.set(k, TIPOS[k] || tipoDe(it));
  }
  return [...m].sort(([a], [b]) => lugar(a) - lugar(b) || a.localeCompare(b));
}
const PERIODOS = { 1: 'Mensual', 2: 'Bimestral', 3: 'Trimestral', 6: 'Semestral', 12: 'Anual', 24: 'Cada 2 años', 0: 'Una sola vez' };

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n || 0);

function cargar(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } }
let items = HA ? [] : cargar(K_ITEMS, []);
let cfg = Object.assign({ avisoDefecto: 7, notif: false, notificados: {} }, HA ? {} : cargar(K_CFG, {}));
let filtro = 'todos';
let editandoId = null;

/* ---------- Fechas (siempre locales, sin zona horaria) ---------- */
const pad = n => String(n).padStart(2, '0');
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoy = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
const addDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
function addMeses(d, n) {
  const y = d.getFullYear(), m = d.getMonth() + n;
  const ult = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(d.getDate(), ult));
}
const diasHasta = s => Math.round((parseD(s) - hoy()) / 864e5);
const fechaLarga = s => parseD(s).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

const margen = it => Number.isFinite(+it.aviso) ? +it.aviso : cfg.avisoDefecto;
function estado(it) {
  const d = diasHasta(it.fecha);
  if (d < 0) return 'vencido';
  if (d <= margen(it)) return 'aviso';
  return 'ok';
}
function textoDias(d) {
  if (d < -1) return `Venció hace ${-d} días`;
  if (d === -1) return 'Venció ayer';
  if (d === 0) return 'Hoy';
  if (d === 1) return 'Mañana';
  return `En ${d} días`;
}

/* ---------- ITV (cálculo orientativo, normativa española) ---------- */
function proximaITV(f) {
  if (f.tipoVehiculo === 'otro' || !f.fechaMatriculacion) return null;
  const mat = parseD(f.fechaMatriculacion);
  const primera = addMeses(mat, 48);
  if (!f.ultimaITV) return iso(primera);
  const ult = parseD(f.ultimaITV);
  if (f.tipoVehiculo === 'moto') return iso(addMeses(ult, 24));
  // Turismo: cada 2 años mientras no supere 10 años; después anual.
  const bienal = addMeses(ult, 24);
  return iso(bienal <= addMeses(mat, 120) ? bienal : addMeses(ult, 12));
}

/* ---------- Guardado ---------- */
function guardar() {
  if (HA) return guardarEnHA();
  localStorage.setItem(K_ITEMS, JSON.stringify(items));
  localStorage.setItem(K_CFG, JSON.stringify(cfg));
  pasarDatosAlSW();
  render();
  comprobarAvisos();
}
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/* ---------- Home Assistant: solo se envía lo que cambia, para no pisar lo que haga otro aparato ---------- */
let base = null; // lo último que se sabe guardado: { items: Map id -> JSON, aviso }
const foto = () => ({ items: new Map(items.map(it => [it.id, JSON.stringify(it)])), aviso: cfg.avisoDefecto });
function recibirDeHA(d) {
  items = normalizar(d.items);
  cfg.avisoDefecto = d.avisoDefecto;
  base = foto();
  render();
  if ($('#dlgHist').open) renderHist();
}
async function guardarEnHA() {
  if (!base) return toast('Aún no hay conexión con Home Assistant');
  const antes = base, ahora = foto();
  const cambio = {
    cambios: items.filter(it => antes.items.get(it.id) !== ahora.items.get(it.id)),
    borrados: [...antes.items.keys()].filter(id => !ahora.items.has(id)),
  };
  if (ahora.aviso !== antes.aviso) cambio.avisoDefecto = ahora.aviso;
  base = ahora;
  render();
  if (!cambio.cambios.length && !cambio.borrados.length && cambio.avisoDefecto == null) return;
  try { await HA.guardar(cambio); }
  catch (e) {
    // Lo que se ve tiene que ser lo que hay guardado: se vuelve a lo anterior.
    recibirDeHA({ items: [...antes.items.values()].map(s => JSON.parse(s)), avisoDefecto: antes.aviso });
    preguntar(`No se ha guardado el último cambio (${e?.message || 'sin conexión con Home Assistant'}). Vuelve a intentarlo.`, { no: '' });
  }
}
async function conectarHA() {
  try { await HA.suscribir(recibirDeHA); }
  catch (e) {
    $('#lista').innerHTML = `<div class="vacio"><p>No se han podido leer los datos de Home Assistant.<br>${esc(e?.message || '')}</p></div>`;
  }
}

/* ---------- Preguntas (confirm y prompt no van bien en la app móvil de Home Assistant) ---------- */
function preguntar(texto, { si = 'Aceptar', no = 'Cancelar', otro = '', valor = null } = {}) {
  const d = $('#dlgPregunta'), campo = $('#pregValor');
  $('#pregTexto').textContent = texto;
  $('#pregSi').textContent = si;
  $('#pregNo').textContent = no; $('#pregNo').hidden = !no;
  $('#pregOtro').textContent = otro; $('#pregOtro').hidden = !otro;
  campo.hidden = valor == null; campo.value = valor ?? '';
  d.returnValue = '';
  d.showModal();
  return new Promise(ok => d.addEventListener('close', () =>
    ok(d.returnValue === 'si' ? (valor == null ? true : campo.value) : d.returnValue === 'otro' ? 'otro' : null), { once: true }));
}

/* ---------- Render ---------- */
function render() {
  $('#hoy').textContent = hoy().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const activos = items.filter(it => !it.archivado);

  // Resumen
  const atencion = activos.filter(it => estado(it) !== 'ok').length;
  $('#stAtencion').textContent = atencion;
  $('#stAtencion').parentElement.classList.toggle('alerta', atencion > 0);
  const mensual = activos.reduce((s, it) => {
    const p = +it.periodo, imp = +it.importe;
    return (it.tipo !== 'itv' && p > 0 && imp > 0) ? s + imp / p : s;
  }, 0);
  $('#stMes').textContent = eur(mensual);
  $('#stAnio').textContent = eur(mensual * 12);

  $('#btnGasto').hidden = !items.some(it => it.pagos?.length || estimados(it).length);

  // Filtros
  const presentes = grupos(activos);
  if (filtro !== 'todos' && !presentes.some(([k]) => k === filtro)) filtro = 'todos';
  $('#filtros').innerHTML = presentes.length < 2 ? '' :
    [['todos', 'Todos'], ...presentes.map(([k, t]) => [k, `${t.i} ${t.n}`])]
      .map(([v, n]) => `<button class="chip ${filtro === v ? 'on' : ''}" data-filtro="${esc(v)}">${esc(n)}</button>`).join('');

  renderGastoFiltro();

  // Lista
  const lista = activos.filter(it => filtro === 'todos' || grupoDe(it) === filtro)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre));
  if (!lista.length && HA && !base) return;
  if (!lista.length) {
    $('#lista').innerHTML = `<div class="vacio"><div class="big">🗓️</div>
      <p>Aún no hay nada.<br>Pulsa <b>＋</b> para añadir una suscripción, un seguro, la luz, el gas o la ITV del coche.</p></div>`;
    return;
  }
  let html = '', grupoAnt = '';
  const anio = hoy().getFullYear();
  for (const it of lista) {
    const st = estado(it);
    const g = st === 'ok' ? 'Más adelante' : 'Requieren atención';
    if (g !== grupoAnt) { html += `<h2 class="grupo">${g}</h2>`; grupoAnt = g; }
    const t = tipoDe(it);
    const sub = [t.n, it.tipo === 'itv' ? it.matricula : it.compania].filter(Boolean).join(' · ');
    const gas = gastado([it], f => +f.slice(0, 4) === anio);
    const per = it.tipo === 'itv' ? '' : (+it.periodo ? ' / ' + PERIODOS[it.periodo].toLowerCase() : '');
    html += `<article class="card ${st}" data-id="${esc(it.id)}">
      <div class="ico" aria-hidden="true">${esc(t.i)}</div>
      <div><h3>${esc(it.nombre)}</h3><p class="sub">${esc(sub)}</p></div>
      <div class="der"><span class="pill">${textoDias(diasHasta(it.fecha))}</span>
        ${+it.importe > 0 ? `<span class="imp">${eur(+it.importe)}${esc(per)}</span>` : ''}
        ${gas.total > 0 ? `<span class="imp">${gas.est ? 'Gastado' : 'Pagado'} en ${anio}: <b>${gas.est ? '≈ ' : ''}${eur(gas.total)}</b></span>` : ''}</div>
      <p class="sub" style="grid-column:2/-1;margin:0">${esc(t.fecha)}: <b>${fechaLarga(it.fecha)}</b> · aviso ${margen(it)} d antes</p>
      ${textoSubida(it)}
      <div class="acts">
        <button class="btn small" data-act="hecho">✓ ${t.hecho}</button>
        ${HA ? '' : !it.cal ? '<button class="btn ghost small" data-act="cal" title="Añadir al calendario del móvil">📅 Calendario</button>'
          : calDesfasado(it) ? '<button class="btn ghost small warn" data-act="cal" title="Has cambiado datos: vuelve a enviarlo para sustituir el evento">📅 Actualizar calendario</button>'
          : '<button class="btn ghost small" data-act="cal" title="Ya está en el calendario; pulsa para enviarlo de nuevo">📅 En el calendario ✓</button>'}
        <button class="btn ghost small" data-act="pagos">🧾 Pagos${it.pagos?.length ? ` (${it.pagos.length})` : ''}</button>
        <button class="btn ghost small" data-act="editar">✎ Editar</button>
      </div>
    </article>`;
  }
  $('#lista').innerHTML = html;
}

/* ---------- Formulario ---------- */
const frm = $('#frmItem');
$('#fTipo').innerHTML = Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${t.i} ${t.n}</option>`).join('');
$('#fPeriodo').innerHTML = Object.entries(PERIODOS).sort((a, b) => (+a[0] || 99) - (+b[0] || 99))
  .map(([k, n]) => `<option value="${k}">${n}</option>`).join('');

$('#fIcono').innerHTML = Object.entries(ICONOS).map(([k, n]) => `<option value="${k}">${k ? k + ' ' : ''}${n}</option>`).join('');

function ajustarFormPorTipo() {
  const tipo = frm.tipo.value;
  frm.classList.toggle('es-itv', tipo === 'itv');
  frm.classList.toggle('es-sus', tipo === 'suscripcion');
  frm.classList.toggle('es-otro', tipo === 'otro');
  $('#lblFecha').textContent = TIPOS[tipo].fecha;
  $('#lblNombre').textContent = tipo === 'itv' ? 'Vehículo' : 'Nombre';
  frm.nombre.placeholder = tipo === 'itv' ? 'Coche familiar, moto…' : 'Seguro del hogar, Internet, Gimnasio…';
}
frm.tipo.addEventListener('change', ajustarFormPorTipo);

function abrirForm(it) {
  editandoId = it?.id || null;
  frm.reset();
  const [tipo, propio] = (filtro === 'todos' ? 'suscripcion' : filtro).split(':');
  const igual = propio && items.find(x => grupoDe(x) === filtro); // desde el filtro de un concepto propio, se propone ese
  $('#conceptos').innerHTML = grupos(items).filter(([k]) => k.includes(':')).map(([, t]) => `<option value="${esc(t.n)}">`).join('');
  const v = it || { tipo, concepto: igual?.concepto, icono: igual?.icono, periodo: 1, aviso: cfg.avisoDefecto, tipoVehiculo: 'turismo' };
  for (const el of frm.elements) if (el.name && v[el.name] != null) el.value = v[el.name];
  if (!it && v.tipo !== 'suscripcion') frm.periodo.value = ({ seguro: 12, luz: 1, gas: 2, agua: 3, telefono: 1 })[v.tipo] ?? 1;
  $('#dlgTitulo').textContent = it ? 'Editar' : 'Nuevo';
  $('#btnBorrar').hidden = !it;
  ajustarFormPorTipo();
  $('#dlgItem').showModal();
}

frm.tipo.addEventListener('change', () => {
  if (editandoId) return;
  frm.periodo.value = ({ suscripcion: 1, seguro: 12, luz: 1, gas: 2, agua: 3, telefono: 1, otro: 12 })[frm.tipo.value] ?? 1;
});

function calcularITVForm(silencioso) {
  const f = { tipoVehiculo: frm.tipoVehiculo.value, fechaMatriculacion: frm.fechaMatriculacion.value, ultimaITV: frm.ultimaITV.value };
  const r = proximaITV(f);
  if (r) { frm.fecha.value = r; if (!silencioso) toast(`Próxima ITV: ${fechaLarga(r)}`); }
  else if (!silencioso) toast(f.tipoVehiculo === 'otro' ? 'Para "Otro" pon la fecha a mano.' : 'Indica la fecha de matriculación.');
}
$('#btnCalcITV').addEventListener('click', () => calcularITVForm(false));
[frm.fechaMatriculacion, frm.ultimaITV, frm.tipoVehiculo].forEach(el =>
  el.addEventListener('change', () => { if (!frm.fecha.value) calcularITVForm(true); }));

frm.addEventListener('submit', e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(frm));
  const datos = {
    tipo: d.tipo, nombre: d.nombre.trim(), compania: d.compania.trim(), fecha: d.fecha,
    periodo: d.tipo === 'itv' ? 0 : +d.periodo,
    importe: d.importe === '' ? null : Math.round(+d.importe * 100) / 100,
    aviso: d.aviso === '' ? cfg.avisoDefecto : Math.max(0, Math.round(+d.aviso)),
    referencia: d.referencia.trim(), notas: d.notas.trim(),
    alta: d.tipo === 'suscripcion' ? d.alta : '',
    concepto: d.tipo === 'otro' ? d.concepto.trim() : '', icono: d.tipo === 'otro' ? d.icono : '',
  };
  if (d.tipo === 'itv') Object.assign(datos, {
    matricula: d.matricula.trim().toUpperCase(), tipoVehiculo: d.tipoVehiculo,
    fechaMatriculacion: d.fechaMatriculacion, ultimaITV: d.ultimaITV,
  });
  if (editandoId) {
    const it = items.find(x => x.id === editandoId);
    if (!it) { $('#dlgItem').close(); return toast('Ya no existe: lo han borrado en otro aparato'); }
    if (it.fecha !== datos.fecha) delete it.dia;
    Object.assign(it, datos);
  } else {
    items.push({ id: nuevoId(), creado: iso(hoy()), pagos: [], ...datos });
  }
  $('#dlgItem').close();
  guardar();
  toast('Guardado');
});

$('#btnBorrar').addEventListener('click', async () => {
  const it = items.find(x => x.id === editandoId);
  if (!it) return;
  const n = it.pagos?.length;
  if (!await preguntar(`¿Borrar "${it.nombre}"?` + (n ? `\n\nTambién se borra su historial (${n} pago${n === 1 ? '' : 's'}), que deja de contar en el gasto real.` : ''), { si: 'Borrar' })) return;
  const copia = structuredClone(items);
  items = items.filter(x => x.id !== editandoId);
  $('#dlgItem').close();
  guardar();
  toast(it.cal && !HA ? 'Borrado. Quítalo también de tu calendario' : 'Borrado', () => { items = copia; guardar(); });
});
document.querySelectorAll('[data-cerrar]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

/* ---------- Acciones de tarjeta ---------- */
$('#lista').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const it = items.find(x => x.id === b.closest('[data-id]').dataset.id); if (!it) return;
  if (b.dataset.act === 'editar') abrirForm(it);
  if (b.dataset.act === 'cal') descargarIcs([it], `${it.nombre}.ics`);
  if (b.dataset.act === 'hecho') abrirPago(it, 'hecho');
  if (b.dataset.act === 'pagos') abrirHist(it);
});
$('#filtros').addEventListener('click', e => {
  const b = e.target.closest('[data-filtro]'); if (!b) return;
  filtro = b.dataset.filtro; render();
});
$('#btnNuevo').addEventListener('click', () => abrirForm(null));

/* ---------- Pagos ---------- */
const esFecha = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const centimos = n => Math.round(n * 100) / 100;
const fechaCorta = s => s.split('-').reverse().join('/');
const conImporte = it => (it.pagos || []).filter(p => p.imp != null);
const pagadoEn = (it, anio) => centimos(conImporte(it).filter(p => +p.f.slice(0, 4) === anio).reduce((s, p) => s + p.imp, 0));
// Datos de versiones anteriores: solo guardaban la fecha en que se marcó como hecho.
function normalizar(lista) {
  for (const it of lista) {
    const pagos = Array.isArray(it.pagos) ? it.pagos : (it.historial || []).map(h => ({ f: h.f, imp: null, de: h.de }));
    it.pagos = pagos.filter(p => p && esFecha(p.f))
      .map(p => ({ ...p, id: p.id || nuevoId(), imp: Number.isFinite(p.imp) ? p.imp : null }));
    delete it.historial;
  }
  return lista;
}
normalizar(items);

// Último pago frente al de hace un año (o, si no hay y el importe suele ser fijo, el más antiguo de ese año).
function subida(it) {
  const ps = conImporte(it).sort((a, b) => a.f.localeCompare(b.f));
  if (ps.length < 2) return null;
  const ult = ps.at(-1), previos = ps.slice(0, -1);
  const objetivo = addMeses(parseD(ult.f), -12);
  const lejos = p => Math.abs(parseD(p.f) - objetivo) / 864e5;
  let ref = [...previos].sort((a, b) => lejos(a) - lejos(b))[0];
  if (lejos(ref) > 45) {
    if (['luz', 'gas', 'agua'].includes(it.tipo)) return null; // cambian con la estación: solo comparar con hace un año
    ref = previos.find(p => parseD(p.f) >= objetivo) || previos.at(-1);
  }
  if (!(ref.imp > 0)) return null;
  const pct = Math.round((ult.imp / ref.imp - 1) * 100);
  return pct >= 3 ? { pct, ref, ult } : null;
}
function textoSubida(it) {
  const s = subida(it);
  return s ? `<p class="subida">▲ Ha subido un ${s.pct} % desde el ${fechaCorta(s.ref.f)} (${eur(s.ref.imp)} → ${eur(s.ult.imp)})</p>` : '';
}

/* Pasa al siguiente vencimiento. Devuelve false si se cancela. */
async function avanzar(it, fPago) {
  if (it.tipo === 'itv') {
    // Pasada hasta 30 días antes del vencimiento, se conserva la fecha; si no, cuenta desde el día en que se pasó.
    const d = Math.round((parseD(it.fecha) - parseD(fPago)) / 864e5);
    const base = (d >= 0 && d <= 30) ? it.fecha : fPago;
    let sig = proximaITV({ ...it, ultimaITV: base });
    if (!sig) {
      const meses = await preguntar('¿Dentro de cuántos meses toca la siguiente ITV?', { valor: '12' });
      if (meses === null) return false;
      sig = iso(addMeses(parseD(base), Math.max(1, parseInt(meses, 10) || 12)));
    }
    it.ultimaITV = base; it.fecha = sig;
  } else if (+it.periodo > 0) {
    // Se recuerda el día original: del 31 de enero pasa al 28 de febrero y vuelve al 31 de marzo.
    const d = parseD(it.fecha), dia = it.dia || d.getDate();
    const sig = addMeses(new Date(d.getFullYear(), d.getMonth(), 1), +it.periodo);
    if (dia > 28) it.dia = dia;
    it.fecha = iso(new Date(sig.getFullYear(), sig.getMonth(), Math.min(dia, new Date(sig.getFullYear(), sig.getMonth() + 1, 0).getDate())));
  }
  else it.archivado = true;
  return true;
}

const frmP = $('#frmPago');
let pagoCtx = null; // { id, modo: 'hecho' | 'nuevo' | 'editar', pagoId }
function abrirPago(it, modo, pago) {
  pagoCtx = { id: it.id, modo, pagoId: pago?.id };
  const t = TIPOS[it.tipo] || TIPOS.otro;
  frmP.reset();
  $('#pagoTitulo').textContent = modo === 'hecho' ? `${it.nombre}: ${t.hecho.toLowerCase()}` : modo === 'editar' ? 'Corregir pago' : 'Añadir pago';
  $('#pagoSub').textContent = modo === 'hecho' ? `Vencimiento del ${fechaLarga(it.fecha)}. Al guardar pasa al siguiente.` : it.nombre;
  frmP.f.max = iso(hoy());
  frmP.f.value = pago?.f || iso(hoy());
  frmP.imp.value = (pago ? pago.imp : it.importe) ?? '';
  $('#pagoHabitual').hidden = modo !== 'hecho';
  frmP.habitual.checked = modo === 'hecho' && !['luz', 'gas', 'agua'].includes(it.tipo);
  $('#dlgPago').showModal();
}
frmP.addEventListener('submit', async e => {
  e.preventDefault();
  let it = items.find(x => x.id === pagoCtx.id); if (!it) return $('#dlgPago').close();
  const f = frmP.f.value, imp = frmP.imp.value === '' ? null : centimos(+frmP.imp.value);
  const copia = structuredClone(items), { modo } = pagoCtx;
  if (modo === 'editar') Object.assign(it.pagos.find(p => p.id === pagoCtx.pagoId) || {}, { f, imp });
  else {
    const de = it.fecha;
    const nuevo = { ...it };
    if (modo === 'hecho' && !await avanzar(nuevo, f)) return;
    it = items.find(x => x.id === pagoCtx.id); if (!it) return; // pudo cambiar mientras se preguntaba
    Object.assign(it, nuevo, { pagos: [...it.pagos, { id: nuevoId(), f, imp, ...(modo === 'hecho' && { de }) }] });
    if (modo === 'hecho' && frmP.habitual.checked && imp != null) it.importe = imp;
  }
  $('#dlgPago').close();
  guardar();
  if ($('#dlgHist').open) renderHist();
  if (modo === 'hecho') toast(it.archivado ? `${it.nombre}: archivado` : `${it.nombre}: siguiente ${fechaLarga(it.fecha)}`,
    () => { items = copia; guardar(); });
});

/* Pagos de una compañía */
let histId = null;
function abrirHist(it) { histId = it.id; renderHist(); $('#dlgHist').showModal(); }
function renderHist() {
  const it = items.find(x => x.id === histId); if (!it) return;
  $('#histTitulo').textContent = `Pagos: ${it.nombre}`;
  const anio = hoy().getFullYear();
  const pagado = a => pagadoEn(it, a), est = estimados(it);
  $('#histResumen').textContent = it.pagos.length
    ? `Pagado en ${anio}: ${eur(pagado(anio))} · en ${anio - 1}: ${eur(pagado(anio - 1))}` : 'Aún no hay pagos guardados.';
  if (est.length) $('#histResumen').textContent += ` Estimado sin pago guardado desde el ${fechaCorta(inicioEstimado(it))}: ${est.length} cobro${est.length === 1 ? '' : 's'}, ${eur(suma(est))}.`;
  $('#histLista').innerHTML = [...it.pagos].sort((a, b) => b.f.localeCompare(a.f)).map(p =>
    `<div class="pago" data-pago="${esc(p.id)}"><span>${fechaCorta(p.f)}</span><b>${p.imp == null ? 'sin importe' : eur(p.imp)}</b>
     <button type="button" class="link" data-p="editar" aria-label="Corregir pago">✎</button>
     <button type="button" class="link" style="color:var(--bad)" data-p="borrar" aria-label="Borrar pago">✕</button></div>`).join('');
}
$('#btnPagoNuevo').addEventListener('click', () => abrirPago(items.find(x => x.id === histId), 'nuevo'));
$('#histLista').addEventListener('click', async e => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  let it = items.find(x => x.id === histId);
  const p = it.pagos.find(x => x.id === b.closest('[data-pago]').dataset.pago);
  if (b.dataset.p === 'editar') return abrirPago(it, 'editar', p);
  if (!await preguntar(`¿Borrar el pago del ${fechaCorta(p.f)}?`, { si: 'Borrar' })) return;
  it = items.find(x => x.id === histId); if (!it) return;
  it.pagos = it.pagos.filter(x => x.id !== p.id);
  guardar(); renderHist();
});

/* Estimación: cobros de suscripciones que no tienen pago guardado. Se calculan al mostrar; nunca se guardan.
   Empieza en enero del año en que se apuntó (las primeras no guardaban ese dato: 2026) o en la fecha de alta, si es posterior. */
const inicioEstimado = it => {
  const enero = `${(it.creado || '2026').slice(0, 4)}-01-01`;
  return it.alta > enero ? it.alta : enero;
};
const suma = l => centimos(l.reduce((s, p) => s + p.imp, 0));
const distancia = (a, b) => Math.abs(parseD(a) - parseD(b)) / 864e5;
function fechasDeCobro(it, anio) {
  const per = +it.periodo;
  if (!(per > 0) || it.archivado || it.tipo === 'itv') return [];
  const d = parseD(it.fecha), dia = it.dia || d.getDate(), r = [];
  const mes = (d.getFullYear() - anio) * 12 + d.getMonth();
  for (let m = ((mes % per) + per) % per; m < 12; m += per)
    r.push(iso(new Date(anio, m, Math.min(dia, new Date(anio, m + 1, 0).getDate()))));
  return r;
}
function estimados(it) {
  if (it.tipo !== 'suscripcion') return [];
  const tope = Math.min(45, 15 * +it.periodo), libres = [...it.pagos], conImp = conImporte(it), r = [];
  const cuando = p => p.de || p.f, desde = inicioEstimado(it), fechas = [];
  for (let a = +desde.slice(0, 4); a <= hoy().getFullYear(); a++) fechas.push(...fechasDeCobro(it, a));
  for (const f of fechas) {
    if (f < desde || f >= it.fecha || f > iso(hoy())) continue; // lo que aún no toca o está sin marcar no se da por gastado
    const p = libres.sort((a, b) => distancia(cuando(a), f) - distancia(cuando(b), f))[0];
    if (p && distancia(cuando(p), f) <= tope) { libres.shift(); continue; }
    const cerca = [...conImp].sort((a, b) => distancia(a.f, f) - distancia(b.f, f))[0]; // el precio que había por esas fechas
    const imp = cerca ? cerca.imp : +it.importe;
    if (imp > 0) r.push({ f, imp });
  }
  return r;
}
/* Gastado (pagos guardados + estimados) por los elementos dados, en las fechas que cumplan `vale`. */
function gastado(lista, vale) {
  const real = suma(lista.flatMap(conImporte).filter(p => vale(p.f))), est = suma(lista.flatMap(estimados).filter(p => vale(p.f)));
  return { real, est, total: centimos(real + est) };
}
function renderGastoFiltro() {
  const caja = $('#gastoFiltro');
  caja.hidden = filtro === 'todos';
  if (caja.hidden) return;
  const lista = items.filter(it => grupoDe(it) === filtro), h = iso(hoy()), anio = +h.slice(0, 4);
  const mes = gastado(lista, f => f.slice(0, 7) === h.slice(0, 7)), ano = gastado(lista, f => +f.slice(0, 4) === anio);
  const falta = lista.reduce((s, it) => s + fechasDeCobro(it, anio).filter(f => f >= it.fecha).length * (+it.importe || 0), 0);
  const dato = (n, txt) => `<div class="stat"><span class="big">${eur(n)}</span><span class="muted">${txt}</span></div>`;
  caja.innerHTML = `<div class="stats">${dato(mes.total, `gastado en ${hoy().toLocaleDateString('es-ES', { month: 'long' })}`)}
    ${dato(ano.total, `gastado en ${anio}`)}${dato(ano.total + falta, `previsto todo ${anio}`)}</div>
    ${ano.est > 0 ? `<p class="muted tiny">Pagos guardados: ${eur(ano.real)} · Estimado de los cobros sin pago guardado: ${eur(ano.est)}</p>` : ''}`;
}

/* Gasto real por año y tipo */
function gastoPorTipo(anio, hasta) {
  const r = {}, vale = f => +f.slice(0, 4) === anio && f.slice(5) <= hasta;
  for (const it of items) { const g = gastado([it], vale); const k = grupoDe(it); if (g.total) r[k] = (r[k] || 0) + g.total; }
  return r;
}
function renderGasto() {
  const a = +$('#gastoAnio').value, enCurso = a === hoy().getFullYear();
  const hasta = enCurso ? iso(hoy()).slice(5) : '12-31'; // el año en curso se compara con el mismo tramo del anterior
  const act = gastoPorTipo(a, hasta), ant = gastoPorTipo(a - 1, hasta);
  const primero = items.flatMap(conImporte).map(p => p.f).sort()[0] || '';
  const comparable = !!primero && primero <= `${a - 1}-01-31`;
  const total = o => Object.values(o).reduce((s, n) => s + n, 0);
  const fila = (n, x = 0, y = 0) => {
    const pct = comparable && y > 0 ? Math.round((x / y - 1) * 100) : null;
    return `<tr><td>${n}</td><td>${eur(x)}</td><td>${eur(y)}</td><td class="${pct > 0 ? 'sube' : pct < 0 ? 'baja' : ''}">${pct == null ? '–' : (pct > 0 ? '+' : '') + pct + ' %'}</td></tr>`;
  };
  $('#gastoTabla').innerHTML = `<table class="tabla"><thead><tr><th>Tipo</th><th>${a}</th><th>${a - 1}</th><th>Cambio</th></tr></thead><tbody>
    ${grupos(items).filter(([k]) => act[k] || ant[k]).map(([k, t]) => fila(esc(`${t.i} ${t.n}`), act[k], ant[k])).join('')}
    ${fila('Total', total(act), total(ant))}</tbody></table>`;
  const est = gastado(items, f => [a, a - 1].includes(+f.slice(0, 4)) && f.slice(5) <= hasta).est;
  const sinImp = items.flatMap(it => it.pagos).filter(p => p.imp == null).length;
  $('#gastoNota').textContent = [
    enCurso && `Los dos años cuentan solo hasta el ${fechaCorta(iso(hoy())).slice(0, 5)}, para comparar el mismo tramo.`,
    !comparable && `No se calcula el cambio porque no hay pagos guardados desde principios de ${a - 1}.`,
    est > 0 && `Incluye ${eur(est)} estimados de suscripciones sin pago guardado.`,
    sinImp && `${sinImp} pago(s) sin importe no cuentan.`,
  ].filter(Boolean).join(' ');
}
$('#gastoAnio').addEventListener('change', renderGasto);
$('#btnGasto').addEventListener('click', () => {
  const anios = [...new Set([hoy().getFullYear(), ...items.flatMap(it => [...it.pagos, ...estimados(it)]).map(p => +p.f.slice(0, 4))])].sort((a, b) => b - a);
  $('#gastoAnio').innerHTML = anios.map(a => `<option>${a}</option>`).join('');
  renderGasto(); $('#dlgGasto').showModal();
});

/* ---------- Importar lo que encuentra analizar_extracto.py ---------- */
const plano = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
let extracto = [];
function emparejar(x, usados) {
  const libres = items.filter(it => !usados.has(it.id));
  const unica = it => it.compania && items.filter(o => o.tipo === it.tipo && plano(o.compania) === plano(it.compania)).length === 1
    && extracto.filter(o => o.tipo === it.tipo && plano(o.compania) === plano(it.compania)).length === 1;
  return libres.find(it => it.id === x.id) || (x.clave && libres.find(it => it.clave === x.clave))
    || libres.find(it => it.tipo === x.tipo && plano(it.nombre) === plano(x.nombre))
    || libres.find(it => it.tipo === x.tipo && x.compania && plano(it.compania) === plano(x.compania) && unica(it));
}
function abrirExtracto(lista) {
  extracto = lista;
  const usados = new Set(), vacia = !items.length;
  $('#extLista').innerHTML = lista.map((x, i) => {
    const m = emparejar(x, usados); if (m) usados.add(m.id);
    const n = x.pagos?.length || 0;
    const op = (v, txt, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(txt)}</option>`;
    return `<div class="ext"><span>${(TIPOS[x.tipo] || TIPOS.otro).i} <b>${esc(x.nombre)}</b> · ${n} pago${n === 1 ? '' : 's'} · ${eur(+x.importe)}</span>
      <select name="e${i}" aria-label="Destino de ${esc(x.nombre)}">${op('', 'No importar', !m && !vacia)}${op('+', '＋ Añadir como nueva', !m && vacia)}
      ${items.map(it => op(it.id, `Añadir pagos a: ${it.nombre}`, it === m)).join('')}</select></div>`;
  }).join('');
  $('#dlgAjustes').close();
  $('#dlgExtracto').showModal();
}
// Un pago a 10 días o menos de otro ya guardado (o de su vencimiento) es el mismo pago.
function fusionarPagos(it, nuevos) {
  const previos = [...it.pagos];
  const cerca = (a, b) => a && b && Math.abs(parseD(a) - parseD(b)) <= 10 * 864e5;
  let n = 0;
  for (const p of nuevos) {
    const ya = previos.find(q => cerca(q.f, p.f) || cerca(q.de, p.f));
    if (!ya) { it.pagos.push(p); n++; } else if (ya.imp == null) { ya.imp = p.imp; ya.f = p.f; n++; }
  }
  return n;
}
$('#frmExtracto').addEventListener('submit', e => {
  e.preventDefault();
  const copia = structuredClone(items), d = new FormData(e.target);
  let pagos = 0, nuevas = 0;
  normalizar(extracto).forEach((x, i) => {
    const v = d.get('e' + i); if (!v) return;
    if (v === '+') { items.push({ creado: iso(hoy()), ...x, id: nuevoId() }); nuevas++; pagos += x.pagos.length; return; }
    const it = items.find(o => o.id === v); if (!it) return;
    if (!it.clave) it.clave = x.clave;
    pagos += fusionarPagos(it, x.pagos);
  });
  $('#dlgExtracto').close();
  guardar();
  toast(`Importado: ${nuevas} nuevas, ${pagos} pagos`, () => { items = copia; guardar(); });
});

/* ---------- Calendario (.ics): avisos nativos del móvil aunque la app esté cerrada ---------- */
const icsEsc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function icsTrigger(diasAntes) { // aviso a las 9:00 del día correspondiente (evento de día completo)
  const h = 9 - 24 * diasAntes;
  return h >= 0 ? `PT${h}H` : `-PT${-h}H`;
}
function icsDoble(line) { // líneas de máx. 75 octetos
  const out = []; let s = line;
  while (s.length > 73) { out.push(s.slice(0, 73)); s = ' ' + s.slice(73); }
  out.push(s); return out.join('\r\n');
}
function generarIcs(lista) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  // UID fijo por elemento + SEQUENCE creciente: el calendario sustituye el evento en vez de duplicarlo.
  const seq = Math.floor(Date.now() / 1000);
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mis Vencimientos//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const it of lista) {
    const t = tipoDe(it);
    const ini = it.fecha.replace(/-/g, ''), fin = iso(addDias(parseD(it.fecha), 1)).replace(/-/g, '');
    const desc = [t.fecha, it.compania && `Compañía: ${it.compania}`, it.matricula && `Matrícula: ${it.matricula}`,
      +it.importe > 0 && `Importe: ${eur(+it.importe)}`, it.referencia && `Ref.: ${it.referencia}`, it.notas].filter(Boolean).join('\n');
    L.push('BEGIN:VEVENT', `UID:${it.id}@mis-vencimientos`, `SEQUENCE:${seq}`, `DTSTAMP:${stamp}`, `LAST-MODIFIED:${stamp}`,
      `DTSTART;VALUE=DATE:${ini}`, `DTEND;VALUE=DATE:${fin}`,
      `SUMMARY:${icsEsc(`${t.i} ${t.n}: ${it.nombre}`)}`, `DESCRIPTION:${icsEsc(desc)}`, 'TRANSP:TRANSPARENT');
    if (it.tipo !== 'itv' && +it.periodo > 0) L.push(`RRULE:FREQ=MONTHLY;INTERVAL=${+it.periodo}`);
    const m = margen(it);
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(`${it.nombre}: ${m ? `en ${m} días` : 'hoy'}`)}`, `TRIGGER:${icsTrigger(m)}`, 'END:VALARM');
    if (m > 0) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(`${it.nombre}: hoy`)}`, `TRIGGER:${icsTrigger(0)}`, 'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(icsDoble).join('\r\n') + '\r\n';
}
const nombreArchivo = s => s.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60);
async function compartirODescargar(texto, nombre, tipo) {
  nombre = nombreArchivo(nombre);
  const blob = new Blob([texto], { type: tipo });
  const file = new File([blob], nombre, { type: tipo });
  const movil = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  if (movil && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: nombre }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}

// Lo que se envió al calendario la última vez, para saber si hay que actualizarlo.
const firmaCal = it => ({ f: it.fecha, p: it.tipo === 'itv' ? 0 : (+it.periodo || 0), a: margen(it), n: it.nombre, t: grupoDe(it) });
function calDesfasado(it) {
  const c = it.cal, a = firmaCal(it);
  if (!c) return false;
  if (c.p !== a.p || c.a !== a.a || c.n !== a.n || c.t !== a.t) return true;
  if (c.f === a.f) return false;
  if (!a.p) return true;
  // Tras "Renovado/Pagada" la nueva fecha sigue siendo de la misma serie repetida: no hace falta actualizar.
  const d0 = parseD(c.f), d1 = parseD(a.f);
  const meses = (d1.getFullYear() - d0.getFullYear()) * 12 + d1.getMonth() - d0.getMonth();
  return meses < 0 || meses % a.p !== 0 || iso(addMeses(d0, meses)) !== a.f;
}
async function descargarIcs(lista, nombre) {
  if (!lista.length) return toast('No hay nada que exportar');
  const ok = await compartirODescargar(generarIcs(lista), nombre, 'text/calendar');
  if (!ok) return;
  for (const it of lista) it.cal = firmaCal(it);
  guardar();
  toast(lista.length > 1 ? 'Ábrelo para añadirlos o actualizarlos en el calendario' : 'Ábrelo para añadirlo o actualizarlo en el calendario');
}

/* ---------- Notificaciones ---------- */
const swReg = () => ('serviceWorker' in navigator) ? navigator.serviceWorker.getRegistration() : Promise.resolve(null);
async function notificar(titulo, cuerpo, tag) {
  const opts = { body: cuerpo, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
  const reg = await swReg();
  if (reg) return reg.showNotification(titulo, opts);
  return new Notification(titulo, opts);
}
async function comprobarAvisos() {
  if (HA) return; // avisa Home Assistant
  const pend = items.filter(it => !it.archivado && estado(it) !== 'ok');
  try { if (navigator.setAppBadge) pend.length ? await navigator.setAppBadge(pend.length) : await navigator.clearAppBadge(); } catch {}
  actualizarAvisosUI();
  if (!cfg.notif || !('Notification' in window) || Notification.permission !== 'granted') return;
  const h = iso(hoy());
  const vivos = {};
  for (const it of pend) {
    const key = `${it.id}|${it.fecha}`;
    vivos[key] = cfg.notificados[key];
    if (cfg.notificados[key] === h) continue;
    const d = diasHasta(it.fecha);
    const t = tipoDe(it);
    try {
      await notificar(`${t.i} ${it.nombre}`, `${t.fecha}: ${textoDias(d).toLowerCase()} (${fechaLarga(it.fecha)})`, 'mv-' + it.id);
      vivos[key] = h;
    } catch (e) { console.warn('Notificación', e); }
  }
  cfg.notificados = vivos;
  localStorage.setItem(K_CFG, JSON.stringify(cfg));
}
async function activarNotificaciones() {
  if (!('Notification' in window)) {
    return preguntar(esIOS() && !esStandalone()
      ? 'En iPhone las notificaciones solo funcionan con la app instalada: Compartir → Añadir a pantalla de inicio, y ábrela desde el icono.'
      : 'Este navegador no admite notificaciones. Usa la opción de calendario.', { no: '' });
  }
  const p = await Notification.requestPermission();
  cfg.notif = p === 'granted';
  localStorage.setItem(K_CFG, JSON.stringify(cfg));
  if (cfg.notif) {
    cfg.notificados = {};
    await registrarPeriodico();
    toast('Notificaciones activadas');
    comprobarAvisos();
  } else toast('Permiso denegado: actívalo en los ajustes del navegador');
  actualizarAvisosUI();
}
function actualizarAvisosUI() {
  if (HA) return;
  const soporta = 'Notification' in window;
  const ok = soporta && Notification.permission === 'granted' && cfg.notif;
  $('#estadoNotif').textContent = !soporta
    ? (esIOS() && !esStandalone() ? 'En iPhone, instala primero la app (Compartir → Añadir a pantalla de inicio).' : 'Este navegador no admite notificaciones.')
    : ok ? '✅ Notificaciones activadas: avisa al abrir la app y, en Android/Windows, también en segundo plano cuando el sistema lo permite.'
         : Notification.permission === 'denied' ? '⛔ Bloqueadas en el navegador. Actívalas en sus ajustes del sitio.' : 'Desactivadas.';
  $('#btnActivarNotif').hidden = ok;
  $('#btnProbarNotif').hidden = !ok;
  $('#notifHint').hidden = ok || !soporta || Notification.permission === 'denied' || !items.length;
}

/* ---------- Service worker: caché offline y comprobación en segundo plano ---------- */
async function pasarDatosAlSW() {
  if (!('caches' in window)) return;
  try {
    const c = await caches.open('mv-datos');
    await c.put('datos.json', new Response(JSON.stringify({ items, avisoDefecto: cfg.avisoDefecto, notif: cfg.notif }), { headers: { 'Content-Type': 'application/json' } }));
  } catch {}
}
async function registrarPeriodico() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg?.periodicSync) await reg.periodicSync.register('mv-comprobar', { minInterval: 6 * 3600e3 });
  } catch {}
}
if (!HA && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(() => { pasarDatosAlSW(); if (cfg.notif) registrarPeriodico(); }).catch(e => console.warn('SW', e));
}

/* ---------- Instalación ---------- */
const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const esStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let eventoInstalar = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); eventoInstalar = e; $('#btnInstalar').hidden = false; });
addEventListener('appinstalled', () => { $('#btnInstalar').hidden = true; toast('App instalada'); });
$('#btnInstalar').addEventListener('click', async () => {
  if (!eventoInstalar) return;
  eventoInstalar.prompt(); await eventoInstalar.userChoice; eventoInstalar = null; $('#btnInstalar').hidden = true;
});
if (!HA && esIOS() && !esStandalone() && !localStorage.getItem('mv-ios-hint')) $('#iosHint').hidden = false;
$('[data-cerrar-hint]').addEventListener('click', () => { $('#iosHint').hidden = true; localStorage.setItem('mv-ios-hint', '1'); });

/* ---------- Ajustes ---------- */
function renderArchivados() {
  const arch = items.filter(it => it.archivado);
  $('#archivados').innerHTML = arch.length ? arch.map(it =>
    `<div class="arch"><span>${esc(tipoDe(it).i)} ${esc(it.nombre)}</span>
     <span><button type="button" class="link" data-rest="${esc(it.id)}">Restaurar</button>
     <button type="button" class="link" style="color:var(--bad)" data-del="${esc(it.id)}">Borrar</button></span></div>`).join('')
    : 'Nada archivado. Los pagos de "una sola vez" se archivan al marcarlos como hechos.';
}
$('#btnAjustes').addEventListener('click', () => {
  $('#cfgAviso').value = cfg.avisoDefecto;
  actualizarAvisosUI(); renderArchivados();
  $('#dlgAjustes').showModal();
});
$('#archivados').addEventListener('click', async e => {
  const r = e.target.closest('[data-rest]'), d = e.target.closest('[data-del]');
  if (r) { const it = items.find(x => x.id === r.dataset.rest); if (it) delete it.archivado; }
  if (d) { if (!await preguntar('¿Borrar definitivamente, con sus pagos?', { si: 'Borrar' })) return; items = items.filter(x => x.id !== d.dataset.del); }
  if (r || d) { guardar(); renderArchivados(); }
});
$('#cfgAviso').addEventListener('change', e => {
  const v = Math.max(0, Math.min(365, parseInt(e.target.value, 10) || 0));
  cfg.avisoDefecto = v; e.target.value = v; guardar();
});
$('#btnActivarNotif').addEventListener('click', activarNotificaciones);
$('#btnActivarNotif2').addEventListener('click', activarNotificaciones);
$('#btnProbarNotif').addEventListener('click', () => notificar('🗓️ Mis Vencimientos', 'Así se verán los avisos.', 'mv-prueba').catch(e => preguntar(e.message, { no: '' })));
$('#btnProbarHA').addEventListener('click', () => HA.probar()
  .then(() => preguntar('Aviso de prueba enviado. Mira si te ha llegado.', { no: '' }))
  .catch(e => preguntar(`No se ha podido enviar: ${e?.message || 'error'}`, { no: '' })));
$('#btnMenu').addEventListener('click', () => HA.menu());
$('#btnIcsTodo').addEventListener('click', () => descargarIcs(items.filter(it => !it.archivado), 'mis-vencimientos.ics'));
$('#btnExportar').addEventListener('click', () =>
  compartirODescargar(JSON.stringify({ app: 'mis-vencimientos', version: 1, exportado: new Date().toISOString(), avisoDefecto: cfg.avisoDefecto, items }, null, 2),
    `mis-vencimientos-${iso(hoy())}.json`, 'application/json'));
$('#btnImportar').addEventListener('click', () => $('#fileImport').click());
$('#fileImport').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    const lista = Array.isArray(d) ? d : d.items;
    if (!Array.isArray(lista) || !lista.every(x => x && x.id && x.nombre && /^\d{4}-\d{2}-\d{2}$/.test(x.fecha))) throw new Error('formato');
    if (d.origen === 'analizar_extracto.py') return lista.length ? abrirExtracto(lista) : toast('El archivo no tiene cargos');
    const modo = items.length ? await preguntar(`La copia tiene ${lista.length} elementos. ¿Qué hago con lo que ya hay en la app?`,
      { si: 'Añadir los que falten', otro: 'Reemplazar todo' }) : 'otro';
    if (!modo) return;
    if (modo === 'otro') items = normalizar(lista);
    else { const ids = new Set(items.map(x => x.id)); items.push(...normalizar(lista.filter(x => !ids.has(x.id)))); }
    if (Number.isFinite(d.avisoDefecto)) cfg.avisoDefecto = d.avisoDefecto;
    guardar(); $('#dlgAjustes').close(); toast('Copia importada');
  } catch { preguntar('El archivo no es una copia válida de Mis Vencimientos.', { no: '' }); }
});
$('#btnBorrarTodo').addEventListener('click', async () => {
  if (!items.length) return;
  if (!await preguntar(`¿Borrar TODOS los datos ${HA ? 'de Home Assistant, para todos los aparatos' : 'de este dispositivo'}? Haz antes una copia si la necesitas.`, { si: 'Borrar todo' })) return;
  items = []; cfg.notificados = {}; guardar(); renderArchivados();
});

/* ---------- Toast ---------- */
let toastT;
function toast(msg, deshacer) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>` + (deshacer ? '<button class="link">Deshacer</button>' : '');
  if (deshacer) el.querySelector('button').onclick = () => { el.hidden = true; deshacer(); };
  el.hidden = false; clearTimeout(toastT);
  toastT = setTimeout(() => el.hidden = true, deshacer ? 6000 : 2500);
}

/* ---------- Arranque ---------- */
render();
if (HA) conectarHA();
comprobarAvisos();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); comprobarAvisos(); } });
setInterval(() => { render(); comprobarAvisos(); }, 30 * 60e3);
