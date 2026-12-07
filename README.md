# MemoraTag

MemoraTag conserva la memoria digital de objetos físicos. Cada objeto tiene una línea de tiempo con notas, incidencias y mantenimientos, con sus fotos y documentos, y se abre directamente desde el propio objeto con un código QR o una etiqueta NFC.

El proyecto acompaña el artículo *Diseño y evaluación de una interfaz móvil orientada a eventos para la gestión de la memoria digital de objetos físicos mediante interacción QR y NFC*.

## Componentes

| Componente | Tecnología | Carpeta |
|---|---|---|
| App móvil (Android) | Expo, React Native, TypeScript, SQLite | [`proyecto/apps/mobile`](proyecto/apps/mobile) |
| Plataforma web de empresas | Next.js, Tailwind CSS, shadcn/ui | [`proyecto/apps/web`](proyecto/apps/web) |
| Backend | NestJS, monolito modular con arquitectura hexagonal | [`proyecto/apps/backend`](proyecto/apps/backend) |
| Contratos compartidos | Esquemas Zod | [`proyecto/packages/contracts`](proyecto/packages/contracts) |
| Base de datos, autenticación y archivos | Supabase (PostgreSQL, Auth, Storage) | [`proyecto/apps/backend/supabase`](proyecto/apps/backend/supabase) |

## Funcionalidades implementadas

**App móvil, modo personal** (sin cuenta ni conexión; los datos quedan en el teléfono):

- Crear, editar, archivar y restaurar objetos con nombre, descripción, foto, color e icono.
- Registrar notas, incidencias y mantenimientos con fecha, foto y documento (hasta 5 MiB), en una línea de tiempo agrupada por mes y filtrable por tipo.
- Marcar incidencias como resueltas y reabrirlas; buscar objetos y filtrar los que tienen incidencias abiertas.
- Generar el QR de cada objeto como etiqueta imprimible y leerlo con la app, desde una foto o con la cámara del sistema.
- Escribir y leer etiquetas NFC que abren el objeto, también con la app cerrada.
- Copias de seguridad que exportan e importan los datos y adjuntos en un solo archivo.
- Tema claro y oscuro con contraste WCAG AA.

**Modo empresa** (web y móvil, con cuenta):

- Crear una empresa y gestionar sus miembros con los roles administrador y miembro, y un nombre visible para cada usuario.
- Inventario con búsqueda, filtros, ordenación, exportación a CSV, archivado, restauración y eliminación de objetos archivados.
- Ficha del objeto con estado, foto, QR descargable e historia con autor; eventos con fotos y documentos, editables y marcados como «Editado».
- Resolver y reabrir incidencias registrando quién y cuándo.
- Hoja imprimible de etiquetas QR desde la web.
- En el móvil: inventario de la empresa, registro de eventos con foto, cambio de estado y escritura de etiquetas NFC (administrador).

**Vista aumentada** (Android): al apuntar la cámara a varias etiquetas QR, muestra sobre cada una una tarjeta con el nombre y el estado del objeto, y permite registrar un evento o resolver una incidencia sin salir de la cámara.
