import {TYPES,STARTERS,profile,publicProfile,safeUrl,embedUrl,storageKey} from './model.mjs';

function element(tag, text, className) {
  const node=document.createElement(tag);
  if (text) node.textContent=text;
  if (className) node.className=className;
  return node;
}
function button(label, action) {
  const node=element('button',label,'profile-button');
  node.type='button';
  node.onclick=action;
  return node;
}
function link(label,url) {
  const node=element('a',label);
  node.href=url;
  node.target='_blank';
  node.rel='noopener noreferrer';
  return node;
}
function image(src,alt) {
  const node=element('img');
  node.alt=alt;
  node.loading='lazy';
  node.referrerPolicy='no-referrer';
  node.src=src;
  return node;
}
function ink(hex) {
  const rgb=hex.slice(1).match(/../g).map(pair=>parseInt(pair,16)/255)
    .map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);
  return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.179 ? '#090f14' : '#ffffff';
}
const pair = value => value.split(/\s*\|\s*/,2);

export function mountProfiles({root,scope,visit,activity,openGuestbook,openSpark}) {
  const dialog=element('dialog',null,'profile-editor');
  dialog.setAttribute('aria-label','Profile editor');
  document.body.append(dialog);
  const status=element('div',null,'profile-status');
  status.setAttribute('role','status');
  const shell=element('div',null,'profile-shell');
  root.append(shell);
  let account, key, draft, selected='observatory', foreign, foreignId, preview=false, editTab='Profile', chosenWidget, undo=[], failedRead=false, pending=0;
  let session=new AbortController();
  let browseOpen=false;
  function setStatus(message) {status.textContent=message;}
  function sync() {
    const id=scope().id;
    if (key===storageKey(id)) return;
    session.abort();
    session=new AbortController();
    account=id;
    key=storageKey(id);
    pending++;
    dialog.close();
    preview=false;
    selected='observatory';
    foreign=foreignId=null;
    undo=[];
    setStatus('');
    failedRead=false;
    try {
      const raw=localStorage.getItem(key);
      draft=raw ? profile(JSON.parse(raw)) : null;
    } catch {
      draft=null;
      failedRead=true;
      setStatus('This browser’s saved profile could not be opened.');
    }
    render();
  }
  function change(value) {
    undo=[...undo.slice(-19),draft];
    draft=profile(value);
  }
  function persist() {
    try {
      if(failedRead) throw Error('The unreadable saved profile was kept. Clear it in browser settings before replacing it.');
      localStorage.setItem(key,JSON.stringify(draft));
      setStatus('Saved on this browser.');
    } catch(error) {
      setStatus(error.message || 'This browser could not save the profile.');
    }
  }
  async function request(path,method='GET',value) {
    const response=await fetch('/api/portal/profiles/'+encodeURIComponent(path),{
      method,signal:session.signal,credentials:'same-origin',cache:'no-store',
      ...(value?{headers:{'Content-Type':'application/json'},body:JSON.stringify(value)}:{})
    });
    const data=await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(data.error || 'Hosted profiles are unavailable.');
    return data;
  }
  function showStarter(id) {
    pending++;
    foreign=foreignId=null;
    selected=id;
    browseOpen=false;
    preview=false;
    setStatus('');
    render();
  }
  function widgetView(widget, owner, example) {
    const card=element('section',null,'profile-widget'+(widget.size==='wide'?' wide':''));
    if(widget.surface) {
      card.style.setProperty('--widget-surface',widget.surface);
      card.style.setProperty('--widget-ink',ink(widget.surface));
    }
    if(widget.border==='plain') card.style.borderColor='transparent';
    card.append(element('div',TYPES[widget.type],'profile-widget-kind'),element('h2',widget.title));
    if(widget.body) card.append(element('p',widget.body));
    if(widget.type==='gallery') {
      const gallery=element('div',null,'profile-gallery');
      for(const item of widget.items) {
        const [caption,raw]=pair(item);
        const src=safeUrl(raw || caption,true);
        if(!src) continue;
        const figure=element('figure');
        figure.append(image(src,raw?caption:'Profile photo'));
        if(raw) figure.append(element('figcaption',caption));
        gallery.append(figure);
      }
      card.append(gallery);
    }
    if(widget.type==='interests') {
      const chips=element('ul',null,'profile-chips');
      for(const item of widget.items) chips.append(element('li',item));
      card.append(chips);
    }
    if(widget.type==='links') {
      const list=element('ul',null,'profile-links');
      for(const item of widget.items) {
        const [label,value]=pair(item), url=safeUrl(value || label);
        if(url) { const li=element('li'); li.append(link(value?label:url,url)); list.append(li); }
      }
      card.append(list);
    }
    if(widget.type==='media') {
      for(const item of widget.items) {
        const src=embedUrl(item);
        if(!src) continue;
        const load=button(src.includes('spotify')?'Load Spotify player':'Load YouTube video',()=>{
          const frame=element('iframe');
          frame.title=widget.title;
          frame.src=src;
          frame.referrerPolicy='no-referrer';
          frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
          frame.allow='encrypted-media; fullscreen';
          load.replaceWith(frame);
        });
        card.append(load);
      }
    }
    if(widget.type==='poll') {
      const voteKey='cognify-vote:'+key+':'+(owner||example||'local')+':'+widget.id;
      const choices=element('div',null,'profile-chips');
      let answer;
      try {answer=localStorage.getItem(voteKey);} catch {}
      for(const item of widget.items) {
        const option=button(item,()=>{
          try {localStorage.setItem(voteKey,item);} catch {}
          for(const sibling of choices.children) sibling.setAttribute('aria-pressed',String(sibling===option));
        });
        option.setAttribute('aria-pressed',String(item===answer));
        choices.append(option);
      }
      card.append(choices,element('small','Votes stay on this browser.'));
    }
    if(widget.type==='activity') {
      const posts=activity(owner);
      if (!posts.length) card.append(element('small','No recent posts to show.'));
      for (const post of posts.slice(0,3)) card.append(element('p',post.text,'profile-activity'));
    }
    if(widget.type==='commons' || widget.type==='guestbook') {
      if (example && widget.type==='commons') {
        const gardenUrl=new URL(location.href);
        gardenUrl.searchParams.delete('profile');
        gardenUrl.searchParams.set('unified','1');
        gardenUrl.searchParams.set('garden','1');
        gardenUrl.searchParams.set('view','world');
        const entry=element('a','Explore Garden Commons','profile-button');
        entry.href=gardenUrl.href;
        card.append(entry);
      } else if (!example || widget.type==='guestbook') {
        card.append(button(widget.type==='guestbook'?'Open Commons guestbook':'Visit Commons',async()=>{
          const entered=await visit(owner);
          if(entered && widget.type==='guestbook') openGuestbook();
          else if(!entered) setStatus('This creator has no available Commons.');
        }));
      }
    }
    if(widget.type==='creations') {
      for(const item of widget.items) {
        const [label,value]=pair(item), url=safeUrl(value || label);
        if(url) card.append(link(value?label:url,url));
      }
      if(example==='workshop') {
        const gardenUrl=new URL(location.href);
        gardenUrl.search='?unified=1&garden=1&view=world';
        const entry=element('a','See the editable Garden collection','profile-button');
        entry.href=gardenUrl.href;
        card.append(entry);
      }
    }
    if(widget.type==='spark' && !foreign) card.append(button('Open Spark',openSpark));
    return card;
  }
  function render() {
    const example=selected==='mine'?null:selected;
    const current=foreign || (example?STARTERS[example]:draft);
    const display=current && (preview ? {...current,widgets:current.visibility==='public'
      ? current.widgets.filter(widget=>widget.visibility==='public') : []} : current);
    shell.replaceChildren();
    const rail=element('aside',null,'profile-rail');
    rail.classList.toggle('is-expanded',browseOpen);
    const browse=button('Browse profiles',()=>{
      browseOpen=!browseOpen;
      rail.classList.toggle('is-expanded',browseOpen);
      browse.setAttribute('aria-expanded',String(browseOpen));
    });
    browse.classList.add('profile-browse');
    browse.setAttribute('aria-expanded',String(browseOpen));
    rail.append(browse);
    rail.append(element('p','PROFILE STUDIO','profile-eyebrow'),element('h2','Make it yours'));
    rail.append(element('p','Choose a starting point or build your profile one widget at a time.','profile-rail-description'));
    for (const [id,value] of Object.entries(STARTERS)) {
      const choice=button(value.name,()=>showStarter(id));
      choice.setAttribute('aria-pressed',String(selected===id&&!foreign));
      choice.style.setProperty('--swatch',value.accent);
      rail.append(choice);
    }
    rail.append(button(draft?'My profile':'Start blank',()=>{
      showStarter('mine');
      if(!draft) {change(profile({name:scope().handle || 'My profile'}));render();}
      openEditor();
    }));
    const discover=element('form',null,'profile-discover');
    const label=element('label','Open a published profile');
    const search=element('input');search.placeholder='Profile link or ID';search.required=true;
    label.append(search);
    const submit=element('button','Open','profile-button');submit.type='submit';
    discover.append(label,submit);
    discover.onsubmit=event=>{
      event.preventDefault();
      let id=search.value.trim();
      try {id=new URL(id).searchParams.get('profile') || id;} catch {}
      openPublic(id);
    };
    rail.append(discover);
    const main=element('div',null,'profile-content');
    const toolbar=element('div',null,'profile-toolbar');
    toolbar.append(element('div',foreign?'Shared profile':example?'Starter profile':'My profile','profile-eyebrow'));
    if(!foreign && example) toolbar.append(button('Customize this starter',()=>{
      change(structuredClone(STARTERS[example]));
      selected='mine';
      render();
      openEditor();
    }));
    if(!example && !foreign && draft) {
      toolbar.append(button(preview?'Back to profile':'Visitor preview',()=>{preview=!preview;render();}));
      toolbar.append(button('Edit profile',openEditor));
    }
    main.append(toolbar,status);
    if(foreignId && !foreign) {shell.append(rail,main);return;}
    if (!display) {shell.append(rail,main);return;}
    const board=element('article',null,'profile-board');
    for(const [key,value] of Object.entries({
      bg:display.background,card:display.surface,accent:display.accent,pageInk:ink(display.background),cardInk:ink(display.surface)
    })) board.style.setProperty('--'+key,value);
    board.dataset.font=display.font;
    board.dataset.spacing=display.spacing;
    if(display.image) board.style.backgroundImage='linear-gradient(var(--bg),transparent),url('+JSON.stringify(display.image)+')';
    const hero=element('header',null,'profile-hero');
    if(display.banner) {
      const banner=image(display.banner,'');
      banner.loading='eager';
      hero.append(banner);
    }
    const intro=element('div',null,'profile-intro');
    if(display.avatar) intro.append(image(display.avatar,'Profile picture'));
    const heading=element('div');
    heading.append(element('h1',display.name),element('p',display.bio));
    intro.append(heading);
    hero.append(intro);
    board.append(hero);
    const grid=element('div',null,'profile-grid');
    grid.dataset.layout=display.layout;
    const report=preview&&draft.visibility==='private'?'This profile is private. Visitors cannot open it.':
      display.widgets.length?'':'Add a widget to get started.';
    if(report) grid.append(element('p',report,'profile-empty'));
    else for (const widget of display.widgets) grid.append(widgetView(widget,foreignId || account,example));
    board.append(grid);
    main.append(board);
    shell.append(rail,main);
  }

  async function openPublic(id) {
    if(!/^[a-zA-Z0-9_-]{1,96}$/.test(id) || id==='mine') {setStatus('Enter a valid profile ID or link.');return;}
    const turn=++pending;
    foreign=null;
    browseOpen=false;
    foreignId=id;
    setStatus('Opening profile…');
    render();
    try {
      const result=await request(id);
      if(turn!==pending) return;
      foreign=publicProfile(result.profile);
      setStatus(foreign?'':'This profile is unavailable.');
      render();
    } catch(error) {
      if(turn===pending) setStatus(error.message);
    }
  }

  function openEditor() {
    editTab='Profile';
    chosenWidget=draft.widgets[0]?.id;
    renderEditor();
    if(!dialog.open) dialog.showModal();
  }
  function input(name,label,value,options={}) {
    const field=element('label',label);
    const control=element(options.items?'select':options.multiline?'textarea':'input');
    control.name=name;
    if(options.items) for(const [id,entry] of Object.entries(options.items)) control.add(new Option(entry,id));
    else if(options.type) control.type=options.type;
    if(options.max) control.maxLength=options.max;
    control.value=value;
    field.append(control);
    return field;
  }
  function renderEditor() {
    if(!draft) return;
    const header=element('div',null,'profile-editor-header');
    header.append(element('h2','Edit profile'),button('Close',()=>dialog.close()));
    const tabs=element('div',null,'profile-editor-tabs');
    for(const name of ['Profile','Appearance','Widgets','Sharing']) {
      const tab=button(name,()=>{editTab=name;renderEditor();});
      tab.setAttribute('aria-pressed',String(editTab===name));
      tabs.append(tab);
    }
    const form=element('form',null,'profile-fields');
    const message=element('p',null,'profile-editor-status');
    message.setAttribute('role','status');
    let apply;
    if(editTab==='Profile') {
      form.append(
        input('name','Display name',draft.name,{max:60}),input('bio','Description',draft.bio,{multiline:true,max:220}),
        input('avatar','Profile picture HTTPS URL',draft.avatar,{max:500}),input('banner','Banner image HTTPS URL',draft.banner,{max:500})
      );
      apply=value=>change({...draft,...value});
    } else if(editTab==='Appearance') {
      const choices={background:'Page background',surface:'Widget background',accent:'Accent color'};
      for(const [name,label] of Object.entries(choices)) form.append(input(name,label,draft[name],{type:'color'}));
      form.append(
        input('image','Background image HTTPS URL',draft.image,{max:500}),
        input('font','Typography',draft.font,{items:{sans:'Sans serif',serif:'Serif',mono:'Monospace'}}),
        input('layout','Layout',draft.layout,{items:{columns:'Two columns',stack:'Single column'}}),
        input('spacing','Spacing',draft.spacing,{items:{compact:'Compact',relaxed:'Relaxed'}})
      );
      const preset=input('theme','Apply theme palette','',{items:{'':'Keep current',...Object.fromEntries(Object.entries(STARTERS).map(([id,value])=>[id,value.name]))}});
      preset.lastChild.onchange=()=>{
        const template=STARTERS[preset.lastChild.value];
        if(template) for(const name of ['background','surface','accent','font','spacing']) form.elements[name].value=template[name];
      };
      form.prepend(preset);
      apply=value=>change({...draft,...value});
    } else if(editTab==='Widgets') {
      const picker=input('which','Widget',chosenWidget || '',{items:Object.fromEntries(draft.widgets.map(w=>[w.id,w.title]))});
      picker.lastChild.onchange=()=>{chosenWidget=picker.lastChild.value;renderEditor();};
      const item=draft.widgets.find(widget=>widget.id===chosenWidget);
      const tools=element('div',null,'profile-editor-tabs');
      const add=input('type','Widget type','about',{items:TYPES});
      tools.append(add,button('Add widget',()=>{
        if(draft.widgets.length>=18){message.textContent='This profile already has 18 widgets.';return;}
        const type=add.lastChild.value;
        chosenWidget=crypto.randomUUID();
        change({...draft,widgets:[...draft.widgets,{id:chosenWidget,type,title:TYPES[type],visibility:'private'}]});
        render();renderEditor();
      }));
      form.append(tools,picker);
      if(item) {
        const operate=verb=>{
          const widgets=draft.widgets.slice(), index=widgets.indexOf(item);
          if(verb==='duplicate') {
            if(widgets.length>=18){message.textContent='This profile already has 18 widgets.';return;}
            chosenWidget=crypto.randomUUID();
            widgets.splice(index+1,0,{...item,id:chosenWidget});
          } else if(verb==='remove') {
            widgets.splice(index,1);
            chosenWidget=widgets[Math.min(index,widgets.length-1)]?.id;
          } else {
            const next=index+verb;
            if(next<0||next>=widgets.length)return;
            [widgets[index],widgets[next]]=[widgets[next],widgets[index]];
          }
          change({...draft,widgets});render();renderEditor();
        };
        const order=element('div',null,'profile-editor-tabs');
        order.append(button('Move earlier',()=>operate(-1)),button('Move later',()=>operate(1)),
          button('Duplicate',()=>operate('duplicate')),button('Remove',()=>operate('remove')));
        form.append(order,
          input('title','Widget title',item.title,{max:60}),
          input('body','Widget text',item.body,{multiline:true,max:1000}),
          input('items','Items, one per line. For links and photos use Label | HTTPS URL.',item.items.join('\n'),{multiline:true,max:4400}),
          input('size','Width',item.size,{items:{small:'Half width',wide:'Full width'}}),
          input('visibility','Visible to',item.visibility,{items:{private:'Only me',public:'Visitors when published'}}),
          input('surface','Background override (hex, optional)',item.surface,{max:7}),
          input('border','Border',item.border,{items:{line:'Outline',plain:'None'}})
        );
        apply=value=>change({...draft,widgets:draft.widgets.map(widget=>widget===item
          ? {...widget,...value,items:value.items.split('\n')} : widget)});
      }
    } else {
      form.append(input('visibility','Profile visibility',draft.visibility,{items:{private:'Private',public:'Public when published'}}));
      form.append(element('p','Save on this device at any time. Only Publish sends a copy online. Private widgets are excluded from the public view. Hosted copies are scoped to this deployment.'));
      apply=value=>change({...draft,visibility:value.visibility});
      const remote=element('div',null,'profile-editor-tabs');
      const host=async(action,operation)=>{
        if(!account) {message.textContent='Sign in to use hosted profiles.';return;}
        const fence=session;
        for(const control of remote.querySelectorAll('button')) control.disabled=true;
        try {const result=await operation();if(fence===session && !result) message.textContent=action;}
        catch(error){if(fence===session) message.textContent=error.message;}
        finally{for(const control of remote.querySelectorAll('button')) control.disabled=false;}
      };
      remote.append(button('Publish',()=>host('Published on this deployment.',async()=>{
        if(form.elements.visibility.value!=='public') throw Error('Choose public visibility before publishing. Use Unpublish to remove a hosted copy.');
        const candidate=profile({...draft,visibility:'public'});
        const fence=session;
        await request('mine','PUT',candidate);
        if(fence!==session) return;
        change(candidate);
        persist();render();
        const url=new URL(location.href);url.searchParams.set('profile',account);
        message.replaceChildren(link('Open your public link',url.href));
        return true;
      })),button('Unpublish',()=>host('Hosted copy removed.',()=>request('mine','DELETE'))),
      button('Restore hosted copy',()=>host('Hosted copy restored locally.',async()=>{
        const fence=session;
        const result=await request('mine');
        if(fence!==session) return;
        if(!result.profile) throw Error('There is no hosted copy.');
        change(result.profile);persist();render();
        form.elements.visibility.value=draft.visibility;
      })));
      form.append(remote);
    }
    const footer=element('div',null,'profile-editor-footer');
    const save=element('button','Apply and save on this device','profile-button profile-primary');save.type='submit';
    save.disabled=!apply;
    footer.append(button('Undo last edit',()=>{
      if(!undo.length)return;
      draft=undo.pop();
      if(!draft){
        try {if(!failedRead) localStorage.removeItem(key);} catch {}
        dialog.close();render();return;
      }
      persist();render();renderEditor();
    }),save);
    form.onsubmit=event=>{
      event.preventDefault();
      if(!apply) return;
      apply(Object.fromEntries(new FormData(form)));
      persist();render();
      message.textContent=status.textContent;
    };
    dialog.replaceChildren(header,tabs,form);
    form.append(message,footer);
  }
  sync();
  return {sync,openPublic,refresh:render};
}
