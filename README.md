# MemoraTag

MemoraTag conserva la memoria digital de objetos físicos. Cada objeto tiene una línea de tiempo con notas, incidencias y mantenimientos, con sus fotos y documentos, y se abre directamente desde el propio objeto con un código QR o una etiqueta NFC.

El proyecto acompaña el artículo *Diseño y evaluación de una interfaz móvil orientada a eventos para la gestión de la memoria digital de objetos físicos mediante interacción QR y NFC* (Universidad Tecnológica del Perú, Arequipa).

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

**Pruebas:** 19 casos de prueba funcionales en un teléfono Android y en la web, y 184 pruebas automatizadas (backend y móvil).

## Previsto (no implementado)

- Sincronizar el modo personal con la nube y consultar objetos públicos desde un navegador.
- Despliegue en servidores de internet y un APK que use el modo empresa sin la computadora de desarrollo.
- Invitaciones a personas sin cuenta, selector de varias empresas y recuperación de contraseña.
- Versión para iOS.

## Puesta en marcha

El [manual de despliegue local](docs/manual-despliegue.md) explica paso a paso cómo instalar y ejecutar el sistema completo: Supabase, backend, web y app móvil.

Resumen (desde `proyecto/`, con Node.js 22.6 o superior, pnpm y Docker):

```bash
cd proyecto
pnpm install
pnpm --filter @memoratag/contracts build
cd apps/backend && npx supabase@2 start -x realtime,imgproxy,edge-runtime,logflare,vector,supavisor && npx supabase@2 db reset
```

Después se configuran los archivos `.env` y se inician el backend (puerto 3100) y la web (puerto 3000), como indica el manual.

## Estructura del repositorio

```text
proyecto/            Workspace pnpm con las aplicaciones y el backend
  apps/mobile/       App móvil Expo
  apps/web/          Plataforma web Next.js
  apps/backend/      Backend NestJS y configuración de Supabase
  packages/          Paquetes compartidos
docs/                Documentación del proyecto
app/, components/,   Prototipo inicial (solo frontend, datos en memoria);
features/            se conserva sin cambios y no forma parte del sistema actual
```

El prototipo inicial de la raíz se ejecuta con `pnpm install && pnpm start` desde la raíz, de forma independiente del workspace `proyecto/`.

## Documentación

- [Manual de despliegue local](docs/manual-despliegue.md)
- [Guía de compilación y pruebas de la app móvil](docs/guia-compilacion-y-pruebas.md)
- [Visión y alcance](docs/vision-y-alcance.md)
- [Arquitectura y tecnologías](docs/arquitectura.md)
- [Datos y sincronización](docs/datos-y-sincronizacion.md)
- [Privacidad y acceso](docs/privacidad.md)
- [Evaluación](docs/evaluacion.md)
- [Plan de trabajo](docs/plan-de-trabajo.md)
- [Mejoras de interacción humano-computadora](docs/mejoras-ihm.md)
- [Plan de la vista aumentada](docs/plan-vista-aumentada.md)
- READMEs de cada aplicación: [móvil](proyecto/apps/mobile/README.md), [web](proyecto/apps/web/README.md) y [backend](proyecto/apps/backend/README.md)

## Autores

Orlando Malcom Quispe Ramos y Evelyn Ticona Ayqui. Docente: Antonio Arroyo Paz. Facultad de Ingeniería, Universidad Tecnológica del Perú.
