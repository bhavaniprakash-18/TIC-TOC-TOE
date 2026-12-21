/* ═══════════════════════════════════════════════════════
   TIC TAC TOE — ARENA  |  game.js
   Features: sequential setup, bg music, tap sounds,
   particle canvas, shatter, confetti, full game logic
═══════════════════════════════════════════════════════ */

/* ───────────────── STATE ───────────────── */
const G = {
  p1:{ name:'', photo:null },
  p2:{ name:'', photo:null },
  board: Array(9).fill(0),   // 0=empty 1=p1 2=p2
  turn: 1,
  scores:{ 1:0, 2:0, draw:0 },
  locked: false
};
const WINS = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

/* ───────────────── AUDIO ENGINE ───────────────── */
const AC = window.AudioContext || window.webkitAudioContext;
let ac;
let bgGain, musicPlaying = false;

function initAC(){
  if(ac) return;
  ac = new AC();
  bgGain = ac.createGain();
  bgGain.gain.value = 0;
  bgGain.connect(ac.destination);
}

/* ---- Tap sound (every button & cell) ---- */
function tap(freq=520, type='sine', dur=0.12, vol=0.18){
  if(!ac) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.connect(g); g.connect(ac.destination);
  o.type = type;
  o.frequency.setValueAtTime(freq, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(freq*1.4, ac.currentTime+dur*.4);
  g.gain.setValueAtTime(vol, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime+dur);
  o.start(); o.stop(ac.currentTime+dur);
}

/* ---- UI button tap ---- */
function tapBtn(){ tap(640,'sine',0.1,0.14); }

/* ---- Cell placement ---- */
function tapCell(){ tap(820,'triangle',0.15,0.2); }

/* ---- Win fanfare ---- */
function playWin(){
  if(!ac) return;
  [[523,.0],[659,.12],[784,.24],[1047,.38],[1319,.52]].forEach(([f,d])=>{
    const o=ac.createOscillator(), g=ac.createGain();
    o.connect(g); g.connect(ac.destination);
    o.type='triangle'; o.frequency.value=f;
    const t=ac.currentTime+d;
    g.gain.setValueAtTime(0,t);
    g.gain.linearRampToValueAtTime(.28,t+.04);
    g.gain.exponentialRampToValueAtTime(.0001,t+.5);
    o.start(t); o.stop(t+.5);
  });
}

/* ---- Glass shatter sound ---- */
function playCrack(){
  if(!ac) return;
  const frames = Math.ceil(ac.sampleRate*.7);
  const buf = ac.createBuffer(1,frames,ac.sampleRate);
  const d = buf.getChannelData(0);
  for(let i=0;i<frames;i++)
    d[i]=(Math.random()*2-1)*Math.pow(1-i/frames,2.2);
  const src=ac.createBufferSource();
  src.buffer=buf;
  const hpf=ac.createBiquadFilter();
  hpf.type='highpass'; hpf.frequency.value=2200;
  const g=ac.createGain(); g.gain.value=.9;
  src.connect(hpf); hpf.connect(g); g.connect(ac.destination);
  src.start();
}

/* ---- Draw sound ---- */
function playDraw(){
  if(!ac) return;
  [370,330,294,262].forEach((f,i)=>{
    const o=ac.createOscillator(), g=ac.createGain();
    o.connect(g); g.connect(ac.destination);
    o.type='sine'; o.frequency.value=f;
    const t=ac.currentTime+i*.16;
    g.gain.setValueAtTime(.18,t);
    g.gain.exponentialRampToValueAtTime(.0001,t+.3);
    o.start(t); o.stop(t+.3);
  });
}

/* ---- Background ambient music ---- */
let bgNodes = [];
function startBgMusic(){
  if(!ac || musicPlaying) return;
  musicPlaying = true;
  bgGain.gain.setTargetAtTime(0.07, ac.currentTime, 1.5);
  scheduleBg();
}
function stopBgMusic(){
  if(!musicPlaying) return;
  musicPlaying = false;
  bgGain.gain.setTargetAtTime(0, ac.currentTime, 0.8);
  bgNodes.forEach(n=>{ try{ n.stop(ac.currentTime+1); }catch(e){} });
  bgNodes=[];
}

const BG_NOTES = [130.8,146.8,164.8,174.6,196,220,246.9,261.6,293.7,329.6];
let bgLoop;
function scheduleBg(){
  if(!musicPlaying) return;
  // Soft ambient pad — randomly arpeggiate low notes with long release
  const note = BG_NOTES[Math.floor(Math.random()*BG_NOTES.length)];
  const o1 = ac.createOscillator();
  const o2 = ac.createOscillator();
  const g  = ac.createGain();
  o1.type='sine';   o1.frequency.value=note;
  o2.type='sine';   o2.frequency.value=note*1.005; // slight detune for width
  g.gain.setValueAtTime(0, ac.currentTime);
  g.gain.linearRampToValueAtTime(.6, ac.currentTime+1.4);
  g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime+5);
  o1.connect(g); o2.connect(g); g.connect(bgGain);
  o1.start(); o2.start();
  o1.stop(ac.currentTime+5.5); o2.stop(ac.currentTime+5.5);
  bgNodes=[...bgNodes, o1, o2, g];
  // keep list small
  if(bgNodes.length>20) bgNodes=bgNodes.slice(-20);
  bgLoop = setTimeout(scheduleBg, 2600+Math.random()*1800);
}

/* ═══════════════════════════════════════════════════════
   MIND-BLOWING BACKGROUND  —  multi-layer canvas engine
   Layers (back to front):
   1. Deep star field (parallax 3D)
   2. Aurora / northern-lights ribbons
   3. Drifting nebula blobs (radial gradients)
   4. Hex grid overlay (slow breath)
   5. Shooting stars
   6. Floating bokeh orbs
═══════════════════════════════════════════════════════ */
(function initBG(){
  const cv  = document.getElementById('particle-canvas');
  const ctx = cv.getContext('2d');
  let W, H, T = 0;

  /* ── resize ── */
  function resize(){
    W = cv.width  = innerWidth;
    H = cv.height = innerHeight;
    buildHexGrid();
  }
  window.addEventListener('resize', resize);

  /* ══════════ 1. STAR FIELD ══════════ */
  const STAR_COUNT = 220;
  const stars = Array.from({length: STAR_COUNT}, () => ({
    x: Math.random(),       // 0–1 normalised
    y: Math.random(),
    z: Math.random(),       // depth 0=far 1=near
    r: 0.3 + Math.random() * 1.6,
    twinkle: Math.random() * Math.PI * 2,
    twinkleSpeed: 0.012 + Math.random() * 0.025
  }));

  function drawStars(){
    stars.forEach(s => {
      s.twinkle += s.twinkleSpeed;
      const alpha = 0.18 + s.z * 0.55 + Math.sin(s.twinkle) * 0.18;
      const r     = s.r * (0.4 + s.z * 0.9);
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
      ctx.fill();
    });
  }

  /* ══════════ 2. AURORA RIBBONS ══════════ */
  /* Each ribbon is a smooth sine wave sweeping horizontally */
  const AURORA_BANDS = [
    { yFrac:0.22, amp:70,  speed:0.0007, hue:200, sat:70, width:160, phase:0    },
    { yFrac:0.35, amp:55,  speed:0.0009, hue:180, sat:65, width:120, phase:1.4  },
    { yFrac:0.14, amp:90,  speed:0.0005, hue:220, sat:60, width:180, phase:2.8  },
    { yFrac:0.50, amp:40,  speed:0.0011, hue:240, sat:55, width:100, phase:4.2  },
    { yFrac:0.60, amp:60,  speed:0.0006, hue:195, sat:68, width:130, phase:5.1  }
  ];

  function drawAurora(){
    AURORA_BANDS.forEach(b => {
      const pts = 80;
      ctx.beginPath();
      for(let i = 0; i <= pts; i++){
        const px = (i / pts) * W;
        const wave = Math.sin(i * 0.18 + T * b.speed * 1000 + b.phase) * b.amp
                   + Math.sin(i * 0.09 + T * b.speed * 800  + b.phase + 1) * b.amp * 0.4;
        const py = b.yFrac * H + wave;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      /* wide translucent stroke */
      ctx.strokeStyle = `hsla(${b.hue},${b.sat}%,72%,0.028)`;
      ctx.lineWidth   = b.width;
      ctx.lineCap     = 'round';
      ctx.stroke();

      /* thinner bright core */
      ctx.strokeStyle = `hsla(${b.hue},${b.sat}%,88%,0.055)`;
      ctx.lineWidth   = b.width * 0.18;
      ctx.stroke();
    });
  }

  /* ══════════ 3. NEBULA BLOBS ══════════ */
  const NEBULAS = Array.from({length: 7}, (_, i) => ({
    x:    Math.random() * innerWidth,
    y:    Math.random() * innerHeight,
    r:    120 + Math.random() * 220,
    hue:  180 + Math.random() * 100,
    vx:   (Math.random() - 0.5) * 0.18,
    vy:   (Math.random() - 0.5) * 0.14,
    phase: Math.random() * Math.PI * 2,
    speed: 0.0004 + Math.random() * 0.0006
  }));

  function drawNebulas(){
    NEBULAS.forEach(n => {
      n.x += n.vx; n.y += n.vy;
      if(n.x < -n.r) n.x = W + n.r;
      if(n.x > W + n.r) n.x = -n.r;
      if(n.y < -n.r) n.y = H + n.r;
      if(n.y > H + n.r) n.y = -n.r;
      const pulse = 1 + Math.sin(T * n.speed * 1000 + n.phase) * 0.12;
      const rr = n.r * pulse;
      const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, rr);
      grad.addColorStop(0,   `hsla(${n.hue},60%,65%,0.055)`);
      grad.addColorStop(0.4, `hsla(${n.hue},55%,55%,0.028)`);
      grad.addColorStop(1,   `hsla(${n.hue},50%,45%,0)`);
      ctx.beginPath();
      ctx.arc(n.x, n.y, rr, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    });
  }

  /* ══════════ 4. HEX GRID ══════════ */
  let hexPts = [];
  const HEX_SIZE = 44;

  function buildHexGrid(){
    hexPts = [];
    const w = HEX_SIZE * 2;
    const h = Math.sqrt(3) * HEX_SIZE;
    const cols = Math.ceil(W / (w * 0.75)) + 2;
    const rows = Math.ceil(H / h) + 2;
    for(let r = -1; r < rows; r++){
      for(let c = -1; c < cols; c++){
        const cx = c * w * 0.75;
        const cy = r * h + (c % 2 === 0 ? 0 : h / 2);
        hexPts.push({ cx, cy });
      }
    }
  }

  function hexPath(cx, cy, s){
    ctx.beginPath();
    for(let i = 0; i < 6; i++){
      const a = Math.PI / 180 * (60 * i - 30);
      const px = cx + s * Math.cos(a);
      const py = cy + s * Math.sin(a);
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawHexGrid(){
    const breath = 0.025 + Math.sin(T * 0.0004) * 0.012;
    ctx.strokeStyle = `rgba(255,255,255,${breath})`;
    ctx.lineWidth   = 0.5;
    hexPts.forEach(({cx, cy}) => {
      hexPath(cx, cy, HEX_SIZE - 1);
      ctx.stroke();
    });
  }

  /* ══════════ 5. SHOOTING STARS ══════════ */
  const shoots = [];
  function spawnShoot(){
    const angle = (Math.random() * 30 + 15) * Math.PI / 180; // 15–45°
    shoots.push({
      x:   Math.random() * W * 1.2 - W * 0.1,
      y:   -10,
      vx:  Math.cos(angle) * (6 + Math.random() * 7),
      vy:  Math.sin(angle) * (6 + Math.random() * 7),
      len: 90 + Math.random() * 140,
      alpha: 1,
      life: 0,
      maxLife: 38 + Math.floor(Math.random() * 25)
    });
  }
  let shootTimer = 0;

  function drawShoots(){
    shootTimer++;
    if(shootTimer > 90 + Math.random() * 120){ shootTimer = 0; spawnShoot(); }

    for(let i = shoots.length - 1; i >= 0; i--){
      const s = shoots[i];
      s.x += s.vx; s.y += s.vy; s.life++;
      s.alpha = Math.max(0, 1 - s.life / s.maxLife);
      if(s.alpha <= 0){ shoots.splice(i, 1); continue; }

      const tail = ctx.createLinearGradient(
        s.x - s.vx * (s.len / s.vx), s.y - s.vy * (s.len / s.vy),
        s.x, s.y
      );
      tail.addColorStop(0, `rgba(255,255,255,0)`);
      tail.addColorStop(1, `rgba(255,255,255,${(s.alpha * 0.9).toFixed(3)})`);
      ctx.beginPath();
      ctx.moveTo(s.x - Math.cos(Math.atan2(s.vy, s.vx)) * s.len,
                 s.y - Math.sin(Math.atan2(s.vy, s.vx)) * s.len);
      ctx.lineTo(s.x, s.y);
      ctx.strokeStyle = tail;
      ctx.lineWidth   = 1.5;
      ctx.stroke();

      /* head glow */
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${s.alpha})`;
      ctx.fill();
    }
  }

  /* ══════════ 6. BOKEH ORBS ══════════ */
  const BOKEH = Array.from({length: 28}, () => ({
    x:  Math.random() * innerWidth,
    y:  Math.random() * innerHeight,
    r:  4 + Math.random() * 18,
    vx: (Math.random() - 0.5) * 0.25,
    vy: (Math.random() - 0.5) * 0.2,
    hue: 180 + Math.random() * 120,
    phase: Math.random() * Math.PI * 2,
    speed: 0.0008 + Math.random() * 0.001
  }));

  function drawBokeh(){
    BOKEH.forEach(b => {
      b.x += b.vx; b.y += b.vy;
      if(b.x < -b.r * 3) b.x = W + b.r * 3;
      if(b.x > W + b.r * 3) b.x = -b.r * 3;
      if(b.y < -b.r * 3) b.y = H + b.r * 3;
      if(b.y > H + b.r * 3) b.y = -b.r * 3;
      const pulse = 1 + Math.sin(T * b.speed * 1000 + b.phase) * 0.3;
      const rr    = b.r * pulse;
      const alpha = 0.08 + Math.sin(T * b.speed * 800 + b.phase) * 0.05;
      const grad  = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, rr * 2.5);
      grad.addColorStop(0,   `hsla(${b.hue},65%,80%,${alpha.toFixed(3)})`);
      grad.addColorStop(0.5, `hsla(${b.hue},60%,70%,${(alpha * 0.4).toFixed(3)})`);
      grad.addColorStop(1,   `hsla(${b.hue},55%,60%,0)`);
      ctx.beginPath();
      ctx.arc(b.x, b.y, rr * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      /* bright core ring */
      ctx.beginPath();
      ctx.arc(b.x, b.y, rr, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${b.hue},70%,90%,${(alpha * 1.6).toFixed(3)})`;
      ctx.lineWidth   = 0.8;
      ctx.stroke();
    });
  }

  /* ══════════ MASTER LOOP ══════════ */
  let last = 0;
  function loop(ts){
    const dt = ts - last; last = ts;
    T += dt;

    /* dark base — semi-transparent so motion blurs nicely */
    ctx.fillStyle = 'rgba(8,10,16,0.32)';
    ctx.fillRect(0, 0, W, H);

    drawNebulas();
    drawAurora();
    drawHexGrid();
    drawStars();
    drawShoots();
    drawBokeh();

    requestAnimationFrame(loop);
  }

  /* kick off */
  resize();
  requestAnimationFrame(loop);
})();

/* ───────────────── SCREEN TRANSITIONS ───────────────── */
function goTo(id, fromId){
  const to   = document.getElementById(id);
  const from = fromId ? document.getElementById(fromId) : document.querySelector('.screen.active');
  if(from && from !== to){
    from.classList.add('exit-left');
    setTimeout(()=>{ from.classList.remove('active','exit-left'); }, 420);
  }
  to.classList.add('enter-right');
  requestAnimationFrame(()=>{
    requestAnimationFrame(()=>{
      to.classList.remove('enter-right');
      to.classList.add('active');
    });
  });
}

/* ───────────────── AVATAR HELPERS ───────────────── */
function mkImg(src){
  const i=new Image(); i.src=src;
  i.style='width:100%;height:100%;object-fit:cover;border-radius:50%;';
  return i;
}
function fillEl(el, src){ el.innerHTML=''; el.appendChild(mkImg(src)); }

/* ───────────────── SETUP: PLAYER 1 ───────────────── */
(function p1Setup(){
  const photoInp = document.getElementById('photo1');
  const nameInp  = document.getElementById('name1');
  const btn      = document.getElementById('btn-p1-next');
  const ai       = document.getElementById('ai1');
  const prog     = document.getElementById('ring-prog1');

  function check(){
    btn.disabled = !(G.p1.photo && G.p1.name);
  }

  photoInp.addEventListener('change', e=>{
    const f = e.target.files[0]; if(!f) return;
    const r = new FileReader();
    r.onload = ev=>{
      G.p1.photo = ev.target.result;
      ai.innerHTML='';
      ai.appendChild(mkImg(ev.target.result));
      prog.style.strokeDashoffset='0';
      check();
    };
    r.readAsDataURL(f);
  });

  nameInp.addEventListener('input', ()=>{
    G.p1.name = nameInp.value.trim();
    check();
  });

  btn.addEventListener('click', ()=>{
    initAC(); tapBtn(); startBgMusic();
    goTo('screen-p2', 'screen-p1');
    setTimeout(()=>document.getElementById('name2').focus(), 600);
  });

  document.getElementById('ring1').addEventListener('click', ()=>{ initAC(); tapBtn(); });
})();

/* ───────────────── SETUP: PLAYER 2 ───────────────── */
(function p2Setup(){
  const photoInp = document.getElementById('photo2');
  const nameInp  = document.getElementById('name2');
  const btn      = document.getElementById('btn-p2-next');
  const ai       = document.getElementById('ai2');
  const prog     = document.getElementById('ring-prog2');

  function check(){
    btn.disabled = !(G.p2.photo && G.p2.name);
  }

  photoInp.addEventListener('change', e=>{
    const f = e.target.files[0]; if(!f) return;
    const r = new FileReader();
    r.onload = ev=>{
      G.p2.photo = ev.target.result;
      ai.innerHTML='';
      ai.appendChild(mkImg(ev.target.result));
      prog.style.strokeDashoffset='0';
      check();
    };
    r.readAsDataURL(f);
  });

  nameInp.addEventListener('input', ()=>{
    G.p2.name = nameInp.value.trim();
    check();
  });

  btn.addEventListener('click', ()=>{
    tapBtn();
    buildVS();
    goTo('screen-vs', 'screen-p2');
  });

  document.getElementById('ring2').addEventListener('click', ()=>tapBtn());
})();

/* ───────────────── VS REVEAL ───────────────── */
function buildVS(){
  fillEl(document.getElementById('vs-av1'), G.p1.photo);
  fillEl(document.getElementById('vs-av2'), G.p2.photo);
  document.getElementById('vs-name1').textContent = G.p1.name.toUpperCase();
  document.getElementById('vs-name2').textContent = G.p2.name.toUpperCase();
}

document.getElementById('btn-vs-start').addEventListener('click', ()=>{
  tapBtn();
  initGame();
  goTo('screen-game', 'screen-vs');
});

/* ───────────────── GAME INIT ───────────────── */
function initGame(){
  G.board = Array(9).fill(0);
  G.turn  = 1;
  G.locked= false;

  fillEl(document.getElementById('hud-av1'), G.p1.photo);
  fillEl(document.getElementById('hud-av2'), G.p2.photo);
  document.getElementById('hud-name1').textContent = G.p1.name;
  document.getElementById('hud-name2').textContent = G.p2.name;
  document.getElementById('hud-s1').textContent = G.scores[1];
  document.getElementById('hud-s2').textContent = G.scores[2];
  document.getElementById('hud-draw').textContent = G.scores.draw;

  renderBoard();
  updateHUD();

  // clear crack canvas
  const cv=document.getElementById('crack-canvas');
  const ctx=cv.getContext('2d');
  ctx.clearRect(0,0,cv.width,cv.height);
  document.getElementById('board-glow').style.opacity='0';
  document.querySelector('.arena-board').style.opacity='1';
  document.querySelector('.arena-board').style.transform='none';
}

function renderBoard(){
  document.querySelectorAll('.cell').forEach((cell,i)=>{
    cell.innerHTML='';
    cell.classList.remove('taken','win');
    if(G.board[i]){
      const ph = G.board[i]===1 ? G.p1.photo : G.p2.photo;
      const img=new Image(); img.src=ph; img.className='cell-img';
      cell.appendChild(img); cell.classList.add('taken');
    }
  });
}

function updateHUD(){
  const ph = G.turn===1 ? G.p1.photo : G.p2.photo;
  const orb = document.getElementById('orb-img');
  orb.innerHTML=''; orb.appendChild(mkImg(ph));

  document.getElementById('hud-p1').classList.toggle('active', G.turn===1);
  document.getElementById('hud-p2').classList.toggle('active', G.turn===2);
}

/* ───────────────── CELL CLICK ───────────────── */
document.getElementById('board').addEventListener('click', e=>{
  const cell = e.target.closest('.cell');
  if(!cell || G.locked) return;
  const i = parseInt(cell.dataset.i);
  if(G.board[i]) return;

  tapCell();

  G.board[i] = G.turn;

  // ripple
  const rip = document.createElement('div');
  rip.className = 'cell-ripple';
  rip.style.background = G.turn===1
    ? 'radial-gradient(circle,rgba(74,144,217,.5),transparent)'
    : 'radial-gradient(circle,rgba(201,79,79,.5),transparent)';
  cell.appendChild(rip);
  setTimeout(()=>rip.remove(), 500);

  // avatar
  const img = new Image();
  img.src = G.turn===1 ? G.p1.photo : G.p2.photo;
  img.className = 'cell-img';
  cell.appendChild(img);
  cell.classList.add('taken');

  // check
  const wl = checkWin();
  if(wl){
    G.locked = true;
    wl.forEach(idx=>document.querySelectorAll('.cell')[idx].classList.add('win'));
    G.scores[G.turn]++;
    document.getElementById(G.turn===1?'hud-s1':'hud-s2').textContent = G.scores[G.turn];
    setTimeout(()=>{ playCrack(); crackBoard(); }, 350);
    setTimeout(()=>{ playWin(); showWinner(G.turn); }, 1150);
    return;
  }
  if(G.board.every(v=>v)){
    G.locked=true;
    G.scores.draw++;
    document.getElementById('hud-draw').textContent = G.scores.draw;
    setTimeout(()=>{ playDraw(); goTo('screen-draw','screen-game'); }, 600);
    return;
  }

  G.turn = G.turn===1 ? 2 : 1;
  updateHUD();
});

function checkWin(){
  for(const l of WINS){
    const [a,b,c]=l;
    if(G.board[a] && G.board[a]===G.board[b] && G.board[a]===G.board[c]) return l;
  }
  return null;
}

/* ───────────────── CRACK ANIMATION ───────────────── */
function crackBoard(){
  const wrap  = document.querySelector('.arena-board-wrap');
  const board = document.querySelector('.arena-board');
  const cv    = document.getElementById('crack-canvas');
  const W = wrap.offsetWidth, H = wrap.offsetHeight;
  cv.width=W; cv.height=H;
  const ctx = cv.getContext('2d');

  // flash white
  cv.style.background='rgba(255,255,255,0.18)';
  setTimeout(()=>cv.style.background='',100);

  // board shake
  board.style.transition='transform .08s ease';
  let sh=0;
  const shakeIv = setInterval(()=>{
    sh++;
    board.style.transform=`translate(${(Math.random()-.5)*10}px,${(Math.random()-.5)*8}px)`;
    if(sh>8){ clearInterval(shakeIv); board.style.transform='none'; }
  },60);

  // crack lines from center
  const cx=W/2, cy=H/2;
  const cracks=[];
  for(let i=0;i<9;i++){
    const a=(Math.random()*Math.PI*2);
    const len=80+Math.random()*Math.max(W,H)*.55;
    cracks.push({ x1:cx,y1:cy, x2:cx+Math.cos(a)*len, y2:cy+Math.sin(a)*len, prog:0 });
  }

  // shards
  const shards=[];
  for(let i=0;i<30;i++){
    const a=Math.random()*Math.PI*2, sp=2+Math.random()*7;
    shards.push({
      x:cx+(Math.random()-.5)*W*.6, y:cy+(Math.random()-.5)*H*.6,
      vx:Math.cos(a)*sp, vy:Math.sin(a)*sp+1,
      rot:0, rs:(Math.random()-.5)*.3,
      alpha:1, pts:mkShardPts(15+Math.random()*35)
    });
  }

  let frame=0, maxF=55;
  board.style.opacity='1';

  function draw(){
    ctx.clearRect(0,0,W,H);

    // draw cracks
    cracks.forEach(ck=>{
      ck.prog=Math.min(1,ck.prog+.08);
      ctx.beginPath();
      ctx.moveTo(ck.x1,ck.y1);
      ctx.lineTo(ck.x1+(ck.x2-ck.x1)*ck.prog, ck.y1+(ck.y2-ck.y1)*ck.prog);
      ctx.strokeStyle=`rgba(255,255,255,${0.6*(1-frame/maxF)})`;
      ctx.lineWidth=1; ctx.stroke();
    });

    // draw shards
    shards.forEach(s=>{
      s.x+=s.vx; s.y+=s.vy; s.vy+=.35;
      s.rot+=s.rs;
      s.alpha=Math.max(0, 1-frame/maxF);
      ctx.save();
      ctx.translate(s.x,s.y); ctx.rotate(s.rot);
      ctx.globalAlpha=s.alpha;
      ctx.beginPath();
      s.pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));
      ctx.closePath();
      ctx.fillStyle=`rgba(170,210,255,${s.alpha*.22})`;
      ctx.strokeStyle=`rgba(255,255,255,${s.alpha*.75})`;
      ctx.lineWidth=1; ctx.fill(); ctx.stroke();
      ctx.restore();
    });

    // fade board
    if(frame>20){
      const f=(frame-20)/(maxF-20);
      board.style.opacity=String(Math.max(0,1-f));
    }

    frame++;
    if(frame<maxF) requestAnimationFrame(draw);
    else{ ctx.clearRect(0,0,W,H); board.style.opacity='0'; }
  }
  draw();
}

function mkShardPts(size){
  const pts=[], sides=3+Math.floor(Math.random()*3);
  for(let i=0;i<sides;i++){
    const a=(i/sides)*Math.PI*2;
    pts.push([Math.cos(a)*size*(0.5+Math.random()*.5), Math.sin(a)*size*(0.5+Math.random()*.5)]);
  }
  return pts;
}

/* ───────────────── WINNER SCREEN ───────────────── */
function showWinner(player){
  const p = player===1 ? G.p1 : G.p2;
  const av= document.getElementById('win-av');
  av.innerHTML='';
  av.appendChild(mkImg(p.photo));
  document.getElementById('win-pname').textContent = p.name;
  launchConfetti();
  goTo('screen-win','screen-game');
}

/* ───────────────── CONFETTI ───────────────── */
function launchConfetti(){
  const layer=document.getElementById('confetti-layer');
  layer.innerHTML='';
  const cols=['#c8a84b','#e6cc78','#4a90d9','#c94f4f','#6bbf99','#d4a0e0','#f5d87a'];
  for(let i=0;i<100;i++){
    const el=document.createElement('div');
    el.className='cf';
    const col=cols[i%cols.length];
    const w=5+Math.random()*9, h=8+Math.random()*12;
    el.style.cssText=`
      left:${Math.random()*100}%;
      width:${w}px;height:${h}px;
      background:${col};
      border-radius:${Math.random()>.5?'50%':'2px'};
      --cr:${Math.random()*720}deg;
      animation-duration:${1.6+Math.random()*2.2}s;
      animation-delay:${Math.random()*.8}s;
      transform:rotate(${Math.random()*360}deg);
    `;
    layer.appendChild(el);
  }
}

/* ───────────────── NAV BUTTONS ───────────────── */
function addTap(id, fn){
  document.getElementById(id).addEventListener('click', ()=>{ tapBtn(); fn(); });
}

addTap('btn-newround', ()=>{
  initGame();
  goTo('screen-game');
  document.getElementById('screen-game').classList.add('active');
  document.querySelectorAll('.screen').forEach(s=>{
    if(s.id!=='screen-game') s.classList.remove('active');
  });
});

addTap('btn-gamehome', ()=>resetToHome());
addTap('btn-rematch', ()=>{
  initGame();
  // just go back to game from winner screen
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active','exit-left'));
  document.getElementById('screen-game').classList.add('active');
});
addTap('btn-winhome', ()=>resetToHome());
addTap('btn-draw-rematch', ()=>{
  initGame();
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active','exit-left'));
  document.getElementById('screen-game').classList.add('active');
});
addTap('btn-drawhome', ()=>resetToHome());

function resetToHome(){
  G.scores={1:0,2:0,draw:0};
  G.p1={name:'',photo:null};
  G.p2={name:'',photo:null};
  stopBgMusic();
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active','exit-left'));
  document.getElementById('screen-p1').classList.add('active');

  // reset form fields
  ['name1','name2'].forEach(id=>document.getElementById(id).value='');
  ['ai1','ai2'].forEach(id=>{
    const el=document.getElementById(id);
    el.innerHTML='<span class="plus-icon">＋</span><span class="upload-hint">TAP TO ADD PHOTO</span>';
  });
  ['ring-prog1','ring-prog2'].forEach(id=>{
    document.getElementById(id).style.strokeDashoffset='339.3';
  });
  document.getElementById('btn-p1-next').disabled=true;
  document.getElementById('btn-p2-next').disabled=true;
}

/* ───────────────── GLOBAL BUTTON SOUND ───────────────── */
// attach tap to all cta-btn and action-btn clicks not already handled
document.querySelectorAll('.cta-btn, .action-btn, .avatar-ring').forEach(btn=>{
  btn.addEventListener('mousedown', ()=>{ if(ac) tapBtn(); });
});
