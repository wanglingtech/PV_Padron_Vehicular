# 04 · Gemini: obtener la API key y cuándo se usa

La IA **no** se usa para leer los PDF normales: esos se procesan localmente en
el servidor. Gemini es solo el **respaldo para PDF escaneados** (documentos que
son una imagen y no tienen texto seleccionable).

## Variables implicadas

```dotenv
GEMINI_API_KEY="AIza...tu-clave..."
# Opcional. Si no se define se usa gemini-2.5-flash.
GEMINI_MODEL="gemini-2.5-flash"
```

## Paso 1 · Obtener la clave

1. Entra a <https://aistudio.google.com/apikey> con tu cuenta de Google.
2. Pulsa **Create API key** y elige (o crea) un proyecto.
3. Copia la clave. Solo se muestra completa una vez; guárdala en un lugar seguro.

La cuota gratuita es suficiente para importaciones puntuales, pero tiene un
límite diario. Si necesitas volumen, habilita facturación en el proyecto.

## Paso 2 · Colocarla en el `.env`

```dotenv
GEMINI_API_KEY="AIzaSy...la-clave-completa..."
GEMINI_MODEL="gemini-2.5-flash"
```

Reinicia el servidor. No hay más pasos: la clave solo se usa cuando un PDF no
tiene texto extraíble.

## Cómo decide el sistema (importante)

| Situación | Qué ocurre |
| :--- | :--- |
| PDF de la asociación (texto digital) | Se lee local, **sin** llamar a Gemini. |
| PDF generado por la propia app | Se lee con el formato interno, **sin** Gemini. |
| PDF escaneado (imagen) con clave válida | Se envía a Gemini para extraer los datos. |
| PDF escaneado sin clave | Error claro: “El PDF no tiene texto extraíble…”. |
| Gemini responde 403 | Error claro indicando revisar la clave/permisos. |

Los registros detectados siempre pasan por la vista previa antes de guardarse:
la IA no escribe directamente en la base de datos.

## Paso 3 · Verificar

1. Sube un PDF digital: la consola muestra `PDF extraído localmente: N vehículos detectados.`
2. Sube un PDF escaneado: si la clave es válida, la consola muestra el uso del
   modelo; si no, aparece el error correspondiente en la interfaz.

## Errores frecuentes

| Error | Causa | Solución |
| :--- | :--- | :--- |
| `403 PERMISSION_DENIED` | Clave restringida, proyecto sin API habilitada o modelo no disponible para esa clave. | Crea otra clave en AI Studio y revisa `GEMINI_MODEL`. |
| `404 model not found` | Nombre de modelo inválido en `GEMINI_MODEL`. | Usa `gemini-2.5-flash`. |
| `429 RESOURCE_EXHAUSTED` | Límite de cuota alcanzado. | Espera o habilita facturación. |
| `API key not valid` | Clave mal copiada (espacios, comillas tipográficas). | Vuelve a pegar la clave sin espacios. |

## Privacidad y seguridad

- Enviar el PDF a Gemini **publica su contenido** en el servicio de Google.
  Hazlo solo cuando el documento no se pueda leer localmente.
- No subas la clave a Git ni a capturas. Si se filtra, revócala en AI Studio.
- Los documentos digitales y los PDF exportados por la app no salen del servidor.

## Coste

La cuota gratuita cubre pruebas. Un PDF escaneado de ~70 filas consume una
sola llamada. Si la cuota se agota, la app no se rompe: devuelve un error claro
y puedes seguir usando la importación de Excel, que no usa IA.