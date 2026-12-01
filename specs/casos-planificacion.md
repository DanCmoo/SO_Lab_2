# Casos de uso y pruebas de planificación de CPU

La simulación usa una CPU, una ráfaga por proceso y unidades de tiempo enteras. No simula E/S ni costo de cambio de contexto. Los intervalos son `[inicio, fin)`. Consulta las fórmulas y el ejemplo resuelto en el [informe de planificación](informe-planificacion.md).

## Cómo repetir las pruebas

- Motor de planificación: `node --test tests/cpu-scheduler.test.js`.
- Suite completa, incluida la gestión de memoria: `npm test`.
- Navegador: ejecuta `python -m http.server 8000` desde la raíz y abre [Planificación de CPU](http://localhost:8000/planificacion.html).

## Flujos en el navegador

| Caso | Pasos | Resultado esperado |
| --- | --- | --- |
| UI-01 · Simular el ejemplo | Abre la vista. Cambia a RR, deja quantum 2 y pulsa **Simular**. | Al abrir se muestra FCFS. Tras el cambio se oculta el resultado anterior y aparece Quantum. Al simular RR se muestran seis turnos y finalización en 9. La fila de B indica retorno 7, tiempo perdido 4, espera 4, penalidad 2,33 y respuesta 1. |
| UI-02 · Agregar y quitar | Agrega un proceso, edita sus datos y quítalo. | El cursor pasa al nombre de la fila nueva. Al quitarla, se retira solo esa fila y los resultados quedan pendientes de recalcular. |
| UI-03 · Nombres repetidos | Restaura el ejemplo y renombra B a A. Simula FCFS. | El formulario, el Gantt y la tabla permiten asociar cada turno con P1 o P2 aunque ambos se llamen A. |
| UI-04 · Restaurar una carga editada | Modifica una fila y simula. Pulsa **Restaurar ejemplo**, cancela y repite aceptando. | Cancelar conserva la carga y los resultados. Aceptar restaura A, B y C con FCFS y quantum inicial 2. |
| UI-05 · Carga larga en escritorio | Con una ventana de al menos 1151 px de ancho, agrega filas hasta superar la altura visible. | Puedes desplazarte hasta **Simular**, ejecutar y acceder a las últimas filas de resultados. |
| UI-06 · Validación del formulario | Escribe una ráfaga de 0 y pulsa **Simular**. Luego corrígela, selecciona RR e intenta usar quantum 0. | El navegador impide ambos envíos e indica el campo inválido. Tras corregirlo se puede simular. |

## Casos automatizados del motor

Los pares de entrada se expresan como `llegada/ráfaga`.

| Caso | Entrada | Resultado esperado |
| --- | --- | --- |
| Algoritmos y métricas | A 0/5, B 1/3, C 2/1. RR con quantum 2. | Se verifican intervalos, finalización y las cinco métricas de cada proceso para los cuatro algoritmos. |
| CPU ociosa y captura fuera de orden | Captura B 8/1 antes que A 3/2. | CPU ociosa en [0,3) y [5,8). A se ejecuta antes que B y las métricas conservan el orden de captura. |
| Empate completo y nombres repetidos | Captura B 0/2 y A 0/2, ambos con nombre Editor. | B se ejecuta primero. Los resultados conservan ambos identificadores. |
| Empate en la cola de SJF y SRTF | Captura C 2/3, A 0/2 y B 1/3. | Tras finalizar A, se elige a B antes que a C por su llegada anterior. |
| Empate con el proceso en ejecución | SRTF con A 0/4 y B 2/2. | A sigue en CPU hasta 4. B empieza en 4 y tiene respuesta 2. |
| Llegada al vencer un quantum | En el ejemplo de RR, C llega en 2. | C se encola después de B y antes de reencolar A. |
| Quantum grande | En el ejemplo de RR, usa quantum 5 o 10. | La línea de tiempo y las métricas coinciden con FCFS. |
| Un solo proceso en RR | A 3/5 y quantum 2. | Se conserva la ociosidad inicial y se registran turnos de 2, 2 y 1 unidades. Espera y respuesta son 0. |
| Repetibilidad | Ejecuta SRTF, RR y SRTF sobre la misma entrada congelada. | La entrada se conserva y ambas ejecuciones de SRTF producen el mismo resultado. |
| Datos inválidos | Carga vacía, algoritmo desconocido, identificador vacío o repetido, nombre vacío, llegada inválida, ráfaga inválida o quantum inválido. | El motor rechaza cada entrada con un mensaje específico. |
| Límite numérico | Llegada en el entero seguro máximo menos uno. Prueba ráfagas 1 y 2. | Se acepta una finalización en el máximo entero seguro y se rechaza la que lo supera. |
| Límite de turnos | RR con quantum 1 y una ráfaga de 5000 o 5001. | Se aceptan 5000 turnos. Superar ese límite indica que se debe aumentar el quantum o reducir la ráfaga. |

## Resultados de esta verificación

- La suite completa pasó con 113 pruebas y 0 fallos. Incluye 22 pruebas nuevas del motor de CPU.
- Los seis flujos de la tabla se verificaron en el navegador local. Para UI-05 se usó una ventana de 1280 × 650 px y una carga de 25 procesos. Se pudo ejecutar la simulación y alcanzar la última fila de métricas.
