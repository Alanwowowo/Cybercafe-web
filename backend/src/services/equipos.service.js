import { buscarEquipos, insertarEquipo, actualizarEquipo } from "../repositories/equipos.repository.js";
import { buscarIdsEquiposOcupados } from "../repositories/sesiones-uso.repository.js";
import { conBloqueoEquipo } from "./bloqueo-equipos.js";

const UBICACIONES_VALIDAS = new Set(["Sala principal", "Sala secundaria"]);
const ESTADOS_EDITABLES = new Set(["disponible", "reservado", "fuera-servicio"]);

export async function listarEquipos({ incluirOcupacion = false } = {}) {
    const equipos = await buscarEquipos();
    const ocupados = new Set(
        incluirOcupacion ? await buscarIdsEquiposOcupados() : []
    );

    return equipos.map(equipo => {
        const id = equipo._id.toString();

        return {
            id,
            nombre: equipo.nombre,
            estado: ocupados.has(id) ? "ocupado" : equipo.estado,
            ubicacion: equipo.ubicacion,
        };
    });
}

export async function registrarEquipo(datos) {
    const nombre = typeof datos?.nombre === "string" ? datos.nombre.trim() : "";
    const ubicacion = typeof datos?.ubicacion === "string" ? datos.ubicacion.trim() : "";

    if (!nombre || nombre.length > 80 || !UBICACIONES_VALIDAS.has(ubicacion)) {
        return null;
    }

    const equipo = { nombre, ubicacion, estado: "disponible" };
    const id = await insertarEquipo(equipo);

    return { id, nombre, ubicacion, estado: equipo.estado };
}

export async function editarEquipo(id, datos) {
    if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)) {
        return { error: "ID_INVALIDO" };
    }

    if (!datos || typeof datos !== "object" || Array.isArray(datos)) {
        return { error: "DATOS_INVALIDOS" };
    }

    const campos = Object.keys(datos);
    const limites = { nombre: 80, ubicacion: 120, estado: 20 };
    const cambios = {};

    if (campos.length === 0) {
        return { error: "DATOS_INVALIDOS" };
    }

    for (const campo of campos) {
        if (!Object.hasOwn(limites, campo) || typeof datos[campo] !== "string") {
            return { error: "DATOS_INVALIDOS" };
        }

        const valor = datos[campo].trim();

        if (!valor || valor.length > limites[campo]) {
            return { error: "DATOS_INVALIDOS" };
        }

        if (campo === "ubicacion" && !UBICACIONES_VALIDAS.has(valor)) {
            return { error: "DATOS_INVALIDOS" };
        }

        if (campo === "estado" && !ESTADOS_EDITABLES.has(valor)) {
            return { error: "DATOS_INVALIDOS" };
        }

        cambios[campo] = valor;
    }

    return conBloqueoEquipo(id, async () => {
        if (cambios.estado !== undefined) {
            const ocupados = await buscarIdsEquiposOcupados();

            if (ocupados.includes(id.toLowerCase())) {
                return { error: "EQUIPO_EN_USO" };
            }
        }

        const equipo = await actualizarEquipo(id, cambios);

        if (!equipo) {
            return { error: "EQUIPO_NO_ENCONTRADO" };
        }

        return {
            id: equipo._id.toString(),
            nombre: equipo.nombre,
            ubicacion: equipo.ubicacion,
            estado: equipo.estado,
        };
    });
}