// Main Cognify v0.1 Demo controller: state, social feed, Space directory, Spark chat, online accounts, and modals.
(function () {
  const LEGACY_STORAGE_KEY = "cognify_demo_v1";
  const AI_CONFIG_KEY = "cognify_ai_config_v1";
  const presets = window.CognifyPresets;
  const portal = window.CognifyPortal;

  let currentUser = null;
  let foundation = null;
  let profiles = null;
  const launchOptions = new URLSearchParams(location.search);
  const unified = launchOptions.get("unified") === "1";
  const garden = unified && launchOptions.get("garden") === "1";
  const economy = launchOptions.get("quality") === "economy";
  let visitRequestId = 0;
  let portalStatus = { online: false, mode: "checking" };
  let onlineSpacesCache = [];
  let onlinePostsCache = [];
  let authModalMode = "login";

  function safeUserKey(id) {
    return String(id || "guest").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  }

  function getActiveStorageKey() {
    return currentUser && currentUser.id
      ? "cognify_demo_v1_u_" + safeUserKey(currentUser.id)
      : "cognify_demo_v1_guest";
  }

  function getOnlineSpaceId() {
    if (state.currentSpaceId === "home" && currentUser && currentUser.id) {
      return "space-" + safeUserKey(currentUser.id);
    }
    return state.currentSpaceId;
  }

  function createInitialState() {
    return {
      mode: "world",
      graphicStyle: "voxel",
      currentSpaceId: "home",
      selectedObjectId: null,
      showCyberPreview: false,
      previewHalfVisor: false,
      cyberLiveWalk: false,
      cyberPreviewPlayerVariant: null,
      cyberAvatarVariant: null,
      spaces: presets.createInitialSpaces(),
      posts: presets.INITIAL_POSTS.slice(),
      guestbooks: JSON.parse(JSON.stringify(presets.INITIAL_GUESTBOOK)),
      avatar: Object.assign({}, presets.DEFAULT_AVATAR),
      savedCreations: [
        {
          id: "saved-pedestal",
          name: "Glowing Display Pedestal",
          parts: [
            { shape: "cylinder", pos: [0, 0.35, 0], size: [1.4, 0.7, 1.4], color: "#334155", emissive: false },
            { shape: "sphere", pos: [0, 1.15, 0], size: [0.65, 0.65, 0.65], color: "#38bdf8", emissive: true }
          ]
        }
      ],
      sparkMessages: [
        {
          sender: "spark",
          text:
            "Hey! I'm Spark, your Space co-builder. Tell me what kind of world you want to create—like a cozy cabin, a neon rooftop, or your live social feed wall—or click one of the starter ideas above!"
        }
      ],
      undoStack: []
    };
  }

  function loadState(storageKeyOverride) {
    const key = storageKeyOverride || getActiveStorageKey();
    try {
      let raw = localStorage.getItem(key);
      if (!raw && key === "cognify_demo_v1_guest") {
        raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      }
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      const merged = Object.assign(createInitialState(), parsed);
      merged.showCyberPreview = false;
      return merged;
    } catch (_) {
      return createInitialState();
    }
  }

  function loadAiConfig() {
    try {
      const raw = localStorage.getItem(AI_CONFIG_KEY);
      if (!raw) return { provider: "builtin", apiKey: "", model: "", endpointUrl: "" };
      const parsed = JSON.parse(raw);
      if (parsed.provider === "openai") {
        // Migrate legacy browser OpenAI setting to safe local server proxy and wipe browser key
        parsed.provider = "server_openai";
        parsed.apiKey = "";
      }
      return parsed;
    } catch (_) {
      return { provider: "builtin", apiKey: "", model: "", endpointUrl: "" };
    }
  }

  let state = loadState();
  if (launchOptions.get("profile") || launchOptions.get("view") === "profiles") state.mode = "profiles";
  else if (launchOptions.get("view") === "world") { state.mode = "world"; state.currentSpaceId = "home"; }
  let aiConfig = loadAiConfig();

  function saveState() {
    try {
      const toSave = Object.assign({}, state, { undoStack: state.undoStack.slice(-15) });
      localStorage.setItem(getActiveStorageKey(), JSON.stringify(toSave));
    } catch (_) {
      // Ignore storage quota errors in private browsing
    }
  }

  function saveAiConfig() {
    try {
      localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(aiConfig));
    } catch (_) {}
  }

  function pushUndoSnapshot() {
    const space = state.spaces[state.currentSpaceId];
    if (!space) return;
    state.undoStack.push({
      spaceId: state.currentSpaceId,
      graphicStyle: state.graphicStyle,
      spaceSnapshot: JSON.parse(JSON.stringify(space))
    });
    if (state.undoStack.length > 20) state.undoStack.shift();
  }

  function getCurrentSpace() {
    return state.spaces[state.currentSpaceId] || state.spaces.home;
  }

  function isOwnerSpace() {
    return state.currentSpaceId === "home";
  }

  // DOM References
  const elSpaceTitle = document.getElementById("space-title-display");
  const elStyleSelect = document.getElementById("graphic-style-select");
  const elViewWorld = document.getElementById("view-world");
  const elViewFeed = document.getElementById("view-feed");
  const elViewSpaces = document.getElementById("view-spaces");
  const elOwnerQuickActions = document.getElementById("owner-quick-actions");
  const elCreatorDock = document.getElementById("creator-dock");
  const elDragTray = document.getElementById("drag-asset-tray");
  const elDragTrayItems = document.getElementById("drag-tray-items");
  const elNearbyPrompt = document.getElementById("nearby-prompt");
  const elWorldToast = document.getElementById("world-toast");
  const elBtnReturnHome = document.getElementById("btn-return-home");
  const elInspector = document.getElementById("object-inspector");
  const elInspectorName = document.getElementById("inspector-name");
  const elInspectorRoleBadge = document.getElementById("inspector-role-badge");
  const elInspectorDesc = document.getElementById("inspector-desc");
  const elBtnInteract = document.getElementById("btn-interact-object");
  const elBtnInstallEngine = document.getElementById("btn-install-engine");
  const elBtnChassisEnginePower = document.getElementById("btn-chassis-engine-power");
  const elBtnDetachEngine = document.getElementById("btn-detach-engine");
  const elBtnTiltObject = document.getElementById("btn-tilt-object");
  const elBtnResetTilt = document.getElementById("btn-reset-tilt");
  const elBtnToggleRole = document.getElementById("btn-toggle-role");
  const elBtnEditInGen = document.getElementById("btn-edit-in-gen");
  const elBtnCustomizeParts = document.getElementById("btn-customize-parts");
  const elBtnJoinObject = document.getElementById("btn-join-object");
  const elFeedList = document.getElementById("feed-list");
  const elSpacesGrid = document.getElementById("spaces-grid");
  const elSparkMessages = document.getElementById("spark-messages");
  const elAiStatusLabel = document.getElementById("ai-status-label");
  const elAiStatusDot = document.getElementById("ai-status-dot");
  const elAccountStatusLabel = document.getElementById("account-status-label");
  const elAccountStatusDot = document.getElementById("account-status-dot");
  const elBtnPublishOnline = document.getElementById("btn-publish-online");

  let nearbyInteractiveObject = null;
  let toastTimeoutId = null;

  function showWorldToast(message) {
    if (!message) return;
    elWorldToast.textContent = message;
    elWorldToast.classList.remove("hidden");
    if (toastTimeoutId) clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(function () {
      elWorldToast.classList.add("hidden");
    }, 2800);
  }

  function playChimeSound(freqStart, freqEnd) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freqStart || 523.25, ctx.currentTime);
      if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, ctx.currentTime + 0.22);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch (_) {}
  }

  function playSoundEffect(kind) {
    if (kind === "boing") playChimeSound(300, 680);
    else if (kind === "alert") playChimeSound(680, 440);
    else if (kind === "click") playChimeSound(420, 320);
    else playChimeSound(523.25, 783.99);
  }

  let renderLogicWorkshopLogFn = null;
  let renderLogicWorkshopVarsFn = null;

  const logicEngine = window.CognifyLogic.createEngine({
    onSpaceMutated: function () {
      renderInspector();
      if (state.mode === "world") {
        let renderStateObj = getRenderableState();
        if (onlinePostsCache.length > 0) {
          renderStateObj = Object.assign({}, renderStateObj, { posts: getCombinedPosts() });
        }
        sceneController.renderState(renderStateObj);
      }
      if (renderLogicWorkshopVarsFn) renderLogicWorkshopVarsFn();
      saveState();
    },
    onDisplayMessage: function (text) {
      showWorldToast(text);
    },
    onPlaySound: function (kind) {
      playSoundEffect(kind);
    },
    onLogUpdated: function () {
      if (renderLogicWorkshopLogFn) renderLogicWorkshopLogFn();
    }
  });

  function syncLogicForCurrentSpace() {
    if (state.mode === "world") {
      logicEngine.syncSpace(getCurrentSpace());
    } else {
      logicEngine.cleanup();
    }
  }

  function buildPaletteObject(item, x, z) {
    const obj = {
      id: makeId("obj"),
      type: item.type,
      label: item.label,
      x: x !== undefined ? x : 0,
      y: 0,
      z: z !== undefined ? z : 0,
      rotation: 0,
      color: item.color,
      vars: item.vars ? JSON.parse(JSON.stringify(item.vars)) : { active: false },
      logic: Array.isArray(item.logic)
        ? JSON.parse(JSON.stringify(item.logic)).map(function (r) {
            r.id = makeId("rule");
            return r;
          })
        : []
    };
    if (item.targetSpaceId) obj.targetSpaceId = item.targetSpaceId;
    if (item.interaction) obj.interaction = item.interaction;
    if (item.isLit !== undefined) obj.isLit = item.isLit;
    if (item.hasEngineMount) obj.hasEngineMount = true;
    if (item.canDrive) obj.canDrive = true;
    if (item.mountOffset) obj.mountOffset = item.mountOffset.slice();
    if (item.role) obj.role = item.role;
    if (item.parts) obj.parts = JSON.parse(JSON.stringify(item.parts));
    window.CognifyLogic.ensureObjectDefaults(obj);
    return obj;
  }

  const sceneController = window.CognifyScene3D.createSceneController(
    document.getElementById("canvas-container"),
    {
      onSelectNative: function (id) {
        foundation?.select(id);
      },
      onSelectObject: function (objectId, meta) {
        state.selectedObjectId = objectId;
        renderAll();
        if (meta && meta.fromCanvasClick && objectId) {
          const clickedObj = (getCurrentSpace().objects || []).find(function (o) {
            return o.id === objectId;
          });
          const hasClickRule = clickedObj && Array.isArray(clickedObj.logic) && clickedObj.logic.some(function (r) {
            return r && r.enabled !== false && r.trigger && r.trigger.type === "interact";
          });
          const kind = getObjectInteraction(clickedObj);
          const modalOrTeleport = kind === "portal" || kind === "feed" || kind === "guestbook" || kind === "widget";
          if (clickedObj && hasClickRule && !modalOrTeleport) {
            triggerObjectInteraction(clickedObj);
          }
        }
      },
      onMoveObject: function (objectId, x, z) {
        if (!isOwnerSpace()) return;
        const space = getCurrentSpace();
        const obj = (space.objects || []).find(function (o) {
          return o.id === objectId;
        });
        if (!obj) return;
        pushUndoSnapshot();
        obj.x = x;
        obj.z = z;
        window.CognifyLogic.syncAttachments(space);
        state.selectedObjectId = objectId;
        renderAll();
      },
      onDropAsset: function (assetKey, x, z) {
        if (!isOwnerSpace()) return;
        const item = (presets.DRAG_PALETTE_ITEMS || []).find(function (d) {
          return d.key === assetKey;
        });
        if (!item) return;
        pushUndoSnapshot();
        const space = getCurrentSpace();
        const placed = buildPaletteObject(item, x, z);
        space.objects.push(placed);
        state.selectedObjectId = placed.id;
        syncLogicForCurrentSpace();
        renderAll();
        showWorldToast("Dropped " + placed.label + " into your Space!");
      },
      onNearbyInteractive: function (obj) {
        nearbyInteractiveObject = obj;
        renderNearbyPrompt();
      },
      onAvatarMove: function (x, z) {
        if (state.mode === "world") {
          logicEngine.updateAvatarProximity(x, z);
        }
      }
    },
    { presenting: state.mode === "world", nativeLayer: unified }
  );

  if (!sceneController.available) {
    document.getElementById("three-fallback").classList.remove("hidden");
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  function renderHeader() {
    const space = getCurrentSpace();
    elSpaceTitle.textContent = garden && isOwnerSpace()
      ? "Garden Commons (" + space.owner + ")"
      : space.title + " (" + space.owner + ")";
    if (garden) document.getElementById("world-hint").textContent = isOwnerSpace()
      ? "Select a garden object to edit • Drag sky to look • WASD to walk"
      : "Drag sky to look • WASD to walk • Press E near items";
    elStyleSelect.value = getRenderableState().graphicStyle;
    elStyleSelect.disabled = !isOwnerSpace();

    document.querySelectorAll(".mode-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.mode === state.mode);
      btn.setAttribute("aria-pressed", String(btn.dataset.mode === state.mode));
    });

    elViewWorld.classList.toggle("hidden", state.mode !== "world");
    elViewFeed.classList.toggle("hidden", state.mode !== "feed");
    elViewSpaces.classList.toggle("hidden", state.mode !== "spaces");
    document.getElementById("view-profiles").classList.toggle("hidden", state.mode !== "profiles");
    sceneController.setPresented?.(state.mode === "world");

    elOwnerQuickActions.classList.toggle("hidden", !isOwnerSpace());
    elCreatorDock.classList.toggle("hidden", !isOwnerSpace());
    elDragTray.classList.toggle("hidden", !isOwnerSpace());
    elBtnReturnHome.classList.toggle("hidden", isOwnerSpace());
    if (elBtnPublishOnline) {
      elBtnPublishOnline.classList.toggle("hidden", !(isOwnerSpace() && portalStatus.online && currentUser));
    }
    if (elAccountStatusLabel && elAccountStatusDot) {
      if (currentUser) {
        elAccountStatusLabel.textContent = currentUser.handle;
        elAccountStatusDot.style.background = "#34d399";
      } else if (portalStatus.online) {
        elAccountStatusLabel.textContent = "Sign In";
        elAccountStatusDot.style.background = "#60a5fa";
      } else {
        elAccountStatusLabel.textContent = "Account";
        elAccountStatusDot.style.background = "#94a3b8";
      }
    }

    if (aiConfig.provider === "builtin") {
      elAiStatusLabel.textContent = "Spark: Free Mode";
      elAiStatusDot.style.background = "#34d399";
    } else if (aiConfig.provider === "server_openai") {
      elAiStatusLabel.textContent = "Spark: OpenAI (Server)";
      elAiStatusDot.style.background = "#34d399";
    } else {
      elAiStatusLabel.textContent = "Spark: " + aiConfig.provider.toUpperCase();
      elAiStatusDot.style.background = "#6c8cff";
    }
  }

  function setEnginePower(engineObj, onMode) {
    if (!engineObj || !window.CognifyLogic.isEngine(engineObj)) return false;
    window.CognifyLogic.ensureObjectDefaults(engineObj);
    const nextOn = onMode === "toggle" ? !engineObj.vars.engineOn : !!onMode;
    engineObj.vars.engineOn = nextOn;
    showWorldToast('Engine "' + (engineObj.label || "Engine") + '" is now ' + (nextOn ? "ON (Supplying Power)" : "OFF"));
    return true;
  }

  function getObjectInteraction(obj) {
    if (!obj) return "none";
    if (obj.canDrive) return "drive";
    if (window.CognifyLogic.isEngine(obj)) return "engine";
    if (obj.interaction && obj.interaction !== "none") return obj.interaction;
    if (obj.type === "bench" || obj.type === "couch") return "sit";
    if (obj.type === "feed_wall") return "feed";
    if (obj.type === "guestbook") return "guestbook";
    if (obj.type === "portal") return "portal";
    if (obj.type === "custom_widget") return "widget";
    if (obj.type === "lamp") return "glow";
    if (Array.isArray(obj.logic) && obj.logic.some(function (r) {
      return r && r.enabled !== false && r.trigger && r.trigger.type === "interact";
    })) {
      return "logic";
    }
    return "none";
  }

  function getInteractionButtonLabel(obj) {
    const kind = getObjectInteraction(obj);
    if (kind === "portal") return "Enter Portal";
    if (kind === "guestbook") return "Open Guestbook";
    if (kind === "feed") return "Open Social Feed";
    if (kind === "widget") return "Launch Mini-App";
    if (kind === "sit") return "Sit / Stand";
    if (kind === "bounce") return "Bounce!";
    if (kind === "glow") return obj.isLit === false ? "Turn Light On" : "Turn Light Off";
    if (kind === "sound") return "Play Chime";
    if (kind === "message") return "Read Note";
    if (kind === "drive") return "Drive";
    if (kind === "engine") return window.CognifyLogic.isEnginePowered(obj) ? "Turn Engine Off" : "Turn Engine On";
    if (kind === "logic") return "Activate";
    return "Open / Use";
  }

  function renderNearbyPrompt() {
    if (!nearbyInteractiveObject || state.mode !== "world") {
      elNearbyPrompt.classList.add("hidden");
      return;
    }
    elNearbyPrompt.textContent =
      "Press E or Click: " +
      getInteractionButtonLabel(nearbyInteractiveObject) +
      " (" +
      (nearbyInteractiveObject.label || nearbyInteractiveObject.type) +
      ")";
    elNearbyPrompt.classList.remove("hidden");
  }

  function describeObject(obj) {
    const kind = getObjectInteraction(obj);
    switch (obj.type) {
      case "feed_wall":
        return "Live Social Feed Wall — shows your latest Cognify posts inside 3D.";
      case "guestbook":
        return "Space Guestbook — visitors can read and leave friendly notes.";
      case "portal":
        return "Portal Door — step through to visit " + (obj.label || "another Space") + ".";
      case "custom_widget":
        return "Custom Mini-App — click Open / Use to run this interactive creation.";
      default:
        return (
          "3D Space item (" +
          obj.type +
          ")" +
          (kind !== "none" ? " • Interactive: " + getInteractionButtonLabel(obj) : "") +
          ". Drag in 3D or use arrows to move."
        );
    }
  }

  function renderInspector() {
    const space = getCurrentSpace();
    const obj = (space.objects || []).find(function (o) {
      return o.id === state.selectedObjectId;
    });
    if (!obj || state.mode !== "world") {
      elInspector.classList.add("hidden");
      return;
    }

    elInspector.classList.remove("hidden");
    elInspectorName.textContent = obj.label || obj.type;
    elInspectorDesc.textContent = describeObject(obj);

    const attachedEngine = obj.hasEngineMount ? window.CognifyLogic.getAttachedEngine(space, obj) : null;
    const isEng = window.CognifyLogic.isEngine(obj);
    if (isEng) {
      const on = window.CognifyLogic.isEnginePowered(obj);
      elInspectorRoleBadge.textContent = on ? "Engine: ON" : "Engine: OFF";
      elInspectorRoleBadge.style.background = on ? "rgba(52,211,153,0.22)" : "rgba(148,163,184,0.2)";
      elInspectorRoleBadge.style.color = on ? "#6ee7b7" : "#cbd5e1";
      elInspectorRoleBadge.classList.remove("hidden");
    } else if (obj.hasEngineMount) {
      if (attachedEngine) {
        const on = window.CognifyLogic.isEnginePowered(attachedEngine);
        elInspectorRoleBadge.textContent = "Engine: " + attachedEngine.label + (on ? " (ON)" : " (OFF)");
        elInspectorRoleBadge.style.background = on ? "rgba(52,211,153,0.22)" : "rgba(251,191,36,0.2)";
        elInspectorRoleBadge.style.color = on ? "#6ee7b7" : "#fde68a";
      } else {
        elInspectorRoleBadge.textContent = "No Engine";
        elInspectorRoleBadge.style.background = "rgba(148,163,184,0.2)";
        elInspectorRoleBadge.style.color = "#cbd5e1";
      }
      elInspectorRoleBadge.classList.remove("hidden");
    } else {
      elInspectorRoleBadge.classList.add("hidden");
    }

    const kind = getObjectInteraction(obj);
    elBtnInteract.classList.toggle("hidden", kind === "none");
    if (kind !== "none") {
      elBtnInteract.textContent = getInteractionButtonLabel(obj);
    }

    document.querySelectorAll(".owner-only").forEach(function (el) {
      el.classList.toggle("hidden", !isOwnerSpace());
    });

    const isJoinable = window.CognifyGenerator && window.CognifyGenerator.isJoinableObject(obj);
    const hasParts = Array.isArray(obj.parts) && obj.parts.length > 0;
    elBtnEditInGen.classList.toggle("hidden", !isJoinable || !isOwnerSpace());
    elBtnCustomizeParts.classList.toggle("hidden", (!hasParts && !isJoinable) || !isOwnerSpace());
    elBtnJoinObject.classList.toggle("hidden", !isJoinable || !isOwnerSpace() || !!obj.attachedToId);

    elBtnToggleRole.classList.toggle("hidden", !isJoinable || !isOwnerSpace() || !!obj.hasEngineMount);
    elBtnToggleRole.textContent = isEng ? "Remove Engine Role" : "Use as Engine";

    elBtnInstallEngine.classList.toggle("hidden", !obj.hasEngineMount || !!attachedEngine || !isOwnerSpace());
    elBtnChassisEnginePower.classList.toggle("hidden", !attachedEngine || !isOwnerSpace());
    if (attachedEngine) {
      elBtnChassisEnginePower.textContent = window.CognifyLogic.isEnginePowered(attachedEngine) ? "Engine Off" : "Engine On";
    }
    elBtnDetachEngine.classList.toggle("hidden", (!attachedEngine && !obj.attachedToId) || !isOwnerSpace());
    elBtnDetachEngine.textContent = (attachedEngine || obj.role === "engine") ? "Detach Engine" : "Detach";
    if (elBtnResetTilt) {
      const hasTilt = Boolean((obj.rotX && Math.abs(obj.rotX) > 0.01) || (obj.rotZ && Math.abs(obj.rotZ) > 0.01));
      elBtnResetTilt.classList.toggle("hidden", !hasTilt || !isOwnerSpace());
    }
  }

  function formatShortTime(ts) {
    if (!ts) return "Just now";
    if (!String(ts).includes("T")) return String(ts);
    try {
      const d = new Date(ts);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch (_) {
      return "Recent";
    }
  }

  function getCombinedPosts() {
    const merged = onlinePostsCache.slice();
    const seen = new Set(merged.map(function (p) { return p.id; }));
    (state.posts || []).forEach(function (p) {
      if (!seen.has(p.id)) merged.push(p);
    });
    return merged;
  }

  function getRenderableState() {
    const activeSpace = getCurrentSpace();
    if (garden && isOwnerSpace()) {
      const starterTree = function (object) {
        return object.id === "obj-tree-1" && object.type === "tree" && object.label === "Starter Tree" &&
          object.x === -4.5 && object.z === -3.5 && object.rotation === 0 && object.color === "#40916c" &&
          (object.visible === undefined || object.visible === true) && !object.logic?.length &&
          Object.keys(object.vars || {}).every(name => name === "active" && object.vars.active === true) &&
          Object.keys(object).every(name => ["id","type","label","x","z","rotation","color","visible","vars","logic"].includes(name)) &&
          !activeSpace.objects.some(item => item.attachedToId === object.id);
      };
      const objects = activeSpace.objects.filter(object => !starterTree(object));
      return {...state, garden: true, economy,
        spaces: {...state.spaces, home: {...activeSpace, objects}}};
    }
    if (!isOwnerSpace() && activeSpace && activeSpace.graphicStyle) {
      return Object.assign({}, state, { graphicStyle: activeSpace.graphicStyle });
    }
    return state;
  }

  function renderFeed() {
    elFeedList.innerHTML = "";
    const postsToShow = getCombinedPosts();
    postsToShow.forEach(function (post) {
      const card = document.createElement("article");
      card.className = "card";
      const isOnlinePost = Boolean(post.spaceId && post.authorId);
      const canDeletePost = isOnlinePost && currentUser && post.authorId === currentUser.id;
      const likedByMe = Boolean(currentUser && Array.isArray(post.likedByIds) && post.likedByIds.includes(currentUser.id));

      const comments = Array.isArray(post.comments) ? post.comments : [];
      const commentsHtml = comments.map(function (c) {
        const canDelC = currentUser && c.authorId === currentUser.id;
        return (
          '<div class="post-comment-item">' +
          "<span><strong>" + escapeHtml(c.author || "@creator") + ":</strong> " + escapeHtml(c.text || "") + "</span>" +
          (canDelC
            ? '<button type="button" class="btn btn-ghost btn-sm" data-delete-feed-comment="' + escapeHtml(post.id) + "::" + escapeHtml(c.id) + '" style="padding:2px 6px;font-size:11px">Delete</button>'
            : "") +
          "</div>"
        );
      }).join("");

      card.innerHTML =
        '<div class="post-card-header">' +
        (post.authorId
          ? '<button class="post-author profile-author" data-open-profile="' + escapeHtml(post.authorId) + '">' + escapeHtml(post.author) + '</button>'
          : '<span class="post-author">' + escapeHtml(post.author) + '</span>') +
        '<span class="post-tag">#' + escapeHtml(post.tag || "showcase") + " &bull; " + escapeHtml(formatShortTime(post.createdAt)) + "</span>" +
        "</div>" +
        '<p class="post-body">' + escapeHtml(post.text) + "</p>" +
        '<div class="post-actions">' +
        '<button type="button" class="btn ' + (likedByMe ? "btn-primary" : "btn-secondary") + ' btn-sm" data-like-post="' + escapeHtml(post.id) + '">Like (' + (post.likes || 0) + ")</button>" +
        (post.spaceId
          ? '<button type="button" class="btn btn-secondary btn-sm" data-visit-space="' + escapeHtml(post.spaceId) + '">Visit Space</button>'
          : "") +
        (canDeletePost
          ? '<button type="button" class="btn btn-ghost btn-sm" data-delete-post="' + escapeHtml(post.id) + '">Delete</button>'
          : "") +
        "</div>" +
        (isOnlinePost
          ? '<div class="post-comments">' +
            commentsHtml +
            '<form class="post-comment-form" data-feed-comment-form="' + escapeHtml(post.id) + '">' +
            '<input type="text" placeholder="' + (currentUser ? "Write a comment as " + escapeHtml(currentUser.handle) + "..." : "Sign in to comment on posts...") + '" maxlength="300" />' +
            '<button type="submit" class="btn btn-secondary btn-sm">Comment</button>' +
            "</form>" +
            "</div>"
          : "");
      elFeedList.appendChild(card);
    });
  }

  function renderSpacesDirectory() {
    elSpacesGrid.innerHTML = "";
    const myOnlineId = currentUser ? "space-" + safeUserKey(currentUser.id) : null;
    const seen = new Set();
    const list = [];

    // Online published Spaces first
    onlineSpacesCache.forEach(function (sp) {
      if (!sp || !sp.id || seen.has(sp.id)) return;
      seen.add(sp.id);
      list.push(Object.assign({}, sp, { isLiveOnline: true }));
    });
    // Built-in showcase Spaces
    Object.values(state.spaces).forEach(function (sp) {
      if (!sp || !sp.id || seen.has(sp.id)) return;
      seen.add(sp.id);
      list.push(sp);
    });

    list.forEach(function (space) {
      const card = document.createElement("div");
      card.className = "space-card";
      const isMinePublished = Boolean(myOnlineId && space.id === myOnlineId);
      const effectiveTarget = isMinePublished ? "home" : space.id;
      const isCurrent = effectiveTarget === state.currentSpaceId;
      const styleBadge = space.graphicStyle ? ' <span class="badge">' + escapeHtml(space.graphicStyle) + "</span>" : "";
      const liveBadge = space.isLiveOnline ? ' <span class="badge" style="background:rgba(52,211,153,0.18);color:#6ee7b7">Live</span>' : "";

      card.innerHTML =
        "<div>" +
        "<h3>" + escapeHtml(space.title) + liveBadge + styleBadge + "</h3>" +
        '<div class="muted small">Owner: ' + escapeHtml(space.owner) + (isMinePublished ? " (You)" : "") + " &bull; " + (space.objects || []).length + " items</div>" +
        '<p class="muted" style="margin-top:8px">' + escapeHtml(space.description) + "</p>" +
        "</div>" +
        '<button class="btn ' + (isCurrent ? "btn-secondary" : "btn-primary") + '" data-visit-space="' + escapeHtml(effectiveTarget) + '">' +
        (isCurrent ? "Currently Inside" : "Visit in 3D") +
        "</button>" + (space.ownerId ? '<button class="btn btn-secondary" data-open-profile="' +
          escapeHtml(space.ownerId) + '">View profile</button>' : "");
      elSpacesGrid.appendChild(card);
    });
  }

  function renderSparkMessages() {
    elSparkMessages.innerHTML = "";
    state.sparkMessages.forEach(function (m) {
      const div = document.createElement("div");
      div.className = "msg " + (m.sender === "user" ? "msg-user" : "msg-spark");
      div.innerHTML = escapeHtml(m.text).replace(/\n/g, "<br>");
      elSparkMessages.appendChild(div);
    });
    elSparkMessages.scrollTop = elSparkMessages.scrollHeight;
  }

  function renderCyberPreviewBar() {
    const bar = document.getElementById("cyber-preview-bar");
    if (!bar) return;
    bar.classList.toggle("hidden", !(state.mode === "world" && state.currentSpaceId === "home"));

    const liveWalkBtn = document.getElementById("btn-cyber-live-walk");
    if (liveWalkBtn) {
      const walkOn = Boolean(state.cyberLiveWalk);
      liveWalkBtn.classList.toggle("active", walkOn);
      liveWalkBtn.textContent = "Animate Walk: " + (walkOn ? "ON" : "OFF");
    }

    const lightingBtn = document.getElementById("btn-cyber-lighting");
    if (lightingBtn) {
      lightingBtn.classList.toggle("active", state.graphicStyle === "cyber");
    }

    const visorBtn = document.getElementById("btn-preview-half-visor");
    if (visorBtn) {
      const visorOn = state.previewHalfVisor === true;
      visorBtn.classList.toggle("active", visorOn);
      visorBtn.textContent = "Half-Visor: " + (visorOn ? "ON" : "OFF");
    }

    const toggleBtn = document.getElementById("btn-toggle-cyber-preview");
    if (toggleBtn) {
      toggleBtn.textContent = state.showCyberPreview === false ? "Show Preview" : "Hide Preview";
    }

    const activeTry = state.cyberPreviewPlayerVariant || "";
    bar.querySelectorAll("[data-cyber-try]").forEach(function (btn) {
      btn.classList.toggle("active", (btn.dataset.cyberTry || "") === activeTry);
    });
  }

  function renderAll() {
    renderHeader();
    renderInspector();
    renderNearbyPrompt();
    renderCyberPreviewBar();
    renderFeed();
    renderSpacesDirectory();
    renderSparkMessages();
    if (state.mode === "world") {
      let renderStateObj = getRenderableState();
      if (onlinePostsCache.length > 0) {
        renderStateObj = Object.assign({}, renderStateObj, { posts: getCombinedPosts() });
      }
      sceneController.renderState(renderStateObj);
      sceneController.resize && sceneController.resize();
    }
    foundation?.sync();
    saveState();
  }

  function makeId(prefix) {
    return prefix + "-" + Math.random().toString(36).slice(2, 8);
  }

  function loadDemoPack(demoKey) {
    pushUndoSnapshot();
    state.currentSpaceId = "home";
    const space = getCurrentSpace();
    // Replace any previous demo-* objects cleanly while preserving user's own items
    space.objects = (space.objects || []).filter(function (o) {
      return !String(o.id || "").startsWith("demo-");
    });
    const pack = presets.createLogicDemoPack(demoKey);
    pack.objects.forEach(function (obj) {
      window.CognifyLogic.ensureObjectDefaults(obj);
      space.objects.push(obj);
    });
    state.selectedObjectId = pack.objects[0] ? pack.objects[0].id : null;
    state.mode = "world";
    sceneController.resetAvatarPosition && sceneController.resetAvatarPosition();
    syncLogicForCurrentSpace();
    renderAll();
    showWorldToast(pack.title + " loaded!");
    return pack;
  }

  function applySparkActions(actions) {
    if (!actions || actions.length === 0) return;

    const hasUndoOnly = actions.length === 1 && actions[0].type === "undo";
    if (!hasUndoOnly) {
      if (!isOwnerSpace()) state.currentSpaceId = "home";
      pushUndoSnapshot();
    }
    const space = getCurrentSpace();

    actions.forEach(function (act) {
      if (act.type === "undo") {
        performUndo();
        return;
      }
      if (act.type === "load_demo" && act.demoKey) {
        const pack = presets.createLogicDemoPack(act.demoKey);
        space.objects = (space.objects || []).filter(function (o) {
          return !String(o.id || "").startsWith("demo-");
        });
        pack.objects.forEach(function (obj) {
          window.CognifyLogic.ensureObjectDefaults(obj);
          space.objects.push(obj);
        });
        state.selectedObjectId = pack.objects[0] ? pack.objects[0].id : null;
      } else if (act.type === "set_style" && presets.GRAPHIC_STYLES[act.style]) {
        state.graphicStyle = act.style;
      } else if (act.type === "set_atmosphere" && presets.ATMOSPHERES[act.atmosphere]) {
        space.atmosphere = act.atmosphere;
      } else if (act.type === "clear_objects") {
        space.objects = [];
        state.selectedObjectId = null;
      } else if (act.type === "add_object" && act.object) {
        const obj = Object.assign({ id: makeId("obj"), rotation: 0, vars: { active: false }, logic: [] }, act.object);
        space.objects.push(obj);
        state.selectedObjectId = obj.id;
      } else if (act.type === "set_engine_power") {
        const target = (space.objects || []).find(function (o) {
          return o.id === act.targetObjectId;
        });
        if (target && window.CognifyLogic.isEngine(target)) {
          setEnginePower(target, act.on);
        }
      } else if (act.type === "add_logic_rule" && act.rule) {
        const target = (space.objects || []).find(function (o) {
          return o.id === act.targetObjectId;
        });
        if (target) {
          window.CognifyLogic.ensureObjectDefaults(target);
          const checked = window.CognifyLogic.validateRule(act.rule);
          if (checked.valid) {
            target.logic.push(checked.rule);
            state.selectedObjectId = target.id;
          }
        }
      } else if (act.type === "replace_scene") {
        if (act.title) space.title = act.title;
        if (act.atmosphere && presets.ATMOSPHERES[act.atmosphere]) space.atmosphere = act.atmosphere;
        if (act.style && presets.GRAPHIC_STYLES[act.style]) state.graphicStyle = act.style;
        space.objects = (act.objects || []).map(function (o) {
          return Object.assign({ id: makeId("obj"), rotation: 0, vars: { active: true }, logic: [] }, o);
        });
        state.selectedObjectId = null;
      }
    });

    state.mode = "world";
    syncLogicForCurrentSpace();
  }

  function performUndo() {
    const snap = state.undoStack.pop();
    if (!snap) return false;
    state.spaces[snap.spaceId] = snap.spaceSnapshot;
    state.graphicStyle = snap.graphicStyle;
    state.currentSpaceId = snap.spaceId;
    state.selectedObjectId = null;
    syncLogicForCurrentSpace();
    return true;
  }

  // Modal helpers
  let onCloseCrafterModal = null;

  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
    if (id === "modal-widget") {
      const host = document.getElementById("widget-sandbox-host");
      if (host) host.innerHTML = "";
    }
    if (id === "modal-crafter" && onCloseCrafterModal) {
      onCloseCrafterModal();
    }
  }

  function renderGuestbookEntries(entries) {
    const listEl = document.getElementById("guestbook-list");
    listEl.innerHTML = entries && entries.length
      ? ""
      : '<div class="muted">No notes yet—be the first to sign!</div>';
    (entries || []).forEach(function (entry) {
      const item = document.createElement("div");
      item.className = "guestbook-item";
      const canDel = Boolean(entry.id && currentUser && entry.authorId === currentUser.id);
      item.innerHTML =
        "<div><strong>" + escapeHtml(entry.author || "@visitor") + ":</strong> " + escapeHtml(entry.text || "") + "</div>" +
        (canDel
          ? '<button type="button" class="btn btn-ghost btn-sm" data-delete-gb="' + escapeHtml(entry.id) + '" style="padding:2px 6px;font-size:11px">Delete</button>'
          : "");
      listEl.appendChild(item);
    });
  }

  async function openGuestbookModal() {
    const localKey = state.currentSpaceId;
    const onlineKey = getOnlineSpaceId();
    const authorEl = document.getElementById("guestbook-author");
    const hintEl = document.getElementById("guestbook-account-hint");

    if (currentUser) {
      authorEl.value = currentUser.handle;
      authorEl.readOnly = true;
      if (hintEl) hintEl.textContent = "Commenting publicly as " + currentUser.handle + ".";
    } else {
      authorEl.readOnly = false;
      authorEl.value = authorEl.value || "@visitor";
      if (hintEl) {
        hintEl.textContent = portalStatus.online
          ? "Sign in (top-right) so your comments are saved online under your account."
          : "Local Guestbook mode.";
      }
    }

    renderGuestbookEntries(state.guestbooks[localKey] || []);
    openModal("modal-guestbook");

    if (portalStatus.online && portal) {
      try {
        const res = await portal.getSpaceComments(onlineKey);
        if (Array.isArray(res.comments)) {
          state.guestbooks[onlineKey] = res.comments;
          if (localKey === "home") state.guestbooks.home = res.comments;
          renderGuestbookEntries(res.comments);
        }
      } catch (_) {}
    }
  }

  function openWidgetModal(obj) {
    const tpl = presets.CUSTOM_WIDGET_TEMPLATES[obj.templateId] || presets.CUSTOM_WIDGET_TEMPLATES.synth;
    document.getElementById("widget-modal-title").textContent = obj.label || tpl.title;
    const host = document.getElementById("widget-sandbox-host");
    if (host) {
      host.innerHTML = "";
      const frame = document.createElement("iframe");
      frame.id = "widget-sandbox-frame";
      frame.className = "widget-iframe";
      frame.setAttribute("sandbox", "allow-scripts");
      frame.srcdoc = tpl.html;
      host.appendChild(frame);
    }
    openModal("modal-widget");
  }

  function triggerObjectInteraction(obj) {
    if (!obj) return;
    sceneController.triggerObjectPop && sceneController.triggerObjectPop(obj.id);
    const ranLogic = logicEngine.fireInteract(obj);
    const kind = getObjectInteraction(obj);

    if (kind === "feed") {
      state.mode = "feed";
      syncLogicForCurrentSpace();
      refreshOnlineFeed && refreshOnlineFeed();
      renderAll();
    } else if (kind === "guestbook") {
      openGuestbookModal();
    } else if (kind === "portal") {
      const target = obj.targetSpaceId || "maya-garden";
      visitSpaceById(target);
    } else if (kind === "widget") {
      openWidgetModal(obj);
    } else if (kind === "sit") {
      const sat = sceneController.sitOnObject && sceneController.sitOnObject(obj);
      showWorldToast(sat ? "Sitting on " + (obj.label || "seat") + " (press WASD to stand)" : "Stood back up!");
    } else if (kind === "bounce") {
      sceneController.triggerBounce && sceneController.triggerBounce();
      playChimeSound(330, 660);
      showWorldToast("Boing!");
    } else if (kind === "glow" && !ranLogic) {
      obj.isLit = obj.isLit === false;
      renderAll();
      showWorldToast((obj.label || "Light") + (obj.isLit ? " turned ON" : " turned OFF"));
    } else if (kind === "sound") {
      playChimeSound(523.25, 783.99);
      showWorldToast((obj.label || "Object") + " played a chime!");
    } else if (kind === "message") {
      showWorldToast(obj.greetingText || "Hello from " + (obj.label || "this creation") + "!");
    } else if (kind === "engine") {
      pushUndoSnapshot();
      setEnginePower(obj, "toggle");
      renderAll();
    } else if (kind === "drive") {
      const space = getCurrentSpace();
      pushUndoSnapshot();
      const res = window.CognifyLogic.driveVehicle(space, obj, 1.8);
      if (!res.ok) {
        state.undoStack.pop();
        showWorldToast(res.reason);
      } else {
        playChimeSound(220, 310);
        renderAll();
        showWorldToast(
          res.hitEdge
            ? (obj.label || "Car") + " reached the Space edge — Rotate to steer!"
            : "Drove " + (obj.label || "Car") + " forward (powered by " + res.engine.label + ")!"
        );
      }
    }
  }

  function interactWithSelectedObject() {
    const space = getCurrentSpace();
    const obj = (space.objects || []).find(function (o) {
      return o.id === state.selectedObjectId;
    });
    triggerObjectInteraction(obj);
  }

  async function handleSparkPrompt(text) {
    const trimmed = (text || "").trim();
    const btnSend = document.getElementById("btn-spark-send");
    if (!trimmed || btnSend.disabled) return;

    const requestedState = state;
    const requestedSpace = getCurrentSpace();
    const contextChanged = () => state !== requestedState || getCurrentSpace() !== requestedSpace;
    state.sparkMessages.push({ sender: "user", text: trimmed });
    renderSparkMessages();
    btnSend.disabled = true;
    btnSend.textContent = "...";

    try {
      const result = await window.CognifySpark.askSpark(
        trimmed,
        { currentSpace: requestedSpace, graphicStyle: state.graphicStyle, selectedObjectId: state.selectedObjectId },
        aiConfig
      );
      if (contextChanged()) return;

      const destructive = (result.actions || []).some(function (action) {
        return action.type === "replace_scene" || action.type === "clear_objects";
      });
      if (destructive && (!isOwnerSpace() || !window.confirm(
        "This Spark action can remove existing objects from your Home. Apply it?"
      ))) {
        state.sparkMessages.push({
          sender: "spark",
          text: isOwnerSpace() ? "I left your Home unchanged." : "Return to your Home to apply scene changes."
        });
        return;
      }

      applySparkActions(result.actions);
      state.sparkMessages.push({ sender: "spark", text: result.reply });
    } catch (_) {
      if (!contextChanged()) {
        state.sparkMessages.push({ sender: "spark", text: "I couldn't finish that request. Try again." });
      }
    } finally {
      btnSend.disabled = false;
      btnSend.textContent = "Build";
      if (state === requestedState) renderAll();
    }
  }

  function showProfile(id) {
    if (!profiles) return;
    state.mode = "profiles";
    syncLogicForCurrentSpace();
    renderAll();
    profiles.openPublic(id);
  }

  document.addEventListener("click", function (event) {
    const trigger = event.target.closest("[data-open-profile]");
    if (trigger) showProfile(trigger.dataset.openProfile);
  });

  // Event bindings
  document.querySelectorAll(".mode-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.mode = btn.dataset.mode;
      syncLogicForCurrentSpace();
      if (state.mode === "feed") refreshOnlineFeed();
      if (state.mode === "spaces") refreshOnlineSpaces();
      if (state.mode === "profiles") {
        profiles?.refresh();
        refreshOnlineFeed();
      }
      renderAll();
    });
  });

  elStyleSelect.addEventListener("change", function (e) {
    if (!isOwnerSpace()) {
      showWorldToast("Return to your own Space to change its style.");
      return;
    }
    pushUndoSnapshot();
    state.graphicStyle = e.target.value;
    renderAll();
  });

  document.getElementById("btn-return-home").addEventListener("click", function () {
    state.currentSpaceId = "home";
    state.selectedObjectId = null;
    nearbyInteractiveObject = null;
    state.mode = "world";
    sceneController.resetAvatarPosition && sceneController.resetAvatarPosition();
    syncLogicForCurrentSpace();
    renderAll();
  });

  document.getElementById("btn-undo").addEventListener("click", function () {
    if (performUndo()) renderAll();
  });

  document.getElementById("btn-reset-demo").addEventListener("click", function () {
    state = createInitialState();
    if (currentUser) {
      if (state !== sessionState) return false;
      state.spaces.home.owner = currentUser.handle;
      state.spaces.home.title = currentUser.handle + "'s Space";
      state.avatar.name = currentUser.handle;
    }
    sceneController.resetAvatarPosition && sceneController.resetAvatarPosition();
    syncLogicForCurrentSpace();
    renderAll();
  });

  // Quick HUD add buttons
  document.querySelectorAll("[data-quick]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const action = btn.dataset.quick;
      if (action === "add-feed") handleSparkPrompt("Add my social feed wall");
      if (action === "add-guestbook") handleSparkPrompt("Add a guestbook kiosk");
      if (action === "add-portal") handleSparkPrompt("Add a portal to Maya's Garden");
      if (action === "add-synth") handleSparkPrompt("Add an 8-pad synth mini-app");
    });
  });

  // Inspector controls
  document.getElementById("btn-close-inspector").addEventListener("click", function () {
    state.selectedObjectId = null;
    renderAll();
  });

  elBtnInteract.addEventListener("click", interactWithSelectedObject);

  function nudgeSelected(dx, dz, dRot) {
    if (!isOwnerSpace()) return;
    const space = getCurrentSpace();
    const obj = (space.objects || []).find(function (o) {
      return o.id === state.selectedObjectId;
    });
    if (!obj) return;
    pushUndoSnapshot();
    if (obj.attachedToId) {
      if (dx || dz) {
        const curOff = Array.isArray(obj.attachOffset) ? obj.attachOffset : [0, 0.72, 0.65];
        obj.attachOffset = [
          Number((curOff[0] + dx * 0.25).toFixed(2)),
          curOff[1],
          Number((curOff[2] + dz * 0.25).toFixed(2))
        ];
      }
      if (dRot) {
        obj.attachYaw = Number(((obj.attachYaw || 0) + dRot).toFixed(2));
      }
    } else {
      obj.x = Math.max(-9, Math.min(9, Number(((obj.x || 0) + dx).toFixed(1))));
      obj.z = Math.max(-9, Math.min(9, Number(((obj.z || 0) + dz).toFixed(1))));
      obj.rotation = Number(((obj.rotation || 0) + dRot).toFixed(2));
    }
    window.CognifyLogic.syncAttachments(space);
    renderAll();
  }

  document.getElementById("btn-move-left").addEventListener("click", function () { nudgeSelected(-0.8, 0, 0); });
  document.getElementById("btn-move-right").addEventListener("click", function () { nudgeSelected(0.8, 0, 0); });
  document.getElementById("btn-move-forward").addEventListener("click", function () { nudgeSelected(0, -0.8, 0); });
  document.getElementById("btn-move-back").addEventListener("click", function () { nudgeSelected(0, 0.8, 0); });
  document.getElementById("btn-rotate-object").addEventListener("click", function () { nudgeSelected(0, 0, Math.PI / 4); });

  if (elBtnTiltObject) {
    elBtnTiltObject.addEventListener("click", function () {
      if (!isOwnerSpace()) return;
      const space = getCurrentSpace();
      const obj = (space.objects || []).find(function (o) { return o.id === state.selectedObjectId; });
      if (!obj) return;
      pushUndoSnapshot();
      let next = Number(((obj.rotX || 0) + Math.PI / 4).toFixed(3));
      if (next > Math.PI + 0.05) next -= Math.PI * 2;
      obj.rotX = Math.abs(next) < 0.02 ? 0 : next;
      const deg = Math.round((obj.rotX * 180) / Math.PI);
      renderAll();
      showWorldToast((obj.label || "Object") + " Pitch Tilt: " + deg + "°");
    });
  }

  if (elBtnResetTilt) {
    elBtnResetTilt.addEventListener("click", function () {
      if (!isOwnerSpace()) return;
      const space = getCurrentSpace();
      const obj = (space.objects || []).find(function (o) { return o.id === state.selectedObjectId; });
      if (!obj) return;
      pushUndoSnapshot();
      obj.rotX = 0;
      obj.rotZ = 0;
      renderAll();
      showWorldToast('Reset tilt on "' + (obj.label || "Object") + '".');
    });
  }

  document.getElementById("btn-delete-object").addEventListener("click", function () {
    if (!isOwnerSpace()) return;
    const space = getCurrentSpace();
    pushUndoSnapshot();
    space.objects = space.objects.filter(function (o) {
      return o.id !== state.selectedObjectId;
    });
    window.CognifyLogic.syncAttachments(space);
    state.selectedObjectId = null;
    syncLogicForCurrentSpace();
    renderAll();
  });

  // Inspector role & engine attachment actions
  elBtnToggleRole.addEventListener("click", function () {
    if (!isOwnerSpace()) return;
    const space = getCurrentSpace();
    const obj = (space.objects || []).find(function (o) { return o.id === state.selectedObjectId; });
    if (!obj) return;
    pushUndoSnapshot();
    if (window.CognifyLogic.isEngine(obj)) {
      obj.role = "none";
      obj.attachedToId = null;
      obj.y = 0;
      if (obj.vars) delete obj.vars.engineOn;
      showWorldToast('Removed Engine role from "' + (obj.label || obj.type) + '".');
    } else {
      obj.role = "engine";
      window.CognifyLogic.ensureObjectDefaults(obj);
      showWorldToast('"' + (obj.label || obj.type) + '" is now set to Use as Engine!');
    }
    syncLogicForCurrentSpace();
    renderAll();
  });

  elBtnChassisEnginePower.addEventListener("click", function () {
    if (!isOwnerSpace()) return;
    const space = getCurrentSpace();
    const chassis = (space.objects || []).find(function (o) { return o.id === state.selectedObjectId; });
    const eng = chassis ? window.CognifyLogic.getAttachedEngine(space, chassis) : null;
    if (!eng) return;
    pushUndoSnapshot();
    setEnginePower(eng, "toggle");
    renderAll();
  });

  elBtnDetachEngine.addEventListener("click", function () {
    if (!isOwnerSpace()) return;
    const space = getCurrentSpace();
    const sel = (space.objects || []).find(function (o) { return o.id === state.selectedObjectId; });
    if (!sel) return;
    const item = sel.attachedToId ? sel : window.CognifyLogic.getAttachedEngine(space, sel);
    if (!item) return;
    const host = (space.objects || []).find(function (o) { return o.id === item.attachedToId; });
    pushUndoSnapshot();
    item.attachedToId = null;
    delete item.attachOffset;
    delete item.attachScale;
    delete item.attachYaw;
    item.y = 0;
    item.x = Math.min(9.0, Number((((host ? host.x : item.x) || 0) + 2.0).toFixed(1)));
    item.z = Number((((host ? host.z : item.z) || 0)).toFixed(1));
    state.selectedObjectId = item.id;
    syncLogicForCurrentSpace();
    renderAll();
    showWorldToast('Detached "' + (item.label || "Item") + '" from ' + (host ? host.label : "host") + ".");
  });

  let installTargetChassisId = null;
  elBtnInstallEngine.addEventListener("click", function () {
    const space = getCurrentSpace();
    const chassis = (space.objects || []).find(function (o) { return o.id === state.selectedObjectId; });
    if (!chassis || !chassis.hasEngineMount) return;
    installTargetChassisId = chassis.id;
    document.getElementById("install-chassis-name").textContent = chassis.label || "Car Chassis";

    const listEl = document.getElementById("install-engine-list");
    listEl.innerHTML = "";
    const engines = (space.objects || []).filter(function (o) {
      return o.id !== chassis.id && window.CognifyLogic.isEngine(o);
    });

    if (engines.length === 0) {
      listEl.innerHTML =
        '<div class="muted">No items with the <strong>Engine</strong> role found in this Space. Create or edit an item and choose <strong>Use as Engine</strong> first!</div>';
    } else {
      engines.forEach(function (eng) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "widget-pick-btn";
        const status = window.CognifyLogic.isEnginePowered(eng) ? "ON" : "OFF";
        const loc = eng.attachedToId ? " (currently in another chassis)" : " (ready to install)";
        btn.innerHTML =
          "<strong>" + escapeHtml(eng.label || eng.type) + " [" + status + "]</strong>" +
          "<span>Engine role" + escapeHtml(loc) + "</span>";
        btn.addEventListener("click", function () {
          pushUndoSnapshot();
          eng.attachedToId = chassis.id;
          window.CognifyLogic.syncAttachments(space);
          state.selectedObjectId = chassis.id;
          closeModal("modal-install-engine");
          syncLogicForCurrentSpace();
          renderAll();
          showWorldToast('Installed "' + (eng.label || "Engine") + '" into ' + (chassis.label || "Car Chassis") + "!");
        });
        listEl.appendChild(btn);
      });
    }
    openModal("modal-install-engine");
  });

  async function refreshOnlineSpaces() {
    if (!portalStatus.online || !portal) return;
    try {
      const res = await portal.listSpaces();
      if (Array.isArray(res.spaces)) {
        onlineSpacesCache = res.spaces;
        res.spaces.forEach(function (sp) {
          if (sp && sp.id) {
            state.spaces[sp.id] = sp;
          }
        });
        renderSpacesDirectory();
      }
    } catch (_) {}
  }

  async function refreshOnlineFeed() {
    if (!portalStatus.online || !portal) return;
    try {
      const res = await portal.listFeed();
      if (Array.isArray(res.posts)) {
        onlinePostsCache = res.posts;
        renderFeed();
        if (state.mode === "profiles") profiles?.refresh();
        if (state.mode === "world") {
          let renderStateObj = getRenderableState();
          if (onlinePostsCache.length > 0) {
            renderStateObj = Object.assign({}, renderStateObj, { posts: getCombinedPosts() });
          }
          sceneController.renderState(renderStateObj);
        }
      }
    } catch (_) {}
  }

  async function visitSpaceById(targetId) {
    if (!targetId) return;
    const visitId = ++visitRequestId;
    const visitState = state;
    const myOnlineId = currentUser ? "space-" + safeUserKey(currentUser.id) : null;
    if (myOnlineId && targetId === myOnlineId) {
      targetId = "home";
    }
    if (portalStatus.online && portal && String(targetId).startsWith("space-")) {
      try {
        const res = await portal.getSpace(targetId);
        if (state !== visitState || visitId !== visitRequestId) return;
        if (res && res.space) {
          state.spaces[targetId] = res.space;
        }
      } catch (_) {}
    }
    if (state !== visitState || visitId !== visitRequestId) return;
    if (!state.spaces[targetId]) {
      showWorldToast("Could not find that Space yet.");
      return;
    }
    state.currentSpaceId = targetId;
    state.selectedObjectId = null;
    nearbyInteractiveObject = null;
    state.mode = "world";
    sceneController.resetAvatarPosition && sceneController.resetAvatarPosition();
    syncLogicForCurrentSpace();
    renderAll();
    showWorldToast("Entered " + state.spaces[targetId].title);
    return true;
  }

  async function publishCurrentHomeSpace(customTitle, customDesc) {
    if (!portalStatus.online || !portal) {
      showWorldToast("Online publishing works when connected to Cognify Portal.");
      return null;
    }
    if (!currentUser) {
      openAccountModal("login");
      return null;
    }
    const home = state.spaces.home;
    if (customTitle) home.title = customTitle;
    if (customDesc !== undefined) home.description = customDesc;
    home.owner = currentUser.handle;
    saveState();

    const res = await portal.publishSpace({
      title: home.title || (currentUser.handle + "'s Space"),
      description: home.description || "Creator Space published on Cognify.",
      graphicStyle: state.graphicStyle,
      atmosphere: home.atmosphere || "daylight",
      floorTint: home.floorTint || null,
      avatar: state.avatar,
      objects: home.objects || []
    });
    if (res && res.space) {
      onlineSpacesCache = [res.space].concat(
        onlineSpacesCache.filter(function (s) { return s.id !== res.space.id; })
      );
      renderAll();
      showWorldToast("Published your Space live! Friends can now visit & comment.");
    }
    return res;
  }

  function setAuthTab(mode) {
    authModalMode = mode === "signup" ? "signup" : "login";
    document.getElementById("btn-auth-tab-login").classList.toggle("active", authModalMode === "login");
    document.getElementById("btn-auth-tab-signup").classList.toggle("active", authModalMode === "signup");
    document.getElementById("auth-handle-wrap").classList.toggle("hidden", authModalMode !== "signup");
    document.getElementById("btn-auth-submit").textContent = authModalMode === "signup" ? "Create Account" : "Log In";
    document.getElementById("account-auth-error").classList.add("hidden");
  }

  function renderAccountModalBody() {
    const authSec = document.getElementById("account-auth-section");
    const profSec = document.getElementById("account-profile-section");
    const badgeEl = document.getElementById("account-portal-badge");
    if (badgeEl) {
      badgeEl.textContent = portalStatus.online
        ? (portalStatus.mode === "local" ? "Local Test Portal" : "Live Portal")
        : "Offline";
    }
    if (currentUser) {
      authSec.classList.add("hidden");
      profSec.classList.remove("hidden");
      document.getElementById("account-signedin-handle").textContent = currentUser.handle;
      document.getElementById("account-signedin-email").textContent = currentUser.email || "";
      document.getElementById("account-space-title").value = state.spaces.home.title || (currentUser.handle + "'s Space");
      document.getElementById("account-space-desc").value = state.spaces.home.description || "";
      document.getElementById("account-profile-msg").textContent = "";
    } else {
      profSec.classList.add("hidden");
      authSec.classList.remove("hidden");
      setAuthTab(authModalMode);
    }
  }

  function openAccountModal(preferredMode) {
    if (preferredMode) authModalMode = preferredMode;
    renderAccountModalBody();
    openModal("modal-account");
  }

  async function applySessionUser(user, opts) {
    const options = opts || {};
    if (!document.getElementById("modal-crafter").classList.contains("hidden")) closeModal("modal-crafter");
    saveState();
    currentUser = user || null;
    const targetKey = getActiveStorageKey();
    const hadSavedLocal = Boolean(localStorage.getItem(targetKey));
    state = loadState(targetKey);
    foundation?.sync();
    const sessionState = state;
    profiles?.sync();

    if (currentUser) {
      if (!hadSavedLocal && !options.isNewSignup && portalStatus.online && portal) {
        try {
          const remote = await portal.getSpace("space-" + safeUserKey(currentUser.id));
          if (state !== sessionState) return false;
          if (remote && remote.space) {
            state.spaces.home.title = remote.space.title || state.spaces.home.title;
            state.spaces.home.description = remote.space.description || state.spaces.home.description;
            state.spaces.home.atmosphere = remote.space.atmosphere || "daylight";
            state.spaces.home.floorTint = remote.space.floorTint || null;
            if (Array.isArray(remote.space.objects)) state.spaces.home.objects = remote.space.objects;
            if (remote.space.graphicStyle) state.graphicStyle = remote.space.graphicStyle;
            if (remote.space.avatar) state.avatar = Object.assign({}, presets.DEFAULT_AVATAR, remote.space.avatar);
          }
        } catch (_) {}
      }
      if (state !== sessionState) return false;
      state.spaces.home.owner = currentUser.handle;
      if (!state.avatar.name || state.avatar.name === "@you") {
        state.avatar.name = currentUser.handle;
      }
      if (!hadSavedLocal && (!state.spaces.home.title || state.spaces.home.title === "My Starter Space")) {
        state.spaces.home.title = currentUser.handle + "'s Space";
      }
    }

    state.currentSpaceId = "home";
    state.selectedObjectId = null;
    nearbyInteractiveObject = null;
    sceneController.resetAvatarPosition && sceneController.resetAvatarPosition();
    syncLogicForCurrentSpace();
    await Promise.all([refreshOnlineSpaces(), refreshOnlineFeed()]);
    if (state !== sessionState) return false;
    renderAll();
    return true;
  }

  // Account & Publishing bindings
  document.getElementById("btn-open-account").addEventListener("click", function () {
    openAccountModal();
  });
  document.getElementById("btn-auth-tab-login").addEventListener("click", function () { setAuthTab("login"); });
  document.getElementById("btn-auth-tab-signup").addEventListener("click", function () { setAuthTab("signup"); });

  document.getElementById("btn-auth-submit").addEventListener("click", async function () {
    const email = document.getElementById("auth-email").value.trim();
    const password = document.getElementById("auth-password").value;
    const handle = document.getElementById("auth-handle").value.trim();
    const errEl = document.getElementById("account-auth-error");
    const submitBtn = document.getElementById("btn-auth-submit");
    errEl.classList.add("hidden");

    if (!portalStatus.online || !portal) {
      errEl.textContent = "Online account server not reachable here.";
      errEl.classList.remove("hidden");
      return;
    }

    submitBtn.disabled = true;
    try {
      let res;
      if (authModalMode === "signup") {
        res = await portal.signup(email, password, handle);
        if (res.needsConfirmation) {
          errEl.style.background = "rgba(52,211,153,0.16)";
          errEl.style.borderColor = "rgba(52,211,153,0.45)";
          errEl.style.color = "#a7f3d0";
          errEl.textContent = res.message || "Check your email to confirm, then log in.";
          errEl.classList.remove("hidden");
          setAuthTab("login");
          return;
        }
      } else {
        res = await portal.login(email, password);
      }
      if (res && res.user) {
        if (!await applySessionUser(res.user, { isNewSignup: authModalMode === "signup" })) return;
        closeModal("modal-account");
        showWorldToast("Signed in as " + res.user.handle + "!");
      }
    } catch (err) {
      errEl.style.background = "";
      errEl.style.borderColor = "";
      errEl.style.color = "";
      errEl.textContent = err.message || "Authentication failed.";
      errEl.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
    }
  });

  ["auth-handle", "auth-email", "auth-password"].forEach(function (id) {
    const inputEl = document.getElementById(id);
    if (inputEl) {
      inputEl.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          document.getElementById("btn-auth-submit").click();
        }
      });
    }
  });

  document.getElementById("btn-logout-account").addEventListener("click", async function () {
    try {
      if (portalStatus.online && portal) await portal.logout();
    } catch (_) {}
    if (!await applySessionUser(null)) return;
    closeModal("modal-account");
    showWorldToast("Logged out cleanly.");
  });

  document.getElementById("btn-account-publish").addEventListener("click", async function () {
    const title = document.getElementById("account-space-title").value.trim();
    const desc = document.getElementById("account-space-desc").value.trim();
    const msgEl = document.getElementById("account-profile-msg");
    msgEl.textContent = "Publishing Space...";
    try {
      await publishCurrentHomeSpace(title, desc);
      msgEl.textContent = "Published live! Your Space is now visible in Visit Spaces.";
    } catch (err) {
      msgEl.textContent = err.message || "Failed to publish Space.";
    }
  });

  if (elBtnPublishOnline) {
    elBtnPublishOnline.addEventListener("click", function () {
      publishCurrentHomeSpace();
    });
  }

  document.getElementById("btn-refresh-spaces").addEventListener("click", function () {
    refreshOnlineSpaces().then(function () {
      showWorldToast("Refreshed online Spaces!");
    });
  });

  // Classic Social Feed actions
  document.getElementById("btn-publish-post").addEventListener("click", async function () {
    const input = document.getElementById("post-input");
    const tag = document.getElementById("post-tag").value;
    const text = input.value.trim();
    if (!text) return;

    if (portalStatus.online && portal) {
      if (!currentUser) {
        openAccountModal("login");
        showWorldToast("Please sign in to post updates others can see.");
        return;
      }
      try {
        await portal.createFeedPost(text, tag);
        input.value = "";
        await refreshOnlineFeed();
        showWorldToast("Posted update as " + currentUser.handle + "!");
      } catch (err) {
        showWorldToast(err.message || "Could not publish post.");
      }
      return;
    }

    state.posts.unshift({
      id: makeId("post"),
      author: currentUser ? currentUser.handle : "@you",
      tag: tag,
      text: text,
      likes: 0,
      createdAt: "Just now"
    });
    input.value = "";
    renderAll();
  });

  elFeedList.addEventListener("click", async function (e) {
    const visitBtn = e.target.closest("[data-visit-space]");
    if (visitBtn) {
      visitSpaceById(visitBtn.dataset.visitSpace);
      return;
    }

    const delPostBtn = e.target.closest("[data-delete-post]");
    if (delPostBtn && portalStatus.online && portal && currentUser) {
      try {
        await portal.deleteFeedPost(delPostBtn.dataset.deletePost);
        await refreshOnlineFeed();
      } catch (err) {
        showWorldToast(err.message || "Could not delete post.");
      }
      return;
    }

    const delCommentBtn = e.target.closest("[data-delete-feed-comment]");
    if (delCommentBtn && portalStatus.online && portal && currentUser) {
      const parts = String(delCommentBtn.dataset.deleteFeedComment || "").split("::");
      if (parts.length === 2) {
        try {
          await portal.deleteFeedComment(parts[0], parts[1]);
          await refreshOnlineFeed();
        } catch (err) {
          showWorldToast(err.message || "Could not delete comment.");
        }
      }
      return;
    }

    const btn = e.target.closest("[data-like-post]");
    if (!btn) return;
    const postId = btn.dataset.likePost;
    const isOnlinePost = String(postId).startsWith("post-") && onlinePostsCache.some(function (p) { return p.id === postId; });
    if (isOnlinePost && portalStatus.online && portal) {
      if (!currentUser) {
        openAccountModal("login");
        showWorldToast("Sign in to like posts!");
        return;
      }
      try {
        await portal.toggleFeedLike(postId);
        await refreshOnlineFeed();
      } catch (err) {
        showWorldToast(err.message || "Could not like post.");
      }
      return;
    }
    const post = state.posts.find(function (p) {
      return p.id === postId;
    });
    if (post) {
      post.likes += 1;
      renderAll();
    }
  });

  elFeedList.addEventListener("submit", async function (e) {
    const form = e.target.closest("[data-feed-comment-form]");
    if (!form) return;
    e.preventDefault();
    if (!portalStatus.online || !portal) return;
    if (!currentUser) {
      openAccountModal("login");
      showWorldToast("Please sign in first to comment on posts.");
      return;
    }
    const input = form.querySelector("input");
    const text = input ? input.value.trim() : "";
    if (!text) return;
    try {
      await portal.addFeedComment(form.dataset.feedCommentForm, text);
      if (input) input.value = "";
      await refreshOnlineFeed();
    } catch (err) {
      showWorldToast(err.message || "Could not add comment.");
    }
  });

  // Visit Spaces Directory
  elSpacesGrid.addEventListener("click", function (e) {
    const btn = e.target.closest("[data-visit-space]");
    if (!btn) return;
    visitSpaceById(btn.dataset.visitSpace);
  });

  // Spark chat & chips
  document.getElementById("spark-form").addEventListener("submit", function (e) {
    e.preventDefault();
    const input = document.getElementById("spark-input");
    const text = input.value;
    input.value = "";
    handleSparkPrompt(text);
  });

  document.getElementById("spark-suggestions").addEventListener("click", function (e) {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    handleSparkPrompt(chip.dataset.prompt);
  });

  // Guestbook modal (online shared comments + local fallback)
  document.getElementById("guestbook-list").addEventListener("click", async function (e) {
    const delBtn = e.target.closest("[data-delete-gb]");
    if (!delBtn || !portalStatus.online || !portal || !currentUser) return;
    const onlineKey = getOnlineSpaceId();
    try {
      await portal.deleteSpaceComment(onlineKey, delBtn.dataset.deleteGb);
      await openGuestbookModal();
    } catch (err) {
      showWorldToast(err.message || "Could not delete comment.");
    }
  });

  document.getElementById("btn-sign-guestbook").addEventListener("click", async function () {
    const noteEl = document.getElementById("guestbook-note");
    const text = noteEl.value.trim();
    if (!text) return;

    if (portalStatus.online && portal) {
      if (!currentUser) {
        closeModal("modal-guestbook");
        openAccountModal("login");
        showWorldToast("Sign in first so other testers can see your comment!");
        return;
      }
      const onlineKey = getOnlineSpaceId();
      try {
        await portal.addSpaceComment(onlineKey, text);
        noteEl.value = "";
        await openGuestbookModal();
        showWorldToast("Saved comment as " + currentUser.handle + "!");
      } catch (err) {
        showWorldToast(err.message || "Could not post comment.");
      }
      return;
    }

    const author = document.getElementById("guestbook-author").value.trim() || "@visitor";
    if (!state.guestbooks[state.currentSpaceId]) state.guestbooks[state.currentSpaceId] = [];
    state.guestbooks[state.currentSpaceId].push({ author: author, text: text });
    noteEl.value = "";
    openGuestbookModal();
    saveState();
  });

  // BYO-AI Settings modal
  const elProviderSelect = document.getElementById("ai-provider-select");
  const elExtFields = document.getElementById("ai-external-fields");
  const elKeyWrap = document.getElementById("ai-key-wrap");
  const elEndpointWrap = document.getElementById("ai-endpoint-wrap");
  const elModelInput = document.getElementById("ai-model-name");
  const elServerStatusBox = document.getElementById("ai-server-status-box");

  async function refreshServerSparkStatus() {
    if (elProviderSelect.value !== "server_openai") {
      elServerStatusBox.classList.add("hidden");
      return;
    }
    elServerStatusBox.textContent = "Checking local server OpenAI key status...";
    elServerStatusBox.classList.remove("hidden");
    try {
      const res = await fetch("/api/spark/status", { cache: "no-store" });
      const data = await res.json();
      if (data.serverKeyConfigured) {
        elServerStatusBox.style.background = "rgba(52, 211, 153, 0.14)";
        elServerStatusBox.style.borderColor = "rgba(52, 211, 153, 0.45)";
        elServerStatusBox.style.color = "#a7f3d0";
        elServerStatusBox.innerHTML =
          "<strong>Server Key Ready:</strong> Your local server detected <code>OPENAI_API_KEY</code>. Requests go from your local server to OpenAI (never stored in the browser).";
      } else {
        elServerStatusBox.style.background = "rgba(251, 191, 36, 0.14)";
        elServerStatusBox.style.borderColor = "rgba(251, 191, 36, 0.45)";
        elServerStatusBox.style.color = "#fde68a";
        elServerStatusBox.innerHTML =
          "<strong>No Server Key Detected Yet:</strong> Double-click <code>Set-OpenAI-Key.bat</code> in your <code>cognify</code> folder to save your key privately to your Windows environment, then click Save.";
      }
    } catch (_) {
      elServerStatusBox.textContent = "Could not reach /api/spark/status on the local server.";
    }
  }

  function syncAiSettingsForm() {
    const provider = elProviderSelect.value;
    elExtFields.classList.toggle("hidden", provider === "builtin");
    elKeyWrap.classList.toggle("hidden", provider === "ollama" || provider === "server_openai");
    elEndpointWrap.classList.toggle("hidden", provider !== "ollama");
    if (!elModelInput.value) {
      if (provider === "server_openai") elModelInput.placeholder = "gpt-4o-mini";
      if (provider === "openrouter") elModelInput.placeholder = "google/gemini-2.0-flash-exp:free";
      if (provider === "gemini") elModelInput.placeholder = "gemini-2.0-flash";
      if (provider === "ollama") elModelInput.placeholder = "llama3.2";
    }
    refreshServerSparkStatus();
  }

  document.getElementById("btn-ai-settings").addEventListener("click", function () {
    elProviderSelect.value = aiConfig.provider || "builtin";
    document.getElementById("ai-api-key").value = aiConfig.apiKey || "";
    elModelInput.value = aiConfig.model || "";
    document.getElementById("ai-endpoint-url").value =
      aiConfig.endpointUrl || "http://localhost:11434/v1/chat/completions";
    syncAiSettingsForm();
    openModal("modal-ai-settings");
  });

  elProviderSelect.addEventListener("change", function () {
    elModelInput.value = "";
    syncAiSettingsForm();
  });

  document.getElementById("btn-save-ai-settings").addEventListener("click", function () {
    const provider = elProviderSelect.value;
    const keepBrowserKey = provider === "openrouter" || provider === "gemini";
    aiConfig = {
      provider: provider,
      apiKey: keepBrowserKey ? document.getElementById("ai-api-key").value.trim() : "",
      model: elModelInput.value.trim(),
      endpointUrl: document.getElementById("ai-endpoint-url").value.trim()
    };
    saveAiConfig();
    closeModal("modal-ai-settings");
    renderHeader();
  });

  // Close modal buttons & backdrop click
  document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      closeModal(btn.dataset.closeModal);
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach(function (backdrop) {
    backdrop.addEventListener("click", function (e) {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  // --- Free Creator Toolkit Handlers ---
  function findFreePlacePosition() {
    const objs = getCurrentSpace().objects || [];
    for (let i = 0; i < 12; i++) {
      const x = Number((Math.cos(i * 0.9) * (1.8 + i * 0.55)).toFixed(1));
      const z = Number((Math.sin(i * 0.9) * (1.8 + i * 0.55)).toFixed(1));
      const clash = objs.some(function (o) {
        return Math.hypot((o.x || 0) - x, (o.z || 0) - z) < 2.0;
      });
      if (!clash) return { x: x, z: z };
    }
    return { x: 0, z: 0 };
  }

  function dropObjectIntoSpace(objSpec, sparkNote) {
    pushUndoSnapshot();
    if (!isOwnerSpace()) state.currentSpaceId = "home";
    const space = getCurrentSpace();
    const spot = findFreePlacePosition();
    const placed = Object.assign({ id: makeId("obj"), x: spot.x, y: 0, z: spot.z, rotation: 0, vars: { active: false }, logic: [] }, objSpec);
    window.CognifyLogic.ensureObjectDefaults(placed);
    space.objects.push(placed);
    state.selectedObjectId = placed.id;
    state.mode = "world";
    if (sparkNote) {
      state.sparkMessages.push({ sender: "spark", text: sparkNote });
    }
    syncLogicForCurrentSpace();
    renderAll();
    sceneController.triggerObjectPop && sceneController.triggerObjectPop(placed.id);
  }

  // 1. Object Generator (Prompt + Theme, supports creating & editing Spark/existing items)
  let editingGeneratorObjectId = null;
  // The Phase 8 cohort can hide standalone creation while retaining editing and shared generator consumers.
  const legacyCreateEnabled = new URLSearchParams(window.location.search).get("phase8LegacyCreate") !== "off";
  const legacyCreateButton = document.getElementById("btn-open-generator");
  legacyCreateButton.classList.toggle("hidden", !legacyCreateEnabled);
  document.getElementById("btn-gen-drop").classList.toggle("hidden", !legacyCreateEnabled);

  function openObjectGenerator(objToEdit) {
    const elBanner = document.getElementById("gen-edit-banner");
    const elUpdateBtn = document.getElementById("btn-gen-update");
    const elDropBtn = document.getElementById("btn-gen-drop");
    const elTitle = document.getElementById("gen-modal-title");

    if (objToEdit) {
      editingGeneratorObjectId = objToEdit.id;
      elTitle.innerHTML = 'Edit in Object Generator <span class="badge">Free Tool</span>';
      elBanner.textContent = 'Editing "' + (objToEdit.label || objToEdit.type) + '" in place (keeps position & Logic rules).';
      elBanner.classList.remove("hidden");
      elUpdateBtn.classList.remove("hidden");
      elDropBtn.textContent = "Save as New Copy";
      document.getElementById("gen-prompt").value = objToEdit.genPrompt || objToEdit.label || objToEdit.type;
      document.getElementById("gen-theme").value = objToEdit.theme || "cozy";
      document.getElementById("gen-color").value = /^#[0-9a-fA-F]{6}$/.test(objToEdit.color || "") ? objToEdit.color : "#6c8cff";
      const inter = objToEdit.interaction || "none";
      document.getElementById("gen-interaction").value = inter;
      document.getElementById("gen-message-wrap").classList.toggle("hidden", inter !== "message");
      document.getElementById("gen-role").value = objToEdit.role || "none";
      if (objToEdit.greetingText) document.getElementById("gen-message").value = objToEdit.greetingText;
    } else {
      editingGeneratorObjectId = null;
      elTitle.innerHTML = 'Object Generator <span class="badge">Free Tool</span>';
      elBanner.classList.add("hidden");
      elUpdateBtn.classList.add("hidden");
      elDropBtn.textContent = "Generate New into Space";
      document.getElementById("gen-role").value = "none";
      const styleToTheme = { voxel: "cozy", cozy: "cozy", cyber: "cyber", minimal: "minimal" };
      document.getElementById("gen-theme").value = styleToTheme[state.graphicStyle] || "cozy";
    }
    openModal("modal-generator");
  }

  legacyCreateButton.addEventListener("click", function () {
    if (legacyCreateEnabled) openObjectGenerator(null);
  });

  elBtnEditInGen.addEventListener("click", function () {
    const space = getCurrentSpace();
    const obj = (space.objects || []).find(function (o) { return o.id === state.selectedObjectId; });
    if (!obj) return;
    openObjectGenerator(obj);
  });

  document.getElementById("gen-example-chips").addEventListener("click", function (e) {
    const chip = e.target.closest("[data-gen-sample]");
    if (!chip) return;
    document.getElementById("gen-prompt").value = chip.dataset.genSample;
  });

  document.getElementById("gen-interaction").addEventListener("change", function (e) {
    document.getElementById("gen-message-wrap").classList.toggle("hidden", e.target.value !== "message");
  });

  function buildFromGeneratorInputs() {
    const prompt = document.getElementById("gen-prompt").value.trim() || "Mystery Sculpture";
    const theme = document.getElementById("gen-theme").value;
    const color = document.getElementById("gen-color").value;
    const interaction = document.getElementById("gen-interaction").value;
    const greetingText = document.getElementById("gen-message").value.trim();
    const role = document.getElementById("gen-role").value;
    const bp = window.CognifyGenerator.generateObjectBlueprint(prompt, theme, color, state.graphicStyle);
    if (role && role !== "none") {
      bp.role = role;
    }
    if (interaction && interaction !== "none") {
      bp.interaction = interaction;
      if (interaction === "glow") bp.isLit = true;
      if (interaction === "message" && greetingText) bp.greetingText = greetingText;
    }
    return bp;
  }

  document.getElementById("btn-gen-update").addEventListener("click", function () {
    if (!editingGeneratorObjectId || !isOwnerSpace()) return;
    const space = getCurrentSpace();
    const existing = (space.objects || []).find(function (o) { return o.id === editingGeneratorObjectId; });
    if (!existing) return;
    const bp = buildFromGeneratorInputs();
    pushUndoSnapshot();
    existing.type = "generated";
    existing.label = bp.label;
    existing.genPrompt = bp.genPrompt;
    existing.theme = bp.theme;
    existing.color = bp.color;
    existing.parts = bp.parts;
    existing.role = bp.role || "none";
    existing.interaction = bp.interaction || "none";
    if (bp.hasEngineMount) {
      existing.hasEngineMount = true;
      existing.canDrive = true;
      existing.mountOffset = bp.mountOffset;
    }
    window.CognifyLogic.ensureObjectDefaults(existing);
    if (bp.isLit !== undefined) existing.isLit = bp.isLit;
    if (bp.greetingText) existing.greetingText = bp.greetingText;
    else delete existing.greetingText;
    closeModal("modal-generator");
    syncLogicForCurrentSpace();
    renderAll();
    showWorldToast('Updated "' + existing.label + '" in place!');
  });

  document.getElementById("btn-gen-drop").addEventListener("click", function () {
    if (!legacyCreateEnabled) return;
    const bp = buildFromGeneratorInputs();
    closeModal("modal-generator");
    dropObjectIntoSpace(
      bp,
      'Generated "' + bp.label + '" and placed it into your Space! Select it to move, rotate, or click Edit in Gen.'
    );
  });

  function makeEmptyDraftRule() {
    return {
      id: null,
      name: "Custom Behavior",
      enabled: true,
      trigger: { type: "interact", signalName: "activate", intervalSec: 5, varName: "active" },
      condition: { type: "none", varName: "active", value: "true", signalName: "activate" },
      actions: [{ type: "display_message", targetId: "self", text: "Hello from Cognify!" }]
    };
  }

  function getCraftBehaviorPreset(presetKey) {
    const base = makeEmptyDraftRule();
    if (presetKey === "toggle_light") {
      base.name = "Toggle Light on Click";
      base.trigger = { type: "interact", signalName: "activate", intervalSec: 5, varName: "active" };
      base.actions = [{ type: "toggle_light", targetId: "self", mode: "toggle" }];
    } else if (presetKey === "show_message") {
      base.name = "Show Message on Click";
      base.trigger = { type: "interact", signalName: "activate", intervalSec: 5, varName: "active" };
      base.actions = [{ type: "display_message", targetId: "self", text: "Hello from Cognify!" }];
    } else if (presetKey === "change_color") {
      base.name = "Change Color on Click";
      base.trigger = { type: "interact", signalName: "activate", intervalSec: 5, varName: "active" };
      base.actions = [{ type: "color", targetId: "self", color: "#38bdf8" }];
    } else if (presetKey === "prox_light") {
      base.name = "Auto Light Nearby";
      base.trigger = { type: "proximity_enter", signalName: "activate", intervalSec: 5, varName: "active" };
      base.actions = [{ type: "toggle_light", targetId: "self", mode: "on" }];
    } else if (presetKey === "timer_color") {
      base.name = "Color Pulse Timer";
      base.trigger = { type: "timer", signalName: "activate", intervalSec: 5, varName: "active" };
      base.actions = [{ type: "color", targetId: "self", color: "#f472b6" }];
    }
    return base;
  }

  function hasSelfToggleLightRule(rules) {
    return Array.isArray(rules) && rules.some(function (r) {
      return r && r.enabled !== false && Array.isArray(r.actions) && r.actions.some(function (a) {
        return a && a.type === "toggle_light" && (!a.targetId || a.targetId === "self");
      });
    });
  }

  function summarizeRule(rule) {
    const trig = rule.trigger || {};
    const cond = rule.condition || { type: "none" };
    const trigText =
      trig.type === "signal"
        ? 'signal "' + (trig.signalName || "") + '"'
        : trig.type === "timer"
        ? "every " + (trig.intervalSec || 5) + "s"
        : trig.type;
    const condText = cond.type && cond.type !== "none" ? " | IF " + cond.type : "";
    const actText = (rule.actions || []).map(function (a) { return a.type; }).join(", ");
    return "WHEN " + trigText + condText + " -> THEN " + actText;
  }

  function buildTargetSelect(selectedTargetId) {
    const sel = document.createElement("select");
    sel.className = "select-input";
    const baseOpts = [
      { id: "self", label: "This Object (self)" },
      { id: "all_lights", label: "All Lights in Space" },
      { id: "all_objects", label: "All Objects in Space" }
    ];
    baseOpts.forEach(function (o) {
      const opt = document.createElement("option");
      opt.value = o.id;
      opt.textContent = o.label;
      sel.appendChild(opt);
    });
    (getCurrentSpace().objects || []).forEach(function (o) {
      const opt = document.createElement("option");
      opt.value = o.id;
      opt.textContent = (o.label || o.type) + " [" + o.id + "]";
      sel.appendChild(opt);
    });
    sel.value = selectedTargetId || "self";
    return sel;
  }

  function populateRuleTypeSelects(triggerSel, condSel) {
    triggerSel.innerHTML = "";
    window.CognifyLogic.TRIGGER_DEFS.forEach(function (t) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.label;
      triggerSel.appendChild(opt);
    });

    condSel.innerHTML = "";
    window.CognifyLogic.CONDITION_DEFS.forEach(function (c) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.label;
      condSel.appendChild(opt);
    });
  }

  function renderRulesListInto(listEl, rules, editingRuleId, emptyHtml) {
    listEl.innerHTML = "";
    if (!rules || rules.length === 0) {
      listEl.innerHTML = emptyHtml;
      return;
    }
    rules.forEach(function (rule) {
      const card = document.createElement("div");
      card.className = "logic-rule-card" + (editingRuleId === rule.id ? " editing" : "");
      card.innerHTML =
        '<div class="logic-rule-top">' +
        '<label style="display:flex;align-items:center;gap:6px;font-weight:600;cursor:pointer">' +
        '<input type="checkbox" data-toggle-rule="' + escapeHtml(rule.id) + '" ' + (rule.enabled !== false ? "checked" : "") + ' />' +
        "<span>" + escapeHtml(rule.name) + "</span>" +
        "</label>" +
        '<div style="display:flex;gap:4px">' +
        '<button type="button" class="btn btn-secondary btn-sm" data-test-rule="' + escapeHtml(rule.id) + '">Test</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-edit-rule="' + escapeHtml(rule.id) + '">Edit</button>' +
        '<button type="button" class="btn btn-danger btn-sm" data-del-rule="' + escapeHtml(rule.id) + '">Del</button>' +
        "</div>" +
        "</div>" +
        '<div class="logic-rule-summary">' + escapeHtml(summarizeRule(rule)) + "</div>";
      listEl.appendChild(card);
    });
  }

  function renderRuleEditorControls(els, draft, options) {
    const opts = options || {};
    const markDirty = function (shouldRerender) {
      if (opts.onDirty) opts.onDirty();
      if (shouldRerender && opts.onRerender) opts.onRerender();
    };

    els.titleEl.textContent = opts.isEditing
      ? (opts.editingTitle || "Edit Behavior")
      : (opts.newTitle || "Create New Behavior");
    els.nameInput.value = draft.name || "Custom Behavior";
    els.triggerTypeEl.value = draft.trigger.type || "interact";
    els.condTypeEl.value = (draft.condition && draft.condition.type) || "none";
    els.errorEl.classList.add("hidden");

    // Trigger params (scoped querySelector keeps multiple editor mounts conflict-free)
    els.triggerParamsEl.innerHTML = "";
    if (draft.trigger.type === "signal") {
      els.triggerParamsEl.innerHTML =
        '<label class="field-label">Signal Name<input type="text" class="text-input full" value="' + escapeHtml(draft.trigger.signalName || "activate") + '"></label>';
      els.triggerParamsEl.querySelector("input").addEventListener("input", function (e) {
        draft.trigger.signalName = e.target.value;
        markDirty(false);
      });
    } else if (draft.trigger.type === "timer") {
      els.triggerParamsEl.innerHTML =
        '<label class="field-label">Every (Seconds)<input type="number" min="0.5" max="3600" step="0.5" class="text-input full" value="' + (draft.trigger.intervalSec || 5) + '"></label>';
      els.triggerParamsEl.querySelector("input").addEventListener("input", function (e) {
        draft.trigger.intervalSec = Number(e.target.value);
        markDirty(false);
      });
    } else if (draft.trigger.type === "var_change") {
      els.triggerParamsEl.innerHTML =
        '<label class="field-label">Variable Name (optional)<input type="text" class="text-input full" value="' + escapeHtml(draft.trigger.varName || "") + '"></label>';
      els.triggerParamsEl.querySelector("input").addEventListener("input", function (e) {
        draft.trigger.varName = e.target.value;
        markDirty(false);
      });
    }

    // Condition params
    els.condParamsEl.innerHTML = "";
    const ct = draft.condition.type;
    if (ct === "var_equals" || ct === "var_gt" || ct === "var_lt") {
      els.condParamsEl.innerHTML =
        '<label class="field-label">Variable<input type="text" class="text-input full" value="' + escapeHtml(draft.condition.varName || "active") + '"></label>' +
        '<label class="field-label">Value<input type="text" class="text-input full" value="' + escapeHtml(String(draft.condition.value !== undefined ? draft.condition.value : "true")) + '"></label>';
      const inputs = els.condParamsEl.querySelectorAll("input");
      inputs[0].addEventListener("input", function (e) { draft.condition.varName = e.target.value; markDirty(false); });
      inputs[1].addEventListener("input", function (e) { draft.condition.value = e.target.value; markDirty(false); });
    } else if (ct === "received_signal") {
      els.condParamsEl.innerHTML =
        '<label class="field-label">Signal Name<input type="text" class="text-input full" value="' + escapeHtml(draft.condition.signalName || "activate") + '"></label>';
      els.condParamsEl.querySelector("input").addEventListener("input", function (e) {
        draft.condition.signalName = e.target.value;
        markDirty(false);
      });
    } else if (ct === "engine_powered" || ct === "engine_unpowered") {
      const engSelect = document.createElement("select");
      engSelect.className = "select-input full";
      [
        { id: "self", label: "This / Attached Engine" },
        { id: "attached_engine", label: "Installed Engine in This Item" }
      ].forEach(function (o) {
        const opt = document.createElement("option");
        opt.value = o.id;
        opt.textContent = o.label;
        engSelect.appendChild(opt);
      });
      (getCurrentSpace().objects || []).forEach(function (o) {
        if (!window.CognifyLogic.isEngine(o)) return;
        const opt = document.createElement("option");
        opt.value = o.id;
        opt.textContent = "Engine: " + (o.label || o.type) + " [" + o.id + "]";
        engSelect.appendChild(opt);
      });
      engSelect.value = draft.condition.targetId || "self";
      engSelect.addEventListener("change", function (e) {
        draft.condition.targetId = e.target.value;
        markDirty(false);
      });
      const wrap = document.createElement("label");
      wrap.className = "field-label";
      wrap.textContent = "Engine Source";
      wrap.appendChild(engSelect);
      els.condParamsEl.appendChild(wrap);
    }

    // Actions list
    els.actionsListEl.innerHTML = "";
    draft.actions.forEach(function (act, idx) {
      const row = document.createElement("div");
      row.className = "logic-action-row";

      const head = document.createElement("div");
      head.className = "logic-action-head";

      const typeSel = document.createElement("select");
      typeSel.className = "select-input";
      window.CognifyLogic.ACTION_DEFS.forEach(function (ad) {
        const opt = document.createElement("option");
        opt.value = ad.id;
        opt.textContent = ad.label;
        typeSel.appendChild(opt);
      });
      typeSel.value = act.type;
      typeSel.addEventListener("change", function (e) {
        draft.actions[idx] = { type: e.target.value, targetId: act.targetId || "self" };
        markDirty(true);
      });

      const targetSel = buildTargetSelect(act.targetId);
      targetSel.addEventListener("change", function (e) {
        act.targetId = e.target.value;
        markDirty(false);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "icon-close";
      delBtn.innerHTML = "&times;";
      delBtn.title = "Remove action";
      delBtn.addEventListener("click", function () {
        if (draft.actions.length <= 1) return;
        draft.actions.splice(idx, 1);
        markDirty(true);
      });

      head.appendChild(typeSel);
      if (act.type !== "wait") head.appendChild(targetSel);
      head.appendChild(delBtn);
      row.appendChild(head);

      const params = document.createElement("div");
      params.className = "logic-params";
      if (act.type === "send_signal") {
        params.innerHTML = '<input type="text" class="text-input" placeholder="Signal name" value="' + escapeHtml(act.signalName || "activate") + '">';
        params.querySelector("input").addEventListener("input", function (e) { act.signalName = e.target.value; markDirty(false); });
      } else if (act.type === "move") {
        params.innerHTML =
          '<select class="select-input"><option value="offset">Move By (Offset)</option><option value="absolute">Move To (Exact)</option></select>' +
          '<div style="display:flex;gap:4px">' +
          '<input type="number" step="0.5" class="text-input" style="width:33%" title="X" value="' + (act.mode === "absolute" ? (act.x || 0) : (act.dx || 0)) + '">' +
          '<input type="number" step="0.5" class="text-input" style="width:33%" title="Y" value="' + (act.mode === "absolute" ? (act.y || 0) : (act.dy || 0)) + '">' +
          '<input type="number" step="0.5" class="text-input" style="width:33%" title="Z" value="' + (act.mode === "absolute" ? (act.z || 0) : (act.dz || 0)) + '">' +
          "</div>";
        const modeSel = params.querySelector("select");
        modeSel.value = act.mode === "absolute" ? "absolute" : "offset";
        const nums = params.querySelectorAll("input");
        function syncMove() {
          if (modeSel.value === "absolute") {
            act.mode = "absolute";
            act.x = Number(nums[0].value); act.y = Number(nums[1].value); act.z = Number(nums[2].value);
          } else {
            act.mode = "offset";
            act.dx = Number(nums[0].value); act.dy = Number(nums[1].value); act.dz = Number(nums[2].value);
          }
          markDirty(false);
        }
        modeSel.addEventListener("change", syncMove);
        nums.forEach(function (n) { n.addEventListener("input", syncMove); });
      } else if (act.type === "rotate") {
        params.innerHTML =
          '<select class="select-input"><option value="delta">Rotate By Degrees</option><option value="set">Set Angle</option><option value="start_spin">Start Spinning</option><option value="stop_spin">Stop Spinning</option></select>' +
          '<input type="number" step="15" class="text-input" value="' + (act.deg !== undefined ? act.deg : 45) + '">';
        const rSel = params.querySelector("select");
        const rNum = params.querySelector("input");
        rSel.value = act.mode || "delta";
        rSel.addEventListener("change", function (e) { act.mode = e.target.value; markDirty(false); });
        rNum.addEventListener("input", function (e) { act.deg = Number(e.target.value); markDirty(false); });
      } else if (act.type === "color") {
        params.innerHTML = '<input type="color" class="color-input" value="' + escapeHtml(act.color || "#38bdf8") + '">';
        params.querySelector("input").addEventListener("input", function (e) { act.color = e.target.value; markDirty(false); });
      } else if (act.type === "toggle_light") {
        params.innerHTML = '<select class="select-input"><option value="toggle">Toggle</option><option value="on">Turn On</option><option value="off">Turn Off</option></select>';
        params.querySelector("select").value = act.mode || "toggle";
        params.querySelector("select").addEventListener("change", function (e) { act.mode = e.target.value; markDirty(false); });
      } else if (act.type === "visibility") {
        params.innerHTML = '<select class="select-input"><option value="toggle">Toggle</option><option value="show">Show</option><option value="hide">Hide</option></select>';
        params.querySelector("select").value = act.mode || "toggle";
        params.querySelector("select").addEventListener("change", function (e) { act.mode = e.target.value; markDirty(false); });
      } else if (act.type === "play_sound") {
        params.innerHTML = '<select class="select-input"><option value="chime">Chime</option><option value="boing">Boing</option><option value="click">Click</option><option value="alert">Alert</option></select>';
        params.querySelector("select").value = act.sound || "chime";
        params.querySelector("select").addEventListener("change", function (e) { act.sound = e.target.value; markDirty(false); });
      } else if (act.type === "display_message") {
        params.innerHTML = '<input type="text" class="text-input" placeholder="Message to display" value="' + escapeHtml(act.text || "Hello!") + '">';
        params.querySelector("input").addEventListener("input", function (e) { act.text = e.target.value; markDirty(false); });
      } else if (act.type === "set_var") {
        params.innerHTML =
          '<input type="text" class="text-input" placeholder="Variable name" value="' + escapeHtml(act.varName || "active") + '">' +
          '<div style="display:flex;gap:4px"><select class="select-input" style="width:45%"><option value="set">Set</option><option value="toggle">Toggle</option><option value="increment">+Add</option></select>' +
          '<input type="text" class="text-input" style="width:55%" value="' + escapeHtml(String(act.value !== undefined ? act.value : "true")) + '"></div>';
        const inputs = params.querySelectorAll("input");
        const opSel = params.querySelector("select");
        opSel.value = act.op || "set";
        inputs[0].addEventListener("input", function (e) { act.varName = e.target.value; markDirty(false); });
        opSel.addEventListener("change", function (e) { act.op = e.target.value; markDirty(false); });
        inputs[1].addEventListener("input", function (e) { act.value = e.target.value; markDirty(false); });
      } else if (act.type === "engine_power") {
        params.innerHTML = '<select class="select-input"><option value="toggle">Toggle</option><option value="on">Turn On</option><option value="off">Turn Off</option></select>';
        params.querySelector("select").value = act.mode || "toggle";
        params.querySelector("select").addEventListener("change", function (e) { act.mode = e.target.value; markDirty(false); });
      } else if (act.type === "drive") {
        params.innerHTML = '<input type="number" min="-6" max="6" step="0.5" class="text-input" value="' + (act.distance !== undefined ? act.distance : 1.8) + '">';
        params.querySelector("input").addEventListener("input", function (e) { act.distance = Number(e.target.value); markDirty(false); });
      } else if (act.type === "wait") {
        params.innerHTML = '<input type="number" min="0.1" max="60" step="0.5" class="text-input" value="' + (act.durationSec || 1) + '">';
        params.querySelector("input").addEventListener("input", function (e) { act.durationSec = Number(e.target.value); markDirty(false); });
      }

      if (params.children.length > 0) row.appendChild(params);
      els.actionsListEl.appendChild(row);
    });
  }

  function mountCraftRuleEditor(mountEl) {
    mountEl.classList.add("logic-editor-box");
    mountEl.innerHTML =
      '<strong id="craft-editor-title">Create New Behavior</strong>' +
      '<label class="field-label">Rule Name<input type="text" id="craft-rule-name" class="text-input full" placeholder="e.g. Toggle Light on Click" value="Custom Behavior" /></label>' +
      '<div class="logic-block"><div class="logic-keyword">WHEN</div><select id="craft-trigger-type" class="select-input full"></select><div id="craft-trigger-params" class="logic-params"></div></div>' +
      '<div class="logic-block"><div class="logic-keyword">IF <span class="muted small">(Optional Condition)</span></div><select id="craft-condition-type" class="select-input full"></select><div id="craft-condition-params" class="logic-params"></div></div>' +
      '<div class="logic-block"><div class="logic-section-head"><span class="logic-keyword">THEN <span class="muted small">(Actions)</span></span><button type="button" class="btn btn-secondary btn-sm" id="btn-craft-add-action">+ Add Action</button></div><div id="craft-actions-list" class="logic-actions-list"></div></div>' +
      '<div id="craft-validation-error" class="logic-error hidden"></div>' +
      '<div class="modal-actions gap-row">' +
      '<button type="button" class="btn btn-secondary" id="btn-craft-test-rule">Test Safely</button>' +
      '<button type="button" class="btn btn-primary" id="btn-craft-apply-rule">Apply Rule to List</button>' +
      "</div>";

    const els = {
      titleEl: mountEl.querySelector("#craft-editor-title"),
      nameInput: mountEl.querySelector("#craft-rule-name"),
      triggerTypeEl: mountEl.querySelector("#craft-trigger-type"),
      triggerParamsEl: mountEl.querySelector("#craft-trigger-params"),
      condTypeEl: mountEl.querySelector("#craft-condition-type"),
      condParamsEl: mountEl.querySelector("#craft-condition-params"),
      actionsListEl: mountEl.querySelector("#craft-actions-list"),
      errorEl: mountEl.querySelector("#craft-validation-error")
    };
    populateRuleTypeSelects(els.triggerTypeEl, els.condTypeEl);
    return {
      els: els,
      addActionBtn: mountEl.querySelector("#btn-craft-add-action"),
      testBtn: mountEl.querySelector("#btn-craft-test-rule"),
      applyBtn: mountEl.querySelector("#btn-craft-apply-rule")
    };
  }

  document.getElementById("btn-gen-to-crafter").addEventListener("click", function () {
    const bp = buildFromGeneratorInputs();
    const editId = editingGeneratorObjectId;
    const existing = editId
      ? (getCurrentSpace().objects || []).find(function (o) { return o.id === editId; })
      : null;
    closeModal("modal-generator");
    openCrafterWithDraft(
      bp.label,
      bp.parts,
      editId,
      bp.interaction,
      bp.role,
      existing ? existing.logic : bp.logic
    );
  });

  // 2. Custom Craft Workshop
  const craftEditor = mountCraftRuleEditor(document.getElementById("craft-rule-editor-mount"));
  let craftDraft = {
    editingObjectId: null,
    activeTab: "parts",
    name: "My Custom Creation",
    interaction: "none",
    role: "none",
    parts: [],
    selectedPartIdx: 0,
    rules: [],
    editingRuleId: null,
    draftRule: makeEmptyDraftRule(),
    draftDirty: false,
    previewEngine: null,
    testStatusText: ""
  };

  function disposeCraftPreview() {
    if (craftDraft.previewEngine) craftDraft.previewEngine.cleanup();
    craftDraft.previewEngine = null;
  }

  onCloseCrafterModal = disposeCraftPreview;

  function setCraftTab(tabName) {
    craftDraft.activeTab = tabName === "behavior" ? "behavior" : "parts";
    document.getElementById("btn-craft-tab-parts").classList.toggle("active", craftDraft.activeTab === "parts");
    document.getElementById("btn-craft-tab-behavior").classList.toggle("active", craftDraft.activeTab === "behavior");
    document.getElementById("craft-panel-parts").classList.toggle("hidden", craftDraft.activeTab !== "parts");
    document.getElementById("craft-panel-behavior").classList.toggle("hidden", craftDraft.activeTab !== "behavior");
  }

  function renderCraftBehaviorTab() {
    const countEl = document.getElementById("craft-behavior-count");
    if (countEl) countEl.textContent = String(craftDraft.rules.length);

    renderRulesListInto(
      document.getElementById("craft-rules-list"),
      craftDraft.rules,
      craftDraft.editingRuleId,
      '<div class="muted small">No behaviors yet. Pick a preset above or build a WHEN / IF / THEN rule on the right.</div>'
    );

    if (!craftDraft.draftRule) craftDraft.draftRule = makeEmptyDraftRule();
    renderRuleEditorControls(craftEditor.els, craftDraft.draftRule, {
      isEditing: Boolean(craftDraft.editingRuleId),
      editingTitle: "Edit Behavior Rule",
      newTitle: "Add / Configure Behavior",
      onDirty: function () {
        craftDraft.draftDirty = true;
      },
      onRerender: function () {
        renderCraftBehaviorTab();
      }
    });
    craftEditor.applyBtn.textContent = craftDraft.editingRuleId ? "Update Rule in List" : "Apply Rule to List";

    const statusEl = document.getElementById("craft-test-status");
    if (statusEl) {
      if (craftDraft.testStatusText) {
        statusEl.textContent = craftDraft.testStatusText;
        statusEl.classList.remove("hidden");
      } else {
        statusEl.classList.add("hidden");
      }
    }
  }

  function runSafeCraftTest(ruleToTest) {
    const name = document.getElementById("craft-name").value.trim() || craftDraft.name || "Custom Creation";
    const interaction = document.getElementById("craft-interaction").value;
    const role = document.getElementById("craft-role").value;
    craftDraft.name = name;
    craftDraft.interaction = interaction;
    craftDraft.role = role;

    if (ruleToTest === craftDraft.draftRule) {
      craftDraft.draftRule.name = craftEditor.els.nameInput.value.trim() || "Custom Behavior";
    }
    const checked = window.CognifyLogic.validateRule(ruleToTest);
    if (!checked.valid) {
      craftEditor.els.errorEl.textContent = checked.error;
      craftEditor.els.errorEl.classList.remove("hidden");
      return;
    }
    craftEditor.els.errorEl.classList.add("hidden");

    disposeCraftPreview();
    const sandbox = JSON.parse(JSON.stringify(getCurrentSpace()));
    sandbox.objects = sandbox.objects || [];
    // Retain cross-object signal targets without running the world's ambient timers.
    sandbox.objects.forEach(function (obj) {
      obj.logic = (obj.logic || []).filter(function (rule) {
        return rule && rule.trigger && rule.trigger.type !== "timer";
      });
    });
    let testTarget = isOwnerSpace() && sandbox.objects.find(function (obj) {
      return obj.id === craftDraft.editingObjectId;
    });
    if (!testTarget) {
      testTarget = { id: makeId("craft-preview"), color: "#6c8cff", isLit: true, visible: true };
      sandbox.objects.push(testTarget);
    }
    Object.assign(testTarget, {
      type: "custom_build",
      label: name,
      interaction: interaction,
      role: role,
      parts: JSON.parse(JSON.stringify(craftDraft.parts))
    });

    const preview = window.CognifyLogic.createEngine({
      onLogUpdated: function () {
        const latest = preview.getEventLog()[0];
        if (!latest) return;
        craftDraft.testStatusText =
          'Safe Test "' + checked.rule.name + '" → ' + latest.message + " (preview only)";
        document.getElementById("craft-test-status").textContent = craftDraft.testStatusText;
      }
    });
    craftDraft.previewEngine = preview;
    preview.syncSpace(sandbox);
    preview.testRuleImmediately(testTarget, checked.rule);
    renderCraftBehaviorTab();
  }

  function commitCraftDraftRuleIfDirty() {
    if (!craftDraft.draftDirty) return { ok: true };
    craftDraft.draftRule.name = craftEditor.els.nameInput.value.trim() || "Custom Behavior";
    const checked = window.CognifyLogic.validateRule(craftDraft.draftRule);
    if (!checked.valid) {
      setCraftTab("behavior");
      craftEditor.els.errorEl.textContent = checked.error;
      craftEditor.els.errorEl.classList.remove("hidden");
      return { ok: false };
    }
    if (craftDraft.editingRuleId) {
      const idx = craftDraft.rules.findIndex(function (r) { return r.id === craftDraft.editingRuleId; });
      checked.rule.id = craftDraft.editingRuleId;
      if (idx >= 0) craftDraft.rules[idx] = checked.rule;
      else craftDraft.rules.push(checked.rule);
    } else {
      checked.rule.id = checked.rule.id || makeId("rule");
      craftDraft.rules.push(checked.rule);
    }
    craftDraft.editingRuleId = null;
    craftDraft.draftRule = makeEmptyDraftRule();
    craftDraft.draftDirty = false;
    return { ok: true, rule: checked.rule };
  }

  function openCrafterWithDraft(name, parts, editingObjectId, interaction, role, existingRules) {
    craftDraft.editingObjectId = editingObjectId || null;
    craftDraft.name = name || "My Custom Creation";
    craftDraft.interaction = interaction || "none";
    craftDraft.role = role || "none";
    craftDraft.parts =
      parts && parts.length
        ? JSON.parse(JSON.stringify(parts))
        : [{ shape: "box", pos: [0, 0.5, 0], size: [1.4, 1.0, 1.4], color: "#6c8cff", emissive: false }];
    craftDraft.selectedPartIdx = 0;
    craftDraft.rules = Array.isArray(existingRules)
      ? JSON.parse(JSON.stringify(existingRules))
      : [];
    craftDraft.rules.forEach(function (r) {
      if (r && !r.id) r.id = makeId("rule");
    });
    if (craftDraft.rules.length > 0) {
      craftDraft.editingRuleId = craftDraft.rules[0].id;
      craftDraft.draftRule = JSON.parse(JSON.stringify(craftDraft.rules[0]));
    } else {
      craftDraft.editingRuleId = null;
      craftDraft.draftRule = makeEmptyDraftRule();
    }
    craftDraft.draftDirty = false;
    disposeCraftPreview();
    craftDraft.testStatusText = "";

    document.getElementById("craft-name").value = craftDraft.name;
    document.getElementById("craft-interaction").value = craftDraft.interaction;
    document.getElementById("craft-role").value = craftDraft.role;
    document.getElementById("btn-craft-place").textContent = craftDraft.editingObjectId ? "Save Changes" : "Place in 3D Space";
    setCraftTab("parts");
    renderCrafter();
    openModal("modal-crafter");
  }

  function renderCrafter() {
    const partsEl = document.getElementById("craft-parts-list");
    const editorEl = document.getElementById("craft-part-editor");
    const savedEl = document.getElementById("saved-creations-list");

    partsEl.innerHTML = "";
    craftDraft.parts.forEach(function (part, idx) {
      const row = document.createElement("div");
      row.className = "part-item" + (idx === craftDraft.selectedPartIdx ? " active" : "");
      row.innerHTML =
        "<span>" + (idx + 1) + ". " + escapeHtml(part.shape) + "</span>" +
        '<button type="button" class="icon-close" data-del-part="' + idx + '" style="font-size:15px">&times;</button>';
      row.addEventListener("click", function (e) {
        if (e.target.dataset.delPart !== undefined) {
          craftDraft.parts.splice(Number(e.target.dataset.delPart), 1);
          if (craftDraft.selectedPartIdx >= craftDraft.parts.length) {
            craftDraft.selectedPartIdx = Math.max(0, craftDraft.parts.length - 1);
          }
          renderCrafter();
          return;
        }
        craftDraft.selectedPartIdx = idx;
        renderCrafter();
      });
      partsEl.appendChild(row);
    });

    const p = craftDraft.parts[craftDraft.selectedPartIdx];
    if (!p) {
      editorEl.innerHTML = '<p class="muted">Click "+ Block", "+ Pillar", or "+ Dome" above to add a part.</p>';
    } else {
      const partRot = Array.isArray(p.rot) ? p.rot : [0, 0, 0];
      p.rot = [Number(partRot[0]) || 0, Number(partRot[1]) || 0, Number(partRot[2]) || 0];
      editorEl.innerHTML =
        '<div class="two-col">' +
        '<label class="field-label">Color<input type="color" id="part-col" class="color-input" value="' + escapeHtml(p.color || "#6c8cff") + '"></label>' +
        '<label class="field-label">Glow Effect<select id="part-glow" class="select-input full"><option value="0">Standard</option><option value="1">Glowing</option></select></label>' +
        "</div>" +
        '<label class="slider-row"><span>Left / Right</span><input type="range" min="-2" max="2" step="0.1" data-axis="pos:0" value="' + p.pos[0] + '"><span>' + p.pos[0] + "</span></label>" +
        '<label class="slider-row"><span>Height Up</span><input type="range" min="0.1" max="3.5" step="0.1" data-axis="pos:1" value="' + p.pos[1] + '"><span>' + p.pos[1] + "</span></label>" +
        '<label class="slider-row"><span>Front / Back</span><input type="range" min="-2" max="2" step="0.1" data-axis="pos:2" value="' + p.pos[2] + '"><span>' + p.pos[2] + "</span></label>" +
        '<label class="slider-row"><span>Width</span><input type="range" min="0.2" max="3.5" step="0.1" data-axis="size:0" value="' + p.size[0] + '"><span>' + p.size[0] + "</span></label>" +
        '<label class="slider-row"><span>Tallness</span><input type="range" min="0.2" max="3.5" step="0.1" data-axis="size:1" value="' + p.size[1] + '"><span>' + p.size[1] + "</span></label>" +
        '<label class="slider-row"><span>Depth</span><input type="range" min="0.2" max="3.5" step="0.1" data-axis="size:2" value="' + p.size[2] + '"><span>' + p.size[2] + "</span></label>" +
        '<label class="slider-row"><span>Pitch X</span><input type="range" min="-180" max="180" step="15" data-axis="rot:0" value="' + p.rot[0] + '"><span>' + p.rot[0] + "&deg;</span></label>" +
        '<label class="slider-row"><span>Yaw Y</span><input type="range" min="-180" max="180" step="15" data-axis="rot:1" value="' + p.rot[1] + '"><span>' + p.rot[1] + "&deg;</span></label>" +
        '<label class="slider-row"><span>Roll Z</span><input type="range" min="-180" max="180" step="15" data-axis="rot:2" value="' + p.rot[2] + '"><span>' + p.rot[2] + "&deg;</span></label>";

      document.getElementById("part-glow").value = p.emissive ? "1" : "0";
      document.getElementById("part-col").addEventListener("input", function (e) {
        p.color = e.target.value;
      });
      document.getElementById("part-glow").addEventListener("change", function (e) {
        p.emissive = e.target.value === "1";
      });
      editorEl.querySelectorAll("input[type='range']").forEach(function (slider) {
        slider.addEventListener("input", function (e) {
          const split = e.target.dataset.axis.split(":");
          const group = split[0];
          const idx = Number(split[1]);
          const val = Number(e.target.value);
          if (!Array.isArray(p[group])) p[group] = [0, 0, 0];
          p[group][idx] = val;
          e.target.nextElementSibling.innerHTML = group === "rot" ? val + "&deg;" : String(val);
        });
      });
    }

    const importSel = document.getElementById("craft-import-select");
    if (importSel) {
      importSel.innerHTML = "";
      (getCurrentSpace().objects || []).forEach(function (o) {
        if (o.id === craftDraft.editingObjectId || !window.CognifyGenerator.isJoinableObject(o)) return;
        const opt = document.createElement("option");
        opt.value = o.id;
        opt.textContent = o.label || o.type;
        importSel.appendChild(opt);
      });
    }

    savedEl.innerHTML = "";
    (state.savedCreations || []).forEach(function (item) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.textContent = "+ " + item.name;
      chip.addEventListener("click", function () {
        closeModal("modal-crafter");
        const clonedRules = Array.isArray(item.logic)
          ? JSON.parse(JSON.stringify(item.logic)).map(function (r) {
              r.id = makeId("rule");
              return r;
            })
          : [];
        const newSavedObj = {
          type: "custom_build",
          label: item.name,
          interaction: item.interaction || "none",
          role: item.role || "none",
          isLit: (item.interaction === "glow" || hasSelfToggleLightRule(clonedRules)) ? true : undefined,
          color: (item.parts[0] && item.parts[0].color) || "#6c8cff",
          parts: JSON.parse(JSON.stringify(item.parts)),
          logic: clonedRules
        };
        window.CognifyLogic.ensureObjectDefaults(newSavedObj);
        dropObjectIntoSpace(
          newSavedObj,
          'Placed a copy of "' + item.name + '" from My Creations!'
        );
      });
      savedEl.appendChild(chip);
    });

    renderCraftBehaviorTab();
  }

  document.getElementById("btn-craft-tab-parts").addEventListener("click", function () {
    setCraftTab("parts");
  });

  document.getElementById("btn-craft-tab-behavior").addEventListener("click", function () {
    setCraftTab("behavior");
    renderCraftBehaviorTab();
  });

  document.getElementById("craft-behavior-presets").addEventListener("click", function (e) {
    const chip = e.target.closest("[data-craft-preset]");
    if (!chip) return;
    const presetRule = getCraftBehaviorPreset(chip.dataset.craftPreset);
    if (craftDraft.editingRuleId) {
      presetRule.id = craftDraft.editingRuleId;
    }
    craftDraft.draftRule = presetRule;
    craftDraft.draftDirty = true;
    renderCraftBehaviorTab();
  });

  document.getElementById("btn-craft-new-rule").addEventListener("click", function () {
    craftDraft.editingRuleId = null;
    craftDraft.draftRule = makeEmptyDraftRule();
    craftDraft.draftDirty = false;
    renderCraftBehaviorTab();
  });

  document.getElementById("craft-rules-list").addEventListener("click", function (e) {
    const testId = e.target.dataset.testRule;
    const editId = e.target.dataset.editRule;
    const delId = e.target.dataset.delRule;
    const toggleId = e.target.dataset.toggleRule;

    if (toggleId) {
      const rule = craftDraft.rules.find(function (r) { return r.id === toggleId; });
      if (rule) {
        rule.enabled = e.target.checked;
        renderCraftBehaviorTab();
      }
    } else if (testId) {
      const rule = craftDraft.rules.find(function (r) { return r.id === testId; });
      if (rule) runSafeCraftTest(rule);
    } else if (editId) {
      const rule = craftDraft.rules.find(function (r) { return r.id === editId; });
      if (rule) {
        craftDraft.editingRuleId = rule.id;
        craftDraft.draftRule = JSON.parse(JSON.stringify(rule));
        craftDraft.draftDirty = false;
        renderCraftBehaviorTab();
      }
    } else if (delId) {
      craftDraft.rules = craftDraft.rules.filter(function (r) { return r.id !== delId; });
      if (craftDraft.editingRuleId === delId) {
        craftDraft.editingRuleId = null;
        craftDraft.draftRule = makeEmptyDraftRule();
        craftDraft.draftDirty = false;
      }
      renderCraftBehaviorTab();
    }
  });

  craftEditor.els.nameInput.addEventListener("input", function (e) {
    if (craftDraft.draftRule) {
      craftDraft.draftRule.name = e.target.value;
      craftDraft.draftDirty = true;
    }
  });
  craftEditor.els.triggerTypeEl.addEventListener("change", function (e) {
    craftDraft.draftRule.trigger.type = e.target.value;
    craftDraft.draftDirty = true;
    renderCraftBehaviorTab();
  });
  craftEditor.els.condTypeEl.addEventListener("change", function (e) {
    craftDraft.draftRule.condition.type = e.target.value;
    craftDraft.draftDirty = true;
    renderCraftBehaviorTab();
  });
  craftEditor.addActionBtn.addEventListener("click", function () {
    craftDraft.draftRule.actions.push({ type: "display_message", targetId: "self", text: "Action fired!" });
    craftDraft.draftDirty = true;
    renderCraftBehaviorTab();
  });
  craftEditor.testBtn.addEventListener("click", function () {
    runSafeCraftTest(craftDraft.draftRule);
  });
  craftEditor.applyBtn.addEventListener("click", function () {
    craftDraft.draftDirty = true;
    const res = commitCraftDraftRuleIfDirty();
    if (res.ok) {
      renderCraftBehaviorTab();
    }
  });

  function openLegacyCraft() {
    openCrafterWithDraft("My Custom Creation", null, null, "none", "none", []);
  }

  document.getElementById("btn-open-crafter").addEventListener("click", function () {
    if (!foundation?.open()) openLegacyCraft();
  });

  elBtnCustomizeParts.addEventListener("click", function () {
    const space = getCurrentSpace();
    const obj = (space.objects || []).find(function (o) {
      return o.id === state.selectedObjectId;
    });
    if (!obj) return;
    const editableParts = window.CognifyGenerator.getEditablePartsForObject(obj);
    const initialInteraction = obj.interaction || (obj.type === "lamp" ? "glow" : "none");
    openCrafterWithDraft(obj.label, editableParts, obj.id, initialInteraction, obj.role || "none", obj.logic || []);
  });

  document.getElementById("btn-craft-import").addEventListener("click", function () {
    const sel = document.getElementById("craft-import-select");
    const targetId = sel && sel.value;
    if (!targetId) return;
    const obj = (getCurrentSpace().objects || []).find(function (o) { return o.id === targetId; });
    if (!obj) return;
    const mergedParts = window.CognifyGenerator.getEditablePartsForObject(obj);
    mergedParts.forEach(function (mp) {
      if (craftDraft.parts.length < 80) craftDraft.parts.push(mp);
    });
    renderCrafter();
  });

  document.querySelectorAll("[data-add-part]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const y = Number((0.5 + craftDraft.parts.length * 0.45).toFixed(1));
      craftDraft.parts.push({
        shape: btn.dataset.addPart,
        pos: [0, Math.min(3.2, y), 0],
        size: [1.1, 0.8, 1.1],
        color: "#6c8cff",
        emissive: false
      });
      craftDraft.selectedPartIdx = craftDraft.parts.length - 1;
      renderCrafter();
    });
  });

  document.getElementById("btn-craft-save-library").addEventListener("click", function () {
    const commitRes = commitCraftDraftRuleIfDirty();
    if (!commitRes.ok) return;
    const name = document.getElementById("craft-name").value.trim() || "Custom Creation";
    const interaction = document.getElementById("craft-interaction").value;
    const role = document.getElementById("craft-role").value;
    if (!state.savedCreations) state.savedCreations = [];
    state.savedCreations.push({
      id: makeId("saved"),
      name: name,
      interaction: interaction,
      role: role,
      parts: JSON.parse(JSON.stringify(craftDraft.parts)),
      logic: JSON.parse(JSON.stringify(craftDraft.rules))
    });
    saveState();
    renderCrafter();
    showWorldToast('Saved "' + name + '" to My Creations!');
  });

  document.getElementById("btn-craft-place").addEventListener("click", function () {
    const commitRes = commitCraftDraftRuleIfDirty();
    if (!commitRes.ok) return;

    const name = document.getElementById("craft-name").value.trim() || "Custom Creation";
    const interaction = document.getElementById("craft-interaction").value;
    const role = document.getElementById("craft-role").value;
    const partsCopy = JSON.parse(JSON.stringify(craftDraft.parts));
    const rulesCopy = JSON.parse(JSON.stringify(craftDraft.rules));

    closeModal("modal-crafter");

    if (craftDraft.editingObjectId && isOwnerSpace()) {
      const space = getCurrentSpace();
      const existing = (space.objects || []).find(function (o) {
        return o.id === craftDraft.editingObjectId;
      });
      if (existing) {
        pushUndoSnapshot();
        existing.type = "custom_build";
        existing.label = name;
        existing.parts = partsCopy;
        existing.interaction = interaction;
        existing.role = role;
        existing.logic = rulesCopy;
        if (role !== "engine" && existing.attachedToId) {
          existing.attachedToId = null;
          existing.y = 0;
        }
        window.CognifyLogic.ensureObjectDefaults(existing);
        if ((interaction === "glow" || hasSelfToggleLightRule(rulesCopy)) && existing.isLit === undefined) {
          existing.isLit = true;
        }
        syncLogicForCurrentSpace();
        renderAll();
        showWorldToast('Saved "' + name + '" (' + rulesCopy.length + " behavior" + (rulesCopy.length === 1 ? "" : "s") + ")!");
        return;
      }
    }

    const newObj = {
      type: "custom_build",
      label: name,
      interaction: interaction,
      role: role,
      isLit: (interaction === "glow" || hasSelfToggleLightRule(rulesCopy)) ? true : undefined,
      color: (partsCopy[0] && partsCopy[0].color) || "#6c8cff",
      parts: partsCopy,
      logic: rulesCopy
    };
    window.CognifyLogic.ensureObjectDefaults(newObj);
    dropObjectIntoSpace(
      newObj,
      'Placed your custom creation "' + name + '" in the Space!'
    );
  });

  // 3. World & Style Painter
  document.getElementById("btn-open-painter").addEventListener("click", function () {
    document.getElementById("painter-style").value = state.graphicStyle;
    document.getElementById("painter-atmosphere").value = getCurrentSpace().atmosphere || "daylight";
    openModal("modal-painter");
  });

  document.getElementById("painter-style").addEventListener("change", function (e) {
    pushUndoSnapshot();
    state.graphicStyle = e.target.value;
    renderAll();
  });

  document.getElementById("painter-atmosphere").addEventListener("change", function (e) {
    pushUndoSnapshot();
    getCurrentSpace().atmosphere = e.target.value;
    renderAll();
  });

  document.querySelectorAll("[data-floor-tint]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      pushUndoSnapshot();
      getCurrentSpace().floorTint = btn.dataset.floorTint || null;
      renderAll();
    });
  });

  // 4. Social & Mini-App Widgets Drawer
  document.getElementById("btn-open-social-drawer").addEventListener("click", function () {
    openModal("modal-social-drawer");
  });

  document.querySelectorAll("[data-drop-widget]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const key = btn.dataset.dropWidget;
      closeModal("modal-social-drawer");
      if (key === "feed_wall") handleSparkPrompt("Add my social feed wall");
      else if (key === "guestbook") handleSparkPrompt("Add a guestbook kiosk");
      else if (key === "portal_maya") handleSparkPrompt("Add a portal to Maya's Garden");
      else if (key === "portal_kai") handleSparkPrompt("Add a portal to Kai's Arcade");
      else if (key === "synth") handleSparkPrompt("Add an 8-pad synth mini-app");
      else if (key === "poll") handleSparkPrompt("Add a community poll widget");
      else if (key === "sketch") handleSparkPrompt("Add a pixel doodle board");
    });
  });

  // 5. Pro Studio Preview
  document.getElementById("btn-open-pro-preview").addEventListener("click", function () {
    openModal("modal-pro-preview");
  });

  // 6. Drag-and-Drop Asset Tray
  function renderDragTray() {
    elDragTrayItems.innerHTML = "";
    (presets.DRAG_PALETTE_ITEMS || []).forEach(function (item) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "drag-pill";
      pill.draggable = true;
      pill.textContent = "+ " + item.label;
      pill.addEventListener("dragstart", function (e) {
        if (e.dataTransfer) {
          e.dataTransfer.setData("text/plain", item.key);
          e.dataTransfer.effectAllowed = "copy";
        }
      });
      pill.addEventListener("click", function () {
        if (!isOwnerSpace()) return;
        dropObjectIntoSpace(buildPaletteObject(item));
        showWorldToast("Placed " + item.label + " (drag pills onto the floor to place anywhere!)");
      });
      elDragTrayItems.appendChild(pill);
    });
  }

  // 7. Cyber Preview Bar & Avatar Customizer Modal
  const elCyberBar = document.getElementById("cyber-preview-bar");
  if (elCyberBar) {
    elCyberBar.addEventListener("click", function (e) {
      const tryBtn = e.target.closest("[data-cyber-try]");
      if (tryBtn) {
        state.cyberPreviewPlayerVariant = tryBtn.dataset.cyberTry || null;
        renderAll();
        return;
      }
    });

    document.getElementById("btn-cyber-live-walk").addEventListener("click", function () {
      state.cyberLiveWalk = !state.cyberLiveWalk;
      renderAll();
    });

    document.getElementById("btn-preview-half-visor").addEventListener("click", function () {
      state.previewHalfVisor = !state.previewHalfVisor;
      renderAll();
    });

    document.getElementById("btn-cyber-lighting").addEventListener("click", function () {
      state.graphicStyle = state.graphicStyle === "cyber" ? "voxel" : "cyber";
      renderAll();
    });

    document.getElementById("btn-toggle-cyber-preview").addEventListener("click", function () {
      state.showCyberPreview = state.showCyberPreview === false;
      renderAll();
    });

    document.getElementById("btn-choose-cyber-winner").addEventListener("click", function () {
      state.cyberAvatarVariant = "anime_cyber";
      state.cyberPreviewPlayerVariant = null;
      state.showCyberPreview = false;
      state.graphicStyle = "cyber";
      renderAll();
      showWorldToast("Set Anime Neon-Tech as your official Cyber Avatar!");
    });
  }

  document.getElementById("btn-open-avatar").addEventListener("click", function () {
    const av = state.avatar || presets.DEFAULT_AVATAR;
    document.getElementById("avatar-name").value = av.name || "@you";
    document.getElementById("avatar-variant").value = av.variant || "auto";
    document.getElementById("avatar-skin").value = av.skinColor || "#f3c6a5";
    document.getElementById("avatar-hair").value = av.hairColor || "#1e1b4b";
    document.getElementById("avatar-body").value = av.bodyColor || "#6c8cff";
    document.getElementById("avatar-accent").value = av.accentColor || "#34d399";
    document.getElementById("avatar-hat").value = av.hat || "headphones";
    document.getElementById("avatar-half-visor").value = av.halfVisor ? "1" : "0";
    document.getElementById("avatar-scale").value = String(av.scale || 1);
    openModal("modal-avatar");
  });

  document.getElementById("btn-save-avatar").addEventListener("click", function () {
    state.avatar = {
      name: document.getElementById("avatar-name").value.trim() || "@you",
      variant: document.getElementById("avatar-variant").value || "auto",
      skinColor: document.getElementById("avatar-skin").value,
      hairColor: document.getElementById("avatar-hair").value,
      bodyColor: document.getElementById("avatar-body").value,
      accentColor: document.getElementById("avatar-accent").value,
      hat: document.getElementById("avatar-hat").value,
      halfVisor: document.getElementById("avatar-half-visor").value === "1",
      scale: Number(document.getElementById("avatar-scale").value) || 1
    };
    state.cyberPreviewPlayerVariant = null;
    closeModal("modal-avatar");
    renderAll();
    showWorldToast("Updated your 3D Avatar!");
  });

  // 8. Nearby Avatar Interaction ('E' key or click prompt)
  elNearbyPrompt.addEventListener("click", function () {
    if (nearbyInteractiveObject) triggerObjectInteraction(nearbyInteractiveObject);
  });

  window.addEventListener("keydown", function (e) {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key && e.key.toLowerCase() === "e" && state.mode === "world" && nearbyInteractiveObject) {
      e.preventDefault();
      triggerObjectInteraction(nearbyInteractiveObject);
    }
  });

  // 9. Logic Workshop Modal (WHEN / IF / THEN)
  const elLogicModal = document.getElementById("modal-logic");
  const elLogicObjSelect = document.getElementById("logic-object-select");
  const elLogicVarsBox = document.getElementById("logic-vars-display");
  const elLogicRulesList = document.getElementById("logic-rules-list");
  const elLogicConnList = document.getElementById("logic-connections-list");
  const elLogicEventLog = document.getElementById("logic-event-log");
  const elLogicEditorTitle = document.getElementById("logic-editor-title");
  const elLogicRuleName = document.getElementById("logic-rule-name");
  const elLogicTriggerType = document.getElementById("logic-trigger-type");
  const elLogicTriggerParams = document.getElementById("logic-trigger-params");
  const elLogicCondType = document.getElementById("logic-condition-type");
  const elLogicCondParams = document.getElementById("logic-condition-params");
  const elLogicActionsList = document.getElementById("logic-actions-list");
  const elLogicError = document.getElementById("logic-validation-error");

  let logicWorkshopState = {
    objectId: null,
    editingRuleId: null,
    draftRule: null
  };

  populateRuleTypeSelects(elLogicTriggerType, elLogicCondType);

  function getLogicSelectedObject() {
    const space = getCurrentSpace();
    const objs = space.objects || [];
    return objs.find(function (o) { return o.id === logicWorkshopState.objectId; }) || objs[0] || null;
  }

  function renderLogicVarsAndObjects() {
    const objs = getCurrentSpace().objects || [];
    elLogicObjSelect.innerHTML = "";
    if (objs.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "(No objects in Space yet)";
      elLogicObjSelect.appendChild(opt);
      elLogicVarsBox.textContent = "Add an object first to give it behaviors.";
      return;
    }

    objs.forEach(function (o) {
      const opt = document.createElement("option");
      opt.value = o.id;
      opt.textContent = (o.label || o.type) + " [" + o.id + "]";
      elLogicObjSelect.appendChild(opt);
    });

    const selected = getLogicSelectedObject();
    if (selected) {
      logicWorkshopState.objectId = selected.id;
      elLogicObjSelect.value = selected.id;
      window.CognifyLogic.ensureObjectDefaults(selected);
      elLogicVarsBox.textContent =
        "ID: " + selected.id + " | Vars: " + JSON.stringify(selected.vars) +
        (selected.isLit !== undefined ? " | Lit: " + String(selected.isLit) : "") +
        " | Visible: " + String(selected.visible !== false);
    }
  }

  function renderLogicRulesAndConnections() {
    const obj = getLogicSelectedObject();
    const objs = getCurrentSpace().objects || [];
    renderRulesListInto(
      elLogicRulesList,
      obj ? obj.logic : [],
      logicWorkshopState.editingRuleId,
      '<div class="muted small">No behaviors on this object yet. Create one on the right or load a Demo above!</div>'
    );

    // Connections across all objects in Space
    elLogicConnList.innerHTML = "";
    const links = [];
    objs.forEach(function (source) {
      (source.logic || []).forEach(function (r) {
        (r.actions || []).forEach(function (a) {
          if (a.targetId && a.targetId !== "self") {
            const targetObj = objs.find(function (t) { return t.id === a.targetId; });
            const targetLabel = a.targetId === "all_lights"
              ? "All Lights"
              : a.targetId === "all_objects"
              ? "All Objects"
              : targetObj
              ? targetObj.label
              : "Missing (" + a.targetId + ")";
            const detail = a.type === "send_signal" ? 'signal "' + (a.signalName || "") + '"' : a.type;
            links.push((source.label || source.id) + " --[" + detail + "]--> " + targetLabel);
          }
        });
      });
    });
    if (links.length === 0) {
      elLogicConnList.innerHTML = '<span class="muted">No cross-object connections yet.</span>';
    } else {
      links.forEach(function (text) {
        const line = document.createElement("div");
        line.textContent = text;
        elLogicConnList.appendChild(line);
      });
    }
  }

  function renderLogicEventLog() {
    if (!elLogicEventLog) return;
    const entries = logicEngine.getEventLog();
    elLogicEventLog.innerHTML = "";
    if (entries.length === 0) {
      elLogicEventLog.innerHTML = '<span class="muted">No events logged yet. Interact with objects or click Test!</span>';
      return;
    }
    entries.forEach(function (entry) {
      const row = document.createElement("div");
      if (entry.level === "warn") row.className = "log-warn";
      else if (entry.level === "error") row.className = "log-error";
      row.textContent = "[" + entry.time + "] " + entry.source + ": " + entry.message;
      elLogicEventLog.appendChild(row);
    });
  }

  const logicEditorEls = {
    titleEl: elLogicEditorTitle,
    nameInput: elLogicRuleName,
    triggerTypeEl: elLogicTriggerType,
    triggerParamsEl: elLogicTriggerParams,
    condTypeEl: elLogicCondType,
    condParamsEl: elLogicCondParams,
    actionsListEl: elLogicActionsList,
    errorEl: elLogicError
  };

  function renderLogicRuleEditor() {
    if (!logicWorkshopState.draftRule) logicWorkshopState.draftRule = makeEmptyDraftRule();
    renderRuleEditorControls(logicEditorEls, logicWorkshopState.draftRule, {
      isEditing: Boolean(logicWorkshopState.editingRuleId),
      editingTitle: "Edit Behavior",
      newTitle: "Create New Behavior",
      onRerender: function () {
        renderLogicRuleEditor();
      }
    });
  }

  function renderLogicWorkshop() {
    renderLogicVarsAndObjects();
    renderLogicRulesAndConnections();
    renderLogicRuleEditor();
    renderLogicEventLog();
  }

  renderLogicWorkshopLogFn = function () {
    if (!elLogicModal.classList.contains("hidden")) renderLogicEventLog();
  };
  renderLogicWorkshopVarsFn = function () {
    if (!elLogicModal.classList.contains("hidden")) renderLogicVarsAndObjects();
  };

  function openLogicWorkshop(preferredObjectId) {
    if (!isOwnerSpace()) {
      showWorldToast("Return to your own Space to edit object Logic!");
      return;
    }
    logicWorkshopState.objectId = preferredObjectId || state.selectedObjectId || null;
    logicWorkshopState.editingRuleId = null;
    logicWorkshopState.draftRule = makeEmptyDraftRule();
    renderLogicWorkshop();
    openModal("modal-logic");
  }

  document.getElementById("btn-open-logic").addEventListener("click", function () {
    openLogicWorkshop(state.selectedObjectId);
  });

  document.getElementById("btn-open-object-logic").addEventListener("click", function () {
    openLogicWorkshop(state.selectedObjectId);
  });

  elLogicObjSelect.addEventListener("change", function (e) {
    logicWorkshopState.objectId = e.target.value;
    logicWorkshopState.editingRuleId = null;
    logicWorkshopState.draftRule = makeEmptyDraftRule();
    state.selectedObjectId = e.target.value;
    renderAll();
    renderLogicWorkshop();
  });

  document.getElementById("btn-new-logic-rule").addEventListener("click", function () {
    logicWorkshopState.editingRuleId = null;
    logicWorkshopState.draftRule = makeEmptyDraftRule();
    renderLogicRuleEditor();
    renderLogicRulesAndConnections();
  });

  elLogicRuleName.addEventListener("input", function (e) {
    if (logicWorkshopState.draftRule) logicWorkshopState.draftRule.name = e.target.value;
  });

  elLogicTriggerType.addEventListener("change", function (e) {
    logicWorkshopState.draftRule.trigger.type = e.target.value;
    renderLogicRuleEditor();
  });

  elLogicCondType.addEventListener("change", function (e) {
    logicWorkshopState.draftRule.condition.type = e.target.value;
    renderLogicRuleEditor();
  });

  document.getElementById("btn-add-logic-action").addEventListener("click", function () {
    logicWorkshopState.draftRule.actions.push({ type: "display_message", targetId: "self", text: "Action fired!" });
    renderLogicRuleEditor();
  });

  document.getElementById("btn-save-logic-rule").addEventListener("click", function () {
    const obj = getLogicSelectedObject();
    if (!obj) return;
    logicWorkshopState.draftRule.name = elLogicRuleName.value.trim() || "Custom Behavior";
    const checked = window.CognifyLogic.validateRule(logicWorkshopState.draftRule);
    if (!checked.valid) {
      elLogicError.textContent = checked.error;
      elLogicError.classList.remove("hidden");
      return;
    }

    pushUndoSnapshot();
    window.CognifyLogic.ensureObjectDefaults(obj);
    if (logicWorkshopState.editingRuleId) {
      const idx = obj.logic.findIndex(function (r) { return r.id === logicWorkshopState.editingRuleId; });
      checked.rule.id = logicWorkshopState.editingRuleId;
      if (idx >= 0) obj.logic[idx] = checked.rule;
      else obj.logic.push(checked.rule);
    } else {
      obj.logic.push(checked.rule);
    }
    if (hasSelfToggleLightRule(obj.logic) && obj.isLit === undefined) {
      obj.isLit = true;
    }

    logicWorkshopState.editingRuleId = null;
    logicWorkshopState.draftRule = makeEmptyDraftRule();
    syncLogicForCurrentSpace();
    renderAll();
    renderLogicWorkshop();
    showWorldToast('Saved behavior "' + checked.rule.name + '"');
  });

  document.getElementById("btn-test-logic-rule").addEventListener("click", function () {
    const obj = getLogicSelectedObject();
    if (!obj) return;
    const checked = window.CognifyLogic.validateRule(logicWorkshopState.draftRule);
    if (!checked.valid) {
      elLogicError.textContent = checked.error;
      elLogicError.classList.remove("hidden");
      return;
    }
    elLogicError.classList.add("hidden");
    logicEngine.testRuleImmediately(obj, checked.rule);
    renderLogicVarsAndObjects();
    renderLogicEventLog();
  });

  elLogicRulesList.addEventListener("click", function (e) {
    const obj = getLogicSelectedObject();
    if (!obj || !obj.logic) return;

    const testId = e.target.dataset.testRule;
    const editId = e.target.dataset.editRule;
    const delId = e.target.dataset.delRule;
    const toggleId = e.target.dataset.toggleRule;

    if (toggleId) {
      const rule = obj.logic.find(function (r) { return r.id === toggleId; });
      if (rule) {
        pushUndoSnapshot();
        rule.enabled = e.target.checked;
        syncLogicForCurrentSpace();
        renderAll();
        renderLogicRulesAndConnections();
      }
    } else if (testId) {
      const rule = obj.logic.find(function (r) { return r.id === testId; });
      if (rule) {
        logicEngine.testRuleImmediately(obj, rule);
        renderLogicVarsAndObjects();
        renderLogicEventLog();
      }
    } else if (editId) {
      const rule = obj.logic.find(function (r) { return r.id === editId; });
      if (rule) {
        logicWorkshopState.editingRuleId = rule.id;
        logicWorkshopState.draftRule = JSON.parse(JSON.stringify(rule));
        renderLogicRuleEditor();
        renderLogicRulesAndConnections();
      }
    } else if (delId) {
      pushUndoSnapshot();
      obj.logic = obj.logic.filter(function (r) { return r.id !== delId; });
      if (logicWorkshopState.editingRuleId === delId) {
        logicWorkshopState.editingRuleId = null;
        logicWorkshopState.draftRule = makeEmptyDraftRule();
      }
      syncLogicForCurrentSpace();
      renderAll();
      renderLogicWorkshop();
    }
  });

  document.getElementById("btn-clear-logic-log").addEventListener("click", function () {
    logicEngine.clearEventLog();
    renderLogicEventLog();
  });

  document.querySelectorAll("[data-load-demo]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const pack = loadDemoPack(btn.dataset.loadDemo);
      logicWorkshopState.objectId = pack.objects[0] ? pack.objects[0].id : null;
      logicWorkshopState.editingRuleId = null;
      logicWorkshopState.draftRule = makeEmptyDraftRule();
      renderLogicWorkshop();
    });
  });

  // 10. Combine or Fit Objects in 3D Modal
  let joinPrimaryId = null;

  function syncJoinModalModeUI() {
    const modeEl = document.querySelector("input[name='join-mode']:checked");
    const mode = modeEl ? modeEl.value : "fit";
    const fitBox = document.getElementById("join-fit-options");
    const mergeBox = document.getElementById("join-merge-options");
    const heading = document.getElementById("join-candidates-heading");
    const confirmBtn = document.getElementById("btn-confirm-join");
    if (fitBox) fitBox.classList.toggle("hidden", mode !== "fit");
    if (mergeBox) mergeBox.classList.toggle("hidden", mode !== "merge");
    if (heading) {
      heading.textContent =
        mode === "fit"
          ? "Select Item(s) to Fit onto This Host:"
          : "Select Objects to Merge into One Static Piece:";
    }
    if (confirmBtn) {
      confirmBtn.textContent = mode === "fit" ? "Fit Onto Host" : "Merge into Custom Piece";
    }
  }

  document.querySelectorAll("input[name='join-mode']").forEach(function (radio) {
    radio.addEventListener("change", syncJoinModalModeUI);
  });

  document.querySelectorAll("[data-fit-preset]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const preset = btn.dataset.fitPreset;
      const setVal = function (id, v) {
        const el = document.getElementById(id);
        if (el) el.value = String(v);
      };
      if (preset === "propeller") {
        setVal("fit-offset-x", 0);
        setVal("fit-offset-y", 0.55);
        setVal("fit-offset-z", 1.55);
        setVal("fit-scale", 0.72);
        setVal("fit-rot-x", 90);
        setVal("fit-rot-z", 0);
      } else if (preset === "roof") {
        setVal("fit-offset-x", 0);
        setVal("fit-offset-y", 1.25);
        setVal("fit-offset-z", 0);
        setVal("fit-scale", 0.75);
        setVal("fit-rot-x", 0);
        setVal("fit-rot-z", 0);
      } else if (preset === "rear") {
        setVal("fit-offset-x", 0);
        setVal("fit-offset-y", 0.6);
        setVal("fit-offset-z", -1.55);
        setVal("fit-scale", 0.72);
        setVal("fit-rot-x", -90);
        setVal("fit-rot-z", 0);
      }
    });
  });

  elBtnJoinObject.addEventListener("click", function () {
    const space = getCurrentSpace();
    const primary = (space.objects || []).find(function (o) { return o.id === state.selectedObjectId; });
    if (!primary || !window.CognifyGenerator.isJoinableObject(primary)) return;

    joinPrimaryId = primary.id;
    document.getElementById("join-primary-label").textContent = (primary.label || primary.type) + " [" + primary.id + "]";
    document.getElementById("join-new-name").value = (primary.label || primary.type) + " Combo";
    document.getElementById("join-error").classList.add("hidden");
    const fitRadio = document.querySelector("input[name='join-mode'][value='fit']");
    if (fitRadio) fitRadio.checked = true;
    syncJoinModalModeUI();

    const listEl = document.getElementById("join-candidates-list");
    listEl.innerHTML = "";
    const others = (space.objects || []).filter(function (o) {
      return o.id !== primary.id && window.CognifyGenerator.isJoinableObject(o);
    });

    if (others.length === 0) {
      listEl.innerHTML = '<span class="muted">Add at least one more object to your Space to fit or combine!</span>';
    } else {
      others.forEach(function (o) {
        const label = document.createElement("label");
        label.style.cssText = "display:flex;align-items:center;gap:8px;cursor:pointer;padding:2px 0";
        label.innerHTML =
          '<input type="checkbox" value="' + escapeHtml(o.id) + '" />' +
          "<span>" + escapeHtml(o.label || o.type) + " (" + escapeHtml(o.type) + (o.attachedToId ? ", mounted" : "") + ")</span>";
        listEl.appendChild(label);
      });
    }
    openModal("modal-join");
  });

  document.getElementById("btn-confirm-join").addEventListener("click", function () {
    const space = getCurrentSpace();
    const primary = (space.objects || []).find(function (o) { return o.id === joinPrimaryId; });
    const checkedIds = Array.from(document.querySelectorAll("#join-candidates-list input[type='checkbox']:checked")).map(function (cb) {
      return cb.value;
    });
    const errEl = document.getElementById("join-error");
    const modeEl = document.querySelector("input[name='join-mode']:checked");
    const mode = modeEl ? modeEl.value : "fit";

    if (!primary || checkedIds.length === 0) {
      errEl.textContent = "Select at least one other object first!";
      errEl.classList.remove("hidden");
      return;
    }

    if (mode === "fit") {
      const children = (space.objects || []).filter(function (o) {
        return checkedIds.includes(o.id) && o.id !== primary.id;
      });
      if (children.length === 0) return;
      const degToRad = Math.PI / 180;
      const ox = Number(document.getElementById("fit-offset-x").value) || 0;
      const oy = Number(document.getElementById("fit-offset-y").value) || 0;
      const oz = Number(document.getElementById("fit-offset-z").value) || 0;
      const sc = Math.max(0.2, Math.min(2.5, Number(document.getElementById("fit-scale").value) || 0.72));
      const rx = Number(((Number(document.getElementById("fit-rot-x").value) || 0) * degToRad).toFixed(3));
      const rz = Number(((Number(document.getElementById("fit-rot-z").value) || 0) * degToRad).toFixed(3));

      pushUndoSnapshot();
      children.forEach(function (child, idx) {
        child.attachedToId = primary.id;
        child.attachOffset = [Number((ox + idx * 0.45).toFixed(2)), oy, oz];
        child.attachScale = sc;
        child.rotX = rx;
        child.rotZ = rz;
      });
      window.CognifyLogic.syncAttachments(space);
      state.selectedObjectId = children[0].id;
      closeModal("modal-join");
      syncLogicForCurrentSpace();
      renderAll();
      showWorldToast('Fitted "' + (children[0].label || "Item") + '" onto "' + (primary.label || "Host") + '"!');
      return;
    }

    const toJoin = [primary].concat(
      (space.objects || []).filter(function (o) { return checkedIds.includes(o.id); })
    );
    const newName = document.getElementById("join-new-name").value.trim() || "Joined Custom Piece";
    const replaceOriginals = document.getElementById("join-replace-originals").checked;
    const blueprint = window.CognifyGenerator.joinObjectsIntoBlueprint(toJoin, newName);
    if (!blueprint) return;

    pushUndoSnapshot();
    const joinedObj = Object.assign(blueprint, {
      id: makeId("obj"),
      interaction: primary.interaction || "none",
      role: primary.role || "none",
      vars: Object.assign({ active: false }, primary.vars || {}),
      logic: Array.isArray(primary.logic) ? JSON.parse(JSON.stringify(primary.logic)) : []
    });
    window.CognifyLogic.ensureObjectDefaults(joinedObj);

    if (replaceOriginals) {
      const removeIds = new Set(toJoin.map(function (o) { return o.id; }));
      space.objects = (space.objects || []).filter(function (o) { return !removeIds.has(o.id); });
    } else {
      joinedObj.x = Math.min(9, Number((joinedObj.x + 1.5).toFixed(1)));
    }

    space.objects.push(joinedObj);
    state.selectedObjectId = joinedObj.id;
    state.sparkMessages.push({
      sender: "spark",
      text: 'Joined ' + toJoin.length + ' objects into "' + joinedObj.label + '"! You can move, rotate, Edit Parts, or Save it to My Creations.'
    });

    closeModal("modal-join");
    syncLogicForCurrentSpace();
    renderAll();
    showWorldToast('Created joined piece "' + joinedObj.label + '"!');
  });

  async function initOnlinePortal() {
    if (!portal) return;
    try {
      // Handle Netlify Identity email-confirmation / recovery token hashes if present
      if (window.location.hash && /_token=/.test(window.location.hash) && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
        try {
          const idMod = await import("https://esm.sh/@netlify/identity@2.0.1");
          if (idMod && idMod.handleAuthCallback) {
            await idMod.handleAuthCallback();
            history.replaceState(null, "", window.location.pathname + window.location.search);
          }
        } catch (_) {}
      }

      portalStatus = await portal.getStatus();
      if (portalStatus.online) {
        const me = await portal.getMe();
        if (me && me.user) {
          await applySessionUser(me.user);
        } else {
          await Promise.all([refreshOnlineSpaces(), refreshOnlineFeed()]);
          renderHeader();
        }
      }
    } catch (_) {}
  }

  renderDragTray();
  syncLogicForCurrentSpace();
  renderAll();
  import("./profiles/view.mjs").then(({mountProfiles}) => {
    profiles = mountProfiles({
      root:document.getElementById("view-profiles"),
      scope:()=>({id:currentUser?.id ?? null, handle:currentUser?.handle}),
      visit:id=>visitSpaceById(!id || id===currentUser?.id ? "home" : "space-" + safeUserKey(id)),
      activity:id=>getCombinedPosts().filter(post=>id ? post.authorId===id : post.author==="@you"),
      openGuestbook:openGuestbookModal,
      openSpark:async ()=>{
        if(await visitSpaceById("home")) document.getElementById("spark-input").focus();
      },
    });
    initOnlinePortal().then(()=>{
      if (launchOptions.get("profile")) showProfile(launchOptions.get("profile"));
      else if(launchOptions.get("view")==="profiles") {
        state.mode="profiles";
        syncLogicForCurrentSpace();
        renderAll();
      }
      else if(launchOptions.get("view")==="world") {
        state.currentSpaceId="home";
        state.mode="world";
        renderAll();
      }
    });
  }).catch(error=>{
    document.getElementById("view-profiles").textContent="Profiles are temporarily unavailable.";
    console.error(error);
    initOnlinePortal();
  });
  if (unified && sceneController.fixture) {
    import("./unified/workspace.mjs").then(({createWorkspace}) => {
      foundation = createWorkspace({
        controller: sceneController,
        scope: () => ({owner: currentUser?.id ?? null, home: state.currentSpaceId === "home" && isOwnerSpace(), world: state.mode === "world"}),
        openLegacy: openLegacyCraft, garden, economy,
      });
      foundation.sync();
    }).catch(error => console.error("Native Craft failed to load", error));
  }
})();
