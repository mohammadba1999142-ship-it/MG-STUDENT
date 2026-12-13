/* MG STUDENT — النسخة الحقيقية
   الدخول عبر Firebase Auth وحده: المعلم ببريده وكلمة مروره المضبوطة في Firebase،
   والتلميذ باسم مستخدم ورمز PIN يتحول داخلياً إلى بريد وهمي username@mgstudent.app.
   لا توجد أي كلمة مرور في هذا الكود، ولا أنشطة أو حسابات جاهزة:
   الأنشطة فارغة حتى يضيفها المعلم من لوحته وتحفظ في Firestore. */
import { auth, db } from "./firebase-config.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc,
  onSnapshot, query, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

var TEACHER_EMAIL = "mohammadba1999142@gmail.com";

var COLORS = ["#4caf50","#2196f3","#ff9800","#e74c3c","#9c27b0","#009688"];
var state = {
  session: null, /* {role, uid, name, email, username, className} من Firebase Auth + Firestore users */
  teacherTab: "activities",
  studentSubject: "arabic",
  quiz: null,
  students: [],
  activities: [],
  results: []
};
function $(id){return document.getElementById(id)}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
/* الأرقام تظهر دائماً بالعربية المشرقية ٠١٢٣٤٥٦٧٨٩، والخط الهجين المعتمد
   يرسمها بأسلوب الرقعة. رموز الدخول وأسماء المستخدمين وحدها تبقى كما هي */
var AR_DIGITS="٠١٢٣٤٥٦٧٨٩";
function arNum(v){return String(v).replace(/[0-9]/g,function(d){return AR_DIGITS[+d]})}
function escAr(v){return esc(arNum(v))}
/* حقول المعلم تقبل الأرقام العربية أو الغربية على حد سواء */
function parseArInt(text){
  var t=String(text==null?"":text).trim()
    .replace(/[٠-٩]/g,function(d){return AR_DIGITS.indexOf(d)})
    .replace(/[۰-۹]/g,function(d){return "۰۱۲۳۴۵۶۷۸۹".indexOf(d)});
  return /^\d+$/.test(t)?parseInt(t,10):NaN;
}
function toArDigitsInInput(el){
  var v=el.value.replace(/[0-9]/g,function(d){return AR_DIGITS[+d]});
  if(v!==el.value)el.value=v;
}
function studentById(id){return state.students.filter(function(s){return s.uid===id})[0]}
function activityById(id){return state.activities.filter(function(a){return a.id===id})[0]}
function subjName(s){return s==="arabic"?"اللغة العربية":"الرياضيات"}
function isTeacher(){return !!state.session && state.session.role==="teacher"}
function currentStudent(){return state.session && state.session.role==="student" ? state.session : null}
var toastTimer;
function toast(msg){var t=$("toast");t.textContent=msg;t.classList.add("show");
  clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.classList.remove("show")},3000)}

/* ---------- تسجيل الدخول والخروج عبر Firebase ---------- */
var unsubscribers = [];
function stopListeners(){
  unsubscribers.forEach(function(u){try{u()}catch(e){}});
  unsubscribers = [];
}
function normalizeActivity(id, d){
  var a = Object.assign({}, d, {id:id});
  if(Array.isArray(a.pairs)) a.pairs = a.pairs.map(function(p){
    return Array.isArray(p) ? p : [p.left, p.right];
  });
  return a;
}
function formatWhen(r){
  var t = r.createdAt && r.createdAt.toDate ? r.createdAt.toDate() : null;
  if(!t) return r.when || "";
  return t.toLocaleDateString("ar-SY") + " " + t.toLocaleTimeString("ar-SY",{hour:"2-digit",minute:"2-digit"});
}
function sortByCreated(list){
  return list.sort(function(x,y){
    var tx = x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : 0;
    var ty = y.createdAt && y.createdAt.toMillis ? y.createdAt.toMillis() : 0;
    return ty - tx;
  });
}
function startListeners(){
  stopListeners();
  unsubscribers.push(onSnapshot(collection(db,"activities"), function(snap){
    state.activities = sortByCreated(snap.docs.map(function(d){return normalizeActivity(d.id, d.data())}));
    renderAll();
  }, function(){ toast("تعذر تحميل الأنشطة، تحقق من الاتصال"); }));
  if(isTeacher()){
    unsubscribers.push(onSnapshot(query(collection(db,"users"), where("role","==","student")), function(snap){
      state.students = snap.docs.map(function(d){return Object.assign({}, d.data(), {uid:d.id})})
        .sort(function(a,b){return String(a.name).localeCompare(String(b.name),"ar")});
      renderAll();
    }, function(){ toast("تعذر تحميل حسابات التلاميذ"); }));
    unsubscribers.push(onSnapshot(collection(db,"results"), function(snap){
      state.results = sortByCreated(snap.docs.map(function(d){return Object.assign({}, d.data(), {id:d.id})}));
      renderAll();
    }, function(){ toast("تعذر تحميل النتائج"); }));
  } else if(currentStudent()){
    /* التلميذ يطلب نتائجه هو فقط، وقواعد Firestore تمنع غير ذلك أيضاً */
    unsubscribers.push(onSnapshot(query(collection(db,"results"), where("studentUid","==",state.session.uid)), function(snap){
      state.results = sortByCreated(snap.docs.map(function(d){return Object.assign({}, d.data(), {id:d.id})}));
      renderAll();
    }, function(){ toast("تعذر تحميل نتائجك"); }));
  }
}
/* رمز التلميذ ٤ أرقام، وFirebase يشترط كلمة مرور من ٦ محارف على الأقل،
   فيُحوَّل الرمز داخلياً فقط؛ التلميذ يكتب رمزه وحده ولا يرى هذا التحويل */
function pinToPassword(pin){ return "mg-" + pin + "-student"; }

$("loginForm").addEventListener("submit", async function(e){
  e.preventDefault();
  var user = $("loginUser").value.trim().toLowerCase();
  var pass = $("loginPass").value.trim();
  var isStudentLogin = user.indexOf("@") === -1 || user.endsWith("@mgstudent.app");
  var email = user.indexOf("@") === -1 ? user + "@mgstudent.app" : user;
  var password = isStudentLogin ? pinToPassword(pass) : pass;
  try{
    await signInWithEmailAndPassword(auth, email, password);
    $("loginError").classList.remove("show");
    $("loginPass").value = "";
  }catch(err){
    $("loginError").classList.add("show");
  }
});

onAuthStateChanged(auth, async function(user){
  stopListeners();
  state.quiz = null;
  if(!user){
    state.session = null; state.students = []; state.activities = []; state.results = [];
    renderAll();
    return;
  }
  try{
    var ref = doc(db, "users", user.uid);
    var snap = await getDoc(ref);
    var profile = snap.exists() ? snap.data() : null;
    /* إنشاء ملف المعلم مرة واحدة إن لم يوجد، لبريده هو فقط */
    if(!profile && (user.email||"").toLowerCase() === TEACHER_EMAIL){
      profile = {name:"المعلم", email:TEACHER_EMAIL, role:"teacher"};
      await setDoc(ref, profile);
    }
    if(profile && profile.role === "teacher" && (user.email||"").toLowerCase() === TEACHER_EMAIL){
      state.session = {role:"teacher", uid:user.uid, name:profile.name||"المعلم", email:user.email};
    } else if(profile && profile.role === "student"){
      state.session = {role:"student", uid:user.uid, name:profile.name||"تلميذ",
        email:user.email, username:profile.username||"", className:profile.className||""};
    } else {
      await signOut(auth);
      $("loginError").textContent = "هذا الحساب غير مفعّل في المنصة. راجع المعلم.";
      $("loginError").classList.add("show");
      return;
    }
    renderAll();
    startListeners();
    toast(isTeacher() ? "أهلاً بك! هذه لوحتك كمعلم" : "أهلاً بك يا " + currentStudent().name + "!");
    window.scrollTo({top:0});
  }catch(err){
    toast("تعذر التحقق من الحساب، تحقق من الاتصال وحاول مجدداً");
  }
});

async function logout(){
  stopListeners();
  state.session = null; state.quiz = null;
  try{ await signOut(auth); }catch(e){}
  renderAll();
  toast("تم تسجيل الخروج");
  window.scrollTo({top:0});
}
$("studentLogout").addEventListener("click", logout);
function requireLogin(){
  toast("سجّل دخولك بحسابك أولاً لتصل إلى التمارين");
  $("loginUser").focus();
}

/* ---------- القائمة الجانبية حسب الحساب ---------- */
function renderSidebar(){
  var nav=$("sideNav"), info=$("userInfo");
  if(!state.session){
    info.classList.add("hidden");
    nav.innerHTML =
      '<button class="menu-item active" data-nav="login">🔐 تسجيل الدخول</button>'
      +'<button class="menu-item" data-nav="need-login">📚 تمارين اللغة العربية</button>'
      +'<button class="menu-item" data-nav="need-login">➗ تمارين الرياضيات</button>';
  } else if(isTeacher()){
    info.classList.remove("hidden");
    info.innerHTML=esc(state.session.name)+"<br><small>حساب المعلم</small>";
    nav.innerHTML =
      '<button class="menu-item'+(state.teacherTab==="activities"?" active":"")+'" data-nav="t-activities">📝 الأنشطة</button>'
      +'<button class="menu-item'+(state.teacherTab==="students"?" active":"")+'" data-nav="t-students">👦 التلاميذ</button>'
      +'<button class="menu-item'+(state.teacherTab==="results"?" active":"")+'" data-nav="t-results">📊 عرض النتائج</button>'
      +'<button class="menu-item logout" data-nav="logout">تسجيل الخروج</button>';
  } else {
    /* التلميذ: المواد والنتائج مرتبة في الصفحة نفسها، وتسجيل الخروج أسفلها،
       فلا يبقى في الأعلى إلا اسمه */
    var st=currentStudent();
    info.classList.remove("hidden");
    info.innerHTML=esc(st.name)+"<br><small>حساب التلميذ</small>";
    nav.innerHTML="";
  }
  nav.classList.toggle("hidden",!!currentStudent());
  nav.querySelectorAll("[data-nav]").forEach(function(b){
    b.addEventListener("click",function(){
      var k=b.getAttribute("data-nav");
      if(k==="need-login") requireLogin();
      else if(k==="logout") logout();
      else if(k.indexOf("t-")===0) showTeacherTab(k.slice(2));
    });
  });
}

/* ---------- لوحة المعلم ---------- */
function showTeacherTab(key){
  state.teacherTab=key;
  document.querySelectorAll("[data-ttab]").forEach(function(b){
    b.classList.toggle("active",b.getAttribute("data-ttab")===key);
  });
  ["activities","students","results"].forEach(function(k){
    $("ttab-"+k).classList.toggle("hidden",k!==key);
  });
  /* القائمة الجانبية والتبويبات يعرضان القسم نفسه دائماً */
  document.querySelectorAll("#sideNav [data-nav]").forEach(function(b){
    if(b.getAttribute("data-nav").indexOf("t-")===0)
      b.classList.toggle("active",b.getAttribute("data-nav")==="t-"+key);
  });
}
document.querySelectorAll("[data-ttab]").forEach(function(btn){
  btn.addEventListener("click",function(){showTeacherTab(btn.getAttribute("data-ttab"))});
});
function renderStats(){
  $("stStudents").textContent=arNum(state.students.length);
  $("stActivities").textContent=arNum(state.activities.length);
  $("stResults").textContent=arNum(state.results.length);
  if(state.results.length){
    var pct=state.results.reduce(function(a,r){return a+(r.total?r.score/r.total:0)},0)/state.results.length*100;
    $("stAvg").textContent=arNum(Math.round(pct))+"٪";
  } else $("stAvg").textContent="—";
}
function activityCard(a){
  return '<div class="acard"><div class="card-top">'
    +'<span class="badge '+(a.subject==="arabic"?"ar":"ma")+'">'+subjName(a.subject)+'</span>'
    +'<span class="badge type">'+typeIcon(a.type)+' '+typeName(a.type)+'</span>'
    +'<span class="badge pts">'+arNum(a.points)+' درجات</span></div>'
    +'<h3>'+escAr(a.title)+'</h3>'
    +'<div class="q-box"><p class="q-text">'+escAr(promptOf(a))+((a.type==="word"||a.type==="syllable")?' — '+esc(a.word):"")+'</p></div>'
    +'<div class="card-foot"><span class="answer"><b class="ruqaa-inline">'+escAr(answerSummary(a))+'</b></span>'
    +'<span style="display:inline-flex;gap:8px"><button class="del" style="color:var(--blue-dark)" data-edit-activity="'+a.id+'">✏️ تعديل</button>'
    +'<button class="del" data-del-activity="'+a.id+'">حذف</button></span></div></div>';
}
function renderActivityCards(){
  var box=$("activityCards");
  $("activityCount").textContent=arNum(state.activities.length)+" نشاط";
  if(!state.activities.length){
    box.innerHTML='<div class="empty">لا توجد أنشطة بعد. أضف أول نشاط من النموذج في الأعلى.</div>';return;
  }
  /* القائمة مجمّعة حسب المادة حتى تُقرأ بسهولة مهما كثرت الأنشطة */
  box.innerHTML=["arabic","math"].map(function(subj){
    var list=state.activities.filter(function(a){return a.subject===subj});
    if(!list.length)return "";
    return '<div class="group-head"><span class="badge '+(subj==="arabic"?"ar":"ma")+'">'+subjName(subj)+'</span>'
      +'<h4>'+arNum(list.length)+' نشاط</h4><span class="line"></span></div>'
      +'<div class="cards">'+list.map(activityCard).join("")+'</div>';
  }).join("");
  box.querySelectorAll("[data-del-activity]").forEach(function(b){
    b.addEventListener("click",function(){
      if(!isTeacher())return;
      var id=b.getAttribute("data-del-activity");
      if(!confirm("حذف هذا النشاط نهائياً؟"))return;
      deleteDoc(doc(db,"activities",id)).then(function(){
        if(editingId===id)cancelEditing();
        toast("تم حذف النشاط");
      }).catch(function(){toast("تعذر حذف النشاط")});
    });
  });
  box.querySelectorAll("[data-edit-activity]").forEach(function(b){
    b.addEventListener("click",function(){
      if(!isTeacher())return;
      var a=activityById(b.getAttribute("data-edit-activity"));
      if(a)loadActivityIntoForm(a);
    });
  });
}
function renderStudentCards(){
  $("studentCount").textContent=arNum(state.students.length)+" تلميذ";
  if(!state.students.length){
    $("studentCards").innerHTML='<div class="empty">لا حسابات تلاميذ بعد. أنشئ أول حساب من النموذج في الأعلى.</div>';
    return;
  }
  $("studentCards").innerHTML=state.students.map(function(s,i){
    return '<div class="acard"><div class="student-head">'
      +'<span class="avatar" style="background:'+COLORS[i%COLORS.length]+'">'+esc(String(s.name||"؟").charAt(0))+'</span>'
      +'<div><h3>'+esc(s.name)+'</h3><div class="mono">'+esc(s.email||((s.username||"")+"@mgstudent.app"))+'</div></div></div>'
      +'<div class="student-meta"><span class="meta-chip">اسم المستخدم: <b class="mono">'+esc(s.username||"")+'</b></span>'
      +(s.className?'<span class="meta-chip">الصف: <b>'+esc(s.className)+'</b></span>':"")
      +'</div></div>';
  }).join("");
}
/* النجوم هي ما يراه التلميذ بدل العلامة: ٣ للكاملة، و٢ للنصف فأكثر، و١ لأي محاولة ناجحة */
function starsEarned(score,total){
  var pct=total?score/total:0;
  return pct>=0.85?3:pct>=0.5?2:pct>0?1:0;
}
var STAR_WORDS=["لا نجوم بعد","نجمة واحدة","نجمتان","ثلاث نجوم"];
function starsHTML(filled){
  var out="";
  for(var i=0;i<3;i++)out+='<span'+(i<filled?'':' class="dim"')+'>★</span>';
  return '<span class="stars-score" role="img" aria-label="'+STAR_WORDS[filled]+'">'+out+'</span>';
}
function resultRow(r,showName){
  var title=r.activityTitle||"نشاط", subj=r.subject||"arabic";
  var pct=r.total?Math.round(r.score/r.total*100):0;
  /* المعلم يرى العلامة الرقمية، والتلميذ يرى نجومه فقط */
  var scorePart=showName
    ?'<span class="score">'+arNum(r.score)+' / '+arNum(r.total)+'</span>'
     +'<div class="bar"><i style="width:'+pct+'%"></i></div>'
    :starsHTML(starsEarned(r.score,r.total));
  return '<div class="result'+(showName?"":" no-bar")+'"><span class="badge '+(subj==="arabic"?"ar":"ma")+'">'+subjName(subj)+'</span>'
    +'<div class="r-main"><div class="who">'+(showName?esc(r.studentName||"")+" — ":"")+'<span class="ruqaa-inline">'+escAr(title)+'</span></div>'
    +'<div class="what">'+escAr(formatWhen(r))+(showName&&r.type?' · '+typeIcon(r.type)+' '+typeName(r.type)+' · المحاولات: '+arNum(r.attempts||1):"")+'</div></div>'
    +scorePart
    +(showName?'<button class="del" data-del-result="'+r.id+'" style="grid-area:score;justify-self:end;margin-top:34px">حذف</button>':"")
    +'</div>';
}
function renderResults(){
  var q=$("rSearch").value.trim(), subj=$("rSubject").value;
  var list=state.results.filter(function(r){
    if(subj!=="all"&&r.subject!==subj)return false;
    if(q&&(r.studentName||"").indexOf(q)===-1&&(r.activityTitle||"").indexOf(q)===-1)return false;
    return true;
  });
  $("resultsCount").textContent=list.length
    ? "عرض "+arNum(list.length)+" من "+arNum(state.results.length)+" نتيجة"
    : "";
  $("resultList").innerHTML=list.length?list.map(function(r){return resultRow(r,true)}).join("")
    :'<div class="empty">لا توجد نتائج مطابقة.</div>';
  $("resultList").querySelectorAll("[data-del-result]").forEach(function(b){
    b.addEventListener("click",function(){
      if(!isTeacher())return;
      if(!confirm("حذف هذه النتيجة نهائياً؟"))return;
      deleteDoc(doc(db,"results",b.getAttribute("data-del-result")))
        .then(function(){toast("تم حذف النتيجة")})
        .catch(function(){toast("تعذر حذف النتيجة")});
    });
  });
}
$("rSearch").addEventListener("input",renderResults);
$("rSubject").addEventListener("change",renderResults);
$("exportCsv").addEventListener("click",function(){
  if(!isTeacher())return;
  var rows=[["التلميذ","اسم المستخدم","الصف","النشاط","المادة","نوع النشاط","المحاولات","الدرجة","الكاملة","متى"]];
  state.results.forEach(function(r){
    rows.push([r.studentName||"",r.username||"",r.className||"",r.activityTitle||"",
      subjName(r.subject||"arabic"),r.type?typeName(r.type):"",r.attempts||1,r.score,r.total,formatWhen(r)]);
  });
  var csv="﻿"+rows.map(function(r){return r.map(function(c){return '"'+String(c).replace(/"/g,'""')+'"'}).join(",")}).join("\n");
  var a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  a.download="mg-student-results.csv";a.click();URL.revokeObjectURL(a.href);
  toast("تم تنزيل ملف النتائج");
});
function checkedValue(name){
  var el=document.querySelector('input[name="'+name+'"]:checked');
  return el?el.value:null;
}

/* ---------- صيغ الأنشطة: ثمان عامة وخمس رياضيات ---------- */
var ACTIVITY_TYPES=[
  {id:"choice",icon:"✅",name:"اختر الإجابة الصحيحة",hint:"سؤال وثلاثة اختيارات"},
  {id:"fill",icon:"✏️",name:"فراغات",hint:"يلمس التلميذ كلمة لملء الفراغ"},
  {id:"order",icon:"🔢",name:"ترتيب",hint:"يلمس العناصر بالترتيب الصحيح"},
  {id:"match",icon:"🔗",name:"توصيل",hint:"يصل كل عنصر بما يناسبه"},
  {id:"puzzle",icon:"🧩",name:"تركيب صورة",hint:"يركّب قطع الصورة باللمس"},
  {id:"word",icon:"🔤",name:"تحليل الكلمة وتركيبها",hint:"حروف الكلمة تحليلاً وتركيباً"},
  {id:"syllable",icon:"🎵",name:"تحليل وتركيب المقاطع",hint:"مقاطع صوتية بالحركات"},
  {id:"listen",icon:"🎧",name:"استمع واختر",hint:"يسمع كلمة أو مقطعاً ثم يختار"},
  {id:"math-op",icon:"➕",name:"جمع وطرح",hint:"عملية حسابية وثلاثة اختيارات"},
  {id:"math-compare",icon:"⚖️",name:"الأكبر والأصغر",hint:"يختار العدد الأكبر أو الأصغر"},
  {id:"math-sort",icon:"🪜",name:"ترتيب الأعداد",hint:"تصاعدي أو تنازلي باللمس"},
  {id:"math-count",icon:"🍎",name:"عدّ العناصر",hint:"يعدّ العناصر ويختار العدد"},
  {id:"math-add",icon:"⭐",name:"أضف حسب العدد",hint:"يضيف عناصر حتى يبلغ العدد"}
];
var MATH_TYPE_IDS=["math-op","math-compare","math-sort","math-count","math-add"];
function isMathType(id){return MATH_TYPE_IDS.indexOf(id)!==-1}
/* عناصر العدّ والإضافة الجاهزة */
var MATH_ITEMS=[
  {id:"apple",icon:"🍎",name:"تفاحة"},{id:"star",icon:"⭐",name:"نجمة"},
  {id:"flower",icon:"🌸",name:"وردة"},{id:"ball",icon:"⚽",name:"كرة"},
  {id:"fish",icon:"🐟",name:"سمكة"},{id:"butterfly",icon:"🦋",name:"فراشة"}
];
function mathItem(id){
  return MATH_ITEMS.filter(function(x){return x.id===id})[0]||MATH_ITEMS[0];
}
function mathItemIcon(id){return mathItem(id).icon}
/* بديلان قريبان من الجواب الصحيح دون تكرار ودون ما دون الحد الأدنى */
function nearDistractors(answer,min){
  var out=[];
  [answer+1,answer-1,answer+2,answer-2,answer+3,answer+10].forEach(function(v){
    if(out.length<2&&v>=min&&v!==answer&&out.indexOf(v)===-1)out.push(v);
  });
  return out;
}
/* اختيارات ثلاثية موضع الصحيحة فيها يدور بحسب الأرقام حتى لا يكون ثابتاً */
function mathOptions(answer,manual,min,seed){
  var ds=manual&&manual.length===2?manual:nearDistractors(answer,min);
  var opts=[answer,ds[0],ds[1]];
  var rot=((seed%3)+3)%3;
  opts=opts.slice(rot).concat(opts.slice(0,rot));
  return {options:opts,correct:opts.indexOf(answer)};
}
function sortedMathNumbers(a){
  return (a.numbers||[]).slice().sort(function(x,y){
    return a.direction==="desc"?y-x:x-y;
  });
}
function opSymbol(a){return a.operation==="subtract"?"−":"+"}
function opAnswer(a){return a.operation==="subtract"?a.num1-a.num2:a.num1+a.num2}
function opText(a){return arNum(a.num1)+" "+opSymbol(a)+" "+arNum(a.num2)+" = ؟"}
function itemsHTML(itemId,count){
  var out='<div class="count-items" aria-label="عناصر للعدّ">';
  for(var i=0;i<count;i++)out+='<span aria-hidden="true">'+mathItemIcon(itemId)+'</span>';
  return out+'</div>';
}
function typeName(id){
  var t=ACTIVITY_TYPES.filter(function(x){return x.id===id})[0];
  return t?t.name:"اختر الإجابة الصحيحة";
}
function typeIcon(id){
  var t=ACTIVITY_TYPES.filter(function(x){return x.id===id})[0];
  return t?t.icon:"✅";
}
/* ---------- النطق الآلي لنشاط «استمع واختر» ---------- */
function arabicVoice(){
  if(!("speechSynthesis" in window))return null;
  var voices=window.speechSynthesis.getVoices()||[];
  return voices.filter(function(v){return /^ar([-_]|$)/i.test(v.lang||"")})[0]||null;
}
function speechWarningHTML(){
  if(!("speechSynthesis" in window)||!("SpeechSynthesisUtterance" in window))
    return '<p class="speech-warning" role="alert">⚠️ هذا الجهاز لا يدعم النطق الآلي، جرّب جهازاً آخر لسماع النشاط.</p>';
  var voices=window.speechSynthesis.getVoices()||[];
  if(voices.length&&!arabicVoice())
    return '<p class="speech-warning" role="alert">⚠️ لا يوجد صوت عربي في هذا الجهاز، قد لا يُنطق النص بصورة صحيحة. جرّب جهازاً فيه صوت عربي.</p>';
  return "";
}
function speakArabic(text){
  var spoken=String(text||"").trim();
  if(!spoken)return false;
  if(!("speechSynthesis" in window)||!("SpeechSynthesisUtterance" in window)){
    toast("هذا الجهاز لا يدعم النطق الآلي");return false;
  }
  window.speechSynthesis.cancel();
  var u=new SpeechSynthesisUtterance(spoken);
  var voice=arabicVoice();
  if(voice)u.voice=voice;
  u.lang=voice?voice.lang:"ar-SA";
  u.rate=0.82;u.pitch=1;
  window.speechSynthesis.speak(u);
  return true;
}
function stopSpeaking(){
  if("speechSynthesis" in window)window.speechSynthesis.cancel();
}
if("speechSynthesis" in window&&window.speechSynthesis.addEventListener)
  window.speechSynthesis.addEventListener("voiceschanged",function(){renderAll()});
/* صور تركيب مدمجة في الصفحة (رسوم SVG بلا نص)، يختار المعلم منها */
var PUZZLE_IMAGES=[
  {id:"garden",name:"الحديقة",svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#b3e5fc"/><circle cx="56" cy="52" r="34" fill="#ffca28"/><g stroke="#ff9800" stroke-width="7" stroke-linecap="round"><line x1="56" y1="2" x2="56" y2="12"/><line x1="8" y1="52" x2="18" y2="52"/><line x1="22" y1="18" x2="30" y2="26"/><line x1="90" y1="18" x2="82" y2="26"/></g><ellipse cx="300" cy="52" rx="52" ry="24" fill="#ffffff"/><ellipse cx="338" cy="42" rx="36" ry="20" fill="#ffffff"/><path d="M0 210 Q110 160 220 205 T400 195 V300 H0 Z" fill="#66bb6a"/><rect x="150" y="150" width="110" height="92" fill="#fff3e0"/><polygon points="138,152 205,102 272,152" fill="#e53935"/><rect x="188" y="192" width="34" height="50" fill="#6d4c41"/><rect x="162" y="166" width="26" height="26" fill="#4fc3f7"/><rect x="224" y="166" width="26" height="26" fill="#4fc3f7"/><rect x="316" y="168" width="16" height="62" fill="#6d4c41"/><circle cx="324" cy="138" r="44" fill="#2e7d32"/><circle cx="300" cy="158" r="28" fill="#43a047"/><circle cx="348" cy="158" r="28" fill="#43a047"/><circle cx="316" cy="128" r="7" fill="#e53935"/><circle cx="340" cy="148" r="7" fill="#e53935"/><g><circle cx="52" cy="252" r="10" fill="#ec407a"/><circle cx="92" cy="268" r="10" fill="#ab47bc"/><circle cx="120" cy="246" r="10" fill="#ffa726"/><circle cx="300" cy="262" r="10" fill="#ec407a"/><circle cx="352" cy="248" r="10" fill="#ffa726"/></g></svg>'},
  {id:"sea",name:"البحر",svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#b3e5fc"/><circle cx="344" cy="50" r="32" fill="#ffca28"/><ellipse cx="88" cy="54" rx="54" ry="24" fill="#ffffff"/><ellipse cx="126" cy="44" rx="36" ry="19" fill="#ffffff"/><path d="M0 196 Q50 176 100 196 T200 196 T300 196 T400 196 V300 H0 Z" fill="#039be5"/><path d="M0 238 Q50 220 100 238 T200 238 T300 238 T400 238 V300 H0 Z" fill="#0277bd"/><polygon points="196,58 196,168 272,168" fill="#ffffff"/><polygon points="184,84 184,168 124,168" fill="#ffecb3"/><rect x="188" y="52" width="9" height="122" fill="#6d4c41"/><polygon points="197,52 232,62 197,74" fill="#e53935"/><path d="M104 176 H292 L262 216 H136 Z" fill="#8d6e63"/><rect x="104" y="168" width="188" height="12" fill="#6d4c41"/><g><ellipse cx="70" cy="256" rx="30" ry="16" fill="#ffa726"/><polygon points="98,256 122,240 122,272" fill="#fb8c00"/><circle cx="58" cy="251" r="4" fill="#263238"/></g><g><ellipse cx="330" cy="272" rx="26" ry="14" fill="#ec407a"/><polygon points="306,272 284,258 284,286" fill="#d81b60"/><circle cx="342" cy="268" r="4" fill="#263238"/></g></svg>'},
  {id:"farm",name:"المزرعة",svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#b3e5fc"/><circle cx="52" cy="50" r="32" fill="#ffca28"/><ellipse cx="310" cy="48" rx="52" ry="23" fill="#ffffff"/><path d="M0 202 H400 V300 H0 Z" fill="#9ccc65"/><path d="M0 244 H400 V300 H0 Z" fill="#7cb342"/><rect x="238" y="118" width="128" height="96" fill="#c62828"/><polygon points="226,120 302,66 378,120" fill="#6d4c41"/><rect x="282" y="158" width="42" height="56" fill="#ffffff"/><path d="M282 158 L324 214 M324 158 L282 214" stroke="#c62828" stroke-width="7"/><rect x="252" y="130" width="24" height="24" fill="#fff9c4"/><g stroke="#8d6e63" stroke-width="9"><line x1="16" y1="196" x2="216" y2="196"/><line x1="16" y1="222" x2="216" y2="222"/></g><g fill="#a1887f"><rect x="28" y="176" width="13" height="64"/><rect x="82" y="176" width="13" height="64"/><rect x="136" y="176" width="13" height="64"/><rect x="190" y="176" width="13" height="64"/></g><ellipse cx="112" cy="148" rx="52" ry="34" fill="#ffffff"/><circle cx="162" cy="128" r="24" fill="#ffffff"/><ellipse cx="172" cy="140" rx="15" ry="11" fill="#f8bbd0"/><circle cx="156" cy="122" r="4" fill="#263238"/><ellipse cx="96" cy="140" rx="18" ry="13" fill="#5d4037"/><ellipse cx="126" cy="160" rx="14" ry="10" fill="#5d4037"/><g fill="#5d4037"><rect x="76" y="172" width="12" height="30"/><rect x="130" y="172" width="12" height="30"/></g><polygon points="146,106 138,90 156,100" fill="#ffecb3"/><polygon points="176,106 186,90 168,100" fill="#ffecb3"/></svg>'}
];
function puzzleImage(id){
  return PUZZLE_IMAGES.filter(function(x){return x.id===id})[0]||PUZZLE_IMAGES[0];
}
function puzzleURI(id){
  return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(puzzleImage(id).svg);
}
function splitLetters(word){
  var out=[],chars=Array.from(String(word).replace(/[ـ\s]/g,""));
  chars.forEach(function(c){
    if(/[\u064B-\u0652\u0670]/.test(c)&&out.length)out[out.length-1]+=c;
    else out.push(c);
  });
  return out;
}
/* قاعدة عامة في كل الأنشطة: أي بطاقة حرف أو مقطع تظهر بحروفها بأشكالها
   الحقيقية داخل الكلمة تماماً، ابتدائياً (مـ) أو وسطياً بوصلتيه (ـبـ) أو نهائياً (ـة)،
   مع مراعاة الحروف التي لا تتصل بما بعدها فلا تُرسم لها وصلة لاحقة:
   مدرسة = مـ + ـد + ر + سـ + ـة، ومقاطعها مَدْ / رَ / سَة، وسمكة = سَـ / ـمَـ / ـكَة */
var NON_JOINING_NEXT="اأإآٱدذرزوؤةىء";
function baseLetterOf(letter){return Array.from(String(letter))[0]||""}
function baseLettersOf(text){
  return splitLetters(String(text).replace(/\s/g,"")).map(baseLetterOf);
}
function isArabicLetter(c){return /[\u0621-\u064A\u066E-\u06D3]/.test(c||"")}
function joinsPrevAt(letters,i){
  return i>0&&NON_JOINING_NEXT.indexOf(baseLetterOf(letters[i-1]))===-1
    &&baseLetterOf(letters[i])!=="ء";
}
function joinsNextAt(letters,i){
  return i<letters.length-1&&NON_JOINING_NEXT.indexOf(baseLetterOf(letters[i]))===-1;
}
function positionalLetters(word){
  var letters=splitLetters(word);
  return letters.map(function(letter,i){
    return (joinsPrevAt(letters,i)?"ـ":"")+letter+(joinsNextAt(letters,i)?"ـ":"");
  });
}
/* مقطع من كلمة: وصلتا طرفيه حسب موضعه فيها، وحروفه الداخلية تتصل كما في الكلمة */
function positionalSegment(text,contextLetters,start,end){
  var clean=String(text).replace(/ـ/g,"");
  return (joinsPrevAt(contextLetters,start)?"ـ":"")+clean
    +(joinsNextAt(contextLetters,end-1)?"ـ":"");
}
/* بطاقات المقاطع تحليلاً وتركيباً: تُشتق أشكالها من مواضعها في الكلمة،
   فتصحّح حتى لو كتب المعلم وصلة زائدة بعد ر أو ز */
function syllableDisplayUnits(a){
  var syllables=(a.syllables||[]).map(function(s){return String(s).replace(/ـ/g,"").trim()});
  var counts=syllables.map(function(s){return baseLettersOf(s).length});
  var concat=syllables.reduce(function(acc,s){return acc.concat(baseLettersOf(s))},[]);
  var wordLetters=baseLettersOf(a.word||"");
  var context=concat.join("")===wordLetters.join("")?wordLetters:concat;
  var start=0;
  return syllables.map(function(s,i){
    var end=start+Math.max(counts[i],1);
    var display=positionalSegment(s,context,start,Math.min(end,context.length));
    start=end;
    return display;
  });
}
/* بطاقة حرف أو مقطع داخل كلمة أخرى (توصيل: ب = بطة، ـس = شمس، ـمـ = سمكة) */
function fragmentDisplayInWord(fragment,word){
  var fragLetters=baseLettersOf(fragment),wordLetters=baseLettersOf(word);
  if(!fragLetters.length||fragLetters.length>wordLetters.length)return fragment;
  if(!fragLetters.every(isArabicLetter)||!wordLetters.every(isArabicLetter))return fragment;
  for(var start=0;start+fragLetters.length<=wordLetters.length;start++){
    if(wordLetters.slice(start,start+fragLetters.length).join("")===fragLetters.join(""))
      return positionalSegment(fragment,wordLetters,start,start+fragLetters.length);
  }
  return fragment;
}
function matchPairDisplay(pair){
  return [fragmentDisplayInWord(pair[0],pair[1]),fragmentDisplayInWord(pair[1],pair[0])];
}
/* اختيار يملأ فراغاً داخل كلمة: يأخذ شكله من الحرفين حول الفراغ،
   أما الفراغ الذي هو كلمة كاملة في الجملة فيبقى الاختيار كما هو */
function optionDisplay(a,option){
  var q=String(a.question||""),blank=q.indexOf("___");
  if(blank===-1)return option;
  var before=q.slice(0,blank),after=q.slice(blank+3);
  var prevChar=Array.from(before.replace(/ـ/g,"")).pop()||"";
  var nextChar=Array.from(after.replace(/ـ/g,""))[0]||"";
  var insideWord=isArabicLetter(prevChar)||isArabicLetter(nextChar);
  if(!insideWord)return option;
  var letters=baseLettersOf(option);
  if(!letters.length||!letters.every(isArabicLetter))return option;
  var joinsPrev=isArabicLetter(prevChar)&&NON_JOINING_NEXT.indexOf(prevChar)===-1&&letters[0]!=="ء";
  var joinsNext=isArabicLetter(nextChar)&&nextChar!=="ء"
    &&NON_JOINING_NEXT.indexOf(letters[letters.length-1])===-1;
  return (joinsPrev?"ـ":"")+String(option).replace(/ـ/g,"")+(joinsNext?"ـ":"");
}
/* ترتيب حروف كلمة واحدة: كل بطاقة بشكلها داخل الكلمة؛ الكلمات والأعداد كما هي */
function orderDisplayItems(items){
  var list=(items||[]).slice();
  var allLetters=list.length>=2&&list.every(function(item){
    var letters=baseLettersOf(item);
    return letters.length===1&&isArabicLetter(letters[0]);
  });
  return allLetters?positionalLetters(list.join("")):list;
}
function parseList(text){
  return String(text||"").split(/[،,\n]+/).map(function(s){return s.trim()}).filter(Boolean);
}
function parsePairs(text){
  return String(text||"").split(/\n+/).map(function(line){
    var parts=line.split(/\s*=\s*/);
    return parts.length>=2?[parts[0].trim(),parts.slice(1).join("=").trim()]:null;
  }).filter(function(p){return p&&p[0]&&p[1]});
}
function shuffled(arr){
  var a=arr.slice();
  for(var tries=0;tries<12;tries++){
    for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t}
    if(a.length<2||a.some(function(v,i){return v!==arr[i]}))break;
  }
  return a;
}
function answerSummary(a){
  switch(a.type){
    case "fill": return "الإجابة الصحيحة: "+(a.options?optionDisplay(a,a.options[a.correct]):"");
    case "order": return "الترتيب الصحيح: "+orderDisplayItems(a.items).join(" ← ");
    case "match": return "التوصيل: "+(a.pairs||[]).map(function(p){
      var d=matchPairDisplay(p);return d[0]+" = "+d[1]}).join("، ");
    case "puzzle": return "صورة «"+puzzleImage(a.image).name+"» — "+arNum(a.grid)+"×"+arNum(a.grid)+" قطع";
    case "math-op": return opText(a).replace("؟",arNum(opAnswer(a)));
    case "math-compare": return (a.mode==="smaller"?"العدد الأصغر: ":"العدد الأكبر: ")
      +arNum((a.numbers||[])[a.correct])+" من "+(a.numbers||[]).map(arNum).join("، ");
    case "math-sort": return "الترتيب "+(a.direction==="desc"?"التنازلي":"التصاعدي")+": "
      +sortedMathNumbers(a).map(arNum).join(" ← ");
    case "math-count": return "عدد العناصر: "+arNum(a.count)+" "+mathItemIcon(a.item);
    case "math-add": return "يضيف "+arNum(a.target)+" من "+mathItemIcon(a.item);
    case "word": return (a.mode==="analyze"?"تحليل":"تركيب")+" كلمة: "+a.word+" = "
      +positionalLetters(a.word).join(" + ");
    case "syllable": return (a.mode==="analyze"?"تحليل":"تركيب")+" مقاطع: "+a.word+" = "
      +syllableDisplayUnits(a).join(" / ");
    case "listen": return "المسموع: "+(a.spoken||"")+" — الإجابة الصحيحة: "
      +(a.options?a.options[a.correct]:"");
    default: return "الإجابة الصحيحة: "+(a.options?optionDisplay(a,a.options[a.correct]):"");
  }
}
function promptOf(a){
  if(a.type==="word")return a.mode==="analyze"
    ?"حلّل الكلمة إلى حروفها: المس الحروف بالترتيب"
    :"ركّب كلمة من الحروف: المس الحروف بالترتيب الصحيح";
  if(a.type==="listen")return a.question||"استمع جيداً ثم اختر الإجابة الصحيحة";
  if(a.type==="math-op")return a.operation==="subtract"?"كم ناتج الطرح؟":"كم ناتج الجمع؟";
  if(a.type==="math-compare")return a.mode==="smaller"?"اختر العدد الأصغر":"اختر العدد الأكبر";
  if(a.type==="math-sort")return a.direction==="desc"
    ?"رتّب الأعداد من الأكبر إلى الأصغر":"رتّب الأعداد من الأصغر إلى الأكبر";
  if(a.type==="math-count")return "عدّ العناصر ثم اختر العدد الصحيح";
  if(a.type==="math-add")return "أضف العناصر حتى يصبح عددها "+arNum(a.target);
  if(a.type==="syllable")return a.mode==="analyze"
    ?"حلّل الكلمة إلى مقاطع صوتية: المس المقاطع بالترتيب"
    :"ركّب كلمة من المقاطع: المس المقاطع بالترتيب الصحيح";
  return a.question||"";
}

/* حقول المعلم تتغير حسب الصيغة */
function optionsFieldsHTML(qLabel,qPlaceholder,examples){
  var rows="";
  for(var i=0;i<3;i++){
    rows+='<div class="opt-row"><span class="opt-num">'+["١","٢","٣"][i]+'</span>'
      +'<input type="text" class="ruqaa-input" id="fOpt'+(i+1)+'" placeholder="الاختيار '+["الأول","الثاني","الثالث"][i]+' — مثال: '+examples[i]+'" aria-label="الاختيار '+["الأول","الثاني","الثالث"][i]+'" required>'
      +'<label class="correct-toggle"><input type="radio" name="fCorrect" value="'+i+'" aria-label="الاختيار '+["الأول","الثاني","الثالث"][i]+' هو الإجابة الصحيحة"'+(i===0?" checked":"")+'> هي الصحيحة ✓</label></div>';
  }
  return '<label class="f"><span>'+qLabel+'</span>'
    +'<textarea class="ruqaa-input" id="fQuestion" rows="2" placeholder="'+qPlaceholder+'" required></textarea></label>'+rows;
}
function modePillsHTML(analyzeLabel,composeLabel){
  return '<span style="display:block;font-weight:800;margin-bottom:7px;font-size:15px">نوع التمرين</span>'
    +'<div class="mode-pills" role="radiogroup" aria-label="نوع التمرين">'
    +'<label class="subj-pill ar"><input type="radio" name="fMode" value="analyze" checked>'+analyzeLabel+'</label>'
    +'<label class="subj-pill ma"><input type="radio" name="fMode" value="compose">'+composeLabel+'</label></div>';
}
function listenFieldsHTML(){
  var rows="";
  for(var i=0;i<3;i++){
    rows+='<div class="opt-row"><span class="opt-num">'+["١","٢","٣"][i]+'</span>'
      +'<input type="text" class="ruqaa-input" id="fOpt'+(i+1)+'" placeholder="الاختيار '+["الأول","الثاني","الثالث"][i]+' — مثال: '+["سمكة","شمس","مدرسة"][i]+'" aria-label="الاختيار '+["الأول","الثاني","الثالث"][i]+'" required>'
      +'<label class="correct-toggle"><input type="radio" name="fCorrect" value="'+i+'" aria-label="الاختيار '+["الأول","الثاني","الثالث"][i]+' هو الإجابة الصحيحة"'+(i===0?" checked":"")+'> هي الصحيحة ✓</label></div>';
  }
  return '<label class="f"><span>النص الذي سيُسمع (كلمة أو مقطع، واكتب الحركات لنطق أوضح)</span>'
    +'<input type="text" class="ruqaa-input" id="fSpoken" placeholder="مثال: سَمَكَة — أو: ما" required></label>'
    +'<button type="button" class="btn green listen-test" id="listenTestBtn">🔊 اسمع النطق الآن قبل الحفظ</button>'
    +speechWarningHTML()
    +'<p class="field-hint">لن يرى التلميذ هذا النص مكتوباً، سيسمعه فقط. واجعل عنوان النشاط عاماً مثل «استمع واختر ١» حتى لا يكشف الإجابة.</p>'
    +rows;
}
/* حقول صيغ الرياضيات: أرقام عربية بالرقعة، وتقبل الكتابة بالغربية أيضاً */
function numFieldHTML(id,label,placeholder){
  return '<label class="f"><span>'+label+'</span>'
    +'<input type="text" inputmode="numeric" autocomplete="off" class="ruqaa-input math-num" data-num-input id="'+id+'" placeholder="'+placeholder+'" required></label>';
}
function mathPillsHTML(name,options,label){
  return '<span style="display:block;font-weight:800;margin-bottom:7px;font-size:15px">'+label+'</span>'
    +'<div class="mode-pills" role="radiogroup" aria-label="'+label+'">'
    +options.map(function(o,i){
      return '<label class="subj-pill '+(i===0?"ar":"ma")+'"><input type="radio" name="'+name+'" value="'+o[0]+'"'
        +(i===0?" checked":"")+'>'+o[1]+'</label>';
    }).join("")+'</div>';
}
function itemPillsHTML(){
  return '<span style="display:block;font-weight:800;margin-bottom:7px;font-size:15px">اختر العنصر</span>'
    +'<div class="item-pills" role="radiogroup" aria-label="عنصر العدّ">'
    +MATH_ITEMS.map(function(it,i){
      return '<label class="item-pill"><input type="radio" name="fItem" value="'+it.id+'"'
        +(i===0?" checked":"")+' aria-label="'+it.name+'"><span aria-hidden="true">'+it.icon+'</span>'+it.name+'</label>';
    }).join("")+'</div>';
}
function mathOpFieldsHTML(){
  return mathPillsHTML("fOperation",[["add","➕ جمع"],["subtract","➖ طرح"]],"العملية")
    +'<div class="math-num-grid">'
    +numFieldHTML("fNum1","العدد الأول","مثال: ٧")
    +numFieldHTML("fNum2","العدد الثاني","مثال: ٥")
    +'</div>'
    +'<p class="field-hint">تُولَّد الاختيارات الثلاثة تلقائياً: الناتج الصحيح وبديلان قريبان منه. '
    +'وإن أردت بديلين من عندك اكتبهما في الحقلين التاليين. في الطرح لا يكون العدد الثاني أكبر من الأول.</p>'
    +'<div class="math-num-grid">'
    +'<label class="f"><span>بديل أول (اختياري)</span>'
    +'<input type="text" inputmode="numeric" autocomplete="off" class="ruqaa-input math-num" data-num-input id="fAlt1" placeholder="اتركه فارغاً للتوليد التلقائي"></label>'
    +'<label class="f"><span>بديل ثانٍ (اختياري)</span>'
    +'<input type="text" inputmode="numeric" autocomplete="off" class="ruqaa-input math-num" data-num-input id="fAlt2" placeholder="اتركه فارغاً للتوليد التلقائي"></label>'
    +'</div>';
}
function mathCompareFieldsHTML(){
  return mathPillsHTML("fCompareMode",[["bigger","🔼 العدد الأكبر"],["smaller","🔽 العدد الأصغر"]],"ماذا يختار التلميذ؟")
    +'<div class="math-num-grid three">'
    +numFieldHTML("fCmp1","العدد الأول","مثال: ١٢")
    +numFieldHTML("fCmp2","العدد الثاني","مثال: ٧")
    +numFieldHTML("fCmp3","العدد الثالث","مثال: ١٥")
    +'</div>'
    +'<p class="field-hint">اكتب ثلاثة أعداد مختلفة، وسيضغط التلميذ العدد الأكبر أو الأصغر منها.</p>';
}
function mathSortFieldsHTML(){
  return mathPillsHTML("fDirection",[["asc","⬆️ تصاعدي: من الأصغر"],["desc","⬇️ تنازلي: من الأكبر"]],"اتجاه الترتيب")
    +'<label class="f"><span>الأعداد (٤ أو ٥ أعداد مختلفة، مفصولة بمسافة أو فاصلة)</span>'
    +'<input type="text" inputmode="numeric" autocomplete="off" class="ruqaa-input math-num" data-num-input id="fSortNums" placeholder="مثال: ٣ ٧ ١ ٥" required></label>'
    +'<p class="field-hint">ستظهر مبعثرة عند التلميذ، ويلمسها واحداً بعد واحد بالترتيب المطلوب، مع زرّي تراجع وإعادة.</p>';
}
function mathCountFieldsHTML(){
  return itemPillsHTML()
    +numFieldHTML("fCount","عدد العناصر (من ١ إلى ٢٠)","مثال: ٦")
    +'<p class="field-hint">ستظهر العناصر مرتبة في صفوف، ويعدّها التلميذ ثم يختار العدد الصحيح من ثلاثة اختيارات قريبة. اجعل عنوان النشاط عاماً حتى لا يكشف العدد.</p>';
}
function mathAddFieldsHTML(){
  return itemPillsHTML()
    +numFieldHTML("fTarget","العدد المطلوب (من ١ إلى ٢٠)","مثال: ٥")
    +'<p class="field-hint">يرى التلميذ العدد المطلوب كبيراً، ويضغط زر الإضافة ليضع عنصراً واحداً كل مرة مع عدّاد، ويقدر أن ينقص عنصراً، ثم يضغط «تم».</p>';
}
function renderTypePills(){
  $("typePills").innerHTML=ACTIVITY_TYPES.map(function(t,i){
    return '<label class="type-pill"><input type="radio" name="aType" value="'+t.id+'"'+(i===0?" checked":"")
      +' aria-label="'+t.name+'"><span class="t-ico" aria-hidden="true">'+t.icon+'</span>'+t.name
      +'<small>'+t.hint+'</small></label>';
  }).join("");
  $("typePills").querySelectorAll("input").forEach(function(r){
    r.addEventListener("change",renderTypeFields);
  });
}
function currentType(){return checkedValue("aType")||"choice"}
function lockSubjectForType(type){
  /* صيغ الرياضيات مادتها الرياضيات حتماً، فلا تختلط بالعربية */
  var ar=document.querySelector('input[name="aSubject"][value="arabic"]');
  var ma=document.querySelector('input[name="aSubject"][value="math"]');
  if(!ar||!ma)return;
  if(isMathType(type)){ma.checked=true;ar.disabled=true}
  else ar.disabled=false;
}
function renderTypeFields(){
  var type=currentType(), box=$("typeFields");
  $("typeFieldsTitle").textContent="سؤال: "+typeName(type);
  lockSubjectForType(type);
  previewAddCount=0;
  if(type==="choice"){
    box.innerHTML=optionsFieldsHTML("اكتب السؤال كما سيقرأه التلميذ","مثال: ما الكلمة التي تبدأ بحرف س؟",["سمكة","قمر","باب"]);
  }else if(type==="fill"){
    box.innerHTML='<p class="field-hint">اكتب الجملة وضع <b dir="ltr">___</b> مكان الفراغ، وسيملؤه التلميذ بلمس الكلمة المناسبة. وإذا كان الفراغ حرفاً داخل كلمة (مثل: مد___سة) ظهرت بطاقة الحرف بشكله داخل الكلمة.</p>'
      +optionsFieldsHTML("الجملة وفيها فراغ","مثال: تشرق ___ في الصباح",["الشمس","القمر","النجمة"]);
  }else if(type==="order"){
    box.innerHTML='<label class="f"><span>تعليمة السؤال</span>'
      +'<textarea class="ruqaa-input" id="fQuestion" rows="2" placeholder="مثال: رتّب الأعداد من الأصغر إلى الأكبر" required></textarea></label>'
      +'<label class="f"><span>العناصر بترتيبها الصحيح، مفصولة بفاصلة</span>'
      +'<textarea class="ruqaa-input" id="fItems" rows="2" placeholder="مثال: ١ ، ٢ ، ٣ ، ٤ — أو: أنا ، أحب ، مدرستي" required></textarea></label>'
      +'<p class="field-hint">ستظهر مبعثرة عند التلميذ، ويلمسها واحداً بعد واحد بالترتيب الصحيح، مع زرّي تراجع وإعادة. وإذا كانت العناصر حروف كلمة واحدة ظهرت كل بطاقة بشكل الحرف داخل الكلمة.</p>';
  }else if(type==="match"){
    box.innerHTML='<label class="f"><span>تعليمة السؤال</span>'
      +'<textarea class="ruqaa-input" id="fQuestion" rows="2" placeholder="مثال: صِل الكلمة بصورتها" required></textarea></label>'
      +'<label class="f"><span>الأزواج: كل زوج في سطر بصيغة «كلمة = رمز» (من زوجين إلى أربعة)</span>'
      +'<textarea class="ruqaa-input" id="fPairs" rows="4" placeholder="سمكة = 🐟&#10;قطة = 🐱&#10;عصفور = 🐦" required></textarea></label>'
      +'<p class="field-hint">يصلح أيضاً: حرف = كلمة (وتظهر بطاقة الحرف بشكله داخل الكلمة: بـ = بطة)، أو عدد = مجموعة رموز مثل ٣ = ⭐⭐⭐. العمود الثاني يظهر مبعثراً.</p>';
  }else if(type==="puzzle"){
    box.innerHTML='<label class="f"><span>تعليمة السؤال</span>'
      +'<input type="text" class="ruqaa-input" id="fQuestion" value="ركّب الصورة: المس قطعة ثم المس القطعة التي تريد تبديلها معها"></label>'
      +'<span style="display:block;font-weight:800;margin-bottom:7px;font-size:15px">اختر الصورة</span>'
      +'<div class="puzzle-choices" role="radiogroup" aria-label="صورة التركيب">'
      +PUZZLE_IMAGES.map(function(im,i){
        return '<label class="puzzle-choice"><input type="radio" name="fImage" value="'+im.id+'"'+(i===0?" checked":"")
          +' aria-label="صورة '+im.name+'"><img src="'+puzzleURI(im.id)+'" alt="صورة '+im.name+'">'+im.name+'</label>';
      }).join("")+'</div>'
      +'<span style="display:block;font-weight:800;margin-bottom:7px;font-size:15px">عدد القطع</span>'
      +'<div class="mode-pills" role="radiogroup" aria-label="عدد قطع الصورة">'
      +'<label class="subj-pill ar"><input type="radio" name="fGrid" value="2" checked>سهل: ٢×٢ (٤ قطع)</label>'
      +'<label class="subj-pill ma"><input type="radio" name="fGrid" value="3">أصعب: ٣×٣ (٩ قطع)</label></div>';
  }else if(type==="word"){
    box.innerHTML=modePillsHTML("🔍 تحليل الكلمة إلى حروفها","🧱 تركيب كلمة من حروفها")
      +'<label class="f"><span>الكلمة</span>'
      +'<input type="text" class="ruqaa-input" id="fWord" placeholder="مثال: سمكة" required></label>'
      +'<label class="f"><span>حروف إضافية للتشتيت (اختياري، مفصولة بمسافة)</span>'
      +'<input type="text" class="ruqaa-input" id="fExtra" placeholder="مثال: ب ر"></label>'
      +'<p class="field-hint">تحليلاً وتركيباً تظهر بطاقة كل حرف بشكله كما هو داخل الكلمة تماماً (مدرسة = مـ + ـد + ر + سـ + ـة)، ويلمسها التلميذ بالترتيب فتتصل في التركيب وتكوّن الكلمة.</p>';
  }else if(type==="math-op"){
    box.innerHTML=mathOpFieldsHTML();
  }else if(type==="math-compare"){
    box.innerHTML=mathCompareFieldsHTML();
  }else if(type==="math-sort"){
    box.innerHTML=mathSortFieldsHTML();
  }else if(type==="math-count"){
    box.innerHTML=mathCountFieldsHTML();
  }else if(type==="math-add"){
    box.innerHTML=mathAddFieldsHTML();
  }else if(type==="listen"){
    box.innerHTML=listenFieldsHTML();
  }else if(type==="syllable"){
    box.innerHTML=modePillsHTML("🔍 تحليل الكلمة إلى مقاطع","🧱 تركيب كلمة من المقاطع")
      +'<label class="f"><span>الكلمة</span>'
      +'<input type="text" class="ruqaa-input" id="fWord" placeholder="مثال: سمكة" required></label>'
      +'<label class="f"><span>المقاطع الصوتية بالحركات، مفصولة بـ /</span>'
      +'<input type="text" class="ruqaa-input" id="fSyllables" placeholder="مثال: سَ / مَ / كَة — أو: مَدْ / رَ / سَة" required></label>'
      +'<p class="field-hint">اكتب الحركات على المقاطع كما في المنهاج، وستظهر كل بطاقة مقطع بحروفه بأشكالها داخل الكلمة (سمكة = سَـ / ـمَـ / ـكَة، ومدرسة = مَدْ / رَ / سَة)، مبعثرة عند التلميذ ليلمسها بالترتيب.</p>';
  }
  box.querySelectorAll("[data-num-input]").forEach(function(el){
    el.addEventListener("input",function(){toArDigitsInInput(el)});
  });
  var testBtn=$("listenTestBtn");
  if(testBtn)testBtn.addEventListener("click",function(){
    if(!fieldVal("fSpoken")){toast("اكتب النص الذي سيُسمع أولاً");return}
    speakArabic(fieldVal("fSpoken"));
  });
  updatePreview();
}
function fieldVal(id){var el=$(id);return el?el.value.trim():""}
function collectActivity(silent){
  function fail(msg){if(!silent)toast(msg);return null}
  var type=currentType();
  var pts=parseArInt($("aPoints").value);
  var a={type:type,title:fieldVal("aTitle"),
    subject:isMathType(type)?"math":(checkedValue("aSubject")||"arabic"),
    points:isNaN(pts)?10:Math.min(100,Math.max(1,pts))};
  if(type==="math-op"){
    a.operation=checkedValue("fOperation")||"add";
    a.num1=parseArInt(fieldVal("fNum1"));a.num2=parseArInt(fieldVal("fNum2"));
    if(isNaN(a.num1)||isNaN(a.num2))return fail("اكتب العددين بالأرقام العربية أو الغربية");
    if(a.num1>100||a.num2>100)return fail("الأعداد لصف أول: ١٠٠ كحد أقصى");
    if(a.operation==="subtract"&&a.num2>a.num1)
      return fail("في الطرح لا يكون العدد الثاني أكبر من الأول، حتى لا يكون الناتج سالباً");
    var alt1=fieldVal("fAlt1"),alt2=fieldVal("fAlt2"),manual=null;
    if(alt1||alt2){
      var m1=parseArInt(alt1),m2=parseArInt(alt2);
      if(isNaN(m1)||isNaN(m2))return fail("اكتب البديلين معاً أو اتركهما فارغين للتوليد التلقائي");
      if(m1>200||m2>200||m1===m2||m1===opAnswer(a)||m2===opAnswer(a))
        return fail("البديلان يجب أن يختلفا عن الناتج وعن بعضهما");
      manual=[m1,m2];
    }
    var made=mathOptions(opAnswer(a),manual,0,a.num1+a.num2+(a.operation==="subtract"?1:0));
    a.options=made.options;a.correct=made.correct;a.question=promptOf(a);
  }else if(type==="math-compare"){
    a.mode=checkedValue("fCompareMode")||"bigger";
    a.numbers=[parseArInt(fieldVal("fCmp1")),parseArInt(fieldVal("fCmp2")),parseArInt(fieldVal("fCmp3"))];
    if(a.numbers.some(isNaN))return fail("اكتب الأعداد الثلاثة بالأرقام العربية أو الغربية");
    if(a.numbers.some(function(n){return n>100}))return fail("الأعداد لصف أول: ١٠٠ كحد أقصى");
    if(new Set(a.numbers).size!==3)return fail("اكتب ثلاثة أعداد مختلفة حتى يكون الجواب واحداً");
    var target=a.mode==="smaller"?Math.min.apply(null,a.numbers):Math.max.apply(null,a.numbers);
    a.correct=a.numbers.indexOf(target);a.question=promptOf(a);
  }else if(type==="math-sort"){
    a.direction=checkedValue("fDirection")||"asc";
    a.numbers=fieldVal("fSortNums").split(/[\s،,]+/).filter(Boolean).map(parseArInt);
    if(a.numbers.length<4||a.numbers.length>5||a.numbers.some(isNaN))
      return fail("اكتب ٤ أو ٥ أعداد مفصولة بمسافة أو فاصلة");
    if(a.numbers.some(function(n){return n>100}))return fail("الأعداد لصف أول: ١٠٠ كحد أقصى");
    if(new Set(a.numbers).size!==a.numbers.length)return fail("اكتب أعداداً مختلفة دون تكرار");
    a.question=promptOf(a);
  }else if(type==="math-count"){
    a.item=checkedValue("fItem")||"apple";
    a.count=parseArInt(fieldVal("fCount"));
    if(isNaN(a.count)||a.count<1||a.count>20)return fail("عدد العناصر من ١ إلى ٢٠");
    var madeC=mathOptions(a.count,null,1,a.count);
    a.options=madeC.options;a.correct=madeC.correct;a.question=promptOf(a);
  }else if(type==="math-add"){
    a.item=checkedValue("fItem")||"star";
    a.target=parseArInt(fieldVal("fTarget"));
    if(isNaN(a.target)||a.target<1||a.target>20)return fail("العدد المطلوب من ١ إلى ٢٠");
    a.question=promptOf(a);
  }else if(type==="listen"){
    a.spoken=fieldVal("fSpoken");
    a.question="استمع جيداً ثم اختر الإجابة الصحيحة";
    a.options=[fieldVal("fOpt1"),fieldVal("fOpt2"),fieldVal("fOpt3")];
    a.correct=+(checkedValue("fCorrect")||0);
    if(!a.spoken||a.options.some(function(o){return !o}))return fail("اكتب النص الذي سيُسمع والاختيارات الثلاثة");
  }else if(type==="choice"||type==="fill"){
    a.question=fieldVal("fQuestion");
    a.options=[fieldVal("fOpt1"),fieldVal("fOpt2"),fieldVal("fOpt3")];
    a.correct=+(checkedValue("fCorrect")||0);
    if(!a.question||a.options.some(function(o){return !o}))return fail("اكتب السؤال والاختيارات الثلاثة");
    if(type==="fill"&&a.question.indexOf("___")===-1)return fail("ضع ___ مكان الفراغ في الجملة");
  }else if(type==="order"){
    a.question=fieldVal("fQuestion");a.items=parseList(fieldVal("fItems"));
    if(!a.question||a.items.length<2)return fail("اكتب التعليمة وعنصرين على الأقل مفصولين بفاصلة");
    if(a.items.length>6)return fail("الترتيب لصف أول: ٦ عناصر كحد أقصى");
  }else if(type==="match"){
    a.question=fieldVal("fQuestion");a.pairs=parsePairs(fieldVal("fPairs"));
    if(!a.question||a.pairs.length<2)return fail("اكتب زوجين على الأقل، كل زوج في سطر: كلمة = رمز");
    if(a.pairs.length>4)return fail("التوصيل لصف أول: ٤ أزواج كحد أقصى");
  }else if(type==="puzzle"){
    a.question=fieldVal("fQuestion")||"ركّب الصورة";
    a.image=checkedValue("fImage")||"garden";
    a.grid=+(checkedValue("fGrid")||2);
  }else if(type==="word"){
    a.mode=checkedValue("fMode")||"analyze";a.word=fieldVal("fWord");
    a.extra=fieldVal("fExtra").split(/[\s،,]+/).filter(Boolean);
    a.question=promptOf(a);
    if(splitLetters(a.word).length<2)return fail("اكتب كلمة من حرفين على الأقل");
  }else if(type==="syllable"){
    a.mode=checkedValue("fMode")||"analyze";a.word=fieldVal("fWord");
    a.syllables=fieldVal("fSyllables").split("/").map(function(s){return s.trim()}).filter(Boolean);
    a.question=promptOf(a);
    if(!a.word||a.syllables.length<2)return fail("اكتب الكلمة ومقطعين على الأقل مفصولين بـ /");
  }
  return a;
}
function chipsHTML(items){
  return '<div class="chip-row">'+items.map(function(x){return '<span class="chip">'+escAr(x)+'</span>'}).join("")+'</div>';
}
var previewAddCount=0;
function updatePreview(){
  var box=$("activityPreview");if(!box)return;
  var a=collectActivity(true);
  var head='<h4>👀 معاينة كما سيراها التلميذ — '+typeIcon(currentType())+' '+typeName(currentType())+'</h4>';
  if(!a){box.innerHTML=head+'<p class="field-hint" style="margin:0">املأ الحقول في الأعلى وستظهر المعاينة هنا.</p>';return}
  var body="";
  if(a.type==="listen")body='<div class="pv-q">'+esc(a.question)+'</div>'
    +'<div class="listen-wrap"><button type="button" class="listen-speaker" data-preview-listen aria-label="اسمع النطق">🔊</button>'
    +'<p class="moves-note">اضغط السماعة واستمع، ويمكنك إعادة السماع كما تشاء</p></div>'
    +speechWarningHTML()
    +chipsHTML(a.options);
  else if(a.type==="choice")body='<div class="pv-q">'+esc(a.question)+'</div>'
    +chipsHTML(a.options.map(function(o){return optionDisplay(a,o)}));
  else if(a.type==="fill")body='<div class="pv-q">'+esc(a.question).replace("___",'<span class="blank">؟</span>')+'</div>'
    +chipsHTML(a.options.map(function(o){return optionDisplay(a,o)}));
  else if(a.type==="order")body='<div class="pv-q">'+esc(a.question)+'</div>'+chipsHTML(shuffled(orderDisplayItems(a.items)));
  else if(a.type==="match")body='<div class="pv-q">'+esc(a.question)+'</div>'
    +chipsHTML(a.pairs.map(function(p){return matchPairDisplay(p)[0]}))
    +chipsHTML(shuffled(a.pairs.map(function(p){return matchPairDisplay(p)[1]})));
  else if(a.type==="puzzle")body='<div class="pv-q">'+esc(a.question)+'</div>'
    +'<img src="'+puzzleURI(a.image)+'" alt="معاينة صورة '+puzzleImage(a.image).name+'">'
    +'<p class="field-hint" style="margin:8px 0 0">ستُقسّم إلى '+arNum(a.grid*a.grid)+' قطع مبعثرة يبدّلها التلميذ باللمس.</p>';
  else if(a.type==="word")body='<div class="pv-q">'+escAr(promptOf(a))+'</div>'
    +(a.mode==="analyze"?'<div class="pv-q">'+esc(a.word)+'</div>':"")
    +chipsHTML(shuffled(positionalLetters(a.word).concat(a.extra)));
  else if(a.type==="syllable")body='<div class="pv-q">'+escAr(promptOf(a))+'</div>'
    +(a.mode==="analyze"?'<div class="pv-q">'+esc(a.word)+'</div>':"")
    +chipsHTML(shuffled(syllableDisplayUnits(a)));
  else if(a.type==="math-op")body='<div class="pv-q">'+escAr(promptOf(a))+'</div>'
    +'<div class="math-op-big" dir="rtl">'+esc(opText(a))+'</div>'
    +chipsHTML(a.options.map(arNum));
  else if(a.type==="math-compare")body='<div class="pv-q">'+escAr(promptOf(a))+'</div>'
    +chipsHTML(a.numbers.map(arNum));
  else if(a.type==="math-sort")body='<div class="pv-q">'+escAr(promptOf(a))+'</div>'
    +chipsHTML(shuffled(a.numbers).map(arNum));
  else if(a.type==="math-count")body='<div class="pv-q">'+escAr(promptOf(a))+'</div>'
    +itemsHTML(a.item,a.count)+chipsHTML(a.options.map(arNum));
  else if(a.type==="math-add"){
    if(previewAddCount>a.target+5)previewAddCount=a.target+5;
    body='<div class="pv-q">'+escAr(promptOf(a))+'</div>'
      +'<div class="math-target" aria-label="العدد المطلوب">'+arNum(a.target)+'</div>'
      +'<div class="add-zone">'+(previewAddCount
          ?itemsHTML(a.item,previewAddCount)
          :'<span class="placeholder">اضغط زر الإضافة لوضع العناصر هنا</span>')+'</div>'
      +'<p class="moves-note">أضفت: '+arNum(previewAddCount)+' من '+arNum(a.target)+'</p>'
      +'<div class="quiz-tools">'
      +'<button type="button" class="btn green" data-preview-add>＋ أضف '+mathItemIcon(a.item)+'</button>'
      +'<button type="button" class="btn ghost" data-preview-remove'+(previewAddCount?"":" disabled")+'>− أنقص</button>'
      +'</div>';
  }
  box.innerHTML=head+body;
  var pvBtn=box.querySelector("[data-preview-listen]");
  if(pvBtn)pvBtn.addEventListener("click",function(){speakArabic(a.spoken)});
  var pvAdd=box.querySelector("[data-preview-add]");
  if(pvAdd)pvAdd.addEventListener("click",function(){
    if(previewAddCount<a.target+5)previewAddCount++;
    updatePreview();
  });
  var pvRemove=box.querySelector("[data-preview-remove]");
  if(pvRemove)pvRemove.addEventListener("click",function(){
    if(previewAddCount>0)previewAddCount--;
    updatePreview();
  });
}

var editingId=null;
function setField(id,val){var el=$(id);if(el)el.value=val==null?"":val}
function setRadio(name,val){document.querySelectorAll('input[name="'+name+'"]').forEach(function(r){r.checked=r.value===String(val)})}
function loadActivityIntoForm(a){
  editingId=a.id;
  setRadio("aType",a.type||"choice");
  renderTypeFields();
  setField("aTitle",a.title);setRadio("aSubject",a.subject);setField("aPoints",arNum(a.points));lockSubjectForType(a.type||"choice");
  if(a.type==="math-op"){
    setRadio("fOperation",a.operation);setField("fNum1",arNum(a.num1));setField("fNum2",arNum(a.num2));
    var ds=(a.options||[]).filter(function(o,i){return i!==a.correct});
    var auto=nearDistractors(opAnswer(a),0);
    var manualDs=ds.length===2&&!(ds.indexOf(auto[0])!==-1&&ds.indexOf(auto[1])!==-1);
    setField("fAlt1",manualDs?arNum(ds[0]):"");setField("fAlt2",manualDs?arNum(ds[1]):"");
  }else if(a.type==="math-compare"){
    setRadio("fCompareMode",a.mode);
    setField("fCmp1",arNum(a.numbers[0]));setField("fCmp2",arNum(a.numbers[1]));setField("fCmp3",arNum(a.numbers[2]));
  }else if(a.type==="math-sort"){
    setRadio("fDirection",a.direction);
    setField("fSortNums",(a.numbers||[]).map(arNum).join(" "));
  }else if(a.type==="math-count"){
    setRadio("fItem",a.item);setField("fCount",arNum(a.count));
  }else if(a.type==="math-add"){
    setRadio("fItem",a.item);setField("fTarget",arNum(a.target));
  }else if(a.type==="listen"){
    setField("fSpoken",a.spoken);
    setField("fOpt1",a.options[0]);setField("fOpt2",a.options[1]);setField("fOpt3",a.options[2]);
    setRadio("fCorrect",a.correct);
  }else if(a.type==="choice"||a.type==="fill"){
    setField("fQuestion",a.question);
    setField("fOpt1",a.options[0]);setField("fOpt2",a.options[1]);setField("fOpt3",a.options[2]);
    setRadio("fCorrect",a.correct);
  }else if(a.type==="order"){setField("fQuestion",a.question);setField("fItems",(a.items||[]).join(" ، "))}
  else if(a.type==="match"){setField("fQuestion",a.question);
    setField("fPairs",(a.pairs||[]).map(function(pr){return pr[0]+" = "+pr[1]}).join("\n"))}
  else if(a.type==="puzzle"){setField("fQuestion",a.question);setRadio("fImage",a.image);setRadio("fGrid",a.grid)}
  else if(a.type==="word"){setRadio("fMode",a.mode);setField("fWord",a.word);setField("fExtra",(a.extra||[]).join(" "))}
  else if(a.type==="syllable"){setRadio("fMode",a.mode);setField("fWord",a.word);setField("fSyllables",(a.syllables||[]).join(" / "))}
  $("aSubmit").textContent="💾 حفظ التعديل";
  $("cancelEdit").classList.remove("hidden");
  updatePreview();
  window.scrollTo({top:0,behavior:"smooth"});
  toast("عدّل النشاط في النموذج ثم احفظ التعديل");
}
function cancelEditing(){
  editingId=null;
  $("aSubmit").textContent="＋ إضافة النشاط";
  $("cancelEdit").classList.add("hidden");
}
$("cancelEdit").addEventListener("click",function(){
  cancelEditing();
  $("activityForm").reset();$("aPoints").value="١٠";renderTypeFields();
  toast("أُلغي التعديل");
});
$("activityForm").addEventListener("input",function(e){
  if(e.target.hasAttribute&&e.target.hasAttribute("data-num-input"))toArDigitsInInput(e.target);
  updatePreview();
});
$("activityForm").addEventListener("change",updatePreview);
$("activityForm").addEventListener("submit",async function(e){
  e.preventDefault();
  if(!isTeacher())return;
  if(!fieldVal("aTitle")){toast("اكتب عنوان النشاط");return}
  var a=collectActivity(false);
  if(!a)return;
  var data=Object.assign({},a);
  if(Array.isArray(data.pairs))
    data.pairs=data.pairs.map(function(p){return {left:p[0],right:p[1]}});
  data.updatedAt=serverTimestamp();
  var wasEditing=editingId!==null;
  try{
    if(wasEditing){
      var existing=activityById(editingId);
      data.createdBy=existing&&existing.createdBy?existing.createdBy:state.session.uid;
      await updateDoc(doc(db,"activities",editingId),data);
      cancelEditing();
    }else{
      data.createdBy=state.session.uid;
      data.createdAt=serverTimestamp();
      await addDoc(collection(db,"activities"),data);
    }
  }catch(err){toast("تعذر حفظ النشاط، تحقق من الاتصال والصلاحيات");return}
  var keepType=a.type;
  e.target.reset();$("aPoints").value="١٠";
  document.querySelectorAll('input[name="aType"]').forEach(function(r){r.checked=r.value===keepType});
  renderTypeFields();
  toast(wasEditing?"حُفظ تعديل النشاط ✓":"أُضيف نشاط «"+typeName(a.type)+"»! سيراه التلاميذ عند دخولهم بحساباتهم");
});
$("sUser").addEventListener("input",function(){
  var u=this.value.trim().toLowerCase().replace(/[^a-z0-9._-]/g,"");
  $("sEmail").textContent=(u||"username")+"@mgstudent.app";
});
$("studentForm").addEventListener("submit",async function(e){
  e.preventDefault();
  if(!isTeacher())return;
  var name=$("sName").value.trim();
  var user=$("sUser").value.trim().toLowerCase().replace(/[^a-z0-9._-]/g,"");
  var pin=$("sPin").value.trim();
  var className=$("sClass").value.trim();
  if(!name){toast("اكتب اسم التلميذ");return}
  if(!user){toast("اكتب اسم مستخدم بأحرف إنجليزية");return}
  if(!/^\d{4}$/.test(pin)){toast("الرمز يجب أن يكون 4 أرقام");return}
  if(state.students.some(function(s){return s.username===user})){toast("اسم المستخدم مستعمل، اختر غيره");return}
  var email=user+"@mgstudent.app";
  /* تطبيق ثانوي بنفس إعداد Firebase الأصلي حتى لا تُستبدل جلسة المعلم */
  var secondaryApp=initializeApp(auth.app.options,"student-creator-"+Date.now());
  var secondaryAuth=getAuth(secondaryApp);
  try{
    var cred=await createUserWithEmailAndPassword(secondaryAuth,email,pinToPassword(pin));
    await setDoc(doc(db,"users",cred.user.uid),{
      name:name, username:user, email:email, className:className,
      role:"student", createdAt:serverTimestamp()
    });
    toast("أُنشئ حساب "+name+"، يدخل باسم المستخدم "+user+" ورمزه");
    e.target.reset();$("sEmail").textContent="username@mgstudent.app";
  }catch(err){
    toast(err&&err.code==="auth/email-already-in-use"
      ? "اسم المستخدم مستعمل، اختر غيره"
      : "تعذر إنشاء الحساب، تحقق من الاتصال وحاول مجدداً");
  }finally{
    try{await signOut(secondaryAuth)}catch(err){}
    try{await deleteApp(secondaryApp)}catch(err){}
  }
});

/* ---------- صفحة التلميذ (حسابه فقط) ---------- */
function setStudentSubject(subj){
  state.studentSubject=subj;state.quiz=null;renderAll();
  window.scrollTo({top:0,behavior:"smooth"});
}
$("subjArabic").addEventListener("click",function(){setStudentSubject("arabic")});
$("subjMath").addEventListener("click",function(){setStudentSubject("math")});

function renderStudent(){
  var st=currentStudent();
  if(!st)return;
  $("studentGreeting").textContent="مرحباً بك يا "+st.name+"!";
  var ar=state.studentSubject==="arabic";
  $("subjArabic").classList.toggle("sel",ar);
  $("subjMath").classList.toggle("sel",!ar);
  $("subjArabic").setAttribute("aria-pressed",ar?"true":"false");
  $("subjMath").setAttribute("aria-pressed",!ar?"true":"false");
  $("studentActivitiesTitle").textContent="أنشطة "+subjName(state.studentSubject);
  var mine=state.results.filter(function(r){return r.studentUid===st.uid});
  var doneIds=mine.map(function(r){return r.activityId});
  var acts=state.activities.filter(function(a){return a.subject===state.studentSubject});
  $("studentActivityCount").textContent=arNum(acts.length)+" نشاط";
  $("studentActivityCards").innerHTML=acts.length?acts.map(function(a){
    var done=doneIds.indexOf(a.id)!==-1;
    var best=done?Math.max.apply(null,mine.filter(function(r){return r.activityId===a.id})
      .map(function(r){return starsEarned(r.score,r.total)})):0;
    return '<div class="activity-row"><div class="a-main">'
      +'<span class="badge type">'+typeIcon(a.type)+' '+typeName(a.type)+'</span> '
      +'<span class="badge pts">⭐⭐⭐ حتى ثلاث نجوم</span>'
      +'<h3>'+escAr(a.title)+'</h3>'
      +'<p>'+(done?"أحسنت! جمعت "+STAR_WORDS[best]+" في هذا النشاط، ويمكنك إعادة المحاولة لجمع المزيد."
                  :"نشاط جديد بانتظارك يا بطل!")+'</p></div>'
      +'<button class="btn play '+(a.subject==="arabic"?"green":"")+'" data-play="'+a.id+'">'
      +(done?"العب من جديد":"ابدأ اللعب ▶")+'</button></div>';
  }).join(""):'<div class="empty">لا توجد أنشطة في هذه المادة بعد. انتظر معلمك ليضيف نشاطاً جديداً!</div>';
  $("studentActivityCards").querySelectorAll("[data-play]").forEach(function(b){
    b.addEventListener("click",function(){startQuiz(b.getAttribute("data-play"))});
  });
  /* أثناء الحل تختفي القوائم ويبقى السؤال وحده في المقدمة */
  $("studentHome").classList.toggle("hidden",!!state.quiz);
  $("studentResultsPanel").classList.toggle("hidden",!!state.quiz);
  renderQuiz();
  $("myResults").innerHTML=mine.length?mine.map(function(r){return resultRow(r,false)}).join("")
    :'<div class="empty">لم تحلّ أي نشاط بعد. اختر نشاطاً في الأعلى وابدأ!</div>';
}

/* ---------- البومة الصغيرة: شخصية التعزيز (مرسومة SVG داخل الصفحة) ---------- */
var PRAISE_IDLE=[
  "اقرأ السؤال بهدوء واختر 🌟",
  "فكّر جيداً، أنت تستطيع!",
  "ركّز وستعرف الإجابة"
];
var PRAISE_TRY=[
  "قريب! حاول مرة ثانية 💪",
  "فكّر من جديد يا بطل",
  "جرّب اختياراً آخر"
];
var PRAISE_FIRST=[
  "أحسنت يا بطل! 🎉",
  "رائع! أنت النجم ⭐",
  "ممتاز يا بطل! 🏆"
];
var PRAISE_RETRY=[
  "أحسنت! لم تستسلم 🎉",
  "برافو! نجحت ⭐"
];
function pick(list){return list[Math.floor(Math.random()*list.length)]}
function mascotSVG(){
  return '<svg viewBox="0 0 160 160" role="img" aria-label="البومة الصغيرة تشجعك">'
    +'<ellipse cx="58" cy="149" rx="14" ry="7" fill="#ff9800"/>'
    +'<ellipse cx="102" cy="149" rx="14" ry="7" fill="#ff9800"/>'
    +'<path d="M40 46 L31 18 L58 33 Z" fill="#1976d2"/>'
    +'<path d="M120 46 L129 18 L102 33 Z" fill="#1976d2"/>'
    +'<ellipse class="wing wing-l" cx="29" cy="99" rx="16" ry="35" fill="#1976d2"/>'
    +'<ellipse class="wing wing-r" cx="131" cy="99" rx="16" ry="35" fill="#1976d2"/>'
    +'<ellipse cx="80" cy="94" rx="50" ry="54" fill="#2196f3"/>'
    +'<ellipse cx="80" cy="113" rx="30" ry="34" fill="#fff8e1"/>'
    +'<polygon points="80,101 83.5,109.5 92.5,110 85.5,115.5 88,124 80,119 72,124 74.5,115.5 67.5,110 76.5,109.5" fill="#ffb300"/>'
    +'<ellipse cx="62" cy="72" rx="19" ry="20" fill="#e3f2fd"/>'
    +'<ellipse cx="98" cy="72" rx="19" ry="20" fill="#e3f2fd"/>'
    +'<circle cx="43" cy="93" r="8" fill="#ffab91" opacity=".85"/>'
    +'<circle cx="117" cy="93" r="8" fill="#ffab91" opacity=".85"/>'
    +'<g class="eyes-open"><circle cx="62" cy="74" r="6.5" fill="#2c3e50"/>'
    +'<circle cx="98" cy="74" r="6.5" fill="#2c3e50"/>'
    +'<circle cx="64.5" cy="71.5" r="2.2" fill="#fff"/><circle cx="100.5" cy="71.5" r="2.2" fill="#fff"/></g>'
    +'<g class="eyes-happy" fill="none" stroke="#2c3e50" stroke-width="5" stroke-linecap="round">'
    +'<path d="M50 76 Q62 63 74 76"/><path d="M86 76 Q98 63 110 76"/></g>'
    +'<polygon class="beak" points="80,85 70,93 80,103 90,93" fill="#ff9800"/>'
    +'<g class="beak-open"><ellipse cx="80" cy="96" rx="9" ry="8" fill="#b71c1c"/>'
    +'<ellipse cx="80" cy="100" rx="5" ry="3.5" fill="#ef9a9a"/></g>'
    +'<path d="M58 41 V58 Q80 68 102 58 V41 L80 50 Z" fill="#37474f"/>'
    +'<polygon points="80,14 122,32 80,50 38,32" fill="#2c3e50"/>'
    +'<line x1="122" y1="32" x2="122" y2="54" stroke="#ffb300" stroke-width="4" stroke-linecap="round"/>'
    +'<circle cx="122" cy="58" r="6" fill="#ffb300"/>'
    +'</svg>';
}

/* البومة أسفل يسار الصفحة: كلامها وحالتها يتبعان ما يفعله التلميذ، وترقص عند الإجابة الصحيحة.
   الفقاعة صغيرة وتختفي وحدها بعد ثوانٍ حتى لا تحجب شيئاً، وتعود عند تعزيز جديد أو لمس البومة */
var owlTimer=null, owlSignature="", owlSpeechHidden=false;
function showOwlSpeech(){
  var box=$("owlCompanion");
  owlSpeechHidden=false;
  box.classList.remove("speech-hidden");
  clearTimeout(owlTimer);
  owlTimer=setTimeout(function(){
    owlSpeechHidden=true;
    box.classList.add("speech-hidden");
  },box.classList.contains("mood-celebrate")?4500:3200);
}
$("owlMascot").addEventListener("click",showOwlSpeech);
function renderOwl(){
  var box=$("owlCompanion");
  if(!currentStudent()){
    box.classList.add("hidden");
    owlSignature="";clearTimeout(owlTimer);
    return;
  }
  if(!$("owlMascot").innerHTML)$("owlMascot").innerHTML=mascotSVG();
  var q=state.quiz;
  var mood=q?q.mood:"idle";
  var message=q?q.message:"اختر نشاطاً وهيّا نلعب! 🌟";
  box.className="owl-companion mood-"+mood+(owlSpeechHidden?" speech-hidden":"");
  $("owlSpeech").textContent=message;
  /* رسالة أو حالة جديدة تُظهر الفقاعة من جديد، وإعادة العرض نفسها لا تُعيدها بعد اختفائها */
  var signature=mood+"|"+message+"|"+(q?q.mistakes+"-"+q.moves+"-"+q.picked.length:0);
  if(signature!==owlSignature){owlSignature=signature;showOwlSpeech()}
}

/* ---------- التمرين: كل الصيغ باللمس، والبومة تعزّز، والنجوم للتلميذ ---------- */
function targetUnits(a){
  /* كل بطاقة حرف أو مقطع، تحليلاً وتركيباً وترتيباً، بأشكال حروفها داخل الكلمة */
  if(a.type==="order")return orderDisplayItems(a.items);
  if(a.type==="math-sort")return sortedMathNumbers(a).map(arNum);
  if(a.type==="word")return positionalLetters(a.word);
  if(a.type==="syllable")return syllableDisplayUnits(a);
  return [];
}
function startQuiz(activityId){
  if(!currentStudent())return;
  var a=activityById(activityId);if(!a)return;
  var q={activityId:activityId,mistakes:0,done:false,wrong:[],picked:[],tray:[],
    sel:null,matched:{},fillChoice:null,pieces:[],moves:0,added:0,optOrder:null,
    mood:"idle",message:a.type==="listen"?"اضغط السماعة واستمع جيداً 🎧"
      :a.type==="math-count"?"عدّ العناصر بهدوء واحداً واحداً 🍎"
      :a.type==="math-add"?"اضغط زر الإضافة حتى تبلغ العدد المطلوب ⭐"
      :pick(PRAISE_IDLE)};
  if(a.type==="math-op"||a.type==="math-compare"||a.type==="math-count")
    q.optOrder=shuffled([0,1,2]);
  if(a.type==="order"||a.type==="word"||a.type==="syllable"||a.type==="math-sort"){
    var units=targetUnits(a).map(function(label,i){return {label:label,key:i}});
    if(a.type==="word"&&a.extra)units=units.concat(a.extra.map(function(label,i){return {label:label,key:-1-i}}));
    q.tray=shuffled(units);
  }
  if(a.type==="match")q.rightOrder=shuffled(a.pairs.map(function(_,i){return i}));
  if(a.type==="puzzle"){
    var n=a.grid*a.grid,base=[];
    for(var i=0;i<n;i++)base.push(i);
    q.pieces=shuffled(base);
  }
  state.quiz=q;
  renderAll();
  window.scrollTo({top:0,behavior:"smooth"});
}
function closeQuiz(){
  stopSpeaking();
  state.quiz=null;
  renderAll();
  window.scrollTo({top:0,behavior:"smooth"});
}
function finishQuiz(){
  var st=currentStudent(),q=state.quiz,a=activityById(q&&q.activityId);
  if(!st||!q||q.done||!a)return;
  stopSpeaking();
  q.done=true;q.mood="celebrate";
  q.message=pick(q.mistakes===0?PRAISE_FIRST:PRAISE_RETRY);
  var score=q.mistakes===0?a.points:q.mistakes<=2?Math.ceil(a.points*2/3):Math.max(1,Math.round(a.points/3));
  renderAll();
  addDoc(collection(db,"results"),{
    studentUid:st.uid, studentName:st.name, studentEmail:st.email,
    username:st.username||"", className:st.className||"",
    activityId:a.id, activityTitle:a.title, subject:a.subject, type:a.type,
    score:score, total:a.points, attempts:q.mistakes+1,
    createdAt:serverTimestamp()
  }).catch(function(){toast("تعذر حفظ النتيجة، تحقق من الاتصال")});
}
function wrongTry(){
  var q=state.quiz;
  q.mistakes++;q.mood="try";q.message=pick(PRAISE_TRY);
  renderQuiz();
}
function goodStep(msg){
  var q=state.quiz;
  q.mood="idle";q.message=msg;
  renderQuiz();
}
function confettiHTML(){
  var cols=["#4caf50","#2196f3","#ffb300","#e74c3c","#9c27b0","#ff9800"],out='<div class="confetti" aria-hidden="true">';
  for(var i=0;i<28;i++){
    out+='<i style="left:'+((i*37+11)%100)+'%;background:'+cols[i%cols.length]
      +';animation-delay:'+((i%10)*0.16).toFixed(2)+'s;animation-duration:'
      +(2.2+(i%5)*0.35).toFixed(2)+'s"></i>';
  }
  return out+'</div>';
}
function toolsHTML(checkLabel,checkReady){
  return '<div class="quiz-tools">'
    +'<button class="btn ghost" data-tool="undo">↩ تراجع</button>'
    +'<button class="btn ghost" data-tool="reset">🔄 إعادة</button>'
    +(checkLabel?'<button class="btn green" data-tool="check"'+(checkReady?"":" disabled style=\"opacity:.45\"")+'>'+checkLabel+'</button>':"")
    +'</div>';
}
function quizBodyHTML(a,q){
  if(a.type==="listen"){
    return '<div class="q">'+escAr(promptOf(a))+'</div>'
      +'<div class="listen-wrap"><button class="listen-speaker" data-listen-speak aria-label="اسمع النطق">🔊</button>'
      +'<p class="moves-note">اضغط السماعة واستمع، ويمكنك إعادة السماع كما تشاء</p></div>'
      +speechWarningHTML()
      +'<div class="options">'
      +a.options.map(function(o,i){
        var cls="opt";
        if(q.done&&i===a.correct)cls+=" correct";
        else if(q.wrong.indexOf(i)!==-1)cls+=" wrong";
        return '<button class="'+cls+'" data-opt="'+i+'"'+(q.done||q.wrong.indexOf(i)!==-1?" disabled":"")+'>'+escAr(o)+'</button>';
      }).join("")+'</div>';
  }
  if(a.type==="math-op"||a.type==="math-compare"||a.type==="math-count"){
    var values=a.type==="math-compare"?a.numbers:a.options;
    var head='<div class="q">'+escAr(promptOf(a))+'</div>';
    if(a.type==="math-op")
      head+='<div class="math-op-big" dir="rtl" aria-label="العملية الحسابية">'+esc(opText(a))+'</div>';
    if(a.type==="math-count")head+=itemsHTML(a.item,a.count);
    return head+'<div class="options">'
      +(q.optOrder||[0,1,2]).map(function(i){
        var cls="opt math-opt";
        if(q.done&&i===a.correct)cls+=" correct";
        else if(q.wrong.indexOf(i)!==-1)cls+=" wrong";
        return '<button class="'+cls+'" data-opt="'+i+'" aria-label="العدد '+arNum(values[i])+'"'
          +(q.done||q.wrong.indexOf(i)!==-1?" disabled":"")+'>'+arNum(values[i])+'</button>';
      }).join("")+'</div>';
  }
  if(a.type==="math-add"){
    return '<div class="q">'+escAr(promptOf(a))+'</div>'
      +'<div class="math-target" aria-label="العدد المطلوب '+arNum(a.target)+'">'+arNum(a.target)+'</div>'
      +'<div class="add-zone" aria-live="polite">'+(q.added
          ?itemsHTML(a.item,q.added)
          :'<span class="placeholder">اضغط زر الإضافة لوضع العناصر هنا</span>')+'</div>'
      +'<p class="moves-note" style="text-align:center">أضفت: '+arNum(q.added)+' من '+arNum(a.target)+'</p>'
      +(q.done?"":'<div class="quiz-tools">'
        +'<button class="btn green math-add-btn" data-math-add>＋ أضف '+mathItemIcon(a.item)+'</button>'
        +'<button class="btn ghost" data-math-remove'+(q.added?"":" disabled")+'>− أنقص</button>'
        +'<button class="btn green" data-math-check>تم ✓</button>'
        +'</div>');
  }
  if(a.type==="choice"){
    return '<div class="q">'+esc(a.question)+'</div><div class="options">'
      +a.options.map(function(o,i){
        var cls="opt";
        if(q.done&&i===a.correct)cls+=" correct";
        else if(q.wrong.indexOf(i)!==-1)cls+=" wrong";
        return '<button class="'+cls+'" data-opt="'+i+'"'+(q.done||q.wrong.indexOf(i)!==-1?" disabled":"")+'>'+escAr(optionDisplay(a,o))+'</button>';
      }).join("")+'</div>';
  }
  if(a.type==="fill"){
    var filled=q.done?optionDisplay(a,a.options[a.correct])
      :(q.fillChoice!==null?optionDisplay(a,a.options[q.fillChoice]):"؟");
    var sentence=esc(a.question).replace("___",'<span class="blank'+(q.fillChoice!==null||q.done?" filled":"")+'">'+esc(filled)+'</span>');
    return '<div class="fill-sentence">'+sentence+'</div>'
      +'<p class="moves-note" style="text-align:center">المس الكلمة المناسبة لملء الفراغ</p>'
      +'<div class="options">'+a.options.map(function(o,i){
          var cls="opt";
          if(q.done&&i===a.correct)cls+=" correct";
          else if(q.fillChoice===i)cls+=" correct";
          return '<button class="'+cls+'" data-fill="'+i+'"'+(q.done?" disabled":"")+'>'+escAr(optionDisplay(a,o))+'</button>';
        }).join("")+'</div>'
      +(q.done?"":toolsHTML("تأكيد الإجابة ✓",q.fillChoice!==null));
  }
  if(a.type==="order"||a.type==="word"||a.type==="syllable"||a.type==="math-sort"){
    var units=targetUnits(a);
    var pickedLabels=q.picked.map(function(k){return units[k]});
    var built="";
    if(!pickedLabels.length)built='<span class="placeholder">المس العناصر بالترتيب الصحيح وستظهر هنا</span>';
    else if(a.type==="word"&&a.mode==="compose")built='<span class="built-word">'+esc(pickedLabels.join("").replace(/ـ/g,""))+'</span>';
    else if(a.type==="syllable"&&a.mode==="compose")built='<span class="built-word">'+esc(pickedLabels.join("").replace(/ـ/g,""))+'</span>';
    else{
      var sep=a.type==="word"?' <span class="placeholder">+</span> ':a.type==="syllable"?' <span class="placeholder">/</span> ':"";
      built=pickedLabels.map(function(l){return '<span class="built-item">'+escAr(l)+'</span>'}).join(sep);
    }
    var head='<div class="q">'+escAr(promptOf(a))+'</div>';
    if((a.type==="word"||a.type==="syllable")&&a.mode==="analyze")
      head+='<div class="q" style="margin-top:-8px">'+esc(a.word)+'</div>';
    return head+'<div class="built-zone" aria-live="polite">'+built+'</div>'
      +'<div class="tile-tray">'+q.tray.map(function(t,i){
          var used=q.picked.indexOf(t.key)!==-1;
          return '<button class="tile" data-tile="'+i+'" aria-label="'+esc(t.label.replace(/ـ/g,""))+'"'+(used||q.done?" disabled":"")+'>'+escAr(t.label)+'</button>';
        }).join("")+'</div>'
      +(q.done?"":toolsHTML("تأكيد الترتيب ✓",q.picked.length===units.length));
  }
  if(a.type==="match"){
    var pairColors=["#4caf50","#2196f3","#ff9800","#9c27b0"];
    function item(side,idx,label){
      var donePair=side==="L"?q.matched[idx]!==undefined:
        Object.keys(q.matched).some(function(k){return q.matched[k]===idx});
      var colorIdx=side==="L"?idx:+Object.keys(q.matched).filter(function(k){return q.matched[k]===idx})[0];
      var sel=q.sel&&q.sel.side===side&&q.sel.idx===idx;
      return '<button class="match-item'+(donePair?" done":"")+(sel?" sel":"")+'" data-match-'+side+'="'+idx+'"'
        +(donePair||q.done?" disabled":"")
        +(donePair?' style="background:'+pairColors[colorIdx%4]+';border-color:'+pairColors[colorIdx%4]+'"':"")
        +'><span class="pair-dot" aria-hidden="true"></span>'+escAr(label)+'</button>';
    }
    return '<div class="q">'+escAr(a.question)+'</div>'
      +'<p class="moves-note" style="text-align:center">المس عنصراً من العمود الأول ثم ما يناسبه من العمود الثاني</p>'
      +'<div class="match-grid"><div class="match-col">'
      +a.pairs.map(function(p,i){return item("L",i,matchPairDisplay(p)[0])}).join("")
      +'</div><div class="match-col">'
      +q.rightOrder.map(function(i){return item("R",i,matchPairDisplay(a.pairs[i])[1])}).join("")
      +'</div></div>';
  }
  if(a.type==="puzzle"){
    var n=a.grid,uri=puzzleURI(a.image);
    var solved=q.pieces.every(function(p,i){return p===i});
    return '<div class="q">'+escAr(a.question)+'</div>'
      +'<div class="puzzle-wrap"><img class="puzzle-ref" src="'+uri+'" alt="الصورة الكاملة: '+puzzleImage(a.image).name+'">'
      +'<div class="puzzle-grid'+(solved?" solved":"")+'" style="grid-template-columns:repeat('+n+',1fr)">'
      +q.pieces.map(function(piece,pos){
          var col=piece%n,row=Math.floor(piece/n);
          var x=n===1?0:col/(n-1)*100,y=n===1?0:row/(n-1)*100;
          return '<button class="puzzle-piece'+(q.sel===pos?" sel":"")+'" data-piece="'+pos+'"'
            +' aria-label="قطعة صورة رقم '+arNum(pos+1)+'"'+(q.done?" disabled":"")
            +' style="background-image:url(\''+uri+'\');background-size:'+(n*100)+'% '+(n*100)+'%;background-position:'+x+'% '+y+'%"></button>';
        }).join("")
      +'</div><p class="moves-note">المس قطعة ثم قطعة أخرى لتبديلهما · الحركات: '+arNum(q.moves)+'</p></div>'
      +(q.done?"":'<div class="quiz-tools"><button class="btn ghost" data-tool="reset">🔄 خلط من جديد</button></div>');
  }
  return "";
}
function renderQuiz(){
  var box=$("quizBox"),q=state.quiz;
  renderOwl();
  if(!q){box.innerHTML="";return}
  var a=activityById(q.activityId);
  if(!a){box.innerHTML="";return}
  var stars="",feedback="";
  if(q.done){
    var score=q.mistakes===0?a.points:q.mistakes<=2?Math.ceil(a.points*2/3):Math.max(1,Math.round(a.points/3));
    var earned=starsEarned(score,a.points);
    stars=earned===3?"★ ★ ★":earned===2?"★ ★ ☆":"★ ☆ ☆";
    feedback="جمعت "+STAR_WORDS[earned]+"! ⭐";
  }
  box.innerHTML='<div class="quiz mood-'+q.mood+'">'+(q.mood==="celebrate"?confettiHTML():"")
    +'<div class="quiz-head"><span class="badge '+(a.subject==="arabic"?"ar":"ma")+'">'
    +'<span class="ruqaa-inline">'+escAr(a.title)+'</span> · '+subjName(a.subject)+'</span>'
    +'<span class="badge type">'+typeIcon(a.type)+' '+typeName(a.type)+'</span>'
    +'<button class="btn ghost" data-quiz-back>↩ رجوع للأنشطة</button></div>'
    +quizBodyHTML(a,q)
    +'<div class="stars" id="quizStars">'+stars+'</div>'
    +'<div class="feedback" id="quizFeedback" aria-live="polite" style="color:var(--green-dark)">'+feedback+'</div>'
    +(q.done?'<div class="quiz-actions"><button class="btn green" data-quiz-back>العودة إلى الأنشطة ✓</button></div>':"")
    +'</div>';
  box.querySelectorAll("[data-quiz-back]").forEach(function(b){
    b.addEventListener("click",closeQuiz);
  });
  box.querySelectorAll("[data-listen-speak]").forEach(function(b){
    b.addEventListener("click",function(){speakArabic(a.spoken)});
  });
  box.querySelectorAll("[data-opt]").forEach(function(b){
    b.addEventListener("click",function(){
      var i=+b.getAttribute("data-opt");
      if(i===a.correct)finishQuiz();
      else{q.wrong.push(i);wrongTry();
        if(a.type==="listen"){q.message="قريب! اضغط السماعة واستمع مرة أخرى 🎧";renderQuiz()}}
    });
  });
  box.querySelectorAll("[data-math-add]").forEach(function(b){
    b.addEventListener("click",function(){
      if(q.done)return;
      if(q.added<a.target+5){
        q.added++;q.mood="idle";
        q.message=q.added===a.target?"وصلت إلى العدد المطلوب! اضغط «تم» ✓":"أحسنت، أكمل العدّ";
      }else q.message="زدت كثيراً! أنقص بعض العناصر ثم اضغط «تم»";
      renderQuiz();
    });
  });
  box.querySelectorAll("[data-math-remove]").forEach(function(b){
    b.addEventListener("click",function(){
      if(q.done||!q.added)return;
      q.added--;q.mood="idle";q.message="عدّ العناصر من جديد بهدوء";
      renderQuiz();
    });
  });
  box.querySelectorAll("[data-math-check]").forEach(function(b){
    b.addEventListener("click",function(){
      if(q.done)return;
      if(q.added===a.target)finishQuiz();
      else{
        q.mistakes++;q.mood="try";
        q.message=q.added<a.target
          ?"قريب! العناصر أقل من المطلوب، أضف المزيد وعدّ من جديد 💪"
          :"قريب! العناصر أكثر من المطلوب، أنقص وعدّ من جديد 💪";
        renderQuiz();
      }
    });
  });
  box.querySelectorAll("[data-fill]").forEach(function(b){
    b.addEventListener("click",function(){
      q.fillChoice=+b.getAttribute("data-fill");
      q.mood="idle";q.message="هل هذه الكلمة مناسبة؟ اضغط تأكيد";
      renderQuiz();
    });
  });
  box.querySelectorAll("[data-tile]").forEach(function(b){
    b.addEventListener("click",function(){
      var t=q.tray[+b.getAttribute("data-tile")];
      if(q.picked.indexOf(t.key)===-1&&q.picked.length<targetUnits(a).length){
        q.picked.push(t.key);q.mood="idle";
        q.message=q.picked.length===targetUnits(a).length?"أكملت! اضغط تأكيد الترتيب ✓":"أحسنت، أكمل";
        renderQuiz();
      }
    });
  });
  function matchTap(side,idx){
    if(q.done)return;
    if(!q.sel){q.sel={side:side,idx:idx};renderQuiz();return}
    if(q.sel.side===side){q.sel={side:side,idx:idx};renderQuiz();return}
    var left=side==="L"?idx:q.sel.idx;
    var right=side==="R"?idx:q.sel.idx;
    q.sel=null;
    if(left===right){
      q.matched[left]=right;
      if(Object.keys(q.matched).length===a.pairs.length)finishQuiz();
      else goodStep("أحسنت! وصّلت زوجاً صحيحاً، أكمل 🎉");
    }else wrongTry();
  }
  box.querySelectorAll("[data-match-L]").forEach(function(b){
    b.addEventListener("click",function(){matchTap("L",+b.getAttribute("data-match-L"))});
  });
  box.querySelectorAll("[data-match-R]").forEach(function(b){
    b.addEventListener("click",function(){matchTap("R",+b.getAttribute("data-match-R"))});
  });
  box.querySelectorAll("[data-piece]").forEach(function(b){
    b.addEventListener("click",function(){
      var pos=+b.getAttribute("data-piece");
      if(q.sel===null||q.sel===undefined){q.sel=pos;renderQuiz();return}
      if(q.sel===pos){q.sel=null;renderQuiz();return}
      var t=q.pieces[q.sel];q.pieces[q.sel]=q.pieces[pos];q.pieces[pos]=t;
      q.sel=null;q.moves++;
      if(q.pieces.every(function(p,i){return p===i}))finishQuiz();
      else goodStep("بدّلت قطعتين، انظر إلى الصورة الصغيرة وأكمل 🧩");
    });
  });
  box.querySelectorAll("[data-tool]").forEach(function(b){
    b.addEventListener("click",function(){
      var tool=b.getAttribute("data-tool");
      if(tool==="undo"){q.picked.pop();q.fillChoice=null;renderQuiz()}
      else if(tool==="reset"){
        q.picked=[];q.fillChoice=null;q.sel=null;
        if(a.type==="puzzle"){q.pieces=shuffled(q.pieces);q.moves=0}
        renderQuiz();
      }
      else if(tool==="check"){
        if(a.type==="fill"){
          if(q.fillChoice===a.correct)finishQuiz();
          else{q.fillChoice=null;wrongTry()}
        }else{
          var ok=q.picked.every(function(k,i){return k===i});
          if(ok)finishQuiz();else wrongTry();
        }
      }
    });
  });
}

/* ---------- العرض العام: لا شيء يظهر قبل الدخول ---------- */
function renderAll(){
  document.body.classList.toggle("student-mode",!!currentStudent());
  renderSidebar();
  renderOwl();
  $("loginView").classList.toggle("hidden",!!state.session);
  $("appView").classList.toggle("hidden",!state.session);
  $("teacherView").classList.toggle("hidden",!isTeacher());
  $("studentView").classList.toggle("hidden",!currentStudent());
  if(isTeacher()){renderStats();renderActivityCards();renderStudentCards();renderResults()}
  if(currentStudent()){renderStudent()}
}
renderTypePills();
renderTypeFields();
renderAll();
