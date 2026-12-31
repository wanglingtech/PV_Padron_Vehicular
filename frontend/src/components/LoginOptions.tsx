import {useEffect, useRef, useState} from 'react';
import {api} from '../api/client.ts';
import {ArrowUpRight, CirclePlay, CarFront, ShieldCheck, ChevronDown, UserRound, CodeXml} from 'lucide-react';
import {useAuth} from '../context/AuthContext.tsx';
import type {AuthProvidersResponse} from '../types/index.ts';

type GoogleId = {
  initialize(options:{client_id:string;callback:(result:{credential:string})=>void}):void;
  renderButton(element:HTMLElement, options:{theme:string;size:string}):void;
};
let sdk:Promise<GoogleId>|undefined;
function loadGoogle() {
  return sdk ??= new Promise<GoogleId>((resolve,reject)=>{
    const script=document.createElement('script');
    const timer=setTimeout(reject,12000);
    script.src='https://accounts.google.com/gsi/client';
    script.onload=()=>{
      clearTimeout(timer);
      const id=(window as Window & {google?:{accounts:{id:GoogleId}}}).google?.accounts.id;
      if (id) resolve(id); else reject();
    };
    script.onerror=()=>{clearTimeout(timer);reject();};
    document.head.append(script);
  });
}

export function LoginOptions({onSuccess}:{onSuccess?:()=>void}) {
  const {login,loginWithGoogle}=useAuth();
  const [provider,setProvider]=useState<AuthProvidersResponse['google']>();
  const [choose,setChoose]=useState(false);
  const [error,setError]=useState('');
  const button=useRef<HTMLDivElement>(null);
  const demo=import.meta.env.VITE_DEMO_MODE==='true';
  const url=import.meta.env.VITE_DEMO_URL || (import.meta.env.DEV?'http://127.0.0.1:5174':'');
  const finish=(request:Promise<unknown>)=>request.then(()=>onSuccess?.()).catch(e=>setError(e.message));
  const callback=useRef((credential:string)=>finish(loginWithGoogle(credential)));
  useEffect(()=>{
    let active=true;
    api.getAuthProviders().then(async ({google})=>{
      if (!active) return;
      setProvider(google);
      if (!demo && google.enabled && google.clientId) {
        const client_id=google.clientId;
        const id=await loadGoogle();
        if (!active || !button.current) return;
        id.initialize({client_id,callback:r=>{if(active) void callback.current(r.credential);}});
        id.renderButton(button.current,{theme:'outline',size:'large'});
      }
    }).catch(()=>{if(active)setError('No se pudo cargar Google. Usa el acceso por correo.');});
    return ()=>{active=false;};
  },[demo]);
  const available=/^https:\/\//.test(url) || (import.meta.env.DEV && url==='http://127.0.0.1:5174');
  return <div>
    <div className="pv-divider">o continúa con</div>
    <div ref={button} className="flex justify-center"/>
    {(demo || !provider?.enabled) && <button className="pv-google" disabled={!demo} aria-expanded={demo?choose:undefined} onClick={()=>setChoose(!choose)}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.09-1.92 3.27-4.75 3.27-8.1Z"/>
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.05-3.71 1.05-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"/>
        <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88Z"/>
        <path fill="#EA4335" d="M12 5.37c1.62 0 3.07.56 4.21 1.65l3.15-3.15A10.56 10.56 0 0 0 12 1 11 11 0 0 0 2.15 7.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37Z"/>
      </svg>
      Continuar con Google
      {demo?<><small>Simulado</small><ChevronDown size={15}/></>:<small>{provider?'Sin configurar':'Cargando'}</small>}
    </button>}
    {demo ? <>
      {choose && provider?.demoAccounts?.map(a=><button key={a.email} className="pv-account"
        onClick={()=>finish(loginWithGoogle(`demo-google:${a.email}`))}>
        {a.name==='Visitante'?<UserRound size={17}/>:<CodeXml size={17}/>}{a.name} · {a.roleLabel}</button>)}
      <div className="pv-roles">
        <button onClick={()=>finish(login('admin@transporte.pe','admin123'))}><ShieldCheck/>Demo administrador</button>
        <button onClick={()=>finish(login('operador@transporte.pe','operador123'))}><CarFront/>Demo operario</button>
      </div>
    </> : <a className="pv-demo" href={available?url:undefined} aria-disabled={!available} target="_blank" rel="noopener noreferrer">
      <span><CirclePlay size={22}/></span>
      <div>Explorar demo<small>{available?'Prueba el sistema con datos ficticios':'Demo pendiente de configuración'}</small></div>
      {available && <ArrowUpRight size={19}/>}
    </a>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
