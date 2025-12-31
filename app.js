/* Football Manageriale - Web MVP
   - Tutto in locale (localStorage)
   - Nessuna libreria esterna
*/

const STORAGE_KEY = "fm_web_mvp_save_v1";

function clamp(x, a, b){ return Math.max(a, Math.min(b, x)); }

// RNG deterministico (mulberry32)
function rng(seed){
  let t = seed >>> 0;
  return function(){
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function uid(prefix="id"){
  return prefix + "_" + Math.random().toString(16).slice(2) + "_" + Date.now().toString(16);
}

function money(n){
  const sign = n < 0 ? "-" : "";
  const v = Math.abs(Math.round(n));
  return sign + "€" + v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return null;
    return JSON.parse(raw);
  }catch{
    return null;
  }
}

function saveState(state){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function resetSave(){
  localStorage.removeItem(STORAGE_KEY);
}

// --- Data generation --------------------------------------------------------

const POS = ["POR","DIF","CEN","ATT"];

function genPlayer(R, pos, ageMin=18, ageMax=33){
  const age = Math.floor(ageMin + R()*(ageMax-ageMin+1));
  const base = 40 + Math.floor(R()*41); // 40..80
  const pot = clamp(base + Math.floor((R()-0.4)*25), 35, 92);

  // Skill per ruolo
  const roleBias = {
    POR: {atk:-25, mid:-20, def:+10, gk:+30, spd:-10},
    DIF: {atk:-15, mid:-5,  def:+18, gk:-30, spd:-3},
    CEN: {atk:+2,  mid:+15, def:+3,  gk:-30, spd:+4},
    ATT: {atk:+20, mid:+5,  def:-12, gk:-30, spd:+6}
  }[pos];

  function statWithBias(b){
    const v = base + b + Math.floor((R()-0.5)*12);
    return clamp(v, 20, 95);
  }

  const stats = {
    atk: statWithBias(roleBias.atk),
    mid: statWithBias(roleBias.mid),
    def: statWithBias(roleBias.def),
    gk:  statWithBias(roleBias.gk),
    spd: statWithBias(roleBias.spd),
    men: clamp(35 + Math.floor(R()*46), 20, 95), // mentalità
    con: clamp(30 + Math.floor(R()*56), 20, 95)  // continuità
  };

  // valore + stipendio
  const overall = Math.round(
    (stats.atk + stats.mid + stats.def + stats.spd + stats.men + stats.con + (pos==="POR"?stats.gk:50)) / 7
  );
  const value = Math.round((overall ** 2) * (pos==="ATT"? 14 : pos==="CEN"? 11 : pos==="DIF"? 9 : 8));
  const wage = Math.round( (overall * 120) + (R()*800) );

  const names = ["Rossi","Bianchi","Verdi","Neri","Conti","Gallo","Marino","Costa","Ferri","Greco","Lombardi","Fontana","Moretti"];
  const first = ["Luca","Marco","Andrea","Matteo","Davide","Simone","Paolo","Giulio","Nicola","Fabio","Enrico","Stefano","Alessio"];
  const fullName = first[Math.floor(R()*first.length)] + " " + names[Math.floor(R()*names.length)];

  return {
    id: uid("p"),
    name: fullName,
    pos,
    age,
    overall,
    potential: pot,
    form: clamp(60 + Math.floor((R()-0.5)*20), 35, 85),
    morale: clamp(60 + Math.floor((R()-0.5)*20), 30, 90),
    stamina: clamp(80 + Math.floor((R()-0.5)*20), 50, 100),
    value,
    wage,
    stats
  };
}

function genTeam(R, name, budget){
  // 2 POR, 7 DIF, 7 CEN, 6 ATT = 22
  const roster = [];
  for(let i=0;i<2;i++) roster.push(genPlayer(R,"POR"));
  for(let i=0;i<7;i++) roster.push(genPlayer(R,"DIF"));
  for(let i=0;i<7;i++) roster.push(genPlayer(R,"CEN"));
  for(let i=0;i<6;i++) roster.push(genPlayer(R,"ATT"));

  return {
    id: uid("t"),
    name,
    budget,
    roster,
    tactics: {
      formation: "4-4-2",
      style: "balanced",
      pressing: 50,
      tempo: 50,
      width: 50
    },
    // stats campionato
    table: {P:0,W:0,D:0,L:0,GF:0,GS:0,PTS:0}
  };
}

function genLeague(seed=20251231){
  const R = rng(seed);
  const names = [
    "Aquila FC","Porto Vecchio","Real Monti","Borgo United","Stella Rossa",
    "Città Alta","Virtus Mare","Olympia Nord","Aurora Calcio","Ferrovia 1921"
  ];

  const teams = names.map((n, i) => genTeam(R, n, 250000 + i*40000));

  // scegli team utente (random o primo)
  const userTeamId = teams[0].id;

  // calendario round-robin (circle method)
  const schedule = buildSchedule(teams.map(t=>t.id)); // array matchdays -> matches
  const market = buildInitialMarket(R, teams, 16);

  return {
    meta: {
      version: 1,
      seed,
      createdAt: new Date().toISOString()
    },
    season: 1,
    matchday: 1, // 1..schedule.length
    userTeamId,
    teams,
    schedule,
    resultsLog: [],
    financeLog: [],
    market
  };
}

// Circle method (even teams)
function buildSchedule(teamIds){
  const ids = [...teamIds];
  const n = ids.length;
  const half = n/2;

  let arr = ids.slice(0);
  const rounds = n-1;
  const firstLeg = [];

  for(let r=0; r<rounds; r++){
    const day = [];
    for(let i=0;i<half;i++){
      const a = arr[i];
      const b = arr[n-1-i];
      // alterna casa/fuori
      if(r % 2 === 0) day.push({home:a, away:b});
      else day.push({home:b, away:a});
    }
    firstLeg.push(day);
    // rotate all but first
    const fixed = arr[0];
    const rest = arr.slice(1);
    rest.unshift(rest.pop());
    arr = [fixed, ...rest];
  }

  // ritorno invertendo casa/fuori
  const secondLeg = firstLeg.map(day => day.map(m => ({home:m.away, away:m.home})));
  return [...firstLeg, ...secondLeg];
}

function buildInitialMarket(R, teams, count){
  // pesca giocatori “in vendita” da squadre random
  const pool = [];
  for(const t of teams){
    for(const p of t.roster){
      pool.push({teamId:t.id, playerId:p.id});
    }
  }
  // shuffle
  for(let i=pool.length-1;i>0;i--){
    const j = Math.floor(R()* (i+1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const list = [];
  for(let i=0;i<count && i<pool.length;i++){
    const ref = pool[i];
    const team = teams.find(x=>x.id===ref.teamId);
    const player = team.roster.find(x=>x.id===ref.playerId);

    const markup = 1.05 + R()*0.35; // 5%..40%
    list.push({
      id: uid("m"),
      fromTeamId: team.id,
      playerSnapshot: JSON.parse(JSON.stringify(player)),
      askPrice: Math.round(player.value * markup)
    });
  }
  return list;
}

// --- Match engine -----------------------------------------------------------

function teamStrength(team){
  // forza basata su overall + forma + morale, con peso ruolo
  const roster = team.roster;
  const byPos = {POR:[], DIF:[], CEN:[], ATT:[]};
  for(const p of roster) byPos[p.pos].push(p);

  function bestAvg(arr, k){
    const s = [...arr].sort((a,b)=>b.overall-a.overall).slice(0,k);
    if(s.length===0) return 45;
    return s.reduce((acc,p)=>acc + (p.overall*0.75 + p.form*0.15 + p.morale*0.10), 0)/s.length;
  }

  const gk  = bestAvg(byPos.POR, 1);
  const def = bestAvg(byPos.DIF, 4);
  const mid = bestAvg(byPos.CEN, 4);
  const att = bestAvg(byPos.ATT, 2);

  // tattica (piccole variazioni)
  const t = team.tactics;
  const styleBonus =
    t.style==="possession" ? {atk:+1, def:+2} :
    t.style==="counter"    ? {atk:+3, def:+0} :
    t.style==="direct"     ? {atk:+2, def:-1} :
                             {atk:+1, def:+1};

  // pressing alto: +recuperi ma -stanchezza
  const press = (t.pressing-50)/50; // -1..+1
  const tempo = (t.tempo-50)/50;
  const width = (t.width-50)/50;

  const atk = att*0.55 + mid*0.30 + (50+10*tempo+6*width) + styleBonus.atk;
  const dff = def*0.55 + mid*0.20 + gk*0.25 + (50+10*press-6*tempo) + styleBonus.def;

  return {atk, dff};
}

function simulateMatch(state, homeId, awayId){
  const seed = (state.meta.seed + state.season*1000 + state.matchday*17) >>> 0;
  const R = rng(seed ^ hashStr(homeId) ^ (hashStr(awayId)<<1));

  const home = state.teams.find(t=>t.id===homeId);
  const away = state.teams.find(t=>t.id===awayId);

  const hs = teamStrength(home);
  const as = teamStrength(away);

  // vantaggio casa
  hs.atk += 3.5; hs.dff += 2.0;

  // converti in expected goals (semplice, controllato)
  const hXG = clamp(((hs.atk - as.dff) / 30) + 1.25 + (R()-0.5)*0.25, 0.2, 3.4);
  const aXG = clamp(((as.atk - hs.dff) / 30) + 1.05 + (R()-0.5)*0.25, 0.1, 3.0);

  const hGoals = sampleGoals(R, hXG);
  const aGoals = sampleGoals(R, aXG);

  // stanchezza: pressing+tempo alti consumano
  applyFatigue(home,  R, true);
  applyFatigue(away,  R, false);

  // update table stats
  updateTable(home, away, hGoals, aGoals);

  // finanze: incasso casa
  const attendance = Math.round(2500 + R()*4500);
  const ticket = 12 + Math.round(R()*8);
  const income = attendance * ticket;
  home.budget += income;
  state.financeLog.unshift({
    id: uid("f"),
    when: nowStamp(state),
    text: `Incasso stadio: ${home.name} +${money(income)} (${attendance} spett.)`,
    delta: income
  });

  return {
    homeId, awayId,
    homeName: home.name,
    awayName: away.name,
    score: `${hGoals}-${aGoals}`,
    hGoals, aGoals,
    hXG: +hXG.toFixed(2),
    aXG: +aXG.toFixed(2)
  };
}

function sampleGoals(R, xg){
  // Poisson-ish quick sampler
  let goals = 0;
  let p = Math.exp(-xg);
  let s = p;
  const u = R();
  while(u > s && goals < 7){
    goals++;
    p = p * xg / goals;
    s += p;
  }
  return goals;
}

function updateTable(home, away, hg, ag){
  home.table.P++; away.table.P++;
  home.table.GF += hg; home.table.GS += ag;
  away.table.GF += ag; away.table.GS += hg;

  if(hg>ag){
    home.table.W++; away.table.L++; home.table.PTS += 3;
    shiftMorale(home, +3); shiftMorale(away, -3);
  }else if(hg<ag){
    away.table.W++; home.table.L++; away.table.PTS += 3;
    shiftMorale(away, +3); shiftMorale(home, -3);
  }else{
    home.table.D++; away.table.D++;
    home.table.PTS += 1; away.table.PTS += 1;
    shiftMorale(home, +1); shiftMorale(away, +1);
  }
}

function shiftMorale(team, delta){
  for(const p of team.roster){
    p.morale = clamp(p.morale + delta + Math.floor((Math.random()-0.5)*2), 20, 95);
  }
}

function applyFatigue(team, R, isHome){
  const t = team.tactics;
  const cost = 6 + (t.pressing/20) + (t.tempo/25); // ~6..13
  for(const p of team.roster){
    const drift = (R()-0.5)*4;
    p.stamina = clamp(p.stamina - cost + drift, 35, 100);
    // forma leggermente legata a stamina e morale
    const formDelta = (p.morale-60)/40 + (p.stamina-70)/35 + (R()-0.5);
    p.form = clamp(p.form + formDelta, 25, 95);
  }
}

// hash string
function hashStr(s){
  let h = 2166136261 >>> 0;
  for(let i=0;i<s.length;i++){
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// --- Game loop --------------------------------------------------------------

function nowStamp(state){
  return `Stag.${state.season} · G${state.matchday}`;
}

function sortTable(teams){
  return [...teams].sort((a,b)=>{
    if(b.table.PTS !== a.table.PTS) return b.table.PTS - a.table.PTS;
    const gdA = a.table.GF - a.table.GS;
    const gdB = b.table.GF - b.table.GS;
    if(gdB !== gdA) return gdB - gdA;
    return b.table.GF - a.table.GF;
  });
}

function simulateMatchday(state){
  const dayIdx = state.matchday - 1;
  if(dayIdx < 0 || dayIdx >= state.schedule.length){
    // nuova stagione
    newSeason(state);
    return [];
  }

  const matches = state.schedule[dayIdx];
  const results = [];

  for(const m of matches){
    results.push(simulateMatch(state, m.home, m.away));
  }

  state.resultsLog = [...results.map(r=>({
    id: uid("r"),
    when: nowStamp(state),
    ...r
  })), ...state.resultsLog].slice(0, 40);

  state.matchday += 1;

  // pagamenti stipendi ogni 4 giornate
  if((state.matchday-1) % 4 === 0){
    payWages(state);
  }

  return results;
}

function payWages(state){
  for(const t of state.teams){
    const wages = t.roster.reduce((acc,p)=>acc+p.wage,0);
    t.budget -= wages;
    state.financeLog.unshift({
      id: uid("f"),
      when: nowStamp(state),
      text: `Stipendi pagati: ${t.name} -${money(wages)}`,
      delta: -wages
    });
  }
  // taglia log
  state.financeLog = state.financeLog.slice(0, 60);
}

function newSeason(state){
  state.season += 1;
  state.matchday = 1;

  // reset classifica
  for(const t of state.teams){
    t.table = {P:0,W:0,D:0,L:0,GF:0,GS:0,PTS:0};
    // recupero stamina
    for(const p of t.roster){
      p.stamina = clamp(p.stamina + 25, 55, 100);
      p.form = clamp(p.form + 6, 35, 95);
      p.morale = clamp(p.morale + 3, 30, 95);
      // età e micro-crescita potenziale giovani
      p.age += 1;
      if(p.age <= 22 && p.overall < p.potential){
        p.overall = clamp(p.overall + (Math.random()<0.55 ? 1 : 0), 20, 95);
      }
      // rivaluta valore/stipendio
      p.value = Math.round((p.overall ** 2) * (p.pos==="ATT"? 14 : p.pos==="CEN"? 11 : p.pos==="DIF"? 9 : 8));
      p.wage = Math.round((p.overall * 120) + (Math.random()*800));
    }
  }

  // rigenera mercato
  const R = rng((state.meta.seed + state.season*999) >>> 0);
  state.market = buildInitialMarket(R, state.teams, 16);

  state.resultsLog.unshift({
    id: uid("r"),
    when: `Stag.${state.season} · PRE`,
    homeName:"—",
    awayName:"—",
    score:"—",
    note:`Inizio stagione ${state.season}`
  });
}

// --- Market ----------------------------------------------------------------

function findTeam(state, id){ return state.teams.find(t=>t.id===id); }

function removePlayerFromTeam(team, playerId){
  const idx = team.roster.findIndex(p=>p.id===playerId);
  if(idx >= 0) return team.roster.splice(idx,1)[0];
  return null;
}

function addPlayerToTeam(team, player){
  team.roster.push(player);
}

function buyFromMarket(state, marketId){
  const offer = state.market.find(m=>m.id===marketId);
  if(!offer) return {ok:false, msg:"Offerta non trovata."};

  const userTeam = findTeam(state, state.userTeamId);
  const seller = findTeam(state, offer.fromTeamId);
  const price = offer.askPrice;

  if(userTeam.budget < price) return {ok:false, msg:"Budget insufficiente."};

  // trasferimento: rimuovi vero giocatore dal venditore
  const sold = removePlayerFromTeam(seller, offer.playerSnapshot.id);
  if(!sold){
    // fallback: usa snapshot
    // (in caso di incoerenza salvataggio)
  }

  // paga
  userTeam.budget -= price;
  seller.budget += price;

  // aggiungi alla rosa utente (clona snapshot per coerenza)
  const newP = JSON.parse(JSON.stringify(offer.playerSnapshot));
  // piccolo shock ambientamento
  newP.morale = clamp(newP.morale - 3, 20, 95);
  addPlayerToTeam(userTeam, newP);

  state.financeLog.unshift({
    id: uid("f"),
    when: nowStamp(state),
    text: `Acquisto: ${newP.name} (${newP.pos}) -${money(price)}`,
    delta: -price
  });
  state.financeLog.unshift({
    id: uid("f"),
    when: nowStamp(state),
    text: `Vendita: ${newP.name} a ${userTeam.name} +${money(price)}`,
    delta: +price
  });

  // rimuovi dal mercato
  state.market = state.market.filter(m=>m.id!==marketId);

  return {ok:true, msg:`Acquistato ${newP.name} per ${money(price)}.`};
}

function listUserSellCandidates(state){
  const userTeam = findTeam(state, state.userTeamId);
  // vendibili: tutti tranne i migliori 2 per ruolo (per evitare svuotamento)
  const byPos = {POR:[],DIF:[],CEN:[],ATT:[]};
  for(const p of userTeam.roster) byPos[p.pos].push(p);
  for(const k of Object.keys(byPos)){
    byPos[k].sort((a,b)=>b.overall-a.overall);
  }
  const protectedIds = new Set([
    ...byPos.POR.slice(0,1).map(p=>p.id),
    ...byPos.DIF.slice(0,2).map(p=>p.id),
    ...byPos.CEN.slice(0,2).map(p=>p.id),
    ...byPos.ATT.slice(0,1).map(p=>p.id),
  ]);
  return userTeam.roster.filter(p=>!protectedIds.has(p.id));
}

function sellPlayer(state, playerId){
  const userTeam = findTeam(state, state.userTeamId);
  const p = removePlayerFromTeam(userTeam, playerId);
  if(!p) return {ok:false, msg:"Giocatore non trovato."};

  const R = rng((state.meta.seed ^ hashStr(p.id) ^ (state.matchday*31))>>>0);
  const factor = 0.85 + R()*0.25; // 0.85..1.10
  const price = Math.round(p.value * factor);

  userTeam.budget += price;
  state.financeLog.unshift({
    id: uid("f"),
    when: nowStamp(state),
    text: `Vendita: ${p.name} +${money(price)}`,
    delta: +price
  });

  return {ok:true, msg:`Venduto ${p.name} per ${money(price)}.`};
}

// --- UI --------------------------------------------------------------------

let STATE = null;

const $ = (sel)=>document.querySelector(sel);

function render(){
  if(!STATE) return;

  const userTeam = findTeam(STATE, STATE.userTeamId);

  $("#uiTeamName").textContent = userTeam.name;
  $("#uiSeason").textContent = STATE.season;
  $("#uiMatchday").textContent = `${Math.min(STATE.matchday, STATE.schedule.length)}/${STATE.schedule.length}`;
  $("#uiBudget").textContent = money(userTeam.budget);

  renderLastResults();
  renderTable();
  renderNextMatch();
  renderRoster();
  renderTactics();
  renderSchedule();
  renderMarket();
  renderFinance();
}

function renderLastResults(){
  const box = $("#uiLastResults");
  box.innerHTML = "";
  const items = STATE.resultsLog.slice(0, 8);
  if(items.length===0){
    box.innerHTML = `<div class="muted">Nessun risultato ancora.</div>`;
    return;
  }
  for(const r of items){
    const line = document.createElement("div");
    line.className = "listitem";
    const note = r.note ? `<div class="tag">${r.note}</div>` : "";
    line.innerHTML = `
      <div class="tag">${r.when}</div>
      <div><b>${r.homeName}</b> ${r.score} <b>${r.awayName}</b></div>
      ${r.hXG!=null ? `<div class="tag">xG ${r.hXG} - ${r.aXG}</div>` : ""}
      ${note}
    `;
    box.appendChild(line);
  }
}

function renderTable(){
  const box = $("#uiTable");
  const rows = sortTable(STATE.teams);
  let html = `<table class="table">
    <thead><tr>
      <th>#</th><th>Squadra</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GS</th><th>PTS</th>
    </tr></thead><tbody>`;
  rows.forEach((t,i)=>{
    const isUser = t.id===STATE.userTeamId;
    html += `<tr>
      <td>${i+1}</td>
      <td>${isUser ? "👉 " : ""}${t.name}</td>
      <td>${t.table.P}</td><td>${t.table.W}</td><td>${t.table.D}</td><td>${t.table.L}</td>
      <td>${t.table.GF}</td><td>${t.table.GS}</td>
      <td><b>${t.table.PTS}</b></td>
    </tr>`;
  });
  html += `</tbody></table>`;
  box.innerHTML = html;
}

function renderNextMatch(){
  const box = $("#uiNextMatch");
  const hint = $("#uiHint");
  const dayIdx = STATE.matchday - 1;
  if(dayIdx >= STATE.schedule.length){
    box.textContent = "Stagione conclusa: la prossima simulazione avvia una nuova stagione.";
    hint.textContent = "";
    return;
  }
  const matches = STATE.schedule[dayIdx];
  const userTeam = findTeam(STATE, STATE.userTeamId);
  const m = matches.find(x=>x.home===userTeam.id || x.away===userTeam.id);
  if(!m){
    box.textContent = "Nessuna partita trovata (errore calendario).";
    hint.textContent = "";
    return;
  }
  const home = findTeam(STATE, m.home).name;
  const away = findTeam(STATE, m.away).name;
  box.textContent = `${home} vs ${away}`;

  const hs = teamStrength(findTeam(STATE, m.home));
  const as = teamStrength(findTeam(STATE, m.away));
  const delta = (hs.atk+hs.dff) - (as.atk+as.dff);
  const msg = delta > 8 ? "Sei favorito." : delta < -8 ? "Partita difficile." : "Equilibrio.";
  hint.textContent = `Indicazione: ${msg}`;
}

function renderRoster(){
  const box = $("#uiRoster");
  const userTeam = findTeam(STATE, STATE.userTeamId);
  const roster = [...userTeam.roster].sort((a,b)=>{
    if(a.pos!==b.pos) return POS.indexOf(a.pos)-POS.indexOf(b.pos);
    return b.overall-a.overall;
  });

  let html = `<table class="table">
    <thead><tr>
      <th>Nome</th><th>Ruolo</th><th>Età</th><th>OVR</th><th>Forma</th><th>Morale</th><th>Stam</th><th>Valore</th><th>Stip.</th>
    </tr></thead><tbody>`;
  for(const p of roster){
    html += `<tr>
      <td>${p.name}</td>
      <td>${p.pos}</td>
      <td>${p.age}</td>
      <td><b>${p.overall}</b></td>
      <td>${Math.round(p.form)}</td>
      <td>${Math.round(p.morale)}</td>
      <td>${Math.round(p.stamina)}</td>
      <td>${money(p.value)}</td>
      <td>${money(p.wage)}</td>
    </tr>`;
  }
  html += `</tbody></table>`;
  box.innerHTML = html;
}

function renderTactics(){
  const userTeam = findTeam(STATE, STATE.userTeamId);
  $("#uiFormation").value = userTeam.tactics.formation;
  $("#uiStyle").value = userTeam.tactics.style;

  $("#uiPressing").value = userTeam.tactics.pressing;
  $("#uiTempo").value = userTeam.tactics.tempo;
  $("#uiWidth").value = userTeam.tactics.width;

  $("#uiPressingVal").textContent = userTeam.tactics.pressing;
  $("#uiTempoVal").textContent = userTeam.tactics.tempo;
  $("#uiWidthVal").textContent = userTeam.tactics.width;
}

function renderSchedule(){
  const box = $("#uiSchedule");
  const dayIdx = STATE.matchday - 1;
  let html = "";

  // mostra 4 giornate: precedente, corrente, 2 successive (se possibile)
  const start = clamp(dayIdx-1, 0, STATE.schedule.length-1);
  const end = clamp(dayIdx+2, 0, STATE.schedule.length-1);

  for(let d=start; d<=end; d++){
    html += `<div class="listitem">
      <div class="tag"><b>Giornata ${d+1}</b></div>
      <div class="hr"></div>
    `;
    for(const m of STATE.schedule[d]){
      const home = findTeam(STATE, m.home).name;
      const away = findTeam(STATE, m.away).name;
      html += `<div>${home} vs ${away}</div>`;
    }
    html += `</div>`;
  }
  box.innerHTML = html;
}

function renderMarket(){
  const listBox = $("#uiMarketList");
  const dealBox = $("#uiDealBox");
  const userTeam = findTeam(STATE, STATE.userTeamId);

  let html = `<div class="muted">Budget attuale: <b>${money(userTeam.budget)}</b></div><div class="hr"></div>`;
  html += `<table class="table">
    <thead><tr>
      <th>Giocatore</th><th>Ruolo</th><th>OVR</th><th>Età</th><th>Prezzo</th><th></th>
    </tr></thead><tbody>`;

  for(const m of STATE.market){
    const p = m.playerSnapshot;
    html += `<tr>
      <td>${p.name}</td>
      <td>${p.pos}</td>
      <td><b>${p.overall}</b></td>
      <td>${p.age}</td>
      <td>${money(m.askPrice)}</td>
      <td><button data-buy="${m.id}">Compra</button></td>
    </tr>`;
  }
  html += `</tbody></table>`;

  // vendite
  const sell = listUserSellCandidates(STATE);
  html += `<div class="hr"></div><div class="card-title">Vendi un giocatore</div>`;
  html += `<table class="table">
    <thead><tr>
      <th>Giocatore</th><th>Ruolo</th><th>OVR</th><th>Valore</th><th></th>
    </tr></thead><tbody>`;
  for(const p of sell){
    html += `<tr>
      <td>${p.name}</td><td>${p.pos}</td><td><b>${p.overall}</b></td><td>${money(p.value)}</td>
      <td><button data-sell="${p.id}">Vendi</button></td>
    </tr>`;
  }
  html += `</tbody></table>`;

  listBox.innerHTML = html;
  dealBox.innerHTML = `<div class="muted">Compra o vendi usando i pulsanti nella lista.</div>`;

  // wire buttons
  listBox.querySelectorAll("button[data-buy]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const id = btn.getAttribute("data-buy");
      const res = buyFromMarket(STATE, id);
      dealBox.innerHTML = `<div class="${res.ok ? "good":"bad"}"><b>${res.msg}</b></div>`;
      render(); // aggiorna tutto
    });
  });
  listBox.querySelectorAll("button[data-sell]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const id = btn.getAttribute("data-sell");
      const res = sellPlayer(STATE, id);
      dealBox.innerHTML = `<div class="${res.ok ? "good":"bad"}"><b>${res.msg}</b></div>`;
      render();
    });
  });
}

function renderFinance(){
  const userTeam = findTeam(STATE, STATE.userTeamId);
  const wageSum = userTeam.roster.reduce((a,p)=>a+p.wage,0);

  $("#uiFinance").innerHTML = `
    <div class="kv">
      <div>Budget</div><div class="strong">${money(userTeam.budget)}</div>
      <div>Stipendi (tot)</div><div class="strong">${money(wageSum)}</div>
      <div>Mercato (n. offerte)</div><div class="strong">${STATE.market.length}</div>
      <div>Log movimenti</div><div class="strong">${STATE.financeLog.length}</div>
    </div>
    <div class="hr"></div>
    <div class="muted">Gli stipendi vengono pagati ogni 4 giornate.</div>
  `;

  const logBox = $("#uiFinanceLog");
  logBox.innerHTML = "";
  const items = STATE.financeLog.slice(0, 12);
  if(items.length===0){
    logBox.innerHTML = `<div class="muted">Nessun movimento.</div>`;
    return;
  }
  for(const it of items){
    const row = document.createElement("div");
    row.className = "listitem";
    row.innerHTML = `
      <div class="tag">${it.when}</div>
      <div>${it.text}</div>
      <div class="tag ${it.delta>=0 ? "good":"bad"}">${it.delta>=0?"+":""}${money(it.delta)}</div>
    `;
    logBox.appendChild(row);
  }
}

function bindUI(){
  // tabs
  document.querySelectorAll(".navbtn").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      document.querySelectorAll(".navbtn").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      const tabId = btn.getAttribute("data-tab");
      document.querySelectorAll(".tab").forEach(t=>t.classList.remove("active"));
      document.getElementById(tabId).classList.add("active");
    });
  });

  // career actions
  $("#btnNew").addEventListener("click", ()=>{
    STATE = genLeague((Date.now() >>> 0));
    saveState(STATE);
    render();
  });

  $("#btnSave").addEventListener("click", ()=>{
    saveState(STATE);
    alert("Salvato!");
  });

  $("#btnReset").addEventListener("click", ()=>{
    resetSave();
    alert("Salvataggio eliminato. Ricarica la pagina per ricominciare.");
  });

  // simulation
  $("#btnSimDay").addEventListener("click", ()=>{
    simulateMatchday(STATE);
    saveState(STATE);
    render();
  });

  $("#btnSimWeek").addEventListener("click", ()=>{
    for(let i=0;i<4;i++) simulateMatchday(STATE);
    saveState(STATE);
    render();
  });

  // tactics binds
  $("#uiFormation").addEventListener("change", (e)=>{
    const userTeam = findTeam(STATE, STATE.userTeamId);
    userTeam.tactics.formation = e.target.value;
    saveState(STATE);
    renderTactics();
    renderNextMatch();
  });

  $("#uiStyle").addEventListener("change", (e)=>{
    const userTeam = findTeam(STATE, STATE.userTeamId);
    userTeam.tactics.style = e.target.value;
    saveState(STATE);
    renderNextMatch();
  });

  function bindRange(id, field, valId){
    $(id).addEventListener("input", (e)=>{
      const userTeam = findTeam(STATE, STATE.userTeamId);
      userTeam.tactics[field] = parseInt(e.target.value, 10);
      $(valId).textContent = userTeam.tactics[field];
      renderNextMatch();
    });
    $(id).addEventListener("change", ()=>{
      saveState(STATE);
    });
  }

  bindRange("#uiPressing","pressing","#uiPressingVal");
  bindRange("#uiTempo","tempo","#uiTempoVal");
  bindRange("#uiWidth","width","#uiWidthVal");
}

function init(){
  STATE = loadState() || genLeague(20251231);
  bindUI();
  render();
}

init();
