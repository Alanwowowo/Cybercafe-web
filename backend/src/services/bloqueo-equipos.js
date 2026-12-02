const colasPorEquipo = new Map();

export async function conBloqueoEquipo(equipoId, operacion) {
    const clave = equipoId.toLowerCase();
    const anterior = colasPorEquipo.get(clave) ?? Promise.resolve();

    let liberar;
    const turno = new Promise(resolve => {
        liberar = resolve;
    });

    colasPorEquipo.set(clave, turno);

    await anterior;

    try {
        return await operacion();
    } finally {
        liberar();

        if (colasPorEquipo.get(clave) === turno) {
            colasPorEquipo.delete(clave);
        }
    }
}