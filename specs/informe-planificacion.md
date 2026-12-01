# Informe final de planificación de CPU

**Proyecto:** Simulador de sistemas operativos

**Práctica:** Planificación a corto plazo en un sistema multiprogramado

| Integrante | Código |
| --- | --- |
| Daniel Camacho | 20231020046 |
| Alejandro Orjuela | 20231020049 |
| Giovanni Vargas | 20231020036 |

## Objetivo

Comparar cómo FCFS, SJF, SRTF y Round Robin distribuyen el tiempo de CPU entre procesos listos para ejecutarse. El ejercicio permite observar cómo las decisiones del planificador afectan el tiempo hasta el primer turno y el tiempo total hasta terminar.

## Modelo de simulación

El simulador funciona en el navegador con JavaScript. La práctica representa una CPU y una ráfaga por proceso. Cada entrada incluye un identificador, un instante de llegada entero no negativo y una duración de ráfaga entera positiva. Round Robin también recibe un quantum entero positivo. Todas las duraciones se expresan en la misma unidad de tiempo.

Un proceso entra a la cola de listos al llegar. Si la cola queda vacía, la CPU permanece ociosa hasta la siguiente llegada. El modelo considera que los procesos están disponibles para ejecutarse desde su llegada y que los cambios de contexto tienen costo cero. La planificación de CPU se estudia como un ejercicio independiente de la asignación de memoria.

## Algoritmos

| Algoritmo | Regla de selección | Cuándo puede cambiar el turno |
| --- | --- | --- |
| FCFS (*First Come, First Served*) | El proceso listo con la llegada más antigua. | Al terminar el proceso en ejecución. |
| SJF (*Shortest Job First*) | El proceso listo con la ráfaga más corta. | Al terminar el proceso en ejecución. |
| SRTF (*Shortest Remaining Time First*) | El proceso con el menor tiempo restante, considerando también al que se está ejecutando. | Al terminar un proceso o al llegar otro con una ráfaga estrictamente menor que el tiempo restante del actual. |
| RR (*Round Robin*) | El primer proceso de una cola FIFO. | Al terminar o agotarse el quantum. Si le queda trabajo, el proceso vuelve al final de la cola. |

Para desempatar procesos listos con la misma duración o tiempo restante, se usa primero la llegada y después el orden de captura. SRTF conserva el proceso en ejecución si su tiempo restante empata con el de otro. En RR se agregan las llegadas ocurridas hasta el fin del turno, inclusive, antes de reencolar el proceso cuyo quantum se agotó.

FCFS respeta el orden de llegada, aunque una ráfaga larga puede retrasar a varias cortas. SJF y SRTF favorecen las ráfagas cortas y requieren conocer o estimar la duración del trabajo. RR reparte oportunidades de usar la CPU entre los procesos listos. Un quantum menor suele dar un primer turno más pronto, a cambio de más cambios de turno. Con un quantum igual o mayor que la ráfaga más larga, RR reproduce el orden de FCFS bajo estas reglas. [Operating Systems: Three Easy Pieces, capítulo 7](https://pages.cs.wisc.edu/~remzi/OSTEP/cpu-sched.pdf)

## Métricas por proceso

Se usan `L` para la llegada, `B` para la ráfaga, `I` para el primer inicio y `F` para la finalización. Los instantes de inicio y fin se obtienen del diagrama de ejecución.

| Métrica | Fórmula | Interpretación |
| --- | --- | --- |
| Retorno | `F − L` | Tiempo total desde la llegada hasta la finalización. |
| Tiempo perdido | `(F − L) − B` | Parte del retorno durante la cual el proceso no recibió CPU. |
| Tiempo de espera | `(F − L) − B` | Tiempo acumulado en la cola de listos, antes del primer turno y entre turnos. |
| Penalidad | `(F − L) / B` | Cuántas veces la duración de la ráfaga representa el retorno. Es una razón sin unidades. |
| Tiempo de respuesta | `I − L` | Tiempo transcurrido hasta el primer turno de CPU. |

La expresión «tiempo perdido» se interpreta aquí como retorno menos tiempo efectivo de ejecución. Como el modelo no incluye bloqueos por entrada o salida, el proceso permanece listo siempre que está presente y no está ejecutándose. Por eso tiempo perdido y espera tienen el mismo valor. En SRTF y RR, la espera puede superar a la respuesta debido a las pausas posteriores al primer turno. El promedio de cada métrica se obtiene sumando los valores de los procesos y dividiendo por su número. [Operating Systems: Three Easy Pieces, capítulo 7](https://pages.cs.wisc.edu/~remzi/OSTEP/cpu-sched.pdf)

## Caso de verificación manual

| Proceso | Llegada | Ráfaga |
| --- | ---: | ---: |
| A | 0 | 5 |
| B | 1 | 3 |
| C | 2 | 1 |

Cada intervalo `[inicio, fin)` incluye el instante inicial y excluye el final.

| Algoritmo | Secuencia esperada | Retorno medio | Espera media | Respuesta media |
| --- | --- | ---: | ---: | ---: |
| FCFS | A [0,5), B [5,8), C [8,9) | 6,33 | 3,33 | 3,33 |
| SJF | A [0,5), C [5,6), B [6,9) | 5,67 | 2,67 | 2,67 |
| SRTF | A [0,1), B [1,2), C [2,3), B [3,5), A [5,9) | 4,67 | 1,67 | 0,00 |
| RR (quantum 2) | A [0,2), B [2,4), C [4,5), A [5,7), B [7,8), A [8,9) | 6,33 | 3,33 | 1,00 |

En RR, B llega mientras A consume su primer turno. C llega justo cuando termina ese turno. Ambos entran en la cola antes de reencolar A, por lo que el orden pasa a ser B, C, A. Estos son los resultados esperados de RR por proceso.

| Proceso | Primer inicio | Finalización | Retorno | Tiempo perdido | Espera | Penalidad | Respuesta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 0 | 9 | 9 | 4 | 4 | 1,80 | 0 |
| B | 2 | 8 | 7 | 4 | 4 | 2,33 | 1 |
| C | 4 | 5 | 3 | 2 | 2 | 3,00 | 2 |

Para B, el retorno es `8 − 1 = 7` y la espera es `7 − 3 = 4`. Su espera incluye una unidad antes del primer turno y tres entre el final de su turno en 4 y su reanudación en 7. La penalidad es `7 / 3 ≈ 2,33` y la respuesta es `2 − 1 = 1`.

SRTF da el menor retorno medio en este caso. Aun así, el retorno de A pasa de 5 con FCFS a 9 con SRTF. El promedio mejora porque B y C terminan antes. RR, por su parte, garantiza que cada proceso listo espere su turno bajo una misma regla de cola y quantum.

## Guía de sustentación

1. Desde la raíz del proyecto, inicia `python -m http.server 8000` y abre la [vista de planificación de CPU](http://localhost:8000/planificacion.html).
2. Captura A, B y C con los valores de la tabla. Usa FCFS como referencia y muestra en qué orden terminan.
3. Ejecuta SJF y SRTF. En SJF, A mantiene la CPU hasta terminar. En SRTF, B toma el turno en 1 y C en 2. Señala en el diagrama el efecto de la expropiación.
4. Ejecuta RR con quantum 2. Explica el orden de la cola en el instante 2 y calcula a mano las métricas de B. Cambia el quantum a 5 para comprobar la coincidencia con FCFS.
5. Agrega un caso con un solo proceso que llega en 3 y consume 2 unidades. Verifica que la CPU esté ociosa entre 0 y 3 y que las métricas sean retorno 2, tiempo perdido 0, espera 0, penalidad 1 y respuesta 0.
6. Cierra explicando cómo el criterio de turno afecta tanto las métricas medias como a cada proceso individual.

## Conclusión

Los cuatro algoritmos completan la misma carga de CPU, pero cambian el orden y el momento en que cada proceso obtiene servicio. FCFS prioriza la antigüedad, SJF y SRTF favorecen la duración corta y Round Robin reparte turnos limitados. El diagrama y las métricas permiten justificar qué política se ajusta mejor al objetivo de la carga estudiada.
