import {useEffect, useRef, useState} from 'react';
import {api} from '../api/client.ts';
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
  const style='block w-full rounded-lg bg-white text-slate-900 p-2 text-sm font-semibold hover:bg-slate-100 disabled:opacity-60';
  return <div className="mb-5 space-y-2 text-center text-sm text-white">
    {demo ? <>
      <strong className="text-amber-300">MODO DEMO · DATOS FICTICIOS</strong>
      <p className="text-xs">Todo se reinicia al recargar. No uses datos reales.</p>
      <div className="flex gap-2">
        <button className={style} onClick={()=>finish(login('admin@transporte.pe','admin123'))}>Demo administrador</button>
        <button className={style} onClick={()=>finish(login('operador@transporte.pe','operador123'))}>Demo operario</button>
      </div>
      <button className={style} aria-expanded={choose} onClick={()=>setChoose(!choose)}>Continuar con Google (simulado)</button>
      {choose && provider?.demoAccounts?.map(a=><button key={a.email} className={style}
        onClick={()=>finish(loginWithGoogle(`demo-google:${a.email}`))}>{a.name} · {a.roleLabel}</button>)}
    </> : <>
      {/^https:\/\//.test(url) || (import.meta.env.DEV && url==='http://127.0.0.1:5174')
        ? <a className={style} href={url} target="_blank" rel="noopener noreferrer">Explorar demo</a>
        : <button disabled className={style}>Demo sin configurar</button>}
      <div ref={button} className="flex justify-center"/>
      {!provider?.enabled && <button className={style} disabled>Continuar con Google · {provider?'sin configurar':'consultando…'}</button>}
    </>}
    {error && <p role="alert" className="text-amber-300">{error}</p>}
    <p className="pt-2 text-xs text-slate-300">O accede con tu correo y contraseña</p>
  </div>;
}
