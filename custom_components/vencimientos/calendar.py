"""Calendario con los proximos vencimientos."""

from __future__ import annotations

from datetime import date, datetime, timedelta

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from . import Entrada
from .datos import Datos
from .logica import etiqueta, ocurrencias


async def async_setup_entry(
    hass: HomeAssistant,
    entry: Entrada,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Crea el calendario."""
    async_add_entities([Calendario(entry.runtime_data, entry.entry_id)])


class Calendario(CalendarEntity):
    """Solo lectura: se cambia desde la app."""

    _attr_name = "Vencimientos"
    _attr_icon = "mdi:calendar-check"
    _attr_should_poll = False

    def __init__(self, datos: Datos, entrada: str) -> None:
        """Guarda de donde leer."""
        self._datos = datos
        self._attr_unique_id = f"{entrada}_calendario"

    async def async_added_to_hass(self) -> None:
        """Se actualiza con cada cambio."""
        await super().async_added_to_hass()
        self.async_on_remove(self._datos.escuchar(self.async_write_ha_state))

    def _eventos(self, desde: date, hasta: date) -> list[CalendarEvent]:
        eventos = []
        for item in self._datos.items:
            icono, tipo = etiqueta(item)
            for dia in ocurrencias(item, hasta):
                if dia < desde:
                    continue
                eventos.append(
                    CalendarEvent(
                        start=dia,
                        end=dia + timedelta(days=1),
                        summary=f"{icono} {item['nombre']}",
                        description=tipo,
                        uid=f"{item['id']}-{dia.isoformat()}",
                    )
                )
        return sorted(eventos, key=lambda evento: (evento.start, evento.summary))

    @property
    def event(self) -> CalendarEvent | None:
        """El de hoy o el siguiente."""
        hoy = dt_util.now().date()
        # Dos anos y pico: lo mas espaciado que hay es cada dos anos.
        eventos = self._eventos(hoy, hoy + timedelta(days=800))
        return eventos[0] if eventos else None

    async def async_get_events(
        self, hass: HomeAssistant, start_date: datetime, end_date: datetime
    ) -> list[CalendarEvent]:
        """Los que caen entre dos fechas (la ultima no entra)."""
        desde = dt_util.as_local(start_date).date()
        hasta = dt_util.as_local(end_date - timedelta(seconds=1)).date()
        return self._eventos(desde, hasta)
