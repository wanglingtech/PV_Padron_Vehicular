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

## Guía Rápida para el Operario / Chofer
1. **Inicio de Sesión**:
   - Ingrese con `operador@transporte.pe` o use el botón "Demo Operario".
2. **Portal del Operario**:
   - Seleccione su unidad en el selector superior.
   - Verifique en **"Control de Fechas"** cuántos días le quedan para renovar su AFOCAT, Licencia o Revisión Técnica.
   - En **"Captura de Fotos en Vivo"**, presione **"Tomar Foto DNI"**, **"Tomar Licencia"** o **"Foto Moto"** para activar la cámara de su dispositivo y adjuntar su documento al instante.
