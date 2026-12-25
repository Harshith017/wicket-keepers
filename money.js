/* ====================== Money views ======================
   Home, Bills and Usage. Everything here is worked out from the same bills
   and payments as the balances (billShares / computeSettlements) — nothing
   extra is stored in the database.
   Monthly limits are personal, so they live only on this phone. */

var EVERYDAY = "daily";                 // bill.trip value for bills that aren't part of a trip
var billF = { q:"", cat:"", who:"", scope:"", from:"", to:"", mine:false };
var billsShown = 40;
var U = { who:"me", range:"month", scope:"", from:"", to:"", unit:"" };
var MONTH_LONG = ["January","February","March","April","May","June","July","August","September","October","November","December"];

function isEveryday(b){ var t = billTrip(b); return t === EVERYDAY || t === ""; }
function myShare(b){ return Number(billShares(b)[S.me]) || 0; }
function catById(id){
  for(var i=0;i<CATEGORIES.length;i++) if(CATEGORIES[i].id === id) return CATEGORIES[i];
  return CATEGORIES[CATEGORIES.length-1];
}
function sumOf(list, fn){ return round2(list.reduce(function(s,b){ return s + fn(b); }, 0)); }
function plural(n, w){ return n + " " + w + (n === 1 ? "" : "s"); }
function monthStart(d){ return new Date(d.getFullYear(), d.getMonth(), 1); }
function monthEnd(d){ return new Date(d.getFullYear(), d.getMonth()+1, 0); }
function inRange(b, from, to){ return !!b.billDate && b.billDate >= from && b.billDate <= to; }
function dayCount(a, b){ return Math.round((b - a) / 86400000) + 1; }
function scopeOk(b, scope){
  if(!scope) return true;
  if(scope === "everyday") return isEveryday(b);
  if(scope === "trip") return hasTrip() && billTrip(b) === S.settings.tripId;
  return !isEveryday(b) && !(hasTrip() && billTrip(b) === S.settings.tripId);   // "old"
}
/** Everyday / this trip / earlier trips — only the ones that have a meaning here. */
function scopeOptions(){
  var out = [["", "Everything"]], old = S.bills.some(function(b){ return scopeOk(b, "old"); });
  if(!hasTrip() && !old) return [];
  out.push(["everyday", "Everyday"]);
  if(hasTrip()) out.push(["trip", tripTitle()]);
  if(old) out.push(["old", "Earlier trips"]);
  return out;
}

/* ---------- personal monthly limits (this phone only) ---------- */

function getLimits(){
  var o = null;
  try{ o = JSON.parse(lsGet("pw_limits_" + S.me) || "null"); }catch(e){}
  var out = { all:0, cats:{} };
  if(o && typeof o === "object"){
    out.all = Math.max(0, Number(o.all) || 0);
    CATEGORIES.forEach(function(c){ var v = o.cats && Number(o.cats[c.id]); if(v > 0) out.cats[c.id] = v; });
  }
  return out;
}
function monthSpend(){
  var now = new Date(), a = dateToYmd(monthStart(now)), b = dateToYmd(monthEnd(now));
  var r = { total:0, cats:{} };
  S.bills.forEach(function(x){
    if(!inRange(x, a, b)) return;
    var v = myShare(x), k = catById(x.category).id;
    r.total += v; r.cats[k] = (r.cats[k] || 0) + v;
  });
  r.total = round2(r.total);
  return r;
}
/** Bar with a tick for where an even month would be today. */
function limitBar(spent, limit){
  var now = new Date(), pace = now.getDate() / monthEnd(now).getDate() * 100;
  return '<div class="lim-bar"><div class="lim-fill'+(spent > limit ? ' over' : '')+'" style="width:'+Math.min(100, spent/limit*100).toFixed(1)+'%"></div>'+
    '<span class="lim-pace" style="left:'+pace.toFixed(1)+'%"></span></div>';
}
function limitText(spent, limit){
  return spent > limit ? '<span class="neg">'+inrWhole(spent-limit)+' over</span>' : inrWhole(limit-spent)+' left';
}
function openLimitsSheet(){
  var L = getLimits(), m = monthSpend();
  function inp(id, v){ return '<div class="amount-field" style="width:130px;"><span class="rupee">₹</span><input type="number" inputmode="numeric" class="split-input" data-lim="'+id+'" style="width:100%;padding-left:24px;" value="'+(v || "")+'" placeholder="No limit"></div>'; }
  openSheetHtml(
    '<h3>Your monthly limits</h3>'+
    '<div class="muted" style="font-size:13px;margin:-6px 0 14px;line-height:1.45;">On your share of bills, starting fresh on the 1st. Only you see them, and they stay on this phone.</div>'+
    '<div class="field"><label>Overall</label><div class="split-row"><span style="flex:1;font-size:13.5px;">Everything <span class="muted">· '+inrWhole(m.total)+' so far</span></span>'+inp("all", L.all)+'</div></div>'+
    '<div class="field"><label>By category <span class="muted">(optional)</span></label>'+
      CATEGORIES.map(function(c){ return '<div class="split-row"><span style="flex:1;font-size:13.5px;">'+c.icon+' '+esc(c.label)+(m.cats[c.id] ? ' <span class="muted">· '+inrWhole(m.cats[c.id])+'</span>' : '')+'</span>'+inp(c.id, L.cats[c.id])+'</div>'; }).join("")+'</div>'+
    '<div class="sheet-actions"><button class="btn btn-brand" id="lim-save">Save limits</button></div>',
    function(el){
      guardSheet(el, "Close without saving your limits?");
      el.querySelector("#lim-save").addEventListener("click", function(){
        var o = { all:0, cats:{} };
        el.querySelectorAll("[data-lim]").forEach(function(i){
          var v = Math.max(0, Math.round(Number(i.value) || 0));
          if(i.dataset.lim === "all") o.all = v; else if(v) o.cats[i.dataset.lim] = v;
        });
        lsSet("pw_limits_" + S.me, JSON.stringify(o));
        closeSheet(); render(); toast("Limits saved");
      });
    }
  );
}

/* ---------- Home ---------- */

function headerLine(){
  var now = new Date(), a = dateToYmd(monthStart(now)), b = dateToYmd(monthEnd(now));
  var l = S.bills.filter(function(x){ return inRange(x, a, b); });
  return MONTH_LONG[now.getMonth()] + " · " + (l.length ? "group spent " + inrWhole(sumOf(l, function(x){ return x.amount; })) : "no bills yet");
}

function payRowHtml(t){
  var toMe = t.to === S.me, other = person(toMe ? t.from : t.to), btns;
  if(toMe){
    btns = '<button class="btn btn-ghost btn-sm" data-action="remind" data-from="'+esc(t.from)+'" data-amount="'+t.amount+'">Remind</button>'+
      '<button class="btn btn-ghost btn-sm" data-action="mark-paid" data-from="'+esc(t.from)+'" data-to="'+esc(t.to)+'" data-amount="'+t.amount+'">Got it</button>';
  } else {
    btns = (other.upi ? '<a class="btn btn-brand btn-sm" href="'+esc(upiPayUrl(other.upi, other.name, t.amount))+'">Pay by UPI</a>'+
        '<button class="btn btn-ghost btn-sm" data-action="copy-upi" data-id="'+esc(t.to)+'">Copy UPI</button>' : '')+
      '<button class="btn btn-ghost btn-sm" data-action="mark-paid" data-from="'+esc(t.from)+'" data-to="'+esc(t.to)+'" data-amount="'+t.amount+'">Mark paid</button>';
  }
  return '<div class="pay-row"><div class="pay-top">'+avatarHtml(other.email)+
      '<div class="p-name">'+(toMe ? esc(other.name)+' owes you' : 'Pay '+esc(other.name))+
        (!toMe && !other.upi ? '<div class="p-sub">No UPI ID added yet</div>' : '')+'</div>'+
      '<div class="p-amt '+(toMe ? 'pos' : 'neg')+'">'+inr(t.amount)+'</div></div>'+
    '<div class="settle-actions">'+btns+'</div></div>';
}

function tripStripHtml(){
  if(!hasTrip()) return typeof plannerNowCard === "function" ? plannerNowCard() : "";
  var today = todayYmd(), start = dateToYmd(tripStart()), end = dateToYmd(dayDate(tripLength())), line;
  if(today < start){ var n = dayCount(new Date(ymdToDate(today)), tripStart()) - 1; line = plural(n, "day") + " to go · " + tripRangeLabel(); }
  else if(today > end) return typeof plannerNowCard === "function" ? plannerNowCard() : "";
  else {
    var d = S.itinerary.filter(function(x){ return dateToYmd(x.dateObj) === today; })[0];
    line = d ? "Today: " + d.title : "On now";
  }
  return '<div class="card plan-cta" data-action="goto-trip"><div class="plan-cta-ic">✈️</div>'+
    '<div style="flex:1;min-width:0;"><div class="strip-t">'+esc(tripTitle())+'</div><div class="p-sub" style="font-size:12.5px;">'+esc(line)+'</div></div><div class="row-chev">›</div></div>';
}

function viewHome(){
  var bal = computeBalances(), mine = bal[S.me] || 0, all = computeSettlements(bal);
  var pay = all.filter(function(t){ return t.from === S.me; }), get = all.filter(function(t){ return t.to === S.me; });
  var state = mine > 0.005 ? ["You’re owed", inr(mine), "pos"] : mine < -0.005 ? ["You owe", inr(-mine), "neg"] : ["You’re all square", "₹0", ""];
  var hero = '<button class="card home-hero" data-action="person-breakdown" data-id="'+esc(S.me)+'">'+
      '<span class="hh-lbl">'+state[0]+'</span><span class="hh-amt '+state[2]+'">'+state[1]+'</span>'+
      '<span class="hh-why">'+(S.bills.length ? 'See how it adds up ›' : 'Add your first bill with the + button')+'</span></button>';

  var todo = "";
  if(pay.length) todo += '<div class="section-label">What to do</div><div class="card">'+pay.map(payRowHtml).join("")+'</div>';
  if(get.length) todo += '<div class="section-label">Waiting on</div><div class="card">'+get.map(payRowHtml).join("")+'</div>';

  // This month, against last month by the same day
  var now = new Date(), m = monthSpend(), L = getLimits();
  var pm = new Date(now.getFullYear(), now.getMonth()-1, 1), pEnd = new Date(pm.getFullYear(), pm.getMonth(), Math.min(now.getDate(), monthEnd(pm).getDate()));
  var prev = sumOf(S.bills.filter(function(b){ return inRange(b, dateToYmd(pm), dateToYmd(pEnd)); }), myShare);
  var month = '<div class="section-label">Your spending</div><div class="card tappable" data-action="goto-usage">'+
      '<div class="mo-top"><div><div class="p-sub" style="font-size:12.5px;">'+MONTH_LONG[now.getMonth()]+' so far</div><div class="mo-amt">'+inrWhole(m.total)+'</div></div>'+
        '<div class="mo-side">'+(L.all ? limitText(m.total, L.all) : '')+'</div></div>'+
      (L.all ? limitBar(m.total, L.all) : '')+
      '<div class="muted" style="font-size:12.5px;margin-top:8px;">'+(prev > 0 ? inrWhole(prev)+' by this day in '+MONTH_LONG[pm.getMonth()] : 'Your share of every bill this month')+'</div></div>'+
    (L.all ? '' : '<button class="btn btn-ghost btn-sm" data-action="limits" style="margin:0 0 4px;">Set a monthly limit</button>');

  var recent = sortBills(S.bills).slice(0, 4);
  var rec = recent.length ? '<div class="section-label sl-row">Latest bills<button class="link-btn" data-action="all-bills">See all '+S.bills.length+'</button></div>'+
      '<div class="card">'+recent.map(billRowHtml).join("")+'</div>' : '';

  var people = S.people.map(function(p){
    var v = bal[p.email] || 0, bd = computeBreakdown(p.email);
    return '<div class="person-row tappable" data-action="person-breakdown" data-id="'+esc(p.email)+'">'+avatarHtml(p.email)+
      '<div class="p-name">'+esc(p.name)+(p.email===S.me?'<span class="you-tag">You</span>':'')+
        '<div class="p-sub">paid '+inrWhole(bd.paid/100)+' · share '+inrWhole(bd.share/100)+'</div></div>'+
      '<div style="text-align:right;"><div class="p-amt '+(v>0.005?"pos":v<-0.005?"neg":"")+'">'+(Math.abs(v)<0.005 ? "₹0" : inr(Math.abs(v)))+'</div>'+
        '<div class="p-sub">'+(v>0.005?"is owed":v<-0.005?"owes":"settled")+'</div></div><div class="row-chev">›</div></div>';
  }).join("");

  return hero + todo + month + tripStripHtml() + rec +
    '<div class="section-label sl-row">Everyone<button class="link-btn" data-action="invite">Invite friends</button></div><div class="card">'+people+'</div>';
}

/* ---------- Bills ---------- */

function sortBills(list){
  return list.slice().sort(function(a,b){
    return String(b.billDate).localeCompare(String(a.billDate)) || String(b.createdAt).localeCompare(String(a.createdAt));
  });
}
function billRowHtml(b){
  var splitTxt, mine = myShare(b), d = ymdToDate(b.billDate);
  if(b.splitMode === "itemized") splitTxt = plural((b.items||[]).length, "item");
  else splitTxt = (b.split.length === S.people.length && S.people.length > 1) ? "everyone" : plural(b.split.length, "person").replace("persons", "people");
  return '<div class="bill-row" data-action="open-bill" data-id="'+esc(b.id)+'">'+
    '<div class="bill-icon">'+catIcon(b.category)+'</div>'+
    '<div class="bill-mid"><div class="bill-desc">'+esc(b.desc)+'</div>'+
      '<div class="bill-sub">'+(d ? esc(fmtDayMonth(d))+' · ' : '')+esc(b.paidBy === S.me ? "You" : pName(b.paidBy))+' paid · '+splitTxt+'</div></div>'+
    '<div class="bill-amt">'+(isForeign(b.currency) && b.origAmount ? esc(money(b.origAmount, b.currency)) : inr(b.amount))+
      '<div class="bill-sub bill-mine" style="text-align:right;">'+(mine > 0 ? 'you '+esc(inr(mine)) : 'not you')+'</div></div></div>';
}
function billMatches(b){
  var f = billF;
  if(f.cat && catById(b.category).id !== f.cat) return false;
  if(f.who && b.paidBy !== f.who) return false;
  if(f.mine && !(myShare(b) > 0)) return false;
  if(f.from && !(b.billDate >= f.from)) return false;
  if(f.to && !(b.billDate <= f.to)) return false;
  if(!scopeOk(b, f.scope)) return false;
  var q = f.q.trim().toLowerCase();
  if(!q) return true;
  var hay = [b.desc, pName(b.paidBy), catById(b.category).label, String(b.amount), b.origAmount || ""].concat((b.items||[]).map(function(i){ return i.desc; })).join(" ").toLowerCase();
  return q.split(/\s+/).every(function(w){ return hay.indexOf(w) >= 0; });
}
function filtersOn(){ return !!(billF.q || billF.cat || billF.who || billF.scope || billF.from || billF.to || billF.mine); }
function clearBillFilters(){ billF = { q:"", cat:"", who:"", scope:"", from:"", to:"", mine:false }; billsShown = 40; }

function billListHtml(){
  var list = sortBills(S.bills.filter(billMatches));
  if(!list.length) return '<div class="empty"><span class="big">🔍</span>No bills match.<br><button class="btn btn-ghost btn-sm" data-action="clear-filters" style="margin-top:12px;">Clear filters</button></div>';
  var byMonth = {}, order = [], out = "";
  list.forEach(function(b){ var k = b.billDate.slice(0,7); if(!byMonth[k]){ byMonth[k] = { all:0, me:0, show:[] }; order.push(k); } byMonth[k].all += b.amount; byMonth[k].me += myShare(b); });
  list.slice(0, billsShown).forEach(function(b){ byMonth[b.billDate.slice(0,7)].show.push(b); });
  order.forEach(function(k){
    var g = byMonth[k]; if(!g.show.length) return;
    var d = ymdToDate(k + "-01"), title = d ? MONTH_LONG[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : "") : "No date";
    out += '<div class="mhead"><strong>'+title+'</strong><span>'+inrWhole(g.all)+' · you '+inrWhole(g.me)+'</span></div><div class="card">'+g.show.map(billRowHtml).join("")+'</div>';
  });
  if(filtersOn()) out = '<div class="muted" style="font-size:12.5px;padding:2px;">'+plural(list.length, "bill")+' · '+inr(sumOf(list, function(b){ return b.amount; }))+' · your share '+inr(sumOf(list, myShare))+'</div>' + out;
  if(list.length > billsShown) out += '<button class="btn btn-ghost btn-wide" data-action="more-bills">Show more ('+(list.length - billsShown)+' left)</button>';
  return out;
}
function viewBills(){
  var scan = '<button class="btn btn-brand btn-wide scan-cta" data-action="scan-bill">📷 Scan a bill</button>';
  if(!S.bills.length) return scan + '<div class="empty"><span class="big">🧾</span>No bills yet<br>Scan a receipt, or tap + to type one in.</div>';
  function opt(v, l, cur){ return '<option value="'+esc(v)+'"'+(v === cur ? " selected" : "")+'>'+esc(l)+'</option>'; }
  var used = {}; S.bills.forEach(function(b){ used[catById(b.category).id] = true; });
  if(billF.cat) used[billF.cat] = true;
  var scopes = scopeOptions();
  var dates = (billF.from || billF.to) ? '<button class="chip on" data-action="clear-dates">'+esc(rangeLabel(billF.from, billF.to))+' ✕</button>' : '';
  return scan +
    '<input type="search" id="bill-q" class="bill-q" placeholder="Search bills, people or items" autocomplete="off" aria-label="Search bills" value="'+esc(billF.q)+'">'+
    '<div class="f-row">'+
      '<select data-bf="cat" aria-label="Category">'+opt("", "All categories", billF.cat)+CATEGORIES.filter(function(c){ return used[c.id]; }).map(function(c){ return opt(c.id, c.icon+" "+c.label, billF.cat); }).join("")+'</select>'+
      '<select data-bf="who" aria-label="Paid by">'+opt("", "Paid by anyone", billF.who)+S.people.map(function(p){ return opt(p.email, p.email === S.me ? "Paid by you" : "Paid by "+p.name, billF.who); }).join("")+'</select>'+
      (scopes.length ? '<select data-bf="scope" aria-label="Which bills">'+scopes.map(function(s){ return opt(s[0], s[0] ? s[1] : "All bills", billF.scope); }).join("")+'</select>' : '')+
    '</div>'+
    '<div class="chip-grid" style="margin-bottom:12px;"><button class="chip'+(billF.mine ? " on" : "")+'" data-action="toggle-mine">Only bills I’m on</button>'+dates+
      (filtersOn() ? '<button class="chip" data-action="clear-filters">Clear all</button>' : '')+'</div>'+
    '<div id="bill-list">'+billListHtml()+'</div>';
}

/* ---------- Usage ---------- */

var U_RANGES = [["month","This month"],["last","Last month"],["3m","3 months"],["year","This year"],["all","All time"],["pick","Pick dates"]];

function rangeLabel(from, to){
  var a = ymdToDate(from), b = ymdToDate(to), y = new Date().getFullYear();
  function f(d){ return fmtDayMonth(d) + (d.getFullYear() !== y ? " " + d.getFullYear() : ""); }
  return a && b ? f(a) + " – " + f(b) : a ? "From " + f(a) : b ? "Until " + f(b) : "";
}
/** {from, to, prev:{from,to,label}} for the chosen range. A range still running
    is compared with the same number of days before it, never a full one. */
function usageRange(){
  var now = ymdToDate(todayYmd()), a, b, prev = null;
  if(U.range === "last"){
    a = new Date(now.getFullYear(), now.getMonth()-1, 1); b = monthEnd(a);
    var p = new Date(a.getFullYear(), a.getMonth()-1, 1); prev = [p, monthEnd(p), MONTH_LONG[p.getMonth()]];
  } else if(U.range === "3m"){ a = new Date(now.getFullYear(), now.getMonth()-2, 1); b = monthEnd(now); }
  else if(U.range === "year"){ a = new Date(now.getFullYear(), 0, 1); b = monthEnd(now); }
  else if(U.range === "all"){
    var ds = S.bills.map(function(x){ return x.billDate; }).filter(Boolean).sort();
    a = ymdToDate(ds[0]) || monthStart(now); b = ymdToDate(ds[ds.length-1]) || now; if(b < now) b = now;
  } else if(U.range === "pick"){
    a = ymdToDate(U.from) || monthStart(now); b = ymdToDate(U.to) || now; if(b < a){ var t = a; a = b; b = t; }
  } else {
    a = monthStart(now); b = monthEnd(now);
    var q = new Date(now.getFullYear(), now.getMonth()-1, 1);
    prev = [q, new Date(q.getFullYear(), q.getMonth(), Math.min(now.getDate(), monthEnd(q).getDate())), "this day in " + MONTH_LONG[q.getMonth()]];
  }
  return { a:a, b:b, from:dateToYmd(a), to:dateToYmd(b), prev: prev && { from:dateToYmd(prev[0]), to:dateToYmd(prev[1]), label:prev[2] } };
}
function uVal(b){ return U.who === "me" ? myShare(b) : b.amount; }
function uBills(from, to){ return S.bills.filter(function(b){ return inRange(b, from, to) && scopeOk(b, U.scope) && uVal(b) > 0; }); }
function unitFor(r){
  var n = dayCount(r.a, r.b), u = U.unit || (n <= 31 ? "day" : n <= 100 ? "week" : "month");
  if(u === "day" && n > 100) u = "week";
  if(u === "week" && n > 400) u = "month";
  return u;
}
function buckets(r, unit, list){
  var out = [], d = new Date(r.a), i, idx = {};
  function key(x){
    if(unit === "month") return dateToYmd(monthStart(x));
    if(unit === "week") return dateToYmd(addDays(x, -((x.getDay()+6)%7)));
    return dateToYmd(x);
  }
  for(i=0; d <= r.b && i < 4000; i++){
    var k = key(d);
    if(idx[k] == null){ idx[k] = out.length; out.push({ k:k, from:new Date(d), to:new Date(d), v:0, n:0 }); }
    out[idx[k]].to = new Date(d);
    d = addDays(d, 1);
  }
  list.forEach(function(b){ var x = out[idx[key(ymdToDate(b.billDate))]]; if(x){ x.v += uVal(b); x.n++; } });
  return out;
}
function niceMax(v){
  if(!(v > 0)) return 1;
  var p = Math.pow(10, Math.floor(Math.log(v)/Math.LN10)), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 4 : n <= 6 ? 6 : n <= 8 ? 8 : 10) * p;
}
function shortInr(v){
  function f(x){ return String(Math.round(x*10)/10); }
  return v >= 1e7 ? "₹"+f(v/1e7)+"Cr" : v >= 1e5 ? "₹"+f(v/1e5)+"L" : v >= 1e3 ? "₹"+f(v/1e3)+"k" : "₹"+Math.round(v);
}
function bucketName(x, unit){
  if(unit === "month") return MONTH_LONG[x.from.getMonth()] + " " + x.from.getFullYear();
  if(unit === "week") return dateToYmd(x.from) === dateToYmd(x.to) ? fmtDayMonth(x.from) : fmtDayMonth(x.from) + " – " + fmtDayMonth(x.to);
  return WEEKDAY_LONG[x.from.getDay()].slice(0,3) + " " + fmtDayMonth(x.from);
}
function columnsHtml(id, cols, opts){
  var max = niceMax(cols.reduce(function(m,c){ return Math.max(m, c.v); }, 0)), step = Math.ceil(cols.length / 6);
  return '<div class="ch-read" id="'+id+'-read" aria-live="polite">'+esc(opts.hint)+'</div>'+
    '<div class="ch"><div class="ch-y"><span>'+shortInr(max)+'</span><span>'+shortInr(max/2)+'</span><span>₹0</span></div>'+
    '<div class="ch-plot">'+cols.map(function(c, i){
      return '<button class="ch-col" data-action="ch-pick" data-chart="'+id+'" data-read="'+esc(c.name+" · "+inr(c.v)+(c.n != null ? " · "+plural(c.n, "bill") : ""))+'" aria-label="'+esc(c.name+", "+inr(c.v))+'">'+
        '<span class="ch-track"><span class="ch-bar" style="height:'+(c.v > 0 ? Math.max(1.5, c.v/max*100) : 0).toFixed(1)+'%"></span></span>'+
        '<span class="ch-x">'+(opts.every || i % step === 0 ? esc(c.x) : '')+'</span></button>';
    }).join("")+'</div></div>';
}

function viewUsage(){
  if(!S.bills.length) return '<div class="empty"><span class="big">📊</span>Nothing to show yet<br>Add a bill and this page shows where the money goes.</div>';
  var r = usageRange(), list = uBills(r.from, r.to), total = sumOf(list, uVal), me = U.who === "me";
  var scopes = scopeOptions();
  var head = '<div class="seg"><button class="seg-btn'+(me?" on":"")+'" data-action="u-who" data-id="me">Your share</button><button class="seg-btn'+(me?"":" on")+'" data-action="u-who" data-id="all">Whole group</button></div>'+
    '<div class="f-row"><select data-uf="range" aria-label="Dates">'+U_RANGES.map(function(x){ return '<option value="'+x[0]+'"'+(U.range===x[0]?" selected":"")+'>'+x[1]+'</option>'; }).join("")+'</select>'+
      (scopes.length ? '<select data-uf="scope" aria-label="Which bills">'+scopes.map(function(s){ return '<option value="'+s[0]+'"'+(U.scope===s[0]?" selected":"")+'>'+esc(s[0] ? s[1] : "All bills")+'</option>'; }).join("")+'</select>' : '')+'</div>'+
    (U.range === "pick" ? '<div class="f-row"><input type="date" data-uf="from" aria-label="From" value="'+r.from+'"><input type="date" data-uf="to" aria-label="To" value="'+r.to+'"></div>' : '');

  var cmp = "";
  if(r.prev){
    var pv = sumOf(uBills(r.prev.from, r.prev.to), uVal);
    if(pv > 0){ var df = total - pv; cmp = Math.abs(df) < 1 ? "Same as " + r.prev.label : inrWhole(Math.abs(df)) + (df > 0 ? " more" : " less") + " than " + r.prev.label; }
  }
  var hero = '<div class="card u-hero"><div class="p-sub" style="font-size:12.5px;">'+esc(rangeLabel(r.from, r.to))+'</div><div class="u-amt">'+inrWhole(total)+'</div>'+
    '<div class="muted" style="font-size:12.5px;">'+plural(list.length, "bill")+(cmp ? ' · '+esc(cmp) : '')+'</div></div>';

  // Limits belong to this month and to you, whatever the filters say.
  var lim = "";
  if(me && U.range === "month"){
    var L = getLimits(), m = monthSpend(), ids = Object.keys(L.cats);
    if(L.all || ids.length){
      lim = '<div class="section-label sl-row">Your limits<button class="link-btn" data-action="limits">Edit</button></div><div class="card">'+
        (L.all ? '<div class="u-row"><div class="u-top"><span>Overall</span><span>'+inrWhole(m.total)+' of '+inrWhole(L.all)+'</span></div>'+limitBar(m.total, L.all)+'<div class="p-sub">'+limitText(m.total, L.all)+'</div></div>' : '')+
        ids.map(function(id){ var c = catById(id), v = m.cats[id] || 0; return '<div class="u-row"><div class="u-top"><span>'+c.icon+' '+esc(c.label)+'</span><span>'+inrWhole(v)+' of '+inrWhole(L.cats[id])+'</span></div>'+limitBar(v, L.cats[id])+'<div class="p-sub">'+limitText(v, L.cats[id])+'</div></div>'; }).join("")+
        '<div class="p-sub" style="margin-top:6px;">The line marks where an even month would be today.</div></div>';
    } else lim = '<button class="btn btn-ghost btn-wide" data-action="limits" style="margin-bottom:6px;">Set a monthly limit</button>';
  }
  if(!list.length) return head + hero + lim + '<div class="empty">No bills in these dates.</div>';

  // Over time
  var unit = unitFor(r), bk = buckets(r, unit, list), wide = bk.length > 34;
  bk.forEach(function(x){ x.name = bucketName(x, unit); x.x = unit === "month" ? MONTH_SHORT[x.from.getMonth()] : unit === "week" ? fmtDayMonth(x.from) : String(x.from.getDate()); });
  var time = '<div class="section-label sl-row">Over time<span class="unit">'+[["day","Day"],["week","Week"],["month","Month"]].map(function(x){ return '<button class="'+(unit===x[0]?"on":"")+'" data-action="u-unit" data-id="'+x[0]+'">'+x[1]+'</button>'; }).join("")+'</span></div>'+
    '<div class="card'+(wide ? ' ch-wide' : '')+'">'+columnsHtml("ch-time", bk, { hint:"Tap a bar for the amount" })+'</div>';

  // By category — tap to see those bills
  var byCat = {}; list.forEach(function(b){ var k = catById(b.category).id; (byCat[k] = byCat[k] || { v:0, n:0 }); byCat[k].v += uVal(b); byCat[k].n++; });
  var ck = Object.keys(byCat).sort(function(a,b){ return byCat[b].v - byCat[a].v; }), cm = byCat[ck[0]].v;
  var cats = '<div class="section-label">Where it went</div><div class="card">'+ck.map(function(k){
    var c = catById(k), x = byCat[k], pct = x.v/total*100;
    return '<button class="u-row u-btn" data-action="u-cat" data-id="'+k+'"><div class="u-top"><span>'+c.icon+' '+esc(c.label)+'</span><span>'+inrWhole(x.v)+' <span class="muted">'+(pct < 1 ? "<1" : Math.round(pct))+'%</span></span></div>'+
      '<div class="h-bar"><span style="width:'+Math.max(1, x.v/cm*100).toFixed(1)+'%"></span></div></button>'; }).join("")+'</div>';

  // People (whole group only)
  var ppl = "";
  if(!me && S.people.length > 1){
    var sh = {}, pd = {}; S.people.forEach(function(p){ sh[p.email] = 0; pd[p.email] = 0; });
    list.forEach(function(b){ var s = billShares(b); Object.keys(s).forEach(function(e){ if(sh[e] != null) sh[e] += s[e]; }); if(pd[b.paidBy] != null) pd[b.paidBy] += b.amount; });
    var ps = S.people.slice().sort(function(a,b){ return sh[b.email] - sh[a.email]; }), pm = Math.max.apply(null, ps.map(function(p){ return sh[p.email]; })) || 1;
    var net = S.people.map(function(p){ return { p:p, v:round2(pd[p.email]-sh[p.email]) }; }).sort(function(a,b){ return b.v - a.v; }), nm = Math.max.apply(null, net.map(function(x){ return Math.abs(x.v); })) || 1;
    ppl = '<div class="section-label">Whose spending</div><div class="card">'+ps.map(function(p){
        return '<div class="u-row"><div class="u-top"><span>'+esc(p.email===S.me ? "You" : p.name)+'</span><span>'+inrWhole(sh[p.email])+'</span></div><div class="h-bar"><span style="width:'+(sh[p.email]/pm*100).toFixed(1)+'%"></span></div></div>'; }).join("")+'</div>'+
      '<div class="section-label">Who carries the group</div><div class="card"><div class="p-sub" style="white-space:normal;margin-bottom:6px;">What each person paid out minus their own share, on these bills. Payments between you aren’t counted.</div>'+
      net.map(function(x){ var w = (Math.abs(x.v)/nm*50).toFixed(1), up = x.v >= 0;
        return '<div class="u-row"><div class="u-top"><span>'+esc(x.p.email===S.me ? "You" : x.p.name)+'</span><span>'+(Math.abs(x.v) < 1 ? "Even" : inrWhole(Math.abs(x.v))+(up ? " paid extra" : " paid less"))+'</span></div>'+
          '<div class="d-bar"><span class="'+(up?"up":"dn")+'" style="width:'+w+'%;'+(up?"left:50%":"right:50%")+'"></span></div></div>'; }).join("")+'</div>';
  }

  // Weekdays: Monday first
  var wd = [1,2,3,4,5,6,0].map(function(d){ return { d:d, v:0, n:0, x:WEEKDAY_LONG[d].slice(0,3), name:WEEKDAY_LONG[d]+"s" }; });
  list.forEach(function(b){ var x = wd[(ymdToDate(b.billDate).getDay()+6)%7]; x.v += uVal(b); x.n++; });
  var week = dayCount(r.a, r.b) >= 14 ? '<div class="section-label">By weekday</div><div class="card">'+columnsHtml("ch-wd", wd, { hint:"Tap a day for the amount", every:true })+'</div>' : '';

  var big = list.slice().sort(function(a,b){ return uVal(b) - uVal(a); })[0], today = ymdToDate(todayYmd());
  var elapsed = Math.max(1, dayCount(r.a, r.b > today ? today : r.b));
  var payer = {}; list.forEach(function(b){ payer[b.paidBy] = (payer[b.paidBy]||0) + 1; });
  var top = Object.keys(payer).sort(function(a,b){ return payer[b]-payer[a]; })[0];
  function fact(k, v, act){ return '<div class="bd-line"'+(act||'')+'><span class="muted">'+k+'</span><span style="font-weight:600;text-align:right;">'+v+'</span></div>'; }
  var facts = '<div class="section-label">Facts</div><div class="card" style="font-size:13.5px;">'+
    fact("Average a day", inrWhole(total/elapsed))+
    fact("Average bill", inrWhole(total/list.length))+
    fact("Biggest", esc(big.desc)+" · "+inrWhole(uVal(big)), ' data-action="open-bill" data-id="'+esc(big.id)+'" style="cursor:pointer;"')+
    fact("Pays most often", esc(top===S.me ? "You" : pName(top))+" · "+plural(payer[top], "bill"))+'</div>';

  return head + hero + lim + time + cats + ppl + week + facts;
}

/* ---------- Trip tab ---------- */

function viewTrip(){
  if(!hasTrip()) return viewNoTrip();
  if(planMode === "now") return planToggleHtml() + viewNow();
  return viewItinerary();
}

/* ---------- actions ---------- */

document.addEventListener("click", function(e){
  var t = e.target.closest("[data-action]"); if(!t) return;
  var a = t.dataset.action;
  if(a === "goto-usage") setTab("usage");
  else if(a === "goto-trip"){ planMode = "now"; setTab("itinerary"); }
  else if(a === "all-bills"){ clearBillFilters(); setTab("bills"); }
  else if(a === "limits") openLimitsSheet();
  else if(a === "invite") shareInvite();
  else if(a === "more-bills"){ billsShown += 40; render(); }
  else if(a === "clear-filters"){ clearBillFilters(); render(); }
  else if(a === "clear-dates"){ billF.from = billF.to = ""; render(); }
  else if(a === "toggle-mine"){ billF.mine = !billF.mine; render(); }
  else if(a === "u-who"){ U.who = t.dataset.id; render(); }
  else if(a === "u-unit"){ U.unit = t.dataset.id; render(); }
  else if(a === "u-cat"){
    var r = usageRange(); clearBillFilters();
    billF.cat = t.dataset.id; billF.from = r.from; billF.to = r.to; billF.scope = U.scope; billF.mine = U.who === "me";
    setTab("bills");
  }
  else if(a === "ch-pick"){
    var ch = t.dataset.chart, box = t.closest(".card");
    box.querySelectorAll(".ch-col.on").forEach(function(x){ x.classList.remove("on"); });
    t.classList.add("on"); document.getElementById(ch + "-read").textContent = t.dataset.read;
  }
});
document.addEventListener("input", function(e){
  if(e.target.id !== "bill-q") return;
  billF.q = e.target.value; billsShown = 40;
  var l = document.getElementById("bill-list"); if(l) l.innerHTML = billListHtml();
});
document.addEventListener("change", function(e){
  var d = e.target.dataset || {};
  if(d.bf){ billF[d.bf] = e.target.value; billsShown = 40; render(); }
  else if(d.uf){
    if(d.uf === "range"){ if(e.target.value === "pick"){ var r = usageRange(); U.from = r.from; U.to = r.to; } U.unit = ""; }
    if((d.uf === "from" || d.uf === "to") && !ymdToDate(e.target.value)) return;
    U[d.uf] = e.target.value; render();
  }
});
