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

El navegador representa una CPU. Cada proceso tiene una llegada no negativa y una secuencia de duraciones positivas que empieza y termina en CPU. Por ejemplo, `2/4/3` indica 2 unidades de CPU, 4 de bloqueo por E/S y 3 más de CPU. Los bloqueos pueden transcurrir en paralelo. La duración declarada es todo el tiempo hasta el desbloqueo. La asignación de memoria se estudia de forma independiente.

Un proceso entra a la cola de listos al llegar o desbloquearse. Si la cola queda vacía, la CPU permanece ociosa hasta el siguiente evento. Un cambio directo entre procesos distintos consume un costo configurable (0 por defecto). Se admiten llegadas y desbloqueos durante ese intervalo y se elige al siguiente proceso al final. El primer arranque, la transición desde o hacia ociosidad y la renovación del quantum del mismo proceso tienen costo cero. El intervalo de contexto no consume ráfaga ni quantum.

A velocidad normal el reloj avanza una unidad simulada por segundo. Pausar, avanzar manualmente o cambiar la velocidad no modifica los tiempos calculados. La corrida comienza con la carga editable de la tabla inicial. Cada alta queda registrada en el instante actual. Los tiempos admiten hasta tres decimales y se calculan internamente en milésimas enteras. Si no quedan procesos, la CPU permanece disponible para recibir otros hasta que se cierre la corrida. Al volver a configuración se conserva la carga, incluidas las llegadas registradas en vivo.

## Algoritmos

| Algoritmo | Regla de selección | Cuándo puede cambiar el turno |
| --- | --- | --- |
| FCFS (*First Come, First Served*) | El primero en la cola de listos, por llegada o desbloqueo. | Al terminar la ráfaga en ejecución. |
| SJF (*Shortest Job First*) | El proceso listo con la ráfaga más corta. | Al terminar la ráfaga en ejecución. |
| SRTF (*Shortest Remaining Time First*) | El proceso con el menor tiempo restante, considerando también al que se está ejecutando. | Al terminar la ráfaga o quedar listo otro proceso con una ráfaga estrictamente menor que el tiempo restante del actual. |
| RR (*Round Robin*) | El primer proceso de una cola FIFO. | Al terminar la ráfaga o agotarse el quantum. Si le queda trabajo, el proceso vuelve al final de la cola. |

Para desempatar procesos listos con la misma duración o tiempo restante, se usa primero la llegada y después el orden de captura. SRTF conserva el proceso en ejecución si su tiempo restante empata con el de otro. Las llegadas y desbloqueos en un mismo instante se ordenan por alta. En RR entran antes de reencolar el proceso cuyo quantum se agotó en ese instante.

FCFS respeta el orden de llegada, aunque una ráfaga larga puede retrasar a varias cortas. SJF y SRTF favorecen las ráfagas cortas y requieren conocer o estimar la duración del trabajo. RR reparte oportunidades de usar la CPU entre los procesos listos. Un quantum menor suele dar un primer turno más pronto, a cambio de más cambios de turno. Con un quantum igual o mayor que la ráfaga más larga, RR reproduce el orden de FCFS bajo estas reglas. [Operating Systems: Three Easy Pieces, capítulo 7](https://pages.cs.wisc.edu/~remzi/OSTEP/cpu-sched.pdf)

## Métricas por proceso

Se usan `L` para la llegada, `B` para la suma de ráfagas de CPU, `I` para el primer inicio y `F` para la finalización. Los instantes de inicio y fin se obtienen del diagrama de ejecución.

| Métrica | Fórmula | Interpretación |
| --- | --- | --- |
| Retorno | `F − L` | Tiempo total desde la llegada hasta la finalización. |
| Tiempo perdido | `(F − L) − B` | Parte del retorno durante la cual el proceso no recibió CPU. |
| Tiempo de espera | `(F − L) − B` | Tiempo acumulado en la cola de listos, antes del primer turno y entre turnos. |
| Penalidad | `(F − L) / B` | Cuántas veces la duración de la ráfaga representa el retorno. Es una razón sin unidades. |
| Tiempo de respuesta | `I − L` | Tiempo transcurrido hasta el primer turno de CPU. |

El tiempo perdido se interpreta como retorno menos CPU efectiva. Por tanto, es igual a la espera en listos más el tiempo de bloqueo por E/S. Durante un cambio de contexto los procesos en listos acumulan espera y los bloqueados siguen esperando la E/S. La penalidad divide el retorno entre la suma de las duraciones de CPU. Los promedios se calculan con todos los procesos cuando termina la corrida.

## Caso de verificación manual

| Proceso | Llegada | Ráfaga |
| --- | ---: | ---: |
| A | 0 | 5 |
| B | 1 | 3 |
| C | 2 | 1 |

Este caso usa costo de contexto cero y una sola ráfaga por proceso. Cada intervalo `[inicio, fin)` incluye el instante inicial y excluye el final.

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

1. Desde la raíz del proyecto, inicia `python -m http.server 8000` y abre la [vista de planificación de CPU](http://localhost:8000/#cpu).
2. Selecciona FCFS con el ejemplo inicial de A, B y C. Pulsa **Iniciar en pausa** y avanza por unidades o completa la corrida para mostrar en qué orden terminan.
3. Vuelve a configuración y ejecuta la misma carga con SJF y SRTF. En SJF, A mantiene la CPU hasta terminar. En SRTF, B toma el turno en 1 y C en 2. Señala en el diagrama el efecto de la expropiación.
4. Ejecuta RR con quantum 2. Explica el orden de la cola en el instante 2 y calcula a mano las métricas de B. Cambia el quantum a 5 para comprobar la coincidencia con FCFS.
5. Quita los procesos de la tabla inicial, inicia en pausa, avanza hasta 3 y agrega un proceso que consume 2 unidades. Verifica que la CPU esté ociosa entre 0 y 3 y que las métricas sean retorno 2, tiempo perdido 0, espera 0, penalidad 1 y respuesta 0.
6. Cierra explicando cómo el criterio de turno afecta tanto las métricas medias como a cada proceso individual.

## Conclusión

Los cuatro algoritmos completan la misma carga de CPU, pero cambian el orden y el momento en que cada proceso obtiene servicio. FCFS prioriza la antigüedad, SJF y SRTF favorecen la duración corta y Round Robin reparte turnos limitados. El diagrama y las métricas permiten justificar qué política se ajusta mejor al objetivo de la carga estudiada.
