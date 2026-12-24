# Manual de Usuario - Trans-Padrón Pro

## Guía Rápida para el Administrador
1. **Inicio de Sesión**:
   - En una instalación real, ingrese con la cuenta individual creada por el administrador. No use cuentas demo.
   - Tendrá acceso a las 5 categorías del menú lateral: Operaciones & Flota, Personal & Conductores, Control Documentario, Portal del Operario y Administración.
2. **Descargar o imprimir Reportes en PDF**:
   - En cada sección (Padrón, Personas, Vencimientos, Curso Vial), presione el botón **"Descargar PDF"** para obtener el documento oficial con membrete institucional, fecha y numeración de página.
   - En el mismo cuadro puede elegir **"Imprimir"**: se abre el diálogo de impresión del sistema sin guardar el archivo antes.
3. **Importar el padrón o una constatación**:
   - Vaya a **Importar / Exportar** y suba el archivo `.xlsx`.
   - Revise la vista previa: las filas nuevas, actualizaciones, conflictos y duplicados se marcan antes de confirmar.
   - Una planilla de constatación (solo conductor y AFOCAT) **actualiza** la unidad existente sin borrar al propietario.
   - El detalle del formato está en [IMPORTACION-EXPORTACION.md](IMPORTACION-EXPORTACION.md).
4. **Cruce de Actas de Curso Vial**:
   - Diríjase a **"Conductores & Curso Vial"**.
   - Haga clic en **"Cargar Acta de Aprobados"**.
   - Suba un archivo Excel (.xlsx) o pegue los números de DNI del acta de tránsito.
   - El sistema le mostrará el listado de cuántos conductores pasaron y a cuántos les faltó.
   - Haga clic en **"Acreditar Masivamente"** y confirme la acción mediante la alerta de SweetAlert.
5. **Rutas, grupos y rotación de conductores**:
   - Vaya a **Rutas & Rotación**. Cree cada ruta con su código, nombre corto, color, horario y cupo de unidades.
   - Dibuje el trazado: pulse en el mapa los puntos de la ruta (paraderos) y guarde. El mapa muestra la ubicación real de cada paradero.
   - En **Grupos**, cree un grupo, agregue a sus conductores (con opción de marcar al líder) y guarde.
   - En **Rotación**, elija la semana y asigne cada grupo a una ruta con sus días, horario y cantidad de conductores requeridos.
   - Use **"Rotar a la semana siguiente"** para pasar cada grupo a la ruta contigua automáticamente.
   - Desde la ficha de una unidad también puede asignarle una ruta con **"Asignar a la unidad"**.
6. **Directorio WhatsApp**:
   - Los contactos con celular real muestran el botón de WhatsApp.
   - Si un contacto no tiene número, aparece **"Agregar número"** (solo si su rol tiene permiso de escritura). El sistema no inventa números.

## Guía Rápida para el Operario / Chofer
1. **Inicio de Sesión**:
   - En una instalación real, use la cuenta individual que la administración le haya asignado. Las cuentas demo, si están habilitadas, solo corresponden a un entorno aislado con datos ficticios.
2. **Portal del Operario**:
   - La vista actual es un prototipo y no debe usarse para registrar información real: muestra datos/fotos de ejemplo, no limita de forma demostrada la unidad al padrón asignado y el botón de guardado no persiste cambios.
   - El control de imagen solo abre un selector de archivos; en algunos móviles el navegador puede ofrecer la cámara, pero no hay captura webcam garantizada ni almacenamiento. No cargue DNI, licencias ni otros documentos reales en esta versión.
3. **Mi ruta y rotación**:
   - Cuando la administración habilite el acceso correspondiente, abra **Rutas & Rotación** (solo lectura para el operario).
   - En **"Tu asignación"** verá la ruta, el grupo, los días y el horario que le corresponden en la semana actual.
   - Las rutas y la rotación las define la administración; el operario no puede modificarlas.
