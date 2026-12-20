(function () {
  'use strict';

  const PLUGIN_ID = 'individual-o';
  const FIELD_KEY = 'individual_o_history_v1';
  const MARKER_TOLERANCE_SECONDS = 2;
  const ROOT_ID = 'individual-o-root';
  const nativeFetch = window.fetch.bind(window);
  const individualSortCache = new Map();
  let individualSortCounts = null;
  let individualSortCountsPromise = null;
  let individualSortActive = false;
  let individualSortButton = null;
  let individualSortButtonContainer = null;
  let individualSortInterceptorInstalled = false;
  let lastSceneId = null;
  let lastPerformerId = null;
  let observer = null;
  let scanQueued = false;
  const performerHistoryCache = new Map();
  const markerCounterCache = new Map();
  let markerCounterScanQueued = false;

  function individualOIconHTML(extraClass) {
    // Exact Stash native three-droplet path, scaled inside a thin white outline circle.
    return '<svg class="individual-o-icon' + (extraClass ? ' ' + extraClass : '') + '" viewBox="0 0 36 36" aria-hidden="true" focusable="false"><circle cx="18" cy="18" r="17" fill="none" stroke="currentColor" stroke-width="1.5"/><path fill="currentColor" transform="translate(5.5 5.5) scale(0.69)" d="M22.855.758L7.875 7.024l12.537 9.733c2.633 2.224 6.377 2.937 9.77 1.518c4.826-2.018 7.096-7.576 5.072-12.413C33.232 1.024 27.68-1.261 22.855.758zm-9.962 17.924L2.05 10.284L.137 23.529a7.993 7.993 0 0 0 2.958 7.803a8.001 8.001 0 0 0 9.798-12.65zm15.339 7.015l-8.156-4.69l-.033 9.223c-.088 2 .904 3.98 2.75 5.041a5.462 5.462 0 0 0 7.479-2.051c1.499-2.644.589-6.013-2.04-7.523z"/></svg>';
  }

  const gql = async (query, variables) => {
    const response = await nativeFetch('/graphql', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables })
    });
    if (!response.ok) throw new Error('Erreur HTTP GraphQL : ' + response.status);
    const payload = await response.json();
    if (payload.errors && payload.errors.length) {
      throw new Error(payload.errors.map(e => e.message).join('\n'));
    }
    return payload.data;
  };

  // Distinctions Yearly / Monthly : conservées dans la configuration serveur
  // du plugin pour éviter tout recalcul ou requête de classement sur les fiches.
  const PERFORMER_AWARDS_KEY = 'performer_awards_v1';
  let performerAwardsCache = null;
  let performerAwardsLoadPromise = null;
  let performerAwardsRenderToken = 0;

  async function loadPerformerAwards(force) {
    if (!force && performerAwardsCache !== null) return performerAwardsCache;
    if (!force && performerAwardsLoadPromise) return performerAwardsLoadPromise;
    performerAwardsLoadPromise = (async () => {
      const data = await gql(`{ configuration { plugins } }`);
      const plugins = data && data.configuration && data.configuration.plugins;
      const config = getIndividualOPluginConfig(plugins);
      const raw = config && config[PERFORMER_AWARDS_KEY];
      let awards = [];
      if (raw != null && raw !== '') {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!Array.isArray(parsed)) throw new Error('Le registre des distinctions est invalide.');
        awards = parsed.filter(item => item && item.performer_id != null &&
          (item.scope === 'year' || item.scope === 'month') &&
          Number(item.rank) >= 1 && Number(item.rank) <= 3 && typeof item.period === 'string');
      }
      performerAwardsCache = awards;
      return awards;
    })();
    try { return await performerAwardsLoadPromise; }
    finally { performerAwardsLoadPromise = null; }
  }

  async function savePerformerAwards(awards) {
    const data = await gql(`{ configuration { plugins } }`);
    const plugins = data && data.configuration && data.configuration.plugins;
    const current = getIndividualOPluginConfig(plugins);
    const config = current && typeof current === 'object' ? current : {};
    const merged = Object.assign({}, config, { [PERFORMER_AWARDS_KEY]: awards });
    await gql(`mutation IndividualOSavePerformerAwards($input: Map!) {
      configurePlugin(plugin_id: "IndividualO", input: $input)
    }`, { input: merged });
    const verify = await gql(`{ configuration { plugins } }`);
    const verifyPlugins = verify && verify.configuration && verify.configuration.plugins;
    const savedConfig = getIndividualOPluginConfig(verifyPlugins);
    const savedRaw = savedConfig && savedConfig[PERFORMER_AWARDS_KEY];
    let savedNormalized = null;
    try { savedNormalized = normalizeAwardRows(savedRaw); } catch (_) {}
    const expectedNormalized = normalizeAwardRows(awards);
    if (!savedNormalized || JSON.stringify(savedNormalized) !== JSON.stringify(expectedNormalized)) {
      throw new Error('Stash a accepté la commande, mais la relecture de la configuration ne retrouve pas les distinctions enregistrées. Vérifie la configuration du plugin et réessaie.');
    }
    performerAwardsCache = Array.isArray(savedRaw) ? savedRaw : JSON.parse(savedRaw);
    performerAwardsLoadPromise = null;
    return performerAwardsCache;
  }

  function awardPeriodLabel(item) {
    if (item.scope === 'year') return `Année ${item.period}`;
    const parts = item.period.split('-');
    const month = Number(parts[1]);
    const names = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
    return `${names[month - 1] || item.period} ${parts[0]}`;
  }

  function openPerformerAwards(performerId, awards) {
    closeModal();
    const mine = awards.filter(item => String(item.performer_id) === String(performerId));
    const yearly = mine.filter(item => item.scope === 'year').sort((a, b) => b.period.localeCompare(a.period) || Number(a.rank) - Number(b.rank));
    const monthly = mine.filter(item => item.scope === 'month').sort((a, b) => b.period.localeCompare(a.period) || Number(a.rank) - Number(b.rank));
    const medalFor = rank => Number(rank) === 1 ? '🥇' : Number(rank) === 2 ? '🥈' : '🥉';
    const rankLabel = rank => Number(rank) === 1 ? '1re place' : `${rank}e place`;

    const backdrop = document.createElement('div');
    backdrop.id = 'individual-o-modal-backdrop';
    backdrop.className = 'individual-o-backdrop';
    const modal = document.createElement('section');
    modal.className = 'individual-o-modal individual-o-awards-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Palmarès des distinctions Individual O');

    const header = document.createElement('header');
    header.className = 'individual-o-header';
    const heading = document.createElement('div');
    heading.innerHTML = '<div class="individual-o-kicker">INDIVIDUAL O</div><h2>Palmarès</h2>';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'individual-o-close';
    close.setAttribute('aria-label', 'Fermer');
    close.textContent = '×';
    header.append(heading, close);

    const content = document.createElement('div');
    content.className = 'individual-o-content';
    const summary = document.createElement('div');
    summary.className = 'individual-o-scene-title';
    summary.textContent = `${mine.length} distinction${mine.length > 1 ? 's' : ''} obtenue${mine.length > 1 ? 's' : ''}`;
    content.appendChild(summary);

    const addSection = (title, items, emptyLabel) => {
      const section = document.createElement('section');
      section.className = 'individual-o-award-detail-section';
      const h3 = document.createElement('h3');
      h3.textContent = title;
      section.appendChild(h3);
      if (!items.length) {
        const empty = document.createElement('p');
        empty.className = 'individual-o-empty';
        empty.textContent = emptyLabel;
        section.appendChild(empty);
      } else {
        items.forEach(item => {
          const row = document.createElement('div');
          row.className = 'individual-o-award-detail-row';
          const medal = document.createElement('span');
          medal.className = 'individual-o-award-detail-medal';
          medal.textContent = medalFor(item.rank);
          const info = document.createElement('div');
          info.className = 'individual-o-award-detail-info';
          const period = document.createElement('strong');
          period.textContent = awardPeriodLabel(item);
          const rank = document.createElement('span');
          rank.textContent = rankLabel(item.rank);
          info.append(period, rank);
          row.append(medal, info);
          section.appendChild(row);
        });
      }
      content.appendChild(section);
    };

    addSection('🏆 Classements annuels', yearly, 'Aucune distinction annuelle.');
    addSection('🗓️ Classements mensuels', monthly, 'Aucune distinction mensuelle.');
    modal.append(header, content);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
    close.addEventListener('click', closeModal);
    backdrop.addEventListener('click', event => { if (event.target === backdrop) closeModal(); });
    const onKeyDown = event => {
      if (event.key === 'Escape' && document.getElementById('individual-o-modal-backdrop') === backdrop) closeModal();
    };
    document.addEventListener('keydown', onKeyDown, { once: true });
  }

  function renderPerformerAwards(performerId) {
    const token = ++performerAwardsRenderToken;
    const host = findPerformerCounterHost();
    if (!host) return;

    loadPerformerAwards(false).then(awards => {
      if (token !== performerAwardsRenderToken || !host.isConnected || currentPerformerId() !== performerId) return;
      const mine = awards.filter(item => String(item.performer_id) === String(performerId));
      const signature = JSON.stringify(mine.map(item => ({
        scope: item.scope, period: item.period, rank: Number(item.rank)
      })).sort((a, b) => a.scope.localeCompare(b.scope) || a.period.localeCompare(b.period) || a.rank - b.rank));
      let wrap = host.querySelector('.individual-o-performer-awards');

      if (!mine.length) {
        if (wrap) wrap.remove();
        return;
      }

      if (!wrap) {
        wrap = document.createElement('span');
        wrap.className = 'individual-o-performer-awards';
        wrap.setAttribute('aria-label', 'Distinctions Individual O');
      }
      if (wrap.dataset.signature === signature && wrap.querySelector('button')) {
        const counter = host.querySelector('#individual-o-performer-counter');
        if (counter && counter.nextElementSibling !== wrap) counter.after(wrap);
        return;
      }

      wrap.replaceChildren();
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'individual-o-awards-launcher';
      button.innerHTML = '<span class="individual-o-awards-launcher-icon" aria-hidden="true">🏅</span><strong>' + mine.length + '</strong>';
      button.title = 'Consulter toutes les distinctions annuelles et mensuelles';
      button.setAttribute('aria-label', `Consulter les ${mine.length} distinctions Individual O`);
      button.addEventListener('click', () => openPerformerAwards(performerId, awards));
      wrap.appendChild(button);
      wrap.dataset.signature = signature;
      const counter = host.querySelector('#individual-o-performer-counter');
      if (counter) counter.after(wrap);
      else host.appendChild(wrap);
    }).catch(error => console.warn('[Individual O] Impossible de charger les distinctions du performer.', error));
  }

  // Stash identifies a plugin by the basename of its YAML file. This plugin's
  // manifest is IndividualO.yml, so its settings live under configuration.plugins.IndividualO.
  const SETTINGS_PLUGIN_ID = 'IndividualO';

  function getIndividualOPluginConfig(plugins) {
    if (!plugins || typeof plugins !== 'object') return {};
    // Selon la version de Stash, la clé exposée dans configuration.plugins
    // peut reprendre le nom du fichier YAML ou son identifiant normalisé.
    return plugins[SETTINGS_PLUGIN_ID] || plugins[PLUGIN_ID] || {};
  }

  function normalizeAwardRows(value) {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!Array.isArray(parsed)) return null;
    return parsed.map(item => ({
      performer_id: String(item.performer_id),
      performer_name: String(item.performer_name || ''),
      scope: String(item.scope),
      period: String(item.period),
      rank: Number(item.rank)
    })).sort((a, b) =>
      a.scope.localeCompare(b.scope) ||
      a.period.localeCompare(b.period) ||
      a.rank - b.rank ||
      a.performer_id.localeCompare(b.performer_id)
    );
  }
  const SIDEBAR_ACTIONS_SETTING = 'hideSidebarActions';
  const CLASSIC_SCENE_SYNC_SETTING = 'syncClassicSceneO';
  const CLASSIC_IMAGE_SYNC_SETTING = 'syncClassicImageO';
  const HIDE_INDIVIDUAL_COUNTERS_SETTING = 'hideIndividualCounters';
  const HIDE_HISTORY_MARKER_COUNTERS_SETTING = 'hideHistoryMarkerCounters';
  const HIDE_CLASSIC_PERFORMER_COUNTERS_SETTING = 'hideClassicPerformerCounters';
  const PROMPT_MARKER_CREATION_SETTING = 'promptMarkerCreation';
  const NEW_MARKER_TITLE_SETTING = 'newMarkerTitle';
  const NEW_MARKER_PRIMARY_TAG_SETTING = 'newMarkerPrimaryTag';
  const MARKER_SELECTION_MODE_SETTING = 'markerSelectionMode';
  const SELECT_ALL_PERFORMERS_BY_DEFAULT_SETTING = 'selectAllPerformersByDefault';
  const DEFAULT_MARKER_SELECTION_MODE = 'tag';

  const DEFAULT_ON_SETTINGS = [
    PROMPT_MARKER_CREATION_SETTING,
    CLASSIC_IMAGE_SYNC_SETTING,
    CLASSIC_SCENE_SYNC_SETTING
  ];
  let defaultSettingsInitializationPromise = null;

  async function initializeDefaultOnSettings() {
    if (defaultSettingsInitializationPromise) return defaultSettingsInitializationPromise;
    defaultSettingsInitializationPromise = (async () => {
      try {
        const data = await gql(`{ configuration { plugins } }`);
        const plugins = data && data.configuration && data.configuration.plugins;
        const existing = plugins && plugins[SETTINGS_PLUGIN_ID];
        const config = existing && typeof existing === 'object' ? existing : {};
        const merged = Object.assign({}, config);
        let changed = false;

        DEFAULT_ON_SETTINGS.forEach((key) => {
          // Only initialize settings that have never been saved. Explicit user
          // choices (including false) must survive every plugin update.
          if (!Object.prototype.hasOwnProperty.call(config, key)) {
            merged[key] = true;
            changed = true;
          }
        });

        // The marker picker defaults to tag filtering. This keeps the list
        // focused while allowing markers to keep any native title.
        if (!Object.prototype.hasOwnProperty.call(config, MARKER_SELECTION_MODE_SETTING)) {
          merged[MARKER_SELECTION_MODE_SETTING] = DEFAULT_MARKER_SELECTION_MODE;
          changed = true;
        }

        if (changed) {
          await gql(`mutation IndividualOInitializeDefaultSettings($input: Map!) {
            configurePlugin(plugin_id: "IndividualO", input: $input)
          }`, { input: merged });
          console.info('[Individual O] Default settings initialized.');
        }
      } catch (error) {
        console.warn('[Individual O] Unable to initialize default settings; existing settings were left unchanged.', error);
      }
    })();
    return defaultSettingsInitializationPromise;
  }
  let markerCreationPromptEnabled = false;
  let newMarkerTitle = '';
  let newMarkerPrimaryTag = '';
  let markerSelectionMode = DEFAULT_MARKER_SELECTION_MODE;
  let selectAllPerformersByDefault = false;
  let markerSettingsReadAt = 0;
  let markerSettingsPromise = null;

  async function loadMarkerSettings(force) {
    if (!force && Date.now() - markerSettingsReadAt < 1500) return;
    if (markerSettingsPromise) return markerSettingsPromise;
    markerSettingsPromise = (async () => {
      try {
        const data = await gql(`{ configuration { plugins } }`);
        const plugins = data && data.configuration && data.configuration.plugins;
        const rawConfig = plugins && plugins[SETTINGS_PLUGIN_ID];
        const config = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
        const promptValue = config[PROMPT_MARKER_CREATION_SETTING];
        // The switch is OFF until the user explicitly enables it. This matches
        // Stash's empty/false first-install setting state.
        markerCreationPromptEnabled = promptValue === true || promptValue === 1 || String(promptValue).toLowerCase() === 'true' || String(promptValue) === '1';
        const createTitle = String(config[NEW_MARKER_TITLE_SETTING] ?? '').trim();
        const primaryTag = String(config[NEW_MARKER_PRIMARY_TAG_SETTING] ?? '').trim();
        const selectionMode = String(config[MARKER_SELECTION_MODE_SETTING] ?? DEFAULT_MARKER_SELECTION_MODE).trim().toLowerCase();
        newMarkerTitle = createTitle;
        newMarkerPrimaryTag = primaryTag;
        markerSelectionMode = ['title', 'tag', 'all'].includes(selectionMode) ? selectionMode : DEFAULT_MARKER_SELECTION_MODE;
        const selectAllValue = config[SELECT_ALL_PERFORMERS_BY_DEFAULT_SETTING];
        selectAllPerformersByDefault = selectAllValue === true || selectAllValue === 1 || String(selectAllValue).toLowerCase() === 'true' || String(selectAllValue) === '1';
      } catch (error) {
        // Fail safely: do not offer marker creation when settings cannot be read.
        console.warn('[Individual O] Lecture des paramètres de marqueurs impossible ; création automatique désactivée.', error);
        markerCreationPromptEnabled = false;
        newMarkerTitle = '';
        newMarkerPrimaryTag = '';
        markerSelectionMode = DEFAULT_MARKER_SELECTION_MODE;
        selectAllPerformersByDefault = false;
      }
      markerSettingsReadAt = Date.now();
    })();
    try { await markerSettingsPromise; }
    finally { markerSettingsPromise = null; }
  }
  let sidebarActionsHidden = false;
  let sidebarActionsSettingReadAt = 0;
  let sidebarActionsSettingPromise = null;

  async function areSidebarActionsVisible() {
    // A short cache avoids an extra GraphQL request for every render while
    // allowing Reload UI to pick up a changed setting immediately.
    if (Date.now() - sidebarActionsSettingReadAt < 1500) return !sidebarActionsHidden;
    if (sidebarActionsSettingPromise) return sidebarActionsSettingPromise;
    sidebarActionsSettingPromise = (async () => {
      try {
        const data = await gql(`{ configuration { plugins } }`);
        const plugins = data && data.configuration && data.configuration.plugins;
        const config = plugins && plugins[SETTINGS_PLUGIN_ID];
        const value = config && config[SIDEBAR_ACTIONS_SETTING];
        sidebarActionsHidden = value === true || value === 1 || String(value).toLowerCase() === 'true' || String(value) === '1';
        sidebarActionsSettingReadAt = Date.now();
      } catch (error) {
        // Fail open: a settings read failure must never hide existing controls.
        console.warn('[Individual O] Lecture du paramètre hideSidebarActions impossible ; boutons affichés.', error);
        sidebarActionsHidden = false;
        sidebarActionsSettingReadAt = Date.now();
      }
      return !sidebarActionsHidden;
    })();
    try { return await sidebarActionsSettingPromise; }
    finally { sidebarActionsSettingPromise = null; }
  }

  let classicSceneSyncEnabled = false;
  let classicSceneSyncSettingReadAt = 0;
  let classicSceneSyncSettingPromise = null;

  async function isClassicSceneSyncEnabled() {
    if (Date.now() - classicSceneSyncSettingReadAt < 1500) return classicSceneSyncEnabled;
    if (classicSceneSyncSettingPromise) return classicSceneSyncSettingPromise;
    classicSceneSyncSettingPromise = (async () => {
      try {
        const data = await gql(`{ configuration { plugins } }`);
        const plugins = data && data.configuration && data.configuration.plugins;
        const config = plugins && plugins[SETTINGS_PLUGIN_ID];
        const value = config && config[CLASSIC_SCENE_SYNC_SETTING];
        // An unset BOOLEAN setting is displayed as OFF by Stash. Match that
        // visible state instead of silently enabling synchronization in JS.
        classicSceneSyncEnabled = value === true || value === 1 || String(value).toLowerCase() === 'true' || String(value) === '1';
        classicSceneSyncSettingReadAt = Date.now();
      } catch (error) {
        // Fail closed: if the setting cannot be read, do not perform a native
        // scene O increment that the user may have explicitly disabled.
        console.warn('[Individual O] Lecture du paramètre syncClassicSceneO impossible ; synchronisation désactivée.', error);
        classicSceneSyncEnabled = false;
        classicSceneSyncSettingReadAt = Date.now();
      }
      return classicSceneSyncEnabled;
    })();
    try { return await classicSceneSyncSettingPromise; }
    finally { classicSceneSyncSettingPromise = null; }
  }

  let individualCountersHidden = false;
  let individualCountersSettingReadAt = 0;
  let individualCountersSettingPromise = null;

  async function areIndividualCountersVisible() {
    if (Date.now() - individualCountersSettingReadAt < 1500) return !individualCountersHidden;
    if (individualCountersSettingPromise) return individualCountersSettingPromise;
    individualCountersSettingPromise = (async () => {
      try {
        const data = await gql(`{ configuration { plugins } }`);
        const plugins = data && data.configuration && data.configuration.plugins;
        const config = plugins && plugins[SETTINGS_PLUGIN_ID];
        const value = config && config[HIDE_INDIVIDUAL_COUNTERS_SETTING];
        // The setting is inverted so its OFF/default state preserves today's visible counters.
        individualCountersHidden = value === true || value === 1 || String(value).toLowerCase() === 'true' || String(value) === '1';
        individualCountersSettingReadAt = Date.now();
      } catch (error) {
        console.warn('[Individual O] Lecture du paramètre hideIndividualCounters impossible ; compteurs affichés.', error);
        individualCountersHidden = false;
        individualCountersSettingReadAt = Date.now();
      }
      return !individualCountersHidden;
    })();
    try { return await individualCountersSettingPromise; }
    finally { individualCountersSettingPromise = null; }
  }

  let historyMarkerCountersHidden = false;
  let historyMarkerCountersSettingReadAt = 0;
  let historyMarkerCountersSettingPromise = null;

  async function areHistoryMarkerCountersVisible() {
    if (Date.now() - historyMarkerCountersSettingReadAt < 1500) return !historyMarkerCountersHidden;
    if (historyMarkerCountersSettingPromise) return historyMarkerCountersSettingPromise;
    historyMarkerCountersSettingPromise = (async () => {
      try {
        const data = await gql(`{ configuration { plugins } }`);
        const plugins = data && data.configuration && data.configuration.plugins;
        const config = plugins && plugins[SETTINGS_PLUGIN_ID];
        const value = config && config[HIDE_HISTORY_MARKER_COUNTERS_SETTING];
        historyMarkerCountersHidden = value === true || value === 1 || String(value).toLowerCase() === 'true' || String(value) === '1';
        historyMarkerCountersSettingReadAt = Date.now();
      } catch (error) {
        console.warn('[Individual O] Lecture du paramètre hideHistoryMarkerCounters impossible ; compteurs affichés.', error);
        historyMarkerCountersHidden = false;
        historyMarkerCountersSettingReadAt = Date.now();
      }
      return !historyMarkerCountersHidden;
    })();
    try { return await historyMarkerCountersSettingPromise; }
    finally { historyMarkerCountersSettingPromise = null; }
  }

  let classicPerformerCountersHidden = false;
  let classicPerformerCountersSettingReadAt = 0;
  let classicPerformerCountersSettingPromise = null;

  async function areClassicPerformerCountersVisible() {
    if (Date.now() - classicPerformerCountersSettingReadAt < 1500) return !classicPerformerCountersHidden;
    if (classicPerformerCountersSettingPromise) return classicPerformerCountersSettingPromise;
    classicPerformerCountersSettingPromise = (async () => {
      try {
        const data = await gql(`{ configuration { plugins } }`);
        const plugins = data && data.configuration && data.configuration.plugins;
        const config = plugins && plugins[SETTINGS_PLUGIN_ID];
        const value = config && config[HIDE_CLASSIC_PERFORMER_COUNTERS_SETTING];
        classicPerformerCountersHidden = value === true || value === 1 || String(value).toLowerCase() === 'true' || String(value) === '1';
        classicPerformerCountersSettingReadAt = Date.now();
      } catch (error) {
        console.warn('[Individual O] Lecture du paramètre hideClassicPerformerCounters impossible ; compteurs classiques affichés.', error);
        classicPerformerCountersHidden = false;
        classicPerformerCountersSettingReadAt = Date.now();
      }
      return !classicPerformerCountersHidden;
    })();
    try { return await classicPerformerCountersSettingPromise; }
    finally { classicPerformerCountersSettingPromise = null; }
  }

  function applyClassicPerformerCounterVisibility(visible) {
    const selectors = '.performer-card .card-popovers svg path, #performer-page .quality-group svg path';
    document.querySelectorAll(selectors).forEach(path => {
      // Individual O intentionally reuses Stash's three-droplet path inside
      // a white circle. Exclude our own counters before matching the native glyph.
      if (path.closest('.individual-o-card-pill, #individual-o-performer-counter')) return;
      const d = (path.getAttribute('d') || '').trim();
      // Match Stash's native three-droplet O glyph, not the eye or other counters.
      if (!d.startsWith('M22.855.758L7.875')) return;
      const control = path.closest('.count-button') || path.closest('button') || path.closest('a');
      if (!control) return;
      control.classList.toggle('individual-o-native-o-counter-hidden', !visible);
    });
  }

  let classicImageSyncEnabled = false;
  let classicImageSyncSettingReadAt = 0;
  let classicImageSyncSettingPromise = null;

  async function isClassicImageSyncEnabled() {
    if (Date.now() - classicImageSyncSettingReadAt < 1500) return classicImageSyncEnabled;
    if (classicImageSyncSettingPromise) return classicImageSyncSettingPromise;
    classicImageSyncSettingPromise = (async () => {
      try {
        const data = await gql(`{ configuration { plugins } }`);
        const plugins = data && data.configuration && data.configuration.plugins;
        const config = plugins && plugins[SETTINGS_PLUGIN_ID];
        const value = config && config[CLASSIC_IMAGE_SYNC_SETTING];
        // Match Stash's visible OFF state when the BOOLEAN setting is unset.
        classicImageSyncEnabled = value === true || value === 1 || String(value).toLowerCase() === 'true' || String(value) === '1';
        classicImageSyncSettingReadAt = Date.now();
      } catch (error) {
        console.warn('[Individual O] Lecture du paramètre syncClassicImageO impossible ; synchronisation désactivée.', error);
        classicImageSyncEnabled = false;
        classicImageSyncSettingReadAt = Date.now();
      }
      return classicImageSyncEnabled;
    })();
    try { return await classicImageSyncSettingPromise; }
    finally { classicImageSyncSettingPromise = null; }
  }

  function invalidateIndividualSortCache() {
    individualSortCache.clear();
    individualMarkerSortCache.clear();
    individualSortCounts = null;
    individualSortCountsPromise = null;
    globalHistoryCache = null;
  }

  function individualSortFilterKey(request) {
    return JSON.stringify({
      q: (request.variables && request.variables.filter && request.variables.filter.q) || '',
      performer_filter: request.variables && request.variables.performer_filter || {},
      performer_ids: request.variables && request.variables.performer_ids || null
    });
  }

  async function fetchFindPerformersPayload(input, init, request, page, pageSize) {
    const nextRequest = Object.assign({}, request, {
      variables: Object.assign({}, request.variables, {
        filter: Object.assign({}, request.variables && request.variables.filter, {
          page, per_page: pageSize, sort: 'name', direction: 'ASC'
        })
      })
    });
    const response = await nativeFetch(input, Object.assign({}, init, {
      body: JSON.stringify(nextRequest)
    }));
    const payload = await response.json();
    if (!response.ok) throw new Error('Erreur HTTP lors du chargement des performeurs : ' + response.status);
    if (payload.errors && payload.errors.length) {
      throw new Error(payload.errors.map(error => error.message).join('\n'));
    }
    return payload;
  }

  async function loadAllFilteredPerformers(input, init, request) {
    const key = individualSortFilterKey(request);
    const cached = individualSortCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;

    const promise = (async () => {
      // 200 performeurs par page : environ 28 requêtes pour une bibliothèque de 5 525.
      const pageSize = 200;
      const first = await fetchFindPerformersPayload(input, init, request, 1, pageSize);
      const result = first && first.data && first.data.findPerformers;
      if (!result) throw new Error('Réponse FindPerformers invalide.');
      const total = Number(result.count) || 0;
      const performers = (result.performers || []).slice();
      const pageCount = Math.ceil(total / pageSize);
      const remainingPages = [];
      for (let page = 2; page <= pageCount; page++) remainingPages.push(page);
      // Limite la concurrence pour éviter de saturer l'instance Stash.
      for (let offset = 0; offset < remainingPages.length; offset += 5) {
        const batch = remainingPages.slice(offset, offset + 5);
        const payloads = await Promise.all(batch.map(page =>
          fetchFindPerformersPayload(input, init, request, page, pageSize)
        ));
        payloads.forEach(payload => {
          const data = payload && payload.data && payload.data.findPerformers;
          if (data && Array.isArray(data.performers)) performers.push(...data.performers);
        });
      }
      return { count: total, performers, basePayload: first };
    })();

    individualSortCache.set(key, { promise, expiresAt: Date.now() + 60000 });
    try {
      return await promise;
    } catch (error) {
      individualSortCache.delete(key);
      throw error;
    }
  }

  async function getIndividualSortCounts() {
    if (individualSortCounts) return individualSortCounts;
    if (individualSortCountsPromise) return individualSortCountsPromise;

    individualSortCountsPromise = (async () => {
      const first = await gql(`query IndividualOSortSceneCount {
        findScenes(filter: { per_page: 1, page: 1 }) { count }
      }`);
      const total = Number(first && first.findScenes && first.findScenes.count) || 0;
      const pageSize = 500;
      const pageCount = Math.ceil(total / pageSize);
      const counts = new Map();

      async function loadPage(page) {
        return gql(`query IndividualOSortScenePage($page: Int!, $perPage: Int!) {
          findScenes(filter: { per_page: $perPage, page: $page }) {
            scenes {
              custom_fields
              performers { id }
            }
          }
        }`, { page, perPage: pageSize });
      }

      // Les pages sont indépendantes : quatre requêtes simultanées réduisent
      // le temps d'attente sans envoyer une rafale excessive à Stash.
      const concurrency = 4;
      for (let offset = 1; offset <= pageCount; offset += concurrency) {
        const batch = [];
        for (let page = offset; page < Math.min(offset + concurrency, pageCount + 1); page++) {
          batch.push(loadPage(page));
        }
        const results = await Promise.all(batch);
        results.forEach(data => {
          const scenes = (data && data.findScenes && data.findScenes.scenes) || [];
          scenes.forEach(scene => {
            const raw = scene.custom_fields && scene.custom_fields[FIELD_KEY];
            if (!raw) return;
            let entries;
            try { entries = JSON.parse(raw); } catch (_) { return; }
            if (!Array.isArray(entries)) return;
            entries.forEach(entry => {
              (Array.isArray(entry.performer_ids) ? entry.performer_ids : []).forEach(id => {
                const key = String(id);
                counts.set(key, (counts.get(key) || 0) + 1);
              });
            });
          });
        });
      }

      // Les images contribuent au compteur des performers via le même index
      // local que l'historique Images. On ne parcourt jamais toute la bibliothèque.
      // Seules les images ayant déjà au moins un O individuel sont interrogées.
      const indexedImageIds = await readIndividualImageIndex();
      const imageBatchSize = 4;
      for (let offset = 0; offset < indexedImageIds.length; offset += imageBatchSize) {
        const batch = indexedImageIds.slice(offset, offset + imageBatchSize);
        const results = await Promise.all(batch.map(async imageId => {
          try {
            return await loadImage(imageId);
          } catch (imageError) {
            // Une erreur de lecture (réseau, GraphQL, timeout ou image temporairement
            // inaccessible) ne prouve pas que l'image a été supprimée. Ne jamais
            // retirer son identifiant de l'index sur la seule base d'un échec de lecture.
            console.warn('[Individual O] Impossible de charger temporairement une image indexée pour le tri des performers ; son identifiant est conservé :', imageId, imageError);
            return null;
          }
        }));
        results.forEach(result => {
          if (!result || !Array.isArray(result.history)) return;
          result.history.forEach(entry => {
            (Array.isArray(entry.performer_ids) ? entry.performer_ids : []).forEach(id => {
              const key = String(id);
              counts.set(key, (counts.get(key) || 0) + 1);
            });
          });
        });
      }

      individualSortCounts = counts;
      return counts;
    })();

    try {
      return await individualSortCountsPromise;
    } catch (error) {
      individualSortCountsPromise = null;
      throw error;
    }
  }

  async function handleIndividualPerformersSort(input, init, request) {
    const requestedFilter = request.variables.filter || {};
    const page = Math.max(1, Number(requestedFilter.page) || 1);
    const perPage = Math.max(1, Number(requestedFilter.per_page) || 40);
    const direction = String(requestedFilter.direction || 'DESC').toUpperCase();
    const all = await loadAllFilteredPerformers(input, init, request);
    const counts = await getIndividualSortCounts();
    // Comme pour le tri des marqueurs, ne conserver que les performeurs
    // ayant au moins une attribution d'O individuel (scène ou image).
    const eligiblePerformers = all.performers.filter(performer =>
      (counts.get(String(performer.id)) || 0) > 0
    );
    eligiblePerformers.sort((a, b) => {
      const countA = counts.get(String(a.id)) || 0;
      const countB = counts.get(String(b.id)) || 0;
      if (countA !== countB) return direction === 'ASC' ? countA - countB : countB - countA;
      return String(a.name || '').localeCompare(String(b.name || ''), 'fr', { sensitivity: 'base' });
    });

    const start = (page - 1) * perPage;
    const payload = JSON.parse(JSON.stringify(all.basePayload));
    if (!payload.data || !payload.data.findPerformers) throw new Error('Réponse FindPerformers invalide.');
    payload.data.findPerformers.count = eligiblePerformers.length;
    payload.data.findPerformers.performers = eligiblePerformers.slice(start, start + perPage);
    return payload;
  }


  // Protect Individual O history from Stash's scene editor. The editor can
  // submit a stale/full custom_fields object after the plugin has saved a new
  // history value. Before forwarding such a sceneUpdate, merge the latest
  // persisted Individual O field into the editor's custom_fields payload.
  async function preserveIndividualHistoryOnSceneUpdate(request) {
    const query = String(request && request.query || '');
    const variables = request && request.variables;
    const updateInput = variables && variables.input;
    if (!/\bsceneUpdate\s*\(/i.test(query) || !updateInput || updateInput.id == null) {
      return { modified: false };
    }
    if (!Object.prototype.hasOwnProperty.call(updateInput, 'custom_fields')) {
      return { modified: false };
    }

    const sceneId = String(updateInput.id);
    const response = await nativeFetch('/graphql', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query IndividualOPreserveSceneHistory($id: ID!) {
          findScene(id: $id) { id custom_fields }
        }`,
        variables: { id: sceneId }
      })
    });
    if (!response.ok) {
      throw new Error('Lecture de protection impossible (HTTP ' + response.status + ').');
    }
    const payload = await response.json();
    if (payload.errors && payload.errors.length) {
      throw new Error(payload.errors.map(error => error.message).join('\n'));
    }
    const scene = payload.data && payload.data.findScene;
    if (!scene) throw new Error('Scène #' + sceneId + ' introuvable pendant la protection de son historique.');

    const storedHistory = scene.custom_fields && scene.custom_fields[FIELD_KEY];
    if (typeof storedHistory !== 'string' || !storedHistory) {
      return { modified: false };
    }

    let customFields = updateInput.custom_fields;
    if (!customFields || typeof customFields !== 'object' || Array.isArray(customFields)) {
      customFields = {};
      updateInput.custom_fields = customFields;
    }

    let merged = false;
    ['full', 'partial'].forEach(mode => {
      if (Object.prototype.hasOwnProperty.call(customFields, mode)) {
        if (!customFields[mode] || typeof customFields[mode] !== 'object' || Array.isArray(customFields[mode])) {
          customFields[mode] = {};
        }
        customFields[mode][FIELD_KEY] = storedHistory;
        merged = true;
      }
    });
    if (!merged) {
      customFields.partial = Object.assign({}, customFields.partial || {}, {
        [FIELD_KEY]: storedHistory
      });
    }

    console.debug('[Individual O] Historique préservé pendant la modification de la scène #' + sceneId + '.');
    return { modified: true };
  }

  function installIndividualSortInterceptor() {
    if (individualSortInterceptorInstalled) return;
    individualSortInterceptorInstalled = true;
    window.fetch = async function (...args) {
      const input = args[0];
      const init = args[1] || {};
      const body = init.body;
      if (typeof body === 'string') {
        try {
          const request = JSON.parse(body);

          // Stash's scene editor may send a stale custom_fields snapshot. Merge
          // the latest database value before the sceneUpdate reaches Stash.
          if (/\bsceneUpdate\s*\(/i.test(String(request.query || '')) &&
              request.variables && request.variables.input &&
              Object.prototype.hasOwnProperty.call(request.variables.input, 'custom_fields')) {
            try {
              const protection = await preserveIndividualHistoryOnSceneUpdate(request);
              if (protection.modified) {
                args[1] = Object.assign({}, init, { body: JSON.stringify(request) });
              }
            } catch (error) {
              console.error('[Individual O] Modification de scène bloquée pour protéger l’historique individuel :', error);
              return new Response(JSON.stringify({
                errors: [{ message: 'Individual O a empêché cette modification de scène, car il n’a pas pu vérifier la sauvegarde de son historique. Réessaie ; aucun historique n’a été supprimé.' }]
              }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }
          }

          const path = window.location.pathname;
          const isMarkerListRoute = /^\/(?:scenes\/markers|markers|tags\/\d+\/markers)(?:\/|$)/i.test(path);
          const isPerformerListRoute = /^\/performers\/?$/i.test(path);
          if (isMarkerListRoute && request.operationName === 'FindSceneMarkers' && request.variables && request.variables.filter) {
            individualMarkerSortActive = request.variables.filter.sort === 'individual_marker_o_count';
            if (individualMarkerSortActive) {
              try {
                const payload = await handleIndividualMarkersSort(input, init, request);
                return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
              } catch (error) {
                console.error('[Individual O] Échec du tri des marqueurs :', error);
                const fallback = Object.assign({}, request, { variables: Object.assign({}, request.variables, {
                  filter: Object.assign({}, request.variables.filter, { sort: 'scene_id' })
                }) });
                return nativeFetch(input, Object.assign({}, init, { body: JSON.stringify(fallback) }));
              }
            }
          }
          if (isPerformerListRoute && request.operationName === 'FindPerformers' && request.variables && request.variables.filter) {
            const sort = request.variables.filter.sort;
            individualSortActive = sort === 'individual_o_count';
            if (!individualSortActive) { individualSortButton = null; individualSortButtonContainer = null; }
            if (individualSortActive) {
              try {
                const payload = await handleIndividualPerformersSort(input, init, request);
                return new Response(JSON.stringify(payload), {
                  status: 200,
                  headers: { 'Content-Type': 'application/json' }
                });
              } catch (error) {
                console.error('[Individual O] Échec du tri des performeurs :', error);
                const fallback = Object.assign({}, request, {
                  variables: Object.assign({}, request.variables, {
                    filter: Object.assign({}, request.variables.filter, { sort: 'name' })
                  })
                });
                return nativeFetch(input, Object.assign({}, init, { body: JSON.stringify(fallback) }));
              }
            }
          }
        } catch (error) {
          // Les autres requêtes GraphQL restent inchangées.
        }
      }
      return nativeFetch.apply(this, args);
    };
  }

  function getReactSelectHandler(element) {
    const key = Object.keys(element).find(name => name.startsWith('__reactFiber$'));
    let fiber = key ? element[key] : null;
    for (let i = 0; fiber && i < 7; i++, fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (props && typeof props.onSelect === 'function') return props.onSelect;
    }
    return null;
  }

  function syncIndividualSortLabel() {
    if (!individualSortActive) return;
    // Le bouton natif peut être recréé par React après setSortBy().
    // On conserve donc son conteneur stable (input-group-prepend), pas seulement
    // la référence du bouton qui peut devenir obsolète.
    let button = individualSortButtonContainer && individualSortButtonContainer.isConnected
      ? individualSortButtonContainer.querySelector('button.dropdown-toggle')
      : null;
    if (!button && individualSortButton && individualSortButton.isConnected) {
      button = individualSortButton;
    }
    if (!button) {
      // Le libellé peut être entièrement effacé par le rendu React.
      // Le contrôle de tri est le bouton dropdown-toggle du groupe de tri
      // (input-group-prepend) ; ne pas dépendre de son texte pour le retrouver.
      const candidates = Array.from(
        document.querySelectorAll('.input-group-prepend button.dropdown-toggle')
      );
      button = candidates.find(node => {
        const group = node.parentElement && node.parentElement.parentElement;
        return group && (
          group.querySelector('.dropdown-menu [data-value="o_counter"]') ||
          group.querySelector('.dropdown-menu [data-value="individual_o_count"]')
        );
      }) || candidates[0] || null;
    }
    if (button) {
      individualSortButton = button;
      individualSortButtonContainer = button.parentElement;
      if (button.textContent.trim() !== (ioIsFrench ? 'O individuels' : 'Individual O Count')) button.textContent = ioIsFrench ? 'O individuels' : 'Individual O Count';
    }
  }

  function installPerformerSortOption() {
    if (!/^\/performers\/?$/i.test(window.location.pathname)) {
      document.querySelectorAll('[data-value="individual_o_count"]').forEach(node => node.remove());
      return;
    }
    const nativeItem = Array.from(document.querySelectorAll('.dropdown-menu .dropdown-item'))
      .find(node => node.dataset.value === 'o_counter');
    if (!nativeItem || nativeItem.parentElement.querySelector('[data-value="individual_o_count"]')) return;
    const option = nativeItem.cloneNode(true);
    option.dataset.value = 'individual_o_count';
    option.textContent = ioIsFrench ? 'Nombre d’O individuel' : 'Individual O Count';
    option.classList.remove('bg-secondary', 'text-white');
    if (individualSortActive) option.classList.add('bg-secondary', 'text-white');
    option.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      const select = getReactSelectHandler(nativeItem);
      if (select) {
        individualSortButton = Array.from(document.querySelectorAll('.input-group-prepend button.dropdown-toggle'))
          .find(node => /Nombre d'O|O individuels/.test(node.textContent || '')) || individualSortButton;
        if (individualSortButton) individualSortButtonContainer = individualSortButton.parentElement;
        individualSortActive = true;
        select('individual_o_count');
        // React peut rendre le bouton après le callback onSelect : plusieurs
        // passages courts couvrent le rendu sans ajouter d'élément à l'interface.
        window.setTimeout(syncIndividualSortLabel, 0);
        window.setTimeout(syncIndividualSortLabel, 50);
        window.setTimeout(syncIndividualSortLabel, 150);
      } else {
        console.error('[Individual O] Impossible de récupérer le gestionnaire du menu de tri natif.');
      }
    });
    nativeItem.insertAdjacentElement('afterend', option);
  }


  const individualMarkerSortCache = new Map();
  let individualMarkerSortActive = false;

  async function loadAllFilteredMarkers(input, init, request) {
    const key = JSON.stringify({
      q: request.variables.filter.q || '',
      scene_marker_filter: request.variables.scene_marker_filter || {}
    });
    const cached = individualMarkerSortCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;
    const promise = (async () => {
      const pageSize = 200;
      async function loadPage(page) {
        const nextRequest = Object.assign({}, request, {
          variables: Object.assign({}, request.variables, {
            filter: Object.assign({}, request.variables.filter, {
              page, per_page: pageSize, sort: 'scene_id', direction: 'ASC'
            })
          })
        });
        const response = await nativeFetch(input, Object.assign({}, init, {
          body: JSON.stringify(nextRequest)
        }));
        const payload = await response.json();
        if (!response.ok) throw new Error('Erreur HTTP lors du chargement des marqueurs.');
        if (payload.errors && payload.errors.length) throw new Error(payload.errors.map(e => e.message).join('\\n'));
        return payload;
      }
      const first = await loadPage(1);
      const result = first?.data?.findSceneMarkers;
      if (!result) throw new Error('Réponse FindSceneMarkers invalide.');
      const all = (result.scene_markers || []).slice();
      const pages = Math.ceil((Number(result.count) || 0) / pageSize);
      for (let offset = 2; offset <= pages; offset += 5) {
        const batch = [];
        for (let page = offset; page < Math.min(offset + 5, pages + 1); page++) batch.push(loadPage(page));
        const payloads = await Promise.all(batch);
        payloads.forEach(p => all.push(...(p?.data?.findSceneMarkers?.scene_markers || [])));
      }
      return { count: Number(result.count) || 0, markers: all, basePayload: first };
    })();
    individualMarkerSortCache.set(key, { promise, expiresAt: Date.now() + 60000 });
    try { return await promise; } catch (e) { individualMarkerSortCache.delete(key); throw e; }
  }

  async function handleIndividualMarkersSort(input, init, request) {
    const f = request.variables.filter || {};
    const page = Math.max(1, Number(f.page) || 1);
    const perPage = Math.max(1, Number(f.per_page) || 20);
    const direction = String(f.direction || 'DESC').toUpperCase();
    const all = await loadAllFilteredMarkers(input, init, request);
    const history = await fetchAllIndividualHistory(false);
    const counts = new Map();
    history.forEach(entry => {
      if (!entry.marker_id) return;
      const id = String(entry.marker_id);
      counts.set(id, (counts.get(id) || 0) + 1);
    });
    // En mode O individuels, exclure les marqueurs sans aucune entrée associée.
    const eligibleMarkers = all.markers.filter(marker => (counts.get(String(marker.id)) || 0) >= 1);
    eligibleMarkers.sort((a, b) => {
      const ca = counts.get(String(a.id)) || 0;
      const cb = counts.get(String(b.id)) || 0;
      if (ca !== cb) return direction === 'ASC' ? ca - cb : cb - ca;
      return String(a.title || '').localeCompare(String(b.title || ''), 'fr', { sensitivity: 'base' });
    });
    const payload = JSON.parse(JSON.stringify(all.basePayload));
    payload.data.findSceneMarkers.count = eligibleMarkers.length;
    payload.data.findSceneMarkers.scene_markers = eligibleMarkers.slice((page - 1) * perPage, page * perPage);
    return payload;
  }

  function installMarkerSortOption() {
    if (!/^\/(?:scenes\/markers|markers|tags\/\d+\/markers)(?:\/|$)/i.test(window.location.pathname)) {
      document.querySelectorAll('[data-value="individual_marker_o_count"]').forEach(node => node.remove());
      return;
    }
    const nativeItem = Array.from(document.querySelectorAll('.dropdown-menu .dropdown-item'))
      .find(node => node.dataset.value === 'scene_id');
    if (!nativeItem || nativeItem.parentElement.querySelector('[data-value="individual_marker_o_count"]')) return;
    const option = nativeItem.cloneNode(true);
    option.dataset.value = 'individual_marker_o_count';
    option.textContent = ioIsFrench ? 'Nombre d’O individuel' : 'Individual O Count';
    option.classList.remove('bg-secondary', 'text-white');
    if (individualMarkerSortActive) option.classList.add('bg-secondary', 'text-white');
    option.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      const select = getReactSelectHandler(nativeItem);
      if (!select) return;
      individualMarkerSortActive = true;
      select('individual_marker_o_count');
      const update = () => {
        const button = nativeItem.closest('.dropdown')?.querySelector('button.dropdown-toggle')
          || document.querySelector('.input-group-prepend button.dropdown-toggle');
        if (button) button.textContent = 'O individuels';
      };
      window.setTimeout(update, 0);
      window.setTimeout(update, 50);
      window.setTimeout(update, 150);
    });
    nativeItem.insertAdjacentElement('afterend', option);
  }

  const escapeHTML = value => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function currentSceneId() {
    const match = window.location.pathname.match(/\/scenes\/(\d+)(?:\/|$)/i);
    return match ? match[1] : null;
  }

  function getStashVideoPlayer() {
    // Stash v0.31.1 uses Video.js with the stable player id "VideoJsPlayer".
    // Video.js attaches its Player instance to both the wrapper and tech element.
    const host = document.getElementById('VideoJsPlayer') || document.querySelector('.video-js');
    const player = (host && host.player) || (host && host.querySelector('video') && host.querySelector('video').player);
    if (player && typeof player.currentTime === 'function' && !(typeof player.isDisposed === 'function' && player.isDisposed())) {
      return player;
    }
    return null;
  }

  function currentPlaybackTime() {
    // Read the same clock as Stash's Video.js player, not the raw HTML media element.
    const player = getStashVideoPlayer();
    if (player) {
      const time = Number(player.currentTime());
      if (Number.isFinite(time)) return Math.max(0, time);
    }
    // Fallback for non-standard/external player layouts.
    const videos = Array.from(document.querySelectorAll('video'));
    const video = videos.find(node => {
      const rect = node.getBoundingClientRect();
      return node.readyState > 0 && rect.width > 0 && rect.height > 0;
    }) || videos.find(node => node.readyState > 0);
    if (!video || !Number.isFinite(video.currentTime)) return null;
    return Math.max(0, video.currentTime);
  }

  function captureCurrentVideoFrame() {
    const player = getStashVideoPlayer();
    let video = player && typeof player.el === 'function' ? player.el().querySelector('video') : null;
    if (!video) {
      const videos = Array.from(document.querySelectorAll('video'));
      video = videos.find(node => {
        const rect = node.getBoundingClientRect();
        return node.readyState >= 2 && rect.width > 0 && rect.height > 0;
      }) || videos.find(node => node.readyState >= 2);
    }
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      throw new Error(ioIsFrench
        ? 'Impossible de capturer l’image actuelle : la vidéo n’est pas prête.'
        : 'Unable to capture the current frame: the video is not ready.');
    }
    const maxWidth = 640;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas indisponible.');
    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.72);
    } catch (error) {
      throw new Error(ioIsFrench
        ? 'La capture vidéo a échoué. Vérifie que la vidéo est accessible.'
        : 'Video capture failed. Check that the video is accessible.');
    }
  }

  function formatTimestamp(seconds) {
    if (seconds == null || !Number.isFinite(Number(seconds))) return '';
    const total = Math.floor(Math.max(0, Number(seconds)));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = value => String(value).padStart(2, '0');
    return hours > 0 ? pad(hours) + ':' + pad(minutes) + ':' + pad(secs) : pad(minutes) + ':' + pad(secs);
  }

  function parseTimestamp(value) {
    if (!value || !/^\d{1,2}:\d{2}(?::\d{2})?$/.test(value.trim())) return null;
    const parts = value.trim().split(':').map(Number);
    if (parts.some(part => !Number.isFinite(part)) || parts[parts.length - 1] > 59 || parts[parts.length - 2] > 59) return null;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return parts[0] * 60 + parts[1];
  }

  function seekToTimestamp(seconds) {
    const target = Number(seconds);
    if (!Number.isFinite(target) || target < 0) return;
    const player = getStashVideoPlayer();
    if (player) {
      try {
        // Use Video.js' API so its timeline, marker overlay and playback state stay in sync.
        // Video.js also queues the seek if the media tech is not ready yet.
        player.currentTime(target);
        return;
      } catch (error) {
        console.warn('[Individual O] Video.js seek failed; trying native fallback.', error);
      }
    }
    const videos = Array.from(document.querySelectorAll('video'));
    const video = videos.find(node => {
      const rect = node.getBoundingClientRect();
      return node.readyState > 0 && rect.width > 0 && rect.height > 0;
    }) || videos.find(node => node.readyState > 0);
    if (!video) {
      window.alert('Lecteur vidéo introuvable sur cette page.');
      return;
    }
    try { video.currentTime = target; }
    catch (error) { window.alert('Impossible de repositionner la vidéo : ' + error.message); }
  }

  function currentImageId() {
    const match = window.location.pathname.match(/\/images\/(\d+)(?:\/|$)/i);
    return match ? match[1] : null;
  }

  function currentPerformerId() {
    const match = window.location.pathname.match(/\/performers\/(\d+)(?:\/|$)/i);
    return match ? match[1] : null;
  }

  function ensureRoot() {
    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = ROOT_ID;
    }
    return root;
  }

  // Keep the full-width launcher only inside the plugin's dedicated sidebar tab.
  // Determine the active tab from the actual Tab.Pane state, never its translated label.
  function placeLauncher(root) {
    const panel = document.querySelector('.scene-tabs');
    if (!panel) return false;
    const pane = panel.querySelector('#individual-o-scene-sidebar-history');
    const tabPane = pane && pane.closest('.tab-pane');
    const isIndividualTab = !!(
      pane && tabPane &&
      (tabPane.classList.contains('active') || tabPane.classList.contains('show')) &&
      tabPane.getAttribute('aria-hidden') !== 'true'
    );
    if (!isIndividualTab) {
      root.remove();
      return false;
    }
    if (root.parentElement !== pane) pane.insertBefore(root, pane.firstChild);
    return true;
  }

  function ensureSceneHeaderLauncher(sceneId) {
    const toolbar = document.querySelector('.scene-toolbar');
    const existing = document.getElementById('individual-o-header-launcher');
    if (!toolbar) {
      if (existing) existing.remove();
      return;
    }

    // Keep the launcher as a direct child of the toolbar. This makes the
    // operation idempotent with the document-wide MutationObserver: inserting
    // it inside the dropdown would trigger repeated remove/insert cycles.
    if (existing && existing.dataset.sceneId === String(sceneId) && existing.parentElement === toolbar) return;
    if (existing) existing.remove();

    const overflowButton = toolbar.querySelector('button.dropdown-toggle');
    const overflowGroup = overflowButton && (
      overflowButton.closest('.scene-toolbar-group') || overflowButton.closest('.dropdown')
    );

    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'individual-o-header-launcher';
    button.className = 'individual-o-header-launcher minimal btn btn-secondary';
    button.dataset.sceneId = String(sceneId);
    button.innerHTML = individualOIconHTML('individual-o-launcher-icon');
    button.title = 'Enregistrer un O individuel';
    button.setAttribute('aria-label', 'Enregistrer un O individuel');
    button.addEventListener('click', () => openManager(sceneId));

    if (overflowGroup && overflowGroup.parentElement === toolbar) {
      toolbar.insertBefore(button, overflowGroup);
    } else {
      // Safe fallback: append to the toolbar, never inside a React-owned menu.
      toolbar.appendChild(button);
    }
  }

  function removeRoot() {
    const root = document.getElementById(ROOT_ID);
    if (root) root.remove();
  }

  function removeMarkerCounterBadges() {
    document.querySelectorAll('.individual-o-marker-count').forEach(node => node.remove());
  }

  function parseDisplayedMarkerTime(value) {
    const text = String(value || '').trim();
    const match = text.match(/(?:^|\s)(\d{1,2}:\d{2}(?::\d{2})?)(?:\s|$)/);
    return match ? parseTimestamp(match[1]) : null;
  }

  function getMediaURL(node) {
    if (!node) return '';
    const candidates = [node.currentSrc, node.src, node.getAttribute && node.getAttribute('src')];
    if (node.querySelectorAll) {
      node.querySelectorAll('source[src]').forEach(source => candidates.push(source.src, source.getAttribute('src')));
    }
    return candidates.find(value => typeof value === 'string' && value.includes('/scene/')) || '';
  }

  function markerIdFromPreviewURL(value) {
    if (!value) return null;
    // Stash marker preview streams use /scene/{sceneId}/scene_marker/{markerId}/stream.
    const match = String(value).match(/\/scene\/(\d+)\/scene_marker\/(\d+)\/(?:stream|preview|screenshot)(?:[/?#]|$)/i);
    return match ? { sceneId: match[1], markerId: match[2] } : null;
  }

  function scanMarkerPreviewCounters(scene, counts, showCounters) {
    if (!scene || !Array.isArray(scene.scene_markers)) return;
    if (!showCounters) {
      document.querySelectorAll('.individual-o-marker-preview-host').forEach(host => {
        if (host.dataset.individualOMarkerSceneId !== String(scene.id)) return;
        host.querySelector(':scope > .individual-o-marker-preview-count')?.remove();
        host.classList.remove('individual-o-marker-preview-host');
        delete host.dataset.individualOMarkerSceneId;
      });
      return;
    }
    const markersById = new Map(scene.scene_markers.map(marker => [String(marker.id), marker]));
    const sceneKey = String(scene.id);
    const desiredHosts = new Set();
    const mediaNodes = Array.from(document.querySelectorAll('video, img'));

    mediaNodes.forEach(media => {
      const match = markerIdFromPreviewURL(getMediaURL(media));
      if (!match || String(match.sceneId) !== sceneKey) return;
      const marker = markersById.get(String(match.markerId));
      if (!marker || !markerMatchesSelection(marker)) return;

      const host = media.closest('.wall-item, .marker-card, .scene-marker-card, .scene-marker-preview, .marker-preview, [class*="marker-card"]') || media.parentElement;
      if (!host) return;
      desiredHosts.add(host);
      host.classList.add('individual-o-marker-preview-host');
      host.dataset.individualOMarkerSceneId = sceneKey;

      const count = counts.get(String(marker.id)) || 0;
      let badge = host.querySelector(':scope > .individual-o-marker-preview-count');
      if (!count) {
        if (badge) badge.remove();
        if (!host.querySelector(':scope > .individual-o-marker-preview-count')) {
          host.classList.remove('individual-o-marker-preview-host');
          delete host.dataset.individualOMarkerSceneId;
        }
        return;
      }

      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'individual-o-marker-preview-count';
        host.appendChild(badge);
      }
      const label = String(count);
      if (badge.querySelector('strong')?.textContent !== label) badge.innerHTML = individualOIconHTML() + '<strong>' + label + '</strong>';
      badge.title = count + ' attribution(s) O individuel associée(s) à ce marqueur';
      badge.setAttribute('aria-label', badge.title);
    });

    // Clean only this scene's hosts. This allows multiple scenes to be scanned
    // together on Stash's global Markers page without removing one another's badges.
    document.querySelectorAll('.individual-o-marker-preview-host').forEach(host => {
      if (host.dataset.individualOMarkerSceneId !== sceneKey || desiredHosts.has(host)) return;
      const badge = host.querySelector(':scope > .individual-o-marker-preview-count');
      if (badge) badge.remove();
      host.classList.remove('individual-o-marker-preview-host');
      delete host.dataset.individualOMarkerSceneId;
    });
  }

  async function getCachedSceneMarkerCounts(sceneId, force) {
    let cached = markerCounterCache.get(String(sceneId));
    if (force || !cached || cached.expiresAt <= Date.now()) {
      const promise = loadScene(sceneId).then(({ scene, history }) => {
        const counts = new Map();
        history.forEach(entry => {
          if (!entry.marker_id) return;
          const markerId = String(entry.marker_id);
          // Un historique représente un O, quel que soit le nombre de performeurs associés.
          counts.set(markerId, (counts.get(markerId) || 0) + 1);
        });
        return { scene, counts };
      });
      cached = { promise, expiresAt: Date.now() + 15000 };
      markerCounterCache.set(String(sceneId), cached);
    }
    return cached.promise;
  }


  async function scanSceneMarkerCounters(sceneId, force) {
    try {
      await loadMarkerSettings();
      const { scene, counts } = await getCachedSceneMarkerCounts(sceneId, force);
      if (currentSceneId() !== String(sceneId)) return;

      const showCounters = await areHistoryMarkerCountersVisible();
      // Preview badge is placed on the marker card thumbnail, never on the player timeline.
      scanMarkerPreviewCounters(scene, counts, showCounters);

      // Counter beside the marker title in the left marker panel.
      const panel = document.querySelector('.scene-markers-panel');
      if (!panel) return;
      const rows = Array.from(panel.querySelectorAll('.primary-card-body > div')).filter(row => row.querySelector('.row'));
      if (!showCounters) {
        panel.querySelectorAll('.individual-o-marker-count').forEach(node => node.remove());
        return;
      }
      rows.forEach(row => {
        const existingBadge = row.querySelector('.individual-o-marker-count');
        const timeNode = row.querySelector('.d-flex > div');
        const displayedTime = timeNode ? parseDisplayedMarkerTime(timeNode.textContent) : null;
        const marker = (scene.scene_markers || []).find(item =>
          markerMatchesSelection(item) && Number.isFinite(Number(item.seconds)) &&
          (displayedTime == null || Math.abs(Number(item.seconds) - displayedTime) < 1)
        );
        if (!marker) {
          if (existingBadge) existingBadge.remove();
          return;
        }
        const count = counts.get(String(marker.id)) || 0;
        if (!count) {
          if (existingBadge) existingBadge.remove();
          return;
        }
        const label = String(count);
        if (existingBadge) {
          if (existingBadge.querySelector('strong')?.textContent !== label) existingBadge.innerHTML = individualOIconHTML() + '<strong>' + label + '</strong>';
          existingBadge.title = count + ' attribution(s) O individuel associée(s) à ce marqueur';
          return;
        }
        const badge = document.createElement('span');
        badge.className = 'individual-o-marker-count';
        badge.innerHTML = individualOIconHTML() + '<strong>' + label + '</strong>';
        badge.title = count + ' attribution(s) O individuel associée(s) à ce marqueur';
        const rowButton = row.querySelector('.row button');
        if (rowButton) rowButton.insertAdjacentElement('afterend', badge);
      });
    } catch (error) {
      console.error('[Individual O] Impossible de compter les O associés aux marqueurs.', error);
    }
  }

  async function scanGlobalMarkerCounters(force) {
    // The global /markers page contains previews from multiple scenes. Their
    // preview URLs carry both the scene ID and marker ID, so scan only scenes
    // represented in the currently rendered grid/list.
    const sceneIds = new Set();
    document.querySelectorAll('video, img').forEach(media => {
      const match = markerIdFromPreviewURL(getMediaURL(media));
      if (match) sceneIds.add(String(match.sceneId));
    });

    if (!sceneIds.size) {
      // Do not leave stale badges when switching to a marker view with no
      // generated preview currently rendered.
      document.querySelectorAll('.individual-o-marker-preview-host').forEach(host => {
        host.querySelector(':scope > .individual-o-marker-preview-count')?.remove();
        host.classList.remove('individual-o-marker-preview-host');
        delete host.dataset.individualOMarkerSceneId;
      });
      return;
    }

    await loadMarkerSettings();
    const showCounters = await areHistoryMarkerCountersVisible();
    await Promise.all(Array.from(sceneIds).map(async sceneId => {
      try {
        const { scene, counts } = await getCachedSceneMarkerCounts(sceneId, !!force);
        scanMarkerPreviewCounters(scene, counts, showCounters);
      } catch (error) {
        console.error('[Individual O] Impossible de charger les compteurs des marqueurs de la scène ' + sceneId, error);
      }
    }));
  }

  function scheduleMarkerCounterScan(force) {
    if (markerCounterScanQueued) return;
    markerCounterScanQueued = true;
    Promise.resolve().then(() => {
      markerCounterScanQueued = false;
      const sceneId = currentSceneId();
      const isGlobalMarkersPage = /^\/(?:scenes\/markers|markers|tags\/\d+\/markers)(?:\/|$)/i.test(window.location.pathname);
      if (sceneId) {
        scanSceneMarkerCounters(sceneId, !!force);
      } else if (isGlobalMarkersPage) {
        scanGlobalMarkerCounters(!!force);
      } else {
        removeMarkerCounterBadges();
        // Preserve the badges rendered by the performer's own Individual O tab.
        document.querySelectorAll('.individual-o-timeline-count, .individual-o-marker-preview-count').forEach(node => {
          if (!node.closest('#individual-o-performer-history-tab')) node.remove();
        });
        document.querySelectorAll('.individual-o-marker-preview-host').forEach(node => {
          if (node.closest('#individual-o-performer-history-tab')) return;
          node.classList.remove('individual-o-marker-preview-host');
          delete node.dataset.individualOMarkerSceneId;
        });
      }
    });
  }

  function scheduleScan() {
    registerGlobalHistoryRoute();
    registerIndividualOSceneTabPatch();

    installGlobalHistoryLauncher();
    installPerformerSortOption();
    installMarkerSortOption();
    syncIndividualSortLabel();
    if (scanQueued) return;
    scanQueued = true;
    Promise.resolve().then(() => {
      scanQueued = false;
      scanPerformerCards();
      areClassicPerformerCountersVisible().then(applyClassicPerformerCounterVisibility);
      scheduleMarkerCounterScan(false);
      const sceneId = currentSceneId();
      const imageId = currentImageId();
      const performerId = currentPerformerId();
      if (sceneId) {
        lastPerformerId = null;
        removePerformerCounter();
        renderSceneSidebarIndividualHistory(sceneId, false);
        ensureSceneHeaderLauncher(sceneId);
        const existingRoot = document.getElementById(ROOT_ID);
        if (sceneId === lastSceneId && existingRoot) {
          placeLauncher(existingRoot);
          return;
        }
        lastSceneId = sceneId;
        renderLauncher(sceneId);
        return;
      }
      lastSceneId = null;
      removeRoot();
      const headerLauncher = document.getElementById('individual-o-header-launcher');
      if (headerLauncher) headerLauncher.remove();
      if (imageId) {
        lastPerformerId = null; removePerformerCounter();
        ensureImageIndividualOTab();
        renderImageSidebarIndividualHistory(imageId, false);
        ensureImageHeaderLauncher(imageId);
        return;
      }
      const imageLauncher = document.getElementById('individual-o-image-header-launcher');
      if (imageLauncher) imageLauncher.remove();
      if (performerId) {
        ensurePerformerIndividualOTab();
        if (performerId === lastPerformerId && document.getElementById('individual-o-performer-counter')) {
          renderPerformerAwards(performerId);
          renderPerformerIndividualHistoryTab(performerId, false);
          return;
        }
        lastPerformerId = performerId;
        renderPerformerCounter(performerId);
        renderPerformerAwards(performerId);
        renderPerformerIndividualHistoryTab(performerId, false);
      } else {
        lastPerformerId = null;
        removePerformerCounter();
      }
    });
  }



  let sidebarSceneHistoryRequest = null;

  function findNativeSceneOHistory() {
    return document.querySelector('.o-history');
  }

  function updateNativeSceneApolloCache(sceneId, mutationResult) {
    const client = window.__individualOApolloClient;
    if (!client || !client.cache || !mutationResult) return false;

    try {
      const cacheId = client.cache.identify({ __typename: 'Scene', id: String(sceneId) });
      if (!cacheId) return false;

      // Stash v0.31.1 stores the scene toolbar counter and native O history
      // on the normalized Scene object. Updating these fields broadcasts the
      // change to the existing ScenePage query without reloading the page.
      client.cache.modify({
        id: cacheId,
        fields: {
          o_counter() {
            return Number(mutationResult.count) || 0;
          },
          o_history() {
            return Array.isArray(mutationResult.history) ? mutationResult.history : [];
          }
        }
      });
      return true;
    } catch (error) {
      console.warn('[Individual O] Impossible de mettre à jour le cache Apollo natif :', error);
      return false;
    }
  }

  function updateNativeImageApolloCache(imageId, newCount) {
    const client = window.__individualOApolloClient;
    if (!client || !client.cache || newCount == null) return false;
    try {
      const cacheId = client.cache.identify({ __typename: 'Image', id: String(imageId) });
      if (!cacheId) return false;
      client.cache.modify({
        id: cacheId,
        fields: {
          o_counter() {
            return Number(newCount) || 0;
          }
        }
      });
      return true;
    } catch (error) {
      console.warn('[Individual O] Impossible de mettre à jour le cache Apollo natif de l’image :', error);
      return false;
    }
  }

  function updateNativePerformerApolloCache(performerIds) {
    const client = window.__individualOApolloClient;
    if (!client || !client.cache) return false;
    let updated = false;
    try {
      (performerIds || []).forEach(performerId => {
        const cacheId = client.cache.identify({ __typename: 'Performer', id: String(performerId) });
        if (!cacheId) return;
        const result = client.cache.modify({
          id: cacheId,
          fields: {
            o_counter(existing = 0) {
              return (Number(existing) || 0) + 1;
            }
          }
        });
        if (result) updated = true;
      });
      return updated;
    } catch (error) {
      console.warn('[Individual O] Impossible de mettre à jour les compteurs natifs des performeurs :', error);
      return false;
    }
  }

  function registerIndividualOSceneTabPatch() {
    const api = window.PluginApi;
    if (!api || !api.React || !api.patch || !api.libraries || !api.libraries.Bootstrap || !api.libraries.Apollo) return false;
    const React = api.React;
    const Apollo = api.libraries.Apollo;
    const useApolloClient = Apollo && Apollo.useApolloClient;
    // The bridge is optional: if a Stash build does not expose this hook,
    // keep the plugin's tab and all existing functionality intact.
    const IndividualOApolloBridge = typeof useApolloClient === 'function'
      ? function IndividualOApolloBridge() {
          const client = useApolloClient();
          React.useEffect(() => {
            window.__individualOApolloClient = client;
            window.__individualOApolloBridgeReady = true;
            return () => {
              if (window.__individualOApolloClient === client) {
                delete window.__individualOApolloClient;
                delete window.__individualOApolloBridgeReady;
              }
            };
          }, [client]);
          return null;
        }
      : function IndividualOApolloBridgeUnavailable() { return null; };

    const Bootstrap = api.libraries.Bootstrap;
    const Nav = Bootstrap.Nav;
    const Tab = Bootstrap.Tab;
    if (!Nav || !Nav.Item || !Nav.Link || !Tab || !Tab.Pane) return false;

    // PatchContainerComponent receives its children as props. Use `before`
    // to extend that children list, leaving Stash's own React tree intact.
    if (!window.__individualOSceneTabPatchRegisteredV2) {
      api.patch.before('ScenePage.Tabs', (props) => {
        const children = React.Children.toArray(props.children);
        if (children.some(child => child && child.key === 'individual-o-scene-tab')) return [props];
        const tabItem = React.createElement(
          Nav.Item,
          { key: 'individual-o-scene-tab' },
          React.createElement(
            Nav.Link,
            { eventKey: 'individual-o-history-panel' },
            'O individuel'
          )
        );
        return [Object.assign({}, props, { children: children.concat(tabItem) })];
      });

      api.patch.before('ScenePage.TabContent', (props) => {
        const children = React.Children.toArray(props.children);
        if (children.some(child => child && child.key === 'individual-o-scene-tab-pane')) return [props];
        const pane = React.createElement(
          Tab.Pane,
          { eventKey: 'individual-o-history-panel', key: 'individual-o-scene-tab-pane' },
          React.createElement(React.Fragment, null,
            React.createElement(IndividualOApolloBridge),
            React.createElement('div', {
              id: 'individual-o-scene-sidebar-history',
              className: 'individual-o-scene-sidebar-history'
            })
          )
        );
        return [Object.assign({}, props, { children: children.concat(pane) })];
      });
      window.__individualOSceneTabPatchRegisteredV2 = true;
    }

    // Stash v0.31.1 exposes ImageDetailPanel as a patchable component.
    // Mount the Apollo bridge there (not DetailImage, which is not the image
    // detail panel extension point) while preserving the original panel.
    if (!window.__individualOImageApolloBridgeRegisteredV3) {
      api.patch.after('ImageDetailPanel', (...patchArgs) => {
        // patch.after receives every original render argument followed by the
        // rendered React node. ImageDetailPanel has more than one render arg;
        // never assume the rendered node is the second argument.
        const rendered = patchArgs[patchArgs.length - 1];
        if (!React.isValidElement(rendered) && rendered != null && typeof rendered !== 'string' && typeof rendered !== 'number' && !Array.isArray(rendered)) {
          console.warn('[Individual O] ImageDetailPanel patch: unexpected render result; Apollo bridge not mounted.', rendered);
          return null;
        }
        return React.createElement(
          React.Fragment,
          null,
          rendered,
          React.createElement(IndividualOApolloBridge, { key: 'individual-o-image-apollo-bridge' })
        );
      });
      window.__individualOImageApolloBridgeRegisteredV3 = true;
    }
    return true;
  }

  let imageSidebarHistoryRequest = null;

  function ensureImageIndividualOTab() {
    const imageTabs = document.querySelector('.image-tabs');
    const nav = imageTabs && imageTabs.querySelector('.nav-tabs');
    const tabContent = imageTabs && imageTabs.querySelector('.tab-content');
    if (!nav || !tabContent) return false;

    let item = nav.querySelector('[data-individual-o-image-tab]');
    let pane = tabContent.querySelector('#individual-o-image-sidebar-history-pane');
    if (!item) {
      item = document.createElement('li');
      item.className = 'nav-item';
      item.setAttribute('data-individual-o-image-tab', 'true');
      const link = document.createElement('a');
      link.className = 'nav-link';
      link.href = '#individual-o-image-sidebar-history-pane';
      link.textContent = 'O individuel';
      link.setAttribute('role', 'tab');
      link.setAttribute('aria-controls', 'individual-o-image-sidebar-history-pane');
      link.addEventListener('click', event => {
        event.preventDefault();
        activateImageIndividualOTab(true);
      });
      item.appendChild(link);
      nav.appendChild(item);
    }
    if (!pane) {
      pane = document.createElement('div');
      pane.id = 'individual-o-image-sidebar-history-pane';
      pane.className = 'tab-pane';
      pane.setAttribute('role', 'tabpanel');
      pane.innerHTML = '<div id="individual-o-image-sidebar-history" class="individual-o-scene-sidebar-history"></div>';
      tabContent.appendChild(pane);
    }
    if (!nav.dataset.individualOImageTabBound) {
      nav.addEventListener('click', event => {
        const nativeLink = event.target.closest('a.nav-link');
        if (!nativeLink || nativeLink.closest('[data-individual-o-image-tab]')) return;

        // Stash/React-Bootstrap may keep the same selected tab in React state
        // after our custom tab temporarily changes DOM classes. In that case,
        // clicking the already-selected native tab does not trigger a React
        // render, leaving every native pane hidden. Restore the clicked pane
        // after Stash has processed the click.
        window.setTimeout(() => {
          const href = nativeLink.getAttribute('href') || nativeLink.getAttribute('data-target') || nativeLink.getAttribute('data-bs-target') || '';
          const controlledId = nativeLink.getAttribute('aria-controls') || '';
          const targetId = controlledId || (href.startsWith('#') ? decodeURIComponent(href.slice(1)) : '');
          let targetPane = targetId ? document.getElementById(targetId) : null;
          const pluginPane = document.getElementById('individual-o-image-sidebar-history-pane');
          const pluginItem = nav.querySelector('[data-individual-o-image-tab]');

          // Some Stash image tabs do not expose href/aria-controls. In that
          // case, pair the clicked native tab with the native tab-pane at the
          // same position, excluding our injected tab and pane.
          if (!targetPane || !targetPane.classList.contains('tab-pane')) {
            const nativeLinks = Array.from(nav.querySelectorAll('.nav-link')).filter(link => !link.closest('[data-individual-o-image-tab]'));
            const nativePanes = Array.from(tabContent.querySelectorAll('.tab-pane')).filter(node => node !== pluginPane);
            const index = nativeLinks.indexOf(nativeLink);
            targetPane = index >= 0 ? nativePanes[index] : null;
          }

          if (pluginPane) pluginPane.classList.remove('active', 'show');
          if (pluginItem) {
            pluginItem.classList.remove('active');
            const pluginLink = pluginItem.querySelector('.nav-link');
            if (pluginLink) {
              pluginLink.classList.remove('active');
              pluginLink.setAttribute('aria-selected', 'false');
            }
          }
          if (!targetPane || !targetPane.classList.contains('tab-pane')) return;
          tabContent.querySelectorAll('.tab-pane').forEach(node => node.classList.remove('active', 'show'));
          targetPane.classList.add('active', 'show');
          nav.querySelectorAll('.nav-item').forEach(node => node.classList.remove('active'));
          nav.querySelectorAll('.nav-link').forEach(link => {
            link.classList.remove('active');
            link.setAttribute('aria-selected', 'false');
          });
          nativeLink.classList.add('active');
          nativeLink.setAttribute('aria-selected', 'true');
          const nativeItem = nativeLink.closest('.nav-item');
          if (nativeItem) nativeItem.classList.add('active');
        }, 0);
      });
      nav.dataset.individualOImageTabBound = 'true';
    }
    return true;
  }

  function activateImageIndividualOTab(activate) {
    const imageTabs = document.querySelector('.image-tabs');
    const nav = imageTabs && imageTabs.querySelector('.nav-tabs');
    const tabContent = imageTabs && imageTabs.querySelector('.tab-content');
    const item = nav && nav.querySelector('[data-individual-o-image-tab]');
    const pane = tabContent && tabContent.querySelector('#individual-o-image-sidebar-history-pane');
    if (!nav || !tabContent || !item || !pane) return;
    if (activate) {
      nav.querySelectorAll('.nav-link').forEach(link => {
        link.classList.remove('active');
        link.setAttribute('aria-selected', 'false');
      });
      nav.querySelectorAll('.nav-item').forEach(node => node.classList.remove('active'));
      tabContent.querySelectorAll('.tab-pane').forEach(node => node.classList.remove('active', 'show'));
      item.classList.add('active');
      const link = item.querySelector('.nav-link');
      if (link) { link.classList.add('active'); link.setAttribute('aria-selected', 'true'); }
      pane.classList.add('active', 'show');
    } else {
      pane.classList.remove('active', 'show');
      item.classList.remove('active');
      const link = item.querySelector('.nav-link');
      if (link) { link.classList.remove('active'); link.setAttribute('aria-selected', 'false'); }
    }
  }

  async function renderImageSidebarIndividualHistory(imageId, force) {
    const existing = document.getElementById('individual-o-image-sidebar-history');
    if (existing && existing.dataset.imageId === String(imageId) && !force) return;
    if (imageSidebarHistoryRequest && imageSidebarHistoryRequest.imageId === String(imageId)) return imageSidebarHistoryRequest.promise;
    const promise = (async () => {
      try {
        const { image, history } = await loadImage(imageId);
        const showActions = await areSidebarActionsVisible();
        const showCounters = await areHistoryMarkerCountersVisible();
        if (currentImageId() !== String(imageId)) return;
        const panel = document.getElementById('individual-o-image-sidebar-history');
        if (!panel) return;
        panel.dataset.imageId = String(imageId);
        const names = Object.fromEntries((image.performers || []).map(person => [String(person.id), person.name]));
        const sorted = history.slice().sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        panel.innerHTML = '<div class="individual-o-scene-sidebar-history-launcher"><button type="button" class="individual-o-launcher"><span class="individual-o-symbol">O</span><span>Enregistrer un O individuel</span></button></div>' +
          '<div class="individual-o-scene-sidebar-heading">Historique d’O individuel ' + (showCounters ? '<span class="individual-o-inline-count">' + individualOIconHTML() + '<strong>' + sorted.length + '</strong></span>' : '') + '</div>' +
          (sorted.length ? '<ul class="individual-o-scene-sidebar-list">' + sorted.map(entry => {
            const assigned = (entry.performer_ids || []).map(id => names[String(id)] || ('Performeur #' + id)).join(', ');
            const actions = showActions ? '<div class="individual-o-scene-sidebar-actions"><button type="button" class="individual-o-sidebar-action" data-image-sidebar-edit-entry="' + escapeHTML(entry.id) + '" title="Modifier cet O individuel" aria-label="Modifier cet O individuel">Modifier</button>' +
              '<button type="button" class="individual-o-sidebar-action is-danger" data-image-sidebar-delete-entry="' + escapeHTML(entry.id) + '" title="Supprimer cet O individuel" aria-label="Supprimer cet O individuel">Supprimer</button></div>' : '';
            return '<li class="individual-o-scene-sidebar-row"><img class="individual-o-sidebar-marker-thumb" src="/image/' + encodeURIComponent(imageId) + '/thumbnail" alt=""><div class="individual-o-scene-sidebar-entry"><div class="individual-o-scene-sidebar-date">' + escapeHTML(formatDate(entry.date)) + '</div>' + (assigned ? '<div class="individual-o-scene-sidebar-performers">' + escapeHTML(assigned) + '</div>' : '') + actions + '</div></li>';
          }).join('') + '</ul>' : '<div class="individual-o-scene-sidebar-empty">Aucun O individuel enregistré.</div>');
        const launch = panel.querySelector('.individual-o-launcher');
        if (launch) launch.addEventListener('click', () => openImageManager(imageId));
        panel.querySelectorAll('[data-image-sidebar-edit-entry]').forEach(button => {
          button.addEventListener('click', async event => {
            event.preventDefault();
            event.stopPropagation();
            const entryId = button.dataset.imageSidebarEditEntry;
            await openImageManager(imageId);
            const managerButton = document.querySelector('#individual-o-modal-backdrop .individual-o-history [data-image-edit=\"' + CSS.escape(entryId) + '\"]');
            if (managerButton) managerButton.click();
          });
        });
        panel.querySelectorAll('[data-image-sidebar-delete-entry]').forEach(button => {
          button.addEventListener('click', async event => {
            event.preventDefault();
            event.stopPropagation();
            const entryId = button.dataset.imageSidebarDeleteEntry;
            await openImageManager(imageId);
            const managerButton = document.querySelector('#individual-o-modal-backdrop .individual-o-history [data-image-delete=\"' + CSS.escape(entryId) + '\"]');
            if (managerButton) managerButton.click();
          });
        });
      } catch (error) { console.error('[Individual O] Erreur historique latéral image', error); }
    })();
    imageSidebarHistoryRequest = { imageId: String(imageId), promise };
    try { await promise; } finally { if (imageSidebarHistoryRequest && imageSidebarHistoryRequest.promise === promise) imageSidebarHistoryRequest = null; }
  }

  async function renderSceneSidebarIndividualHistory(sceneId, force) {
    const nativePanel = findNativeSceneOHistory();
    if (!nativePanel || !nativePanel.parentElement) return;

    const existing = document.getElementById('individual-o-scene-sidebar-history');
    if (existing && existing.dataset.sceneId === String(sceneId) && !force) return;
    if (sidebarSceneHistoryRequest && sidebarSceneHistoryRequest.sceneId === String(sceneId)) {
      return sidebarSceneHistoryRequest.promise;
    }

    const promise = (async () => {
      try {
        const { scene, history } = await loadScene(sceneId);
        const showActions = await areSidebarActionsVisible();
        const showCounters = await areHistoryMarkerCountersVisible();
        if (currentSceneId() !== String(sceneId)) return;
        const latestPanel = document.getElementById('individual-o-scene-sidebar-history');
        // The panel is rendered by ScenePage.TabContent inside Stash's native
        // tab container. Never move it in the DOM: React owns this subtree.
        if (!latestPanel) return;
        const panel = latestPanel;
        panel.dataset.sceneId = String(sceneId);

        const names = Object.fromEntries((scene.performers || []).map(p => [String(p.id), p.name]));
        const sorted = (history || []).slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        panel.innerHTML =
          '<div class="individual-o-scene-sidebar-heading">Historique d’O individuel ' + (showCounters ? '<span class="individual-o-inline-count">' + individualOIconHTML() + '<strong>' + sorted.length + '</strong></span>' : '') + '</div>' +
          (sorted.length
            ? '<ul class="individual-o-scene-sidebar-list">' + sorted.map(entry => {
                const performers = (entry.performer_ids || []).map(id => names[String(id)] || ('Interprète #' + id)).join(', ');
                const timestamp = entry.timestamp == null ? '' :
                  '<button type="button" class="individual-o-scene-sidebar-timestamp" data-individual-o-seek="' + escapeHTML(entry.timestamp) + '" title="Repositionner la vidéo à ' + escapeHTML(formatTimestamp(entry.timestamp)) + '">▶ ' + escapeHTML(formatTimestamp(entry.timestamp)) + '</button>';
                const thumb = markerThumbnailHTML(Object.assign({ scene_id: sceneId }, entry), 'individual-o-sidebar-marker-thumb');
                return '<li class="individual-o-scene-sidebar-row">' + thumb + '<div class="individual-o-scene-sidebar-entry"><div class="individual-o-scene-sidebar-date">' + escapeHTML(formatDate(entry.date)) + '</div>' +
                  timestamp + (performers ? '<div class="individual-o-scene-sidebar-performers">' + escapeHTML(performers) + '</div>' : '') +
                  (showActions ? '<div class="individual-o-scene-sidebar-actions"><button type="button" class="individual-o-sidebar-action" data-sidebar-edit-entry="' + escapeHTML(entry.id) + '" title="Modifier cet O individuel" aria-label="Modifier cet O individuel">Modifier</button>' +
                  '<button type="button" class="individual-o-sidebar-action is-danger" data-sidebar-delete-entry="' + escapeHTML(entry.id) + '" title="Supprimer cet O individuel" aria-label="Supprimer cet O individuel">Supprimer</button></div>' : '') + '</div></li>';
              }).join('') + '</ul>'
            : '<div class="individual-o-scene-sidebar-empty">Aucun O individuel enregistré.</div>');

        panel.querySelectorAll('[data-individual-o-seek]').forEach(button => {
          button.addEventListener('click', () => seekToTimestamp(Number(button.dataset.individualOSeek)));
        });
        panel.querySelectorAll('[data-individual-o-marker-seek]').forEach(button => {
          button.addEventListener('click', () => seekToTimestamp(Number(button.dataset.individualOMarkerSeek)));
        });
        panel.querySelectorAll('[data-sidebar-edit-entry]').forEach(button => {
          button.addEventListener('click', async event => {
            event.preventDefault();
            event.stopPropagation();
            const entryId = button.dataset.sidebarEditEntry;
            await openManager(sceneId);
            const managerButton = document.querySelector('#individual-o-modal-backdrop .individual-o-history [data-edit-entry="' + CSS.escape(entryId) + '"]');
            if (managerButton) managerButton.click();
          });
        });
        panel.querySelectorAll('[data-sidebar-delete-entry]').forEach(button => {
          button.addEventListener('click', async event => {
            event.preventDefault();
            event.stopPropagation();
            const entryId = button.dataset.sidebarDeleteEntry;
            await openManager(sceneId);
            const managerButton = document.querySelector('#individual-o-modal-backdrop .individual-o-history [data-delete-entry="' + CSS.escape(entryId) + '"]');
            if (managerButton) managerButton.click();
          });
        });
      } catch (error) {
        console.error('[Individual O] Erreur historique latéral de scène', error);
      }
    })();

    sidebarSceneHistoryRequest = { sceneId: String(sceneId), promise };
    try {
      await promise;
    } finally {
      if (sidebarSceneHistoryRequest && sidebarSceneHistoryRequest.promise === promise) {
        sidebarSceneHistoryRequest = null;
      }
    }
  }

  function ensurePerformerIndividualOTab() {
    const tabs = document.querySelector('#performer-page .performer-tabs');
    const nav = tabs && tabs.querySelector('.nav-tabs');
    const tabContent = tabs && tabs.querySelector('.tab-content');
    if (!nav || !tabContent) return false;

    let item = nav.querySelector('[data-individual-o-performer-tab]');
    let pane = tabContent.querySelector('#individual-o-performer-history-pane');
    if (!item) {
      item = document.createElement('li');
      item.className = 'nav-item';
      item.setAttribute('data-individual-o-performer-tab', 'true');
      const link = document.createElement('a');
      link.className = 'nav-link';
      link.href = '#individual-o-performer-history-pane';
      link.appendChild(document.createTextNode('Individual O'));
      // Reuse a native Stash tab badge when available so the count matches
      // the appearance of the built-in Scenes / Images counters.
      const nativeBadge = nav.querySelector('.nav-link .badge');
      const countBadge = nativeBadge ? nativeBadge.cloneNode(false) : document.createElement('span');
      if (!nativeBadge) countBadge.className = 'badge bg-secondary ms-1';
      countBadge.classList.add('io-performer-tab-marker-count');
      countBadge.textContent = '0';
      countBadge.setAttribute('aria-label', ioIsFrench ? 'Nombre de marqueurs affichés' : 'Displayed marker count');
      countBadge.title = ioIsFrench ? 'Marqueurs affichés' : 'Displayed markers';
      link.appendChild(countBadge);
      link.setAttribute('role', 'tab');
      link.setAttribute('aria-controls', 'individual-o-performer-history-pane');
      link.addEventListener('click', event => {
        event.preventDefault();
        activatePerformerIndividualOTab(true);
      });
      item.appendChild(link);
      nav.appendChild(item);
    }
    if (!pane) {
      pane = document.createElement('div');
      pane.id = 'individual-o-performer-history-pane';
      pane.className = 'tab-pane';
      pane.setAttribute('role', 'tabpanel');
      pane.innerHTML = '<div id="individual-o-performer-history-tab" class="individual-o-performer-history-tab"></div>';
      tabContent.appendChild(pane);
    }
    if (!nav.dataset.individualOPerformerTabBound) {
      nav.addEventListener('click', event => {
        const nativeLink = event.target.closest('a.nav-link');
        if (!nativeLink || nativeLink.closest('[data-individual-o-performer-tab]')) return;
        window.setTimeout(() => {
          const href = nativeLink.getAttribute('href') || nativeLink.getAttribute('data-target') || nativeLink.getAttribute('data-bs-target') || '';
          const controlledId = nativeLink.getAttribute('aria-controls') || '';
          const targetId = controlledId || (href.startsWith('#') ? decodeURIComponent(href.slice(1)) : '');
          let targetPane = targetId ? document.getElementById(targetId) : null;
          const pluginPane = document.getElementById('individual-o-performer-history-pane');
          const pluginItem = nav.querySelector('[data-individual-o-performer-tab]');
          if (pluginPane) pluginPane.classList.remove('active', 'show');
          if (pluginItem) {
            pluginItem.classList.remove('active');
            const pluginLink = pluginItem.querySelector('.nav-link');
            if (pluginLink) { pluginLink.classList.remove('active'); pluginLink.setAttribute('aria-selected', 'false'); }
          }
          if (!targetPane || !targetPane.classList.contains('tab-pane')) {
            const nativeLinks = Array.from(nav.querySelectorAll('.nav-link')).filter(link => !link.closest('[data-individual-o-performer-tab]'));
            const nativePanes = Array.from(tabContent.querySelectorAll('.tab-pane')).filter(node => node !== pluginPane);
            targetPane = nativePanes[nativeLinks.indexOf(nativeLink)] || null;
          }
          if (!targetPane || !targetPane.classList.contains('tab-pane')) return;
          tabContent.querySelectorAll('.tab-pane').forEach(node => node.classList.remove('active', 'show'));
          targetPane.classList.add('active', 'show');
          nav.querySelectorAll('.nav-item').forEach(node => node.classList.remove('active'));
          nav.querySelectorAll('.nav-link').forEach(link => { link.classList.remove('active'); link.setAttribute('aria-selected', 'false'); });
          nativeLink.classList.add('active');
          nativeLink.setAttribute('aria-selected', 'true');
          nativeLink.closest('.nav-item')?.classList.add('active');
        }, 0);
      });
      nav.dataset.individualOPerformerTabBound = 'true';
    }
    return true;
  }

  function updatePerformerIndividualOTabMarkerCount(count) {
    const badge = document.querySelector('#performer-page [data-individual-o-performer-tab] .io-performer-tab-marker-count');
    if (!badge) return;
    const safeCount = Math.max(0, Number.isFinite(Number(count)) ? Math.floor(Number(count)) : 0);
    badge.textContent = String(safeCount);
    badge.title = (ioIsFrench ? 'Marqueurs affichés : ' : 'Displayed markers: ') + safeCount;
    badge.setAttribute('aria-label', badge.title);
  }

  function activatePerformerIndividualOTab(activate) {
    const tabs = document.querySelector('#performer-page .performer-tabs');
    const nav = tabs && tabs.querySelector('.nav-tabs');
    const tabContent = tabs && tabs.querySelector('.tab-content');
    const item = nav && nav.querySelector('[data-individual-o-performer-tab]');
    const pane = tabContent && tabContent.querySelector('#individual-o-performer-history-pane');
    if (!nav || !tabContent || !item || !pane) return;
    if (activate) {
      nav.querySelectorAll('.nav-link').forEach(link => { link.classList.remove('active'); link.setAttribute('aria-selected', 'false'); });
      nav.querySelectorAll('.nav-item').forEach(node => node.classList.remove('active'));
      tabContent.querySelectorAll('.tab-pane').forEach(node => node.classList.remove('active', 'show'));
      item.classList.add('active');
      const link = item.querySelector('.nav-link');
      if (link) { link.classList.add('active'); link.setAttribute('aria-selected', 'true'); }
      pane.classList.add('active', 'show');
    } else {
      pane.classList.remove('active', 'show');
      item.classList.remove('active');
      const link = item.querySelector('.nav-link');
      if (link) { link.classList.remove('active'); link.setAttribute('aria-selected', 'false'); }
    }
  }

  let performerTabHistoryRequest = null;
  const PERFORMER_TAB_MARKER_WIDTH_KEY = 'individual-o-performer-tab-marker-width';

  function getPerformerTabMarkerWidth() {
    try {
      const saved = parseInt(localStorage.getItem(PERFORMER_TAB_MARKER_WIDTH_KEY) || '240', 10);
      return Math.max(100, Math.min(600, Number.isFinite(saved) ? saved : 240));
    } catch (_) { return 240; }
  }

  function bindPerformerTabMarkerResize(panel) {
    if (!panel) return;
    const slider = panel.querySelector('#io-performer-tab-marker-width');
    const grid = panel.querySelector('.individual-o-performer-marker-grid');
    const value = panel.querySelector('.io-performer-tab-marker-width-value');
    if (!slider || !grid || slider.dataset.bound === 'true') return;
    slider.dataset.bound = 'true';
    slider.addEventListener('input', () => {
      const width = Math.max(100, Math.min(600, parseInt(slider.value, 10) || 240));
      grid.style.setProperty('--io-performer-marker-width', width + 'px');
      if (value) value.textContent = width + ' px';
      try { localStorage.setItem(PERFORMER_TAB_MARKER_WIDTH_KEY, String(width)); } catch (_) {}
    });
  }

  function activatePerformerMarkerPreviews(panel) {
    if (!panel) return;
    const videos = Array.from(panel.querySelectorAll('.individual-o-performer-marker-video[data-preview-src]'));
    if (!videos.length) return;
    const activate = video => {
      if (!video.dataset.previewLoaded) {
        video.dataset.previewLoaded = '1';
        video.src = video.dataset.previewSrc;
        video.load();
      }
      const play = () => {
        if (video.dataset.previewFailed) return;
        const promise = video.play();
        if (promise && typeof promise.catch === 'function') promise.catch(() => {});
      };
      if (video.readyState >= 2) play();
      else video.addEventListener('loadeddata', play, { once: true });
    };
    if (!('IntersectionObserver' in window)) {
      videos.forEach(activate);
      return;
    }
    const observer = new IntersectionObserver(items => {
      items.forEach(item => {
        const video = item.target;
        if (item.isIntersecting) activate(video);
        else if (video.dataset.previewLoaded && !video.paused) video.pause();
      });
    }, { root: null, rootMargin: '250px 0px', threshold: 0.01 });
    videos.forEach(video => {
      observer.observe(video);
      video.addEventListener('error', () => {
        if (video.dataset.previewFailed) return;
        video.dataset.previewFailed = '1';
        video.removeAttribute('src');
        video.load();
      }, { once: true });
    });
    // Keep the observer alive while this tab is mounted; disconnect on route change.
    panel._individualOMarkerPreviewObserver?.disconnect();
    panel._individualOMarkerPreviewObserver = observer;
  }

  const PERFORMER_MARKER_BROWSER_KEY = 'individual-o-performer-marker-browser';

  function getPerformerMarkerBrowserPrefs() {
    const defaults = { perPage: 40, sortField: 'date', sortDirection: 'desc' };
    try {
      const saved = JSON.parse(localStorage.getItem(PERFORMER_MARKER_BROWSER_KEY) || '{}');
      // Migrate preferences saved by earlier versions of the marker browser.
      let sortField = saved.sortField;
      let sortDirection = saved.sortDirection;
      if (!sortField && typeof saved.sort === 'string') {
        sortField = saved.sort.startsWith('count_') ? 'count' : 'date';
        sortDirection = saved.sort.endsWith('_asc') ? 'asc' : 'desc';
      }
      const savedPerPage = saved.perPage === 'custom' ? 'custom'
        : ([20, 40, 60, 80, 100, 120, 250, 500, 1000].includes(Number(saved.perPage)) ? Number(saved.perPage) : defaults.perPage);
      const customPerPage = Math.max(1, Math.min(10000, Math.floor(Number(saved.customPerPage) || 40)));
      return {
        perPage: savedPerPage,
        customPerPage,
        sortField: ['date', 'count'].includes(sortField) ? sortField : defaults.sortField,
        sortDirection: ['asc', 'desc'].includes(sortDirection) ? sortDirection : defaults.sortDirection
      };
    } catch (_) { return defaults; }
  }

  function bindPerformerMarkerBrowser(panel, items, showCounters) {
    if (!panel) return;
    const search = panel.querySelector('#io-performer-marker-search');
    const sort = panel.querySelector('#io-performer-marker-sort');
    const sortDirectionButton = panel.querySelector('#io-performer-marker-sort-direction');
    const perPage = panel.querySelector('#io-performer-marker-per-page');
    const customPerPageInput = panel.querySelector('#io-performer-marker-custom-per-page');
    const customPerPagePopover = panel.querySelector('#io-performer-marker-custom-popover');
    const customPerPageConfirm = panel.querySelector('#io-performer-marker-custom-confirm');
    const from = panel.querySelector('#io-performer-marker-from');
    const to = panel.querySelector('#io-performer-marker-to');
    const minCount = panel.querySelector('#io-performer-marker-min-count');
    const maxCount = panel.querySelector('#io-performer-marker-max-count');
    const filterToggle = panel.querySelector('#io-performer-marker-filter-toggle');
    const filterPanel = panel.querySelector('#io-performer-marker-filter-panel');
    const reset = panel.querySelector('#io-performer-marker-filter-reset');
    const grid = panel.querySelector('.individual-o-performer-marker-grid');
    const summary = panel.querySelector('.io-performer-marker-summary');
    const paginations = Array.from(panel.querySelectorAll('.io-performer-marker-pagination'));
    if (!search || !sort || !sortDirectionButton || !perPage || !grid || search.dataset.bound === 'true') return;

    const prefs = getPerformerMarkerBrowserPrefs();
    sort.value = prefs.sortField;
    let sortDirection = prefs.sortDirection;
    const customOption = perPage.querySelector('option[value="custom"]');
    if (customOption) {
      customOption.textContent = String(prefs.customPerPage || 40);
      // This option is only the display value for the selected custom count.
      // Keep it selectable programmatically, but omit it from the dropdown list.
    }
    perPage.value = String(prefs.perPage);
    // Always start with the custom-entry popover closed; it opens only after choosing Custom…
    if (customPerPagePopover) customPerPagePopover.classList.remove('show');
    if (customPerPageInput) customPerPageInput.value = String(prefs.customPerPage || 40);
    const updateSortDirectionButton = () => {
      const descending = sortDirection === 'desc';
      // Use an inline SVG instead of relying on a Font Awesome glyph that may
      // not be present in every Stash theme/build. This keeps the direction
      // indicator visible and consistent in the native-style toolbar.
      sortDirectionButton.innerHTML = descending
        ? '<svg class="io-sort-direction-icon" viewBox="0 0 384 512" width="12" height="16" aria-hidden="true" focusable="false"><path d="M192 384c-8.2 0-16.4-3.1-22.6-9.4l-160-160c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0L192 306.7l137.4-137.4c12.5-12.5 32.8-12.5 45.3 0s12.5 32.8 0 45.3l-160 160c-6.3 6.3-14.5 9.4-22.7 9.4z" /></svg>'
        : '<svg class="io-sort-direction-icon" viewBox="0 0 384 512" width="12" height="16" aria-hidden="true" focusable="false"><path d="M192 128c8.2 0 16.4 3.1 22.6 9.4l160 160c12.5 12.5 12.5 32.8 0 45.3s-32.8 12.5-45.3 0L192 205.3 54.6 342.7c-12.5 12.5-32.8 12.5-45.3 0s-12.5-32.8 0-45.3l160-160c6.3-6.3 14.5-9.4 22.7-9.4z" /></svg>';
      sortDirectionButton.title = ioIsFrench
        ? (descending ? 'Ordre décroissant' : 'Ordre croissant')
        : (descending ? 'Descending order' : 'Ascending order');
      sortDirectionButton.setAttribute('aria-label', sortDirectionButton.title);
      sortDirectionButton.setAttribute('aria-pressed', descending ? 'true' : 'false');
    };
    const saveSortPrefs = () => {
      try {
        localStorage.setItem(PERFORMER_MARKER_BROWSER_KEY, JSON.stringify({
          sortField: sort.value,
          sortDirection,
          perPage: perPage.value === 'custom' ? 'custom' : Number(perPage.value),
          customPerPage: customPerPageInput ? Math.max(1, Math.min(10000, Math.floor(Number(customPerPageInput.value) || 40))) : (prefs.customPerPage || 40)
        }));
      } catch (_) {}
    };
    updateSortDirectionButton();
    let page = 1;
    let filteredItems = items.slice();
    const makeCard = item => {
      const entry = item.entry;
      const markerTime = entry.marker_seconds == null ? entry.timestamp : entry.marker_seconds;
      const sceneUrl = '/scenes/' + encodeURIComponent(entry.scene_id) + (markerTime == null ? '' : '?t=' + encodeURIComponent(Math.floor(Number(markerTime))));
      const screenshot = entry.marker_screenshot || ('/scene/' + encodeURIComponent(entry.scene_id) + '/scene_marker/' + encodeURIComponent(entry.marker_id) + '/screenshot');
      const stream = entry.marker_stream || ('/scene/' + encodeURIComponent(entry.scene_id) + '/scene_marker/' + encodeURIComponent(entry.marker_id) + '/stream');
      const portraitClass = entry.scene_file_height > entry.scene_file_width ? ' portrait' : '';
      return '<a class="individual-o-performer-marker-item" href="' + sceneUrl + '" title="' + escapeHTML((entry.marker_title || '') + ' — ' + (entry.scene_title || '')) + '">' +
        '<div class="individual-o-performer-marker-preview' + portraitClass + '">' +
          '<img class="individual-o-performer-marker-image" src="' + escapeHTML(screenshot) + '" alt="" loading="lazy">' +
          '<video class="individual-o-performer-marker-video" data-preview-src="' + escapeHTML(stream) + '" poster="' + escapeHTML(screenshot) + '" muted playsinline loop preload="none"></video>' +
          (showCounters ? '<span class="individual-o-marker-preview-count" title="' + item.count + ' ' + (ioIsFrench ? 'O individuel(s)' : 'Individual O') + '">' + individualOIconHTML() + '<strong>' + item.count + '</strong></span>' : '') +
        '</div></a>';
    };

    const render = () => {
      const query = search.value.trim().toLocaleLowerCase();
      const fromDate = from && from.value ? new Date(from.value + 'T00:00:00') : null;
      const toDate = to && to.value ? new Date(to.value + 'T23:59:59') : null;
      const min = minCount && minCount.value !== '' ? Math.max(0, Number(minCount.value)) : null;
      const max = maxCount && maxCount.value !== '' ? Math.max(0, Number(maxCount.value)) : null;
      filteredItems = items.filter(item => {
        const entry = item.entry;
        const searchable = [entry.marker_title, entry.scene_title, entry.scene_id, entry.marker_id].join(' ').toLocaleLowerCase();
        if (query && !searchable.includes(query)) return false;
        const date = new Date(entry.date);
        if (fromDate && (!Number.isFinite(date.getTime()) || date < fromDate)) return false;
        if (toDate && (!Number.isFinite(date.getTime()) || date > toDate)) return false;
        if (min !== null && item.count < min) return false;
        if (max !== null && item.count > max) return false;
        return true;
      });
      const sortField = sort.value;
      const direction = sortDirection === 'asc' ? 1 : -1;
      filteredItems.sort((a, b) => {
        const primary = sortField === 'count'
          ? (Number(a.count) - Number(b.count))
          : (new Date(a.entry.date).getTime() - new Date(b.entry.date).getTime());
        if (primary) return primary * direction;
        // Keep ties stable and useful: newest marker first when counts are equal.
        return new Date(b.entry.date).getTime() - new Date(a.entry.date).getTime();
      });
      const pageSize = perPage.value === 'custom'
        ? Math.max(1, Math.min(10000, Math.floor(Number(customPerPageInput && customPerPageInput.value) || 40)))
        : (Number(perPage.value) || 40);
      const pageCount = Math.max(1, Math.ceil(filteredItems.length / pageSize));
      page = Math.min(page, pageCount);
      const visible = filteredItems.slice((page - 1) * pageSize, page * pageSize);
      grid.innerHTML = visible.length ? visible.map(makeCard).join('') : '<div class="individual-o-scene-sidebar-empty io-performer-marker-no-results">' + (ioIsFrench ? 'Aucun marqueur ne correspond à ces filtres.' : 'No markers match these filters.') + '</div>';
      const currentWidth = getPerformerTabMarkerWidth();
      grid.style.setProperty('--io-performer-marker-width', currentWidth + 'px');
      const rangeStart = filteredItems.length ? (page - 1) * pageSize + 1 : 0;
      const rangeEnd = Math.min(page * pageSize, filteredItems.length);
      if (summary) {
        summary.textContent = filteredItems.length
          ? rangeStart + '-' + rangeEnd + ' of ' + filteredItems.length + ' marker(s)'
          : (ioIsFrench ? 'Aucun marqueur' : '0 markers');
      }
      if (paginations.length) {
        paginations.forEach(pagination => {
          pagination.style.display = pageCount <= 1 ? 'none' : '';
          const button = (label, target, disabled, title, active) =>
            '<button type="button" class="btn btn-secondary' + (active ? ' active' : '') + '" data-page="' + target + '"' +
            (disabled ? ' disabled' : '') + ' title="' + title + '">' + label + '</button>';
          let controls = '';
          if (pageCount <= 3) {
            controls = Array.from({ length: pageCount }, (_, index) => {
              const p = index + 1;
              return button(String(p), p, false, 'Page ' + p, p === page);
            }).join('');
          } else {
            controls = '<span class="btn btn-secondary page-count" aria-label="' +
              (ioIsFrench ? 'Page ' + page + ' sur ' + pageCount : 'Page ' + page + ' of ' + pageCount) + '">' +
              (ioIsFrench ? page + ' sur ' + pageCount : page + ' of ' + pageCount) + '</span>';
          }
          pagination.innerHTML = '<div class="btn-group pagination">' +
            button('«', 1, page <= 1, ioIsFrench ? 'Première page' : 'First page') +
            button('&lt;', page - 1, page <= 1, ioIsFrench ? 'Page précédente' : 'Previous page') +
            controls +
            button('&gt;', page + 1, page >= pageCount, ioIsFrench ? 'Page suivante' : 'Next page') +
            button('»', pageCount, page >= pageCount, ioIsFrench ? 'Dernière page' : 'Last page') +
            '</div>';
          pagination.querySelectorAll('button[data-page]').forEach(buttonNode => buttonNode.addEventListener('click', () => {
            page = Math.max(1, Math.min(pageCount, Number(buttonNode.dataset.page) || 1)); render();
          }));
        });
      }
      activatePerformerMarkerPreviews(panel);
    };

    // Chromium-based native selects may ignore option.hidden. Temporarily detach
    // the custom display option while the menu is focused so it cannot appear
    // among the predefined choices; restore it when the menu closes.
    let detachedCustomOption = null;
    let selectValueBeforeOpen = null;
    let selectChangedWhileOpen = false;
    if (perPage) {
      perPage.addEventListener('focus', () => {
        const option = perPage.querySelector('option[value="custom"]');
        if (!option) return;
        selectValueBeforeOpen = perPage.value;
        selectChangedWhileOpen = false;
        if (perPage.value === 'custom') perPage.value = '20';
        detachedCustomOption = option;
        option.remove();
      });
      perPage.addEventListener('change', () => {
        if (detachedCustomOption) selectChangedWhileOpen = true;
      });
      perPage.addEventListener('blur', () => {
        if (!detachedCustomOption) return;
        const chosenValue = perPage.value;
        const customEditOption = perPage.querySelector('option[value="custom-edit"]');
        if (customEditOption) perPage.insertBefore(detachedCustomOption, customEditOption);
        else perPage.appendChild(detachedCustomOption);
        if (!selectChangedWhileOpen && selectValueBeforeOpen === 'custom') {
          perPage.value = 'custom';
        } else {
          perPage.value = chosenValue;
        }
        detachedCustomOption = null;
        selectValueBeforeOpen = null;
      });
    }

    search.dataset.bound = 'true';
    [search, sort, perPage, from, to, minCount, maxCount, customPerPageInput].filter(Boolean).forEach(control => {
      control.addEventListener(control === search || control === customPerPageInput ? 'input' : 'change', () => {
        page = 1;
        if (control === perPage && customPerPagePopover) {
          if (perPage.value === 'custom-edit') {
            perPage.value = 'custom';
            customPerPagePopover.classList.add('show');
            if (customPerPageInput) {
              customPerPageInput.value = String(prefs.customPerPage || 40);
              customPerPageInput.focus();
              customPerPageInput.select();
            }
          } else {
            customPerPagePopover.classList.remove('show');
            if (control === perPage) saveSortPrefs();
          }
        }
        if (control === sort || control === customPerPageInput) saveSortPrefs();
        render();
      });
    });
    if (customPerPageConfirm) customPerPageConfirm.addEventListener('click', () => {
      if (customPerPageInput) {
        const value = Math.max(1, Math.min(10000, Math.floor(Number(customPerPageInput.value) || 40)));
        customPerPageInput.value = String(value);
        const customOption = perPage.querySelector('option[value="custom"]');
        if (customOption) {
          customOption.textContent = String(value);
        }
        perPage.value = 'custom';
        if (customPerPagePopover) customPerPagePopover.classList.remove('show');
        page = 1;
        saveSortPrefs();
        render();
      }
    });
    if (customPerPageInput) customPerPageInput.addEventListener('keydown', event => {
      if (event.key === 'Enter' && customPerPageConfirm) customPerPageConfirm.click();
      if (event.key === 'Escape' && customPerPagePopover) customPerPagePopover.classList.remove('show');
    });
    if (customPerPagePopover) document.addEventListener('click', event => {
      if (!customPerPagePopover.contains(event.target) && event.target !== perPage) {
        customPerPagePopover.classList.remove('show');
      }
    });
    sortDirectionButton.addEventListener('click', () => {
      sortDirection = sortDirection === 'desc' ? 'asc' : 'desc';
      page = 1;
      updateSortDirectionButton();
      saveSortPrefs();
      render();
    });
    if (filterToggle && filterPanel) filterToggle.addEventListener('click', () => {
      const open = filterPanel.classList.toggle('show');
      filterToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    if (reset) reset.addEventListener('click', () => {
      [search, from, to, minCount, maxCount].forEach(control => { if (control) control.value = ''; });
      sort.value = 'date'; sortDirection = 'desc'; updateSortDirectionButton(); saveSortPrefs(); page = 1; render();
    });
    render();
  }

  function renderPerformerIndividualHistoryTab(performerId, force) {
    const panel = document.getElementById('individual-o-performer-history-tab');
    if (!panel) return;
    if (panel.dataset.performerId === String(performerId) && !force && panel.dataset.loaded === 'true') return;
    if (performerTabHistoryRequest && performerTabHistoryRequest.performerId === String(performerId)) return performerTabHistoryRequest.promise;

    const promise = (async () => {
      panel.dataset.performerId = String(performerId);
      panel.dataset.loaded = 'false';
      panel.innerHTML = '<div class="individual-o-performer-history-loading">' + (ioIsFrench ? 'Chargement des O individuels…' : 'Loading Individual O entries…') + '</div>';
      try {
        const entries = await getCachedPerformerHistory(performerId);
        if (currentPerformerId() !== String(performerId)) return;
        const latestPanel = document.getElementById('individual-o-performer-history-tab');
        if (!latestPanel || latestPanel.dataset.performerId !== String(performerId)) return;

        const markerGroups = new Map();
        entries.forEach(entry => {
          // The performer tab now displays only dynamic scene markers.
          // Unmarked Individual O entries and image entries are intentionally excluded.
          if (entry.entity_type === 'scene' && entry.marker_id) {
            const key = String(entry.scene_id) + ':' + String(entry.marker_id);
            if (!markerGroups.has(key)) markerGroups.set(key, []);
            markerGroups.get(key).push(entry);
          }
        });

        // The tab badge counts the distinct dynamic markers actually displayed.
        updatePerformerIndividualOTabMarkerCount(markerGroups.size);

        // Match the native Markers page: count Individual O events attached to each marker.
        const globalMarkerCounts = new Map();
        const markerSceneIds = Array.from(new Set(Array.from(markerGroups.values()).map(group => String(group[0].scene_id))));
        await Promise.all(markerSceneIds.map(async sceneId => {
          try {
            const { counts } = await getCachedSceneMarkerCounts(sceneId, false);
            counts.forEach((count, markerId) => globalMarkerCounts.set(sceneId + ':' + String(markerId), count));
          } catch (countError) {
            console.warn('[Individual O] Impossible de charger le compteur global des marqueurs pour la fiche performer.', countError);
          }
        }));
        const showMarkerCounters = await areHistoryMarkerCountersVisible();

        const markerItems = Array.from(markerGroups.entries()).map(([markerKey, group]) => {
          group.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          return { key: markerKey, entry: group[0], count: globalMarkerCounts.get(markerKey) || group.length };
        });

        const markerHeading = ioIsFrench ? 'Marqueurs associés' : 'Associated markers';
        const emptyText = ioIsFrench ? 'Aucun marqueur dynamique associé à ce performeur.' : 'No dynamic markers associated with this performer.';
        const performerMarkerWidth = getPerformerTabMarkerWidth();
        latestPanel.innerHTML =
          (markerGroups.size ? '<section class="individual-o-performer-history-section">' +
            '<div class="btn-toolbar filtered-list-toolbar io-performer-marker-native-toolbar">' +
              '<div class="io-performer-marker-pagination-top-container">' +
                '<nav class="io-performer-marker-pagination io-performer-marker-pagination-top" aria-label="' + (ioIsFrench ? 'Pagination supérieure des marqueurs' : 'Top marker pagination') + '"></nav>' +
                '<span class="filter-container text-muted paginationIndex center-text io-performer-marker-summary"></span>' +
              '</div>' +
              '<div class="io-performer-marker-toolbar-controls">' +
                '<input id="io-performer-marker-search" type="search" value="" aria-hidden="true" tabindex="-1" style="display:none">' +
                '<div class="btn-group io-performer-marker-sort-group">' +
                  '<span class="io-performer-marker-sort-field">' +
                    '<select id="io-performer-marker-sort" class="form-control btn-secondary" aria-label="' + (ioIsFrench ? 'Trier les marqueurs' : 'Sort markers') + '">' +
                      '<option value="date">' + (ioIsFrench ? 'Date' : 'Date') + '</option>' +
                      '<option value="count">' + (ioIsFrench ? 'Nombre d’O' : 'O count') + '</option>' +
                    '</select>' +
                  '</span>' +
                  '<button type="button" id="io-performer-marker-sort-direction" class="btn btn-secondary io-performer-marker-sort-direction" aria-label="' + (ioIsFrench ? 'Ordre décroissant' : 'Descending order') + '" title="' + (ioIsFrench ? 'Ordre décroissant' : 'Descending order') + '"></button>' +
                '</div>' +
                '<div class="page-size-selector io-performer-marker-page-size">' +
                  '<select id="io-performer-marker-per-page" class="form-control btn-secondary" aria-label="' + (ioIsFrench ? 'Résultats par page' : 'Results per page') + '">' +
                    '<option value="20">20</option><option value="40">40</option><option value="60">60</option><option value="120">120</option><option value="250">250</option><option value="500">500</option><option value="1000">1000</option><option value="custom">' + (ioIsFrench ? '40' : '40') + '</option><option value="custom-edit">' + (ioIsFrench ? 'Personnalisé…' : 'Custom…') + '</option>' +
                  '</select>' +
                  '<div id="io-performer-marker-custom-popover" class="io-performer-marker-custom-popover" role="dialog" aria-label="' + (ioIsFrench ? 'Nombre personnalisé de marqueurs' : 'Custom marker count') + '">' +
                    '<input id="io-performer-marker-custom-per-page" class="form-control btn-secondary io-performer-marker-custom-per-page" type="number" min="1" max="10000" step="1" aria-label="' + (ioIsFrench ? 'Nombre personnalisé de marqueurs par page' : 'Custom markers per page') + '">' +
                    '<button id="io-performer-marker-custom-confirm" type="button" class="btn btn-primary io-performer-marker-custom-confirm" aria-label="' + (ioIsFrench ? 'Valider' : 'Apply') + '">✓</button>' +
                  '</div>' +
                '</div>' +
                '<div class="io-native-card-size-control zoom-slider-container">' +
                  '<input id="io-performer-tab-marker-width" type="range" min="100" max="600" step="10" value="' + performerMarkerWidth + '" aria-label="' + (ioIsFrench ? 'Redimensionner les marqueurs' : 'Resize markers') + '"></div>' +
              '</div>' +
            '</div>' +
            '<div class="individual-o-performer-marker-grid" style="--io-performer-marker-width:' + performerMarkerWidth + 'px"></div>' +
            '<div class="io-performer-marker-pagination-bottom-container">' +
              '<nav class="io-performer-marker-pagination io-performer-marker-pagination-bottom" aria-label="' + (ioIsFrench ? 'Pagination inférieure des marqueurs' : 'Bottom marker pagination') + '"></nav>' +
            '</div>' +
          '</section>' : '') +
          (!markerGroups.size ? '<div class="individual-o-scene-sidebar-empty">' + emptyText + '</div>' : '');
        bindPerformerTabMarkerResize(latestPanel);
        bindPerformerMarkerBrowser(latestPanel, markerItems, showMarkerCounters);
        latestPanel.dataset.loaded = 'true';
      } catch (error) {
        const latestPanel = document.getElementById('individual-o-performer-history-tab');
        if (latestPanel && latestPanel.dataset.performerId === String(performerId)) {
          latestPanel.innerHTML = '<div class="individual-o-scene-sidebar-empty">' + (ioIsFrench ? 'Impossible de charger les O individuels : ' : 'Unable to load Individual O entries: ') + escapeHTML(error.message) + '</div>';
        }
        console.error('[Individual O] Erreur onglet historique performer', error);
      }
    })();
    performerTabHistoryRequest = { performerId: String(performerId), promise };
    return promise.finally(() => {
      if (performerTabHistoryRequest && performerTabHistoryRequest.promise === promise) performerTabHistoryRequest = null;
    });
  }

  let performerCounterRenderToken = 0;

  function removePerformerCounter() {
    // Invalidate any asynchronous render still waiting for settings/history.
    performerCounterRenderToken += 1;
    document.querySelectorAll('[id="individual-o-performer-counter"]').forEach(node => node.remove());
  }

  async function loadPerformerHistory(performerId) {
    const sceneData = await gql(`query IndividualOPerformerScenes($performerId: ID!) {
      findScenes(scene_filter: { performers: { value: [$performerId], modifier: INCLUDES } }, filter: { per_page: -1 }) {
        scenes { id title date custom_fields files { width height } scene_markers { id title seconds end_seconds screenshot stream primary_tag { id name } tags { id name } } }
      }
    }`, { performerId });
    let imageData = null;
    try {
      imageData = await gql(`query IndividualOPerformerImages($performerId: ID!) {
        findImages(image_filter: { performers: { value: [$performerId], modifier: INCLUDES } }, filter: { per_page: -1 }) {
          images { id title date custom_fields }
        }
      }`, { performerId });
    } catch (imageError) {
      console.warn('[Individual O] Impossible de charger les O des images pour ce performer ; les O des scènes restent disponibles.', imageError);
    }

    const entries = [];
    const scenes = (sceneData && sceneData.findScenes && sceneData.findScenes.scenes) || [];
    const images = (imageData && imageData.findImages && imageData.findImages.images) || [];
    scenes.forEach(scene => {
      const raw = scene.custom_fields && scene.custom_fields[FIELD_KEY];
      if (!raw) return;
      let history; try { history = JSON.parse(raw); } catch (_) { return; }
      if (!Array.isArray(history)) return;
      history.forEach(entry => {
        if ((entry.performer_ids || []).map(String).includes(String(performerId))) {
          const marker = entry.marker_id
            ? (scene.scene_markers || []).find(item => String(item.id) === String(entry.marker_id))
            : null;
          entries.push({
            id: entry.id, date: entry.date, entity_type: 'scene',
            scene_id: String(scene.id),
            scene_title: scene.title || ('Scène #' + scene.id),
            scene_date: scene.date || '',
            marker_id: marker ? String(marker.id) : (entry.marker_id ? String(entry.marker_id) : null),
            marker_title: marker ? (marker.title || entry.marker_title || 'Marqueur') : (entry.marker_title || ''),
            marker_seconds: marker ? Number(marker.seconds) : (entry.marker_seconds != null ? Number(entry.marker_seconds) : entry.timestamp),
            marker_end_seconds: marker && marker.end_seconds != null ? Number(marker.end_seconds) : null,
            marker_screenshot: marker && marker.screenshot ? marker.screenshot : null,
            marker_stream: marker && marker.stream ? marker.stream : null,
            scene_file_width: scene.files && scene.files[0] ? Number(scene.files[0].width || 0) : 0,
            scene_file_height: scene.files && scene.files[0] ? Number(scene.files[0].height || 0) : 0,
            timestamp: entry.timestamp,
            snapshot_data: entry.snapshot_data || null
          });
        }
      });
    });
    images.forEach(image => {
      const raw = image.custom_fields && image.custom_fields[FIELD_KEY];
      if (!raw) return;
      let history;
      try { history = JSON.parse(raw); } catch (_) { return; }
      if (!Array.isArray(history)) return;
      history.forEach(entry => {
        if ((entry.performer_ids || []).map(String).includes(String(performerId))) {
          entries.push({ id: entry.id, date: entry.date, entity_type: 'image', image_id: String(image.id), image_title: image.title || ('Image #' + image.id), scene_title: image.title || ('Image #' + image.id) });
        }
      });
    });
    entries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return entries;
  }

  // Reuse history results between performer pages and wall cards to avoid
  // issuing repeated GraphQL requests while Stash re-renders the wall.
  async function getCachedPerformerHistory(performerId) {
    const key = String(performerId);
    const cached = performerHistoryCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;
    const promise = loadPerformerHistory(key);
    performerHistoryCache.set(key, { promise, expiresAt: Date.now() + 45000 });
    try {
      return await promise;
    } catch (error) {
      performerHistoryCache.delete(key);
      throw error;
    }
  }

  function invalidatePerformerHistory(performerIds) {
    (performerIds || []).forEach(id => performerHistoryCache.delete(String(id)));
  }

  function createCardCounter(performerId, entries) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'individual-o-card-pill';
    button.dataset.performerId = String(performerId);
    button.title = 'Consulter l’historique des O individuels';
    button.setAttribute('aria-label', 'O individuels : ' + entries.length);
    button.innerHTML = individualOIconHTML() + '<strong>' + entries.length + '</strong>';
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      openPerformerHistory(String(performerId), entries);
    });
    return button;
  }

  function ensureCardPopoverRow(card) {
    let popovers = card.querySelector('.card-popovers');
    if (popovers) return popovers;

    // Stash omits the popover row entirely when all native counts are zero.
    // Create a dedicated row in the same location so the independent count
    // remains visible even when the native O-counter is absent.
    const divider = document.createElement('hr');
    divider.className = 'individual-o-card-divider';
    popovers = document.createElement('div');
    popovers.className = 'card-popovers individual-o-card-popovers';
    card.appendChild(divider);
    card.appendChild(popovers);
    return popovers;
  }

  async function scanPerformerCards() {
    const visible = await areIndividualCountersVisible();
    if (!visible) {
      document.querySelectorAll('.performer-card .individual-o-card-pill, .performer-card .individual-o-card-loading').forEach(node => node.remove());
      document.querySelectorAll('.performer-card .individual-o-card-popovers').forEach(row => {
        const card = row.closest('.performer-card');
        const divider = card && card.querySelector(':scope > .individual-o-card-divider');
        row.remove();
        if (divider) divider.remove();
      });
      return;
    }
    document.querySelectorAll('.performer-card').forEach(card => {
      const link = card.querySelector('a[href*="/performers/"]');
      if (!link) return;
      const match = link.getAttribute('href').match(/\/performers\/(\d+)/i);
      if (!match) return;
      const performerId = match[1];
      const popovers = ensureCardPopoverRow(card);
      const existing = popovers.querySelector('.individual-o-card-pill, .individual-o-card-loading');
      if (existing && existing.dataset.performerId === performerId) return;
      if (existing) existing.remove();

      const placeholder = document.createElement('button');
      placeholder.type = 'button';
      placeholder.className = 'individual-o-card-pill individual-o-card-loading';
      placeholder.dataset.performerId = performerId;
      placeholder.disabled = true;
      placeholder.innerHTML = individualOIconHTML() + '<strong>…</strong>';

      // In Stash v0.31.1 the native performer O counter is the only
      // .count-button in this ButtonGroup. Insert immediately after it.
      // If the native counter is zero Stash omits it, so append our own pill.
      const nativeOCounter = popovers.querySelector('.count-button');
      if (nativeOCounter) nativeOCounter.insertAdjacentElement('afterend', placeholder);
      else popovers.appendChild(placeholder);

      getCachedPerformerHistory(performerId).then(entries => {
        if (!placeholder.isConnected || placeholder.dataset.performerId !== performerId) return;
        placeholder.replaceWith(createCardCounter(performerId, entries));
      }).catch(error => {
        if (!placeholder.isConnected) return;
        placeholder.classList.add('has-error');
        placeholder.disabled = true;
        placeholder.querySelector('strong').textContent = '!';
        placeholder.title = 'Erreur de chargement : ' + error.message;
        console.error('[Individual O] Erreur compteur vignette', error);
      });
    });
  }

  function refreshPerformerCards(performerIds) {
    const ids = new Set((performerIds || []).map(String));
    document.querySelectorAll('.performer-card .individual-o-card-pill').forEach(node => {
      if (ids.has(node.dataset.performerId)) node.remove();
    });
    scanPerformerCards();
  }

  // Keep the profile counter beside the native rating/O controls, as in v0.2.1.
  function findPerformerCounterHost() {
    return document.querySelector('#performer-page .quality-group');
  }

  async function renderPerformerCounter(performerId) {
    // Only the newest render for the current performer may insert/update a badge.
    removePerformerCounter();
    const renderToken = ++performerCounterRenderToken;

    if (!(await areIndividualCountersVisible())) return;
    if (renderToken !== performerCounterRenderToken || currentPerformerId() !== performerId) return;

    const host = findPerformerCounterHost();
    if (!host) return;

    // A previous overlapping render or a Stash re-render may have left a badge behind.
    document.querySelectorAll('[id="individual-o-performer-counter"]').forEach(node => node.remove());
    if (renderToken !== performerCounterRenderToken || currentPerformerId() !== performerId) return;

    const counter = document.createElement('div');
    counter.id = 'individual-o-performer-counter';
    counter.innerHTML = '<button type="button" class="individual-o-profile-badge" disabled>' + individualOIconHTML() + '<strong>…</strong></button>';
    host.appendChild(counter);

    try {
      const entries = await getCachedPerformerHistory(performerId);
      if (
        renderToken !== performerCounterRenderToken ||
        !counter.isConnected ||
        currentPerformerId() !== performerId
      ) return;

      const button = counter.querySelector('button');
      button.disabled = false;
      button.querySelector('strong').textContent = String(entries.length);
      button.title = 'Consulter l’historique des O individuels';
      button.addEventListener('click', () => openPerformerHistory(performerId, entries));
    } catch (error) {
      if (renderToken !== performerCounterRenderToken || !counter.isConnected) return;
      counter.querySelector('strong').textContent = '!';
      counter.querySelector('button').title = 'Erreur de chargement : ' + error.message;
      console.error('[Individual O] Erreur compteur performeur', error);
    }
  }

  function openPerformerHistory(performerId, entries) {
    closeModal();
    const backdrop = document.createElement('div');
    backdrop.id = 'individual-o-modal-backdrop';
    backdrop.className = 'individual-o-backdrop';
    const rows = entries.length ? entries.map(entry => {
      const isImage = entry.entity_type === 'image';
      const entityUrl = isImage
        ? '/images/' + encodeURIComponent(entry.image_id)
        : '/scenes/' + encodeURIComponent(entry.scene_id);
      const thumb = isImage
        ? '<a class="individual-o-history-thumb-link" href="' + entityUrl + '" title="Ouvrir l’image"><img class="individual-o-history-marker-thumb" src="/image/' + encodeURIComponent(entry.image_id) + '/thumbnail" alt="" loading="lazy"></a>'
        : (entry.snapshot_data
          ? '<a class="individual-o-history-thumb-link" href="' + entityUrl + (entry.timestamp != null ? '?t=' + encodeURIComponent(Math.floor(Number(entry.timestamp))) : '') + '" title="Ouvrir la scène au moment de l’O individuel"><img class="individual-o-history-marker-thumb" src="' + escapeHTML(entry.snapshot_data) + '" alt="Capture vidéo au moment de l’O individuel" loading="lazy"></a>'
          : (entry.marker_id
            ? '<a class="individual-o-history-thumb-link" href="' + entityUrl + (entry.marker_seconds != null ? '?t=' + encodeURIComponent(Math.floor(Number(entry.marker_seconds))) : '') + '" title="Ouvrir la scène au marqueur ' + escapeHTML(entry.marker_title || '') + '"><img class="individual-o-history-marker-thumb" src="/scene/' + encodeURIComponent(entry.scene_id) + '/scene_marker/' + encodeURIComponent(entry.marker_id) + '/screenshot" alt="" loading="lazy"></a>'
            : ''));
      return '<div class="individual-o-history-row">' + thumb + '<div class="individual-o-history-main"><div class="individual-o-history-date">' + escapeHTML(formatDate(entry.date)) + '</div>' +
        '<a class="individual-o-scene-link" href="' + entityUrl + '">' + escapeHTML(entry.scene_title) + '</a></div>' +
        '</div>';
    }).join('') : '<p class="individual-o-empty">Aucun O individuel enregistré pour ce performeur.</p>';
    backdrop.innerHTML = '<section class="individual-o-modal" role="dialog" aria-modal="true" aria-label="Historique des O individuels">' +
      '<header class="individual-o-header"><div><div class="individual-o-kicker">INDIVIDUAL O</div><h2>Historique individuel</h2></div><button class="individual-o-close" type="button" aria-label="Fermer">×</button></header>' +
      '<div class="individual-o-content"><div class="individual-o-scene-title">' + entries.length + (ioIsFrench ? ' O individuel(s)' : ' Individual O(s)') + '</div>' + rows + '</div></section>';
    document.body.appendChild(backdrop);
    backdrop.querySelector('.individual-o-close').addEventListener('click', closeModal);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeModal(); });
  }

  function renderLauncher(sceneId) {
    const root = ensureRoot();
    root.innerHTML = '';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'individual-o-launcher';
    button.innerHTML = individualOIconHTML('individual-o-launcher-icon') + '<span>' + (ioIsFrench ? 'Enregistrer un O individuel' : 'Record an Individual O') + '</span>';
    button.title = ioIsFrench ? 'Enregistrer un O pour un ou plusieurs performeurs de cette scène' : 'Record an O for one or more performers in this scene';
    button.addEventListener('click', () => openManager(sceneId));
    root.appendChild(button);
    placeLauncher(root);
  }

  // Never interpret corrupted history as an empty history. Returning [] after a
  // JSON parse error could cause the next save to overwrite valid user data.
  function parseStoredHistory(raw, entityLabel) {
    if (raw == null || raw === '') return [];
    let parsed;
    try {
      parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (error) {
      console.error('[Individual O] Historique illisible pour ' + entityLabel + '. Aucune écriture ne sera effectuée.', error);
      throw new Error('L’historique Individual O de ' + entityLabel + ' est illisible. Aucune modification n’a été enregistrée afin de protéger tes données. Vérifie la base Stash ou restaure une sauvegarde.');
    }
    if (!Array.isArray(parsed)) {
      console.error('[Individual O] Format d’historique invalide pour ' + entityLabel + '.');
      throw new Error('Le format de l’historique Individual O de ' + entityLabel + ' est invalide. Aucune modification n’a été enregistrée afin de protéger tes données.');
    }
    return parsed;
  }

  async function loadScene(sceneId) {
    const data = await gql(`query IndividualOScene($id: ID!) {
      findScene(id: $id) {
        id title custom_fields o_history
        performers { id name }
        scene_markers { id title seconds primary_tag { id name } tags { id name } }
      }
    }`, { id: sceneId });
    if (!data || !data.findScene) throw new Error('Scène introuvable.');
    const scene = data.findScene;
    const raw = scene.custom_fields && scene.custom_fields[FIELD_KEY];
    const history = parseStoredHistory(raw, 'la scène #' + sceneId);
    return { scene, history };
  }

  // Index local des images portant des O individuels. Il est alimenté à
  // l'ouverture d'une image déjà annotée et à chaque enregistrement ; aucune
  // recherche globale dans les centaines de milliers d'images n'est nécessaire.
  const IMAGE_INDEX_KEY = 'individual-o-image-index-v1';
  const IMAGE_INDEX_CONFIG_KEY = 'image_index_v1';
  let persistentImageIndex = null;
  let persistentImageIndexPromise = null;
  let imageIndexWritePromise = Promise.resolve();

  async function readIndividualImageIndex() {
    if (persistentImageIndex) return persistentImageIndex.slice();
    if (persistentImageIndexPromise) return persistentImageIndexPromise;
    persistentImageIndexPromise = (async () => {
      const data = await gql(`query IndividualOImageIndexConfig {
        configuration { plugins(include: ["individual-o"]) }
      }`);
      const configs = data && data.configuration && data.configuration.plugins;
      const pluginConfig = configs && (configs['individual-o'] || configs);
      const stored = pluginConfig && pluginConfig[IMAGE_INDEX_CONFIG_KEY];
      if (stored != null && !Array.isArray(stored)) {
        throw new Error('L’index des images Individual O enregistré dans Stash est invalide. Aucune entrée ne sera supprimée.');
      }
      persistentImageIndex = Array.from(new Set((stored || []).map(String)));
      return persistentImageIndex.slice();
    })();
    try { return await persistentImageIndexPromise; }
    finally { persistentImageIndexPromise = null; }
  }

  async function persistIndividualImageIndex(ids) {
    const normalized = Array.from(new Set((ids || []).map(String)));
    imageIndexWritePromise = imageIndexWritePromise.catch(() => {}).then(async () => {
      const currentData = await gql(`query IndividualOReadPluginConfig {
        configuration { plugins(include: ["individual-o"]) }
      }`);
      const configs = currentData && currentData.configuration && currentData.configuration.plugins;
      const existing = configs && (configs['individual-o'] || configs);
      const merged = Object.assign({}, existing || {}, { [IMAGE_INDEX_CONFIG_KEY]: normalized });
      const result = await gql(`mutation IndividualOWritePluginConfig($input: Map!) {
        configurePlugin(plugin_id: "individual-o", input: $input)
      }`, { input: merged });
      const verifyData = await gql(`query IndividualOVerifyImageIndexConfig {
        configuration { plugins(include: ["individual-o"]) }
      }`);
      const verifyConfigs = verifyData && verifyData.configuration && verifyData.configuration.plugins;
      const verifyPlugin = verifyConfigs && (verifyConfigs['individual-o'] || verifyConfigs);
      const verified = verifyPlugin && verifyPlugin[IMAGE_INDEX_CONFIG_KEY];
      if (!Array.isArray(verified) ||
          JSON.stringify(Array.from(new Set(verified.map(String))).sort()) !==
          JSON.stringify(normalized.slice().sort())) {
        throw new Error('La vérification de l’index des images Individual O a échoué.');
      }
      return result;
    });
    try { await imageIndexWritePromise; }
    catch (error) {
      console.error('[Individual O] Échec de sauvegarde de l’index dans Stash.', error);
      throw error;
    }
  }

  async function updateIndividualImageIndex(imageId, hasEntries) {
    const id = String(imageId);
    return enqueueHistoryWrite('image-index', async () => {
      const previous = await readIndividualImageIndex();
      const ids = previous.filter(value => value !== id);
      if (hasEntries) ids.push(id);
      const normalized = Array.from(new Set(ids));
      await persistIndividualImageIndex(normalized);
      persistentImageIndex = normalized;
    });
  }

  // Full, read-only scan used to repair/rebuild the server-side index from
  // actual image custom fields. Any unreadable image aborts the rebuild;
  // the existing index is left untouched rather than silently dropping IDs.
  async function rebuildIndividualImageIndex(onProgress, shouldCancel) {
    const pageSize = 500;
    const first = await gql(`query IndividualOImageRebuildCount {
      findImages(filter: { per_page: 1, page: 1 }) { count images { id } }
    }`);
    if (!first || !first.findImages || !Number.isFinite(Number(first.findImages.count))) {
      throw new Error('Impossible de déterminer le nombre total d’images Stash. L’index existant est conservé.');
    }
    const total = Number(first.findImages.count);
    const pages = Math.ceil(total / pageSize);
    const ids = [];
    for (let page = 1; page <= pages; page++) {
      if (shouldCancel && shouldCancel()) throw new Error('Reconstruction interrompue. L’index précédent est conservé.');
      const data = await gql(`query IndividualOImageRebuildPage($page: Int!, $perPage: Int!) {
        findImages(filter: { per_page: $perPage, page: $page }) {
          images { id custom_fields }
        }
      }`, { page, perPage: pageSize });
      if (!data || !data.findImages || !Array.isArray(data.findImages.images)) {
        throw new Error('Lecture incomplète de la bibliothèque d’images (page ' + page + '). L’index existant est conservé.');
      }
      for (const image of data.findImages.images) {
        const raw = image.custom_fields && image.custom_fields[FIELD_KEY];
        const history = parseStoredHistory(raw, 'l’image #' + image.id);
        if (history.length) ids.push(String(image.id));
      }
      if (typeof onProgress === 'function') onProgress({ page, pages, scanned: Math.min(page * pageSize, total), total, indexed: ids.length });
    }
    if (shouldCancel && shouldCancel()) throw new Error('Reconstruction interrompue. L’index précédent est conservé.');
    const normalized = Array.from(new Set(ids));
    await persistIndividualImageIndex(normalized);
    persistentImageIndex = normalized;
    try { localStorage.removeItem(IMAGE_INDEX_KEY); } catch (_) {}
    return normalized;
  }

  async function loadImage(imageId) {
    const data = await gql(`query IndividualOImage($id: ID!) {
      findImage(id: $id) { id title date custom_fields performers { id name image_path favorite rating100 } }
    }`, { id: imageId });
    if (!data || !data.findImage) throw new Error('Image introuvable.');
    const image = data.findImage;
    const raw = image.custom_fields && image.custom_fields[FIELD_KEY];
    const history = parseStoredHistory(raw, 'l’image #' + imageId);
    // La lecture ne modifie jamais l’index : seuls les enregistrements et
    // la reconstruction manuelle peuvent le mettre à jour.
    return { image, history };
  }

  async function saveImageHistory(imageId, history) {
    if (!Array.isArray(history)) throw new Error('Sauvegarde refusée : l’historique de l’image n’est pas une liste valide.');
    const value = JSON.stringify(history);
    return enqueueHistoryWrite('image:' + imageId, async () => {
      const result = await gql(`mutation IndividualOSaveImage($input: ImageUpdateInput!) {
        imageUpdate(input: $input) { id }
      }`, { input: { id: String(imageId), custom_fields: { partial: { [FIELD_KEY]: value } } } });
      if (!result || !result.imageUpdate || String(result.imageUpdate.id) !== String(imageId)) {
        throw new Error('Stash n’a pas confirmé la sauvegarde de l’historique de l’image #' + imageId + '.');
      }
      const verification = await gql(`query IndividualOVerifyImageHistory($id: ID!) {
        findImage(id: $id) { id custom_fields }
      }`, { id: String(imageId) });
      const stored = verification && verification.findImage && verification.findImage.custom_fields
        ? verification.findImage.custom_fields[FIELD_KEY] : null;
      if (stored !== value) {
        throw new Error('La vérification après sauvegarde a échoué pour l’image #' + imageId + '. Les données affichées n’ont pas été confirmées par Stash.');
      }
      await updateIndividualImageIndex(imageId, history.length > 0);
      invalidateIndividualSortCache();
      globalHistoryCache = null;
      performerHistoryCache.clear();
    // Le panneau de l'image est géré séparément de l'arbre React Stash.
    // Le recharger ici garantit l'actualisation après création, édition ou suppression.
      await renderImageSidebarIndividualHistory(imageId, true);
      return true;
    });
  }

  function ensureImageHeaderLauncher(imageId) {
    const existing = document.getElementById('individual-o-image-header-launcher');
    const toolbar = document.querySelector('.image-toolbar');
    if (!toolbar) { if (existing) existing.remove(); return; }
    const groups = toolbar.querySelectorAll('.image-toolbar-group');
    const actionGroup = groups.length > 1 ? groups[1] : toolbar;
    const operations = Array.from(actionGroup.children).find(child =>
      child.querySelector && child.querySelector('button.dropdown-toggle')
    ) || null;
    if (existing && existing.dataset.imageId === String(imageId) && existing.parentElement === actionGroup) {
      if (operations && existing.nextElementSibling !== operations) actionGroup.insertBefore(existing, operations);
      return;
    }
    if (existing) existing.remove();
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'individual-o-image-header-launcher';
    button.className = 'individual-o-header-launcher minimal btn btn-secondary';
    button.dataset.imageId = String(imageId);
    button.innerHTML = individualOIconHTML('individual-o-launcher-icon');
    button.title = 'Enregistrer un O individuel';
    button.setAttribute('aria-label', 'Enregistrer un O individuel');
    button.addEventListener('click', () => openImageManager(imageId));
    if (operations) actionGroup.insertBefore(button, operations);
    else actionGroup.appendChild(button);
  }

  function markerMatchesSelection(marker) {
    if (!marker) return false;
    if (markerSelectionMode === 'all') return true;
    if (markerSelectionMode === 'title') {
      return Boolean(newMarkerTitle) && String(marker.title || '').trim().toLocaleLowerCase() === newMarkerTitle.toLocaleLowerCase();
    }
    const configuredTag = newMarkerPrimaryTag.replace(/^#/, '').trim().toLocaleLowerCase();
    if (!configuredTag) return false;
    const names = [marker.primary_tag && marker.primary_tag.name]
      .concat((Array.isArray(marker.tags) ? marker.tags : []).map(tag => tag && tag.name))
      .filter(Boolean)
      .map(name => String(name).trim().replace(/^#/, '').toLocaleLowerCase());
    return names.includes(configuredTag);
  }

  function markerSelectionDescription() {
    if (markerSelectionMode === 'all') return ioIsFrench ? 'tous les marqueurs' : 'all markers';
    if (markerSelectionMode === 'title') return '« ' + (newMarkerTitle || '—') + ' »';
    return 'tag « ' + (newMarkerPrimaryTag || '—') + ' »';
  }

  function findSploogeMarker(scene, timestamp) {
    // In 'all' mode, markers are shown for explicit manual selection only.
    // Never auto-associate an arbitrary nearby marker.
    if (markerSelectionMode === 'all') return null;
    if (timestamp == null || !Number.isFinite(Number(timestamp))) return null;
    const markers = (scene && scene.scene_markers) || [];
    const matches = markers.filter(marker => {
      const selectionMatches = markerMatchesSelection(marker);
      const seconds = Number(marker.seconds);
      return selectionMatches && Number.isFinite(seconds) && Math.abs(seconds - Number(timestamp)) <= MARKER_TOLERANCE_SECONDS;
    });
    if (!matches.length) return null;
    matches.sort((a, b) => Math.abs(Number(a.seconds) - Number(timestamp)) - Math.abs(Number(b.seconds) - Number(timestamp)));
    return matches[0];
  }

  function applyMarkerAssociation(entry, scene) {
    if (markerSelectionMode === 'all') {
      // In all mode, selection is always explicit. Preserve any existing
      // marker_id when an entry's date/timestamp is edited.
      const existing = entry.marker_id
        ? ((scene && scene.scene_markers) || []).find(item => String(item.id) === String(entry.marker_id))
        : null;
      if (existing) {
        entry.marker_title = existing.title || entry.marker_title || '';
        entry.marker_seconds = Number(existing.seconds);
      }
      return existing || null;
    }
    const marker = findSploogeMarker(scene, entry.timestamp);
    if (marker) {
      entry.marker_id = String(marker.id);
      entry.marker_title = marker.title || newMarkerTitle;
      entry.marker_seconds = Number(marker.seconds);
    } else {
      delete entry.marker_id;
      delete entry.marker_title;
      delete entry.marker_seconds;
    }
    return marker;
  }

  async function createSploogeMarker(sceneId, seconds) {
    const tagData = await gql(`query IndividualOFindSploogesTag {
      allTags { id name }
    }`);
    const tag = (tagData.allTags || []).find(item =>
      String(item.name || '').trim().replace(/^#/, '').toLocaleLowerCase() === newMarkerPrimaryTag.replace(/^#/, '').toLocaleLowerCase()
    );
    if (!tag) throw new Error('Le tag principal « ' + newMarkerPrimaryTag + ' » est introuvable. Aucun marqueur n’a été créé.');

    const result = await gql(`mutation IndividualOCreateSploogeMarker($input: SceneMarkerCreateInput!) {
      sceneMarkerCreate(input: $input) { id title seconds }
    }`, {
      input: {
        scene_id: String(sceneId),
        title: newMarkerTitle,
        seconds: Number(seconds),
        primary_tag_id: String(tag.id),
        tag_ids: [String(tag.id)]
      }
    });
    if (!result || !result.sceneMarkerCreate) throw new Error('Stash n’a pas confirmé la création du marqueur « ' + newMarkerTitle + ' ».');
    return result.sceneMarkerCreate;
  }

  // Optional interoperability with Advanced Marker Studio (AMS).
  // AMS 0.6.16 stores markerMeta in Stash plugin configuration, not localStorage.
  // We only write to AMS when its plugin configuration already exists. This keeps
  // Individual O fully independent when AMS is not installed.
  async function associatePerformersWithAMSMarker(markerId, performerIds) {
    try {
      if (markerId == null || !Array.isArray(performerIds) || !performerIds.length) return false;

      const configData = await gql(`query IndividualOReadAMSConfig {
        configuration { plugins }
      }`);
      const plugins = configData && configData.configuration && configData.configuration.plugins;
      if (!plugins || !Object.prototype.hasOwnProperty.call(plugins, 'advanced-marker-studio')) {
        return false;
      }

      const amsConfig = plugins['advanced-marker-studio'] || {};
      let markerMeta = {};
      const rawMeta = amsConfig.markerMeta;
      if (rawMeta != null && rawMeta !== '') {
        markerMeta = typeof rawMeta === 'string' ? JSON.parse(rawMeta) : rawMeta;
      }
      if (!markerMeta || typeof markerMeta !== 'object' || Array.isArray(markerMeta)) {
        console.warn('[Individual O] Métadonnées AMS invalides : association ignorée.');
        return false;
      }

      const key = String(markerId);
      const current = markerMeta[key] && typeof markerMeta[key] === 'object' && !Array.isArray(markerMeta[key])
        ? markerMeta[key]
        : {};
      const existingIds = Array.isArray(current.performerIds) ? current.performerIds.map(String) : [];
      const mergedIds = [...new Set([...existingIds, ...performerIds.map(String).filter(Boolean)])];
      const nextMarkerMeta = {
        ...markerMeta,
        [key]: { ...current, performerIds: mergedIds }
      };

      // Preserve every existing AMS setting; only replace its markerMeta field.
      const nextConfig = { ...amsConfig, markerMeta: JSON.stringify(nextMarkerMeta) };
      await gql(`mutation IndividualOSaveAMSMarkerMeta($input: Map!) {
        configurePlugin(plugin_id: "advanced-marker-studio", input: $input)
      }`, { input: nextConfig });
      return true;
    } catch (error) {
      // Optional integration: never block or roll back the Individual O entry.
      console.warn('[Individual O] Association AMS ignorée (intégration facultative) :', error);
      return false;
    }
  }

  // Serialize writes per entity inside this browser instance. This prevents
  // overlapping mutations from racing each other; read-back verification below
  // detects failed or overwritten writes instead of reporting false success.
  const historyWriteQueues = new Map();
  function enqueueHistoryWrite(entityKey, task) {
    const key = String(entityKey);
    const previous = historyWriteQueues.get(key) || Promise.resolve();
    const current = previous.catch(() => {}).then(task);
    historyWriteQueues.set(key, current);
    return current.finally(() => {
      if (historyWriteQueues.get(key) === current) historyWriteQueues.delete(key);
    });
  }

  async function saveHistory(sceneId, history) {
    if (!Array.isArray(history)) throw new Error('Sauvegarde refusée : l’historique de la scène n’est pas une liste valide.');
    const value = JSON.stringify(history);
    return enqueueHistoryWrite('scene:' + sceneId, async () => {
      const result = await gql(`mutation IndividualOSave($input: SceneUpdateInput!) {
        sceneUpdate(input: $input) { id }
      }`, {
        input: {
          id: sceneId,
          custom_fields: { partial: { [FIELD_KEY]: value } }
        }
      });
      if (!result || !result.sceneUpdate || String(result.sceneUpdate.id) !== String(sceneId)) {
        throw new Error('Stash n’a pas confirmé la sauvegarde de l’historique de la scène #' + sceneId + '.');
      }
      const verification = await gql(`query IndividualOVerifySceneHistory($id: ID!) {
        findScene(id: $id) { id custom_fields }
      }`, { id: sceneId });
      const stored = verification && verification.findScene && verification.findScene.custom_fields
        ? verification.findScene.custom_fields[FIELD_KEY] : null;
      if (stored !== value) {
        throw new Error('La vérification après sauvegarde a échoué pour la scène #' + sceneId + '. Les données affichées n’ont pas été confirmées par Stash.');
      }
      invalidateIndividualSortCache();
      return true;
    });
  }

  function formatDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'short', timeStyle: 'short'
    }).format(date);
  }

  function formatDateOnly(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' }).format(date);
  }

  function closeModal() {
    const modal = document.getElementById('individual-o-modal-backdrop');
    if (modal) modal.remove();
  }

  function showIndividualDialog(options) {
    const config = Object.assign({
      title: 'Individual O',
      message: '',
      detail: '',
      buttons: [{ value: 'confirm', label: 'Confirmer', className: 'is-primary' }, { value: 'cancel', label: 'Annuler', className: '' }]
    }, options || {});
    return new Promise(resolve => {
      const backdrop = document.createElement('div');
      backdrop.className = 'individual-o-dialog-backdrop';
      backdrop.innerHTML = '<section class="individual-o-dialog" role="alertdialog" aria-modal="true" aria-labelledby="individual-o-dialog-title" aria-describedby="individual-o-dialog-message">' +
        '<header class="individual-o-dialog-header"><span class="individual-o-kicker">INDIVIDUAL O</span><button type="button" class="individual-o-dialog-close" aria-label="Fermer">×</button></header>' +
        '<div class="individual-o-dialog-body"><h3 id="individual-o-dialog-title"></h3><p id="individual-o-dialog-message"></p><p class="individual-o-dialog-detail"></p></div>' +
        '<footer class="individual-o-dialog-actions"></footer></section>';
      const title = backdrop.querySelector('#individual-o-dialog-title');
      const message = backdrop.querySelector('#individual-o-dialog-message');
      const detail = backdrop.querySelector('.individual-o-dialog-detail');
      title.textContent = config.title;
      message.textContent = config.message;
      detail.textContent = config.detail || '';
      detail.hidden = !config.detail;
      const actions = backdrop.querySelector('.individual-o-dialog-actions');
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown, true);
        backdrop.remove();
        resolve(value);
      };
      config.buttons.forEach((item, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'individual-o-dialog-button' + (item.className ? ' ' + item.className : '');
        button.textContent = item.label;
        button.addEventListener('click', () => finish(item.value));
        actions.appendChild(button);
        if (index === 0) button.dataset.initialFocus = 'true';
      });
      const cancel = () => finish('cancel');
      backdrop.querySelector('.individual-o-dialog-close').addEventListener('click', cancel);
      backdrop.addEventListener('click', event => { if (event.target === backdrop) cancel(); });
      const onKeyDown = event => {
        if (event.key === 'Escape') { event.preventDefault(); cancel(); }
        if (event.key === 'Tab') {
          const focusable = Array.from(backdrop.querySelectorAll('button:not(:disabled)'));
          if (!focusable.length) return;
          const first = focusable[0], last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      };
      document.body.appendChild(backdrop);
      document.addEventListener('keydown', onKeyDown, true);
      const initial = backdrop.querySelector('[data-initial-focus="true"]');
      if (initial) initial.focus();
    });
  }

  function confirmIndividualDelete(detail) {
    return showIndividualDialog({
      title: 'Supprimer cet O individuel ?',
      message: 'Cette entrée sera supprimée définitivement de l’historique.',
      detail: detail || '',
      buttons: [
        { value: 'confirm', label: 'Supprimer', className: 'is-danger' },
        { value: 'cancel', label: 'Annuler', className: '' }
      ]
    }).then(value => value === 'confirm');
  }

  async function openManager(sceneId) {
    await loadMarkerSettings();
    // Mode A: freeze the playback position at the exact moment the modal opens.
    const capturedTimestamp = currentPlaybackTime();
    closeModal();
    const backdrop = document.createElement('div');
    backdrop.id = 'individual-o-modal-backdrop';
    backdrop.className = 'individual-o-backdrop';
    backdrop.innerHTML = '<section class="individual-o-modal" role="dialog" aria-modal="true" aria-label="Gestion des O individuels">' +
      '<header class="individual-o-header"><div><div class="individual-o-kicker">INDIVIDUAL O</div><h2>Gestion des O</h2></div><button class="individual-o-close" type="button" aria-label="Fermer">×</button></header>' +
      '<div class="individual-o-content"><p class="individual-o-loading">Chargement de la scène…</p></div></section>';
    document.body.appendChild(backdrop);
    backdrop.querySelector('.individual-o-close').addEventListener('click', closeModal);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeModal(); });
    const content = backdrop.querySelector('.individual-o-content');

    try {
      const { scene, history } = await loadScene(sceneId);
      const performers = scene.performers || [];
      const names = Object.fromEntries(performers.map(p => [String(p.id), p.name]));
      const sploogeMarkers = (scene.scene_markers || []).filter(marker =>
        markerMatchesSelection(marker) && Number.isFinite(Number(marker.seconds))
      ).sort((a, b) => Number(a.seconds) - Number(b.seconds));
      const markerChoices = sploogeMarkers.length ? sploogeMarkers.map(marker =>
        '<label class="individual-o-marker-choice"><input type="radio" name="individual-o-marker-choice" value="' + escapeHTML(marker.id) + '"><img src="/scene/' + encodeURIComponent(sceneId) + '/scene_marker/' + encodeURIComponent(marker.id) + '/screenshot" alt=""><span><strong>' + escapeHTML(marker.title || (ioIsFrench ? 'Marqueur sans titre' : 'Untitled marker')) + '</strong><small>' + escapeHTML(formatTimestamp(Number(marker.seconds))) + '</small></span></label>'
      ).join('') : '<p class="individual-o-empty">' + (ioIsFrench
        ? 'Aucun marqueur correspondant à ' + escapeHTML(markerSelectionDescription()) + ' dans cette scène. Tu peux tout de même enregistrer un O sans marqueur.'
        : 'No marker matching ' + escapeHTML(markerSelectionDescription()) + ' in this scene. You can still record an O without a marker.') + '</p>';
      const markerPickerTitle = markerSelectionMode === 'title'
        ? (ioIsFrench ? 'Choisir le marqueur ' : 'Choose marker ') + newMarkerTitle
        : markerSelectionMode === 'tag'
          ? (ioIsFrench ? 'Marqueurs avec le tag ' : 'Markers with tag ') + newMarkerPrimaryTag
          : (ioIsFrench ? 'Choisir un marqueur' : 'Choose a marker');
      content.innerHTML = '<div class="individual-o-scene-title">' + escapeHTML(scene.title || ('Scène #' + scene.id)) + '</div>' +
        '<div class="individual-o-marker-section"><div class="individual-o-section-title">' + escapeHTML(markerPickerTitle) + '</div>' +
        '<div class="individual-o-marker-choices">' + markerChoices + '</div></div>' +
        '<div class="individual-o-classic-date"><label for="individual-o-classic-o-select">Date de l’O individuel</label>' +
        '<select id="individual-o-classic-o-select" class="individual-o-classic-o-select">' +
        '<option value="">Maintenant (date et heure actuelles)</option>' +
        ((scene.o_history || []).slice().reverse().map((classicDate, index) =>
          '<option value="' + escapeHTML(classicDate) + '">' + (ioIsFrench ? 'O classique — ' : 'Classical O — ') + escapeHTML(formatDate(classicDate)) + '</option>'
        ).join('')) +
        '</select>' +
        '<div class="individual-o-classic-help">' + ((scene.o_history || []).length
          ? 'Tu peux réutiliser un O classique pour plusieurs attributions individuelles.'
          : 'Aucun O classique enregistré dans cette scène.') + '</div></div>' +
        '<div class="individual-o-section-title">À qui attribuer ce O ?</div>' +
        (performers.length ? '<div class="individual-o-select-all-wrap"><label class="individual-o-select-all"><input type="checkbox" class="individual-o-select-all-checkbox" ' + (selectAllPerformersByDefault ? 'checked' : '') + '><span>' + (ioIsFrench ? 'Tout sélectionner' : 'Select all') + '</span></label></div>' +
          '<div class="individual-o-performers">' + performers.map(p =>
          '<label class="individual-o-performer"><input type="checkbox" value="' + escapeHTML(p.id) + '" ' + (selectAllPerformersByDefault ? 'checked' : '') + '><span>' + escapeHTML(p.name) + '</span></label>'
        ).join('') + '</div>' : '<p class="individual-o-empty">Aucun performeur n’est associé à cette scène.</p>') +
        '<div class="individual-o-actions"><button type="button" class="individual-o-save" ' + (performers.length ? '' : 'disabled') + '>＋ ' + (ioIsFrench ? 'Enregistrer un O' : 'Record an O') + '</button><span class="individual-o-status" aria-live="polite"></span></div>' +
        '<div class="individual-o-divider"></div><div class="individual-o-section-title">' + (ioIsFrench ? 'Historique de cette scène' : 'History for this scene') + ' <span class="individual-o-count">' + history.length + '</span></div>' +
        '<div class="individual-o-history">' + renderHistory(history, names, null, sceneId) + '</div>';

      // Select all performers at once, while keeping individual choices editable.
      const selectAllPerformers = content.querySelector('.individual-o-select-all-checkbox');
      const performerCheckboxes = Array.from(content.querySelectorAll('.individual-o-performer input[type="checkbox"]'));
      if (selectAllPerformers) {
        selectAllPerformers.addEventListener('change', () => {
          performerCheckboxes.forEach(input => { input.checked = selectAllPerformers.checked; });
        });
        const syncSelectAllState = () => {
          const selectedCount = performerCheckboxes.filter(input => input.checked).length;
          selectAllPerformers.checked = performerCheckboxes.length > 0 && selectedCount === performerCheckboxes.length;
          selectAllPerformers.indeterminate = selectedCount > 0 && selectedCount < performerCheckboxes.length;
        };
        performerCheckboxes.forEach(input => input.addEventListener('change', syncSelectAllState));
      }

      // A selected marker can be deselected by clicking it again. Only one marker
      // can be selected at a time, matching the previous radio-button behavior.
      content.querySelectorAll('.individual-o-marker-choice input').forEach(input => {
        input.type = 'checkbox';
        input.addEventListener('change', () => {
          if (input.checked) {
            content.querySelectorAll('.individual-o-marker-choice input').forEach(other => {
              if (other !== input) other.checked = false;
            });
          }
        });
      });

      content.querySelector('.individual-o-save').addEventListener('click', async event => {
        const selected = Array.from(content.querySelectorAll('.individual-o-performer input:checked')).map(input => input.value);
        // Keep the bulk-selection mode active across consecutive saves when Select all is checked.
        const keepSelectAll = !!content.querySelector('.individual-o-select-all-checkbox')?.checked;
        const status = content.querySelector('.individual-o-status');
        if (!selected.length) {
          status.textContent = 'Sélectionne au moins un performeur.';
          status.className = 'individual-o-status is-error';
          return;
        }
        const button = event.currentTarget;
        // Refresh the marker settings at the point of saving. The manager may
        // have remained open while plugin settings changed, and cached values
        // must never bypass the no-marker confirmation.
        await loadMarkerSettings(true);
        const selectedMarkerIdBeforeSave = content.querySelector('input[name="individual-o-marker-choice"]:checked')?.value || '';
        let createMarkerAtCurrentTime = false;
        // Any save without a selected marker must capture the current video frame.
        // If the marker-creation prompt is disabled, the no-marker save remains
        // automatic, but it must never silently skip the snapshot.
        const canCreateMarker = Boolean(newMarkerTitle && newMarkerPrimaryTag);
        const mustAskHowToSaveWithoutMarker = !selectedMarkerIdBeforeSave &&
          (markerCreationPromptEnabled || !canCreateMarker);
        let saveWithoutMarkerChosen = !selectedMarkerIdBeforeSave && !mustAskHowToSaveWithoutMarker;
        if (mustAskHowToSaveWithoutMarker) {
          const markerChoice = await showIndividualDialog({
            title: canCreateMarker
              ? (ioIsFrench ? 'Aucun marqueur « ' + newMarkerTitle + ' » sélectionné' : 'No « ' + newMarkerTitle + ' » marker selected')
              : (ioIsFrench ? 'Aucun marqueur disponible' : 'No marker available'),
            message: ioIsFrench
              ? 'Comment veux-tu enregistrer cet O individuel ?'
              : 'How would you like to record this individual O?',
            detail: canCreateMarker
              ? (ioIsFrench
                  ? 'Tu peux créer automatiquement un marqueur « ' + newMarkerTitle + ' » associé au tag principal « ' + newMarkerPrimaryTag + ' » à la position actuelle de la vidéo, enregistrer l’O sans marqueur, ou annuler.'
                  : 'You can automatically create a « ' + newMarkerTitle + ' » marker associated with the primary tag « ' + newMarkerPrimaryTag + ' » at the current video position, save the O without a marker, or cancel.')
              : (ioIsFrench
                  ? 'Le titre du marqueur et/ou son tag principal ne sont pas renseignés dans les paramètres. Tu peux enregistrer l’O avec une capture vidéo, ou annuler.'
                  : 'The marker title and/or primary tag are not configured. You can save the O with a video snapshot, or cancel.'),
            buttons: [
              ...(canCreateMarker ? [{ value: 'create', label: ioIsFrench ? 'Créer le marqueur et l’O' : 'Create marker and O', className: 'is-primary' }] : []),
              { value: 'without', label: ioIsFrench ? 'Enregistrer sans marqueur' : 'Save without marker', className: canCreateMarker ? '' : 'is-primary' },
              { value: 'cancel', label: ioIsFrench ? 'Annuler' : 'Cancel', className: '' }
            ]
          });
          if (markerChoice === 'cancel') return;
          createMarkerAtCurrentTime = markerChoice === 'create';
          saveWithoutMarkerChosen = markerChoice === 'without';
        }
        button.disabled = true;
        status.textContent = 'Enregistrement…';
        status.className = 'individual-o-status';
        try {
          // Capture only when the user explicitly chooses "Save without marker".
          // This stores the exact frame currently displayed by the video player.
          const snapshotTimestamp = saveWithoutMarkerChosen ? currentPlaybackTime() : null;
          const noMarkerSnapshot = saveWithoutMarkerChosen ? captureCurrentVideoFrame() : null;
          const fresh = await loadScene(sceneId);
          const entries = fresh.history;
          const classicODate = content.querySelector('#individual-o-classic-o-select')?.value || '';
          const selectedDate = classicODate ? new Date(classicODate) : new Date();
          if (Number.isNaN(selectedDate.getTime())) throw new Error('La date de l’O classique sélectionné est invalide.');
          const selectedMarkerId = content.querySelector('input[name="individual-o-marker-choice"]:checked')?.value || '';
          let selectedMarker = selectedMarkerId
            ? (fresh.scene.scene_markers || []).find(marker => String(marker.id) === String(selectedMarkerId))
            : null;
          if (selectedMarkerId && !selectedMarker) throw new Error('Le marqueur sélectionné est introuvable. Recharge la fenêtre.');
          let markerCreatedForThisEntry = false;
          if (!selectedMarker && createMarkerAtCurrentTime) {
            const currentTime = currentPlaybackTime();
            if (currentTime == null) throw new Error('Impossible de récupérer la position actuelle de la vidéo. Aucun marqueur n’a été créé.');
            selectedMarker = await createSploogeMarker(sceneId, currentTime);
            markerCreatedForThisEntry = true;
          }
          const newEntry = {
            id: makeId(), date: selectedDate.toISOString(), performer_ids: selected,
            timestamp: selectedMarker ? Number(selectedMarker.seconds) :
              (snapshotTimestamp == null ? capturedTimestamp : snapshotTimestamp)
          };
          if (selectedMarker) {
            newEntry.marker_id = String(selectedMarker.id);
            newEntry.marker_title = selectedMarker.title || newMarkerTitle;
            newEntry.marker_seconds = Number(selectedMarker.seconds);
          } else if (noMarkerSnapshot) {
            newEntry.snapshot_data = noMarkerSnapshot;
          }
          entries.unshift(newEntry);
          await saveHistory(sceneId, entries);

          // Add the selected performers to AMS metadata only for a marker created here.
          // Failure is non-fatal and never rolls back or blocks the Individual O entry.
          if (markerCreatedForThisEntry && selectedMarker) {
            associatePerformersWithAMSMarker(selectedMarker.id, selected);
          }

          // Lorsque « Maintenant » est sélectionné, créer aussi l'événement
          // O natif Stash avec exactement le même timestamp que l'entrée individuelle.
          // Une date classique réutilisée (sélecteur non vide) ne déclenche jamais cette action.
          let classicOCreationError = null;
          let classicOCreated = false;
          const syncClassicSceneO = !classicODate && await isClassicSceneSyncEnabled();
          if (syncClassicSceneO) {
            try {
              const classicOResult = await gql(`mutation IndividualOCreateClassicO($id: ID!, $times: [Timestamp!]) {
                sceneAddO(id: $id, times: $times) { count history }
              }`, {
                id: String(sceneId),
                times: [selectedDate.toISOString()]
              });
              classicOCreated = !!(classicOResult && classicOResult.sceneAddO);
              const cacheUpdated = updateNativeSceneApolloCache(sceneId, classicOResult && classicOResult.sceneAddO);
              if (classicOCreated) updateNativePerformerApolloCache(selected);
              if (!cacheUpdated) {
                const client = window.__individualOApolloClient;
                if (client && typeof client.refetchQueries === 'function') {
                  await client.refetchQueries({ include: ['FindScene'] });
                }
              }
            } catch (classicError) {
              classicOCreationError = classicError;
            }
          }

          renderSceneSidebarIndividualHistory(sceneId, true);
          markerCounterCache.delete(String(sceneId));
          scheduleMarkerCounterScan(true);
          invalidatePerformerHistory(selected);
          refreshPerformerCards(selected);
          if (keepSelectAll) {
            // The user intentionally enabled Select all; keep every performer selected
            // for the next O without requiring them to toggle the master checkbox again.
            content.querySelectorAll('.individual-o-performer input[type="checkbox"]').forEach(checkbox => {
              checkbox.checked = true;
            });
            const selectAllCheckbox = content.querySelector('.individual-o-select-all-checkbox');
            if (selectAllCheckbox) {
              selectAllCheckbox.checked = true;
              selectAllCheckbox.indeterminate = false;
            }
          } else {
            selected.forEach(id => {
              const checkbox = content.querySelector('.individual-o-performer input[value="' + CSS.escape(id) + '"]');
              if (checkbox) checkbox.checked = false;
            });
            const selectAllCheckbox = content.querySelector('.individual-o-select-all-checkbox');
            if (selectAllCheckbox) {
              const remainingSelected = content.querySelectorAll('.individual-o-performer input[type="checkbox"]:checked').length;
              selectAllCheckbox.checked = performerCheckboxes.length > 0 && remainingSelected === performerCheckboxes.length;
              selectAllCheckbox.indeterminate = remainingSelected > 0 && remainingSelected < performerCheckboxes.length;
            }
          }
          content.querySelector('.individual-o-count').textContent = entries.length;
          content.querySelector('.individual-o-history').innerHTML = renderHistory(entries, names, null, sceneId);
          if (classicOCreationError) {
            status.textContent = ioIsFrench
              ? 'O individuel enregistré, mais la création de l’O classique a échoué : ' + (classicOCreationError.message || 'erreur GraphQL inconnue') + '.'
              : 'Individual O recorded, but classic O creation failed: ' + (classicOCreationError.message || 'unknown GraphQL error') + '.';
            status.className = 'individual-o-status is-error';
          } else if (syncClassicSceneO) {
            status.textContent = ioIsFrench
              ? 'O individuel et O classique enregistrés à la même date et heure.' +
                (selectedMarker ? ' Marqueur Splooge : ' + formatTimestamp(selectedMarker.seconds) + '.' : ' Aucun marqueur Splooge associé.')
              : 'Individual O and classic O recorded at the same date and time.' +
                (selectedMarker ? ' Splooge marker: ' + formatTimestamp(selectedMarker.seconds) + '.' : ' No associated Splooge marker.');
            status.className = 'individual-o-status is-success';
          } else {
            status.textContent = ioIsFrench
              ? (selectedMarker
                  ? 'O enregistré et associé au marqueur Splooge (' + formatTimestamp(selectedMarker.seconds) + ').'
                  : 'O enregistré sans marqueur Splooge associé.')
              : (selectedMarker
                  ? 'O recorded and associated with the Splooge marker (' + formatTimestamp(selectedMarker.seconds) + ').'
                  : 'O recorded without an associated Splooge marker.');
            status.className = 'individual-o-status is-success';
          }
        } catch (error) {
          status.textContent = error.message || 'Échec de l’enregistrement.';
          status.className = 'individual-o-status is-error';
        } finally {
          button.disabled = false;
        }
      });

      content.querySelector('.individual-o-history').addEventListener('click', async event => {
        const editButton = event.target.closest('[data-edit-entry]');
        const cancelButton = event.target.closest('[data-cancel-edit]');
        const saveButton = event.target.closest('[data-save-date]');
        const seekButton = event.target.closest('[data-seek-timestamp]');
        const deleteButton = event.target.closest('[data-delete-entry]');
        const historyNode = content.querySelector('.individual-o-history');

        if (seekButton) {
          event.preventDefault();
          event.stopPropagation();
          seekToTimestamp(Number(seekButton.dataset.seekTimestamp));
          return;
        }

        if (editButton) {
          const entryId = editButton.dataset.editEntry;
          const fresh = await loadScene(sceneId);
          historyNode.innerHTML = renderHistory(fresh.history, names, entryId, sceneId);
          const input = historyNode.querySelector('[data-date-input]');
          if (input) { input.focus(); input.select(); }
          return;
        }

        if (cancelButton) {
          const fresh = await loadScene(sceneId);
          historyNode.innerHTML = renderHistory(fresh.history, names, null, sceneId);
          return;
        }

        if (saveButton) {
          const entryId = saveButton.dataset.saveDate;
          const input = historyNode.querySelector('[data-date-input="' + CSS.escape(entryId) + '"]');
          const newDate = input ? parseLocalDateTime(input.value) : null;
          const timestampInput = historyNode.querySelector('[data-timestamp-input="' + CSS.escape(entryId) + '"]');
          const newTimestamp = timestampInput && timestampInput.value.trim() ? parseTimestamp(timestampInput.value) : null;
          if (!newDate || (timestampInput && timestampInput.value.trim() && newTimestamp == null)) {
            window.alert('Date, heure ou position vidéo invalide. Utilise MM:SS ou HH:MM:SS pour la position.');
            return;
          }
          saveButton.disabled = true;
          try {
            const fresh = await loadScene(sceneId);
            const target = fresh.history.find(entry => String(entry.id) === String(entryId));
            if (!target) throw new Error('Cette entrée n’existe plus. Recharge la fenêtre.');
            const previousPerformers = (target.performer_ids || []).map(String);
            const updatedPerformers = selectedPerformerIds(historyNode, 'data-entry-performer');
            target.date = newDate;
            target.timestamp = newTimestamp;
            target.performer_ids = updatedPerformers;
            await loadMarkerSettings();
            applyMarkerAssociation(target, fresh.scene);
            await saveHistory(sceneId, fresh.history);
            renderSceneSidebarIndividualHistory(sceneId, true);
            markerCounterCache.delete(String(sceneId));
            scheduleMarkerCounterScan(true);
            const affected = Array.from(new Set(previousPerformers.concat(updatedPerformers)));
            invalidatePerformerHistory(affected);
            refreshPerformerCards(affected);
            historyNode.innerHTML = renderHistory(fresh.history, names, null, sceneId);
          } catch (error) {
            window.alert('Impossible de modifier la date : ' + error.message);
            saveButton.disabled = false;
          }
          return;
        }

        if (deleteButton) {
          if (!(await confirmIndividualDelete())) return;
          deleteButton.disabled = true;
          try {
            const fresh = await loadScene(sceneId);
            const removed = fresh.history.find(entry => String(entry.id) === String(deleteButton.dataset.deleteEntry));
            const updated = fresh.history.filter(entry => String(entry.id) !== String(deleteButton.dataset.deleteEntry));
            await saveHistory(sceneId, updated);
            renderSceneSidebarIndividualHistory(sceneId, true);
            markerCounterCache.delete(String(sceneId));
            scheduleMarkerCounterScan(true);
            const affected = (removed && removed.performer_ids) || [];
            invalidatePerformerHistory(affected);
            refreshPerformerCards(affected);
            content.querySelector('.individual-o-count').textContent = updated.length;
            historyNode.innerHTML = renderHistory(updated, names, null, sceneId);
          } catch (error) {
            window.alert('Impossible de supprimer cet O : ' + error.message);
            deleteButton.disabled = false;
          }
        }
      });
    } catch (error) {
      content.innerHTML = '<p class="individual-o-error">Impossible de charger la scène : ' + escapeHTML(error.message) + '</p>';
    }
  }

  async function openImageManager(imageId) {
    closeModal();
    const backdrop = document.createElement('div');
    backdrop.id = 'individual-o-modal-backdrop'; backdrop.className = 'individual-o-backdrop';
    backdrop.innerHTML = '<section class="individual-o-modal" role="dialog" aria-modal="true" aria-label="Gestion des O individuels"><header class="individual-o-header"><div><div class="individual-o-kicker">INDIVIDUAL O</div><h2>Gestion des O</h2></div><button class="individual-o-close" type="button" aria-label="Fermer">×</button></header><div class="individual-o-content"><p class="individual-o-loading">Chargement de l’image…</p></div></section>';
    document.body.appendChild(backdrop);
    backdrop.querySelector('.individual-o-close').addEventListener('click', closeModal);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeModal(); });
    const content = backdrop.querySelector('.individual-o-content');
    try {
      const { image, history } = await loadImage(imageId);
      const performers = image.performers || [];
      const names = Object.fromEntries(performers.map(p => [String(p.id), p.name]));
      content.innerHTML = '<div class="individual-o-scene-title">' + escapeHTML(image.title || ('Image #' + image.id)) + '</div>' +
        '<div class="individual-o-classic-date"><label for="individual-o-image-date-select">Date de l’O individuel</label>' +
        '<select id="individual-o-image-date-select" class="individual-o-classic-o-select">' +
        '<option value="">Maintenant (date et heure actuelles)</option>' +
        (image.date ? '<option value="' + escapeHTML(image.date) + '">Date de l’image — ' + escapeHTML(formatDate(image.date)) + '</option>' : '') +
        '</select>' +
        '<div class="individual-o-classic-help">Tu peux utiliser la date actuelle ou la date de l’image.</div></div>' +
        '<div class="individual-o-section-title">À qui attribuer ce O ?</div>' +
        (performers.length ? '<div class="individual-o-performers">' + performers.map(p => '<label class="individual-o-performer"><input type="checkbox" value="' + escapeHTML(p.id) + '"><span>' + escapeHTML(p.name) + '</span></label>').join('') + '</div>' : '<p class="individual-o-empty">Aucun performeur n’est associé à cette image.</p>') +
        '<div class="individual-o-actions"><button type="button" class="individual-o-save" ' + (performers.length ? '' : 'disabled') + '>＋ ' + (ioIsFrench ? 'Enregistrer un O' : 'Record an O') + '</button><span class="individual-o-status" aria-live="polite"></span></div>' +
        '<div class="individual-o-divider"></div><div class="individual-o-section-title">Historique de cette image <span class="individual-o-count">' + history.length + '</span></div>' +
        '<div class="individual-o-history">' + renderImageHistory(history, names, null, imageId) + '</div>';
      content.querySelector('.individual-o-save').addEventListener('click', async event => {
        const selected = Array.from(content.querySelectorAll('.individual-o-performer input:checked')).map(input => input.value);
        const status = content.querySelector('.individual-o-status');
        if (!selected.length) { status.textContent = 'Sélectionne au moins un performeur.'; status.className = 'individual-o-status is-error'; return; }
        const button = event.currentTarget; button.disabled = true; status.textContent = 'Enregistrement…'; status.className = 'individual-o-status';
        try {
          const fresh = await loadImage(imageId);
          const selectedDateValue = content.querySelector('#individual-o-image-date-select')?.value || '';
          const selectedDate = selectedDateValue ? new Date(selectedDateValue).toISOString() : new Date().toISOString();
          if (Number.isNaN(new Date(selectedDate).getTime())) throw new Error('Date ou heure invalide.');
          const entry = { id: makeId(), date: selectedDate, performer_ids: selected };
          fresh.history.unshift(entry);
          await saveImageHistory(imageId, fresh.history);
          let classicOError = null;
          const syncClassicImageO = await isClassicImageSyncEnabled();
          if (syncClassicImageO) {
            try {
              // Les images n'ont pas d'historique O horodaté dans Stash : on incrémente
              // leur compteur natif d'une unité à chaque O individuel créé, si l'option est active.
              const classicOResult = await gql(`mutation IndividualOCreateClassicImageO($id: ID!) {
                imageIncrementO(id: $id)
              }`, { id: String(imageId) });
              const newCount = classicOResult && classicOResult.imageIncrementO;
              if (newCount == null) throw new Error('Stash n’a pas renvoyé le nouveau compteur O de l’image.');
              updateNativeImageApolloCache(imageId, newCount);
              updateNativePerformerApolloCache(selected);
            } catch (classicError) {
              classicOError = classicError;
            }
          }
          invalidatePerformerHistory(selected); refreshPerformerCards(selected);
          content.querySelectorAll('.individual-o-performer input:checked').forEach(input => { input.checked = false; });
          content.querySelector('.individual-o-count').textContent = fresh.history.length;
          content.querySelector('.individual-o-history').innerHTML = renderImageHistory(fresh.history, names, null, imageId);
          if (classicOError) {
            status.textContent = 'O individuel enregistré, mais l’incrémentation du O classique a échoué : ' +
              (classicOError.message || 'erreur GraphQL inconnue') + '.';
            status.className = 'individual-o-status is-error';
          } else {
            status.textContent = syncClassicImageO
              ? 'O individuel enregistré et compteur O classique de l’image incrémenté.'
              : 'O individuel enregistré. La synchronisation du O classique est désactivée dans les paramètres.';
            status.className = 'individual-o-status is-success';
          }
        } catch (error) { status.textContent = error.message || 'Échec de l’enregistrement.'; status.className = 'individual-o-status is-error'; }
        finally { button.disabled = false; }
      });
      content.querySelector('.individual-o-history').addEventListener('click', async event => {
        const edit = event.target.closest('[data-image-edit]');
        const cancel = event.target.closest('[data-image-cancel]');
        const save = event.target.closest('[data-image-save]');
        const remove = event.target.closest('[data-image-delete]');
        const host = content.querySelector('.individual-o-history');
        if (edit || cancel) {
          const fresh = await loadImage(imageId);
          host.innerHTML = renderImageHistory(fresh.history, names, edit ? edit.dataset.imageEdit : null, imageId);
          return;
        }
        if (save) {
          const id = save.dataset.imageSave; const input = host.querySelector('[data-image-date="' + CSS.escape(id) + '"]');
          const date = input && parseLocalDateTime(input.value);
          if (!date) { window.alert('Date ou heure invalide.'); return; }
          const fresh = await loadImage(imageId); const target = fresh.history.find(item => String(item.id) === String(id));
          if (!target) return;
          const previousPerformers = (target.performer_ids || []).map(String);
          const updatedPerformers = selectedPerformerIds(host, 'data-image-performer');
          target.date = date;
          target.performer_ids = updatedPerformers;
          await saveImageHistory(imageId, fresh.history);
          const affected = Array.from(new Set(previousPerformers.concat(updatedPerformers)));
          invalidatePerformerHistory(affected); refreshPerformerCards(affected);
          host.innerHTML = renderImageHistory(fresh.history, names, null, imageId); return;
        }
        if (remove) {
          if (!(await confirmIndividualDelete())) return;
          const fresh = await loadImage(imageId); const removed = fresh.history.find(item => String(item.id) === String(remove.dataset.imageDelete));
          fresh.history = fresh.history.filter(item => String(item.id) !== String(remove.dataset.imageDelete));
          await saveImageHistory(imageId, fresh.history);
          const affected = removed && removed.performer_ids || []; invalidatePerformerHistory(affected); refreshPerformerCards(affected);
          content.querySelector('.individual-o-count').textContent = fresh.history.length;
          host.innerHTML = renderImageHistory(fresh.history, names, null, imageId);
        }
      });
    } catch (error) { content.innerHTML = '<p class="individual-o-error">Impossible de charger l’image : ' + escapeHTML(error.message) + '</p>'; }
  }

  function renderPerformerAssignmentEditor(entry, names, attributeName) {
    const current = new Set((entry.performer_ids || []).map(String));
    const performerIds = Object.keys(names || {});
    if (!performerIds.length) return '<p class="individual-o-empty">Aucun performeur disponible pour cette entrée.</p>';
    return '<div class="individual-o-edit-performers"><div class="individual-o-edit-performers-title">Performeurs associés</div>' +
      '<div class="individual-o-performers">' + performerIds.map(id =>
        '<label class="individual-o-performer"><input type="checkbox" ' + attributeName + '="' + escapeHTML(id) + '"' +
        (current.has(String(id)) ? ' checked' : '') + '><span>' + escapeHTML(names[id] || ('Performeur #' + id)) + '</span></label>'
      ).join('') + '</div></div>';
  }

  function selectedPerformerIds(container, attributeName) {
    return Array.from(container.querySelectorAll('input[' + attributeName + ']:checked'))
      .map(input => String(input.getAttribute(attributeName)));
  }

  function renderImageHistory(history, names, editingId, imageId) {
    if (!history.length) return '<p class="individual-o-empty">Aucun O individuel enregistré.</p>';
    return history.slice().sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map(entry => {
      const id = escapeHTML(entry.id);
      const assigned = (entry.performer_ids || []).map(pid => names[String(pid)] || ('Performeur #' + pid));
      const dateArea = String(entry.id) === String(editingId)
        ? '<div class="individual-o-history-edit"><label>Date et heure <input type="datetime-local" data-image-date="' + id + '" value="' + escapeHTML(toLocalDateTimeValue(entry.date)) + '"></label>' +
          renderPerformerAssignmentEditor(entry, names, 'data-image-performer') +
          '<button type="button" data-image-save="' + id + '">Enregistrer</button><button type="button" data-image-cancel>Annuler</button></div>'
        : '<div class="individual-o-history-date">' + escapeHTML(formatDate(entry.date)) + '</div>';
      const controls = String(entry.id) === String(editingId) ? '' : '<div class="individual-o-history-actions"><button type="button" class="individual-o-edit" data-image-edit="' + id + '">Modifier</button><button type="button" class="individual-o-delete" data-image-delete="' + id + '">Supprimer</button></div>';
      return '<div class="individual-o-history-row"><img class="individual-o-history-marker-thumb" src="/image/' + encodeURIComponent(imageId) + '/thumbnail" alt=""><div class="individual-o-history-main">' + dateArea + '<div class="individual-o-history-names">' + escapeHTML(assigned.join(', ')) + '</div></div>' + controls + '</div>';
    }).join('');
  }

  function makeId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function toLocalDateTimeValue(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const pad = value => String(value).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
      'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function parseLocalDateTime(value) {
    if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    // datetime-local is interpreted in the user's local timezone; persist ISO UTC.
    return date.toISOString();
  }

  function markerThumbnailHTML(entry, className) {
    if (!entry || (!entry.marker_id && !entry.snapshot_data)) return '';
    const markerTime = entry.marker_seconds == null ? entry.timestamp : entry.marker_seconds;
    const src = entry.snapshot_data || ('/scene/' + encodeURIComponent(entry.scene_id || currentSceneId()) +
      '/scene_marker/' + encodeURIComponent(entry.marker_id) + '/screenshot');
    const image = '<img class="' + className + '" src="' + escapeHTML(src) +
      '" loading="lazy" alt="' + (entry.snapshot_data ? 'Capture vidéo au moment de l’O individuel' : 'Aperçu du marqueur Splooge') +
      '" title="' + (entry.snapshot_data ? 'Capture vidéo au moment de l’enregistrement' : 'Cliquer pour accéder au marqueur à ' + escapeHTML(formatTimestamp(markerTime))) +
      '" onerror="this.classList.add(\'is-unavailable\');this.removeAttribute(\'src\');">';
    if (markerTime == null) return image;
    return '<button type="button" class="individual-o-marker-thumb-button" data-individual-o-marker-seek="' +
      escapeHTML(markerTime) + '" aria-label="Accéder à ' + escapeHTML(formatTimestamp(markerTime)) + '">' + image + '</button>';
  }

  function renderHistory(history, names, editingId, sceneId) {
    if (!history.length) return '<p class="individual-o-empty">Aucun O individuel enregistré pour cette scène.</p>';
    // L'historique de la fenêtre de création est trié sur la date réelle
    // de l'O individuel, et non sur l'ordre d'insertion dans le custom field.
    const sortedHistory = history.slice().sort((a, b) => {
      const dateA = new Date(a.date).getTime();
      const dateB = new Date(b.date).getTime();
      const validA = Number.isFinite(dateA);
      const validB = Number.isFinite(dateB);
      if (validA && validB) return dateB - dateA;
      if (validA) return -1;
      if (validB) return 1;
      return 0;
    });
    return sortedHistory.map(entry => {
      const assigned = (entry.performer_ids || []).map(id => names[String(id)] || ('Performeur #' + id));
      const id = escapeHTML(entry.id);
      const dateArea = String(entry.id) === String(editingId)
        ? '<div class="individual-o-date-editor"><label>Date et heure <input type="datetime-local" data-date-input="' + id + '" value="' + escapeHTML(toLocalDateTimeValue(entry.date)) + '"></label>' +
          '<label>Position vidéo (MM:SS ou HH:MM:SS) <input type="text" inputmode="numeric" placeholder="12:34" data-timestamp-input="' + id + '" value="' + escapeHTML(entry.timestamp == null ? '' : formatTimestamp(entry.timestamp)) + '"></label>' +
          renderPerformerAssignmentEditor(entry, names, 'data-entry-performer') +
          '<div class="individual-o-date-actions"><button type="button" class="individual-o-date-save" data-save-date="' + id + '">Enregistrer</button>' +
          '<button type="button" class="individual-o-date-cancel" data-cancel-edit>Annuler</button></div></div>'
        : '<div class="individual-o-history-date">' + escapeHTML(formatDate(entry.date)) + '</div>' +
          (entry.timestamp == null ? '' : '<button type="button" class="individual-o-timestamp" data-seek-timestamp="' + escapeHTML(entry.timestamp) + '" title="Repositionner le lecteur Stash à ' + escapeHTML(formatTimestamp(entry.timestamp)) + '">▶ ' + escapeHTML(formatTimestamp(entry.timestamp)) + '</button>');
      const controls = String(entry.id) === String(editingId) ? ''
        : '<div class="individual-o-history-actions"><button type="button" class="individual-o-edit" data-edit-entry="' + id + '" title="Modifier la date, l’heure et la position vidéo">Modifier</button>' +
          '<button type="button" class="individual-o-delete" data-delete-entry="' + id + '" title="Supprimer cette entrée">Supprimer</button></div>';
      const thumbnail = markerThumbnailHTML(Object.assign({ scene_id: sceneId || currentSceneId() }, entry), 'individual-o-history-marker-thumb');
      return '<div class="individual-o-history-row">' + thumbnail + '<div class="individual-o-history-main">' + dateArea +
        '<div class="individual-o-history-names">' + escapeHTML(assigned.join(', ') || 'Aucun performeur') + '</div></div>' + controls + '</div>';
    }).join('');
  }


  // Global history page: isolated full-screen view; does not alter Stash's React page content.
  let globalHistoryCache = null;
  let globalHistoryLoading = false;
  let globalHistoryPromise = null;
  let globalHistoryOverlay = null;

  async function fetchAllIndividualHistory(force) {
    if (globalHistoryCache && !force) return globalHistoryCache;
    // Toute requête concurrente attend le même balayage complet. Ne jamais
    // renvoyer [] simplement parce qu'un autre écran charge déjà l'historique :
    // le tri des marqueurs dépend également de cette collecte.
    if (globalHistoryPromise) return globalHistoryPromise;
    globalHistoryLoading = true;
    const promise = (async () => {
      const all = [];
      try {
      const first = await gql(`query IndividualOGlobalCount {
        findScenes(filter: { per_page: 1, page: 1 }) { count scenes { id } }
      }`);
      const total = Number(first && first.findScenes && first.findScenes.count) || 0;
      const pageSize = 100;
      const pages = Math.ceil(total / pageSize);
      for (let page = 1; page <= pages; page++) {
        const data = await gql(`query IndividualOGlobalPage($page: Int!, $perPage: Int!) {
          findScenes(filter: { per_page: $perPage, page: $page }) {
            scenes {
              id title date custom_fields rating100 play_duration play_history paths { screenshot }
              performers { id name image_path favorite rating100 }
              scene_markers { id title seconds primary_tag { id name } tags { id name } }
            }
          }
        }`, { page, perPage: pageSize });
        const scenes = (data && data.findScenes && data.findScenes.scenes) || [];
        scenes.forEach(scene => {
          const raw = scene.custom_fields && scene.custom_fields[FIELD_KEY];
          if (!raw) return;
          let entries;
          try { entries = JSON.parse(raw); } catch (_) { return; }
          if (!Array.isArray(entries)) return;
          const performerMap = {};
          const performerDetails = {};
          (scene.performers || []).forEach(p => {
            performerMap[String(p.id)] = p.name;
            performerDetails[String(p.id)] = { name: p.name, image_path: p.image_path || null, favorite: !!p.favorite, rating100: p.rating100 == null ? null : Number(p.rating100) };
          });
          entries.forEach(entry => {
            const ids = Array.isArray(entry.performer_ids) ? entry.performer_ids : [];
            const names = ids.map(id => performerMap[String(id)] || ('Performeur #' + id));
            const marker = entry.marker_id
              ? (scene.scene_markers || []).find(m => String(m.id) === String(entry.marker_id))
              : null;
            all.push({
              id: String(entry.id), date: entry.date || '', timestamp: entry.timestamp,
              performer_ids: ids.map(String), performer_names: names,
              scene_id: String(scene.id), scene_title: scene.title || ('Scène #' + scene.id),
              scene_date: scene.date || '', scene_rating100: scene.rating100 == null ? null : Number(scene.rating100),
              scene_play_duration: Number(scene.play_duration) || 0, scene_play_history: Array.isArray(scene.play_history) ? scene.play_history : [],
              scene_screenshot: scene.paths && scene.paths.screenshot || null, performer_details: performerDetails,
              marker_id: entry.marker_id || null,
              marker_title: marker ? (marker.title || 'Marqueur') : (entry.marker_title || ''),
              marker_seconds: marker ? marker.seconds : entry.marker_seconds,
              snapshot_data: entry.snapshot_data || null,
              raw_entry: entry
            });
          });
        });
        if (globalHistoryOverlay && globalHistoryOverlay.isConnected) {
          const progress = globalHistoryOverlay.querySelector('[data-global-progress]');
          if (progress) progress.textContent = 'Analyse des scènes : ' + Math.min(page * pageSize, total) + ' / ' + total;
        }
      }
      all.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        globalHistoryCache = all;
        return all;
      } finally {
        globalHistoryLoading = false;
      }
    })();
    globalHistoryPromise = promise;
    try {
      return await promise;
    } finally {
      if (globalHistoryPromise === promise) globalHistoryPromise = null;
    }
  }

  // Recherche dédiée aux O enregistrés sur les images : utilise uniquement
  // l’index serveur. La reconstruction complète est déclenchée manuellement.
  async function fetchAllIndividualImageHistory() {
    const ids = await readIndividualImageIndex();
    const all = [];
    const pageSize = 4;
    for (let offset = 0; offset < ids.length; offset += pageSize) {
      const batch = ids.slice(offset, offset + pageSize);
      const results = await Promise.all(batch.map(async imageId => {
        try { return await loadImage(imageId); }
        catch (error) {
          console.error('[Individual O] Image indexée inaccessible ; son identifiant est conservé dans l’index.', imageId, error);
          throw error;
        }
      }));
      results.forEach(result => {
        if (!result || !result.history.length) return;
        const image = result.image;
        const names = {};
        const performerDetails = {};
        (image.performers || []).forEach(person => {
          names[String(person.id)] = person.name;
          performerDetails[String(person.id)] = { name: person.name, image_path: person.image_path || null, favorite: !!person.favorite, rating100: person.rating100 == null ? null : Number(person.rating100) };
        });
        result.history.forEach(entry => {
          const idsForEntry = Array.isArray(entry.performer_ids) ? entry.performer_ids : [];
          all.push({
            id: String(entry.id), date: entry.date || '', performer_ids: idsForEntry.map(String),
            performer_names: idsForEntry.map(id => names[String(id)] || ('Performeur #' + id)),
            entity_type: 'image', image_id: String(image.id),
            image_title: image.title || ('Image #' + image.id),
            scene_title: image.title || ('Image #' + image.id), scene_id: null,
            performer_details: performerDetails, marker_id: null, raw_entry: entry
          });
        });
      });
    }
    return all.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  function globalHistoryStylesAndShell() {
    if (globalHistoryOverlay) globalHistoryOverlay.remove();
    const overlay = document.createElement('div');
    overlay.id = 'individual-o-global-page';
    overlay.innerHTML = `
      <div class="io-global-shell">
        <header class="io-global-header">
          <div><div class="io-global-kicker">INDIVIDUAL O</div><h1>Historique des O individuels</h1>
          <div class="io-global-subtitle">Recherche transversale dans toutes les scènes et images de la bibliothèque</div></div>
          <button type="button" class="io-global-close" aria-label="Fermer">×</button>
        </header>
        <section class="io-global-filters">
          <label>Recherche performeur<input type="search" data-filter="performer" placeholder="Nom du performeur"></label>
          <label>Recherche scène ou image<input type="search" data-filter="scene" placeholder="Titre de la scène ou de l’image"></label>
          <label>Année<select data-filter="year"><option value="">Toutes les années</option></select></label>
          <label>Mois<select data-filter="month"><option value="">Tous les mois</option></select></label>
          <label>Du<input type="date" data-filter="from"></label>
          <label>Au<input type="date" data-filter="to"></label>
          <label>Ordre<select data-filter="sort"><option value="desc">Plus récents d’abord</option><option value="asc">Plus anciens d’abord</option><option value="marker_desc">Plus d’O associés d’abord</option><option value="marker_asc">Moins d’O associés d’abord</option></select></label>
          <div class="io-global-filter-actions">
            <button type="button" class="io-global-reset">Réinitialiser</button>
            <button type="button" class="io-global-refresh">Actualiser</button>
          </div>
        </section>
        <div class="io-global-summary"><strong data-global-count>Chargement…</strong><span data-global-progress>Récupération des scènes…</span></div>
        <main class="io-global-results" data-global-results><div class="io-global-loading">Chargement de l’historique global…</div></main>
      </div>`;
    document.body.appendChild(overlay);
    globalHistoryOverlay = overlay;
    overlay.querySelector('.io-global-close').addEventListener('click', closeGlobalHistory);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeGlobalHistory(); });
    return overlay;
  }

  function closeGlobalHistory() {
    if (globalHistoryOverlay) globalHistoryOverlay.remove();
    globalHistoryOverlay = null;
  }

  function renderGlobalHistoryRows(entries) {
    const results = globalHistoryOverlay.querySelector('[data-global-results]');
    if (!entries.length) {
      results.innerHTML = '<div class="io-global-empty">Aucun O individuel ne correspond à ces filtres.</div>';
      return;
    }
    results.innerHTML = entries.map(entry => {
      const marker = entry.marker_id
        ? '<span class="io-global-marker">Marqueur ' + escapeHTML(entry.marker_title || 'associé') +
          (entry.marker_seconds != null ? ' · ' + escapeHTML(formatTimestamp(entry.marker_seconds)) : '') + '</span>'
        : '';
      const timestamp = entry.timestamp == null ? '' :
        '<span class="io-global-timecode">' + escapeHTML(formatTimestamp(entry.timestamp)) + '</span>';
      const isImage = entry.entity_type === 'image';
      const entityId = isImage ? entry.image_id : entry.scene_id;
      const entityPath = isImage ? '/images/' : '/scenes/';
      const entityLabel = isImage ? 'Image' : 'Scène';
      return '<article class="io-global-row" data-entry-id="' + escapeHTML(entry.id) + '" data-entity-type="' + (isImage ? 'image' : 'scene') + '" data-entity-id="' + escapeHTML(entityId) + '">' +
        '<div class="io-global-date">' + escapeHTML(formatDate(entry.date)) + '</div>' +
        (isImage
          ? '<img class="io-global-image-thumb" src="/image/' + encodeURIComponent(entityId) + '/thumbnail" alt="">'
          : (entry.snapshot_data
            ? '<img class="io-global-image-thumb" src="' + escapeHTML(entry.snapshot_data) + '" alt="Capture vidéo au moment de l’O individuel">'
            : (entry.marker_id
              ? '<img class="io-global-image-thumb" src="/scene/' + encodeURIComponent(entityId) + '/scene_marker/' + encodeURIComponent(entry.marker_id) + '/screenshot" alt="Aperçu du marqueur">'
              : ''))) +
        '<div class="io-global-main"><div class="io-global-performers">' + escapeHTML(entry.performer_names.join(', ') || 'Aucun performeur') + '</div>' +
        '<a class="io-global-scene" href="' + entityPath + encodeURIComponent(entityId) + '">' + entityLabel + ' · ' + escapeHTML(entry.scene_title) + '</a>' +
        '<div class="io-global-meta">' + timestamp + marker + '</div></div>' +
        '<div class="io-global-actions"><button type="button" data-edit-global="' + escapeHTML(entry.id) + '" data-entity-type="' + (isImage ? 'image' : 'scene') + '" data-entity-id="' + escapeHTML(entityId) + '">Modifier</button>' +
        '<button type="button" class="danger" data-delete-global="' + escapeHTML(entry.id) + '" data-entity-type="' + (isImage ? 'image' : 'scene') + '" data-entity-id="' + escapeHTML(entityId) + '">Supprimer</button></div></article>';
    }).join('');
    results.querySelectorAll('[data-edit-global]').forEach(button => button.addEventListener('click', () => button.dataset.entityType === 'image' ? editGlobalImageEntry(button.dataset.entityId, button.dataset.editGlobal) : editGlobalEntry(button.dataset.entityId, button.dataset.editGlobal)));
    results.querySelectorAll('[data-delete-global]').forEach(button => button.addEventListener('click', () => button.dataset.entityType === 'image' ? deleteGlobalImageEntry(button.dataset.entityId, button.dataset.deleteGlobal) : deleteGlobalEntry(button.dataset.entityId, button.dataset.deleteGlobal)));
  }

  function getGlobalFilteredEntries() {
    const controls = globalHistoryOverlay.querySelectorAll('[data-filter]');
    const values = {};
    controls.forEach(node => values[node.dataset.filter] = node.value.trim().toLocaleLowerCase());
    let entries = (globalHistoryCache || []).filter(entry => {
      const date = new Date(entry.date);
      if (values.performer && !entry.performer_names.join(' ').toLocaleLowerCase().includes(values.performer)) return false;
      if (values.scene && !entry.scene_title.toLocaleLowerCase().includes(values.scene)) return false;
      if (values.year && String(date.getFullYear()) !== values.year) return false;
      if (values.month && String(date.getMonth() + 1) !== values.month) return false;
      if (values.from && (!Number.isFinite(date.getTime()) || date < new Date(values.from + 'T00:00:00'))) return false;
      if (values.to && (!Number.isFinite(date.getTime()) || date > new Date(values.to + 'T23:59:59'))) return false;
      return true;
    });
    if (values.sort === 'marker_desc' || values.sort === 'marker_asc') {
      const markerCounts = new Map();
      (globalHistoryCache || []).forEach(entry => {
        if (!entry.marker_id) return;
        const key = String(entry.scene_id) + ':' + String(entry.marker_id);
        markerCounts.set(key, (markerCounts.get(key) || 0) + 1);
      });
      entries.sort((a, b) => {
        const countA = a.marker_id ? (markerCounts.get(String(a.scene_id) + ':' + String(a.marker_id)) || 0) : 0;
        const countB = b.marker_id ? (markerCounts.get(String(b.scene_id) + ':' + String(b.marker_id)) || 0) : 0;
        if (countA !== countB) return (countB - countA) * (values.sort === 'marker_desc' ? 1 : -1);
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      });
    } else {
      entries.sort((a,b) => (new Date(a.date).getTime() - new Date(b.date).getTime()) * (values.sort === 'asc' ? 1 : -1));
    }
    return entries;
  }

  function refreshGlobalHistoryView() {
    if (!globalHistoryOverlay || !globalHistoryCache) return;
    const entries = getGlobalFilteredEntries();
    globalHistoryOverlay.querySelector('[data-global-count]').textContent =
      entries.length + ' résultat(s) affiché(s) · ' + globalHistoryCache.length + ' au total';
    renderGlobalHistoryRows(entries);
  }

  async function editGlobalEntry(sceneId, entryId) {
    try {
      const fresh = await loadScene(sceneId);
      const entry = fresh.history.find(item => String(item.id) === String(entryId));
      if (!entry) throw new Error('Entrée introuvable dans cette scène.');
      const dateValue = toLocalDateTimeValue(entry.date);
      const dateInput = window.prompt('Date et heure (AAAA-MM-JJTHH:MM)', dateValue);
      if (dateInput === null) return;
      const parsedDate = parseLocalDateTime(dateInput);
      if (!parsedDate) { window.alert('Date ou heure invalide.'); return; }
      const timestampValue = entry.timestamp == null ? '' : formatTimestamp(entry.timestamp);
      const timestampInput = window.prompt('Position vidéo (MM:SS ou HH:MM:SS). Laisser vide pour supprimer.', timestampValue);
      if (timestampInput === null) return;
      const parsedTimestamp = timestampInput.trim() === '' ? null : parseTimestamp(timestampInput);
      if (timestampInput.trim() !== '' && parsedTimestamp === null) { window.alert('Position vidéo invalide.'); return; }
      entry.date = parsedDate;
      if (parsedTimestamp === null) delete entry.timestamp;
      else entry.timestamp = parsedTimestamp;
      await loadMarkerSettings();
      applyMarkerAssociation(entry, fresh.scene);
      await saveHistory(sceneId, fresh.history);
      performerHistoryCache.clear();
      markerCounterCache.clear();
      globalHistoryCache = null;
      const data = await fetchAllIndividualHistory(true);
      populateGlobalFilterOptions(data);
      refreshGlobalHistoryView();
    } catch (error) {
      window.alert('Impossible de modifier cette entrée : ' + error.message);
    }
  }

  async function deleteGlobalEntry(sceneId, entryId) {
    if (!(await confirmIndividualDelete())) return;
    try {
      const fresh = await loadScene(sceneId);
      const updated = fresh.history.filter(item => String(item.id) !== String(entryId));
      if (updated.length === fresh.history.length) throw new Error('Entrée introuvable.');
      await saveHistory(sceneId, updated);
      performerHistoryCache.clear();
      markerCounterCache.clear();
      globalHistoryCache = null;
      const data = await fetchAllIndividualHistory(true);
      populateGlobalFilterOptions(data);
      refreshGlobalHistoryView();
    } catch (error) {
      window.alert('Impossible de supprimer cette entrée : ' + error.message);
    }
  }

  async function editGlobalImageEntry(imageId, entryId) {
    try {
      const fresh = await loadImage(imageId); const entry = fresh.history.find(item => String(item.id) === String(entryId));
      if (!entry) throw new Error('Entrée introuvable dans cette image.');
      const value = window.prompt('Date et heure (AAAA-MM-JJTHH:MM)', toLocalDateTimeValue(entry.date));
      if (value === null) return; const date = parseLocalDateTime(value); if (!date) throw new Error('Date ou heure invalide.');
      entry.date = date; await saveImageHistory(imageId, fresh.history);
      const data = await fetchAllIndividualHistory(true); populateGlobalFilterOptions(data); refreshGlobalHistoryView();
    } catch (error) { window.alert('Impossible de modifier cette entrée : ' + error.message); }
  }

  async function deleteGlobalImageEntry(imageId, entryId) {
    if (!(await confirmIndividualDelete())) return;
    try {
      const fresh = await loadImage(imageId); const removed = fresh.history.find(item => String(item.id) === String(entryId));
      fresh.history = fresh.history.filter(item => String(item.id) !== String(entryId));
      await saveImageHistory(imageId, fresh.history); invalidatePerformerHistory(removed && removed.performer_ids || []);
      const data = await fetchAllIndividualHistory(true); populateGlobalFilterOptions(data); refreshGlobalHistoryView();
    } catch (error) { window.alert('Impossible de supprimer cet O : ' + error.message); }
  }

  function populateGlobalFilterOptions(entries) {
    if (!globalHistoryOverlay) return;
    const years = [...new Set(entries.map(e => new Date(e.date).getFullYear()).filter(y => Number.isFinite(y)))].sort((a,b) => b-a);
    const year = globalHistoryOverlay.querySelector('[data-filter="year"]');
    const month = globalHistoryOverlay.querySelector('[data-filter="month"]');
    const oldYear = year.value, oldMonth = month.value;
    year.innerHTML = '<option value="">Toutes les années</option>' + years.map(y => '<option value="' + y + '">' + y + '</option>').join('');
    year.value = oldYear;
    month.innerHTML = '<option value="">Tous les mois</option>' + ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'].map((m,i) => '<option value="' + (i+1) + '">' + m + '</option>').join('');
    month.value = oldMonth;
  }

  async function openGlobalHistory() {
    const overlay = globalHistoryStylesAndShell();
    overlay.querySelector('.io-global-close').focus();
    overlay.querySelectorAll('[data-filter]').forEach(node => node.addEventListener('input', refreshGlobalHistoryView));
    overlay.querySelector('.io-global-reset').addEventListener('click', () => {
      overlay.querySelectorAll('[data-filter]').forEach(node => node.value = '');
      refreshGlobalHistoryView();
    });
    overlay.querySelector('.io-global-refresh').addEventListener('click', async () => {
      overlay.querySelector('[data-global-progress]').textContent = 'Actualisation…';
      try {
        globalHistoryCache = null;
        const entries = await fetchAllIndividualHistory(true);
        populateGlobalFilterOptions(entries);
        refreshGlobalHistoryView();
        overlay.querySelector('[data-global-progress]').textContent = 'Données actualisées';
      } catch (error) {
        overlay.querySelector('[data-global-results]').innerHTML = '<div class="io-global-error">' + escapeHTML(error.message) + '</div>';
      }
    });
    try {
      const entries = await fetchAllIndividualHistory(true);
      if (!overlay.isConnected) return;
      populateGlobalFilterOptions(entries);
      overlay.querySelector('[data-global-progress]').textContent = 'Bibliothèque analysée';
      refreshGlobalHistoryView();
    } catch (error) {
      overlay.querySelector('[data-global-progress]').textContent = 'Erreur de chargement';
      overlay.querySelector('[data-global-results]').innerHTML = '<div class="io-global-error">Erreur GraphQL : ' + escapeHTML(error.message) + '</div>';
    }
  }


  // Native Stash React route for the global history page.
  function registerGlobalHistoryRoute() {
    const api = window.PluginApi;
    if (!api || !api.register || typeof api.register.route !== 'function' || !api.React) return false;
    if (window.__individualOHistoryRouteRegistered) return true;
    const React = api.React;
    const h = React.createElement;

    // Statistiques Individual O : une entrée compte une fois pour chaque
    // performer explicitement sélectionné dans performer_ids. Les O natifs
    // Stash (o_counter / o_history) ne sont jamais consultés ici.
    function IndividualOStatistics({ sceneEntries, imageEntries, loading, error }) {
      const [section, setSection] = React.useState('monthly');
      const [showAllYearRanking, setShowAllYearRanking] = React.useState(false);
      const [showAllMonthRanking, setShowAllMonthRanking] = React.useState(false);
      const [showAllTimeRanking, setShowAllTimeRanking] = React.useState(false);
      const [selectedPerformer, setSelectedPerformer] = React.useState(null);
      const [selectedDay, setSelectedDay] = React.useState(null);
      const [showConcernedPerformers, setShowConcernedPerformers] = React.useState(false);
      const [concernedVisibleCount, setConcernedVisibleCount] = React.useState(30);
      const [entriesModalFilter, setEntriesModalFilter] = React.useState(null);
      const [entriesModalVisibleCount, setEntriesModalVisibleCount] = React.useState(30);
      const [awardsStatus, setAwardsStatus] = React.useState('');
      const [awardsBusy, setAwardsBusy] = React.useState(false);
      React.useEffect(() => {
        if (!selectedPerformer && !selectedDay && !showConcernedPerformers && !entriesModalFilter) return undefined;
        const closeOnEscape = event => {
          if (event.key === 'Escape') {
            setSelectedPerformer(null); setSelectedDay(null); setShowConcernedPerformers(false); setEntriesModalFilter(null);
          }
        };
        document.addEventListener('keydown', closeOnEscape);
        return () => document.removeEventListener('keydown', closeOnEscape);
      }, [selectedPerformer, selectedDay, showConcernedPerformers, entriesModalFilter]);
      React.useEffect(() => {
        if (showConcernedPerformers) setConcernedVisibleCount(30);
      }, [showConcernedPerformers]);
      const now = new Date();
      const [year, setYear] = React.useState(String(now.getFullYear()));
      const [month, setMonth] = React.useState(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`);
      const entries = [...(sceneEntries || []), ...(imageEntries || [])];
      const validEntries = entries.map(entry => {
        const date = new Date(entry.date);
        return Number.isFinite(date.getTime()) ? { ...entry, _date: date } : null;
      }).filter(Boolean);
      // Nombre d'O déjà enregistrés par performeur sur chaque scène/image,
      // calculé chronologiquement et mémorisé à la date de chaque événement.
      // Les O des autres performeurs ne sont jamais inclus dans ce compteur.
      const entityPerformerCountAtEntry = new WeakMap();
      const entityPerformerRunningCounts = new Map();
      // Nombre d'O déjà associés à chaque marqueur par performeur, à la date de chaque O.
      // Les images et les O des autres performeurs sont exclus.
      const markerPerformerCountAtEntry = new WeakMap();
      const markerPerformerRunningCounts = new Map();
      const chronologicalHistoryEntries = validEntries.slice().sort((a, b) =>
        a._date - b._date || String(a.id).localeCompare(String(b.id), 'en')
      );
      // Nombre total d'O déjà enregistrés par performeur à la date de chaque événement,
      // toutes scènes et images confondues. Les O des autres performeurs sont exclus.
      const performerTotalOCountAtEntry = new WeakMap();
      const performerTotalORunningCounts = new Map();
      chronologicalHistoryEntries.forEach(entry => {
        const countsForEntry = new Map();
        const performerIds = Array.isArray(entry.performer_ids)
          ? [...new Set(entry.performer_ids.map(String))]
          : [];
        performerIds.forEach(performerId => {
          const count = (performerTotalORunningCounts.get(performerId) || 0) + 1;
          performerTotalORunningCounts.set(performerId, count);
          countsForEntry.set(performerId, count);
        });
        performerTotalOCountAtEntry.set(entry, countsForEntry);
      });
      chronologicalHistoryEntries.forEach(entry => {
        let entityType = null;
        let entityId = null;
        if ((!entry.entity_type || entry.entity_type === 'scene') && entry.scene_id != null) {
          entityType = 'scene';
          entityId = String(entry.scene_id);
        } else if (entry.entity_type === 'image' && entry.image_id != null) {
          entityType = 'image';
          entityId = String(entry.image_id);
        }
        if (!entityType) return;

        const countsForEntry = new Map();
        const performerIds = Array.isArray(entry.performer_ids)
          ? [...new Set(entry.performer_ids.map(String))]
          : [];
        performerIds.forEach(performerId => {
          const key = `${entityType}:${entityId}:performer:${performerId}`;
          const count = (entityPerformerRunningCounts.get(key) || 0) + 1;
          entityPerformerRunningCounts.set(key, count);
          countsForEntry.set(performerId, count);
        });
        entityPerformerCountAtEntry.set(entry, countsForEntry);

        // Le critère marqueur ne concerne que les scènes et les O réellement liés à un marqueur.
        if (entityType === 'scene' && entry.marker_id != null && entry.marker_id !== '') {
          const markerCountsForEntry = new Map();
          performerIds.forEach(performerId => {
            const markerKey = `scene:${entityId}:marker:${String(entry.marker_id)}:performer:${performerId}`;
            const count = (markerPerformerRunningCounts.get(markerKey) || 0) + 1;
            markerPerformerRunningCounts.set(markerKey, count);
            markerCountsForEntry.set(performerId, count);
          });
          markerPerformerCountAtEntry.set(entry, markerCountsForEntry);
        }
      });
      const modalEntries = entriesModalFilter === 'scene'
        ? validEntries.filter(entry => !entry.entity_type || entry.entity_type === 'scene')
        : entriesModalFilter === 'image'
          ? validEntries.filter(entry => entry.entity_type === 'image')
          : validEntries;
      const sortedModalEntries = modalEntries.slice().sort((a,b) => b._date-a._date || String(b.id).localeCompare(String(a.id),'en'));
      React.useEffect(() => {
        if (entriesModalFilter) setEntriesModalVisibleCount(30);
      }, [entriesModalFilter]);
      const years = [...new Set(validEntries.map(entry => entry._date.getFullYear()))].sort((a,b) => b-a);
      const selectedYear = years.includes(Number(year)) ? Number(year) : (years[0] || now.getFullYear());
      const monthParts = /^(\d{4})-(\d{2})$/.exec(month);
      const monthYear = monthParts ? Number(monthParts[1]) : now.getFullYear();
      const monthNumber = monthParts ? Number(monthParts[2]) : now.getMonth()+1;
      const monthKey = `${monthYear}-${String(monthNumber).padStart(2,'0')}`;
      const monthEntries = validEntries.filter(entry => entry._date.getFullYear() === monthYear && entry._date.getMonth()+1 === monthNumber);

      // Barème Individual O commun à Monthly, Yearly et All Time (sans watch time).
      // Les O sur la période dominent : 50 points par O.
      // Premier O sur scène/image : bonus moyen plafonné à 15 points, avec 15 / √n
      // calculé à la date de chaque O et séparément pour chaque performeur.
      // Note Stash : 0,1 point par point sur 100 ; scènes/images distinctes : 0,5 point.
      // Le statut favori n'intervient pas dans le calcul du score. Les calculs gardent leur précision ;
      // seul l'affichage est arrondi.
      const scoreParts = (stats) => {
        const hasPerformerRating = stats.performerRating100 != null && Number.isFinite(stats.performerRating100);
        const performerRatingValue = hasPerformerRating ? Math.max(0, Math.min(100, stats.performerRating100)) : null;
        const scenePointsPerUnit = 0.5;
        const sceneScore = (stats.sceneCount + stats.imageCount) * scenePointsPerUnit;
        const performerRatingWeight = 0.1;
        const performerRatingPoints = hasPerformerRating ? performerRatingValue * performerRatingWeight : 0;

        const oWeight = 50;
        const oScore = stats.oCount * oWeight;
        const firstAppearanceScore = Number(stats.firstAppearanceScore) || 0;
        const totalPerformerOScore = Number(stats.totalPerformerOScore) || 0;
        const markerOScore = Number(stats.markerOScore) || 0;
        const total = oScore + firstAppearanceScore + totalPerformerOScore + markerOScore + performerRatingPoints + sceneScore;

        return {
          hasPerformerRating, performerRatingValue, performerRatingWeight, performerRatingPoints,
          oWeight, oScore, firstAppearanceScore, totalPerformerOScore, markerOScore, scenePointsPerUnit, sceneScore, total
        };
      };

      const inScope = (date, type, value) => {
        if (type === 'all') return true;
        if (type === 'year') return date.getFullYear() === value;
        return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}` === value;
      };

      function rankPerformers(source, scopeType, scopeValue) {
        const map = new Map();
        source.forEach(entry => {
          const ids = Array.isArray(entry.performer_ids) ? [...new Set(entry.performer_ids.map(String))] : [];
          ids.forEach((id, index) => {
            const details = entry.performer_details && entry.performer_details[id] || {};
            const name = details.name || (entry.performer_names || [])[index] || `Performeur #${id}`;
            if (!map.has(id)) map.set(id, { id, name, image_path: details.image_path || null, isFavorite: !!details.favorite, events: [], scenes: new Map(), images: new Set() });
            const item = map.get(id);
            item.events.push(entry);
            if ((!item.name || item.name.startsWith('Performeur #')) && name) item.name = name;
            if (!item.image_path && details.image_path) item.image_path = details.image_path;
            if (details.favorite) item.isFavorite = true;
            if (details.rating100 != null && Number.isFinite(Number(details.rating100))) item.rating100 = Number(details.rating100);
            if ((!entry.entity_type || entry.entity_type === 'scene') && entry.scene_id != null) {
              const sceneId = String(entry.scene_id);
              if (!item.scenes.has(sceneId)) {
                const rating = entry.scene_rating100 == null ? null : Number(entry.scene_rating100);
                item.scenes.set(sceneId, { id: sceneId, title: entry.scene_title, screenshot: entry.scene_screenshot || null,
                  rating100: rating });
              }
            } else if (entry.entity_type === 'image' && entry.image_id != null) {
              item.images.add(String(entry.image_id));
            }
          });
        });
        const performers = [...map.values()].map(item => {
          const scenes = [...item.scenes.values()];
          const rated = scenes.filter(scene => scene.rating100 != null);
          const stats = {
            oCount: item.events.length,
            // Bonus calculé indépendamment pour chaque O de la période :
            // 15 / racine quatrième du nombre d'O antérieurs ou courant du même performeur
            // sur la même scène/image à la date de cet O. Les bonus sont ensuite additionnés.
            firstAppearanceEventCount: item.events.filter(entry => {
              const counts = entityPerformerCountAtEntry.get(entry);
              return !!(counts && counts.has(item.id));
            }).length,
            firstAppearanceScore: (() => {
              let totalEventScore = 0;
              item.events.forEach(entry => {
                const counts = entityPerformerCountAtEntry.get(entry);
                if (!counts || !counts.has(item.id)) return;
                const countAtEvent = counts.get(item.id);
                totalEventScore += 15 / Math.pow(Math.max(1, countAtEvent), 0.25);
              });
              return totalEventScore;
            })(),
            // Même barème que le critère précédent, mais le compteur est le total
            // historique des O du performeur, toutes scènes/images confondues.
            totalPerformerOEventCount: item.events.filter(entry => {
              const counts = performerTotalOCountAtEntry.get(entry);
              return !!(counts && counts.has(item.id));
            }).length,
            totalPerformerOScore: (() => {
              let totalEventScore = 0;
              item.events.forEach(entry => {
                const counts = performerTotalOCountAtEntry.get(entry);
                if (!counts || !counts.has(item.id)) return;
                const countAtEvent = counts.get(item.id);
                totalEventScore += 15 / Math.pow(Math.max(1, countAtEvent), 0.25);
              });
              return totalEventScore;
            })(),
            // Même barème que le premier O sur scène/image, mais uniquement pour les O
            // associés à un marqueur : compteur chronologique par marqueur et performeur.
            markerOEventCount: item.events.filter(entry => {
              const counts = markerPerformerCountAtEntry.get(entry);
              return !!(counts && counts.has(item.id));
            }).length,
            markerOScore: (() => {
              let totalEventScore = 0;
              item.events.forEach(entry => {
                const counts = markerPerformerCountAtEntry.get(entry);
                if (!counts || !counts.has(item.id)) return;
                const countAtEvent = counts.get(item.id);
                totalEventScore += 15 / Math.pow(Math.max(1, countAtEvent), 0.25);
              });
              return totalEventScore;
            })(),
            sceneCount: scenes.length,
            imageCount: item.images.size,
            sceneRatingCount: rated.length,
            avgSceneRating: rated.length ? rated.reduce((sum, scene) => sum + scene.rating100, 0) / rated.length : 0,
            performerRating100: item.rating100 == null ? null : item.rating100,
            isFavorite: item.isFavorite,
            scenes
          };
          return { id:item.id, name:item.name, image_path:item.image_path, count:stats.oCount, stats, events:item.events };
        });
        return performers.map(person => {
          const parts = scoreParts(person.stats);
          return { ...person, score:parts.total, parts };
        }).sort((a,b) => b.score-a.score || b.count-a.count || (b.stats.sceneCount+b.stats.imageCount)-(a.stats.sceneCount+a.stats.imageCount) || (b.stats.performerRating100 ?? 60)-(a.stats.performerRating100 ?? 60) || Number(b.stats.isFavorite)-Number(a.stats.isFavorite) || a.name.localeCompare(b.name, 'fr'));
      }

      const yearEntries = validEntries.filter(entry => entry._date.getFullYear() === selectedYear);
      const yearRanking = rankPerformers(yearEntries, 'year', selectedYear);
      const monthRanking = rankPerformers(monthEntries, 'month', monthKey);
      const allConcernedPerformers = rankPerformers(validEntries, 'all', null)
        .map(person => ({ ...person, stashRating100: person.stats.performerRating100 }))
        .sort((a,b) => {
          const ar = a.stashRating100 == null || !Number.isFinite(Number(a.stashRating100)) ? -1 : Number(a.stashRating100);
          const br = b.stashRating100 == null || !Number.isFinite(Number(b.stashRating100)) ? -1 : Number(b.stashRating100);
          return br - ar || a.name.localeCompare(b.name, 'fr');
        });
      const uniquePerformers = allConcernedPerformers.length;
      const unratedConcernedPerformers = allConcernedPerformers.filter(person =>
        person.stashRating100 == null || !Number.isFinite(Number(person.stashRating100))
      ).length;
      const sceneCount = validEntries.filter(entry => !entry.entity_type || entry.entity_type === 'scene').length;
      const imageCount = validEntries.filter(entry => entry.entity_type === 'image').length;
      const daysInMonth = new Date(monthYear, monthNumber, 0).getDate();
      const firstWeekday = (new Date(monthYear, monthNumber-1, 1).getDay()+6)%7;
      const dailyCounts = new Map();
      const dailyEntries = new Map();
      monthEntries.forEach(entry => {
        const day = entry._date.getDate();
        dailyCounts.set(day, (dailyCounts.get(day)||0)+1);
        if (!dailyEntries.has(day)) dailyEntries.set(day, []);
        dailyEntries.get(day).push(entry);
      });
      dailyEntries.forEach(dayEntries => dayEntries.sort((a,b) => b._date - a._date));
      const maxDay = Math.max(1, ...dailyCounts.values());
      const monthNames = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
      const cardStyle = { background:'#2f424e', border:'1px solid rgba(255,255,255,.08)', borderRadius:'8px', padding:'16px', minWidth:0 };
      const muted = { color:'var(--bs-secondary-color, #adb5bd)', fontSize:'.82rem' };
      const openPerformer = person => setSelectedPerformer(person);
      const performerImage = id => `/performer/${encodeURIComponent(id)}/image`;
      const renderRanking = (ranking, showAll, setShowAll) => ranking.length ? h(React.Fragment, null,
        h('div', { className:'io-stats-ranking' },
          ranking.slice(0, showAll ? ranking.length : 10).map((person,index) => h('button', {
            type:'button', key:person.id, className:'io-stats-ranking-row', onClick:()=>openPerformer(person)
          },
            h('span', { className:'io-stats-rank-number' }, index < 3 ? ['🥇','🥈','🥉'][index] : `#${index+1}`),
            h('img', { className:'io-stats-performer-avatar', src:person.image_path || performerImage(person.id), alt:'', loading:'lazy', onError:e=>{e.currentTarget.style.visibility='hidden';} }),
            h('span', { className:'io-stats-ranking-name' }, person.name),
            h('strong', { className:'io-stats-ranking-count' }, `${person.score.toLocaleString('fr-FR', { maximumFractionDigits:2 })} pts`),
            h('span', { className:'io-stats-ranking-o-count' }, `${person.stats && person.stats.oCount != null ? person.stats.oCount : (person.events || []).length} O`)
          ))
        ),
        ranking.length > 10 ? h('button', {
          type:'button', className:'io-stats-ranking-toggle', 'aria-expanded':showAll,
          onClick:()=>setShowAll(!showAll)
        }, showAll ? 'Réduire la liste ▲' : `Afficher les ${ranking.length} performers ▼`) : null
      ) : h('div', { className:'io-stats-empty' }, 'Aucun O individuel sur cette période.');
      const renderPodium = ranking => ranking.length ? h('div', { className:'io-stats-podium' },
        [ranking[1], ranking[0], ranking[2]].filter(Boolean).map((person,index) => h('button', {
          type:'button', key:person.id, className:'io-stats-podium-person '+(person.id===((ranking[0]||{}).id)?'is-first':''), onClick:()=>openPerformer(person)
        },
          h('div', { className:'io-stats-podium-avatar-wrap' },
            h('img', { className:'io-stats-podium-avatar', src:person.image_path || performerImage(person.id), alt:'', loading:'lazy', onError:e=>{e.currentTarget.style.visibility='hidden';} }),
            h('div', { className:'io-stats-podium-medal' }, ['🥈','🥇','🥉'][index])
          ),
          h('div', { className:'io-stats-podium-base', style:{ height:[116,156,88][index]+'px' } },
            h('span', { className:'io-stats-podium-rank' }, `${person.rank || (index===0?2:index===1?1:3)}`),
            h('span', { className:'io-stats-podium-score' }, `${person.score.toLocaleString('fr-FR', { maximumFractionDigits:2 })} pts`)
          ),
          h('div', { className:'io-stats-podium-name' }, person.name)
        ))) : null;

      const modalSourceEntries = section === 'year' ? yearEntries : section === 'monthly' ? monthEntries : validEntries;
      const performerEntries = selectedPerformer
        ? modalSourceEntries.filter(entry => (entry.performer_ids || []).some(id => String(id) === String(selectedPerformer.id)))
          .sort((a,b) => b._date - a._date)
        : [];
      const selectedStats = selectedPerformer && selectedPerformer.stats;
      const selectedParts = selectedPerformer ? selectedPerformer.parts : null;
      const fmtPoints = value => (Math.round((Number(value) || 0) * 10) / 10).toLocaleString('fr-FR');
      const performerSceneEntries = performerEntries.filter(entry => !entry.entity_type || entry.entity_type === 'scene');
      const performerImageEntries = performerEntries.filter(entry => entry.entity_type === 'image');
      const performerSceneCount = new Set(performerSceneEntries.map(entry => String(entry.scene_id))).size;
      const performerImageCount = new Set(performerImageEntries.map(entry => String(entry.image_id))).size;
      const formatStatsDate = date => new Intl.DateTimeFormat('fr-FR', { dateStyle:'short', timeStyle:'short' }).format(date);
      const getModalNeighbor = direction => {
        const currentRanking = section === 'year' ? rankedYear : section === 'monthly' ? rankedMonth : allTimeRanking;
        const currentIndex = currentRanking.findIndex(person => String(person.id) === String(selectedPerformer && selectedPerformer.id));
        const nextIndex = currentIndex + direction;
        return currentIndex >= 0 && nextIndex >= 0 && nextIndex < currentRanking.length ? currentRanking[nextIndex] : null;
      };
      const renderConcernedPerformersModal = () => showConcernedPerformers ? h('div', {
        className:'io-stats-modal-backdrop', role:'presentation',
        onMouseDown:e=>{if(e.target===e.currentTarget)setShowConcernedPerformers(false);}
      },
        h('section', { className:'io-stats-performer-modal io-stats-concerned-modal', role:'dialog', 'aria-modal':'true', 'aria-label':'Performeurs concernés par les O individuels' },
          h('button', { type:'button', className:'io-stats-modal-close', onClick:()=>setShowConcernedPerformers(false), 'aria-label':'Fermer' }, '×'),
          h('header', { className:'io-stats-concerned-header' },
            h('div', null,
              h('div', { className:'io-stats-concerned-kicker' }, 'INDIVIDUAL O'),
              h('h2', null, 'Performeurs concernés'),
              h('p', null, `${allConcernedPerformers.length.toLocaleString('fr-FR')} performeurs · ${unratedConcernedPerformers.toLocaleString('fr-FR')} non noté${unratedConcernedPerformers > 1 ? 's' : ''} · triés par note Stash décroissante`)
            )
          ),
          h('div', {
            className:'io-stats-concerned-list',
            onScroll:e=>{
              const node=e.currentTarget;
              if (node.scrollHeight-node.scrollTop-node.clientHeight < 100 && concernedVisibleCount < allConcernedPerformers.length) {
                setConcernedVisibleCount(count=>Math.min(count+30,allConcernedPerformers.length));
              }
            }
          }, allConcernedPerformers.slice(0,concernedVisibleCount).map((person,index)=>{
            const rating = person.stashRating100 == null || !Number.isFinite(Number(person.stashRating100))
              ? null : Math.max(0,Math.min(100,Number(person.stashRating100)));
            const stars = rating == null ? null : Array.from({length:5},(_,i)=>{
              const fill=Math.max(0,Math.min(1,rating/20-i))*100;
              return h('span',{key:i,className:'io-stats-stash-star',style:{
                background:`linear-gradient(90deg,#f5c542 ${fill}%,#687783 ${fill}%)`,
                WebkitBackgroundClip:'text',backgroundClip:'text',WebkitTextFillColor:'transparent'
              }},'★');
            });
            return h('a',{
              key:person.id,className:'io-stats-concerned-row',
              href:`/performers/${encodeURIComponent(person.id)}`,target:'_self',
              title:`Ouvrir la fiche de ${person.name} dans Stash`
            },
              h('span',{className:'io-stats-concerned-rank'},`#${index+1}`),
              h('img',{className:'io-stats-concerned-avatar',src:person.image_path||performerImage(person.id),alt:'',loading:'lazy',onError:e=>{e.currentTarget.style.visibility='hidden';}}),
              h('span',{className:'io-stats-concerned-name'},person.name),
              h('span',{className:'io-stats-concerned-rating'},
                rating==null ? h('span',{className:'io-stats-unrated'},'Non noté') :
                  h(React.Fragment,null,h('span',{className:'io-stats-stash-stars'},stars),h('strong',null,(rating/20).toFixed(1)))
              )
            );
          })),
          h('footer',{className:'io-stats-concerned-footer'},
            `${Math.min(concernedVisibleCount,allConcernedPerformers.length).toLocaleString('fr-FR')} / ${allConcernedPerformers.length.toLocaleString('fr-FR')}`
          )
        )
      ) : null;

      const renderEntriesModal = () => entriesModalFilter ? (() => {
        const title = entriesModalFilter === 'scene' ? 'O individuels sur scènes'
          : entriesModalFilter === 'image' ? 'O individuels sur images' : 'Tous les O individuels';
        const visibleEntries = sortedModalEntries.slice(0, entriesModalVisibleCount);
        return h('div', { className:'io-stats-modal-backdrop', role:'presentation',
          onMouseDown:e=>{if(e.target===e.currentTarget)setEntriesModalFilter(null);} },
          h('section', { className:'io-stats-performer-modal io-stats-concerned-modal io-stats-history-modal', role:'dialog',
            'aria-modal':'true', 'aria-label':title },
            h('button', { type:'button', className:'io-stats-modal-close',
              onClick:()=>setEntriesModalFilter(null), 'aria-label':'Fermer' }, '×'),
            h('header', { className:'io-stats-concerned-header' },
              h('div', null,
                h('div', { className:'io-stats-concerned-kicker' }, 'INDIVIDUAL O'),
                h('h2', null, title),
                h('p', null, `${sortedModalEntries.length.toLocaleString('fr-FR')} enregistrements · du plus récent au plus ancien`)
              )
            ),
            h('div', { className:'io-stats-concerned-list io-stats-history-list',
              onScroll:e=>{
                const node=e.currentTarget;
                if (node.scrollHeight-node.scrollTop-node.clientHeight < 100 && entriesModalVisibleCount < sortedModalEntries.length) {
                  setEntriesModalVisibleCount(count=>Math.min(count+30,sortedModalEntries.length));
                }
              }
            }, visibleEntries.length ? visibleEntries.map((entry,index)=>{
              const isImage = entry.entity_type === 'image';
              const entityId = isImage ? entry.image_id : entry.scene_id;
              const entityTitle = isImage
                ? (entry.image_title || entry.scene_title || `Image #${entityId}`)
                : (entry.scene_title || `Scène #${entityId}`);
              const href = isImage ? `/images/${encodeURIComponent(entityId)}` : `/scenes/${encodeURIComponent(entityId)}`;
              const thumb = isImage ? `/image/${encodeURIComponent(entityId)}/thumbnail`
                : (entry.scene_screenshot || `/scene/${encodeURIComponent(entityId)}/screenshot`);
              const names = Array.isArray(entry.performer_names) && entry.performer_names.length
                ? entry.performer_names.join(', ')
                : (Array.isArray(entry.performer_ids) ? entry.performer_ids.map(id=>`Performeur #${id}`).join(', ') : 'Performeur non renseigné');
              const position = entry.raw_entry && (entry.raw_entry.position || entry.raw_entry.video_position || entry.raw_entry.seconds);
              const detail = `${isImage?'Image':'Scène'} · ${formatStatsDate(entry._date)}${!isImage && position != null && position !== '' ? ` · ${position}` : ''}`;
              return h('a', { key:`${entry.entity_type||'scene'}-${entityId}-${entry.id}-${index}`,
                className:'io-stats-event-row io-stats-global-event-row', href, target:'_self',
                title:`Ouvrir ${isImage?'l’image':'la scène'} dans Stash` },
                h('img', { src:thumb, alt:'', loading:'lazy', onError:e=>{e.currentTarget.style.visibility='hidden';} }),
                h('span', { className:'io-stats-event-info' },
                  h('strong', null, entityTitle),
                  h('small', null, detail),
                  h('small', { className:'io-stats-history-performers' }, names)
                )
              );
            }) : h('div', { className:'io-stats-empty' }, 'Aucun enregistrement dans cette catégorie.')),
            h('footer', { className:'io-stats-concerned-footer' },
              `${Math.min(entriesModalVisibleCount,sortedModalEntries.length).toLocaleString('fr-FR')} / ${sortedModalEntries.length.toLocaleString('fr-FR')}`
            )
          )
        );
      })() : null;

      const renderDayModal = () => selectedDay ? (() => {
        const dayEntries = dailyEntries.get(selectedDay) || [];
        const dayLabel = `${selectedDay} ${monthNames[monthNumber-1]} ${monthYear}`;
        return h('div', { className:'io-stats-modal-backdrop', role:'presentation', onMouseDown:e=>{if(e.target===e.currentTarget)setSelectedDay(null);} },
          h('section', { className:'io-stats-performer-modal io-stats-day-modal', role:'dialog', 'aria-modal':'true', 'aria-label':`Historique du ${dayLabel}` },
            h('button', { type:'button', className:'io-stats-modal-close', onClick:()=>setSelectedDay(null), 'aria-label':'Fermer' }, '×'),
            h('header', { className:'io-stats-day-modal-header' },
              h('h2', null, dayLabel),
              h('span', null, `${dayEntries.length.toLocaleString('fr-FR')} O individuels`)
            ),
            h('div', { className:'io-stats-performer-events' }, dayEntries.map(entry => {
              const isImage = entry.entity_type === 'image';
              const entityId = isImage ? entry.image_id : entry.scene_id;
              const title = isImage ? (entry.image_title || entry.scene_title || `Image #${entityId}`) : (entry.scene_title || `Scène #${entityId}`);
              const href = isImage ? `/images/${encodeURIComponent(entityId)}` : `/scenes/${encodeURIComponent(entityId)}`;
              const thumb = isImage ? `/image/${encodeURIComponent(entityId)}/thumbnail` : (entry.scene_screenshot || `/scene/${encodeURIComponent(entityId)}/screenshot`);
              const names = Array.isArray(entry.performer_names) ? entry.performer_names.filter(Boolean).join(', ') : '';
              return h('a', { key:`day-${entry.entity_type||'scene'}-${entityId}-${entry.id}`, className:'io-stats-event-row', href, target:'_self' },
                h('img', { src:thumb, alt:'', loading:'lazy', onError:e=>{e.currentTarget.style.visibility='hidden';} }),
                h('span', { className:'io-stats-event-info' },
                  h('strong',null,title),
                  h('small',null,`${isImage?'Image':'Scène'} · ${formatStatsDate(entry._date)}${names?' · '+names:''}`)
                )
              );
            }))
          )
        );
      })() : null;

      const renderPerformerModal = () => selectedPerformer ? h('div', {
        className:'io-stats-modal-backdrop', role:'presentation', onMouseDown:e=>{if(e.target===e.currentTarget)setSelectedPerformer(null);}
      },
        h('section', { className:'io-stats-performer-modal', role:'dialog', 'aria-modal':'true', 'aria-label':selectedPerformer.name },
          h('button', { type:'button', className:'io-stats-modal-close', onClick:()=>setSelectedPerformer(null), 'aria-label':'Fermer' }, '×'),
          h('header', { className:'io-stats-modal-header' },
            h('img', { src:selectedPerformer.image_path || performerImage(selectedPerformer.id), alt:'', className:'io-stats-modal-avatar', onError:e=>{e.currentTarget.style.visibility='hidden';} }),
            h('div', { className:'io-stats-modal-identity' },
              h('h2', null, selectedPerformer.name),
              h('div', { className:'io-stats-modal-rank' }, `Classement #${selectedPerformer.rank || '—'} · ${(selectedPerformer.score || 0).toLocaleString('fr-FR', { maximumFractionDigits:2 })} pts · ${performerEntries.length} O individuels` )
            ),
          ),
          h('div', { className:'io-stats-modal-metrics' },
            [[performerEntries.length,'O individuels'],[performerSceneCount,'Scènes'],[performerImageCount,'Images']].map(([value,label])=>h('div',{key:label},h('strong',null,value.toLocaleString('fr-FR')),h('span',null,label)))
          ),
          selectedParts ? h('table', { className:'io-stats-score-table' },
            h('tbody', null,
              h('tr', null, h('td', null, 'O individuels sur la période'), h('td', null, `${selectedStats.oCount} O · scènes et images`), h('td', null, `+${fmtPoints(selectedParts.oScore)}`)),
              h('tr', { className:'io-stats-score-expandable-row' },
                h('td', { colSpan:3 },
                  h('details', { className:'io-stats-score-details' },
                    h('summary', { className:'io-stats-score-details-summary' },
                      h('span', { className:'io-stats-score-details-label' }, 'Premier O sur scène ou image'),
                      h('span', { className:'io-stats-score-details-count' }, `${selectedStats.firstAppearanceEventCount} O évalué(s) · dégressivité par performeur`),
                      h('strong', { className:'io-stats-score-details-total' }, `+${fmtPoints(selectedParts.firstAppearanceScore)}`)
                    ),
                    h('div', { className:'io-stats-score-details-content' },
                      performerEntries.map(entry => {
                        const counts = entityPerformerCountAtEntry.get(entry);
                        if (!counts || !counts.has(String(selectedPerformer.id))) return null;
                        const countAtEvent = Math.max(1, counts.get(String(selectedPerformer.id)) || 1);
                        const eventScore = 15 / Math.pow(countAtEvent, 0.25);
                        const isImage = entry.entity_type === 'image';
                        const entityId = isImage ? entry.image_id : entry.scene_id;
                        const entityTitle = isImage
                          ? (entry.image_title || entry.scene_title || `Image #${entityId}`)
                          : (entry.scene_title || `Scène #${entityId}`);
                        return h('div', { key:`first-appearance-${entry.entity_type||'scene'}-${entityId}-${entry.id}`, className:'io-stats-score-event-detail' },
                          h('span', { className:'io-stats-score-event-main' },
                            h('strong', null, entityTitle),
                            h('small', null, `${isImage ? 'Image' : 'Scène'} · ${formatStatsDate(entry._date)}`)
                          ),
                          h('span', { className:'io-stats-score-event-formula' }, `${countAtEvent} O · 15 / ∜${countAtEvent}`),
                          h('strong', { className:'io-stats-score-event-points' }, `+${fmtPoints(eventScore)}`)
                        );
                      }).filter(Boolean)
                    )
                  )
                )
              ),
              h('tr', { className:'io-stats-score-expandable-row' },
                h('td', { colSpan:3 },
                  h('details', { className:'io-stats-score-details' },
                    h('summary', { className:'io-stats-score-details-summary' },
                      h('span', { className:'io-stats-score-details-label' }, 'Nombre d’O total du performeur'),
                      h('span', { className:'io-stats-score-details-count' }, `${selectedStats.totalPerformerOEventCount} O évalué(s) · dégressivité par performeur`),
                      h('strong', { className:'io-stats-score-details-total' }, `+${fmtPoints(selectedParts.totalPerformerOScore)}`)
                    ),
                    h('div', { className:'io-stats-score-details-content' },
                      performerEntries.map(entry => {
                        const counts = performerTotalOCountAtEntry.get(entry);
                        if (!counts || !counts.has(String(selectedPerformer.id))) return null;
                        const countAtEvent = Math.max(1, counts.get(String(selectedPerformer.id)) || 1);
                        const eventScore = 15 / Math.pow(countAtEvent, 0.25);
                        const isImage = entry.entity_type === 'image';
                        const entityId = isImage ? entry.image_id : entry.scene_id;
                        const entityTitle = isImage
                          ? (entry.image_title || entry.scene_title || `Image #${entityId}`)
                          : (entry.scene_title || `Scène #${entityId}`);
                        return h('div', { key:`total-performer-o-${entry.entity_type||'scene'}-${entityId}-${entry.id}`, className:'io-stats-score-event-detail' },
                          h('span', { className:'io-stats-score-event-main' },
                            h('strong', null, entityTitle),
                            h('small', null, `${isImage ? 'Image' : 'Scène'} · ${formatStatsDate(entry._date)}`)
                          ),
                          h('span', { className:'io-stats-score-event-formula' }, `${countAtEvent} O au total · 15 / ∜${countAtEvent}`),
                          h('strong', { className:'io-stats-score-event-points' }, `+${fmtPoints(eventScore)}`)
                        );
                      }).filter(Boolean)
                    )
                  )
                )
              ),
              h('tr', { className:'io-stats-score-expandable-row' },
                h('td', { colSpan:3 },
                  h('details', { className:'io-stats-score-details' },
                    h('summary', { className:'io-stats-score-details-summary' },
                      h('span', { className:'io-stats-score-details-label' }, 'Nombre d’O par marqueurs'),
                      h('span', { className:'io-stats-score-details-count' }, `${selectedStats.markerOEventCount} O évalué(s) · dégressivité par performeur et marqueur`),
                      h('strong', { className:'io-stats-score-details-total' }, `+${fmtPoints(selectedParts.markerOScore)}`)
                    ),
                    h('div', { className:'io-stats-score-details-content' },
                      performerEntries.map(entry => {
                        const counts = markerPerformerCountAtEntry.get(entry);
                        if (!counts || !counts.has(String(selectedPerformer.id))) return null;
                        const countAtEvent = Math.max(1, counts.get(String(selectedPerformer.id)) || 1);
                        const eventScore = 15 / Math.pow(countAtEvent, 0.25);
                        const markerTitle = entry.marker_title || `Marqueur #${entry.marker_id}`;
                        const entityTitle = entry.scene_title || `Scène #${entry.scene_id}`;
                        return h('div', { key:`marker-o-${entry.scene_id}-${entry.marker_id}-${entry.id}`, className:'io-stats-score-event-detail' },
                          h('span', { className:'io-stats-score-event-main' },
                            h('strong', null, markerTitle),
                            h('small', null, `${entityTitle} · ${formatStatsDate(entry._date)}`)
                          ),
                          h('span', { className:'io-stats-score-event-formula' }, `${countAtEvent} O sur ce marqueur · 15 / ∜${countAtEvent}`),
                          h('strong', { className:'io-stats-score-event-points' }, `+${fmtPoints(eventScore)}`)
                        );
                      }).filter(Boolean)
                    )
                  )
                )
              ),
              h('tr', null, h('td', null, 'Note du performer'), h('td', null, selectedParts.hasPerformerRating ? `${(selectedStats.performerRating100/10).toFixed(1)}/10` : 'Non noté (0 point)'), h('td', null, `+${fmtPoints(selectedParts.performerRatingPoints)}`)),
              h('tr', null, h('td', null, 'Scènes distinctes'), h('td', null, `${selectedStats.sceneCount} scènes · ${selectedStats.imageCount} images`), h('td', null, `+${fmtPoints(selectedParts.sceneScore)}`)),
              h('tr', { className:'io-stats-score-total' }, h('td', { colSpan:2 }, 'Total'), h('td', null, `${selectedParts.total.toLocaleString('fr-FR', { maximumFractionDigits:2 })} pts`))
            )
          ) : null,
          h('h3', { className:'io-stats-modal-list-title' }, 'Historique des O individuels'),
          performerEntries.length ? h('div', { className:'io-stats-performer-events' },
            performerEntries.map(entry => {
              const isImage = entry.entity_type === 'image';
              const entityId = isImage ? entry.image_id : entry.scene_id;
              const title = isImage ? (entry.image_title || entry.scene_title || `Image #${entityId}`) : (entry.scene_title || `Scène #${entityId}`);
              const href = isImage ? `/images/${encodeURIComponent(entityId)}` : `/scenes/${encodeURIComponent(entityId)}`;
              const thumb = isImage ? `/image/${encodeURIComponent(entityId)}/thumbnail` : (entry.scene_screenshot || `/scene/${encodeURIComponent(entityId)}/screenshot`);
              return h('a', { key:`${entry.entity_type||'scene'}-${entityId}-${entry.id}`, className:'io-stats-event-row', href, target:'_self' },
                h('img', { src:thumb, alt:'', loading:'lazy', onError:e=>{e.currentTarget.style.visibility='hidden';} }),
                h('span', { className:'io-stats-event-info' }, h('strong',null,title), h('small',null,`${isImage?'Image':'Scène'} · ${formatStatsDate(entry._date)}`)),
              );
            })
          ) : h('div', { className:'io-stats-empty' }, 'Aucun O individuel pour ce performer.')
        ),
        h('nav', { className:'io-stats-performer-navigation', 'aria-label':'Navigation dans le classement' },
          h('button', { type:'button', disabled:!getModalNeighbor(-1), onClick:()=>{const person=getModalNeighbor(-1);if(person)setSelectedPerformer(person);}, title:'Performer précédent', 'aria-label':'Performer précédent' }, '‹'),
          h('button', { type:'button', disabled:!getModalNeighbor(1), onClick:()=>{const person=getModalNeighbor(1);if(person)setSelectedPerformer(person);}, title:'Performer suivant', 'aria-label':'Performer suivant' }, '›')
        )
      ) : null;

      if (loading) return h('div', { className:'io-stats-state' }, 'Chargement des historiques de scènes et d’images…');
      if (error) return h('div', { className:'alert alert-danger' }, 'Impossible de calculer les statistiques : '+error);
      if (!validEntries.length) return h('div', { className:'io-stats-state' }, 'Aucun O individuel enregistré pour le moment.');

      const rankedYear = yearRanking.map((person,index)=>({ ...person, rank:index+1 }));
      const rankedMonth = monthRanking.map((person,index)=>({ ...person, rank:index+1 }));
      const allTimeRanking = rankPerformers(validEntries, 'all', null)
        .map((person,index)=>({ ...person, rank:index+1 }));
      const refreshAllPerformerAwards = async () => {
        if (awardsBusy) return;
        setAwardsBusy(true);
        setAwardsStatus('Calcul des podiums…');
        try {
          const awardRows = [];
          const allYears = [...new Set(validEntries.map(entry => entry._date.getFullYear()))].sort((a,b) => a-b);
          allYears.forEach(y => {
            const source = validEntries.filter(entry => entry._date.getFullYear() === y);
            rankPerformers(source, 'year', y).slice(0,3).forEach((person,index) => awardRows.push({
              performer_id:String(person.id), performer_name:person.name, scope:'year', period:String(y), rank:index+1
            }));
          });
          const allMonths = [...new Set(validEntries.map(entry => `${entry._date.getFullYear()}-${String(entry._date.getMonth()+1).padStart(2,'0')}`))].sort();
          allMonths.forEach(key => {
            const source = validEntries.filter(entry => `${entry._date.getFullYear()}-${String(entry._date.getMonth()+1).padStart(2,'0')}` === key);
            rankPerformers(source, 'month', key).slice(0,3).forEach((person,index) => awardRows.push({
              performer_id:String(person.id), performer_name:person.name, scope:'month', period:key, rank:index+1
            }));
          });
          await savePerformerAwards(awardRows);
          setAwardsStatus(`Distinctions actualisées : ${awardRows.length} médailles enregistrées.`);
          if (currentPerformerId()) renderPerformerAwards(currentPerformerId());
        } catch (error) {
          setAwardsStatus('Échec de l’actualisation : ' + error.message);
          console.error('[Individual O] Échec de l’actualisation des distinctions.', error);
        } finally { setAwardsBusy(false); }
      };
      return h('section', { className:'io-statistics' },
        h('div', { className:'io-stats-summary' },
          [[validEntries.length,'O individuels enregistrés','all'],[uniquePerformers,'Performeurs concernés','performers'],[sceneCount,'O sur scènes','scene'],[imageCount,'O sur images','image']].map(([value,label,kind]) =>
            h('button', { key:label, type:'button',
              className:'io-stats-kpi-card io-stats-kpi-card-clickable', style:cardStyle,
              onClick:()=>kind==='performers' ? setShowConcernedPerformers(true) : setEntriesModalFilter(kind),
              title:kind==='performers' ? 'Afficher tous les performeurs concernés, triés par note Stash'
                : kind==='all' ? 'Afficher tous les O individuels' : kind==='scene' ? 'Afficher les O individuels sur scènes' : 'Afficher les O individuels sur images' },
              h('div', { className:'io-stats-kpi-value' }, value.toLocaleString('fr-FR')),
              h('div', { style:muted }, label)
            )
          )
        ),
        h('div', { className:'io-stats-tabs-row' },
          h('div', { className:'io-stats-tabs', role:'tablist' },
            h('button', { type:'button', role:'tab', 'aria-selected':section==='monthly', className:section==='monthly'?'active':'', onClick:()=>setSection('monthly') }, '🗓️ Monthly'),
            h('button', { type:'button', role:'tab', 'aria-selected':section==='year', className:section==='year'?'active':'', onClick:()=>setSection('year') }, '🏅 Yearly'),
            h('button', { type:'button', role:'tab', 'aria-selected':section==='alltime', className:'io-stats-alltime-tab'+(section==='alltime'?' active':''), onClick:()=>setSection('alltime') },
              h('span', { className:'io-stats-alltime-medal', 'aria-hidden':'true' }, '🏅'),
              ' All Time'
            )
          ),
          h('div', { className:'io-stats-awards-tools' },
            h('button', { type:'button', className:'io-stats-awards-refresh', disabled:awardsBusy, onClick:refreshAllPerformerAwards }, awardsBusy ? 'Actualisation…' : 'Actualiser les médailles des performers'),
            awardsStatus ? h('span', { className:'io-stats-awards-status', role:'status' }, awardsStatus) : null
          )
        ),
        section === 'year' ? h('div', { className:'io-stats-section' },
          h('div', { className:'io-stats-section-heading' },
            h('select', { className:'form-control io-stats-period-select', value:String(selectedYear), onChange:e=>setYear(e.target.value) },
              (years.length?years:[now.getFullYear()]).map(y=>h('option',{key:y,value:String(y)},String(y)))
            ),
            h('div', { className:'io-stats-month-summary io-stats-year-summary' },
              h('strong', null, `${yearEntries.length.toLocaleString('fr-FR')} O individuels`)
            )
          ),
          renderPodium(rankedYear),
          renderRanking(rankedYear, showAllYearRanking, setShowAllYearRanking)
        ) : section === 'alltime' ? h('div', { className:'io-stats-section io-stats-alltime-section' },
          h('div', { className:'io-stats-section-heading' },
            h('div', { className:'io-stats-month-summary io-stats-year-summary' },
              h('strong', null, `${validEntries.length.toLocaleString('fr-FR')} O individuels au total`)
            )
          ),
          renderPodium(allTimeRanking),
          renderRanking(allTimeRanking, showAllTimeRanking, setShowAllTimeRanking)
        ) : h('div', { className:'io-stats-section' },
          h('div', { className:'io-stats-section-heading io-stats-month-selectors' },
            h('div', { className:'io-stats-month-select-group', role:'group', 'aria-label':'Sélection du mois et de l’année' },
              h('select', {
                className:'form-control io-stats-period-select io-stats-month-select',
                value:String(monthNumber),
                'aria-label':'Mois',
                onChange:e=>setMonth(`${monthYear}-${String(Number(e.target.value)).padStart(2,'0')}`)
              }, monthNames.map((name,index)=>h('option',{key:index,value:String(index+1)},name))),
              h('select', {
                className:'form-control io-stats-period-select io-stats-year-select',
                value:String(monthYear),
                'aria-label':'Année',
                onChange:e=>setMonth(`${e.target.value}-${String(monthNumber).padStart(2,'0')}`)
              }, [...new Set([...years, now.getFullYear(), monthYear])].sort((a,b)=>b-a).map(y=>h('option',{key:y,value:String(y)},String(y))))
            ),
            h('div', { className:'io-stats-month-summary' },
              h('strong', null, `${monthEntries.length.toLocaleString('fr-FR')} O individuels`)
            )
          ),
          h('div', { className:'io-stats-month-stage' },
            h('div', { className:'io-stats-month-calendar-section' },
              h('div', { className:'io-stats-calendar-wrap' },
                h('div', { className:'io-stats-calendar-weekbar' },
                  h('button', { type:'button', className:'io-stats-month-nav', 'aria-label':'Mois précédent', title:'Mois précédent', onClick:()=>{ const d=new Date(monthYear,monthNumber-2,1); setMonth(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); } }, '‹'),
                  h('div', { className:'io-stats-weekdays' },
                    ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(day=>h('div',{key:day,className:'io-stats-weekday'},day))
                  ),
                  h('button', { type:'button', className:'io-stats-month-nav', 'aria-label':'Mois suivant', title:'Mois suivant', onClick:()=>{ const d=new Date(monthYear,monthNumber,1); setMonth(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); } }, '›')
                ),
                h('div', { className:'io-stats-calendar' },
                  Array.from({length:daysInMonth},(_,i)=>{
                    const day=i+1, count=dailyCounts.get(day)||0;
                    const intensityClass = !count ? '' : count===1 ? ' intensity-1' : count===2 ? ' intensity-2' : count===3 ? ' intensity-3' : ' intensity-4';
                    return h('button',{key:day,type:'button',className:'io-stats-day'+(count?' has-entries':'')+intensityClass,
                      style:day===1?{gridColumnStart:firstWeekday+1}:undefined,
                      title:`${day} ${monthNames[monthNumber-1]} ${monthYear} : ${count} O individuel(s)`,
                      onClick:count?()=>setSelectedDay(day):undefined, disabled:!count},
                      h('span',null,day), count?h('span',{className:'io-stats-day-count'},
                        h('span',{className:'io-stats-day-icon',dangerouslySetInnerHTML:{__html:individualOIconHTML()}}),
                        h('strong',null,count)
                      ):null
                    );
                  })
                )
              )
            ),
            h('div', { className:'io-stats-month-podium' }, renderPodium(rankedMonth))
          ),
          renderRanking(rankedMonth, showAllMonthRanking, setShowAllMonthRanking)
        ),
        renderPerformerModal(),
        renderDayModal(),
        renderConcernedPerformersModal(),
        renderEntriesModal()
      );
    }

    function HistoryPage() {
      // Keep the browser on a server-resolvable URL while React Router keeps
      // the registered plugin route active in memory. This lets a hard refresh
      // load Stash first, then restore this page from the query-string fallback.
      React.useEffect(() => {
        try {
          const fallbackUrl = '/?individual-o-history=1';
          if (window.location.pathname === '/plugin/individual-o/history') {
            window.history.replaceState(
              Object.assign({}, window.history.state || {}, { individualOHistory: true, individualOHistoryFallback: true }),
              '',
              fallbackUrl
            );
          }
        } catch (error) {
          console.warn('[Individual O] Unable to preserve the history fallback URL.', error);
        }
      }, []);

      const [entries, setEntries] = React.useState([]);
      const [activeTab, setActiveTab] = React.useState('scenes');
      const [imageEntries, setImageEntries] = React.useState([]);
      const [imageLoading, setImageLoading] = React.useState(false);
      const [imageError, setImageError] = React.useState('');
      const [imageIndexScan, setImageIndexScan] = React.useState('');
      const [imageIndexScanning, setImageIndexScanning] = React.useState(false);
      const imageIndexCancelRef = React.useRef(false);
      const [loading, setLoading] = React.useState(true);
      const [error, setError] = React.useState('');
      const [performer, setPerformer] = React.useState('');
      const [selectedPerformerId, setSelectedPerformerId] = React.useState('');
      const [performerSuggestions, setPerformerSuggestions] = React.useState([]);
      const [performerSearching, setPerformerSearching] = React.useState(false);
      const [scene, setScene] = React.useState('');
      const [selectedSceneId, setSelectedSceneId] = React.useState('');
      const [sceneSuggestions, setSceneSuggestions] = React.useState([]);
      const [sceneSearching, setSceneSearching] = React.useState(false);
      const [year, setYear] = React.useState('');
      const [month, setMonth] = React.useState('');
      const [from, setFrom] = React.useState('');
      const [to, setTo] = React.useState('');
      const [sort, setSort] = React.useState('desc');
      const [refreshKey, setRefreshKey] = React.useState(0);
      const [busyId, setBusyId] = React.useState('');
      const [page, setPage] = React.useState(1);
      const [showPageDropdown, setShowPageDropdown] = React.useState(false);
      const [showPageJump, setShowPageJump] = React.useState(false);
      const [pageJumpPosition, setPageJumpPosition] = React.useState('top');
      const [pageJumpValue, setPageJumpValue] = React.useState('1');
      React.useEffect(() => {
        if (!showPageJump) return undefined;
        const closeOnOutsideClick = event => {
          const target = event.target;
          if (target && target.closest && target.closest('.io-native-page-jump, .io-native-page-trigger')) return;
          setShowPageJump(false);
        };
        const closeOnEscape = event => {
          if (event.key === 'Escape') setShowPageJump(false);
        };
        document.addEventListener('pointerdown', closeOnOutsideClick, true);
        document.addEventListener('keydown', closeOnEscape, true);
        return () => {
          document.removeEventListener('pointerdown', closeOnOutsideClick, true);
          document.removeEventListener('keydown', closeOnEscape, true);
        };
      }, [showPageJump]);
      const [markerCardWidth, setMarkerCardWidth] = React.useState(() => {
        try {
          const saved = parseInt(localStorage.getItem('individual-o-history-card-width') || '320', 10);
          return Math.max(280, Math.min(560, Number.isFinite(saved) ? saved : 320));
        } catch (_) { return 320; }
      });
      React.useEffect(() => {
        try { localStorage.setItem('individual-o-history-card-width', String(markerCardWidth)); } catch (_) {}
      }, [markerCardWidth]);
      const [savedPageSize, setSavedPageSize] = React.useState(() => {
        try {
          const saved = JSON.parse(localStorage.getItem('individual-o-history-page-size') || 'null');
          return saved && typeof saved === 'object' ? saved : { mode: '20', custom: '30' };
        } catch (_) {
          return { mode: '20', custom: '30' };
        }
      });
      const pageSizeMode = savedPageSize.mode || '20';
      const customPageSize = savedPageSize.custom || '30';
      const [showCustomPageSize, setShowCustomPageSize] = React.useState(false);
      const [customPageSizeDraft, setCustomPageSizeDraft] = React.useState(customPageSize);
      const customPageOptionRef = React.useRef(null);
      const historyPageSizeFocus = event => {
        const select = event.currentTarget;
        const option = select.querySelector('option[value="custom"]');
        if (!option) return;
        customPageOptionRef.current = { option, previousValue: select.value, changed: false };
        if (select.value === 'custom') select.value = '20';
        option.remove();
      };
      const historyPageSizeBlur = event => {
        const select = event.currentTarget;
        const saved = customPageOptionRef.current;
        if (!saved) return;
        const chosenValue = select.value;
        const editOption = select.querySelector('option[value="custom-edit"]');
        if (editOption) select.insertBefore(saved.option, editOption);
        else select.appendChild(saved.option);
        select.value = chosenValue === '' && saved.previousValue === 'custom' ? 'custom' : chosenValue;
        customPageOptionRef.current = null;
      };
      const setPageSizeMode = mode => setSavedPageSize(current => ({ ...current, mode }));
      const setCustomPageSize = custom => setSavedPageSize(current => ({ ...current, custom }));
      const pageSize = pageSizeMode === 'custom'
        ? Math.max(1, Math.min(500, parseInt(customPageSize, 10) || 20))
        : parseInt(pageSizeMode, 10) || 20;
      const handleHistoryPageSizeChange = event => {
        const value = event.target.value;
        if (value === 'custom-edit') {
          setCustomPageSizeDraft(String(customPageSize));
          setShowCustomPageSize(true);
          return;
        }
        setShowCustomPageSize(false);
        setPageSizeMode(value);
      };
      const confirmHistoryCustomPageSize = () => {
        const value = Math.max(1, Math.min(500, Math.floor(Number(customPageSizeDraft) || 20)));
        setCustomPageSize(String(value));
        setPageSizeMode('custom');
        setShowCustomPageSize(false);
      };

      React.useEffect(() => {
        try {
          localStorage.setItem('individual-o-history-page-size', JSON.stringify({
            mode: pageSizeMode,
            custom: customPageSize
          }));
        } catch (_) {}
      }, [pageSizeMode, customPageSize]);

      React.useEffect(() => {
        let cancelled = false;
        setLoading(true); setError('');
        fetchAllIndividualHistory(true).then(data => {
          if (!cancelled) setEntries(data);
        }).catch(err => {
          if (!cancelled) setError(err && err.message ? err.message : String(err));
        }).finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
      }, [refreshKey]);

      React.useEffect(() => {
        if (activeTab !== 'images' && activeTab !== 'statistics') return undefined;
        let cancelled = false;
        setImageLoading(true); setImageError('');
        fetchAllIndividualImageHistory().then(data => {
          if (!cancelled) setImageEntries(data);
        }).catch(err => {
          if (!cancelled) setImageError(err && err.message ? err.message : String(err));
        }).finally(() => { if (!cancelled) setImageLoading(false); });
        return () => { cancelled = true; };
      }, [activeTab, refreshKey]);

      // Autocomplete is implemented in this React route (not the legacy overlay).
      React.useEffect(() => {
        if (selectedPerformerId || performer.trim().length < 2) {
          setPerformerSuggestions([]);
          setPerformerSearching(false);
          return undefined;
        }
        let cancelled = false;
        const timer = window.setTimeout(async () => {
          setPerformerSearching(true);
          try {
            const result = await gql(`query IndividualOPerformerSuggestions($filter: FindFilterType) {
              findPerformers(filter: $filter) {
                performers { id name image_path }
              }
            }`, { filter: { q: performer.trim(), per_page: 20, page: 1 } });
            if (!cancelled) setPerformerSuggestions(
              result && result.findPerformers ? (result.findPerformers.performers || []) : []
            );
          } catch (err) {
            if (!cancelled) {
              console.warn('[Individual O] Recherche de performeurs impossible :', err);
              setPerformerSuggestions([]);
            }
          } finally {
            if (!cancelled) setPerformerSearching(false);
          }
        }, 250);
        return () => { cancelled = true; window.clearTimeout(timer); };
      }, [performer, selectedPerformerId]);

      // Scene autocomplete, using Stash's native scene search.
      React.useEffect(() => {
        if (activeTab !== 'scenes' || selectedSceneId || scene.trim().length < 2) {
          setSceneSuggestions([]);
          setSceneSearching(false);
          return undefined;
        }
        let cancelled = false;
        const timer = window.setTimeout(async () => {
          setSceneSearching(true);
          try {
            const result = await gql(`query IndividualOSceneSuggestions($filter: FindFilterType) {
              findScenes(filter: $filter) {
                scenes { id title date paths { screenshot } }
              }
            }`, { filter: { q: scene.trim(), per_page: 20, page: 1 } });
            if (!cancelled) setSceneSuggestions(
              result && result.findScenes ? (result.findScenes.scenes || []) : []
            );
          } catch (err) {
            if (!cancelled) {
              console.warn('[Individual O] Recherche de scènes impossible :', err);
              setSceneSuggestions([]);
            }
          } finally {
            if (!cancelled) setSceneSearching(false);
          }
        }, 250);
        return () => { cancelled = true; window.clearTimeout(timer); };
      }, [scene, selectedSceneId, activeTab]);

      React.useEffect(() => { setPage(1); }, [
        activeTab, performer, selectedPerformerId, scene, selectedSceneId, year, month, from, to, sort, pageSize
      ]);

      const sourceEntries = activeTab === 'images' ? imageEntries : entries;
      const currentLoading = activeTab === 'images' ? imageLoading : loading;
      const currentError = activeTab === 'images' ? imageError : error;
      const filtered = sourceEntries.filter(entry => {
        const date = new Date(entry.date);
        if (selectedPerformerId && !(entry.performer_ids || []).some(id => String(id) === String(selectedPerformerId))) return false;
        if (!selectedPerformerId && performer && !entry.performer_names.join(' ').toLocaleLowerCase().includes(performer.toLocaleLowerCase())) return false;
        if (activeTab === 'scenes' && selectedSceneId && String(entry.scene_id) !== String(selectedSceneId)) return false;
        if ((!selectedSceneId || activeTab === 'images') && scene && !entry.scene_title.toLocaleLowerCase().includes(scene.toLocaleLowerCase())) return false;
        if (year && String(date.getFullYear()) !== year) return false;
        if (month && String(date.getMonth() + 1) !== month) return false;
        if (from && (!Number.isFinite(date.getTime()) || date < new Date(from + 'T00:00:00'))) return false;
        if (to && (!Number.isFinite(date.getTime()) || date > new Date(to + 'T23:59:59'))) return false;
        return true;
      });
      const markerCounts = new Map();
      (activeTab === 'images' ? [] : entries).forEach(entry => {
        if (!entry.marker_id) return;
        const key = String(entry.scene_id) + ':' + String(entry.marker_id);
        markerCounts.set(key, (markerCounts.get(key) || 0) + 1);
      });
      filtered.sort((a, b) => {
        if (sort === 'marker_desc' || sort === 'marker_asc') {
          const countA = a.marker_id ? (markerCounts.get(String(a.scene_id) + ':' + String(a.marker_id)) || 0) : 0;
          const countB = b.marker_id ? (markerCounts.get(String(b.scene_id) + ':' + String(b.marker_id)) || 0) : 0;
          if (countA !== countB) return (countB - countA) * (sort === 'marker_desc' ? 1 : -1);
          return new Date(b.date).getTime() - new Date(a.date).getTime();
        }
        return (new Date(a.date).getTime() - new Date(b.date).getTime()) * (sort === 'asc' ? 1 : -1);
      });

      const years = [...new Set(sourceEntries.map(e => new Date(e.date).getFullYear()).filter(y => Number.isFinite(y)))].sort((a,b) => b-a);
      const monthNames = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

      async function editEntry(entry) {
        setBusyId(entry.id);
        try {
          const fresh = await loadScene(entry.scene_id);
          const item = fresh.history.find(v => String(v.id) === String(entry.id));
          if (!item) throw new Error('Entrée introuvable.');
          const dateInput = window.prompt('Date et heure (AAAA-MM-JJTHH:MM)', toLocalDateTimeValue(item.date));
          if (dateInput === null) return;
          const parsedDate = parseLocalDateTime(dateInput);
          if (!parsedDate) { window.alert('Date ou heure invalide.'); return; }
          const oldTime = item.timestamp == null ? '' : formatTimestamp(item.timestamp);
          const timeInput = window.prompt('Position vidéo (MM:SS ou HH:MM:SS). Vide pour supprimer.', oldTime);
          if (timeInput === null) return;
          const parsedTime = timeInput.trim() === '' ? null : parseTimestamp(timeInput);
          if (timeInput.trim() && parsedTime === null) { window.alert('Position vidéo invalide.'); return; }
          item.date = parsedDate;
          if (parsedTime === null) delete item.timestamp; else item.timestamp = parsedTime;
          await loadMarkerSettings();
          applyMarkerAssociation(item, fresh.scene);
          await saveHistory(entry.scene_id, fresh.history);
          performerHistoryCache.clear(); markerCounterCache.clear(); globalHistoryCache = null;
          setRefreshKey(v => v + 1);
        } catch (err) { window.alert('Modification impossible : ' + err.message); }
        finally { setBusyId(''); }
      }

      async function deleteEntry(entry) {
        if (!(await confirmIndividualDelete())) return;
        setBusyId(entry.id);
        try {
          const fresh = await loadScene(entry.scene_id);
          const updated = fresh.history.filter(v => String(v.id) !== String(entry.id));
          if (updated.length === fresh.history.length) throw new Error('Entrée introuvable.');
          await saveHistory(entry.scene_id, updated);
          performerHistoryCache.clear(); markerCounterCache.clear(); globalHistoryCache = null;
          setRefreshKey(v => v + 1);
        } catch (err) { window.alert('Suppression impossible : ' + err.message); }
        finally { setBusyId(''); }
      }

      async function editImageEntry(entry) {
        setBusyId(entry.id);
        try {
          const fresh = await loadImage(entry.image_id);
          const item = fresh.history.find(v => String(v.id) === String(entry.id));
          if (!item) throw new Error('Entrée introuvable dans cette image.');
          const dateInput = window.prompt('Date et heure (AAAA-MM-JJTHH:MM)', toLocalDateTimeValue(item.date));
          if (dateInput === null) return;
          const parsedDate = parseLocalDateTime(dateInput);
          if (!parsedDate) throw new Error('Date ou heure invalide.');
          item.date = parsedDate;
          await saveImageHistory(entry.image_id, fresh.history);
          invalidatePerformerHistory(item.performer_ids || []);
          setRefreshKey(v => v + 1);
        } catch (err) { window.alert('Modification impossible : ' + err.message); }
        finally { setBusyId(''); }
      }

      async function deleteImageEntry(entry) {
        if (!(await confirmIndividualDelete('Cette entrée appartient à l’historique d’une image.'))) return;
        setBusyId(entry.id);
        try {
          const fresh = await loadImage(entry.image_id);
          const updated = fresh.history.filter(v => String(v.id) !== String(entry.id));
          if (updated.length === fresh.history.length) throw new Error('Entrée introuvable.');
          await saveImageHistory(entry.image_id, updated);
          invalidatePerformerHistory(entry.performer_ids || []);
          setRefreshKey(v => v + 1);
        } catch (err) { window.alert('Suppression impossible : ' + err.message); }
        finally { setBusyId(''); }
      }

      const input = (label, value, setter, type='search', placeholder='') =>
        h('div', { className: 'form-group io-native-filter' },
          h('label', { className: 'form-label' }, label),
          h('input', { className: 'form-control', type, value, placeholder, onChange: e => setter(e.target.value) }));
      const select = (label, value, setter, options) =>
        h('div', { className: 'form-group io-native-filter' },
          h('label', { className: 'form-label' }, label),
          h('select', { className: 'form-control', value, onChange: e => setter(e.target.value) },
            options.map(opt => h('option', { key: opt.value, value: opt.value }, opt.label))));

      const groupedMarkerSort = activeTab === 'scenes' && (sort === 'marker_desc' || sort === 'marker_asc');
      const displayEntries = groupedMarkerSort ? (() => {
        const groups = new Map();
        const singles = [];
        filtered.forEach(entry => {
          if (!entry.marker_id) { singles.push({ key: 'entry:' + entry.scene_id + ':' + entry.id, entry, entries: [entry] }); return; }
          const key = 'marker:' + entry.scene_id + ':' + entry.marker_id;
          if (!groups.has(key)) groups.set(key, { key, entry, entries: [] });
          groups.get(key).entries.push(entry);
        });
        const combined = [...groups.values(), ...singles];
        combined.forEach(group => {
          group.entries.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          group.entry = group.entries[0];
          group.count = group.entries.length;
        });
        combined.sort((a,b) => {
          if (a.count !== b.count) return (b.count - a.count) * (sort === 'marker_desc' ? 1 : -1);
          return new Date(b.entry.date).getTime() - new Date(a.entry.date).getTime();
        });
        return combined;
      })() : filtered.map(entry => ({ key: 'entry:' + entry.scene_id + ':' + entry.id, entry, entries: [entry], count: 1 }));
      const pageCount = Math.max(1, Math.ceil(displayEntries.length / pageSize));
      const safePage = Math.min(page, pageCount);
      const pagedEntries = displayEntries.slice((safePage - 1) * pageSize, safePage * pageSize);
      const pageKey = pagedEntries.map(group => group.key).join('|');

      const jumpToPage = () => {
        const requested = Number.parseInt(pageJumpValue, 10);
        if (Number.isFinite(requested) && requested >= 1 && requested <= pageCount) {
          setPage(requested);
        }
        setShowPageJump(false);
      };
      const maxPageOptions = 1000;
      const optionStart = Math.max(1, safePage - Math.floor(maxPageOptions / 2));
      const optionEnd = Math.min(pageCount, optionStart + maxPageOptions - 1);
      const pageOptions = [];
      for (let p = optionStart; p <= optionEnd; p++) pageOptions.push(p);
      const renderPagination = (position) => h('nav', {
        className: 'io-native-pagination io-native-pagination-' + position,
        'aria-label': 'Pagination historique'
      },
        h('div', { className: 'btn-group pagination' },
          h('button', { type: 'button', className: 'btn btn-secondary', disabled: safePage <= 1, title: 'Première page', onClick: () => { setPage(1); setShowPageDropdown(false); } }, '«'),
          h('button', { type: 'button', className: 'btn btn-secondary', disabled: safePage <= 1, title: 'Page précédente', onClick: () => { setPage(v => Math.max(1, v - 1)); setShowPageDropdown(false); } }, '‹'),
          h('button', {
            type: 'button', className: 'btn btn-secondary page-count io-native-page-trigger',
            'aria-label': 'Saisir le numéro de page',
            onClick: () => { setPageJumpValue(String(safePage)); setPageJumpPosition(position); setShowPageJump(v => !v); setShowPageDropdown(false); }
          }, (ioIsFrench ? safePage + ' sur ' + pageCount : safePage + ' of ' + pageCount)),
          h('div', { className: 'dropdown io-native-page-dropdown' },
            h('button', {
              type: 'button', className: 'btn btn-secondary page-count-dropdown dropdown-toggle',
              'aria-label': 'Choisir une page', 'aria-expanded': showPageDropdown,
              onClick: () => { setShowPageDropdown(v => !v); setShowPageJump(false); }
            }, h('span', { className: 'io-native-page-chevron' }, '▾')),
            showPageDropdown ? h('div', { className: 'dropdown-menu show io-native-page-menu' },
              pageOptions.map(p => h('button', {
                type: 'button', key: p,
                className: 'dropdown-item' + (p === safePage ? ' active' : ''),
                onClick: () => { setPage(p); setShowPageDropdown(false); }
              }, String(p)))
            ) : null
          ),
          h('button', { type: 'button', className: 'btn btn-secondary', disabled: safePage >= pageCount, title: 'Page suivante', onClick: () => { setPage(v => Math.min(pageCount, v + 1)); setShowPageDropdown(false); } }, '›'),
          h('button', { type: 'button', className: 'btn btn-secondary', disabled: safePage >= pageCount, title: 'Dernière page', onClick: () => { setPage(pageCount); setShowPageDropdown(false); } }, '»'),
          showPageJump && pageJumpPosition === position ? h('div', { className: 'popover bs-popover-bottom show io-native-page-jump' },
          h('div', { className: 'popover-arrow' }),
          h('div', { className: 'popover-body' },
            h('div', { className: 'input-group' },
              h('input', {
                type: 'number', min: 1, max: pageCount, className: 'form-control text-input',
                value: pageJumpValue, autoFocus: true,
                onChange: e => setPageJumpValue(e.target.value),
                onFocus: e => e.target.select(),
                onKeyDown: e => { if (e.key === 'Enter') { jumpToPage(); e.preventDefault(); } }
              }),
              h('button', { type: 'button', className: 'btn btn-primary', onClick: jumpToPage, title: 'Valider' }, '✓')
            )
          )
        ) : null
        )
      );

      // Ne charge les flux vidéo que lorsque les cartes approchent de la zone visible.
      // Cela évite de lancer simultanément des dizaines de flux sur une même page.
      React.useEffect(() => {
        const videos = Array.from(document.querySelectorAll('.io-native-dynamic-thumb[data-preview-src]'));
        if (!videos.length) return undefined;

        const activate = video => {
          if (!video.dataset.previewLoaded) {
            video.dataset.previewLoaded = '1';
            video.src = video.dataset.previewSrc;
            video.load();
          }
          const play = () => {
            if (video.dataset.previewFailed) return;
            const promise = video.play();
            if (promise && typeof promise.catch === 'function') promise.catch(() => {});
          };
          if (video.readyState >= 2) play();
          else video.addEventListener('loadeddata', play, { once: true });
        };

        if (!('IntersectionObserver' in window)) {
          videos.forEach(activate);
          return undefined;
        }
        const observer = new IntersectionObserver(items => {
          items.forEach(item => {
            const video = item.target;
            if (item.isIntersecting) activate(video);
            else if (video.dataset.previewLoaded && !video.paused) video.pause();
          });
        }, { root: null, rootMargin: '250px 0px', threshold: 0.01 });
        videos.forEach(video => observer.observe(video));
        return () => observer.disconnect();
      }, [pageKey, activeTab]);

      const renderPerformerLinks = entry => {
        const ids = Array.isArray(entry.performer_ids) ? entry.performer_ids : [];
        const names = Array.isArray(entry.performer_names) ? entry.performer_names : [];
        if (!ids.length) return names.join(', ') || 'Aucun performeur';
        const Link = window.PluginApi.libraries.ReactRouterDOM.Link;
        const children = [];
        ids.forEach((id, index) => {
          if (index) children.push(', ');
          const name = names[index] || ('Performeur #' + id);
          children.push(h(Link, {
            className: 'io-native-performer-link',
            to: '/performers/' + encodeURIComponent(id),
            key: String(id) + ':' + index
          }, name));
        });
        return children;
      };

      const rows = pagedEntries.map(group => {
        const entry = group.entry;
        if (activeTab === 'images') {
          const imageUrl = '/images/' + encodeURIComponent(entry.image_id);
          return h('article', { className: 'io-native-result', key: 'image:' + entry.image_id + ':' + entry.id, style: { textAlign: 'left' } },
            h(window.PluginApi.libraries.ReactRouterDOM.Link, { className: 'io-native-thumb-link', to: imageUrl, title: 'Ouvrir l’image' },
              h('img', { className: 'io-native-thumb', src: '/image/' + encodeURIComponent(entry.image_id) + '/thumbnail', alt: '', loading: 'lazy' })),
            h('div', { className: 'io-native-result-content', style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start', textAlign: 'left', width: '100%' } },
              h('div', { className: 'io-native-result-performers', style: { alignSelf: 'flex-start', width: '100%', textAlign: 'left', marginLeft: 0, marginRight: 'auto' } }, renderPerformerLinks(entry)),
              h('div', { className: 'io-native-result-meta', style: { alignSelf: 'flex-start', width: '100%', textAlign: 'left', marginLeft: 0, marginRight: 'auto' } }, h('span', null, formatDate(entry.date))),
              h(window.PluginApi.libraries.ReactRouterDOM.Link, { className: 'io-native-scene-link', to: imageUrl, style: { alignSelf: 'flex-start', width: '100%', textAlign: 'left', marginLeft: 0, marginRight: 'auto' } }, entry.image_title)));
        }
        const groupedEntries = group.entries;
        const markerImage = entry.snapshot_data || (entry.marker_id
          ? '/scene/' + encodeURIComponent(entry.scene_id) + '/scene_marker/' + encodeURIComponent(entry.marker_id) + '/screenshot'
          : '');
        const markerLabel = entry.marker_id ? (entry.marker_title || 'Marqueur associé') : 'Aucun marqueur associé';
        const sceneUrl = '/scenes/' + encodeURIComponent(entry.scene_id) +
          (entry.timestamp != null ? '?t=' + Math.floor(entry.timestamp) : '');
        return h('article', { className: 'io-native-result', key: entry.scene_id + ':' + entry.id, style: { textAlign: 'left' } },
          h(window.PluginApi.libraries.ReactRouterDOM.Link, { className: 'io-native-thumb-link individual-o-marker-preview-host', to: sceneUrl, title: 'Ouvrir la scène au moment enregistré', style: { position: 'relative' } },
            entry.snapshot_data
              ? h('img', { className: 'io-native-thumb', src: entry.snapshot_data, alt: 'Capture vidéo au moment de l’O individuel', loading: 'lazy' })
              : markerImage
              ? h('video', {
                  className: 'io-native-thumb io-native-dynamic-thumb',
                  'data-preview-src': '/scene/' + encodeURIComponent(entry.scene_id) + '/scene_marker/' + encodeURIComponent(entry.marker_id) + '/stream',
                  poster: markerImage,
                  muted: true,
                  defaultMuted: true,
                  playsInline: true,
                  autoPlay: true,
                  preload: 'auto',
                  loop: true,
                  // Start every marker preview automatically when the result
                  // card is rendered; muted playback is allowed by browsers.
                  onLoadedData: e => {
                    const video = e.currentTarget;
                    if (!video.dataset.previewFailed) {
                      const promise = video.play();
                      if (promise && typeof promise.catch === 'function') promise.catch(() => {});
                    }
                  },
                  onError: e => {
                    const video = e.currentTarget;
                    if (video.dataset.previewFailed) return;
                    video.dataset.previewFailed = '1';
                    video.removeAttribute('src');
                    video.load();
                    const image = document.createElement('img');
                    image.className = 'io-native-thumb';
                    image.src = markerImage;
                    image.alt = markerLabel;
                    image.loading = 'lazy';
                    video.replaceWith(image);
                  }
                })
              : h('div', { className: 'io-native-thumb-placeholder' }, 'O')),
          h('div', { className: 'io-native-result-content', style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start', textAlign: 'left', width: '100%' } },
            h('div', { className: 'io-native-result-performers', style: { alignSelf: 'flex-start', width: '100%', textAlign: 'left', marginLeft: 0, marginRight: 'auto' } }, renderPerformerLinks(entry)),
            h('div', { className: 'io-native-result-meta', style: { alignSelf: 'flex-start', width: '100%', textAlign: 'left', marginLeft: 0, marginRight: 'auto' } },
              h('span', null, formatDate(entry.date))),
            h(window.PluginApi.libraries.ReactRouterDOM.Link, { className: 'io-native-scene-link', to: sceneUrl, style: { alignSelf: 'flex-start', width: '100%', textAlign: 'left', marginLeft: 0, marginRight: 'auto' } }, entry.scene_title)));
      });
      // Render the autocomplete menu in viewport coordinates so it is not
      // clipped by the filter card or any Stash ancestor with overflow hidden.
      const performerInput = document.querySelector('.io-native-performer-filter input');
      const performerRect = performerInput && performerInput.getBoundingClientRect();
      const performerMenuStyle = performerRect ? {
        position: 'fixed',
        top: (performerRect.bottom + 3) + 'px',
        left: performerRect.left + 'px',
        width: performerRect.width + 'px',
        maxHeight: Math.max(120, window.innerHeight - performerRect.bottom - 16) + 'px'
      } : {};
      const sceneInput = document.querySelector('.io-native-scene-filter input');
      const sceneRect = sceneInput && sceneInput.getBoundingClientRect();
      const startImageIndexRebuild = async () => {
        if (imageIndexScanning) return;
        imageIndexCancelRef.current = false;
        setImageIndexScanning(true);
        setImageIndexScan('Préparation de la reconstruction…');
        setImageError('');
        try {
          await rebuildIndividualImageIndex(progress => {
            setImageIndexScan('Analyse : ' + progress.scanned.toLocaleString('fr-FR') + ' / ' + progress.total.toLocaleString('fr-FR') + ' images · ' + progress.indexed.toLocaleString('fr-FR') + ' indexées');
          }, () => imageIndexCancelRef.current);
          setImageIndexScan('Index reconstruit.');
          setRefreshKey(v => v + 1);
        } catch (err) {
          setImageIndexScan(err && err.message ? err.message : String(err));
        } finally {
          setImageIndexScanning(false);
        }
      };

      const sceneMenuStyle = sceneRect ? {
        position: 'fixed',
        top: (sceneRect.bottom + 3) + 'px',
        left: sceneRect.left + 'px',
        width: sceneRect.width + 'px',
        maxHeight: Math.max(120, window.innerHeight - sceneRect.bottom - 16) + 'px'
      } : {};

      return h('div', { className: 'container-fluid io-native-page' + (activeTab === 'images' ? ' io-native-images-tab' : ' io-native-scenes-tab') },
        h('div', { className: 'io-history-tabs io-stats-tabs nav nav-tabs mb-3', role: 'tablist' },
          h('button', { type: 'button', role: 'tab', 'aria-selected': activeTab === 'scenes', className: 'nav-link' + (activeTab === 'scenes' ? ' active' : ''), onClick: () => { setActiveTab('scenes'); setScene(''); setSelectedSceneId(''); } }, '🎬 Scènes'),
          h('button', { type: 'button', role: 'tab', 'aria-selected': activeTab === 'images', className: 'nav-link' + (activeTab === 'images' ? ' active' : ''), onClick: () => { setActiveTab('images'); setScene(''); setSelectedSceneId(''); } }, '🖼️ Images'),
          h('button', { type: 'button', role: 'tab', 'aria-selected': activeTab === 'statistics', className: 'nav-link' + (activeTab === 'statistics' ? ' active' : ''), onClick: () => { setActiveTab('statistics'); setScene(''); setSelectedSceneId(''); } }, '🏆 Palmarès')),
        activeTab === 'statistics' ? h(IndividualOStatistics, {
          sceneEntries: entries, imageEntries,
          loading: loading || imageLoading,
          error: error || imageError
        }) : h(React.Fragment, null,
        activeTab === 'images' ? h('div', { className: 'd-flex align-items-center flex-wrap mb-3', style: { gap: '10px' } },
          h('button', { type: 'button', className: 'btn btn-outline-secondary', disabled: imageIndexScanning, onClick: startImageIndexRebuild }, imageIndexScanning ? 'Reconstruction en cours…' : 'Reconstruire l’index des images'),
          imageIndexScanning ? h('button', { type: 'button', className: 'btn btn-outline-danger', onClick: () => { imageIndexCancelRef.current = true; } }, 'Interrompre') : null,
          imageIndexScan ? h('span', { className: 'text-muted small', role: 'status' }, imageIndexScan) : null,
          h('div', { className: 'text-muted small w-100' }, 'Cette opération parcourt toute la bibliothèque. Elle est facultative et ne se lance jamais automatiquement. L’index existant est conservé si la reconstruction échoue ou est interrompue.')
        ) : null,
        h('div', { className: 'card mb-3' },
          h('div', { className: 'card-body io-native-filter-grid' },
            h('div', { className: 'form-group io-native-filter io-native-performer-filter' },
              h('label', { className: 'form-label' }, 'Performeur'),
              h('div', { className: 'io-native-performer-autocomplete' },
                h('input', {
                  className: 'form-control', type: 'search', value: performer,
                  placeholder: 'Nom du performeur', autoComplete: 'off',
                  onChange: e => { setPerformer(e.target.value); setSelectedPerformerId(''); },
                  onBlur: () => window.setTimeout(() => setPerformerSuggestions([]), 120),
                  onKeyDown: e => { if (e.key === 'Escape') setPerformerSuggestions([]); }
                }),
                performerSearching ? h('div', { className: 'io-native-performer-status' }, 'Recherche…') : null,
                performerSuggestions.length ? h('div', { className: 'io-native-performer-suggestions', style: performerMenuStyle },
                  performerSuggestions.map(person => h('button', {
                    type: 'button', key: person.id, className: 'io-native-performer-option',
                    onMouseDown: e => e.preventDefault(),
                    onClick: () => {
                      setPerformer(person.name);
                      setSelectedPerformerId(String(person.id));
                      setPerformerSuggestions([]);
                    }
                  },
                    h('img', {
                      src: person.image_path || ('/performer/' + encodeURIComponent(person.id) + '/image'),
                      alt: '', loading: 'lazy',
                      onError: e => { e.currentTarget.style.visibility = 'hidden'; }
                    }),
                    h('span', null, person.name)
                  ))) : null
              )),
            h('div', { className: 'form-group io-native-filter io-native-scene-filter' },
              h('label', { className: 'form-label' }, activeTab === 'images' ? 'Image' : 'Scène'),
              h('div', { className: 'io-native-performer-autocomplete' },
                h('input', {
                  className: 'form-control', type: 'search', value: scene,
                  placeholder: activeTab === 'images' ? 'Titre de l’image' : 'Titre de la scène', autoComplete: 'off',
                  onChange: e => { setScene(e.target.value); setSelectedSceneId(''); },
                  onBlur: () => window.setTimeout(() => setSceneSuggestions([]), 120),
                  onKeyDown: e => { if (e.key === 'Escape') setSceneSuggestions([]); }
                }),
                sceneSearching ? h('div', { className: 'io-native-performer-status' }, 'Recherche…') : null,
                activeTab === 'scenes' && sceneSuggestions.length ? h('div', { className: 'io-native-performer-suggestions io-native-scene-suggestions', style: sceneMenuStyle },
                  sceneSuggestions.map(item => h('button', {
                    type: 'button', key: item.id, className: 'io-native-performer-option io-native-scene-option',
                    onMouseDown: e => e.preventDefault(),
                    onClick: () => {
                      setScene(item.title || ('Scène #' + item.id));
                      setSelectedSceneId(String(item.id));
                      setSceneSuggestions([]);
                    }
                  },
                    h('img', {
                      src: item.paths && item.paths.screenshot ? item.paths.screenshot : ('/scene/' + encodeURIComponent(item.id) + '/screenshot'),
                      alt: '', loading: 'lazy',
                      onError: e => { e.currentTarget.style.visibility = 'hidden'; }
                    }),
                    h('span', null,
                      h('strong', null, item.title || ('Scène #' + item.id)),
                      h('small', null, 'Scène #' + item.id + (item.date ? ' · ' + item.date : ''))
                    )
                  ))) : null
              )),
            select('Année', year, setYear, [{value:'',label:'Toutes les années'}, ...years.map(y => ({value:String(y),label:String(y)}))]),
            select('Mois', month, setMonth, [{value:'',label:'Tous les mois'}, ...monthNames.map((m,i) => ({value:String(i+1),label:m}))]),
            input('Du', from, setFrom, 'date'),
            input('Au', to, setTo, 'date'),
            select('Ordre', sort, setSort, [{value:'desc',label:'Plus récents d’abord'},{value:'asc',label:'Plus anciens d’abord'},{value:'marker_desc',label:'Plus d’O associés d’abord'},{value:'marker_asc',label:'Moins d’O associés d’abord'}]),
            h('div', { className: 'io-native-reset-wrap' },
              h('button', { className: 'btn btn-secondary', onClick: () => { setPerformer('');setSelectedPerformerId('');setPerformerSuggestions([]);setScene('');setSelectedSceneId('');setSceneSuggestions([]);setYear('');setMonth('');setFrom('');setTo('');setSort('desc'); } }, 'Réinitialiser'),
              h('button', { className: 'btn btn-secondary', disabled: currentLoading, onClick: () => setRefreshKey(v => v + 1) }, 'Actualiser')))),
        h('div', { className: 'io-native-results-toolbar' },
          h('div', { className: 'io-native-count' }, currentLoading ? 'Chargement de la bibliothèque…' :
            displayEntries.length + (ioIsFrench ? ' carte(s) · page ' : ' card(s) · page ') + safePage + ' / ' + pageCount + ' · ' + filtered.length + (ioIsFrench ? ' O individuel(s) filtré(s)' : ' individual O(s) filtered')),
          !currentLoading && displayEntries.length > 0 ? renderPagination('top') : null,
          h('div', { className: 'io-native-toolbar-controls' },
            h('div', { className: 'io-native-page-size io-history-page-size-custom' },
              h('div', { className: 'io-history-page-size-control' },
                h('select', { className: 'form-control', value: pageSizeMode, onChange: handleHistoryPageSizeChange,
                  onFocus: historyPageSizeFocus, onBlur: historyPageSizeBlur,
                  'aria-label': 'Résultats par page' },
                  h('option', { value: '10' }, '10'), h('option', { value: '20' }, '20'),
                  h('option', { value: '50' }, '50'), h('option', { value: 'custom' }, String(customPageSize)),
                  h('option', { value: 'custom-edit' }, 'Personnalisé…')),
                showCustomPageSize ? h('div', { className: 'io-history-custom-size-popover', role: 'dialog',
                  'aria-label': 'Nombre personnalisé de résultats par page' },
                  h('input', { className: 'form-control', type: 'number', min: '1', max: '500', step: '1',
                    value: customPageSizeDraft, onChange: e => setCustomPageSizeDraft(e.target.value),
                    onKeyDown: e => { if (e.key === 'Enter') confirmHistoryCustomPageSize(); if (e.key === 'Escape') setShowCustomPageSize(false); },
                    'aria-label': 'Nombre personnalisé de résultats par page' }),
                  h('button', { type: 'button', className: 'btn btn-primary', onClick: confirmHistoryCustomPageSize,
                    'aria-label': 'Valider' }, '✓')) : null)),
            h('div', { className: 'io-native-card-size-control' },
              h('input', {
                id: 'io-native-card-width', type: 'range', min: '280', max: '560', step: '10',
                value: markerCardWidth,
                onChange: e => setMarkerCardWidth(parseInt(e.target.value, 10) || 320),
                'aria-label': 'Largeur des cartes de marqueurs'
              })))),
        currentError ? h('div', { className: 'alert alert-danger' }, 'Erreur de chargement : ' + currentError) : null,
        !currentLoading && !currentError && !filtered.length ? h('div', { className: 'text-muted py-4' }, 'Aucun O individuel ne correspond à ces filtres.') : null,
        h('div', {
          className: 'io-native-results',
          style: {
            '--io-native-history-card-width': Math.max(280, markerCardWidth) + 'px',
            justifyContent: 'center'
          }
        }, rows),
        !currentLoading && displayEntries.length > 0 ? renderPagination('bottom') : null));
    }

    api.register.route('/plugin/individual-o/history', HistoryPage);
    window.__individualOHistoryRouteRegistered = true;
    return true;
  }

  function installGlobalHistoryLauncher() {
    if (document.getElementById('individual-o-global-nav')) return;
    const anchors = Array.from(document.querySelectorAll('a[href]'));
    const reference = anchors.find(a => /\/scenes\/?$/i.test(a.getAttribute('href') || '') ||
      /\/performers\/?$/i.test(a.getAttribute('href') || ''));
    if (!reference || !reference.parentElement) return;

    const item = reference.parentElement.cloneNode(true);
    item.id = 'individual-o-global-nav';
    // Do not inherit the active/focused appearance of the Stash navigation item.
    item.classList.remove('active', 'show', 'focus');
    item.querySelectorAll('.active, .show, .focus').forEach(node => {
      node.classList.remove('active', 'show', 'focus');
    });
    const link = item.querySelector('a') || item;
    link.href = '/?individual-o-history=1';
    link.removeAttribute('target');
    link.removeAttribute('aria-current');
    link.removeAttribute('aria-selected');
    link.classList.remove('active', 'show', 'focus');
    link.blur();
    link.innerHTML = individualOIconHTML('individual-o-nav-icon') + '<span>Individual O</span>';
    link.addEventListener('click', event => {
      event.preventDefault();
      const targetPath = '/plugin/individual-o/history';
      window.history.pushState({ individualOHistory: true }, '', targetPath);
      window.dispatchEvent(new PopStateEvent('popstate', { state: { individualOHistory: true } }));
    });
    const navContainer = reference.closest('.navbar-nav') || reference.parentElement.parentElement;
    if (!navContainer) return;
    navContainer.classList.add('individual-o-nav-container');
    // Append after every existing navigation item; CSS makes this item flush-right.
    navContainer.appendChild(item);
  }


  // Lightweight runtime localization: French follows Stash; every other locale uses English.
  const IO_TRANSLATIONS_EN = {"Sélectionner automatiquement tous les performeurs":"Automatically select all performers", "Lorsque cette option est activée, la case « Tout sélectionner » est cochée à chaque ouverture de la fenêtre de création des O individuels et tous les performeurs de la scène sont présélectionnés. Désactivée par défaut : aucun performeur n’est présélectionné.":"When enabled, the ‘Select all’ checkbox is checked whenever the individual O dialog opens, and all performers in the scene are preselected. Off by default: no performers are preselected.", "Filtrage des marqueurs dans la fenêtre des O individuels":"Marker filtering in the individual O dialog","Saisis l’une de ces valeurs (en minuscules) : tag, title ou all. tag (par défaut) affiche uniquement les marqueurs portant le tag principal ou secondaire configuré ci-dessous ; title affiche uniquement les marqueurs dont le titre correspond au « Titre du marqueur créé automatiquement » (sans tenir compte des majuscules/minuscules) ; all affiche tous les marqueurs de la scène, quels que soient leur titre et leurs tags. En mode all, aucun marqueur n’est associé automatiquement : tu dois le sélectionner manuellement dans la fenêtre des O individuels.":"Enter one of these values (lowercase): tag, title or all. tag (default) shows only markers with the primary or secondary tag configured below; title shows only markers whose title matches the ‘Automatically created marker title’ setting (case-insensitive); all shows every marker in the scene, regardless of title or tags. In all mode, no marker is associated automatically: you must select one manually in the individual O dialog.","Enregistrer un O individuel":"Record an individual O","Enregistrer un O pour un ou plusieurs performeurs de cette scène":"Record an O for one or more performers in this scene","Historique d’O individuel":"Individual O history","Historique individuel":"Individual History","Historique des O individuels":"Individual O history","Historique des O individuels enregistrés sur les scènes.":"Individual O history recorded on scenes.","Historique des O individuels enregistrés uniquement sur les images.":"Individual O history recorded on images only.","Historique de cette scène ":"History for this scene ","Historique de cette image":"Image history","Historique O individuel":"Individual O","Scènes":"Scenes","Images":"Images","Actualiser":"Refresh","Performeur":"Performer","Nom du performeur":"Performer name","Titre de la scène ou de l’image":"Scene or image title","Titre de l’image":"Image title","Titre de la scène":"Scene title","Année":"Year","Plus récents d’abord":"Newest first","Plus anciens d’abord":"Oldest first","Plus d’O associés d’abord":"Most associated O first","Moins d’O associés d’abord":"Fewest associated O first","Chargement de la bibliothèque…":"Loading library…","Recherche…":"Searching…","Aucun performeur":"No performer","Aucun performeur n’est associé à cette image.":"No performer is associated with this image.","Aucun O individuel enregistré.":"No individual O recorded.","Aucun O individuel enregistré pour cette scène.":"No individual O recorded for this scene.","Aucun O individuel ne correspond à ces filtres.":"No individual O matches these filters.","Aucun marqueur associé":"No marker associated","Marqueur associé":"Associated marker","Marqueur":"Marker","Scène":"Scene","Image":"Image","O individuel":"Individual O","Modifier":"Edit","Supprimer":"Delete","Enregistrer":"Save","Annuler":"Cancel","Fermer":"Close","Réinitialiser":"Reset","Créer le marqueur et l’O":"Create marker and O","Enregistrer sans marqueur":"Save without marker","Enregistrement…":"Saving…","Date de l’O individuel":"Individual O date","Maintenant (date et heure actuelles)":"Now (current date and time)","Tu peux réutiliser un O classique pour plusieurs attributions individuelles.":"You can reuse a classic O for multiple individual assignments.","Aucun O classique enregistré dans cette scène.":"No classic O recorded in this scene.","À qui attribuer ce O ?":"Who should this O be assigned to?","Sélectionne au moins un performeur.":"Select at least one performer.","Comment veux-tu enregistrer cet O individuel ?":"How would you like to record this individual O?","La date de l’O classique sélectionné est invalide.":"The selected classic O date is invalid.","Le marqueur sélectionné est introuvable. Recharge la fenêtre.":"The selected marker could not be found. Reload the dialog.","Impossible de récupérer la position actuelle de la vidéo. Aucun marqueur n’a été créé.":"Could not retrieve the current video position. No marker was created.","O individuel et O classique enregistrés à la même date et heure.":"Individual O and classic O recorded at the same date and time.","Échec de l’enregistrement.":"Save failed.","Date ou heure invalide.":"Invalid date or time.","Position vidéo invalide.":"Invalid video position.","Date, heure ou position vidéo invalide. Utilise MM:SS ou HH:MM:SS pour la position.":"Invalid date, time, or video position. Use MM:SS or HH:MM:SS for the position.","Cette entrée n’existe plus. Recharge la fenêtre.":"This entry no longer exists. Reload the dialog.","Entrée introuvable.":"Entry not found.","Entrée introuvable dans cette scène.":"Entry not found in this scene.","Entrée introuvable dans cette image.":"Entry not found in this image.","Date et heure":"Date and time","Position vidéo (MM:SS ou HH:MM:SS)":"Video position (MM:SS or HH:MM:SS)","Position vidéo (MM:SS ou HH:MM:SS). Laisser vide pour supprimer.":"Video position (MM:SS or HH:MM:SS). Leave blank to remove.","Position vidéo (MM:SS ou HH:MM:SS). Vide pour supprimer.":"Video position (MM:SS or HH:MM:SS). Leave blank to remove.","Mois":"Month","Du":"From","Au":"To","Toutes les années":"All years","Tous les mois": "All months","Janvier":"January","Février":"February","Mars":"March","Avril":"April","Mai":"May","Juin":"June","Juillet":"July","Août":"August","Septembre":"September","Octobre":"October","Novembre":"November","Décembre":"December","Données actualisées":"Data refreshed","Ordre":"Sort order","Bibliothèque analysée":"Library scanned","Résultats par page":"Results per page","Personnalisé":"Custom","Nombre personnalisé de résultats par page":"Custom number of results per page","Taille des marqueurs":"Marker size","Largeur des cartes de marqueurs":"Marker card width","Pagination historique":"History pagination","Pagination historique — haut":"History pagination — top","Page ":"Page "," sur ":" of ","O individuel(s) filtré(s)":"filtered individual O"," résultat(s) affiché(s) · ":" result(s) displayed · ","O individuel(s) associé(s) à ce marqueur":"individual O associated with this marker","attribution(s) O individuel associée(s) à ce marqueur":"individual O assignment(s) associated with this marker","Consulter l’historique des O individuels":"View individual O history","O individuel enregistré, mais la création de l’O classique a échoué : ":"Individual O recorded, but classic O creation failed: ","O individuel enregistré. La synchronisation du O classique est désactivée dans les paramètres.":"Individual O recorded. Classic O synchronization is disabled in settings.","O individuel enregistré et compteur O classique de l’image incrémenté.":"Individual O recorded and the image classic O counter incremented.","O individuel enregistré, mais l’incrémentation du O classique a échoué : ":"Individual O recorded, but classic O increment failed: ","Aperçu du marqueur Splooge":"Splooge marker preview","O individuel enregistré sans marqueur Splooge associé.":"Individual O recorded without an associated Splooge marker.","Marqueur Splooge : ":"Splooge marker: ","O enregistré et associé au marqueur Splooge (":"O recorded and associated with the Splooge marker (","Supprimer cet O individuel ?":"Delete this individual O?","Cette entrée sera supprimée définitivement de l’historique.":"This entry will be permanently deleted from the history.","Modifier cet O individuel":"Edit this individual O","Supprimer cet O individuel":"Delete this individual O","Modifier la date, l’heure et la position vidéo":"Edit date, time, and video position","Supprimer cette entrée":"Delete this entry","Ouvrir l’image":"Open image","Ouvrir la scène au moment enregistré":"Open scene at recorded time","Date et heure (AAAA-MM-JJTHH:MM)":"Date and time (YYYY-MM-DDTHH:MM)","Erreur de chargement : ":"Loading error: ","Impossible de charger la scène : ":"Unable to load scene: ","Impossible de charger l’image : ":"Unable to load image: ","Impossible de modifier cette entrée : ":"Unable to edit this entry: ","Impossible de supprimer cette entrée : ":"Unable to delete this entry: ","Impossible de modifier la date : ":"Unable to edit the date: ","Impossible de supprimer cet O : ":"Unable to delete this O: ","Impossible de repositionner la vidéo : ":"Unable to seek video: ","Lecteur vidéo introuvable sur cette page.":"Video player not found on this page.","Titre du marqueur créé automatiquement":"Automatically created marker title","Étiquette principale du marqueur créé":"Primary tag for the created marker","Masquer les boutons Modifier / Supprimer":"Hide Edit / Delete buttons","Créer automatiquement un O classique sur les scènes":"Automatically create a classic O on scenes","Créer automatiquement un O classique sur les images":"Automatically create a classic O on images","Masquer le compteur individuel":"Hide individual counter","Masquer les compteurs des historiques latéraux et des marqueurs Splooge":"Hide counters in side histories and Splooge markers","Masquer les compteurs O classiques des performeurs":"Hide performers’ classic O counters","Proposer la création automatique d’un marqueur":"Offer automatic marker creation","Le tag doit déjà exister dans Stash. Saisis son nom exactement à l’identique (majuscules, accents et espaces compris) : il sera associé au marqueur créé automatiquement. Obligatoire : aucun tag prérempli.":"The tag must already exist in Stash. Enter its name exactly as it appears (including capitalization, accents, and spaces); it will be associated with the automatically created marker. Required: no default tag.","Enregistre les O individuels et synchronise la création automatique des O classiques natifs Stash.":"Records individual O entries and synchronizes the automatic creation of native Stash classic O entries.","Masque les boutons de modification et de suppression dans les historiques latéraux des scènes et des images. Désactivé par défaut : les boutons restent visibles.":"Hides the edit and delete buttons in scene and image side histories. Off by default: buttons remain visible.","Lorsque cette option est activée, un O classique natif Stash est créé en même temps qu’un O individuel enregistré avec la date et l’heure actuelles. Désactivée, seul l’O individuel est enregistré.":"When enabled, a native Stash classic O is created together with an individual O recorded using the current date and time. When disabled, only the individual O is recorded.","Lorsque cette option est activée, le compteur O classique natif Stash de l’image est incrémenté en même temps qu’un O individuel. Désactivée, seul l’O individuel est enregistré.":"When enabled, the image’s native Stash classic O counter is incremented together with an individual O. When disabled, only the individual O is recorded.","Masque les compteurs individuels sur les fiches de performeurs et leurs cartes. Désactivé par défaut : les compteurs restent visibles.":"Hides individual counters on performer pages and cards. Off by default: counters remain visible.","Masque les compteurs dans les historiques latéraux des scènes et des images, ainsi que sur les marqueurs Splooge et leurs aperçus. Désactivé par défaut : les compteurs restent visibles.":"Hides counters in scene and image side histories, as well as on Splooge markers and their previews. Off by default: counters remain visible.","Masque l’icône et le compteur O classique natif Stash sur les fiches et les cartes des performeurs. Désactivé par défaut : les compteurs restent visibles.":"Hides the native Stash classic O icon and counter on performer pages and cards. Off by default: counters remain visible.","Lorsqu’aucun marqueur correspondant n’est sélectionné, propose de créer un marqueur et l’associer à l’O individuel. Désactivé par défaut : enregistre l’O sans marqueur, sans afficher la proposition.":"When no matching marker is selected, offers to create a marker and associate it with the individual O. Off by default: saves the O without a marker and without showing the prompt.","Titre attribué au marqueur créé automatiquement. Ce même titre sert automatiquement à rechercher et afficher les marqueurs existants. Obligatoire : aucun titre prérempli.":"Title assigned to automatically created markers. The same title is used to find and display existing markers. Required: no default title.","Impossible de charger les performeurs : ":"Unable to load performers: ","Erreur HTTP lors du chargement des performeurs : ":"HTTP error while loading performers: ","Réponse FindPerformers invalide.":"Invalid FindPerformers response.","Erreur HTTP lors du chargement des marqueurs.":"HTTP error while loading markers.","Réponse FindSceneMarkers invalide.":"Invalid FindSceneMarkers response.","Scène introuvable.":"Scene not found.","Image introuvable.":"Image not found.","Aucun marqueur « ":"No marker titled “"," » sélectionné":"” selected","Tu peux créer automatiquement un marqueur « ":"You can automatically create a marker titled “"," » associé au tag principal « ":"” associated with the primary tag “"," » à la position actuelle de la vidéo, enregistrer l’O sans marqueur, ou annuler.":"” at the current video position, save the O without a marker, or cancel.","Le marqueur « ":"The marker “"," » est introuvable. Aucun marqueur n’a été créé.":"” could not be found. No marker was created.","Stash n’a pas confirmé la création du marqueur « ":"Stash did not confirm creation of marker “","Date de l’image — ":"Image date — ","Tu peux utiliser la date actuelle ou la date de l’image.":"You can use the current date or the image date.","Cliquer pour accéder au marqueur à ":"Click to open the marker at ","Accéder au marqueur à ":"Open marker at ","Aucun marqueur Splooge associé.":"No associated Splooge marker.","Analyse des scènes : ":"Scene scan: ","Échec du tri des marqueurs :":"Marker sorting failed: ","Échec du tri des performeurs :":"Performer sorting failed: ","Enregistrement impossible : ":"Unable to save: ","Impossible de compter les O associés aux marqueurs.":"Unable to count O entries associated with markers.","Gestion des O":"O Management","Choisir le marqueur ":"Choose the marker ","Date de l’O individuel":"Individual O date","Maintenant (date et heure actuelles)":"Now (current date and time)","Tu peux réutiliser un O classique pour plusieurs attributions individuelles.":"You can reuse a classic O for multiple individual assignments.","Aucun O classique enregistré dans cette scène.":"No classic O recorded in this scene.","À qui attribuer ce O ?":"Who should this O be assigned to?","Aucun performeur n’est associé à cette scène.":"No performer is associated with this scene.","Enregistrer un O":"Record an O","Historique de cette scène ":"History for this scene ","Historique de cette image ":"History for this image ","O individuels":"Individual O Count"};
  let ioIsFrench = true;
  let ioLocalizationObserver = null;
  function ioTranslateText(value) {
    if (ioIsFrench || typeof value !== 'string') return value;
    const trimmed = value.trim();
    const translated = IO_TRANSLATIONS_EN[trimmed];
    if (!translated) return value;
    return value.replace(trimmed, translated);
  }
  function ioTranslateSubtree(root) {
    if (ioIsFrench || !root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = []; let node;
    while ((node = walker.nextNode())) nodes.push(node);
    nodes.forEach(textNode => { const next = ioTranslateText(textNode.nodeValue); if (next !== textNode.nodeValue) textNode.nodeValue = next; });
    const elements = root.nodeType === 1 ? [root].concat(Array.from(root.querySelectorAll('*'))) : Array.from(root.querySelectorAll ? root.querySelectorAll('*') : []);
    elements.forEach(el => ['title','aria-label','placeholder','alt'].forEach(attr => { if (el.hasAttribute && el.hasAttribute(attr)) { const oldValue = el.getAttribute(attr); const next = ioTranslateText(oldValue); if (next !== oldValue) el.setAttribute(attr, next); } }));
  }
  function ioInstallLocalizationObserver() {
    if (ioLocalizationObserver) ioLocalizationObserver.disconnect();
    ioLocalizationObserver = new MutationObserver(records => {
      records.forEach(record => {
        if (record.type === 'characterData') {
          const next = ioTranslateText(record.target.nodeValue);
          if (next !== record.target.nodeValue) record.target.nodeValue = next;
        }
        record.addedNodes && record.addedNodes.forEach(node => {
          if (node.nodeType === 1 || node.nodeType === 11) ioTranslateSubtree(node);
          else if (node.nodeType === 3) {
            const next = ioTranslateText(node.nodeValue);
            if (next !== node.nodeValue) node.nodeValue = next;
          }
        });
        if (record.type === 'attributes') {
          const oldValue = record.target.getAttribute(record.attributeName);
          const next = ioTranslateText(oldValue);
          if (next !== oldValue) record.target.setAttribute(record.attributeName, next);
        }
      });
    });
    ioLocalizationObserver.observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ['title','aria-label','placeholder','alt']
    });
  }
  async function ioInitializeLocalization() {
    // Observe from the start: Stash/React may render plugin UI while the
    // asynchronous language query is still in flight.
    ioInstallLocalizationObserver();
    try {
      const data = await gql(`{ configuration { interface { language } } }`);
      const rawLanguage = data && data.configuration && data.configuration.interface && data.configuration.interface.language;
      const language = String(rawLanguage || '').trim().toLowerCase();
      // French is the only locale that keeps the French UI. All other locales
      // (including missing/unknown values) use English as the public fallback.
      ioIsFrench = language === 'fr' || language.startsWith('fr-');
    } catch (error) {
      // Do not silently leave a non-French installation in French if the
      // configuration query fails; English is the fallback.
      console.warn('[Individual O] Unable to detect Stash language; using English.', error);
      ioIsFrench = false;
    }
    if (!ioIsFrench) ioTranslateSubtree(document.body);
  }

  function init() {
    ioInitializeLocalization();
    // Initialize the three recommended options only when Stash has no saved
    // value for them. Explicit user choices are never overwritten on update.
    initializeDefaultOnSettings().then(() => {
      classicSceneSyncSettingReadAt = 0;
      classicImageSyncSettingReadAt = 0;
      markerSettingsReadAt = 0;
      isClassicSceneSyncEnabled();
      isClassicImageSyncEnabled();
      loadMarkerSettings(true);
    });
    installIndividualSortInterceptor();
    if (observer) observer.disconnect();
    observer = new MutationObserver(scheduleScan);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('popstate', scheduleScan);
    scheduleScan();
    registerGlobalHistoryRoute();
    // A direct refresh must start at the Stash root (the server does not
    // resolve the client-only /plugin/... URL on its own). Once Stash is loaded,
    // activate the registered React route. HistoryPage then silently restores
    // the query-string URL so the next refresh is server-resolvable as well.
    const activateHistoryFallback = () => {
      if (new URLSearchParams(window.location.search).get('individual-o-history') !== '1') return;
      const routeState = Object.assign({}, window.history.state || {}, { individualOHistory: true });
      window.history.replaceState(routeState, '', '/plugin/individual-o/history');
      window.dispatchEvent(new PopStateEvent('popstate', { state: routeState }));
    };
    activateHistoryFallback();
    if (!window.__individualOHistoryFallbackListener) {
      window.addEventListener('popstate', () => {
        // Browser Back can return to the root fallback URL. Re-enter the plugin
        // route without adding another history entry.
        activateHistoryFallback();
      });
      window.__individualOHistoryFallbackListener = true;
    }
    installGlobalHistoryLauncher();
    if (window.PluginApi && window.PluginApi.Event && typeof window.PluginApi.Event.on === 'function') {
      try { window.PluginApi.Event.on('stash:location', scheduleScan); } catch (_) { /* optional event */ }
    }
    console.info('[Individual O] Plugin chargé.');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
