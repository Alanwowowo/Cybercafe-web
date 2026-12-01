import { baseDatos } from "../db.js";
import { ObjectId } from "mongodb";

const sesionesUso = baseDatos.collection("sesiones_uso");

function rangoDiaEnZonaHoraria(fechaStr, timeZone = "America/Santiago") {
    const [anio, mes, dia] = fechaStr.split("-").map(Number);
    const referenciaUtc = new Date(Date.UTC(anio, mes - 1, dia, 12, 0, 0));
    const partes = new Intl.DateTimeFormat("en-US", {
        timeZone,
        timeZoneName: "longOffset",
    }).formatToParts(referenciaUtc);

    const gmtTexto = partes.find(p => p.type === "timeZoneName")?.value || "GMT-03:00";
    const match = gmtTexto.match(/GMT([+-]\d{2}:\d{2})/);
    const offset = match ? match[1] : "-03:00";

    const inicioDia = new Date(`${fechaStr}T00:00:00.000${offset}`);
    const finDia = new Date(`${fechaStr}T23:59:59.999${offset}`);

    return { inicioDia, finDia };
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
        const { inicioDia, finDia } = rangoDiaEnZonaHoraria(filtros.fecha, "America/Santiago");
        consulta.fin = { $gte: inicioDia, $lte: finDia };
    }

    return sesionesUso.find(consulta)
        .sort({ fin: -1, _id: -1 })
        .toArray();
}