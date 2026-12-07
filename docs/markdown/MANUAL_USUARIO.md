# Manual de Usuario - Trans-Padrón Pro

## Guía Rápida para el Administrador
1. **Inicio de Sesión**:
   - Ingrese con `admin@transporte.pe` o use el botón "Demo Admin".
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
   - Ingrese con `operador@transporte.pe` o use el botón "Demo Operario".
2. **Portal del Operario**:
   - Seleccione su unidad en el selector superior.
   - Verifique en **"Control de Fechas"** cuántos días le quedan para renovar su AFOCAT, Licencia o Revisión Técnica.
   - En **"Captura de Fotos en Vivo"**, presione **"Tomar Foto DNI"**, **"Tomar Licencia"** o **"Foto Moto"** para activar la cámara de su dispositivo y adjuntar su documento al instante.
3. **Mi ruta y rotación**:
   - Abra **Rutas & Rotación** (solo lectura para el operario).
   - En **"Tu asignación"** verá la ruta, el grupo, los días y el horario que le corresponden en la semana actual.
   - Las rutas y la rotación las define la administración; el operario no puede modificarlas.
