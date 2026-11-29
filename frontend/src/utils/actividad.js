// Nombres legibles de las acciones del registro de actividad y categorías del filtro.
// Las categorías coinciden con las del backend (cuentas.CATEGORIAS).
export const ACCIONES = {
  login: 'Inicio de sesión', logout: 'Cierre de sesión', 'login.fallido': 'Intento fallido de inicio de sesión', 'login.denegado': 'Acceso denegado',
  'login.rechazado': 'Ingreso rechazado desde otro dispositivo',
  'cuenta.crear': 'Cuenta creada', 'cuenta.editar': 'Datos de cuenta editados', 'cuenta.autorizar': 'Cuenta autorizada', 'cuenta.habilitar': 'Cuenta habilitada',
  'cuenta.reactivar': 'Acceso reactivado', 'cuenta.suspender': 'Acceso suspendido', 'cuenta.deshabilitar': 'Cuenta deshabilitada', 'cuenta.clave': 'Contraseña restablecida',
  'cuenta.eliminar': 'Cuenta eliminada', 'cuenta.vincular': 'Dispositivo vinculado', 'cuenta.desvincular': 'Dispositivo liberado',
  'documento.subir': 'Documento subido', 'documento.reemplazar': 'Nueva versión de documento', 'documento.editar': 'Documento editado',
  'documento.eliminar': 'Documento eliminado', 'documento.abrir': 'Documento abierto', 'documento.terminar': 'Documento leído hasta el final',
  'documentos.asignar': 'Documentos asignados', 'documentos.quitar': 'Asignación quitada',
  'carpeta.crear': 'Carpeta creada', 'carpeta.editar': 'Carpeta editada', 'carpeta.eliminar': 'Carpeta eliminada',
  'anotaciones.guardar': 'Anotaciones guardadas', 'destacado.post': 'Anotación creada', 'destacado.patch': 'Anotación editada', 'destacado.delete': 'Anotación eliminada',
  'marcador.poner': 'Página marcada', 'marcador.quitar': 'Marcador quitado',
  'parametros.actualizar': 'Configuración actualizada', 'aviso.crear': 'Aviso creado', 'aviso.editar': 'Aviso editado', 'aviso.eliminar': 'Aviso eliminado',
}

export const CATEGORIAS = [['', 'Toda la actividad'], ['sesiones', 'Sesiones'], ['cuentas', 'Cuentas'], ['documentos', 'Documentos'],
  ['anotaciones', 'Anotaciones'], ['configuracion', 'Configuración'], ['avisos', 'Avisos']]

const MOTIVOS = { pendiente: 'cuenta pendiente', suspendida: 'cuenta suspendida', deshabilitada: 'cuenta deshabilitada', otro_dispositivo: 'otro dispositivo' }

// Texto de un evento: la acción y, si corresponde, el detalle útil (motivo o dispositivo).
export function textoEvento(ev) {
  const base = ACCIONES[ev.accion] || ev.accion
  const d = ev.detalle || {}
  if (d.motivo && ev.accion !== 'login.rechazado') return `${base} (${MOTIVOS[d.motivo] || d.motivo})`
  if (d.dispositivo) return `${base} · ${d.dispositivo}`
  return base
}
