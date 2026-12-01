import { baseDatos } from "../db.js";
import { ObjectId } from "mongodb";

const sesionesUso = baseDatos.collection("sesiones_uso");

function obtenerOffsetMsEnZona(fechaUtc, timeZone) {
    const partes = new Intl.DateTimeFormat("en-US", {
        timeZone,
        timeZoneName: "longOffset",
    }).formatToParts(fechaUtc);

    const gmtTexto = partes.find(p => p.type === "timeZoneName")?.value || "GMT+00:00";
    if (gmtTexto === "GMT") return 0;

    const match = gmtTexto.match(/GMT([+-])(\d{2}):(\d{2})/);
    if (!match) return 0;

    const signo = match[1] === "-" ? -1 : 1;
    const horas = Number(match[2]);
    const minutos = Number(match[3]);
    return signo * (horas * 60 + minutos) * 60 * 1000;
}

function obtenerFechaLocalEnZona(fechaUtc, timeZone) {
    const partes = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(fechaUtc);

    const anio = partes.find(p => p.type === "year")?.value;
    const mes = partes.find(p => p.type === "month")?.value;
    const dia = partes.find(p => p.type === "day")?.value;
    return `${anio}-${mes}-${dia}`;
}

function inicioDeDiaUtcEnZona(anio, mes, dia, timeZone) {
    const fechaObjetivo = `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    const medianocheNominalUtc = Date.UTC(anio, mes - 1, dia, 0, 0, 0, 0);

    // Estimación inicial usando el offset en 00:00 UTC
    const offsetInicial = obtenerOffsetMsEnZona(new Date(medianocheNominalUtc), timeZone);
    let instanteUtc = medianocheNominalUtc - offsetInicial;

    // Si en ese instante la fecha local no coincide con el día objetivo (por salto de reloj hacia adelante o atrás),
    // recalculamos con el offset real de ese instante.
    if (obtenerFechaLocalEnZona(new Date(instanteUtc), timeZone) !== fechaObjetivo) {
        const offsetReal = obtenerOffsetMsEnZona(new Date(instanteUtc), timeZone);
        instanteUtc = medianocheNominalUtc - offsetReal;
    }

    // Verificación de borde: si 1 ms antes ya pertenecía al día objetivo (cambio al retrasar reloj a medianoche),
    // retrocedemos el instante al inicio real de la primera ocurrencia del día.
    while (obtenerFechaLocalEnZona(new Date(instanteUtc - 1), timeZone) === fechaObjetivo) {
        const offsetAnterior = obtenerOffsetMsEnZona(new Date(instanteUtc - 1), timeZone);
        instanteUtc = medianocheNominalUtc - offsetAnterior;
    }

    return new Date(instanteUtc);
}

function rangoDiaEnZonaHoraria(fechaStr, timeZone = "America/Santiago") {
    const [anio, mes, dia] = fechaStr.split("-").map(Number);
    const inicioDia = inicioDeDiaUtcEnZona(anio, mes, dia, timeZone);

    const siguiente = new Date(Date.UTC(anio, mes - 1, dia + 1));
    const inicioDiaSiguiente = inicioDeDiaUtcEnZona(
        siguiente.getUTCFullYear(),
        siguiente.getUTCMonth() + 1,
        siguiente.getUTCDate(),
        timeZone
    );

    return { inicioDia, inicioDiaSiguiente };
}

export function prepararSesionesUso() {
    return sesionesUso.createIndex(
        { equipoId: 1 },
        {
            name: "una_sesion_activa_por_equipo",
            unique: true,
            partialFilterExpression: { estado: "activa" },
        }
    );
}

export async function insertarSesionUso({ clienteId, equipoId }) {
    const sesion = {
        clienteId: new ObjectId(clienteId),
        equipoId: new ObjectId(equipoId),
        estado: "activa",
        inicio: new Date(),
    };

    const resultado = await sesionesUso.insertOne(sesion);
    return { ...sesion, _id: resultado.insertedId };
}

export function buscarSesionUsoActivaPorId(id) {
    return sesionesUso.findOne({
        _id: new ObjectId(id),
        estado: "activa",
    });
}

export function finalizarSesionUso(id, cobro) {
    return sesionesUso.findOneAndUpdate(
        { _id: new ObjectId(id), estado: "activa" },
        { $set: { ...cobro, estado: "cerrada" } },
        { returnDocument: "after" }
    );
}

export async function buscarIdsEquiposOcupados() {
    const activas = await sesionesUso.find(
        { estado: "activa" },
        { projection: { _id: 0, equipoId: 1 } }
    ).toArray();

    return activas.map(sesion => sesion.equipoId.toString());
}

export function buscarSesionesUsoActivas() {
    return sesionesUso.find(
        { estado: "activa" },
        { projection: { clienteId: 1, equipoId: 1, estado: 1, inicio: 1 } }
    ).sort({ inicio: 1, _id: 1 }).toArray();
}

export function buscarSesionesUsoCerradas(filtros = {}) {
    const consulta = { estado: "cerrada" };

    if (filtros.clienteId && ObjectId.isValid(filtros.clienteId)) {
        consulta.clienteId = new ObjectId(filtros.clienteId);
    }

    if (filtros.equipoId && ObjectId.isValid(filtros.equipoId)) {
        consulta.equipoId = new ObjectId(filtros.equipoId);
    }

    if (filtros.fecha) {
        const { inicioDia, inicioDiaSiguiente } = rangoDiaEnZonaHoraria(filtros.fecha, "America/Santiago");
        consulta.fin = { $gte: inicioDia, $lt: inicioDiaSiguiente };
    }

    return sesionesUso.find(consulta)
        .sort({ fin: -1, _id: -1 })
        .toArray();
}