document.addEventListener('alpine:init', () => {
  Alpine.data('gestionClientesSesiones', (modo = false) => ({
    clientes: [],
    cargandoClientes: true,
    guardandoCliente: false,
    computadores: [],
    historial: [],
    cargandoHistorial: false,
    sesionesActivas: [],
    cargandoSesionesUso: true,
    guardandoSesionUso: false,
    precioHora: 1500,

    // En clienteForm guardamos mongoId (para editar en API) y rut (lo que ve el usuario)
    clienteForm: { mongoId: '', rut: '', nombre: '', correo: '' },
    posicionEdicion: -1,
    busquedaCliente: '',
    ordenCliente: 'nombre-asc',

    selectCliente: '',
    selectComputador: '',
    costosAdicionales: 0,

    filtroClienteHistorial: '',
    filtroEquipoHistorial: '',
    filtroFechaHistorial: '',
    ordenHistorial: 'fecha-desc',

    mensajeError: '',
    mensajeExito: '',

    async init() {
      // Si se llama desde sesion.html (modo === true o 'sesiones')
      if (modo === true || modo === 'sesiones') {
        const equipoIdMapa = new URLSearchParams(window.location.search).get('equipo');
        await this.cargarTarifaActual();
        await this.cargarSesionesDesdeApi(equipoIdMapa);
        return;
      }

      // Si se llama desde historial.html (modo === 'historial')
      if (modo === 'historial') {
        const clienteUrl = new URLSearchParams(window.location.search).get('clienteId');
        if (clienteUrl) {
          this.filtroClienteHistorial = clienteUrl;
        }
        await this.cargarDatosParaHistorial();
        return;
      }

      // Por defecto: gestion-clientes.html
      await this.cargarClientes();
      await this.cargarSesionesActivasSoloIds();
    },

    async cargarTarifaActual() {
      try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) return;
        const data = await sesion.obtenerTarifa();
        if (data && data.tarifaHora) {
          this.precioHora = Number(data.tarifaHora);
        }
      } catch {
        // Si falla, mantiene 1500 por defecto
      }
    },

    async cargarClientes() {
      this.cargandoClientes = true;
      try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) throw new Error('Recarga la página para verificar tu sesión.');

        const lista = await sesion.listarClientes();
        this.clientes = lista.map(cliente => ({
          ...cliente,
          mongoId: cliente.id,
          id: cliente.rut, // mantenemos id = rut para no romper ordenamientos existentes
        }));
      } catch (error) {
        this.mensajeError = error.message || 'No se pudo cargar el listado de clientes.';
      } finally {
        this.cargandoClientes = false;
      }
    },

    async cargarSesionesActivasSoloIds() {
      try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) return;
        this.sesionesActivas = await sesion.listarSesionesUsoActivas();
      } catch {
        this.sesionesActivas = [];
      }
    },

    async cargarSesionesDesdeApi(equipoIdMapa = null) {
      this.cargandoSesionesUso = true;
      this.mensajeError = '';

      try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) throw new Error('Recarga la página para verificar tu sesión.');

        await this.cargarClientes();

        const [equipos, activas] = await Promise.all([
          sesion.listarEquipos({ paraMapa: true }),
          sesion.listarSesionesUsoActivas()
        ]);

        this.computadores = equipos.filter(equipo => equipo.estado === 'disponible');
        this.sesionesActivas = activas.map(activa => ({
          id: activa.id,
          clienteId: activa.clienteId,
          computadorId: activa.equipoId,
          cliente: this.clientes.find(c => c.mongoId === activa.clienteId)?.nombre ?? 'Cliente no encontrado',
          computador: equipos.find(e => e.id === activa.equipoId)?.nombre ?? 'Equipo no encontrado',
          horaInicio: new Date(activa.inicio).getTime(),
          horaInicioTexto: new Date(activa.inicio).toLocaleTimeString('es-CL', {
            timeZone: 'America/Santiago',
            hour: '2-digit',
            minute: '2-digit'
          }),
          costosAdicionales: 0
        }));

        if (equipoIdMapa && this.computadores.some(equipo => equipo.id === equipoIdMapa)) {
          this.selectComputador = equipoIdMapa;
        }

        if (equipoIdMapa && this.sesionesActivas.some(s => s.computadorId === equipoIdMapa)) {
          this.$nextTick(() => {
            document.getElementById('sesion-equipo-' + equipoIdMapa)
              ?.scrollIntoView({ block: 'center' });
          });
        }
      } catch (error) {
        this.mensajeError = error.message || 'No se pudieron cargar las sesiones activas.';
      } finally {
        this.cargandoSesionesUso = false;
      }
    },

    async cargarDatosParaHistorial() {
      this.cargandoHistorial = true;
      this.mensajeError = '';

      try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) throw new Error('Recarga la página para verificar tu sesión.');

        // Cargamos clientes y equipos para llenar los selectores de filtro
        const [listaClientes, listaEquipos] = await Promise.all([
          sesion.listarClientes(),
          sesion.listarEquipos({ paraMapa: true })
        ]);

        this.clientes = listaClientes.map(c => ({ ...c, mongoId: c.id }));
        this.computadores = listaEquipos;

        await this.cargarHistorialDesdeApi();
      } catch (error) {
        this.mensajeError = error.message || 'No se pudo cargar el historial.';
      } finally {
        this.cargandoHistorial = false;
      }
    },

    async cargarHistorialDesdeApi() {
      this.cargandoHistorial = true;
      this.mensajeError = '';

      try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) throw new Error('Recarga la página para verificar tu sesión.');

        const cerradas = await sesion.listarSesionesUsoCerradas({
          clienteId: this.filtroClienteHistorial,
          equipoId: this.filtroEquipoHistorial,
          fecha: this.filtroFechaHistorial,
        });

        this.historial = cerradas.map(item => {
          const fechaObj = item.fin ? new Date(item.fin) : null;
          return {
            id: item.id,
            clienteId: item.clienteId,
            cliente: item.clienteNombre,
            equipoId: item.equipoId,
            computador: item.equipoNombre,
            fechaMs: fechaObj ? fechaObj.getTime() : 0,
            fechaTexto: fechaObj
              ? fechaObj.toLocaleString('es-CL', {
                  timeZone: 'America/Santiago',
                  dateStyle: 'short',
                  timeStyle: 'short'
                })
              : '-',
            duracion: item.duracionMinutos + ' min',
            tarifaHora: item.tarifaHora,
            extras: item.costosAdicionales ?? 0,
            monto: item.monto,
          };
        });
      } catch (error) {
        this.mensajeError = error.message || 'Error al filtrar el historial.';
      } finally {
        this.cargandoHistorial = false;
      }
    },

    limpiarFiltrosHistorial() {
      this.filtroClienteHistorial = '';
      this.filtroEquipoHistorial = '';
      this.filtroFechaHistorial = '';
      this.cargarHistorialDesdeApi();
    },

    // Sirve tanto para CREAR (posicionEdicion === -1) como para EDITAR (posicionEdicion !== -1)
    async guardarCliente() {
      if (this.cargandoClientes || this.guardandoCliente) return;

      this.mensajeError = '';
      this.mensajeExito = '';

      const rut = (this.clienteForm.rut || '').trim();
      const nombre = (this.clienteForm.nombre || '').trim();
      const correo = (this.clienteForm.correo || '').trim();

      if (!rut || !nombre || !correo) {
        this.mensajeError = 'Todos los campos son obligatorios.';
        return;
      }

      const rutRegex = /^(?:\d{1,2}\.\d{3}\.\d{3}|\d{7,8})-[0-9kK]$/;
      if (!rutRegex.test(rut)) {
        this.mensajeError = 'Ingrese un RUT con formato válido (Ej: 12345678-9 o 12.345.678-K).';
        return;
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(correo)) {
        this.mensajeError = 'Ingrese un correo electrónico válido.';
        return;
      }

      this.guardandoCliente = true;
      try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) throw new Error('Recarga la página para verificar tu sesión.');

        if (this.posicionEdicion === -1) {
          // MODO CREAR
          const nuevo = await sesion.crearCliente({ rut, nombre, correo });
          this.clientes.push({
            ...nuevo,
            mongoId: nuevo.id,
            id: nuevo.rut,
          });
          this.mensajeExito = 'Cliente registrado correctamente.';
        } else {
          // MODO EDITAR
          const actualizado = await sesion.editarCliente(this.clienteForm.mongoId, {
            rut,
            nombre,
            correo,
          });

          this.clientes[this.posicionEdicion] = {
            ...actualizado,
            mongoId: actualizado.id,
            id: actualizado.rut,
          };
          this.mensajeExito = 'Cliente actualizado correctamente.';
        }

        this.limpiarFormCliente();
      } catch (error) {
        this.mensajeError = error.message || 'No se pudo guardar el cliente.';
      } finally {
        this.guardandoCliente = false;
      }
    },

    clienteTieneSesionActiva(cliente) {
      return this.sesionesActivas.some(sesion =>
        String(sesion.clienteId) === String(cliente.mongoId)
      );
    },

    editarCliente(cliente) {
      this.mensajeError = '';
      this.mensajeExito = '';

      if (this.clienteTieneSesionActiva(cliente)) {
        this.mensajeError = 'No puedes editar este cliente mientras tenga una sesión activa.';
        return;
      }

      this.posicionEdicion = this.clientes.findIndex(
        c => String(c.mongoId) === String(cliente.mongoId)
      );

      if (this.posicionEdicion !== -1) {
        const seleccionado = this.clientes[this.posicionEdicion];
        this.clienteForm = {
          mongoId: seleccionado.mongoId,
          rut: seleccionado.rut,
          nombre: seleccionado.nombre,
          correo: seleccionado.correo,
        };
      }
    },

    limpiarFormCliente() {
      this.clienteForm = { mongoId: '', rut: '', nombre: '', correo: '' };
      this.posicionEdicion = -1;
    },

    get clientesFiltrados() {
      let resultado = [...this.clientes];
      const texto = this.busquedaCliente.toLowerCase().trim();

      if (texto !== '') {
        resultado = resultado.filter(c =>
          c.rut.toLowerCase().includes(texto) ||
          c.nombre.toLowerCase().includes(texto) ||
          c.correo.toLowerCase().includes(texto)
        );
      }

      resultado.sort((a, b) => {
        if (this.ordenCliente === 'nombre-asc') return a.nombre.localeCompare(b.nombre);
        if (this.ordenCliente === 'nombre-desc') return b.nombre.localeCompare(a.nombre);
        if (this.ordenCliente === 'rut-asc') return a.rut.localeCompare(b.rut);
        if (this.ordenCliente === 'rut-desc') return b.rut.localeCompare(a.rut);
        return 0;
      });

      return resultado;
    },

    async iniciarSesionDesdeApi() {
      if (this.guardandoSesionUso || this.cargandoSesionesUso) return;

      const clienteId = this.selectCliente;
      const equipoId = this.selectComputador;

      if (!clienteId || !equipoId) {
        this.mensajeError = 'Selecciona un cliente y un computador.';
        return;
      }

      this.mensajeError = '';
      this.guardandoSesionUso = true;

      try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) throw new Error('Recarga la página para verificar tu sesión.');

        await sesion.abrirSesionUso({ clienteId, equipoId });

        this.selectCliente = '';
        this.selectComputador = '';
        await this.cargarSesionesDesdeApi();
      } catch (error) {
        this.mensajeError = error.message || 'No se pudo iniciar la sesión.';
      } finally {
        this.guardandoSesionUso = false;
      }
    },

    async finalizarSesionDesdeApi(activa) {
      if (!activa || this.guardandoSesionUso || this.cargandoSesionesUso) return;

      this.mensajeError = '';

      const costosAdicionales = Number(activa.costosAdicionales ?? 0);
      if (!Number.isSafeInteger(costosAdicionales) || costosAdicionales < 0) {
        this.mensajeError = 'Los extras deben ser un monto entero y no negativo.';
        return;
      }

      if (!confirm(`¿Deseas finalizar la sesión de ${activa.cliente}?`)) return;

      this.guardandoSesionUso = true;

      try {
        const sesion = await window.sesionCyberNetLista;
        if (!sesion) throw new Error('Recarga la página para verificar tu sesión.');

        const cerrada = await sesion.cerrarSesionUso(activa.id, costosAdicionales);

        this.sesionesActivas = this.sesionesActivas.filter(s => s.id !== activa.id);
        await this.cargarSesionesDesdeApi();

        alert(`Sesión finalizada. Total a cobrar: $${cerrada.monto.toLocaleString('es-CL')}`);
      } catch (error) {
        this.mensajeError = error.message || 'No se pudo finalizar la sesión.';
      } finally {
        this.guardandoSesionUso = false;
      }
    },

    get historialFiltrado() {
      let resultado = [...this.historial];

      resultado.sort((a, b) => {
        if (this.ordenHistorial === 'fecha-desc') return b.fechaMs - a.fechaMs;
        if (this.ordenHistorial === 'fecha-asc') return a.fechaMs - b.fechaMs;
        if (this.ordenHistorial === 'monto-desc') return b.monto - a.monto;
        if (this.ordenHistorial === 'monto-asc') return a.monto - b.monto;
        return 0;
      });

      return resultado;
    }
  }));
});