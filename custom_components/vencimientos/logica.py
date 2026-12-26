"""Reglas de los vencimientos. No depende de Home Assistant."""

from __future__ import annotations

from calendar import monthrange
from collections.abc import Iterator
from datetime import date
import math
import re
from typing import Any

from .const import PERIODOS, TIPOS

TEXTOS = {
    "nombre": 80,
    "compania": 80,
    "referencia": 80,
    "notas": 500,
    "matricula": 12,
    "clave": 120,
    "concepto": 30,
    "icono": 8,
}


def _fecha(valor: Any) -> str:
    """Fecha AAAA-MM-DD valida, o error."""
    if not isinstance(valor, str) or len(valor) != 10:
        raise ValueError("fecha no valida")
    return date.fromisoformat(valor).isoformat()


def _importe(valor: Any) -> float | None:
    if valor is None or isinstance(valor, bool):
        return None
    numero = float(valor)
    if not math.isfinite(numero) or numero < 0:
        raise ValueError("importe no valido")
    return round(numero, 2)


def _id(valor: Any) -> str:
    if not isinstance(valor, str) or not 0 < len(valor) <= 64:
        raise ValueError("id no valido")
    return valor


def limpiar(item: dict[str, Any]) -> dict[str, Any]:
    """Deja solo los campos conocidos y con valores validos."""
    limpio: dict[str, Any] = {
        "id": _id(item.get("id")),
        "tipo": item.get("tipo") if item.get("tipo") in TIPOS else "otro",
        "fecha": _fecha(item.get("fecha")),
        "periodo": int(item.get("periodo") or 0),
        "importe": _importe(item.get("importe")),
        "pagos": [],
    }
    if limpio["periodo"] not in PERIODOS:
        raise ValueError("periodo no valido")
    for campo, largo in TEXTOS.items():
        if item.get(campo):
            limpio[campo] = str(item[campo])[:largo]
    limpio.setdefault("nombre", "")
    if not limpio["nombre"].strip():
        raise ValueError("falta el nombre")
    if any(letra.isascii() for letra in limpio.get("icono", "")):
        del limpio["icono"]  # solo emojis
    if item.get("aviso") is not None:
        limpio["aviso"] = max(0, min(365, int(item["aviso"])))
    for campo in ("creado", "alta", "fechaMatriculacion", "ultimaITV"):
        if item.get(campo):
            limpio[campo] = _fecha(item[campo])
    if item.get("tipoVehiculo") in ("turismo", "moto", "otro"):
        limpio["tipoVehiculo"] = item["tipoVehiculo"]
    if item.get("dia"):
        limpio["dia"] = max(1, min(31, int(item["dia"])))
    if item.get("archivado"):
        limpio["archivado"] = True
    for pago in item.get("pagos") or []:
        uno = {
            "id": _id(pago.get("id")),
            "f": _fecha(pago.get("f")),
            "imp": _importe(pago.get("imp")),
        }
        if pago.get("de"):
            uno["de"] = _fecha(pago["de"])
        limpio["pagos"].append(uno)
    return limpio


def sumar_meses(dia: date, meses: int, ancla: int | None = None) -> date:
    """Suma meses; el 31 pasa al ultimo dia de los meses cortos."""
    total = dia.month - 1 + meses
    anio, mes = dia.year + total // 12, total % 12 + 1
    return date(anio, mes, min(ancla or dia.day, monthrange(anio, mes)[1]))


def ocurrencias(item: dict[str, Any], hasta: date) -> Iterator[date]:
    """Fechas del vencimiento, repetidas segun su periodo."""
    if item.get("archivado"):
        return
    primera = date.fromisoformat(item["fecha"])
    periodo = 0 if item["tipo"] == "itv" else item["periodo"]
    paso = 0
    dia = primera
    while dia <= hasta:
        yield dia
        if not periodo:
            return
        paso += periodo
        dia = sumar_meses(primera, paso, item.get("dia"))


def margen(item: dict[str, Any], defecto: int) -> int:
    """Dias de antelacion con que se avisa."""
    return item.get("aviso", defecto)


def en_aviso(
    items: list[dict[str, Any]], hoy: date, defecto: int
) -> list[tuple[int, dict[str, Any]]]:
    """Lo vencido o dentro de su margen, por orden: (dias que faltan, elemento)."""
    lista = []
    for item in items:
        if item.get("archivado"):
            continue
        dias = (date.fromisoformat(item["fecha"]) - hoy).days
        if dias <= margen(item, defecto):
            lista.append((dias, item))
    return sorted(lista, key=lambda par: (par[0], par[1]["nombre"]))


def por_avisar(
    items: list[dict[str, Any]], hoy: date, defecto: int, avisados: dict[str, str]
) -> tuple[list[tuple[int, dict[str, Any]]], dict[str, str]]:
    """Lo que toca avisar hoy y como queda el registro si el aviso sale bien.

    Cada vencimiento avisa dos veces: al entrar en su margen y el mismo dia.
    """
    nuevos = []
    registro = {}
    for dias, item in en_aviso(items, hoy, defecto):
        marca = f"{item['fecha']}|{'dia' if dias <= 0 else 'margen'}"
        registro[item["id"]] = marca
        if avisados.get(item["id"]) != marca:
            nuevos.append((dias, item))
    return nuevos, registro


def etiqueta(item: dict[str, Any]) -> tuple[str, str]:
    """Icono y nombre del tipo; "Otro" puede llevar los suyos."""
    icono, nombre = TIPOS[item["tipo"]]
    if item["tipo"] == "otro":
        return item.get("icono") or icono, item.get("concepto") or nombre
    return icono, nombre


def cuando(dias: int) -> str:
    """Texto de los dias que faltan."""
    if dias < -1:
        return f"venció hace {-dias} días"
    return {-1: "venció ayer", 0: "es hoy", 1: "es mañana"}.get(dias, f"en {dias} días")


def mensaje(nuevos: list[tuple[int, dict[str, Any]]], detalle: bool) -> str:
    """Texto del aviso. Nunca lleva importes ni numeros de contrato."""
    if not detalle:
        uno = len(nuevos) == 1
        return f"Tienes {len(nuevos)} {'vencimiento' if uno else 'vencimientos'} que mirar en Vencimientos."
    lineas = []
    for dias, item in nuevos:
        icono, _ = etiqueta(item)
        # Telegram interpreta estos signos como formato y podria rechazar el mensaje.
        nombre = " ".join(re.sub(r"[_*`\[\]<>&~|]", " ", item["nombre"]).split())
        dia = date.fromisoformat(item["fecha"])
        lineas.append(f"{icono} {nombre}: {cuando(dias)}, {dia:%d/%m/%Y}")
    return "\n".join(lineas)
