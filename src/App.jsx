import { useState, useRef } from "react";

const PROVIDERS = {
  gemini: {
    id: "gemini", name: "Google Gemini", icon: "🔵",
    models: [
      { id: "gemini-2.0-flash",          label: "Gemini 2.0 Flash",       input: 0.075,  output: 0.30,  badge: "DEFAULT · Latest" },
      { id: "gemini-2.0-flash-lite",     label: "Gemini 2.0 Flash-Lite",  input: 0.0375, output: 0.15,  badge: "Cheapest" },
      { id: "gemini-1.5-pro-latest",     label: "Gemini 1.5 Pro",         input: 1.25,   output: 5.00,  badge: "Most capable" },
      { id: "gemini-1.5-flash-latest",   label: "Gemini 1.5 Flash",       input: 0.075,  output: 0.30,  badge: "Stable" },
    ],
  },
  perplexity: {
    id: "perplexity", name: "Perplexity", icon: "🟣",
    models: [
      { id: "llama-3.1-sonar-small-128k-online", label: "Sonar Small (8B)",  input: 0.20, output: 0.20, badge: "Fastest" },
      { id: "llama-3.1-sonar-large-128k-online", label: "Sonar Large (70B)", input: 1.00, output: 1.00, badge: "DEFAULT" },
      { id: "llama-3.1-sonar-huge-128k-online",  label: "Sonar Huge (405B)", input: 5.00, output: 5.00, badge: "Most capable" },
    ],
  },
  anthropic: {
    id: "anthropic", name: "Anthropic Claude", icon: "🟠",
    models: [
      { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 3.5", input: 0.80,  output: 4.00,  badge: "DEFAULT · Cheapest" },
      { id: "claude-sonnet-4-20250514",  label: "Claude Sonnet 4",  input: 3.00,  output: 15.00, badge: "Most capable" },
    ],
  },
};

const DEFAULT_PROVIDER = "gemini";
const DEFAULT_MODELS = { gemini: "gemini-2.0-flash", perplexity: "llama-3.1-sonar-large-128k-online", anthropic: "claude-haiku-4-5-20251001" };

const DOMAINS = [
  { id: "image", label: "🖼️ Image Generation", desc: "Midjourney, DALL-E, Stable Diffusion" },
  { id: "video", label: "🎬 Video Generation",  desc: "Sora, Runway, Pika" },
  { id: "code",  label: "💻 Code Generation",   desc: "Cursor, GitHub Copilot, Claude" },
  { id: "copy",  label: "✍️ Copywriting",        desc: "Ads, blogs, marketing emails" },
  { id: "chat",  label: "🤖 Chat / Assistant",   desc: "Chatbots, agents, assistants" },
];

const GAP_SYSTEM = (domain) => `You are a professional prompt engineering consultant specializing in ${domain} AI tools.
A user gives you a short, vague prompt. Identify the 3-5 MOST IMPACTFUL missing details.
Return ONLY valid JSON (no markdown, no extra text):
{
  "analysis": "One sentence: what is vague about this prompt",
  "questions": [
    { "id": "uid", "question": "Short friendly question", "why": "Why this matters", "options": ["A","B","C","D"], "allowCustom": true }
  ]
}
Rules: max 4 questions, highest impact only, do not ask things already stated.`;

const ASSEMBLE_SYSTEM = (domain) => `You are an expert prompt engineer for ${domain} AI tools.
Write ONE final detailed production-ready prompt from the user's intent and clarifications.
Be specific, vivid, structured. For image prompts include subject, style, lighting, composition, mood, technical specs.
Output ONLY the final prompt, no explanation or preamble.`;

function calcCost(pid, mid, inp, out) {
  const m = PROVIDERS[pid]?.models.find(x => x.id === mid);
  if (!m) return 0;
  return (inp / 1_000_000) * m.input + (out / 1_000_000) * m.output;
}

const ALL_ROWS = [
  { pid: "gemini",     mid: "gemini-2.0-flash-lite",              icon: "🔵" },
  { pid: "gemini",     mid: "gemini-2.0-flash",                    icon: "🔵" },
  { pid: "gemini",     mid: "gemini-1.5-flash-latest",              icon: "🔵" },
  { pid: "gemini",     mid: "gemini-1.5-pro-latest",               icon: "🔵" },
  { pid: "perplexity", mid: "llama-3.1-sonar-small-128k-online",   icon: "🟣" },
  { pid: "perplexity", mid: "llama-3.1-sonar-large-128k-online",   icon: "🟣" },
  { pid: "perplexity", mid: "llama-3.1-sonar-huge-128k-online",    icon: "🟣" },
  { pid: "anthropic",  mid: "claude-haiku-4-5-20251001",           icon: "🟠" },
  { pid: "anthropic",  mid: "claude-sonnet-4-20250514",            icon: "🟠" },
];

export default function App() {
  const [phase, setPhase] = useState("domain");
  const [domain, setDomain] = useState(null);
  const [shortPrompt, setShortPrompt] = useState("");
  const [analysis, setAnalysis] = useState("");
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [customAnswers, setCustomAnswers] = useState({});
  const [finalPrompt, setFinalPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [sessionTokens, setSessionTokens] = useState({ input: 0, output: 0, calls: 0 });
  const [apiError, setApiError] = useState(null);
  const [providerId, setProviderId] = useState(DEFAULT_PROVIDER);
  const [selectedModels, setSelectedModels] = useState(DEFAULT_MODELS);
  const [showSettings, setShowSettings] = useState(false);

  const provider = PROVIDERS[providerId];
  const modelId = selectedModels[providerId];
  const currentModel = provider.models.find(m => m.id === modelId);

  function addTokens(usage) {
    if (!usage) return;
    setSessionTokens(prev => ({ input: prev.input + (usage.input_tokens||0), output: prev.output + (usage.output_tokens||0), calls: prev.calls + 1 }));
  }

  // All calls go through the secure backend — no API keys in the browser
  async function callBackend(system, userMsg) {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: providerId, modelId, system, userMsg }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    addTokens(data.usage);
    return data.text;
  }

  async function analyzePrompt() {
    if (!shortPrompt.trim()) return;
    setLoading(true); setApiError(null);
    setLoadingMsg("Analyzing your prompt...");
    setSessionTokens({ input: 0, output: 0, calls: 0 });
    try {
      const dl = DOMAINS.find(d => d.id === domain)?.label || domain;
      const raw = await callBackend(GAP_SYSTEM(dl), `User's prompt: "${shortPrompt}"`);
      const parsed = JSON.parse(raw.replace(/\`\`\`json|\`\`\`/g, "").trim());
      setAnalysis(parsed.analysis);
      setQuestions(parsed.questions);
      setAnswers({}); setCustomAnswers({});
      setPhase("questions");
    } catch(e) { setApiError(e.message); }
    setLoading(false);
  }

  async function buildFinalPrompt() {
    setLoading(true); setApiError(null);
    setLoadingMsg("Crafting your perfect prompt...");
    const dl = DOMAINS.find(d => d.id === domain)?.label || domain;
    const summary = questions.map(q => {
      const a = answers[q.id] === "custom" ? customAnswers[q.id] : answers[q.id];
      return a ? `${q.question}: ${a}` : null;
    }).filter(Boolean).join("\n");
    try {
      const result = await callBackend(ASSEMBLE_SYSTEM(dl), `Original: "${shortPrompt}"\n\nClarifications:\n${summary||"None."}\n\nBuild the final prompt.`);
      setFinalPrompt(result.trim());
      setPhase("result");
    } catch(e) { setApiError(e.message); }
    setLoading(false);
  }

  const allAnswered = questions.length > 0 && questions.every(q => answers[q.id] && (answers[q.id] !== "custom" || customAnswers[q.id]?.trim()));
  const answeredCount = questions.filter(q => answers[q.id] && (answers[q.id] !== "custom" || customAnswers[q.id]?.trim())).length;
  const sc = calcCost(providerId, modelId, sessionTokens.input, sessionTokens.output);
  const ssc = calcCost("anthropic", "claude-sonnet-4-20250514", sessionTokens.input, sessionTokens.output);
  const minCost = Math.min(...ALL_ROWS.map(r => calcCost(r.pid, r.mid, sessionTokens.input, sessionTokens.output)));

  return (
    <div style={{minHeight:"100vh",background:"#0a0a0f",fontFamily:"'DM Sans',sans-serif",color:"#e8e4dc"}}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&family=Syne:wght@700;800&display=swap" rel="stylesheet"/>
      <style>{`
        *{box-sizing:border-box}
        @keyframes fadeUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
        .fu{animation:fadeUp .35s ease forwards}.fu1{animation:fadeUp .35s ease .12s forwards;opacity:0}.fu2{animation:fadeUp .35s ease .24s forwards;opacity:0}
        .dc{background:#12121a;border:1px solid #1e1e2e;border-radius:12px;padding:13px 17px;cursor:pointer;transition:all .18s;display:flex;align-items:center;gap:13px}
        .dc:hover{border-color:#7c5cfc55;background:#141420}
        .pt{background:transparent;border:1px solid #1e1e2e;border-radius:8px;padding:7px 13px;cursor:pointer;font-size:12px;font-family:'DM Sans',sans-serif;color:#524860;transition:all .15s;display:flex;align-items:center;gap:6px}
        .pt:hover{border-color:#333;color:#998bad}.pt.s{border-color:#7c5cfc;background:#7c5cfc15;color:#c0aef8}
        .mr{display:flex;align-items:center;justify-content:space-between;background:#12121a;border:1px solid #1e1e2e;border-radius:9px;padding:10px 14px;cursor:pointer;transition:all .15s;gap:10px}
        .mr:hover{border-color:#333}.mr.s{border-color:#7c5cfc;background:#7c5cfc0e}
        .op{background:#12121a;border:1px solid #1e1e2e;border-radius:8px;padding:8px 13px;cursor:pointer;font-size:13px;transition:all .15s;color:#8080a0;font-family:'DM Sans',sans-serif}
        .op:hover{border-color:#7c5cfc44;color:#e0daf8}.op.s{border-color:#7c5cfc;background:#7c5cfc15;color:#c0aef8}
        .bp{background:#7c5cfc;color:#fff;border:none;border-radius:10px;padding:12px 22px;font-size:14px;font-weight:600;cursor:pointer;font-family:'DM Sans',sans-serif;transition:all .18s}
        .bp:hover:not(:disabled){background:#8d70ff;transform:translateY(-1px)}.bp:disabled{opacity:.3;cursor:not-allowed}
        .bg{background:transparent;color:#6a6278;border:1px solid #1e1e2e;border-radius:10px;padding:10px 18px;font-size:13px;cursor:pointer;font-family:'DM Sans',sans-serif;transition:all .18s}
        .bg:hover{color:#e0daf8;border-color:#2e2a3e}
        .tag{display:inline-block;background:#7c5cfc18;border:1px solid #7c5cfc44;color:#a08cf0;border-radius:6px;padding:2px 9px;font-size:11px;font-weight:500}
        .bs{display:inline-block;border-radius:4px;padding:2px 7px;font-size:10px;font-weight:500}
        textarea,.inp{background:#12121a;border:1px solid #1e1e2e;border-radius:10px;color:#e0daf8;font-family:'DM Sans',sans-serif;font-size:14px;outline:none;transition:border-color .2s}
        textarea{resize:none;width:100%;padding:13px;line-height:1.65}textarea:focus,.inp:focus{border-color:#7c5cfc55}textarea::placeholder,.inp::placeholder{color:#28243a}.inp{width:100%;padding:9px 13px}
        .pb{background:#141420;height:3px;border-radius:2px;overflow:hidden;margin-bottom:22px}
        .pf{height:100%;background:linear-gradient(90deg,#7c5cfc,#a080f0);border-radius:2px;transition:width .4s ease}
        .ld span{display:inline-block;width:6px;height:6px;background:#7c5cfc;border-radius:50%;margin:0 3px;animation:pulse 1.2s ease infinite}.ld span:nth-child(2){animation-delay:.2s}.ld span:nth-child(3){animation-delay:.4s}
        .sb{background:#0d0d17;border:1px solid #191926;border-radius:14px;padding:20px;margin-bottom:22px}
        .ct{background:#0f0f1a;border-radius:9px;padding:11px 13px}
        .cr{display:flex;align-items:center;gap:10px;padding:6px 9px;border-radius:7px;margin-bottom:3px}
        .cr.a{background:#7c5cfc09;border:1px solid #7c5cfc20}.cr:not(.a){border:1px solid transparent}
        .er{background:#1a0808;border:1px solid #4a1818;border-radius:9px;padding:12px 16px;color:#e05050;font-size:13px;margin-bottom:16px}
      `}</style>

      <div style={{borderBottom:"1px solid #0f0f18",padding:"12px 24px",display:"flex",alignItems:"center",justifyContent:"space-between",position:"sticky",top:0,background:"#0a0a0fee",zIndex:20,backdropFilter:"blur(10px)"}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <span style={{fontFamily:"'Syne',sans-serif",fontWeight:800,fontSize:15,color:"#f0ecff",letterSpacing:"-0.01em"}}>PromptCraft</span>
          <span style={{fontSize:10,color:"#2e2a3a",background:"#111",border:"1px solid #1e1e2e",borderRadius:4,padding:"2px 6px"}}>beta</span>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:9}}>
          <div style={{display:"flex",alignItems:"center",gap:6,background:"#121220",border:"1px solid #1e1e2e",borderRadius:8,padding:"5px 11px",cursor:"pointer"}} onClick={()=>setShowSettings(s=>!s)}>
            <span style={{fontSize:12}}>{provider.icon}</span>
            <span style={{fontSize:12,color:"#7060a0"}}>{currentModel?.label}</span>
            <span style={{fontSize:9,color:"#2e2a3a"}}>▾</span>
          </div>
          <button className="bg" style={{padding:"6px 12px",fontSize:12}} onClick={()=>setShowSettings(s=>!s)}>⚙ Settings</button>
        </div>
      </div>

      <div style={{maxWidth:660,margin:"0 auto",padding:"32px 20px 80px"}}>

        {showSettings && (
          <div className="sb fu">
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}>
              <p style={{margin:0,fontWeight:600,color:"#ddd8f0",fontSize:14}}>Provider & Model</p>
              <button style={{background:"none",border:"none",color:"#524860",cursor:"pointer",fontSize:20,lineHeight:1}} onClick={()=>setShowSettings(false)}>×</button>
            </div>
            <div style={{background:"#0d1020",border:"1px solid #1a2040",borderRadius:8,padding:"10px 14px",marginBottom:16,fontSize:12,color:"#4050a0",lineHeight:1.6}}>
              🔐 API keys live on the server as environment variables — never exposed to the browser.
            </div>
            <div style={{display:"flex",gap:7,marginBottom:16,flexWrap:"wrap"}}>
              {Object.values(PROVIDERS).map(p=>(
                <button key={p.id} className={`pt ${providerId===p.id?"s":""}`} onClick={()=>setProviderId(p.id)}>{p.icon} {p.name}</button>
              ))}
            </div>
            <div style={{display:"flex",flexDirection:"column",gap:7}}>
              {provider.models.map(m=>(
                <div key={m.id} className={`mr ${selectedModels[providerId]===m.id?"s":""}`} onClick={()=>setSelectedModels(prev=>({...prev,[providerId]:m.id}))}>
                  <div style={{display:"flex",alignItems:"center",gap:9,flex:1}}>
                    <span style={{fontSize:14,color:"#ddd8f0",fontWeight:500}}>{m.label}</span>
                    {m.badge&&<span className="bs" style={{color:"#6050a0",background:"#7c5cfc12",border:"1px solid #7c5cfc22"}}>{m.badge}</span>}
                  </div>
                  <span style={{fontSize:11,color:"#2e2a40",whiteSpace:"nowrap"}}>${m.input}/${m.output} per 1M</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {phase==="domain"&&(
          <div className="fu" style={{textAlign:"center",marginBottom:36}}>
            <div style={{display:"inline-flex",alignItems:"center",gap:7,background:"#7c5cfc15",border:"1px solid #7c5cfc33",borderRadius:20,padding:"5px 14px",marginBottom:18}}>
              <span style={{width:5,height:5,background:"#7c5cfc",borderRadius:"50%",display:"inline-block"}}/>
              <span style={{fontSize:11,color:"#8070c0",fontWeight:500,letterSpacing:"0.07em",textTransform:"uppercase"}}>AI Prompt Builder</span>
            </div>
            <h1 style={{fontFamily:"'Syne',sans-serif",fontSize:"clamp(24px,5vw,40px)",fontWeight:800,color:"#f0ecff",margin:"0 0 10px",lineHeight:1.15,letterSpacing:"-0.02em"}}>
              Turn vague ideas into<br/>
              <span style={{background:"linear-gradient(135deg,#7c5cfc,#c084fc)",WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent"}}>perfect prompts</span>
            </h1>
            <p style={{color:"#3e3a50",fontSize:15,margin:0}}>Answer a few smart questions. Get a detailed, production-ready prompt.</p>
          </div>
        )}

        {apiError&&<div className="er fu">⚠ {apiError} <button onClick={()=>setApiError(null)} style={{float:"right",background:"none",border:"none",color:"#e05050",cursor:"pointer",fontSize:16}}>×</button></div>}

        {loading&&(
          <div style={{textAlign:"center",padding:"60px 0"}}>
            <div className="ld" style={{marginBottom:14}}><span/><span/><span/></div>
            <p style={{color:"#4a4460",fontSize:13}}>{loadingMsg}</p>
            <p style={{color:"#2a2440",fontSize:11,marginTop:4}}>{provider.icon} {currentModel?.label}</p>
          </div>
        )}

        {!loading&&phase==="domain"&&(
          <div className="fu1">
            <p style={{color:"#3e3858",fontSize:11,fontWeight:600,letterSpacing:"0.09em",textTransform:"uppercase",marginBottom:12}}>What are you prompting for?</p>
            <div style={{display:"flex",flexDirection:"column",gap:8}}>
              {DOMAINS.map(d=>(
                <div key={d.id} className="dc" onClick={()=>{setDomain(d.id);setPhase("input")}}>
                  <span style={{fontSize:19}}>{d.label.split(" ")[0]}</span>
                  <div>
                    <div style={{fontWeight:600,fontSize:14,color:"#d8d2f0"}}>{d.label.substring(3)}</div>
                    <div style={{fontSize:12,color:"#2e2a40",marginTop:1}}>{d.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!loading&&phase==="input"&&(
          <div className="fu">
            <div style={{display:"flex",alignItems:"center",gap:9,marginBottom:20}}>
              <button className="bg" style={{padding:"6px 11px",fontSize:12}} onClick={()=>setPhase("domain")}>← Back</button>
              <span className="tag">{DOMAINS.find(d=>d.id===domain)?.label}</span>
              <span style={{marginLeft:"auto",fontSize:11,color:"#2e2a40"}}>{provider.icon} {currentModel?.label}</span>
            </div>
            <p style={{color:"#3e3858",fontSize:11,fontWeight:600,letterSpacing:"0.09em",textTransform:"uppercase",marginBottom:9}}>Your rough idea</p>
            <textarea rows={4} placeholder="e.g. generate a model wearing the dress in my photo" value={shortPrompt} onChange={e=>setShortPrompt(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&e.metaKey)analyzePrompt()}}/>
            <p style={{color:"#1c1828",fontSize:11,marginTop:5}}>⌘ + Enter to continue</p>
            <button className="bp" disabled={!shortPrompt.trim()} onClick={analyzePrompt} style={{width:"100%",marginTop:14}}>Analyze & Build Questions →</button>
          </div>
        )}

        {!loading&&phase==="questions"&&(
          <div>
            <div className="fu" style={{display:"flex",alignItems:"center",gap:9,marginBottom:20}}>
              <button className="bg" style={{padding:"6px 11px",fontSize:12}} onClick={()=>setPhase("input")}>← Back</button>
              <span className="tag">{DOMAINS.find(d=>d.id===domain)?.label}</span>
            </div>
            <div className="pb"><div className="pf" style={{width:`${(answeredCount/questions.length)*100}%`}}/></div>
            {analysis&&<div className="fu" style={{background:"#0d0d18",border:"1px solid #181828",borderRadius:9,padding:"11px 15px",marginBottom:22,fontSize:12,color:"#5050a0",lineHeight:1.6}}>💡 <strong style={{color:"#6858a8"}}>What is vague:</strong> {analysis}</div>}
            <p style={{color:"#3e3858",fontSize:11,fontWeight:600,letterSpacing:"0.09em",textTransform:"uppercase",marginBottom:18}}>{answeredCount}/{questions.length} answered</p>
            {questions.map((q,i)=>(
              <div key={q.id} className="fu" style={{marginBottom:26,animationDelay:`${i*0.07}s`,opacity:0}}>
                <div style={{display:"flex",alignItems:"flex-start",gap:11,marginBottom:9}}>
                  <span style={{background:answers[q.id]?"#7c5cfc":"#181828",color:answers[q.id]?"#fff":"#2e2a40",width:22,height:22,borderRadius:6,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:700,flexShrink:0,marginTop:2,transition:"all .2s"}}>{i+1}</span>
                  <div>
                    <p style={{margin:"0 0 3px",fontWeight:600,fontSize:14,color:"#d8d2f0"}}>{q.question}</p>
                    <p style={{margin:0,fontSize:12,color:"#2e2a40"}}>{q.why}</p>
                  </div>
                </div>
                <div style={{paddingLeft:33,display:"flex",flexWrap:"wrap",gap:7}}>
                  {q.options.map(opt=><button key={opt} className={`op ${answers[q.id]===opt?"s":""}`} onClick={()=>setAnswers(p=>({...p,[q.id]:opt}))}>{opt}</button>)}
                  {q.allowCustom&&<button className={`op ${answers[q.id]==="custom"?"s":""}`} onClick={()=>setAnswers(p=>({...p,[q.id]:"custom"}))}>✏️ Custom</button>}
                </div>
                {answers[q.id]==="custom"&&(
                  <div style={{paddingLeft:33,marginTop:8}}>
                    <input className="inp" type="text" placeholder="Describe your preference..." value={customAnswers[q.id]||""} onChange={e=>setCustomAnswers(p=>({...p,[q.id]:e.target.value}))} style={{border:"1px solid #7c5cfc44"}}/>
                  </div>
                )}
              </div>
            ))}
            <div style={{display:"flex",gap:8,marginTop:6}}>
              <button className="bp" disabled={!allAnswered} onClick={buildFinalPrompt} style={{flex:1}}>{allAnswered?"Build My Prompt ✨":`${questions.length-answeredCount} questions remaining`}</button>
              {answeredCount>0&&!allAnswered&&<button className="bg" onClick={buildFinalPrompt}>Build anyway</button>}
            </div>
          </div>
        )}

        {!loading&&phase==="result"&&(
          <div>
            <div className="fu" style={{display:"flex",gap:8,marginBottom:20}}>
              <button className="bg" style={{padding:"6px 11px",fontSize:12}} onClick={()=>{setPhase("input");setShortPrompt("");setFinalPrompt("")}}>← Start Over</button>
              <button className="bg" style={{padding:"6px 11px",fontSize:12}} onClick={()=>setPhase("questions")}>← Edit Answers</button>
              <span className="tag" style={{marginLeft:"auto",alignSelf:"center"}}>✓ Ready</span>
            </div>
            <p style={{color:"#3e3858",fontSize:11,fontWeight:600,letterSpacing:"0.09em",textTransform:"uppercase",marginBottom:9}}>Your Crafted Prompt</p>
            <div className="fu" style={{background:"#12121a",border:"1px solid #1e1e2e",borderRadius:13,padding:18,fontSize:13,lineHeight:1.8,color:"#c8c0e8",whiteSpace:"pre-wrap",wordBreak:"break-word",fontFamily:"'Courier New',monospace"}}>{finalPrompt}</div>
            <div className="fu1" style={{marginTop:12,display:"flex",gap:8}}>
              <button className="bp" onClick={()=>{navigator.clipboard.writeText(finalPrompt);setCopied(true);setTimeout(()=>setCopied(false),2000)}} style={{flex:1}}>{copied?"✓ Copied!":"Copy Prompt"}</button>
              <button className="bg" onClick={()=>{setPhase("input");setShortPrompt("")}}>New Prompt</button>
            </div>

            {sessionTokens.calls>0&&(()=>{
              const total=sessionTokens.input+sessionTokens.output;
              const per1k=sc*1000;
              const saved=Math.max(0,ssc-sc);
              const savePct=ssc>0?Math.round((saved/ssc)*100):0;
              return(
                <div className="fu1" style={{marginTop:22,background:"#0b0b14",border:"1px solid #151522",borderRadius:13,padding:"17px 18px"}}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
                    <span style={{fontSize:11,fontWeight:600,letterSpacing:"0.09em",textTransform:"uppercase",color:"#2e2a40"}}>💰 Session Cost</span>
                    <span style={{fontSize:11,color:"#28243a",background:"#111",border:"1px solid #1e1e2e",borderRadius:5,padding:"2px 8px"}}>{provider.icon} {currentModel?.label}</span>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:9,marginBottom:14}}>
                    {[
                      {label:"This session",value:`$${sc<0.0001?"<0.0001":sc.toFixed(5)}`,sub:`${sessionTokens.calls} calls · ${total.toLocaleString()} tokens`},
                      {label:"Per 1,000 users",value:`$${per1k.toFixed(2)}`,sub:"at same prompt length"},
                      {label:"vs Sonnet 4",value:savePct>0?`${savePct}% cheaper`:"comparable",sub:savePct>0?`saved $${saved.toFixed(5)}`:"top tier already"},
                    ].map(({label,value,sub})=>(
                      <div key={label} className="ct">
                        <div style={{fontSize:10,color:"#28243a",marginBottom:5}}>{label}</div>
                        <div style={{fontSize:13,fontWeight:700,color:"#8878d0"}}>{value}</div>
                        <div style={{fontSize:10,color:"#22203a",marginTop:3,lineHeight:1.4}}>{sub}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{borderTop:"1px solid #111",paddingTop:13}}>
                    <p style={{margin:"0 0 10px",fontSize:10,fontWeight:600,color:"#28243a",letterSpacing:"0.09em",textTransform:"uppercase"}}>Same session across all models</p>
                    {ALL_ROWS.map(({pid,mid,icon})=>{
                      const m=PROVIDERS[pid]?.models.find(x=>x.id===mid);
                      if(!m)return null;
                      const c=calcCost(pid,mid,sessionTokens.input,sessionTokens.output);
                      const isAct=pid===providerId&&mid===modelId;
                      const isCh=c===minCost;
                      const bar=ssc>0?Math.min(100,(c/ssc)*100):0;
                      return(
                        <div key={`${pid}-${mid}`} className={`cr ${isAct?"a":""}`}>
                          <span style={{fontSize:11}}>{icon}</span>
                          <span style={{fontSize:12,color:isAct?"#9888d0":"#2e2a40",flex:1}}>{m.label}</span>
                          {isCh&&<span className="bs" style={{color:"#2a6a2a",background:"#0d200d",border:"1px solid #183018"}}>cheapest</span>}
                          {isAct&&<span className="bs" style={{color:"#4848a0",background:"#0d0d28",border:"1px solid #181840"}}>current</span>}
                          <div style={{width:55,height:3,background:"#111",borderRadius:2,overflow:"hidden"}}>
                            <div style={{width:`${bar}%`,height:"100%",background:isAct?"#7c5cfc":"#2a2438",borderRadius:2}}/>
                          </div>
                          <span style={{fontSize:11,fontWeight:600,color:isAct?"#8878d0":"#2e2a40",minWidth:62,textAlign:"right"}}>${c<0.00001?"<0.00001":c.toFixed(5)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <div className="fu2" style={{marginTop:22,borderTop:"1px solid #0f0f18",paddingTop:20}}>
              <p style={{color:"#201c2e",fontSize:10,fontWeight:600,letterSpacing:"0.09em",textTransform:"uppercase",marginBottom:10}}>Before vs After</p>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <div>
                  <p style={{color:"#2a2640",fontSize:10,marginBottom:6}}>ORIGINAL · vague</p>
                  <div style={{background:"#0c0c14",border:"1px solid #16161e",borderRadius:9,padding:12,fontSize:12,color:"#2e2a48",lineHeight:1.5}}>{shortPrompt}</div>
                </div>
                <div>
                  <p style={{color:"#3a3060",fontSize:10,marginBottom:6}}>FINAL · detailed</p>
                  <div style={{background:"#0b0b18",border:"1px solid #1e1640",borderRadius:9,padding:12,fontSize:12,color:"#4a4078",lineHeight:1.5,maxHeight:88,overflow:"hidden",position:"relative"}}>
                    {finalPrompt.substring(0,110)}…
                    <div style={{position:"absolute",bottom:0,left:0,right:0,height:32,background:"linear-gradient(transparent,#0b0b18)"}}/>
                  </div>
                </div>
              </div>
              <p style={{marginTop:8,color:"#181620",fontSize:10}}>📈 ~{Math.round(((finalPrompt.length-shortPrompt.length)/Math.max(shortPrompt.length,1))*100)}% more detail added</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
