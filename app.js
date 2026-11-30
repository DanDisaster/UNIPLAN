/**
 * ============================================================================
 * UNIPLAN 🎓 - MOTOR ALGORÍTMICO, PERSISTENCIA EN CUENTA, CURSOS DEL CICLO,
 * GOOGLE CALENDAR Y NOTIFICACIONES PUSH / CORREO ELECTRÓNICO
 * ============================================================================
 */
document.addEventListener("DOMContentLoaded", () => {
  // ==================== 1. MODELO DE DATOS: TAREA ====================
  class Tarea {
    constructor(id, titulo, curso, fecha, hora = "23:59", prioridad = "Media", descripcion = "", estado = "PENDIENTE", alertada = false) {
      this.id = id;
      this.titulo = titulo;
      this.curso = curso;
      this.fecha = fecha;
      this.hora = hora;
      this.prioridad = prioridad;
      this.descripcion = descripcion;
      this.estado = estado;
      this.alertada = alertada;
    }

    obtenerEstadoReal() {
      if (this.estado === "COMPLETADA") return "COMPLETADA";
      const limite = new Date(`${this.fecha}T${this.hora || "23:59"}:00`);
      return new Date() > limite ? "VENCIDA" : "PENDIENTE";
    }

    horasRestantes() {
      const limite = new Date(`${this.fecha}T${this.hora || "23:59"}:00`);
      return (limite - new Date()) / (1000 * 60 * 60);
    }

    generarUrlGoogleCalendar() {
      const inicio = new Date(`${this.fecha}T${this.hora || "23:59"}:00`);
      const fin = new Date(inicio.getTime() + 60 * 60 * 1000);
      const fmt = (d) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";

      const params = new URLSearchParams({
        action: "TEMPLATE",
        text: `[UniPlan - ${this.prioridad}] ${this.titulo} (${this.curso})`,
        dates: `${fmt(inicio)}/${fmt(fin)}`,
        details: `Curso: ${this.curso}\nPrioridad: ${this.prioridad}\nNotas: ${this.descripcion || "Registrado en UniPlan"}`
      });
      return `https://calendar.google.com/calendar/render?${params.toString()}`;
    }
  }

  // ==================== 2. ALMACENAMIENTO POR CUENTA ====================
  const CLAVE_DB = "uniplan_cuentas_db_v6";
  const CLAVE_SESION = "uniplan_sesion_email_v6";
  const CURSOS_INICIALES = [
    "Algoritmos y Programación",
    "Matemática Básica / Cálculo",
    "Comunicación y Redacción",
    "Fundamentos de Ingeniería",
    "Inglés Técnico"
  ];

  function leerDB() {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_DB) || "{}");
    } catch (e) {
      return {};
    }
  }

  function guardarDB(db) {
    localStorage.setItem(CLAVE_DB, JSON.stringify(db));
  }

  // ==================== 3. ESTADO DE LA SESIÓN ====================
  let modoAuth = "login";
  let usuarioActual = null;
  let listaTareas = [];
  let cursosCiclo = [];
  let historialAlertas = [];
  let configUsuario = { horasAnticipo: 24, emailjsService: "", emailjsTemplate: "", emailjsPubKey: "" };
  let fechaCalendario = new Date();

  const authScreen = document.getElementById("auth-screen");
  const appScreen = document.getElementById("app-screen");
  const tabLogin = document.getElementById("tab-login");
  const tabRegister = document.getElementById("tab-register");
  const grupoNombre = document.getElementById("grupo-nombre");
  const btnAuthSubmit = document.getElementById("btn-auth-submit");
  const authError = document.getElementById("auth-error");

  // ==================== 4. CONTROL DE ACCESO Y REGISTRO ====================
  function cambiarModoAuth(nuevoModo) {
    modoAuth = nuevoModo;
    tabLogin.classList.toggle("active", nuevoModo === "login");
    tabRegister.classList.toggle("active", nuevoModo === "registro");
    grupoNombre.classList.toggle("hidden", nuevoModo === "login");
    btnAuthSubmit.textContent =
      nuevoModo === "login" ? "Ingresar a UniPlan" : "Crear Cuenta y Entrar";
    authError.classList.add("hidden");
  }

  tabLogin.addEventListener("click", () => cambiarModoAuth("login"));
  tabRegister.addEventListener("click", () => cambiarModoAuth("registro"));

  function mostrarErrorAuth(msg) {
    authError.textContent = msg;
    authError.classList.remove("hidden");
  }

  function procesarAuth() {
    const nombre = document.getElementById("auth-nombre").value.trim();
    const email = document.getElementById("auth-email").value.trim().toLowerCase();
    const password = document.getElementById("auth-password").value;

    if (!email || !email.includes("@")) {
      mostrarErrorAuth("Ingresa un correo electrónico válido.");
      return;
    }
    if (!password || password.length < 6) {
      mostrarErrorAuth("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    const db = leerDB();

    if (modoAuth === "registro") {
      if (db[email]) {
        mostrarErrorAuth("Este correo ya está registrado. Cambia a 'Iniciar Sesión'.");
        return;
      }
      db[email] = {
        email,
        nombre: nombre || email.split("@")[0],
        password,
        cursos: [...CURSOS_INICIALES],
        tareas: [],
        alertas: [],
        config: { horasAnticipo: 24, emailjsService: "", emailjsTemplate: "", emailjsPubKey: "" }
      };
      guardarDB(db);
      localStorage.setItem(CLAVE_SESION, email);
      entrarAlSistema(db[email]);
      toast(`🎉 Cuenta creada para ${db[email].nombre}`);
    } else {
      const cuenta = db[email];
      if (!cuenta) {
        mostrarErrorAuth("No existe una cuenta con ese correo. Haz clic en 'Crear Cuenta' arriba.");
        return;
      }
      if (cuenta.password !== password) {
        mostrarErrorAuth("Contraseña incorrecta. Verifica tus datos.");
        return;
      }
      localStorage.setItem(CLAVE_SESION, email);
      entrarAlSistema(cuenta);
      toast(`👋 Bienvenido(a), ${cuenta.nombre}`);
    }
  }

  btnAuthSubmit.addEventListener("click", procesarAuth);
  document.getElementById("auth-password").addEventListener("keydown", (e) => {
    if (e.key === "Enter") procesarAuth();
  });

  function entrarAlSistema(cuenta) {
    usuarioActual = cuenta;
    cursosCiclo = Array.isArray(cuenta.cursos) && cuenta.cursos.length > 0
      ? [...cuenta.cursos]
      : [...CURSOS_INICIALES];
    listaTareas = (cuenta.tareas || []).map(
      (t) => new Tarea(t.id, t.titulo, t.curso, t.fecha, t.hora, t.prioridad, t.descripcion, t.estado, t.alertada)
    );
    historialAlertas = cuenta.alertas || [];
    configUsuario = cuenta.config || { horasAnticipo: 24, emailjsService: "", emailjsTemplate: "", emailjsPubKey: "" };

    authScreen.classList.add("hidden");
    appScreen.classList.remove("hidden");

    document.getElementById("user-display-name").textContent = cuenta.nombre;
    document.getElementById("user-display-email").textContent = cuenta.email;
    document.getElementById("alerta-correo-destino").textContent = cuenta.email;

    document.getElementById("tarea-fecha").value = new Date().toISOString().split("T")[0];

    actualizarSelectoresCursos();
    actualizarBotonPush();
    comprobarVencimientos();
    actualizarTodo();
  }

  function persistirCuenta() {
    if (!usuarioActual) return;
    const db = leerDB();
    db[usuarioActual.email] = {
      email: usuarioActual.email,
      nombre: usuarioActual.nombre,
      password: usuarioActual.password,
      cursos: cursosCiclo,
      tareas: listaTareas,
      alertas: historialAlertas,
      config: configUsuario
    };
    guardarDB(db);
  }

  document.getElementById("btn-logout").addEventListener("click", () => {
    localStorage.removeItem(CLAVE_SESION);
    usuarioActual = null;
    appScreen.classList.add("hidden");
    authScreen.classList.remove("hidden");
    document.getElementById("auth-password").value = "";
    authError.classList.add("hidden");
  });

  // ==================== 5. CURSOS DEL CICLO (DESPLEGABLE EDITABLE) ====================
  function actualizarSelectoresCursos() {
    const selectTarea = document.getElementById("tarea-curso");
    const selectEdit = document.getElementById("edit-curso");
    const selectFiltro = document.getElementById("filtro-curso");

    const opciones = cursosCiclo
      .map((c) => `<option value="${esc(c)}">${esc(c)}</option>`)
      .join("");

    selectTarea.innerHTML = opciones;
    selectEdit.innerHTML = opciones;

    const previo = selectFiltro.value;
    selectFiltro.innerHTML = `<option value="TODOS">Todos los Cursos</option>` + opciones;
    if (cursosCiclo.includes(previo)) selectFiltro.value = previo;
  }

  function abrirModalCursos() {
    renderizarListaCursosModal();
    document.getElementById("modal-cursos").classList.remove("hidden");
  }

  function cerrarModalCursos() {
    document.getElementById("modal-cursos").classList.add("hidden");
  }

  function renderizarListaCursosModal() {
    const cont = document.getElementById("lista-cursos-modal");
    cont.innerHTML = cursosCiclo
      .map(
        (curso, idx) => `
        <div class="course-chip-row">
          <span>📘 ${esc(curso)}</span>
          <div class="course-chip-actions">
            <button type="button" class="btn-icon" data-edit-curso="${idx}">✏️ Renombrar</button>
            <button type="button" class="btn-icon del" data-del-curso="${idx}">🗑️</button>
          </div>
        </div>
      `
      )
      .join("");

    cont.querySelectorAll("[data-edit-curso]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.getAttribute("data-edit-curso"));
        const anterior = cursosCiclo[i];
        const nuevo = prompt("Editar nombre del curso:", anterior);
        if (nuevo && nuevo.trim()) {
          const limpio = nuevo.trim();
          cursosCiclo[i] = limpio;
          listaTareas.forEach((t) => {
            if (t.curso === anterior) t.curso = limpio;
          });
          persistirCuenta();
          actualizarSelectoresCursos();
          renderizarListaCursosModal();
          actualizarTodo();
          toast("✏️ Curso actualizado.");
        }
      });
    });

    cont.querySelectorAll("[data-del-curso]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (cursosCiclo.length <= 1) {
          toast("⚠️ Debes mantener al menos un curso en tu ciclo.");
          return;
        }
        const i = Number(btn.getAttribute("data-del-curso"));
        cursosCiclo.splice(i, 1);
        persistirCuenta();
        actualizarSelectoresCursos();
        renderizarListaCursosModal();
        toast("🗑️ Curso eliminado.");
      });
    });
  }

  document.getElementById("btn-editar-cursos").addEventListener("click", abrirModalCursos);
  document.getElementById("btn-cursos-top").addEventListener("click", abrirModalCursos);
  document.getElementById("cerrar-modal-cursos").addEventListener("click", cerrarModalCursos);
  document.getElementById("listo-modal-cursos").addEventListener("click", cerrarModalCursos);

  document.getElementById("btn-agregar-curso").addEventListener("click", () => {
    const input = document.getElementById("nuevo-curso-input");
    const nombre = input.value.trim();
    if (!nombre) return;
    if (cursosCiclo.some((c) => c.toLowerCase() === nombre.toLowerCase())) {
      toast("⚠️ Ese curso ya existe en tu ciclo.");
      return;
    }
    cursosCiclo.push(nombre);
    input.value = "";
    persistirCuenta();
    actualizarSelectoresCursos();
    document.getElementById("tarea-curso").value = nombre;
    renderizarListaCursosModal();
    toast(`✅ Curso "${nombre}" agregado.`);
  });

  // ==================== 6. NAVEGACIÓN DE PESTAÑAS ====================
  document.querySelectorAll(".nav-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".nav-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      const vista = pill.getAttribute("data-view");
      document.getElementById("vista-dashboard").classList.toggle("hidden", vista !== "dashboard");
      document.getElementById("vista-calendario").classList.toggle("hidden", vista !== "calendario");
      document.getElementById("vista-alertas").classList.toggle("hidden", vista !== "alertas");
      if (vista === "calendario") renderizarCalendario();
      if (vista === "alertas") renderizarAlertas();
    });
  });

  // ==================== 7. CRUD DE TAREAS ====================
  document.getElementById("btn-guardar-tarea").addEventListener("click", () => {
    const titulo = document.getElementById("tarea-titulo").value.trim();
    const curso = document.getElementById("tarea-curso").value;
    const fecha = document.getElementById("tarea-fecha").value;
    const hora = document.getElementById("tarea-hora").value || "23:59";
    const prioridad = document.getElementById("tarea-prioridad").value;
    const descripcion = document.getElementById("tarea-descripcion").value.trim();
    const abrirGCal = document.getElementById("tarea-sync-gcal").checked;
    const notificar = document.getElementById("tarea-notificar-correo").checked;

    if (!titulo || !curso || !fecha) {
      toast("⚠️ Completa el título, curso y fecha de entrega.");
      return;
    }

    const nueva = new Tarea(Date.now(), titulo, curso, fecha, hora, prioridad, descripcion);
    listaTareas.unshift(nueva);

    if (notificar) {
      despacharAlerta(
        `Nueva tarea: ${nueva.titulo}`,
        `Curso: ${nueva.curso} | Entrega: ${nueva.fecha} ${nueva.hora}`
      );
    }

    if (abrirGCal) {
      window.open(nueva.generarUrlGoogleCalendar(), "_blank", "noopener");
    }

    document.getElementById("tarea-titulo").value = "";
    document.getElementById("tarea-descripcion").value = "";

    persistirCuenta();
    actualizarTodo();
    toast("✅ Tarea guardada en tu cuenta.");
  });

  function actualizarTodo() {
    const total = listaTareas.length;
    let completadas = 0;
    let pendientes = 0;
    let vencidas = 0;

    listaTareas.forEach((t) => {
      const est = t.obtenerEstadoReal();
      if (est === "COMPLETADA") completadas++;
      else if (est === "VENCIDA") vencidas++;
      else pendientes++;
    });

    const pct = total > 0 ? ((completadas / total) * 100).toFixed(1) : "0";
    document.getElementById("stat-total").textContent = total;
    document.getElementById("stat-pendientes").textContent = pendientes;
    document.getElementById("stat-completadas").textContent = completadas;
    document.getElementById("stat-vencidas").textContent = vencidas;
    document.getElementById("stat-porcentaje").textContent = `${pct}%`;
    document.getElementById("progress-bar-fill").style.width = `${pct}%`;

    renderizarListaTareas();
    renderizarAlertas();
  }

  function renderizarListaTareas() {
    const cont = document.getElementById("lista-tareas-contenedor");
    const q = document.getElementById("filtro-busqueda").value.trim().toLowerCase();
    const fCurso = document.getElementById("filtro-curso").value;
    const fPrio = document.getElementById("filtro-prioridad").value;
    const fEst = document.getElementById("filtro-estado").value;

    const filtradas = listaTareas.filter((t) => {
      const est = t.obtenerEstadoReal();
      return (
        (fCurso === "TODOS" || t.curso === fCurso) &&
        (fPrio === "TODAS" || t.prioridad === fPrio) &&
        (fEst === "TODOS" || est === fEst) &&
        (!q || t.titulo.toLowerCase().includes(q) || t.curso.toLowerCase().includes(q))
      );
    });

    if (filtradas.length === 0) {
      cont.innerHTML = `<p class="empty-state">No hay tareas registradas con los filtros actuales.</p>`;
      return;
    }

    cont.innerHTML = filtradas
      .map((t) => {
        const est = t.obtenerEstadoReal();
        const done = est === "COMPLETADA";
        return `
          <article class="task-item prio-${t.prioridad} ${done ? "is-completed" : ""}">
            <div>
              <div class="task-badges">
                <span class="pill pill-course">📘 ${esc(t.curso)}</span>
                <span class="pill pill-${t.prioridad}">Prioridad ${t.prioridad}</span>
                <span class="pill pill-${est}">${est}</span>
              </div>
              <h3 class="task-title">${esc(t.titulo)}</h3>
              <p class="task-meta">📅 ${t.fecha} • ⏰ ${t.hora}</p>
              ${t.descripcion ? `<p class="task-desc">${esc(t.descripcion)}</p>` : ""}
            </div>
            <div class="task-actions">
              <a href="${t.generarUrlGoogleCalendar()}" target="_blank" rel="noopener" class="btn-icon gcal">📅 Calendar</a>
              <button type="button" class="btn-icon done" data-toggle-id="${t.id}">${done ? "↩ Reabrir" : "✔ Completar"}</button>
              <button type="button" class="btn-icon" data-edit-id="${t.id}">✏️</button>
              <button type="button" class="btn-icon del" data-del-id="${t.id}">🗑️</button>
            </div>
          </article>
        `;
      })
      .join("");

    cont.querySelectorAll("[data-toggle-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const id = Number(b.getAttribute("data-toggle-id"));
        const t = listaTareas.find((item) => item.id === id);
        if (t) {
          t.estado = t.estado === "COMPLETADA" ? "PENDIENTE" : "COMPLETADA";
          persistirCuenta();
          actualizarTodo();
        }
      });
    });

    cont.querySelectorAll("[data-edit-id]").forEach((b) => {
      b.addEventListener("click", () => abrirModalEditar(Number(b.getAttribute("data-edit-id"))));
    });

    cont.querySelectorAll("[data-del-id]").forEach((b) => {
      b.addEventListener("click", () => {
        const id = Number(b.getAttribute("data-del-id"));
        listaTareas = listaTareas.filter((item) => item.id !== id);
        persistirCuenta();
        actualizarTodo();
        toast("🗑️ Tarea eliminada.");
      });
    });
  }

  ["filtro-busqueda", "filtro-curso", "filtro-prioridad", "filtro-estado"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderizarListaTareas);
    document.getElementById(id).addEventListener("change", renderizarListaTareas);
  });

  // ==================== 8. MODAL EDITAR TAREA ====================
  function abrirModalEditar(id) {
    const t = listaTareas.find((item) => item.id === id);
    if (!t) return;
    if (!cursosCiclo.includes(t.curso)) {
      cursosCiclo.push(t.curso);
      actualizarSelectoresCursos();
    }
    document.getElementById("edit-id").value = t.id;
    document.getElementById("edit-titulo").value = t.titulo;
    document.getElementById("edit-curso").value = t.curso;
    document.getElementById("edit-fecha").value = t.fecha;
    document.getElementById("edit-hora").value = t.hora;
    document.getElementById("edit-prioridad").value = t.prioridad;
    document.getElementById("edit-descripcion").value = t.descripcion;
    document.getElementById("modal-editar").classList.remove("hidden");
  }

  function cerrarModalEditar() {
    document.getElementById("modal-editar").classList.add("hidden");
  }

  document.getElementById("cerrar-modal-editar").addEventListener("click", cerrarModalEditar);
  document.getElementById("cancelar-modal-editar").addEventListener("click", cerrarModalEditar);

  document.getElementById("btn-guardar-edicion").addEventListener("click", () => {
    const id = Number(document.getElementById("edit-id").value);
    const t = listaTareas.find((item) => item.id === id);
    if (!t) return;
    t.titulo = document.getElementById("edit-titulo").value.trim();
    t.curso = document.getElementById("edit-curso").value;
    t.fecha = document.getElementById("edit-fecha").value;
    t.hora = document.getElementById("edit-hora").value;
    t.prioridad = document.getElementById("edit-prioridad").value;
    t.descripcion = document.getElementById("edit-descripcion").value.trim();
    persistirCuenta();
    cerrarModalEditar();
    actualizarTodo();
    toast("✏️ Cambios guardados.");
  });

  // ==================== 9. CALENDARIO ====================
  document.getElementById("cal-prev").addEventListener("click", () => {
    fechaCalendario.setMonth(fechaCalendario.getMonth() - 1);
    renderizarCalendario();
  });

  document.getElementById("cal-next").addEventListener("click", () => {
    fechaCalendario.setMonth(fechaCalendario.getMonth() + 1);
    renderizarCalendario();
  });

  function renderizarCalendario() {
    const grid = document.getElementById("calendario-grid");
    const anio = fechaCalendario.getFullYear();
    const mes = fechaCalendario.getMonth();
    document.getElementById("cal-mes-titulo").textContent = fechaCalendario.toLocaleDateString("es-PE", {
      month: "long",
      year: "numeric"
    });

    const dias = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    let html = dias.map((d) => `<div class="cal-day-name">${d}</div>`).join("");
    const primerDia = new Date(anio, mes, 1).getDay();
    const totalDias = new Date(anio, mes + 1, 0).getDate();
    const hoyStr = new Date().toISOString().split("T")[0];

    for (let i = 0; i < primerDia; i++) html += `<div class="cal-cell empty"></div>`;

    for (let d = 1; d <= totalDias; d++) {
      const iso = `${anio}-${String(mes + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const delDia = listaTareas.filter((t) => t.fecha === iso);
      const chips = delDia
        .map((t) => {
          const venc = t.obtenerEstadoReal() === "VENCIDA";
          return `<a href="${t.generarUrlGoogleCalendar()}" target="_blank" rel="noopener" class="cal-event-chip ${venc ? "vencida" : ""}">
            ${t.hora} ${esc(t.titulo)}
          </a>`;
        })
        .join("");

      html += `<div class="cal-cell ${iso === hoyStr ? "today" : ""}">
        <span class="cal-date-num">${d}</span>${chips}
      </div>`;
    }
    grid.innerHTML = html;
  }

  // ==================== 10. NOTIFICACIONES PUSH Y CORREO ====================
  async function despacharAlerta(asunto, mensaje) {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(`UniPlan 🎓: ${asunto}`, { body: mensaje });
    }

    let estadoEnvio = "Enviado a cuenta y Push";

    if (
      typeof emailjs !== "undefined" &&
      configUsuario.emailjsService &&
      configUsuario.emailjsTemplate &&
      configUsuario.emailjsPubKey
    ) {
      try {
        emailjs.init(configUsuario.emailjsPubKey);
        await emailjs.send(configUsuario.emailjsService, configUsuario.emailjsTemplate, {
          to_email: usuarioActual.email,
          to_name: usuarioActual.nombre,
          subject: asunto,
          message: mensaje
        });
        estadoEnvio = "Correo SMTP entregado ✅";
      } catch (err) {
        estadoEnvio = "Push + Registro en cuenta";
      }
    }

    historialAlertas.unshift({
      fecha: new Date().toLocaleString("es-PE"),
      destinatario: usuarioActual.email,
      asunto,
      mensaje,
      estadoEnvio
    });
    if (historialAlertas.length > 35) historialAlertas.pop();
    persistirCuenta();
    renderizarAlertas();
  }

  function comprobarVencimientos() {
    const limite = Number(configUsuario.horasAnticipo || 24);
    let count = 0;
    listaTareas.forEach((t) => {
      if (t.estado === "COMPLETADA" || t.alertada) return;
      if (t.horasRestantes() <= limite) {
        despacharAlerta(
          `Recordatorio próximo: ${t.titulo}`,
          `Curso: ${t.curso} | Entrega: ${t.fecha} ${t.hora}`
        );
        t.alertada = true;
        count++;
      }
    });
    if (count > 0) persistirCuenta();
    return count;
  }

  document.getElementById("btn-push").addEventListener("click", async () => {
    if (!("Notification" in window)) {
      toast("Este navegador no soporta notificaciones Push.");
      return;
    }
    const perm = await Notification.requestPermission();
    actualizarBotonPush();
    if (perm === "granted") {
      new Notification("UniPlan 🎓", { body: `Alertas activadas para ${usuarioActual.email}` });
      toast("🔔 Notificaciones Push activadas.");
    }
  });

  function actualizarBotonPush() {
    const span = document.getElementById("estado-push-texto");
    if (!("Notification" in window)) span.textContent = "Sin soporte Push";
    else span.textContent = Notification.permission === "granted" ? "Push Activo ✅" : "Activar Push";
  }

  document.getElementById("btn-enviar-resumen").addEventListener("click", () => {
    const pendientes = listaTareas.filter((t) => t.obtenerEstadoReal() !== "COMPLETADA");
    despacharAlerta(
      `Resumen Académico (${pendientes.length} pendientes)`,
      `Enviado a ${usuarioActual.email} | Total registradas: ${listaTareas.length}`
    );
    toast(`📧 Resumen enviado para ${usuarioActual.email}`);
  });

  document.getElementById("btn-comprobar-alertas").addEventListener("click", () => {
    const n = comprobarVencimientos();
    toast(n > 0 ? `🔔 ${n} alerta(s) generada(s).` : `✅ Sin vencimientos nuevos en las próximas ${configUsuario.horasAnticipo}h.`);
  });

  function renderizarAlertas() {
    const cont = document.getElementById("historial-alertas-contenedor");
    document.getElementById("badge-alertas").textContent = historialAlertas.length;
    if (historialAlertas.length === 0) {
      cont.innerHTML = `<p class="empty-state">No hay alertas registradas aún en esta cuenta.</p>`;
      return;
    }
    cont.innerHTML = historialAlertas
      .map(
        (a) => `
        <div class="alert-entry">
          <div>
            <strong>${esc(a.asunto)}</strong>
            <span class="muted-text">Para: ${esc(a.destinatario)} • ${esc(a.mensaje)}</span>
          </div>
          <div style="text-align:right;">
            <span class="pill pill-COMPLETADA">${esc(a.estadoEnvio || "Enviado")}</span>
            <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">${a.fecha}</div>
          </div>
        </div>
      `
      )
      .join("");
  }

  // ==================== 11. MODAL CONFIGURACIÓN CORREO ====================
  document.getElementById("btn-config-top").addEventListener("click", () => {
    document.getElementById("cfg-anticipo").value = configUsuario.horasAnticipo || 24;
    document.getElementById("cfg-emailjs-service").value = configUsuario.emailjsService || "";
    document.getElementById("cfg-emailjs-template").value = configUsuario.emailjsTemplate || "";
    document.getElementById("cfg-emailjs-pubkey").value = configUsuario.emailjsPubKey || "";
    document.getElementById("modal-config").classList.remove("hidden");
  });

  function cerrarModalConfig() {
    document.getElementById("modal-config").classList.add("hidden");
  }

  document.getElementById("cerrar-modal-config").addEventListener("click", cerrarModalConfig);
  document.getElementById("cancelar-modal-config").addEventListener("click", cerrarModalConfig);

  document.getElementById("btn-guardar-config").addEventListener("click", () => {
    configUsuario = {
      horasAnticipo: Number(document.getElementById("cfg-anticipo").value),
      emailjsService: document.getElementById("cfg-emailjs-service").value.trim(),
      emailjsTemplate: document.getElementById("cfg-emailjs-template").value.trim(),
      emailjsPubKey: document.getElementById("cfg-emailjs-pubkey").value.trim()
    };
    persistirCuenta();
    cerrarModalConfig();
    toast("⚙️ Configuración guardada.");
  });

  // ==================== UTILIDADES ====================
  function toast(txt) {
    const c = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = txt;
    c.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Recuperar sesión activa automáticamente
  const emailGuardado = localStorage.getItem(CLAVE_SESION);
  if (emailGuardado) {
    const db = leerDB();
    if (db[emailGuardado]) entrarAlSistema(db[emailGuardado]);
  }
});
