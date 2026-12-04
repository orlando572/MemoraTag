# Plan: vista aumentada

> **Estado: en implementación, fase por fase.** Las **fases 0, 1, 2 y 3 están implementadas**. La fase 3 está pendiente de validar en el teléfono y con una hoja impresa real. El apartado «Base existente» indica qué piezas anteriores se reutilizan.

## Idea

Se apunta la cámara a una zona con varios objetos etiquetados (un estante, un escritorio, un almacén). Sobre cada código QR aparece en vivo una tarjeta con el nombre del objeto y su estado. Así se ve el estado de varios objetos de un vistazo, sin abrirlos uno por uno, y se puede actuar sobre cualquiera sin salir de la cámara.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Funcionamiento | En vivo: las tarjetas siguen a los objetos mientras se mueve el teléfono. La foto fija queda como modo «pausa». |
| Varios QR | Se leen y muestran todos los QR de la imagen a la vez. |
| Plataforma | Solo Android. |
| Acceso | Desde el escáner y desde el inicio (personal y empresa). |
| Modos | Una sola vista mezcla objetos personales y de empresa. Los de empresa llevan una etiqueta pequeña con el nombre de la empresa, o «Empresa» si no se conoce. |
| Tarjeta de empresa | Incluye el estado de inventario. |
| Incidencias pendientes | El contador debe ser exacto también en empresa (fase 0). |
| Alcance de la fase 0 | Solo «Marcar resuelta» y «Reabrir» de [plan-eventos-empresa.md](plan-eventos-empresa.md). Editar y eliminar eventos, y el pulido del modo empresa, quedan fuera. |
| Eventos «Resuelto» antiguos | No cierran ninguna incidencia. Las incidencias antiguas quedan abiertas y se resuelven a mano. |
| Resolver desde la vista | Sí: el panel del objeto permite marcar una incidencia como resuelta y reabrirla. |
| Web | Se entrega en este incremento (ver «Web»). |
| Códigos desconocidos | Marcador neutro. |
| Formato del QR corto | `mtg://<código>`. |
| Etiquetas antiguas (QR y NFC) | Dejan de funcionar: los QR se reimprimen y las NFC se reescriben. El código corto y el QR nuevo se generan automáticamente para todos los objetos. |
| Calendario | Este incremento va primero, antes de la evaluación con SUS. |

## Recorrido

1. Desde el escáner o el inicio se abre «Vista aumentada» y se apunta la cámara a una zona con dos o tres objetos.
2. Cada QR muestra su tarjeta encima del objeto, y la tarjeta lo sigue al mover el teléfono.
3. Se elige un objeto de una de estas formas:
   - tocando su tarjeta;
   - acercándose o poniéndolo en el centro: su tarjeta se agranda con más detalle;
   - pausando la imagen para elegir con calma.
4. Se abre un panel con lo más importante del objeto y sus últimos eventos.
5. Se registra una nota, una incidencia o un mantenimiento.
6. Al guardar se vuelve a la cámara y la tarjeta ya muestra el cambio.
7. Se elige otro objeto y se repite.

## Base existente (implementado)

- **Lectura de QR:** `Scanner.tsx` usa `CameraView` de `expo-camera`, que en Android detecta con ML Kit. ML Kit encuentra todos los códigos de cada imagen.
- **Varios QR en una foto:** `scanFromURLAsync` ya devuelve todos los códigos de una imagen, con sus esquinas.
- **Resolución de un código:** `objectIdFromQr` interpreta el contenido del QR. El escáner busca primero en el teléfono y después en la empresa (`lookupCompanyObject`).
- **Datos de objetos personales:** `storage.ts` ya calcula `open_issues` (incidencias con `resolved_at` nulo) y `last_maintenance`.
- **Empresa en el móvil:** `CompanyProvider` conoce la empresa de la sesión (`org.name`) y la guarda para usarla sin conexión.
- **Formularios de eventos:** nota, incidencia y mantenimiento existen en los modos personal y empresa.
- **Entradas actuales:** el botón «Escanear» está en los inicios personal (`app/index.tsx`) y de empresa (`CompanyHome.tsx`).

Lo que falta:
- En vivo, `expo-camera` en Android solo entrega el primer código de cada imagen (`barcodes.first()` en `BarcodeAnalyzer.kt`).
- Los objetos de empresa no tienen un resumen por objeto.
- En empresa, resolver una incidencia crea un evento «Resuelto» que no queda vinculado a ella, así que el contador es aproximado.

## Contenido de las tarjetas

| Caso | Contenido |
|---|---|
| Objeto personal | Nombre, incidencias pendientes y último mantenimiento. |
| Objeto de empresa | Etiqueta «Empresa · <nombre>» (o «Empresa»), nombre, estado de inventario (en uso, en reparación, de baja), incidencias pendientes y último mantenimiento. |
| Objeto personal archivado | Marcador neutro con el texto «Archivado». |
| No está en el teléfono ni en la empresa | Marcador neutro, sin datos. |
| Empresa sin conexión | Marcador neutro con el texto «Sin conexión». |
| QR que no es de MemoraTag | No se dibuja nada. |

Como en el escáner, el teléfono se consulta primero. A la empresa solo se le preguntan los códigos que no están en el teléfono, y solo si hay sesión de empresa.

## Fases

Todas las fases forman parte del incremento. Se entregan y prueban en este orden.

### Fase 0: incidencias exactas en empresa

**Estado: implementada** (migración `0005_incidencias_resueltas.sql`).

Es requisito para que las tarjetas de empresa muestren un contador exacto. Toma de [plan-eventos-empresa.md](plan-eventos-empresa.md) solo resolver y reabrir.

- **Backend:**
  - migración nueva que añade a `events` las columnas `resolved_at` y `resolved_by`;
  - `POST /events/:id/resolve` y `POST /events/:id/reopen`, para `admin` y `member`. Solo valen para incidencias (otro tipo devuelve 400); con el objeto archivado devuelven 409;
  - `ObjectEvent` incorpora los campos opcionales `resolved_at` y `resolved_by_email`;
  - `open_incidents` pasa a contar las incidencias no borradas con `resolved_at` nulo, en objetos activos, en el resumen y en las tarjetas;
  - crear un evento de tipo `resolved` devuelve 400.
- **Eventos «Resuelto» antiguos:** se siguen mostrando como «Incidencia resuelta», pero no cierran nada. Las incidencias antiguas quedan abiertas hasta que alguien las resuelva.
- **Móvil (empresa):** la ficha muestra «Marcar resuelta» o «Reabrir» en cada incidencia y «Resuelta por … · hora», igual que el modo personal. El tipo «Resuelto» sale del formulario.
- **Web:** ver «Web».

### Fase 1: vista sobre una foto (modo pausa)

**Estado: implementada** (`src/vista-aumentada/` en el móvil, `POST /objects/cards` en el backend). Hasta la fase 3, `POST /objects/cards` acepta solo `ids` y las tarjetas no incluyen `short_code`.

No requiere cambios nativos y sirve de base para la fase 2.

- **Pantalla:** nueva «Vista aumentada», con botón de acceso en el escáner y en los dos inicios.
- **Lectura:** se toma una foto (`takePictureAsync`) y se leen todos sus QR con `scanFromURLAsync`. La foto queda en pantalla y las esquinas de cada QR se convierten a coordenadas de pantalla.
- **Tarjetas:** se dibujan según «Contenido de las tarjetas».
- **Panel del objeto** (al tocar una tarjeta):
  - resumen y últimos 3 eventos;
  - incidencias pendientes, cada una con «Marcar resuelta» (y «Reabrir» en las resueltas), en objetos personales y de empresa;
  - botones «Nota», «Incidencia» y «Mantenimiento», que abren los formularios existentes;
  - al guardar, se vuelve a la vista y la tarjeta se actualiza.
- **Backend:** `POST /objects/cards` con `{ ids?: string[], codes?: string[] }`, máximo 20 en total.
  - Devuelve, por objeto: `id`, `short_code`, `name`, `organization_id`, `organization_name`, `status`, `open_incidents`, `last_maintenance_at` y `photo_updated_at`.
  - Solo incluye objetos activos de las empresas del usuario. Los demás se omiten sin error, para no revelar si existen.
  - `codes` se usa a partir de la fase 3.
  - El caso de uso vive en el módulo de objetos, con su puerto de repositorio. El esquema `ObjectCardSchema` se añade a `packages/contracts`.

### Fase 2: vista en vivo

**Estado: implementada.** El parche está en `proyecto/patches/expo-camera@57.0.6.patch` (registrado en `proyecto/pnpm-workspace.yaml`). Añade el evento `onBarcodesFrame` con todos los códigos de cada imagen y hace que un `zoom` mayor que 1 sea una relación exacta (2 = 2×). Para que Gradle compile `expo-camera` desde el código parcheado y no use su binario precompilado, `apps/mobile/package.json` incluye `expo.autolinking.android.buildFromSource: ["expo-camera"]`.

- **Parche de `expo-camera`:**
  - el analizador de Android entrega todos los códigos de cada imagen en un solo evento, con la lista de datos y esquinas en coordenadas de pantalla;
  - una lista por imagen permite saber qué códigos dejaron de verse;
  - se aplica con `pnpm patch` y se registra en la configuración del workspace `proyecto/`, sin tocar el prototipo;
  - requiere recompilar la app (apartado 5 de [guia-compilacion-para-agentes.md](guia-compilacion-para-agentes.md)).
- **Seguimiento:**
  - la posición de cada tarjeta se suaviza entre imágenes;
  - la tarjeta sigue visible medio segundo después de perder su código;
  - las tarjetas encimadas se separan.
- **Enfoque:** el QR más grande y más cercano al centro agranda su tarjeta, con un margen para que el enfoque no salte entre objetos.
- **Detalle de la tarjeta prioritaria:** además del nombre, el estado, las incidencias y el último mantenimiento, muestra lo que el objeto tenga: código interno, último evento, ubicación, responsable y categoría (empresa) o la descripción (personal). Su alto se ajusta a esas líneas. Para empresa, `POST /objects/cards` devuelve también `internal_code`, `category`, `location`, `assignee` y `last_event`.
- **Elegir el enfoque:** tocar una tarjeta pequeña la agranda con todo su detalle, y conserva el enfoque mientras su QR siga a la vista; tocar la grande abre el panel del objeto. En pausa todas son grandes y un toque abre el panel.
- **Tarjetas en perspectiva (3D):** cada tarjeta se dibuja en el plano de su etiqueta con la homografía de sus 4 esquinas (perspectiva exacta), con Skia (`@shopify/react-native-skia`), porque las vistas de Android no admiten esa deformación. La enfocada va encima de su QR con todos los datos; las demás, pequeñas, debajo. Tienen un tamaño mínimo legible y, si el plano está tan inclinado que no se puede dibujar, se muestran de frente. No usa ARCore (el Redmi Note 14 Pro 5G no es compatible), así que la tarjeta desaparece cuando el QR deja de verse (`homografia.ts`, `CapaTarjetas.tsx`).
- **Acomodo automático:** si dos tarjetas se pisan o una tapa un código, se apartan solas (la enfocada no se mueve); si una se aleja de su etiqueta, una línea fina la une a su QR (`separacion.ts`, `escena.ts`).
- **Sin temblor:** la detección de las esquinas tiene un error de 1–3 px que cambia en cada imagen, y la tarjeta, mucho mayor que el QR, lo amplifica. Cada coordenada de las esquinas pasa por un filtro One Euro (`filtro-euro.ts`): con el teléfono quieto filtra fuerte (±2 px de ruido quedan en menos de 0,5 px) y al moverlo se relaja para seguir al objeto sin retraso. Como la tarjeta es varias veces mayor que el QR y su perspectiva amplifica el error que queda, la geometría final (marco, tarjeta ya separada y línea guía) pasa por un segundo filtro y una zona muerta de 1,2 px por figura (`estabilizador.ts`): con el teléfono quieto la tarjeta queda inmóvil.
- **Fluidez:** las posiciones no pasan por React. Cada imagen de la cámara fija el destino de cada tarjeta y el hilo de UI (Reanimated) las desliza hacia él en cada fotograma de la pantalla. React solo se actualiza cuando aparece o desaparece un objeto o cambia el enfocado; esa comparación no depende del orden en que ML Kit entrega los códigos (`firma` en `escena.ts`).
- **Imágenes de las tarjetas guardadas:** la cara de cada tarjeta (pequeña y enfocada) se dibuja una vez como imagen. Si la cámara pierde un QR un momento y lo recupera, la tarjeta reutiliza sus imágenes en vez de dibujarlas de nuevo (hasta 24, en `CapaTarjetas.tsx`).
- **Pausa:** congela la imagen y pasa al modo de la fase 1.
- **Controles:** zoom (1× / 2×) y linterna (`enableTorch`).
- **Datos** (`peticiones.ts`, `carga.ts`):
  - las tarjetas se guardan en memoria durante la sesión de la vista;
  - cada código se consulta una vez; los códigos que aparecen en imágenes seguidas (120 ms) van en una sola petición, y los objetos del teléfono se buscan con una sola consulta SQLite;
  - una respuesta sin conexión («Sin conexión») o con error del servidor («Error al cargar») es provisional: se vuelve a pedir con espera creciente (1, 2, 4, 8 y 15 s) mientras el código siga a la vista;
  - al guardar un evento se vuelve a consultar ese objeto; si esa consulta falla por falta de red, se conserva la tarjeta que ya se veía.
- **Rendimiento medido** (Redmi Note 14 Pro 5G, diciembre de 2026): la cámara analiza a 1600×1200; ML Kit tarda unos 40 ms por imagen con 1 QR y unos 70 ms con 5, y con 4 a 6 QR la app recibe entre 11 y 16 lecturas por segundo. Guardar las imágenes de las tarjetas y no repintar por el orden de los códigos bajó las actualizaciones de React de 10–12 a 2–4 por segundo con 4 a 6 QR. El retraso medio de las tarjetas bajó de 106 a 87 ms con 4 QR, de 164 a 117 ms con 6 y de 495 a 364 ms con 10; con 5 QR no se pudo comparar, porque en la segunda prueba ML Kit tardó más. La red apenas interviene: hubo 2 peticiones en toda la prueba.
- **Previsto, sin implementar:** con 7 o más QR lo que más pesa es el cálculo de posiciones de cada imagen (unos 33 ms con 10 QR). Se podría saltar cuando ningún QR se movió. Se dejó así porque leer tantos códigos a la vez es poco habitual.

### Fase 3: código corto

Objetivo: pasar de un QR de 33×33 a uno de 21×21 para leerlo desde más lejos con la misma etiqueta de 5 cm.

- **Formato:**
  - 8 caracteres aleatorios en base62 (unos 2,2·10¹⁴ combinaciones), por ejemplo `k3J9xQ2a`;
  - `mtg://k3J9xQ2a` ocupa 14 caracteres, justo el máximo de la cuadrícula 21×21 con el nivel de corrección M actual: el código no puede crecer.
- **Móvil:** columna `short_code` en SQLite mediante migración, generada al crear el objeto. La copia de seguridad la incluye.
- **Backend:**
  - migración nueva con la columna `short_code` única en `objects`;
  - se genera al crear el objeto, con reintento si el código ya existe;
  - el móvil busca objetos de empresa por código con `GET /objects/by-code/:code` (escáner) y `POST /objects/cards` con `codes` (vista aumentada).
- **Objetos existentes:** reciben su código automáticamente: los personales al actualizar la app (migración de SQLite) y los de empresa al aplicar la migración del backend. Las pantallas «Código QR» del móvil y de la web muestran el QR nuevo sin hacer nada.
- **Un solo formato:** QR y NFC usan `mtg://<código>`. Se deja de aceptar `memoratag://objeto/<uuid>` y `memoratag-local:v1:<uuid>` en toda la app.
- **QR antiguos:** dejan de funcionar; hay que reimprimirlos.
  - El escáner, la vista aumentada y la lectura desde una foto muestran «Etiqueta antigua. Vuelve a imprimir el código QR de este objeto».
  - La cámara del sistema deja de abrirlos: el esquema `memoratag` se sustituye por `mtg` en `app.json`.
- **NFC antiguas:** dejan de funcionar; hay que reescribirlas.
  - Las etiquetas nuevas se escriben con `mtg://<código>` (`nfc-protocol.ts`, `nfc-session.ts`), y el filtro `with-nfc-intent` pasa al esquema `mtg`.
  - Al leer una etiqueta antigua con la app abierta, se muestra «Etiqueta NFC antigua. Vuelve a escribirla desde la ficha del objeto». Con la app cerrada, la etiqueta antigua ya no abre la app.
  - La marca «NFC vinculada» se borra en todos los objetos (`nfc_written_at` a nulo, en SQLite y en el backend), para que el móvil y la web muestren «sin etiqueta» hasta reescribirla.
- **Lectura del formato nuevo:** `objectIdFromQr` se sustituye por un lector de `mtg://<código>` que comparten QR y NFC, y `+native-intent.tsx` se actualiza.
- **Coincidencias:** si un código corto personal coincide con uno de empresa, gana el del teléfono, igual que hoy con los ids. Cuando se implemente la sincronización, deberá conservar el código de cada objeto y resolver los códigos repetidos entre teléfonos.

**Estado de la fase 3 (implementada, pendiente de validar en el teléfono):**
- **Backend:** migración `0006_codigo_corto.sql` (función `gen_short_code()`, columna única con formato comprobado, códigos para los objetos existentes y borrado de `nfc_written_at`), reintento ante colisión al crear y `GET /objects/by-code/:code`. `POST /objects/cards` acepta `ids` y `codes` (20 en total).
- **Web:** QR `mtg://` en la ficha (SVG sin margen y PNG descargable con margen) y botón «Imprimir etiquetas» en el inventario. En un PDF de prueba con el mismo CSS, cada QR mide 5,000 cm y caben 12 por hoja en A4 y en carta.
- **Móvil:**
  - `src/tag.ts` lee `mtg://<código>`, reconoce los formatos antiguos y genera códigos;
  - `src/resolve-tag.ts` busca el código primero en el teléfono y después en la empresa, para el escáner, NFC y los enlaces del sistema (`/codigo/[code]`);
  - en SQLite, cada objeto existente recibe su código y la marca NFC se borra;
  - la copia de seguridad conserva el código: si ya lo usa otro objeto, se genera uno nuevo y se descarta la marca NFC;
  - el esquema de `app.json` y el filtro NFC pasan a `mtg`;
  - en la vista aumentada, las tarjetas se buscan por código y los QR antiguos muestran «Etiqueta antigua».

## Etiquetas

Un solo tamaño de QR: 5 cm. La distancia de lectura la decide el tamaño de cada cuadrito, no el del QR completo.

| QR | Cuadrícula | Cuadrito | Distancia estimada | Con zoom 2× |
|---|---|---|---|---|
| Actual (`memoratag://objeto/<uuid>`) | 33×33 | 1,5 mm | ~50 cm | ~1 m |
| Código corto (`mtg://<código>`) | 21×21 | 2,4 mm | ~80 cm | ~1,6 m |

Las distancias son estimaciones y se medirán en la verificación.

Impresión:
- siempre negro sobre blanco;
- margen blanco obligatorio alrededor del código (no cuenta en los 5 cm);
- papel mate;
- nivel de corrección de errores M, como ahora;
- algo de espacio entre etiquetas vecinas.

## Web

Lo que la web incorpora en este incremento:

- **Incidencias (fase 0):**
  - «Marcar resuelta» y «Reabrir» en cada incidencia de la línea de tiempo de la ficha;
  - «Resuelta por … · hora»;
  - el tipo «Resuelto» sale del formulario de eventos (`event-form.tsx`);
  - el indicador «Incidencias abiertas» del resumen pasa a ser exacto (lo calcula el backend).
- **Código corto (fase 3):** el QR descargable y la etiqueta impresa de la ficha (`object-qr.tsx`, `qr.ts`) usan `mtg://<código>`.
- **Impresión en hoja (fase 3):** botón «Imprimir etiquetas» en el inventario.
  - Imprime los objetos activos que muestra el inventario en ese momento, con sus filtros y búsqueda: sin filtros, todo el inventario.
  - Cada etiqueta lleva el QR a 5 cm exactos, su margen blanco y, debajo, el nombre del objeto en letra pequeña y en una sola línea (recortado con «…» si no cabe).
  - El QR nunca se reduce. Lo que se ajusta a la cantidad es la hoja: las etiquetas se colocan en cuadrícula con algo de espacio para recortarlas; caben unas 12 por hoja A4 (3 × 4) y se añaden hojas según hagan falta.
  - Funciona con A4 y con carta: la cuadrícula se adapta al tamaño de papel que elija la impresora, y ninguna etiqueta queda cortada entre dos hojas.
  - La etiqueta individual de la ficha sigue existiendo, con el mismo diseño.

- **NFC:** al borrarse la marca «NFC vinculada» (fase 3), el inventario muestra «sin etiqueta» hasta que se reescriba cada etiqueta desde el móvil.

La vista aumentada es solo del móvil; la web no la tiene.

## Fuera de este incremento

- Invitaciones por correo.
- Paginación para inventarios grandes.
- Consulta pública de objetos sin cuenta (en el alcance original, aún no implementada).

## Por aclarar antes de implementar

No queda ningún punto abierto.

## Verificación prevista

- **Móvil:** tests puros con `node --test`, como los actuales, para:
  - la conversión de coordenadas;
  - la separación de tarjetas;
  - la elección del objeto enfocado;
  - la lectura de `mtg://` y el rechazo de los formatos antiguos, en QR y en NFC;
  - la escritura NFC con el formato nuevo;
  - el contenido de cada tipo de tarjeta.
- **Backend:**
  - tests unitarios y e2e de `POST /objects/cards`: permisos por empresa, objetos ajenos o archivados omitidos, límite de 20, búsqueda por `ids` y por `codes`;
  - tests de resolver y reabrir (solo incidencias, objeto archivado, permisos) y del contador exacto, incluido que los eventos «Resuelto» antiguos no cierran nada;
  - tests de la generación del código corto, de su asignación a los objetos existentes y del borrado de `nfc_written_at`;
  - una prueba contra Supabase local.
- **Web:** recorrido con Playwright de resolver y reabrir, del contador del resumen, del QR nuevo y de la hoja de etiquetas (1, 12 y 30 objetos).
- **Hoja impresa:** imprimir una hoja real, medir que cada QR mide 5 cm y leerla con el móvil.
- **Teléfono real (Redmi Note 14 Pro 5G):**
  - escena con tres objetos etiquetados, mezclando personales y de empresa, para recorrer el flujo completo;
  - comprobar que un QR antiguo no abre el objeto (ni en la app ni con la cámara del sistema) y que una etiqueta NFC antigua tampoco (app abierta y cerrada);
  - reescribir una etiqueta NFC y comprobar que abre el objeto con la app abierta y cerrada, y que vuelve la marca «NFC vinculada»;
  - medición de la distancia real de lectura con el QR actual y con el corto, con y sin zoom;
  - los resultados se usan en el artículo.
