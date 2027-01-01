import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, MapPin, ShieldCheck, LoaderCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { getStoredCompanyBrand } from '../utils/company-brand.ts';
import { LoginOptions } from '../components/LoginOptions.tsx';
import './login.css';

function RouteArtwork() {
  return <svg className="pv-map" viewBox="0 0 480 290" aria-hidden="true">
    <defs>
      <pattern id="streets" width="104" height="70" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
        <path d="M0 0H104V70H0Z M36 0V70M72 0V70M0 35H104" stroke="#80adff" strokeWidth="1" fill="none"/>
      </pattern>
      <linearGradient id="road"><stop stopColor="#5490ff"/><stop offset="1" stopColor="#4df5d2"/></linearGradient>
    </defs>
    <rect width="480" height="290" fill="url(#streets)" opacity=".16"/>
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path stroke="#416ca4" opacity=".44" strokeWidth="6" d="M-6 74L117 124L324 14L500 86M80 300L42 228L236 125L317 280M343 0L397 102L500 144M-10 184L174 259L500 86"/>
      <defs><path id="trip" d="M71 211L164 162L205 178L295 130L269 81L335 46L395 70"/></defs>
      <use href="#trip" stroke="#071b3c" strokeWidth="12"/>
      <use href="#trip" stroke="url(#road)" strokeWidth="5"/>
    </g>
    {[[71,211],[164,162],[295,130],[395,70]].map(([x,y],i)=><g key={x} transform={`translate(${x} ${y})`}>
      <circle r={i===3?22:13} fill={i===3?'#4df5d2':'#6bafff'} opacity=".21"/>
      <circle r={i===3?8:5} stroke="white" strokeWidth="3" fill={i===3?'#11b9a9':'#3475ff'}/>
    </g>)}
    <g transform="translate(244 157) rotate(-28)">
      <circle r="31" fill="#377cff" opacity=".25"/>
      <circle r="20" fill="#2667fc" stroke="white" strokeWidth="2.5"/>
      <path d="M-9-10L13 0L-9 10L-4 0Z" fill="white"/>
    </g>
  </svg>;
}

export function LoginView({onSuccessLogin,onForgotPassword}:{
  onSuccessLogin?:()=>void;
  onForgotPassword?:()=>void;
}) {
  const {login}=useAuth();
  const [visible,setVisible]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [remaining, setRemaining] = useState(0);
  const [until, setUntil] = useState(0);
  React.useEffect(() => {
    if (!until) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) setUntil(0);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const company=getStoredCompanyBrand();
  const demo=import.meta.env.VITE_DEMO_MODE==='true';
  async function submit(e:React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || remaining) return;
    const data=new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await login(String(data.get('email')).trim(),String(data.get('password')));
      onSuccessLogin?.();
    } catch (err) {
      if (err instanceof Error && 'retryAfter' in err && typeof err.retryAfter === 'number' &&
          err.retryAfter > 0 && err.retryAfter <= 900) {
        setUntil(Date.now() + err.retryAfter * 1000);
        return;
      }
      setError(err instanceof Error?err.message:'No se pudo iniciar sesión.');
    } finally { setBusy(false); }
  }
  return <main className="pv-login">
    <div className="pv-shell">
      <aside className="pv-brand">
        <div className="pv-wordmark"><img src="/logo.svg" alt="" width="44" height="44"/>Padrón Vehicular</div>
        <div className="pv-intro">
          <p className="pv-eyebrow"><span/> Gestión de transporte</p>
          <p className="pv-headline">Tu flota, en un<br/><em>solo lugar.</em></p>
          <p className="pv-copy">Consulta unidades, organiza rutas y mantén al día la documentación de tus conductores.</p>
        </div>
        <RouteArtwork/>
        <div className="pv-location"><MapPin size={16}/>{company.location}</div>
      </aside>
      <section className="pv-panel">
        {demo && <div className="pv-notice">MODO DEMO · DATOS FICTICIOS<br/><small>Los cambios se reinician al recargar o cerrar sesión. Usa solo datos de prueba.</small></div>}
        <h1>Iniciar sesión</h1>
        <p className="pv-company">{company.name}</p>
        <form onSubmit={submit}>
          <label htmlFor="login-email">Correo electrónico</label>
          <div className="pv-field">
            <Mail size={18}/>
            <input id="login-email" name="email" autoComplete="email" type="email" required placeholder="tu@correo.com" onChange={() => { setUntil(0); setRemaining(0); }}/>
          </div>
          <div className="pv-between">
            <label htmlFor="login-password">Contraseña</label>
            {!demo && <button type="button" className="pv-forgot" onClick={onForgotPassword}>¿La olvidaste?</button>}
          </div>
          <div className="pv-field">
            <LockKeyhole size={18}/>
            <input id="login-password" name="password" autoComplete="current-password" type={visible?'text':'password'} required placeholder="••••••••"/>
            <button type="button" aria-label={visible?'Ocultar contraseña':'Mostrar contraseña'} onClick={()=>setVisible(!visible)}>
              {visible?<EyeOff size={18}/>:<Eye size={18}/>}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          {remaining > 0 && <p role="status">Demasiados intentos. Vuelve a intentarlo en {remaining} s.</p>}
          <button type="submit" className="pv-submit" disabled={busy || remaining > 0}>
            {busy?<><LoaderCircle className="animate-spin" size={18}/>Ingresando…</>:<>Ingresar al sistema <ArrowRight size={18}/></>}
          </button>
        </form>
        <LoginOptions onSuccess={onSuccessLogin}/>
        {!demo && <p className="pv-foot"><ShieldCheck size={15}/> Acceso protegido por permisos de usuario</p>}
      </section>
    </div>
  </main>;
}
