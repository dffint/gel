/**
 * <stage-hud> Reusable Native Web Component
 * SOTA Floating Dock, In-Place Morphing Navigation, 
 * Quick Adjacent Stepper, Glass Matrix Sheets & Universal Hotkeys.
 */
export class StageHudComponent extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });

    // Internal State
    this._worlds = [];
    this._heroes = [];
    this._activeHeroId = 'inky';
    this._activeLevelId = 'Level 1-1';
    this._currentWorld = 1;
    this._currentLvlPage = 1;
    this._currentHeroPage = 1;
    this._activePanel = 'root'; // 'root' | 'lvl' | 'hero' | 'tricks'
    this._waddleActive = false;
    this._turntableActive = false;
    this._standActive = false;
    this._keyboardBound = false;
  }

  static get observedAttributes() {
    return ['active-hero', 'active-level', 'levels-url', 'heroes-url'];
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal) return;
    if (name === 'active-hero') {
      this._activeHeroId = newVal;
      this.updateActiveHeroUI();
    } else if (name === 'active-level') {
      this._activeLevelId = newVal;
      this.updateActiveLevelUI();
    } else if (name === 'levels-url' && newVal) {
      this.fetchLevels(newVal);
    } else if (name === 'heroes-url' && newVal) {
      this.fetchHeroes(newVal);
    }
  }

  connectedCallback() {
    this.render();
    this.bindEvents();

    if (this.getAttribute('levels-url')) {
      this.fetchLevels(this.getAttribute('levels-url'));
    }
    if (this.getAttribute('heroes-url')) {
      this.fetchHeroes(this.getAttribute('heroes-url'));
    }

    if (!this._keyboardBound) {
      window.addEventListener('keydown', this.handleKeyDown.bind(this));
      this._keyboardBound = true;
    }
  }

  disconnectedCallback() {
    window.removeEventListener('keydown', this.handleKeyDown.bind(this));
    this._keyboardBound = false;
  }

  // --- Properties ---
  get worlds() {
    return this._worlds;
  }

  set worlds(data) {
    this._worlds = Array.isArray(data) ? data : (data?.worlds || []);
    this.render();
    this.bindEvents();
  }

  get heroes() {
    return this._heroes;
  }

  set heroes(data) {
    this._heroes = Array.isArray(data) ? data : [];
    this.render();
    this.bindEvents();
  }

  get activeHero() {
    return this._activeHeroId;
  }

  set activeHero(val) {
    this._activeHeroId = val;
    this.updateActiveHeroUI();
  }

  get activeLevel() {
    return this._activeLevelId;
  }

  set activeLevel(val) {
    this._activeLevelId = val;
    this.updateActiveLevelUI();
  }

  // --- Server Fetching ---
  async fetchLevels(url) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        this.worlds = json.worlds || [];
      }
    } catch (err) {
      console.warn('[stage-hud] Failed to fetch levels from', url, err);
    }
  }

  async fetchHeroes(url) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json)) {
          // Normalize models to heroes format
          const formatted = json.map((m, idx) => ({
            id: m.id,
            name: m.displayName || m.id,
            icon: m.icon || '🧸',
            source: m.url,
            sidecar: m.sidecarUrl,
            key: String(idx + 1)
          }));
          if (this._heroes.length === 0) {
            this.heroes = formatted;
          }
        }
      }
    } catch (err) {
      console.warn('[stage-hud] Failed to fetch heroes from', url, err);
    }
  }

  // --- Public Control Methods ---
  nextLevel() {
    const allLevels = this.getAllLevelsList();
    if (!allLevels.length) return;
    const currentIdx = allLevels.findIndex(l => l.id === this._activeLevelId);
    const nextIdx = (currentIdx + 1) % allLevels.length;
    this.selectLevel(allLevels[nextIdx]);
  }

  prevLevel() {
    const allLevels = this.getAllLevelsList();
    if (!allLevels.length) return;
    const currentIdx = allLevels.findIndex(l => l.id === this._activeLevelId);
    const prevIdx = (currentIdx - 1 + allLevels.length) % allLevels.length;
    this.selectLevel(allLevels[prevIdx]);
  }

  setTrickActive(trick, active) {
    if (trick === 'waddle') {
      this._waddleActive = active;
      this.shadowRoot.querySelectorAll('[data-trick="waddle"]').forEach(b => b.classList.toggle('active', active));
    } else if (trick === 'turntable') {
      this._turntableActive = active;
      this.shadowRoot.querySelectorAll('[data-trick="turntable"]').forEach(b => b.classList.toggle('active', active));
    } else if (trick === 'stand') {
      this._standActive = active;
      this.shadowRoot.querySelectorAll('[data-trick="stand"]').forEach(b => b.classList.toggle('active', active));
    }
  }

  getAllLevelsList() {
    const list = [];
    for (const w of this._worlds) {
      if (w.levels) {
        for (const l of w.levels) {
          list.push({ ...l, worldNum: w.number || 1, worldTitle: w.title });
        }
      }
    }
    return list;
  }

  getActiveHeroObj() {
    return this._heroes.find(h => h.id === this._activeHeroId) || { id: this._activeHeroId, name: this._activeHeroId, icon: '🧸' };
  }

  getActiveLevelObj() {
    const all = this.getAllLevelsList();
    return all.find(l => l.id === this._activeLevelId) || { id: this._activeLevelId, title: this._activeLevelId, icon: '🐙' };
  }

  // --- UI Update Helpers ---
  updateActiveHeroUI() {
    const hero = this.getActiveHeroObj();
    const label = this.shadowRoot.getElementById('label-hero-btn');
    if (label) label.textContent = `${hero.icon || '🧸'} ${hero.name}`;

    this.shadowRoot.querySelectorAll('.hero-btn, .hero-matrix-card').forEach(el => {
      const match = (el.dataset.hero === this._activeHeroId);
      el.classList.toggle('active', match);
      const cap = el.querySelector('.active-pill');
      if (match && !cap && el.classList.contains('hero-matrix-card')) {
        const span = document.createElement('span');
        span.className = 'key-cap active-pill';
        span.textContent = 'Active';
        span.style.marginTop = '2px';
        el.appendChild(span);
      } else if (!match && cap) {
        cap.remove();
      }
    });
  }

  updateActiveLevelUI() {
    const lvl = this.getActiveLevelObj();
    const label = this.shadowRoot.getElementById('label-level-btn');
    if (label) label.textContent = `${lvl.icon || '🐙'} ${lvl.id}`;

    this.shadowRoot.querySelectorAll('.lvl-btn, .level-matrix-card').forEach(el => {
      const match = (el.dataset.level === this._activeLevelId);
      el.classList.toggle('active', match);
      const cap = el.querySelector('.active-pill');
      if (match && !cap && el.classList.contains('level-matrix-card')) {
        const titleDiv = el.querySelector('.level-matrix-card-title');
        if (titleDiv) {
          const span = document.createElement('span');
          span.className = 'key-cap active-pill';
          span.textContent = 'Active';
          titleDiv.appendChild(span);
        }
      } else if (!match && cap) {
        cap.remove();
      }
    });
  }

  selectHero(hero, index = -1) {
    this._activeHeroId = hero.id;
    this.updateActiveHeroUI();
    this.returnToRoot();
    this.closeModals();

    this.dispatchEvent(new CustomEvent('hero-change', {
      detail: { heroId: hero.id, hero, index },
      bubbles: true,
      composed: true
    }));
  }

  selectLevel(lvl) {
    this._activeLevelId = lvl.id;
    if (lvl.worldNum && lvl.worldNum !== this._currentWorld) {
      this.setWorld(lvl.worldNum);
    }
    this.updateActiveLevelUI();
    this.returnToRoot();
    this.closeModals();

    this.dispatchEvent(new CustomEvent('level-change', {
      detail: { levelId: lvl.id, file: lvl.file, title: lvl.title, level: lvl },
      bubbles: true,
      composed: true
    }));
  }

  triggerTrick(type, label = '') {
    if (type === 'waddle') {
      this._waddleActive = !this._waddleActive;
      this.setTrickActive('waddle', this._waddleActive);
    } else if (type === 'turntable') {
      this._turntableActive = !this._turntableActive;
      this.setTrickActive('turntable', this._turntableActive);
    }

    this.dispatchEvent(new CustomEvent('trick-trigger', {
      detail: { trick: type, label },
      bubbles: true,
      composed: true
    }));
  }

  returnToRoot() {
    this.openPanel('root');
  }

  openPanel(panelName) {
    this._activePanel = panelName;
    this.shadowRoot.querySelectorAll('.morph-panel').forEach(p => {
      p.classList.toggle('active', p.id === `morph-panel-${panelName}`);
    });
  }

  setHeroPage(page) {
    this._currentHeroPage = page;
    for (let i = 1; i <= 4; i++) {
      const pageEl = this.shadowRoot.getElementById(`hero-page-${i}`);
      const dotEl = this.shadowRoot.getElementById(`dot-hero-${i}`);
      if (pageEl) pageEl.classList.toggle('active', this._currentHeroPage === i);
      if (dotEl) dotEl.classList.toggle('active', this._currentHeroPage === i);
    }
  }

  setWorld(worldNum) {
    this._currentWorld = worldNum;
    const titleBtn = this.shadowRoot.getElementById('btn-world-title');
    const curW = this._worlds.find(w => (w.number === worldNum || w.id === `world_${worldNum}`));
    if (titleBtn) {
      titleBtn.textContent = curW ? `${curW.icon || '🌍'} World ${curW.number || worldNum}` : `World ${worldNum}`;
    }
    this.shadowRoot.querySelectorAll('.world-level-strip').forEach(strip => {
      strip.style.display = (strip.dataset.world == worldNum) ? 'flex' : 'none';
    });
    this.setLvlPage(1);
  }

  setLvlPage(page) {
    this._currentLvlPage = page;
    const activeStrip = this.shadowRoot.querySelector(`.world-level-strip[data-world="${this._currentWorld}"]`);
    if (activeStrip) {
      const p1 = activeStrip.querySelector('.lvl-page-view:nth-child(1)');
      const p2 = activeStrip.querySelector('.lvl-page-view:nth-child(2)');
      if (p1 && p2) {
        p1.classList.toggle('active', this._currentLvlPage === 1);
        p2.classList.toggle('active', this._currentLvlPage === 2);
      }
    }
    const d1 = this.shadowRoot.getElementById('dot-lvl-1');
    const d2 = this.shadowRoot.getElementById('dot-lvl-2');
    if (d1 && d2) {
      d1.classList.toggle('active', this._currentLvlPage === 1);
      d2.classList.toggle('active', this._currentLvlPage === 2);
    }
  }

  openHeroMatrix() {
    this.shadowRoot.getElementById('hero-matrix-modal')?.classList.add('open');
    this.shadowRoot.getElementById('level-matrix-modal')?.classList.remove('open');
    this.shadowRoot.getElementById('help-overlay')?.classList.remove('open');
  }

  openLevelMatrix() {
    this.shadowRoot.getElementById('level-matrix-modal')?.classList.add('open');
    this.shadowRoot.getElementById('hero-matrix-modal')?.classList.remove('open');
    this.shadowRoot.getElementById('help-overlay')?.classList.remove('open');
  }

  openHelp() {
    this.shadowRoot.getElementById('help-overlay')?.classList.add('open');
    this.shadowRoot.getElementById('hero-matrix-modal')?.classList.remove('open');
    this.shadowRoot.getElementById('level-matrix-modal')?.classList.remove('open');
  }

  closeModals() {
    this.shadowRoot.querySelectorAll('.matrix-overlay, #help-overlay').forEach(m => m.classList.remove('open'));
  }

  handleKeyDown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
    const key = e.code;

    if (key === 'Slash') {
      const help = this.shadowRoot.getElementById('help-overlay');
      if (help?.classList.contains('open')) {
        this.closeModals();
      } else {
        this.openHelp();
      }
    } else if (key === 'KeyH') {
      this.classList.toggle('hidden');
    } else if (key === 'Escape') {
      this.closeModals();
      this.returnToRoot();
    } else if (key === 'BracketLeft') {
      this.prevLevel();
    } else if (key === 'BracketRight') {
      this.nextLevel();
    }

    if (this.hasAttribute('no-trick-keys')) return;

    if (key === 'KeyE' || key === 'ArrowUp') {
      this.triggerTrick('spin', '🌀 Spin Pirouette!');
    } else if (key === 'KeyF' || key === 'KeyQ') {
      this.triggerTrick('flip', '🤸 Front Somersault!');
    } else if (key === 'KeyB') {
      this.triggerTrick('backflip', '✨ High Backflip!');
    } else if (key === 'KeyS' || key === 'ArrowDown' || key === 'KeyX') {
      this.triggerTrick('slam', '💥 Ground Pound Slam!');
    } else if (key === 'KeyZ' || key === 'KeyK') {
      this.triggerTrick('stand', '🐾 Curious Stand!');
    } else if (key === 'KeyM') {
      this.triggerTrick('waddle', this._waddleActive ? '🚶 Run Mode Active' : '🚶 Waddle Mode ON');
    } else if (key === 'KeyT') {
      this.triggerTrick('turntable', this._turntableActive ? '⏸️ Turntable Paused' : '🔄 Turntable Active');
    } else if (key === 'KeyP') {
      this.dispatchEvent(new CustomEvent('toggle-editor', { bubbles: true, composed: true }));
    } else if (key === 'KeyV') {
      this.dispatchEvent(new CustomEvent('return-studio', { bubbles: true, composed: true }));
    } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'].includes(key)) {
      const num = (key === 'Digit0') ? 10 : parseInt(key.replace('Digit', ''));
      if (this._heroes[num - 1]) {
        this.selectHero(this._heroes[num - 1], num - 1);
      }
    }
  }

  // --- Event Binding ---
  bindEvents() {
    const root = this.shadowRoot;
    if (!root) return;

    // Quick Stepper
    root.getElementById('btn-quick-prev-lvl')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.prevLevel();
    });
    root.getElementById('btn-quick-next-lvl')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.nextLevel();
    });

    // Morph Triggers
    root.getElementById('morph-trigger-lvl')?.addEventListener('click', () => this.openPanel('lvl'));
    root.getElementById('morph-trigger-hero')?.addEventListener('click', () => this.openPanel('hero'));
    root.getElementById('morph-trigger-tricks')?.addEventListener('click', () => this.openPanel('tricks'));

    // Back Buttons
    root.querySelectorAll('.morph-back-btn, #morph-done-tricks').forEach(btn => {
      btn.addEventListener('click', () => this.returnToRoot());
    });

    // World Navigation
    root.getElementById('btn-prev-world')?.addEventListener('click', () => {
      const maxW = Math.max(1, this._worlds.length);
      this.setWorld(this._currentWorld > 1 ? this._currentWorld - 1 : maxW);
    });
    root.getElementById('btn-next-world')?.addEventListener('click', () => {
      const maxW = Math.max(1, this._worlds.length);
      this.setWorld(this._currentWorld < maxW ? this._currentWorld + 1 : 1);
    });
    root.getElementById('btn-world-title')?.addEventListener('click', () => {
      const maxW = Math.max(1, this._worlds.length);
      this.setWorld(this._currentWorld < maxW ? this._currentWorld + 1 : 1);
    });

    // Level Page Navigation
    root.getElementById('btn-prev-lvl-page')?.addEventListener('click', () => {
      this.setLvlPage(this._currentLvlPage === 1 ? 2 : 1);
    });
    root.getElementById('btn-next-lvl-page')?.addEventListener('click', () => {
      this.setLvlPage(this._currentLvlPage === 1 ? 2 : 1);
    });
    root.getElementById('dot-lvl-1')?.addEventListener('click', () => this.setLvlPage(1));
    root.getElementById('dot-lvl-2')?.addEventListener('click', () => this.setLvlPage(2));

    // Hero Page Navigation
    const maxHeroPages = Math.ceil(Math.max(1, this._heroes.length) / 5);
    root.getElementById('btn-prev-hero-page')?.addEventListener('click', () => {
      this.setHeroPage(this._currentHeroPage > 1 ? this._currentHeroPage - 1 : maxHeroPages);
    });
    root.getElementById('btn-next-hero-page')?.addEventListener('click', () => {
      this.setHeroPage(this._currentHeroPage < maxHeroPages ? this._currentHeroPage + 1 : 1);
    });
    root.querySelectorAll('.hero-paged-dot').forEach(dot => {
      dot.addEventListener('click', () => this.setHeroPage(parseInt(dot.dataset.page)));
    });

    // Hero Selection Clicks
    root.querySelectorAll('.hero-pick-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const heroId = btn.dataset.hero;
        const hero = this._heroes.find(h => h.id === heroId);
        if (hero) this.selectHero(hero);
      });
    });

    // Level Selection Clicks
    root.querySelectorAll('.lvl-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const lvlId = btn.dataset.level;
        const all = this.getAllLevelsList();
        const lvl = all.find(l => l.id === lvlId);
        if (lvl) this.selectLevel(lvl);
      });
    });

    // Trick Action Clicks
    root.querySelectorAll('.trick-action').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const trick = btn.dataset.trick;
        this.triggerTrick(trick);
      });
    });

    // Matrix Sheet Triggers
    root.getElementById('btn-open-lvl-sheet')?.addEventListener('click', () => this.openLevelMatrix());
    root.getElementById('btn-open-hero-sheet')?.addEventListener('click', () => this.openHeroMatrix());
    root.getElementById('btn-hud-help')?.addEventListener('click', () => this.openHelp());
    root.getElementById('btn-hud-edit')?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('toggle-editor', { bubbles: true, composed: true }));
    });
    root.getElementById('btn-return-studio')?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('return-studio', { bubbles: true, composed: true }));
    });

    // Close Modals
    root.querySelectorAll('.close-modal-btn').forEach(b => b.addEventListener('click', () => this.closeModals()));
    root.querySelectorAll('.matrix-overlay, #help-overlay').forEach(modal => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this.closeModals();
      });
    });
    root.querySelectorAll('.sheet-drag-handle').forEach(h => h.addEventListener('click', () => this.closeModals()));
  }

  // --- Render HTML & Scoped CSS ---
  render() {
    const activeHero = this.getActiveHeroObj();
    const activeLvl = this.getActiveLevelObj();

    // Fallback heroes if empty
    const heroesList = (this._heroes && this._heroes.length) ? this._heroes : [
      { id: 'inky', name: 'Inky', icon: '🐙' },
      { id: 'mrmeow', name: 'MrMeow', icon: '🐈️' },
      { id: 'mrsmeow', name: 'MrsMeow', icon: '🐈‍⬛' },
      { id: 'ellie', name: 'Ellie', icon: '🐘' },
      { id: 'bunny', name: 'Bunny', icon: '🐇' },
      { id: 'eagle', name: 'Eagle', icon: '🦅' }
    ];

    // Fallback worlds if empty
    const worldsList = (this._worlds && this._worlds.length) ? this._worlds : [
      {
        number: 1,
        title: 'Toybox Playground',
        icon: '🌍',
        levels: [
          { id: 'Level 1-1', title: 'Playground', icon: '🐙', desc: 'Ground blocks, cushions & companion sandbox.' }
        ]
      }
    ];

    // Partition heroes into pages of 5
    const heroPages = [];
    for (let i = 0; i < heroesList.length; i += 5) {
      heroPages.push(heroesList.slice(i, i + 5));
    }

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          position: fixed;
          inset: 0;
          pointer-events: none;
          z-index: 1000;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          user-select: none;
          -webkit-user-select: none;
        }

        :host(.hidden) .morph-capsule {
          opacity: 0;
          pointer-events: none;
          transform: translateX(-50%) translateY(24px);
        }

        :host(.hidden) .matrix-overlay {
          display: none !important;
        }

        /* Glassmorphism Capsule Dock */
        .morph-capsule {
          position: absolute;
          bottom: 20px;
          left: 50%;
          transform: translateX(-50%);
          pointer-events: auto;
          background: rgba(15, 17, 26, 0.94);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          border: 1px solid rgba(255, 255, 255, 0.15);
          border-radius: 32px;
          padding: 5px 10px;
          display: flex;
          align-items: center;
          gap: 6px;
          box-shadow: 0 12px 35px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.1);
          transition: opacity 0.25s ease, transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), background 0.25s ease;
          min-height: 44px;
          box-sizing: border-box;
        }

        .morph-panel {
          display: none;
          align-items: center;
          gap: 6px;
          animation: slideIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        .morph-panel.active {
          display: flex;
        }

        @keyframes slideIn {
          from { opacity: 0; transform: translateY(4px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }

        /* Dock Buttons */
        .btn-item {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 12px;
          padding: 5px 9px;
          font-size: 11px;
          font-weight: 600;
          color: #e2e8f0;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          transition: all 0.15s ease;
          outline: none;
          text-decoration: none;
          white-space: nowrap;
        }

        .btn-item:hover {
          background: rgba(255, 255, 255, 0.14);
          transform: translateY(-1px);
          color: #ffffff;
        }

        .btn-item.active {
          background: rgba(59, 130, 246, 0.3);
          border-color: rgba(59, 130, 246, 0.55);
          color: #93c5fd;
          box-shadow: 0 0 12px rgba(59, 130, 246, 0.3);
        }

        .morph-back-btn {
          background: rgba(239, 68, 68, 0.15);
          border-color: rgba(239, 68, 68, 0.3);
          color: #fca5a5;
        }

        .morph-back-btn:hover {
          background: rgba(239, 68, 68, 0.3);
          color: #ffffff;
        }

        .divider {
          width: 1px;
          height: 16px;
          background: rgba(255, 255, 255, 0.14);
        }

        .key-cap {
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid rgba(255, 255, 255, 0.2);
          border-radius: 4px;
          padding: 1px 4px;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 9px;
          color: #f8fafc;
          font-weight: 700;
        }

        /* Paged Dots */
        .paged-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.25);
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .paged-dot.active {
          background: #3b82f6;
          transform: scale(1.3);
        }

        .lvl-page-view, .hero-page-view {
          display: none;
          align-items: center;
          gap: 4px;
        }
        .lvl-page-view.active, .hero-page-view.active {
          display: flex;
        }

        /* Modals & Matrix Sheets */
        .matrix-overlay {
          position: fixed;
          inset: 0;
          background: rgba(5, 7, 15, 0.72);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          z-index: 2000;
          display: none;
          justify-content: center;
          align-items: center;
          padding: 24px;
          pointer-events: auto;
          box-sizing: border-box;
        }

        .matrix-overlay.open {
          display: flex;
          animation: fadeIn 0.2s ease forwards;
        }

        .matrix-sheet {
          width: 600px;
          max-width: 95%;
          max-height: 78vh;
          background: rgba(18, 20, 32, 0.98);
          border: 1px solid rgba(255, 255, 255, 0.18);
          border-radius: 24px;
          padding: 22px;
          box-shadow: 0 25px 60px rgba(0, 0, 0, 0.85);
          color: #e2e8f0;
          display: flex;
          flex-direction: column;
          box-sizing: border-box;
          animation: modalPop 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        .sheet-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 14px;
          flex-shrink: 0;
        }
        .sheet-header h3 {
          margin: 0;
          font-size: 15px;
          font-weight: 800;
          color: #ffffff;
        }

        .close-modal-btn {
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.15);
          border-radius: 50%;
          width: 28px;
          height: 28px;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #cbd5e1;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .close-modal-btn:hover {
          background: rgba(255, 255, 255, 0.2);
          color: #fff;
        }

        .sheet-drag-handle {
          display: none;
          width: 36px;
          height: 4px;
          background: rgba(255, 255, 255, 0.3);
          border-radius: 2px;
          margin: 0 auto 10px auto;
          cursor: pointer;
        }

        /* Glass Scrollbars */
        .hero-matrix-grid, .level-matrix-container, .help-grid {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          padding-right: 6px;
          scroll-behavior: smooth;
          -webkit-overflow-scrolling: touch;
        }
        .hero-matrix-grid::-webkit-scrollbar,
        .level-matrix-container::-webkit-scrollbar,
        .help-grid::-webkit-scrollbar {
          width: 6px;
        }
        .hero-matrix-grid::-webkit-scrollbar-track,
        .level-matrix-container::-webkit-scrollbar-track,
        .help-grid::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.03);
          border-radius: 4px;
        }
        .hero-matrix-grid::-webkit-scrollbar-thumb,
        .level-matrix-container::-webkit-scrollbar-thumb,
        .help-grid::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.2);
          border-radius: 4px;
        }
        .hero-matrix-grid::-webkit-scrollbar-thumb:hover,
        .level-matrix-container::-webkit-scrollbar-thumb:hover,
        .help-grid::-webkit-scrollbar-thumb:hover {
          background: rgba(59, 130, 246, 0.6);
        }

        .hero-matrix-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
          gap: 10px;
        }

        .hero-matrix-card {
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 14px;
          padding: 10px 8px;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          cursor: pointer;
          transition: all 0.18s ease;
        }
        .hero-matrix-card:hover {
          background: rgba(59, 130, 246, 0.15);
          border-color: rgba(59, 130, 246, 0.4);
          transform: translateY(-2px);
        }
        .hero-matrix-card.active {
          background: rgba(59, 130, 246, 0.28);
          border-color: rgba(59, 130, 246, 0.6);
          box-shadow: 0 0 14px rgba(59, 130, 246, 0.35);
        }

        .hero-matrix-icon { font-size: 26px; margin-bottom: 4px; }
        .hero-matrix-name { font-size: 11px; font-weight: 700; color: #fff; }

        .level-world-group { margin-bottom: 14px; }
        .level-world-title {
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.8px;
          color: #38bdf8;
          margin-bottom: 8px;
        }
        .level-matrix-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
          gap: 8px;
        }
        .level-matrix-card {
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 12px;
          padding: 10px;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .level-matrix-card:hover {
          background: rgba(59, 130, 246, 0.18);
          border-color: rgba(59, 130, 246, 0.4);
        }
        .level-matrix-card.active {
          background: rgba(59, 130, 246, 0.28);
          border-color: rgba(59, 130, 246, 0.6);
        }
        .level-matrix-card-title {
          font-size: 11px;
          font-weight: 700;
          color: #fff;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .level-matrix-card-desc {
          font-size: 10px;
          color: #94a3b8;
          margin-top: 4px;
        }

        /* Help Sheet */
        .help-modal {
          width: 540px;
          max-width: 95%;
          max-height: 80vh;
          background: rgba(18, 20, 32, 0.98);
          border: 1px solid rgba(255, 255, 255, 0.18);
          border-radius: 24px;
          padding: 22px;
          color: #e2e8f0;
          box-shadow: 0 25px 60px rgba(0, 0, 0, 0.85);
          display: flex;
          flex-direction: column;
          box-sizing: border-box;
          animation: modalPop 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .help-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          font-size: 11px;
        }
        .help-category {
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 12px;
          padding: 10px 12px;
        }
        .help-category h4 {
          margin: 0 0 6px 0;
          font-size: 10px;
          text-transform: uppercase;
          color: #38bdf8;
        }
        .help-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 5px;
        }
        .help-row span { color: #94a3b8; }

        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes modalPop {
          from { opacity: 0; transform: scale(0.95) translateY(12px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes sheetSlideUp {
          from { opacity: 0; transform: translateY(100%); }
          to { opacity: 1; transform: translateY(0); }
        }

        /* Responsive Mobile Bottom Sheet */
        @media (max-width: 600px) {
          .morph-capsule {
            bottom: 12px;
            width: 96%;
            justify-content: center;
            padding: 4px 6px;
          }
          .matrix-overlay {
            align-items: flex-end;
            padding: 0;
          }
          .matrix-sheet, .help-modal {
            width: 100%;
            max-width: 100%;
            max-height: 82vh;
            border-bottom-left-radius: 0;
            border-bottom-right-radius: 0;
            border-top-left-radius: 24px;
            border-top-right-radius: 24px;
            padding: 16px 16px 24px 16px;
            animation: sheetSlideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          }
          .sheet-drag-handle { display: block; }
          .help-grid { grid-template-columns: 1fr; }
        }
      </style>

      <div class="morph-capsule" id="morph-capsule">
        <!-- Root Panel -->
        <div class="morph-panel active" id="morph-panel-root">
          <button class="btn-item" id="btn-return-studio" style="color: #60a5fa;" title="Return to Studio (V)">
            <span class="key-cap">V</span> 🧸 Studio
          </button>
          <div class="divider"></div>

          <!-- Quick Adjacent Level Stepper + Morph Trigger -->
          <div style="display: flex; align-items: center; gap: 2px;">
            <button class="btn-item" id="btn-quick-prev-lvl" title="Previous Level ([)" style="padding: 3px 6px;">◀</button>
            <button class="btn-item" id="morph-trigger-lvl" title="Select Stage Level">
              <span id="label-level-btn">${activeLvl.icon || '🐙'} ${activeLvl.id}</span>
              <span style="font-size:9px; opacity:0.6;">▼</span>
            </button>
            <button class="btn-item" id="btn-quick-next-lvl" title="Next Level (])" style="padding: 3px 6px;">▶</button>
          </div>
          <div class="divider"></div>

          <!-- Hero Trigger -->
          <button class="btn-item" id="morph-trigger-hero" title="Choose Character">
            <span id="label-hero-btn">${activeHero.icon || '🧸'} ${activeHero.name}</span>
            <span style="font-size:9px; opacity:0.6;">▼</span>
          </button>
          <div class="divider"></div>

          <!-- Tricks Trigger -->
          <button class="btn-item active" id="morph-trigger-tricks" title="Acrobatic Moves">
            <span>⚡ Tricks</span> <span style="font-size:9px; opacity:0.8;">▶</span>
          </button>
          <div class="divider"></div>

          <!-- Stage Actions -->
          <button class="btn-item" id="btn-hud-help" title="Active Controls (?)">
            <span class="key-cap">?</span> Help
          </button>
          <button class="btn-item" id="btn-hud-edit" title="Toggle Stage Editor (P)">
            <span class="key-cap">P</span> 🛠️
          </button>
        </div>

        <!-- Levels Sub-Bar Panel -->
        <div class="morph-panel" id="morph-panel-lvl">
          <button class="btn-item morph-back-btn" title="Return to Main Bar (Esc)">
            <span>◀ Back</span>
          </button>
          <div class="divider"></div>

          <!-- World Stepper -->
          <button class="btn-item" id="btn-prev-world" title="Previous World">◀</button>
          <button class="btn-item active" id="btn-world-title" style="font-weight:700;">
            ${worldsList[0]?.icon || '🌍'} World ${worldsList[0]?.number || 1}
          </button>
          <button class="btn-item" id="btn-next-world" title="Next World">▶</button>
          <div class="divider"></div>

          <!-- World Level Strips -->
          ${worldsList.map((w, wIdx) => {
            const wNum = w.number || (wIdx + 1);
            const lvls = w.levels || [];
            const p1 = lvls.slice(0, 3);
            const p2 = lvls.slice(3, 6);
            return `
              <div class="world-level-strip" data-world="${wNum}" style="display: ${wNum === this._currentWorld ? 'flex' : 'none'}; align-items: center; gap: 4px;">
                <div class="lvl-page-view active">
                  ${p1.map(l => `
                    <button class="btn-item lvl-btn ${l.id === this._activeLevelId ? 'active' : ''}" data-level="${l.id}">
                      ${l.icon || '🐙'} ${l.id.replace('Level ', '')}
                    </button>
                  `).join('')}
                </div>
                ${p2.length > 0 ? `
                  <div class="lvl-page-view">
                    ${p2.map(l => `
                      <button class="btn-item lvl-btn ${l.id === this._activeLevelId ? 'active' : ''}" data-level="${l.id}">
                        ${l.icon || '🐙'} ${l.id.replace('Level ', '')}
                      </button>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}

          <div class="divider"></div>

          <!-- Level Pagination Dots -->
          <div style="display: flex; align-items: center; gap: 4px;">
            <button class="btn-item" id="btn-prev-lvl-page" style="padding: 2px 6px;">◀</button>
            <div style="display: flex; gap: 4px;">
              <span class="paged-dot active" id="dot-lvl-1"></span>
              <span class="paged-dot" id="dot-lvl-2"></span>
            </div>
            <button class="btn-item" id="btn-next-lvl-page" style="padding: 2px 6px;">▶</button>
          </div>

          <div class="divider"></div>
          <button class="btn-item" id="btn-open-lvl-sheet" title="Open Full Matrix Sheet">⊞ Sheet</button>
        </div>

        <!-- Hero Sub-Bar Panel -->
        <div class="morph-panel" id="morph-panel-hero">
          <button class="btn-item morph-back-btn" title="Return to Main Bar (Esc)">
            <span>◀ Back</span>
          </button>
          <div class="divider"></div>

          <!-- Hero Paged Views -->
          ${heroPages.map((page, pIdx) => `
            <div class="hero-page-view ${pIdx === 0 ? 'active' : ''}" id="hero-page-${pIdx + 1}">
              ${page.map(h => `
                <button class="btn-item hero-pick-btn ${h.id === this._activeHeroId ? 'active' : ''}" data-hero="${h.id}">
                  ${h.icon || '🧸'} ${h.name}
                </button>
              `).join('')}
            </div>
          `).join('')}

          <div class="divider"></div>

          <!-- Hero Pagination Dots -->
          <div style="display: flex; align-items: center; gap: 4px;">
            <button class="btn-item" id="btn-prev-hero-page" style="padding: 2px 6px;">◀</button>
            <div style="display: flex; gap: 4px;">
              ${heroPages.map((_, pIdx) => `
                <span class="paged-dot hero-paged-dot ${pIdx === 0 ? 'active' : ''}" id="dot-hero-${pIdx + 1}" data-page="${pIdx + 1}"></span>
              `).join('')}
            </div>
            <button class="btn-item" id="btn-next-hero-page" style="padding: 2px 6px;">▶</button>
          </div>

          <div class="divider"></div>
          <button class="btn-item" id="btn-open-hero-sheet" title="Open Full Matrix Sheet">⊞ Sheet</button>
        </div>

        <!-- Tricks Sub-Bar Panel -->
        <div class="morph-panel" id="morph-panel-tricks">
          <button class="btn-item morph-back-btn" title="Return to Main Bar (Esc)">
            <span>◀ Back</span>
          </button>
          <div class="divider"></div>
          <button class="btn-item trick-action" data-trick="spin"><span class="key-cap">E</span> 🌀 Spin</button>
          <button class="btn-item trick-action" data-trick="flip"><span class="key-cap">F</span> 🤸 Front</button>
          <button class="btn-item trick-action" data-trick="backflip"><span class="key-cap">B</span> ✨ Back</button>
          <button class="btn-item trick-action" data-trick="slam"><span class="key-cap">S</span> 💥 Slam</button>
          <button class="btn-item trick-action" data-trick="stand"><span class="key-cap">Z</span> 🐾 Stand</button>
          <button class="btn-item trick-action" data-trick="waddle"><span class="key-cap">M</span> 🚶 Waddle</button>
          <button class="btn-item trick-action" data-trick="turntable"><span class="key-cap">T</span> 🔄 Turn</button>
          <div class="divider"></div>
          <button class="btn-item" id="morph-done-tricks" style="color: #34d399; font-weight: 700;">✓ Done</button>
        </div>
      </div>

      <!-- Hero Matrix Modal Sheet -->
      <div class="matrix-overlay" id="hero-matrix-modal">
        <div class="matrix-sheet">
          <div class="sheet-drag-handle"></div>
          <div class="sheet-header">
            <h3>🎭 Select Hero Character (${heroesList.length} Roster)</h3>
            <button class="close-modal-btn">✕</button>
          </div>
          <div class="hero-matrix-grid">
            ${heroesList.map(h => `
              <div class="hero-matrix-card hero-pick-btn ${h.id === this._activeHeroId ? 'active' : ''}" data-hero="${h.id}">
                <span class="hero-matrix-icon">${h.icon || '🧸'}</span>
                <span class="hero-matrix-name">${h.name}</span>
                ${h.id === this._activeHeroId ? '<span class="key-cap active-pill" style="margin-top:2px;">Active</span>' : ''}
              </div>
            `).join('')}
          </div>
          <div style="margin-top: 12px; font-size: 11px; color: #64748b; text-align: center; flex-shrink: 0;">
            Tap any hero to spawn instantly. Scroll smoothly or press <span class="key-cap">Esc</span> to dismiss.
          </div>
        </div>
      </div>

      <!-- Level Matrix Modal Sheet -->
      <div class="matrix-overlay" id="level-matrix-modal">
        <div class="matrix-sheet">
          <div class="sheet-drag-handle"></div>
          <div class="sheet-header">
            <h3>🗺️ Stage Level Select (${worldsList.length} Worlds)</h3>
            <button class="close-modal-btn">✕</button>
          </div>
          <div class="level-matrix-container">
            ${worldsList.map((w, wIdx) => `
              <div class="level-world-group">
                <div class="level-world-title">${w.icon || '🌍'} World ${w.number || (wIdx + 1)}: ${w.title}</div>
                <div class="level-matrix-grid">
                  ${(w.levels || []).map(l => `
                    <div class="level-matrix-card lvl-btn ${l.id === this._activeLevelId ? 'active' : ''}" data-level="${l.id}">
                      <div class="level-matrix-card-title">
                        <span>${l.icon || '🐙'} ${l.id}</span>
                        ${l.id === this._activeLevelId ? '<span class="key-cap active-pill">Active</span>' : ''}
                      </div>
                      <div class="level-matrix-card-desc">${l.desc || l.title || ''}</div>
                    </div>
                  `).join('')}
                </div>
              </div>
            `).join('')}
          </div>
          <div style="margin-top: 12px; font-size: 11px; color: #64748b; text-align: center; flex-shrink: 0;">
            Click any level to load into the 3D stage. Scroll smoothly or press <span class="key-cap">Esc</span> to dismiss.
          </div>
        </div>
      </div>

      <!-- Active Help Overlay Sheet -->
      <div class="matrix-overlay" id="help-overlay">
        <div class="help-modal">
          <div class="sheet-drag-handle"></div>
          <div class="sheet-header">
            <h3>🎮 Stage Controls & Acrobatic Guide</h3>
            <button class="close-modal-btn">✕</button>
          </div>
          <div class="help-grid">
            <div class="help-category">
              <h4>Locomotion & Jumping</h4>
              <div class="help-row"><span>Run Left / Right</span> <div><span class="key-cap">A</span> <span class="key-cap">D</span> / <span class="key-cap">←</span> <span class="key-cap">→</span></div></div>
              <div class="help-row"><span>Bounce Jump</span> <span class="key-cap">Space</span></div>
              <div class="help-row"><span>Toggle Waddle Run</span> <span class="key-cap">M</span></div>
            </div>
            <div class="help-category">
              <h4>Acrobatic Moves</h4>
              <div class="help-row"><span>Spin Pirouette</span> <div><span class="key-cap">E</span> / <span class="key-cap">↑</span></div></div>
              <div class="help-row"><span>Front Flip</span> <div><span class="key-cap">F</span> / <span class="key-cap">Q</span></div></div>
              <div class="help-row"><span>High Backflip</span> <div><span class="key-cap">B</span> / <span class="key-cap">⇧+F</span></div></div>
              <div class="help-row"><span>Ground Slam</span> <div><span class="key-cap">S</span> / <span class="key-cap">↓</span> / <span class="key-cap">X</span></div></div>
              <div class="help-row"><span>Stand on Hind Legs</span> <div><span class="key-cap">Z</span> / <span class="key-cap">K</span></div></div>
            </div>
            <div class="help-category">
              <h4>Level & Navigation</h4>
              <div class="help-row"><span>Quick Prev / Next Level</span> <div><span class="key-cap">[</span> <span class="key-cap">]</span></div></div>
              <div class="help-row"><span>Quick Select Hero</span> <div><span class="key-cap">1</span> - <span class="key-cap">9</span>, <span class="key-cap">0</span></div></div>
              <div class="help-row"><span>Return to Studio</span> <span class="key-cap">V</span></div>
            </div>
            <div class="help-category">
              <h4>Camera & Stage Tools</h4>
              <div class="help-row"><span>Pop-out Stage Editor</span> <span class="key-cap">P</span></div>
              <div class="help-row"><span>Auto Turntable</span> <span class="key-cap">T</span></div>
              <div class="help-row"><span>Reset Position</span> <span class="key-cap">R</span></div>
            </div>
          </div>
          <div style="margin-top: 14px; text-align: center; font-size: 11px; color: #64748b; flex-shrink: 0;">
            Press <span class="key-cap">?</span> or <span class="key-cap">Esc</span> anywhere to dismiss this sheet.
          </div>
        </div>
      </div>
    `;
  }
}

customElements.define('stage-hud', StageHudComponent);
