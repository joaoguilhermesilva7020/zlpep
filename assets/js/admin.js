(() => {
const sb=window.supabaseClient;
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const login=$('#admin-login'),denied=$('#admin-denied'),app=$('#admin-app');
const loginForm=$('#admin-login-form');
let currentAdmin=null, products=[], variants=[], groups=[], groupItems=[], regionalAdmins=[];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slugify=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function formatBrazilPhone(value){let d=String(value||'').replace(/\D/g,'');if(d.startsWith('55')&&d.length>=12)d=d.slice(2);d=d.slice(0,11);if(!d)return '';if(d.length<=2)return '('+d;if(d.length<=6)return '('+d.slice(0,2)+') '+d.slice(2);return d.length<=10?'('+d.slice(0,2)+') '+d.slice(2,6)+'-'+d.slice(6):'('+d.slice(0,2)+') '+d.slice(2,7)+'-'+d.slice(7);}
const phoneInput=loginForm.elements.phone;phoneInput.inputMode='numeric';phoneInput.maxLength=15;phoneInput.addEventListener('input',()=>{phoneInput.value=formatBrazilPhone(phoneInput.value);});
function openModal(id){$('#'+id).hidden=false;document.body.classList.add('modal-open');}
function closeModal(id){$('#'+id).hidden=true;if(!$('.admin-modal:not([hidden])'))document.body.classList.remove('modal-open');}
document.querySelectorAll('[data-close-modal]').forEach(el=>el.addEventListener('click',()=>closeModal(el.closest('.admin-modal').id)));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const m=$('.admin-modal:not([hidden])');if(m)closeModal(m.id);}});
const dateInput=v=>v?new Date(v).toISOString().slice(0,16):'';
function translateAdminError(message){const raw=String(message||'');let m=raw.match(/Invalid group status transition:\\s*(\\w+)\\s*->\\s*(\\w+)/i);if(m){const labels={open:'Aberto',closed:'Encerrado',processing:'Em processamento',completed:'Concluído',canceled:'Cancelado'};return 'Não é possível alterar o status do grupo diretamente de "'+(labels[m[1]]||m[1])+'" para "'+(labels[m[2]]||m[2])+'". Essa mudança não é permitida pelas etapas de transição do grupo.';}if(/row-level security policy|violates row-level security/i.test(raw))return 'Você não tem permissão para realizar esta alteração.';if(/duplicate key value|unique constraint/i.test(raw))return 'Já existe um cadastro com essas mesmas informações. Verifique os campos e tente novamente.';if(/foreign key constraint/i.test(raw))return 'Não foi possível concluir a operação porque existem registros vinculados a este cadastro.';if(/not-null constraint|null value in column/i.test(raw))return 'Preencha todos os campos obrigatórios antes de salvar.';if(/network request failed|failed to fetch/i.test(raw))return 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.';return raw||'Ocorreu um erro inesperado. Tente novamente.';}
function feedback(message,error=false){const el=$('#admin-global-feedback');el.textContent=error?translateAdminError(message):message;el.style.background=error?'#fff0f0':'';el.style.color=error?'#b42332':'';}
function showLogin(message=''){login.hidden=false;denied.hidden=true;app.hidden=true;$('#admin-login-error').textContent=message;}
function showDenied(){login.hidden=true;denied.hidden=false;app.hidden=true;}
function showApp(profile){login.hidden=true;denied.hidden=true;app.hidden=false;currentAdmin=profile;const name=profile.full_name||'Administrador';$('#admin-name').textContent=name;$('#admin-avatar').textContent=name.split(/\\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase();
 if(profile.role==='regional_admin'&&profile.referral_code){
  let invite=$('#regional-invite-card');
  if(!invite){invite=document.createElement('section');invite.id='regional-invite-card';invite.style.cssText='margin:18px 0;padding:18px 20px;border:1px solid #cfe0e7;border-radius:14px;background:#f3f8fa';app.insertBefore(invite,app.firstChild);}
  const link=new URL('./cliente.html',window.location.href);link.searchParams.set('ref',profile.referral_code);
  invite.innerHTML='<strong>Link de convite da sua região</strong><p style="margin:7px 0 12px;color:#526b7d">Compartilhe este endereço. Os novos clientes serão vinculados à sua região e verão somente os grupos correspondentes.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><input id="regional-invite-url" readonly style="flex:1;min-width:220px;padding:10px;border:1px solid #cbd8df;border-radius:8px;background:white" value="'+esc(link.href)+'"><button type="button" class="btn btn-primary" id="copy-regional-invite">Copiar link</button></div>';
  $('#copy-regional-invite').onclick=async()=>{try{await navigator.clipboard.writeText(link.href);feedback('Link regional copiado.');}catch(e){$('#regional-invite-url').select();feedback('Selecione e copie o link.');}};
 }else{$('#regional-invite-card')?.remove();}
 if(profile.role==='super_admin'||profile.role==='admin'){$('#super-admin-tab').hidden=false;$('#group-admin-field').hidden=false;}else{$('#super-admin-tab').hidden=true;$('#group-admin-field').hidden=true;}\n if(profile.role==='regional_admin'){$('.admin-tabs button').filter(b=>['products','variants','catalog'].includes(b.dataset.tab)).forEach(b=>b.hidden=true);}
 loadAll().catch(e=>feedback(e.message,true));}
async function verifyAdmin(){
 const {data:{session},error}=await sb.auth.getSession();if(error)throw error;if(!session)return showLogin();
 const {data:{user},error:userError}=await sb.auth.getUser();if(userError)throw userError;if(!user)return showLogin();
 const {data:profile,error:profileError}=await sb.from('profiles').select('id,full_name,role,referral_code').eq('id',user.id).single();
 if(profileError)throw profileError;if(!['admin','super_admin','regional_admin'].includes(profile.role)){showDenied();return;}showApp(profile);
}
async function signOut(){await sb.auth.signOut();currentAdmin=null;showLogin();}
loginForm.addEventListener('submit',async e=>{e.preventDefault();const b=$('button[type="submit"]',loginForm);b.disabled=true;$('#admin-login-error').textContent='';try{const digits=loginForm.elements.phone.value.replace(/\D/g,'');const phone=digits.length===10||digits.length===11?'+55'+digits:'+'+digits;const {error}=await sb.auth.signInWithPassword({phone,password:loginForm.elements.password.value});if(error)throw error;await verifyAdmin();}catch(err){$('#admin-login-error').textContent=err.message||'Não foi possível entrar.';}finally{b.disabled=false;}});
$('#admin-logout').addEventListener('click',signOut);$('#denied-logout').addEventListener('click',signOut);
sb.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){currentAdmin=null;showLogin();}else if(event==='SIGNED_IN'&&session){setTimeout(()=>verifyAdmin().catch(e=>showLogin(e.message)),0);}});
$$('.admin-tabs button').forEach(btn=>btn.addEventListener('click',()=>{$$('.admin-tabs button').forEach(x=>x.classList.toggle('active',x===btn));$$('.admin-tab-panel').forEach(p=>p.hidden=p.id!=='tab-'+btn.dataset.tab);}));
$('.admin-tabs button[data-tab="operations"]').addEventListener('click',()=>loadOperations().catch(e=>feedback(e.message,true)));
async function loadAll(){await Promise.all([loadProducts(),loadGroups()]);if(['super_admin','admin'].includes(currentAdmin?.role))await loadSuperAdminData();}
async function loadProducts(){
 const [{data:p,error:pe},{data:v,error:ve}]=await Promise.all([sb.from('products').select('*').order('name'),sb.from('product_variants').select('*').order('sort_order').order('name')]);
 if(pe)throw pe;if(ve)throw ve;products=p||[];variants=v||[];renderProducts();renderVariantOptions();renderVariantList();renderGroupVariantOptions();
}
async function loadGroups(){
 const {data,error}=await sb.from('collective_groups').select('*').order('created_at',{ascending:false});if(error)throw error;groups=data||[];renderGroups();renderGroupOptions();await loadGroupItems();
}

async function loadSuperAdminData(){
 const {data:profiles,error}=await sb.from('profiles').select('id,full_name,phone,role,referral_code').order('full_name');
 if(error)throw error;
 const all=profiles||[];
 regionalAdmins=all.filter(p=>p.role==='regional_admin');
 const candidates=all.filter(p=>p.role==='participant');
 const select=$('#regional-admin-form select[name="user_id"]');
 select.innerHTML='<option value="">Selecione uma conta participante</option>'+candidates.map(p=>'<option value="'+p.id+'">'+esc(p.full_name||'Sem nome')+' · '+esc(p.phone||'')+'</option>').join('');
 const groupSelect=$('#group-form select[name="admin_id"]');
 if(groupSelect)groupSelect.innerHTML='<option value="">Sem responsável</option>'+regionalAdmins.map(p=>'<option value="'+p.id+'">'+esc(p.full_name)+' · '+esc(p.referral_code||'')+'</option>').join('');\n renderGroups();
 $('#regional-admin-list').innerHTML=regionalAdmins.length?'<table class="admin-table"><thead><tr><th>Administrador</th><th>Telefone</th><th>Código</th><th>Convite</th></tr></thead><tbody>'+regionalAdmins.map(p=>{const u=new URL('./cliente.html',location.href);u.searchParams.set('ref',p.referral_code||'');return '<tr><td><strong>'+esc(p.full_name||'—')+'</strong></td><td>'+esc(formatBrazilPhone(p.phone||''))+'</td><td>'+esc(p.referral_code||'—')+'</td><td><button class="admin-small-btn" type="button" data-copy-region="'+esc(u.href)+'">Copiar link</button></td></tr>';}).join('')+'</tbody></table>':'<p class="admin-empty">Nenhum administrador regional cadastrado.</p>';
 $('[data-copy-region]').forEach(b=>b.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(b.dataset.copyRegion);feedback('Link regional copiado.');}catch(e){feedback('Não foi possível copiar o link automaticamente.',true);}}));
 const [partsResult,payResult]=await Promise.all([sb.from('participations').select('id,group_id,status'),sb.from('payments').select('participation_id,status,amount')]);
 if(partsResult.error)throw partsResult.error;if(payResult.error)throw payResult.error;
 const parts=partsResult.data||[],payments=payResult.data||[],paid=new Set(payments.filter(p=>p.status==='confirmed').map(p=>p.participation_id));
 const active=parts.filter(p=>p.status==='active'),totalPaid=payments.filter(p=>p.status==='confirmed').reduce((n,p)=>n+Number(p.amount||0),0);
 const htmlStats='<div class="group-progress-overview"><div><small>Administradores regionais</small><strong>'+regionalAdmins.length+'</strong></div><div><small>Grupos cadastrados</small><strong>'+groups.length+'</strong></div><div><small>Participações ativas</small><strong>'+active.length+'</strong></div><div class="is-confirmed"><small>Pagamentos confirmados</small><strong>'+paid.size+'</strong></div><div class="is-pending"><small>Pagamentos pendentes</small><strong>'+payments.filter(p=>['pending','awaiting_instructions','under_review'].includes(p.status)).length+'</strong></div><div><small>Valor confirmado</small><strong>'+money(totalPaid)+'</strong></div></div>';
 const byAdmin=regionalAdmins.map(a=>{const owned=groups.filter(g=>g.admin_id===a.id),ids=new Set(owned.map(g=>g.id)),rp=parts.filter(p=>ids.has(p.group_id)),rpay=payments.filter(p=>rp.some(x=>x.id===p.participation_id));return '<tr><td><strong>'+esc(a.full_name||'—')+'</strong><div class="admin-muted">'+esc(a.referral_code||'')+'</div></td><td>'+owned.length+'</td><td>'+rp.length+'</td><td>'+rpay.filter(p=>p.status==='confirmed').length+'</td><td>'+money(rpay.filter(p=>p.status==='confirmed').reduce((n,p)=>n+Number(p.amount||0),0))+'</td></tr>';}).join('');
 $('#super-overview').innerHTML=htmlStats+'<h3 class="admin-subheading">Desempenho por região</h3>'+(byAdmin?'<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Administrador</th><th>Grupos</th><th>Participações</th><th>Pagos</th><th>Valor confirmado</th></tr></thead><tbody>'+byAdmin+'</tbody></table></div>':'<p class="admin-empty">Cadastre administradores regionais para acompanhar resultados por região.</p>');
}
$('#regional-admin-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,b=$('button[type="submit"]',f);b.disabled=true;try{const {error}=await sb.rpc('create_regional_admin',{p_user_id:f.elements.user_id.value,p_full_name:f.elements.full_name.value.trim(),p_referral_code:f.elements.referral_code.value.trim().toLowerCase()});if(error)throw error;f.reset();await loadSuperAdminData();await loadGroups();feedback('Administrador regional salvo com sucesso.');}catch(err){feedback(err.message,true);}finally{b.disabled=false;}});
$('#refresh-super-dashboard').addEventListener('click',()=>loadSuperAdminData().then(()=>feedback('Visão geral atualizada.')).catch(e=>feedback(e.message,true)));
\nfunction renderProducts(){
 $('#product-count').textContent=products.length+' produtos';
 const q=$('#product-search').value.toLowerCase();
 const rows=products.filter(p=>(p.name+' '+(p.category||'')).toLowerCase().includes(q)).map(p=>'<tr><td><strong>'+esc(p.name)+'</strong><div class="admin-muted">'+esc(p.slug)+'</div></td><td>'+esc(p.category||'—')+'</td><td>'+variants.filter(v=>v.product_id===p.id).length+'</td><td><span class="admin-pill '+(p.is_active?'open':'inactive')+'">'+(p.is_active?'ATIVO':'INATIVO')+'</span></td><td><div class="admin-actions"><button class="admin-small-btn" data-edit-product="'+p.id+'">Editar</button><button class="admin-small-btn" data-toggle-product="'+p.id+'">'+(p.is_active?'Desativar':'Ativar')+'</button></div></td></tr>').join('');
 $('#product-list').innerHTML=rows?'<table class="admin-table"><thead><tr><th>Produto</th><th>Categoria</th><th>Apresentações</th><th>Status</th><th>Ações</th></tr></thead><tbody>'+rows+'</tbody></table>':'<p class="admin-empty">Nenhum produto cadastrado.</p>';
 $('#product-list').querySelectorAll('[data-edit-product]').forEach(b=>b.addEventListener('click',()=>editProduct(b.dataset.editProduct)));
 $('#product-list').querySelectorAll('[data-toggle-product]').forEach(b=>b.addEventListener('click',()=>toggleProduct(b.dataset.toggleProduct)));
}
function resetProduct(){const f=$('#product-form');f.reset();f.elements.id.value='';$('#product-form-title').textContent='Adicionar produto';}
function editProduct(id){const p=products.find(x=>x.id===id);if(!p)return;const f=$('#product-form');f.elements.id.value=p.id;f.elements.name.value=p.name;f.elements.category.value=p.category||'';f.elements.description.value=p.description||'';f.elements.image_url.value=p.image_url||'';$('#product-form-title').textContent='Editar produto';openModal('product-modal');}
$('#open-product-modal').addEventListener('click',()=>{resetProduct();openModal('product-modal');});
$('#product-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,b=$('button[type="submit"]',f);b.disabled=true;try{const id=f.elements.id.value,name=f.elements.name.value.trim();const payload={name,slug:slugify(name),category:f.elements.category.value.trim()||null,description:f.elements.description.value.trim(),image_url:f.elements.image_url.value.trim()||null};const q=id?sb.from('products').update(payload).eq('id',id):sb.from('products').insert(payload);const {error}=await q;if(error)throw error;resetProduct();closeModal('product-modal');await loadProducts();feedback('Produto salvo com sucesso.');}catch(err){feedback(err.message,true);}finally{b.disabled=false;}}
);async function toggleProduct(id){const p=products.find(x=>x.id===id);if(!p)return;if(!confirm((p.is_active?'Desativar':'Ativar')+' o produto '+p.name+'?'))return;const {error}=await sb.from('products').update({is_active:!p.is_active}).eq('id',id);if(error)return feedback(error.message,true);await loadProducts();feedback('Status do produto atualizado.');}
function renderVariantOptions(){const s=$('#variant-form select[name="product_id"]'),old=s.value;s.innerHTML='<option value="">Selecione um produto</option>'+products.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('');if(products.some(p=>p.id===old))s.value=old;const f=$('#variant-product-filter'),v=f.value;f.innerHTML='<option value="">Todos os produtos</option>'+products.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('');if(products.some(p=>p.id===v))f.value=v;}
function presentationName(value,unit){return value!==''&&unit?String(Number(value))+' '+unit.toUpperCase():'';}
function updatePresentationName(){const f=$('#variant-form');f.elements.name.value=presentationName(f.elements.quantity_value.value,f.elements.quantity_unit.value);}
function resetVariant(){const f=$('#variant-form');f.reset();f.elements.id.value='';f.elements.quantity_unit.value='mg';f.elements.name.value='';$('#variant-form-title').textContent='Nova apresentação';}
function editVariant(id){const v=variants.find(x=>x.id===id);if(!v)return;const f=$('#variant-form');f.elements.id.value=v.id;f.elements.product_id.value=v.product_id;f.elements.quantity_value.value=v.quantity_value??'';f.elements.quantity_unit.value=(v.quantity_unit||'mg').toLowerCase();f.elements.name.value=v.name;f.elements.price.value=v.price;$('#variant-form-title').textContent='Editar apresentação';openModal('variant-modal');}
$('#open-variant-modal').addEventListener('click',()=>{resetVariant();const pid=$('#variant-product-filter').value;if(pid)$('#variant-form').elements.product_id.value=pid;openModal('variant-modal');});
$('#variant-form').elements.quantity_value.addEventListener('input',updatePresentationName);$('#variant-form').elements.quantity_unit.addEventListener('change',updatePresentationName);
function renderVariantList(){const pid=$('#variant-product-filter').value,list=variants.filter(v=>!pid||v.product_id===pid);$('#variant-list').innerHTML=list.length?'<table class="admin-table"><thead><tr><th>Produto</th><th>Apresentação</th><th>Preço</th><th>Status</th><th>Ações</th></tr></thead><tbody>'+list.map(v=>{const p=products.find(x=>x.id===v.product_id);return '<tr><td>'+esc(p?.name||'—')+'</td><td><strong>'+esc(v.name)+'</strong></td><td>'+money(v.price)+'</td><td><span class="admin-pill '+(v.is_active?'open':'inactive')+'">'+(v.is_active?'ATIVA':'INATIVA')+'</span></td><td><div class="admin-actions"><button class="admin-small-btn" data-edit-variant="'+v.id+'">Editar</button><button class="admin-small-btn" data-toggle-variant="'+v.id+'">'+(v.is_active?'Desativar':'Ativar')+'</button></div></td></tr>';}).join('')+'</tbody></table>':'<p class="admin-empty">Nenhuma apresentação cadastrada.</p>';$('#variant-list').querySelectorAll('[data-edit-variant]').forEach(b=>b.addEventListener('click',()=>editVariant(b.dataset.editVariant)));$('#variant-list').querySelectorAll('[data-toggle-variant]').forEach(b=>b.addEventListener('click',async()=>{const v=variants.find(x=>x.id===b.dataset.toggleVariant);const {error}=await sb.from('product_variants').update({is_active:!v.is_active}).eq('id',v.id);if(error)return feedback(error.message,true);await loadProducts();feedback('Apresentação atualizada.');}));}
$('#variant-product-filter').addEventListener('change',renderVariantList);
$('#variant-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,b=$('button[type="submit"]',f);b.disabled=true;try{const value=f.elements.quantity_value.value,unit=f.elements.quantity_unit.value,payload={product_id:f.elements.product_id.value,name:presentationName(value,unit),quantity_value:Number(value),quantity_unit:unit,price:Number(f.elements.price.value)},id=f.elements.id.value,q=id?sb.from('product_variants').update(payload).eq('id',id):sb.from('product_variants').insert(payload);const {error}=await q;if(error)throw error;resetVariant();closeModal('variant-modal');await loadProducts();feedback('Apresentação salva com sucesso.');}catch(err){feedback(err.message,true);}finally{b.disabled=false;}});
function renderGroupOptions(){const fs=$('#group-item-form select[name="group_id"]'),filter=$('#group-items-filter'),old=filter.value,opts=groups.map(g=>'<option value="'+g.id+'">'+esc(g.name)+' · '+esc(g.code)+'</option>').join('');fs.innerHTML='<option value="">Selecione um grupo</option>'+opts;filter.innerHTML='<option value="">Selecione um grupo</option>'+opts;if(groups.some(g=>g.id===old))filter.value=old;else if(groups.length)filter.value=groups[0].id;fs.value=filter.value;}
function renderGroupVariantOptions(){
 const s=$('#group-variant-select'),groupId=$('#group-item-form').elements.group_id.value;
 const already=new Set(groupItems.filter(x=>x.group_id===groupId).map(x=>x.product_variant_id));
 const available=variants.filter(v=>v.is_active&&!already.has(v.id)&&products.some(p=>p.id===v.product_id&&p.is_active));
 s.innerHTML=available.map(v=>{const p=products.find(x=>x.id===v.product_id);return '<option value="'+v.id+'">'+esc(p.name)+' · '+esc(v.name)+' · preço padrão '+money(v.price)+'</option>';}).join('');
 renderSelectedGroupPrices();
}
function renderSelectedGroupPrices(){
 const s=$('#group-variant-select'),selected=[...s.selectedOptions].map(o=>variants.find(v=>v.id===o.value)).filter(Boolean),box=$('#group-item-prices');
 box.innerHTML=selected.length?selected.map(v=>{const p=products.find(x=>x.id===v.product_id);return '<div class="admin-selected-price-row"><div><strong>'+esc(p?.name||'')+' · '+esc(v.name)+'</strong><small>Preço padrão: '+money(v.price)+'</small></div><label>Preço neste grupo (R$)<input type="number" min="0" step="0.01" data-variant-price="'+v.id+'" placeholder="'+Number(v.price).toFixed(2)+'" aria-label="Preço para '+esc(v.name)+'"></label></div>';}).join(''):'<p class="admin-empty">Selecione uma ou mais apresentações acima.</p>';
}
$('#group-variant-select').addEventListener('change',renderSelectedGroupPrices);
$('#select-all-group-variants').addEventListener('click',()=>{const s=$('#group-variant-select');[...s.options].forEach(o=>o.selected=true);renderSelectedGroupPrices();});

function statusLabel(s){return ({open:'ABERTO',closed:'ENCERRADO',processing:'EM PROCESSAMENTO',completed:'CONCLUÍDO',canceled:'CANCELADO'})[s]||s.toUpperCase();}
function renderGroups(){ $('#group-count').textContent=groups.length+' grupos';const rows=groups.map(g=>'<tr><td><strong>'+esc(g.name)+'</strong><div class="admin-muted">'+esc(g.code)+' · '+esc(g.slug)+'</div></td><td>'+ (currentAdmin&&['super_admin','admin'].includes(currentAdmin.role)?esc(regionalAdmins.find(a=>a.id===g.admin_id)?.full_name||'Sem responsável'):'')+'</td><td>'+ (g.ends_at?new Date(g.ends_at).toLocaleString('pt-BR'):'—')+'</td><td><span class="admin-pill '+g.status+'">'+statusLabel(g.status)+'</span></td><td><div class="admin-actions"><button class="admin-small-btn" data-edit-group="'+g.id+'">Editar</button>'+(g.status==='open'?'<button class="admin-small-btn danger" data-close-group="'+g.id+'">Encerrar</button>':'')+'</div></td></tr>').join('');$('#group-list').innerHTML=rows?'<table class="admin-table"><thead><tr><th>Grupo</th><th>Responsável</th><th>Encerramento</th><th>Status</th><th>Ações</th></tr></thead><tbody>'+rows+'</tbody></table>':'<p class="admin-empty">Nenhum grupo cadastrado.</p>';
 $('#group-list').querySelectorAll('[data-edit-group]').forEach(b=>b.addEventListener('click',()=>editGroup(b.dataset.editGroup)));
 $('#group-list').querySelectorAll('[data-close-group]').forEach(b=>b.addEventListener('click',()=>transitionGroup(b.dataset.closeGroup,'closed')));
}
function resetGroup(){const f=$('#group-form');f.reset();f.elements.id.value='';if(f.elements.admin_id)f.elements.admin_id.value='';f.elements.status.value='open';f.elements.slug.value='';$('#group-form-title').textContent='Criar grupo';}
$('#group-form').elements.name.addEventListener('input',e=>{$('#group-form').elements.slug.value=slugify(e.target.value);});
function editGroup(id){const g=groups.find(x=>x.id===id);if(!g)return;const f=$('#group-form');f.elements.id.value=g.id;f.elements.name.value=g.name;f.elements.code.value=g.code;f.elements.slug.value=slugify(g.name);f.elements.status.value=g.status;f.elements.starts_at.value=dateInput(g.starts_at);f.elements.ends_at.value=dateInput(g.ends_at);f.elements.description.value=g.description||'';if(f.elements.admin_id)f.elements.admin_id.value=g.admin_id||'';$('#group-form-title').textContent='Editar grupo';openModal('group-modal');}
$('#open-group-modal').addEventListener('click',()=>{resetGroup();openModal('group-modal');});
$('#group-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,b=$('button[type="submit"]',f);b.disabled=true;try{const id=f.elements.id.value,status=f.elements.status.value,payload={name:f.elements.name.value.trim(),code:f.elements.code.value.trim(),slug:slugify(f.elements.name.value),description:f.elements.description.value.trim(),starts_at:f.elements.starts_at.value?new Date(f.elements.starts_at.value).toISOString():null,ends_at:f.elements.ends_at.value?new Date(f.elements.ends_at.value).toISOString():null};if(['super_admin','admin'].includes(currentAdmin?.role))payload.admin_id=f.elements.admin_id.value||null;if(payload.starts_at&&payload.ends_at&&payload.ends_at<payload.starts_at)throw new Error('O encerramento deve ser posterior ao início.');if(id){const current=groups.find(g=>g.id===id);if(!current)throw new Error('Grupo não encontrado. Atualize a página e tente novamente.');if(current.status!==status){if(!confirm('Confirma alterar o status do grupo de '+statusLabel(current.status)+' para '+statusLabel(status)+'?'))return;const {error:transitionError}=await sb.rpc('admin_transition_group',{p_group_id:id,p_new_status:status});if(transitionError)throw transitionError;}const {error}=await sb.from('collective_groups').update(payload).eq('id',id);if(error)throw error;}else{payload.status=status;const {error}=await sb.from('collective_groups').insert(payload);if(error)throw error;}resetGroup();closeModal('group-modal');await loadGroups();feedback('Grupo salvo com sucesso.');}catch(err){feedback(err.message,true);}finally{b.disabled=false;}});
async function transitionGroup(id,status){const current=groups.find(g=>g.id===id);if(!confirm('Confirma alterar o status do grupo'+(current?' "'+current.name+'"':'')+' para '+statusLabel(status)+'?'))return;const {error}=await sb.rpc('admin_transition_group',{p_group_id:id,p_new_status:status});if(error)return feedback(error.message,true);await loadGroups();feedback('Status do grupo atualizado.');}
$('#group-items-filter').addEventListener('change',()=>{$('#group-item-form').elements.group_id.value=$('#group-items-filter').value;loadGroupItems();});
$('#open-group-item-modal').addEventListener('click',async()=>{const id=$('#group-items-filter').value;if(!id)return feedback('Selecione um grupo primeiro.',true);const f=$('#group-item-form');f.reset();f.elements.group_id.value=id;const {data,error}=await sb.from('group_items').select('*').eq('group_id',id);if(error)return feedback(error.message,true);groupItems=data||[];renderGroupVariantOptions();openModal('group-item-modal');});
$('#group-item-form').elements.group_id.addEventListener('change',async()=>{const id=$('#group-item-form').elements.group_id.value;const {data,error}=await sb.from('group_items').select('*').eq('group_id',id);if(error)return feedback(error.message,true);groupItems=data||[];renderGroupVariantOptions();});
async function loadGroupItems(){
 const groupId=$('#group-items-filter').value;
 if(!groupId){$('#group-item-list').innerHTML='<p class="admin-empty">Selecione um grupo para consultar os itens.</p>';$('#group-progress-content').innerHTML='<p class="admin-empty">Selecione um grupo para consultar o andamento.</p>';return;}
 const {data,error}=await sb.from('group_items').select('*').eq('group_id',groupId).order('sort_order');
 if(error){feedback(error.message,true);return;}
 groupItems=data||[];
 $('#group-item-list').innerHTML=groupItems.length?'<table class="admin-table"><thead><tr><th>Produto</th><th>Apresentação</th><th>Preço no grupo</th><th>Disponibilidade</th><th>Ação</th></tr></thead><tbody>'+groupItems.map(i=>'<tr><td>'+esc(i.product_name_snapshot)+'</td><td>'+esc(i.variant_name_snapshot)+'</td><td>'+money(i.unit_price)+'</td><td><span class="admin-pill '+(i.is_available?'open':'inactive')+'">'+(i.is_available?'DISPONÍVEL':'INDISPONÍVEL')+'</span></td><td><button class="admin-small-btn" data-toggle-group-item="'+i.id+'">'+(i.is_available?'Desativar':'Ativar')+'</button></td></tr>').join('')+'</tbody></table>':'<p class="admin-empty">Este grupo ainda não possui apresentações.</p>';
 $('#group-item-list').querySelectorAll('[data-toggle-group-item]').forEach(b=>b.addEventListener('click',async()=>{const i=groupItems.find(x=>x.id===b.dataset.toggleGroupItem),{error}=await sb.from('group_items').update({is_available:!i.is_available}).eq('id',i.id);if(error)return feedback(error.message,true);await loadGroupItems();feedback('Disponibilidade atualizada.');}));
 await loadGroupProgress(groupId);
}
async function loadGroupProgress(groupId){
 const box=$('#group-progress-content');
 box.innerHTML='<p class="admin-empty">Calculando quantidades confirmadas...</p>';
 const {data:parts,error:partError}=await sb.from('participations').select('id').eq('group_id',groupId).eq('status','active');
 if(partError){box.innerHTML='<p class="admin-empty">Não foi possível carregar as participações: '+esc(partError.message)+'</p>';return;}
 const ids=(parts||[]).map(p=>p.id);
 if(!ids.length){box.innerHTML='<div class="group-progress-overview"><div><small>Participações ativas</small><strong>0</strong></div><div><small>Pagamentos confirmados</small><strong>0</strong></div><div><small>Aguardando confirmação</small><strong>0</strong></div></div>'+renderGroupProgressTable(groupItems,{},{});return;}
 const [lineResult,paymentResult]=await Promise.all([
  sb.from('participation_items').select('participation_id,group_item_id,quantity').in('participation_id',ids),
  sb.from('payments').select('participation_id,status,created_at').in('participation_id',ids).order('created_at',{ascending:false})
 ]);
 if(lineResult.error||paymentResult.error){const err=lineResult.error||paymentResult.error;box.innerHTML='<p class="admin-empty">Não foi possível calcular o andamento: '+esc(err.message)+'</p>';return;}
 const paymentByPart={};
 (paymentResult.data||[]).forEach(p=>{if(!paymentByPart[p.participation_id])paymentByPart[p.participation_id]=p.status;});
 const totals={confirmed:0,pending:0,other:0},counts={confirmed:0,pending:0,other:0};
 ids.forEach(id=>{const status=paymentByPart[id]||'missing';const bucket=status==='confirmed'?'confirmed':(['pending','awaiting_instructions','under_review','missing'].includes(status)?'pending':'other');counts[bucket]++;});
 (lineResult.data||[]).forEach(line=>{const status=paymentByPart[line.participation_id]||'missing';const bucket=status==='confirmed'?'confirmed':(['pending','awaiting_instructions','under_review','missing'].includes(status)?'pending':'other');totals[bucket]+=Number(line.quantity||0);});
 const all=totals.confirmed+totals.pending+totals.other,percent=all?Math.round(totals.confirmed/all*100):0;
 box.innerHTML='<div class="group-progress-overview"><div><small>Participações ativas</small><strong>'+ids.length+'</strong></div><div class="is-confirmed"><small>Participações pagas</small><strong>'+counts.confirmed+'</strong></div><div class="is-pending"><small>Aguardando pagamento</small><strong>'+counts.pending+'</strong></div><div class="is-other"><small>Recusadas / estornadas</small><strong>'+counts.other+'</strong></div></div><div class="group-progress-total"><div class="group-progress-total-head"><span>Itens confirmados</span><strong>'+totals.confirmed+' de '+all+' unidades · '+percent+'%</strong></div><div class="group-progress-track"><span style="width:'+percent+'%"></span></div><small>O percentual representa a quantidade de unidades com pagamento confirmado em relação a todas as unidades selecionadas nas participações ativas.</small></div>'+renderGroupProgressTable(groupItems,totalsByItem(lineResult.data||[],paymentByPart),{});
}
function totalsByItem(lines,paymentByPart){
 const map={};
 lines.forEach(line=>{const status=paymentByPart[line.participation_id]||'missing',bucket=status==='confirmed'?'confirmed':(['pending','awaiting_instructions','under_review','missing'].includes(status)?'pending':'other');if(!map[line.group_item_id])map[line.group_item_id]={confirmed:0,pending:0,other:0};map[line.group_item_id][bucket]+=Number(line.quantity||0);});
 return map;
}
function renderGroupProgressTable(items,byItem){
 if(!items.length)return '<p class="admin-empty">Adicione apresentações ao grupo para acompanhar as quantidades.</p>';
 return '<div class="admin-table-wrap"><table class="admin-table group-progress-table"><thead><tr><th>Produto</th><th>Apresentação</th><th>Pagos / confirmados</th><th>Aguardando</th><th>Recusados / estornados</th><th>Total solicitado</th></tr></thead><tbody>'+items.map(i=>{const n=byItem[i.id]||{confirmed:0,pending:0,other:0},total=n.confirmed+n.pending+n.other;return '<tr><td><strong>'+esc(i.product_name_snapshot)+'</strong></td><td>'+esc(i.variant_name_snapshot)+'</td><td><span class="admin-progress-number confirmed">'+n.confirmed+'</span></td><td><span class="admin-progress-number pending">'+n.pending+'</span></td><td><span class="admin-progress-number other">'+n.other+'</span></td><td><strong>'+total+'</strong></td></tr>';}).join('')+'</tbody></table></div>';
}
$('#refresh-group-progress').addEventListener('click',()=>loadGroupItems().then(()=>feedback('Resumo do grupo atualizado.')).catch(e=>feedback(e.message,true)));
$('#group-item-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,b=$('button[type="submit"]',f);b.disabled=true;try{const groupId=f.elements.group_id.value,ids=[...$('#group-variant-select').selectedOptions].map(o=>o.value);if(!ids.length)throw new Error('Selecione pelo menos uma apresentação.');const prices=new Map([...$('#group-item-prices').querySelectorAll('[data-variant-price]')].map(input=>[input.dataset.variantPrice,input.value.trim()]));const existing=new Set(groupItems.filter(x=>x.group_id===groupId).map(x=>x.product_variant_id));const payload=ids.filter(id=>!existing.has(id)).map(id=>{const v=variants.find(x=>x.id===id),p=products.find(x=>x.id===v?.product_id);if(!v||!p)throw new Error('Uma das apresentações selecionadas não foi encontrada.');const custom=prices.get(id);return {group_id:groupId,product_id:p.id,product_variant_id:v.id,product_name_snapshot:p.name,variant_name_snapshot:v.name,unit_price:custom===''||custom===undefined?Number(v.price):Number(custom)};});if(!payload.length)throw new Error('Todas as apresentações selecionadas já fazem parte deste grupo.');if(payload.some(x=>!Number.isFinite(x.unit_price)||x.unit_price<0))throw new Error('Verifique os preços informados.');const {error}=await sb.from('group_items').insert(payload);if(error)throw error;f.reset();closeModal('group-item-modal');$('#group-items-filter').value=groupId;await loadGroupItems();feedback(payload.length+' apresentação(ões) adicionada(s) ao grupo.');}catch(err){feedback(err.message,true);}finally{b.disabled=false;}});
$('#product-search').addEventListener('input',renderProducts);
verifyAdmin().catch(err=>{console.error(err);showLogin(err.message||'Não foi possível validar a sessão.');});

/* Participations and payments */
let adminParticipations=[], participationProfiles={}, participationGroups={}, participationLines={}, participationPayments={};
let activeParticipation=null, activePayment=null, editableGroupItems=[];
const participationStatusLabel=s=>({active:'ATIVA',canceled:'CANCELADA'})[s]||String(s||'—').toUpperCase();
const paymentStatusLabel=s=>({pending:'PENDENTE',awaiting_instructions:'AGUARDANDO INSTRUÇÕES',under_review:'EM ANÁLISE',confirmed:'CONFIRMADO',rejected:'RECUSADO',refunded:'ESTORNADO'})[s]||'SEM PAGAMENTO';
const dateTime=v=>v?new Date(v).toLocaleString('pt-BR'):'—';
function totalParticipation(p){return (participationLines[p.id]||[]).reduce((sum,x)=>sum+Number(x.unit_price_snapshot||0)*Number(x.quantity||0),0);}
async function loadOperations(){
 $('#participation-list').innerHTML='<p class="admin-empty">Carregando participações...</p>';
 const {data:ps,error:pe}=await sb.from('participations').select('*').order('created_at',{ascending:false});
 if(pe)throw pe;
 adminParticipations=ps||[];
 const userIds=[...new Set(adminParticipations.map(p=>p.user_id))],groupIds=[...new Set(adminParticipations.map(p=>p.group_id))],partIds=adminParticipations.map(p=>p.id);
 const [pr,gr,li,pa]=await Promise.all([
   userIds.length?sb.from('profiles').select('id,full_name,phone').in('id',userIds):Promise.resolve({data:[],error:null}),
   groupIds.length?sb.from('collective_groups').select('id,name,code,status').in('id',groupIds):Promise.resolve({data:[],error:null}),
   partIds.length?sb.from('participation_items').select('*').in('participation_id',partIds).order('created_at'):Promise.resolve({data:[],error:null}),
   partIds.length?sb.from('payments').select('*').in('participation_id',partIds):Promise.resolve({data:[],error:null})
 ]);
 for(const x of [pr,gr,li,pa])if(x.error)throw x.error;
 participationProfiles=Object.fromEntries((pr.data||[]).map(x=>[x.id,x]));
 participationGroups=Object.fromEntries((gr.data||[]).map(x=>[x.id,x]));
 participationLines={};(li.data||[]).forEach(x=>(participationLines[x.participation_id]??=[]).push(x));
 participationPayments=Object.fromEntries((pa.data||[]).map(x=>[x.participation_id,x]));
 const filter=$('#participation-group-filter'),old=filter.value;
 filter.innerHTML='<option value="">Todos os grupos</option>'+groups.map(g=>'<option value="'+g.id+'">'+esc(g.name)+' · '+esc(g.code)+'</option>').join('');
 if(groups.some(g=>g.id===old))filter.value=old;
 renderParticipations();
}
function renderParticipations(){
 const q=$('#participation-search').value.trim().toLowerCase(),gid=$('#participation-group-filter').value,ps=$('#participation-status-filter').value,pay=$('#payment-status-filter').value;
 const list=adminParticipations.filter(p=>{
  const profile=participationProfiles[p.user_id]||{},group=participationGroups[p.group_id]||{},payment=participationPayments[p.id];
  const text=[profile.full_name,profile.phone,group.name,group.code,p.id].join(' ').toLowerCase();
  return (!q||text.includes(q))&&(!gid||p.group_id===gid)&&(!ps||p.status===ps)&&(!pay||(pay==='missing'?!payment:payment?.status===pay));
 });
 $('#participation-count').textContent=list.length+' de '+adminParticipations.length+' participações';
 $('#participation-list').innerHTML=list.length?'<table class="admin-table admin-operations-table"><thead><tr><th>Participante</th><th>Grupo</th><th>Itens</th><th>Total</th><th>Participação</th><th>Pagamento</th><th>Ações</th></tr></thead><tbody>'+list.map(p=>{
  const profile=participationProfiles[p.user_id]||{},group=participationGroups[p.group_id]||{},payment=participationPayments[p.id],lines=participationLines[p.id]||[];
  return '<tr><td><strong>'+esc(profile.full_name||'Sem nome')+'</strong><div class="admin-muted">'+esc(formatBrazilPhone(profile.phone||''))+'</div></td><td>'+esc(group.name||'—')+'<div class="admin-muted">'+esc(group.code||'')+'</div></td><td>'+lines.length+' item(ns)</td><td><strong>'+money(payment?.amount??totalParticipation(p))+'</strong></td><td><span class="admin-pill '+(p.status==='active'?'open':'inactive')+'">'+participationStatusLabel(p.status)+'</span></td><td><span class="admin-pill payment-'+(payment?.status||'missing')+'">'+paymentStatusLabel(payment?.status)+'</span></td><td><div class="admin-actions"><button class="admin-small-btn" data-part-detail="'+p.id+'">Detalhes</button><button class="admin-small-btn" data-part-edit="'+p.id+'" '+(p.status!=='active'||['confirmed','refunded'].includes(payment?.status)?'disabled':'')+'>Editar itens</button><button class="admin-small-btn" data-payment-edit="'+p.id+'" '+(!payment?'disabled':'')+'>Pagamento</button>'+(payment?'':'<button class="admin-small-btn" data-create-payment="'+p.id+'">Criar pagamento</button>')+'</div></td></tr>';
 }).join('')+'</tbody></table>':'<p class="admin-empty">Nenhuma participação encontrada. As participações criadas pelos clientes aparecerão aqui automaticamente.</p>';
 $$('[data-part-detail]').forEach(b=>b.addEventListener('click',()=>openParticipationDetails(b.dataset.partDetail)));
 $$('[data-part-edit]').forEach(b=>b.addEventListener('click',()=>openParticipationEditor(b.dataset.partEdit)));
 $$('[data-payment-edit]').forEach(b=>b.addEventListener('click',()=>openPaymentEditor(b.dataset.paymentEdit)));
 $$('[data-create-payment]').forEach(b=>b.addEventListener('click',()=>createPayment(b.dataset.createPayment)));
}
$('#participation-search').addEventListener('input',renderParticipations);
$('#participation-group-filter').addEventListener('change',renderParticipations);
$('#participation-status-filter').addEventListener('change',renderParticipations);
$('#payment-status-filter').addEventListener('change',renderParticipations);
$('#refresh-operations').addEventListener('click',()=>loadOperations().then(()=>feedback('Participações e pagamentos atualizados.')).catch(e=>feedback(e.message,true)));
async function createPayment(participationId){
 const p=adminParticipations.find(x=>x.id===participationId);if(!p)return;
 if(!confirm('Criar um pagamento pendente para '+(participationProfiles[p.user_id]?.full_name||'este participante')+' no valor de '+money(totalParticipation(p))+'?'))return;
 const {error}=await sb.from('payments').insert({participation_id:p.id,status:'pending',amount:totalParticipation(p)});
 if(error)return feedback(error.message,true);
 await loadOperations();feedback('Pagamento criado.');
}
async function openParticipationDetails(id){
 const p=adminParticipations.find(x=>x.id===id);if(!p)return;activeParticipation=p;
 const profile=participationProfiles[p.user_id]||{},group=participationGroups[p.group_id]||{},payment=participationPayments[p.id],lines=participationLines[p.id]||[];
 $('#participation-detail-title').textContent='Participação · '+(profile.full_name||'Participante');
 const items=lines.map(x=>'<tr><td>'+esc(x.product_name_snapshot)+'</td><td>'+esc(x.variant_name_snapshot)+'</td><td>'+x.quantity+'</td><td>'+money(x.unit_price_snapshot)+'</td><td>'+money(Number(x.unit_price_snapshot)*Number(x.quantity))+'</td></tr>').join('');
 let historyHtml='<p class="admin-empty">Carregando histórico...</p>';
 $('#participation-detail-content').innerHTML='<div class="admin-detail-grid"><div><small>Participante</small><strong>'+esc(profile.full_name||'—')+'</strong><span>'+esc(profile.phone||'')+'</span></div><div><small>Grupo</small><strong>'+esc(group.name||'—')+'</strong><span>'+esc(group.code||'')+'</span></div><div><small>Criada em</small><strong>'+dateTime(p.created_at)+'</strong></div><div><small>Status</small><strong>'+participationStatusLabel(p.status)+'</strong></div></div><h3 class="admin-subheading">Produtos selecionados</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Produto</th><th>Apresentação</th><th>Qtd.</th><th>Unitário</th><th>Subtotal</th></tr></thead><tbody>'+ (items||'<tr><td colspan="5">Nenhum item registrado.</td></tr>')+'</tbody></table></div><div class="admin-total-row"><span>Total da participação</span><strong>'+money(payment?.amount??totalParticipation(p))+'</strong></div><h3 class="admin-subheading">Pagamento</h3><div class="admin-payment-summary"><span>Status: <b>'+paymentStatusLabel(payment?.status)+'</b></span><span>Forma: <b>'+esc(payment?.payment_method||'Não informada')+'</b></span><span>Referência: <b>'+esc(payment?.reference||'—')+'</b></span><span>Observações: <b>'+esc(payment?.admin_notes||'—')+'</b></span></div><h3 class="admin-subheading">Histórico de alterações</h3><div id="participation-history-list">'+historyHtml+'</div>';
 openModal('participation-detail-modal');
 const {data:hist,error}=await sb.from('participation_history').select('*').eq('participation_id',id).order('created_at',{ascending:false});
 if(error){$('#participation-history-list').innerHTML='<p class="admin-empty">'+esc(error.message)+'</p>';return;}
 $('#participation-history-list').innerHTML=hist?.length?'<div class="admin-history-list">'+hist.map(h=>'<div class="admin-history-entry"><strong>'+esc(h.action.replaceAll('_',' '))+'</strong><time>'+dateTime(h.created_at)+'</time><p>'+esc(h.notes||'Registro de alteração.')+'</p></div>').join('')+'</div>':'<p class="admin-empty">Nenhuma alteração registrada.</p>';
}
async function openParticipationEditor(id){
 const p=adminParticipations.find(x=>x.id===id);if(!p)return;
 const payment=participationPayments[p.id];if(p.status!=='active'||['confirmed','refunded'].includes(payment?.status))return feedback('Esta participação não pode mais ser editada.',true);
 const {data,error}=await sb.from('group_items').select('*').eq('group_id',p.group_id).order('sort_order');
 if(error)return feedback(error.message,true);
 editableGroupItems=data||[];
 const selected=new Map((participationLines[p.id]||[]).map(x=>[x.group_item_id,x.quantity]));
 $('#participation-edit-form').elements.id.value=id;
 $('#participation-edit-items').innerHTML=editableGroupItems.map(i=>'<label class="admin-edit-item"><span><input type="checkbox" name="selected_item" value="'+i.id+'" '+(selected.has(i.id)?'checked':'')+'><span><b>'+esc(i.product_name_snapshot)+' · '+esc(i.variant_name_snapshot)+'</b><small>'+money(i.unit_price)+' por unidade'+(i.is_available?'':' · atualmente indisponível')+'</small></span></span><input type="number" name="quantity_'+i.id+'" min="1" max="1000" step="1" value="'+(selected.get(i.id)||1)+'" aria-label="Quantidade"></label>').join('')||'<p class="admin-empty">Este grupo não possui apresentações cadastradas.</p>';
 $('#participation-edit-form').elements.notes.value='';
 openModal('participation-edit-modal');
}
$('#participation-edit-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,b=$('button[type="submit"]',f);b.disabled=true;
 try{
  const items=Array.from(f.querySelectorAll('[name="selected_item"]:checked')).map(input=>({group_item_id:input.value,quantity:Number(f.elements['quantity_'+input.value].value)}));
  if(!items.length)throw new Error('Selecione pelo menos um item.');
  if(items.some(x=>!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>1000))throw new Error('As quantidades devem ser números inteiros entre 1 e 1000.');
  const {error}=await sb.rpc('admin_update_participation',{p_participation_id:f.elements.id.value,p_items:items,p_notes:f.elements.notes.value.trim()||null});
  if(error)throw error;
  closeModal('participation-edit-modal');await loadOperations();feedback('Participação atualizada e histórico registrado.');
 }catch(err){feedback(err.message,true);}finally{b.disabled=false;}
});
function openPaymentEditor(participationId){
 const p=adminParticipations.find(x=>x.id===participationId),payment=participationPayments[participationId];if(!p||!payment)return;
 activePayment=payment;const f=$('#payment-edit-form');f.elements.id.value=payment.id;f.elements.payment_method.value=payment.payment_method||'';f.elements.reference.value=payment.reference||'';f.elements.admin_notes.value=payment.admin_notes||'';
 $('#payment-current-status').textContent='Status atual: '+paymentStatusLabel(payment.status)+' · Valor: '+money(payment.amount);
 const transitions={pending:['awaiting_instructions','under_review','confirmed','rejected'],awaiting_instructions:['under_review','confirmed','rejected'],under_review:['confirmed','rejected'],rejected:['under_review'],confirmed:['refunded'],refunded:[]};
 $('#payment-transition-actions').innerHTML=(transitions[payment.status]||[]).map(s=>'<button type="button" class="admin-small-btn" data-payment-transition="'+s+'">'+({awaiting_instructions:'Aguardar instruções',under_review:'Marcar em análise',confirmed:'Confirmar pagamento',rejected:'Recusar pagamento',refunded:'Registrar estorno'})[s]+'</button>').join('')||'<span class="admin-muted">Não há transições disponíveis para este status.</span>';
 $$('[data-payment-transition]').forEach(btn=>btn.addEventListener('click',()=>transitionPayment(payment.id,btn.dataset.paymentTransition)));
 openModal('payment-edit-modal');
}
$('#payment-edit-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,b=$('button[type="submit"]',f);b.disabled=true;
 try{const {error}=await sb.from('payments').update({payment_method:f.elements.payment_method.value.trim()||null,reference:f.elements.reference.value.trim()||null,admin_notes:f.elements.admin_notes.value.trim()||null}).eq('id',f.elements.id.value);if(error)throw error;closeModal('payment-edit-modal');await loadOperations();feedback('Dados do pagamento salvos.');}
 catch(err){feedback(err.message,true);}finally{b.disabled=false;}
});
async function transitionPayment(id,status){
 const notes=$('#payment-edit-form').elements.admin_notes.value.trim()||null;
 const label=paymentStatusLabel(status).toLowerCase();
 if(!confirm('Confirma alterar o pagamento para "'+label+'"?'))return;
 const {error}=await sb.rpc('admin_set_payment_status',{p_payment_id:id,p_new_status:status,p_admin_notes:notes});
 if(error)return feedback(error.message,true);
 closeModal('payment-edit-modal');await loadOperations();feedback('Status do pagamento atualizado e registrado no histórico.');
}

})();
