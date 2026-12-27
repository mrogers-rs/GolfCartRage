/* The sky painter from Golf Cart Racing: painted once per time of day into a texture, so clouds cost nothing while driving. */
import { THREE } from './geo.js';
import { clamp } from './util.js';
const NOISE_GLSL = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}`;
/* the sky is painted once per course into a texture, so clouds cost nothing while racing */
export function makeSky(R, T) {
  const rt = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, generateMipmaps: false }), sun = new THREE.Vector3(...T.sun).normalize();
  const mat = new THREE.ShaderMaterial({ depthTest: false, uniforms: { top: { value: new THREE.Color(T.sky[0]) }, hor: { value: new THREE.Color(T.sky[1]) }, sun: { value: sun }, sunC: { value: new THREE.Color(T.sunC) }, cov: { value: T.cloud }, night: { value: T.night ? 1 : 0 } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: NOISE_GLSL + `varying vec2 u;uniform vec3 top,hor,sun,sunC;uniform float cov,night;
    void main(){float az=u.x*6.2831853,el=(u.y*u.y)*1.5707963;vec3 d=vec3(sin(az)*cos(el),sin(el),cos(az)*cos(el));
     float t=pow(clamp(d.y,0.,1.),.5);vec3 c=mix(hor,top,smoothstep(0.,.85,t));float sd=max(dot(d,sun),0.);
     c+=sunC*(pow(sd,6.)*.12+pow(sd,60.)*.3)*(1.-night*.6);
     if(night>.5){vec2 g=vec2(az*60.,el*70.);vec2 id=floor(g);float s=step(.985,h21(id))*smoothstep(.35,.0,length(fract(g)-.5));c+=s*vec3(.9,.95,1.)*smoothstep(.05,.4,d.y)*1.6;}
     float disc=smoothstep(night>.5?.9990:.9992,night>.5?.9993:.9996,dot(d,sun));c=mix(c,night>.5?vec3(1.2,1.2,1.05):sunC*3.,disc);
     vec2 p=d.xz/(d.y+.16)*1.15;float q=fb(p*1.1+3.7);float big=vn(p*.45+9.);float den=smoothstep(1.-cov*.95,1.12-cov*.6,q+big*.42);
     vec2 o=normalize(sun.xz+1e-4)*.12;float q2=fb((p+o)*1.1+3.7);float lit=clamp(.62+(q-q2)*3.2,0.,1.);
     vec3 cl=mix(mix(hor,top,.45)*.82,mix(vec3(1.),sunC,.45)*1.08,lit);if(night>.5)cl=mix(hor*.5,hor*1.3,lit);
     c=mix(c,cl,den*smoothstep(.015,.16,d.y)*.94);gl_FragColor=vec4(c,1.);}` });
  const sc = new THREE.Scene(), cam = new THREE.Camera(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); sc.add(q); const tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; R.setRenderTarget(rt); R.render(sc, cam); R.setRenderTarget(null); mat.dispose();
  // dome
  const g = new THREE.SphereGeometry(1, 64, 32, 0, Math.PI * 2, 0, Math.PI * 0.56), p = g.attributes.position, uv = g.attributes.uv, seg = 65;
  for (let i = 0; i < p.count; i++) { const el = Math.asin(clamp(p.getY(i), -1, 1)), az = (i % seg) / 64; uv.setXY(i, az, Math.sqrt(clamp(el / (Math.PI / 2), 0, 1))); const a = az * Math.PI * 2, ce = Math.cos(el); p.setXYZ(i, Math.sin(a) * ce, Math.sin(el), Math.cos(a) * ce); }
  rt.texture.wrapS = THREE.RepeatWrapping; const dome = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: rt.texture, side: THREE.DoubleSide, fog: false, depthWrite: false, toneMapped: true })); dome.scale.setScalar(2400); dome.renderOrder = -10; dome.frustumCulled = false;
  // image-based light from the same sky
  const es = new THREE.Scene(), d2 = dome.clone(); d2.scale.setScalar(50); es.add(d2); const gd = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: T.hemi[1], side: THREE.DoubleSide })); gd.position.y = -2; es.add(gd); const pm = new THREE.PMREMGenerator(R), env = pm.fromScene(es, 0.02); pm.dispose(); gd.material.dispose(); gd.geometry.dispose(); R.toneMapping = tm;
  return { dome, env: env.texture, sun, dispose() { rt.dispose(); env.dispose(); g.dispose(); dome.material.dispose(); } };
}
