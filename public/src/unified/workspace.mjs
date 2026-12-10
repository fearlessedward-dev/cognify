import {artifact, LIMITS, placement, revision} from '../phase10a/contract.mjs';
import {prepareFrame} from '../phase10a/render.mjs';
import {compileCandidate} from '../phase10b/editor-compile.mjs';
import {openEditor} from '../phase10b/editor.mjs';
import {manipulate, newPlacement, sameComposition} from '../phase10b/placements.mjs';
import {loadGarden} from './garden.mjs';
async function hash(raw) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
}

const commons = 'unified-home';
const empty = () => ({v:1, assets:[], rows:[]});
const maxStoredChars = 2_000_000;
export const storageKey = owner => owner === null
  ? 'cognify-unified:v1:guest'
  : 'cognify-unified:v1:owner:' + encodeURIComponent(owner);

export function readWorkspace(raw, owner) {
  if (raw === null) return empty();
  if (raw.length > maxStoredChars) throw new Error('Workspace exceeds local storage limits.');
  const doc = JSON.parse(raw);
  if (doc.v !== 1 || !Array.isArray(doc.assets) || !Array.isArray(doc.rows)
    || doc.rows.length > LIMITS.placements) throw new Error('Invalid local workspace.');
  const ids = new Set();
  for (const entry of doc.assets) {
    const descriptor = revision(entry.descriptor);
    if (descriptor.owner !== owner || ids.has(descriptor.id)) throw new Error('Invalid local revision.');
    ids.add(descriptor.id);
    artifact('source', entry.source);
    const compiled = artifact('compiled', entry.compiled).value;
    if (compiled.sourceLeaves !== descriptor.sourceLeaves) throw new Error('Invalid local leaf estimate.');
  }
  const placed = new Set();
  let leaves = 0;
  for (const input of doc.rows) {
    const row = placement(input);
    const asset = doc.assets.find(entry => entry.descriptor.asset === row.asset && entry.descriptor.id === row.revision);
    if (!asset || row.commons !== commons || placed.has(row.id)) throw new Error('Invalid local placement.');
    placed.add(row.id);
    leaves += asset.descriptor.sourceLeaves;
  }
  if (leaves > LIMITS.scene) throw new Error('This Commons is out of construction space.');
  return doc;
}

export function createWorkspace({controller, scope, openLegacy, garden=false, economy=false}) {
  const panel = document.createElement('dialog');
  panel.className = 'unified-workspace';
  panel.innerHTML = `
    <h2>Craft</h2>
    <p>${garden ? 'Select a piece of the garden to edit it, or make an object of your own.' : 'Make a creation or place the slatted chair from the Garden Workshop.'}</p>
    <p>Native creations save in this browser for this account. Legacy publishing covers legacy objects.</p>
    <label>Object in your Commons <select data-rows></select></label>
    <div>
      <button data-action="sample">Place slatted chair</button>
      <button data-action="new">Create object</button>
      <button data-row data-action="edit">Edit selected</button>
      <button data-row data-action="restore">Restore previous version</button>
    </div>
    <label>Saved creations <select data-library></select></label>
    <button data-action="reuse">Place saved creation</button>
    <div>
      <button data-row data-action="left">Move left</button><button data-row data-action="right">Move right</button>
      <button data-row data-action="forward">Move forward</button><button data-row data-action="back">Move back</button>
      <button data-row data-action="rotate">Rotate</button><button data-row data-action="duplicate">Duplicate</button>
      <button data-row data-action="remove">Remove placement</button>
      <button data-action="undo">Undo</button><button data-action="redo">Redo</button>
    </div>
    <p data-status role="status"></p>
    <button data-action="legacy">Legacy Craft</button><button data-action="close">Close</button>`;
  document.body.append(panel);
  const list = panel.querySelector('[data-rows]');
  const library = panel.querySelector('[data-library]');
  const notice = value => { panel.querySelector('[data-status]').textContent = value; };
  let key, owner, signal, frame, detach, outline, editor, selected, busy, doc, loadError;
  let undo = [], redo = [];
  let abort = new AbortController();
  const find = (row, state = doc) => state?.assets.find(entry =>
    entry.descriptor.asset === row?.asset && entry.descriptor.id === row?.revision);
  function release() {
    detach?.();
    detach = null;
    frame?.dispose();
  }
  function reflect() {
    list.replaceChildren(new Option('Choose an object', ''), ...(doc?.rows ?? []).map((row, index) =>
      new Option(find(row).descriptor.title + ' · ' + (index + 1), row.id)));
    list.value = selected ?? '';
    const librarySelection = library.value;
    const latest = new Map((doc?.assets ?? []).map(entry => [entry.descriptor.asset,entry.descriptor]));
    library.replaceChildren(...[...latest.values()].map(descriptor=>new Option(descriptor.title,descriptor.id)));
    if ([...library.options].some(option=>option.value===librarySelection)) library.value = librarySelection;
    const row = doc?.rows.find(item => item.id === selected);
    outline?.removeFromParent();
    const target = frame?.stage.children.find(child => child.name === row?.id);
    if (target && panel.open) {
      if (!outline) outline = new window.THREE.BoxHelper(target,0xeeb553);
      outline.setFromObject(target);
      frame.stage.parent?.add(outline);
    }
    const parent = find(row)?.descriptor.parent;
    for (const button of panel.querySelectorAll('[data-action]')) {
      const action = button.dataset.action;
      button.disabled = !['legacy', 'close'].includes(action) && (busy || !doc ||
        (button.hasAttribute('data-row') && !row) || (action === 'restore' && !parent) ||
        (action === 'reuse' && !library.value) || (action === 'undo' && !undo.length) || (action === 'redo' && !redo.length));
    }
  }
  async function draw(next, request, persist) {
    request.throwIfAborted();
    const raw = JSON.stringify(next);
    readWorkspace(raw, owner);
    const reuse = frame && sameComposition(doc.rows, next.rows);
    const staged = reuse ? null : await prepareFrame({
      T:window.THREE, entries:next.rows, quality:economy ? 'low' : 'standard', signal:request, budget:LIMITS.scene,
      commons, maxTexture:controller.fixture.metrics().maxTextureSize,
      resolve:async row => {
        const {descriptor, compiled} = find(row,next);
        const digest = await hash(compiled);
        if (digest !== descriptor.refs.compiled) throw new Error('Stored geometry failed verification.');
        return {descriptor,raw:compiled,hash:digest};
      }
    });
    try {
      request.throwIfAborted();
      if (staged?.metrics.placeholders) throw new Error('A native object could not be rendered.');
      if (persist) {
        if (localStorage.getItem(key) !== persist.previous) throw new Error('This space changed in another tab. Reload before saving.');
        localStorage.setItem(key,raw);
        persist.previous = raw;
      }
    } catch (error) {
      staged?.dispose();
      throw error;
    }
    if (staged) {
      release();
      frame = staged;
      detach = controller.fixture.mountNative(frame.stage);
    } else frame.transform(next.rows);
    doc = next;
    if (garden) {
      const metrics = frame.metrics;
      panel.dataset.gardenLeaves = metrics.sourceLeaves;
      panel.dataset.gardenGeometryBytes = metrics.geometryBytes;
      panel.dataset.gardenTextures = metrics.textureBytes;
      panel.dataset.gardenPlacements = next.rows.length;
    }
  }
  let stored;
  async function run(job) {
    if (!doc || busy || !key) return;
    const request = signal;
    busy = true;
    reflect();
    try { await job(request); }
    catch (error) { if (!request.aborted) notice(error.message); }
    finally { if (!request.aborted) { busy = false; reflect(); } }
  }
  async function commit(next, request) {
    const previous = doc;
    await draw(next, request, stored);
    undo = [...undo.slice(-5), previous];
    redo = [];
    notice('Saved in this browser.');
  }

  function sync() {
    const context = scope();
    const nextKey = context.home && context.world
      ? storageKey(context.owner) + (garden ? ':garden' : '')
      : null;
    if (key === nextKey) return;
    abort.abort();
    abort = new AbortController();
    signal = abort.signal;
    editor?.close();
    panel.close();
    outline?.removeFromParent();
    outline?.geometry.dispose();
    outline?.material.dispose();
    outline = null;
    release();
    frame = editor = doc = selected = null;
    delete panel.dataset.gardenPlacements;
    key = nextKey;
    owner = context.owner === null ? 'guest' : 'owner-local';
    busy = false;
    undo = [];
    redo = [];
    loadError = '';
    notice('');
    if (!key) return;
    try {
      stored = {previous:localStorage.getItem(key)};
      const initial = readWorkspace(stored.previous, owner);
      doc = empty();
      if (garden || initial.rows.length || initial.assets.length) {
        run(async request => {
          try {
            const next = garden && stored.previous === null
              ? await loadGarden({commons,owner,signal:request})
              : initial;
            await draw(next,request);
          }
          catch (error) { if (!request.aborted) { doc = null; loadError = error.message; } throw error; }
        });
      }
    } catch (error) { loadError = error.message; notice(loadError); }
    reflect();
  }

  async function saveCandidate(candidate, row, request) {
    const previous = find(row)?.descriptor;
    const descriptor = revision({
      v:1, asset:previous?.asset ?? 'asset-' + crypto.randomUUID(), id:'revision-' + crypto.randomUUID(),
      parent:previous?.id ?? null, owner, visibility:'private', title:candidate.name,
      family:'micro-voxel', createdAt:Date.now(), sourceLeaves:JSON.parse(candidate.compiled).sourceLeaves,
      refs:{source:await hash(candidate.source),compiled:await hash(candidate.compiled)}
    });
    request.throwIfAborted();
    const target = row
      ? placement({...row,revision:descriptor.id,generation:row.generation+1})
      : newPlacement(commons,descriptor,doc.rows);
    const rows = row ? doc.rows.map(item => item.id === row.id ? target : item) : [...doc.rows,target];
    await commit({...doc,assets:[...doc.assets,{descriptor,source:candidate.source,compiled:candidate.compiled}],rows},request);
    selected = target.id;
  }
  panel.addEventListener('close', () => outline?.removeFromParent());
  list.onchange = () => { selected = list.value; reflect(); };
  panel.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'close' || action === 'legacy') {
      panel.close();
      if (action === 'legacy') openLegacy();
      return;
    }
    run(async request => {
      const row = doc.rows.find(item => item.id === selected);
      if (action === 'new' || action === 'edit') {
        const entry = action === 'edit' ? find(row) : null;
        if (entry && await hash(entry.source) !== entry.descriptor.refs.source) throw new Error('Stored source failed verification.');
        request.throwIfAborted();
        panel.close();
        editor?.close();
        editor = openEditor({nativeTools:true,source:entry?.source,name:entry?.descriptor.title,onSave:async (candidate, options) => {
          const saveSignal = AbortSignal.any([request,options.signal]);
          saveSignal.throwIfAborted();
          await saveCandidate(candidate,entry ? row : null,saveSignal);
        }});
      } else if (action === 'sample') {
        const response = await fetch(new URL('./slatted-chair.json',import.meta.url),{signal:request});
        if (!response.ok) throw new Error('The sample could not be loaded.');
        const source = await response.text();
        const sampleHash = await hash(source);
        const existing = doc.assets.find(entry => entry.descriptor.refs.source === sampleHash);
        if (existing) {
          const instance = newPlacement(commons,existing.descriptor,doc.rows);
          await commit({...doc,rows:[...doc.rows,instance]},request);
          selected = instance.id;
        } else {
          await saveCandidate({...await compileCandidate(source),name:'Slatted chair'},null,request);
        }
      } else if (action === 'reuse') {
        const entry = doc.assets.find(item=>item.descriptor.id===library.value);
        if (!entry) return;
        const instance = newPlacement(commons,entry.descriptor,doc.rows);
        await commit({...doc,rows:[...doc.rows,instance]},request);
        selected = instance.id;
      } else if (action === 'undo' || action === 'redo') {
        const from = action === 'undo' ? undo : redo;
        const to = action === 'undo' ? redo : undo;
        const previous = doc;
        await draw(from.at(-1),request,stored);
        from.pop();
        to.push(previous);
        notice('Saved in this browser.');
      } else if (action === 'restore') {
        const target = placement({...row,revision:find(row).descriptor.parent,generation:row.generation+1});
        await commit({...doc,rows:doc.rows.map(item => item.id === row.id ? target : item)},request);
      } else {
        await commit({...doc,rows:manipulate(doc.rows,selected,action)},request);
      }
    });
  });
  return {
    sync,
    select(id) {
      if (!doc?.rows.some(row => row.id === id) || busy) return;
      selected = id;
      this.open();
    },
    open() {
      sync();
      if (!key) return false;
      if (loadError) notice(loadError);
      if (!panel.open) panel.showModal();
      reflect();
      return true;
    }
  };
}
