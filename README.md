# Colección HLP

Sitio de consulta de la Colección HLP, dedicado a la organización, descripción y difusión de su patrimonio fotográfico.

Permite explorar la colección y consultar sus registros e imágenes disponibles.

[Visitar el sitio](https://frankhode.github.io/coleccionhlp/)

## Carga por campo

En **Administración → Carga por campo**, elegir entre los campos de descripción de todos los perfiles, inventario y guarda. El buscador permite localizar, por ejemplo, autor, fecha o formato. Leer o escribir un **barcode** y pulsar **Enter** (también admite lectores terminados en Tab). Se muestra la identificación del ítem y el valor actual del campo.

Editar el valor y pulsar **Guardar y siguiente** o **Enter**. En textos de varias líneas, usar **Ctrl+Enter**. El foco vuelve al barcode y se mantiene el campo elegido. **Repetir el último valor** es opcional y empieza desactivado. Las listas se ingresan con un término por línea y reemplazan solamente la lista de ese ítem.

Cada guardado modifica ese campo de la ficha individual. Los valores derivados se mantienen coherentes: una fecha actualiza sus años normalizados, y las analíticas de inventario vinculadas a esa misma ficha reciben el dato correspondiente. Las analíticas manuales y la descripción bibliográfica compartida de Aleph se conservan. Si el barcode solo existe como ítem de Aleph, se crea su ficha individual de HLP al guardar. Un código desconocido o duplicado se informa sin modificar datos.

Los cambios quedan en el borrador habitual. Usar **Publicar cambios** al terminar.

## Inventario y álbumes

En **Administración**, abrir **Inventario y álbumes** o **Trabajar esta caja** en el árbol. Elegir una caja deja la carga preparada en el barcode.

1. Leer el **barcode** y pulsar **Enter**. Si ya existe en la caja, se abre su ficha; si es nuevo, el foco pasa a las medidas.
2. Ingresar **alto × ancho en mm**, autor, fecha y transcripción literal. Autor, fecha y texto son opcionales. Se admiten medidas con coma decimal, óvalos, círculos y contornos irregulares medidos manualmente. El soporte rígido se marca para excluirlo de las ranuras.
3. Pulsar **Ctrl+Enter** o **Guardar y nueva**. Caja y grupo se mantienen; la siguiente foto comienza con el barcode vacío. **Mantener medidas** y **Mantener autor** son opciones explícitas. **Alt+M** repite las medidas anteriores. La fecha y la transcripción siempre empiezan vacías.
4. Abrir **Preparar hojas A4**. Elegir toda la caja, la selección filtrada, un grupo o las fotos sin hoja asignada. La numeración empieza en **1** y solo cambia al editar **Primera hoja**; seleccionar las fotos sin hoja o cambiar los giros no adelanta el número a partir de ubicaciones anteriores. El rango que se imprimirá aparece antes de descargar y en el nombre del PDF. Se reutiliza la distribución de Fototeca · Medidas, con escala real, margen de encuadernación, ranuras, códigos Code 128 y mención de las excluidas por soporte rígido. La distribución se calcula en un worker para mantener libre la interfaz.
5. **Descargar PDF** permite registrar hoja y posición en las fichas. La guarda física sigue pendiente de confirmar; las ubicaciones existentes se preservan salvo que se habilite actualizarlas. Imprimir al **100%, sin ajustar**.

**Imprimir índice** es opcional y empieza desactivado. Agrega al final del PDF un índice por barcode con la hoja correspondiente, usando el mismo número inicial que las plantillas. Las fotos excluidas de las ranuras aparecen por separado, con el motivo; no se les atribuye una hoja de guarda. El índice tiene su propia paginación y no cambia la distribución ni los números de las hojas del álbum.

Un registro bibliográfico de Aleph representa la caja; los barcodes corresponden a sus ítems. El relevamiento puede hacerse antes de catalogar en Aleph. Si HLP ya tiene un único SYS asignado a esa caja, autor, fecha y texto se incorporan a sus analíticas individuales, vinculadas por barcode. También se puede vincular el SYS posteriormente desde **Más opciones**. Las actualizaciones mantienen las analíticas creadas manualmente.

**Resumen de caja** calcula cantidades y fechas, distingue las fechas estimadas y permite trabajar con una selección filtrada. **Datos ampliados** conserva el editor detallado y las funciones de imágenes. El JSON/CSV de Medidas puede importarse desde **Más opciones** para aprovechar relevamientos anteriores; la aplicación independiente sigue disponible para trabajos puntuales.

Los cambios se guardan en el borrador habitual del navegador. **Publicar cambios** conserva fichas, medidas, transcripciones, analíticas, ubicaciones y miniaturas en GitHub. No se envían datos automáticamente a Aleph.

## Vista de colección

En administración, cada tarjeta bibliográfica permite elegir **Vista del registro → Habitual** o **Colección**. La elección se guarda en el borrador y se publica con **Publicar cambios**. El registro del viaje entre Ushuaia y el Canal de Beagle (SYS 001668046) tiene activada la vista de colección.

**Abrir colección**, o pulsar su portada, abre una ventana amplia con fotografías paginadas, búsqueda dentro del conjunto, filtros de autor, tema y años, y tamaños de miniatura ajustables. **Sobre este registro** conserva la descripción bibliográfica completa. Cada miniatura representa una fotografía y permite alternar sus vistas vinculadas; las analíticas que agrupan varias fotografías conservan su agrupación. Al recorrer fotos se mantiene la selección filtrada y al cerrar la foto se vuelve a la galería.

En la ficha de una imagen, **Editar analítica** abre el editor existente dentro de la ventana. La pestaña **Administración** permite cambiar la presentación o crear una analítica. Las cargas de imágenes y los cambios de descripción siguen el flujo de borrador y publicación habitual.

## Analíticas revisadas de la caja 82

La caja 82 está vinculada al registro Aleph **001683234**. Sus 325 fichas individuales reciben los títulos, autorías, fechas y transcripciones del JSON revisado y corregido. Las 625 imágenes se vinculan usando las referencias explícitas de cada ficha: 325 frentes, 299 reversos y un recorte complementario dentro de FO104238. El registro abre con la vista de colección.

Las medidas y las ubicaciones de guarda se conservan desde las fichas actuales de HLP. Las fechas consignadas y estimadas mantienen su fundamento; las posibles autorías o marcas se muestran separadas del autor identificado. La ficha de imagen permite consultar inventario, medidas, transcripciones y características individuales. Las búsquedas de años dentro de una década usan el intervalo de esa década, sin reemplazar la fecha literal.

La procedencia, el registro revisado original y los valores descriptivos anteriores se conservan en cada ficha. El resumen de incorporación está en `data/imports/caja82-reviewed.json`. `tools/import-reviewed-box.mjs` permite ensayar incorporaciones sin escribir; requiere un registro bibliográfico real ya importado y sólo escribe con `--apply`. Una repetición del mismo lote conserva identidades y no duplica fichas. Las ediciones posteriores incompatibles quedan para cotejo.
