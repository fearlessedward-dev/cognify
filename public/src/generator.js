// Free Creator Toolkit: Prompt & Theme-based 3D Object Generator.
window.CognifyGenerator = (function () {
  const THEME_PALETTES = {
    cozy: {
      name: "Cozy Nature",
      colors: ["#bc6c25", "#40916c", "#e07a5f", "#f4a261", "#ffd166"],
      glow: false
    },
    cyber: {
      name: "Cyberpunk",
      colors: ["#22d3ee", "#a855f7", "#ec4899", "#3b82f6", "#1e293b"],
      glow: true
    },
    fantasy: {
      name: "Fantasy",
      colors: ["#8b5cf6", "#38bdf8", "#fbbf24", "#34d399", "#64748b"],
      glow: true
    },
    minimal: {
      name: "Minimal Modern",
      colors: ["#e2e8f0", "#94a3b8", "#334155", "#60a5fa", "#f8fafc"],
      glow: false
    },
    arcade: {
      name: "Retro Arcade",
      colors: ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#1e1b4b"],
      glow: true
    }
  };

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function pickPalette(themeId, customColor) {
    const base = THEME_PALETTES[themeId] || THEME_PALETTES.cozy;
    const colors = base.colors.slice();
    if (customColor) {
      colors[0] = customColor;
    }
    return { colors: colors, glow: base.glow };
  }

  function part(shape, pos, size, color, emissive, rot) {
    const out = {
      shape: shape,
      pos: pos,
      size: size,
      color: color,
      emissive: !!emissive
    };
    if (Array.isArray(rot) && (rot[0] || rot[1] || rot[2])) {
      out.rot = [Number(rot[0]) || 0, Number(rot[1]) || 0, Number(rot[2]) || 0];
    }
    return out;
  }

  function applyWorldStyleToBlueprint(parts, worldStyleId, palette) {
    if (!worldStyleId || !Array.isArray(parts)) return parts;
    const c0 = palette.colors[0];

    if (worldStyleId === "voxel") {
      // Voxel: convert smooth spheres/cones to stepped blocky primitives & add a crisp voxel base trim
      const styled = parts.map(function (pt, idx) {
        const copy = Object.assign({}, pt);
        if (idx === 0 && pt.shape === "cylinder") {
          copy.shape = "box";
        }
        return copy;
      });
      if (styled.length < 75) {
        styled.unshift(part("box", [0, 0.08, 0], [2.2, 0.16, 2.2], "#475569", false));
      }
      return styled;
    }

    if (worldStyleId === "cozy") {
      // Smooth Cozy: warm wood/cream structural bases, rounded cylinders, and warm amber accent glow
      const styled = parts.map(function (pt) {
        const copy = Object.assign({}, pt);
        if (copy.color === "#1e293b" || copy.color === "#334155" || copy.color === "#64748b") {
          copy.color = "#8b5e3c";
        }
        if (!copy.emissive && !copy.rot && copy.shape === "box" && copy.size[0] <= 0.65 && copy.size[2] <= 0.65 && copy.size[1] >= 0.8) {
          copy.shape = "cylinder";
        }
        return copy;
      });
      if (styled.length < 75) {
        styled.unshift(part("cylinder", [0, 0.07, 0], [2.35, 0.14, 2.35], "#d4a373", false));
      }
      return styled;
    }

    if (worldStyleId === "cyber") {
      // Neon Cyber: deep twilight-indigo structure, selective glowing cyan/magenta energy trims & angular spire
      const styled = parts.map(function (pt, idx) {
        const copy = Object.assign({}, pt);
        if (!copy.emissive && idx === 0) {
          copy.color = "#1e1b4b";
        }
        if (copy.emissive && idx % 2 === 0 && copy.color !== "#fde047" && copy.color !== "#f97316") {
          copy.color = "#22d3ee";
        }
        return copy;
      });
      if (styled.length < 72) {
        styled.push(part("torus", [0, 0.18, 0], [2.3, 0.1, 2.3], "#22d3ee", true));
        styled.push(part("box", [0, 0.36, 0], [1.9, 0.08, 1.9], "#ff1e8a", true));
      }
      return styled;
    }

    if (worldStyleId === "minimal") {
      // Minimal Studio: architectural alabaster plinth, restrained clay/slate structure, clean focal pop
      const styled = parts.map(function (pt, idx) {
        const copy = Object.assign({}, pt);
        if (idx === 0) {
          copy.color = "#e2dfd7";
        } else if (!copy.emissive && copy.color !== c0) {
          copy.color = idx % 2 === 0 ? "#cbd5e1" : "#f1f5f9";
        } else if (copy.emissive) {
          copy.color = c0;
        }
        return copy;
      });
      if (styled.length < 75) {
        styled.unshift(part("box", [0, 0.06, 0], [2.4, 0.12, 2.4], "#e2dfd7", false));
      }
      return styled;
    }

    return parts;
  }

  function generateObjectBlueprint(promptText, themeId, customColor, worldStyleId) {
    const rawPrompt = (promptText || "").trim() || "Mystery Sculpture";
    const p = rawPrompt.toLowerCase();
    const effectiveTheme = themeId || (worldStyleId === "cyber" ? "cyber" : worldStyleId === "minimal" ? "minimal" : "cozy");
    const palette = pickPalette(effectiveTheme, customColor);
    const c0 = palette.colors[0];
    const c1 = palette.colors[1];
    const c2 = palette.colors[2];
    const c3 = palette.colors[3];
    const c4 = palette.colors[4];
    const glow = palette.glow;

    let parts = [];

    if (/\b(fountain|well|pond|water)\b/.test(p)) {
      parts = [
        part("cylinder", [0, 0.25, 0], [2.6, 0.5, 2.6], c4, false),
        part("cylinder", [0, 0.52, 0], [2.1, 0.14, 2.1], "#38bdf8", glow),
        part("cylinder", [0, 1.05, 0], [0.55, 1.1, 0.55], c4, false),
        part("cylinder", [0, 1.55, 0], [1.3, 0.22, 1.3], c0, false),
        part("sphere", [0, 2.05, 0], [0.55, 0.65, 0.55], "#7dd3fc", true)
      ];
    } else if (/\b(arcade|game|cabinet|console|tv|screen)\b/.test(p)) {
      parts = [
        part("box", [0, 0.9, 0], [1.2, 1.8, 1.0], c4, false),
        part("box", [0, 1.05, 0.45], [1.1, 0.25, 0.5], c0, false),
        part("box", [0, 1.48, 0.42], [0.95, 0.62, 0.14], c1, true),
        part("box", [0, 1.98, 0.15], [1.2, 0.35, 0.8], c2, glow),
        part("sphere", [-0.25, 1.24, 0.55], [0.16, 0.16, 0.16], c3, true),
        part("cylinder", [0.22, 1.2, 0.55], [0.16, 0.1, 0.16], c2, true)
      ];
    } else if (/\b(campfire|fire|bonfire|hearth|torch)\b/.test(p)) {
      parts = [
        part("torus", [0, 0.15, 0], [1.8, 0.28, 1.8], c4, false),
        part("cylinder", [-0.3, 0.25, 0], [0.24, 1.2, 0.24], "#7f5539", false),
        part("cylinder", [0.3, 0.25, 0], [0.24, 1.2, 0.24], "#6f4518", false),
        part("cone", [0, 0.72, 0], [0.75, 1.05, 0.75], "#f97316", true),
        part("cone", [0, 0.9, 0], [0.45, 0.7, 0.45], "#fde047", true)
      ];
    } else if (/\b(bookshelf|bookcase|shelf|library|desk)\b/.test(p)) {
      parts = [
        part("box", [-0.95, 1.2, 0], [0.18, 2.4, 0.7], c0, false),
        part("box", [0.95, 1.2, 0], [0.18, 2.4, 0.7], c0, false),
        part("box", [0, 2.35, 0], [2.05, 0.16, 0.72], c0, false),
        part("box", [0, 1.55, 0], [1.8, 0.12, 0.66], c0, false),
        part("box", [0, 0.75, 0], [1.8, 0.12, 0.66], c0, false),
        part("box", [-0.45, 1.85, 0], [0.22, 0.48, 0.42], c1, false),
        part("box", [-0.15, 1.82, 0], [0.22, 0.42, 0.42], c2, false),
        part("box", [0.35, 1.06, 0], [0.26, 0.5, 0.42], c3, glow)
      ];
    } else if (/\b(rocket|spaceship|ship|shuttle|ufo)\b/.test(p)) {
      parts = [
        part("cylinder", [0, 1.45, 0], [0.95, 1.8, 0.95], c3, false),
        part("cone", [0, 2.75, 0], [0.95, 0.9, 0.95], c2, false),
        part("box", [-0.62, 0.8, 0], [0.45, 0.85, 0.14], c0, false),
        part("box", [0.62, 0.8, 0], [0.45, 0.85, 0.14], c0, false),
        part("sphere", [0, 1.65, 0.42], [0.38, 0.38, 0.2], c1, true),
        part("cone", [0, 0.35, 0], [0.6, 0.65, 0.6], "#f97316", true)
      ];
    } else if (/\b(stage|dj|speaker|concert|band)\b/.test(p)) {
      parts = [
        part("box", [0, 0.25, 0], [3.4, 0.5, 2.4], c4, false),
        part("box", [-1.35, 1.2, -0.6], [0.65, 1.4, 0.65], c0, false),
        part("box", [1.35, 1.2, -0.6], [0.65, 1.4, 0.65], c0, false),
        part("cylinder", [-1.35, 1.4, -0.25], [0.42, 0.1, 0.42], c1, true),
        part("cylinder", [1.35, 1.4, -0.25], [0.42, 0.1, 0.42], c1, true),
        part("box", [0, 0.95, 0.3], [1.4, 0.85, 0.6], c2, glow)
      ];
    } else if (/\b(stand|stall|shop|kiosk|cafe|coffee|bar)\b/.test(p)) {
      parts = [
        part("box", [0, 0.6, 0.35], [2.4, 1.2, 0.75], c0, false),
        part("box", [-1.05, 1.75, -0.55], [0.22, 2.3, 0.22], c4, false),
        part("box", [1.05, 1.75, -0.55], [0.22, 2.3, 0.22], c4, false),
        part("box", [0, 2.75, -0.05], [2.6, 0.35, 1.6], c2, glow),
        part("cylinder", [0.4, 1.38, 0.35], [0.3, 0.35, 0.3], c3, false),
        part("cylinder", [-0.5, 1.35, 0.35], [0.26, 0.3, 0.26], c1, true)
      ];
    } else if (/\b(crystal|gem|obelisk|magic|portal stone|monolith)\b/.test(p)) {
      parts = [
        part("cylinder", [0, 0.2, 0], [1.8, 0.4, 1.8], c4, false),
        part("cone", [0, 1.45, 0], [0.95, 2.1, 0.95], c0, true),
        part("cone", [-0.6, 0.9, 0.3], [0.45, 1.1, 0.45], c1, true),
        part("cone", [0.6, 1.0, -0.2], [0.5, 1.2, 0.5], c2, true),
        part("torus", [0, 1.65, 0], [1.3, 0.14, 1.3], c3, true)
      ];
    } else if (/\b(mech|robot|golem|knight|android|droid|cyborg|bot|titan|automaton)\b/.test(p)) {
      const isFantasy = themeId === "fantasy" || /\b(fantasy|magic|golem|knight|rune)\b/.test(p);
      parts = [
        // Feet & Legs
        part("box", [-0.42, 0.14, 0.08], [0.46, 0.28, 0.62], c4, false),
        part("box", [0.42, 0.14, 0.08], [0.46, 0.28, 0.62], c4, false),
        part("box", [-0.42, 0.65, 0], [0.34, 0.78, 0.36], c0, false),
        part("box", [0.42, 0.65, 0], [0.34, 0.78, 0.36], c0, false),
        // Waist & Armored Torso
        part("box", [0, 1.12, 0], [0.92, 0.28, 0.56], c4, false),
        part("box", [0, 1.72, 0], [1.28, 0.96, 0.76], c0, false),
        // Glowing Chest Core / Rune Emblem
        part("sphere", [0, 1.76, 0.42], [0.38, 0.38, 0.18], c1, true),
        // Heavy Shoulder Pauldrons
        part("box", [-0.9, 2.02, 0], [0.52, 0.44, 0.68], c2, glow),
        part("box", [0.9, 2.02, 0], [0.52, 0.44, 0.68], c2, glow),
        // Arms & Gauntlets
        part("box", [-0.92, 1.46, 0.04], [0.32, 0.72, 0.36], c4, false),
        part("box", [0.92, 1.46, 0.04], [0.32, 0.72, 0.36], c4, false),
        part("box", [-0.92, 1.04, 0.14], [0.38, 0.28, 0.44], c2, false),
        part("box", [0.92, 1.04, 0.14], [0.38, 0.28, 0.44], c2, false),
        // Head, Glowing Visor & Crest/Horns
        part("box", [0, 2.48, 0], [0.64, 0.56, 0.58], c0, false),
        part("box", [0, 2.5, 0.3], [0.48, 0.16, 0.1], c1, true),
        part("cone", [isFantasy ? -0.26 : 0, 2.94, 0], [0.22, 0.38, 0.22], c2, true),
        part("cone", [isFantasy ? 0.26 : 0, 2.94, 0], [0.22, 0.38, 0.22], c2, true)
      ];
    } else if (/\b(dragon|creature|monster|beast|pet|cat|dog|wolf)\b/.test(p)) {
      parts = [
        // Body & 4 Legs
        part("box", [0, 0.88, 0], [0.95, 0.72, 1.65], c0, false),
        part("box", [-0.36, 0.36, 0.55], [0.28, 0.72, 0.28], c4, false),
        part("box", [0.36, 0.36, 0.55], [0.28, 0.72, 0.28], c4, false),
        part("box", [-0.36, 0.36, -0.55], [0.28, 0.72, 0.28], c4, false),
        part("box", [0.36, 0.36, -0.55], [0.28, 0.72, 0.28], c4, false),
        // Neck, Head & Glowing Eyes
        part("box", [0, 1.42, 0.82], [0.46, 0.65, 0.46], c0, false),
        part("box", [0, 1.76, 1.14], [0.62, 0.48, 0.72], c0, false),
        part("box", [-0.18, 1.82, 1.48], [0.14, 0.12, 0.1], c1, true),
        part("box", [0.18, 1.82, 1.48], [0.14, 0.12, 0.1], c1, true),
        // Wings & Tail
        part("box", [-0.98, 1.45, -0.1], [1.1, 0.14, 0.82], c2, glow),
        part("box", [0.98, 1.45, -0.1], [1.1, 0.14, 0.82], c2, glow),
        part("cone", [0, 1.0, -1.15], [0.34, 0.75, 0.34], c2, false)
      ];
    } else if (/\b(fan|ceiling fan|propeller|rotor|windmill)\b/.test(p)) {
      parts = [
        part("cylinder", [0, 0.55, 0], [0.22, 0.9, 0.22], c4, false),
        part("cylinder", [0, 0.96, 0], [0.54, 0.24, 0.54], c0, true),
        part("box", [0, 0.98, 0], [2.35, 0.08, 0.34], c1, false),
        part("box", [0, 0.98, 0], [0.34, 0.08, 2.35], c2, false)
      ];
    } else if (/\b(plane|airplane|aircraft|jet|glider)\b/.test(p)) {
      parts = [
        part("cylinder", [0, 0.8, 0], [0.78, 3.1, 0.78], c0, false, [90, 0, 0]),
        part("box", [0, 0.85, 0.15], [3.6, 0.14, 0.95], c1, glow),
        part("box", [0, 0.9, -1.25], [1.4, 0.12, 0.45], c2, false),
        part("box", [0, 1.32, -1.25], [0.14, 0.82, 0.48], c2, glow),
        part("cylinder", [0, 0.82, 1.48], [0.52, 0.26, 0.52], "#fde047", true, [90, 0, 0]),
        part("cylinder", [-0.65, 0.34, 0.45], [0.44, 0.22, 0.44], "#1e293b", false, [0, 0, 90]),
        part("cylinder", [0.65, 0.34, 0.45], [0.44, 0.22, 0.44], "#1e293b", false, [0, 0, 90])
      ];
    } else if (/\b(car|vehicle|truck|tank|hover|bike|buggy|chassis)\b/.test(p)) {
      parts = [
        part("box", [0, 0.45, 0], [1.65, 0.44, 3.0], c0, false),
        part("box", [0, 0.94, -0.58], [1.3, 0.52, 1.15], c1, glow),
        part("box", [-0.62, 0.72, 0.65], [0.22, 0.24, 1.15], c4, false),
        part("box", [0.62, 0.72, 0.65], [0.22, 0.24, 1.15], c4, false),
        part("cylinder", [-0.88, 0.34, 0.9], [0.58, 0.28, 0.58], c4, false, [0, 0, 90]),
        part("cylinder", [0.88, 0.34, 0.9], [0.58, 0.28, 0.58], c4, false, [0, 0, 90]),
        part("cylinder", [-0.88, 0.34, -0.9], [0.58, 0.28, 0.58], c4, false, [0, 0, 90]),
        part("cylinder", [0.88, 0.34, -0.9], [0.58, 0.28, 0.58], c4, false, [0, 0, 90]),
        part("box", [-0.48, 0.48, 1.52], [0.26, 0.16, 0.1], "#fde047", true),
        part("box", [0.48, 0.48, 1.52], [0.26, 0.16, 0.1], "#fde047", true)
      ];
    } else if (/\b(tower|castle|temple|shrine|fort|fortress|wizard)\b/.test(p)) {
      parts = [
        part("box", [0, 0.25, 0], [2.6, 0.5, 2.6], c4, false),
        part("cylinder", [0, 1.6, 0], [1.65, 2.2, 1.65], c0, false),
        part("cone", [0, 3.35, 0], [2.05, 1.35, 2.05], c2, glow),
        part("box", [0, 1.05, 0.84], [0.68, 1.1, 0.16], c1, true),
        part("box", [-1.05, 1.25, 1.05], [0.36, 2.0, 0.36], c4, false),
        part("box", [1.05, 1.25, 1.05], [0.36, 2.0, 0.36], c4, false)
      ];
    } else if (/\b(mushroom|flower|tree|bonsai|plant)\b/.test(p)) {
      parts = [
        part("cylinder", [0, 0.75, 0], [0.55, 1.5, 0.55], "#e2e8f0", false),
        part("cone", [0, 1.85, 0], [2.1, 0.95, 2.1], c0, glow),
        part("sphere", [-0.45, 1.95, 0.45], [0.28, 0.22, 0.28], c2, true),
        part("sphere", [0.5, 1.85, -0.35], [0.26, 0.22, 0.26], c1, true),
        part("sphere", [0.1, 2.2, 0.1], [0.3, 0.2, 0.3], c3, true)
      ];
    } else if (/\b(bed|chair|throne|sofa|seat)\b/.test(p)) {
      parts = [
        part("box", [0, 0.45, 0], [1.5, 0.45, 1.3], c0, false),
        part("box", [0, 1.35, -0.52], [1.5, 1.4, 0.26], c2, glow),
        part("box", [-0.65, 0.85, 0], [0.22, 0.6, 1.3], c1, false),
        part("box", [0.65, 0.85, 0], [0.22, 0.6, 1.3], c1, false),
        part("box", [0, 0.72, -0.22], [0.9, 0.22, 0.4], c3, false)
      ];
    } else {
      // Deterministic, clean architectural artifact for any arbitrary prompt
      const h = hashString(rawPrompt + ":" + (themeId || "cozy"));
      const coreShapes = ["sphere", "cone", "box"];
      const coreShape = coreShapes[h % coreShapes.length];
      const topShape = coreShapes[(h >> 3) % coreShapes.length];

      parts = [
        part("box", [0, 0.22, 0], [2.1, 0.44, 2.1], c4, false),
        part("cylinder", [0, 0.65, 0], [1.1, 0.42, 1.1], c0, false),
        part("box", [-0.82, 1.15, 0], [0.24, 1.5, 0.24], c4, false),
        part("box", [0.82, 1.15, 0], [0.24, 1.5, 0.24], c4, false),
        part(coreShape, [0, 1.4, 0], [0.8, 0.8, 0.8], c1, true),
        part("torus", [0, 1.4, 0], [1.45, 0.14, 1.45], c2, glow),
        part(topShape, [0, 2.25, 0], [0.5, 0.5, 0.5], c3, true)
      ];
    }

    const styledParts = applyWorldStyleToBlueprint(parts, worldStyleId, palette);
    const label = rawPrompt.length > 28 ? rawPrompt.slice(0, 28) + "..." : rawPrompt;
    const isVehicle = /\b(car|vehicle|truck|tank|hover|bike|buggy|chassis)\b/.test(p);
    const result = {
      type: "generated",
      label: label.charAt(0).toUpperCase() + label.slice(1),
      genPrompt: rawPrompt,
      theme: effectiveTheme,
      worldStyle: worldStyleId || "voxel",
      color: c0,
      parts: styledParts
    };
    if (isVehicle) {
      result.hasEngineMount = true;
      result.canDrive = true;
      result.mountOffset = [0, 0.72, 0.65];
    }
    return result;
  }

  function isJoinableObject(obj) {
    if (!obj) return false;
    return !["feed_wall", "guestbook", "portal", "custom_widget"].includes(obj.type);
  }

  function getEditablePartsForObject(obj) {
    if (!obj) return [];
    if (Array.isArray(obj.parts) && obj.parts.length > 0) {
      return JSON.parse(JSON.stringify(obj.parts));
    }
    const c = obj.color || "#6c8cff";
    switch (obj.type) {
      case "tree":
        return [
          part("cylinder", [0, 0.95, 0], [0.58, 1.9, 0.58], "#7f5539", false),
          part("sphere", [0, 2.35, 0], [2.2, 1.7, 2.2], c, false)
        ];
      case "bench":
        return [
          part("box", [0, 0.55, 0], [2.4, 0.45, 1.0], c, false),
          part("box", [0, 1.05, -0.36], [2.4, 0.75, 0.28], c, false),
          part("box", [-1.0, 0.2, 0], [0.25, 0.4, 0.9], "#334155", false),
          part("box", [1.0, 0.2, 0], [0.25, 0.4, 0.9], "#334155", false)
        ];
      case "couch":
        return [
          part("box", [0, 0.55, 0], [2.4, 0.45, 1.0], c, false),
          part("box", [0, 1.05, -0.36], [2.4, 0.75, 0.28], c, false),
          part("box", [-1.06, 0.85, 0], [0.28, 0.55, 1.0], c, false),
          part("box", [1.06, 0.85, 0], [0.28, 0.55, 1.0], c, false)
        ];
      case "table":
        return [
          part("box", [0, 0.9, 0], [2.0, 0.2, 1.4], c, false),
          part("box", [-0.75, 0.42, -0.45], [0.2, 0.85, 0.2], "#475569", false),
          part("box", [0.75, 0.42, -0.45], [0.2, 0.85, 0.2], "#475569", false),
          part("box", [-0.75, 0.42, 0.45], [0.2, 0.85, 0.2], "#475569", false),
          part("box", [0.75, 0.42, 0.45], [0.2, 0.85, 0.2], "#475569", false)
        ];
      case "lamp":
        return [
          part("box", [0, 1.3, 0], [0.25, 2.6, 0.25], "#334155", false),
          part("sphere", [0, 2.8, 0], [0.85, 0.85, 0.85], c, true)
        ];
      case "cabin":
        return [
          part("box", [0, 1.15, 0], [3.8, 2.3, 3.2], c, false),
          part("cone", [0, 3.1, 0], [4.4, 1.6, 4.4], "#7c2d12", false),
          part("box", [0, 0.75, 1.62], [0.9, 1.5, 0.15], "#451a03", false)
        ];
      case "arch":
        return [
          part("box", [-1.8, 1.7, 0], [0.55, 3.4, 0.55], c, false),
          part("box", [1.8, 1.7, 0], [0.55, 3.4, 0.55], c, false),
          part("box", [0, 3.55, 0], [4.2, 0.55, 0.65], c, false)
        ];
      case "pillar":
        return [part("cylinder", [0, 1.6, 0], [0.95, 3.2, 0.95], c, false)];
      default:
        return [part("box", [0, 0.6, 0], [1.2, 1.2, 1.2], c, false)];
    }
  }

  function joinObjectsIntoBlueprint(objectsToJoin, customName) {
    const valid = (objectsToJoin || []).filter(isJoinableObject);
    if (valid.length < 2) return null;

    let sumX = 0;
    let sumZ = 0;
    valid.forEach(function (o) {
      sumX += o.x || 0;
      sumZ += o.z || 0;
    });
    const cx = sumX / valid.length;
    const cz = sumZ / valid.length;

    const mergedParts = [];
    const T = typeof window !== "undefined" ? window.THREE : null;
    const radToDeg = 180 / Math.PI;
    const degToRad = Math.PI / 180;

    valid.forEach(function (o) {
      const dxObj = (o.x || 0) - cx;
      const dyObj = o.y || 0;
      const dzObj = (o.z || 0) - cz;
      const objScale = Number(o.attachScale) || (o.attachedToId ? (o.role === "engine" ? 0.62 : 0.85) : 1.0);
      const objParts = getEditablePartsForObject(o);

      let objQuat = null;
      if (T) {
        const yawQ = new T.Quaternion().setFromEuler(new T.Euler(0, o.rotation || 0, 0, "XYZ"));
        const tiltQ = new T.Quaternion().setFromEuler(new T.Euler(o.rotX || 0, 0, o.rotZ || 0, "YXZ"));
        objQuat = yawQ.multiply(tiltQ);
      }

      objParts.forEach(function (p) {
        if (mergedParts.length >= 80) return;
        const px = ((p.pos && p.pos[0]) || 0) * objScale;
        const py = ((p.pos && p.pos[1]) || 0.5) * objScale;
        const pz = ((p.pos && p.pos[2]) || 0) * objScale;
        const pRotDeg = Array.isArray(p.rot) ? p.rot : [0, 0, 0];

        let nextPos;
        let nextRot;
        if (T && objQuat) {
          const v = new T.Vector3(px, py, pz).applyQuaternion(objQuat);
          nextPos = [
            Number((dxObj + v.x).toFixed(2)),
            Number((dyObj + v.y).toFixed(2)),
            Number((dzObj + v.z).toFixed(2))
          ];
          const pQuat = new T.Quaternion().setFromEuler(
            new T.Euler((pRotDeg[0] || 0) * degToRad, (pRotDeg[1] || 0) * degToRad, (pRotDeg[2] || 0) * degToRad, "XYZ")
          );
          const combinedE = new T.Euler().setFromQuaternion(objQuat.clone().multiply(pQuat), "XYZ");
          nextRot = [
            Math.round(combinedE.x * radToDeg),
            Math.round(combinedE.y * radToDeg),
            Math.round(combinedE.z * radToDeg)
          ];
        } else {
          const rot = o.rotation || 0;
          const cosR = Math.cos(rot);
          const sinR = Math.sin(rot);
          const rx = px * cosR + pz * sinR;
          const rz = -px * sinR + pz * cosR;
          nextPos = [
            Number((dxObj + rx).toFixed(2)),
            Number((dyObj + py).toFixed(2)),
            Number((dzObj + rz).toFixed(2))
          ];
          nextRot = [
            Number(pRotDeg[0]) || 0,
            Math.round((pRotDeg[1] || 0) + rot * radToDeg),
            Number(pRotDeg[2]) || 0
          ];
        }

        const sz = (p.size || [1, 1, 1]).map(function (val) {
          return Number((Number(val || 1) * objScale).toFixed(2));
        });
        const mergedPart = {
          shape: p.shape || "box",
          pos: nextPos,
          size: sz,
          color: p.color || o.color || "#6c8cff",
          emissive: !!p.emissive
        };
        if (nextRot[0] || nextRot[1] || nextRot[2]) {
          mergedPart.rot = nextRot;
        }
        mergedParts.push(mergedPart);
      });
    });

    const label = (customName || "").trim() || valid.map(function (o) { return o.label || o.type; }).slice(0, 2).join(" + ");
    return {
      type: "custom_build",
      label: label.slice(0, 36),
      x: Number(cx.toFixed(1)),
      y: 0,
      z: Number(cz.toFixed(1)),
      rotation: 0,
      color: (mergedParts[0] && mergedParts[0].color) || "#6c8cff",
      parts: mergedParts
    };
  }

  return {
    THEME_PALETTES,
    generateObjectBlueprint,
    isJoinableObject,
    getEditablePartsForObject,
    joinObjectsIntoBlueprint
  };
})();
