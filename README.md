# HA-Control Gastos y Vencimientos

**Suscripciones, seguros, facturas e ITV en Home Assistant.**

[Read in English](README.en.md)

Una página en el menú lateral de Home Assistant para llevar lo que vence en casa: suscripciones, seguros, luz, gas, agua, teléfono, ITV y lo que quieras añadir. Avisa antes de cada fecha y suma lo que llevas gastado.

![La lista, el filtro de suscripciones con sus totales y un concepto propio](https://raw.githubusercontent.com/semoja-ha/HA-Control-Gastos-y-Vencimientos/main/images/app.png)

*Datos inventados. Izquierda: la lista. Centro: al filtrar por un tipo salen sus totales. Derecha: un concepto propio.*

> **Versión 0.2.0, reciente.** La 0.1 está en uso en una casa; las novedades de la 0.2.0 están probadas con datos inventados. Solo probada con Home Assistant 2026.12. La app está solo en español y los importes en euros.

## Qué hace

- **Lista por orden de fecha**, con lo vencido y lo que se acerca arriba.
- **Avisos** en el móvil, por Telegram u otros canales de Home Assistant: uno al entrar en el margen que elijas y otro el mismo día.
- **Gasto por concepto:** al filtrar, cuánto llevas gastado este mes, este año y lo previsto para todo el año.
- **Conceptos propios:** en "Otro" puedes poner tu concepto y su icono (Comunidad, Colegio, Mascota…). Cada uno tiene su filtro y sus totales.
- **ITV:** calcula una fecha orientativa para turismos y motos con las reglas de España. Comprueba siempre la de tu tarjeta.
- **Calendario y sensor** para usarlos en paneles y automatizaciones.

## Instalar

### Con HACS

1. HACS → ⋮ → **Repositorios personalizados**. Pega `https://github.com/semoja-ha/HA-Control-Gastos-y-Vencimientos` y elige el tipo **Integración**.
2. Busca **HA-Control Gastos y Vencimientos**, descárgala y reinicia Home Assistant.
3. **Ajustes → Dispositivos y servicios → Añadir integración** y busca **Vencimientos**, que es como se llama dentro de Home Assistant.

### A mano

Copia `custom_components/vencimientos` dentro de `config/custom_components`, reinicia y sigue el paso 3.

No hay que tocar `configuration.yaml`. Después abre **Vencimientos** en el menú lateral y pulsa ⚙ → **Probar aviso**.

## Gasto estimado (≈)

Las suscripciones suelen cobrarse siempre igual, así que los cobros ya pasados que no tengan un pago apuntado se **estiman**. Salen con el signo ≈ y nunca se guardan como pagos.

- Se estima desde enero del año en que apuntaste la suscripción.
- Si la contrataste más tarde, pon su **fecha de alta** y no se contarán los meses anteriores.
- En los demás tipos solo cuentan los pagos que apuntes.

## Avisos

- Un mensaje al día como mucho, a la hora que elijas.
- Nunca lleva importes ni números de contrato. Si quieres, tampoco nombres: solo dice cuántos hay.
- Si el envío falla, lo reintenta cada 15 minutos, hasta 8 veces.
- Si no eliges ningún canal, salen en las notificaciones de Home Assistant.

## Entidades

| Entidad | Qué es |
|---|---|
| `calendar.vencimientos` | Las próximas fechas, con sus repeticiones. Solo lectura |
| `sensor.vencimientos_pendientes` | Cuántos hay vencidos o dentro de su margen |

## Tus datos

- Se guardan en tu Home Assistant, en `.storage/vencimientos`, y entran en sus copias de seguridad. **No van cifrados.**
- La integración no los manda a ningún servidor. Los avisos sí pasan por el canal que elijas.
- De serie solo pueden abrir la página los administradores. El calendario y el sensor los ve cualquier usuario de la casa.
- Para pasarlos a otro Home Assistant: ⚙ → **Exportar copia** en uno e **Importar copia** en el otro.
- Si quitas la integración, los datos se quedan. Para borrarlos, usa antes ⚙ → **Borrar todo**.

## Comprobar las reglas

```
python pruebas/prueba_logica.py
```

## Licencia

[MIT](LICENSE)
