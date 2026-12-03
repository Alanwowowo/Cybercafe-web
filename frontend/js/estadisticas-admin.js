function estadisticasAdministracion() {
    return {
        cargando: true,
        error: "",
        ingresosTiempo: 0,
        ingresosExtras: 0,
        ingresosTotal: 0,
        sesionesIncompletas: 0,
        usoEquipos: [],

        formatearMonto(valor) {
            return valor.toLocaleString("es-CL", {
                style: "currency",
                currency: "CLP",
            });
        },

        async init() {
            this.cargando = true;
            this.error = "";

            try {
                const api = await window.sesionCyberNetLista;

                if (!api) {
                    throw new Error("Recarga la página para verificar tu sesión.");
                }

                const [equipos, cerradas] = await Promise.all([
                    api.listarEquipos({ paraMapa: true }),
                    api.listarSesionesUsoCerradas(),
                ]);

                const porEquipo = new Map(
                    equipos.map(equipo => [
                        equipo.id,
                        {
                            id: equipo.id,
                            nombre: equipo.nombre,
                            sesiones: 0,
                            minutos: 0,
                            ingresos: 0,
                            incompletas: 0,
                        },
                    ])
                );

                let ingresosTiempo = 0;
                let ingresosExtras = 0;
                let ingresosTotal = 0;
                let sesionesIncompletas = 0;

                for (const sesion of cerradas) {
                    if (!porEquipo.has(sesion.equipoId)) {
                        porEquipo.set(sesion.equipoId, {
                            id: sesion.equipoId,
                            nombre: sesion.equipoNombre || "Equipo desconocido",
                            sesiones: 0,
                            minutos: 0,
                            ingresos: 0,
                            incompletas: 0,
                        });
                    }

                    const equipo = porEquipo.get(sesion.equipoId);
                    equipo.sesiones += 1;

                    const tiempo = Number(sesion.costoTiempo);
                    const extras = Number(sesion.costosAdicionales ?? 0);
                    const monto = Number(sesion.monto);
                    const minutos = Number(sesion.duracionMinutos);

                    const cobroValido =
                        sesion.costoTiempo != null &&
                        sesion.monto != null &&
                        sesion.duracionMinutos != null &&
                        [tiempo, extras, monto, minutos].every(
                            valor => Number.isSafeInteger(valor) && valor >= 0
                        ) &&
                        tiempo + extras === monto;

                    if (!cobroValido) {
                        equipo.incompletas += 1;
                        sesionesIncompletas += 1;
                        continue;
                    }

                    ingresosTiempo += tiempo;
                    ingresosExtras += extras;
                    ingresosTotal += monto;
                    equipo.minutos += minutos;
                    equipo.ingresos += monto;
                }

                this.ingresosTiempo = ingresosTiempo;
                this.ingresosExtras = ingresosExtras;
                this.ingresosTotal = ingresosTotal;
                this.sesionesIncompletas = sesionesIncompletas;
                this.usoEquipos = [...porEquipo.values()].sort((a, b) =>
                    b.minutos - a.minutos ||
                    b.sesiones - a.sesiones ||
                    a.nombre.localeCompare(b.nombre)
                );
            } catch (error) {
                this.error = error.message || "No se pudieron cargar las estadísticas.";
            } finally {
                this.cargando = false;
            }
        },
    };
}