"""Comprueba las reglas sin Home Assistant: python prueba_logica.py"""
from datetime import date
import importlib
from pathlib import Path
import sys
import types

raiz = Path(__file__).parents[1] / "custom_components" / "vencimientos"
paquete = types.ModuleType("vencimientos")  # sin ejecutar __init__.py, que necesita HA
paquete.__path__ = [str(raiz)]
sys.modules["vencimientos"] = paquete
L = importlib.import_module("vencimientos.logica")


def item(**k):
    return L.limpiar({"id": "a", "tipo": "seguro", "nombre": "Coche", "fecha": "2027-03-14", "periodo": 12, "aviso": 30, **k})


bien = 0


def es(que, sale, debe):
    global bien
    assert sale == debe, f"{que}: sale {sale!r}, debe {debe!r}"
    bien += 1


def falla(que, **k):
    global bien
    try:
        item(**k)
    except (ValueError, TypeError):
        bien += 1
    else:
        raise AssertionError(que)


# Limpieza
es("tipo raro", item(tipo="x")["tipo"], "otro")
es("campo desconocido", "malo" in item(malo=1), False)
es("importe", item(importe=12.345)["importe"], 12.35)
es("sin importe", item(importe=None)["importe"], None)
es("pago", item(pagos=[{"id": "p", "f": "2026-01-02", "imp": 5, "x": 1}])["pagos"], [{"id": "p", "f": "2026-01-02", "imp": 5.0}])
es("fecha de alta", item(alta="2026-06-03")["alta"], "2026-06-03")
es("sin fecha de alta", "alta" in item(alta=""), False)
falla("alta mala", alta="2026-13-01")
falla("fecha mala", fecha="2027-02-30")
falla("sin nombre", nombre=" ")
falla("importe infinito", importe=float("inf"))
falla("importe negativo", importe=-1)
falla("periodo raro", periodo=5)
falla("id vacio", id="")

# Concepto propio
otro = item(tipo="otro", concepto="Comunidad", icono="🏢")
es("concepto propio", L.etiqueta(otro), ("🏢", "Comunidad"))
es("otro sin concepto", L.etiqueta(item(tipo="otro")), ("📄", "Otro"))
es("concepto solo en otro", L.etiqueta(item(concepto="Comunidad", icono="🏢")), ("🛡️", "Seguro"))
es("icono con texto", "icono" in item(tipo="otro", icono="<b>"), False)
es("concepto largo", len(item(tipo="otro", concepto="x" * 50)["concepto"]), 30)
es("aviso con icono propio", L.mensaje([(0, otro)], True), "🏢 Coche: es hoy, 14/03/2027")

# Repeticiones
es("31 mensual", list(L.ocurrencias(item(fecha="2027-01-31", periodo=1), date(2027, 4, 30))),
   [date(2027, 1, 31), date(2027, 2, 28), date(2027, 3, 31), date(2027, 4, 30)])
es("ancla del 31", list(L.ocurrencias(item(fecha="2027-02-28", periodo=1, dia=31), date(2027, 3, 31))), [date(2027, 2, 28), date(2027, 3, 31)])
es("itv no se repite", len(list(L.ocurrencias(item(tipo="itv"), date(2040, 1, 1)))), 1)
es("archivado", list(L.ocurrencias(item(archivado=True), date(2040, 1, 1))), [])

# Avisos: uno al entrar en el margen y otro el mismo dia
x = item()
es("fuera de margen", L.por_avisar([x], date(2027, 2, 11), 7, {}), ([], {}))
nuevos, reg = L.por_avisar([x], date(2027, 2, 12), 7, {})
es("entra en margen", nuevos, [(30, x)])
es("no repite", L.por_avisar([x], date(2027, 2, 13), 7, reg)[0], [])
nuevos, reg2 = L.por_avisar([x], date(2027, 3, 14), 7, reg)
es("el mismo dia", nuevos, [(0, x)])
es("vencido no repite", L.por_avisar([x], date(2027, 3, 20), 7, reg2)[0], [])
es("nuevo periodo vuelve a avisar", len(L.por_avisar([item(fecha="2028-03-14")], date(2028, 2, 20), 7, reg2)[0]), 1)
es("margen 0 avisa una vez", L.por_avisar([item(aviso=0)], date(2027, 3, 13), 7, {})[0], [])

# Mensaje
t = L.mensaje([(1, item(nombre="Mi_seguro*<b>", importe=412))], True)
es("mensaje", t, "🛡️ Mi seguro b: es mañana, 14/03/2027")
es("discreto", L.mensaje([(1, x), (2, x)], False), "Tienes 2 vencimientos que mirar en Vencimientos.")
print(f"{bien} comprobaciones bien")
