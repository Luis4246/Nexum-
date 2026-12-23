# JHApuntes

Plataforma privada de gestión y anotación de PDF, con dos roles: administrador y cliente. El backend Django utiliza PostgreSQL y almacena los archivos en `privado/` (o en Cloudflare R2, si se configura). El panel React se encuentra en `frontend/`. La aplicación Django `biblioteca/` concentra los modelos, la autenticación, los permisos, los servicios y las rutas bajo `/api/`.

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
docker-compose.yml     PostgreSQL para trabajar en el equipo
.env                   Variables del equipo (se copia de .env.example; no se sube a git)
privado/               Archivos PDF de los usuarios
```

## Inicio en Windows

Desde la carpeta que contiene `manage.py`, con Python 3.13, Node.js 22.12 o superior y Docker Desktop abierto:

```powershell
docker compose up -d --wait
Copy-Item .env.example .env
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

Si tienes un `db.sqlite3` anterior, cópialo a PostgreSQL en vez de crear un administrador nuevo:

```powershell
.\.venv\Scripts\python manage.py traspasar_sqlite db.sqlite3
.\.venv\Scripts\python manage.py ordenar_pdf
```

Sin `DATABASE_URL`, el backend sigue usando `db.sqlite3`.

## Apertura de los PDF

El visor pide el PDF por partes: abre con los datos necesarios para la primera hoja y trae el resto a medida que se lee. La primera búsqueda dentro de un documento sí lo descarga completo y muestra el avance. Cada parte se pide con los mismos permisos que el documento.

Para que esto funcione bien, al subir un PDF se reordena por dentro (`biblioteca/archivos.py`), sin cambiar su contenido. `ordenar_pdf` hace lo mismo con los que ya estaban; conserva cada archivo anterior, salvo que se use `--borrar-anteriores`.

## Primer uso

1. Inicia sesión como administrador. Con **Crear cuenta** registra al cliente con su nombre, correo y contraseña, y elige si queda **Activa** o **Pendiente de autorización**. Entrega los datos de acceso por un medio seguro: la contraseña solo se muestra una vez.
2. En **Documentos**, crea carpetas y sube los PDF. Al subirlos puedes elegir la carpeta y los clientes que los verán.
3. El cliente entra con su correo y contraseña, ve sus documentos ordenados por carpeta y los abre en el visor. Puede resaltar, subrayar, dibujar, escribir con lápiz y agregar texto. Los cambios se guardan solos. Los clientes no pueden descargar documentos.
4. Para reemplazar un PDF, abre **Editar** en el documento y usa **Subir nueva versión**. La versión anterior y sus anotaciones se conservan y el cliente puede consultarlas en modo de solo lectura; la versión nueva empieza sin anotaciones.

## Estados de las cuentas

Una cuenta puede estar **Activa**, **Pendiente**, **Suspendida** (bloqueo temporal) o **Deshabilitada** (cierre). Solo las cuentas activas pueden iniciar sesión, y el backend lo comprueba en cada petición. Ningún cambio de estado borra documentos asignados ni anotaciones, y todos son reversibles desde el detalle del cliente. Al suspender, deshabilitar o cambiar la contraseña se cierran las sesiones abiertas de ese cliente; un visor abierto lo detecta en un máximo de 15 segundos.

## Modos de acceso

En **Ajustes** (menú de la cuenta del administrador) se elige cómo pueden entrar los estudiantes:

- **Una sesión a la vez** (por defecto): se puede entrar desde cualquier equipo, pero cada inicio de sesión cierra la sesión anterior. Compartir una cuenta se vuelve impráctico sin bloquear a nadie.
- **Un dispositivo**: la cuenta queda vinculada al primer navegador con el que entra; otro navegador es rechazado hasta que el administrador use **Liberar dispositivo**.
- **Libre**: sin restricción; solo se anota desde qué navegador entra cada estudiante.

Cada cuenta puede tener además un modo propio que reemplaza al general, por ejemplo para aplicar «Un dispositivo» solo a una cuenta sospechosa. La ficha de cada estudiante indica cuántos navegadores distintos usó en los últimos 30 días y muestra una advertencia desde tres. Del navegador se guarda solo una huella SHA-256, nunca su identificador.

La zona horaria por defecto es `America/Lima` (variable `DJANGO_TIME_ZONE`). Define cómo se muestran las fechas y cuándo termina el día para la racha de estudio y el repaso.

## Visor del estudiante

- **Guardado automático:** las anotaciones se guardan solas un momento después de cada cambio (Ctrl+S lo fuerza). Si se corta la conexión, se reintenta sola y el visor lo indica; al salir con cambios pendientes, primero intenta guardarlos.
- **Panel lateral:** Índice (si el PDF trae temario), Páginas (miniaturas con marcadores) y Anotaciones (con filtros).
- **Lectura:** vista continua (la de inicio en todos los equipos) o «Hojas» (una página a la vez), papel blanco, sepia o noche, pantalla completa y búsqueda sin distinguir mayúsculas ni tildes. Con PDF de cientos de hojas solo se dibujan las cercanas a la vista y las miniaturas del panel liberan memoria al alejarse.
- **Zoom:** de 50 % a 600 %, con los botones, pellizcando con dos dedos, con Ctrl + rueda o el touchpad, y con Ctrl + / Ctrl − / Ctrl 0. Dentro del visor se amplía el documento, nunca la página del navegador. Lo que está bajo los dedos o el puntero queda en su lugar; dos dedos que se mueven juntos desplazan la hoja con cualquier herramienta elegida, y con zoom se llega a los cuatro bordes. Con zoom alto la parte visible se dibuja aparte a la resolución completa del equipo (lienzo de detalle), así el texto y los dibujos vectoriales del PDF se ven nítidos a cualquier zoom; una hoja escaneada queda limitada a la resolución del escaneo. Tope por lienzo: en computadores, 4 millones de píxeles para la hoja completa (así un zoom brusco no congela la pantalla) y hasta 16 millones para el detalle; en celulares y tablets, 3 millones para la hoja completa y hasta 5,2 millones (iPhone y iPad) o 6 millones (Android) para el detalle. Tras un cambio de zoom se dibuja primero la hoja que se está mirando y las de alrededor después. Durante el gesto se ve el ancho completo de la hoja (al alejar aparecen sus bordes, sin franjas vacías).
- **Enlaces del PDF:** los internos llevan a la hoja y a la altura indicadas (por ejemplo, un índice); los que van a una página web (solo http, https y mailto) piden confirmación y se abren en otra pestaña. Se tocan con «Seleccionar»; en «Solo lápiz», con un toque corto del dedo.
- **Borrador:** «Borrar una parte» (de inicio) corta los dibujos y trazos solo donde pasa la goma; en resaltados y subrayados quita la palabra tocada y, al deslizar, cada palabra por la que pasa el puntero. «Marca entera» quita completos los dibujos y notas que toca; en resaltados y subrayados quita el renglón tocado y, al deslizar, cada renglón por el que pasa. Lo que queda de un resaltado se ajusta a palabras completas, cada pedazo guarda su texto y conserva el avance que la frase tenía en el Repaso. Tres tamaños, un círculo que sigue al puntero y un solo «Deshacer» por gesto. El botón lateral del S Pen apretado o el extremo de goma del lápiz borran con cualquier herramienta.
- **«¿Desde dónde estudias?»:** aparece una vez por equipo al entrar (Laptop o computadora, Celular, Tablet y, en tablet, con qué escribe) y deja el visor listo para ese equipo. Se cambia en Configuración > «Tu equipo» o en el menú «Modo de uso» del visor.
- **Marcadores de página:** Importante, Para repasar y Pregunta de examen (tecla M o botón de la barra inferior).
- **Entrada:** Mouse (selección de texto), Táctil (se resalta barriendo con el dedo o el lápiz, ajustado a palabras) y Solo lápiz (los dedos solo desplazan). El extremo borrador del lápiz borra cuando el equipo lo informa; el Apple Pencil no tiene borrador, así que en iPad se usa la herramienta Borrador. Las pantallas táctiles empiezan en «Táctil». El lápiz dibuja sin redibujar la página en cada punto (los puntos intermedios y la predicción de la punta, donde el navegador la ofrece) y un trazo de más de 3 900 puntos continúa solo en uno nuevo; en «Solo lápiz», la palma apoyada mientras se escribe no mueve la hoja. En «Hojas» se pasa de página deslizando el dedo hacia los lados (con zoom, el deslizamiento mueve la hoja); con el celular acostado, la hoja se ajusta al ancho y se recorre hacia abajo.
- **Atajos:** V, H, U, B, P, T y E (herramientas), Ctrl+Z / Ctrl+Mayús+Z, Ctrl+F, M, F y ? (lista completa dentro del visor).
- **Protección:** una marca de agua por hoja, en diagonal por el centro, con el usuario y la fecha y hora de apertura (la dibuja el visor; el PDF guardado no cambia), sin menú contextual sobre la hoja, sin descarga y con la impresión en blanco. Ninguna web puede bloquear las capturas de pantalla ni la grabación del sistema operativo; la marca de agua deja claro de quién salió una copia.
- **Celebración:** la primera vez que el estudiante llega a la última página de una guía, que queda marcada como leída.
- **Preferencias del visor en el navegador:** nx-vista2, nx-papel, nx-zoom, nx-goma, nx-goma-tam, nx-lateral, nx-lateral-pestana, nx-entrada, nx-lapiz-visto, nx-equipo y nx-equipo-visto (localStorage). Las de la cuenta están en la sección siguiente.

## Herramientas de estudio y del autor

- **Estudiante:** «Mis resaltados» (#/resaltados) reúne anotaciones y páginas marcadas por guía, con filtros por tipo, color y texto. «Repaso» (#/repaso) convierte los resaltados y subrayados de 15 caracteres o más en tarjetas con la palabra o cifra clave oculta; se califican con Otra vez, Difícil, Bien o Fácil (teclas 1 a 4) y vuelven según el repaso espaciado. La barra muestra cuántas tarjetas hay por repasar. La primera vez que entra, cada estudiante ve una guía de bienvenida de tres pasos (se puede volver a abrir desde Configuración).
- **Perfil y Configuración del estudiante** (menú de la cuenta): en **Perfil**, «Tu ícono» (pelaje y accesorio del gato, que también ve el administrador), los datos de la cuenta y el resumen de estudio. En **Configuración**: Apariencia (Según la hora de Perú, Claro, Oscuro o Como el sistema), Tu equipo (desde qué equipo estudia; se guarda solo en ese equipo), Mascota (encender o apagar las animaciones del gato del saludo), Repaso diario (5, 10 o 15 tarjetas nuevas por día; las pendientes se muestran igual), Avisos (volver a mostrar los que ocultó), Ayuda (guía de bienvenida) y Sesión.
- **Preferencias en la cuenta:** el tema (también el del administrador), las animaciones, las tarjetas por día, los avisos ocultos y la guía ya vista se guardan en la cuenta (`/api/preferencias/`, migración 0008), así que acompañan al usuario en cualquier dispositivo. El servidor revisa cada valor; el navegador guarda una copia del tema solo para pintar la pantalla de ingreso sin parpadeo.
- **Administrador:** avisos para los estudiantes en el Inicio (se ven los 3 activos más recientes), «Qué resaltan» por documento (anotaciones por página, frases más resaltadas y avance de lectura, sin decir quién anotó qué), vista previa de cualquier versión (#/admin/documentos/:id, sin anotaciones de estudiantes), paleta de comandos con Ctrl+K y acciones en lote: asignar documentos y autorizar, suspender o reactivar varias cuentas; asignar o mover varios documentos. La barra muestra las cuentas pendientes de autorización.

## Operación local

Cinco intentos fallidos de inicio de sesión bloquean la cuenta durante 15 minutos. En **Ajustes** se ajusta el tamaño máximo por PDF (20 MB por defecto) y se consulta el registro de actividad. Los PDF se guardan en `privado/` con nombres aleatorios y solo se entregan a través de la API a quien tiene el documento asignado.

El comando `manage.py mantenimiento` se conserva por compatibilidad, pero ya no realiza tareas: el acceso dejó de depender de fechas de renta y las anotaciones no se purgan.

## Navegadores compatibles

NEXUM funciona en las versiones actuales y en las de los últimos años de Chrome, Edge, Opera y Brave (94 o superior), Firefox (93 o superior) y Safari en Mac, iPhone y iPad (16.4 o superior). El límite lo pone pdf.js, la librería que muestra los PDF: el visor usa su versión «legacy», que agrega las funciones de JavaScript recientes que faltan en navegadores más antiguos. Internet Explorer no es compatible.

Para copiar contraseñas desde el panel, el navegador usa el portapapeles moderno cuando la página se abre por `https` o `localhost`, y un método alternativo cuando se entra por `http` desde otro equipo de la red.

### Celulares y tablets

Las pantallas se adaptan desde celulares de 320 px hasta tablets de 1366 px, en vertical y horizontal. Se revisaron 15 tamaños (celulares de 320 a 430 px, celulares acostados y tablets de 600 a 1366 px) en Chromium con táctil emulado (Chrome, Edge, Samsung Internet, Opera) y en WebKit (Safari y todos los navegadores de iPhone y iPad): ninguna pantalla se sale del borde y las ventanas y menús caben. Con el táctil de Chromium se probaron todas las herramientas del visor con el dedo. Firefox no se incluyó en esta revisión. En pantallas táctiles:

- Los campos de texto usan letra de 16 px para que Safari en iPhone no acerque la pantalla al tocarlos (en computador se mantiene el tamaño del diseño).
- Casillas, colores, el ojo de la contraseña y otros controles pequeños tienen un área de toque de alrededor de 44 px, sin cambiar cómo se ven.
- No aparecen las etiquetas emergentes de los botones (al tocar quedaban fijas y muestran atajos de teclado).
- La barra de herramientas del visor cabe completa desde 360 px; en celulares más angostos se desliza y su borde se difumina como pista.

Esta revisión se hizo con emulación; antes de cada entrega conviene una prueba corta en un iPhone y un Android reales (entrar, abrir un documento, resaltar con el dedo y pasar de página).

## Verificación

```powershell
.\.venv\Scripts\python manage.py test
npm.cmd run build --prefix frontend
```

## Pasar la rama jhapuntes a producción

Render publica desde **main**. Estos pasos llevan los cambios de JHApuntes a producción sin arriesgar los datos. No hace falta crear servicios nuevos ni variables nuevas.

**Los datos existentes se conservan.** Las migraciones 0006, 0007 y 0008 solo agregan columnas y tablas: no borran, renombran ni modifican nada. Se comprobó simulando la actualización: con el código de `main` se crearon estudiantes, PDF (uno reemplazado por una versión nueva) y anotaciones de los cinco tipos; luego se aplicaron las migraciones a esa misma base. Ninguna fila ni columna existente cambió, los PDF quedaron idénticos byte a byte y el visor nuevo muestra los resaltados, subrayados, dibujos, trazos de lápiz y notas en su lugar, incluidas las de la versión anterior del PDF.

0. **Prueba en un celular real.** Con la app local abierta desde un iPhone y un Android: entrar, abrir un documento, resaltar con el dedo y pasar de página deslizando hacia los lados.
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

**Qué notarán los estudiantes el primer día.** Quien había elegido un tema en su navegador tendrá que elegirlo una vez más en **Configuración**; desde entonces lo acompaña en todos sus equipos (el tema del navegador no se adopta porque en un equipo compartido podría ser de otra persona). Los avisos que ya habían ocultado siguen ocultos y la guía de bienvenida no se repite a quien ya la vio en ese navegador: la cuenta adopta ambas cosas la primera vez que entra.

## Pasar producción a PostgreSQL

Publicar este código no cambia la base: mientras `nexum-api` no tenga `DATABASE_URL`, sigue con SQLite. Eso permite hacer el cambio por pasos.

1. **Publicar el código** en `main` y comprobar que la plataforma funciona igual.
2. **Ordenar los PDF.** Revisa el espacio con `df -h /var/data`: se guarda una copia nueva de cada PDF. En **Shell** de `nexum-api` ejecuta `python manage.py ordenar_pdf`.
3. **Crear la base.** En Render, **New → Postgres**, en la misma región que `nexum-api`. Tiene costo mensual.
4. **Revisar los datos sin escribir nada.** En **Shell**, con la dirección interna de la base:

   ```bash
   export DATABASE_URL='<Internal Database URL>'
   python manage.py migrate
   python manage.py traspasar_sqlite /var/data/db.sqlite3 --revisar
   ```

5. **Avisar a los estudiantes y pausar.** En **Environment** define `MODO_MANTENIMIENTO` con el valor `1`. La API responde que hay una mejora en curso y nadie puede guardar.
6. **Respaldar y copiar.** Otra vez en **Shell** (el despliegue anterior cerró la sesión, así que hay que repetir el `export`):

   ```bash
   python -c "import sqlite3; a=sqlite3.connect('/var/data/db.sqlite3'); b=sqlite3.connect('/var/data/respaldo-antes-postgres.sqlite3'); a.backup(b); b.close()"
   export DATABASE_URL='<Internal Database URL>'
   python manage.py traspasar_sqlite /var/data/db.sqlite3
   ```

   El comando compara cada registro después de copiarlo. Si algo no calza, no deja nada escrito en PostgreSQL.
7. **Cambiar.** En **Environment** agrega `DATABASE_URL` y quita `MODO_MANTENIMIENTO`. Prueba el ingreso, un PDF, una anotación y una cuenta nueva.

**Volver atrás.** Quita `DATABASE_URL` y la API vuelve a SQLite. Lo guardado en PostgreSQL después del cambio no estará ahí. Conserva `db.sqlite3` al menos dos semanas.

## PDF en Cloudflare R2

Está apagado hasta que exista `R2_BUCKET`. Encendido, la API entrega al visor un enlace que vence en 2 minutos (`R2_ENLACE_SEGUNDOS`) y el PDF viaja directo desde Cloudflare. Quien tenga ese enlace puede abrir el archivo hasta que venza; si se suspende una cuenta, un enlace ya entregado también dura hasta entonces.

1. En Cloudflare crea un bucket **privado** y una clave de API de R2 con permiso de lectura y escritura solo para ese bucket.
2. En la configuración **CORS** del bucket, con la dirección de la página web:

   ```json
   [{ "AllowedOrigins": ["https://<dirección de nexum-web>"], "AllowedMethods": ["GET"],
      "AllowedHeaders": ["range"], "ExposeHeaders": ["Content-Range"], "MaxAgeSeconds": 3600 }]
   ```

3. Sin definir todavía las variables en el servicio, expórtalas en **Shell** y copia los PDF: `python manage.py mover_pdf_a_r2`. No borra nada del disco y se puede repetir.
4. Define en **Environment** `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY`. Si se subió algún PDF entre los pasos 3 y 4, repite el comando.
5. Los PDF necesitan una segunda copia aparte: R2 no recupera un archivo borrado por error.

## Despliegue en Render

1. En Render abre **New → Blueprint**, conecta el repositorio **Luis4246/Nexum-**, selecciona la rama **main** y el archivo **render.yaml**. Revisa el costo antes de aplicar. El backend utiliza una instancia de pago con un disco persistente de 1 GB. SQLite y los PDF privados se guardan en ese disco y las migraciones se ejecutan al iniciar el servicio.
2. El Blueprint pide **FRONTEND_ORIGIN** para Django (URL HTTPS del Static Site, sin ruta) y **VITE_API_URL** para React (URL HTTPS del Web Service seguida de `/api/`). Si todavía desconoces las direcciones, usa temporalmente `https://frontend.invalid` y `https://api.invalid/api/`. Render genera la clave secreta del backend.
3. Después de crear ambos servicios, copia sus URL reales desde el panel. En **Environment** de cada servicio reemplaza los valores provisionales. Guarda y redespliega el backend, y selecciona **Save, rebuild, and deploy** en el frontend para incorporar la URL de la API al JavaScript.
4. En **Shell** del Web Service ejecuta `python manage.py crear_admin administrador` una sola vez. Ingresa la contraseña cuando se solicite. La base de producción empieza vacía. Los usuarios y PDF de tu PC están excluidos de Git.
5. Abre el enlace del Static Site, inicia sesión, carga un PDF de prueba y comprueba que puedes abrirlo después de reiniciar el backend. Los siguientes cambios se publican enviando commits a la rama conectada.
