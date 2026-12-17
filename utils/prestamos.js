// utils/prestamos.js
// Finanzas Personales — "Te deben", en funciones puras (sin Mongo) para poder
// probarlas. El controller trae los movimientos y los "no me va a pagar" y
// llama a agruparPrestamos.

// Los nombres se agrupan sin distinguir mayúsculas, tildes ni espacios de más
// ("Tobit", "tobit " y "Tobít" son la misma persona).
export const clavePersona = (nombre) =>
  String(nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

// movs: egresos 'Préstamo dado' e ingresos 'Abono de préstamo', ordenados por
//   fecha ascendente ({ _id, tipo, monto, fecha, descripcion, persona, fondo,
//   bolsaAhorro }).
// perdonados: documentos PrestamoPerdonado ({ _id, persona, monto, fecha }):
//   lo que quedaba pendiente el día que se marcó "No me va a pagar".
// Devuelve { totalTeDeben, personas: [{ persona, clave, prestado, abonado,
//   perdonado, pendiente, perdones, movimientos }] }, de mayor a menor pendiente.
export const agruparPrestamos = (movs, perdonados = []) => {
  const porPersona = new Map();
  const nueva = (nombre) => ({
    persona: nombre || 'Sin nombre',
    prestado: 0,
    abonado: 0,
    perdonado: 0,
    perdones: [],
    movimientos: [],
  });

  for (const m of movs) {
    const clave = clavePersona(m.persona) || '(sin nombre)';
    // Van en orden de fecha: el primero que crea la entrada fija el nombre.
    const p = porPersona.get(clave) || nueva(m.persona);
    if (m.tipo === 'egreso') p.prestado += m.monto;
    else p.abonado += m.monto;
    p.movimientos.push({
      _id: m._id,
      tipo: m.tipo,
      monto: m.monto,
      fecha: m.fecha,
      descripcion: m.descripcion,
      fondo: m.fondo || 'mes',
      bolsaAhorro: m.bolsaAhorro || null,
    });
    porPersona.set(clave, p);
  }

  for (const d of perdonados) {
    const p = porPersona.get(clavePersona(d.persona));
    if (!p) continue; // sin préstamos a esa persona no hay nada que perdonar
    p.perdonado += d.monto;
    p.perdones.push({ _id: d._id, monto: d.monto, fecha: d.fecha });
  }

  const personas = [...porPersona.entries()]
    .map(([clave, p]) => ({
      ...p,
      clave,
      pendiente: p.prestado - p.abonado - p.perdonado,
      movimientos: p.movimientos.reverse(),
    }))
    .sort((a, b) => b.pendiente - a.pendiente);

  return {
    // Un abono de más (pendiente negativo) no resta lo que deben los demás.
    totalTeDeben: personas.reduce((s, p) => s + Math.max(0, p.pendiente), 0),
    personas,
  };
};
