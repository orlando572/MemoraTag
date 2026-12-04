# Manual de despliegue local de MemoraTag

Este manual explica cómo poner en marcha el sistema completo de MemoraTag en una computadora: la base de datos y los servicios de Supabase, el backend, la plataforma web y la aplicación móvil en un teléfono Android.

El despliegue es **local**: todos los servicios se ejecutan en la misma computadora y el teléfono se conecta a ella por cable USB o por la red Wi-Fi. No cubre la publicación en servidores de internet (ver el apartado 12).

> Los comandos están escritos para Linux o macOS (bash). En Windows se pueden ejecutar desde WSL o adaptarlos en PowerShell (por ejemplo, `copy` en lugar de `cp`).

---

## 1. Componentes del sistema

| Componente | Tecnología | Carpeta | Puerto |
|---|---|---|---|
| Base de datos, autenticación y archivos | Supabase local (PostgreSQL 17, Auth y Storage en Docker) | `proyecto/apps/backend/supabase/` | API 55321, Postgres 55322, Studio 55323, correo de pruebas 55324 |
| Backend | NestJS, monolito modular con arquitectura hexagonal | `proyecto/apps/backend/` | 3100 |
| Plataforma web | Next.js | `proyecto/apps/web/` | 3000 |
| Paquete compartido de contratos | Esquemas Zod | `proyecto/packages/contracts/` | — |
| Aplicación móvil | Expo y React Native (Android) | `proyecto/apps/mobile/` | Metro 8081 |

Relación entre componentes:

- La **web** y el **modo empresa** de la app móvil inician sesión con Supabase Auth y llaman al **backend** con el token de la sesión.
- El **backend** verifica el token, aplica los permisos por rol y es el único que accede a la base de datos y al almacenamiento de archivos.
- El **modo personal** de la app móvil no usa ningún servidor: guarda todo en el teléfono (SQLite y archivos locales).

La raíz del repositorio contiene el prototipo inicial y **no forma parte del despliegue**. Todos los comandos de este manual se ejecutan dentro de `proyecto/`. No ejecutes `pnpm install` en la raíz.

---

## 2. Requisitos

### Software

| Herramienta | Versión | Para qué |
|---|---|---|
| Git | cualquiera reciente | Descargar el código |
| Node.js | 22.6 o superior | Backend, web y app móvil |
| pnpm | 12 | Gestión de dependencias del workspace |
| Docker | Engine en ejecución, usable sin `sudo` | Supabase local |
| Java (JDK) | 17 | Compilar la app Android |
| Android SDK | Platform 36, Build-Tools 36.0.0, NDK 27.1.12297006, CMake 3.22.1 | Compilar la app Android |

La instalación de Java y del Android SDK está detallada en el apartado 3.1 de la [guía de compilación y pruebas](guia-compilacion-y-pruebas.md). Solo hacen falta para instalar la app en el teléfono.

### Hardware

- Una computadora con al menos 8 GB de RAM (recomendado) y unos 10 GB libres para las imágenes de Docker, las dependencias y el Android SDK.
- Un teléfono Android con depuración USB activada y un cable de datos. Para NFC, un teléfono con NFC y etiquetas NTAG213 o NTAG215.

Comprueba las versiones:

```bash
git --version && node --version && pnpm --version && docker --version
```

---

## 3. Obtener el código e instalar las dependencias

```bash
git clone https://github.com/orlando572/MemoraTag.git
cd MemoraTag
git checkout develop
cd proyecto
pnpm install
```

`pnpm install` instala las dependencias de todas las aplicaciones y aplica el parche de `expo-camera` incluido en `proyecto/patches/`. Solo hay que repetirlo cuando cambia `proyecto/pnpm-lock.yaml`.

Después, compila el paquete compartido de contratos, que usan el backend y la web:

```bash
pnpm --filter @memoratag/contracts build
```

---

## 4. Base de datos y servicios de Supabase

Desde `proyecto/apps/backend`:

```bash
cd apps/backend
npx supabase@2 start -x realtime,imgproxy,edge-runtime,logflare,vector,supavisor
```

La primera vez descarga las imágenes de Docker y tarda varios minutos. La opción `-x` omite los servicios que MemoraTag no usa. El servicio de almacenamiento (`storage-api`) debe quedar encendido, porque guarda las fotos y los adjuntos.

Crea las tablas y carga los datos de prueba:

```bash
npx supabase@2 db reset
```

Este comando aplica las ocho migraciones de `supabase/migrations/`, carga `supabase/seed.sql` y sube las fotos de ejemplo al bucket privado `event-files`.

> **Atención:** `db reset` **borra todos los datos locales** y vuelve a cargar los de prueba. Ejecútalo solo en el primer despliegue o cuando quieras empezar de cero.

Obtén las claves locales, que se usan en los apartados siguientes:

```bash
npx supabase@2 status -o env
```

De la salida interesan `API_URL`, `DB_URL`, `ANON_KEY` (clave pública) y `SERVICE_ROLE_KEY` (clave de servicio, solo para el backend). Son claves de desarrollo de la instalación local.

---

## 5. Backend

### 5.1 Configuración

Desde `proyecto/apps/backend`:

```bash
cp .env.example .env
```

Edita `.env` con estos valores:

| Variable | Valor para el despliegue local |
|---|---|
| `SUPABASE_URL` | `http://127.0.0.1:55321` |
| `SUPABASE_PUBLIC_URL` | Vacío si usas el teléfono por USB. Por Wi-Fi, `http://<IP-de-la-computadora>:55321` (apartado 7.3). |
| `SUPABASE_SERVICE_ROLE_KEY` | El `SERVICE_ROLE_KEY` del apartado 4 |
| `DATABASE_URL` | `postgresql://postgres:postgres@127.0.0.1:55322/postgres` |
| `PERSISTENCE` | `postgres` (con `memory` los datos se pierden al reiniciar) |
| `PORT` | `3100` |
| `CORS_ORIGIN` | `http://localhost:3000` |

La clave de servicio da acceso total a la base de datos: solo va en el `.env` del backend, nunca en la web ni en la app móvil.

### 5.2 Compilar e iniciar

Desde `proyecto/`:

```bash
pnpm --filter @memoratag/backend build
pnpm --filter @memoratag/backend start
```

El backend queda escuchando en el puerto 3100 y muestra `Nest application successfully started`. Deja esta terminal abierta.

Comprueba que responde (en otra terminal):

```bash
curl http://127.0.0.1:3100/organizations
```

La respuesta esperada es `{"message":"Unauthorized","statusCode":401}`: el backend funciona y exige iniciar sesión.

---

## 6. Plataforma web

### 6.1 Configuración

Desde `proyecto/apps/web`:

```bash
cp .env.example .env.local
```

Edita `.env.local`:

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:55321` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | El `ANON_KEY` del apartado 4 (nunca la clave de servicio) |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:3100` |

Las variables `NEXT_PUBLIC_*` se incorporan al compilar: si las cambias, vuelve a compilar la web.

### 6.2 Compilar e iniciar

Desde `proyecto/`, en una terminal nueva:

```bash
pnpm --filter @memoratag/web build
pnpm --filter @memoratag/web start
```

Abre <http://localhost:3000>. La página redirige a `/login`.

### 6.3 Primer acceso

1. En `/login`, crea una cuenta con un correo y una contraseña de al menos 6 caracteres. En el despliegue local no se envía correo de confirmación.
2. Elige «Crear mi empresa» y escribe su nombre. La cuenta queda como administradora de esa empresa.
3. Desde «Inventario» crea un objeto, abre su ficha y registra un evento.

Para entrar en una empresa existente, un administrador de esa empresa debe añadir tu correo en «Miembros».

---

## 7. Aplicación móvil

### 7.1 Compilar e instalar en el teléfono

Prepara el teléfono (opciones de desarrollador y depuración USB; en Xiaomi, Redmi o POCO también «Instalar vía USB») como indica el apartado 3.2 de la [guía de compilación y pruebas](guia-compilacion-y-pruebas.md). Conéctalo por USB y comprueba que aparece:

```bash
adb devices
```

Compila e instala la app desde `proyecto/apps/mobile`:

```bash
pnpm exec expo prebuild --clean --platform android
git checkout -- package.json
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a && cd ..
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

- `prebuild` genera la carpeta nativa `android/` y reescribe los scripts de `package.json`; `git checkout` descarta ese cambio.
- La primera compilación tarda entre 5 y 15 minutos. El resultado esperado es `BUILD SUCCESSFUL` y, al instalar, `Success`.
- El APK generado es una compilación de desarrollo: carga el código desde la computadora (apartado 7.4).

### 7.2 Modo personal

El modo personal funciona sin backend ni cuenta: al abrir la app se pide un nombre y se pueden crear objetos, registrar eventos, generar QR y escribir etiquetas NFC. Los datos quedan en el teléfono.

### 7.3 Conectar el modo empresa con el backend

El modo empresa necesita que el teléfono llegue a Supabase (puerto 55321) y al backend (puerto 3100). Hay dos formas:

**A. Por cable USB (recomendada).** Crea `proyecto/apps/mobile/.env` a partir del ejemplo:

```bash
cp .env.example .env
```

| Variable | Valor |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:55321` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | El `ANON_KEY` del apartado 4 |
| `EXPO_PUBLIC_API_URL` | `http://127.0.0.1:3100` |

Redirige los puertos del teléfono a la computadora:

```bash
adb reverse tcp:55321 tcp:55321
adb reverse tcp:3100 tcp:3100
```

**B. Por Wi-Fi (misma red).** Averigua la IP de la computadora en la red local (por ejemplo, con `hostname -I` en Linux) y crea `proyecto/apps/mobile/.env.local`, que tiene prioridad sobre `.env`:

```bash
EXPO_PUBLIC_SUPABASE_URL=http://<IP>:55321
EXPO_PUBLIC_API_URL=http://<IP>:3100
```

En el `.env` del backend, define `SUPABASE_PUBLIC_URL=http://<IP>:55321` y reinicia el backend: así las fotos y adjuntos llegan al teléfono con una dirección que puede abrir. Si la computadora tiene cortafuegos, permite los puertos 3100 y 55321. Para volver al cable, borra `.env.local`.

Las variables `EXPO_PUBLIC_*` se leen al iniciar Metro: tras cambiarlas, reinícialo con `pnpm start:dev --clear`.

### 7.4 Ejecutar la app

Desde `proyecto/apps/mobile`:

```bash
adb reverse tcp:8081 tcp:8081
pnpm start:dev
```

Abre **MemoraTag** en el teléfono (no Expo Go). Para usar el modo empresa, en Ajustes activa «Modo empresa» e inicia sesión con la cuenta creada en la web.

`adb reverse` se pierde al desconectar el cable: si la app muestra «Unable to load script» o no conecta con el backend, repite los comandos `adb reverse`.

---

## 8. Datos de prueba

`npx supabase@2 db reset` carga:

- Las empresas «AgroRenta Maquinarias» y «Taller Prueba», con sus miembros, objetos, eventos y fotos.
- Tres cuentas de usuario del equipo de desarrollo. Sus contraseñas no se publican en el repositorio; para revisar esas empresas, solicita el acceso al equipo o crea tu propia empresa (apartado 6.3).

Los datos de prueba son solo para el despliegue local y nunca se cargan en un proyecto Supabase remoto.

---

## 9. Verificación del despliegue

| Comprobación | Resultado esperado |
|---|---|
| `npx supabase@2 status` en `apps/backend` | Muestra `API_URL` y `DB_URL` |
| `curl http://127.0.0.1:3100/organizations` | `401 Unauthorized` |
| <http://localhost:3000> | Redirige a `/login` |
| Crear cuenta y empresa en la web | Se abre el resumen de la empresa |
| Crear un objeto con foto en la web | Aparece en el inventario con su foto |
| Activar «Modo empresa» en la app e iniciar sesión | Aparece el inventario de la empresa |
| Escanear desde la app el QR del objeto (ficha web → QR) | Se abre el objeto |
| Escribir y leer una etiqueta NFC | El objeto indica «Vinculada» y la lectura abre el objeto |

El guion completo de pruebas manuales de la app está en el apartado 5 de la [guía de compilación y pruebas](guia-compilacion-y-pruebas.md).

### Pruebas automatizadas (opcional)

Desde `proyecto/`:

```bash
pnpm --filter @memoratag/backend test
pnpm --filter @memoratag/backend test:e2e
pnpm --filter @memoratag/mobile typecheck
pnpm --filter @memoratag/mobile test:ui
pnpm --filter @memoratag/mobile check:contrast
```

Las pruebas del backend usan adaptadores en memoria y no necesitan Supabase.

---

## 10. Detener y volver a iniciar

**Detener:** pulsa `Ctrl+C` en las terminales del backend, la web y Metro, y después:

```bash
cd proyecto/apps/backend
npx supabase@2 stop
```

`stop` conserva los datos para el siguiente inicio.

**Volver a iniciar** (sin borrar datos):

```bash
cd proyecto/apps/backend && npx supabase@2 start -x realtime,imgproxy,edge-runtime,logflare,vector,supavisor
cd proyecto && pnpm --filter @memoratag/backend start
cd proyecto && pnpm --filter @memoratag/web start
cd proyecto/apps/mobile && adb reverse tcp:8081 tcp:8081 && adb reverse tcp:55321 tcp:55321 && adb reverse tcp:3100 tcp:3100 && pnpm start:dev
```

Cada línea va en su propia terminal. No hace falta volver a compilar salvo que cambie el código. Tras actualizar el código con `git pull`, repite `pnpm install`, la compilación de contratos, backend y web, y, si hay migraciones nuevas, `npx supabase@2 migration up` (aplica las migraciones pendientes sin borrar datos).

---

## 11. Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| `supabase start` falla con un error de Docker | Docker no está iniciado o el usuario no tiene permisos | Inicia Docker y añade el usuario al grupo `docker` (o usa la instalación de Docker Desktop). |
| `port is already allocated` al iniciar Supabase | Otro programa usa un puerto 553xx | Detén ese programa o los contenedores de otra instalación de Supabase. |
| El backend termina con un error de configuración | Falta una variable en `.env` | Revisa el apartado 5.1; con `PERSISTENCE=postgres` son obligatorias `DATABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`. |
| `EADDRINUSE` en el puerto 3100 o 3000 | Ya hay una instancia en marcha | Cierra la otra terminal o el proceso que usa el puerto. |
| `Cannot find module '@memoratag/contracts'` | No se compiló el paquete de contratos | `pnpm --filter @memoratag/contracts build`. |
| La web muestra errores de red o de CORS | `NEXT_PUBLIC_API_URL` o `CORS_ORIGIN` incorrectos | Comprueba que coinciden con los apartados 5.1 y 6.1 y vuelve a compilar la web. |
| La sesión de la web caduca enseguida o da 401 | El backend apunta a otro Supabase | `SUPABASE_URL` del backend y `NEXT_PUBLIC_SUPABASE_URL` deben ser la misma instancia. |
| La app no muestra la opción de modo empresa | Faltan las variables `EXPO_PUBLIC_*` | Crea `.env` (apartado 7.3) y reinicia Metro con `--clear`. |
| La app no conecta con el backend | El teléfono no llega a la computadora | Por USB, repite `adb reverse`; por Wi-Fi, revisa la IP y el cortafuegos. |
| Las fotos no cargan en el teléfono por Wi-Fi | `SUPABASE_PUBLIC_URL` vacío | Defínelo con la IP de la computadora y reinicia el backend. |
| `INSTALL_FAILED_USER_RESTRICTED` | Xiaomi sin «Instalar vía USB» | Actívalo en las opciones de desarrollador. |

Para errores de compilación Android, consulta el apartado 6 de la [guía de compilación y pruebas](guia-compilacion-y-pruebas.md).

---

## 12. Alcance y limitaciones

**Cubierto por este manual (implementado y verificado):** Supabase local con migraciones y datos de prueba, backend compilado en modo producción, web compilada en modo producción, y la app móvil instalada como compilación de desarrollo conectada por USB o Wi-Fi.

**No cubierto (previsto):**

- Publicación en internet (Supabase en la nube, backend y web en un servidor). El README del backend indica qué migraciones aplicar en un proyecto Supabase remoto, pero ese despliegue no está documentado ni probado.
- Un APK independiente que funcione sin la computadora. La compilación de desarrollo depende de Metro; una compilación *release* necesitaría direcciones HTTPS para el modo empresa.
- Uso en iOS: la app está preparada y probada solo en Android.
