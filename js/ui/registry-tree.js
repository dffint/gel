/**
 * <registry-tree> Custom Web Component
 * Schema-driven & auto-detecting registry style tree editor for sidecars, levels, and configs.
 */
export class RegistryTreeComponent extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._data = {};
    this._schema = {};
    this._filterText = '';
    this._collapsedPaths = new Set();
  }

  static get observedAttributes() {
    return ['title'];
  }

  connectedCallback() {
    this.render();
  }

  get data() {
    return this._data;
  }

  set data(val) {
    this._data = val || {};
    this.render();
  }

  get schema() {
    return this._schema;
  }

  set schema(val) {
    this._schema = val || {};
    this.render();
  }

  getValueAtPath(path) {
    const parts = path.split('.');
    let curr = this._data;
    for (const p of parts) {
      if (curr === undefined || curr === null) return undefined;
      curr = curr[p];
    }
    return curr;
  }

  setValueAtPath(path, value) {
    const parts = path.split('.');
    let curr = this._data;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (curr[p] === undefined || curr[p] === null || typeof curr[p] !== 'object') {
        curr[p] = {};
      }
      curr = curr[p];
    }
    curr[parts[parts.length - 1]] = value;

    this.dispatchEvent(new CustomEvent('change', {
      detail: { path, value, fullData: this._data },
      bubbles: true,
      composed: true
    }));
  }

  toggleFolder(path) {
    if (this._collapsedPaths.has(path)) {
      this._collapsedPaths.delete(path);
    } else {
      this._collapsedPaths.add(path);
    }
    this.render();
  }

  render() {
    if (!this.shadowRoot) return;

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: flex;
          flex-direction: column;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          font-size: 12px;
          color: #e2e8f0;
          background: #181822;
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.08);
          overflow: hidden;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
          user-select: none;
        }

        .tree-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 14px;
          background: rgba(255, 255, 255, 0.03);
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
          gap: 8px;
        }

        .tree-title {
          font-weight: 700;
          font-size: 11px;
          letter-spacing: 0.8px;
          text-transform: uppercase;
          color: #94a3b8;
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .search-box {
          position: relative;
          padding: 8px 12px;
          background: rgba(0, 0, 0, 0.2);
          border-bottom: 1px solid rgba(255, 255, 255, 0.04);
        }

        .search-input {
          width: 100%;
          box-sizing: border-box;
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 6px;
          padding: 6px 10px;
          color: #f8fafc;
          font-size: 11px;
          outline: none;
          transition: border-color 0.15s;
        }

        .search-input:focus {
          border-color: #3b82f6;
          background: rgba(255, 255, 255, 0.09);
        }

        .tree-body {
          flex: 1;
          overflow-y: auto;
          padding: 6px 0;
          max-height: calc(100vh - 180px);
        }

        .tree-body::-webkit-scrollbar {
          width: 6px;
        }
        .tree-body::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.15);
          border-radius: 3px;
        }

        .folder-row {
          display: flex;
          align-items: center;
          padding: 6px 12px;
          cursor: pointer;
          background: rgba(255, 255, 255, 0.02);
          border-top: 1px solid rgba(255, 255, 255, 0.03);
          border-bottom: 1px solid rgba(255, 255, 255, 0.03);
          font-weight: 600;
          color: #cbd5e1;
          transition: background 0.12s;
        }

        .folder-row:hover {
          background: rgba(255, 255, 255, 0.05);
          color: #ffffff;
        }

        .chevron {
          display: inline-block;
          width: 14px;
          text-align: center;
          font-size: 10px;
          margin-right: 6px;
          color: #64748b;
          transition: transform 0.15s;
        }

        .chevron.open {
          transform: rotate(90deg);
        }

        .folder-name {
          text-transform: capitalize;
          flex: 1;
        }

        .folder-count {
          font-size: 10px;
          color: #64748b;
          background: rgba(255, 255, 255, 0.05);
          padding: 1px 6px;
          border-radius: 8px;
        }

        .prop-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 5px 12px 5px 26px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.02);
          gap: 12px;
        }

        .prop-row:hover {
          background: rgba(255, 255, 255, 0.03);
        }

        .prop-label {
          color: #94a3b8;
          font-size: 11px;
          flex: 1;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .prop-label[title] {
          cursor: help;
        }

        .prop-control {
          flex: 1.2;
          display: flex;
          justify-content: flex-end;
          align-items: center;
        }

        /* Controls styling */
        input[type="text"], input[type="number"], select {
          background: rgba(255, 255, 255, 0.07);
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 5px;
          color: #f1f5f9;
          padding: 4px 8px;
          font-size: 11px;
          outline: none;
          box-sizing: border-box;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        }

        input[type="text"]:focus, input[type="number"]:focus, select:focus {
          border-color: #3b82f6;
          background: rgba(255, 255, 255, 0.1);
        }

        select {
          cursor: pointer;
          width: 100%;
        }

        select option {
          background: #1e1e28;
          color: #f1f5f9;
        }

        .slider-wrap {
          display: flex;
          align-items: center;
          gap: 6px;
          width: 100%;
        }

        .slider-wrap input[type="range"] {
          flex: 1;
          accent-color: #3b82f6;
          height: 4px;
          cursor: pointer;
        }

        .slider-wrap .num-val {
          width: 48px;
          text-align: right;
        }

        .vec3-wrap {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 4px;
          width: 100%;
        }

        .vec3-wrap input {
          width: 100%;
          text-align: center;
        }

        /* Switch / Toggle */
        .toggle-switch {
          position: relative;
          display: inline-block;
          width: 32px;
          height: 18px;
        }

        .toggle-switch input {
          opacity: 0;
          width: 0;
          height: 0;
        }

        .toggle-slider {
          position: absolute;
          cursor: pointer;
          top: 0; left: 0; right: 0; bottom: 0;
          background-color: rgba(255, 255, 255, 0.15);
          transition: .2s;
          border-radius: 18px;
        }

        .toggle-slider:before {
          position: absolute;
          content: "";
          height: 12px;
          width: 12px;
          left: 3px;
          bottom: 3px;
          background-color: white;
          transition: .2s;
          border-radius: 50%;
        }

        input:checked + .toggle-slider {
          background-color: #10b981;
        }

        input:checked + .toggle-slider:before {
          transform: translateX(14px);
        }

        .color-wrap {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .color-wrap input[type="color"] {
          border: none;
          width: 22px;
          height: 22px;
          border-radius: 4px;
          cursor: pointer;
          background: transparent;
          padding: 0;
        }
      </style>

      <div class="tree-header">
        <div class="tree-title">🗂️ Registry Sidecar</div>
      </div>

      <div class="search-box">
        <input type="text" class="search-input" placeholder="🔍 Search properties..." value="${this._filterText}" />
      </div>

      <div class="tree-body" id="tree-container"></div>
    `;

    // Hook search input
    const searchEl = this.shadowRoot.querySelector('.search-input');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        this._filterText = e.target.value.toLowerCase();
        this.renderItems();
      });
    }

    this.renderItems();
  }

  renderItems() {
    const container = this.shadowRoot.getElementById('tree-container');
    if (!container) return;
    container.innerHTML = '';

    const rootEntries = Object.entries(this._data);

    for (const [key, value] of rootEntries) {
      this.renderNode(container, key, value, key);
    }
  }

  renderNode(container, key, value, currentPath) {
    const isObject = value !== null && typeof value === 'object' && !Array.isArray(value);

    if (isObject) {
      const childKeys = Object.keys(value);
      const isCollapsed = this._collapsedPaths.has(currentPath);

      // Check if filter matches this folder or any child
      if (this._filterText) {
        const matchesChild = childKeys.some(k =>
          `${currentPath}.${k}`.toLowerCase().includes(this._filterText) ||
          k.toLowerCase().includes(this._filterText)
        );
        if (!currentPath.toLowerCase().includes(this._filterText) && !matchesChild) {
          return;
        }
      }

      const folderRow = document.createElement('div');
      folderRow.className = 'folder-row';
      folderRow.innerHTML = `
        <span class="chevron ${isCollapsed ? '' : 'open'}">▶</span>
        <span class="folder-name">${key}</span>
        <span class="folder-count">${childKeys.length}</span>
      `;
      folderRow.addEventListener('click', () => {
        this.toggleFolder(currentPath);
      });
      container.appendChild(folderRow);

      if (!isCollapsed) {
        const childContainer = document.createElement('div');
        for (const [childKey, childVal] of Object.entries(value)) {
          this.renderNode(childContainer, childKey, childVal, `${currentPath}.${childKey}`);
        }
        container.appendChild(childContainer);
      }
    } else {
      // Leaf Property
      if (this._filterText && !currentPath.toLowerCase().includes(this._filterText) && !key.toLowerCase().includes(this._filterText)) {
        return;
      }

      const row = document.createElement('div');
      row.className = 'prop-row';

      const schemaItem = this._schema[currentPath] || {};
      const labelText = schemaItem.label || key;

      const labelEl = document.createElement('div');
      labelEl.className = 'prop-label';
      labelEl.textContent = labelText;
      if (schemaItem.description) {
        labelEl.title = schemaItem.description;
      }
      row.appendChild(labelEl);

      const controlEl = document.createElement('div');
      controlEl.className = 'prop-control';

      this.attachControl(controlEl, currentPath, value, schemaItem);
      row.appendChild(controlEl);

      container.appendChild(row);
    }
  }

  attachControl(container, path, value, schemaItem) {
    const detectedType = this.detectType(value, schemaItem);

    if (detectedType === 'select') {
      const select = document.createElement('select');
      const options = schemaItem.options || [];
      for (const opt of options) {
        const optEl = document.createElement('option');
        optEl.value = opt;
        optEl.textContent = opt;
        if (opt === value) optEl.selected = true;
        select.appendChild(optEl);
      }
      select.addEventListener('change', (e) => {
        this.setValueAtPath(path, e.target.value);
      });
      container.appendChild(select);
    } else if (detectedType === 'boolean') {
      const label = document.createElement('label');
      label.className = 'toggle-switch';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(value);
      const span = document.createElement('span');
      span.className = 'toggle-slider';

      checkbox.addEventListener('change', (e) => {
        this.setValueAtPath(path, e.target.checked);
      });

      label.appendChild(checkbox);
      label.appendChild(span);
      container.appendChild(label);
    } else if (detectedType === 'slider') {
      const wrap = document.createElement('div');
      wrap.className = 'slider-wrap';

      const min = schemaItem.min ?? 0;
      const max = schemaItem.max ?? 1;
      const step = schemaItem.step ?? 0.01;

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = min;
      slider.max = max;
      slider.step = step;
      slider.value = value;

      const num = document.createElement('input');
      num.type = 'number';
      num.className = 'num-val';
      num.min = min;
      num.max = max;
      num.step = step;
      num.value = value;

      slider.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        num.value = v;
        this.setValueAtPath(path, v);
      });

      num.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        if (!isNaN(v)) {
          slider.value = v;
          this.setValueAtPath(path, v);
        }
      });

      wrap.appendChild(slider);
      wrap.appendChild(num);
      container.appendChild(wrap);
    } else if (detectedType === 'vec3') {
      const wrap = document.createElement('div');
      wrap.className = 'vec3-wrap';

      const arr = Array.isArray(value) ? value : [0, 0, 0];
      const inputs = [];

      for (let i = 0; i < 3; i++) {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.step = '0.05';
        inp.value = arr[i] !== undefined ? arr[i] : 0;
        inp.addEventListener('input', () => {
          const newArr = inputs.map(el => parseFloat(el.value) || 0);
          this.setValueAtPath(path, newArr);
        });
        inputs.push(inp);
        wrap.appendChild(inp);
      }
      container.appendChild(wrap);
    } else if (detectedType === 'color') {
      const wrap = document.createElement('div');
      wrap.className = 'color-wrap';

      const colorInp = document.createElement('input');
      colorInp.type = 'color';
      colorInp.value = typeof value === 'string' && value.startsWith('#') ? value : '#ffffff';

      const textInp = document.createElement('input');
      textInp.type = 'text';
      textInp.style.width = '65px';
      textInp.value = value || '#ffffff';

      colorInp.addEventListener('input', (e) => {
        textInp.value = e.target.value;
        this.setValueAtPath(path, e.target.value);
      });

      textInp.addEventListener('input', (e) => {
        if (/^#[0-9A-Fa-f]{6}$/.test(e.target.value)) {
          colorInp.value = e.target.value;
        }
        this.setValueAtPath(path, e.target.value);
      });

      wrap.appendChild(colorInp);
      wrap.appendChild(textInp);
      container.appendChild(wrap);
    } else if (detectedType === 'number') {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.value = value;
      inp.step = schemaItem.step || (Number.isInteger(value) ? '1' : '0.1');
      if (schemaItem.min !== undefined) inp.min = schemaItem.min;
      if (schemaItem.max !== undefined) inp.max = schemaItem.max;

      inp.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        if (!isNaN(v)) {
          this.setValueAtPath(path, v);
        }
      });
      container.appendChild(inp);
    } else {
      // Default String
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = value ?? '';
      inp.style.width = '100%';
      inp.addEventListener('change', (e) => {
        this.setValueAtPath(path, e.target.value);
      });
      container.appendChild(inp);
    }
  }

  detectType(value, schemaItem) {
    if (schemaItem?.type) {
      if (schemaItem.type === 'number' && schemaItem.min !== undefined && schemaItem.max !== undefined) {
        return 'slider';
      }
      return schemaItem.type;
    }

    if (typeof value === 'boolean') return 'boolean';
    if (typeof value === 'number') {
      if (value >= 0 && value <= 1) return 'slider';
      return 'number';
    }
    if (Array.isArray(value) && value.length === 3 && typeof value[0] === 'number') {
      return 'vec3';
    }
    if (typeof value === 'string' && /^#(?:[0-9a-fA-F]{3}){1,2}$/.test(value)) {
      return 'color';
    }

    return 'string';
  }
}

customElements.define('registry-tree', RegistryTreeComponent);
