"""Constantes de Vencimientos."""

DOMAIN = "vencimientos"
VERSION = "0.2.0"

CONF_HORA = "hora"
CONF_ENTIDADES = "entidades"
CONF_SERVICIOS = "servicios"
CONF_DETALLE = "detalle"
CONF_SOLO_ADMIN = "solo_admin"

HORA = "09:00:00"
AVISO_DEFECTO = 7

TIPOS = {
    "suscripcion": ("📺", "Suscripción"),
    "seguro": ("🛡️", "Seguro"),
    "luz": ("💡", "Luz"),
    "gas": ("🔥", "Gas"),
    "agua": ("💧", "Agua"),
    "telefono": ("📶", "Teléfono / Internet"),
    "itv": ("🚗", "ITV"),
    "otro": ("📄", "Otro"),
}
PERIODOS = (0, 1, 2, 3, 6, 12, 24)
