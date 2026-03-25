import { useState, useCallback, useRef, useEffect, createContext, useContext } from "react";
import {
  Activity, FileText, MessageSquare, TrendingUp, Pill, Watch, Settings,
  Upload, Plus, X, ChevronRight, AlertCircle, CheckCircle,
  Heart, Droplets, Thermometer, Brain, Shield, Eye, Trash2,
  Search, ArrowUpRight, ArrowDownRight, Minus,
  Send, Sparkles, Lock, Key, Download,
  FileUp, User, Moon, Sun, BarChart3, Menu, Home, Stethoscope,
  FlaskConical, Sliders, Loader2, Bot, XCircle, Target,
  PanelLeftClose, PanelLeft, EyeOff, LogOut, Cloud, CloudOff
} from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea } from "recharts";
import * as DB from "./lib/db";
import { parseFile, classifyRecordType } from "./lib/parser";
import { callLLM, buildAnalysisPrompt, buildChatContext } from "./lib/llm";
import { extractAndSaveLabValues, getAvailableLabTests } from "./lib/labExtractor";
import * as CloudSync from "./lib/cloud";

const Ctx = createContext();
const useApp = () => useContext(Ctx);

const PROVIDERS = [
  { id:"openrouter", name:"OpenRouter (recommended)", models:["anthropic/claude-sonnet-4","openai/gpt-4o","google/gemini-2.0-flash-001","meta-llama/llama-4-maverick"], icon:"🌐", hint:"One key for all models — openrouter.ai/keys" },
  { id:"anthropic", name:"Claude (Anthropic)", models:["claude-sonnet-4-20250514","claude-opus-4-0-20250514"], icon:"🟠", hint:"console.anthropic.com" },
  { id:"openai", name:"GPT (OpenAI)", models:["gpt-4o","gpt-4o-mini","o3-mini"], icon:"🟢", hint:"platform.openai.com" },
  { id:"google", name:"Gemini (Google)", models:["gemini-2.0-flash","gemini-2.5-pro"], icon:"🔵", hint:"aistudio.google.com/apikey — free tier" },
];
const MED_CATS = ["Prescription","OTC","Supplement","Herbal","Vitamin"];
const FREQS = ["Once daily","Twice daily","Three times daily","Every other day","Weekly","As needed","Other"];
const HI_TYPES = ["Allergy","Condition","Family History","Surgical History","Social History","Immunization","Other"];
const WEAR_SRC = [
  { id:"apple_health",name:"Apple Health",icon:"🍎",desc:"iPhone / Apple Watch",fmt:"XML" },
  { id:"oura",name:"Oura Ring",icon:"💍",desc:"Sleep, readiness",fmt:"CSV" },
  { id:"whoop",name:"WHOOP",icon:"🟢",desc:"Strain, recovery",fmt:"CSV" },
  { id:"garmin",name:"Garmin",icon:"⌚",desc:"Activity, HR",fmt:"FIT" },
  { id:"fitbit",name:"Fitbit",icon:"📱",desc:"Steps, sleep",fmt:"JSON" },
];
const METRICS = [
  { id:"esr",label:"ESR",unit:"mm/hr",cat:"Labs",color:"#0D9488",icon:Droplets,lo:0,hi:20 },
  { id:"crp",label:"CRP",unit:"mg/L",cat:"Labs",color:"#F59E0B",icon:Thermometer,lo:0,hi:0.5 },
  { id:"wbc",label:"WBC",unit:"K/uL",cat:"Labs",color:"#10B981",icon:Activity,lo:4.5,hi:11 },
  { id:"hgb",label:"Hemoglobin",unit:"g/dL",cat:"Labs",color:"#EF4444",icon:Heart,lo:12,hi:17.5 },
  { id:"creatinine",label:"Creatinine",unit:"mg/dL",cat:"Labs",color:"#8B5CF6",icon:FlaskConical,lo:0.7,hi:1.3 },
  { id:"glucose",label:"Glucose",unit:"mg/dL",cat:"Labs",color:"#EC4899",icon:Droplets,lo:70,hi:100 },
  { id:"ldl",label:"LDL",unit:"mg/dL",cat:"Labs",color:"#F97316",icon:Heart,lo:0,hi:100 },
  { id:"hdl",label:"HDL",unit:"mg/dL",cat:"Labs",color:"#14B8A6",icon:Heart,lo:40,hi:200 },
  { id:"tsh",label:"TSH",unit:"mIU/L",cat:"Labs",color:"#6366F1",icon:Activity,lo:0.4,hi:4.0 },
  { id:"vitd",label:"Vitamin D",unit:"ng/mL",cat:"Labs",color:"#FBBF24",icon:Sun,lo:30,hi:100 },
  { id:"hr",label:"Resting HR",unit:"bpm",cat:"Wearable",color:"#EF4444",icon:Heart,lo:50,hi:80 },
  { id:"hrv",label:"HRV",unit:"ms",cat:"Wearable",color:"#8B5CF6",icon:Brain,lo:30,hi:80 },
  { id:"steps",label:"Steps",unit:"steps",cat:"Wearable",color:"#10B981",icon:Activity,lo:7000,hi:99999 },
  { id:"sleep",label:"Sleep",unit:"hrs",cat:"Wearable",color:"#6366F1",icon:Moon,lo:7,hi:9 },
];

const GoogleIcon = () => <svg width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A11.96 11.96 0 001 12c0 1.97.47 3.83 1.18 5.49l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>;

// ─── Reusable UI ────────────────────────────────────────────────────
function Card({children,className="",...p}){return<div className={`bg-white border border-[#E5E9F0] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.04),0_4px_12px_rgba(0,0,0,0.02)] ${className}`}{...p}>{children}</div>}
function Btn({children,variant="primary",className="",...p}){
  const v={primary:"bg-teal-600 hover:bg-teal-700 text-white shadow-sm",secondary:"bg-[#F8FAFB] hover:bg-[#EFF2F5] text-[#1a2332] border border-[#E5E9F0]",danger:"bg-red-50 hover:bg-red-100 text-red-600 border border-red-200",ghost:"hover:bg-gray-100 text-[#5f6d7e]",gradient:"bg-gradient-to-r from-teal-600 to-blue-600 hover:from-teal-500 hover:to-blue-500 text-white shadow-md"};
  return<button className={`px-4 py-2.5 text-sm font-medium rounded-xl transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer ${v[variant]||v.primary} ${className}`}{...p}>{children}</button>
}
function Inp({label,className="",...p}){return<div className={className}>{label&&<label className="text-xs font-medium text-[#5f6d7e] mb-1.5 block">{label}</label>}<input className="w-full px-3.5 py-2.5 bg-[#F8FAFB] border border-[#E5E9F0] rounded-xl text-sm text-[#1a2332] placeholder:text-[#919eab] outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10 transition-all"{...p}/></div>}
function Sel({label,options,className="",...p}){return<div className={className}>{label&&<label className="text-xs font-medium text-[#5f6d7e] mb-1.5 block">{label}</label>}<select className="w-full px-3.5 py-2.5 bg-[#F8FAFB] border border-[#E5E9F0] rounded-xl text-sm text-[#1a2332] outline-none focus:border-teal-500 transition-all"{...p}>{options.map(o=><option key={o} value={o}>{o}</option>)}</select></div>}
function Badge({type="info",children}){const s={normal:"bg-emerald-50 text-emerald-700 border-emerald-200",review:"bg-amber-50 text-amber-700 border-amber-200",info:"bg-blue-50 text-blue-700 border-blue-200",error:"bg-red-50 text-red-700 border-red-200",analyzed:"bg-emerald-50 text-emerald-700 border-emerald-200",pending:"bg-amber-50 text-amber-700 border-amber-200"};return<span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${s[type]||s.info}`}>{children}</span>}

// ─── Welcome / Login Screen ─────────────────────────────────────────
function WelcomeScreen({onSkip}){
  const[authErr,setAuthErr]=useState(null);
  const hasCloud=CloudSync.isConfigured();
  return(
    <div className="min-h-screen bg-gradient-to-br from-[#F0FDFA] via-white to-[#F0F9FF] flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center anim-fade">
        <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-teal-500 to-blue-500 flex items-center justify-center mx-auto mb-6 shadow-lg shadow-teal-500/20">
          <Heart size={36} className="text-white"/>
        </div>
        <h1 className="text-3xl font-bold text-[#1a2332] mb-2" style={{fontFamily:"'Source Serif 4', Georgia, serif"}}>HealthLens</h1>
        <p className="text-[#5f6d7e] mb-8">Your personal health intelligence — powered by AI you control</p>
        
        <Card className="p-6 text-left space-y-4">
          {hasCloud?(
            <>
              <button onClick={async()=>{try{await CloudSync.signInWithGoogle()}catch(e){setAuthErr(e.message)}}}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-white border-2 border-[#E5E9F0] rounded-xl font-medium text-[#1a2332] hover:bg-gray-50 hover:border-gray-300 transition-all cursor-pointer shadow-sm">
                <GoogleIcon/> Continue with Google
              </button>
              <div className="flex items-center gap-3"><div className="flex-1 h-px bg-[#E5E9F0]"/><span className="text-xs text-[#919eab]">or</span><div className="flex-1 h-px bg-[#E5E9F0]"/></div>
            </>
          ):null}
          
          <button onClick={onSkip}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-medium transition-all cursor-pointer shadow-sm">
            {hasCloud?'Continue without account':'Get Started'}
            <ChevronRight size={16}/>
          </button>
          
          {authErr&&<p className="text-xs text-red-500 text-center">{authErr}</p>}
        </Card>

        <div className="mt-8 grid grid-cols-3 gap-4">
          {[{icon:Shield,label:"Private",desc:"Data stays in your browser"},{icon:Sparkles,label:"BYO AI",desc:"Use your own API key"},{icon:FileText,label:"All Formats",desc:"PDFs, images, FHIR, CSV"}].map((f,i)=>(
            <div key={i} className="text-center">
              <div className="w-10 h-10 rounded-xl bg-white border border-[#E5E9F0] flex items-center justify-center mx-auto mb-2 shadow-sm">
                <f.icon size={18} className="text-teal-600"/>
              </div>
              <div className="text-xs font-semibold text-[#1a2332]">{f.label}</div>
              <div className="text-[10px] text-[#919eab] mt-0.5">{f.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Dashboard ──────────────────────────────────────────────────────
function DashboardPage(){
  const{records,medications,healthInfo,apiKeys,setActivePage}=useApp();
  const[pinned,setPinned]=useState(["esr","crp","hgb","vitd"]);
  const[editMode,setEditMode]=useState(false);
  const[showPicker,setShowPicker]=useState(false);
  const[showAI,setShowAI]=useState(false);
  const[selRecs,setSelRecs]=useState(new Set());
  const[busy,setBusy]=useState(false);
  const[result,setResult]=useState(null);
  const[err,setErr]=useState(null);
  const[prov,setProv]=useState("openrouter");
  const[mdl,setMdl]=useState("anthropic/claude-sonnet-4");
  const[labData,setLabData]=useState([]);

  useEffect(()=>{DB.getDashboardConfig().then(c=>{if(c?.pinned)setPinned(c.pinned)})},[]);
  useEffect(()=>{DB.saveDashboardConfig({pinned})},[pinned]);
  useEffect(()=>{setSelRecs(new Set(records.map(r=>r.id)))},[records]);
  useEffect(()=>{DB.getAllLabResults().then(setLabData)},[records]);

  const provObj=PROVIDERS.find(p=>p.id===prov);
  const toggle=id=>setSelRecs(p=>{const n=new Set(p);n.has(id)?n.delete(id):n.add(id);return n});
  const runAI=async()=>{
    setBusy(true);setErr(null);setResult(null);
    try{
      const key=apiKeys[prov];if(!key)throw new Error(`No API key for ${provObj?.name}. Add it in Settings.`);
      const sel=records.filter(r=>selRecs.has(r.id));
      const resp=await callLLM({provider:prov,apiKey:key,model:mdl,messages:[{role:"user",content:buildAnalysisPrompt(sel)}],contextData:buildChatContext(records,medications,healthInfo)});
      setResult(resp);
    }catch(e){setErr(e.message)}
    setBusy(false);
  };
  const labNameMap={esr:"ESR",crp:"CRP",wbc:"WBC",hgb:"Hemoglobin",creatinine:"Creatinine",glucose:"Glucose",ldl:"LDL Cholesterol",hdl:"HDL Cholesterol",tsh:"TSH",vitd:"Vitamin D"};

  return(
    <div className="space-y-6 anim-fade">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1a2332]">Dashboard</h1>
          <p className="text-sm text-[#5f6d7e] mt-0.5">Your health at a glance</p>
        </div>
        <div className="flex items-center gap-2">
          <Btn variant="gradient" onClick={()=>{setShowAI(!showAI);if(showAI){setResult(null);setErr(null)}}}>
            <Sparkles size={16}/>{showAI?"Close":"Analyze with AI"}
          </Btn>
          <Btn variant="secondary" onClick={()=>setEditMode(!editMode)}>
            <Sliders size={15}/>{editMode?"Done":"Customize"}
          </Btn>
        </div>
      </div>

      {/* AI Panel */}
      {showAI&&<Card className="p-6 border-teal-200 overflow-hidden">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-[#1a2332] flex items-center gap-2"><Bot size={18} className="text-teal-600"/>AI Health Analysis</h3>
          <button onClick={()=>{setShowAI(false);setResult(null);setErr(null)}} className="p-1 hover:bg-gray-100 rounded-lg cursor-pointer"><X size={18} className="text-[#919eab]"/></button>
        </div>
        <div className="flex items-center gap-3 mb-4">
          <select value={prov} onChange={e=>{setProv(e.target.value);setMdl(PROVIDERS.find(p=>p.id===e.target.value)?.models[0])}} className="px-3 py-2 bg-[#F8FAFB] border border-[#E5E9F0] rounded-xl text-sm outline-none">{PROVIDERS.map(p=><option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}</select>
          <select value={mdl} onChange={e=>setMdl(e.target.value)} className="px-3 py-2 bg-[#F8FAFB] border border-[#E5E9F0] rounded-xl text-sm outline-none">{provObj?.models.map(m=><option key={m} value={m}>{m}</option>)}</select>
        </div>
        {records.length===0?<div className="text-center py-6"><p className="text-sm text-[#5f6d7e]">Upload records first to analyze them.</p><Btn variant="primary" onClick={()=>setActivePage("records")} className="mx-auto mt-3">Upload Records</Btn></div>:(
          <>
            <p className="text-xs font-medium text-[#5f6d7e] mb-2">Select records to include:</p>
            <div className="space-y-2 max-h-40 overflow-y-auto">{records.map(r=>(
              <label key={r.id} onClick={()=>toggle(r.id)} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer border transition-all ${selRecs.has(r.id)?"bg-teal-50 border-teal-200":"bg-[#F8FAFB] border-[#E5E9F0] hover:border-gray-300"}`}>
                <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center ${selRecs.has(r.id)?"bg-teal-600 border-teal-600":"border-gray-300"}`}>{selRecs.has(r.id)&&<CheckCircle size={12} className="text-white"/>}</div>
                <div className="flex-1 min-w-0"><div className="text-sm font-medium text-[#1a2332] truncate">{r.name}</div><div className="text-xs text-[#919eab]">{r.date}</div></div>
                <Badge type="info">{r.type}</Badge>
              </label>
            ))}</div>
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#E5E9F0]">
              <div className="flex gap-3"><button onClick={()=>setSelRecs(new Set(records.map(r=>r.id)))} className="text-xs text-teal-600 cursor-pointer font-medium">Select all</button><button onClick={()=>setSelRecs(new Set())} className="text-xs text-[#919eab] cursor-pointer">Clear</button></div>
              <Btn variant="gradient" onClick={runAI} disabled={selRecs.size===0||busy}>{busy?<><Loader2 size={15} className="animate-spin"/>Analyzing...</>:<><Sparkles size={15}/>Analyze {selRecs.size} Record{selRecs.size!==1?"s":""}</>}</Btn>
            </div>
          </>
        )}
        {(busy||result||err)&&<div className="mt-5 pt-5 border-t border-[#E5E9F0]">
          {busy&&<div className="flex flex-col items-center py-8"><Loader2 size={28} className="text-teal-600 animate-spin mb-3"/><p className="text-sm font-medium text-[#1a2332]">Analyzing your records...</p><p className="text-xs text-[#919eab] mt-1">via {provObj?.name}</p></div>}
          {err&&<div className="bg-red-50 border border-red-200 rounded-xl p-4"><p className="text-sm text-red-600 flex items-center gap-2"><XCircle size={16}/>{err}</p></div>}
          {result&&<div><div className="text-sm text-[#1a2332] leading-relaxed whitespace-pre-wrap">{result}</div><div className="flex items-center justify-between pt-4 mt-4 border-t border-[#E5E9F0]"><p className="text-xs text-[#919eab] flex items-center gap-1"><AlertCircle size={11}/>AI-generated — discuss with your provider</p><Btn variant="secondary" onClick={()=>setActivePage("analysis")}><MessageSquare size={14}/>Continue in Chat</Btn></div></div>}
        </div>}
      </Card>}

      {/* Tracked Metrics */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-semibold text-[#919eab] uppercase tracking-wider">Tracked Metrics</h2>
          {editMode&&<button onClick={()=>setShowPicker(true)} className="text-xs text-teal-600 font-medium flex items-center gap-1 cursor-pointer"><Plus size={13}/>Add</button>}
        </div>
        {pinned.length===0?(
          <Card className="p-12 text-center border-dashed"><BarChart3 size={28} className="text-[#919eab] mx-auto mb-3"/><p className="font-medium text-[#1a2332] mb-1">No metrics tracked yet</p><p className="text-sm text-[#5f6d7e] mb-4">Add the lab values and vitals you want to see here</p><Btn onClick={()=>{setEditMode(true);setShowPicker(true)}} className="mx-auto">Add Metrics</Btn></Card>
        ):(
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{pinned.map(wId=>{
            const m=METRICS.find(w=>w.id===wId);if(!m)return null;
            const testName=labNameMap[wId];
            const points=testName?labData.filter(l=>l.testName===testName).sort((a,b)=>new Date(a.date)-new Date(b.date)):[];
            const latest=points[points.length-1];const prev=points[points.length-2];
            const hasData=!!latest;const inRange=hasData?(latest.value>=m.lo&&latest.value<=m.hi):true;
            const delta=hasData&&prev?(latest.value-prev.value):0;
            const chartData=points.map(p=>({v:p.value}));
            return<Card key={wId} className="p-4 relative hover:shadow-md transition-shadow">
              {editMode&&<button onClick={()=>setPinned(p=>p.filter(w=>w!==wId))} className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center shadow z-10 cursor-pointer hover:bg-red-400"><X size={12}/></button>}
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2"><div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{background:m.color+"15"}}><m.icon size={15} style={{color:m.color}}/></div><span className="text-xs font-medium text-[#5f6d7e]">{m.label}</span></div>
                {hasData&&<Badge type={inRange?"normal":"review"}>{inRange?"Normal":"Review"}</Badge>}
              </div>
              {hasData?(<>
                <div className="flex items-end justify-between mb-1"><div className="text-xl font-bold text-[#1a2332]">{latest.value}<span className="text-xs font-normal text-[#919eab] ml-1">{m.unit}</span></div>
                {prev&&<div className={`text-xs flex items-center gap-0.5 ${delta<0?"text-emerald-600":delta>0?"text-amber-600":"text-[#919eab]"}`}>{delta<0?<ArrowDownRight size={12}/>:delta>0?<ArrowUpRight size={12}/>:<Minus size={12}/>}{Math.abs(delta).toFixed(1)}</div>}
                </div>
                {chartData.length>1&&<ResponsiveContainer width="100%" height={40}><AreaChart data={chartData}><defs><linearGradient id={"g-"+wId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={m.color} stopOpacity={0.2}/><stop offset="100%" stopColor={m.color} stopOpacity={0}/></linearGradient></defs><Area type="monotone" dataKey="v" stroke={m.color} fill={"url(#g-"+wId+")"} strokeWidth={1.5} dot={false}/></AreaChart></ResponsiveContainer>}
              </>):(<div className="mt-1"><span className="text-lg font-bold text-[#d1d5db]">—</span><p className="text-xs text-[#919eab] mt-0.5">Upload labs to see data</p></div>)}
            </Card>})}</div>
        )}
      </div>

      {/* Widget picker */}
      {showPicker&&<div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4" onClick={()=>setShowPicker(false)}><Card className="max-w-lg w-full max-h-[70vh] overflow-hidden" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-[#E5E9F0]"><h3 className="font-semibold text-[#1a2332]">Add Metric</h3><button onClick={()=>setShowPicker(false)} className="p-1 hover:bg-gray-100 rounded-lg cursor-pointer"><X size={18} className="text-[#919eab]"/></button></div>
        <div className="overflow-y-auto max-h-[55vh] p-5">{["Labs","Wearable"].map(cat=>{const items=METRICS.filter(w=>w.cat===cat&&!pinned.includes(w.id));if(!items.length)return null;return<div key={cat} className="mb-5"><h4 className="text-xs font-semibold text-[#919eab] uppercase mb-2">{cat}</h4><div className="grid grid-cols-2 gap-2">{items.map(w=><button key={w.id} onClick={()=>{setPinned(p=>[...p,w.id]);setShowPicker(false)}} className="flex items-center gap-3 px-3 py-3 bg-[#F8FAFB] hover:bg-teal-50 border border-[#E5E9F0] hover:border-teal-200 rounded-xl text-left transition-all cursor-pointer"><div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{background:w.color+"15"}}><w.icon size={15} style={{color:w.color}}/></div><div><div className="text-sm font-medium text-[#1a2332]">{w.label}</div><div className="text-xs text-[#919eab]">{w.unit}</div></div></button>)}</div></div>})}</div>
      </Card></div>}

      {/* Quick Actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[{icon:Upload,label:"Upload Records",desc:"PDFs, images, more",page:"records",color:"#0D9488"},{icon:MessageSquare,label:"AI Chat",desc:"Ask about your health",page:"analysis",color:"#3B82F6"},{icon:Pill,label:"Medications",desc:"Track all meds",page:"medications",color:"#8B5CF6"},{icon:Target,label:"Health Goals",desc:"Set & track targets",page:"goals",color:"#F59E0B"}].map(q=>(
          <Card key={q.page} className="p-4 cursor-pointer hover:shadow-md transition-all group" onClick={()=>setActivePage(q.page)}>
            <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{background:q.color+"12"}}><q.icon size={20} style={{color:q.color}}/></div>
            <div className="text-sm font-semibold text-[#1a2332] group-hover:text-teal-700 transition-colors">{q.label}</div>
            <div className="text-xs text-[#919eab] mt-0.5">{q.desc}</div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ─── Records ────────────────────────────────────────────────────────
function RecordsPage(){
  const{records,refreshData}=useApp();
  const[dragOver,setDragOver]=useState(false);
  const[processing,setProcessing]=useState(0);
  const ref=useRef(null);
  const processFiles=useCallback(async(files)=>{
    setProcessing(p=>p+files.length);
    for(const file of files){
      try{
        const parsed=await parseFile(file);
        const type=parsed.text?classifyRecordType(parsed.text):"Other";
        await DB.saveRecord({name:file.name,type,date:new Date().toISOString().split("T")[0],source:"Upload",status:parsed.error?"error":"analyzed",text:parsed.text||"",fileType:parsed.fileType,structured:parsed.structured?JSON.stringify(parsed.structured):null});
        if(parsed.text&&(type==="Lab Results"||type==="Clinical Note"||type==="Other")){const recs=await DB.getRecords();if(recs[0])await extractAndSaveLabValues(recs[0])}
      }catch(e){console.error(e)}
      setProcessing(p=>p-1);
    }
    refreshData();
  },[refreshData]);

  return(
    <div className="space-y-6 anim-fade">
      <div className="flex items-center justify-between">
        <div><h1 className="text-2xl font-bold text-[#1a2332]">Medical Records</h1><p className="text-sm text-[#5f6d7e] mt-0.5">Upload and manage your health documents</p></div>
        <Btn onClick={()=>ref.current?.click()}><Upload size={16}/>Upload</Btn>
        <input ref={ref} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.xml,.json,.txt,.hl7,.cda,.ccd,.csv,.gif,.webp,.bmp,.tiff" className="hidden" onChange={e=>processFiles(Array.from(e.target.files||[]))}/>
      </div>
      <div onDragOver={e=>{e.preventDefault();setDragOver(true)}} onDragLeave={()=>setDragOver(false)} onDrop={e=>{e.preventDefault();setDragOver(false);processFiles(Array.from(e.dataTransfer?.files||[]))}}
        className={`rounded-2xl border-2 border-dashed p-12 text-center cursor-pointer transition-all ${dragOver?"border-teal-400 bg-teal-50":"border-[#E5E9F0] bg-white hover:border-gray-300"}`} onClick={()=>ref.current?.click()}>
        {processing>0?<><Loader2 size={28} className="text-teal-600 mx-auto mb-3 animate-spin"/><p className="font-medium text-[#1a2332]">Processing {processing} file(s)...</p></>
        :<><FileUp size={32} className="text-[#919eab] mx-auto mb-3"/><p className="font-medium text-[#1a2332] mb-1">Drop your medical records here</p><p className="text-sm text-[#5f6d7e]">PDFs, images, screenshots, FHIR, Apple Health, CSV — anything works</p><div className="flex items-center justify-center gap-4 mt-4 text-xs text-[#919eab]"><span>📄 PDF</span><span>📸 Images</span><span>🍎 Apple Health</span><span>📊 CSV</span></div></>}
      </div>
      {records.length>0&&<Card className="overflow-hidden">
        <div className="p-4 border-b border-[#E5E9F0]"><span className="text-sm font-medium text-[#1a2332]">{records.length} record{records.length!==1?"s":""}</span></div>
        <div className="divide-y divide-[#E5E9F0]">{records.map(r=>(
          <div key={r.id} className="px-5 py-4 flex items-center justify-between hover:bg-[#F8FAFB] group transition-colors">
            <div className="flex items-center gap-4"><div className="w-10 h-10 rounded-xl bg-teal-50 flex items-center justify-center"><FileText size={18} className="text-teal-600"/></div><div><div className="text-sm font-medium text-[#1a2332]">{r.name}</div><div className="text-xs text-[#919eab] mt-0.5">{r.type} · {r.date}{r._labCount>0&&<span className="text-emerald-600 ml-1">· {r._labCount} lab values</span>}</div></div></div>
            <div className="flex items-center gap-3"><Badge type={r.status}>{r.status==="analyzed"?"Analyzed":"Pending"}</Badge><button onClick={async()=>{await DB.deleteRecord(r.id);refreshData()}} className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-gray-100 rounded-lg cursor-pointer"><Trash2 size={14} className="text-[#919eab] hover:text-red-500"/></button></div>
          </div>
        ))}</div>
      </Card>}
    </div>
  );
}

// ─── AI Chat ────────────────────────────────────────────────────────
function AnalysisPage(){
  const{records,medications,healthInfo,apiKeys}=useApp();
  const[messages,setMessages]=useState([{role:"assistant",content:"Hi! I'm your HealthLens AI assistant. I can analyze your medical records, explain lab results, check for drug interactions, and help you prepare for doctor visits.\n\nSelect your AI provider above and ask me anything about your health data."}]);
  const[input,setInput]=useState("");
  const[prov,setProv]=useState("openrouter");
  const[mdl,setMdl]=useState("anthropic/claude-sonnet-4");
  const[streaming,setStreaming]=useState(false);
  const endRef=useRef(null);
  const provObj=PROVIDERS.find(p=>p.id===prov);
  useEffect(()=>{endRef.current?.scrollIntoView({behavior:"smooth"})},[messages]);

  const send=async(text)=>{
    const content=text||input;if(!content.trim())return;setInput("");
    const key=apiKeys[prov];
    if(!key){setMessages(prev=>[...prev,{role:"user",content},{role:"assistant",content:"⚠️ No API key for "+provObj?.name+". Add one in Settings → API Keys."}]);return}
    setMessages(prev=>[...prev,{role:"user",content}]);setStreaming(true);
    try{
      const ctx=buildChatContext(records,medications,healthInfo);
      const resp=await callLLM({provider:prov,apiKey:key,model:mdl,messages:[{role:"user",content}],contextData:ctx});
      setMessages(prev=>[...prev,{role:"assistant",content:resp}]);
    }catch(e){setMessages(prev=>[...prev,{role:"assistant",content:"⚠️ Error: "+e.message}])}
    setStreaming(false);
  };

  return(
    <div className="flex flex-col h-[calc(100vh-7rem)] anim-fade">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div><h1 className="text-2xl font-bold text-[#1a2332]">AI Analysis</h1><p className="text-sm text-[#5f6d7e]">Chat about your health records</p></div>
        <div className="flex items-center gap-2">
          <select value={prov} onChange={e=>{setProv(e.target.value);setMdl(PROVIDERS.find(p=>p.id===e.target.value)?.models[0])}} className="px-3 py-2 bg-white border border-[#E5E9F0] rounded-xl text-sm outline-none">{PROVIDERS.map(p=><option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}</select>
          <select value={mdl} onChange={e=>setMdl(e.target.value)} className="px-3 py-2 bg-white border border-[#E5E9F0] rounded-xl text-sm outline-none">{provObj?.models.map(m=><option key={m} value={m}>{m}</option>)}</select>
        </div>
      </div>
      <Card className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((msg,i)=><div key={i} className={`flex ${msg.role==="user"?"justify-end":"justify-start"}`}><div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${msg.role==="user"?"bg-teal-600 text-white":"bg-[#F8FAFB] text-[#1a2332] border border-[#E5E9F0]"}`}>{msg.role==="assistant"&&<div className="flex items-center gap-1.5 mb-2 text-xs text-[#919eab]"><Sparkles size={12} className="text-teal-500"/>HealthLens AI</div>}<div className="whitespace-pre-wrap">{msg.content}</div></div></div>)}
          {streaming&&<div className="flex justify-start"><div className="bg-[#F8FAFB] border border-[#E5E9F0] rounded-2xl px-4 py-3"><Loader2 size={16} className="text-teal-500 animate-spin"/></div></div>}
          <div ref={endRef}/>
        </div>
        {messages.length<=1&&<div className="px-5 pb-3 flex flex-wrap gap-2">{["Summarize my records","Any concerning trends?","Check drug interactions","What should I ask my doctor?"].map((q,i)=><button key={i} onClick={()=>send(q)} className="px-3 py-1.5 bg-[#F8FAFB] hover:bg-teal-50 border border-[#E5E9F0] hover:border-teal-200 rounded-full text-xs text-[#5f6d7e] hover:text-teal-700 transition-colors cursor-pointer">{q}</button>)}</div>}
        <div className="p-4 border-t border-[#E5E9F0]">
          <div className="flex items-center gap-2">
            <input value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&!e.shiftKey&&send()} placeholder="Ask about your health records..." disabled={streaming} className="flex-1 px-4 py-2.5 bg-[#F8FAFB] border border-[#E5E9F0] rounded-xl text-sm text-[#1a2332] placeholder:text-[#919eab] outline-none focus:border-teal-500 disabled:opacity-50"/>
            <button onClick={()=>send()} disabled={!input.trim()||streaming} className="p-2.5 bg-teal-600 hover:bg-teal-700 disabled:bg-gray-300 rounded-xl cursor-pointer transition-colors"><Send size={18} className="text-white"/></button>
          </div>
          <p className="text-[10px] text-[#919eab] mt-2 flex items-center gap-1"><Lock size={9}/>Data goes directly to {provObj?.name} via your API key</p>
        </div>
      </Card>
    </div>
  );
}

// ─── Trends ─────────────────────────────────────────────────────────
function TrendsPage(){
  const[allLabs,setAllLabs]=useState([]);const[tests,setTests]=useState([]);const[sel,setSel]=useState(null);const[loading,setLoading]=useState(true);
  useEffect(()=>{(async()=>{const l=await DB.getAllLabResults();setAllLabs(l);const t=await getAvailableLabTests();setTests(t);if(t.length&&!sel)setSel(t[0].name);setLoading(false)})()},[]);
  const active=tests.find(t=>t.name===sel);
  const data=allLabs.filter(l=>l.testName===sel).sort((a,b)=>new Date(a.date)-new Date(b.date)).map(l=>({date:l.date,value:l.value}));
  const latest=data[data.length-1];const prev=data[data.length-2];

  return(
    <div className="space-y-6 anim-fade">
      <div><h1 className="text-2xl font-bold text-[#1a2332]">Lab Trends</h1><p className="text-sm text-[#5f6d7e]">Track results over time with reference ranges</p></div>
      {loading?<Card className="p-16 text-center"><Loader2 size={24} className="text-teal-600 animate-spin mx-auto"/></Card>
      :tests.length===0?<Card className="p-16 text-center border-dashed"><TrendingUp size={32} className="text-[#919eab] mx-auto mb-3"/><p className="font-medium text-[#1a2332] mb-1">No lab data yet</p><p className="text-sm text-[#5f6d7e] max-w-md mx-auto">Upload a lab report PDF or image — HealthLens auto-extracts 35+ common tests for trending</p></Card>
      :<>
        <div className="flex gap-2 overflow-x-auto pb-1">{tests.map(t=><button key={t.name} onClick={()=>setSel(t.name)} className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap border transition-all cursor-pointer ${sel===t.name?"bg-teal-50 text-teal-700 border-teal-200":"bg-white text-[#5f6d7e] border-[#E5E9F0] hover:border-gray-300"}`}>{t.name} <span className="text-xs opacity-60">({t.count})</span></button>)}</div>
        {data.length>0&&active&&<Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div><h3 className="text-lg font-bold text-[#1a2332]">{sel}</h3><p className="text-sm text-[#5f6d7e]">Ref: {active.refLow} – {active.refHigh} {active.unit}</p></div>
            {latest&&<div className="text-right"><div className="text-2xl font-bold text-[#1a2332]">{latest.value}<span className="text-sm font-normal text-[#919eab] ml-1">{active.unit}</span></div>
            {prev&&<div className={`text-xs ${latest.value-prev.value<0?"text-emerald-600":"text-amber-600"}`}>{latest.value<prev.value?"↓":"↑"} {Math.abs(latest.value-prev.value).toFixed(1)}</div>}
            </div>}
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={data}><defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0D9488" stopOpacity={0.2}/><stop offset="100%" stopColor="#0D9488" stopOpacity={0}/></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E5E9F0"/><XAxis dataKey="date" tick={{fill:"#919eab",fontSize:12}} axisLine={false} tickLine={false}/><YAxis tick={{fill:"#919eab",fontSize:12}} axisLine={false} tickLine={false}/>
            <Tooltip contentStyle={{background:"white",border:"1px solid #E5E9F0",borderRadius:12,fontSize:13}} formatter={v=>[`${v} ${active.unit}`,sel]}/>
            <ReferenceArea y1={active.refLow} y2={active.refHigh} fill="#10B981" fillOpacity={0.06}/>
            <Area type="monotone" dataKey="value" stroke="#0D9488" fill="url(#tg)" strokeWidth={2.5} dot={{r:4,fill:"#0D9488",stroke:"white",strokeWidth:2}}/></AreaChart>
          </ResponsiveContainer>
        </Card>}
      </>}
    </div>
  );
}

// ─── Medications ────────────────────────────────────────────────────
function MedicationsPage(){
  const{medications,healthInfo,refreshData}=useApp();
  const[tab,setTab]=useState("meds");const[showAdd,setShowAdd]=useState(false);const[showAddHI,setShowAddHI]=useState(false);
  const[nM,setNM]=useState({name:"",dose:"",frequency:"Once daily",category:"Prescription",startDate:"",prescriber:"",notes:""});
  const[nI,setNI]=useState({type:"Allergy",value:"",severity:"",notes:""});
  const addMed=async()=>{if(!nM.name)return;await DB.saveMedication(nM);setNM({name:"",dose:"",frequency:"Once daily",category:"Prescription",startDate:"",prescriber:"",notes:""});setShowAdd(false);refreshData()};
  const addInfo=async()=>{if(!nI.value)return;await DB.saveHealthInfo(nI);setNI({type:"Allergy",value:"",severity:"",notes:""});setShowAddHI(false);refreshData()};

  return(
    <div className="space-y-6 anim-fade">
      <div><h1 className="text-2xl font-bold text-[#1a2332]">Medications & Health Info</h1><p className="text-sm text-[#5f6d7e]">Track prescriptions, supplements, allergies, conditions</p></div>
      <div className="flex gap-1 bg-white rounded-xl p-1 border border-[#E5E9F0] w-fit">
        {[{id:"meds",label:"Medications",icon:Pill},{id:"info",label:"Health Info",icon:Stethoscope}].map(t=><button key={t.id} onClick={()=>setTab(t.id)} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer ${tab===t.id?"bg-teal-50 text-teal-700":"text-[#5f6d7e] hover:bg-gray-50"}`}><t.icon size={16}/>{t.label}</button>)}
      </div>

      {tab==="meds"&&<>
        <div className="flex justify-end"><Btn onClick={()=>setShowAdd(!showAdd)}><Plus size={16}/>Add Medication</Btn></div>
        {showAdd&&<Card className="p-5 border-teal-200 space-y-4">
          <h3 className="font-semibold text-[#1a2332]">New Medication</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Inp label="Name *" value={nM.name} onChange={e=>setNM(p=>({...p,name:e.target.value}))} placeholder="e.g., Methotrexate"/>
            <Inp label="Dose" value={nM.dose} onChange={e=>setNM(p=>({...p,dose:e.target.value}))} placeholder="e.g., 15mg"/>
            <Sel label="Frequency" value={nM.frequency} onChange={e=>setNM(p=>({...p,frequency:e.target.value}))} options={FREQS}/>
            <Sel label="Category" value={nM.category} onChange={e=>setNM(p=>({...p,category:e.target.value}))} options={MED_CATS}/>
            <Inp label="Start Date" type="date" value={nM.startDate} onChange={e=>setNM(p=>({...p,startDate:e.target.value}))}/>
            <Inp label="Prescriber" value={nM.prescriber} onChange={e=>setNM(p=>({...p,prescriber:e.target.value}))} placeholder="Dr. Smith"/>
          </div>
          <Inp label="Notes" value={nM.notes} onChange={e=>setNM(p=>({...p,notes:e.target.value}))} placeholder="Special instructions"/>
          <div className="flex justify-end gap-2"><Btn variant="ghost" onClick={()=>setShowAdd(false)}>Cancel</Btn><Btn onClick={addMed}>Save</Btn></div>
        </Card>}
        {medications.length===0&&!showAdd?<Card className="p-12 text-center border-dashed"><Pill size={28} className="text-[#919eab] mx-auto mb-3"/><p className="font-medium text-[#1a2332]">No medications yet</p><p className="text-sm text-[#5f6d7e]">Add prescriptions, supplements, and vitamins</p></Card>
        :<div className="space-y-3">{medications.map(m=><Card key={m.id} className="p-5 group hover:shadow-md transition-shadow">
          <div className="flex items-start justify-between"><div className="flex items-start gap-3"><div className={`w-10 h-10 rounded-xl flex items-center justify-center ${m.category==="Prescription"?"bg-blue-50":"bg-emerald-50"}`}><Pill size={18} className={m.category==="Prescription"?"text-blue-600":"text-emerald-600"}/></div><div><div className="flex items-center gap-2"><span className="font-semibold text-[#1a2332]">{m.name}</span><Badge type="info">{m.category}</Badge></div><div className="text-sm text-[#5f6d7e] mt-0.5">{m.dose} · {m.frequency}</div>{m.notes&&<div className="text-xs text-[#919eab] mt-1">{m.notes}</div>}</div></div>
          <button onClick={async()=>{await DB.db.medications.delete(m.id);refreshData()}} className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-gray-100 rounded-lg cursor-pointer"><Trash2 size={14} className="text-[#919eab]"/></button>
          </div></Card>)}</div>}
      </>}

      {tab==="info"&&<>
        <div className="flex justify-end"><Btn onClick={()=>setShowAddHI(!showAddHI)}><Plus size={16}/>Add Health Info</Btn></div>
        {showAddHI&&<Card className="p-5 border-teal-200 space-y-4">
          <h3 className="font-semibold text-[#1a2332]">New Health Info</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Sel label="Type" value={nI.type} onChange={e=>setNI(p=>({...p,type:e.target.value}))} options={HI_TYPES}/>
            <Inp label="Details *" value={nI.value} onChange={e=>setNI(p=>({...p,value:e.target.value}))} placeholder="e.g., Penicillin allergy"/>
            <Inp label="Severity" value={nI.severity} onChange={e=>setNI(p=>({...p,severity:e.target.value}))} placeholder="e.g., Severe"/>
          </div>
          <Inp label="Notes" value={nI.notes} onChange={e=>setNI(p=>({...p,notes:e.target.value}))} placeholder="Additional details"/>
          <div className="flex justify-end gap-2"><Btn variant="ghost" onClick={()=>setShowAddHI(false)}>Cancel</Btn><Btn onClick={addInfo}>Save</Btn></div>
        </Card>}
        {healthInfo.length===0&&!showAddHI?<Card className="p-12 text-center border-dashed"><Stethoscope size={28} className="text-[#919eab] mx-auto mb-3"/><p className="font-medium text-[#1a2332]">No health info yet</p><p className="text-sm text-[#5f6d7e]">Add allergies, conditions, family history</p></Card>
        :<div className="space-y-3">{healthInfo.map(h=><Card key={h.id} className="p-4 flex items-center justify-between group hover:shadow-md">
          <div className="flex items-center gap-3"><div className={`w-10 h-10 rounded-xl flex items-center justify-center ${h.type==="Allergy"?"bg-red-50":"bg-purple-50"}`}>{h.type==="Allergy"?<AlertCircle size={18} className="text-red-500"/>:<User size={18} className="text-purple-500"/>}</div><div><div className="flex items-center gap-2"><span className="font-medium text-[#1a2332]">{h.value}</span><Badge type={h.type==="Allergy"?"error":"info"}>{h.type}</Badge></div>{h.notes&&<div className="text-xs text-[#919eab] mt-0.5">{h.notes}</div>}</div></div>
          <button onClick={async()=>{await DB.db.healthInfo.delete(h.id);refreshData()}} className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-gray-100 rounded-lg cursor-pointer"><Trash2 size={14} className="text-[#919eab]"/></button>
        </Card>)}</div>}
      </>}
    </div>
  );
}

// ─── Goals ──────────────────────────────────────────────────────────
function GoalsPage(){
  const[goals,setGoals]=useState([]);const[showAdd,setShowAdd]=useState(false);const[entries,setEntries]=useState({});
  const[nG,setNG]=useState({title:"",category:"Lab Target",target:"",unit:"",notes:"",targetDate:""});
  const[logId,setLogId]=useState(null);const[logVal,setLogVal]=useState("");
  const CATS=["Lab Target","Fitness","Weight","Medication Adherence","Lifestyle","Other"];
  useEffect(()=>{DB.getGoals().then(setGoals)},[]);
  useEffect(()=>{goals.forEach(async g=>{const e=await DB.getGoalEntries(g.id);setEntries(p=>({...p,[g.id]:e}))})},[goals]);

  const addGoal=async()=>{if(!nG.title)return;await DB.saveGoal({...nG,target:parseFloat(nG.target)||0,current:0});setNG({title:"",category:"Lab Target",target:"",unit:"",notes:"",targetDate:""});setShowAdd(false);setGoals(await DB.getGoals())};
  const log=async(gid)=>{const v=parseFloat(logVal);if(isNaN(v))return;await DB.saveGoalEntry({goalId:gid,value:v});await DB.updateGoal(gid,{current:v});setLogVal("");setLogId(null);setGoals(await DB.getGoals())};

  return(
    <div className="space-y-6 anim-fade">
      <div className="flex items-center justify-between"><div><h1 className="text-2xl font-bold text-[#1a2332]">Health Goals</h1><p className="text-sm text-[#5f6d7e]">Set targets and track progress</p></div><Btn onClick={()=>setShowAdd(!showAdd)}><Plus size={16}/>New Goal</Btn></div>
      {showAdd&&<Card className="p-5 border-teal-200 space-y-4">
        <h3 className="font-semibold text-[#1a2332]">Create Goal</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Inp label="Goal *" value={nG.title} onChange={e=>setNG(p=>({...p,title:e.target.value}))} placeholder="e.g., Lower LDL below 100"/>
          <Sel label="Category" value={nG.category} onChange={e=>setNG(p=>({...p,category:e.target.value}))} options={CATS}/>
          <div className="flex gap-2"><Inp label="Target" className="flex-1" type="number" value={nG.target} onChange={e=>setNG(p=>({...p,target:e.target.value}))} placeholder="100"/><Inp label="Unit" className="w-24" value={nG.unit} onChange={e=>setNG(p=>({...p,unit:e.target.value}))} placeholder="mg/dL"/></div>
        </div>
        <div className="flex justify-end gap-2"><Btn variant="ghost" onClick={()=>setShowAdd(false)}>Cancel</Btn><Btn onClick={addGoal}>Create</Btn></div>
      </Card>}
      {goals.length===0&&!showAdd?<Card className="p-12 text-center border-dashed"><Target size={28} className="text-[#919eab] mx-auto mb-3"/><p className="font-medium text-[#1a2332]">No goals yet</p><p className="text-sm text-[#5f6d7e]">Create targets based on your labs, fitness, or lifestyle</p></Card>
      :<div className="space-y-4">{goals.map(g=>{
        const pct=g.target>0?Math.min(100,Math.round((g.current/g.target)*100)):0;const done=g.status==="completed";const hist=entries[g.id]||[];
        return<Card key={g.id} className={`p-5 ${done?"opacity-60":""}`}>
          <div className="flex items-start justify-between mb-3"><div><h3 className={`font-semibold ${done?"line-through text-[#919eab]":"text-[#1a2332]"}`}>{g.title}</h3><div className="flex gap-2 mt-1"><Badge type="info">{g.category}</Badge></div></div>
          <div className="flex gap-2"><Btn variant="secondary" className="!text-xs !px-3 !py-1.5" onClick={()=>setLogId(logId===g.id?null:g.id)}>Log</Btn><button onClick={async()=>{await DB.deleteGoal(g.id);setGoals(await DB.getGoals())}} className="p-1.5 hover:bg-gray-100 rounded-lg cursor-pointer"><Trash2 size={14} className="text-[#919eab]"/></button></div></div>
          {g.target>0&&<div className="mb-2"><div className="flex justify-between text-xs text-[#5f6d7e] mb-1"><span>Current: {g.current} {g.unit}</span><span>Target: {g.target} {g.unit}</span></div><div className="h-2 bg-[#F0F2F5] rounded-full overflow-hidden"><div className={`h-full rounded-full transition-all ${pct>=100?"bg-emerald-500":pct>=50?"bg-teal-500":"bg-amber-500"}`} style={{width:`${pct}%`}}/></div></div>}
          {logId===g.id&&<div className="flex gap-2 mt-3 pt-3 border-t border-[#E5E9F0]"><Inp placeholder={`Value (${g.unit})`} type="number" value={logVal} onChange={e=>setLogVal(e.target.value)} className="flex-1"/><Btn onClick={()=>log(g.id)}>Save</Btn></div>}
          {hist.length>1&&<div className="mt-3"><ResponsiveContainer width="100%" height={50}><AreaChart data={hist}><Area type="monotone" dataKey="value" stroke="#0D9488" fill="#CCFBF1" strokeWidth={1.5} dot={false}/></AreaChart></ResponsiveContainer></div>}
        </Card>})}</div>}
    </div>
  );
}

// ─── Wearables ──────────────────────────────────────────────────────
function WearablesPage(){
  const{refreshData}=useApp();const[results,setResults]=useState([]);
  const handleImport=async(file)=>{if(!file)return;try{const p=await parseFile(file);const pts=[];if(p.structured&&typeof p.structured==="object"){Object.entries(p.structured).forEach(([m,arr])=>{if(Array.isArray(arr))arr.slice(-500).forEach(d=>{if(d.value!==undefined)pts.push({source:"Apple Health",metric:m,value:d.value,unit:d.unit||"",timestamp:d.date||new Date().toISOString()})})});}if(pts.length)await DB.saveWearableData(pts);setResults(prev=>[{file:file.name,count:pts.length,ok:true},...prev]);refreshData()}catch(e){setResults(prev=>[{file:file.name,ok:false,err:e.message},...prev])}};
  return(
    <div className="space-y-6 anim-fade">
      <div><h1 className="text-2xl font-bold text-[#1a2332]">Wearables & Devices</h1><p className="text-sm text-[#5f6d7e]">Import health data from your devices</p></div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{WEAR_SRC.map(s=><Card key={s.id} className="p-5 hover:shadow-md transition-shadow"><div className="flex items-start justify-between"><div className="flex items-start gap-3"><div className="text-2xl">{s.icon}</div><div><h3 className="font-semibold text-[#1a2332]">{s.name}</h3><p className="text-xs text-[#919eab]">{s.desc}</p></div></div><Btn variant="secondary" className="!text-xs" onClick={()=>{const i=document.createElement("input");i.type="file";i.accept=".xml,.json,.csv";i.onchange=e=>handleImport(e.target.files?.[0]);i.click()}}><Upload size={12}/>Import</Btn></div></Card>)}</div>
      {results.length>0&&<Card className="p-5"><h3 className="font-semibold text-[#1a2332] mb-3">Results</h3>{results.map((r,i)=><div key={i} className="text-sm mb-1"><span className={r.ok?"text-emerald-600":"text-red-500"}>{r.ok?"✓":"✗"}</span> {r.file}: {r.ok?`${r.count} data points`:r.err}</div>)}</Card>}
    </div>
  );
}

// ─── Settings ───────────────────────────────────────────────────────
function SettingsPage(){
  const{apiKeys,setApiKeys,refreshData,user}=useApp();
  const[lk,setLk]=useState({...apiKeys});const[show,setShow]=useState({});const[saved,setSaved]=useState(new Set(Object.keys(apiKeys).filter(k=>apiKeys[k])));
  const saveKey=async pid=>{const v=lk[pid]?.trim();if(v){await DB.saveApiKey(pid,v);setApiKeys(p=>({...p,[pid]:v}));setSaved(p=>new Set([...p,pid]))}};
  const doExport=async()=>{const d=await DB.exportAllData();const b=new Blob([JSON.stringify(d,null,2)],{type:"application/json"});const u=URL.createObjectURL(b);const a=document.createElement("a");a.href=u;a.download=`healthlens-backup-${new Date().toISOString().split("T")[0]}.json`;a.click()};
  const doImport=()=>{const i=document.createElement("input");i.type="file";i.accept=".json";i.onchange=async e=>{const f=e.target.files?.[0];if(!f)return;await DB.importAllData(JSON.parse(await f.text()));refreshData()};i.click()};

  return(
    <div className="space-y-6 anim-fade">
      <div><h1 className="text-2xl font-bold text-[#1a2332]">Settings</h1><p className="text-sm text-[#5f6d7e]">Account, API keys, and data management</p></div>

      {/* Account */}
      <Card className="p-6 space-y-4">
        <h3 className="font-semibold text-[#1a2332] flex items-center gap-2"><User size={16} className="text-teal-600"/>Account</h3>
        {user?<div className="flex items-center gap-3 bg-[#F8FAFB] rounded-xl p-3"><div className="w-10 h-10 rounded-full bg-teal-100 flex items-center justify-center"><User size={18} className="text-teal-600"/></div><div><div className="text-sm font-medium text-[#1a2332]">{user.email}</div><div className="text-xs text-[#919eab]">Signed in</div></div><Btn variant="ghost" className="ml-auto !text-xs" onClick={async()=>{await CloudSync.signOut();window.location.reload()}}><LogOut size={14}/>Sign Out</Btn></div>
        :CloudSync.isConfigured()?<button onClick={()=>CloudSync.signInWithGoogle()} className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-white border-2 border-[#E5E9F0] rounded-xl font-medium hover:bg-gray-50 cursor-pointer"><GoogleIcon/>Sign in with Google</button>
        :<div className="bg-[#F8FAFB] rounded-xl p-4 text-sm text-[#5f6d7e]">Running in offline mode. All data stays in this browser. Use Export/Import below to move data between devices.</div>}
      </Card>

      {/* API Keys */}
      <Card className="p-6 space-y-5">
        <div><h3 className="font-semibold text-[#1a2332] flex items-center gap-2"><Key size={16} className="text-teal-600"/>AI API Keys</h3>
        <p className="text-xs text-[#5f6d7e] mt-1">Keys are encrypted and stored in your browser only.</p></div>
        <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 space-y-1.5">
          <p className="text-xs text-teal-800 font-semibold">API keys ≠ ChatGPT/Claude subscriptions</p>
          <p className="text-xs text-teal-700">Your $20/month ChatGPT or Claude subscription does not include API access. API keys are separate, pay-per-use ($0.01–0.15 per analysis).</p>
          <p className="text-xs text-teal-800 font-semibold mt-2">Easiest: Use OpenRouter — one key for all AI models. Sign up at openrouter.ai</p>
        </div>
        {PROVIDERS.map(p=><div key={p.id} className="space-y-1.5">
          <label className="text-xs font-medium text-[#5f6d7e] flex items-center gap-2">{p.icon} {p.name}{saved.has(p.id)&&<CheckCircle size={12} className="text-emerald-500"/>}</label>
          <div className="flex gap-2"><div className="relative flex-1"><input type={show[p.id]?"text":"password"} value={lk[p.id]||""} onChange={e=>setLk(prev=>({...prev,[p.id]:e.target.value}))} placeholder={p.hint} className="w-full px-4 py-2.5 bg-[#F8FAFB] border border-[#E5E9F0] rounded-xl text-sm outline-none focus:border-teal-500 pr-10"/><button onClick={()=>setShow(prev=>({...prev,[p.id]:!prev[p.id]}))} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#919eab] hover:text-[#1a2332] cursor-pointer">{show[p.id]?<EyeOff size={16}/>:<Eye size={16}/>}</button></div><Btn variant="secondary" onClick={()=>saveKey(p.id)}>Save</Btn></div>
        </div>)}
      </Card>

      {/* Data */}
      <Card className="p-6 space-y-4">
        <h3 className="font-semibold text-[#1a2332] flex items-center gap-2"><Download size={16} className="text-teal-600"/>Data Management</h3>
        <p className="text-xs text-[#5f6d7e]">Export creates a backup file with all your data. Import it on any device to restore.</p>
        <div className="flex flex-wrap gap-3">
          <Btn variant="secondary" onClick={doExport}><Download size={14}/>Export All Data</Btn>
          <Btn variant="secondary" onClick={doImport}><Upload size={14}/>Import Backup</Btn>
          <Btn variant="danger" onClick={async()=>{if(confirm("Delete all data?")){await DB.clearAllData();refreshData()}}}><Trash2 size={14}/>Delete Everything</Btn>
        </div>
      </Card>
    </div>
  );
}

// ─── App Shell ──────────────────────────────────────────────────────
const NAV=[
  {id:"dashboard",label:"Dashboard",icon:Home},
  {id:"records",label:"Records",icon:FileText},
  {id:"analysis",label:"AI Analysis",icon:MessageSquare},
  {id:"trends",label:"Lab Trends",icon:TrendingUp},
  {id:"medications",label:"Meds & Info",icon:Pill},
  {id:"goals",label:"Goals",icon:Target},
  {id:"wearables",label:"Wearables",icon:Watch},
  {id:"settings",label:"Settings",icon:Settings},
];

export default function App(){
  const[page,setPage]=useState("dashboard");
  const[sidebar,setSidebar]=useState(true);
  const[mobile,setMobile]=useState(false);
  const[records,setRecords]=useState([]);
  const[medications,setMedications]=useState([]);
  const[healthInfo,setHealthInfo]=useState([]);
  const[apiKeys,setApiKeys]=useState({anthropic:"",openai:"",google:"",openrouter:""});
  const[user,setUser]=useState(null);
  const[started,setStarted]=useState(false);
  const[ready,setReady]=useState(false);

  useEffect(()=>{
    // Check if user has used the app before
    DB.getDashboardConfig().then(c=>{if(c)setStarted(true);setReady(true)});
    if(CloudSync.isConfigured()){CloudSync.getUser().then(u=>{if(u){setUser(u);setStarted(true)}}); CloudSync.onAuthChange((_,s)=>{setUser(s?.user||null);if(s?.user)setStarted(true)})}
  },[]);

  const loadAll=useCallback(async()=>{
    const[recs,meds,hi,labs]=await Promise.all([DB.getRecords(),DB.getMedications(),DB.getHealthInfo(),DB.getAllLabResults()]);
    const lc={};for(const l of(labs||[]))if(l.recordId)lc[l.recordId]=(lc[l.recordId]||0)+1;
    setRecords((recs||[]).map(r=>({...r,_labCount:lc[r.id]||0})));setMedications(meds||[]);setHealthInfo(hi||[]);
    const keys={};for(const p of["anthropic","openai","google","openrouter"]){const k=await DB.getApiKey(p);if(k)keys[p]=k}
    setApiKeys(prev=>({...prev,...keys}));
  },[]);
  useEffect(()=>{if(started)loadAll()},[started,loadAll]);

  if(!ready)return null;
  if(!started)return<WelcomeScreen onSkip={()=>{setStarted(true);DB.saveDashboardConfig({pinned:["esr","crp","hgb","vitd"]})}}/>;

  const ctx={records,medications,healthInfo,apiKeys,setApiKeys,refreshData:loadAll,setActivePage:setPage,user};
  const renderPage=()=>{switch(page){case"dashboard":return<DashboardPage/>;case"records":return<RecordsPage/>;case"analysis":return<AnalysisPage/>;case"trends":return<TrendsPage/>;case"medications":return<MedicationsPage/>;case"goals":return<GoalsPage/>;case"wearables":return<WearablesPage/>;case"settings":return<SettingsPage/>;default:return<DashboardPage/>}};

  return(
    <Ctx.Provider value={ctx}>
      <div className="flex h-screen bg-[#F8FAFB] overflow-hidden">
        {mobile&&<div className="fixed inset-0 bg-black/20 z-40 lg:hidden" onClick={()=>setMobile(false)}/>}
        {/* Sidebar */}
        <aside className={`fixed lg:static z-50 h-full bg-white border-r border-[#E5E9F0] flex flex-col transition-all duration-300 ${mobile?"translate-x-0":"-translate-x-full lg:translate-x-0"} ${sidebar?"w-56":"w-[68px]"}`}>
          <div className={`flex items-center gap-3 p-4 ${sidebar?"":"justify-center"}`}>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500 to-blue-500 flex items-center justify-center flex-shrink-0 shadow-sm"><Heart size={18} className="text-white"/></div>
            {sidebar&&<div><div className="text-sm font-bold text-[#1a2332]">HealthLens</div><div className="text-[10px] text-[#919eab]">BYO-AI Health</div></div>}
          </div>
          <nav className="flex-1 px-2 space-y-0.5 mt-2">{NAV.map(n=><button key={n.id} onClick={()=>{setPage(n.id);setMobile(false)}} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${page===n.id?"bg-teal-50 text-teal-700":"text-[#5f6d7e] hover:bg-gray-50 hover:text-[#1a2332]"} ${sidebar?"":"justify-center"}`}><n.icon size={18} className="flex-shrink-0"/>{sidebar&&<span>{n.label}</span>}</button>)}</nav>
          <div className="p-3 border-t border-[#E5E9F0]"><button onClick={()=>setSidebar(!sidebar)} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs text-[#919eab] hover:bg-gray-50 hover:text-[#1a2332] cursor-pointer">{sidebar?<PanelLeftClose size={16}/>:<PanelLeft size={16}/>}{sidebar&&<span>Collapse</span>}</button></div>
        </aside>
        {/* Main */}
        <main className="flex-1 overflow-y-auto">
          <div className="lg:hidden flex items-center justify-between p-4 border-b border-[#E5E9F0] sticky top-0 bg-white/95 backdrop-blur z-30">
            <button onClick={()=>setMobile(true)} className="p-2 hover:bg-gray-100 rounded-xl cursor-pointer"><Menu size={20}/></button>
            <div className="flex items-center gap-2"><div className="w-7 h-7 rounded-lg bg-gradient-to-br from-teal-500 to-blue-500 flex items-center justify-center"><Heart size={14} className="text-white"/></div><span className="text-sm font-bold text-[#1a2332]">HealthLens</span></div>
            <div className="w-9"/>
          </div>
          <div className="p-6 lg:p-8 max-w-6xl mx-auto">{renderPage()}</div>
        </main>
      </div>
    </Ctx.Provider>
  );
}
