import {beforeEach,expect,it} from 'vitest';
import {handleDemoRequest as request} from './handler.ts';
import {resetDemoState} from './state.ts';

beforeEach(resetDemoState);
const post=(path:string,data:unknown)=>request('/api/'+path,{method:'POST',body:JSON.stringify(data)});
it('limita la sesión de operario y descarta los datos al recargar',async()=>{
  expect((await request('/api/auth/me')).status).toBe(401);
  await post('auth/login',{email:'operador@transporte.pe',password:'operador123'});
  expect((await request('/api/users')).status).toBe(403);
  const unit=await (await request('/api/operator/unit?padronNumber=PAD-001')).json();
  expect(unit.vehicle.padronNumber).toBe('PAD-004');
  const data={type:'other',fileName:'demo.png',mimeType:'image/png',clientOperationId:'operacion',dataUrl:'data:image/png;base64,AAAA'};
  expect((await post('operator/attachments',data)).status).toBe(201);
  expect((await (await post('operator/attachments',data)).json()).duplicate).toBe(true);
  resetDemoState();
  expect((await request('/api/auth/me')).status).toBe(401);
});
it('Google simulado solo acepta identidades de ejemplo',async()=>{
  expect((await post('auth/google',{credential:'inventado'})).status).toBe(401);
  const login=await post('auth/google',{credential:'demo-google:soporte@example.invalid'});
  expect((await login.json()).user.role).toBe('developer');
  await expect((await request('/api/users')).text()).resolves.not.toContain('password');
  const created=await post('vehicles',{plate:'DEMO-999',padronNumber:'DEMO-999',brand:'Demo',modelYear:2025});
  expect(created.status).toBe(201);
  expect((await (await request('/api/vehicles?search=DEMO-999')).json()).total).toBe(1);
  expect((await request('/api/desconocido')).status).toBe(404);
  await post('auth/logout',{});
  expect((await request('/api/auth/me')).status).toBe(401);
  await post('auth/google',{credential:'demo-google:soporte@example.invalid'});
  expect((await (await request('/api/vehicles?search=DEMO-999')).json()).total).toBe(0);
});
