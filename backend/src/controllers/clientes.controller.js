import {
    listarClientes,
    registrarCliente,
    editarCliente,
} from "../services/clientes.service.js";

function puedeGestionarClientes(usuario) {
    return ["administrador", "encargado"].includes(usuario?.rol);
}

export async function obtenerClientes(req, res) {
    if (!puedeGestionarClientes(req.usuario)) {
        return res.status(403).json({ mensaje: "No tienes permiso para ver clientes." });
    }

    return res.json(await listarClientes());
}

export async function crearCliente(req, res, next) {
    if (!puedeGestionarClientes(req.usuario)) {
        return res.status(403).json({ mensaje: "No tienes permiso para registrar clientes." });
    }

    try {
        const cliente = await registrarCliente(req.body);
        if (!cliente) {
            return res.status(400).json({ mensaje: "Revisa el RUT, el nombre y el correo." });
        }

        return res.status(201).json(cliente);
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({ mensaje: "Ya existe un cliente con ese RUT o correo." });
        }

        return next(error);
    }
}

export async function actualizarCliente(req, res, next) {
    if (!puedeGestionarClientes(req.usuario)) {
        return res.status(403).json({ mensaje: "No tienes permiso para editar clientes." });
    }

    try {
        const resultado = await editarCliente(req.params.id, req.body);

        if (resultado?.error === "NO_ENCONTRADO") {
            return res.status(404).json({ mensaje: "El cliente que intentas editar no existe." });
        }

        if (resultado?.error === "DATOS_INVALIDOS") {
            return res.status(400).json({ mensaje: "Revisa el RUT, el nombre y el correo." });
        }

        return res.json(resultado);
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({ mensaje: "Ya existe otro cliente con ese RUT o correo." });
        }

        return next(error);
    }
}