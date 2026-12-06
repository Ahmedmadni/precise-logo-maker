// Bernstein coefficients avoid conversion to a poorly conditioned power basis.
export const evaluate=(coefficients:readonly number[],t:number):number=>{
  const work=[...coefficients];
  for(let n=work.length-1;n>0;n--)for(let i=0;i<n;i++){
    work[i]=(1-t)*work[i]!+t*work[i+1]!;
  }
  return work[0]!;
};
const EPSILON=64*Number.EPSILON;

/** Isolate roots between derivative roots. Includes even multiplicities.
 * Constant zero polynomials have no isolated intersections. */
export function rootsOnUnitInterval(coefficients:readonly number[]):number[]{
  const scale=Math.max(...coefficients.map(Math.abs));
  if(!Number.isFinite(scale)||scale===0||coefficients.length<2)return [];
  const values=coefficients.map(v=>v/scale);
  if(values.every(v=>v>0)||values.every(v=>v<0))return [];
  const degree=values.length-1;
  const derivative=values.slice(1).map((v,i)=>degree*(v-values[i]!));
  const critical=rootsOnUnitInterval(derivative).filter(t=>t>0&&t<1);
  const cuts=[0,...critical,1];
  const roots:number[]=[];
  const append=(t:number)=>{if(!roots.some(v=>Math.abs(v-t)<=1e-12))roots.push(t);};
  for(const t of cuts){
    const value=evaluate(values,t);
    if(t===0||t===1 ? value===0 : Math.abs(value)<=EPSILON)append(t);
  }
  for(let i=1;i<cuts.length;i++){
    let lo=cuts[i-1]!,hi=cuts[i]!;
    let flo=evaluate(values,lo);
    const fhi=evaluate(values,hi);
    // Interior extrema within tolerance represent a tangent, not two crossings.
    if(flo===0||fhi===0||(lo>0&&Math.abs(flo)<=EPSILON)||(hi<1&&Math.abs(fhi)<=EPSILON)||(flo<0)===(fhi<0))continue;
    for(let j=0;j<64;j++){
      const mid=lo+(hi-lo)/2,f=evaluate(values,mid);
      if(f===0||mid===lo||mid===hi){lo=mid;hi=mid;break;}
      if((f<0)===(flo<0)){lo=mid;flo=f;}else hi=mid;
    }
    append(lo+(hi-lo)/2);
  }
  return roots.sort((a,b)=>a-b);
}

