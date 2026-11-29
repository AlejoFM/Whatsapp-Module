# WhatsApp Manager

Gestión de varias cuentas de WhatsApp desde una sola interfaz: vinculás cada cuenta con un QR, ves sus chats y respondés en tiempo real.

```
Vue 3 (8080) ──/api──▶ Laravel 12 gateway (8000) ──▶ Node + Baileys (127.0.0.1:3000) ──▶ WhatsApp
      └────────────/socket.io (tiempo real)──────────────────────┘
```

| Pieza | Qué hace | Stack |
|---|---|---|
| `node-whatsapp-service` | Conexión con WhatsApp (protocolo multi-dispositivo), sincronización y envío. Guarda sesiones, chats y mensajes en SQLite. | Node 22.13+, TypeScript 7, Baileys 7, Express 5, Socket.IO 4, `node:sqlite` |
| `laravel-whatsapp-api` | Gateway público: proxy transparente a Node con token opcional y CORS. Es lo que se expone hacia afuera. | Laravel 12, PHP 8.2+ |
| `vue-whatsapp-frontend` | Panel de administración. | Vue 3.5, Vite 8, Pinia, Tailwind 4 |

## Por qué Baileys y no whatsapp-web.js

La versión anterior abría un Chrome headless por sesión (unos 300 MB cada uno), tardaba alrededor de 10 s en mostrar el QR y en Windows se caía con `EBUSY` cuando WhatsApp cerraba la sesión. Baileys habla directamente el protocolo por WebSocket, sin navegador: el QR aparece en menos de un segundo, cada sesión consume decenas de MB y las sesiones vinculadas se reconectan solas al reiniciar.

## Inicio rápido (Windows)

```powershell
# 1. Dependencias (una vez)
cd node-whatsapp-service; npm install; Copy-Item env.example .env; cd ..
cd laravel-whatsapp-api;  composer install; Copy-Item .env.example .env; php artisan key:generate; cd ..
cd vue-whatsapp-frontend; npm install; Copy-Item .env.example .env; cd ..

# 2. Levantar todo
./start-interview.ps1
```

Abrí http://localhost:8080, creá una sesión, tocá **Vincular con QR** y escaneá desde *WhatsApp → Configuración → Dispositivos vinculados*.

Para levantar cada pieza por separado:

| Pieza | Comando | Puerto |
|---|---|---|
| Node | `npm run dev` | 3000 |
| Laravel | `php artisan serve --host=127.0.0.1 --port=8000` | 8000 |
| Vue | `npm run dev` (Vite proxya `/api` a Laravel y `/socket.io` a Node) | 8080 |

## Cómo se usa

- **Sesiones.** Una sesión es una cuenta vinculada. Puede estar *Conectada*, *Conectando*, *Esperando QR* o *Desconectada*. **Pausar** corta la conexión pero conserva la vinculación, así que se vuelve a conectar sin QR. El ícono de borrar desvincula el dispositivo y elimina el historial guardado.
- **Chats.** El historial llega por sincronización: al vincular, WhatsApp envía los chats recientes y aparecen a medida que llegan. Después todo queda guardado en `node-whatsapp-service/data/whatsapp.db`. Los filtros son *Todos*, *Contactos* (agendados) y *Otros*.
- **Escribir a un número nuevo.** Tipeá el número en el buscador (por ejemplo `+54 9 11 4823 1907`) y elegí *Escribir a…*.
- **Mensajes.** El envío es optimista: si falla, la burbuja queda marcada con *Reintentar*. Los ticks muestran enviado, entregado y leído en vivo.

## API (Node, detrás del gateway)

Todas las rutas van bajo `/api/whatsapp` y responden `{ "success": true, "data": ... }` o `{ "success": false, "message": "..." }`.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/sessions` | Lista de sesiones con su estado |
| POST | `/sessions` | Crear sesión. Body: `{ "clientId": "ventas-norte" }` (letras, números, `-` o `_`) |
| GET | `/sessions/:id` | Una sesión |
| POST | `/sessions/:id/connect` | Conectar. Devuelve la sesión con `qr` (data URL) o ya conectada |
| POST | `/sessions/:id/disconnect` | Pausar: corta la conexión y conserva la vinculación |
| DELETE | `/sessions/:id` | Desvincular y borrar todo |
| GET | `/sessions/:id/chats?filter=all\|contacts\|others&search=&limit=50&offset=0` | Chats ordenados por último mensaje: `{ items, total }` |
| GET | `/sessions/:id/chats/:jid/messages?limit=50&before=<ms>` | Mensajes en orden cronológico; `before` pagina hacia atrás |
| POST | `/sessions/:id/chats/:jid/read` | Marcar como leído (envía el acuse a WhatsApp) |
| POST | `/sessions/:id/messages` | Enviar texto. Body: `{ "to": "<jid o número>", "body": "..." }` |
| GET | `/health` (raíz de Node) | Estado del servicio |

**Eventos de Socket.IO:**

| Evento | Payload | Cuándo |
|---|---|---|
| `session` | `{ session }` | Cambió el estado o hay un QR nuevo |
| `message` | `{ sessionId, message, chat }` | Mensaje nuevo, entrante o enviado |
| `message-status` | `{ sessionId, message }` | Cambió el tick (entregado o leído) |
| `chat` | `{ sessionId, chat }` | Cambió un chat (no leídos, nombre) |
| `chats-synced` | `{ sessionId }` | Llegó una tanda del historial |

## Configuración

| Variable | Dónde | Default | Para qué |
|---|---|---|---|
| `HOST` / `PORT` | Node | `127.0.0.1` / `3000` | Node solo escucha en local; desde afuera se entra por Laravel |
| `DATA_DIR` | Node | `./data` | Credenciales de WhatsApp y base SQLite. **No commitear.** |
| `CORS_ORIGINS` | Node | localhost:8080/5173 | Orígenes permitidos para el socket |
| `LOG_LEVEL` / `BAILEYS_LOG_LEVEL` | Node | `info` / `warn` | Nivel de logs |
| `NODE_WHATSAPP_SERVICE_URL` | Laravel | `http://127.0.0.1:3000` | A dónde reenvía el gateway |
| `WHATSAPP_API_TOKEN` | Laravel | vacío | Si tiene valor, el gateway exige `Authorization: Bearer <token>` |
| `CORS_ALLOWED_ORIGINS` | Laravel | localhost:8080/5173 | Orígenes permitidos para la API |
| `VITE_API_TOKEN` | Vue | vacío | El mismo token, si el gateway lo exige |

### Exponerlo por un túnel

1. Definí `WHATSAPP_API_TOKEN` con un valor largo y aleatorio en `laravel-whatsapp-api/.env`.
2. Agregá el dominio que va a llamar a la API (por ejemplo `https://agrolify.com.ar`) a `CORS_ALLOWED_ORIGINS`.
3. Exponé **solo el puerto 8000** (Laravel). Node queda en `127.0.0.1` y no se publica.

## Tests

```bash
cd node-whatsapp-service && npm test         # node:test: mensajes, identidades LID y base SQLite
cd laravel-whatsapp-api && php artisan test  # proxy, token y errores del gateway
cd vue-whatsapp-frontend && npm run build    # vue-tsc + build de producción
```

## Notas

- Baileys es una librería no oficial. WhatsApp puede limitar o bloquear cuentas que envíen mensajes masivos o automatizados; usala para atención uno a uno.
- Por defecto se sincroniza el historial reciente que manda WhatsApp, no todo. Para traer más historial hay que activar `syncFullHistory` en `src/whatsapp.ts`.
- Hoy solo se envía texto. Los mensajes multimedia que llegan se muestran como etiqueta (`Imagen: …`, `Audio`) sin descargar el archivo.
