# HA-Control Gastos y Vencimientos

**Expense and due-date tracker for Home Assistant: subscriptions, insurance, bills and vehicle inspections.**

[Leer en español](README.md)

A page in the Home Assistant sidebar to keep track of what falls due at home: subscriptions, insurance, electricity, gas, water, phone, vehicle inspections and anything else you add. It reminds you before each date and adds up what you have spent.

**The app is in Spanish only for now**, with amounts in euros. The setup screen is also in English.

![The list, the subscriptions filter with its totals and a custom category](https://raw.githubusercontent.com/semoja-ha/HA-Control-Gastos-y-Vencimientos/main/images/app.png)

*Made-up data. Left: the list. Middle: filtering by type shows its totals. Right: a custom category.*

> **Version 0.2.0, early.** 0.1 is in use in one home; what is new in 0.2.0 has been tested with made-up data. Tested only with Home Assistant 2026.12.

## What it does

- **A list sorted by date**, with overdue and upcoming items on top.
- **Reminders** on your phone, Telegram or other Home Assistant channels: one when an item enters its margin and one on the day.
- **Spending by category:** filter to see this month, this year and the forecast for the whole year.
- **Your own categories**, with their icon, filter and totals (type "Otro").
- **Vehicle inspection (ITV):** an approximate date using Spanish rules. Always check your own papers.
- **A calendar and a sensor** for dashboards and automations.

## Install

1. HACS → ⋮ → **Custom repositories**. Paste `https://github.com/semoja-ha/HA-Control-Gastos-y-Vencimientos` and choose **Integration**.
2. Find **HA-Control Gastos y Vencimientos**, download it and restart Home Assistant.
3. **Settings → Devices & services → Add integration** and search for **Vencimientos**, its name inside Home Assistant.

By hand: copy `custom_components/vencimientos` into `config/custom_components`, restart and follow step 3.

## Estimated spending (≈)

Past subscription charges with no recorded payment are **estimated**, marked with ≈ and never stored as payments. Estimates start in January of the year you added the subscription, or on its start date ("Fecha de alta") if later. Other types only count the payments you record.

## Your data

- Stored in your Home Assistant, in `.storage/vencimientos`, and included in its backups. **Not encrypted.**
- The integration sends it to no server. Reminders do go through the channel you choose; they never include amounts or contract numbers.
- By default only administrators can open the page. Any user of the home can see the calendar and the sensor.
- To move it to another Home Assistant: ⚙ → **Exportar copia**, then **Importar copia**.
- Removing the integration keeps the data. To erase it, use ⚙ → **Borrar todo** first.

## License

[MIT](LICENSE)
