// Three.js 3D Space Renderer supporting 4 selectable graphic styles and live social widgets.
window.CognifyScene3D = (function () {
  function createSceneController(container, callbacks, { fixtureReadOnly = false, presenting = true, nativeLayer = false } = {}) {
    if (!window.THREE) {
      return {
        available: false,
        renderState: function () {},
        dispose: function () {}
      };
    }

    const THREE = window.THREE;
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      200
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Gradient sky dome so horizons never look flat
    const skyUniforms = {
      topColor: { value: new THREE.Color("#5fa8d3") },
      horizonColor: { value: new THREE.Color("#d9f0ff") },
      exponent: { value: 0.72 }
    };
    const skyDomeMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: [
        "varying vec3 vWorldPosition;",
        "void main() {",
        "  vec4 worldPos = modelMatrix * vec4(position, 1.0);",
        "  vWorldPosition = worldPos.xyz;",
        "  gl_Position = projectionMatrix * viewMatrix * worldPos;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 topColor;",
        "uniform vec3 horizonColor;",
        "uniform float exponent;",
        "varying vec3 vWorldPosition;",
        "void main() {",
        "  float h = normalize(vWorldPosition + vec3(0.0, 12.0, 0.0)).y;",
        "  float factor = pow(max(h, 0.0), exponent);",
        "  gl_FragColor = vec4(mix(horizonColor, topColor, factor), 1.0);",
        "}"
      ].join("\n")
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(96, 24, 14), skyDomeMat);
    scene.add(skyDome);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x475569, 0.58);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.05);
    sunLight.position.set(11, 19, 13);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.02;
    sunLight.shadow.radius = 2.4;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 65;
    sunLight.shadow.camera.left = -18;
    sunLight.shadow.camera.right = 18;
    sunLight.shadow.camera.top = 18;
    sunLight.shadow.camera.bottom = -18;
    scene.add(sunLight);

    // Opposite cool/warm rim lights for clean silhouette separation
    const rimLight = new THREE.DirectionalLight(0xa5f3fc, 0.42);
    rimLight.position.set(-13, 10, -14);
    scene.add(rimLight);

    const cyberRimLight = new THREE.DirectionalLight(0xff2e97, 0);
    cyberRimLight.position.set(14, 9, -13);
    scene.add(cyberRimLight);

    // Pooled local point lights for lit lamps & active portals (capped at 4 to avoid shader bloat)
    const lampLightPool = [];
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xfef08a, 0, 8.5, 1.8);
      pl.position.set(0, -50, 0);
      scene.add(pl);
      lampLightPool.push({ light: pl, baseIntensity: 0, phase: i * 1.7 });
    }

    // Camera orbit + WASD state
    const target = new THREE.Vector3(0, 1.0, 0);
    let yaw = 0.45;
    let pitch = 0.42;
    let distance = 15;
    const keysPressed = new Set();
    let fixtureStep = null;
    const pressed = key => keysPressed.has(key) || fixtureStep?.key === key;
    let dragging = false;
    let dragDistance = 0;
    let lastMouseX = 0;
    let lastMouseY = 0;

    function updateCameraTransform() {
      const clampedPitch = Math.max(0.12, Math.min(1.25, pitch));
      const clampedDist = Math.max(3.6, Math.min(34, distance));
      const x = target.x + clampedDist * Math.cos(clampedPitch) * Math.sin(yaw);
      const y = target.y + clampedDist * Math.sin(clampedPitch);
      const z = target.z + clampedDist * Math.cos(clampedPitch) * Math.cos(yaw);
      camera.position.set(x, y, z);
      camera.lookAt(target);
    }

    const animatedObjects = [];
    const objectAnimations = [];
    const selectionRings = [];
    let interactiveMeshes = [];
    let objectGroupsById = {};
    let currentState = null;
    let hoveredObjectId = null;
    const objectPopSprings = {};

    // 3D Avatar runtime state
    const avatarState = {
      x: 0,
      z: 4.0,
      y: 0,
      vy: 0,
      yaw: Math.PI,
      walkPhase: 0,
      sittingOnId: null,
      sitY: 0.45
    };
    let avatarRig = null;
    let cyberCandidates = [];
    let idleAnimClock = 0;
    let sparkMomentClock = 1.6;
    let lastNearbyId = null;
    let activeStyleId = "voxel";

    // Pointer interaction modes: null | "orbit" | "drag_object"
    let pointerMode = null;
    let draggedObjectId = null;
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const dragOffset = new THREE.Vector3();
    const dragOrigin = new THREE.Vector3();
    const planeIntersect = new THREE.Vector3();

    let celGradientTex = null;
    function getCelGradientTexture() {
      if (celGradientTex) return celGradientTex;
      const data = new Uint8Array([
        112, 112, 112, 255,
        255, 255, 255, 255
      ]);
      const tex = new THREE.DataTexture(data, 2, 1, THREE.RGBAFormat);
      tex.minFilter = THREE.NearestFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      celGradientTex = tex;
      return tex;
    }

    let contactShadowTex = null;
    function getContactShadowTexture() {
      if (contactShadowTex) return contactShadowTex;
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d");
      const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
      grad.addColorStop(0, "rgba(10, 14, 26, 0.46)");
      grad.addColorStop(0.55, "rgba(10, 14, 26, 0.18)");
      grad.addColorStop(1, "rgba(10, 14, 26, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      contactShadowTex = tex;
      return tex;
    }

    let glowHaloTex = null;
    function getGlowHaloTexture() {
      if (glowHaloTex) return glowHaloTex;
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d");
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, "rgba(255, 255, 255, 0.92)");
      grad.addColorStop(0.35, "rgba(255, 255, 255, 0.36)");
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      glowHaloTex = tex;
      return tex;
    }

    const floorTexCache = {};
    function getCyberFloorTexture(deckColor, gridColor, majorColor) {
      const key = "cyber:" + deckColor + ":" + gridColor + ":" + majorColor;
      if (floorTexCache[key]) return floorTexCache[key];
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext("2d");
      ctx.fillStyle = deckColor || "#1b2344";
      ctx.fillRect(0, 0, 512, 512);

      // Subtle architectural bevels and hairline twilight circuit lines (anti-moire)
      ctx.strokeStyle = "rgba(56, 189, 248, 0.13)";
      ctx.lineWidth = 2;
      for (let i = 0; i <= 512; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 512);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(512, i);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(192, 132, 252, 0.24)";
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, 508, 508);

      // Crisp corner registration ticks
      ctx.fillStyle = "rgba(34, 211, 238, 0.35)";
      [0, 256].forEach(function (ox) {
        [0, 256].forEach(function (oy) {
          ctx.fillRect(ox + 8, oy + 8, 10, 3);
          ctx.fillRect(ox + 8, oy + 8, 3, 10);
        });
      });

      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(5.5, 5.5);
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      floorTexCache[key] = tex;
      return tex;
    }

    function getMinimalFloorTexture(deckColor, trimColor) {
      const key = "minimal:" + deckColor + ":" + trimColor;
      if (floorTexCache[key]) return floorTexCache[key];
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext("2d");
      ctx.fillStyle = deckColor || "#f4f1ea";
      ctx.fillRect(0, 0, 512, 512);

      ctx.strokeStyle = "rgba(180, 173, 160, 0.24)";
      ctx.lineWidth = 2;
      for (let i = 0; i <= 512; i += 128) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 512);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(512, i);
        ctx.stroke();
      }
      // Subtle designer studio alignment crosses
      ctx.fillStyle = "rgba(120, 113, 108, 0.25)";
      for (let x = 128; x < 512; x += 128) {
        for (let y = 128; y < 512; y += 128) {
          ctx.fillRect(x - 6, y - 1, 12, 2);
          ctx.fillRect(x - 1, y - 6, 2, 12);
        }
      }

      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(4, 4);
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      floorTexCache[key] = tex;
      return tex;
    }

    function makeCelMaterial(colorHex, extra) {
      const opts = Object.assign(
        {
          color: new THREE.Color(colorHex || "#94a3b8"),
          gradientMap: getCelGradientTexture()
        },
        extra || {}
      );
      return new THREE.MeshToonMaterial(opts);
    }

    function makeMaterial(colorHex, style, extra) {
      const st = style || {};
      const opts = Object.assign(
        {
          color: new THREE.Color(colorHex || "#94a3b8"),
          roughness: typeof st.roughness === "number" ? st.roughness : 0.72,
          metalness: typeof st.metalness === "number" ? st.metalness : 0.08
        },
        extra || {}
      );
      if (st.id === "voxel" && !opts.emissiveIntensity) {
        opts.roughness = Math.max(0.84, opts.roughness);
      }
      return new THREE.MeshStandardMaterial(opts);
    }

    function addMesh(parent, geometry, material, pos, castShadow) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.castShadow = castShadow !== false;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    // Create a crisp CanvasTexture for signs or the live Social Feed Wall
    function createFeedTexture(posts, ownerLabel, style) {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 420;
      const ctx = canvas.getContext("2d");

      const bg = style.labelBg || "#0f172a";
      const isMinimal = style.id === "minimal";
      const isCozy = style.id === "cozy";
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = style.labelBorder || "#6c8cff";
      ctx.fillRect(0, 0, canvas.width, 58);

      ctx.fillStyle = isMinimal ? "#ffffff" : "#0b1020";
      ctx.font = "bold 24px Segoe UI, sans-serif";
      ctx.fillText("Cognify Live Feed — " + ownerLabel, 20, 38);

      const latest = (posts || []).slice(0, 3);
      let y = 94;
      latest.forEach(function (post) {
        ctx.fillStyle = isMinimal ? "#f3f1ec" : isCozy ? "#fffbeb" : "#1e293b";
        ctx.fillRect(20, y - 22, canvas.width - 40, 92);
        if (isMinimal || isCozy) {
          ctx.strokeStyle = isMinimal ? "#d6d3d1" : "#f59e0b";
          ctx.lineWidth = 2;
          ctx.strokeRect(20, y - 22, canvas.width - 40, 92);
        }

        ctx.fillStyle = isMinimal ? "#ea580c" : isCozy ? "#b45309" : "#67e8f9";
        ctx.font = "bold 18px Segoe UI, sans-serif";
        ctx.fillText(post.author + "  #" + post.tag, 34, y + 4);

        ctx.fillStyle = style.labelText || "#e2e8f0";
        ctx.font = "17px Segoe UI, sans-serif";
        const snippet = post.text.length > 62 ? post.text.slice(0, 62) + "..." : post.text;
        ctx.fillText(snippet, 34, y + 34);

        ctx.fillStyle = style.labelSub || "#94a3b8";
        ctx.font = "14px Segoe UI, sans-serif";
        ctx.fillText(post.likes + " likes  •  Click wall to open or post", 34, y + 58);
        y += 108;
      });

      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    function createLabelTexture(title, subtitle, accentColor, style) {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 192;
      const ctx = canvas.getContext("2d");
      const st = style || {};
      const useLight = st.id === "cozy" || st.id === "minimal";

      ctx.fillStyle = useLight ? (st.labelBg || "#fffbeb") : (st.labelBg || "#0f172a");
      ctx.fillRect(0, 0, 512, 192);
      ctx.strokeStyle = accentColor || st.labelBorder || "#6c8cff";
      ctx.lineWidth = st.id === "minimal" ? 6 : 8;
      ctx.strokeRect(6, 6, 500, 180);

      ctx.fillStyle = useLight ? (st.labelText || "#1c1917") : (st.labelText || "#f8fafc");
      ctx.font = "bold 33px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText((title || "").slice(0, 24), 256, 86);

      ctx.fillStyle = useLight ? (st.labelSub || "#78716c") : (st.labelSub || "#94a3b8");
      ctx.font = "23px Segoe UI, sans-serif";
      ctx.fillText((subtitle || "").slice(0, 32), 256, 138);

      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    function addPartToGroup(group, part, mat, styleOrIsVoxel) {
      const styleId = typeof styleOrIsVoxel === "object" && styleOrIsVoxel
        ? styleOrIsVoxel.id
        : (styleOrIsVoxel ? "voxel" : "cozy");
      const s = part.size || [1, 1, 1];
      const rawPos = part.pos || [0, 0.5, 0];
      const rotDeg = Array.isArray(part.rot) ? part.rot : [0, 0, 0];
      const hasRot = Boolean(rotDeg[0] || rotDeg[1] || rotDeg[2]);
      let targetGroup = group;
      let p = rawPos;
      if (hasRot) {
        const partPivot = new THREE.Group();
        partPivot.position.set(rawPos[0] || 0, rawPos[1] || 0, rawPos[2] || 0);
        const degToRad = Math.PI / 180;
        partPivot.rotation.set(
          (Number(rotDeg[0]) || 0) * degToRad,
          (Number(rotDeg[1]) || 0) * degToRad,
          (Number(rotDeg[2]) || 0) * degToRad
        );
        group.add(partPivot);
        targetGroup = partPivot;
        p = [0, 0, 0];
      }
      const w = Math.max(0.1, s[0] || 1);
      const h = Math.max(0.1, s[1] || 1);
      const d = Math.max(0.1, s[2] || 1);

      if (styleId === "voxel") {
        if (part.shape === "cone") {
          addMesh(targetGroup, new THREE.BoxGeometry(w, h * 0.38, d), mat, [p[0], p[1] - h * 0.31, p[2]]);
          addMesh(targetGroup, new THREE.BoxGeometry(w * 0.64, h * 0.34, d * 0.64), mat, [p[0], p[1] + h * 0.04, p[2]]);
          addMesh(targetGroup, new THREE.BoxGeometry(w * 0.3, h * 0.3, d * 0.3), mat, [p[0], p[1] + h * 0.35, p[2]]);
          return;
        }
        if (part.shape === "torus") {
          const t = Math.max(0.12, Math.min(w, d) * 0.16);
          const halfW = w * 0.44;
          const halfD = d * 0.44;
          addMesh(targetGroup, new THREE.BoxGeometry(w, h, t), mat, [p[0], p[1], p[2] - halfD]);
          addMesh(targetGroup, new THREE.BoxGeometry(w, h, t), mat, [p[0], p[1], p[2] + halfD]);
          addMesh(targetGroup, new THREE.BoxGeometry(t, h, Math.max(0.1, d - t * 2)), mat, [p[0] - halfW, p[1], p[2]]);
          addMesh(targetGroup, new THREE.BoxGeometry(t, h, Math.max(0.1, d - t * 2)), mat, [p[0] + halfW, p[1], p[2]]);
          return;
        }
        if (part.shape === "sphere") {
          addMesh(targetGroup, new THREE.BoxGeometry(w * 0.85, h * 0.72, d * 0.85), mat, [p[0], p[1], p[2]]);
          addMesh(targetGroup, new THREE.BoxGeometry(w * 0.56, h, d * 0.56), mat, [p[0], p[1], p[2]]);
          return;
        }
        if (part.shape === "cylinder") {
          addMesh(targetGroup, new THREE.BoxGeometry(w * 0.88, h, d * 0.88), mat, p);
          return;
        }
        addMesh(targetGroup, new THREE.BoxGeometry(w, h, d), mat, p);
        return;
      }

      if (styleId === "cyber") {
        let cyberGeo;
        switch (part.shape) {
          case "cylinder":
            cyberGeo = new THREE.CylinderGeometry(w * 0.48, w * 0.52, h, 6);
            break;
          case "sphere":
            cyberGeo = new THREE.OctahedronGeometry(0.5, 1);
            cyberGeo.scale(w, h, d);
            break;
          case "cone":
            cyberGeo = new THREE.ConeGeometry(w * 0.52, h, 6);
            break;
          case "torus":
            cyberGeo = new THREE.TorusGeometry(w * 0.42, Math.max(0.08, h * 0.3), 6, 8);
            cyberGeo.rotateX(Math.PI / 2);
            break;
          case "box":
          default:
            cyberGeo = new THREE.BoxGeometry(w, h, d);
            break;
        }
        const cyberMesh = addMesh(targetGroup, cyberGeo, mat, p);
        if (part.shape === "box" && Math.max(w, h, d) >= 0.48) {
          const edgeColor = part.emissive ? "#ffffff" : "#22d3ee";
          const edgeLines = new THREE.LineSegments(
            new THREE.EdgesGeometry(cyberGeo),
            new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: part.emissive ? 0.48 : 0.24 })
          );
          cyberMesh.add(edgeLines);
        }
        return;
      }

      let geo;
      const radialSegs = styleId === "minimal" ? 28 : 22;
      switch (part.shape) {
        case "cylinder":
          geo = new THREE.CylinderGeometry(w * 0.5, w * 0.5, h, radialSegs);
          break;
        case "sphere":
          geo = new THREE.SphereGeometry(0.5, radialSegs, 16);
          geo.scale(w, h, d);
          break;
        case "cone":
          geo = new THREE.ConeGeometry(w * 0.5, h, styleId === "cozy" ? 18 : 20);
          break;
        case "torus":
          geo = new THREE.TorusGeometry(w * 0.42, Math.max(0.08, h * 0.3), 14, 28);
          geo.rotateX(Math.PI / 2);
          break;
        case "box":
        default:
          geo = new THREE.BoxGeometry(w, h, d);
          break;
      }
      const added = addMesh(targetGroup, geo, mat, p);
      if (styleId === "minimal" && (part.shape === "box" || part.shape === "cylinder")) {
        const inkLines = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 32),
          new THREE.LineBasicMaterial({ color: "#78716c", transparent: true, opacity: 0.2 })
        );
        added.add(inkLines);
      }
    }

    let activeLightSpecs = [];

    function registerSceneLight(x, y, z, colorHex, intensity) {
      activeLightSpecs.push({ x: x, y: y, z: z, color: colorHex, intensity: intensity });
    }

    function applyLightPool() {
      for (let i = 0; i < lampLightPool.length; i++) {
        const slot = lampLightPool[i];
        const spec = activeLightSpecs[i];
        if (spec) {
          slot.light.position.set(spec.x, spec.y, spec.z);
          slot.light.color.set(spec.color || "#fef08a");
          slot.light.intensity = spec.intensity;
          slot.baseIntensity = spec.intensity;
        } else {
          slot.light.intensity = 0;
          slot.baseIntensity = 0;
          slot.light.position.set(0, -50, 0);
        }
      }
    }

    function buildAmbientMotes(style) {
      const count = 20;
      const moteColor = style.id === "cyber" ? "#22d3ee" : style.id === "cozy" ? "#fde68a" : style.id === "minimal" ? "#d6d3d1" : "#ffffff";
      const moteSize = style.id === "voxel" ? 0.11 : 0.085;
      const geo = style.id === "voxel"
        ? new THREE.BoxGeometry(moteSize, moteSize, moteSize)
        : new THREE.SphereGeometry(moteSize * 0.65, 6, 6);
      const mat = new THREE.MeshBasicMaterial({
        color: moteColor,
        transparent: true,
        opacity: style.id === "minimal" ? 0.35 : 0.72
      });
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + i * 0.41;
        const rad = 3.2 + (i % 5) * 1.75;
        const mx = Math.cos(angle) * rad;
        const mz = Math.sin(angle) * rad;
        const my = 0.9 + (i % 4) * 0.85;
        const m = new THREE.Mesh(geo, mat);
        m.position.set(mx, my, mz);
        m.castShadow = false;
        m.receiveShadow = false;
        worldGroup.add(m);
        objectAnimations.push({
          mesh: m,
          mode: "float",
          baseY: my,
          phase: i * 0.85,
          amp: 0.22 + (i % 3) * 0.08,
          speed: 0.9 + (i % 3) * 0.25
        });
      }
    }

    let gardenTerrain;
    function buildGardenTerrain() {
      if (gardenTerrain) return;
      gardenTerrain = new THREE.Group();
      scene.add(gardenTerrain);
      function boxes(color, items) {
        const geometry = new THREE.BoxGeometry();
        const material = new THREE.MeshStandardMaterial({color, roughness: .96});
        const batch = new THREE.InstancedMesh(geometry, material, items.length);
        const matrix = new THREE.Matrix4();
        items.forEach(([x,y,z,w,h,d], index) => {
          matrix.makeScale(w,h,d).setPosition(x,y,z);
          batch.setMatrixAt(index,matrix);
        });
        gardenTerrain.add(batch);
      }
      boxes("#8f8065", [[0,-.68,0,19.6,1.1,19.6]]);
      boxes("#71876d", [[0,-.19,0,19.7,.38,19.7]]);
      boxes("#95a477", [[0,.006,-.7,13,.025,8.7]]);
      boxes("#d3bd95", [
        [-.48,.025,1.43,9.4,.034,1.05], [.45,.025,-.67,1.14,.034,3.15],
        ...Array.from({length:5}, (_,i)=>[-.48,.021,2.24+i*.42,.62,.031,.27])
      ]);
      boxes("#9a8a70", [[3.24,.028,-.49,3.36,.038,1.86]]);
      boxes("#795943", [
        ...Array.from({length:8}, (_,i)=>[-5.73+i*.91,.29,-4.38,.12,.58,.12]),
        [-2.55,.35,-4.38,6.45,.095,.095]
      ]);
    }

    function releaseGardenTerrain() {
      if (!gardenTerrain) return;
      gardenTerrain.removeFromParent();
      for (const batch of gardenTerrain.children) {
        batch.geometry.dispose();
        batch.material.dispose();
        batch.dispose();
      }
      gardenTerrain = null;
    }

    function buildFloor(style, space) {
      const floorColor = (space && space.floorTint) || style.floorColor;

      if (style.id === "voxel") {
        const size = 22;
        const tileGeo = new THREE.BoxGeometry(1.94, 0.5, 1.94);
        const matA = makeMaterial(floorColor, style);
        const matB = makeMaterial(style.floorAccent, style);
        const matC = makeMaterial(style.floorShade || "#639638", style);
        const pathMat = makeMaterial("#cbd5e1", style);
        const pathTrimMat = makeMaterial("#94a3b8", style);

        for (let gx = -5; gx <= 5; gx++) {
          for (let gz = -5; gz <= 5; gz++) {
            const onPath = gx === 0 && gz >= -2 && gz <= 4;
            const hash = Math.abs((gx + 11) * 7 + (gz + 13) * 13);
            const m = onPath
              ? (Math.abs(gz) % 2 === 0 ? pathMat : pathTrimMat)
              : (hash % 5 === 0 ? matC : (Math.abs(gx + gz) % 2 === 0 ? matA : matB));
            const microY = onPath ? 0.025 : ((hash % 3) - 1) * 0.022;
            addMesh(worldGroup, tileGeo, m, [gx * 2, -0.25 + microY, gz * 2], false);
          }
        }
        // Stepped 3-tier bedrock island skirt
        addMesh(worldGroup, new THREE.BoxGeometry(size, 0.45, size), makeMaterial("#78553a", style), [0, -0.68, 0], false);
        addMesh(worldGroup, new THREE.BoxGeometry(size - 0.8, 0.72, size - 0.8), makeMaterial("#57534e", style), [0, -1.24, 0], false);
        addMesh(worldGroup, new THREE.BoxGeometry(size - 2.4, 0.55, size - 2.4), makeMaterial("#334155", style), [0, -1.85, 0], false);

        // Perimeter voxel grass tufts & stone outcrops (strictly outside play core)
        const tuftMat = makeMaterial("#84cc16", style);
        const stoneMat = makeMaterial("#94a3b8", style);
        [[-9.8, -9.8], [9.8, -9.8], [-9.8, 9.8], [9.8, 9.8], [-10.1, 2.2], [10.1, -3.4]].forEach(function (pt, idx) {
          addMesh(worldGroup, new THREE.BoxGeometry(0.95, 0.42, 0.95), stoneMat, [pt[0], 0.21, pt[1]]);
          addMesh(worldGroup, new THREE.BoxGeometry(0.45, 0.34, 0.45), tuftMat, [pt[0] + (idx % 2 === 0 ? 0.35 : -0.35), 0.17, pt[1] + 0.3]);
        });

        // Distant floating voxel clouds drifting smoothly above the horizon
        const cloudMat = makeMaterial("#f8fafc", style);
        [[-14, 10.5, -18, 1.1], [13, 12.0, -21, 1.3], [-4, 13.5, -24, 0.95], [20, 10.8, -12, 1.0]].forEach(function (c, i) {
          const cg = new THREE.Group();
          cg.position.set(c[0], c[1], c[2]);
          cg.scale.set(c[3], c[3], c[3]);
          addMesh(cg, new THREE.BoxGeometry(3.8, 0.9, 2.0), cloudMat, [0, 0, 0], false);
          addMesh(cg, new THREE.BoxGeometry(2.2, 0.8, 1.6), cloudMat, [0.4, 0.65, 0], false);
          worldGroup.add(cg);
          objectAnimations.push({ mesh: cg, mode: "drift", baseX: c[0], phase: i * 1.4, amp: 1.8, speed: 0.16 });
        });
      } else if (style.id === "cozy") {
        // Turquoise lagoon disc below the floating meadow island
        const waterMat = makeMaterial(style.waterColor || "#5ec2d9", style, { roughness: 0.28, metalness: 0.08 });
        addMesh(worldGroup, new THREE.CylinderGeometry(38, 38, 0.25, 48), waterMat, [0, -1.28, 0], false);

        // Warm terracotta cliff + sandy shoreline collar + thick rounded grassy meadow island
        const shoreMat = makeMaterial("#f4dfa6", style);
        const cliffMat = makeMaterial(style.cliffColor || "#d99262", style);
        const grassMat = makeMaterial(floorColor, style);
        addMesh(worldGroup, new THREE.CylinderGeometry(13.6, 14.2, 0.28, 40), shoreMat, [0, -1.06, 0], false);
        addMesh(worldGroup, new THREE.CylinderGeometry(12.5, 13.3, 1.25, 40), cliffMat, [0, -0.78, 0], false);
        addMesh(worldGroup, new THREE.CylinderGeometry(13.0, 12.75, 0.42, 42), grassMat, [0, -0.19, 0], false);

        // Curved flat stepping-stone garden path
        const stoneMat = makeMaterial("#ebe2d0", style);
        for (let i = 0; i < 6; i++) {
          const sx = Math.sin(i * 0.55) * 0.65;
          const sz = 4.6 - i * 1.25;
          const st = addMesh(worldGroup, new THREE.CylinderGeometry(0.46, 0.52, 0.08, 12), stoneMat, [sx, 0.04, sz], false);
          st.scale.set(1.25, 1, 0.9);
        }

        // Instanced wildflowers & smooth moss stones around perimeter
        const bushGeo = new THREE.SphereGeometry(0.45, 10, 8);
        const bushMat = makeMaterial("#79b865", style);
        const rockMat = makeMaterial("#cfc7ba", style);
        const flowerMat = makeMaterial("#fde047", style);
        const rockCount = 14;
        const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, rockCount);
        const rockInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.36, 1), rockMat, rockCount);
        const flowerInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.04, 0.08, 7), flowerMat, 24);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < rockCount; i++) {
          const a = (i / rockCount) * Math.PI * 2 + 0.18;
          const r = 11.4 + (i % 2) * 0.55;
          dummy.position.set(Math.cos(a) * r, 0.16, Math.sin(a) * r);
          dummy.scale.set(1.15, 0.72, 1.05);
          dummy.rotation.y = a;
          dummy.updateMatrix();
          bushInst.setMatrixAt(i, dummy.matrix);

          dummy.position.set(Math.cos(a + 0.14) * (r + 0.25), 0.12, Math.sin(a + 0.14) * (r + 0.25));
          dummy.scale.set(0.9, 0.65, 1.1);
          dummy.updateMatrix();
          rockInst.setMatrixAt(i, dummy.matrix);
        }
        for (let f = 0; f < 24; f++) {
          const fa = (f / 24) * Math.PI * 2;
          const fr = 10.2 + (f % 3) * 0.65;
          dummy.position.set(Math.cos(fa) * fr, 0.08, Math.sin(fa) * fr);
          dummy.scale.set(1, 1, 1);
          dummy.rotation.set(0, fa, 0);
          dummy.updateMatrix();
          flowerInst.setMatrixAt(f, dummy.matrix);
        }
        bushInst.castShadow = true;
        rockInst.castShadow = true;
        worldGroup.add(bushInst);
        worldGroup.add(rockInst);
        worldGroup.add(flowerInst);
      } else if (style.id === "cyber") {
        // Dark indigo chassis + twilight matte tech deck with anti-moire CanvasTexture
        const chassisMat = makeMaterial("#090d1f", style, { roughness: 0.55, metalness: 0.3 });
        addMesh(worldGroup, new THREE.BoxGeometry(22.4, 0.65, 22.4), chassisMat, [0, -0.48, 0], false);

        const deckTex = getCyberFloorTexture(floorColor, style.floorGrid, style.floorGridMajor);
        const deckMat = new THREE.MeshStandardMaterial({
          map: deckTex,
          roughness: 0.34,
          metalness: 0.24
        });
        addMesh(worldGroup, new THREE.BoxGeometry(21.6, 0.28, 21.6), deckMat, [0, -0.14, 0], false);

        // Perimeter glowing neon rail + 4 chamfered corner beacons
        const railCyan = makeMaterial("#22d3ee", style, { emissive: new THREE.Color("#22d3ee"), emissiveIntensity: 0.95 });
        const railMagenta = makeMaterial("#ff2e97", style, { emissive: new THREE.Color("#ff2e97"), emissiveIntensity: 0.95 });
        addMesh(worldGroup, new THREE.BoxGeometry(21.8, 0.08, 0.14), railCyan, [0, 0.04, -10.86], false);
        addMesh(worldGroup, new THREE.BoxGeometry(21.8, 0.08, 0.14), railCyan, [0, 0.04, 10.86], false);
        addMesh(worldGroup, new THREE.BoxGeometry(0.14, 0.08, 21.8), railMagenta, [-10.86, 0.04, 0], false);
        addMesh(worldGroup, new THREE.BoxGeometry(0.14, 0.08, 21.8), railMagenta, [10.86, 0.04, 0], false);

        const postMat = makeMaterial("#1e293b", style);
        [[-10.65, -10.65], [10.65, -10.65], [-10.65, 10.65], [10.65, 10.65]].forEach(function (pt, idx) {
          addMesh(worldGroup, new THREE.CylinderGeometry(0.32, 0.42, 0.9, 6), postMat, [pt[0], 0.45, pt[1]], false);
          addMesh(worldGroup, new THREE.CylinderGeometry(0.24, 0.24, 0.14, 6), idx % 2 === 0 ? railCyan : railMagenta, [pt[0], 0.94, pt[1]], false);
        });

        // Distant non-interactive skyline monolith ring for cyber horizon depth
        const bldgMat = makeMaterial("#101730", style, { roughness: 0.72, metalness: 0.18 });
        const slitCyan = new THREE.MeshBasicMaterial({ color: "#22d3ee" });
        const slitMag = new THREE.MeshBasicMaterial({ color: "#ff2e97" });
        for (let b = 0; b < 12; b++) {
          const ang = (b / 12) * Math.PI * 2 + 0.22;
          const dist = 28 + (b % 3) * 4;
          const h = 7 + (b % 4) * 3.5;
          const w = 2.6 + (b % 2) * 1.4;
          const bx = Math.cos(ang) * dist;
          const bz = Math.sin(ang) * dist;
          addMesh(worldGroup, new THREE.BoxGeometry(w, h, w), bldgMat, [bx, h * 0.5 - 5.2, bz], false);
          const slit = addMesh(worldGroup, new THREE.BoxGeometry(w * 0.78, 0.18, w + 0.06), b % 2 === 0 ? slitCyan : slitMag, [bx, h - 5.6, bz], false);
          slit.rotation.y = ang;
        }
      } else {
        // Minimal Studio: warm gallery cyclorama plane + matte stone display plinth + beech trim
        const cycMat = makeMaterial("#e8e4dc", style, { roughness: 0.96, metalness: 0.0 });
        const cyc = addMesh(worldGroup, new THREE.PlaneGeometry(140, 140), cycMat, [0, -0.58, 0], false);
        cyc.rotation.x = -Math.PI / 2;

        const plinthTex = getMinimalFloorTexture(floorColor, style.plinthTrim);
        const plinthMat = new THREE.MeshStandardMaterial({
          map: plinthTex,
          roughness: 0.88,
          metalness: 0.02
        });
        addMesh(worldGroup, new THREE.BoxGeometry(22, 0.54, 22), plinthMat, [0, -0.27, 0], false);

        const trimMat = makeMaterial(style.plinthTrim || "#d6c4ac", style, { roughness: 0.82, metalness: 0.02 });
        addMesh(worldGroup, new THREE.BoxGeometry(22.4, 0.16, 22.4), trimMat, [0, -0.5, 0], false);
      }

      buildAmbientMotes(style);
    }

    function addShadowDisc(group, radius) {
      const discMat = new THREE.MeshBasicMaterial({
        map: getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.78
      });
      const disc = addMesh(group, new THREE.PlaneGeometry(radius, radius), discMat, [0, 0.014, 0], false);
      disc.rotation.x = -Math.PI / 2;
      disc.receiveShadow = false;
      disc.userData.nonInteractive = true;
      return disc;
    }

    function buildObjectMesh(obj, style, posts, spaceOwner, isSelected) {
      if (obj.visible === false) return;
      const rootGroup = new THREE.Group();
      rootGroup.position.set(obj.x || 0, obj.y || 0, obj.z || 0);
      rootGroup.rotation.y = obj.rotation || 0;
      rootGroup.userData.baseY = obj.y || 0;
      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.order = "YXZ";
      tiltGroup.rotation.x = obj.rotX || 0;
      tiltGroup.rotation.z = obj.rotZ || 0;
      const group = new THREE.Group();
      tiltGroup.add(group);
      rootGroup.add(tiltGroup);
      rootGroup.userData.tiltGroup = tiltGroup;
      rootGroup.userData.spinGroup = group;
      const isVoxel = style.id === "voxel";
      const isCyber = style.id === "cyber";
      const isCozy = style.id === "cozy";
      const isMinimal = style.id === "minimal";
      const primaryColor = obj.color || "#6c8cff";
      let shadowSize = 2.0;

      switch (obj.type) {
        case "tree": {
          shadowSize = 2.5;
          const trunkMat = makeMaterial(isCyber ? "#1e293b" : isMinimal ? "#a8896c" : "#7f5539", style);
          const leafMat = makeMaterial(isMinimal ? "#6d9f71" : primaryColor, style);
          const canopyGroup = new THREE.Group();
          if (isVoxel) {
            addMesh(group, new THREE.BoxGeometry(0.66, 1.9, 0.66), trunkMat, [0, 0.95, 0]);
            addMesh(group, new THREE.BoxGeometry(1.1, 0.25, 1.1), trunkMat, [0, 0.12, 0]);
            addMesh(canopyGroup, new THREE.BoxGeometry(2.2, 1.0, 2.2), leafMat, [0, 2.2, 0]);
            addMesh(canopyGroup, new THREE.BoxGeometry(1.55, 0.9, 1.55), leafMat, [0.12, 3.0, -0.08]);
            addMesh(canopyGroup, new THREE.BoxGeometry(0.85, 0.7, 0.85), leafMat, [-0.1, 3.7, 0.06]);
          } else if (isCyber) {
            addMesh(group, new THREE.CylinderGeometry(0.2, 0.34, 1.85, 6), trunkMat, [0, 0.92, 0]);
            const ringMat = makeMaterial("#22d3ee", style, { emissive: new THREE.Color("#22d3ee"), emissiveIntensity: 0.85 });
            addMesh(group, new THREE.CylinderGeometry(0.32, 0.32, 0.12, 6), ringMat, [0, 1.5, 0]);
            addMesh(canopyGroup, new THREE.ConeGeometry(1.18, 1.8, 6), leafMat, [0, 2.25, 0]);
            addMesh(canopyGroup, new THREE.ConeGeometry(0.84, 1.3, 6), leafMat, [0, 3.15, 0]);
          } else if (isMinimal) {
            addMesh(group, new THREE.CylinderGeometry(0.48, 0.52, 0.12, 20), makeMaterial("#d6d3d1", style), [0, 0.06, 0]);
            addMesh(group, new THREE.CylinderGeometry(0.18, 0.24, 1.9, 20), trunkMat, [0, 0.98, 0]);
            addMesh(canopyGroup, new THREE.SphereGeometry(1.02, 24, 18), leafMat, [0, 2.35, 0]);
            addMesh(canopyGroup, new THREE.SphereGeometry(0.68, 20, 16), leafMat, [0.42, 2.95, 0.18]);
          } else {
            addMesh(group, new THREE.CylinderGeometry(0.22, 0.36, 1.9, 14), trunkMat, [0, 0.95, 0]);
            addMesh(canopyGroup, new THREE.SphereGeometry(1.12, 18, 14), leafMat, [0, 2.35, 0]);
            addMesh(canopyGroup, new THREE.SphereGeometry(0.82, 16, 12), leafMat, [-0.52, 2.55, 0.28]);
            addMesh(canopyGroup, new THREE.SphereGeometry(0.76, 16, 12), leafMat, [0.5, 2.68, -0.22]);
          }
          group.add(canopyGroup);
          objectAnimations.push({ mesh: canopyGroup, mode: "sway", phase: (obj.x || 0) * 0.7 + (obj.z || 0) * 0.5 });
          break;
        }

        case "bench":
        case "couch": {
          shadowSize = 2.7;
          const seatColor = isMinimal ? "#d6b892" : primaryColor;
          const seatMat = makeMaterial(seatColor, style);
          const legMat = makeMaterial(isCozy ? "#8b5e3c" : isMinimal ? "#27272a" : "#334155", style);
          addMesh(group, new THREE.BoxGeometry(2.4, 0.42, 1.0), seatMat, [0, 0.54, 0]);
          addMesh(group, new THREE.BoxGeometry(2.4, 0.72, 0.26), seatMat, [0, 1.04, -0.36]);
          addMesh(group, new THREE.BoxGeometry(0.24, 0.4, 0.88), legMat, [-1.0, 0.2, 0]);
          addMesh(group, new THREE.BoxGeometry(0.24, 0.4, 0.88), legMat, [1.0, 0.2, 0]);
          if (isCozy) {
            const cushionMat = makeMaterial("#fef3c7", style);
            addMesh(group, new THREE.SphereGeometry(0.26, 12, 10), cushionMat, [-0.72, 0.88, -0.14]).scale.set(1.0, 0.8, 0.55);
          } else if (isCyber) {
            const trimMat = makeMaterial("#22d3ee", style, { emissive: new THREE.Color("#22d3ee"), emissiveIntensity: 0.9 });
            addMesh(group, new THREE.BoxGeometry(2.36, 0.07, 0.08), trimMat, [0, 0.34, 0.48], false);
          }
          if (obj.type === "couch") {
            addMesh(group, new THREE.BoxGeometry(0.28, 0.55, 1.0), seatMat, [-1.06, 0.85, 0]);
            addMesh(group, new THREE.BoxGeometry(0.28, 0.55, 1.0), seatMat, [1.06, 0.85, 0]);
          }
          break;
        }

        case "table": {
          shadowSize = 2.3;
          const topMat = makeMaterial(primaryColor, style);
          const legMat = makeMaterial(isCozy ? "#8b5e3c" : "#475569", style);
          const topGeo = isVoxel || isCyber ? new THREE.BoxGeometry(2.0, 0.2, 1.4) : new THREE.CylinderGeometry(1.1, 1.1, 0.18, 22);
          addMesh(group, topGeo, topMat, [0, 0.9, 0]);
          addMesh(group, new THREE.BoxGeometry(0.18, 0.85, 0.18), legMat, [-0.72, 0.42, -0.45]);
          addMesh(group, new THREE.BoxGeometry(0.18, 0.85, 0.18), legMat, [0.72, 0.42, -0.45]);
          addMesh(group, new THREE.BoxGeometry(0.18, 0.85, 0.18), legMat, [-0.72, 0.42, 0.45]);
          addMesh(group, new THREE.BoxGeometry(0.18, 0.85, 0.18), legMat, [0.72, 0.42, 0.45]);
          break;
        }

        case "lamp": {
          shadowSize = 1.4;
          const lit = obj.isLit !== false;
          const postMat = makeMaterial(isCozy ? "#5c4033" : isMinimal ? "#27272a" : "#334155", style);
          const bulbMat = makeMaterial(lit ? primaryColor : "#475569", style, {
            emissive: new THREE.Color(lit ? primaryColor : "#000000"),
            emissiveIntensity: lit ? 0.95 : 0
          });
          if (isCyber) {
            addMesh(group, new THREE.CylinderGeometry(0.16, 0.26, 2.55, 6), postMat, [0, 1.28, 0]);
            addMesh(group, new THREE.OctahedronGeometry(0.46, 0), bulbMat, [0, 2.82, 0]);
          } else if (isMinimal) {
            addMesh(group, new THREE.CylinderGeometry(0.42, 0.44, 0.08, 20), postMat, [0, 0.04, 0]);
            addMesh(group, new THREE.CylinderGeometry(0.08, 0.1, 2.6, 16), postMat, [0, 1.32, 0]);
            addMesh(group, new THREE.CylinderGeometry(0.32, 0.48, 0.56, 20), bulbMat, [0, 2.75, 0]);
          } else {
            addMesh(group, new THREE.BoxGeometry(0.24, 2.6, 0.24), postMat, [0, 1.3, 0]);
            const headGeo = isVoxel ? new THREE.BoxGeometry(0.76, 0.76, 0.76) : new THREE.SphereGeometry(0.45, 16, 14);
            addMesh(group, headGeo, bulbMat, [0, 2.8, 0]);
          }
          if (lit) {
            registerSceneLight(obj.x || 0, (obj.y || 0) + 2.85, obj.z || 0, primaryColor, isCyber ? 1.5 : 1.1);
            const haloMat = new THREE.SpriteMaterial({
              map: getGlowHaloTexture(),
              color: new THREE.Color(primaryColor),
              transparent: true,
              opacity: isCyber ? 0.7 : 0.5,
              blending: THREE.AdditiveBlending,
              depthWrite: false
            });
            const halo = new THREE.Sprite(haloMat);
            halo.position.set(0, 2.82, 0);
            halo.scale.set(2.1, 2.1, 1);
            halo.userData.nonInteractive = true;
            group.add(halo);
          }
          break;
        }

        case "cabin": {
          shadowSize = 4.6;
          const wallMat = makeMaterial(isMinimal ? "#f5f5f4" : primaryColor, style);
          const roofMat = makeMaterial(isCyber ? "#1e1b4b" : isMinimal ? "#a8896c" : "#7c2d12", style);
          const doorMat = makeMaterial("#451a03", style);
          addMesh(group, new THREE.BoxGeometry(3.8, 2.3, 3.2), wallMat, [0, 1.15, 0]);
          if (isVoxel) {
            addMesh(group, new THREE.BoxGeometry(4.2, 0.55, 3.6), roofMat, [0, 2.55, 0]);
            addMesh(group, new THREE.BoxGeometry(3.2, 0.55, 2.6), roofMat, [0, 3.1, 0]);
            addMesh(group, new THREE.BoxGeometry(1.8, 0.55, 1.6), roofMat, [0, 3.65, 0]);
          } else {
            addMesh(group, new THREE.ConeGeometry(2.9, 1.6, 4), roofMat, [0, 3.1, 0]).rotation.y = Math.PI / 4;
          }
          addMesh(group, new THREE.BoxGeometry(0.9, 1.5, 0.15), doorMat, [0, 0.75, 1.62]);
          const winMat = makeMaterial("#fde047", style, { emissive: new THREE.Color(isCyber ? "#22d3ee" : "#fbbf24"), emissiveIntensity: 0.7 });
          addMesh(group, new THREE.BoxGeometry(0.75, 0.65, 0.12), winMat, [-1.1, 1.35, 1.6], false);
          addMesh(group, new THREE.BoxGeometry(0.75, 0.65, 0.12), winMat, [1.1, 1.35, 1.6], false);
          break;
        }

        case "arch":
        case "pillar": {
          shadowSize = obj.type === "pillar" ? 1.5 : 3.8;
          const mat = makeMaterial(primaryColor, style, {
            emissive: new THREE.Color(primaryColor),
            emissiveIntensity: isCyber ? 0.55 : 0.08
          });
          if (obj.type === "pillar") {
            const pGeo = isVoxel ? new THREE.BoxGeometry(0.9, 3.2, 0.9) : isCyber ? new THREE.CylinderGeometry(0.45, 0.5, 3.2, 6) : new THREE.CylinderGeometry(0.45, 0.5, 3.2, 20);
            addMesh(group, pGeo, mat, [0, 1.6, 0]);
          } else {
            const colGeo = isCyber ? new THREE.CylinderGeometry(0.32, 0.38, 3.4, 6) : new THREE.BoxGeometry(0.55, 3.4, 0.55);
            addMesh(group, colGeo, mat, [-1.8, 1.7, 0]);
            addMesh(group, colGeo, mat, [1.8, 1.7, 0]);
            addMesh(group, new THREE.BoxGeometry(4.2, 0.55, 0.65), mat, [0, 3.55, 0]);
          }
          break;
        }

        case "feed_wall": {
          shadowSize = 4.6;
          const frameColor = isCozy ? "#8b5e3c" : isMinimal ? "#27272a" : "#1e293b";
          const frameMat = makeMaterial(frameColor, style);
          addMesh(group, new THREE.BoxGeometry(4.8, 3.2, 0.3), frameMat, [0, 2.0, 0]);
          addMesh(group, new THREE.BoxGeometry(0.5, 0.6, 0.5), frameMat, [-1.4, 0.3, 0]);
          addMesh(group, new THREE.BoxGeometry(0.5, 0.6, 0.5), frameMat, [1.4, 0.3, 0]);
          if (isCyber) {
            const trimMat = makeMaterial("#22d3ee", style, { emissive: new THREE.Color("#22d3ee"), emissiveIntensity: 0.9 });
            addMesh(group, new THREE.BoxGeometry(4.9, 0.08, 0.34), trimMat, [0, 3.62, 0], false);
          }

          const screenMat = new THREE.MeshBasicMaterial({
            map: createFeedTexture(posts, spaceOwner, style)
          });
          addMesh(group, new THREE.PlaneGeometry(4.4, 2.8), screenMat, [0, 2.0, 0.17], false);
          break;
        }

        case "guestbook": {
          shadowSize = 1.6;
          const pedMat = makeMaterial(isCozy ? "#8b5e3c" : isMinimal ? "#e7e5e4" : "#334155", style);
          const bookMat = makeMaterial(primaryColor, style, {
            emissive: new THREE.Color(primaryColor),
            emissiveIntensity: isCyber ? 0.35 : 0.1
          });
          addMesh(group, new THREE.BoxGeometry(0.9, 1.25, 0.9), pedMat, [0, 0.625, 0]);
          const book = addMesh(group, new THREE.BoxGeometry(1.1, 0.18, 0.8), bookMat, [0, 1.38, 0]);
          book.rotation.x = 0.25;
          const signMat = new THREE.MeshBasicMaterial({
            map: createLabelTexture("Guestbook", "Click to Sign Note", primaryColor, style)
          });
          addMesh(group, new THREE.PlaneGeometry(1.6, 0.6), signMat, [0, 2.05, 0], false);
          break;
        }

        case "portal": {
          shadowSize = 3.2;
          const frameColor = isCozy ? "#8b5e3c" : isMinimal ? "#27272a" : "#1e293b";
          const frameMat = makeMaterial(frameColor, style);
          const glowMat = makeMaterial(primaryColor, style, {
            emissive: new THREE.Color(primaryColor),
            emissiveIntensity: 0.85,
            transparent: true,
            opacity: 0.82
          });
          addMesh(group, new THREE.BoxGeometry(0.45, 3.2, 0.55), frameMat, [-1.25, 1.6, 0]);
          addMesh(group, new THREE.BoxGeometry(0.45, 3.2, 0.55), frameMat, [1.25, 1.6, 0]);
          addMesh(group, new THREE.BoxGeometry(3.0, 0.45, 0.55), frameMat, [0, 3.3, 0]);

          // Keep portal pane framed inside the opening (never clipping out sideways!)
          const portalFieldMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(primaryColor),
            transparent: true,
            opacity: 0.26,
            side: THREE.DoubleSide
          });
          addMesh(group, new THREE.PlaneGeometry(2.0, 2.85), portalFieldMat, [0, 1.65, 0], false);

          const vortex = addMesh(
            group,
            isVoxel ? new THREE.BoxGeometry(0.85, 0.85, 0.18) : new THREE.TorusGeometry(0.76, 0.12, 10, isCyber ? 6 : 26),
            glowMat,
            [0, 1.68, 0],
            false
          );
          if (isVoxel) {
            vortex.rotation.z = Math.PI / 4;
            animatedObjects.push({ mesh: vortex, mode: "spin_z" });
          } else {
            animatedObjects.push({ mesh: vortex, mode: "spin_z" });
          }
          registerSceneLight(obj.x || 0, (obj.y || 0) + 1.8, obj.z || 0, primaryColor, 0.85);

          const labelMat = new THREE.MeshBasicMaterial({
            map: createLabelTexture(obj.label || "Portal", "Click to Visit Space", primaryColor, style)
          });
          addMesh(group, new THREE.PlaneGeometry(2.5, 0.85), labelMat, [0, 4.15, 0], false);
          break;
        }

        case "custom_widget": {
          shadowSize = 2.6;
          const bodyMat = makeMaterial(isCozy ? "#8b5e3c" : isMinimal ? "#d6d3d1" : "#1e293b", style);
          addMesh(group, new THREE.BoxGeometry(2.4, 2.1, 0.45), bodyMat, [0, 1.25, 0]);
          const screenMat = new THREE.MeshBasicMaterial({
            map: createLabelTexture(obj.label || "Mini-App", "Click to Launch Creation", primaryColor, style)
          });
          addMesh(group, new THREE.PlaneGeometry(2.1, 1.3), screenMat, [0, 1.45, 0.25], false);
          break;
        }

        case "generated":
        case "custom_build": {
          shadowSize = 2.4;
          const parts = Array.isArray(obj.parts) ? obj.parts : [];
          const hasLightControl =
            obj.interaction === "glow" ||
            obj.isLit !== undefined ||
            (Array.isArray(obj.logic) &&
              obj.logic.some(function (r) {
                return r && r.enabled !== false && (r.actions || []).some(function (a) { return a.type === "toggle_light"; });
              }));
          const glowActive = hasLightControl ? obj.isLit !== false : true;
          const enginePowered = obj.role === "engine" && obj.vars && obj.vars.engineOn === true;
          let registeredGlow = false;
          parts.forEach(function (p) {
            const rawColor = p.color || primaryColor;
            const pColor = p.emissive && !glowActive ? "#475569" : rawColor;
            const shouldGlow = (p.emissive || enginePowered || (obj.interaction === "glow" && obj.isLit)) && glowActive;
            const mat = makeMaterial(
              pColor,
              style,
              shouldGlow
                ? { emissive: new THREE.Color(rawColor), emissiveIntensity: enginePowered ? 0.95 : 0.82 }
                : null
            );
            addPartToGroup(group, p, mat, style);
            if (shouldGlow && !registeredGlow) {
              registeredGlow = true;
              const py = (p.pos && p.pos[1]) || 1.2;
              registerSceneLight(obj.x || 0, (obj.y || 0) + py, obj.z || 0, rawColor, isCyber ? 1.0 : 0.7);
            }
          });
          break;
        }

        default: {
          const boxMat = makeMaterial(primaryColor, style);
          const geo = isVoxel ? new THREE.BoxGeometry(1.4, 1.4, 1.4) : new THREE.SphereGeometry(0.8, 18, 14);
          addMesh(group, geo, boxMat, [0, 0.75, 0]);
        }
      }

      if (!obj.attachedToId) {
        addShadowDisc(rootGroup, shadowSize);
      }

      if (obj.attachedToId) {
        rootGroup.userData.isAttached = true;
        const sc = Number(obj.attachScale) || (obj.role === "engine" ? 0.62 : 0.85);
        tiltGroup.scale.set(sc, sc, sc);
      }

      if (obj.role === "engine") {
        const engineOn = obj.vars && obj.vars.engineOn === true;
        const pRing = addMesh(
          rootGroup,
          new THREE.RingGeometry(0.95, 1.12, 24),
          new THREE.MeshBasicMaterial({ color: engineOn ? "#34d399" : "#64748b", side: THREE.DoubleSide }),
          [0, 0.04, 0],
          false
        );
        pRing.rotation.x = -Math.PI / 2;
        if (obj.attachedToId) {
          const rs = Number(obj.attachScale) || 0.62;
          pRing.scale.set(rs, rs, rs);
        }
      }

      if (obj.hasEngineMount) {
        const off = Array.isArray(obj.mountOffset) ? obj.mountOffset : [0, 0.72, 0.65];
        const bayRing = addMesh(
          group,
          new THREE.RingGeometry(0.36, 0.48, 20),
          new THREE.MeshBasicMaterial({ color: "#38bdf8", side: THREE.DoubleSide }),
          [off[0], off[1] + 0.02, off[2]],
          false
        );
        bayRing.rotation.x = -Math.PI / 2;
      }

      if (isSelected) {
        const ringGeo = new THREE.RingGeometry(1.3, 1.54, 28);
        const ringMat = new THREE.MeshBasicMaterial({
          color: isCyber ? "#22d3ee" : "#facc15",
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide
        });
        const ring = addMesh(rootGroup, ringGeo, ringMat, [0, 0.05, 0], false);
        ring.rotation.x = -Math.PI / 2;
        ring.userData.nonInteractive = true;
        selectionRings.push(ring);
      }

      // Attach object id to interactive child meshes for raycasting
      rootGroup.traverse(function (child) {
        if (child.isMesh && !child.userData.nonInteractive) {
          child.userData.objectId = obj.id;
          interactiveMeshes.push(child);
        }
      });

      objectGroupsById[obj.id] = rootGroup;
      worldGroup.add(rootGroup);
    }

    function applyHeadgearMesh(headGroup, cfg, style, headTopY, visorY, visorZ, headScale) {
      if (!cfg.hat || cfg.hat === "none") return;
      const accentMat = makeMaterial(cfg.accentColor || "#34d399", style);
      const darkMat = makeMaterial("#1e293b", style);
      const hs = headScale || 1.0;

      if (cfg.hat === "visor") {
        const visorMat = makeMaterial("#22d3ee", style, { emissive: new THREE.Color("#22d3ee"), emissiveIntensity: 0.7 });
        addMesh(headGroup, new THREE.BoxGeometry(0.48 * hs, 0.14 * hs, 0.12), visorMat, [0, visorY, visorZ]);
      } else if (cfg.hat === "crown") {
        const goldMat = makeMaterial("#fbbf24", style, { emissive: new THREE.Color("#fbbf24"), emissiveIntensity: 0.25 });
        addMesh(headGroup, new THREE.CylinderGeometry(0.24 * hs, 0.2 * hs, 0.2, 6), goldMat, [0, headTopY + 0.08, 0]);
      } else if (cfg.hat === "cap") {
        addMesh(headGroup, new THREE.BoxGeometry(0.58 * hs, 0.16, 0.58 * hs), accentMat, [0, headTopY + 0.02, 0]);
        addMesh(headGroup, new THREE.BoxGeometry(0.54 * hs, 0.08, 0.34), accentMat, [0, headTopY - 0.04, 0.32 * hs]);
      } else if (cfg.hat === "headphones") {
        addMesh(headGroup, new THREE.BoxGeometry(0.68 * hs, 0.22, 0.22), accentMat, [0, visorY, 0]);
        addMesh(headGroup, new THREE.BoxGeometry(0.62 * hs, 0.08, 0.12), darkMat, [0, headTopY + 0.04, 0]);
      } else if (cfg.hat === "wizard") {
        const wizMat = makeMaterial("#8b5cf6", style, { emissive: new THREE.Color("#8b5cf6"), emissiveIntensity: 0.2 });
        addMesh(headGroup, new THREE.CylinderGeometry(0.42 * hs, 0.42 * hs, 0.06, 14), wizMat, [0, headTopY, 0]);
        addMesh(headGroup, new THREE.ConeGeometry(0.26 * hs, 0.65, 12), wizMat, [0, headTopY + 0.32, 0]);
      }
    }

    function buildStyledAvatarRig(avatarCfg, style, variantOverride, options) {
      const cfg = avatarCfg || {};
      const opts = options || {};
      const variant = variantOverride || cfg.variant || "expressive_voxel";
      const isVoxel = style.id === "voxel";
      const root = new THREE.Group();
      const s = cfg.scale || 1.0;
      root.scale.set(s, s, s);

      const skinMat = makeMaterial(cfg.skinColor || "#f3c6a5", style);
      const bodyMat = makeMaterial(cfg.bodyColor || "#6c8cff", style);
      const accentMat = makeMaterial(cfg.accentColor || "#34d399", style);
      const darkMat = makeMaterial("#1e293b", style);
      const eyeWhiteMat = makeMaterial("#f8fafc", style);

      let leftLegPivot;
      let rightLegPivot;
      let leftKneePivot = null;
      let rightKneePivot = null;
      let leftArmPivot;
      let rightArmPivot;
      let leftElbowPivot = null;
      let rightElbowPivot = null;
      let leftBrowPivot = null;
      let rightBrowPivot = null;
      let headPivot = new THREE.Group();
      let torsoPivot = new THREE.Group();
      let sitYOffset = 0.42;
      let basePose = {
        leftLegX: 0, leftLegZ: 0,
        rightLegX: 0, rightLegZ: 0,
        leftArmX: 0, leftArmZ: 0,
        rightArmX: 0, rightArmZ: 0,
        headX: 0, headY: 0, headZ: 0,
        torsoY: 0, torsoZ: 0
      };
      let tagHeight = 2.65;

      const isCyberCandidate =
        variant === "cyber_slim" || variant === "cyber_round" || variant === "cyber_sturdy";

      if (variant === "anime_cyber") {
        // Slim human-proportioned anime Cyber figure: cel-shaded, simple cropped jacket, visible waist/hips & thigh-pelvis sockets
        const celSkin = makeCelMaterial(cfg.skinColor || "#f3c6a5");
        const celHair = makeCelMaterial(cfg.hairColor || "#1e1b4b");
        const celJacket = makeCelMaterial(cfg.bodyColor || "#2541fc");
        const celMagenta = makeCelMaterial(cfg.accentColor || "#ff1e8a");
        const celShirt = makeCelMaterial("#191645");
        const celPants = makeCelMaterial("#282466");
        const celInk = makeCelMaterial("#0f172a");
        const celWhite = makeCelMaterial("#f8fafc");
        const celCyanGlow = makeCelMaterial("#22d3ee", {
          emissive: new THREE.Color("#22d3ee"),
          emissiveIntensity: 0.78
        });
        const celVisor = makeCelMaterial("#22d3ee", {
          emissive: new THREE.Color("#22d3ee"),
          emissiveIntensity: 0.72,
          transparent: true,
          opacity: 0.78
        });
        sitYOffset = 0.06;

        // Thighs & articulated legs: rounded hip balls tuck into sculpted pelvis sockets so standing & stride join cleanly
        leftLegPivot = new THREE.Group();
        leftLegPivot.position.set(-0.115, 0.84, 0);
        addMesh(leftLegPivot, new THREE.SphereGeometry(0.084, 12, 10), celPants, [0, 0, 0]);
        addMesh(leftLegPivot, new THREE.CylinderGeometry(0.092, 0.066, 0.40, 10), celPants, [0, -0.20, 0]);
        leftKneePivot = new THREE.Group();
        leftKneePivot.position.set(0, -0.40, 0);
        addMesh(leftKneePivot, new THREE.SphereGeometry(0.066, 10, 8), celPants, [0, 0, 0]);
        addMesh(leftKneePivot, new THREE.CylinderGeometry(0.068, 0.056, 0.33, 10), celPants, [0, -0.165, 0]);
        addMesh(leftKneePivot, new THREE.BoxGeometry(0.145, 0.09, 0.23), celPants, [0, -0.37, 0.035]);
        const lToe = addMesh(leftKneePivot, new THREE.SphereGeometry(0.072, 10, 8), celPants, [0, -0.38, 0.14]);
        lToe.scale.set(0.95, 0.56, 0.9);
        addMesh(leftKneePivot, new THREE.BoxGeometry(0.15, 0.03, 0.25), celWhite, [0, -0.425, 0.04]);
        leftLegPivot.add(leftKneePivot);
        root.add(leftLegPivot);

        rightLegPivot = new THREE.Group();
        rightLegPivot.position.set(0.115, 0.84, 0);
        addMesh(rightLegPivot, new THREE.SphereGeometry(0.084, 12, 10), celPants, [0, 0, 0]);
        addMesh(rightLegPivot, new THREE.CylinderGeometry(0.092, 0.066, 0.40, 10), celPants, [0, -0.20, 0]);
        rightKneePivot = new THREE.Group();
        rightKneePivot.position.set(0, -0.40, 0);
        addMesh(rightKneePivot, new THREE.SphereGeometry(0.066, 10, 8), celPants, [0, 0, 0]);
        addMesh(rightKneePivot, new THREE.CylinderGeometry(0.068, 0.056, 0.33, 10), celPants, [0, -0.165, 0]);
        addMesh(rightKneePivot, new THREE.BoxGeometry(0.145, 0.09, 0.23), celPants, [0, -0.37, 0.035]);
        const rToe = addMesh(rightKneePivot, new THREE.SphereGeometry(0.072, 10, 8), celPants, [0, -0.38, 0.14]);
        rToe.scale.set(0.95, 0.56, 0.9);
        addMesh(rightKneePivot, new THREE.BoxGeometry(0.15, 0.03, 0.25), celWhite, [0, -0.425, 0.04]);
        rightLegPivot.add(rightKneePivot);
        root.add(rightLegPivot);

        // Torso: narrow waist flowing cleanly into visible flared hips & sculpted pelvis, under a simple cropped jacket
        torsoPivot.position.set(0, 0.84, 0);

        // 1. Sculpted pelvis cradle & hip flare (exposed cleanly below the cropped jacket)
        const pelvisBridge = addMesh(torsoPivot, new THREE.CylinderGeometry(0.175, 0.072, 0.11, 10), celPants, [0, -0.02, 0]);
        pelvisBridge.scale.set(1.06, 1.0, 0.68);
        const hipFlare = addMesh(torsoPivot, new THREE.CylinderGeometry(0.142, 0.190, 0.17, 12), celPants, [0, 0.115, 0]);
        hipFlare.scale.set(1.08, 1.0, 0.72);
        // Subtle waistband seam marking the waist-to-hip transition
        const waistSeam = addMesh(torsoPivot, new THREE.CylinderGeometry(0.146, 0.146, 0.028, 12), celMagenta, [0, 0.20, 0]);
        waistSeam.scale.set(1.07, 1.0, 0.71);

        // 2. Narrow tapered waist flowing smoothly up to ribcage
        const waistInner = addMesh(torsoPivot, new THREE.CylinderGeometry(0.175, 0.142, 0.16, 12), celShirt, [0, 0.28, 0]);
        waistInner.scale.set(1.06, 1.0, 0.69);
        const chestInner = addMesh(torsoPivot, new THREE.CylinderGeometry(0.215, 0.172, 0.28, 12), celShirt, [0, 0.49, 0]);
        chestInner.scale.set(1.05, 1.0, 0.68);

        // 3. Simple tailored cropped open jacket (stops at natural waist y = 1.08 so waist & hips remain clear)
        const jBack = addMesh(torsoPivot, new THREE.BoxGeometry(0.39, 0.37, 0.12), celJacket, [0, 0.45, -0.07]);
        jBack.rotation.x = 0.03;
        addMesh(torsoPivot, new THREE.BoxGeometry(0.16, 0.37, 0.22), celJacket, [-0.14, 0.45, 0.01]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.16, 0.37, 0.22), celJacket, [0.14, 0.45, 0.01]);
        // Thin clean bottom trim & simple low folded collar
        addMesh(torsoPivot, new THREE.BoxGeometry(0.165, 0.035, 0.225), celMagenta, [-0.14, 0.27, 0.01]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.165, 0.035, 0.225), celMagenta, [0.14, 0.27, 0.01]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.40, 0.035, 0.125), celMagenta, [0, 0.27, -0.07]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.30, 0.07, 0.14), celJacket, [0, 0.65, -0.05]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.08, 0.075, 0.16), celJacket, [-0.14, 0.65, 0.01]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.08, 0.075, 0.16), celJacket, [0.14, 0.65, 0.01]);
        root.add(torsoPivot);

        // Slim articulated empty-handed arms (shoulder + elbow + simple cuff + sculpted hand)
        leftArmPivot = new THREE.Group();
        leftArmPivot.position.set(-0.29, 1.44, 0);
        addMesh(leftArmPivot, new THREE.SphereGeometry(0.082, 10, 8), celJacket, [0, 0, 0]);
        addMesh(leftArmPivot, new THREE.CylinderGeometry(0.068, 0.072, 0.24, 10), celJacket, [0, -0.12, 0]);
        leftElbowPivot = new THREE.Group();
        leftElbowPivot.position.set(0, -0.24, 0);
        addMesh(leftElbowPivot, new THREE.CylinderGeometry(0.070, 0.082, 0.20, 10), celJacket, [0, -0.10, 0]);
        addMesh(leftElbowPivot, new THREE.CylinderGeometry(0.084, 0.084, 0.04, 10), celMagenta, [0, -0.20, 0]);
        addMesh(leftElbowPivot, new THREE.BoxGeometry(0.078, 0.11, 0.088), celSkin, [0, -0.27, 0.005]);
        leftArmPivot.add(leftElbowPivot);
        root.add(leftArmPivot);

        rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(0.29, 1.44, 0);
        addMesh(rightArmPivot, new THREE.SphereGeometry(0.082, 10, 8), celJacket, [0, 0, 0]);
        addMesh(rightArmPivot, new THREE.CylinderGeometry(0.068, 0.072, 0.24, 10), celJacket, [0, -0.12, 0]);
        rightElbowPivot = new THREE.Group();
        rightElbowPivot.position.set(0, -0.24, 0);
        addMesh(rightElbowPivot, new THREE.CylinderGeometry(0.070, 0.082, 0.20, 10), celJacket, [0, -0.10, 0]);
        addMesh(rightElbowPivot, new THREE.CylinderGeometry(0.084, 0.084, 0.04, 10), celMagenta, [0, -0.20, 0]);
        addMesh(rightElbowPivot, new THREE.BoxGeometry(0.078, 0.11, 0.088), celSkin, [0, -0.27, 0.005]);
        rightArmPivot.add(rightElbowPivot);
        root.add(rightArmPivot);

        // Anime head: tapered cheek-to-V-chin silhouette, large contoured anime eyes & brows, clean angular hair, visor OFF by default
        headPivot.position.set(0, 1.52, 0);
        addMesh(headPivot, new THREE.CylinderGeometry(0.062, 0.074, 0.13, 10), celSkin, [0, 0.06, 0]);
        const upperHead = addMesh(headPivot, new THREE.CylinderGeometry(0.185, 0.172, 0.22, 10), celSkin, [0, 0.34, 0]);
        upperHead.scale.set(0.96, 1.0, 0.94);
        const craniumCap = addMesh(headPivot, new THREE.SphereGeometry(0.182, 14, 10), celSkin, [0, 0.44, 0]);
        craniumCap.scale.set(0.96, 0.62, 0.94);
        const vJaw = addMesh(headPivot, new THREE.CylinderGeometry(0.170, 0.062, 0.145, 8), celSkin, [0, 0.165, 0.005]);
        vJaw.scale.set(0.95, 1.0, 0.88);
        addMesh(headPivot, new THREE.SphereGeometry(0.045, 8, 6), celSkin, [-0.18, 0.30, 0]);
        addMesh(headPivot, new THREE.SphereGeometry(0.045, 8, 6), celSkin, [0.18, 0.30, 0]);

        // Contoured anime eyes + crisp upper lash lines + fine expressive brows
        addMesh(headPivot, new THREE.BoxGeometry(0.088, 0.092, 0.022), celWhite, [-0.086, 0.302, 0.168]);
        addMesh(headPivot, new THREE.BoxGeometry(0.088, 0.092, 0.022), celWhite, [0.086, 0.302, 0.168]);
        addMesh(headPivot, new THREE.BoxGeometry(0.062, 0.076, 0.026), celCyanGlow, [-0.082, 0.298, 0.172]);
        addMesh(headPivot, new THREE.BoxGeometry(0.062, 0.076, 0.026), celCyanGlow, [0.082, 0.298, 0.172]);
        addMesh(headPivot, new THREE.BoxGeometry(0.038, 0.048, 0.030), celInk, [-0.082, 0.298, 0.175]);
        addMesh(headPivot, new THREE.BoxGeometry(0.038, 0.048, 0.030), celInk, [0.082, 0.298, 0.175]);
        addMesh(headPivot, new THREE.BoxGeometry(0.024, 0.024, 0.034), celWhite, [-0.096, 0.326, 0.178]);
        addMesh(headPivot, new THREE.BoxGeometry(0.024, 0.024, 0.034), celWhite, [0.068, 0.326, 0.178]);
        const lashL = addMesh(headPivot, new THREE.BoxGeometry(0.098, 0.022, 0.025), celInk, [-0.088, 0.350, 0.174]);
        lashL.rotation.z = 0.08;
        const lashR = addMesh(headPivot, new THREE.BoxGeometry(0.098, 0.022, 0.025), celInk, [0.088, 0.350, 0.174]);
        lashR.rotation.z = -0.08;

        leftBrowPivot = new THREE.Group();
        leftBrowPivot.position.set(-0.088, 0.398, 0.176);
        addMesh(leftBrowPivot, new THREE.BoxGeometry(0.095, 0.020, 0.024), celInk, [0, 0, 0]);
        leftBrowPivot.rotation.z = -0.05;
        headPivot.add(leftBrowPivot);

        rightBrowPivot = new THREE.Group();
        rightBrowPivot.position.set(0.088, 0.398, 0.176);
        addMesh(rightBrowPivot, new THREE.BoxGeometry(0.095, 0.020, 0.024), celInk, [0, 0, 0]);
        rightBrowPivot.rotation.z = 0.05;
        headPivot.add(rightBrowPivot);

        const animeNose = addMesh(headPivot, new THREE.ConeGeometry(0.018, 0.042, 4), celSkin, [0, 0.244, 0.174]);
        animeNose.rotation.x = Math.PI / 2;
        addMesh(headPivot, new THREE.BoxGeometry(0.072, 0.018, 0.022), celInk, [0, 0.184, 0.152]);

        // Clean angular anime hair framing the tapered face (no hairpin accessories)
        const hairCrown = addMesh(headPivot, new THREE.SphereGeometry(0.198, 12, 10), celHair, [0, 0.46, -0.015]);
        hairCrown.scale.set(0.98, 0.68, 1.0);
        addMesh(headPivot, new THREE.BoxGeometry(0.38, 0.30, 0.14), celHair, [0, 0.36, -0.15]);
        const spikeTop = addMesh(headPivot, new THREE.ConeGeometry(0.11, 0.26, 4), celHair, [-0.07, 0.61, -0.06]);
        spikeTop.rotation.set(-0.32, 0.4, 0.26);
        const spikeLeft = addMesh(headPivot, new THREE.ConeGeometry(0.095, 0.24, 4), celHair, [-0.19, 0.51, -0.09]);
        spikeLeft.rotation.set(-0.2, 0.3, 0.68);
        const spikeRight = addMesh(headPivot, new THREE.ConeGeometry(0.09, 0.22, 4), celHair, [0.17, 0.53, -0.07]);
        spikeRight.rotation.set(-0.25, -0.3, -0.56);
        const sweptBangL = addMesh(headPivot, new THREE.BoxGeometry(0.22, 0.10, 0.09), celHair, [-0.09, 0.45, 0.155]);
        sweptBangL.rotation.z = 0.28;
        const sweptBangR = addMesh(headPivot, new THREE.BoxGeometry(0.14, 0.08, 0.08), celHair, [0.11, 0.46, 0.15]);
        sweptBangR.rotation.z = -0.22;
        const sideLockL = addMesh(headPivot, new THREE.BoxGeometry(0.065, 0.24, 0.12), celHair, [-0.19, 0.31, 0.06]);
        sideLockL.rotation.z = 0.08;
        const sideLockR = addMesh(headPivot, new THREE.BoxGeometry(0.065, 0.21, 0.11), celHair, [0.19, 0.32, 0.06]);
        sideLockR.rotation.z = -0.08;

        // Optional half-visor (strictly OFF by default until user enables it)
        if (cfg.halfVisor === true) {
          addMesh(headPivot, new THREE.BoxGeometry(0.05, 0.09, 0.14), celMagenta, [-0.205, 0.31, 0.06]);
          const halfVisorLens = addMesh(headPivot, new THREE.BoxGeometry(0.19, 0.095, 0.022), celVisor, [-0.105, 0.305, 0.202]);
          halfVisorLens.rotation.z = -0.06;
        }

        if (!opts.hideHat && cfg.hat && cfg.hat !== "none") {
          applyHeadgearMesh(headPivot, cfg, style, 0.58, 0.31, 0.19, 0.86);
        }
        root.add(headPivot);

        basePose = {
          leftLegX: 0.02, leftLegZ: 0.02,
          rightLegX: -0.03, rightLegZ: -0.02,
          leftArmX: 0.03, leftArmZ: -0.10,
          rightArmX: -0.02, rightArmZ: 0.10,
          leftElbowX: -0.14,
          rightElbowX: -0.14,
          headX: 0, headY: 0, headZ: 0,
          torsoY: 0, torsoZ: 0
        };
        tagHeight = 2.48;
      } else if (isCyberCandidate) {
        // Shared colors & identical modular Cyber toy outfit across all 3 shape candidates
        const suitMat = makeMaterial("#334155", style);
        const jacketMat = makeMaterial("#6c8cff", style);
        const cyanMat = makeMaterial("#22d3ee", style, {
          emissive: new THREE.Color("#22d3ee"),
          emissiveIntensity: 0.78
        });
        const faceMat = makeMaterial(cfg.skinColor || "#f3c6a5", style);
        sitYOffset = 0.06;

        if (variant === "cyber_slim") {
          // Candidate 1: Slim & Angular (tapered faceted prism limbs/torso, narrow angled shoulders)
          leftLegPivot = new THREE.Group();
          leftLegPivot.position.set(-0.14, 0.86, 0);
          addMesh(leftLegPivot, new THREE.CylinderGeometry(0.10, 0.085, 0.42, 6), suitMat, [0, -0.21, 0]);
          leftKneePivot = new THREE.Group();
          leftKneePivot.position.set(0, -0.42, 0);
          addMesh(leftKneePivot, new THREE.CylinderGeometry(0.082, 0.072, 0.30, 6), suitMat, [0, -0.15, 0]);
          addMesh(leftKneePivot, new THREE.BoxGeometry(0.16, 0.06, 0.18), cyanMat, [0, -0.30, 0.01]);
          addMesh(leftKneePivot, new THREE.BoxGeometry(0.16, 0.14, 0.28), suitMat, [0, -0.37, 0.04]);
          leftLegPivot.add(leftKneePivot);
          root.add(leftLegPivot);

          rightLegPivot = new THREE.Group();
          rightLegPivot.position.set(0.14, 0.86, 0);
          addMesh(rightLegPivot, new THREE.CylinderGeometry(0.10, 0.085, 0.42, 6), suitMat, [0, -0.21, 0]);
          rightKneePivot = new THREE.Group();
          rightKneePivot.position.set(0, -0.42, 0);
          addMesh(rightKneePivot, new THREE.CylinderGeometry(0.082, 0.072, 0.30, 6), suitMat, [0, -0.15, 0]);
          addMesh(rightKneePivot, new THREE.BoxGeometry(0.16, 0.06, 0.18), cyanMat, [0, -0.30, 0.01]);
          addMesh(rightKneePivot, new THREE.BoxGeometry(0.16, 0.14, 0.28), suitMat, [0, -0.37, 0.04]);
          rightLegPivot.add(rightKneePivot);
          root.add(rightLegPivot);

          torsoPivot.position.set(0, 0.84, 0);
          const slimBelt = addMesh(torsoPivot, new THREE.CylinderGeometry(0.21, 0.22, 0.12, 6), suitMat, [0, 0.07, 0]);
          slimBelt.scale.set(1.06, 1.0, 0.72);
          addMesh(torsoPivot, new THREE.BoxGeometry(0.12, 0.09, 0.30), cyanMat, [0, 0.07, 0.02]);
          const slimTorso = addMesh(torsoPivot, new THREE.CylinderGeometry(0.29, 0.21, 0.62, 6), jacketMat, [0, 0.43, 0]);
          slimTorso.scale.set(1.06, 1.0, 0.68);
          addMesh(torsoPivot, new THREE.BoxGeometry(0.38, 0.07, 0.29), cyanMat, [0, 0.52, 0.03]);
          const slimCollar = addMesh(torsoPivot, new THREE.CylinderGeometry(0.14, 0.19, 0.10, 6), suitMat, [0, 0.72, 0]);
          slimCollar.scale.set(1.1, 1.0, 0.8);
          root.add(torsoPivot);

          leftArmPivot = new THREE.Group();
          leftArmPivot.position.set(-0.34, 1.48, 0);
          addMesh(leftArmPivot, new THREE.CylinderGeometry(0.06, 0.10, 0.12, 6), suitMat, [0, 0.02, 0]);
          addMesh(leftArmPivot, new THREE.CylinderGeometry(0.082, 0.068, 0.42, 6), jacketMat, [0, -0.21, 0]);
          addMesh(leftArmPivot, new THREE.BoxGeometry(0.11, 0.14, 0.13), faceMat, [0, -0.49, 0]);
          root.add(leftArmPivot);

          rightArmPivot = new THREE.Group();
          rightArmPivot.position.set(0.34, 1.48, 0);
          addMesh(rightArmPivot, new THREE.CylinderGeometry(0.06, 0.10, 0.12, 6), suitMat, [0, 0.02, 0]);
          addMesh(rightArmPivot, new THREE.CylinderGeometry(0.082, 0.068, 0.42, 6), jacketMat, [0, -0.21, 0]);
          addMesh(rightArmPivot, new THREE.BoxGeometry(0.11, 0.14, 0.13), faceMat, [0, -0.49, 0]);
          root.add(rightArmPivot);

          headPivot.position.set(0, 1.56, 0);
          addMesh(headPivot, new THREE.CylinderGeometry(0.085, 0.10, 0.12, 6), faceMat, [0, 0.055, 0]);
          const slimJaw = addMesh(headPivot, new THREE.CylinderGeometry(0.22, 0.16, 0.24, 6), faceMat, [0, 0.22, 0]);
          slimJaw.scale.set(0.95, 1.0, 0.96);
          const slimHelm = addMesh(headPivot, new THREE.CylinderGeometry(0.20, 0.23, 0.24, 6), suitMat, [0, 0.42, 0]);
          slimHelm.scale.set(0.98, 1.0, 1.02);
          addMesh(headPivot, new THREE.BoxGeometry(0.08, 0.11, 0.42), suitMat, [0, 0.54, -0.02]);
          addMesh(headPivot, new THREE.BoxGeometry(0.36, 0.09, 0.12), cyanMat, [0, 0.34, 0.19]);
          root.add(headPivot);

          basePose = {
            leftLegX: 0, leftLegZ: 0.02,
            rightLegX: 0, rightLegZ: -0.02,
            leftArmX: 0, leftArmZ: 0.11,
            rightArmX: 0, rightArmZ: -0.11,
            headX: 0, headY: 0, headZ: 0,
            torsoY: 0, torsoZ: 0
          };
          tagHeight = 2.48;
        } else if (variant === "cyber_round") {
          // Candidate 2: Softly Rounded (smooth capsules, spherical shoulders, dome helmet + curved visor)
          leftLegPivot = new THREE.Group();
          leftLegPivot.position.set(-0.15, 0.86, 0);
          addMesh(leftLegPivot, new THREE.CapsuleGeometry(0.095, 0.25, 8, 14), suitMat, [0, -0.21, 0]);
          leftKneePivot = new THREE.Group();
          leftKneePivot.position.set(0, -0.42, 0);
          addMesh(leftKneePivot, new THREE.CapsuleGeometry(0.088, 0.16, 8, 14), suitMat, [0, -0.16, 0]);
          const rTrimL = addMesh(leftKneePivot, new THREE.TorusGeometry(0.092, 0.024, 8, 14), cyanMat, [0, -0.29, 0]);
          rTrimL.rotation.x = Math.PI / 2;
          const rBootL = addMesh(leftKneePivot, new THREE.SphereGeometry(0.125, 12, 10), suitMat, [0, -0.37, 0.04]);
          rBootL.scale.set(0.86, 0.58, 1.24);
          leftLegPivot.add(leftKneePivot);
          root.add(leftLegPivot);

          rightLegPivot = new THREE.Group();
          rightLegPivot.position.set(0.15, 0.86, 0);
          addMesh(rightLegPivot, new THREE.CapsuleGeometry(0.095, 0.25, 8, 14), suitMat, [0, -0.21, 0]);
          rightKneePivot = new THREE.Group();
          rightKneePivot.position.set(0, -0.42, 0);
          addMesh(rightKneePivot, new THREE.CapsuleGeometry(0.088, 0.16, 8, 14), suitMat, [0, -0.16, 0]);
          const rTrimR = addMesh(rightKneePivot, new THREE.TorusGeometry(0.092, 0.024, 8, 14), cyanMat, [0, -0.29, 0]);
          rTrimR.rotation.x = Math.PI / 2;
          const rBootR = addMesh(rightKneePivot, new THREE.SphereGeometry(0.125, 12, 10), suitMat, [0, -0.37, 0.04]);
          rBootR.scale.set(0.86, 0.58, 1.24);
          rightLegPivot.add(rightKneePivot);
          root.add(rightLegPivot);

          torsoPivot.position.set(0, 0.84, 0);
          const roundBelt = addMesh(torsoPivot, new THREE.TorusGeometry(0.20, 0.045, 10, 20), suitMat, [0, 0.07, 0]);
          roundBelt.rotation.x = Math.PI / 2;
          roundBelt.scale.set(1.06, 0.76, 1.0);
          addMesh(torsoPivot, new THREE.SphereGeometry(0.055, 10, 8), cyanMat, [0, 0.07, 0.16]);
          const roundTorso = addMesh(torsoPivot, new THREE.CapsuleGeometry(0.24, 0.24, 10, 18), jacketMat, [0, 0.41, 0]);
          roundTorso.scale.set(1.04, 1.0, 0.72);
          const roundStripe = addMesh(torsoPivot, new THREE.TorusGeometry(0.232, 0.028, 8, 20), cyanMat, [0, 0.50, 0]);
          roundStripe.rotation.x = Math.PI / 2;
          roundStripe.scale.set(1.06, 0.75, 1.0);
          const roundCollar = addMesh(torsoPivot, new THREE.TorusGeometry(0.155, 0.042, 10, 18), suitMat, [0, 0.71, 0]);
          roundCollar.rotation.x = Math.PI / 2;
          root.add(torsoPivot);

          leftArmPivot = new THREE.Group();
          leftArmPivot.position.set(-0.36, 1.48, 0);
          addMesh(leftArmPivot, new THREE.SphereGeometry(0.105, 12, 10), suitMat, [0, 0, 0]);
          addMesh(leftArmPivot, new THREE.CapsuleGeometry(0.075, 0.28, 8, 12), jacketMat, [0, -0.21, 0]);
          addMesh(leftArmPivot, new THREE.SphereGeometry(0.088, 12, 10), faceMat, [0, -0.49, 0]);
          root.add(leftArmPivot);

          rightArmPivot = new THREE.Group();
          rightArmPivot.position.set(0.36, 1.48, 0);
          addMesh(rightArmPivot, new THREE.SphereGeometry(0.105, 12, 10), suitMat, [0, 0, 0]);
          addMesh(rightArmPivot, new THREE.CapsuleGeometry(0.075, 0.28, 8, 12), jacketMat, [0, -0.21, 0]);
          addMesh(rightArmPivot, new THREE.SphereGeometry(0.088, 12, 10), faceMat, [0, -0.49, 0]);
          root.add(rightArmPivot);

          headPivot.position.set(0, 1.56, 0);
          addMesh(headPivot, new THREE.CylinderGeometry(0.095, 0.11, 0.12, 14), faceMat, [0, 0.055, 0]);
          const roundHead = addMesh(headPivot, new THREE.SphereGeometry(0.235, 20, 16), faceMat, [0, 0.34, 0]);
          roundHead.scale.set(0.96, 1.06, 0.96);
          const roundHelm = addMesh(
            headPivot,
            new THREE.SphereGeometry(0.242, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
            suitMat,
            [0, 0.35, 0]
          );
          roundHelm.scale.set(0.98, 1.06, 0.98);
          addMesh(headPivot, new THREE.SphereGeometry(0.065, 10, 8), suitMat, [-0.23, 0.34, 0]);
          addMesh(headPivot, new THREE.SphereGeometry(0.065, 10, 8), suitMat, [0.23, 0.34, 0]);
          addMesh(
            headPivot,
            new THREE.CylinderGeometry(0.236, 0.236, 0.09, 20, 1, false, -0.95, 1.90),
            cyanMat,
            [0, 0.35, 0.01]
          );
          root.add(headPivot);

          basePose = {
            leftLegX: 0, leftLegZ: 0.02,
            rightLegX: 0, rightLegZ: -0.02,
            leftArmX: 0, leftArmZ: 0.13,
            rightArmX: 0, rightArmZ: -0.13,
            headX: 0, headY: 0, headZ: 0,
            torsoY: 0, torsoZ: 0
          };
          tagHeight = 2.48;
        } else {
          // Candidate 3: Sturdy with Squared Shoulders (broad flat upper chest, strong squared pauldrons & visor helm)
          leftLegPivot = new THREE.Group();
          leftLegPivot.position.set(-0.18, 0.86, 0);
          addMesh(leftLegPivot, new THREE.BoxGeometry(0.22, 0.42, 0.24), suitMat, [0, -0.21, 0]);
          leftKneePivot = new THREE.Group();
          leftKneePivot.position.set(0, -0.42, 0);
          addMesh(leftKneePivot, new THREE.BoxGeometry(0.21, 0.30, 0.22), suitMat, [0, -0.15, 0]);
          addMesh(leftKneePivot, new THREE.BoxGeometry(0.23, 0.06, 0.25), cyanMat, [0, -0.29, 0.01]);
          addMesh(leftKneePivot, new THREE.BoxGeometry(0.24, 0.15, 0.32), suitMat, [0, -0.365, 0.04]);
          leftLegPivot.add(leftKneePivot);
          root.add(leftLegPivot);

          rightLegPivot = new THREE.Group();
          rightLegPivot.position.set(0.18, 0.86, 0);
          addMesh(rightLegPivot, new THREE.BoxGeometry(0.22, 0.42, 0.24), suitMat, [0, -0.21, 0]);
          rightKneePivot = new THREE.Group();
          rightKneePivot.position.set(0, -0.42, 0);
          addMesh(rightKneePivot, new THREE.BoxGeometry(0.21, 0.30, 0.22), suitMat, [0, -0.15, 0]);
          addMesh(rightKneePivot, new THREE.BoxGeometry(0.23, 0.06, 0.25), cyanMat, [0, -0.29, 0.01]);
          addMesh(rightKneePivot, new THREE.BoxGeometry(0.24, 0.15, 0.32), suitMat, [0, -0.365, 0.04]);
          rightLegPivot.add(rightKneePivot);
          root.add(rightLegPivot);

          torsoPivot.position.set(0, 0.84, 0);
          addMesh(torsoPivot, new THREE.BoxGeometry(0.54, 0.12, 0.32), suitMat, [0, 0.07, 0]);
          addMesh(torsoPivot, new THREE.BoxGeometry(0.16, 0.10, 0.34), cyanMat, [0, 0.07, 0]);
          addMesh(torsoPivot, new THREE.BoxGeometry(0.52, 0.26, 0.30), jacketMat, [0, 0.24, 0]);
          addMesh(torsoPivot, new THREE.BoxGeometry(0.68, 0.40, 0.36), jacketMat, [0, 0.51, 0]);
          addMesh(torsoPivot, new THREE.BoxGeometry(0.56, 0.08, 0.38), cyanMat, [0, 0.54, 0]);
          addMesh(torsoPivot, new THREE.BoxGeometry(0.32, 0.09, 0.28), suitMat, [0, 0.72, 0]);
          root.add(torsoPivot);

          leftArmPivot = new THREE.Group();
          leftArmPivot.position.set(-0.46, 1.48, 0);
          addMesh(leftArmPivot, new THREE.BoxGeometry(0.26, 0.20, 0.32), suitMat, [0, 0.01, 0]);
          addMesh(leftArmPivot, new THREE.BoxGeometry(0.20, 0.40, 0.22), jacketMat, [0, -0.22, 0]);
          addMesh(leftArmPivot, new THREE.BoxGeometry(0.16, 0.15, 0.17), faceMat, [0, -0.49, 0]);
          root.add(leftArmPivot);

          rightArmPivot = new THREE.Group();
          rightArmPivot.position.set(0.46, 1.48, 0);
          addMesh(rightArmPivot, new THREE.BoxGeometry(0.26, 0.20, 0.32), suitMat, [0, 0.01, 0]);
          addMesh(rightArmPivot, new THREE.BoxGeometry(0.20, 0.40, 0.22), jacketMat, [0, -0.22, 0]);
          addMesh(rightArmPivot, new THREE.BoxGeometry(0.16, 0.15, 0.17), faceMat, [0, -0.49, 0]);
          root.add(rightArmPivot);

          headPivot.position.set(0, 1.56, 0);
          addMesh(headPivot, new THREE.BoxGeometry(0.22, 0.12, 0.22), faceMat, [0, 0.055, 0]);
          addMesh(headPivot, new THREE.BoxGeometry(0.46, 0.44, 0.44), faceMat, [0, 0.33, 0]);
          addMesh(headPivot, new THREE.BoxGeometry(0.50, 0.16, 0.48), suitMat, [0, 0.49, 0]);
          addMesh(headPivot, new THREE.BoxGeometry(0.08, 0.18, 0.16), suitMat, [-0.26, 0.35, 0]);
          addMesh(headPivot, new THREE.BoxGeometry(0.08, 0.18, 0.16), suitMat, [0.26, 0.35, 0]);
          addMesh(headPivot, new THREE.BoxGeometry(0.44, 0.10, 0.08), cyanMat, [0, 0.35, 0.22]);
          root.add(headPivot);

          basePose = {
            leftLegX: 0, leftLegZ: 0.02,
            rightLegX: 0, rightLegZ: -0.02,
            leftArmX: 0, leftArmZ: 0.12,
            rightArmX: 0, rightArmZ: -0.12,
            headX: 0, headY: 0, headZ: 0,
            torsoY: 0, torsoZ: 0
          };
          tagHeight = 2.52;
        }
      } else if (variant === "chunky_toy") {
        // 1. Chunky Toy-like Figure (~1.82m tall): wide sturdy vinyl-toy proportions, big rounded block head, C-hands
        leftLegPivot = new THREE.Group();
        leftLegPivot.position.set(-0.22, 0.56, 0);
        addMesh(leftLegPivot, new THREE.CylinderGeometry(0.13, 0.145, 0.42, 12), darkMat, [0, -0.21, 0]);
        addMesh(leftLegPivot, new THREE.BoxGeometry(0.29, 0.16, 0.34), darkMat, [0, -0.48, 0.03]);
        const lToe = addMesh(leftLegPivot, new THREE.SphereGeometry(0.145, 10, 8), darkMat, [0, -0.49, 0.17]);
        lToe.scale.set(0.96, 0.56, 0.85);
        root.add(leftLegPivot);

        rightLegPivot = new THREE.Group();
        rightLegPivot.position.set(0.22, 0.56, 0);
        addMesh(rightLegPivot, new THREE.CylinderGeometry(0.13, 0.145, 0.42, 12), darkMat, [0, -0.21, 0]);
        addMesh(rightLegPivot, new THREE.BoxGeometry(0.29, 0.16, 0.34), darkMat, [0, -0.48, 0.03]);
        const rToe = addMesh(rightLegPivot, new THREE.SphereGeometry(0.145, 10, 8), darkMat, [0, -0.49, 0.17]);
        rToe.scale.set(0.96, 0.56, 0.85);
        root.add(rightLegPivot);

        torsoPivot.position.set(0, 0, 0);
        const belt = addMesh(torsoPivot, new THREE.CylinderGeometry(0.35, 0.37, 0.14, 16), accentMat, [0, 0.59, 0]);
        belt.scale.set(1.08, 1.0, 0.82);
        const chest = addMesh(torsoPivot, new THREE.CylinderGeometry(0.34, 0.41, 0.54, 16), bodyMat, [0, 0.92, 0]);
        chest.scale.set(1.08, 1.0, 0.80);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.42, 0.24, 0.14), accentMat, [0, 0.94, 0.25]);
        root.add(torsoPivot);

        leftArmPivot = new THREE.Group();
        leftArmPivot.position.set(-0.46, 1.11, 0);
        addMesh(leftArmPivot, new THREE.SphereGeometry(0.135, 12, 10), accentMat, [0, 0, 0]);
        addMesh(leftArmPivot, new THREE.CylinderGeometry(0.105, 0.13, 0.36, 12), bodyMat, [0, -0.21, 0]);
        addMesh(leftArmPivot, new THREE.SphereGeometry(0.135, 12, 10), skinMat, [0, -0.43, 0.03]);
        addMesh(leftArmPivot, new THREE.SphereGeometry(0.055, 8, 8), skinMat, [0.10, -0.41, 0.09]);
        root.add(leftArmPivot);

        rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(0.46, 1.11, 0);
        addMesh(rightArmPivot, new THREE.SphereGeometry(0.135, 12, 10), accentMat, [0, 0, 0]);
        addMesh(rightArmPivot, new THREE.CylinderGeometry(0.105, 0.13, 0.36, 12), bodyMat, [0, -0.21, 0]);
        addMesh(rightArmPivot, new THREE.SphereGeometry(0.135, 12, 10), skinMat, [0, -0.43, 0.03]);
        addMesh(rightArmPivot, new THREE.SphereGeometry(0.055, 8, 8), skinMat, [-0.10, -0.41, 0.09]);
        root.add(rightArmPivot);

        headPivot.position.set(0, 1.21, 0);
        addMesh(headPivot, new THREE.CylinderGeometry(0.14, 0.17, 0.12, 12), skinMat, [0, 0.04, 0]);
        const toyHead = addMesh(headPivot, new THREE.SphereGeometry(0.38, 18, 14), skinMat, [0, 0.34, 0]);
        toyHead.scale.set(1.12, 0.94, 0.96);

        const earL = addMesh(headPivot, new THREE.CylinderGeometry(0.09, 0.09, 0.07, 12), skinMat, [-0.42, 0.34, 0]);
        earL.rotation.z = Math.PI / 2;
        const earR = addMesh(headPivot, new THREE.CylinderGeometry(0.09, 0.09, 0.07, 12), skinMat, [0.42, 0.34, 0]);
        earR.rotation.z = Math.PI / 2;

        // Bold vinyl-toy button eyes + catchlights + angled brows + wide smile
        const eyeL = addMesh(headPivot, new THREE.SphereGeometry(0.068, 12, 10), darkMat, [-0.145, 0.36, 0.348]);
        eyeL.scale.set(0.92, 1.18, 0.45);
        const eyeR = addMesh(headPivot, new THREE.SphereGeometry(0.068, 12, 10), darkMat, [0.145, 0.36, 0.348]);
        eyeR.scale.set(0.92, 1.18, 0.45);
        addMesh(headPivot, new THREE.SphereGeometry(0.022, 8, 8), eyeWhiteMat, [-0.125, 0.40, 0.38]);
        addMesh(headPivot, new THREE.SphereGeometry(0.022, 8, 8), eyeWhiteMat, [0.165, 0.40, 0.38]);

        const browL = addMesh(headPivot, new THREE.BoxGeometry(0.12, 0.038, 0.04), darkMat, [-0.145, 0.47, 0.348]);
        browL.rotation.z = 0.14;
        const browR = addMesh(headPivot, new THREE.BoxGeometry(0.12, 0.038, 0.04), darkMat, [0.145, 0.47, 0.348]);
        browR.rotation.z = -0.14;

        const smile = addMesh(headPivot, new THREE.TorusGeometry(0.105, 0.024, 8, 16, Math.PI), darkMat, [0, 0.25, 0.362]);
        smile.rotation.z = Math.PI;
        addMesh(headPivot, new THREE.SphereGeometry(0.038, 8, 8), skinMat, [0, 0.30, 0.38]);

        if (!opts.hideHat) {
          applyHeadgearMesh(headPivot, cfg, style, 0.69, 0.36, 0.36, 1.12);
        }
        root.add(headPivot);

        basePose = {
          leftLegX: 0, leftLegZ: 0.06,
          rightLegX: 0, rightLegZ: -0.06,
          leftArmX: -0.22, leftArmZ: 0.26,
          rightArmX: -0.22, rightArmZ: -0.26,
          headX: 0.02, headY: 0, headZ: -0.05,
          torsoY: 0, torsoZ: 0
        };
        tagHeight = 2.24;
      } else if (variant === "soft_cartoon") {
        // 2. Soft Rounded Cartoon Figure (~2.08m tall): organic tapered capsules, scarf collar, tall animated eyes, relaxed wave pose
        leftLegPivot = new THREE.Group();
        leftLegPivot.position.set(-0.14, 0.72, 0);
        addMesh(leftLegPivot, new THREE.CapsuleGeometry(0.082, 0.46, 8, 14), darkMat, [0, -0.30, 0]);
        const shoeL = addMesh(leftLegPivot, new THREE.SphereGeometry(0.16, 14, 10), accentMat, [0, -0.62, 0.06]);
        shoeL.scale.set(0.82, 0.62, 1.35);
        const soleL = addMesh(leftLegPivot, new THREE.CylinderGeometry(0.13, 0.13, 0.04, 14), eyeWhiteMat, [0, -0.695, 0.06]);
        soleL.scale.set(0.92, 1, 1.32);
        root.add(leftLegPivot);

        rightLegPivot = new THREE.Group();
        rightLegPivot.position.set(0.14, 0.72, 0);
        addMesh(rightLegPivot, new THREE.CapsuleGeometry(0.082, 0.46, 8, 14), darkMat, [0, -0.30, 0]);
        const shoeR = addMesh(rightLegPivot, new THREE.SphereGeometry(0.16, 14, 10), accentMat, [0, -0.62, 0.06]);
        shoeR.scale.set(0.82, 0.62, 1.35);
        const soleR = addMesh(rightLegPivot, new THREE.CylinderGeometry(0.13, 0.13, 0.04, 14), eyeWhiteMat, [0, -0.695, 0.06]);
        soleR.scale.set(0.92, 1, 1.32);
        root.add(rightLegPivot);

        torsoPivot.position.set(0, 0.72, 0);
        const softBody = addMesh(torsoPivot, new THREE.CapsuleGeometry(0.24, 0.36, 10, 16), bodyMat, [0, 0.35, 0]);
        softBody.scale.set(1.06, 1.0, 0.84);
        const scarf = addMesh(torsoPivot, new THREE.TorusGeometry(0.205, 0.056, 10, 20), accentMat, [0, 0.66, 0]);
        scarf.rotation.x = Math.PI / 2;
        root.add(torsoPivot);

        leftArmPivot = new THREE.Group();
        leftArmPivot.position.set(-0.32, 1.32, 0);
        addMesh(leftArmPivot, new THREE.CapsuleGeometry(0.064, 0.42, 8, 12), bodyMat, [0, -0.25, 0]);
        addMesh(leftArmPivot, new THREE.SphereGeometry(0.094, 12, 10), skinMat, [0, -0.52, 0]);
        root.add(leftArmPivot);

        rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(0.32, 1.32, 0);
        addMesh(rightArmPivot, new THREE.CapsuleGeometry(0.064, 0.42, 8, 12), bodyMat, [0, -0.25, 0]);
        addMesh(rightArmPivot, new THREE.SphereGeometry(0.094, 12, 10), skinMat, [0, -0.52, 0]);
        root.add(rightArmPivot);

        headPivot.position.set(0, 1.42, 0);
        addMesh(headPivot, new THREE.CylinderGeometry(0.10, 0.12, 0.12, 12), skinMat, [0, 0.06, 0]);
        const ovalHead = addMesh(headPivot, new THREE.SphereGeometry(0.32, 20, 16), skinMat, [0, 0.40, 0]);
        ovalHead.scale.set(0.95, 1.14, 0.96);

        const softEarL = addMesh(headPivot, new THREE.SphereGeometry(0.072, 10, 8), skinMat, [-0.295, 0.39, 0]);
        softEarL.scale.set(0.65, 1.0, 0.8);
        const softEarR = addMesh(headPivot, new THREE.SphereGeometry(0.072, 10, 8), skinMat, [0.295, 0.39, 0]);
        softEarR.scale.set(0.65, 1.0, 0.8);

        // Tall expressive cartoon sclera + dark pupils + raised curved brows + cute round nose
        const scleraL = addMesh(headPivot, new THREE.SphereGeometry(0.08, 12, 10), eyeWhiteMat, [-0.11, 0.43, 0.296]);
        scleraL.scale.set(0.82, 1.32, 0.42);
        const scleraR = addMesh(headPivot, new THREE.SphereGeometry(0.08, 12, 10), eyeWhiteMat, [0.11, 0.43, 0.296]);
        scleraR.scale.set(0.82, 1.32, 0.42);

        const pupilL = addMesh(headPivot, new THREE.SphereGeometry(0.048, 10, 8), darkMat, [-0.105, 0.425, 0.314]);
        pupilL.scale.set(0.86, 1.15, 0.42);
        const pupilR = addMesh(headPivot, new THREE.SphereGeometry(0.048, 10, 8), darkMat, [0.105, 0.425, 0.314]);
        pupilR.scale.set(0.86, 1.15, 0.42);

        addMesh(headPivot, new THREE.SphereGeometry(0.017, 6, 6), eyeWhiteMat, [-0.09, 0.46, 0.332]);
        addMesh(headPivot, new THREE.SphereGeometry(0.017, 6, 6), eyeWhiteMat, [0.12, 0.46, 0.332]);

        addMesh(headPivot, new THREE.TorusGeometry(0.068, 0.016, 6, 12, Math.PI), darkMat, [-0.11, 0.535, 0.295]);
        addMesh(headPivot, new THREE.TorusGeometry(0.068, 0.016, 6, 12, Math.PI), darkMat, [0.11, 0.535, 0.295]);

        addMesh(headPivot, new THREE.SphereGeometry(0.046, 10, 8), skinMat, [0, 0.34, 0.33]);
        // Warm rosy cheeks for cozy charm
        const cheekMat = makeMaterial("#fb7185", style);
        const cheekL = addMesh(headPivot, new THREE.SphereGeometry(0.045, 8, 8), cheekMat, [-0.18, 0.32, 0.255], false);
        cheekL.scale.set(1.1, 0.65, 0.45);
        const cheekR = addMesh(headPivot, new THREE.SphereGeometry(0.045, 8, 8), cheekMat, [0.18, 0.32, 0.255], false);
        cheekR.scale.set(1.1, 0.65, 0.45);
        const cSmile = addMesh(headPivot, new THREE.TorusGeometry(0.09, 0.02, 8, 14, Math.PI), darkMat, [0, 0.28, 0.292]);
        cSmile.rotation.z = Math.PI;

        if (!opts.hideHat) {
          applyHeadgearMesh(headPivot, cfg, style, 0.75, 0.43, 0.30, 0.98);
        }
        root.add(headPivot);

        basePose = {
          leftLegX: 0.06, leftLegZ: 0.02,
          rightLegX: -0.10, rightLegZ: -0.04,
          leftArmX: 0.08, leftArmZ: 0.16,
          rightArmX: -0.78, rightArmZ: -0.52,
          headX: -0.02, headY: -0.06, headZ: 0.08,
          torsoY: 0.05, torsoZ: -0.02
        };
        tagHeight = 2.52;
      } else if (variant === "expressive_voxel") {
        // 3. Expressive Voxel Figure (~2.14m tall): pure stepped voxel craft, jacket silhouette, neck, hair rim, pixel face
        leftLegPivot = new THREE.Group();
        leftLegPivot.position.set(-0.17, 0.76, 0);
        addMesh(leftLegPivot, new THREE.BoxGeometry(0.22, 0.54, 0.23), darkMat, [0, -0.27, 0]);
        addMesh(leftLegPivot, new THREE.BoxGeometry(0.25, 0.10, 0.27), accentMat, [0, -0.57, 0.01]);
        addMesh(leftLegPivot, new THREE.BoxGeometry(0.25, 0.14, 0.34), darkMat, [0, -0.69, 0.04]);
        root.add(leftLegPivot);

        rightLegPivot = new THREE.Group();
        rightLegPivot.position.set(0.17, 0.76, 0);
        addMesh(rightLegPivot, new THREE.BoxGeometry(0.22, 0.54, 0.23), darkMat, [0, -0.27, 0]);
        addMesh(rightLegPivot, new THREE.BoxGeometry(0.25, 0.10, 0.27), accentMat, [0, -0.57, 0.01]);
        addMesh(rightLegPivot, new THREE.BoxGeometry(0.25, 0.14, 0.34), darkMat, [0, -0.69, 0.04]);
        root.add(rightLegPivot);

        torsoPivot.position.set(0, 0.78, 0);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.56, 0.66, 0.34), accentMat, [0, 0.34, 0]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.20, 0.65, 0.39), bodyMat, [-0.21, 0.34, 0.01]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.20, 0.65, 0.39), bodyMat, [0.21, 0.34, 0.01]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.62, 0.65, 0.16), bodyMat, [0, 0.34, -0.11]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.64, 0.11, 0.40), darkMat, [0, 0.05, 0]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.16, 0.13, 0.42), accentMat, [0, 0.05, 0]);
        root.add(torsoPivot);

        leftArmPivot = new THREE.Group();
        leftArmPivot.position.set(-0.44, 1.38, 0);
        addMesh(leftArmPivot, new THREE.BoxGeometry(0.25, 0.17, 0.31), accentMat, [0, -0.02, 0]);
        addMesh(leftArmPivot, new THREE.BoxGeometry(0.19, 0.40, 0.21), bodyMat, [0, -0.26, 0]);
        addMesh(leftArmPivot, new THREE.BoxGeometry(0.17, 0.17, 0.19), skinMat, [0, -0.52, 0]);
        root.add(leftArmPivot);

        rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(0.44, 1.38, 0);
        addMesh(rightArmPivot, new THREE.BoxGeometry(0.25, 0.17, 0.31), accentMat, [0, -0.02, 0]);
        addMesh(rightArmPivot, new THREE.BoxGeometry(0.19, 0.40, 0.21), bodyMat, [0, -0.26, 0]);
        addMesh(rightArmPivot, new THREE.BoxGeometry(0.17, 0.17, 0.19), skinMat, [0, -0.52, 0]);
        root.add(rightArmPivot);

        headPivot.position.set(0, 1.46, 0);
        addMesh(headPivot, new THREE.BoxGeometry(0.22, 0.12, 0.22), skinMat, [0, 0.05, 0]);
        addMesh(headPivot, new THREE.BoxGeometry(0.56, 0.56, 0.54), skinMat, [0, 0.38, 0]);
        // Stepped voxel ears & hair silhouette
        const vHairMat = makeMaterial(cfg.hairColor || "#1e293b", style);
        addMesh(headPivot, new THREE.BoxGeometry(0.07, 0.14, 0.12), skinMat, [-0.30, 0.36, 0]);
        addMesh(headPivot, new THREE.BoxGeometry(0.07, 0.14, 0.12), skinMat, [0.30, 0.36, 0]);
        addMesh(headPivot, new THREE.BoxGeometry(0.60, 0.13, 0.58), vHairMat, [0, 0.68, -0.01]);
        addMesh(headPivot, new THREE.BoxGeometry(0.60, 0.32, 0.14), vHairMat, [0, 0.48, -0.24]);
        addMesh(headPivot, new THREE.BoxGeometry(0.36, 0.10, 0.14), vHairMat, [0.09, 0.60, 0.24]);

        // Expressive multi-block pixel eyes + corner catchlights + angled brows + stepped grin
        addMesh(headPivot, new THREE.BoxGeometry(0.09, 0.13, 0.04), darkMat, [-0.125, 0.39, 0.275]);
        addMesh(headPivot, new THREE.BoxGeometry(0.09, 0.13, 0.04), darkMat, [0.125, 0.39, 0.275]);
        addMesh(headPivot, new THREE.BoxGeometry(0.04, 0.045, 0.045), eyeWhiteMat, [-0.14, 0.425, 0.282]);
        addMesh(headPivot, new THREE.BoxGeometry(0.04, 0.045, 0.045), eyeWhiteMat, [0.11, 0.425, 0.282]);

        const vBrowL = addMesh(headPivot, new THREE.BoxGeometry(0.13, 0.04, 0.05), darkMat, [-0.125, 0.50, 0.28]);
        vBrowL.rotation.z = 0.12;
        const vBrowR = addMesh(headPivot, new THREE.BoxGeometry(0.13, 0.04, 0.05), darkMat, [0.125, 0.50, 0.28]);
        vBrowR.rotation.z = -0.12;

        addMesh(headPivot, new THREE.BoxGeometry(0.06, 0.06, 0.05), skinMat, [0, 0.325, 0.28]);
        addMesh(headPivot, new THREE.BoxGeometry(0.18, 0.038, 0.04), darkMat, [0, 0.235, 0.275]);
        addMesh(headPivot, new THREE.BoxGeometry(0.045, 0.042, 0.04), darkMat, [-0.105, 0.26, 0.275]);
        addMesh(headPivot, new THREE.BoxGeometry(0.045, 0.042, 0.04), darkMat, [0.105, 0.26, 0.275]);

        if (cfg.halfVisor) {
          const halfVisorMat = makeMaterial("#22d3ee", style, {
            emissive: new THREE.Color("#22d3ee"),
            emissiveIntensity: 0.7,
            transparent: true,
            opacity: 0.78
          });
          addMesh(headPivot, new THREE.BoxGeometry(0.25, 0.13, 0.03), halfVisorMat, [-0.13, 0.39, 0.31]);
        }

        if (!opts.hideHat) {
          applyHeadgearMesh(headPivot, cfg, style, 0.76, 0.39, 0.29, 1.08);
        }
        root.add(headPivot);

        basePose = {
          leftLegX: 0.13, leftLegZ: 0.02,
          rightLegX: -0.18, rightLegZ: -0.02,
          leftArmX: 0.18, leftArmZ: 0.11,
          rightArmX: -0.24, rightArmZ: -0.11,
          headX: 0.03, headY: 0.10, headZ: -0.04,
          torsoY: -0.06, torsoZ: 0
        };
        tagHeight = 2.62;
      } else if (variant === "minimal_maquette") {
        // 4. Minimal Studio Maquette (~2.14m tall): clean wooden/clay articulated designer figure with sculptural planes
        const studioDarkMat = makeMaterial("#27272a", style);
        const shoeTrimMat = makeMaterial("#f5f5f4", style);

        leftLegPivot = new THREE.Group();
        leftLegPivot.position.set(-0.13, 0.80, 0);
        addMesh(leftLegPivot, new THREE.CylinderGeometry(0.088, 0.072, 0.38, 16), studioDarkMat, [0, -0.19, 0]);
        leftKneePivot = new THREE.Group();
        leftKneePivot.position.set(0, -0.39, 0);
        addMesh(leftKneePivot, new THREE.CylinderGeometry(0.072, 0.064, 0.34, 16), studioDarkMat, [0, -0.17, 0]);
        addMesh(leftKneePivot, new THREE.BoxGeometry(0.16, 0.09, 0.27), accentMat, [0, -0.36, 0.04]);
        addMesh(leftKneePivot, new THREE.BoxGeometry(0.17, 0.04, 0.28), shoeTrimMat, [0, -0.40, 0.04]);
        leftLegPivot.add(leftKneePivot);
        root.add(leftLegPivot);

        rightLegPivot = new THREE.Group();
        rightLegPivot.position.set(0.13, 0.80, 0);
        addMesh(rightLegPivot, new THREE.CylinderGeometry(0.088, 0.072, 0.38, 16), studioDarkMat, [0, -0.19, 0]);
        rightKneePivot = new THREE.Group();
        rightKneePivot.position.set(0, -0.39, 0);
        addMesh(rightKneePivot, new THREE.CylinderGeometry(0.072, 0.064, 0.34, 16), studioDarkMat, [0, -0.17, 0]);
        addMesh(rightKneePivot, new THREE.BoxGeometry(0.16, 0.09, 0.27), accentMat, [0, -0.36, 0.04]);
        addMesh(rightKneePivot, new THREE.BoxGeometry(0.17, 0.04, 0.28), shoeTrimMat, [0, -0.40, 0.04]);
        rightLegPivot.add(rightKneePivot);
        root.add(rightLegPivot);

        torsoPivot.position.set(0, 0.80, 0);
        addMesh(torsoPivot, new THREE.CylinderGeometry(0.19, 0.21, 0.14, 18), studioDarkMat, [0, 0.05, 0]);
        addMesh(torsoPivot, new THREE.CylinderGeometry(0.24, 0.18, 0.56, 20), bodyMat, [0, 0.38, 0]);
        // Clean gallery lanyard/accent stripe
        addMesh(torsoPivot, new THREE.CylinderGeometry(0.20, 0.20, 0.06, 20), accentMat, [0, 0.54, 0]);
        root.add(torsoPivot);

        leftArmPivot = new THREE.Group();
        leftArmPivot.position.set(-0.30, 1.38, 0);
        addMesh(leftArmPivot, new THREE.SphereGeometry(0.078, 12, 10), bodyMat, [0, 0, 0]);
        addMesh(leftArmPivot, new THREE.CylinderGeometry(0.062, 0.055, 0.28, 14), bodyMat, [0, -0.14, 0]);
        leftElbowPivot = new THREE.Group();
        leftElbowPivot.position.set(0, -0.29, 0);
        addMesh(leftElbowPivot, new THREE.CylinderGeometry(0.054, 0.048, 0.24, 14), skinMat, [0, -0.12, 0]);
        addMesh(leftElbowPivot, new THREE.SphereGeometry(0.062, 12, 10), skinMat, [0, -0.26, 0]);
        leftArmPivot.add(leftElbowPivot);
        root.add(leftArmPivot);

        rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(0.30, 1.38, 0);
        addMesh(rightArmPivot, new THREE.SphereGeometry(0.078, 12, 10), bodyMat, [0, 0, 0]);
        addMesh(rightArmPivot, new THREE.CylinderGeometry(0.062, 0.055, 0.28, 14), bodyMat, [0, -0.14, 0]);
        rightElbowPivot = new THREE.Group();
        rightElbowPivot.position.set(0, -0.29, 0);
        addMesh(rightElbowPivot, new THREE.CylinderGeometry(0.054, 0.048, 0.24, 14), skinMat, [0, -0.12, 0]);
        addMesh(rightElbowPivot, new THREE.SphereGeometry(0.062, 12, 10), skinMat, [0, -0.26, 0]);
        rightArmPivot.add(rightElbowPivot);
        root.add(rightArmPivot);

        headPivot.position.set(0, 1.48, 0);
        addMesh(headPivot, new THREE.CylinderGeometry(0.078, 0.088, 0.14, 14), skinMat, [0, 0.07, 0]);
        const maquetteHead = addMesh(headPivot, new THREE.SphereGeometry(0.255, 22, 18), skinMat, [0, 0.36, 0]);
        maquetteHead.scale.set(0.92, 1.08, 0.96);
        const mHairMat = makeMaterial(cfg.hairColor || "#3f3f46", style);
        const hairCap = addMesh(headPivot, new THREE.SphereGeometry(0.265, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), mHairMat, [0, 0.39, -0.02]);
        hairCap.rotation.x = -0.25;

        // Clean minimalist dot eyes & calm expression
        addMesh(headPivot, new THREE.SphereGeometry(0.032, 10, 8), studioDarkMat, [-0.088, 0.36, 0.235]);
        addMesh(headPivot, new THREE.SphereGeometry(0.032, 10, 8), studioDarkMat, [0.088, 0.36, 0.235]);
        addMesh(headPivot, new THREE.BoxGeometry(0.08, 0.018, 0.02), studioDarkMat, [0, 0.265, 0.232]);

        if (!opts.hideHat) {
          applyHeadgearMesh(headPivot, cfg, style, 0.66, 0.36, 0.25, 0.88);
        }
        root.add(headPivot);

        basePose = {
          leftLegX: 0, leftLegZ: 0.02,
          rightLegX: 0, rightLegZ: -0.02,
          leftArmX: 0.04, leftArmZ: 0.08,
          rightArmX: 0.04, rightArmZ: -0.08,
          leftElbowX: -0.12, rightElbowX: -0.12,
          headX: 0, headY: 0, headZ: 0,
          torsoY: 0, torsoZ: 0
        };
        tagHeight = 2.42;
      } else {
        // Classic existing Cognify avatar (untouched baseline)
        leftLegPivot = new THREE.Group();
        leftLegPivot.position.set(-0.18, 0.72, 0);
        addMesh(leftLegPivot, isVoxel ? new THREE.BoxGeometry(0.24, 0.72, 0.26) : new THREE.CylinderGeometry(0.11, 0.1, 0.72, 10), darkMat, [0, -0.36, 0]);
        root.add(leftLegPivot);

        rightLegPivot = new THREE.Group();
        rightLegPivot.position.set(0.18, 0.72, 0);
        addMesh(rightLegPivot, isVoxel ? new THREE.BoxGeometry(0.24, 0.72, 0.26) : new THREE.CylinderGeometry(0.11, 0.1, 0.72, 10), darkMat, [0, -0.36, 0]);
        root.add(rightLegPivot);

        const torsoGeo = isVoxel ? new THREE.BoxGeometry(0.68, 0.78, 0.38) : new THREE.CylinderGeometry(0.28, 0.33, 0.78, 14);
        addMesh(torsoPivot, torsoGeo, bodyMat, [0, 1.12, 0]);
        addMesh(torsoPivot, new THREE.BoxGeometry(0.42, 0.22, 0.4), accentMat, [0, 1.15, 0]);
        root.add(torsoPivot);

        leftArmPivot = new THREE.Group();
        leftArmPivot.position.set(-0.46, 1.44, 0);
        addMesh(leftArmPivot, isVoxel ? new THREE.BoxGeometry(0.2, 0.68, 0.22) : new THREE.CylinderGeometry(0.09, 0.08, 0.68, 10), bodyMat, [0, -0.3, 0]);
        root.add(leftArmPivot);

        rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(0.46, 1.44, 0);
        addMesh(rightArmPivot, isVoxel ? new THREE.BoxGeometry(0.2, 0.68, 0.22) : new THREE.CylinderGeometry(0.09, 0.08, 0.68, 10), bodyMat, [0, -0.3, 0]);
        root.add(rightArmPivot);

        headPivot.position.set(0, 0, 0);
        const headGeo = isVoxel ? new THREE.BoxGeometry(0.56, 0.56, 0.56) : new THREE.SphereGeometry(0.31, 18, 14);
        addMesh(headPivot, headGeo, skinMat, [0, 1.82, 0]);

        if (cfg.hat === "visor" || style.id === "cyber") {
          const visorMat = makeMaterial("#22d3ee", style, { emissive: new THREE.Color("#22d3ee"), emissiveIntensity: 0.7 });
          addMesh(headPivot, new THREE.BoxGeometry(0.48, 0.14, 0.12), visorMat, [0, 1.84, 0.27]);
        } else {
          addMesh(headPivot, new THREE.BoxGeometry(0.08, 0.08, 0.06), darkMat, [-0.11, 1.85, 0.28]);
          addMesh(headPivot, new THREE.BoxGeometry(0.08, 0.08, 0.06), darkMat, [0.11, 1.85, 0.28]);
        }

        if (!opts.hideHat) {
          applyHeadgearMesh(headPivot, cfg, style, 2.10, 1.84, 0.27, 1.0);
        }
        root.add(headPivot);
      }

      // Apply initial resting pose
      leftLegPivot.rotation.set(basePose.leftLegX, 0, basePose.leftLegZ);
      rightLegPivot.rotation.set(basePose.rightLegX, 0, basePose.rightLegZ);
      leftArmPivot.rotation.set(basePose.leftArmX, 0, basePose.leftArmZ);
      rightArmPivot.rotation.set(basePose.rightArmX, 0, basePose.rightArmZ);
      headPivot.rotation.set(basePose.headX, basePose.headY, basePose.headZ);
      torsoPivot.rotation.set(0, basePose.torsoY, basePose.torsoZ);

      // Soft contact shadow disc directly beneath avatar feet
      addShadowDisc(root, 1.35);

      // Floating name tag above avatar
      const nameTex = createLabelTexture(
        opts.labelTitle || cfg.name || "@you",
        opts.labelSubtitle || "Avatar",
        cfg.bodyColor || "#6c8cff",
        style
      );
      const tagMat = new THREE.MeshBasicMaterial({ map: nameTex, transparent: true, side: THREE.DoubleSide });
      addMesh(root, new THREE.PlaneGeometry(opts.tagWidth || 1.5, opts.tagHeight || 0.48), tagMat, [0, tagHeight, 0], false);

      return {
        root: root,
        variant: variant,
        leftLeg: leftLegPivot,
        rightLeg: rightLegPivot,
        leftKnee: leftKneePivot,
        rightKnee: rightKneePivot,
        leftArm: leftArmPivot,
        rightArm: rightArmPivot,
        leftElbow: leftElbowPivot,
        rightElbow: rightElbowPivot,
        leftBrow: leftBrowPivot,
        rightBrow: rightBrowPivot,
        head: headPivot,
        torso: torsoPivot,
        sitYOffset: sitYOffset,
        basePose: basePose
      };
    }

    function applyPoseToRig(rig, poseMode, phase) {
      if (!rig) return;
      const bp = rig.basePose || {};
      if (poseMode === "sit") {
        rig.leftLeg.rotation.set(-1.48, 0, 0);
        rig.rightLeg.rotation.set(-1.48, 0, 0);
        if (rig.leftKnee) rig.leftKnee.rotation.x = 1.48;
        if (rig.rightKnee) rig.rightKnee.rotation.x = 1.48;
        rig.leftArm.rotation.set(-0.35, 0, (bp.leftArmZ || 0) * 0.65);
        rig.rightArm.rotation.set(-0.35, 0, (bp.rightArmZ || 0) * 0.65);
        if (rig.leftElbow) rig.leftElbow.rotation.x = -0.15;
        if (rig.rightElbow) rig.rightElbow.rotation.x = -0.15;
        rig.head.rotation.set(bp.headX || 0, bp.headY || 0, bp.headZ || 0);
      } else if (poseMode === "mid_stride") {
        // Clear mid-stride freeze to inspect waist-to-hip flow and thigh-to-pelvis connection
        rig.leftLeg.rotation.set(-0.54, 0, bp.leftLegZ || 0);
        rig.rightLeg.rotation.set(0.46, 0, bp.rightLegZ || 0);
        if (rig.leftKnee) rig.leftKnee.rotation.x = 0.28;
        if (rig.rightKnee) rig.rightKnee.rotation.x = 0.36;
        rig.leftArm.rotation.set(0.36, 0, bp.leftArmZ || 0);
        rig.rightArm.rotation.set(-0.38, 0, bp.rightArmZ || 0);
        if (rig.leftElbow) rig.leftElbow.rotation.x = -0.14;
        if (rig.rightElbow) rig.rightElbow.rotation.x = -0.44;
        rig.head.rotation.set(0.02, -0.22, 0);
      } else if (poseMode === "walk") {
        const swing = Math.sin(phase) * 0.56;
        rig.leftLeg.rotation.set((bp.leftLegX || 0) + swing, 0, bp.leftLegZ || 0);
        rig.rightLeg.rotation.set((bp.rightLegX || 0) - swing, 0, bp.rightLegZ || 0);
        if (rig.leftKnee) rig.leftKnee.rotation.x = Math.max(0, -swing) * 0.45;
        if (rig.rightKnee) rig.rightKnee.rotation.x = Math.max(0, swing) * 0.45;
        rig.leftArm.rotation.set((bp.leftArmX || 0) - swing * 0.78, 0, bp.leftArmZ || 0);
        rig.rightArm.rotation.set((bp.rightArmX || 0) + swing * 0.78, 0, bp.rightArmZ || 0);
        if (rig.leftElbow) rig.leftElbow.rotation.x = -0.22;
        if (rig.rightElbow) rig.rightElbow.rotation.x = -0.22;
        rig.head.rotation.set(bp.headX || 0, bp.headY || 0, bp.headZ || 0);
      } else {
        const breath = Math.sin(phase) * 0.02;
        rig.leftLeg.rotation.set(bp.leftLegX || 0, 0, bp.leftLegZ || 0);
        rig.rightLeg.rotation.set(bp.rightLegX || 0, 0, bp.rightLegZ || 0);
        if (rig.leftKnee) rig.leftKnee.rotation.x = 0;
        if (rig.rightKnee) rig.rightKnee.rotation.x = 0;
        rig.leftArm.rotation.set((bp.leftArmX || 0) + breath, 0, bp.leftArmZ || 0);
        rig.rightArm.rotation.set((bp.rightArmX || 0) - breath, 0, bp.rightArmZ || 0);
        if (rig.leftElbow) rig.leftElbow.rotation.x = bp.leftElbowX || 0;
        if (rig.rightElbow) rig.rightElbow.rotation.x = bp.rightElbowX || 0;
        rig.head.rotation.set(bp.headX || 0, bp.headY || 0, (bp.headZ || 0) + Math.sin(phase * 0.7) * 0.015);
      }
    }

    function resolveAvatarVariant(avatarCfg, style, state) {
      if (state && state.cyberPreviewPlayerVariant) {
        return state.cyberPreviewPlayerVariant;
      }
      const chosen = avatarCfg && avatarCfg.variant;
      if (!chosen || chosen === "auto") {
        if (style.id === "cyber") return (state && state.cyberAvatarVariant) || "anime_cyber";
        if (style.id === "cozy") return "soft_cartoon";
        if (style.id === "minimal") return "minimal_maquette";
        return "expressive_voxel";
      }
      if (style.id === "cyber" && chosen === "expressive_voxel" && state && state.cyberAvatarVariant) {
        return state.cyberAvatarVariant;
      }
      return chosen;
    }

    function buildAvatarMesh(avatarCfg, style, state) {
      const override = resolveAvatarVariant(avatarCfg, style, state);
      const isDefaultPalette = avatarCfg.bodyColor === "#6c8cff" && avatarCfg.accentColor === "#34d399";
      const cfgToUse = override === "anime_cyber"
        ? Object.assign({}, avatarCfg, {
            bodyColor: isDefaultPalette ? "#2541fc" : avatarCfg.bodyColor,
            accentColor: isDefaultPalette ? "#ff1e8a" : avatarCfg.accentColor,
            hairColor: avatarCfg.hairColor || "#1e1b4b",
            halfVisor: state && state.cyberPreviewPlayerVariant === "anime_cyber"
              ? state.previewHalfVisor === true
              : Boolean(avatarCfg.halfVisor)
          })
        : override === "minimal_maquette" && isDefaultPalette
        ? Object.assign({}, avatarCfg, {
            bodyColor: "#e7e5e4",
            accentColor: "#d97706",
            hairColor: avatarCfg.hairColor || "#3f3f46"
          })
        : avatarCfg;
      const rig = buildStyledAvatarRig(cfgToUse, style, override, { hideHat: false });
      rig.root.position.set(avatarState.x, avatarState.y, avatarState.z);
      rig.root.rotation.y = avatarState.yaw;
      worldGroup.add(rig.root);
      return rig;
    }

    function buildAnimeCyberShowcase(state, style) {
      const baseCfg = {
        name: "Cyber Anime",
        skinColor: (state.avatar && state.avatar.skinColor) || "#f3c6a5",
        hairColor: (state.avatar && state.avatar.hairColor) || "#1e1b4b",
        bodyColor: "#2541fc",
        accentColor: "#ff1e8a",
        halfVisor: state.previewHalfVisor === true,
        hat: "none",
        scale: 1.0
      };

      const standRig = buildStyledAvatarRig(baseCfg, style, "anime_cyber", {
        hideHat: true,
        labelTitle: "Standing",
        labelSubtitle: "Simple Jacket & Face",
        tagWidth: 1.48,
        tagHeight: 0.42
      });
      standRig.root.position.set(0.85, 0, 0.90);
      standRig.root.rotation.y = 0.22;
      standRig.baseY = 0;
      standRig.previewRole = "stand";
      applyPoseToRig(standRig, "stand", 0);
      worldGroup.add(standRig.root);
      cyberCandidates.push(standRig);

      const strideRig = buildStyledAvatarRig(baseCfg, style, "anime_cyber", {
        hideHat: true,
        labelTitle: "Mid-Stride",
        labelSubtitle: "Waist, Hips & Thigh Join",
        tagWidth: 1.54,
        tagHeight: 0.42
      });
      strideRig.root.position.set(2.75, -0.02, 0.90);
      strideRig.root.rotation.y = 0.72;
      strideRig.baseY = -0.02;
      strideRig.previewRole = "stride";
      applyPoseToRig(strideRig, "mid_stride", 0);
      worldGroup.add(strideRig.root);
      cyberCandidates.push(strideRig);
    }

    function releaseFixtureWorld() {
      const resources = new Set();
      worldGroup.traverse(node => {
        if (node.geometry) resources.add(node.geometry);
        if (node.isInstancedMesh) resources.add(node);
        if (!node.material) return;
        for (const material of [].concat(node.material)) {
          resources.add(material);
          for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
        }
      });
      worldGroup.clear();
      for (const resource of resources) resource.dispose();
    }

    function renderState(state) {
      const wasGarden = currentState?.garden;
      currentState = state;
      if (wasGarden !== state.garden && (wasGarden || state.garden)) {
        renderer.shadowMap.enabled = !state.garden;
        renderer.domElement.style.touchAction = state.garden ? "none" : "";
        renderer.setPixelRatio(state.garden
          ? Math.min(window.devicePixelRatio || 1, state.economy ? .65 : 1)
          : Math.min(window.devicePixelRatio || 1, 2));
        handleResize();
      }
      const presets = window.CognifyPresets;
      const style = presets.GRAPHIC_STYLES[state.graphicStyle] || presets.GRAPHIC_STYLES.voxel;
      const space = state.spaces[state.currentSpaceId] || state.spaces.home;
      const atmosphere = presets.ATMOSPHERES[space.atmosphere] || presets.ATMOSPHERES.daylight;
      activeStyleId = style.id;

      // Sky dome, fog, and 3-point lighting tailored per style + atmosphere
      const isMinimalDay = style.id === "minimal" && (!space.atmosphere || space.atmosphere === "daylight");
      const topSkyHex = style.id === "cyber" ? style.skyTop : isMinimalDay ? style.skyTop : (atmosphere.top || style.skyTop || style.sky);
      const horizonHex = style.id === "cyber" ? style.skyHorizon : isMinimalDay ? style.skyHorizon : (atmosphere.horizon || style.skyHorizon || atmosphere.sky || style.sky);
      const fogColorHex = style.id === "cyber" ? "#101733" : horizonHex;

      skyUniforms.topColor.value.set(topSkyHex || "#5fa8d3");
      skyUniforms.horizonColor.value.set(horizonHex || "#d9f0ff");
      scene.background = new THREE.Color(horizonHex || "#d9f0ff");
      scene.fog = new THREE.Fog(fogColorHex || "#d9f0ff", style.id === "cyber" ? 26 : 32, style.id === "cyber" ? 68 : 76);

      ambientLight.intensity = style.id === "cyber" ? 0.34 : style.id === "minimal" ? 0.42 : (atmosphere.ambientIntensity || 0.45);
      hemiLight.color.set(style.hemiSky || "#eef6ff");
      hemiLight.groundColor.set(style.hemiGround || "#475569");
      hemiLight.intensity = style.id === "cyber" ? 0.56 : style.id === "minimal" ? 0.68 : (atmosphere.hemiIntensity || 0.58);

      sunLight.color = new THREE.Color(style.id === "cyber" ? "#a5f3fc" : style.id === "minimal" ? "#fffaf2" : (atmosphere.sunColor || "#fff7ed"));
      sunLight.intensity = style.id === "cyber" ? 0.85 : style.id === "minimal" ? 0.92 : (atmosphere.sunIntensity || 1.05);

      rimLight.color.set(style.rimColor || "#a5f3fc");
      rimLight.intensity = style.id === "cyber" ? 0.72 : style.id === "minimal" ? 0.32 : 0.42;
      cyberRimLight.color.set(style.rimWarm || "#ff2e97");
      cyberRimLight.intensity = style.id === "cyber" ? 0.64 : style.id === "cozy" ? 0.22 : 0;

      if (state.garden) {
        skyUniforms.topColor.value.set("#a7c6bb");
        skyUniforms.horizonColor.value.set("#d9e5d9");
        scene.background.set("#d9e5d9");
        scene.fog.color.set("#d9e5d9");
        ambientLight.intensity = .18;
        hemiLight.color.set("#fff1d7");
        hemiLight.groundColor.set("#668477");
        hemiLight.intensity = state.economy ? 1.03 : .84;
        sunLight.color.set("#fff0d5");
        sunLight.intensity = .88;
        rimLight.color.set("#b6d4dd");
        rimLight.intensity = .20;
        cyberRimLight.intensity = 0;
      }

      // Clear worldGroup & runtime animation/light state
      if (fixtureReadOnly) releaseFixtureWorld();
      if (wasGarden && !state.garden) releaseGardenTerrain();
      while (worldGroup.children.length > 0) {
        worldGroup.remove(worldGroup.children[0]);
      }
      animatedObjects.length = 0;
      objectAnimations.length = 0;
      selectionRings.length = 0;
      activeLightSpecs = [];
      interactiveMeshes = [];
      objectGroupsById = {};
      cyberCandidates = [];
      hoveredObjectId = null;

      if (state.garden) buildGardenTerrain();
      else buildFloor(style, space);

      if (window.CognifyLogic && window.CognifyLogic.syncAttachments) {
        window.CognifyLogic.syncAttachments(space);
      }

      (space.objects || []).forEach(function (obj) {
        buildObjectMesh(
          obj,
          style,
          state.posts,
          space.owner,
          state.selectedObjectId === obj.id
        );
      });

      if (state.currentSpaceId === "home" && state.showCyberPreview === true) {
        buildAnimeCyberShowcase(state, style);
      }

      applyLightPool();
      avatarRig = buildAvatarMesh(state.avatar, style, state);
    }

    // Helper: raycast mouse coordinates to y = 0 floor plane
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    function setPointerFromEvent(e) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    function raycastFloor(e) {
      setPointerFromEvent(e);
      raycaster.setFromCamera(pointer, camera);
      if (raycaster.ray.intersectPlane(floorPlane, planeIntersect)) {
        return {
          x: Math.max(-9.2, Math.min(9.2, Number(planeIntersect.x.toFixed(1)))),
          z: Math.max(-9.2, Math.min(9.2, Number(planeIntersect.z.toFixed(1))))
        };
      }
      return { x: 0, z: 0 };
    }

    renderer.domElement.addEventListener("pointerdown", function (e) {
      dragging = true;
      dragDistance = 0;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      pointerMode = "orbit";
      draggedObjectId = null;
      if (fixtureReadOnly) return;

      setPointerFromEvent(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0 && currentState && currentState.currentSpaceId === "home") {
        let hitId = hits[0].object.userData.objectId;
        const space = currentState.spaces[currentState.currentSpaceId];
        const hitObj = space && (space.objects || []).find(function (o) { return o.id === hitId; });
        if (hitObj && hitObj.attachedToId) {
          hitId = hitObj.attachedToId;
        }
        draggedObjectId = hitId;
        const hitGroup = objectGroupsById[draggedObjectId];
        if (hitGroup && raycaster.ray.intersectPlane(floorPlane, planeIntersect)) {
          dragOffset.set(
            hitGroup.position.x - planeIntersect.x,
            0,
            hitGroup.position.z - planeIntersect.z
          );
          dragOrigin.copy(hitGroup.position);
          pointerMode = "drag_object";
        }
      }
    });

    window.addEventListener("pointermove", function (e) {
      if (!dragging) {
        if (e.target === renderer.domElement) {
          setPointerFromEvent(e);
          raycaster.setFromCamera(pointer, camera);
          const hits = raycaster.intersectObjects(interactiveMeshes, false);
          hoveredObjectId = hits.length > 0 ? hits[0].object.userData.objectId : null;
          renderer.domElement.style.cursor = hoveredObjectId ? "pointer" : "";
        } else if (hoveredObjectId !== null) {
          hoveredObjectId = null;
          renderer.domElement.style.cursor = "";
        }
        return;
      }
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      dragDistance += Math.abs(dx) + Math.abs(dy);
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;

      if (pointerMode === "drag_object" && draggedObjectId && objectGroupsById[draggedObjectId]) {
        if (dragDistance >= 6) {
          setPointerFromEvent(e);
          raycaster.setFromCamera(pointer, camera);
          if (raycaster.ray.intersectPlane(floorPlane, planeIntersect)) {
            const nx = Math.max(-9.2, Math.min(9.2, Number((planeIntersect.x + dragOffset.x).toFixed(1))));
            const nz = Math.max(-9.2, Math.min(9.2, Number((planeIntersect.z + dragOffset.z).toFixed(1))));
            const curY = objectGroupsById[draggedObjectId].position.y;
            objectGroupsById[draggedObjectId].position.set(nx, curY, nz);
            renderer.domElement.style.cursor = "move";
          }
        }
        return;
      }

      yaw -= dx * 0.007;
      pitch += dy * 0.006;
      updateCameraTransform();
    });

    let nativeRoot = null;
    window.addEventListener("pointerup", function (e) {
      if (!dragging) return;
      dragging = false;
      renderer.domElement.style.cursor = "";

      if (pointerMode === "drag_object" && draggedObjectId && dragDistance >= 6) {
        const group = objectGroupsById[draggedObjectId];
        if (group && callbacks.onMoveObject) {
          callbacks.onMoveObject(draggedObjectId, group.position.x, group.position.z);
        }
        pointerMode = null;
        draggedObjectId = null;
        return;
      }

      if (!fixtureReadOnly && dragDistance < 6 && e.target === renderer.domElement) {
        setPointerFromEvent(e);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(interactiveMeshes, false);
        const nativeHit = nativeRoot && raycaster.intersectObjects(nativeRoot.children, true)[0];
        let nativeObject = nativeHit?.object;
        while (nativeObject && nativeObject.parent !== nativeRoot) nativeObject = nativeObject.parent;
        if (nativeObject && nativeHit.distance < (hits[0]?.distance ?? Infinity)) {
          callbacks.onSelectNative?.(nativeObject.name);
        } else if (hits.length > 0) {
          const clickedId = hits[0].object.userData.objectId;
          objectPopSprings[clickedId] = 1.0;
          callbacks.onSelectObject(clickedId, { fromCanvasClick: true });
        } else {
          callbacks.onSelectObject(null, { fromCanvasClick: true });
        }
      }
      pointerMode = null;
      draggedObjectId = null;
    });

    // HTML5 Drag-and-Drop Assets directly onto 3D floor
    renderer.domElement.addEventListener("dragover", function (e) {
      e.preventDefault();
    });

    renderer.domElement.addEventListener("drop", function (e) {
      e.preventDefault();
      const assetKey = e.dataTransfer && e.dataTransfer.getData("text/plain");
      if (!assetKey || !callbacks.onDropAsset) return;
      const spot = raycastFloor(e);
      callbacks.onDropAsset(assetKey, spot.x, spot.z);
    });

    renderer.domElement.addEventListener(
      "wheel",
      function (e) {
        e.preventDefault();
        distance += e.deltaY * 0.012;
        updateCameraTransform();
      },
      { passive: false }
    );

    window.addEventListener("keydown", function (e) {
      if (!presenting || document.hidden) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      keysPressed.add(e.key.toLowerCase());
    });

    window.addEventListener("keyup", function (e) {
      keysPressed.delete(e.key.toLowerCase());
    });

    function handleResize() {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }

    window.addEventListener("resize", handleResize);

    let rafId = null;
    let disposed = false;
    let renderedFrames = 0;

    function syncPresentation() {
      const active = !disposed && presenting && !document.hidden;
      if (active && rafId === null) {
        rafId = requestAnimationFrame(animate);
      } else if (!active && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
        keysPressed.clear();
        fixtureStep = null;
        if (pointerMode === "drag_object") objectGroupsById[draggedObjectId]?.position.copy(dragOrigin);
        dragging = false;
        renderer.domElement.style.cursor = "";
        pointerMode = null;
        draggedObjectId = null;
      }
    }

    function setPresented(active) {
      if (presenting === active) return;
      presenting = active;
      syncPresentation();
    }
    document.addEventListener("visibilitychange", syncPresentation);
    function getInteractionType(obj) {
      if (!obj || obj.visible === false) return "none";
      if (obj.canDrive) return "drive";
      if (obj.role === "engine") return "engine";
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

    function animate() {
      rafId = null;
      syncPresentation();
      if (rafId === null) return;

      // WASD / Arrow movement moves the 3D Avatar around the Space
      const moveSpeed = 0.11;
      let moveX = 0;
      let moveZ = 0;
      const forwardX = -Math.sin(yaw);
      const forwardZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      if (pressed("w") || pressed("arrowup")) {
        moveX += forwardX;
        moveZ += forwardZ;
      }
      if (pressed("s") || pressed("arrowdown")) {
        moveX -= forwardX;
        moveZ -= forwardZ;
      }
      if (pressed("a") || pressed("arrowleft")) {
        moveX -= rightX;
        moveZ -= rightZ;
      }
      if (pressed("d") || pressed("arrowright")) {
        moveX += rightX;
        moveZ += rightZ;
      }

      if (fixtureStep && --fixtureStep.frames === 0) fixtureStep = null;

      const moved = Math.abs(moveX) > 0.001 || Math.abs(moveZ) > 0.001;
      if (moved) {
        avatarState.sittingOnId = null;
        const len = Math.hypot(moveX, moveZ) || 1;
        avatarState.x = Math.max(-9.4, Math.min(9.4, avatarState.x + (moveX / len) * moveSpeed));
        avatarState.z = Math.max(-9.4, Math.min(9.4, avatarState.z + (moveZ / len) * moveSpeed));
        avatarState.yaw = Math.atan2(moveX, moveZ);
        avatarState.walkPhase += 0.24;
        target.x = avatarState.x;
        target.z = avatarState.z;
        updateCameraTransform();
      } else {
        avatarState.walkPhase *= 0.8;
      }

      // Gravity / bounce physics for Avatar
      if (avatarState.y > 0 || avatarState.vy !== 0) {
        avatarState.y += avatarState.vy;
        avatarState.vy -= 0.015;
        if (avatarState.y <= 0) {
          avatarState.y = 0;
          avatarState.vy = 0;
        }
      }

      idleAnimClock += 0.04;

      if (avatarRig) {
        const sitOffset = avatarState.sittingOnId ? avatarState.sitY : 0;
        avatarRig.root.position.set(avatarState.x, avatarState.y + sitOffset, avatarState.z);
        avatarRig.root.rotation.y = avatarState.yaw;

        if (avatarState.sittingOnId) {
          applyPoseToRig(avatarRig, "sit", 0);
        } else if (moved) {
          applyPoseToRig(avatarRig, "walk", avatarState.walkPhase);
        } else {
          applyPoseToRig(avatarRig, "stand", idleAnimClock);
        }
      }

      const liveWalk = Boolean(currentState && currentState.cyberLiveWalk);
      cyberCandidates.forEach(function (rig) {
        if (rig.previewRole === "stride") {
          if (liveWalk) {
            const wp = idleAnimClock * 2.2;
            rig.root.position.y = Math.abs(Math.sin(wp)) * 0.035;
            applyPoseToRig(rig, "walk", wp);
          } else {
            rig.root.position.y = rig.baseY || -0.02;
            applyPoseToRig(rig, "mid_stride", 0);
          }
        } else {
          rig.root.position.y = rig.baseY || 0;
          applyPoseToRig(rig, "stand", idleAnimClock);
        }
      });

      // Detect closest nearby interactive object & notify proximity engine
      if (currentState) {
        if (callbacks.onAvatarMove) {
          callbacks.onAvatarMove(avatarState.x, avatarState.z);
        }
        if (callbacks.onNearbyInteractive) {
          const space = currentState.spaces[currentState.currentSpaceId];
          const objs = (space && space.objects) || [];
          let nearest = null;
          let bestDist = 3.2;
          objs.forEach(function (o) {
            if (getInteractionType(o) === "none") return;
            const d = Math.hypot((o.x || 0) - avatarState.x, (o.z || 0) - avatarState.z);
            if (d < bestDist) {
              bestDist = d;
              nearest = o;
            }
          });
          const nearestId = nearest ? nearest.id : null;
          if (nearestId !== lastNearbyId) {
            lastNearbyId = nearestId;
            callbacks.onNearbyInteractive(nearest);
          }
        }

        // Smooth continuous spin when an object's vars.spinSpeed > 0
        const activeSpace = currentState.spaces[currentState.currentSpaceId];
        if (activeSpace && Array.isArray(activeSpace.objects)) {
          activeSpace.objects.forEach(function (o) {
            const speed = o.vars && Number(o.vars.spinSpeed);
            const grp = objectGroupsById[o.id];
            if (speed && grp) {
              const target = grp.userData.spinGroup || grp;
              target.rotation.y += speed;
            }
          });
        }
      }

      // Ambient environmental motion: tree canopy sway, clouds drift, floating style motes
      objectAnimations.forEach(function (anim) {
        if (!anim.mesh) return;
        if (anim.mode === "sway") {
          anim.mesh.rotation.z = Math.sin(idleAnimClock * 0.75 + anim.phase) * 0.032;
          anim.mesh.rotation.x = Math.cos(idleAnimClock * 0.6 + anim.phase) * 0.022;
        } else if (anim.mode === "drift") {
          anim.mesh.position.x = anim.baseX + Math.sin(idleAnimClock * anim.speed + anim.phase) * anim.amp;
        } else if (anim.mode === "float") {
          anim.mesh.position.y = anim.baseY + Math.sin(idleAnimClock * anim.speed + anim.phase) * anim.amp;
        }
      });

      // Selection reticle breathing pulse & warm lamp point-light pulse
      selectionRings.forEach(function (ring) {
        const pulse = 1 + Math.sin(idleAnimClock * 2.4) * 0.05;
        ring.scale.set(pulse, pulse, 1);
      });
      lampLightPool.forEach(function (slot) {
        if (slot.baseIntensity > 0) {
          slot.light.intensity = slot.baseIntensity * (0.94 + Math.sin(idleAnimClock * 1.9 + slot.phase) * 0.06);
        }
      });

      // Tactile hover lift + damped click/spawn pop spring (never overrides active mouse drag)
      Object.keys(objectGroupsById).forEach(function (id) {
        if (pointerMode === "drag_object" && draggedObjectId === id) return;
        const grp = objectGroupsById[id];
        if (!grp) return;
        const baseY = grp.userData.baseY || 0;
        const targetY = baseY + (hoveredObjectId === id ? 0.08 : 0);
        grp.position.y += (targetY - grp.position.y) * 0.22;

        const spring = objectPopSprings[id];
        if (spring && spring > 0.004) {
          const boost = Math.sin(spring * Math.PI) * 0.14;
          const baseScale = grp.userData.isAttached ? 0.62 : 1.0;
          grp.scale.set(baseScale * (1 + boost * 0.6), baseScale * (1 + boost), baseScale * (1 + boost * 0.6));
          objectPopSprings[id] = spring * 0.84;
        } else if (spring !== undefined) {
          const baseScale = grp.userData.isAttached ? 0.62 : 1.0;
          grp.scale.set(baseScale, baseScale, baseScale);
          delete objectPopSprings[id];
        }
      });

      animatedObjects.forEach(function (item) {
        if (item.mode === "spin") {
          item.mesh.rotation.y += 0.025;
        } else if (item.mode === "spin_z") {
          item.mesh.rotation.z += 0.024;
          const s = 1 + Math.sin(idleAnimClock * 2.2) * 0.06;
          item.mesh.scale.set(s, s, 1);
        }
      });

      renderer.render(scene, camera);
      renderedFrames++;
    }

    updateCameraTransform();
    syncPresentation();

    return {
      available: true,
      fixture: (fixtureReadOnly || nativeLayer) ? {
        mount(group) { scene.add(group); return () => scene.remove(group); },
        mountNative(group) {
          nativeRoot = group;
          scene.add(group);
          return () => {
            if (nativeRoot === group) nativeRoot = null;
            scene.remove(group);
          };
        },
        pick(group, event) {
          if (!group) return null;
          setPointerFromEvent(event);
          raycaster.setFromCamera(pointer, camera);
          const hit = raycaster.intersectObjects(group.children, true)[0]?.object;
          let root = hit;
          while (root && root.parent !== group) root = root.parent;
          return root?.name || null;
        },
        overview() {
          target.set(0, 1.4, -0.9);
          yaw = 0.46;
          pitch = 0.59;
          distance = 22;
          updateCameraTransform();
        },
        rotate(delta) { yaw += delta; updateCameraTransform(); },
        walk(key) {
          fixtureStep = { key, frames: 7 };
        },
        settings(low, economyScale = 0.75) {
          renderer.shadowMap.enabled = !low;
          renderer.setPixelRatio(low ? economyScale : Math.min(window.devicePixelRatio || 1, 2));
          handleResize();
        },
        metrics() {
          return {
            renderedFrames,
            calls: renderer.info.render.calls,
            triangles: renderer.info.render.triangles,
            geometries: renderer.info.memory.geometries,
            textures: renderer.info.memory.textures,
            position: camera.position.toArray(),
            avatar: [avatarState.x, avatarState.z],
            maxTextureSize: renderer.capabilities.maxTextureSize
          };
        }
      } : undefined,
      renderState: renderState,
      setPresented: setPresented,
      resize: handleResize,
      triggerObjectPop: function (objectId) {
        if (objectId) objectPopSprings[objectId] = 1.0;
      },
      sitOnObject: function (obj) {
        if (!obj) return;
        if (avatarState.sittingOnId === obj.id) {
          avatarState.sittingOnId = null;
          avatarState.z = Math.min(9.2, (obj.z || 0) + 1.2);
          return false;
        }
        avatarState.sittingOnId = obj.id;
        avatarState.x = obj.x || 0;
        avatarState.z = obj.z || 0;
        avatarState.yaw = obj.rotation || 0;
        avatarState.sitY = (avatarRig && avatarRig.sitYOffset !== undefined) ? avatarRig.sitYOffset : 0.42;
        target.x = avatarState.x;
        target.z = avatarState.z;
        updateCameraTransform();
        return true;
      },
      triggerBounce: function () {
        avatarState.sittingOnId = null;
        avatarState.vy = 0.28;
      },
      resetAvatarPosition: function () {
        avatarState.sittingOnId = null;
        avatarState.x = 0;
        avatarState.z = 4.0;
        avatarState.y = 0;
        avatarState.vy = 0;
        target.x = 0;
        target.z = 4.0;
        updateCameraTransform();
      },
      dispose: function () {
        disposed = true;
        syncPresentation();
        document.removeEventListener("visibilitychange", syncPresentation);
        window.removeEventListener("resize", handleResize);
        if (fixtureReadOnly) releaseFixtureWorld();
        releaseGardenTerrain();
        renderer.dispose();
      }
    };
  }

  return { createSceneController };
})();
