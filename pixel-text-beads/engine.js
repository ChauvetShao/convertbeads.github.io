export const fontHeight=id=>id==='vga8'?8:Number(id)>=100?Number(id)-100:Number(id);
export const key=(x,y)=>`${x},${y}`;
export function expand(pixels,layer){let map=new Map(pixels);const dirs=layer.mode==='half'?[[0,1],[1,0],[0,-1],[-1,0]]:layer.mode==='direction'?[layer.direction||[1,1]]:[[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]];for(let t=0;t<layer.size;t++){const next=new Map(map);for(const k of map.keys()){const[x,y]=k.split(',').map(Number);for(const[dx,dy]of dirs)if(!next.has(key(x+dx,y+dy)))next.set(key(x+dx,y+dy),layer.color)}map=next;if(map.size>600000)throw Error('图纸过大，请减少文本、缩放或描边')}return map}
export function generate(s,fonts){
 const scale=s.scale,missing=new Set(),characters=[];
 const latin=s.latinFont||s.font;
 const chineseHeight=fontHeight(s.font),lineHeight=Math.max(chineseHeight,fontHeight(latin));
 const lines=s.text.replace(/\r\n?/g,'\n').replace(/\t/g,'    ').split('\n');
 let pixels=new Map();
 const rows=lines.map((line,row)=>{let x=0,items=[];
  [...line].forEach((c,i)=>{const source=c.codePointAt(0)<128?latin:s.font;const glyph=fonts[source]?.[c];
   let width=c===' '?s.space:c==='　'?chineseHeight:glyph?.w||chineseHeight;
   if(!glyph&&!/\s/.test(c))missing.add(c);
   const compact=s.compact&&!/\s/.test(c),crop=compact&&glyph?glyph.left:0;
   if(compact&&glyph)width=glyph.right-glyph.left+1;
   const pts=[],color=s.charColors?.[row+':'+i]||s.lineColors?.[row]||s.color;
   const baseline=(lineHeight-(glyph?.h||chineseHeight))*scale;
   if(glyph)for(let y=0;y<glyph.h;y++)for(let a=0;a<glyph.w;a++)if(glyph.bits[y*glyph.w+a])for(let sy=0;sy<scale;sy++)for(let sx=0;sx<scale;sx++)pts.push([x+(a-crop)*scale+sx,baseline+y*scale+sy,color]);
   items.push({id:row+':'+i,c,pts});x+=width*scale+s.spacing;
  });return{items,w:Math.max(0,x-s.spacing)};
 });
 let w=Math.max(1,...rows.map(r=>r.w));
 rows.forEach((r,i)=>{const dx=s.align==='center'?Math.floor((w-r.w)/2):s.align==='right'?w-r.w:0;
  r.items.forEach(item=>{const offset=s.charOffsets?.[item.id]||[0,0],pts=item.pts.map(([x,y,c])=>[x+dx+offset[0],y+i*(lineHeight*scale+s.lineGap)+offset[1],c]);
   if(pts.length){const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);characters.push({id:item.id,c:item.c,x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs)+1,h:Math.max(...ys)-Math.min(...ys)+1,keys:new Set(pts.map(([x,y])=>key(x,y)))});
    for(const[x,y,c]of pts)pixels.set(key(x,y),c);}
  });
 });
 for(const l of s.layers)if(l.visible)pixels=expand(pixels,l);
 for(const[k,v]of Object.entries(s.edits))v===null?pixels.delete(k):pixels.set(k,v);
 let minX=0,maxX=w-1,minY=0,maxY=Math.max(0,rows.length*(lineHeight*scale+s.lineGap)-s.lineGap-1);
 if(s.crop&&pixels.size){minX=minY=Infinity;maxX=maxY=-Infinity}
 for(const k of pixels.keys()){const[x,y]=k.split(',').map(Number);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
 minX-=s.margin;minY-=s.margin;w=maxX-minX+1+s.margin;const h=maxY-minY+1+s.margin;
 if(w>1500||h>1500||w*h>600000)throw Error('图纸最大 60 万格，单边不超过 1500 格');
 return{pixels,w,h,minX,minY,characters,missing:[...missing]};
}
// Snapshot first: overlapping moves must never read pixels already overwritten.
export function moveRegion(g,r,dx,dy){
 if(!Number.isInteger(dx)||!Number.isInteger(dy))throw Error('移动距离必须是整数格');
 if(!dx&&!dy)return{};
 const edits={},selected=[];
 for(const[k,c]of g.pixels){const[x,y]=k.split(',').map(Number);if(x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h){selected.push([x,y,c]);edits[k]=null}}
 for(const[x,y,c]of selected)edits[key(x+dx,y+dy)]=c;
 return edits;
}
export function hitCharacter(g,x,y){return [...g.characters].reverse().find(c=>c.keys.has(key(x,y)))||[...g.characters].reverse().find(c=>x>=c.x&&x<c.x+c.w&&y>=c.y&&y<c.y+c.h)}
export function colorFocus(g,color){let total=0;for(const c of g.pixels.values())if(c===color)total++;return total}
export function flood(g,x,y,color){const target=g.pixels.get(key(x,y));if(target===color)return{};const edits={},stack=[[x,y]],seen=new Set();while(stack.length){let[a,b]=stack.pop(),k=key(a,b);if(seen.has(k)||a<g.minX||b<g.minY||a>=g.minX+g.w||b>=g.minY+g.h||g.pixels.get(k)!==target)continue;seen.add(k);edits[k]=color;stack.push([a+1,b],[a-1,b],[a,b+1],[a,b-1])}return edits}
export function stats(g){const counts={};for(const c of g.pixels.values())counts[c]=(counts[c]||0)+1;return Object.entries(counts).sort((a,b)=>b[1]-a[1])}
export function components(g){let todo=new Set(g.pixels.keys()),count=0;while(todo.size){count++;let q=[todo.values().next().value];todo.delete(q[0]);while(q.length){let[x,y]=q.pop().split(',').map(Number);for(const[dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){let k=key(x+dx,y+dy);if(todo.delete(k))q.push(k)}}}return count}
