"use strict";
function applicationBindings(a){return [{appId:a.appId,name:a.name,instanceId:a.instanceId,workspaceId:a.workspaceId,presetId:""},...(a.runtimePresets||[]).map(p=>({appId:a.appId,name:a.name+" · "+p.name,instanceId:p.instanceId,workspaceId:p.workspaceId,presetId:p.id,presetName:p.name,enabled:p.enabled}))];}
function applicationForInstance(id){return state.applications.find(a=>applicationBindings(a).some(b=>b.instanceId===id));}
function currentApplication(){
 if(state.view==="application"){
  const match=/^#application\/([^/?]+)/.exec(location.hash);
  if(match)return state.applications.find(a=>a.appId===decodeURIComponent(match[1]));
 }
 return applicationForInstance(instance()?.id);
}
function currentApplicationBinding(){const a=currentApplication();return a?applicationBindings(a).find(b=>b.instanceId===instance()?.id&&(!b.presetId||b.workspaceId===ws()?.id)):null;}
function applicationBindingRoute(a){return "#application/"+encodeURIComponent(a.appId)+(a.presetId?"/preset/"+encodeURIComponent(a.presetId):"");}
function contextTitle(){return instance()?.name||rdText("Agent");}
function sessionInContext(s){return s.workspaceId===ws()?.id;}
function draftKey(){return instance()?.id+":"+ws()?.id+":"+(state.session?.id||"new");}
function stashProductDraft(){if(!state.draftContext||state.view!=="conversation")return;state.drafts.set(state.draftContext,{text:$("#prompt").value,uploads:[...state.uploads],skills:[...state.chosenSkills]});}
function restoreProductDraft(){state.draftContext=draftKey();const d=state.drafts.get(state.draftContext);if(d){$("#prompt").value=d.text;state.uploads=[...d.uploads];state.chosenSkills=[...d.skills];renderAttachments();}}
function updateProductNavigation(){
 const view=state.view,conversation=view==="conversation";
 for(const [id,on] of [["nav-users",view==="users"],["nav-build-center",view==="build-center"],["nav-skills",view==="skill-center"],["nav-assistant",conversation],["nav-applications",["applications","application"].includes(view)],["nav-tasks",view==="tasks"]]){
  const node=$("#"+id);if(!node)continue;node.classList.toggle("selected",on);if(on)node.setAttribute("aria-current","page");else node.removeAttribute("aria-current");
 }
 $("#application-count").textContent=state.applications.length||"";
 $("#nav-skills")?.classList.toggle("hidden",state.identity?.kind!=="administrator");
 $("#page-label").textContent=({"build-center":rdText("构建中心"),"skill-center":window.RunDeskSkillCenter?.label()||rdText("技能"),users:rdText("用户与授权"),tasks:rdText("任务"),applications:rdText("应用接入")})[view]||(conversation?rdText("会话"):contextTitle());
 $("#history-label").textContent=contextTitle();
 $("#settings-button").textContent=rdText("会话设置");$("#settings-button").classList.toggle("hidden",!conversation||!ws()||!instance());
 $("#new-session").classList.toggle("hidden",!conversation);
 $("#back-applications").classList.toggle("hidden",view!=="application");
 $("#back-applications").textContent=rdText("应用 /");
 $("#back-applications").setAttribute("aria-label",rdText("返回应用"));
 const fixed=window.RunDeskInstances?.binding(instance()?.id)?.presetId;
 $("#workspace").disabled=!!fixed;$("#add-workspace").disabled=false;
 for(const q of ["#trace-button","#debug-button","#workspace-name",".breadcrumb-divider",".session-filters","#session-list","#sidebar-toggle"])$(q)?.classList.toggle("hidden",!conversation);
}
function setProductPage(view){
 state.view=view;document.body.dataset.view=view;
 for(const [selector,shown] of [["#tasks-page",view==="tasks"],[".main-row",view==="conversation"],["#applications-page",["applications","application","users"].includes(view)],["#build-center-page",view==="build-center"],["#skill-center-page",view==="skill-center"]])$(selector)?.classList.toggle("hidden",!shown);
 updateProductNavigation();closeConversationSidebar();window.RunDeskLayout?.setView(view);
}
async function refreshApplicationCatalog(){const selection=state.selection;const [a,i,s]=await Promise.all([api("/applications"),api("/instances"),api("/sessions")]);if(selection!==state.selection)return;const id=instance()?.id||"default";state.applications=a;state.instances=i;state.sessions=s;renderInstanceOptions(id);}
async function enterAssistant(){if(window.RunDeskConversations)return RunDeskConversations.open();resetConversation();renderInstanceOptions("default");const wid=localStorage.getItem("rundesk-assistant-workspace");if(state.workspaces.some(w=>w.id===wid))$("#workspace").value=wid;setProductPage("conversation");updateWorkspaceLabel();history.replaceState(null,"","#assistant");const sid=localStorage.getItem("rundesk-session"),last=state.sessions.find(s=>s.id===sid&&s.instanceId==="default"&&s.source?.kind!=="application");if(state.drafts.has(draftKey())){restoreProductDraft();renderStatus();}else if(last)await selectSession(last.id);else await selectFirst();renderSessions();}
async function showApplications(){resetConversation();setProductPage("applications");history.replaceState(null,"","#applications");setLoading($("#applications-page"));await refreshApplicationCatalog();if(state.view==="applications")renderApplications();}
function applicationMark(name){return el("div",{class:"application-mark","aria-hidden":"true"},name.trim().slice(0,1).toUpperCase());}
function applicationLink(a){if(!a.entryUrl)return null;try{const u=new URL(a.entryUrl);if(!["http:","https:"].includes(u.protocol)||u.username||u.password)return null;}catch{return null;}return el("a",{class:"app-open",href:a.entryUrl,target:"_blank",rel:"noopener noreferrer"},rdText("打开应用 ↗"));}
function renderApplications(){
 const grid=el("div",{class:"application-grid"});for(const a of state.applications)grid.append(el("article",{class:"application-card","data-app-id":a.appId},el("div",{class:"app-card-top"},applicationMark(a.name),el("span",{class:"app-state"+(a.activeCount?" busy":"")},a.activeCount?rdFormat("${0} 项运行中",a.activeCount):a.sessionCount?rdText("任务已同步"):rdText("已登记"))),el("h2",{},a.name),el("p",{class:"app-description"},a.description||rdText("在专用应用中操作，在这里查看任务与管理能力。")),el("div",{class:"app-metadata"},rdFormat("${0} 条任务记录",a.sessionCount),el("span",{},a.lastActivity?new Date(a.lastActivity).toLocaleDateString():rdText("等待首次任务"))),el("div",{class:"app-card-actions"},button(rdText("查看任务"),()=>showApplication(a.appId),"primary"),button(rdText("设置"),()=>showApplication(a.appId,"","settings"),"quiet"),applicationLink(a))));
 if(!state.applications.length)grid.append(el("div",{class:"application-empty"},applicationMark("A"),el("h2",{},rdText("把专用应用接进来")),el("p",{},rdText("新闻研究、视频制作等应用接入后，会在这里集中展示。通用助手可直接使用。")),el("p",{class:"help"},rdText("请在新闻研究或视频应用中连接 RunDesk，应用会自动出现在这里。"))));
 $("#applications-page").replaceChildren(el("div",{class:"page-intro"},el("div",{},el("p",{class:"eyebrow"},"YOUR APPLICATIONS"),el("h1",{},rdText("应用接入")),el("p",{},rdText("应用通过已绑定的制作环境提交任务和获取制品。"))),el("div",{class:"actions"},button(rdText("刷新"),showApplications,"quiet"),button(rdText("添加应用"),()=>registerApplicationDialog(null),"primary register-app"))),grid,applicationAdvanced());updateProductNavigation();
}
// Old records can lack an application source. Attribute them only when a
// dedicated environment has a single owner; the native default is shared.
function applicationHistory(a,presetId){
 const bindings=applicationBindings(a);
 return state.sessions.filter(s=>{
  if(s.source?.appId){
   return s.source.appId===a.appId && (!presetId || (s.source.presetId||"__default__")===presetId);
  }
  if(s.instanceId==="default")return false;
  const owners=state.applications.filter(app=>applicationBindings(app).some(b=>b.instanceId===s.instanceId));
  if(owners.length!==1||owners[0].appId!==a.appId)return false;
  return bindings.some(b=>b.instanceId===s.instanceId&&(!presetId||(b.presetId||"__default__")===presetId));
 });
}
function taskRow(s){const b=button("",()=>selectSession(s.id),"application-task");b.append(el("div",{},el("strong",{},s.title),el("small",{},(s.runtimeKind==="kun"?"Kun · ":"Codex · ")+(state.workspaces.find(w=>w.id===s.workspaceId)?.name||rdText("项目"))+" · "+new Date(s.updated||s.created).toLocaleString())),el("span",{class:"badge"},(s.archived?rdText("已归档 · "):"")+(statusLabel[s.status]||s.status)));return b;}
function applicationAdvanced(){
 const assigned=new Set(state.applications.flatMap(a=>applicationBindings(a).map(b=>b.instanceId))),orphan=state.instances.filter(i=>i.id!=="default"&&dailyAgent(i)&&!assigned.has(i.id)&&state.sessions.some(s=>s.instanceId===i.id&&s.source?.kind==="application")),legacy=state.sessions.filter(s=>s.instanceId==="default"&&s.source?.kind==="application");
 const d=el("details",{id:"application-advanced",class:"advanced-applications"},el("summary",{},rdText("接入说明与历史配置")),el("p",{class:"help"},rdText("旧版应用提交带来源的首条任务后自动归类。没有任务或归属有冲突的配置保留在这里，历史数据不会移动。")),el("details",{class:"integration-notes"},el("summary",{},rdText("开发者接入")),el("p",{},rdText("应用调用 POST /api/v1/applications/{appId}/connect 自动注册并获得绑定。管理员在这里优化配置，无须手动创建实例。")),el("a",{href:"/api/v1/openapi.json",target:"_blank",rel:"noopener"},rdText("查看 API 定义"))));
 for(const i of orphan)d.append(el("div",{class:"legacy-application"},el("div",{},el("strong",{},i.name),el("p",{class:"help"},rdFormat("${0} 条历史对话 · 尚未归类",state.sessions.filter(s=>s.instanceId===i.id).length))),button(rdText("查看"),()=>showLegacyApplication(i.id)),button(rdText("登记为应用"),()=>registerApplicationDialog(i.id))));
 if(legacy.length)d.append(el("h3",{},rdText("默认配置中的历史应用任务")),el("p",{class:"help"},rdText("这些任务仍沿用通用助手配置。新应用应使用专用配置。")),...legacy.map(taskRow));
 if(!orphan.length&&!legacy.length)d.append(el("p",{class:"help"},rdText("没有待归类的历史配置。")));return d;
}
function applicationConnection(a){const info={apiBase:location.origin+"/api/v1",appId:a.appId,instanceId:a.instanceId,workspaceId:a.workspaceId||ws()?.id,...(a.presetId?{presetId:a.presetId}:{})};return el("details",{class:"application-connection"},el("summary",{},rdText("接入信息")),el("p",{class:"help"},rdText("旧版任务继续使用这里的固定工作区。支持项目绑定的应用按 projectId 请求独立环境，普通用户无需填写工作区编号。")),el("pre",{},json(info)),button(rdText("复制接入信息"),async()=>{await navigator.clipboard.writeText(json(info));toast(rdText("已复制接入信息"));},"quiet"));}
async function renderApplicationProjects(a,target){
 target.replaceChildren(el("h2",{},rdText("应用项目")),el("p",{class:"help"},rdText("应用创建项目时，RunDesk 自动分配工作区和容器环境。下面只显示技术绑定，用户在应用里操作视频项目。")));
 try{const rows=await api("/applications/"+encodeURIComponent(a.appId)+"/project-environments");const list=el("div",{class:"application-project-list"});
  for(const p of rows){const agent=state.instances.find(i=>i.id===p.instanceId),runtime=(state.environments||[]).find(e=>e.instanceId===p.instanceId&&e.workspaceId===p.workspaceId),count=state.sessions.filter(s=>s.workspaceId===p.workspaceId&&s.source?.projectId===p.projectId).length;
   list.append(el("article",{class:"card application-project-card"},el("h3",{},p.name||p.projectId),el("p",{class:"help"},rdFormat("Agent：${0} · 环境：${1}",agent?.name||p.instanceId,p.presetId||rdText("应用默认环境"))),el("p",{class:"help"},rdFormat("${0} 条任务记录 · 容器${1}",count,runtime?.state||rdText("尚未创建"))),el("details",{},el("summary",{},rdText("项目绑定编号")),el("pre",{},json({projectId:p.projectId,presetId:p.presetId||"",instanceId:p.instanceId,workspaceId:p.workspaceId})))));
  }
  target.append(rows.length?list:el("p",{class:"help"},rdText("暂无应用项目。VideoAPP 创建项目后会显示在这里。")));
 }catch(error){target.append(el("p",{class:"error",role:"status"},error.message));}
}
async function showApplication(id,presetId="",section="tasks"){
 const a=state.applications.find(a=>a.appId===id);if(!a)throw Error(rdText("应用不存在，请刷新列表"));const bindings=applicationBindings(a);if(presetId&&presetId!=="__default__"&&!bindings.some(b=>b.presetId===presetId))throw Error(rdText("制作环境预设不存在，请刷新列表"));const binding=bindings.find(b=>b.presetId===presetId)||bindings[0];resetConversation();const selection=state.selection;renderInstanceOptions(binding.instanceId);const ss=applicationHistory(a,presetId);const wid=binding.workspaceId||ss[0]?.workspaceId||state.workspaces[0]?.id;if(wid)$("#workspace").value=wid;setProductPage("application");updateWorkspaceLabel();history.replaceState(null,"",applicationBindingRoute(binding)+(section==="settings"?"/settings":""));
 $("#applications-page").replaceChildren(el("div",{class:"page-intro application-heading"},el("div",{},applicationMark(a.name),el("h1",{},a.name),el("p",{},a.description||rdText("查看任务和配置应用环境"))),el("div",{class:"actions"},applicationLink(a))),el("section",{class:"application-image-summary",id:"application-image-summary","aria-label":rdText("应用镜像")},rdText("正在读取镜像信息…")),applicationConnection({...a,...binding}),el("div",{class:"task-section-heading"},el("h2",{},rdText("任务记录")),el("span",{class:"muted"},rdFormat("${0} 条",ss.length))),el("div",{class:"application-tasks"},...(ss.length?ss.map(taskRow):[el("div",{class:"application-empty compact"},el("h3",{},rdText("还没有任务")),el("p",{},rdText("从应用发起业务操作后，运行记录会出现在这里。")))])));
 const summary=$("#application-image-summary");if(summary){const agent=state.instances.find(i=>i.id===binding.instanceId);if(agent?.agentRuntime?.kind==="kun")summary.replaceChildren(el("strong",{},rdText("本机 Kun")),el("p",{},agent.agentRuntime.model));else if(binding.presetId)summary.replaceChildren(el("strong",{},binding.presetName),el("p",{},state.instances.find(i=>i.id===binding.instanceId)?.execution?.image||rdText("镜像待配置")));else await RunDeskImages.overview(a,summary);}
 if(selection!==state.selection)return;const page=$("#applications-page"),connection=page.querySelector('.application-connection');
 const config=el('details',{class:'application-config'},el('summary',{},rdText('接入信息与高级操作')));
 config.append(el("div",{class:"actions"},button(rdText("API 凭据"),()=>RunDeskKeys.open(a),"quiet"),button(rdText("编辑应用信息"),()=>registerApplicationDialog(a.instanceId,a),"quiet"),button(rdText("检查运行条件"),()=>RunDeskSetup.open({...a,...binding}),"quiet")));if(summary)config.append(summary);if(connection)config.append(connection);page.append(config);const presetHost=el("div",{class:"application-preset-host"});page.querySelector(".application-heading").after(presetHost);const taskFilter=el("select",{id:"application-preset-filter","aria-label":rdText("任务环境筛选")},el("option",{value:""},rdText("全部制作环境")),el("option",{value:"__default__"},rdText("应用默认环境")),...(a.runtimePresets||[]).map(p=>el("option",{value:p.id},p.name+(p.enabled?"":rdText(" · 已禁用")))));taskFilter.value=presetId;taskFilter.onchange=()=>safe(()=>showApplication(a.appId,taskFilter.value));page.querySelector(".task-section-heading").append(taskFilter);await RunDeskRuntimePresets.render(a,presetHost,binding.presetId||"");if(selection!==state.selection)return;const projectHost=el("section",{class:"application-project-host"});presetHost.after(projectHost);await renderApplicationProjects(a,projectHost);if(selection!==state.selection)return;
 const taskHeading=page.querySelector(".task-section-heading"),taskList=page.querySelector(".application-tasks");
 const projectDetails=el("details",{class:"application-project-details"},el("summary",{},rdText("应用项目（自动管理）")),projectHost);
 const settingsPanel=el("section",{class:"application-settings-panel"+(section==="settings"?"":" hidden")},presetHost,projectDetails,config);
 const tasksPanel=el("section",{class:"application-task-panel"+(section==="settings"?" hidden":"")},taskHeading,taskList);
 const tabs=el("nav",{class:"application-section-tabs","aria-label":rdText("应用页面")},button(rdText("任务记录"),()=>showApplication(a.appId,presetId),"application-section-tab"+(section==="settings"?"":" selected")),button(rdText("应用设置"),()=>showApplication(a.appId,presetId,"settings"),"application-section-tab"+(section==="settings"?" selected":"")));
 page.querySelector(".application-heading").after(tabs,settingsPanel,tasksPanel);
}
async function showLegacyApplication(iid,wid){return RunDeskInstances.legacy(iid,wid);}
async function registerApplicationDialog(iid,existing=null){
 const fresh=!iid,i=state.instances.find(x=>x.id===iid)||{name:"",description:""},d=el("dialog",{class:"application-register"});const id=el("input",{id:"register-app-id",value:existing?.appId||"",placeholder:rdText("例如 news2douyin"),required:true,pattern:"[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}",disabled:!!existing});const name=el("input",{id:"register-app-name",value:existing?.name||i.name,required:true,maxlength:160}),description=el("textarea",{rows:2,maxlength:4096},existing?.description||i.description),url=el("input",{type:"url",value:existing?.entryUrl||"",placeholder:"http://127.0.0.1:18080"}),work=el("select",{},...state.workspaces.filter(w=>w.purpose!=="maintenance").map(w=>el("option",{value:w.id},w.name)));work.value=existing?.workspaceId||ws()?.id;let createdWorkspaceID="";if(fresh){work.prepend(el("option",{value:"__new__"},rdText("新建独立项目（推荐）")));work.value="__new__";}
 const kunConfig=fresh?kunModelFields():null;
 const runtime=el("select",{id:"register-runtime"},el("option",{value:"docker"},rdText("Docker 应用环境")),el("option",{value:"local"},rdText("本机 Codex（兼容已有应用）")),el("option",{value:"kun"},rdText("本机 Kun"))),image=el("input",{id:"register-image",placeholder:rdText("例如 rundesk-news:1.0")}),runtimeFields=el("div",{},el("label",{},rdText("运行方式"),runtime),el("label",{},rdText("应用镜像"),image));if(fresh)runtimeFields.append(kunConfig.fields);runtime.onchange=()=>{if(fresh)kunConfig.fields.disabled=kunConfig.fields.hidden=runtime.value!=="kun";image.closest("label").hidden=runtime.value!=="docker";image.required=fresh&&runtime.value==="docker";image.disabled=runtime.value!=="docker";};runtime.onchange();
 const error=el("p",{class:"error",role:"status"}),submit=el("button",{type:"submit",class:"primary"},existing?rdText("保存应用信息"):fresh?rdText("添加应用"):rdText("登记应用"));const form=el("form",{},el("div",{class:"dialog-head"},el("h2",{},existing?rdText("应用信息"):fresh?rdText("添加应用"):rdText("登记已有应用")),button(rdText("关闭"),()=>d.close(),"quiet")),el("p",{class:"help"},fresh?rdText("创建应用专用配置。应用软件需单独运行，并通过 API 连接这里的配置。"):rdText("复用现有配置与会话，只增加应用归属信息。")),el("label",{},rdText("应用编号"),id),el("label",{},rdText("显示名称"),name),el("label",{},rdText("用途说明"),description),el("label",{},rdText("默认查看项目"),work),el("label",{},rdText("应用入口（可选）"),url),fresh?runtimeFields:null,error,submit);
 form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;try{if(!iid){const created=await api("/instances",{method:"POST",body:{name:name.value,description:description.value,...(runtime.value==="kun"?{agentRuntime:kunConfig.value()}:{})}});iid=created.id;runtime.disabled=true;if(kunConfig)kunConfig.fields.disabled=true;}if(fresh&&runtime.value!=="kun"){const current=(await api("/instances")).find(x=>x.id===iid);await api(`/instances/${iid}/execution`,{method:"PUT",body:{revision:current.revision,spec:runtime.value==="docker"?{mode:"docker",image:image.value}:{mode:"local"}}});}if(work.value==="__new__"&&!createdWorkspaceID)createdWorkspaceID=(await api("/workspaces",{method:"POST",body:{name:name.value}})).id;await api("/applications/"+encodeURIComponent(id.value),{method:"PUT",body:{name:name.value,description:description.value,instanceId:iid,workspaceId:work.value==="__new__"?createdWorkspaceID:work.value,entryUrl:url.value,...(existing?{revision:existing.revision}:{})}});state.workspaces=await api("/workspaces");const previousWorkspace=ws()?.id;$("#workspace").replaceChildren(...state.workspaces.map(w=>el("option",{value:w.id},w.name)));if(previousWorkspace)$("#workspace").value=previousWorkspace;await refreshApplicationCatalog();if(d.open){d.close();await showApplication(id.value);}}catch(e){error.textContent=e.message;}finally{submit.disabled=false;}};d.append(form);document.body.append(d);d.addEventListener("close",()=>d.remove(),{once:true});d.showModal();
}
async function renderAssistantSettings(target){
 const requested=instance(),work=ws(),selection=state.selection;
 const resolved=await RunDeskEnvironments.effective(requested,work);if(!target.isConnected||selection!==state.selection||instance()?.id!==requested.id||ws()?.id!==work.id)return;
 const current=resolved.instance,cp=configPath(work.id,current.id),model=el("input",{id:"assistant-model",type:"text",value:current.defaultModel,list:"models",placeholder:rdText("留空沿用 Codex 配置")}),permissions=permissionEditor(current),account=el("pre",{id:"assistant-account"},rdText("点击读取登录状态，检查这个助手或应用使用的账户。")),quote=v=>"'"+v.replaceAll("'","'\\''")+"'",ps=v=>"'"+v.replaceAll("'","''")+"'";
 target.replaceChildren(el("section",{class:"card model-settings"},el("h3",{},rdText("默认模型")),el("p",{},rdText("此环境的默认模型和权限适用于所有关联工作区。已有会话保留原来选择的模型。")),el("label",{for:"assistant-model"},rdText("模型名称")),model,button(rdText("读取可用模型"),async()=>{const raw=await api(cp("/models"));$("#models").replaceChildren(...(raw.data||[]).map(m=>el("option",{value:m.id||m.model},m.displayName||m.id||m.model)));toast(rdText("模型列表已更新"));},"quiet"),el("details",{class:"advanced-permissions"},el("summary",{},rdText("高级运行权限")),permissions.node),button(rdText("保存配置"),async()=>{await api("/instances/"+current.id,{method:"PATCH",body:{defaultModel:model.value,permissions:permissions.value(),revision:current.revision}});const selected=instance()?.id;state.instances=await api("/instances");renderInstanceOptions(selected);updateWorkspaceLabel();renderStatus();toast(rdText("已保存：默认模型用于新会话，权限在下一轮生效"));await renderSettings();},"primary")),el("section",{class:"card authentication-settings"},el("h3",{},rdText("账户与认证")),el("p",{},resolved.environment?rdText("当前项目环境使用独立认证，下方提供容器登录命令。"):rdText("首次接入需在运行 RunDesk 的电脑上完成 Codex 登录。")),el("div",{class:"actions"},button(rdText("读取登录状态"),async()=>account.textContent=json(await api(cp("/account")))),button(rdText("重新加载"),async()=>{const r=await api("/instances/"+current.id+"/reload",{method:"POST"});toast(rdFormat("已重载 ${0} 个空闲连接，保留 ${1} 个运行中连接",r.closedConnections,r.busyConnections));account.textContent=json(await api(cp("/account")));},"quiet")),account,RunDeskEnvironments.loginDetails(current,resolved.environment)));
 if(window.RunDeskCodexProvider&&(current.agentRuntime?.kind||"codex")==="codex")target.prepend(RunDeskCodexProvider.settings({instanceId:current.id,workspaceId:work.id}));
}
function contextRoute(){
 if(state.session&&state.view==="conversation")return "#session/"+encodeURIComponent(state.session.id);
 if(state.view==="build-center")return location.hash || "#build-center/workbench";
 if(state.view==="applications")return "#applications";
 if(state.view==="application"&&currentApplicationBinding())return location.hash.startsWith("#application/")?location.hash:applicationBindingRoute(currentApplicationBinding());
 if(state.view==="conversation")return ws()?"#workspace/"+encodeURIComponent(ws().id):"#conversations";
 return "#conversations";
}
async function showCapabilityPage(tab){
 return openSettings(tab);
}
function closeSettings(){if($("#settings").open)$("#settings").close();}
function skillCanBeSelected(){return state.view==="conversation";}
function compactConfigurationForms(target,kind){for(const card of [...target.children]){const title=card.querySelector(":scope>h3")?.textContent;if(!title||!(kind==="skills"&&title.includes(rdText("编辑 SKILL.md"))||kind==="mcp"&&title===rdText("添加 / 编辑 MCP")))continue;const d=el("details",{class:"card configuration-editor"},el("summary",{},kind==="skills"?rdText("编辑 SKILL.md / 创建简单技能"):rdText("添加 / 编辑 MCP 服务")));card.before(d);card.classList.remove("card");card.querySelector(":scope>h3").remove();d.append(card);}}
async function restoreProductRoute(){
 const [route,query=""]=location.hash.slice(1).split("?");const params=new URLSearchParams(query),parts=route.split("/");let id;try{id=decodeURIComponent(parts[1]||"");}catch{return false;}
 if(parts[0]==="conversations"){await RunDeskConversations.open();return true;}
 if(parts[0]==="workspace"){await RunDeskConversations.open(id,{fresh:params.get("new")==="1"});return true;}
 if(parts[0]==="instances"){await RunDeskBuildCenter.open("workbench");return true;}
 if(parts[0]==="instance"){
  await RunDeskInstances.legacy(id,params.get("workspace")||undefined,parts[2],parts[3]);return true;
 }
 if(parts[0]==="build-center"&&parts[1]==="environment"){
  const iid=decodeURIComponent(parts[2]||"");
  await RunDeskBuildCenter.openEnvironment(iid,params.get("workspace")||undefined,params.get("tab")||"instances");return true;
 }
 if(parts[0]==="assistant"&&!parts[1]){await enterAssistant();return true;}
 if(parts[0]==="build-center"){let selected="";try{selected=decodeURIComponent(parts[2]||"");}catch{return false;}await RunDeskBuildCenter.open(parts[1]||"workbench",selected,parts[3]==="test");return true;}
 if(parts[0]==="skills"){let pack="";try{pack=decodeURIComponent(parts[2]||"");}catch{return false;}await RunDeskSkillCenter.open(parts[1]||"search",pack);return true;}
 if(parts[0]==="tasks"){await RunDeskTasks.open();return true;}
 if(parts[0]==="trace"){const sid=sessionStorage.getItem("rundesk-trace-session")||localStorage.getItem("rundesk-session");if(state.sessions.some(s=>s.id===sid)){await selectSession(sid);window.RunDeskTraceUI?.open();return true;}}
 if(parts[0]==="assistant"&&parts[1]==="settings"&&["plugins","skills","mcp"].includes(parts[2])){await enterAssistant();await showCapabilityPage(parts[2]);return true;}
 if(parts[0]==="users"){await RunDeskUsers.open();return true;}if(parts[0]==="applications"){await showApplications();return true;}
 if(parts[0]==="application"&&state.applications.some(a=>a.appId===id)){let presetId="";if(parts[2]==="preset"){try{presetId=decodeURIComponent(parts[3]||"");}catch{return false;}}const tail=parts[2]==="preset"?parts.slice(4):parts.slice(2);await showApplication(id,presetId,tail[0]==="settings"?"settings":"tasks");const binding={...state.applications.find(a=>a.appId===id),...currentApplicationBinding()};if(["builds","images"].includes(tail[0])){await RunDeskBuildCenter.open(tail[0]);return true;}if(tail[0]==="environments"){await RunDeskEnvironments.open({...binding,returnToSettings:params.get("from")==="settings"});return true;}if(tail[0]==="settings"&&["plugins","skills","mcp"].includes(tail[1]))await showCapabilityPage(tail[1]);return true;}
 if(parts[0]==="legacy"&&state.instances.some(i=>i.id===id)){await RunDeskInstances.legacy(id,params.get("workspace")||undefined,parts[2],parts[3]);return true;}
 if(parts[0]==="session" && id){
  if(!state.sessions.some(s=>s.id===id)){
   const selection=state.selection,sessions=await api("/sessions");
   if(selection!==state.selection)return true;
   state.sessions=sessions;
  }
  if(state.sessions.some(s=>s.id===id)){await selectSession(id);return true;}
 }
 return false;
}
$("#nav-assistant").onclick=()=>safe(()=>RunDeskConversations.open());
$("#nav-applications").onclick=()=>safe(showApplications);
$("#back-applications").onclick=()=>safe(showApplications);
window.addEventListener("hashchange",()=>{if(state.booted)safe(restoreProductRoute);});

async function chooseApplicationCapabilities(a){
 const data=await api('/applications/'+encodeURIComponent(a.appId)+'/available-capabilities');
 const d=el('dialog',{class:'application-register'}),form=el('form'),choices=[];
 form.append(el('h2',{},rdText('选用已有能力')),el('p',{class:'help'},rdText('从通用助手的已安装目录选用，关闭的能力也可选择。只在此应用启用；已有同名配置保留。认证与容器依赖仍需在目标环境可用。')));
 for(const [kind,rows]of [['skills',data.skills.map(s=>s.name)],['mcp',data.mcp]]){form.append(el('h3',{},kind==='skills'?'Skills':'MCP'));for(const name of rows){const input=el('input',{type:'checkbox'});form.append(el('label',{},input,name));choices.push({kind,name,input})}}
 const error=el('p',{role:'status'}),submit=el('button',{type:'submit'},rdText('应用所选能力'));form.append(error,el('div',{class:'actions'},button(rdText('取消'),()=>d.close(),'quiet'),submit));
 form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{await api('/applications/'+encodeURIComponent(a.appId)+'/capabilities',{method:'POST',body:{skills:choices.filter(x=>x.kind==='skills'&&x.input.checked).map(x=>x.name),mcp:choices.filter(x=>x.kind==='mcp'&&x.input.checked).map(x=>x.name)}});d.close();toast(rdText('已为此应用启用所选能力'))}catch(e){error.textContent=e.message}finally{submit.disabled=false}};
 d.append(form);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
}

// Runtime presets are dedicated instance/workspace identities. This panel only
// manages metadata and configuration; it never starts/stops existing containers.
window.RunDeskRuntimePresets=(()=>{
 const endpoint=a=>"/applications/"+encodeURIComponent(a.appId)+"/runtime-presets";
 const draftKey=a=>"rundesk-runtime-preset-draft:"+a.appId;
 function savedDraft(a){try{return JSON.parse(sessionStorage.getItem(draftKey(a))||"null");}catch{return null;}}
 function remember(a,value){try{if(value)sessionStorage.setItem(draftKey(a),JSON.stringify(value));else sessionStorage.removeItem(draftKey(a));}catch{}}
 async function load(a){const rows=await api(endpoint(a));a.runtimePresets=rows;const stored=state.applications.find(v=>v.appId===a.appId);if(stored)stored.runtimePresets=rows;return rows;}
 function binding(a,p){return {...a,appId:a.appId,name:a.name+" · "+p.name,presetId:p.id,presetName:p.name,instanceId:p.instanceId,workspaceId:p.workspaceId};}
 async function select(a,p){
   resetConversation();
   const request=state.selection;
   const workspaces=await api("/workspaces");
   if(request!==state.selection||state.view!=="application")return null;
   const target=p?binding(a,p):{...a,returnToSettings:true};
   if(!state.instances.some(i=>i.id===target.instanceId)||!workspaces.some(w=>w.id===target.workspaceId))throw Error(rdText("未找到此预设的运行环境或工作区。"));
   state.workspaces=workspaces;
   $("#workspace").replaceChildren(...workspaces.map(w=>el("option",{value:w.id},w.name)));
   renderInstanceOptions(target.instanceId);
   $("#workspace").value=target.workspaceId;
   updateWorkspaceLabel();
   return target;
 }
 function ownership(){const all=state.applications.flatMap(applicationBindings);return {instances:new Set(all.map(v=>v.instanceId)),workspaces:new Set(all.map(v=>v.workspaceId).filter(Boolean))};}
 async function persist(a,id,value){
  try{return await api(endpoint(a)+"/"+encodeURIComponent(id),{method:"PUT",body:value});}
  catch(error){
   // PUT may have committed before its response was lost. Reconcile the exact
   // desired binding and fields; never create another instance to retry it.
   try{const found=(await load(a)).find(p=>p.id===id);if(found&&["name","description","instanceId","workspaceId","enabled"].every(k=>(found[k]??"")===(value[k]??"")))return found;}catch{}
   throw error;
  }
 }
 async function render(a,target,initialPresetId=""){
  const section=el("section",{class:"runtime-presets",id:"runtime-presets","aria-label":rdText("应用预设绑定")});target.append(section);
  let highlightedId=initialPresetId;
  async function configure(p){
   if(await select(a,p))await openSettings("instances");
  }
  async function containers(p){
   const target=await select(a,p);
   if(target)await RunDeskEnvironments.open({...target,returnToSettings:true});
  }
  async function refresh(addedId){
   if(typeof addedId==="string")highlightedId=addedId;
   section.replaceChildren(el("h2",{},rdText("应用预设绑定")),el("p",{class:"help runtime-presets-intro"},rdText("一个应用可以绑定多个预设，每个任务选择其中一个。添加新预设会保留已有绑定。")));
   try{
    const rows=await load(a);
    let keys=[],keyError="";try{keys=await api("/applications/"+encodeURIComponent(a.appId)+"/keys");}catch(error){keyError=error.message;}
    const activeKeys=keys.filter(k=>!k.revokedAt&&(!k.expiresAt||new Date(k.expiresAt)>new Date()));
    const keyCount=p=>activeKeys.filter(k=>(k.presetBindings||[]).some(b=>b.presetId===p.id&&b.instanceId===p.instanceId&&b.workspaceId===p.workspaceId)).length;
    section.append(el("div",{class:"runtime-presets-toolbar"},el("p",{class:"runtime-presets-count",role:"status"},rdFormat("已绑定 ${0} 个预设 · ${1} 个已启用",rows.length,rows.filter(p=>p.enabled).length)),button(savedDraft(a)?rdText("继续添加预设"):rdText("添加预设"),()=>edit(a,null,refresh),"primary runtime-add-preset")));
    const list=el("div",{class:"runtime-preset-list","aria-label":rdText("已绑定预设")});
    for(const p of rows){
     const agent=state.instances.find(i=>i.id===p.instanceId),count=keyCount(p);
     const card=el("article",{class:"card runtime-preset-card"+(highlightedId===p.id?" runtime-preset-highlight":""),"data-preset-id":p.id},
      el("div",{class:"environment-card-heading"},el("h3",{},(agent?.agentRuntime?.kind==="kun"?"Kun":"Codex")+" · "+p.name),el("span",{class:"runtime-preset-status "+(p.enabled?"enabled":"disabled")},p.enabled?rdText("已启用"):rdText("已停用 · 保留历史"))),
      el("p",{class:"runtime-preset-description"},p.description||rdText("可为此预设添加用途说明。")),
      p.enabled&&!keyError?el("p",{class:"help runtime-key-status","data-key-count":count},count?rdFormat("${0} 个应用凭据已授权",count):rdText("尚无凭据授权；请在下方“接入信息与高级操作”签发包含此预设的凭据。")):null,
      el("div",{class:"actions"},button(rdText("配置能力"),()=>configure(p),"runtime-configure"),button(rdText("说明与启停"),()=>edit(a,p,refresh),"runtime-edit")),
      agent?.agentRuntime?.kind==="kun"?el("p",{class:"help"},rdText("本机 Kun")+" · "+agent.agentRuntime.model+" · "+p.id):el("details",{class:"runtime-advanced"},el("summary",{},rdText("容器与技术信息")),el("p",{class:"help"},rdFormat("制作环境：${0} · 镜像：${1}",agent?.name||p.instanceId,agent?.execution?.image||rdText("待配置"))),el("p",{class:"help"},rdFormat("预设编号：${0}",p.id)),button(rdText("管理容器"),()=>containers(p),"runtime-edit")));
     list.append(card);
    }
    section.append(list);
    if(!rows.length)section.append(el("p",{class:"runtime-presets-empty"},rdText("还没有额外预设。点击“添加预设”，选择已准备好的镜像或制作环境。")));
    const base=state.instances.find(i=>i.id===a.instanceId);
    section.append(el("details",{class:"runtime-default-card"},el("summary",{},rdText("默认环境 · 未指定预设的任务使用")),el("p",{class:"help"},rdText("默认环境独立保留，不占用预设名额。")),el("p",{class:"help"},rdFormat("制作环境：${0}",state.instances.find(i=>i.id===a.instanceId)?.name||a.instanceId)),el("div",{class:"actions"},button(rdText("配置能力"),()=>configure(null),"runtime-configure")),base?.agentRuntime?.kind==="kun"?el("p",{class:"help"},rdText("本机 Kun")+" · "+base.agentRuntime.model):el("details",{class:"runtime-advanced"},el("summary",{},rdText("容器与技术信息")),button(rdText("管理容器"),()=>containers(null),"runtime-edit"))));
    if(keyError)section.append(el("p",{class:"error",role:"status"},rdText("暂时无法读取应用凭据：")+keyError));
   }catch(error){section.append(el("p",{class:"error",role:"status"},error.message),button(rdText("重试读取预设"),refresh,"runtime-edit"));}
  }
  await refresh();return section;
 }
 async function edit(a,existing,refresh){
  await refreshApplicationCatalog();state.workspaces=await api("/workspaces");
  const occupied=ownership(),available=state.instances.filter(i=>i.id!=="default"&&!occupied.instances.has(i.id)&&dailyAgent(i)&&(i.execution?.mode==="docker"||i.agentRuntime?.kind==="kun")&&!state.sessions.some(s=>s.instanceId===i.id)),saved=existing?null:savedDraft(a);
  let built=[],catalogError="";if(!existing)try{const catalog=await api("/build-center/images");built=(catalog.items||[]).filter(v=>!["deleted","missing"].includes(v.availability)).map(v=>{const source=(v.sources||[]).find(s=>s.profileId||s.recipeId),ref=(v.references||[]).find(r=>!r.startsWith("sha256:"));const base=source?.profileId||source?.recipeId?.replace(/^builtin-/,"")||ref?.split("/").pop()?.split(":")[0]||"";return ref?{key:v.imageId,name:source?.name||base||ref,id:base||ref,image:ref}:null;}).filter(Boolean);}catch(error){catalogError=error.message;}
  const slug=value=>(value||"agent").toLowerCase().replace(/[^a-z0-9_.-]+/g,"-").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g,"").slice(0,110)||"agent";
  const uniqueID=value=>{const base=slug(value),used=new Set((a.runtimePresets||[]).map(p=>p.id));let id=base,n=2;while(used.has(id))id=base+"-"+n++;return id;};
  const d=el("dialog",{class:"application-register runtime-preset-dialog","aria-labelledby":"runtime-preset-title"}),id=el("input",{id:"preset-id",readonly:true,value:existing?.id||saved?.id||""}),name=el("select",{id:"preset-name",required:true,autofocus:true}),description=el("textarea",{id:"preset-description",rows:2,maxlength:4096},existing?.description||saved?.description||""),enabled=el("input",{id:"preset-enabled",type:"checkbox",checked:existing?existing.enabled:saved?saved.enabled:true}),mode=el("select",{id:"preset-mode"},el("option",{value:"new",disabled:!built.length},rdText("从已构建镜像新建环境")),el("option",{value:"existing",disabled:!available.length},rdText("绑定已有制作环境"))),image=el("input",{id:"preset-image",readonly:true,value:saved?.image||""});
  mode.value=saved?.mode||(!built.length&&available.length?"existing":"new");
  const newFields=el("p",{class:"help"},rdText("使用已构建镜像准备专用制作环境和工作目录。")),existingFields=el("p",{class:"help"},rdText("复用此制作环境，并自动创建独立工作目录。")),error=el("p",{class:"error runtime-preset-error",role:"alert"}),progress=el("p",{class:"runtime-preset-progress",role:"status"}),submit=el("button",{id:"preset-submit",type:"submit",class:"primary"},existing?rdText("保存更改"):saved?rdText("重试添加"):rdText("添加预设"));
  let pending=false,plan=saved;
  const choices=()=>mode.value==="new"?built:available.map(i=>({key:i.id,name:i.name,id:i.name,image:i.execution?.image||"",kind:i.agentRuntime?.kind}));
  const selected=()=>choices().find(c=>c.key===name.value);
  const updateName=()=>{const c=selected();if(!c)return;id.value=uniqueID(c.id);image.value=c.image||"";};
  const updateMode=()=>{newFields.hidden=mode.value!=="new";existingFields.hidden=mode.value!=="existing";if(existing)return;name.replaceChildren(el("option",{value:""},rdText("选择预设环境")), ...choices().map(c=>el("option",{value:c.key},(c.kind==="kun"?"Kun · ":"")+c.name)));name.value="";id.value="";image.value="";};mode.onchange=updateMode;name.onchange=updateName;updateMode();
  if(existing){name.replaceChildren(el("option",{value:existing.name},existing.name));name.value=existing.name;}else if(saved){const c=choices().find(c=>c.image===saved.image&&c.name===saved.name||c.key===saved.instanceId);if(c){name.value=c.key;updateName();}else{name.append(el("option",{value:"saved"},saved.name+" · "+rdText("继续未完成的创建")));name.value="saved";}id.value=saved.id;image.value=saved.image;}
  const inputs=[id,name,description,enabled,mode,image];
  const freeze=()=>inputs.forEach(input=>input.disabled=true);
  if(plan)freeze();
  const close=button(rdText("关闭"),()=>{if(!pending)d.close();},"runtime-edit"),form=el("form",{class:"runtime-preset-form"},
   el("div",{class:"dialog-head"},el("h2",{id:"runtime-preset-title"},existing?rdText("修改预设"):rdText("添加应用预设")),close),
   el("div",{class:"runtime-preset-form-body"},
    !existing?el("p",{class:"runtime-preset-notice"},rdText("可添加多个预设。新预设使用独立工作区，保留应用默认环境。")):null,
    !existing&&!saved?button(rdText("＋ 新建 Kun 实例"),()=>editKunInstance(null,i=>{
      if(!d.open)return;
      available.push(i);
      mode.querySelector('[value="existing"]').disabled=false;
      mode.value="existing";updateMode();name.value=i.id;updateName();
    }),"quiet preset-create-kun"):null,
    !existing?el("label",{},rdText("环境来源"),mode):null,
    el("label",{},rdText("预设名称"),name),
    !existing?el("div",{},newFields,existingFields):null,
    el("label",{},rdText("用途说明（可选）"),description),
    el("label",{class:"key-choice"},enabled,rdText("允许新任务选择此预设")),
    existing?el("p",{class:"help"},rdText("此预设的名称和环境已固定；可修改说明和启停状态。")):null,
    !existing&&!built.length?el("p",{class:"help"},catalogError?rdText("无法读取已构建镜像：")+catalogError:rdText("可先创建本机 Kun 实例，或在构建中心准备 Codex 镜像。")):null,
    el("details",{class:"runtime-preset-technical"},el("summary",{},rdText("技术详情（自动生成）")),el("label",{},rdText("预设编号"),id),!existing?el("label",{},rdText("Docker 镜像"),image):null)),
   el("footer",{class:"runtime-preset-footer"},error,progress,submit));
  if(existing)name.disabled=true;
  if(saved)progress.textContent=rdText("上次添加尚未完成，重试会复用已创建的资源。");
  d.addEventListener("cancel",event=>{if(pending)event.preventDefault();});
  form.onsubmit=async event=>{
   event.preventDefault();if(pending)return;pending=true;submit.disabled=true;close.disabled=true;error.textContent="";progress.textContent=existing?rdText("正在保存更改…"):rdText("正在准备并绑定预设…");form.setAttribute("aria-busy","true");
   try{
    if(existing){await persist(a,existing.id,{name:existing.name,description:description.value,enabled:enabled.checked,instanceId:existing.instanceId,workspaceId:existing.workspaceId,revision:existing.revision});}
    else{
     if(!plan){const c=selected();if(!c)throw Error(rdText("请先选择已构建镜像或可用的制作环境"));plan={id:uniqueID(c.id),name:c.name,description:description.value,enabled:enabled.checked,mode:mode.value,image:c.image,instanceId:mode.value==="existing"?c.key:"",workspaceId:"",executionSaved:mode.value==="existing"};id.value=plan.id;remember(a,plan);freeze();}
     if(!plan.instanceId){plan.instanceId=(await api("/instances",{method:"POST",body:{name:plan.name,description:plan.description}})).id;remember(a,plan);}
     if(!plan.executionSaved){const current=(await api("/instances")).find(v=>v.id===plan.instanceId);if(!current)throw Error(rdText("创建的实例尚未读到，请重试"));if(current.execution?.mode!=="docker"||current.execution?.image!==plan.image)await api("/instances/"+plan.instanceId+"/execution",{method:"PUT",body:{revision:current.revision,spec:{mode:"docker",image:plan.image}}});plan.executionSaved=true;remember(a,plan);}
     if(!plan.workspaceId){plan.workspaceId=(await api("/workspaces",{method:"POST",body:{name:plan.name}})).id;remember(a,plan);}
     await persist(a,plan.id,{name:plan.name,description:plan.description,enabled:plan.enabled,instanceId:plan.instanceId,workspaceId:plan.workspaceId});remember(a,null);
    }
    const savedPresetID=existing?.id||plan?.id||"";
    await refreshApplicationCatalog();state.workspaces=await api("/workspaces");d.close();await refresh(savedPresetID);
   }catch(failure){error.textContent=failure.message;progress.textContent=plan?rdText("添加未完成，已创建的资源已保留。点击“重试添加”继续。"):"";if(plan&&!plan.instanceId&&!plan.workspaceId&&failure.status>=400&&failure.status<500&&!["request_in_progress","request_unconfirmed"].includes(failure.code)){plan=null;remember(a,null);inputs.forEach(input=>input.disabled=false);updateMode();}else if(plan&&["runtime_preset_binding_immutable","invalid_runtime_preset"].includes(failure.code)){await load(a);plan.id=uniqueID(plan.id);id.value=plan.id;remember(a,plan);error.textContent+=" · "+rdText("已自动换用新编号，请重试；已创建的环境继续复用。");}}
   finally{pending=false;submit.disabled=false;close.disabled=false;form.removeAttribute("aria-busy");submit.textContent=existing?rdText("保存更改"):plan?rdText("重试添加"):rdText("添加预设");}
  };
  d.append(form);document.body.append(d);d.addEventListener("close",()=>d.remove(),{once:true});d.showModal();return d;
 }
 return {load,render,edit,select,binding};
})();
