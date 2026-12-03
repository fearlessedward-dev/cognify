// Cognify Universal Logic Engine: style-independent JSON rule evaluator with safety guards.
window.CognifyLogic = (function () {
  const MAX_SIGNAL_DEPTH = 8;
  const MAX_EXECUTIONS_PER_SEC = 20;
  const MAX_EVENT_LOG = 60;

  const TRIGGER_DEFS = [
    { id: "interact", label: "On interaction (Click / E)" },
    { id: "proximity_enter", label: "On proximity enter (Avatar nears)" },
    { id: "proximity_exit", label: "On proximity exit (Avatar leaves)" },
    { id: "signal", label: "On receiving a signal" },
    { id: "timer", label: "On timer (Repeating)" },
    { id: "var_change", label: "On variable change" }
  ];

  const CONDITION_DEFS = [
    { id: "none", label: "Always (No condition)" },
    { id: "var_equals", label: "Variable equals value" },
    { id: "var_gt", label: "Variable is greater than" },
    { id: "var_lt", label: "Variable is less than" },
    { id: "is_active", label: "Object is active" },
    { id: "is_inactive", label: "Object is inactive" },
    { id: "received_signal", label: "Has received signal" },
    { id: "engine_powered", label: "Engine is supplying power (ON)" },
    { id: "engine_unpowered", label: "Engine is NOT supplying power (OFF/None)" }
  ];

  const ACTION_DEFS = [
    { id: "send_signal", label: "Send signal to object" },
    { id: "move", label: "Move object" },
    { id: "rotate", label: "Rotate / Spin object" },
    { id: "color", label: "Change color" },
    { id: "toggle_light", label: "Toggle illumination" },
    { id: "visibility", label: "Show or hide object" },
    { id: "play_sound", label: "Play a sound" },
    { id: "display_message", label: "Display a message" },
    { id: "set_var", label: "Set or modify variable" },
    { id: "engine_power", label: "Switch engine ON / OFF" },
    { id: "drive", label: "Drive vehicle (requires engine power)" },
    { id: "wait", label: "Wait (delay seconds)" }
  ];

  const VALID_TRIGGERS = new Set(TRIGGER_DEFS.map(function (t) { return t.id; }));
  const VALID_CONDITIONS = new Set(CONDITION_DEFS.map(function (c) { return c.id; }));
  const VALID_ACTIONS = new Set(ACTION_DEFS.map(function (a) { return a.id; }));

  function clamp(num, min, max, fallback) {
    const n = Number(num);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function makeRuleId() {
    return "rule-" + Math.random().toString(36).slice(2, 8);
  }

  function sanitizeScalar(val) {
    if (typeof val === "boolean" || typeof val === "number") return val;
    const s = String(val === undefined || val === null ? "" : val).trim();
    if (s === "true") return true;
    if (s === "false") return false;
    if (s !== "" && !Number.isNaN(Number(s)) && s.length < 16) return Number(s);
    return s.slice(0, 120);
  }

  function validateAction(raw) {
    if (!raw || typeof raw !== "object" || !VALID_ACTIONS.has(raw.type)) {
      return { valid: false, error: "Unsupported action type" };
    }

    const targetId = typeof raw.targetId === "string" && raw.targetId.trim() ? raw.targetId.trim() : "self";
    const clean = { type: raw.type, targetId: targetId };

    switch (raw.type) {
      case "send_signal":
        clean.signalName = String(raw.signalName || "activate").trim().slice(0, 48) || "activate";
        break;
      case "move":
        clean.mode = raw.mode === "absolute" ? "absolute" : "offset";
        clean.dx = clamp(raw.dx, -12, 12, 0);
        clean.dy = clamp(raw.dy, -6, 6, 0);
        clean.dz = clamp(raw.dz, -12, 12, 0);
        clean.x = clamp(raw.x, -9.2, 9.2, 0);
        clean.y = clamp(raw.y, 0, 6, 0);
        clean.z = clamp(raw.z, -9.2, 9.2, 0);
        break;
      case "rotate":
        clean.mode = ["delta", "set", "start_spin", "stop_spin"].includes(raw.mode) ? raw.mode : "delta";
        clean.deg = clamp(raw.deg, -360, 360, 45);
        clean.speed = clamp(raw.speed, 0.01, 0.25, 0.05);
        break;
      case "color":
        clean.color = /^#[0-9a-fA-F]{6}$/.test(String(raw.color || "")) ? raw.color : "#38bdf8";
        break;
      case "toggle_light":
        clean.mode = ["toggle", "on", "off"].includes(raw.mode) ? raw.mode : "toggle";
        break;
      case "visibility":
        clean.mode = ["toggle", "show", "hide"].includes(raw.mode) ? raw.mode : "toggle";
        break;
      case "play_sound":
        clean.sound = ["chime", "boing", "alert", "click"].includes(raw.sound) ? raw.sound : "chime";
        break;
      case "display_message":
        clean.text = String(raw.text || "Hello from Cognify!").slice(0, 140);
        break;
      case "set_var":
        clean.varName = String(raw.varName || "active").trim().slice(0, 32) || "active";
        clean.op = ["set", "toggle", "increment"].includes(raw.op) ? raw.op : "set";
        clean.value = raw.value !== undefined ? sanitizeScalar(raw.value) : true;
        break;
      case "engine_power":
        clean.mode = ["toggle", "on", "off"].includes(raw.mode) ? raw.mode : "toggle";
        break;
      case "drive":
        clean.distance = clamp(raw.distance, -6, 6, 1.8);
        break;
      case "wait":
        clean.durationSec = clamp(raw.durationSec, 0.05, 60, 1);
        break;
    }

    return { valid: true, action: clean };
  }

  function validateRule(raw) {
    if (!raw || typeof raw !== "object") {
      return { valid: false, error: "Rule must be an object" };
    }
    const trig = raw.trigger || {};
    if (!VALID_TRIGGERS.has(trig.type)) {
      return { valid: false, error: "Invalid trigger type: " + String(trig.type) };
    }

    const cond = raw.condition || { type: "none" };
    const condType = cond.type || "none";
    if (!VALID_CONDITIONS.has(condType)) {
      return { valid: false, error: "Invalid condition type: " + String(condType) };
    }

    const rawActions = Array.isArray(raw.actions) ? raw.actions : [];
    if (rawActions.length === 0) {
      return { valid: false, error: "Rule must have at least one action" };
    }

    const cleanActions = [];
    for (let i = 0; i < Math.min(rawActions.length, 16); i++) {
      const checked = validateAction(rawActions[i]);
      if (!checked.valid) {
        return { valid: false, error: "Action #" + (i + 1) + ": " + checked.error };
      }
      cleanActions.push(checked.action);
    }

    const cleanRule = {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : makeRuleId(),
      name: String(raw.name || "Custom Behavior").trim().slice(0, 60) || "Custom Behavior",
      enabled: raw.enabled !== false,
      trigger: {
        type: trig.type,
        signalName: String(trig.signalName || "activate").trim().slice(0, 48),
        intervalSec: clamp(trig.intervalSec, 0.5, 3600, 5),
        varName: String(trig.varName || "").trim().slice(0, 32)
      },
      condition: {
        type: condType,
        targetId: typeof cond.targetId === "string" && cond.targetId.trim() ? cond.targetId.trim() : "self",
        varName: String(cond.varName || "active").trim().slice(0, 32),
        value: cond.value !== undefined ? sanitizeScalar(cond.value) : true,
        signalName: String(cond.signalName || "activate").trim().slice(0, 48)
      },
      actions: cleanActions
    };

    return { valid: true, rule: cleanRule };
  }

  function isEngine(obj) {
    return !!(obj && obj.role === "engine");
  }

  function isEnginePowered(obj) {
    return !!(isEngine(obj) && obj.vars && obj.vars.engineOn === true);
  }

  function getAttachedEngine(space, hostObj) {
    if (!space || !Array.isArray(space.objects) || !hostObj) return null;
    return space.objects.find(function (o) {
      return o && o.attachedToId === hostObj.id && isEngine(o);
    }) || null;
  }

  function isObjectPowered(space, obj) {
    if (!obj) return false;
    if (isEngine(obj)) return isEnginePowered(obj);
    const attached = getAttachedEngine(space, obj);
    return isEnginePowered(attached);
  }

  function syncAttachments(space) {
    if (!space || !Array.isArray(space.objects)) return;
    const byId = new Map();
    space.objects.forEach(function (o) {
      if (o && o.id) byId.set(o.id, o);
    });

    space.objects.forEach(function (o) {
      if (!o || !o.attachedToId) return;
      const host = byId.get(o.attachedToId);
      if (!host) {
        o.attachedToId = null;
        o.y = 0;
        return;
      }
      const offset = Array.isArray(o.attachOffset)
        ? o.attachOffset
        : (Array.isArray(host.mountOffset) ? host.mountOffset : [0, 0.75, 0.55]);
      const rot = host.rotation || 0;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const rx = (offset[0] || 0) * cosR + (offset[2] || 0) * sinR;
      const rz = -(offset[0] || 0) * sinR + (offset[2] || 0) * cosR;
      o.x = Number(((host.x || 0) + rx).toFixed(2));
      o.y = Number(((host.y || 0) + (offset[1] || 0)).toFixed(2));
      o.z = Number(((host.z || 0) + rz).toFixed(2));
      o.rotation = Number(((host.rotation || 0) + (o.attachYaw || 0)).toFixed(2));
    });
  }

  function driveVehicle(space, vehicleObj, distance) {
    if (!space || !vehicleObj) return { ok: false, reason: "Vehicle not found." };
    const engine = getAttachedEngine(space, vehicleObj);
    if (!engine) {
      return {
        ok: false,
        reason: 'Cannot drive: No engine installed in "' + (vehicleObj.label || "Car") + '". Install an Engine first!'
      };
    }
    if (!isEnginePowered(engine)) {
      return {
        ok: false,
        reason: 'Cannot drive: Engine "' + (engine.label || "Engine") + '" is OFF. Turn it on to supply power!'
      };
    }
    const dist = clamp(distance, -6, 6, 1.8);
    const rot = vehicleObj.rotation || 0;
    const nextX = clamp((vehicleObj.x || 0) + Math.sin(rot) * dist, -9.0, 9.0, vehicleObj.x || 0);
    const nextZ = clamp((vehicleObj.z || 0) + Math.cos(rot) * dist, -9.0, 9.0, vehicleObj.z || 0);
    const hitEdge = Math.abs(nextX - (vehicleObj.x || 0)) < 0.05 && Math.abs(nextZ - (vehicleObj.z || 0)) < 0.05;
    vehicleObj.x = Number(nextX.toFixed(2));
    vehicleObj.z = Number(nextZ.toFixed(2));
    syncAttachments(space);
    return {
      ok: true,
      engine: engine,
      hitEdge: hitEdge
    };
  }

  function ensureObjectDefaults(obj) {
    if (!obj) return;
    if (!obj.vars || typeof obj.vars !== "object") obj.vars = {};
    if (obj.vars.active === undefined) obj.vars.active = true;
    if (obj.role === "engine" && obj.vars.engineOn === undefined) obj.vars.engineOn = false;
    if (obj.visible === undefined) obj.visible = true;
    if (!Array.isArray(obj.logic)) obj.logic = [];
  }

  function createEngine(hooks) {
    let activeSpace = null;
    let activeSpaceId = null;
    const intervalIds = [];
    const pendingTimeoutIds = new Set();
    const rateWindowByObj = new Map();
    const receivedSignalsByObj = new Map();
    const nearbySet = new Set();
    const eventLog = [];

    function logEvent(level, sourceLabel, message) {
      const now = new Date();
      const stamp = now.toTimeString().slice(0, 8);
      eventLog.unshift({
        time: stamp,
        level: level,
        source: sourceLabel || "System",
        message: message
      });
      if (eventLog.length > MAX_EVENT_LOG) eventLog.length = MAX_EVENT_LOG;
      if (hooks.onLogUpdated) hooks.onLogUpdated();
    }

    function clearTimersAndPending() {
      while (intervalIds.length > 0) {
        clearInterval(intervalIds.pop());
      }
      pendingTimeoutIds.forEach(function (tid) {
        clearTimeout(tid);
      });
      pendingTimeoutIds.clear();
    }

    function cleanup() {
      clearTimersAndPending();
      nearbySet.clear();
      rateWindowByObj.clear();
      receivedSignalsByObj.clear();
      activeSpace = null;
      activeSpaceId = null;
    }

    function findObjectById(id) {
      if (!activeSpace || !Array.isArray(activeSpace.objects)) return null;
      return activeSpace.objects.find(function (o) {
        return o.id === id;
      }) || null;
    }

    function resolveTargets(sourceObj, targetId) {
      if (!activeSpace || !Array.isArray(activeSpace.objects)) return [];
      if (!targetId || targetId === "self") return sourceObj ? [sourceObj] : [];
      if (targetId === "all_lights") {
        return activeSpace.objects.filter(function (o) {
          return o.type === "lamp" || (o.label || "").toLowerCase().includes("light");
        });
      }
      if (targetId === "all_objects") {
        return activeSpace.objects.slice();
      }
      const found = findObjectById(targetId);
      return found ? [found] : [];
    }

    function canExecuteObject(obj) {
      const now = Date.now();
      const history = (rateWindowByObj.get(obj.id) || []).filter(function (ts) {
        return now - ts < 1000;
      });
      if (history.length >= MAX_EXECUTIONS_PER_SEC) {
        logEvent("warn", obj.label || obj.id, "Rate limit reached (>20 triggers/sec); paused to prevent freeze.");
        rateWindowByObj.set(obj.id, history);
        return false;
      }
      history.push(now);
      rateWindowByObj.set(obj.id, history);
      return true;
    }

    function evaluateCondition(obj, condition, triggerPayload) {
      ensureObjectDefaults(obj);
      const c = condition || { type: "none" };
      switch (c.type) {
        case "none":
          return true;
        case "var_equals": {
          const current = obj.vars[c.varName];
          return String(current) === String(c.value);
        }
        case "var_gt":
          return Number(obj.vars[c.varName]) > Number(c.value);
        case "var_lt":
          return Number(obj.vars[c.varName]) < Number(c.value);
        case "is_active":
          return obj.vars.active !== false;
        case "is_inactive":
          return obj.vars.active === false;
        case "received_signal": {
          const hist = receivedSignalsByObj.get(obj.id);
          if (triggerPayload && triggerPayload.signalName === c.signalName) return true;
          return !!(hist && hist.has(c.signalName));
        }
        case "engine_powered": {
          if (c.targetId === "attached_engine") return isEnginePowered(getAttachedEngine(activeSpace, obj));
          if (!c.targetId || c.targetId === "self") return isObjectPowered(activeSpace, obj);
          return isEnginePowered(findObjectById(c.targetId));
        }
        case "engine_unpowered": {
          if (c.targetId === "attached_engine") return !isEnginePowered(getAttachedEngine(activeSpace, obj));
          if (!c.targetId || c.targetId === "self") return !isObjectPowered(activeSpace, obj);
          return !isEnginePowered(findObjectById(c.targetId));
        }
        default:
          return false;
      }
    }

    function setObjectVar(targetObj, varName, newValue, depth) {
      ensureObjectDefaults(targetObj);
      const prev = targetObj.vars[varName];
      if (prev === newValue) return false;
      targetObj.vars[varName] = newValue;
      logEvent("info", targetObj.label || targetObj.id, "Set " + varName + " = " + String(newValue));
      fireTrigger(targetObj, "var_change", { varName: varName, value: newValue }, depth + 1);
      return true;
    }

    function executeActionList(sourceObj, actions, startIndex, depth, spaceToken) {
      if (spaceToken !== activeSpaceId || !activeSpace) return;
      if (depth >= MAX_SIGNAL_DEPTH) {
        logEvent("warn", sourceObj.label || sourceObj.id, "Stopped potential signal loop (max depth " + MAX_SIGNAL_DEPTH + ").");
        return;
      }

      let mutatedScene = false;
      for (let i = startIndex; i < actions.length; i++) {
        const act = actions[i];

        if (act.type === "wait") {
          const delayMs = Math.round(clamp(act.durationSec, 0.05, 60, 1) * 1000);
          if (mutatedScene && hooks.onSpaceMutated) hooks.onSpaceMutated();
          const tid = setTimeout(function () {
            pendingTimeoutIds.delete(tid);
            executeActionList(sourceObj, actions, i + 1, depth, spaceToken);
          }, delayMs);
          pendingTimeoutIds.add(tid);
          return;
        }

        const targets = resolveTargets(sourceObj, act.targetId);
        if (targets.length === 0) {
          logEvent("warn", sourceObj.label || sourceObj.id, 'Skipped "' + act.type + '": target "' + act.targetId + '" not found.');
          continue;
        }

        targets.forEach(function (targetObj) {
          ensureObjectDefaults(targetObj);

          switch (act.type) {
            case "send_signal": {
              let sigSet = receivedSignalsByObj.get(targetObj.id);
              if (!sigSet) {
                sigSet = new Set();
                receivedSignalsByObj.set(targetObj.id, sigSet);
              }
              sigSet.add(act.signalName);
              logEvent("info", sourceObj.label || sourceObj.id, 'Sent signal "' + act.signalName + '" -> ' + (targetObj.label || targetObj.id));
              fireTrigger(targetObj, "signal", { signalName: act.signalName, fromId: sourceObj.id }, depth + 1);
              break;
            }

            case "move": {
              if (act.mode === "absolute") {
                targetObj.x = act.x;
                targetObj.y = act.y;
                targetObj.z = act.z;
              } else {
                targetObj.x = clamp((targetObj.x || 0) + act.dx, -9.2, 9.2, 0);
                targetObj.y = clamp((targetObj.y || 0) + act.dy, 0, 6, 0);
                targetObj.z = clamp((targetObj.z || 0) + act.dz, -9.2, 9.2, 0);
              }
              mutatedScene = true;
              logEvent("info", targetObj.label || targetObj.id, "Moved to (" + targetObj.x + ", " + (targetObj.y || 0) + ", " + targetObj.z + ")");
              break;
            }

            case "rotate": {
              if (act.mode === "start_spin") {
                targetObj.vars.spinSpeed = act.speed || 0.05;
                logEvent("info", targetObj.label || targetObj.id, "Started spinning");
              } else if (act.mode === "stop_spin") {
                targetObj.vars.spinSpeed = 0;
                logEvent("info", targetObj.label || targetObj.id, "Stopped spinning");
              } else if (act.mode === "set") {
                targetObj.rotation = Number(((act.deg * Math.PI) / 180).toFixed(3));
                mutatedScene = true;
              } else {
                targetObj.rotation = Number((((targetObj.rotation || 0) + (act.deg * Math.PI) / 180)).toFixed(3));
                mutatedScene = true;
              }
              break;
            }

            case "color": {
              targetObj.color = act.color;
              if (Array.isArray(targetObj.parts) && targetObj.parts.length > 0) {
                targetObj.parts.forEach(function (p) {
                  p.color = act.color;
                });
              }
              mutatedScene = true;
              logEvent("info", targetObj.label || targetObj.id, "Changed color to " + act.color);
              break;
            }

            case "toggle_light": {
              const prevLit = targetObj.isLit !== false;
              if (act.mode === "on") targetObj.isLit = true;
              else if (act.mode === "off") targetObj.isLit = false;
              else targetObj.isLit = !prevLit;
              mutatedScene = true;
              logEvent("info", targetObj.label || targetObj.id, "Light turned " + (targetObj.isLit ? "ON" : "OFF"));
              break;
            }

            case "visibility": {
              const prevVis = targetObj.visible !== false;
              if (act.mode === "show") targetObj.visible = true;
              else if (act.mode === "hide") targetObj.visible = false;
              else targetObj.visible = !prevVis;
              mutatedScene = true;
              logEvent("info", targetObj.label || targetObj.id, targetObj.visible ? "Shown" : "Hidden");
              break;
            }

            case "play_sound":
              if (hooks.onPlaySound) hooks.onPlaySound(act.sound || "chime");
              logEvent("info", targetObj.label || targetObj.id, "Played sound: " + (act.sound || "chime"));
              break;

            case "display_message":
              if (hooks.onDisplayMessage) hooks.onDisplayMessage(act.text);
              logEvent("info", targetObj.label || targetObj.id, 'Message: "' + act.text + '"');
              break;

            case "set_var": {
              const curr = targetObj.vars[act.varName];
              let next = act.value;
              if (act.op === "toggle") {
                next = !(curr === true || curr === "true");
              } else if (act.op === "increment") {
                next = (Number(curr) || 0) + (Number(act.value) || 1);
              }
              if (setObjectVar(targetObj, act.varName, next, depth)) {
                mutatedScene = true;
              }
              break;
            }

            case "engine_power": {
              if (!isEngine(targetObj)) {
                logEvent("warn", targetObj.label || targetObj.id, "Ignored engine_power: item does not have the Engine role.");
                break;
              }
              const nextOn = act.mode === "on" ? true : act.mode === "off" ? false : !isEnginePowered(targetObj);
              if (setObjectVar(targetObj, "engineOn", nextOn, depth)) {
                mutatedScene = true;
              }
              logEvent("info", targetObj.label || targetObj.id, "Engine power " + (nextOn ? "ON" : "OFF"));
              break;
            }

            case "drive": {
              const res = driveVehicle(activeSpace, targetObj, act.distance);
              if (!res.ok) {
                logEvent("warn", targetObj.label || targetObj.id, res.reason);
                if (hooks.onDisplayMessage) hooks.onDisplayMessage(res.reason);
              } else {
                mutatedScene = true;
                logEvent("info", targetObj.label || targetObj.id, "Drove forward powered by " + res.engine.label);
              }
              break;
            }
          }
        });
      }

      if (mutatedScene) {
        syncAttachments(activeSpace);
        if (hooks.onSpaceMutated) hooks.onSpaceMutated();
      }
    }

    function dispatchRuleBatch(obj, rawRules, triggerLabel, payload, depth) {
      const validRules = [];
      rawRules.forEach(function (rawRule) {
        const checked = validateRule(rawRule);
        if (!checked.valid) {
          logEvent("error", obj.label || obj.id, "Invalid rule skipped: " + checked.error);
          return;
        }
        validRules.push(checked.rule);
      });

      // Evaluate all IF conditions against the pre-execution snapshot so one rule mutating vars does not double-trigger a sibling branch on the same event.
      const matched = validRules.filter(function (rule) {
        return evaluateCondition(obj, rule.condition, payload);
      });
      if (matched.length === 0) return false;
      if (!canExecuteObject(obj)) return false;

      matched.forEach(function (rule) {
        logEvent("info", obj.label || obj.id, 'Rule "' + rule.name + '" triggered (' + triggerLabel + ")");
        executeActionList(obj, rule.actions, 0, depth, activeSpaceId);
      });
      return true;
    }

    function fireTrigger(obj, triggerType, payload, depth) {
      if (!activeSpace || !obj) return false;
      ensureObjectDefaults(obj);
      const currentDepth = depth || 0;
      if (currentDepth >= MAX_SIGNAL_DEPTH) {
        logEvent("warn", obj.label || obj.id, "Blocked trigger loop at depth " + currentDepth + ".");
        return false;
      }

      const rules = (obj.logic || []).filter(function (r) {
        if (!r || r.enabled === false || !r.trigger || r.trigger.type !== triggerType) return false;
        if (triggerType === "signal") {
          const expected = (r.trigger.signalName || "").trim();
          const incoming = payload && payload.signalName ? payload.signalName : "";
          return expected === "*" || expected === incoming;
        }
        if (triggerType === "var_change") {
          const expectedVar = (r.trigger.varName || "").trim();
          return !expectedVar || expectedVar === (payload && payload.varName);
        }
        return true;
      });

      if (rules.length === 0) return false;
      return dispatchRuleBatch(obj, rules, triggerType, payload, currentDepth);
    }

    function syncSpace(space) {
      clearTimersAndPending();
      nearbySet.clear();
      activeSpace = space || null;
      activeSpaceId = space ? space.id : null;
      if (!space || !Array.isArray(space.objects)) return;

      space.objects.forEach(function (obj) {
        ensureObjectDefaults(obj);
        const timerBuckets = new Map();

        (obj.logic || []).forEach(function (rawRule) {
          if (!rawRule || rawRule.enabled === false) return;
          const checked = validateRule(rawRule);
          if (!checked.valid) {
            logEvent("error", obj.label || obj.id, "Ignored invalid timer rule: " + checked.error);
            return;
          }
          const rule = checked.rule;
          if (rule.trigger.type === "timer") {
            const ms = Math.round(clamp(rule.trigger.intervalSec, 0.5, 3600, 5) * 1000);
            if (!timerBuckets.has(ms)) timerBuckets.set(ms, []);
            timerBuckets.get(ms).push(rule);
          }
        });

        timerBuckets.forEach(function (rulesForInterval, ms) {
          const spaceToken = activeSpaceId;
          const tid = setInterval(function () {
            if (spaceToken !== activeSpaceId || !activeSpace) return;
            const liveObj = findObjectById(obj.id);
            if (!liveObj) return;
            dispatchRuleBatch(liveObj, rulesForInterval, "timer", null, 0);
          }, ms);
          intervalIds.push(tid);
        });
      });
    }

    function updateAvatarProximity(avatarX, avatarZ) {
      if (!activeSpace || !Array.isArray(activeSpace.objects)) return;
      const presentIds = new Set();

      activeSpace.objects.forEach(function (obj) {
        presentIds.add(obj.id);
        const rules = obj.logic || [];
        const hasProx = rules.some(function (r) {
          return r && r.enabled !== false && r.trigger && (r.trigger.type === "proximity_enter" || r.trigger.type === "proximity_exit");
        });
        if (!hasProx) return;

        const radius = Number(obj.proximityRadius) || 3.2;
        const dist = Math.hypot((obj.x || 0) - avatarX, (obj.z || 0) - avatarZ);
        const inside = dist <= radius;
        const wasInside = nearbySet.has(obj.id);

        if (inside && !wasInside) {
          nearbySet.add(obj.id);
          fireTrigger(obj, "proximity_enter", { distance: dist }, 0);
        } else if (!inside && wasInside) {
          nearbySet.delete(obj.id);
          fireTrigger(obj, "proximity_exit", { distance: dist }, 0);
        }
      });

      // Prune deleted object ids from proximity set
      Array.from(nearbySet).forEach(function (id) {
        if (!presentIds.has(id)) nearbySet.delete(id);
      });
    }

    function testRuleImmediately(obj, rule) {
      if (!obj || !rule) return false;
      const checked = validateRule(rule);
      if (!checked.valid) {
        logEvent("error", obj.label || obj.id, "Test failed validation: " + checked.error);
        return false;
      }
      logEvent("info", obj.label || obj.id, 'Manually tested rule "' + checked.rule.name + '"');
      executeActionList(obj, checked.rule.actions, 0, 0, activeSpaceId);
      return true;
    }

    return {
      syncSpace: syncSpace,
      cleanup: cleanup,
      fireInteract: function (obj) {
        return fireTrigger(obj, "interact", {}, 0);
      },
      updateAvatarProximity: updateAvatarProximity,
      testRuleImmediately: testRuleImmediately,
      getEventLog: function () {
        return eventLog.slice();
      },
      clearEventLog: function () {
        eventLog.length = 0;
        if (hooks.onLogUpdated) hooks.onLogUpdated();
      }
    };
  }

  return {
    TRIGGER_DEFS,
    CONDITION_DEFS,
    ACTION_DEFS,
    validateAction,
    validateRule,
    ensureObjectDefaults,
    isEngine,
    isEnginePowered,
    getAttachedEngine,
    isObjectPowered,
    syncAttachments,
    driveVehicle,
    createEngine
  };
})();
