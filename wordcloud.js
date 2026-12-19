function drawCloud(top,metric,canvas=$("#cloud"),empty=$("#noTerms")){
  const ctx=canvas.getContext("2d");
  const signature=JSON.stringify([top,metric]);
  if(signature===canvas.dataset.signature) return;
  canvas.dataset.signature=signature;
  canvas.hidden=!top.length;
  empty.hidden=!!top.length;
  ctx.clearRect(0,0,1400,880);
  const style=getComputedStyle(canvas);
  const boxes=[], colors=["navy","grass","deep","rust","ink"].map(
    key=>style.getPropertyValue("--zz-"+key).trim()
  );
  ctx.textBaseline="middle";
  ctx.textAlign="center";
  top.forEach(({word,[metric]:value},index)=>{
    let size=Math.round(29+101*Math.sqrt(value/top[0][metric]));
    for(;size>=22;size=Math.floor(size*0.82)){
      ctx.font="700 "+size+"px -apple-system, 'Apple SD Gothic Neo', 'Noto Sans CJK KR', sans-serif";
      const w=ctx.measureText(word).width/2+9,h=size*.62;
      for(let i=0;i<1100;i++){
        const angle=i*2.4, radius=Math.sqrt(i)*21;
        const x=700+Math.cos(angle)*radius, y=440+Math.sin(angle)*radius*.64;
        if(x<w||x+w>1400||y<h||y+h>880) continue;
        if(boxes.some(b=>Math.abs(b.x-x)<w+b.w && Math.abs(b.y-y)<h+b.h)) continue;
        boxes.push({x,y,w,h});
        ctx.fillStyle=colors[index%colors.length];
        ctx.fillText(word,x,y);
        return;
      }
    }
  });
}
