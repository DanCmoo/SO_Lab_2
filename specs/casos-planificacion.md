# Casos de uso y pruebas de planificación de CPU

La simulación usa una CPU, tiempos con hasta tres decimales, secuencias opcionales de CPU y E/S y un costo de contexto configurable. Los intervalos son `[inicio, fin)`. Consulta las fórmulas y el ejemplo resuelto en el [informe de planificación](informe-planificacion.md).

## Cómo repetir las pruebas

- Motor de planificación: `node --test tests/cpu-scheduler.test.js`.
- Suite completa, incluida la gestión de memoria: `npm test`.
- Navegador: ejecuta `python -m http.server 8000` desde la raíz y abre [Planificación de CPU](http://localhost:8000/#cpu).

## Flujos en el navegador

| Caso | Pasos | Resultado esperado |
| --- | --- | --- |
| UI-01 | Selecciona RR, quantum 2. Con el ejemplo inicial, pulsa **Iniciar en pausa** y luego **Cerrar y ver resultados**. | Se muestran seis turnos. B tiene retorno 7, tiempo perdido 4, espera 4, penalidad 2,33 y respuesta 1. |
| UI-02 | Con el ejemplo inicial, pulsa **Iniciar en pausa**, avanza hasta t = 2 y agrega D con CPU `2`. | D se registra con llegada 2. Tras terminar puede entrar otro proceso. **Cerrar y ver resultados** cierra las altas. |
| UI-03 | En FCFS con contexto 1, configura A con `2/4/3` en 0 y B con CPU `4` en 1. Quita C e inicia en pausa. | A se bloquea en 2 hasta 6. La CPU cambia de contexto de 2 a 3 y B se ejecuta de 3 a 7. A termina en 11 con espera 2 y tiempo perdido 6. |
| UI-04 | Simula, pausa, cambia la velocidad y reanuda. Agrega un proceso en vivo, cierra la corrida y vuelve a configuración para simular con las mismas filas. | Se reproducen las llegadas automáticas. Al cambiar al módulo de memoria, la reproducción se pausa. |
| UI-05 | Intenta agregar la secuencia `2/4` durante una corrida o iniciar con quantum 0 en RR. | Se rechaza la entrada y puedes corregirla. |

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
| Límite numérico | Llegada una unidad antes del límite de tiempo. Prueba ráfagas 1 y 2. | Se acepta una finalización en el límite de tiempo y se rechaza la que lo supera. |
| Límite de turnos | RR con quantum 1 y una ráfaga de 5000 o 5001. | Se aceptan 5000 turnos. Superar ese límite indica que se debe aumentar el quantum o reducir la ráfaga. |

Los casos nuevos del motor cubren bloqueos, despertares con expropiación, llegadas durante un cambio de contexto, altas en vivo, renovación del quantum sin cambio y equivalencia entre avanzar por unidad e ir directo al resultado final.
