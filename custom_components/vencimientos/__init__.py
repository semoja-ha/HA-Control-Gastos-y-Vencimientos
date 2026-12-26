"""Vencimientos: suscripciones, seguros, facturas e ITV con avisos."""

from __future__ import annotations

from pathlib import Path

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.typing import ConfigType

from .const import CONF_HORA, CONF_SOLO_ADMIN, DOMAIN, HORA, VERSION
from .datos import Datos
from .ws import ORDENES

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATAFORMAS = [Platform.CALENDAR, Platform.SENSOR]
RUTA = f"/{DOMAIN}_app"

type Entrada = ConfigEntry[Datos]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Publica los archivos de la app (sin datos) y las ordenes que usa."""
    carpeta = str(Path(__file__).parent / "www")
    await hass.http.async_register_static_paths([StaticPathConfig(RUTA, carpeta, False)])
    for orden in ORDENES:
        websocket_api.async_register_command(hass, orden)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: Entrada) -> bool:
    """Carga los datos, la pagina del menu lateral, el calendario y los avisos."""
    datos = Datos(hass, entry)
    await datos.cargar()
    entry.runtime_data = datos
    await hass.config_entries.async_forward_entry_setups(entry, PLATAFORMAS)

    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="vencimientos-panel",
        frontend_url_path=DOMAIN,
        module_url=f"{RUTA}/panel.js?v={VERSION}",
        sidebar_title="Vencimientos",
        sidebar_icon="mdi:calendar-check",
        require_admin=entry.options.get(CONF_SOLO_ADMIN, True),
    )
    entry.async_on_unload(lambda: frontend.async_remove_panel(hass, DOMAIN))

    hora, minuto, _ = map(int, entry.options.get(CONF_HORA, HORA).split(":"))
    entry.async_on_unload(
        async_track_time_change(hass, datos.revisar, hour=hora, minute=minuto, second=0)
    )

    @callback
    def otro_dia(_) -> None:
        datos.avisar_oyentes()

    entry.async_on_unload(
        async_track_time_change(hass, otro_dia, hour=0, minute=0, second=5)
    )
    entry.async_on_unload(datos.parar_reintento)

    async def arrancado(_: HomeAssistant) -> None:
        await datos.revisar_si_falta()

    entry.async_on_unload(async_at_started(hass, arrancado))
    datos.avisar_oyentes()
    return True


async def async_unload_entry(hass: HomeAssistant, entry: Entrada) -> bool:
    """Descarga la integracion. Los datos se quedan guardados."""
    return await hass.config_entries.async_unload_platforms(entry, PLATAFORMAS)
