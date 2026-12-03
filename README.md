# Colección HLP

Sitio de consulta de la Colección HLP, dedicado a la organización, descripción y difusión de su patrimonio fotográfico.

Permite explorar la colección y consultar sus registros e imágenes disponibles.

[Visitar el sitio](https://frankhode.github.io/coleccionhlp/)

## Catalogador de cajas

En **Administración**, abrir **Catalogador de cajas** o **Trabajar esta caja** en el detalle de una caja. Usa las fichas existentes de `catalogRecords`, con el barcode como identificador de la fotografía. No requiere que ya exista un registro bibliográfico en Aleph.

1. Relevar las medidas manualmente en [Fototeca · Medidas](https://fototeca-medidas.frankhode.chatgpt.site/). Exportar **Respaldo completo · JSON** o **Planilla de medidas · CSV**.
2. Elegir la caja correspondiente en HLP y pulsar **Importar medidas**. Revisar altas y actualizaciones antes de aplicar. Las filas de otras cajas se omiten; los barcodes repetidos o asignados a otra caja impiden la importación. Una nueva importación conserva la descripción y la guarda existentes.
3. Completar fotógrafo, fecha literal e intervalo normalizado, lugares, personas, textos del frente/reverso, sellos, formato, técnica, conservación y notas. **Guardar y siguiente** recorre la selección filtrada. Las fechas documentadas y estimadas se resumen por separado.
4. Agregar frente, reverso y detalles desde la ficha. Se guardan miniaturas con asociación explícita a la pieza; las imágenes ya cargadas con nombre `BARCODE_frente` o `BARCODE_reverso` se reconocen por su nombre. La conexión de altas locales sigue disponible desde la barra principal. El conteo de fotografías es independiente del de imágenes.
5. Consignar grupo, hoja/sobre y posición. Descripción revisada, digitalización revisada y guarda completada son estados independientes.
6. Abrir **Resumen para Aleph** para ver cantidades, fechas extremas y distribución de fotógrafos, lugares, personas, formatos y dimensiones. Los filtros permiten resumir una parte de la caja. El texto es editable; se puede guardar en la caja o exportar junto con las fichas CSV. Es material de preparación para Aleph, sin envío automático al sistema.

Los cambios se guardan como borrador en el mismo navegador. **Publicar cambios** conserva fichas, medidas, resúmenes y miniaturas en GitHub mediante el flujo habitual. La transferencia desde Medidas se realiza por archivo; ambas aplicaciones mantienen su almacenamiento actual. La exportación JSON de una caja incluye sus fichas; el respaldo completo del sistema continúa en **Borrador y respaldo**.
