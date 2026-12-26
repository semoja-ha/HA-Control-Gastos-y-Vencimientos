/* Pagina "Vencimientos" del menu lateral: abre la app y le da acceso a los datos con la sesion de Home Assistant. */
class VencimientosPanel extends HTMLElement {
  set hass(hass) {
    this._hass = hass;
    this._tema();
  }

  set narrow(narrow) {
    this._narrow = narrow;
    this._tema();
  }

  connectedCallback() {
    // Home Assistant ya deja libres los bordes del movil, pero no da altura a la pagina.
    this.style.cssText = 'display:block;height:calc(100dvh - var(--safe-area-inset-top, 0px) - var(--safe-area-inset-bottom, 0px))';
    const marco = document.createElement('iframe');
    marco.title = 'Vencimientos';
    marco.style.cssText = 'display:block;width:100%;height:100%;border:0';
    marco.puente = {
      suscribir: async (alCambiar) => {
        this._parar();
        const fin = await this._hass.connection.subscribeMessage(
          (datos) => marco.isConnected && alCambiar(datos), { type: 'vencimientos/subscribe' });
        if (marco.isConnected) this._fin = fin; else fin();
      },
      guardar: (cambio) => this._hass.callWS({ type: 'vencimientos/save', ...cambio }),
      probar: () => this._hass.callWS({ type: 'vencimientos/probar' }),
      menu: () => this.dispatchEvent(new CustomEvent('hass-toggle-menu', { bubbles: true, composed: true })),
    };
    marco.addEventListener('load', () => this._tema());
    // La pagina se pide siempre nueva; lo demas lleva su version en la direccion.
    marco.src = `/vencimientos_app/index.html?ha&t=${Date.now()}`;
    this._marco = marco;
    this.replaceChildren(marco);
  }

  disconnectedCallback() {
    this._parar();
    this.replaceChildren();
    this._marco = null;
  }

  _parar() {
    const fin = this._fin;
    this._fin = null;
    if (fin) Promise.resolve(fin()).catch(() => {});
  }

  _tema() {
    const raiz = this._marco?.contentDocument?.documentElement;
    if (!raiz || !this._hass) return;
    raiz.dataset.tema = this._hass.themes?.darkMode ? 'dark' : 'light';
    const menu = this._narrow || this._hass.dockedSidebar === 'always_hidden';
    raiz.classList.toggle('con-menu', !!menu);
  }
}
customElements.define('vencimientos-panel', VencimientosPanel);
