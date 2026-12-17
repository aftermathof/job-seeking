precision highp float;
varying vec2 uv;
uniform sampler2D art;
uniform sampler2D noiseMap;
uniform vec2 cover;
uniform float time;
uniform float aspect;

// Spectral bands travel at different speeds; the short chop is carried
// by the surface orbit of the longer swells.
vec2 noise(vec2 p) {return texture2D(noiseMap,p/256.).rg*2.-1.;}
void main(){
 vec2 p=uv;
 float t=time;
 float a=8.*p.x+15.*p.y-1.52*t;
 float b=17.*p.x+29.*p.y-2.19*t;
 float h=sin(a)+.52*sin(b);
 vec2 q=vec2(p.x*aspect,p.y);
 q+=vec2(.012*cos(a)-.006*sin(b),.017*h);
 vec2 sea=vec2(q.x-.23*q.y, q.y+.38*q.x);
 vec2 longWave=noise(sea*vec2(9.,18.)-t*vec2(.21,.55));
 vec2 choppy=noise(sea*vec2(37.,87.)+longWave*.64-t*vec2(.8,1.8));
 vec2 ripple=noise(sea*vec2(135.,342.)+choppy*.78+vec2(2.2,-3.3)*t);
 vec2 tiny=noise(sea*vec2(297.,650.)+ripple*.56-vec2(3.2,5.8)*t);
 vec2 orbit=vec2(.014*cos(a)-.008*sin(b),.019*h)+longWave*.008+choppy*.0026+ripple*.00078;
 vec2 st=.5+(uv-.5)*cover*.89+orbit*.75;
 vec3 color=texture2D(art,st).rgb;
 // A second, drifting foam field breaks over the approaching crests.
 float ridge=sin(44.*sea.y+longWave.x*2.5-2.7*t)+.32*choppy.x+.21*ripple.y;
 float foam=smoothstep(1.07,1.5,ridge)*smoothstep(.05,.82,h+.45*longWave.y);
 color*=1.+.085*cos(a)+.085*longWave.y+.052*choppy.x;
 color=mix(color,vec3(.79,.96,1.),foam*(.65+.25*tiny.y));
 // Only facets whose normal reflects the sun into the camera light up.
 // The reflection path widens towards the foreground.
 vec2 slope=vec2(.17*cos(a)+.08*cos(b),.25*cos(a)+.2*cos(b))
           +.38*longWave+.37*choppy+.33*ripple+.24*tiny;
 float axis=(uv.x-.097-.23*uv.y)/(.15+.32*uv.y);
 float sun=exp(-axis*axis)*exp(-1.48*uv.y);
 vec2 error=slope-vec2(.18,-.12);
 float d=dot(error,error);
 float glint=exp(-d*114.)+exp(-d*22.)*.18;
 color+=vec3(1.,.91,.63)*sun*(glint*2.9+.06);
 color+=vec3(.63,.92,1.)*glint*(.19+.39*smoothstep(.22,.7,h));
 gl_FragColor=vec4(color,1.);
}
