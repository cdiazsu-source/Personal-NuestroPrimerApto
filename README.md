# Nuestro Primer Apto

App web estática (HTML5 + CSS3 + JavaScript vainilla con ES Modules, sin dependencias) para gestionar
y simular el pago compartido 50/50 de dos créditos: **Apartamento** y **Remodelación**.

## Ejecutar

Los ES Modules requieren un servidor HTTP (no funciona abriendo el archivo con `file://`):

```bash
python -m http.server 8080
# o: npx serve .
```

Abre <http://localhost:8080>.

## Estructura

```
index.html          Maquetación y pestañas
css/styles.css      Tema (variables CSS, claro/oscuro), tarjetas, tablas
js/app.js           Punto de entrada: eventos y orquestación
js/state.js         Estado, localStorage, datos semilla, importar/exportar
js/finance.js       Funciones puras: amortización, abonos, 50/50, liquidación
js/simulator.js     Escenario base vs simulado
js/ui.js            Renderizado del DOM, tablas y gráfico SVG
```

## Funcionalidades

- **Resumen:** balance de liquidación 50/50, total pagado/esperado por usuario, estado de cada crédito.
- **Movimientos:** cuotas y abonos a capital pagados por Usuario 1, Usuario 2 o compartidos (se dividen en dos registros); filtros, edición, eliminación.
- **Simulador:** abono extra mensual, abonos puntuales, nuevo plazo o cuota objetivo, cambio de tasa, estrategia (reducir plazo / reducir cuota); muestra meses e intereses ahorrados, cuota por usuario, gráfico de saldo y tabla de amortización.
- **Configuración:** nombres, porcentaje de división, parámetros de cada crédito, exportar/importar JSON y restaurar datos de ejemplo.

Supuestos: tasa anual nominal (mensual = anual / 12); cada cuota ordinaria paga primero intereses y el resto va a capital. Moneda: COP.
