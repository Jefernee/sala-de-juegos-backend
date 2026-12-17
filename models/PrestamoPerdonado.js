// models/PrestamoPerdonado.js
// Finanzas Personales — "No me va a pagar" en la tarjeta "Te deben".
//
// Guarda lo que una persona quedaba debiendo el día que se marcó que no va a
// pagar. "Te deben" lo resta (prestado − abonado − perdonado), así que esa
// persona deja de aparecer. NO es un movimiento: la plata ya había salido el día
// del préstamo, así que no toca el saldo a mano, el ahorro ni los snapshots.
// "Deshacer" borra el documento y la deuda vuelve tal cual.
import mongoose from 'mongoose';

const prestamoPerdonadoSchema = new mongoose.Schema(
  {
    // Dueño. Lo asigna el backend con el id del token.
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // El nombre como se ve en "Te deben"; se compara con clavePersona.
    persona: { type: String, required: true, trim: true },
    monto: {
      type: Number,
      required: true,
      min: [1, 'El monto tiene que ser mayor que cero'],
    },
    fecha: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

prestamoPerdonadoSchema.index({ usuario: 1 });

export default mongoose.model('PrestamoPerdonado', prestamoPerdonadoSchema);
