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

function inicioDeDiaUtcEnZona(anio, mes, dia, timeZone) {
    const medianocheNominalUtc = Date.UTC(anio, mes - 1, dia, 0, 0, 0, 0);
    let offset = obtenerOffsetMsEnZona(new Date(medianocheNominalUtc), timeZone);
    let instanteUtc = medianocheNominalUtc - offset;
    const offsetExacto = obtenerOffsetMsEnZona(new Date(instanteUtc), timeZone);
    if (offsetExacto !== offset) {
        instanteUtc = medianocheNominalUtc - offsetExacto;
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