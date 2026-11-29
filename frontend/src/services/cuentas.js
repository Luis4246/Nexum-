import { api } from '../api'

export const listarCuentas = () => api.get('cuentas/').then(r => r.data)
export const crearCuenta = datos => api.post('cuentas/', datos).then(r => r.data[0])
export const crearCuentasEnLote = cantidad => api.post('cuentas/', { cantidad }).then(r => r.data)
export const editarCuenta = (id, datos) => api.patch(`cuentas/${id}/`, datos).then(r => r.data)
// acción: autorizar, habilitar, reactivar, suspender, deshabilitar, clave, eliminar, desvincular
export const operarCuenta = (id, accion, datos = {}) => api.post(`cuentas/${id}/${accion}/`, datos).then(r => r.data)
export const listarRentas = cuenta => api.get('rentas/', { params: cuenta ? { cuenta } : {} }).then(r => r.data)
export const leerParametros = () => api.get('parametros/').then(r => r.data)
export const guardarParametros = datos => api.put('parametros/', datos).then(r => r.data)
// filtros: { categoria, actor, antes }. Las vacías no se envían.
const limpio = filtros => Object.fromEntries(Object.entries(filtros || {}).filter(([, v]) => v))
export const leerAuditoria = (filtros = {}) => api.get('auditoria/', { params: limpio(filtros) }).then(r => r.data)
export const leerResumen = () => api.get('resumen/').then(r => r.data)
export const actividadCuenta = (id, filtros = {}) => api.get(`cuentas/${id}/actividad/`, { params: limpio(filtros) }).then(r => r.data)

// Avisos para los estudiantes (se muestran arriba de su biblioteca; como máximo 3 activos a la vez).
export const listarAvisos = () => api.get('avisos/').then(r => r.data)
export const crearAviso = datos => api.post('avisos/', datos).then(r => r.data)
export const editarAviso = (id, datos) => api.patch(`avisos/${id}/`, datos).then(r => r.data)
export const eliminarAviso = id => api.delete(`avisos/${id}/`)
