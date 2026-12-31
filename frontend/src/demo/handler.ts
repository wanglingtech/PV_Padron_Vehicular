import { addWeeks, demoIso, demoTodate, getWeekStart, type DemoVehicleRecord } from './seed.ts';
import { assertModule, DemoHttpError, getState, resetDemoState, isPrivileged, json, nextId, requirePrivileged, requireUser, toCurrentUser, toPublicUser, addAuditLog } from './state.ts';
import { buildContacts, buildDashboardStats, buildDriversWithCourses, buildExpirationItems, buildImportPreview, serializeAttachment, serializePerson, serializeVehicle, upsertPerson } from './serializers.ts';
import type { SystemModuleId } from '../types/index.ts';

const accounts = [
  { email: 'visitante@example.invalid', name: 'Visitante', roleLabel: 'Operario', role: 'operator' },
  { email: 'soporte@example.invalid', name: 'Soporte', roleLabel: 'Programador', role: 'developer' },
];
const modules: Record<string, SystemModuleId> = {
  vehicles:'padron', persons:'personas', dashboard:'dashboard', expirations:'vencimientos',
  operator:'operario-portal', users:'usuarios', portal:'gestion-portal', contacts:'directorio-contacto',
  drivers:'curso-vial', import:'importar-exportar', export:'padron', backup:'backup-migracion',
  routes:'rutas', 'route-groups':'rutas', 'route-rotations':'rutas', 'audit-logs':'historial',
  notifications:'configuracion',
};

/** Nunca redirigir solicitudes desconocidas al servidor real. */
export async function handleDemoRequest(path: string, init: RequestInit = {}): Promise<Response> {
  try {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    return dispatch(new URL(path, 'https://demo.invalid'), init.method || 'GET', body);
  } catch (error) {
    if (error instanceof DemoHttpError) return json({error:error.message},error.status);
    if (error instanceof SyntaxError) return json({error:'JSON inválido'},400);
    throw error;
  }
}

function dispatch(url: URL, method: string, body: Record<string, any>): Response {
  const s = getState();
  const [, prefix, key, part, action, sub] = url.pathname.split('/');
  const q = Object.fromEntries(url.searchParams);
  const id = Number(part);
  const read = method === 'GET';
  const missing = () => json({error:'Recurso no disponible en la demostración.'},404);
  if (prefix !== 'api') return missing();
  if (read && key === 'roles') return json(s.roles);
  if (read && key === 'portal' && part === 'posts') return json(s.portalPosts);
  if (read && key === 'portal' && part === 'events') return json(s.portalEvents);
  if (key === 'auth') {
    if (part === 'providers') return json({google:{enabled:true,clientId:null,demo:true,demoAccounts:accounts}});
    if (part === 'logout') {
      resetDemoState();
      return json({success:true});
    }
    if (part === 'forgot-password') return json({success:true,message:'La demo no envía correos.'});
    if (method === 'POST' && (part === 'login' || part === 'google')) {
      const google = accounts.find(a=>`demo-google:${a.email}` === body.credential);
      let user = part === 'login'
        ? s.users.find(u=>u.email === body.email?.trim().toLowerCase() && u.password && u.password === body.password)
        : s.users.find(u=>u.authProvider === 'google' && u.email === google?.email);
      if (!user && part === 'google' && google) {
        user = {...google,id:nextId(s.users),uid:`demo-${google.role}`,authProvider:'google',
          password:null,isActive:true,phone:null,createdAt:demoIso(),assignedPadron:google.role==='operator'?'PAD-004':null};
        s.users.push(user);
      }
      if (!user?.isActive) return json({error:'Acceso de demostración inválido.'},401);
      s.currentUid = user.uid;
      return json({user:toCurrentUser(user),token:'demo-token'});
    }
    const user = requireUser();
    if (part === 'me') return json({user:toCurrentUser(user)});
    if (part === 'change-password' && user.password && user.password === body.currentPassword && body.newPassword?.length >= 8) {
      user.password = body.newPassword;
      return json({success:true});
    }
    return json({error:'Cambio no válido en la demo.'},400);
  }
  const user = requireUser();
  const admin = isPrivileged(user);
  const moduleId = key==='vehicles' && action==='route' ? 'rutas' : modules[key];
  if (moduleId) assertModule(user,moduleId,read?'read':'write');
  if (key==='roles' || (key==='users' && !read) || (key==='padron-requests' && action==='review')) requirePrivileged();
  const fleet = !admin && (user.assignedPadron || user.role==='operator')
    ? s.vehicles.filter(v=>v.padronNumber===user.assignedPadron) : s.vehicles;
  const scoped = {...s,vehicles:fleet};
  const matches = (value:unknown) => !q.search || JSON.stringify(value).toLowerCase().includes(q.search.trim().toLowerCase());
  const page = Math.max(1,Number(q.page)||1), limit = Math.max(1,Number(q.limit)||20);
  if (key==='dashboard') return json(buildDashboardStats(scoped));
  if (key==='expirations') return json(buildExpirationItems(scoped,q));
  if (key==='notifications') return json({enviado:false,simulado:true,destinatarios:[],vencimientos:buildExpirationItems(scoped,{timeframe:'30'}).length});
  if (key==='audit-logs') return json(s.auditLogs.filter(a=>(!q.padron || a.padronNumber?.includes(q.padron)) &&
    (!q.entity || q.entity==='all' || a.entity===q.entity)).slice(+q.offset||0,(+q.offset||0)+limit));
  if (key==='contacts') {
    if (read) {
      const result=buildContacts(scoped,{...q,page,limit,roleFilter:q.role});
      result.contacts.forEach(c=>c.hasPhone=false);
      return json(result);
    }
    const contact = (part==='user'?s.users:s.persons).find(p=>p.id===Number(action));
    if (!contact) return missing();
    contact.phone = body.phone;
    return json({phone:contact.phone,hasPhone:false});
  }
  if (key==='operator') {
    const attachment = s.attachments.find(a=>a.id===Number(action) && fleet.some(v=>v.id===a.vehicleId));
    if (part==='attachments' && action) {
      if (!attachment) return missing();
      if (method==='DELETE') {
        s.attachments.splice(s.attachments.indexOf(attachment),1);
        return json({success:true,id:attachment.id});
      }
      return json({...serializeAttachment(attachment),dataUrl:attachment.dataUrl});
    }
    const v = fleet.find(v=>v.padronNumber===(admin ? body.padronNumber || q.padronNumber : user.assignedPadron));
    if (!v) return missing();
    const files = s.attachments.filter(a=>a.vehicleId===v.id);
    if (part==='attachments' && method==='POST') {
      const existing = files.find(a=>body.clientOperationId && a.clientOperationId===body.clientOperationId);
      const file = existing || {type:body.type,fileName:body.fileName,mimeType:body.mimeType,dataUrl:body.dataUrl,clientOperationId:body.clientOperationId,id:nextId(s.attachments),vehicleId:v.id,label:body.label||body.type,
        sizeBytes:atob(body.dataUrl.split(',')[1]).length,uploadedByName:user.name,uploadedByUid:user.uid,createdAt:demoIso()};
      if (!existing) s.attachments.push(file);
      return json({success:true,duplicate:!!existing,attachment:serializeAttachment(file),message:'Adjunto en memoria.'},existing?200:201);
    }
    if (read) return json({vehicle:serializeVehicle(s,v,true),attachments:files.map(serializeAttachment)});
    if (body.clientUpdatedAt && body.clientUpdatedAt!==v.updatedAt) return json({error:'Conflicto de versión. Recarga la ficha.'},409);
    const driver = serializeVehicle(s,v).driver;
    saveVehicle(v,{plate:body.plate??v.plate,brand:body.brand??v.brand,modelYear:body.modelYear??v.modelYear,
      driver:body.driverDni || body.driverFullName ? {dni:body.driverDni??driver?.dni,fullName:body.driverFullName??driver?.fullName}:undefined});
    return json({success:true,changed:true,vehicle:serializeVehicle(s,v,true),padronNumber:v.padronNumber,notification:null,message:'Ficha actualizada en memoria.'});
  }
  if (key==='vehicles' || key==='export') {
    if (!part && read) {
      const rows = fleet.map(v=>serializeVehicle(s,v)).filter(v=>matches(v) &&
        (!q.lifeStatus || q.lifeStatus==='all' || q.lifeStatus===v.status) &&
        (!q.status || q.status==='all' || v.status===q.status || v.overallStatus.status===q.status));
      const sortValue = (v:typeof rows[number])=>String(q.sortBy==='owner'?v.primaryOwner?.fullName:v[q.sortBy as keyof typeof v]??v.createdAt);
      rows.sort((a,b)=>sortValue(a).localeCompare(sortValue(b),'es',{numeric:true})*(q.sortOrder==='asc'?1:-1));
      if (key==='export') return json(rows);
      return json({vehicles:rows.slice((page-1)*limit,page*limit),page,limit,total:rows.length,totalPages:Math.ceil(rows.length/limit)});
    }
    if (!part && method==='POST') return json(saveVehicle(null,body),201);
    const v = fleet.find(v=>v.id===(part==='padron'?body.vehicleAId:id));
    if (!v) return missing();
    if (read) {
      const vehicle = serializeVehicle(s,v,true);
      return json(action==='padron-history'?vehicle.padronHistory:vehicle);
    }
    if (method==='PUT' && action==='route') {
      v.routeId = body.routeId;
      return json({vehicleId:id,routeId:v.routeId});
    }
    if (method==='PUT') return json(saveVehicle(v,body));
    requirePrivileged();
    if (method==='DELETE' && q.confirmed==='true') {
      s.vehicles.splice(s.vehicles.indexOf(v),1);
      s.attachments=s.attachments.filter(a=>a.vehicleId!==id);
      return json({success:true,padronNumber:v.padronNumber});
    }
    if (action==='retire' || action==='reactivate') {
      v.status=action==='retire'?'RETIRADO':'ACTIVO';
      v.withdrawalDate=action==='retire'?body.withdrawalDate||demoTodate():null;
      v.withdrawalReason=body.reason||null;
      return json(saveVehicle(v,{}));
    }
    if (action==='swap' || sub==='change') {
      const other = fleet.find(x=>x.id===body.vehicleBId);
      if (action==='swap' && !other) return missing();
      const old = v.padronNumber;
      const target = other?.padronNumber || body.newPadron;
      if (!target || (!other && fleet.some(x=>x.padronNumber===target))) return json({error:'Padrón inválido u ocupado.'},409);
      function change(row:DemoVehicleRecord,newPadron:string,relatedVehicleId:number|null) {
        const oldPadron=row.padronNumber;
        s.padronHistory.unshift({...body,id:nextId(s.padronHistory),vehicleId:row.id,previousPadron:oldPadron,newPadron,
          changeType:other?'SWAP':'CHANGE',relatedVehicleId,changedByUserName:user.name,changedByUserId:user.uid,createdAt:demoIso()} as typeof s.padronHistory[number]);
        saveVehicle(row,{padronNumber:newPadron});
        return {id:row.id,plate:row.plate,oldPadron,newPadron};
      }
      const vehicleA=change(v,target,other?.id??null);
      return json(other?{success:true,vehicleA,vehicleB:change(other,old,v.id)}:{success:true,vehicleId:id,...vehicleA});
    }
    return missing();
  }
  return collections(key,part,action,method,body,q);
}

function saveVehicle(current:DemoVehicleRecord|null, input:Record<string,any>) {
  const s=getState();
  if (current && input.clientUpdatedAt && input.clientUpdatedAt!==current.updatedAt) throw new DemoHttpError(409,'Ficha desactualizada.');
  if (s.vehicles.some(v=>v!==current && (v.plate===input.plate || v.padronNumber===input.padronNumber))) throw new DemoHttpError(409,'Placa o padrón duplicado.');
  const v:DemoVehicleRecord=current??{id:nextId(s.vehicles),createdAt:demoIso(),owners:[],drivers:[],insurances:[],inspections:[],courses:[],licenses:[],
    status:'ACTIVO',requiresReview:false,padronNumber:input.padronNumber,plate:input.plate,brand:input.brand,modelYear:input.modelYear,
    routeId:null,engineNumber:null,withdrawalDate:null,withdrawalReason:null,withdrawalUserName:null,reviewNotes:null,
    importSource:null,importBatchId:null,importNotes:null,updatedAt:demoIso()};
  for (const field of ['plate','padronNumber','brand','modelYear','engineNumber','requiresReview','reviewNotes'])
    if (input[field]!==undefined) Object.assign(v,{[field]:input[field]});
  if (input.owners) v.owners=input.owners.map((o:any)=>({personId:upsertPerson(s,o).id,isCurrent:true,isPrimary:o.isPrimary}));
  if (input.driver) {
    const personId=upsertPerson(s,input.driver).id;
    if (!v.drivers.some(d=>d.isCurrent && d.personId===personId)) {
      v.drivers.forEach(d=>d.isCurrent=false);
      v.drivers.push({personId,isCurrent:true,validFrom:demoTodate(),validUntil:null,notes:null});
    }
  }
  for (const [name,list] of Object.entries({insurance:'insurances',technicalInspection:'inspections',roadSafetyCourse:'courses',driverLicense:'licenses'}))
    if (input[name]) Object.assign(v,{[list]:[{...input[name],isCurrent:true,id:v.id}]});
  v.updatedAt=demoIso();
  if (!current) s.vehicles.push(v);
  addAuditLog({entity:'VEHICLE',vehicleId:v.id,padronNumber:v.padronNumber,action:current?'UPDATE':'CREATE',fieldName:'Ficha de unidad'});
  return serializeVehicle(s,v,true);
}

function collections(key:string,part:string,action:string,method:string,b:Record<string,any>,q:Record<string,string>):Response {
  const s=getState(), user=requireUser(), id=Number(part);
  const read=method==='GET';
  const week=q.weekStart||b.weekStart||getWeekStart();
  const rotations=()=>s.routeRotations.filter(r=>r.weekStart===week).map(r=>{
    const group=s.routeGroups.find(g=>g.id===r.groupId), route=s.routes.find(x=>x.id===r.routeId);
    return {...r,routeCode:route?.code,routeName:route?.shortName,groupName:group?.name,color:group?.color,
      groupColor:group?.color,memberCount:s.routeMembers.filter(m=>m.groupId===r.groupId).length};
  });
  if (read && key==='routes') return json(s.routes.map(r=>({...r,id:String(r.id),
    assignedVehicles:s.vehicles.filter(v=>v.routeId===r.id).length,currentGroups:rotations().filter(x=>x.routeId===r.id)})));
  if (key==='route-groups') {
    if (read) return json(s.routeGroups.map(g=>({...g,members:s.routeMembers.filter(m=>m.groupId===g.id)
      .map(m=>({...s.persons.find(p=>p.id===m.personId),...m}))})));
    if (action==='members') {
      s.routeMembers=s.routeMembers.filter(m=>m.groupId!==id).concat(b.members.map((m:any)=>({...m,groupId:id})));
      return json({groupId:id,members:b.members.length});
    }
  }
  if (key==='route-rotations') {
    if (read) return json(rotations());
    if (part==='rotate') {
      const weekStart=addWeeks(week,1), routes=s.routes.filter(r=>r.isActive);
      let created=0;
      for (const r of s.routeRotations.filter(r=>r.weekStart===week)) {
        const routeId=routes[(routes.findIndex(x=>x.id===r.routeId)+1)%routes.length]?.id;
        if (!routeId || s.routeRotations.some(x=>x.weekStart===weekStart && x.groupId===r.groupId && x.routeId===routeId)) continue;
        s.routeRotations.push({...r,id:nextId(s.routeRotations),weekStart,routeId});
        created++;
      }
      return json({weekStart,created});
    }
    const previous=s.routeRotations.find(r=>r.weekStart===week && r.routeId===b.routeId && r.groupId===b.groupId);
    if (previous && method==='POST') return json(Object.assign(previous,b));
  }
  if (key==='drivers') {
    const drivers=buildDriversWithCourses(s,q);
    if (read) return json(drivers);
    if (action==='process-ai-document') {
      const extractedDrivers=drivers.slice(0,3).map(d=>({...d,passed:true,notes:'Ejemplo simulado'}));
      return json({success:true,extractedDrivers,count:extractedDrivers.length,courseYear:b.courseYear});
    }
    const updatedDrivers=[];
    for (const d of drivers) {
      const v=s.vehicles.find(v=>v.id===(b.vehicleId??d.vehicleId));
      if (!v) continue;
      if (action==='course' && d.driverId===id) return json(saveVehicle(v,{roadSafetyCourse:b}));
      if (b.evaluations?.some((e:any)=>e.driverId===d.driverId && e.passed) || b.approvedIdentifiers?.includes(d.dni)) {
        saveVehicle(v,{roadSafetyCourse:{certificateNumber:`DEMO-${v.id}`,issueDate:demoTodate(),expirationDate:demoTodate(365)}});
        updatedDrivers.push(d);
      }
    }
    return json({updatedDrivers,passedCount:updatedDrivers.length,totalEvaluated:drivers.length,missingCount:0,missingDrivers:[]});
  }
  if (key==='import') {
    if (part!=='confirm') return json(buildImportPreview(s));
    let importedCount=0,updatedCount=0,reviewCount=0,skippedCount=0;
    for (const r of b.rows) {
      if (r.action==='SKIP') { skippedCount++; continue; }
      const old=s.vehicles.find(v=>v.padronNumber===r.padronNumber);
      saveVehicle(old??null,{...r,owners:[{dni:r.ownerDni,fullName:r.ownerFullName,isPrimary:true}],
        driver:r.driverDni?{dni:r.driverDni,fullName:r.driverFullName}:undefined,requiresReview:r.action==='REVIEW',
        insurance:{entityName:r.insuranceEntity,expirationDate:r.insuranceExpirationDate},
        technicalInspection:{expirationDate:r.inspectionExpirationDate},roadSafetyCourse:{expirationDate:r.courseExpirationDate},
        driverLicense:{licenseNumber:r.licenseNumber,expirationDate:r.licenseExpirationDate}});
      if (r.action==='REVIEW') reviewCount++;
      if (old) updatedCount++; else importedCount++;
    }
    return json({success:true,importedCount,updatedCount,reviewCount,skippedCount});
  }
  if (key==='backup') {
    const data={vehicles:s.vehicles,persons:s.persons,portalPosts:s.portalPosts,portalEvents:s.portalEvents};
    const summary=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.length]));
    const metadata={summary,totalRecords:Object.values(summary).reduce((a,b)=>a+b,0),tablesCount:4,system:'DEMO',version:'1',exportedAt:demoIso(),exportedBy:user.name};
    if (part==='stats') return json({...metadata,databaseStatus:'Activo',databaseEngine:'Demo en memoria',estimatedSizeKb:Math.ceil(JSON.stringify(data).length/1024),lastBackup:s.backupLast});
    if (part==='export' && q.format==='json') return json({metadata,data});
    return json({error:'La demo solo permite exportar una copia parcial JSON.'},400);
  }
  if (key==='persons' && read) {
    const rows=s.persons.map(p=>serializePerson(s,p)).filter(p=>(!q.status||q.status==='all'||p.status===q.status) &&
      (!q.search || `${p.fullName} ${p.dni} ${p.phone}`.toLowerCase().includes(q.search.toLowerCase())));
    return json(part?rows.find(p=>p.id===id):rows);
  }
  if (key==='padron-requests' && !read) {
    if (action==='review') Object.assign(b,{status:b.approved?'APROBADA':'RECHAZADA',reviewedAt:demoIso(),reviewedByName:user.name});
    else {
      const vehicle=s.vehicles.find(v=>v.id===b.sourceVehicleId);
      Object.assign(b,{status:'PENDIENTE',requestedByName:user.name,requestedByEmail:user.email,
        sourceVehiclePlate:vehicle?.plate,sourceVehiclePadron:vehicle?.padronNumber});
    }
  }
  const tables:Record<string,any[]>={persons:s.persons,users:s.users,roles:s.roles,routes:s.routes,
    'route-groups':s.routeGroups,'route-rotations':s.routeRotations,'padron-requests':s.padronRequests,
    'portal/posts':s.portalPosts,'portal/events':s.portalEvents};
  const table=tables[key==='portal'?`portal/${part}`:key];
  if (!Array.isArray(table)) return json({error:'Ruta desconocida.'},404);
  const target=key==='portal'?action:part;
  const row=table.find(r=>String(r.id)===target);
  const present=(r:any)=>key==='users'?toPublicUser(r):r;
  if (read && !target) return json(table.map(present));
  if (target==='reorder' && key==='portal') {
    table.forEach(r=>r.orderIndex=b.orderedIds.indexOf(r.id));
    table.sort((a,b)=>a.orderIndex-b.orderIndex);
    return json({success:true});
  }
  if (method==='POST') {
    const newId=key==='roles'?b.id:nextId(table);
    if (table.some(r=>r.id===newId)) return json({error:'Identificador duplicado.'},409);
    const created={isActive:true,status:'ACTIVO',createdAt:demoIso(),...b,id:newId};
    if (key==='users') Object.assign(created,{uid:`demo-user-${newId}`,authProvider:'password'});
    table.push(created);
    return json(present(created),201);
  }
  if (!row) return json({error:'Registro inexistente.'},404);
  if (method==='DELETE') {
    if (row.isSystem || row.uid===user.uid) return json({error:'Registro protegido.'},403);
    table.splice(table.indexOf(row),1);
    return json({success:true,ok:true,id:row.id});
  }
  return json(present(Object.assign(row,b,{id:row.id,updatedAt:demoIso()})));
}

export async function downloadDemoExport(path:string) {
  const response=await handleDemoRequest(path);
  if (!response.ok) throw new Error('Exportación no disponible.');
  const vehicles:import('../types/index.ts').Vehicle[]=await response.json();
  const format=new URL(path,'https://demo.invalid').searchParams.get('format')||'xlsx';
  if (format==='pdf') {
    const {exportPadronVehicularPDF}=await import('../utils/pdf-export.ts');
    await exportPadronVehicularPDF(vehicles,'DEMO · Datos ficticios');
    return;
  }
  const rows=[['Padrón','Placa','Marca','Año','Estado'],...vehicles.map(v=>[v.padronNumber,v.plate,v.brand,v.modelYear,v.status])];
  let blob:Blob;
  if (format==='csv') {
    const csv=rows.map(row=>row.map(x=>`"${String(x).replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')}"`).join(',')).join('\r\n');
    blob=new Blob(['\uFEFF',csv],{type:'text/csv'});
  } else {
    const {default:ExcelJS}=await import('exceljs');
    const book=new ExcelJS.Workbook();
    book.addWorksheet('Demo').addRows(rows);
    blob=new Blob([await book.xlsx.writeBuffer()]);
  }
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=`padron-demo.${format}`;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
