"""Ordenes con las que la app lee y guarda. Siempre con la sesion de Home Assistant."""

from __future__ import annotations

from typing import Any

try:  # Home Assistant cambio de biblioteca a finales de 2026.
    import probatio as vol
except ImportError:
    import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback

from .const import CONF_SOLO_ADMIN, DOMAIN
from .datos import Datos


def _entrada(hass: HomeAssistant) -> ConfigEntry[Datos] | None:
    """La integracion, si esta cargada (o terminando de cargar)."""
    for entrada in hass.config_entries.async_entries(DOMAIN):
        if getattr(entrada, "runtime_data", None) is not None:
            return entrada
    return None


def _permitido(entrada: ConfigEntry[Datos], connection: Any) -> bool:
    return connection.user.is_admin or not entrada.options.get(CONF_SOLO_ADMIN, True)


def _datos(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> Datos | None:
    """Los datos, si la integracion esta cargada y el usuario puede verlos."""
    if (entrada := _entrada(hass)) is None:
        connection.send_error(msg["id"], "not_ready", "Vencimientos no está cargado")
        return None
    if not _permitido(entrada, connection):
        connection.send_error(
            msg["id"], "unauthorized", "Solo pueden verlo los administradores"
        )
        return None
    return entrada.runtime_data


@websocket_api.websocket_command({vol.Required("type"): "vencimientos/subscribe"})
@callback
def suscribir(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Manda los datos ahora y cada vez que cambien."""
    if (datos := _datos(hass, connection, msg)) is None:
        return

    @callback
    def mandar() -> None:
        # Se mira cada vez: las opciones y los permisos pueden haber cambiado.
        entrada = _entrada(hass)
        if entrada and _permitido(entrada, connection):
            connection.send_event(msg["id"], entrada.runtime_data.estado())

    connection.subscriptions[msg["id"]] = datos.escuchar(mandar)
    connection.send_result(msg["id"])
    mandar()


@websocket_api.websocket_command(
    {
        vol.Required("type"): "vencimientos/save",
        vol.Optional("cambios", default=list): [dict],
        vol.Optional("borrados", default=list): [str],
        vol.Optional("avisoDefecto"): int,
    }
)
@websocket_api.async_response
async def guardar(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Guarda los elementos nuevos, cambiados o borrados."""
    if (datos := _datos(hass, connection, msg)) is None:
        return
    try:
        await datos.cambiar(msg["cambios"], msg["borrados"], msg.get("avisoDefecto"))
    except (ValueError, TypeError, AttributeError) as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): "vencimientos/probar"})
@websocket_api.async_response
async def probar(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Manda un aviso de prueba por los canales elegidos."""
    if (datos := _datos(hass, connection, msg)) is None:
        return
    try:
        await datos.enviar("Aviso de prueba: así llegarán los avisos.")
    except Exception as err:  # noqa: BLE001 - se le ensena al usuario
        connection.send_error(msg["id"], "no_enviado", str(err))
        return
    connection.send_result(msg["id"])


ORDENES = (suscribir, guardar, probar)
