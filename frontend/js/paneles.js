// ==========================================
// paneles.js - Login y paneles conectados a la API mediante aplicacion.js
// ==========================================

function actualizarIndicador(elemento, estado, texto) {
    if (!elemento) return;

    elemento.classList.remove("valor-estado", "valor-error");

    if (estado === "cargando")  {
        elemento.classList.add("valor-estado");
        elemento.textContent = texto || "Cargando...";
        return;
    }

    if (estado === "error") {
        elemento.classList.add("valor-estado", "valor-error");
        elemento.textContent = texto || "Error al cargar";
        return;
    }

    elemento.textContent = texto;
}

function pluralizar(cantidad, singular, plural) {
    return `${cantidad} ${cantidad === 1 ? singular : plural}`;
}

async function cargarIndicadorSesionesCerradas(elemento, resumir) {
    if (!elemento) return;
    actualizarIndicador(elemento, "cargando");

    try {
        const sesion = await window.sesionCyberNetLista;
        const cerradas = await sesion.listarSesionesUsoCerradas();
        actualizarIndicador(elemento, "dato", resumir(cerradas));
    } catch {
        actualizarIndicador(elemento, "error");
    }
}

function recaudacionDeHoy(cerradas) {
    const diaEnSantiago = new Intl.DateTimeFormat("es-CL", {
        timeZone: "America/Santiago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    });

    const hoy = diaEnSantiago.format(new Date());
    let total = 0;

    for (const sesion of cerradas) {
        if (diaEnSantiago.format(new Date(sesion.fin)) === hoy) {
            total += sesion.monto;
        }
    }

    return total.toLocaleString("es-CL", {
        style: "currency",
        currency: "CLP",
    });
}




// 1. Formulario de inicio de sesión
const formularioLogin = document.getElementById("form-login");

if (formularioLogin) {
    const correo = document.getElementById("correo");
    const contrasena = document.getElementById("password");
    let enviando = false;

    formularioLogin.addEventListener("submit", async function (evento) {
        evento.preventDefault();
        if (enviando) return;
        enviando = true;

        try {
            const respuesta = await fetch("/api/auth/login", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    correo: correo.value.trim(),
                    contrasena: contrasena.value,
                }),
            });

            if (respuesta.status === 401) {
                alert("Correo o contraseña incorrectos.");
                return;
            }

            if (!respuesta.ok) {
                alert("No se pudo iniciar sesión. Intenta de nuevo.");
                return;
            }

            const { usuario } = await respuesta.json();

            let destino;
            if (usuario?.rol === "administrador") {
                destino = "/paginas/inicio-admin.html";
            } else if (usuario?.rol === "encargado") {
                destino = "/paginas/inicio-encargado.html";
            }

            if (!destino || !usuario?.id) {
                alert("No hay un panel disponible para esta cuenta.");
                return;
            }

            sessionStorage.setItem("rol", usuario.rol);
            sessionStorage.setItem("cuentaId", usuario.id);
            window.location.replace(destino);
        } catch {
            alert("No se pudo conectar con el servidor.");
        } finally {
            enviando = false;
        }
    });
}

// 2. Panel del Encargado (conectado a sesiones activas y mapa de equipos)
const totalSesionesActivas = document.getElementById("total-sesiones-activas");
const totalEquiposDisponibles = document.getElementById("total-equipos-disponibles");
const totalRecaudado = document.getElementById("total-recaudado");

async function cargarPanelEncargado() {
    if (!totalSesionesActivas && !totalEquiposDisponibles && !totalRecaudado) {
        return;
    }

    actualizarIndicador(totalSesionesActivas, "cargando");
    actualizarIndicador(totalEquiposDisponibles, "cargando");
    cargarIndicadorSesionesCerradas(totalRecaudado, recaudacionDeHoy);

    try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) return;

        const [resSesiones, resEquipos] = await Promise.allSettled([
            sesion.listarSesionesUsoActivas(),
            sesion.listarEquipos({ paraMapa: true }),
        ]);

        if (resSesiones.status === "fulfilled" && Array.isArray(resSesiones.value)) {
            actualizarIndicador(totalSesionesActivas, "dato", String(resSesiones.value.length));
        } else {
            actualizarIndicador(totalSesionesActivas, "error");
        }

        if (resEquipos.status === "fulfilled" && Array.isArray(resEquipos.value)) {
            const disponibles = resEquipos.value.filter(function (equipo) {
                return equipo.estado === "disponible";
            }).length;
            actualizarIndicador(totalEquiposDisponibles, "dato", String(disponibles));
        } else {
            actualizarIndicador(totalEquiposDisponibles, "error");
        }
    } catch {
        actualizarIndicador(totalSesionesActivas, "error");
        actualizarIndicador(totalEquiposDisponibles, "error");
    }
}

cargarPanelEncargado();

// 3. Panel del Administrador (conectado a equipos, ocupación, sesiones, cuentas y clientes)
const totalComputadores = document.getElementById("admin-total-computadores");
const ocupacionEquipos = document.getElementById("admin-ocupacion-equipos");
const adminSesionesActivas = document.getElementById("admin-sesiones-activas");
const totalCuentas = document.getElementById("admin-total-cuentas");
const totalClientes = document.getElementById("admin-total-clientes");
const totalHistorial = document.getElementById("admin-total-historial");

async function cargarPanelAdmin() {
    if (
        !totalComputadores &&
        !ocupacionEquipos &&
        !adminSesionesActivas &&
        !totalCuentas &&
        !totalClientes &&
        !totalHistorial
    ) {
        return;
    }

    actualizarIndicador(totalComputadores, "cargando");
    actualizarIndicador(ocupacionEquipos, "cargando");
    actualizarIndicador(adminSesionesActivas, "cargando");
    actualizarIndicador(totalCuentas, "cargando");
    actualizarIndicador(totalClientes, "cargando");
    cargarIndicadorSesionesCerradas(totalHistorial, cerradas =>
    pluralizar(cerradas.length, "sesión cerrada", "sesiones cerradas")
);

    try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) return;

        const [resEquipos, resSesiones, resCuentas, resClientes] = await Promise.allSettled([
            sesion.listarEquipos({ paraMapa: true }),
            sesion.listarSesionesUsoActivas(),
            sesion.listarCuentas(),
            sesion.listarClientes(),
        ]);

        if (resEquipos.status === "fulfilled" && Array.isArray(resEquipos.value)) {
            const equipos = resEquipos.value;
            const ocupados = equipos.filter(function (e) {
                return e.estado === "ocupado";
            }).length;
            const disponibles = equipos.filter(function (e) {
                return e.estado === "disponible";
            }).length;

            actualizarIndicador(
                totalComputadores,
                "dato",
                pluralizar(equipos.length, "equipo registrado", "equipos registrados")
            );
            actualizarIndicador(
                ocupacionEquipos,
                "dato",
                `${pluralizar(ocupados, "ocupado", "ocupados")} · ${pluralizar(disponibles, "disponible", "disponibles")}`
            );
        } else {
            actualizarIndicador(totalComputadores, "error");
            actualizarIndicador(ocupacionEquipos, "error");
        }

        if (resSesiones.status === "fulfilled" && Array.isArray(resSesiones.value)) {
            actualizarIndicador(
                adminSesionesActivas,
                "dato",
                pluralizar(resSesiones.value.length, "sesión activa", "sesiones activas")
            );
        } else {
            actualizarIndicador(adminSesionesActivas, "error");
        }

        if (resCuentas.status === "fulfilled" && Array.isArray(resCuentas.value)) {
            actualizarIndicador(
                totalCuentas,
                "dato",
                pluralizar(resCuentas.value.length, "cuenta registrada", "cuentas registradas")
            );
        } else {
            actualizarIndicador(totalCuentas, "error");
        }

        if (resClientes.status === "fulfilled" && Array.isArray(resClientes.value)) {
            actualizarIndicador(
                totalClientes,
                "dato",
                pluralizar(resClientes.value.length, "cliente registrado", "clientes registrados")
            );
        } else {
            actualizarIndicador(totalClientes, "error");
        }
    } catch {
        actualizarIndicador(totalComputadores, "error");
        actualizarIndicador(ocupacionEquipos, "error");
        actualizarIndicador(adminSesionesActivas, "error");
        actualizarIndicador(totalCuentas, "error");
        actualizarIndicador(totalClientes, "error");
    }
}

cargarPanelAdmin();
