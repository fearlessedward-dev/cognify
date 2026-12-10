import {PATTERNS,PRESETS,styleFor} from './appearance.js';

const vertex = `
attribute float surfaceSlot;
#ifdef USE_INSTANCING
attribute float skinRow;
#endif
uniform sampler2D surfaceAtlas;
uniform vec2 atlasSize;
uniform float skinStride;
varying vec4 vCoat;
varying vec4 vAccent;
varying vec4 vSettings;
varying vec2 vPlane;
varying float vHeight;
vec4 surfaceEntry(float index) {
  return texture2D(surfaceAtlas,(vec2(mod(index,atlasSize.x),floor(index/atlasSize.x))+.5)/atlasSize);
}
`;

const sample = `
float surfaceIndex=surfaceSlot*3.0;
#ifdef USE_INSTANCING
surfaceIndex += skinRow*skinStride;
#endif
vCoat=surfaceEntry(surfaceIndex);
vAccent=surfaceEntry(surfaceIndex+1.0);
vSettings=surfaceEntry(surfaceIndex+2.0);
vec3 aNormal=abs(normal);
vPlane=aNormal.x>.5 ? position.zy : (aNormal.y>.5 ? position.xz : position.xy);
vHeight=position.y;
`;

const fragment = `
varying vec4 vCoat;
varying vec4 vAccent;
varying vec4 vSettings;
varying vec2 vPlane;
varying float vHeight;
float noiseCell(vec2 p) { return fract(sin(dot(p,vec2(41.7,113.5)))*257.31); }
float seam(float t,float width) {
  float edge=abs(fract(t)-.5);
  return smoothstep(.5-width,.5-width+.025,edge);
}
float patternInk(float kind, vec2 p) {
  if (kind<1.5) return smoothstep(.55,.9,.5+.5*sin(p.x*8.0+sin(p.y*2.2+p.x)*1.5));
  if (kind<2.5) return max(seam(p.y,.10),seam(p.x*.65+floor(p.y)*.5,.07));
  if (kind<3.5) return smoothstep(.35,.76,noiseCell(floor(p+vec2(floor(p.y)*.5,0.0))));
  if (kind<4.5) return mod(floor(p.x)+floor(p.y),2.0);
  if (kind<5.5) return smoothstep(.40,.55,fract(p.x));
  if (kind<6.5) return .42*mod(floor(p.x*3.0)+floor(p.y*3.0),2.0)+.4*seam(p.y,.13);
  if (kind<7.5) return smoothstep(.38,.55,sin(p.x*1.9+cos(p.y*2.6))+cos(p.y*2.2+p.x));
  if (kind<8.5) return max(seam(p.x,.065),seam(p.y,.065));
  if (kind<9.5) return max(seam(p.x*.5,.09),seam(p.y,.05));
  return smoothstep(.44,.52,abs(fract(p.x)-.5)+abs(fract(p.y)-.5));
}
`;

const paint = `
float patternKind=floor(vAccent.a*255.0+.5);
vec3 surfaceColor=vCoat.rgb;
if (patternKind>.5) {
  float theta=(vSettings.y*255.0-128.0)*.0245436926;
  mat2 turn=mat2(cos(theta),sin(theta),-sin(theta),cos(theta));
  vec2 p=(turn*vPlane+(vSettings.zw*255.0-128.0)/128.0)*(1.0+vSettings.x*31.0);
  surfaceColor=mix(surfaceColor,vAccent.rgb,patternInk(patternKind,p));
}
float finish=floor(vCoat.a*255.0+.5);
float bakedShade=.79+.21*sqrt(clamp(vHeight,0.0,1.0));
if (finish>2.5) {
  totalEmissiveRadiance=surfaceColor;
  diffuseColor.rgb=vec3(0.0);
} else {
  diffuseColor.rgb=surfaceColor*bakedShade;
  if (finish>.5) totalEmissiveRadiance=mix(surfaceColor,vec3(.2),.3)*(finish>1.5?.15:.07);
}
`;

const flatFragment=`
varying vec4 vCoat;
void applyFinish(vec4 coat,inout vec3 diffuse,inout vec3 emissive) {
  float finish=floor(coat.a*255.0+.5);
  if (finish>2.5) {emissive=coat.rgb;diffuse=vec3(0.0);}
  else {
    diffuse=coat.rgb;
    if(finish>.5) emissive=mix(coat.rgb,vec3(.2),.3)*(finish>1.5?.15:.07);
  }
}
`;
const flatShade=`
if(vCoat.a*255.0<2.5) vCoat.rgb*=.79+.21*sqrt(clamp(position.y,0.0,1.0));
`;

const paintVertex=`
varying vec3 vPaintPosition;
varying vec3 vPaintNormal;
`;
const paintFragment=paintVertex+`
uniform sampler2D paintTexture;
uniform vec3 paintGrid;
uniform vec3 paintOrigin;
uniform vec3 paintExtent;
uniform vec2 paintTextureSize;
vec4 readVoxelPaint(){
  vec3 cell=floor((vPaintPosition+vec3(.5,0.0,.5))*paintGrid-vPaintNormal*.003)-paintOrigin;
  if(any(lessThan(cell,vec3(0.0)))||any(greaterThanEqual(cell,paintExtent)))return vec4(0.0);
  float index=cell.x+paintExtent.x*(cell.y+paintExtent.y*cell.z);
  return texture2D(paintTexture,(vec2(mod(index,paintTextureSize.x),floor(index/paintTextureSize.x))+.5)/paintTextureSize);
}
`;
const paintOverride=`
vec4 handPaint=readVoxelPaint();
if(handPaint.a*255.0>1.5){diffuseColor.rgb=vec3(0.0);totalEmissiveRadiance=handPaint.rgb;}
else if(handPaint.a>0.0){
  diffuseColor.rgb=handPaint.rgb*(.79+.21*sqrt(clamp(vPaintPosition.y,0.0,1.0)));
  totalEmissiveRadiance=vec3(0.0);
}
`;

export function createSurfaceMaterial(T,maxTextureSize,representatives,geometry) {
  const material=new T.MeshLambertMaterial();
  const stride=Math.max(1,representatives.length)*3;
  const uniforms={
    surfaceAtlas:{value:null},atlasSize:{value:new T.Vector2(1,1)},skinStride:{value:stride},
  };
  let texture;
  let bytes=0;
  let previous=[];
  let previousDetail;
  let paintMap;
  let paintTexture;
  const paintUniforms={paintTexture:{value:null},paintGrid:{value:new T.Vector3()},paintOrigin:{value:new T.Vector3()},
    paintExtent:{value:new T.Vector3()},paintTextureSize:{value:new T.Vector2()}};
  let path='baked';
  material.customProgramCacheKey=()=> 'cognify-native-surfaces-v3-'+path+(paintMap?'-paint':'');
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    let vertexHeader=vertex;
    let vertexBody=sample;
    let fragmentHeader=fragment;
    let fragmentBody=paint;
    if(path!=='pattern'){
      vertexHeader=path==='baked'?'attribute vec4 bakedCoat; varying vec4 vCoat;':vertex;
      vertexBody=(path==='baked'?'vCoat=bakedCoat;':sample.slice(0,sample.indexOf('vAccent=')))+flatShade;
      fragmentHeader=flatFragment;
      fragmentBody='applyFinish(vCoat,diffuseColor.rgb,totalEmissiveRadiance);';
    }
    if(paintMap){
      Object.assign(shader.uniforms,paintUniforms);
      vertexHeader+=paintVertex;
      vertexBody+='vPaintPosition=position;vPaintNormal=normal;';
      fragmentHeader+=paintFragment;
      fragmentBody+=paintOverride;
    }
    shader.vertexShader=vertexHeader+'\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+vertexBody);
    shader.fragmentShader=fragmentHeader+'\n'+shader.fragmentShader.replace('#include <color_fragment>',fragmentBody);
  };

  function update(blueprints,detail) {
    if (previousDetail===detail && previous.length===blueprints.length && previous.every((b,i)=>b===blueprints[i])) return;
    previousDetail=detail;
    const paint=blueprints.length===1?blueprints[0].overlay:null;
    if(Boolean(paint)!==Boolean(paintMap))material.needsUpdate=true;
    if(paint!==paintMap){
      paintMap=paint;
      if(paint){
        if(paintTexture?.image.width===paint.width&&paintTexture.image.height===paint.height)paintTexture.image.data=paint.data;
        else{
          paintTexture?.dispose();
          paintTexture=new T.DataTexture(paint.data,paint.width,paint.height);
          paintTexture.minFilter=paintTexture.magFilter=T.NearestFilter;
        }
        paintTexture.needsUpdate=true;
        paintUniforms.paintTexture.value=paintTexture;
        paintUniforms.paintGrid.value.fromArray(blueprints[0].blueprint.grid);
        paintUniforms.paintOrigin.value.fromArray(paint.lo);
        paintUniforms.paintExtent.value.fromArray(paint.extent);
        paintUniforms.paintTextureSize.value.set(paint.width,paint.height);
      } else {
        paintTexture?.dispose();
        paintTexture=undefined;
        paintUniforms.paintTexture.value=null;
      }
    }
    const styles=blueprints.map(({blueprint,partition,styles})=>styles ?? partition.representatives.map(leaf=>styleFor(blueprint,leaf)));
    const patterned=detail && styles.some(row=>row.some(style=>style.pattern!=='solid'));
    const first=styles[0];
    const flatShared=!patterned && first && styles.every(row=>row.every((style,i)=>
      style.color===first[i].color && style.preset===first[i].preset));
    const next=patterned?'pattern':flatShared?'baked':'flat';
    if(next!==path){path=next;material.needsUpdate=true;}
    const color=new T.Color();
    const encode=(hex,array,index,alpha)=>{
      color.set(hex).convertSRGBToLinear();
      array[index]=Math.round(color.r*255);
      array[index+1]=Math.round(color.g*255);
      array[index+2]=Math.round(color.b*255);
      array[index+3]=alpha;
    };
    if(flatShared){
      const slots=geometry.getAttribute('surfaceSlot').array;
      const swatches=new Uint8Array(first.length*4);
      first.forEach((style,index)=>encode(style.color,swatches,index*4,PRESETS.indexOf(style.preset)));
      let attribute=geometry.getAttribute('bakedCoat');
      if(!attribute){
        attribute=new T.Uint8BufferAttribute(new Uint8Array(slots.length*4),4,true);
        geometry.setAttribute('bakedCoat',attribute);
      }
      slots.forEach((slot,index)=>attribute.array.set(swatches.subarray(slot*4,slot*4+4),index*4));
      attribute.needsUpdate=true;
      if(texture){texture.dispose();texture=undefined;uniforms.surfaceAtlas.value=null;}
      bytes=0;
      previous=blueprints.slice();
      return;
    }
    const width=Math.min(maxTextureSize,stride);
    const height=Math.max(1,Math.ceil(stride*blueprints.length/width));
    const data=new Uint8Array(width*height*4);
    styles.forEach((row,rowIndex)=>{
      row.forEach((style,slot)=>{
        const i=(rowIndex*stride+slot*3)*4;
        encode(style.color,data,i,PRESETS.indexOf(style.preset));
        if (!patterned) return;
        encode(style.accent,data,i+4,PATTERNS.indexOf(style.pattern));
        const turn=((style.rotation+180)%360+360)%360;
        data.set([Math.round((style.scale-1)*255/31),Math.min(255,Math.round(turn*256/360)),
          ...style.offset.map(n=>Math.min(255,Math.round((n+1)*128)))],i+8);
      });
    });
    if (texture && texture.image.width===width && texture.image.height===height) texture.image.data=data;
    else {
      texture?.dispose();
      texture=new T.DataTexture(data,width,height);
      texture.minFilter=texture.magFilter=T.NearestFilter;
      uniforms.surfaceAtlas.value=texture;
      uniforms.atlasSize.value.set(width,height);
    }
    texture.needsUpdate=true;
    bytes=data.byteLength;
    previous=blueprints.slice();
  }

  return {material,update,get path(){return path;},get paintBytes(){return paintMap?.data.byteLength??0;},get bytes(){return bytes;},
    dispose(){texture?.dispose();paintTexture?.dispose();material.dispose();}};
}
