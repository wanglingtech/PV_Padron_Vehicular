# Importación y exportación de Excel

Estado: **vigente**. El importador acepta el padrón completo y, desde la
verificación con `docs/ejemplos/ASOC MOTO TAXISTAS DE SAN PEDRO DE CARABAYLLO -
CONSTATACION 2026.xlsx`, también las planillas de **constatación** que solo
traen vehículo y conductor.

El parseo vive **solo en el backend** (`backend/utils/excel-handler.ts`). El
frontend sube el archivo, muestra la vista previa y confirma; no duplica reglas
de negocio. Por eso la importación y la exportación requieren conexión.

---

## 1. Formatos aceptados

| Formato | Qué trae | Qué hace el sistema |
| :--- | :--- | :--- |
| **Padrón completo** | Vehículo, propietario(s), conductor, AFOCAT/SOAT, CITV, curso vial y licencia. | Crea o actualiza la unidad y sus relaciones. |
| **Constatación 2026** | Padrón, placa, AFOCAT y datos del conductor (nombres, apellidos, DNI, licencia). | Actualiza la unidad existente y adjunta conductor, licencia y seguro **sin inventar propietario**. |
| **Exportación propia** | Todas las columnas que genera el sistema. | Reimportable: sirve de respaldo y para edición masiva. |
| **PDF / imagen** (con IA) | Nómina o ficha escaneada. | Diagnóstico asistido; requiere `GEMINI_API_KEY`. |

La planilla de constatación se reconoce porque **no tiene columnas de
propietario** (`Propietario`, `DNI Propietario`, etc.). En ese caso el
propietario actual del vehículo se conserva intacto.

---

## 2. Cómo se detecta la tabla

Los archivos reales no empiezan en la fila 1: llevan título institucional,
subtítulo y a veces una cabecera de dos niveles. La detección es por contenido,
no por posición fija:

1. Se busca la primera fila con **al menos 3 celdas** que contenga una **placa
   válida**.
2. La fila siguiente debe repetir el formato de placa (así se descartan títulos
   que casualmente parecen placas).
3. El **N.º de padrón no necesita ser numérico**: se aceptan valores como
   `PAD-900` o `XLSX-001`. Si no hay columna de padrón, se usa la columna
   numérica más probable.
4. Las cabeceras de dos niveles se combinan: la etiqueta más cercana a los
   datos manda y la banda superior solo se usa cuando la celda está vacía
   (cabecera combinada).

Con la constatación real: la cabecera está en la fila 4, los datos empiezan en
la 5 y hay **70 registros** (filas 5 a 74).

### Columnas repetidas

`EMISIÓN` y `VENCIMIENTO` aparecen dos veces: una para AFOCAT y otra para la
licencia. El mapeo es **por índice de columna**, no por nombre, y resuelve las
etiquetas genéricas por posición respecto al bloque de licencia. Sin esto, la
segunda columna pisaba a la primera y el seguro terminaba con las fechas de la
licencia.

---

## 3. Columnas reconocidas

El mapeo usa sinónimos normalizados (minúsculas, sin tildes, `Nº`/`N°`
unificados, separadores como espacios). Los principales:

| Campo | Encabezados que reconoce |
| :--- | :--- |
| `padronNumber` | `N° Padrón`, `Nro Padrón`, `Padrón`, `Número Padrón` |
| `plate` | `Placa`, `Placa de Rodaje`, `Matrícula` |
| `brand` | `Marca`, `Marca Vehículo` |
| `modelYear` | `Año`, `Año Modelo`, `Año Fabricación` |
| `engineNumber` | `N° Motor`, `Nro Motor`, `Número de Motor` |
| `ownerFullName` | `Propietario`, `Apellidos y Nombres`, `Titular` |
| `ownerDni` | `DNI Propietario`, `DNI`, `Doc. Identidad` |
| `ownerPhone` / `ownerAddress` | `Celular` / `Domicilio`, `Dirección` |
| `driverFullName` | `Conductor`, `Chofer`, `Apellidos y Nombres del Conductor` |
| `driverFirstName` + `driverLastName` | `Nombres` + `Apellidos` (constataciones) |
| `driverDni` | `DNI Conductor`, `DNI Chofer` |
| `insuranceEntity` | `Entidad`, `AFOCAT`, `SOAT`, `Entidad Aseguradora` |
| `insurancePolicy` | `N° AFOCAT`, `N° SOAT`, `Póliza`, `Certificado` |
| `insuranceIssueDate` / `insuranceExpirationDate` | `Emisión` / `Vencimiento` del bloque de seguro |
| `inspectionCenter` / `inspectionCertificate` | `Centro CITV`, `Certificado RT` |
| `courseCertificate` | `Certificado Curso`, `Curso Vial` |
| `licenseNumber` | `N° Licencia`, `Licencia de Conducir`, `Licencia B-II-C` |
| `licenseOrigin` | `Procedencia`, `Municipalidad`, `Origen Licencia` |
| `licenseCategory` | `Categoría`, `Clase de Licencia` |
| `licenseIssueDate` / `licenseExpirationDate` | `Emisión` / `Vencimiento` del bloque de licencia |

Si dos columnas compiten por el mismo campo, gana el sinónimo **más
específico** (el más largo). La coincidencia al inicio de la etiqueta distingue
`CONDUCTOR (Apellidos y Nombres)` de `PROPIETARIO (Apellidos y Nombres)`.

---

## 4. Normalización de valores

Las planillas reales traen celdas sucias. El importador las limpia antes de
guardar:

| Dato | Ejemplo de entrada | Se guarda como |
| :--- | :--- | :--- |
| Placa | `0676-1 B`, `0676 1 b` | `0676-1B` |
| DNI | `1234567` (número de Excel), `48 213 800` | `01234567`, `48213800` |
| Fecha | `1 6/09/2025`, `21 /11 /2024`, serial de Excel, ISO | `2025-09-16`, `2024-11-21` |
| Licencia | `VM4821 3800` | `VM48213800` |
| Entidad | `AUTOSEGURO/AFO\nCAT` | `AUTOSEGURO/AFOCAT` |
| Categoría | `b ii c`, `B-II-C` | `B II C` |
| Nombres | `NOMBRES` + `APELLIDOS` en columnas separadas | `NANCY AUREA SANCHEZ VALENTIN` |

Una fecha que no se puede interpretar **no se descarta**: se conserva el texto
original y la fila queda marcada para revisión.

---

## 5. Reglas de actualización (no destructivas)

Una reimportación parcial **no borra** lo que ya estaba cargado:

- **Propietarios:** si la planilla no trae datos de propietario
  (`hasOwnerData === false`), no se envía lista de propietarios y los actuales
  se mantienen. Si los trae, se reemplazan por los de la planilla.
- **Marca, año y motor:** si la celda viene vacía, se conserva el valor actual.
- **Conductor:** se actualiza el vínculo conductor ↔ vehículo (persona por DNI,
  licencia y curso vial). No se crea un propietario ficticio.
- **Estado operativo:** no se cambia por una planilla de constatación.

Antes de confirmar, la vista previa clasifica cada fila:

| Clasificación | Significado |
| :--- | :--- |
| `new` | El padrón y la placa no existen: se creará. |
| `update` | El padrón ya existe: se actualizará esa unidad. |
| `conflict` | El padrón y la placa pertenecen a unidades distintas: requiere decisión. |
| `duplicate` | La fila está repetida dentro del mismo archivo. |
| `invalid` | Faltan datos obligatorios (padrón o placa). |

---

## 6. Relación conductor ↔ vehículo

Al importar una constatación se guarda:

1. La **persona** del conductor (por DNI; si existe se reutiliza).
2. El vínculo **vehículo–conductor** vigente.
3. La **licencia** (número, procedencia, categoría, emisión, vencimiento).
4. El **AFOCAT/SOAT** (entidad, número, emisión, vencimiento).
5. El **curso vial** si la planilla lo trae.

Todo dentro de la misma transacción de la fila: si algo falla, no queda a
medias.

---

## 7. Flujo en la aplicación

1. **Importar/Exportar → Subir archivo.** Se aceptan `.xlsx` y `.xls`.
2. La vista previa muestra filas, clasificación y avisos (info / warning /
   error). Los avisos de una constatación sin propietario son **informativos**,
   no bloquean.
3. Se puede **editar una fila** antes de confirmar. Al guardar la edición se
   recalcula `hasOwnerData`: si el usuario completa un propietario, se crea; si
   lo deja vacío, no se inventa.
4. **Confirmar importación.** Se procesa por lotes y se informa el resumen.

---

## 8. Formato de exportación

`generateExcelExport()` produce una hoja `Padrón Vehicular` con encabezado en
negrita, fila congelada y ancho legible. Columnas:

```text
N° Padrón · Placa · Marca · Año · N° Motor · Estado Operativo ·
Estado Documental · Requiere Revisión · Notas Revisión ·
Propietario Principal · DNI Propietario · Celular Propietario ·
Domicilio Propietario · Otros Propietarios ·
Conductor · DNI Conductor · Celular Conductor · Domicilio Conductor ·
Entidad AFOCAT/SOAT · N° AFOCAT/SOAT · Emisión · Vencimiento · Estado ·
Centro CITV · N° Certificado RT · Emisión RT · Vencimiento RT · Estado ·
N° Certificado Curso · Emisión Curso · Vencimiento Curso · Estado ·
N° Licencia B-II-C · Categoría Licencia · Procedencia Licencia ·
Emisión Licencia · Vencimiento Licencia · Estado Licencia
```

El archivo exportado se puede volver a importar sin perder vehículo,
propietario, conductor, motor, licencia ni AFOCAT/SOAT (hay una prueba de ida y
vuelta que lo verifica).

---

## 9. Pruebas automatizadas

`backend/__tests__/excel-handler.test.ts` cubre:

- Hoja sin datos, título institucional y cabecera de dos niveles.
- Padrones alfanuméricos (`PAD-900`) y placas con espacios.
- Clasificación `new` / `update` / `conflict` / `duplicate`.
- Fila sin propietario marcada como informativa (no error).
- **Regresión con la constatación real**: 70 filas, conductor, DNI, licencia,
  AFOCAT y fechas, sin propietario inventado.
- **Integración sobre una unidad existente**: al reimportar la constatación se
  conserva al propietario y el motor, y se guardan conductor, licencia y seguro.
- Exportación e importación de ida y vuelta.

```bash
npx vitest run backend/__tests__/excel-handler.test.ts
```

---

## 10. Errores frecuentes

| Síntoma | Causa | Solución |
| :--- | :--- | :--- |
| «No se detectó la fila de encabezado» | La hoja no tiene placas válidas o está vacía. | Revisar que la columna de placa tenga datos reales. |
| Filas marcadas como conflicto | El padrón y la placa existen en unidades distintas. | Corregir la fila en la vista previa o resolver el padrón antes de importar. |
| El seguro toma fechas de la licencia | Cabecera con `EMISIÓN`/`VENCIMIENTO` repetidos mal ubicados. | Usar el formato de constatación o nombrar los bloques (`Emisión AFOCAT`). |
| Se perdió el propietario | La planilla no traía propietario y se forzó el reemplazo. | Reimportar el padrón completo; las constataciones ya no lo borran. |
| Fechas en texto | Formato no reconocido. | La fila queda para revisión; corregir la fecha en la vista previa. |

---

[← Volver al índice de documentación](README.md) · [Roadmap](ROADMAP.md) · [Manual de usuario](MANUAL_USUARIO.md)
