export const TYPES = Object.freeze({
  about:'About me', text:'Custom text', gallery:'Photo gallery', interests:'Interests',
  links:'Links', media:'Music or video', guestbook:'Guestbook', activity:'Recent activity',
  poll:'Question or poll', creations:'Featured creations', commons:'Personal Commons', spark:'Spark introduction'
});
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0,max) : '';
const color = (value, fallback) => /^#[\da-f]{6}$/i.test(value ?? '') ? value : fallback;
const choose = (value, options, fallback) => options.includes(value) ? value : fallback;
const art = /^\.\/profile-art\/(orbit|reef|workshop)\.jpg$/;
export function safeUrl(value, image=false) {
  if(typeof value!=='string' || value.length>500) return '';
  if(image && art.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol==='https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
export function embedUrl(value) {
  const safe = safeUrl(value);
  if (!safe) return '';
  const url = new URL(safe);
  const youtube = url.hostname==='youtu.be' ? url.pathname.slice(1)
    : ['youtube.com','www.youtube.com'].includes(url.hostname) ? url.searchParams.get('v') : '';
  if (/^[\w-]{11}$/.test(youtube ?? '')) return 'https://www.youtube-nocookie.com/embed/'+youtube;
  if (url.hostname==='open.spotify.com' && /^\/(track|album|playlist)\/[a-zA-Z0-9]{22}$/.test(url.pathname)) {
    return 'https://open.spotify.com/embed'+url.pathname;
  }
  return '';
}
export function profile(input = {}) {
  if (!input || typeof input !== 'object') input = {};
  const ids = new Set();
  const widgets = (Array.isArray(input.widgets) ? input.widgets : []).slice(0,18).flatMap((widget) => {
    if (!widget || !Object.hasOwn(TYPES, widget.type) || typeof widget.id!=='string' ||
      !/^[a-zA-Z0-9_-]{1,60}$/.test(widget.id) || ids.has(widget.id)) return [];
    ids.add(widget.id);
    return [{
      id:widget.id,type:widget.type,title:text(widget.title,60) || TYPES[widget.type],
      body:text(widget.body,1000),items:(Array.isArray(widget.items)?widget.items:[]).slice(0,8).map(item=>text(item,540)).filter(Boolean),
      size:choose(widget.size,['small','wide'],'small'),visibility:choose(widget.visibility,['public','private'],'private'),
      surface:color(widget.surface,''),border:choose(widget.border,['line','plain'],'line')
    }];
  });
  return {
    v:1,name:text(input.name,60)||'My profile',bio:text(input.bio,220),
    banner:safeUrl(input.banner,true),avatar:safeUrl(input.avatar,true),image:safeUrl(input.image,true),
    background:color(input.background,'#141b27'),surface:color(input.surface,'#232e3f'),
    accent:color(input.accent,'#ffd495'),
    font:choose(input.font,['serif','sans','mono'],'sans'),
    layout:choose(input.layout,['columns','stack'],'columns'),
    spacing:choose(input.spacing,['compact','relaxed'],'relaxed'),
    visibility:choose(input.visibility,['private','public'],'private'),
    widgets
  };
}
export function publicProfile(value) {
  const clean=profile(value);
  if (clean.visibility!=='public') return null;
  return {...clean,widgets:clean.widgets.filter(widget=>widget.visibility==='public')};
}
const widget=(id,type,title,body='',items=[],size='small')=>({id,type,title,body,items,size,visibility:'public'});
export const STARTERS=Object.freeze({
  observatory:profile({
    name:'The Curiosity Engine',bio:'A small observatory for big questions. Currently watching the night sky and building things that make us look twice.',
    banner:'./profile-art/orbit.jpg',background:'#101925',surface:'#1a2b3c',accent:'#f6c47c',font:'serif',
    widgets:[
      widget('about','about','The observation deck','On a clear night, the ordinary becomes extraordinary. This is my notebook for things I want to understand.'),
      widget('discovery','links','Field notes','Places I go when I want to start exploring.',['NASA Astronomy Picture of the Day | https://apod.nasa.gov/','NASA Solar System | https://science.nasa.gov/solar-system/']),
      widget('question','poll','What would you explore next?','Leave a vote for your own reference.',['Ocean moons','Ancient star charts','Meteor craters']),
      widget('music','media','Listening station','An ambient playlist for a late night at the observatory.',['https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO']),
      widget('guestbook','guestbook','Visitors’ log','Leave a note in the Commons guestbook.'),
      widget('commons','commons','The Commons','Visit my space in 3D.')
    ]
  }),
  aquarium:profile({
    name:'The Aquarium',bio:'A quiet corner for reef photographs, aquascaping and the small mysteries of life underwater.',
    banner:'./profile-art/reef.jpg',background:'#082634',surface:'#0b3a46',accent:'#8beed5',font:'serif',
    widgets:[
      widget('gallery','gallery','Below the surface','A view from the reef.',['Reef photograph | ./profile-art/reef.jpg'],'wide'),
      widget('about','about','A place to slow down','I collect photographs, keep a planted tank and spend too much time looking at the details.'),
      widget('interests','interests','Things I keep coming back to','',['Marine life','Aquascaping','Macro photography']),
      widget('guestbook','guestbook','Sign the dive log','Say hello in the Commons guestbook.')
    ]
  }),
  workshop:profile({
    name:'The Creator’s Workshop',bio:'Sketches, prototypes and projects in progress. Some things here will be dismantled tomorrow.',
    banner:'./profile-art/workshop.jpg',background:'#28221b',surface:'#3d3229',accent:'#f3ba8f',font:'sans',
    widgets:[
      widget('creations','creations','On the workbench','An editable collection of miniature creations inside the Garden Commons.'),
      widget('activity','activity','Progress log','Updates and posts from my Cognify feed.'),
      widget('gallery','gallery','Sketchbook','A reference for the next build.',['Workshop reference | ./profile-art/workshop.jpg'],'wide'),
      widget('commons','commons','Open studio','Walk around my Commons.'),
      widget('spark','spark','Meet Spark','Open Cognify’s creation assistant in your 3D space.')
    ]
  }),
  minimal:profile({
    name:'Minimalist',bio:'A few words about me, what I’m making and where to find me.',
    background:'#f0ece3',surface:'#ffffff',accent:'#355941',font:'sans',spacing:'compact',
    widgets:[
      widget('about','about','Hello','I like small projects and good conversations.'),
      widget('activity','activity','Latest activity','Recent posts appear here.'),
      widget('links','links','Around the web','Add the places where people can connect with you.'),
      widget('commons','commons','My space','Come visit my Commons.')
    ]
  })
});
export const storageKey = id => 'cognify-profile:v1:'+(id==null?'guest':'owner:'+encodeURIComponent(id));
