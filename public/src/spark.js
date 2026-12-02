// Spark AI Co-Builder: built-in zero-cost guided brain + optional BYO-AI adapter.
window.CognifySpark = (function () {
  function pickFreeSpot(existingObjects, preferredX, preferredZ) {
    const objs = existingObjects || [];
    let x = preferredX;
    let z = preferredZ;
    for (let attempt = 0; attempt < 12; attempt++) {
      const clash = objs.some(function (o) {
        return Math.hypot((o.x || 0) - x, (o.z || 0) - z) < 2.1;
      });
      if (!clash) return { x: Number(x.toFixed(1)), z: Number(z.toFixed(1)) };
      const angle = attempt * 0.9;
      const radius = 2.5 + attempt * 0.65;
      x = Math.cos(angle) * radius;
      z = Math.sin(angle) * radius;
    }
    return { x: Number(x.toFixed(1)), z: Number(z.toFixed(1)) };
  }

  function parseSecondsFromText(text) {
    const numMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:sec|second|seconds|s)\b/i);
    if (numMatch) return Math.max(0.5, Math.min(3600, Number(numMatch[1])));
    const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, thirty: 30 };
    for (const word of Object.keys(words)) {
      if (new RegExp("\\b" + word + "\\b", "i").test(text)) return words[word];
    }
    return 5;
  }

  function findObjectForPhrase(objects, selectedId, keywordRegex) {
    if (selectedId) {
      const sel = objects.find(function (o) { return o.id === selectedId; });
      if (sel && (!keywordRegex || keywordRegex.test((sel.label || "") + " " + (sel.type || "")))) {
        return sel;
      }
    }
    if (keywordRegex) {
      const match = objects.find(function (o) {
        return keywordRegex.test((o.label || "") + " " + (o.type || ""));
      });
      if (match) return match;
    }
    return selectedId ? objects.find(function (o) { return o.id === selectedId; }) : null;
  }

  function tryBuildLogicFromPrompt(promptText, context) {
    const p = (promptText || "").toLowerCase();
    const space = context.currentSpace || { objects: [] };
    const objects = space.objects || [];
    const selId = context.selectedObjectId;

    if (/\bdemo\s*a\b|\bconnected objects\b/.test(p)) {
      return { reply: "Loaded Demonstration A (Button + Door + Light)! Click the Control Button or walk up and press E.", actions: [{ type: "load_demo", demoKey: "connected" }] };
    }
    if (/\bdemo\s*b\b|\bautomated environment\b/.test(p)) {
      return { reply: "Loaded Demonstration B (Proximity Sensor + Light)! Walk your Avatar onto the sensor pad with WASD.", actions: [{ type: "load_demo", demoKey: "proximity" }] };
    }
    if (/\bdemo\s*c\b|\bcustom machine\b/.test(p)) {
      return { reply: "Loaded Demonstration C (Switch + Rotating Rotor)! Click the Machine Switch or press E near it.", actions: [{ type: "load_demo", demoKey: "machine" }] };
    }

    // 0. Plain-English Engine Power Control ("Turn this engine on", "Turn this engine off")
    const selectedForEngineCheck = selId ? objects.find(function (o) { return o.id === selId; }) : null;
    const mentionsEngineWord = /\b(engine|motor|reactor)\b/.test(p);
    const mentionsNonEngineObj = /\b(light|lights|lamp|lamps|door|switch|button|platform|fountain|sign)\b/.test(p);
    if (
      /\b(turn|switch|power|start|stop|toggle)\b/.test(p) &&
      (mentionsEngineWord ||
        (!mentionsNonEngineObj &&
          /\bthis\b/.test(p) &&
          /\b(on|off)\b/.test(p) &&
          !/\binto\b/.test(p) &&
          selectedForEngineCheck &&
          (selectedForEngineCheck.role === "engine" || selectedForEngineCheck.hasEngineMount)))
    ) {
      const wantOn = /\b(on|start|activate)\b/.test(p) ? true : /\b(off|stop|deactivate)\b/.test(p) ? false : "toggle";
      const selected = selId ? objects.find(function (o) { return o.id === selId; }) : null;

      let targetEngine = null;
      if (selected && selected.role === "engine") {
        targetEngine = selected;
      } else if (selected && selected.hasEngineMount) {
        targetEngine = objects.find(function (o) { return o.attachedToId === selected.id && o.role === "engine"; }) || null;
      } else if (!selected) {
        targetEngine = objects.find(function (o) { return o.role === "engine"; }) || null;
      }

      if (!targetEngine) {
        if (selected && selected.role !== "engine") {
          return {
            reply:
              '"' + (selected.label || selected.type) + '" does not have the Engine role assigned yet. Give it the "Use as Engine" role in Custom Craft or the Inspector first!',
            actions: []
          };
        }
        return {
          reply: "Select an item with the Engine role (or a Car Chassis with an engine installed), then tell me to turn it on or off!",
          actions: []
        };
      }

      const verb = wantOn === true ? "ON" : wantOn === false ? "OFF" : "toggled";
      return {
        reply: 'Turned engine "' + (targetEngine.label || "Engine") + '" ' + verb + ".",
        actions: [{ type: "set_engine_power", targetObjectId: targetEngine.id, on: wantOn }]
      };
    }

    // 1. "Make this switch activate all the lights in my Space"
    if (/\ball\b.*\blight(s)?\b|\bevery\b.*\blight\b/.test(p) && /\b(switch|button|activate|turn|toggle|make)\b/.test(p)) {
      const sw = findObjectForPhrase(objects, selId, /\b(switch|button|lever|pad)\b/) || findObjectForPhrase(objects, selId, null);
      if (!sw) {
        return { reply: "Select or place a switch/button first, then ask me again to link it to all lights!", actions: [] };
      }
      return {
        reply: 'Added toggle rules to "' + sw.label + '" so interacting with it activates/deactivates all lights in your Space! You can inspect or undo this in the Logic Workshop.',
        actions: [
          {
            type: "add_logic_rule",
            targetObjectId: sw.id,
            rule: {
              name: "Activate All Lights",
              trigger: { type: "interact" },
              condition: { type: "is_inactive" },
              actions: [
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: true },
                { type: "toggle_light", targetId: "all_lights", mode: "on" },
                { type: "play_sound", targetId: "self", sound: "chime" },
                { type: "display_message", targetId: "self", text: sw.label + ": All lights ON!" }
              ]
            }
          },
          {
            type: "add_logic_rule",
            targetObjectId: sw.id,
            rule: {
              name: "Deactivate All Lights",
              trigger: { type: "interact" },
              condition: { type: "is_active" },
              actions: [
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: false },
                { type: "toggle_light", targetId: "all_lights", mode: "off" },
                { type: "play_sound", targetId: "self", sound: "click" },
                { type: "display_message", targetId: "self", text: sw.label + ": All lights OFF!" }
              ]
            }
          }
        ]
      };
    }

    // 2. "Make this button open that door"
    if (/\bbutton\b.*\bdoor\b|\bswitch\b.*\bdoor\b|\bopen\b.*\bdoor\b/.test(p)) {
      const btn = findObjectForPhrase(objects, selId, /\b(button|switch)\b/) || findObjectForPhrase(objects, selId, null);
      const door = objects.find(function (o) {
        return (!btn || o.id !== btn.id) && /\bdoor\b|\bgate\b|\barch\b/i.test((o.label || "") + " " + (o.type || ""));
      });
      if (!btn || !door) {
        return {
          reply: "Place both a Button and a Door (from the Drag & Drop tray below, or click 'Load Demo A' in Logic Workshop), then ask me again!",
          actions: []
        };
      }
      return {
        reply: 'Connected "' + btn.label + '" to "' + door.label + '"! Pressing the button now sends an open/close signal to the door.',
        actions: [
          {
            type: "add_logic_rule",
            targetObjectId: btn.id,
            rule: {
              name: "Open " + door.label,
              trigger: { type: "interact" },
              condition: { type: "is_inactive" },
              actions: [
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: true },
                { type: "send_signal", targetId: door.id, signalName: "open" },
                { type: "display_message", targetId: "self", text: "Opened " + door.label }
              ]
            }
          },
          {
            type: "add_logic_rule",
            targetObjectId: btn.id,
            rule: {
              name: "Close " + door.label,
              trigger: { type: "interact" },
              condition: { type: "is_active" },
              actions: [
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: false },
                { type: "send_signal", targetId: door.id, signalName: "close" },
                { type: "display_message", targetId: "self", text: "Closed " + door.label }
              ]
            }
          },
          {
            type: "add_logic_rule",
            targetObjectId: door.id,
            rule: {
              name: "Swing Open on Signal",
              trigger: { type: "signal", signalName: "open" },
              condition: { type: "none" },
              actions: [{ type: "rotate", targetId: "self", mode: "set", deg: 85 }]
            }
          },
          {
            type: "add_logic_rule",
            targetObjectId: door.id,
            rule: {
              name: "Swing Closed on Signal",
              trigger: { type: "signal", signalName: "close" },
              condition: { type: "none" },
              actions: [{ type: "rotate", targetId: "self", mode: "set", deg: 0 }]
            }
          }
        ]
      };
    }

    // 3. "Make this light turn on when someone enters the room"
    if (/\b(light|lamp)\b/.test(p) && /\b(enter|near|close|approach|walk|room|proximity)\b/.test(p)) {
      const light = findObjectForPhrase(objects, selId, /\b(light|lamp)\b/) || findObjectForPhrase(objects, selId, null);
      if (!light) {
        return { reply: "Drop or select a Light/Lamp first so I can attach the proximity automation!", actions: [] };
      }
      return {
        reply: 'Added proximity automation to "' + light.label + '"! It now turns ON when your Avatar walks near and turns OFF when you leave.',
        actions: [
          {
            type: "add_logic_rule",
            targetObjectId: light.id,
            rule: {
              name: "Auto On on Enter",
              trigger: { type: "proximity_enter" },
              condition: { type: "none" },
              actions: [
                { type: "toggle_light", targetId: "self", mode: "on" },
                { type: "display_message", targetId: "self", text: light.label + " turned ON (nearby)" }
              ]
            }
          },
          {
            type: "add_logic_rule",
            targetObjectId: light.id,
            rule: {
              name: "Auto Off on Exit",
              trigger: { type: "proximity_exit" },
              condition: { type: "none" },
              actions: [
                { type: "toggle_light", targetId: "self", mode: "off" },
                { type: "display_message", targetId: "self", text: light.label + " turned OFF (left area)" }
              ]
            }
          }
        ]
      };
    }

    // 4. "Make this fountain change colors every five seconds"
    if (/\b(color|colors|colour)\b/.test(p) && /\b(every|second|seconds|timer)\b/.test(p)) {
      const target = findObjectForPhrase(objects, selId, /\b(fountain|lamp|crystal|sculpture|pad|rotor)\b/) || findObjectForPhrase(objects, selId, null);
      if (!target) {
        return { reply: "Select or generate an object (like a fountain) first, then tell me to change its colors on a timer!", actions: [] };
      }
      const sec = parseSecondsFromText(p);
      return {
        reply: 'Added a ' + sec + '-second color-cycling timer to "' + target.label + '"! Open Logic Workshop anytime to tweak the timing or colors.',
        actions: [
          {
            type: "add_logic_rule",
            targetObjectId: target.id,
            rule: {
              name: "Cycle Color A (" + sec + "s)",
              trigger: { type: "timer", intervalSec: sec },
              condition: { type: "is_active" },
              actions: [
                { type: "color", targetId: "self", color: "#22d3ee" },
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: false }
              ]
            }
          },
          {
            type: "add_logic_rule",
            targetObjectId: target.id,
            rule: {
              name: "Cycle Color B (" + sec + "s)",
              trigger: { type: "timer", intervalSec: sec },
              condition: { type: "is_inactive" },
              actions: [
                { type: "color", targetId: "self", color: "#ec4899" },
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: true }
              ]
            }
          }
        ]
      };
    }

    // 5. "Make this platform move when I interact with it"
    if (/\b(platform|object|block|table|bench|pad|it|this)\b/.test(p) && /\bmove\b/.test(p) && /\b(interact|click|press|use)\b/.test(p)) {
      const target = findObjectForPhrase(objects, selId, /\b(platform|pad|block|bench|table|door)\b/) || findObjectForPhrase(objects, selId, null);
      if (!target) {
        return { reply: "Select an object in your 3D Space first, then ask me to make it move when interacted with!", actions: [] };
      }
      return {
        reply: 'Added an interactive movement rule to "' + target.label + '"! Click it or press E nearby to raise/move it back and forth.',
        actions: [
          {
            type: "add_logic_rule",
            targetObjectId: target.id,
            rule: {
              name: "Move Up / Forward",
              trigger: { type: "interact" },
              condition: { type: "is_active" },
              actions: [
                { type: "move", targetId: "self", mode: "offset", dx: 0, dy: 1.5, dz: 0 },
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: false },
                { type: "display_message", targetId: "self", text: target.label + " moved up!" }
              ]
            }
          },
          {
            type: "add_logic_rule",
            targetObjectId: target.id,
            rule: {
              name: "Return Down",
              trigger: { type: "interact" },
              condition: { type: "is_inactive" },
              actions: [
                { type: "move", targetId: "self", mode: "offset", dx: 0, dy: -1.5, dz: 0 },
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: true },
                { type: "display_message", targetId: "self", text: target.label + " returned!" }
              ]
            }
          }
        ]
      };
    }

    return null;
  }

  function runBuiltinSpark(promptText, context) {
    const p = (promptText || "").toLowerCase();
    const actions = [];
    const notes = [];
    const space = context.currentSpace;
    const objects = (space && space.objects) || [];

    const logicAttempt = tryBuildLogicFromPrompt(promptText, context);
    if (logicAttempt) {
      return logicAttempt;
    }

    if (/\b(undo|go back|revert)\b/.test(p)) {
      return {
        reply: "Done! I undid the last change to your Space.",
        actions: [{ type: "undo" }]
      };
    }

    if (/\b(clear|empty|wipe|start over)\b/.test(p)) {
      return {
        reply: "Cleared the floor for a fresh start! What should we place first—a cabin, trees, or your social feed wall?",
        actions: [{ type: "clear_objects" }]
      };
    }

    // Full themed scenes
    if (/\b(cabin|cottage|forest|woods|camp)\b/.test(p)) {
      const sceneObjects = [
        { type: "cabin", label: "Cozy Cabin", x: -2.2, z: -3.6, rotation: 0, color: "#bc6c25" },
        { type: "tree", label: "Pine Tree", x: -6.2, z: -4.2, rotation: 0, color: "#2d6a4f" },
        { type: "tree", label: "Oak Tree", x: 5.8, z: -4.0, rotation: 0, color: "#40916c" },
        { type: "couch", label: "Lounge Couch", x: 2.2, z: 0.4, rotation: -0.4, color: "#e07a5f" },
        { type: "lamp", label: "Warm Lantern", x: 0.2, z: -1.0, rotation: 0, color: "#ffd166" }
      ];
      if (/\b(feed|social|wall|post)\b/.test(p)) {
        sceneObjects.push({
          type: "feed_wall",
          label: "My Social Feed",
          x: 4.0,
          z: -2.8,
          rotation: -0.45,
          color: "#6c8cff"
        });
      }
      actions.push({
        type: "replace_scene",
        title: "Cozy Cabin Retreat",
        atmosphere: "sunset",
        objects: sceneObjects
      });
      return {
        reply:
          "Built your Cozy Cabin Retreat! I placed a cabin, trees, a warm lantern, and a lounge couch" +
          (/\b(feed|social|wall|post)\b/.test(p) ? " plus your live Social Feed Wall." : ".") +
          " Want me to add a Guestbook or a Portal door next?",
        actions: actions
      };
    }

    if (/\b(neon|cyber|rooftop|arcade|futuristic|sci-fi|scifi|tron)\b/.test(p) && !/\bswitch\b.*\bstyle\b/.test(p)) {
      const sceneObjects = [
        { type: "arch", label: "Neon Gateway", x: 0, z: -5.2, rotation: 0, color: "#22d3ee" },
        { type: "pillar", label: "Glow Pillar Left", x: -4.5, z: -3.5, rotation: 0, color: "#a855f7" },
        { type: "pillar", label: "Glow Pillar Right", x: 4.5, z: -3.5, rotation: 0, color: "#ec4899" },
        { type: "couch", label: "VIP Booth", x: -3.2, z: 1.5, rotation: 0.5, color: "#3b82f6" },
        { type: "feed_wall", label: "Live Social Wall", x: 0, z: -2.2, rotation: 0, color: "#22d3ee" }
      ];
      if (/\b(synth|music|drum|pad|game|widget)\b/.test(p)) {
        sceneObjects.push({
          type: "custom_widget",
          templateId: "synth",
          label: "8-Pad Synth Mini-App",
          x: 3.6,
          z: 1.4,
          rotation: -0.5,
          color: "#ec4899"
        });
      }
      actions.push({
        type: "replace_scene",
        title: "Neon Cyber Rooftop",
        style: "cyber",
        atmosphere: "midnight",
        objects: sceneObjects
      });
      return {
        reply:
          "Transformed your Space into a Neon Cyber Rooftop! I switched to Neon Cyber style, added glowing pillars, a VIP booth, and your live Social Wall. Click any object to move it or test it!",
        actions: actions
      };
    }

    // Style changes
    if (/\bvoxel\b|\bblocky\b|\bminecraft\b|\blego\b/.test(p)) {
      actions.push({ type: "set_style", style: "voxel" });
      notes.push("switched to Voxel (Blocky) style");
    } else if (/\bcozy\b|\bsmooth\b|\btoy\b/.test(p)) {
      actions.push({ type: "set_style", style: "cozy" });
      notes.push("switched to Smooth Cozy style");
    } else if (/\bcyber\b|\bneon\b/.test(p)) {
      actions.push({ type: "set_style", style: "cyber" });
      notes.push("switched to Neon Cyber style");
    } else if (/\bminimal\b|\bstudio\b|\bclean\b/.test(p)) {
      actions.push({ type: "set_style", style: "minimal" });
      notes.push("switched to Minimal Studio style");
    }

    // Atmosphere changes
    if (/\bsunset\b|\bwarm\b|\bevening\b/.test(p)) {
      actions.push({ type: "set_atmosphere", atmosphere: "sunset" });
      notes.push("set the sky to sunset");
    } else if (/\bmidnight\b|\bnight\b|\bdark\b/.test(p)) {
      actions.push({ type: "set_atmosphere", atmosphere: "midnight" });
      notes.push("set the sky to midnight");
    } else if (/\baurora\b|\bnorthern\b/.test(p)) {
      actions.push({ type: "set_atmosphere", atmosphere: "aurora" });
      notes.push("set the sky to aurora glow");
    } else if (/\bday\b|\bsunny\b|\bbright\b/.test(p)) {
      actions.push({ type: "set_atmosphere", atmosphere: "daylight" });
      notes.push("set the sky to daylight");
    }

    // Individual widgets & props
    if (/\b(feed|wall|social|posts)\b/.test(p)) {
      const spot = pickFreeSpot(objects, 0, -4.0);
      actions.push({
        type: "add_object",
        object: { type: "feed_wall", label: "My Social Feed", x: spot.x, z: spot.z, rotation: 0, color: "#6c8cff" }
      });
      notes.push("added your live Social Feed Wall");
    }

    if (/\b(guestbook|guest book|sign|notes)\b/.test(p)) {
      const spot = pickFreeSpot(objects, -3.0, 2.0);
      actions.push({
        type: "add_object",
        object: { type: "guestbook", label: "Space Guestbook", x: spot.x, z: spot.z, rotation: 0.3, color: "#fbbf24" }
      });
      notes.push("added a Guestbook kiosk");
    }

    if (/\b(portal|door|maya|kai|visit|friend)\b/.test(p)) {
      const toKai = /\bkai\b|\barcade\b/.test(p);
      const targetId = toKai ? "kai-arcade" : "maya-garden";
      const label = toKai ? "Portal: @kai's Arcade" : "Portal: @maya's Garden";
      const spot = pickFreeSpot(objects, 3.8, 2.0);
      actions.push({
        type: "add_object",
        object: {
          type: "portal",
          label: label,
          targetSpaceId: targetId,
          x: spot.x,
          z: spot.z,
          rotation: -0.35,
          color: toKai ? "#22d3ee" : "#34d399"
        }
      });
      notes.push("placed a Portal door to " + (toKai ? "@kai's Neon Arcade" : "@maya's Sky Garden"));
    }

    if (/\b(synth|music|drum|piano|pad)\b/.test(p)) {
      const spot = pickFreeSpot(objects, 2.8, 0.5);
      actions.push({
        type: "add_object",
        object: {
          type: "custom_widget",
          templateId: "synth",
          label: "8-Pad Synth Mini-App",
          x: spot.x,
          z: spot.z,
          rotation: -0.25,
          color: "#ec4899"
        }
      });
      notes.push("built an interactive 8-Pad Synth mini-app");
    } else if (/\b(poll|vote|survey)\b/.test(p)) {
      const spot = pickFreeSpot(objects, 2.2, 1.5);
      actions.push({
        type: "add_object",
        object: {
          type: "custom_widget",
          templateId: "poll",
          label: "Community Poll Widget",
          x: spot.x,
          z: spot.z,
          rotation: -0.2,
          color: "#38bdf8"
        }
      });
      notes.push("added a live Community Poll widget");
    } else if (/\b(doodle|draw|sketch|pixel|paint|art|widget|mini-app|app)\b/.test(p)) {
      const spot = pickFreeSpot(objects, -2.5, 1.8);
      actions.push({
        type: "add_object",
        object: {
          type: "custom_widget",
          templateId: "sketch",
          label: "Pixel Doodle Board",
          x: spot.x,
          z: spot.z,
          rotation: 0.2,
          color: "#a855f7"
        }
      });
      notes.push("built a Pixel Doodle Board mini-app");
    }

    const propCatalog = [
      { regex: /\btree\b|\bplant\b/, type: "tree", label: "Space Tree", color: "#34d399" },
      { regex: /\bcouch\b|\bsofa\b/, type: "couch", label: "Comfy Couch", color: "#6c8cff" },
      { regex: /\bbench\b|\bseat\b/, type: "bench", label: "Park Bench", color: "#bc6c25" },
      { regex: /\btable\b|\bdesk\b/, type: "table", label: "Hangout Table", color: "#d4a373" },
      { regex: /\blamp\b|\blight\b|\blantern\b/, type: "lamp", label: "Glow Lamp", color: "#ffd166" },
      { regex: /\barch\b|\bgate\b/, type: "arch", label: "Welcome Arch", color: "#22d3ee" },
      { regex: /\bpillar\b|\bcolumn\b/, type: "pillar", label: "Sculpture Pillar", color: "#a855f7" }
    ];

    propCatalog.forEach(function (item) {
      if (item.regex.test(p)) {
        const spot = pickFreeSpot(objects, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
        actions.push({
          type: "add_object",
          object: {
            type: item.type,
            label: item.label,
            x: spot.x,
            z: spot.z,
            rotation: 0,
            color: item.color
          }
        });
        notes.push("added a " + item.label);
      }
    });

    if (actions.length > 0) {
      return {
        reply: "Done! I " + notes.join(", and ") + ". Click anything in your 3D Space to move, rotate, or interact with it!",
        actions: actions
      };
    }

    if (
      window.CognifyGenerator &&
      /\b(generate|create|make|build|add|place|spawn|fountain|campfire|rocket|bookshelf|stage|coffee|stand|crystal|throne|arcade|mech|robot|golem|dragon|car|tower|castle|mushroom|sculpture|statue)\b/.test(p)
    ) {
      const worldStyle = context.graphicStyle || "voxel";
      const hasExplicitTheme = /\b(cyber|neon|fantasy|magic|crystal|arcade|retro|minimal|modern|cozy)\b/.test(p);
      const themeMatch = /\b(cyber|neon)\b/.test(p)
        ? "cyber"
        : /\b(fantasy|magic|crystal)\b/.test(p)
        ? "fantasy"
        : /\b(arcade|retro)\b/.test(p)
        ? "arcade"
        : /\b(minimal|modern)\b/.test(p)
        ? "minimal"
        : hasExplicitTheme
        ? "cozy"
        : worldStyle === "cyber"
        ? "cyber"
        : worldStyle === "minimal"
        ? "minimal"
        : worldStyle === "voxel"
        ? "arcade"
        : "cozy";
      const cleanSubject = promptText
        .replace(/^(please\s+)?(generate|create|make|build|add|place|spawn)\s+(me\s+)?(a|an|the)?\s*/i, "")
        .trim() || promptText;
      const blueprint = window.CognifyGenerator.generateObjectBlueprint(cleanSubject, themeMatch, null, worldStyle);
      const spot = pickFreeSpot(objects, 0, -1.5);
      actions.push({
        type: "add_object",
        object: Object.assign(blueprint, { x: spot.x, z: spot.z, rotation: 0 })
      });
      return {
        reply:
          'Generated "' +
          blueprint.label +
          '" using the ' +
          window.CognifyGenerator.THEME_PALETTES[themeMatch].name +
          " theme! Click it in 3D to move it, or open Custom Craft to customize its parts.",
        actions: actions
      };
    }

    return {
      reply:
        "I can help build whatever you picture! Try asking me things like:\n" +
        '• "Generate a crystal fountain" or "Make a rocket ship"\n' +
        '• "Build a cozy cabin with trees and my social feed"\n' +
        '• "Add a guestbook and a portal to Maya\'s Garden"\n' +
        '• "Switch style to Neon Cyber or Smooth Cozy"',
      actions: []
    };
  }

  function buildSystemPrompt(context) {
    return (
      "You are Spark, the friendly AI Space co-builder inside Cognify (a 3D social network / digital commons). " +
      "Respond ONLY with valid JSON matching: " +
      '{"reply":"short friendly explanation","actions":[...]} ' +
      "Allowed action objects: " +
      '{"type":"set_style","style":"voxel"|"cozy"|"cyber"|"minimal"}, ' +
      '{"type":"set_atmosphere","atmosphere":"daylight"|"sunset"|"midnight"|"aurora"}, ' +
      '{"type":"add_object","object":{"type":"tree"|"couch"|"bench"|"table"|"lamp"|"cabin"|"arch"|"pillar"|"feed_wall"|"guestbook"|"portal"|"custom_widget","label":"string","x":-8..8,"z":-8..8,"color":"#hex","targetSpaceId":"maya-garden"|"kai-arcade","templateId":"synth"|"poll"|"sketch"}}, ' +
      '{"type":"set_engine_power","targetObjectId":"<engineObjectId>","on":true|false|"toggle"}, ' +
      '{"type":"add_logic_rule","targetObjectId":"<objectId>","rule":{"name":"string","trigger":{"type":"interact"|"proximity_enter"|"proximity_exit"|"signal"|"timer"|"var_change","signalName":"string","intervalSec":5},"condition":{"type":"none"|"var_equals"|"var_gt"|"var_lt"|"is_active"|"is_inactive"|"received_signal"|"engine_powered"|"engine_unpowered","targetId":"self|attached_engine|<engineId>"},"actions":[{"type":"send_signal"|"move"|"rotate"|"color"|"toggle_light"|"visibility"|"play_sound"|"display_message"|"set_var"|"engine_power"|"drive"|"wait","targetId":"self|<objectId>|all_lights"}]}}, ' +
      '{"type":"clear_objects"}, {"type":"undo"}. ' +
      "Current space title: " + context.currentSpace.title +
      ". Selected object ID: " + (context.selectedObjectId || "none") +
      ". Existing objects: " + JSON.stringify((context.currentSpace.objects || []).map(function (o) { return { id: o.id, label: o.label, type: o.type, role: o.role || "none" }; })) +
      ". Current graphic style: " + context.graphicStyle + "."
    );
  }

  function parseJsonReply(rawText) {
    const cleaned = rawText
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/, "")
      .trim();
    const parsed = JSON.parse(cleaned);
    return {
      reply: parsed.reply || "Updated your Space!",
      actions: Array.isArray(parsed.actions) ? parsed.actions : []
    };
  }

  async function callExternalAI(promptText, context, aiConfig) {
    const systemPrompt = buildSystemPrompt(context);

    if (aiConfig.provider === "server_openai") {
      const res = await fetch("/api/spark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemPrompt: systemPrompt,
          promptText: promptText,
          model: aiConfig.model || "gpt-4o-mini"
        })
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) {
        throw new Error(data.error || "Local server OpenAI request failed (" + res.status + ")");
      }
      return parseJsonReply(data.content || "");
    }

    if (aiConfig.provider === "gemini") {
      const model = aiConfig.model || "gemini-2.0-flash";
      const url =
        "https://generativelanguage.googleapis.com/v1beta/models/" +
        encodeURIComponent(model) +
        ":generateContent?key=" +
        encodeURIComponent(aiConfig.apiKey);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: systemPrompt + "\n\nUser request: " + promptText }] }]
        })
      });
      if (!res.ok) throw new Error("Gemini request failed (" + res.status + ")");
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
      return parseJsonReply(text);
    }

    // OpenRouter, OpenAI, or Local Ollama (OpenAI-compatible)
    let endpoint = "https://api.openai.com/v1/chat/completions";
    if (aiConfig.provider === "openrouter") {
      endpoint = "https://openrouter.ai/api/v1/chat/completions";
    } else if (aiConfig.provider === "ollama") {
      endpoint = aiConfig.endpointUrl || "http://localhost:11434/v1/chat/completions";
    }

    const headers = { "Content-Type": "application/json" };
    if (aiConfig.apiKey && aiConfig.provider !== "ollama") {
      headers.Authorization = "Bearer " + aiConfig.apiKey;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: headers,
      body: JSON.stringify({
        model: aiConfig.model || "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: promptText }
        ],
        temperature: 0.4
      })
    });
    if (!res.ok) throw new Error("AI request failed (" + res.status + ")");
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content || "";
    return parseJsonReply(text);
  }

  async function askSpark(promptText, context, aiConfig) {
    if (!aiConfig || aiConfig.provider === "builtin") {
      return runBuiltinSpark(promptText, context);
    }
    try {
      return await callExternalAI(promptText, context, aiConfig);
    } catch (err) {
      const fallback = runBuiltinSpark(promptText, context);
      return {
        reply:
          "(Could not reach your connected AI: " +
          err.message +
          " — using Built-in Free Spark instead.)\n\n" +
          fallback.reply,
        actions: fallback.actions
      };
    }
  }

  return { askSpark };
})();
