# NEXUM

Plataforma privada de gestión y anotación de PDF, con dos roles: administrador y cliente. El backend Django utiliza SQLite y almacena los archivos en `privado/`. El panel React se encuentra en `frontend/`. La aplicación Django `biblioteca/` concentra los modelos, la autenticación, los permisos, los servicios y las rutas bajo `/api/`.

## Estructura del proyecto

```text
manage.py              Comandos del backend Django
requirements.txt       Dependencias de Python
config/                Configuración, rutas principales y arranque de Django
biblioteca/            Aplicación de cuentas, carpetas, documentos, versiones y anotaciones
  management/commands/ Comandos de administración y mantenimiento
  migrations/          Historial del esquema de la base de datos
frontend/              Interfaz React (Vite)
  src/styles/          Tokens del diseño (colores, tipografía, espaciado) y estilos por capa
  src/components/      Componentes base: botones, campos, menús, overlays, avisos, navegación
  src/overlays/        Ventanas superpuestas (subir, crear cuenta, asignar, editar, confirmar)
  src/pages/           Pantallas: general (acceso), admin y cliente
  src/visor/           Visor y editor PDF del cliente
  src/services/        Llamadas a la API agrupadas por área
db.sqlite3             Base de datos local
privado/               Archivos PDF de los usuarios
```

## Inicio en Windows

Desde la carpeta que contiene `manage.py`, con Python 3.13 y Node.js 22.12 o superior:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python manage.py migrate
.\.venv\Scripts\python manage.py crear_admin administrador
.\.venv\Scripts\python manage.py runserver 127.0.0.1:8000
```

El comando de instalación del administrador solicita su contraseña de forma interactiva. Solo se ejecuta una vez. Para iniciar el frontend, abre otra terminal en la misma carpeta:

```powershell
npm.cmd ci --prefix frontend
npm.cmd run dev --prefix frontend
```

Abre [la biblioteca local](http://localhost:5173). Vite envía las peticiones de `/api/` al backend del puerto 8000.

## Primer uso

1. Inicia sesión como administrador. Con **Crear cuenta** registra al cliente con su nombre, correo y contraseña, y elige si queda **Activa** o **Pendiente de autorización**. Entrega los datos de acceso por un medio seguro: la contraseña solo se muestra una vez.
2. En **Documentos**, crea carpetas y sube los PDF. Al subirlos puedes elegir la carpeta y los clientes que los verán.
3. El cliente entra con su correo y contraseña, ve sus documentos ordenados por carpeta y los abre en el visor. Puede resaltar, subrayar, dibujar, escribir con lápiz y agregar texto. Los cambios se guardan con el botón **Guardar**. Los clientes no pueden descargar documentos.
4. Para reemplazar un PDF, abre **Editar** en el documento y usa **Subir nueva versión**. La versión anterior y sus anotaciones se conservan y el cliente puede consultarlas en modo de solo lectura; la versión nueva empieza sin anotaciones.

## Estados de las cuentas

Una cuenta puede estar **Activa**, **Pendiente**, **Suspendida** (bloqueo temporal) o **Deshabilitada** (cierre). Solo las cuentas activas pueden iniciar sesión, y el backend lo comprueba en cada petición. Ningún cambio de estado borra documentos asignados ni anotaciones, y todos son reversibles desde el detalle del cliente. Al suspender, deshabilitar o cambiar la contraseña se cierran las sesiones abiertas de ese cliente; un visor abierto lo detecta en un máximo de 15 segundos.

## Modos de acceso

En **Configuración** el administrador elige cómo pueden entrar los estudiantes:

- **Una sesión a la vez** (por defecto): se puede entrar desde cualquier equipo, pero cada inicio de sesión cierra la sesión anterior. Compartir una cuenta se vuelve impráctico sin bloquear a nadie.
- **Un dispositivo**: la cuenta queda vinculada al primer navegador con el que entra; otro navegador es rechazado hasta que el administrador use **Liberar dispositivo**.
- **Libre**: sin restricción; solo se anota desde qué navegador entra cada estudiante.

Cada cuenta puede tener además un modo propio que reemplaza al general, por ejemplo para aplicar «Un dispositivo» solo a una cuenta sospechosa. La ficha de cada estudiante indica cuántos navegadores distintos usó en los últimos 30 días y muestra una advertencia desde tres. Del navegador se guarda solo una huella SHA-256, nunca su identificador.

La zona horaria por defecto es `America/Lima` (variable `DJANGO_TIME_ZONE`). Define cómo se muestran las fechas y cuándo termina el día para la racha de estudio y el repaso.

## Visor del estudiante

- **Guardado automático:** las anotaciones se guardan solas un momento después de cada cambio (Ctrl+S lo fuerza). Si se corta la conexión, se reintenta sola y el visor lo indica; al salir con cambios pendientes, primero intenta guardarlos.
- **Panel lateral:** Índice (si el PDF trae temario), Páginas (miniaturas con marcadores) y Anotaciones (con filtros).
- **Lectura:** vista continua o «Hojas» (una página a la vez), papel blanco, sepia o noche, zoom de 50 % a 300 %, pantalla completa y búsqueda sin distinguir mayúsculas ni tildes.
- **Marcadores de página:** Importante, Para repasar y Pregunta de examen (tecla M o botón de la barra inferior).
- **Entrada:** Mouse (selección de texto), Táctil (se resalta barriendo con el dedo o el lápiz, ajustado a palabras) y Solo lápiz (los dedos solo desplazan). El extremo borrador del lápiz borra cuando el equipo lo informa; el Apple Pencil no tiene borrador, así que en iPad se usa la herramienta Borrador. Las pantallas táctiles empiezan en «Hojas» y «Táctil».
- **Atajos:** V, H, U, B, P, T y E (herramientas), Ctrl+Z / Ctrl+Mayús+Z, Ctrl+F, M, F y ? (lista completa dentro del visor).
- **Protección:** marca de agua en mosaico con el usuario y la fecha y hora de apertura, sin menú contextual sobre la hoja, sin descarga y con la impresión en blanco. Ninguna web puede bloquear las capturas de pantalla ni la grabación del sistema operativo; la marca de agua deja claro de quién salió una copia.
- **Celebración:** la primera vez que el estudiante llega a la última página de una guía, que queda marcada como leída.
- **Preferencias del navegador:** nx-vista, nx-papel, nx-zoom, nx-lateral, nx-lateral-pestana, nx-entrada y nx-lapiz-visto (localStorage).

## Herramientas de estudio y del autor

- **Estudiante:** «Mis resaltados» (#/resaltados) reúne anotaciones y páginas marcadas por guía, con filtros por tipo, color y texto. «Repaso» (#/repaso) convierte los resaltados y subrayados de 15 caracteres o más en tarjetas con la palabra o cifra clave oculta; se califican con Otra vez, Difícil, Bien o Fácil (teclas 1 a 4) y vuelven según el repaso espaciado. La barra muestra cuántas tarjetas hay por repasar. La primera vez en un navegador aparece una bienvenida de tres pasos.
- **Administrador:** avisos para los estudiantes en el Inicio (se ven los 3 activos más recientes), «Qué resaltan» por documento (anotaciones por página, frases más resaltadas y avance de lectura, sin decir quién anotó qué), vista previa de cualquier versión (#/admin/documentos/:id, sin anotaciones de estudiantes), paleta de comandos con Ctrl+K y acciones en lote: asignar documentos y autorizar, suspender o reactivar varias cuentas; asignar o mover varios documentos. La barra muestra las cuentas pendientes de autorización.

## Operación local

Cinco intentos fallidos de inicio de sesión bloquean la cuenta durante 15 minutos. En **Configuración** se ajusta el tamaño máximo por PDF (20 MB por defecto) y se consulta el registro de actividad. Los PDF se guardan en `privado/` con nombres aleatorios y solo se entregan a través de la API a quien tiene el documento asignado.

El comando `manage.py mantenimiento` se conserva por compatibilidad, pero ya no realiza tareas: el acceso dejó de depender de fechas de renta y las anotaciones no se purgan.

## Navegadores compatibles

NEXUM funciona en las versiones actuales y en las de los últimos años de Chrome, Edge, Opera y Brave (94 o superior), Firefox (93 o superior) y Safari en Mac, iPhone y iPad (16.4 o superior). El límite lo pone pdf.js, la librería que muestra los PDF: el visor usa su versión «legacy», que agrega las funciones de JavaScript recientes que faltan en navegadores más antiguos. Internet Explorer no es compatible.

Para copiar contraseñas desde el panel, el navegador usa el portapapeles moderno cuando la página se abre por `https` o `localhost`, y un método alternativo cuando se entra por `http` desde otro equipo de la red.

## Verificación

```powershell
.\.venv\Scripts\python manage.py test
npm.cmd run build --prefix frontend
```



## Pasar la rama jhapuntes a producción

Render publica desde **main**. Estos pasos llevan los cambios de JHApuntes a producción sin arriesgar los datos. No hace falta crear servicios nuevos ni variables nuevas.

1. **Respaldo antes de todo.** Render guarda una copia automática del disco cada 24 horas durante siete días; en la página **Disk** del servicio `nexum-api` confirma que existe una reciente. Además, haz una copia manual de la base en el mismo disco desde **Shell** del servicio `nexum-api`:

   ```
   python -c "import sqlite3; a=sqlite3.connect('/var/data/db.sqlite3'); b=sqlite3.connect('/var/data/respaldo-antes-jhapuntes.sqlite3'); a.backup(b); b.close()"
   ```

   Para guardarla también en tu equipo, ejecuta `wormhole send /var/data/respaldo-antes-jhapuntes.sqlite3` en esa Shell y, en tu equipo, `wormhole receive` con el código que muestra (requiere instalar magic-wormhole). Los PDF de `/var/data/privado` no cambian con esta actualización.
2. **Variables.** Se mantienen `DJANGO_SECRET_KEY`, `NEXUM_DATA_DIR=/var/data` (no cambiar su nombre), `FRONTEND_ORIGIN` y `VITE_API_URL`. Opcional: `DJANGO_TIME_ZONE` (por defecto `America/Lima`).
3. **Unir la rama.** En GitHub abre un pull request de `jhapuntes` hacia `main` y fusiónalo, o desde tu equipo:

   ```
   git checkout main
   git pull
   git merge jhapuntes
   git push
   ```

   Render vuelve a desplegar los dos servicios. Al iniciar, el backend aplica las migraciones `0006_estudio_dispositivos_y_avisos`, `0007_cuenta_icono` (el ícono que cada estudiante elige en su perfil) y `0008_usuario_preferencias` (tema, animaciones de la mascota, tarjetas nuevas por día, avisos ocultos y guía de bienvenida, guardados en la cuenta para que acompañen al usuario en cualquier dispositivo), que solo agregan columnas y tablas.
4. **Revisión rápida.** Entra como administrador: el Inicio muestra las cifras y «Lo último en tu biblioteca», y en **Ajustes** (menú del perfil) el modo de acceso es «Una sesión a la vez». Abre **Documentos** y deja la página abierta un minuto: ahí se generan las miniaturas de los PDF que ya estaban subidos. Luego entra como estudiante desde un iPad o Safari: la biblioteca abre con el saludo según la hora de Perú; abre un documento, resalta algo y confirma que aparece «Guardado»; en **Perfil** elige un ícono y confirma que aparece en la barra superior; en **Configuración** elige el tema «Oscuro» y confirma que, al entrar con esa cuenta desde otro equipo, también se ve oscuro.
5. **Si algo sale mal.** Desde **Shell** de `nexum-api` ejecuta `python manage.py migrate biblioteca 0005` (quita lo agregado por la 0006, la 0007 y la 0008: marcadores, repaso, avisos, días de estudio, íconos de perfil y preferencias; conserva cuentas, documentos y anotaciones) y después revierte la fusión en `main` con `git revert -m 1 <commit de la fusión>` y `git push`. Como último recurso, restaura la copia del disco desde la página **Disk**: se pierde todo lo ocurrido después de esa copia.

## Despliegue en Render

1. En Render abre **New → Blueprint**, conecta el repositorio **Luis4246/Nexum-**, selecciona la rama **main** y el archivo **render.yaml**. Revisa el costo antes de aplicar. El backend utiliza una instancia de pago con un disco persistente de 1 GB. SQLite y los PDF privados se guardan en ese disco y las migraciones se ejecutan al iniciar el servicio.
2. El Blueprint pide **FRONTEND_ORIGIN** para Django (URL HTTPS del Static Site, sin ruta) y **VITE_API_URL** para React (URL HTTPS del Web Service seguida de `/api/`). Si todavía desconoces las direcciones, usa temporalmente `https://frontend.invalid` y `https://api.invalid/api/`. Render genera la clave secreta del backend.
3. Después de crear ambos servicios, copia sus URL reales desde el panel. En **Environment** de cada servicio reemplaza los valores provisionales. Guarda y redespliega el backend, y selecciona **Save, rebuild, and deploy** en el frontend para incorporar la URL de la API al JavaScript.
4. En **Shell** del Web Service ejecuta `python manage.py crear_admin administrador` una sola vez. Ingresa la contraseña cuando se solicite. La base de producción empieza vacía. Los usuarios y PDF de tu PC están excluidos de Git.
5. Abre el enlace del Static Site, inicia sesión, carga un PDF de prueba y comprueba que puedes abrirlo después de reiniciar el backend. Los siguientes cambios se publican enviando commits a la rama conectada.
