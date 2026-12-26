"""Cuantos vencimientos requieren atencion."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from . import Entrada
from .datos import Datos
from .logica import en_aviso


async def async_setup_entry(
    hass: HomeAssistant,
    entry: Entrada,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Crea el sensor."""
    async_add_entities([Pendientes(entry.runtime_data, entry.entry_id)])


class Pendientes(SensorEntity):
    """Los vencidos y los que ya estan dentro de su margen."""

    _attr_name = "Vencimientos pendientes"
    _attr_icon = "mdi:calendar-alert"
    _attr_should_poll = False

    def __init__(self, datos: Datos, entrada: str) -> None:
        """Guarda de donde leer."""
        self._datos = datos
        self._attr_unique_id = f"{entrada}_pendientes"

    async def async_added_to_hass(self) -> None:
        """Se actualiza con cada cambio y cada medianoche."""
        self.async_on_remove(self._datos.escuchar(self.async_write_ha_state))

    def _lista(self) -> list[tuple[int, dict[str, Any]]]:
        return en_aviso(
            self._datos.items, dt_util.now().date(), self._datos.aviso_defecto
        )

    @property
    def native_value(self) -> int:
        """Cuantos hay."""
        return len(self._lista())

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Cuantos de ellos ya han vencido."""
        return {"vencidos": sum(dias < 0 for dias, _ in self._lista())}
