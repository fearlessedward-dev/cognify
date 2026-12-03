// Presets, graphic style themes, sample spaces, and sandboxed mini-app templates.
window.CognifyPresets = (function () {
  const GRAPHIC_STYLES = {
    voxel: {
      id: "voxel",
      label: "Voxel (Blocky)",
      sky: "#7dd3fc",
      skyTop: "#2563eb",
      skyHorizon: "#bae6fd",
      fog: "#bae6fd",
      floorColor: "#588157",
      floorAccent: "#65a30d",
      floorShade: "#4a7048",
      hemiSky: "#e0f2fe",
      hemiGround: "#3f6212",
      rimColor: "#bae6fd",
      hardwareColor: "#334155",
      labelBg: "#0f172a",
      labelBorder: "#38bdf8",
      labelText: "#f8fafc",
      labelSub: "#94a3b8",
      gridVisible: false,
      roughness: 0.82,
      metalness: 0.04,
      wireframe: false
    },
    cozy: {
      id: "cozy",
      label: "Smooth Cozy",
      sky: "#fde2cc",
      skyTop: "#93c5fd",
      skyHorizon: "#fde2cc",
      fog: "#fde2cc",
      floorColor: "#7fb069",
      floorAccent: "#e6ccb2",
      cliffColor: "#9c6644",
      waterColor: "#7bdff2",
      hemiSky: "#fff1e6",
      hemiGround: "#e6b89c",
      rimColor: "#ffe5d9",
      hardwareColor: "#6f4e37",
      labelBg: "#fffaf0",
      labelBorder: "#d4a373",
      labelText: "#3d2c2e",
      labelSub: "#8c6d5c",
      gridVisible: false,
      roughness: 0.52,
      metalness: 0.04,
      wireframe: false
    },
    cyber: {
      id: "cyber",
      label: "Neon Cyber",
      sky: "#0b1026",
      skyTop: "#090d1a",
      skyHorizon: "#312e81",
      fog: "#1d1b4b",
      floorColor: "#1b2344",
      floorAccent: "#22d3ee",
      floorGridMajor: "#3b4b82",
      hemiSky: "#818cf8",
      hemiGround: "#3b1d5e",
      rimColor: "#38bdf8",
      rimWarm: "#ff1e8a",
      hardwareColor: "#1e1b4b",
      labelBg: "#0b1026",
      labelBorder: "#22d3ee",
      labelText: "#f8fafc",
      labelSub: "#67e8f9",
      gridVisible: true,
      roughness: 0.44,
      metalness: 0.22,
      wireframe: false
    },
    minimal: {
      id: "minimal",
      label: "Minimal Studio",
      sky: "#eef1f6",
      skyTop: "#dbe4f0",
      skyHorizon: "#f8fafc",
      fog: "#eef1f6",
      floorColor: "#f7f5f0",
      floorAccent: "#cbd5e1",
      plinthTrim: "#e2dfd7",
      hemiSky: "#dbeafe",
      hemiGround: "#f5e6d3",
      rimColor: "#ffffff",
      hardwareColor: "#d6b892",
      labelBg: "#ffffff",
      labelBorder: "#94a3b8",
      labelText: "#0f172a",
      labelSub: "#475569",
      gridVisible: true,
      roughness: 0.86,
      metalness: 0.0,
      wireframe: false
    }
  };

  const ATMOSPHERES = {
    daylight: { sky: "#8ecae6", top: "#2563eb", horizon: "#bae6fd", ambientIntensity: 0.38, hemiIntensity: 0.72, sunColor: "#fff7ed", sunIntensity: 1.05 },
    sunset: { sky: "#f59e7a", top: "#7c3aed", horizon: "#fdba74", ambientIntensity: 0.34, hemiIntensity: 0.68, sunColor: "#fed7aa", sunIntensity: 0.98 },
    midnight: { sky: "#0b1020", top: "#050814", horizon: "#1e1b4b", ambientIntensity: 0.28, hemiIntensity: 0.56, sunColor: "#93c5fd", sunIntensity: 0.75 },
    aurora: { sky: "#102a38", top: "#0f172a", horizon: "#2dd4bf", ambientIntensity: 0.32, hemiIntensity: 0.64, sunColor: "#a7f3d0", sunIntensity: 0.9 }
  };

  const CUSTOM_WIDGET_TEMPLATES = {
    synth: {
      title: "8-Pad Synth Mini-App",
      html: `<!DOCTYPE html>
<html><head><style>
body{margin:0;background:#0f172a;color:#e2e8f0;font-family:system-ui;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh}
h3{margin:0 0 12px;font-size:15px;color:#93c5fd}
.grid{display:grid;grid-template-columns:repeat(4,72px);gap:10px}
button{height:64px;border:none;border-radius:10px;background:#1e293b;color:#f8fafc;font-weight:700;cursor:pointer;border:1px solid #334155;transition:transform .08s,background .12s}
button:active{transform:scale(0.95);background:#38bdf8;color:#082f49}
</style></head><body>
<h3>Click Pads to Play Music in Your Space</h3>
<div class="grid" id="pads"></div>
<script>
const notes=[261.6,293.7,329.6,349.2,392.0,440.0,493.9,523.3];
const labels=["C4","D4","E4","F4","G4","A4","B4","C5"];
let ctx=null;
function play(freq){
  ctx=ctx||new (window.AudioContext||window.webkitAudioContext)();
  const o=ctx.createOscillator(), g=ctx.createGain();
  o.type="triangle"; o.frequency.value=freq;
  g.gain.setValueAtTime(0.25,ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+0.35);
  o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime+0.35);
}
const wrap=document.getElementById("pads");
notes.forEach((f,i)=>{const b=document.createElement("button");b.textContent=labels[i];b.onclick=()=>play(f);wrap.appendChild(b);});
</script></body></html>`
    },
    poll: {
      title: "Space Community Poll",
      html: `<!DOCTYPE html>
<html><head><style>
body{margin:0;background:#111827;color:#f1f5f9;font-family:system-ui;padding:24px}
h3{margin:0 0 14px}
.opt{display:flex;justify-content:space-between;align-items:center;background:#1f2937;border:1px solid #374151;border-radius:10px;padding:12px 14px;margin-bottom:10px;cursor:pointer}
.opt:hover{border-color:#60a5fa}
.bar{height:6px;background:#3b82f6;border-radius:99px;margin-top:6px;transition:width .25s}
</style></head><body>
<h3>What should we build next in this Space?</h3>
<div id="list"></div>
<script>
const opts=[{label:"Cozy Rooftop Cinema",votes:5},{label:"Multiplayer Arcade",votes:8},{label:"Community Art Gallery",votes:4}];
function render(){
  const total=opts.reduce((s,o)=>s+o.votes,0);
  const el=document.getElementById("list"); el.innerHTML="";
  opts.forEach(o=>{
    const pct=Math.round((o.votes/total)*100);
    const d=document.createElement("div"); d.className="opt";
    d.innerHTML='<div style="flex:1"><div>'+o.label+'</div><div class="bar" style="width:'+pct+'%"></div></div><strong style="margin-left:12px">'+pct+'% ('+o.votes+')</strong>';
    d.onclick=()=>{o.votes++;render();};
    el.appendChild(d);
  });
}
render();
</script></body></html>`
    },
    sketch: {
      title: "Pixel Doodle Board",
      html: `<!DOCTYPE html>
<html><head><style>
body{margin:0;background:#0f172a;color:#e2e8f0;font-family:system-ui;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:10px}
.tools{display:flex;gap:8px;align-items:center}
.board{display:grid;grid-template-columns:repeat(12,20px);gap:2px;background:#1e293b;padding:8px;border-radius:10px}
.cell{width:20px;height:20px;background:#0f172a;border-radius:3px;cursor:pointer}
button{padding:5px 10px;border-radius:6px;border:none;background:#334155;color:#fff;cursor:pointer}
</style></head><body>
<div class="tools">
  <span>Pick Color:</span>
  <input type="color" id="col" value="#38bdf8" />
  <button id="clr">Clear</button>
</div>
<div class="board" id="board"></div>
<script>
const board=document.getElementById("board"), col=document.getElementById("col");
let down=false; window.onmousedown=()=>down=true; window.onmouseup=()=>down=false;
for(let i=0;i<144;i++){
  const c=document.createElement("div"); c.className="cell";
  c.onmousedown=()=>{c.style.background=col.value;};
  c.onmouseover=()=>{if(down)c.style.background=col.value;};
  board.appendChild(c);
}
document.getElementById("clr").onclick=()=>document.querySelectorAll(".cell").forEach(c=>c.style.background="#0f172a");
</script></body></html>`
    }
  };

  function createInitialSpaces() {
    return {
      home: {
        id: "home",
        owner: "@you",
        title: "My Starter Space",
        description: "Your blank canvas. Ask Spark on the right to build rooms, widgets, and portals!",
        atmosphere: "daylight",
        objects: [
          { id: "obj-tree-1", type: "tree", label: "Starter Tree", x: -4.5, z: -3.5, rotation: 0, color: "#40916c" },
          { id: "obj-bench-1", type: "bench", label: "Welcome Bench", x: -1.5, z: -2.0, rotation: 0, color: "#bc6c25", interaction: "sit" },
          { id: "obj-lamp-1", type: "lamp", label: "Lantern Post", x: 3.5, z: -3.0, rotation: 0, color: "#ffd166", interaction: "glow", isLit: true }
        ]
      },
      "maya-garden": {
        id: "maya-garden",
        owner: "@maya",
        title: "@maya's Sky Garden",
        description: "A peaceful voxel garden with a live social wall and community guestbook.",
        atmosphere: "sunset",
        objects: [
          { id: "m-tree-1", type: "tree", label: "Blossom Tree", x: -5, z: -4, rotation: 0, color: "#f472b6" },
          { id: "m-tree-2", type: "tree", label: "Pine Tree", x: 5, z: -4, rotation: 0, color: "#34d399" },
          { id: "m-feed", type: "feed_wall", label: "@maya's Social Feed", x: 0, z: -4.5, rotation: 0, color: "#6c8cff" },
          { id: "m-guest", type: "guestbook", label: "Garden Guestbook", x: -3, z: 1.5, rotation: 0.4, color: "#fbbf24" },
          { id: "m-portal-home", type: "portal", label: "Portal to Your Space", targetSpaceId: "home", x: 4, z: 2, rotation: -0.4, color: "#34d399" }
        ]
      },
      "kai-arcade": {
        id: "kai-arcade",
        owner: "@kai",
        title: "@kai's Neon Arcade",
        description: "A cyber hangout featuring an interactive synth mini-app and live posts.",
        atmosphere: "midnight",
        objects: [
          { id: "k-arch", type: "arch", label: "Cyber Archway", x: 0, z: -5, rotation: 0, color: "#22d3ee" },
          { id: "k-feed", type: "feed_wall", label: "@kai's Feed Wall", x: -4.2, z: -2, rotation: 0.5, color: "#a855f7" },
          { id: "k-synth", type: "custom_widget", templateId: "synth", label: "8-Pad Synth Mini-App", x: 3.2, z: -1, rotation: -0.4, color: "#ec4899" },
          { id: "k-portal-home", type: "portal", label: "Portal to Your Space", targetSpaceId: "home", x: 4.5, z: 3, rotation: -0.5, color: "#22d3ee" }
        ]
      }
    };
  }

  const INITIAL_POSTS = [
    {
      id: "post-1",
      author: "@you",
      tag: "Build Log",
      text: "Just stepped into my first Cognify Space! Going to ask Spark to help me design a hangout.",
      likes: 3,
      createdAt: "Just now"
    },
    {
      id: "post-2",
      author: "@maya",
      tag: "Commons",
      text: "Added a pink blossom tree and a guestbook to my Sky Garden—come step through the portal!",
      likes: 7,
      createdAt: "12m ago"
    },
    {
      id: "post-3",
      author: "@kai",
      tag: "Vibe Check",
      text: "Dropped an 8-pad synth mini-app in my Neon Arcade. Anyone can jam on it inside 3D view.",
      likes: 5,
      createdAt: "34m ago"
    }
  ];

  const INITIAL_GUESTBOOK = {
    home: [
      { author: "@spark", text: "Welcome home! Tell me what you want to build and I'll place it right here." }
    ],
    "maya-garden": [
      { author: "@kai", text: "Love the sunset vibe in here!" }
    ],
    "kai-arcade": [
      { author: "@maya", text: "That synth pad is super fun." }
    ]
  };

  const DEFAULT_AVATAR = {
    name: "@you",
    variant: "auto",
    skinColor: "#f3c6a5",
    hairColor: "#1e1b4b",
    bodyColor: "#6c8cff",
    accentColor: "#34d399",
    hat: "headphones",
    halfVisor: false,
    scale: 1.0
  };

  const AVATAR_INTERACTIONS = [
    { id: "none", label: "None (Decor)" },
    { id: "sit", label: "Sit Here" },
    { id: "bounce", label: "Bounce Pad (Jump)" },
    { id: "glow", label: "Toggle Glow Light" },
    { id: "sound", label: "Play Musical Chime" },
    { id: "message", label: "Show Greeting Note" }
  ];

  const ITEM_ROLES = [
    { id: "none", label: "Standard Item" },
    { id: "engine", label: "Use as Engine (Supplies Power)" }
  ];

  const DRAG_PALETTE_ITEMS = [
    {
      key: "car_chassis",
      label: "Car Chassis",
      type: "custom_build",
      color: "#3b82f6",
      hasEngineMount: true,
      canDrive: true,
      mountOffset: [0, 0.72, 0.65],
      parts: [
        { shape: "box", pos: [0, 0.45, 0], size: [1.65, 0.44, 3.0], color: "#3b82f6", emissive: false },
        { shape: "box", pos: [0, 0.94, -0.58], size: [1.3, 0.52, 1.15], color: "#93c5fd", emissive: false },
        { shape: "box", pos: [-0.62, 0.72, 0.65], size: [0.22, 0.24, 1.15], color: "#1e293b", emissive: false },
        { shape: "box", pos: [0.62, 0.72, 0.65], size: [0.22, 0.24, 1.15], color: "#1e293b", emissive: false },
        { shape: "box", pos: [0, 0.66, 0.65], size: [1.02, 0.1, 0.95], color: "#334155", emissive: false },
        { shape: "cylinder", pos: [-0.88, 0.34, 0.9], size: [0.58, 0.28, 0.58], color: "#1e293b", emissive: false, rot: [0, 0, 90] },
        { shape: "cylinder", pos: [0.88, 0.34, 0.9], size: [0.58, 0.28, 0.58], color: "#1e293b", emissive: false, rot: [0, 0, 90] },
        { shape: "cylinder", pos: [-0.88, 0.34, -0.9], size: [0.58, 0.28, 0.58], color: "#1e293b", emissive: false, rot: [0, 0, 90] },
        { shape: "cylinder", pos: [0.88, 0.34, -0.9], size: [0.58, 0.28, 0.58], color: "#1e293b", emissive: false, rot: [0, 0, 90] },
        { shape: "box", pos: [-0.48, 0.48, 1.52], size: [0.26, 0.16, 0.1], color: "#fde047", emissive: true },
        { shape: "box", pos: [0.48, 0.48, 1.52], size: [0.26, 0.16, 0.1], color: "#fde047", emissive: true }
      ]
    },
    { key: "tree", label: "Tree", type: "tree", color: "#34d399" },
    { key: "couch", label: "Couch", type: "couch", color: "#6c8cff", interaction: "sit" },
    { key: "table", label: "Table", type: "table", color: "#d4a373" },
    { key: "lamp", label: "Lamp", type: "lamp", color: "#ffd166", interaction: "glow", isLit: true },
    {
      key: "bounce",
      label: "Bounce Pad",
      type: "custom_build",
      color: "#ec4899",
      interaction: "bounce",
      parts: [
        { shape: "cylinder", pos: [0, 0.16, 0], size: [1.7, 0.32, 1.7], color: "#1e293b", emissive: false },
        { shape: "cylinder", pos: [0, 0.36, 0], size: [1.3, 0.14, 1.3], color: "#ec4899", emissive: true },
        { shape: "torus", pos: [0, 0.45, 0], size: [1.5, 0.14, 1.5], color: "#22d3ee", emissive: true }
      ]
    },
    { key: "feed_wall", label: "Feed Wall", type: "feed_wall", color: "#6c8cff" },
    { key: "guestbook", label: "Guestbook", type: "guestbook", color: "#fbbf24" },
    { key: "portal", label: "Portal", type: "portal", targetSpaceId: "maya-garden", color: "#34d399" },
    {
      key: "button",
      label: "Button",
      type: "custom_build",
      color: "#ef4444",
      parts: [
        { shape: "cylinder", pos: [0, 0.5, 0], size: [0.85, 1.0, 0.85], color: "#334155", emissive: false },
        { shape: "cylinder", pos: [0, 1.08, 0], size: [0.55, 0.2, 0.55], color: "#ef4444", emissive: true }
      ]
    },
    {
      key: "door",
      label: "Door",
      type: "custom_build",
      color: "#94a3b8",
      parts: [
        { shape: "box", pos: [0, 1.5, 0], size: [1.8, 3.0, 0.24], color: "#475569", emissive: false },
        { shape: "box", pos: [0.65, 1.4, 0.16], size: [0.2, 0.25, 0.12], color: "#fbbf24", emissive: true }
      ]
    },
    {
      key: "ceiling_fan",
      label: "Ceiling Fan",
      type: "custom_build",
      color: "#38bdf8",
      vars: { active: false, spinSpeed: 0 },
      parts: [
        { shape: "cylinder", pos: [0, 0.55, 0], size: [0.22, 0.9, 0.22], color: "#334155", emissive: false },
        { shape: "cylinder", pos: [0, 0.96, 0], size: [0.52, 0.22, 0.52], color: "#38bdf8", emissive: true },
        { shape: "box", pos: [0, 0.98, 0], size: [2.3, 0.08, 0.32], color: "#e2e8f0", emissive: false },
        { shape: "box", pos: [0, 0.98, 0], size: [0.32, 0.08, 2.3], color: "#cbd5e1", emissive: false }
      ],
      logic: [
        {
          id: "fan-on",
          name: "Fan On (Spin)",
          enabled: true,
          trigger: { type: "interact" },
          condition: { type: "is_inactive" },
          actions: [
            { type: "set_var", targetId: "self", varName: "active", op: "set", value: true },
            { type: "rotate", targetId: "self", mode: "start_spin", speed: 0.14 },
            { type: "display_message", targetId: "self", text: "Fan spinning!" }
          ]
        },
        {
          id: "fan-off",
          name: "Fan Off (Stop)",
          enabled: true,
          trigger: { type: "interact" },
          condition: { type: "is_active" },
          actions: [
            { type: "set_var", targetId: "self", varName: "active", op: "set", value: false },
            { type: "rotate", targetId: "self", mode: "stop_spin" },
            { type: "display_message", targetId: "self", text: "Fan stopped." }
          ]
        }
      ]
    }
  ];

  function createLogicDemoPack(demoKey, idSuffix) {
    const s = idSuffix || Math.random().toString(36).slice(2, 6);

    if (demoKey === "connected") {
      const btnId = "demo-btn-" + s;
      const doorId = "demo-door-" + s;
      const lightId = "demo-light-" + s;
      return {
        title: "Demo A: Connected Objects",
        summary: "Press the Control Button (click or E) to open the Door and turn on the Light. Press it again to close the Door and turn off the Light.",
        objects: [
          {
            id: btnId,
            type: "custom_build",
            label: "Control Button",
            x: -2.2,
            y: 0,
            z: 0.8,
            rotation: 0,
            color: "#ef4444",
            vars: { active: false },
            parts: [
              { shape: "cylinder", pos: [0, 0.5, 0], size: [0.9, 1.0, 0.9], color: "#334155", emissive: false },
              { shape: "cylinder", pos: [0, 1.08, 0], size: [0.6, 0.22, 0.6], color: "#ef4444", emissive: true }
            ],
            logic: [
              {
                id: "r-btn-on-" + s,
                name: "Activate Door & Light",
                enabled: true,
                trigger: { type: "interact" },
                condition: { type: "is_inactive" },
                actions: [
                  { type: "set_var", targetId: "self", varName: "active", op: "set", value: true },
                  { type: "color", targetId: "self", color: "#34d399" },
                  { type: "send_signal", targetId: doorId, signalName: "open" },
                  { type: "send_signal", targetId: lightId, signalName: "light_on" },
                  { type: "play_sound", targetId: "self", sound: "click" },
                  { type: "display_message", targetId: "self", text: "Button ON: Door opened & Light illuminated!" }
                ]
              },
              {
                id: "r-btn-off-" + s,
                name: "Deactivate Door & Light",
                enabled: true,
                trigger: { type: "interact" },
                condition: { type: "is_active" },
                actions: [
                  { type: "set_var", targetId: "self", varName: "active", op: "set", value: false },
                  { type: "color", targetId: "self", color: "#ef4444" },
                  { type: "send_signal", targetId: doorId, signalName: "close" },
                  { type: "send_signal", targetId: lightId, signalName: "light_off" },
                  { type: "play_sound", targetId: "self", sound: "click" },
                  { type: "display_message", targetId: "self", text: "Button OFF: Door closed & Light turned off!" }
                ]
              }
            ]
          },
          {
            id: doorId,
            type: "custom_build",
            label: "Smart Door",
            x: 0.4,
            y: 0,
            z: -2.4,
            rotation: 0,
            color: "#64748b",
            vars: { active: false },
            parts: [
              { shape: "box", pos: [0, 1.5, 0], size: [1.9, 3.0, 0.26], color: "#475569", emissive: false },
              { shape: "box", pos: [0.68, 1.4, 0.16], size: [0.22, 0.28, 0.12], color: "#fbbf24", emissive: true }
            ],
            logic: [
              {
                id: "r-door-open-" + s,
                name: "Open on Signal",
                enabled: true,
                trigger: { type: "signal", signalName: "open" },
                condition: { type: "none" },
                actions: [
                  { type: "move", targetId: "self", mode: "absolute", x: 2.1, y: 0, z: -2.4 },
                  { type: "rotate", targetId: "self", mode: "set", deg: 85 },
                  { type: "set_var", targetId: "self", varName: "active", op: "set", value: true }
                ]
              },
              {
                id: "r-door-close-" + s,
                name: "Close on Signal",
                enabled: true,
                trigger: { type: "signal", signalName: "close" },
                condition: { type: "none" },
                actions: [
                  { type: "move", targetId: "self", mode: "absolute", x: 0.4, y: 0, z: -2.4 },
                  { type: "rotate", targetId: "self", mode: "set", deg: 0 },
                  { type: "set_var", targetId: "self", varName: "active", op: "set", value: false }
                ]
              }
            ]
          },
          {
            id: lightId,
            type: "lamp",
            label: "Doorway Light",
            x: 3.0,
            y: 0,
            z: -2.0,
            rotation: 0,
            color: "#fde047",
            isLit: false,
            vars: { active: false },
            logic: [
              {
                id: "r-light-on-" + s,
                name: "Turn Light On",
                enabled: true,
                trigger: { type: "signal", signalName: "light_on" },
                condition: { type: "none" },
                actions: [{ type: "toggle_light", targetId: "self", mode: "on" }]
              },
              {
                id: "r-light-off-" + s,
                name: "Turn Light Off",
                enabled: true,
                trigger: { type: "signal", signalName: "light_off" },
                condition: { type: "none" },
                actions: [{ type: "toggle_light", targetId: "self", mode: "off" }]
              }
            ]
          }
        ]
      };
    }

    if (demoKey === "proximity") {
      const sensorId = "demo-sensor-" + s;
      const lightId = "demo-proxlight-" + s;
      return {
        title: "Demo B: Automated Environment",
        summary: "Walk your Avatar near the Proximity Sensor Pad (WASD) to turn the Hallway Light ON automatically, then walk away to turn it OFF.",
        objects: [
          {
            id: sensorId,
            type: "custom_build",
            label: "Proximity Sensor Pad",
            x: 0,
            y: 0,
            z: -0.5,
            rotation: 0,
            proximityRadius: 3.4,
            color: "#64748b",
            vars: { active: false },
            parts: [
              { shape: "cylinder", pos: [0, 0.14, 0], size: [2.2, 0.28, 2.2], color: "#1e293b", emissive: false },
              { shape: "cylinder", pos: [0, 0.3, 0], size: [1.6, 0.12, 1.6], color: "#64748b", emissive: true }
            ],
            logic: [
              {
                id: "r-prox-enter-" + s,
                name: "Detect Avatar Enter",
                enabled: true,
                trigger: { type: "proximity_enter" },
                condition: { type: "none" },
                actions: [
                  { type: "color", targetId: "self", color: "#34d399" },
                  { type: "send_signal", targetId: lightId, signalName: "area_enter" },
                  { type: "display_message", targetId: "self", text: "Entered sensor area — Light ON!" }
                ]
              },
              {
                id: "r-prox-exit-" + s,
                name: "Detect Avatar Exit",
                enabled: true,
                trigger: { type: "proximity_exit" },
                condition: { type: "none" },
                actions: [
                  { type: "color", targetId: "self", color: "#64748b" },
                  { type: "send_signal", targetId: lightId, signalName: "area_exit" },
                  { type: "display_message", targetId: "self", text: "Left sensor area — Light OFF!" }
                ]
              }
            ]
          },
          {
            id: lightId,
            type: "lamp",
            label: "Auto Sensor Light",
            x: 2.6,
            y: 0,
            z: -1.8,
            rotation: 0,
            color: "#38bdf8",
            isLit: false,
            vars: { active: false },
            logic: [
              {
                id: "r-pl-on-" + s,
                name: "Light On When Nearby",
                enabled: true,
                trigger: { type: "signal", signalName: "area_enter" },
                condition: { type: "none" },
                actions: [{ type: "toggle_light", targetId: "self", mode: "on" }]
              },
              {
                id: "r-pl-off-" + s,
                name: "Light Off When Away",
                enabled: true,
                trigger: { type: "signal", signalName: "area_exit" },
                condition: { type: "none" },
                actions: [{ type: "toggle_light", targetId: "self", mode: "off" }]
              }
            ]
          }
        ]
      };
    }

    // Demo C: Custom Machine (Switch + Rotating Sculpture)
    const switchId = "demo-switch-" + s;
    const rotorId = "demo-rotor-" + s;
    return {
      title: "Demo C: Custom Machine",
      summary: "Activate the Machine Switch (click or E) to start the Kinetic Rotor spinning. Deactivate it to stop rotation.",
      objects: [
        {
          id: switchId,
          type: "custom_build",
          label: "Machine Switch",
          x: -2.2,
          y: 0,
          z: 0.6,
          rotation: 0,
          color: "#f59e0b",
          vars: { active: false },
          parts: [
            { shape: "box", pos: [0, 0.5, 0], size: [0.9, 1.0, 0.9], color: "#334155", emissive: false },
            { shape: "box", pos: [0, 1.15, 0], size: [0.35, 0.45, 0.35], color: "#f59e0b", emissive: true }
          ],
          logic: [
            {
              id: "r-sw-on-" + s,
              name: "Start Machine",
              enabled: true,
              trigger: { type: "interact" },
              condition: { type: "is_inactive" },
              actions: [
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: true },
                { type: "color", targetId: "self", color: "#22d3ee" },
                { type: "send_signal", targetId: rotorId, signalName: "start_spin" },
                { type: "play_sound", targetId: "self", sound: "chime" },
                { type: "display_message", targetId: "self", text: "Machine Switch ON: Rotation started!" }
              ]
            },
            {
              id: "r-sw-off-" + s,
              name: "Stop Machine",
              enabled: true,
              trigger: { type: "interact" },
              condition: { type: "is_active" },
              actions: [
                { type: "set_var", targetId: "self", varName: "active", op: "set", value: false },
                { type: "color", targetId: "self", color: "#f59e0b" },
                { type: "send_signal", targetId: rotorId, signalName: "stop_spin" },
                { type: "play_sound", targetId: "self", sound: "click" },
                { type: "display_message", targetId: "self", text: "Machine Switch OFF: Rotation stopped!" }
              ]
            }
          ]
        },
        {
          id: rotorId,
          type: "custom_build",
          label: "Kinetic Rotor",
          x: 1.5,
          y: 0,
          z: -1.4,
          rotation: 0,
          color: "#a855f7",
          vars: { active: true, spinSpeed: 0 },
          parts: [
            { shape: "cylinder", pos: [0, 0.7, 0], size: [0.6, 1.4, 0.6], color: "#334155", emissive: false },
            { shape: "box", pos: [0, 1.7, 0], size: [2.6, 0.35, 0.45], color: "#a855f7", emissive: true },
            { shape: "box", pos: [0, 1.7, 0], size: [0.45, 0.35, 2.6], color: "#22d3ee", emissive: true },
            { shape: "sphere", pos: [0, 2.1, 0], size: [0.55, 0.55, 0.55], color: "#fde047", emissive: true }
          ],
          logic: [
            {
              id: "r-rot-start-" + s,
              name: "Begin Rotation",
              enabled: true,
              trigger: { type: "signal", signalName: "start_spin" },
              condition: { type: "none" },
              actions: [{ type: "rotate", targetId: "self", mode: "start_spin", speed: 0.05 }]
            },
            {
              id: "r-rot-stop-" + s,
              name: "Halt Rotation",
              enabled: true,
              trigger: { type: "signal", signalName: "stop_spin" },
              condition: { type: "none" },
              actions: [{ type: "rotate", targetId: "self", mode: "stop_spin" }]
            }
          ]
        }
      ]
    };
  }

  return {
    GRAPHIC_STYLES,
    ATMOSPHERES,
    CUSTOM_WIDGET_TEMPLATES,
    DEFAULT_AVATAR,
    AVATAR_INTERACTIONS,
    ITEM_ROLES,
    DRAG_PALETTE_ITEMS,
    createLogicDemoPack,
    createInitialSpaces,
    INITIAL_POSTS,
    INITIAL_GUESTBOOK
  };
})();
