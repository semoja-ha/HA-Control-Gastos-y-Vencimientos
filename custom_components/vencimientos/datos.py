"""Guarda los vencimientos en Home Assistant y manda los avisos."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, datetime
import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (
    AVISO_DEFECTO,
    CONF_DETALLE,
    CONF_ENTIDADES,
    CONF_HORA,
    CONF_SERVICIOS,
    DOMAIN,
    HORA,
)
from .logica import limpiar, mensaje, por_avisar

_LOGGER = logging.getLogger(__name__)

TITULO = "🗓️ Vencimientos"
REINTENTO = 15 * 60
REINTENTOS = 8


class Datos:
    """Los vencimientos y quien quiere saber que han cambiado."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        """Prepara el almacen."""
        self.hass = hass
        self.entry = entry
        self._store: Store[dict[str, Any]] = Store(hass, 1, DOMAIN, private=True)
        self.items: list[dict[str, Any]] = []
        self.aviso_defecto = AVISO_DEFECTO
        self._avisados: dict[str, str] = {}
        self._revisado = ""
        # Se conservan al recargar la integracion: hay apps abiertas escuchando.
        self._oyentes: list[Callable[[], None]] = hass.data.setdefault(DOMAIN, [])
        self._reintento: CALLBACK_TYPE | None = None
        self._fallos = 0

    async def cargar(self) -> None:
        """Lee lo guardado."""
        if guardado := await self._store.async_load():
            self.items = guardado["items"]
            self.aviso_defecto = guardado["aviso_defecto"]
            self._avisados = guardado["avisados"]
            self._revisado = guardado["revisado"]

    async def _guardar(self) -> None:
        await self._store.async_save(
            {
                "items": self.items,
                "aviso_defecto": self.aviso_defecto,
                "avisados": self._avisados,
                "revisado": self._revisado,
            }
        )

    @callback
    def escuchar(self, oyente: Callable[[], None]) -> CALLBACK_TYPE:
        """Avisa de cada cambio hasta que se llame a lo que devuelve."""
        self._oyentes.append(oyente)
        return lambda: self._oyentes.remove(oyente)

    @callback
    def avisar_oyentes(self) -> None:
        """Algo ha cambiado (o ha cambiado el dia)."""
        for oyente in list(self._oyentes):
            oyente()

    def estado(self) -> dict[str, Any]:
        """Lo que ve la app."""
        return {"items": self.items, "avisoDefecto": self.aviso_defecto}

    async def cambiar(
        self,
        cambios: list[dict[str, Any]],
        borrados: list[str],
        aviso_defecto: int | None,
    ) -> None:
        """Aplica solo lo que ha cambiado, para no pisar lo que haga otro aparato."""
        limpios = {item["id"]: item for item in map(limpiar, cambios)}
        fuera = set(borrados)
        items = [
            limpios.pop(item["id"], item)
            for item in self.items
            if item["id"] not in fuera
        ]
        self.items = items + list(limpios.values())
        if aviso_defecto is not None:
            self.aviso_defecto = max(0, min(365, aviso_defecto))
        self.avisar_oyentes()
        await self._guardar()

    # ------------------------------------------------------------------ avisos

    async def revisar_si_falta(self) -> None:
        """Al arrancar: hace la revision de hoy si Home Assistant estaba apagado."""
        ahora = dt_util.now()
        hora = self.entry.options.get(CONF_HORA, HORA)
        if ahora.strftime("%H:%M:%S") >= hora and self._revisado != ahora.date().isoformat():
            await self.revisar()

    async def revisar(self, _: datetime | None = None) -> None:
        """Manda en un solo mensaje lo que toque avisar hoy."""
        self.parar_reintento()
        hoy: date = dt_util.now().date()
        nuevos, registro = por_avisar(
            self.items, hoy, self.aviso_defecto, self._avisados
        )
        if nuevos:
            try:
                await self.enviar(
                    mensaje(nuevos, self.entry.options.get(CONF_DETALLE, True))
                )
            except Exception as err:  # noqa: BLE001 - cada servicio falla a su manera
                self._fallos += 1
                _LOGGER.warning("No se ha podido enviar el aviso: %s", err)
                if self._fallos <= REINTENTOS:
                    self._reintento = async_call_later(
                        self.hass, REINTENTO, self.revisar
                    )
                return
        self._fallos = 0
        self._avisados = registro
        self._revisado = hoy.isoformat()
        await self._guardar()

    @callback
    def parar_reintento(self) -> None:
        """Olvida el reintento pendiente."""
        if self._reintento:
            self._reintento()
            self._reintento = None

    async def enviar(self, texto: str) -> None:
        """Lo manda por los canales elegidos; sin ninguno, a las notificaciones de HA."""
        entidades = self.entry.options.get(CONF_ENTIDADES) or []
        servicios = self.entry.options.get(CONF_SERVICIOS) or []
        if not entidades and not servicios:
            await self.hass.services.async_call(
                "persistent_notification",
                "create",
                {"title": TITULO, "message": texto, "notification_id": DOMAIN},
                blocking=True,
            )
            return

        bien = 0
        errores = []
        for entidad in entidades:
            estado = self.hass.states.get(entidad)
            if estado is None or estado.state == "unavailable":
                errores.append(f"{entidad} no está disponible")
                continue
            try:
                await self.hass.services.async_call(
                    "notify",
                    "send_message",
                    {"entity_id": entidad, "message": f"{TITULO}\n{texto}"},
                    blocking=True,
                )
                bien += 1
            except Exception as err:  # noqa: BLE001
                errores.append(f"{entidad}: {err}")
        for servicio in servicios:
            try:
                await self.hass.services.async_call(
                    "notify",
                    servicio,
                    {
                        "title": TITULO,
                        "message": texto,
                        # Al tocar el aviso se abre la app (iPhone y Android).
                        "data": {"url": f"/{DOMAIN}", "clickAction": f"/{DOMAIN}"},
                    },
                    blocking=True,
                )
                bien += 1
            except Exception as err:  # noqa: BLE001
                errores.append(f"notify.{servicio}: {err}")
        if not bien:
            raise RuntimeError("; ".join(errores))
        for error in errores:  # Ha llegado por otro canal: no se repite.
            _LOGGER.warning("Aviso no enviado por un canal: %s", error)
