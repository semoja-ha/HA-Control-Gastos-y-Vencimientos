"""Alta y opciones desde Ajustes > Dispositivos y servicios."""

from __future__ import annotations

from typing import Any

try:  # Home Assistant cambio de biblioteca a finales de 2026.
    import probatio as vol
except ImportError:
    import voluptuous as vol

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlowWithReload,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.selector import (
    BooleanSelector,
    EntitySelector,
    EntitySelectorConfig,
    SelectSelector,
    SelectSelectorConfig,
    TimeSelector,
)

from .const import (
    CONF_DETALLE,
    CONF_ENTIDADES,
    CONF_HORA,
    CONF_SERVICIOS,
    CONF_SOLO_ADMIN,
    DOMAIN,
    HORA,
)


def _campos(hass: HomeAssistant, elegidos: list[str]) -> vol.Schema:
    """Las mismas preguntas al dar de alta y en las opciones."""
    moviles = {
        servicio
        for servicio in hass.services.async_services_for_domain("notify")
        if servicio.startswith("mobile_app_")
    }
    return vol.Schema(
        {
            vol.Required(CONF_HORA, default=HORA): TimeSelector(),
            vol.Optional(CONF_ENTIDADES): EntitySelector(
                EntitySelectorConfig(filter={"domain": "notify"}, multiple=True)
            ),
            vol.Optional(CONF_SERVICIOS): SelectSelector(
                SelectSelectorConfig(
                    options=sorted(moviles | set(elegidos)), multiple=True
                )
            ),
            vol.Required(CONF_DETALLE, default=True): BooleanSelector(),
            vol.Required(CONF_SOLO_ADMIN, default=True): BooleanSelector(),
        }
    )


class Alta(ConfigFlow, domain=DOMAIN):
    """Como y cuando avisar."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Unica pantalla del alta."""
        if user_input is not None:
            return self.async_create_entry(
                title="Vencimientos", data={}, options=user_input
            )
        return self.async_show_form(step_id="user", data_schema=_campos(self.hass, []))

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> Opciones:
        """Pantalla de opciones."""
        return Opciones()


class Opciones(OptionsFlowWithReload):
    """Cambia como y cuando avisar."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Muestra y guarda las opciones."""
        if user_input is not None:
            return self.async_create_entry(data=user_input)
        actuales = dict(self.config_entry.options)
        return self.async_show_form(
            step_id="init",
            data_schema=self.add_suggested_values_to_schema(
                _campos(self.hass, actuales.get(CONF_SERVICIOS) or []), actuales
            ),
        )
