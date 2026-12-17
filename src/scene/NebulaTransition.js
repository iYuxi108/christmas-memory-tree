import {MathUtils} from 'three'
import {TREE_HEIGHT} from './sceneConfig.js'

const {smoothstep:s}=MathUtils
export const passageSeconds={
  out:1.63,back:1.74,quietOut:.24,quietBack:.28
}

// Independent material cues keep the world, photos and tree in the same shot.
// Travel itself is sampled on the GPU, not integrated over individual frames.
export function passage(out,p,quiet){
  if(quiet){
    const k=s(p,0,1),space=out?k:1-k,home=1-space
    return {space,sky:space,cloud:space,orbs:space,wood:home,ribbon:home,
      star:home,glow:home,photo:home,gifts:space,baubles:space}
  }
  if(out){
    const star=1-s(p,.13,.43)
    return {space:s(p,.13,.75),sky:s(p,.10,.73),cloud:s(p,.065,.64),orbs:s(p,.42,.91),
      wood:1-s(p,.12,.61),ribbon:1-s(p,.075,.52),
      star,glow:star,photo:1-s(p,.085,.36),gifts:s(p,.19,.615),baubles:s(p,.12,.59)}
  }
  const star=s(p,.790,.956)
  const accent=s(p,.87,.94)*(1-s(p,.94,1))*.24
  return {space:1-s(p,.30,.88),sky:1-s(p,.19,.90),cloud:1-s(p,.77,1),orbs:1-s(p,.09,.62),
    wood:s(p,.31,.898),ribbon:s(p,.42,.915),
    star,glow:star*(1+accent),photo:s(p,.56,.935),gifts:1-s(p,.48,.91),baubles:1-s(p,.41,.87)}
}

// For the handoff the subset of tree points in the starfield uses the same
// positions, layer seed and branch motion as its source; no duplicated mesh
// or world-space seam. Bottom and top have separate beats on the way home.
export const passageGLSL=`
  float passagePhase(vec3 p){
    return fract(sin(dot(p,vec3(14.43,63.17,32.87)))*19854.874);
  }
  float passageLevel(vec3 p){return clamp(p.y/${TREE_HEIGHT},0.,1.);}
  float peel(vec3 p,float clock){
    float layer=passageLevel(p),seed=passagePhase(p);
    float start=.079+.202*(1.-layer)+.075*seed;
    return smoothstep(start,start+.43+.077*seed,clock);
  }
  float land(vec3 p,float clock,float near){
    float layer=passageLevel(p),seed=passagePhase(p);
    float start=.104+.464*layer+.101*seed+.111*(1.-near);
    return smoothstep(start,start+.243+.056*seed,clock);
  }
  vec2 wind(vec2 p,float angle){
    return mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p;
  }
  vec3 branchWind(vec3 p,float travel,float detail,bool leaving){
    float q=sin(travel*3.14159265);
    float seed=passagePhase(p);
    float lift=(.31+.88*seed)*q*detail;
    float layer=passageLevel(p);
    float turn=(leaving?.56+.69*seed:.69+.56*seed)*q*detail;
    p.xz=wind(p.xz,turn)*(1.+q*detail*(leaving?.43+.31*layer:.61));
    p.y+=leaving?lift:lift*(.14+.90*seed);
    return p;
  }
`
