"""Generate the shipped v1 contract from registered routes and curated schemas."""
from pathlib import Path
import json,re,copy
root=Path(__file__).resolve().parents[1]
def obj(props=None,required=(),extra=False):
 return dict(type='object',properties=props or {},required=list(required),additionalProperties=extra)
def st(**kwargs):return dict(type='string',**kwargs)
def ref(name):return {'$ref':'#/components/schemas/'+name}
def arr(item):return {'type':'array','items':item}
bool_={'type':'boolean'};integer={'type':'integer'}
schemas={
 'ApplicationConnect':obj({'name':st(),'description':st(),'installationId':st(),'entryUrl':st(),'instanceId':st(description='迁移旧配置时可选'),'workspaceId':st(),'defaults':obj({'model':st(),'skills':{'type':'object','additionalProperties':{'type':'object','additionalProperties':st()}},'mcp':{'type':'object','additionalProperties':{'type':'object','additionalProperties':True}}})},['name','installationId']),
 'ApplicationConnectionResult':obj({'application':ref('Application'),'status':st(enum=['connected','needs_attention']),'message':st(),'managementPath':st()},['application','status','message','managementPath']),

 'ApplicationInput':obj({'name':st(minLength=1,maxLength=160),'description':st(maxLength=4096),'instanceId':st(),'workspaceId':st(),'entryUrl':st(maxLength=2048),'revision':integer},['name','instanceId']),
 'Application':obj({'appId':st(),'name':st(),'description':st(),'instanceId':st(),'workspaceId':st(),'entryUrl':st(),'origin':st(),'revision':integer,'created':st(),'sessionCount':integer,'activeCount':integer,'lastActivity':st()},['appId','name','instanceId','revision']),
 'SkillBundle':obj({'name':st(),'files':arr(obj({'path':st(),'size':integer,'executable':bool_},['path','size','executable'])),'size':integer,'backupPath':st()},['name','files','size']),
 'SkillFilePreview':obj({'path':st(),'size':integer,'binary':bool_,'text':st(),'truncated':bool_},['path','size','binary']),
 'ErrorDetails':obj({'time':st(),'origin':st(enum=['rundesk','codex_rpc','codex_transport']),'method':st(),'path':st(),'durationMs':{'type':'integer'},'causes':arr(st()),'transportOperation':st(),'rpcCode':{'type':'integer'},'rpcData':{}},['time','origin','causes']),
 'Error':obj({'error':st(),'code':st(),'requestId':st(),'retryable':bool_,'details':ref('ErrorDetails')},['error','code','requestId','retryable']),
 'Skill':obj({'name':st(),'path':st()},['name','path']),
 'Input':obj({'text':st(minLength=1,maxLength=262144),'files':arr(st()),'skills':arr(ref('Skill'))},['text']),
 'RetryNotice':obj({'message':st(),'time':st()},['message','time']),
 'RecoveryOrigin':obj({'planId':st(),'sourceRunId':st(),'sourceTurnId':st(),'rootRunId':st(),'checkedAt':st()},['planId','sourceRunId','rootRunId','checkedAt']),
 'RecoveryStep':obj({'eventId':integer,'name':st(),'status':st()},['eventId','name','status']),
 'NativeRecovery':obj({'status':st(),'turnId':st(),'turnStatus':st(),'reply':st()},['status']),
 'RecoveryRequest':obj({'planId':st(),'expectedRunId':st(),'reviewedEffects':bool_,'issueResolved':bool_,'note':st(description='最多 4000 UTF-8 字节。')},['planId','expectedRunId']),
 'RecoveryPlan':obj({k:st() for k in ['id','sessionId','sourceRunId','sourceTurnId','threadId','rootRunId','checkedAt','sourceUpdated','category','reason','failure']}|{'instanceRevision':integer,'canContinue':bool_,'requiresReview':bool_,'requiresFix':bool_,'taskInput':ref('Input'),'steps':arr(ref('RecoveryStep')),'artifacts':arr(st()),'truncated':bool_,'submitted':bool_,'native':ref('NativeRecovery')},['id','sessionId','sourceRunId','checkedAt','category','reason','canContinue','requiresReview','requiresFix','taskInput','steps','artifacts','native']),
 'SteerInput':obj({'text':st(),'files':arr(st()),'skills':arr(ref('Skill')),'expectedTurnId':st(),'requestId':st(minLength=8,maxLength=128)},['text','expectedTurnId','requestId']),
 'Source':obj({'kind':st(enum=['human','application']),'appId':st(maxLength=80),'taskId':st(maxLength=200)},extra=False),
 'TraceSelection':obj({'sessionId':st(),'runId':st(),'eventIds':arr(integer),'through':{'type':'integer','minimum':0,'description':'可选固定宿主游标；省略取创建时最新，显式 0 不推进。空历史不能诊断。'}},['sessionId','runId']),
 'TraceOrigin':obj({'sessionId':st(),'runId':st(),'eventIds':arr(integer),'through':integer,'capturedAt':st(),'title':st(),'sourceInstanceId':st(),'sourceWorkspaceId':st()},['sessionId','runId','through','capturedAt']),
 'CreateSession':{'oneOf':[obj({'workspaceId':st(),'instanceId':st(description='管理员默认 default；应用凭据默认绑定的专用配置'),'title':st(),'model':st(),'source':ref('Source')},['workspaceId']),obj({'traceAnalysis':ref('TraceSelection')},['traceAnalysis'])]},
 'Session':obj({k:st() for k in ['id','instanceId','workspaceId','title','threadId','model','status','runId','turnId','error','created','updated']}|{'pinned':bool_,'archived':bool_,'source':ref('Source'),'traceOrigin':ref('TraceOrigin'),'recovery':ref('RecoveryOrigin'),'retry':ref('RetryNotice')},['id','instanceId','workspaceId','status'],True),
 'Permissions':obj({'sandbox':st(enum=['workspace-write','read-only','danger-full-access']),'approvalPolicy':st(enum=['on-request','never']),'reviewer':st(enum=['user','auto_review']),'networkAccess':bool_}),
 'InstanceInput':obj({'name':st(minLength=1),'description':st(),'defaultModel':st(),'permissions':ref('Permissions'),'revision':integer},['name']),
 'Instance':obj({'id':st(),'name':st(),'description':st(),'defaultModel':st(),'codexHome':st(),'revision':integer,'managed':bool_,'created':st(),'permissions':ref('Permissions')},['id','name','revision'],True),
 'Workspace':obj({'id':st(),'name':st(),'path':st(),'notes':st(),'revision':integer,'purpose':st(enum=['maintenance'],description='宿主管理的维护目录；不能提交普通会话或应用任务')},['id','name','path'],True),
 'Event':obj({'id':{'type':'integer','format':'int64'},'sessionId':st(),'time':st(),'direction':st(),'method':st(),'data':{}},['id','sessionId','time','direction','method','data'],True),
 'Receipt':obj({'key':st(),'method':st(),'path':st(),'state':st(enum=['processing','completed','unconfirmed']),'httpStatus':integer,'response':{},'created':st()},['key','state','response'],True),
 'Configuration':obj({'instance':ref('Instance'),'workspace':obj(extra=True),'session':ref('Session'),'sessionCount':integer,'probed':bool_,'observedAt':st(),'errors':{'type':'object','additionalProperties':st()},'skills':arr(obj(extra=True)),'skillWarnings':arr({}),'mcp':obj(extra=True),'runtime':obj(extra=True),'lastSubmission':obj(extra=True)},['instance','workspace','probed','observedAt','errors'],True),
 'Reply':obj({'sessionId':st(),'eventId':integer,'itemId':st(),'turnId':st(),'text':st(),'time':st()},['sessionId','eventId','itemId','turnId','text','time']),
 'FeedbackInput':obj({'rating':st(enum=['up','down','none']),'comment':st(maxLength=2000)},['rating']),
 'MessageFeedback':obj({'sessionId':st(),'eventId':integer,'rating':st(enum=['up','down','none']),'comment':st(),'updated':st()},['sessionId','eventId','rating','comment','updated']),
 'NativeObject':obj(extra=True),
 'ConfigSnapshotStatus':obj({'source':st(enum=['snapshot','live']),'syncedAt':st(description='最近成功同步的 RFC3339 时间；尚未同步时为空'),'lastAttemptAt':st(description='最近同步尝试的 RFC3339 时间；尚未尝试时为空'),'stale':bool_,'errorCode':st(description='快照状态或同步错误分类；not_synced 表示尚无快照，不含原始配置或凭据'),'refreshIntervalSeconds':integer},['source','syncedAt','lastAttemptAt','stale','refreshIntervalSeconds']),
 'ConfigView':obj({'config':{'oneOf':[obj(extra=True),{'type':'null'}]},'layers':{'oneOf':[arr(obj(extra=True)),{'type':'null'}]},'origins':{'oneOf':[obj(extra=True),{'type':'null'}]},'snapshot':ref('ConfigSnapshotStatus')},['config','layers','origins'],True),
}
schemas.update({
 'TaskSpec':obj({'title':st(maxLength=120),'workspaceId':st(),'instanceId':st(),'model':st(),'source':ref('Source'),'input':ref('Input'),'notBefore':st(format='date-time')},['workspaceId','input']),
 'Task':obj({k:st() for k in ['id','sessionId','runId','status','reason','created','updated','startedAt','finishedAt','scheduleId','scheduledFor','fileOwner','submittingKeyId']}|{'spec':ref('TaskSpec'),'cancelRequested':bool_,'deadline':{'type':'integer','format':'int64','minimum':0,'description':'可选的持久执行截止时间，Unix 纳秒；0 或缺省表示无截止时间。由内部任务准入设置。'},'stopReason':st(description='持久停止原因；timeout 表示截止时间到期。')},['id','sessionId','status','spec']),
 'QueueSettings':obj({'revision':integer,'paused':bool_,'maxConcurrent':{'type':'integer','minimum':1,'maximum':16},'perInstance':{'type':'object','additionalProperties':{'type':'integer','minimum':1,'maximum':16}}},['revision','paused','maxConcurrent','perInstance']),
 'TaskPage':obj({'items':arr(ref('Task')),'nextCursor':st()},['items','nextCursor'])
})
schemas.update({
 'ScheduleSpec':obj({'name':st(),'cron':st(description='五段：分 时 日 月 周'),'timezone':st(description='IANA 时区，禁止 Local'),'enabled':bool_,'misfire':st(enum=['skip','once']),'overlap':st(enum=['skip','queue']),'task':ref('TaskSpec')},['name','cron','timezone','enabled','task']),
 'Schedule':obj({k:st() for k in ['id','created','updated','nextAt','lastAt','lastTaskId','lastReason','submittingKeyId']}|{'spec':ref('ScheduleSpec'),'revision':integer},['id','spec','revision']),
})
schemas.update({
 'ApplicationKey':obj({k:st() for k in ['id','appId','instanceId','name','created','expiresAt','revokedAt']}|{'workspaceIds':arr(st()),'scopes':arr(st(enum=['read','run','schedules','files','approvals']))},['id','appId','instanceId','name','created','workspaceIds','scopes']),
 'KeyInput':obj({'name':st(minLength=1,maxLength=120),'workspaceIds':arr(st()),'scopes':arr(st(enum=['read','run','schedules','files','approvals'])),'expiresAt':st(format='date-time')},['name','workspaceIds','scopes']),
 'WorkspaceSummary':obj({'id':st(),'name':st()},['id','name'])
})
schemas.update({
 'ExecutionSpec':obj({'mode':st(enum=['local','docker']),'image':st(maxLength=255),'imageId':st(description='登记版本的固定 Image ID，必须与 imageVersionId 一致'),'imageVersionId':st(),'cpus':{'type':'integer','minimum':1,'maximum':32},'memoryMB':{'type':'integer','minimum':256,'maximum':65536},'pidsLimit':{'type':'integer','minimum':32,'maximum':4096},'idleMinutes':{'type':'integer','minimum':1,'maximum':1440},'network':st(enum=['bridge','none'])},['mode']),
 'Environment':obj({k:st() for k in ['id','instanceId','workspaceId','containerName','containerId','imageId','codexHome','state','error','created','observedAt','lastUsed','deployedAt']}|{'spec':ref('ExecutionSpec'),'exitCode':integer,'oomKilled':bool_,'revision':integer,'activeConnections':integer},['id','instanceId','workspaceId','spec','revision','state']),
})
schemas['ImageVersion']=obj({k:st() for k in ['id','instanceId','reference','imageId','os','architecture','created','version','source','revision','buildCreated','dockerfile','buildUrl','codexVersion','tools','skills','mcp','registeredAt','checkedAt','error']}|{'repoDigests':arr(st()),'size':integer,'availability':st(enum=['available','unavailable'])},['id','instanceId','reference','imageId','registeredAt','checkedAt','availability'])
schemas['ImageCatalog']=obj({'versions':arr(ref('ImageVersion')),'execution':ref('ExecutionSpec'),'instanceRevision':integer,'environments':arr(ref('Environment')),'pendingUpdates':integer},['versions','execution','instanceRevision','environments','pendingUpdates'])
schemas['Instance']['properties']['execution']=ref('ExecutionSpec')
schemas['Session']['properties'].update({'environmentId':st(),'executionMode':st(enum=['local','docker'])})
schemas['ObservationStatus']=obj({'state':st(enum=['pending','configured','observed','degraded','disabled','unavailable','simulated']),'transport':st(enum=['http-pass-through']),'provider':st(),'upstream':st(),'message':st(),'maxBodyBytes':integer,'captureId':st(description='当前观测连接代次标识；用于防止旧队列记录更新新连接状态，不是模型请求 ID。'),'pending':{'type':'boolean','description':'保存的 observeHTTP 偏好尚待下一轮提交应用；不打断当前请求。'},'appliedEnabled':{'type':'boolean','description':'原生线程已确认配置观测代理；开启偏好但不支持采集时仍为 false。不证明请求已完整入库，仍需检查 state 和逐条完整性。'}},['state','transport','message','pending','appliedEnabled'])
schemas['Session']['properties']['observation']=ref('ObservationStatus')
schemas['Session']['properties']['observeHTTP']={'type':'boolean','default':False,'description':'持久化的会话级 Codex HTTP 采集偏好；默认关闭。CLI --observe-http 只决定新建 Codex 会话默认值，不覆盖已有会话；修改在下一轮提交应用。Kun 不允许设为 true。'}
schemas['Session']['required'].append('observeHTTP')
paths={}
requests={
 ('POST','/workspaces/{wid}/mcp-tests'):obj({'server':st(),'tool':st(),'arguments':obj({},extra=True),'cursor':st(),'confirm':bool_},['server','confirm']),
 ('PUT','/setup'):obj({'applicationsOnly':bool_,'codex':st(),'workspaceId':st(),'model':st(),'completed':bool_,'revision':integer,'instanceRevision':integer,'agentRuntime':ref('KunConfig')},['workspaceId','revision']),
 ('POST','/setup/runtime-images'):obj({'profileId':st(enum=['news2douyin','people-search','video-build','hyperframes','video-use','openmontage']),'codexVersion':st(),'source':st(enum=['build','pull','local']),'reference':st()},['profileId','codexVersion','reference']),
 ('POST','/setup/codex-install'):obj({'version':st(pattern=r'^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$',maxLength=64),'confirm':{'const':True}},['version','confirm']),
 ('POST','/setup/check'):obj({'kind':st(enum=['kun','bash','codex','workspace','models','account','mcp','docker']),'workspaceId':st(),'instanceId':st()},['kind']),
 ('POST','/setup/provider'):obj({'workspaceId':st(),'baseUrl':st(),'envKey':st(),'model':st()},['workspaceId','baseUrl','model']),
 ('POST','/instances/{iid}/images'):obj({'reference':st()},['reference']),
 ('POST','/instances/{iid}/images/{vid}/select'):obj({'revision':integer},['revision']),
 ('PUT','/instances/{iid}/execution'):obj({'revision':integer,'spec':ref('ExecutionSpec')},['revision','spec']),
 ('POST','/environments'):obj({'instanceId':st(),'workspaceId':st()},['instanceId','workspaceId']),
 ('POST','/environments/{eid}/actions'):obj({'revision':integer,'applicationRevision':integer,'action':st(enum=['start','stop','recreate','remove','inspect'])},['revision','action']),
 ('POST','/applications/{appId}/keys'):ref('KeyInput'),
 ('POST','/schedules'):ref('ScheduleSpec'),('PUT','/schedules/{id}'):obj({'spec':ref('ScheduleSpec'),'revision':integer},['spec','revision']),('DELETE','/schedules/{id}'):obj({'revision':integer},['revision']),('POST','/schedules/preview'):obj({'cron':st(),'timezone':st()},['cron','timezone']),
 ('PUT','/queue'):ref('QueueSettings'),('POST','/tasks'):ref('TaskSpec'),
 ('PUT','/applications/{appId}'):ref('ApplicationInput'),
 ('POST','/applications/{appId}/connect'):ref('ApplicationConnect'),
 ('POST','/applications/{appId}/capabilities'):obj({'skills':arr(st()),'mcp':arr(st())}),
 ('PUT','/sessions/{sid}/messages/{eid}/feedback'):ref('FeedbackInput'),
 ('POST','/login'):obj({'token':st()},['token']),
 ('POST','/instances'):ref('InstanceInput'),('PATCH','/instances/{iid}'):obj({'name':st(),'description':st(),'defaultModel':st(),'permissions':ref('Permissions'),'revision':integer},['revision']),
 ('POST','/workspaces'):obj({'name':st(),'path':st()}),
 ('PUT','/workspaces/{wid}/notes'):obj({'text':st(),'revision':integer},['text','revision']),
 ('POST','/sessions'):ref('CreateSession'),('POST','/sessions/{sid}/turns'):ref('Input'),('POST','/sessions/{sid}/steer'):ref('SteerInput'),
 ('POST','/sessions/{sid}/recovery/check'):obj({'expectedRunId':st()},['expectedRunId']),
 ('POST','/sessions/{sid}/recover'):ref('RecoveryRequest'),
 ('POST','/sessions/{sid}/stop'):obj({'expectedRunId':st()},['expectedRunId']),
 ('PATCH','/sessions/{sid}'):obj({'title':st(),'pinned':bool_,'archived':bool_,'observeHTTP':{'type':'boolean','description':'保存此 Codex 会话的 HTTP 采集开关；当前执行继续，下一轮提交自动重连并 resume 原线程应用。Kun 拒绝 true；不删除历史记录。'}}),
 ('POST','/sessions/{sid}/approvals/{aid}'):obj({'decision':{},'scope':st(enum=['turn','session']),'answers':obj(extra=True),'content':{}}),
 ('PUT','/workspaces/{wid}/skills/{name}'):obj({'content':st()},['content']),
 ('POST','/workspaces/{wid}/skills/toggle'):obj({'path':st(),'enabled':bool_},['path','enabled']),
 ('PUT','/workspaces/{wid}/mcp/{name}'):obj({'version':st(),'config':obj(extra=True),'remove':bool_},['version']),
 ('POST','/workspaces/{wid}/mcp/import'):obj({'version':st(),'bundle':obj(extra=True),'overwrite':bool_},['version','bundle']),
}
idempotent={('POST',p) for p in ['/setup/codex-install','/setup/runtime-images','/kun-task-sets','/kun-rubrics','/kun-evaluations','/kun-forks','/kun-forks/{fid}/start','/kun-forks/{fid}/hypotheses','/experiments','/experiments/{eid}/branches','/instances','/workspaces','/sessions','/sessions/{sid}/turns','/sessions/{sid}/recover','/sessions/{sid}/kun/resume','/tasks','/schedules','/workspaces/{wid}/mcp-tests']}
idempotent.update({('POST','/tasks/{tid}/resources/export'),('POST','/library/{fid}/snapshot')})
summaries={
 '/instances/{iid}/images':'管理员：GET 读取持久化镜像目录及环境差异；POST 检查并登记本机镜像，不构建、不拉取、不启动容器',
 '/instances/{iid}/images/{vid}/check':'管理员：按固定 Image ID 核对可用性；失败仍返回记录，检查 availability 和 error',
 '/instances/{iid}/images/{vid}/select':'管理员：选择应用目标版本，需应用 revision；已有环境继续沿用原版本，需显式更新',
 '/docker/status':'管理员：检查本机 Docker Engine；不启动模型',
 '/instances/{iid}/execution':'管理员：修改应用运行方式和镜像；default 只能 local，需 revision',
 '/environments':'管理员：按应用列出环境；POST 幂等地取得应用与项目对应环境，只创建元数据',
 '/environments/{eid}':'管理员：从 Docker 核对状态、退出码和 OOM 标记',
 '/environments/{eid}/actions':'管理员：启动、停止、重建或移除空闲容器；始终保留宿主机数据',
 '/sessions/{sid}/recovery/check':'核对当前失败或中断轮次；15 分钟内有效，每会话只保留最近一次核对',
 '/sessions/{sid}/recover':'按服务端核对结果继续原会话；重新核对原生状态，新轮次关联失败来源',
 '/applications':'应用列表与任务统计','/applications/{appId}':'读取或登记应用；绑定不可变，修改信息需 revision','/workspaces/{wid}/skill-bundles':'导入完整技能 ZIP 或目录；替换会完整备份原目录',
 '/meta':'版本、运行模式与能力发现','/instances':'实例列表与创建','/sessions':'会话列表与创建','/sessions/{sid}/turns':'提交新任务，返回原始接收回执','/sessions/{sid}/steer':'向当前轮追加要求','/sessions/{sid}/stop':'请求停止当前任务','/sessions/{sid}/events':'持久化事件分页或 SSE 订阅','/requests/{key}':'查询幂等提交回执','/instances/{iid}/configuration':'实例配置总览','/sessions/{sid}/configuration':'会话配置与上次执行记录','/openapi.json':'OpenAPI 3.1 契约',
}
for file in sorted((root/'internal/app').glob('*.go')):
 if file.name.endswith('_test.go'):continue
 for method,path in re.findall(r'mux.HandleFunc\("(GET|POST|PUT|PATCH|DELETE) /api([^" ]*)"',file.read_text()):
  params=[{'name':n,'in':'path','required':True,'schema':st()} for n in re.findall(r'\{(.*?)\}',path)]
  def query(name,schema=st(),required=False):params.append({'name':name,'in':'query','required':required,'schema':schema})
  if path.startswith('/workspaces/{wid}/') and any('/'+x in path for x in ['skills','skill-bundles','mcp','models','config','diagnostics','account']):query('instanceId')
  if path=='/workspaces/{wid}/skills/{name}':query('scope',st(enum=['instance','project'],default='project'))
  if path=='/workspaces/{wid}/config':
   query('view',st(enum=['snapshot'],description='省略时读取原生配置；snapshot 仅读取按 Agent 与工作区隔离的脱敏本地快照，缺少快照时返回 not_synced，不启动 Codex'))
   query('refresh',st(enum=['true','false'],default='false',description='仅 view=snapshot 时有效；true 强制同步原生配置，失败可返回带 stale/errorCode 的旧快照'))
  if '/skill-bundles' in path:
   query('scope',st(enum=['instance','project'],default='instance'))
   if path.endswith('/skill-bundles'):query('name',required=True);query('replace',st(enum=['0','1'],default='0'))
   if path.endswith('/skill-bundles') and method=='POST':
    query('acknowledge',st(enum=['0','1'],default='0',description='检查有待复核项或不完整时，必须明确设为 1 并提供 reason；不是安全认证。'))
    query('reason',st(maxLength=2000,description='待复核项的继续安装理由；去空白后至少 4 个字符，最多 2000 UTF-8 字节。'))
  if path=='/tasks' and method=='GET':
   for n in ['status','appId','instanceId','cursor']:query(n)
   query('limit',integer)
  if path=='/sessions':
   if method=='GET':
    for n in ['instanceId','workspaceId','appId','taskId']:query(n)
  if path.endswith('/configuration'):
   query('probe',st(enum=['0','1'],default='0'))
   if '/instances/' in path:query('workspaceId',required=True)
  if path.endswith('/events'):
   for n in ['after','limit']:query(n,integer)
   query('stream',st(enum=['0','1']))
   for n in ['direction','method','q','category','from','to']:query(n)
   params.append({'name':'Last-Event-ID','in':'header','schema':st()})
  if path.endswith('/trace'):
   for n in ['after','limit','through']:query(n,integer)
  if path.endswith('/export'):query('format',st(enum=['markdown','jsonl']))
  if path.endswith('/file'):query('path',required=True);query('preview',st(enum=['0','1']))
  params.append({'name':'X-Request-ID','in':'header','schema':st(),'description':'可选关联编号；响应回传有效编号，否则由服务器生成。'})
  if (method,path) in idempotent:params.append({'name':'Idempotency-Key','in':'header','required':True,'schema':st(pattern='^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$'),'description':'每个逻辑操作唯一。相同请求重试必须复用，不能将 Key 用于不同请求。'})
  response=ref('NativeObject'); status='202' if path.endswith(('/turns','/recover')) else '200'
  if path=='/sessions':response=arr(ref('Session')) if method=='GET' else ref('Session')
  if path=='/sessions/{sid}' and method!='DELETE' or path.endswith(('/turns','/recover')):response=ref('Session')
  if path.endswith('/recovery/check'):response=ref('RecoveryPlan')
  if path=='/applications':response=arr(ref('Application'))
  if path=='/applications/{appId}':response=ref('Application')
  if path=='/applications/{appId}/connect':response=ref('ApplicationConnectionResult')
  if '/skill-bundles' in path:response=ref('SkillBundle')
  if '/skill-bundles/' in path and path.endswith('/file'):response=ref('SkillFilePreview')
  if '/skill-bundles/' in path and method=='DELETE':response=obj({'backupPath':st()},['backupPath'])
  if path=='/instances':response=arr(ref('Instance')) if method=='GET' else ref('Instance')
  if path=='/instances/{iid}' or path=='/instances/{iid}/execution':response=ref('Instance')
  if path=='/instances/{iid}/images':response=ref('ImageCatalog') if method=='GET' else ref('ImageVersion')
  if path=='/instances/{iid}/images/{vid}/check':response=ref('ImageVersion')
  if path=='/instances/{iid}/images/{vid}/select':response=ref('Instance')
  if path=='/environments':
   response=arr(ref('Environment')) if method=='GET' else ref('Environment')
   if method=='GET':query('instanceId')
  if path.startswith('/environments/'):response=ref('Environment')
  if path=='/workspaces':response=arr({'oneOf':[ref('Workspace'),ref('WorkspaceSummary')]}) if method=='GET' else ref('Workspace')
  if path.endswith('/configuration'):response=ref('Configuration')
  if path=='/workspaces/{wid}/config':response=ref('ConfigView')
  if path=='/sessions/{sid}/messages/{eid}':response=ref('Reply')
  if path=='/sessions/{sid}/feedback':response=arr(ref('MessageFeedback'))
  if path=='/sessions/{sid}/messages/{eid}/feedback':response=ref('MessageFeedback')
  if path.startswith('/requests/'):response=ref('Receipt')
  if path.endswith('/events'):response=arr(ref('Event'))
  if path.endswith('/approvals') or path.endswith('/files') or path=='/instances/{iid}/runtime':response=arr(ref('NativeObject'))
  if path.endswith('/events/{eid}'):response=ref('Event')
  if path=='/queue':response=ref('QueueSettings')
  if path=='/tasks':response=ref('TaskPage') if method=='GET' else ref('Task');status='202' if method=='POST' else '200'
  if path.startswith('/tasks/'):response=ref('Task')
  if path=='/schedules':response=arr(ref('Schedule')) if method=='GET' else ref('Schedule')
  if path=='/schedules/{id}' and method!='DELETE':response=ref('Schedule')
  if path=='/schedules/preview':response=obj({'times':arr(st(format='date-time')),'timezone':st()},['times','timezone'])
  if path=='/whoami':response={'oneOf':[obj({'kind':st(const='administrator')},['kind']),obj({'kind':st(const='application'),'credential':ref('ApplicationKey')},['kind','credential'])]}
  if path=='/applications/{appId}/keys':response=arr(ref('ApplicationKey')) if method=='GET' else obj({'credential':ref('ApplicationKey'),'token':st(description='只在创建响应显示一次，丢失需撤销重建')},['credential','token']);status='201' if method=='POST' else '200'
  if path=='/applications/{appId}/keys/{keyId}':response=ref('ApplicationKey')
  content={'application/json':{'schema':response}}
  if path.endswith('/events'):content['text/event-stream']={'schema':st(),'example':'id: 123\ndata: {"id":123,"sessionId":"...","method":"run/state","data":{}}\n\n'}
  if path.endswith('/file') or path.endswith('/export') and not '/mcp/' in path:content={'application/octet-stream':{'schema':st(format='binary')}}
  if '/skill-bundles/' in path and path.endswith('/file'):content={'application/json':{'schema':response}}
  if '/skill-bundles/' in path and path.endswith('/export'):content={'application/zip':{'schema':st(format='binary')}}
  if path.endswith('/skills/{name}') and method=='GET':content={'application/json':{'schema':obj({'content':st()},['content'])}}
  op={'operationId':method.lower()+'_'+re.sub(r'[^A-Za-z0-9]+','_',path).strip('_'),'summary':summaries.get(path,path),'parameters':params,'responses':{status:{'description':'成功。202 仅表示任务已接收。','content':content,'headers':{'X-Request-ID':{'schema':st()},'RunDesk-API-Version':{'schema':st(enum=['v1'])},'Idempotency-Replayed':{'schema':st(enum=['true','false']),'description':'仅适用于幂等提交；true 表示返回原始回执。'}}},'default':{'description':'结构化错误。retryable=true 仅允许按相同操作与 Key 重试。','content':{'application/json':{'schema':ref('Error')}}}}}
  if path=='/login':op['security']=[]
  if (method,path) in requests:op['requestBody']={'required':True,'content':{'application/json':{'schema':requests[(method,path)]}}}
  if path.endswith('/uploads'):op['requestBody']={'required':True,'content':{'multipart/form-data':{'schema':obj({'file':st(format='binary')},['file'])}}}
  if path.endswith('/skill-bundles') and method=='POST':op['requestBody']={'required':True,'content':{'application/zip':{'schema':st(format='binary')},'multipart/form-data':{'schema':{'type':'object','additionalProperties':st(format='binary'),'description':'每个 multipart 字段名为文件相对路径；根部 SKILL.md 或一层技能文件夹。最多 1000 文件、解压后 32 MiB。'}}}}
  scopes=None
  if method=='GET' and path in ['/meta','/openapi.json','/whoami','/workspaces','/sessions','/tasks','/tasks/{tid}','/requests/{key}']:scopes=['read']
  if path.startswith('/schedules'):scopes=['read','run','schedules']
  if method=='POST' and path in ['/tasks','/tasks/{tid}/cancel','/sessions']:scopes=['read','run']
  if path.startswith('/sessions/{sid}'):
   if method=='GET' and path in ['/sessions/{sid}','/sessions/{sid}/events','/sessions/{sid}/trace','/sessions/{sid}/export','/sessions/{sid}/feedback','/sessions/{sid}/approvals','/sessions/{sid}/events/{eid}','/sessions/{sid}/messages/{eid}']:scopes=['read']
   if (method in ['PATCH','DELETE'] and path=='/sessions/{sid}') or method=='POST' and path in ['/sessions/{sid}/turns','/sessions/{sid}/steer','/sessions/{sid}/stop','/sessions/{sid}/recover','/sessions/{sid}/recovery/check']:scopes=['read','run']
   if path=='/sessions/{sid}/approvals/{aid}' and method=='POST':scopes=['read','run','approvals']
  if (method=='GET' and path in ['/sessions/{sid}/files','/workspaces/{wid}/file']) or method=='POST' and path=='/workspaces/{wid}/uploads':scopes=['read','files']
  op['x-administrator-only']=scopes is None and path!='/login'
  if scopes:op['x-application-scopes']=scopes;op['description']='应用凭据还必须符合服务端的应用、专用配置和项目归属校验。'
  paths.setdefault(path,{})[method.lower()]=op

session_patch=paths['/sessions/{sid}']['patch']
session_patch['description']+=' observeHTTP 保存会话级偏好，不立即重配当前线程；活动请求继续。下一轮提交时自动重连并恢复同一 Codex thread，应用新值；空闲会话同样下一轮生效。Session.observeHTTP 是保存值，observation.pending/appliedEnabled 区分待应用与已应用状态。关闭时不执行采集配置发现或走观测路由；代理在首个确实启用的线程按需启动。Kun 不允许启用此 Codex 开关；历史证据保持可读。'
session_patch['responses']['400']={'description':'请求字段无效，或尝试为 Kun 开启 Codex HTTP 采集。'}

# Human member API is a constrained projection of application routes.
schemas['UserGrant']=obj({'id':st(),'appId':st(),'workspaceId':st(),'role':st(enum=['viewer','runner'])},['appId','workspaceId','role'])
schemas['UserInput']=obj({'name':st(maxLength=120),'enabled':bool_,'revision':integer,'grants':arr(ref('UserGrant'))},['name','grants'])
schemas['User']=obj({'id':st(),'name':st(),'enabled':bool_,'revision':integer,'grants':arr(ref('UserGrant')),'created':st(),'updated':st()},['id','name','enabled','revision','grants'])
schemas['UserCode']=obj({'user':ref('User'),'accessCode':st(description='仅本次返回；服务端只保存哈希。')},['user','accessCode'])
for path,ops in paths.items():
 for method,op in ops.items():
  schema=None
  if path=='/users':schema=arr(ref('User')) if method=='get' else ref('UserCode')
  if path=='/users/{uid}':schema=ref('User')
  if path=='/users/{uid}/access-code':schema=ref('UserCode')
  if schema:op['responses']['200']['content']['application/json']['schema']=schema
  if path in ['/users','/users/{uid}'] and method in ['post','put']:
   op['requestBody']={'required':True,'content':{'application/json':{'schema':ref('UserInput')}}}
   op['description']='仅管理员。创建始终启用账号；更新必须带当前 revision，变更会使现有浏览器登录失效。'
  if path=='/users/{uid}/access-code':op['requestBody']={'required':True,'content':{'application/json':{'schema':obj({'revision':integer},['revision'])}}}
  if path=='/whoami':op['responses']['200']['content']['application/json']['schema']['oneOf'].append(obj({'kind':st(const='user'),'user':ref('User')},['kind','user']))
  if path=='/member/catalog':
   op['x-administrator-only']=False;op['x-personal-user-only']=True
   op['responses']['200']['content']['application/json']['schema']=obj({'user':ref('User'),'projects':arr(obj({'grant':ref('UserGrant'),'applicationName':st(),'projectName':st(),'canRun':bool_},['grant','applicationName','projectName','canRun']))},['user','projects'])
# Kun's own protocol is distinct from native Codex objects.
optional_budget=lambda low,high,description: {'oneOf':[{'const':0},{'type':'integer','minimum':low,'maximum':high}],'default':0,'description':description}
schemas['KunBudgetLimits']=obj({'maxReplans':{'type':'integer','minimum':0,'maximum':8,'default':0,'description':'Maximum extra planning calls in ordinary plan-act-v1 runs. Also charged to maxSteps.'},'maxContextBytes':optional_budget(16384,2097152,'Ordinary bounded-history-v1 request JSON bytes. Zero selects 262144.'),'maxRepeatedReads':optional_budget(2,100,'Stop before the next model call after this many consecutive identical single reads. Zero disables.'),'maxToolCalls':{'type':'integer','minimum':0,'maximum':3200,'default':64},'maxTotalTokens':{'type':'integer','minimum':0,'maximum':1000000000,'default':0,'description':'Reported usage threshold, not a hard per-request token or billing cap.'},'maxActiveSeconds':{'type':'integer','minimum':0,'maximum':86400,'default':900},'maxConsecutiveFailures':{'type':'integer','minimum':0,'maximum':100,'default':3}})
schemas['KunBudgetUsage']=obj({'replans':integer,'historyMessagesDropped':integer,'historyMessagesRetained':integer,'lastReadSignature':st(),'repeatedReads':integer,'toolCalls':integer,'reportedTokens':integer,'unreportedModelCalls':integer,'consecutiveFailures':integer,'activeMillis':integer,'waitMillis':integer,'stopReason':st()})
schemas['KunModuleVersion']=obj({'id':st(),'version':st(),'stateSchemaVersion':integer},['id','version','stateSchemaVersion'])
schemas['KunModuleState']=obj({'implementation':ref('KunModuleVersion'),'phase':st(),'data':obj(extra=True)},['implementation','phase','data'])
schemas['KunHarness']=obj({'id':st(),'version':st(),'revision':integer,'modules':{'type':'object','additionalProperties':ref('KunModuleVersion')}})

schemas['KunBreakpoint']=obj({'id':st(pattern='^[A-Za-z0-9_-]{1,64}$'),'phase':st(enum=['before_model','after_model','before_tool','after_tool']),'tool':st(maxLength=256),'model':st(maxLength=160),'minStep':{'type':'integer','minimum':0,'maximum':100},'minToolCalls':{'type':'integer','minimum':0,'maximum':3200},'minFailures':{'type':'integer','minimum':0,'maximum':100},'minReportedTokens':{'type':'integer','minimum':0,'maximum':1000000000},'once':bool_},['id','phase'])
schemas['KunDebugPolicy']=obj({'breakpoints':{'type':['array','null'],'items':ref('KunBreakpoint'),'maxItems':16},'pauseTimeoutSeconds':{'type':'integer','minimum':0,'maximum':86400}})
schemas['KunDebugPause']=obj({'reason':st(),'phase':st(),'ruleIds':arr(st()),'callId':st(),'policyRevision':integer,'deadline':st(format='date-time')},['reason','phase','policyRevision'])
schemas['KunDebugState']=obj({'revision':integer,'policy':ref('KunDebugPolicy'),'hits':{'type':'object','additionalProperties':integer},'pause':ref('KunDebugPause')},['revision','policy'])
schemas['KunSnapshotRef']=obj({'sequence':integer,'runId':st(),'revision':integer},['sequence','runId','revision'])
schemas['KunValuePreview']=obj({'type':st(),'bytes':integer,'preview':st(maxLength=512),'truncated':bool_},['type','bytes','preview','truncated'])
schemas['KunSnapshotChange']=obj({'path':st(maxLength=512,description='JSON Pointer unless pathTruncated is true; bounded at 512 Unicode characters.'),'pathTruncated':bool_,'change':st(enum=['add','remove','replace']),'before':ref('KunValuePreview'),'after':ref('KunValuePreview')},['path','change'])
schemas['KunSnapshotDiff']=obj({'from':ref('KunSnapshotRef'),'to':ref('KunSnapshotRef'),'changes':arr(ref('KunSnapshotChange')),'truncated':bool_,'limit':integer,'nodeLimit':integer,'previewLimit':integer,'arrayMatch':st(enum=['position']),'redaction':st()},['from','to','changes','truncated','limit','nodeLimit','previewLimit','arrayMatch','redaction'])
schemas['KunDebugResult']=obj({'sessionId':st(),'runId':st(),'revision':integer,'sequence':integer,'kind':st(enum=['run','context','tools','budget','modules','breakpoints','actions','evidence','diff']),'data':obj(extra=True)},['sessionId','runId','revision','sequence','kind','data'])
schemas['KunHarnessConfig']=obj({'loopPolicy':st(enum=['tool-loop-v1','plan-act-v1']),'memory':st(enum=['full-history-v1','bounded-history-v1']),'planning':st(enum=['no-explicit-plan-v1','explicit-plan-v1']),'action':st(enum=['schema-action-v1']),'capability':st(enum=['fixed-catalog-v1'])},[])
schemas['KunHarnessConfig']['description']='Two installed compositions only: tool-loop-v1 pairs with no-explicit-plan-v1; plan-act-v1 pairs with explicit-plan-v1. Missing fields use the selected preset defaults. Unknown IDs and incompatible pairs are rejected. The admission config remains fixed. Administrators may explicitly switch an ordinary paused run at before_model via set_harness; effective runtimeHarness and versioned module state survive checkpoint recovery and forks. New ordinary runs reset to the configured default.'
schemas['KunConfig']=obj({'harness':ref('KunHarnessConfig'),'kind':st(enum=['codex','kun']),'endpoint':st(),'model':st(),'apiKeyEnv':st(),'systemPrompt':st(maxLength=65536),'maxSteps':{'type':'integer','minimum':1,'maximum':100},'timeoutSeconds':{'type':'integer','minimum':1,'maximum':600},'allowWrite':bool_,'allowBash':bool_,'bashPath':st(maxLength=1024),'bashApproval':st(enum=['prompt','approve']),'bashTimeoutSeconds':{'type':'integer','minimum':0,'maximum':600},'pauseBeforeModel':bool_,'budget':ref('KunBudgetLimits'),'debug':ref('KunDebugPolicy')},['kind'])
schemas['KunControl']=obj({'requestId':st(minLength=8,maxLength=128),'runId':st(),'expectedStateRevision':{'type':'integer','minimum':0},'operation':st(enum=['pause','resume','step','cancel','steer','approve','reject','set_breakpoints','set_harness']),'harness':ref('KunHarnessConfig'),'reason':st(minLength=1,maxLength=2048),'debug':ref('KunDebugPolicy'),'text':st(maxLength=262144),'callId':st(description='Required for approve/reject; must match the pending call.')},['requestId','runId','expectedStateRevision','operation'])
schemas['KunReceipt']=obj({'requestId':st(),'status':st(enum=['queued','applied','rejected']),'revision':integer},['requestId','status','revision'])
schemas['KunToolCall']=obj({'id':st(),'type':st(),'function':obj({'name':st(),'arguments':st()},['name','arguments'])},['id','type','function'])
schemas['KunMessage']=obj({'role':st(),'content':st(),'tool_calls':arr(ref('KunToolCall')),'tool_call_id':st()},['role','content'])
schemas['KunSkill']=obj({'name':st(),'path':st(),'content':st(),'hash':st()},['name','path','content','hash'])
schemas['KunState']=obj({'schemaVersion':integer,'sessionId':st(),'runId':st(),'revision':integer,'status':st(),'phase':st(),'step':integer,'messages':arr(ref('KunMessage')),'pending':arr(ref('KunToolCall')),'actions':{'type':'object','additionalProperties':st()},'config':ref('KunConfig'),'skills':arr(ref('KunSkill')),'queuedControls':arr(ref('KunControl')),'error':st()},['schemaVersion','sessionId','runId','revision','status','phase','step','config','messages'])
schemas['KunMCPStatus']=obj({'name':st(),'configRevision':st(),'transport':st(),'status':st(),'protocolVersion':st(),'toolCount':integer,'error':st()},['name','configRevision','transport','status'])
schemas['KunMCPTool']=obj({'alias':st(),'server':st(),'name':st(),'description':st(),'inputSchema':obj(extra=True),'annotations':obj(extra=True),'approvalMode':st(enum=['approve','prompt'])},['alias','server','name','inputSchema','approvalMode'])
schemas['KunToolApproval']=obj({'kind':st(enum=['builtin']),'callId':st(),'server':st(),'tool':st(),'arguments':st(),'decision':st(enum=['approve','reject'])},['callId','server','tool','arguments'])
schemas['KunState']['properties'].update({'runtimeHarness':ref('KunHarnessConfig'),'debug':ref('KunDebugState'),'harness':ref('KunHarness'),'modules':{'type':'object','additionalProperties':ref('KunModuleState')},'budget':ref('KunBudgetUsage'),'toolDefinitions':arr(obj(extra=True)),'mcp':arr(ref('KunMCPStatus')),'mcpTools':arr(ref('KunMCPTool')),'approval':ref('KunToolApproval'),'approvalPolicy':st(enum=['on-request','never'])})
schemas['KunCheckpointSelection']=obj({'sourceRunId':st(),'sequence':{'type':'integer','minimum':1},'expectedStateRevision':{'type':'integer','minimum':1},'workerEpoch':st()},['sourceRunId','sequence','expectedStateRevision','workerEpoch'])
schemas['KunRunManifest']=obj({k:st() for k in ['engineVersion','workspace','configHash','mcpHash','skillsHash','harnessHash','contextRevision']},['engineVersion','workspace','configHash','mcpHash','skillsHash','harnessHash','contextRevision'])
schemas['KunCheckpointCheck']=obj({'eligible':bool_,'reason':st(),'selection':ref('KunCheckpointSelection'),'phase':st(),'step':integer,'pending':integer,'budget':ref('KunBudgetUsage')},['eligible','reason','selection','step','pending','budget'])
schemas['KunDiagnosticScope']=obj({'sessionId':st(),'runId':st(),'through':{'type':'integer','minimum':1}},['sessionId','runId','through'])
schemas['KunState']['properties']['diagnostic']=ref('KunDiagnosticScope')
schemas['KunState']['properties'].update({'manifest':ref('KunRunManifest'),'resumedFrom':ref('KunCheckpointSelection')})
schemas['KunQueuedControl']=copy.deepcopy(schemas['KunControl'])
schemas['KunQueuedControl']['properties']['expectedStateRevision']['minimum']=-1
schemas['KunState']['properties']['queuedControls']=arr(ref('KunQueuedControl'))
schemas['Session']['properties']['runtimeKind']=st(enum=['codex','kun'])
schemas['Instance']['properties']['agentRuntime']=ref('KunConfig')
for path,method,response,body in [
 ('/instances/{iid}/agent-runtime','put',ref('Instance'),obj({'revision':integer,'config':ref('KunConfig')},['revision','config'])),
 ('/sessions/{sid}/kun/state','get',ref('KunState'),None),
 ('/sessions/{sid}/kun/query','get',ref('KunDebugResult'),None),
 ('/sessions/{sid}/kun/checkpoint','get',ref('KunCheckpointCheck'),None),
 ('/sessions/{sid}/kun/resume','post',ref('Session'),ref('KunCheckpointSelection')),
 ('/sessions/{sid}/kun/snapshots/{sequence}','get',obj({'sequence':integer,'state':ref('KunState')},['sequence','state']),None),
 ('/sessions/{sid}/kun/control','post',ref('KunReceipt'),ref('KunControl')),
]:
 op=paths[path][method]
 op['summary']='Kun independent worker: '+path.rsplit('/',1)[-1]
 op['description']='Kun 0.11：本机独立 worker；条件断点、暂停期限、只读结构化查询。checkpoint 可重开离线 worker，仅核对最近安全检查点，不执行模型/MCP；resume 需 selection 与 Idempotency-Key，新 run 沿用上下文和预算、MCP 重连后核对工具并重新审批。旧版本、未知结果、配置变化、过期 selection 不可恢复。无历史回滚；Hybrid/Live 使用独立 fork API。Plan-Act 规划与执行请求共用模型预算和四边界；purpose=plan 的结果不是最终回复。control 需当前 runId/revision；approve/reject 另需 approvals scope。'
 op['responses']['200']['content']['application/json']['schema']=response
 op['responses']['409']={'description':'Worker 离线、状态版本变化、ID 冲突或控制操作不适用；刷新状态后处理。'}
 if path.endswith('/kun/query'):
  op['parameters'] += [{'name':'kind','in':'query','required':True,'schema':st(enum=['run','context','tools','budget','modules','breakpoints','actions','evidence','diff'])},{'name':'sequence','in':'query','required':False,'schema':{'type':'integer','minimum':0},'description':'0 或省略：当前状态；正数：同一会话事件快照。查询不更改状态、不调用模型或工具。'}]
  op['parameters'] += [{'name':'fromSequence','in':'query','required':False,'schema':{'type':'integer','minimum':1},'description':'仅 diff 使用且必填；sequence 也必须大于 0。两份快照属于此会话，可跨运行。evidence 要求正数 sequence。'}]
  op['description'] += ' context 在 model.started 快照返回实际 model_request，其余为 state_context；evidence 返回精确事件；diff 返回 KunSnapshotDiff，先脱敏再比较，有界预览，不执行回滚。需要在线 worker。'
 if path.endswith('/kun/control'):
  op['description'] += ' set_breakpoints 必须带 debug，替换本 run 的规则并重置命中计数；不解除已有暂停，默认配置不变。未知条件字段被拒绝。 set_harness 仅管理员；需要 harness、reason 和精确 runId/revision。仅普通运行在 before_model 已暂停、无待处理工具/审批/控制及未知动作时允许；切换两套内置组合并重置 memory/planning，保留预算、权限、上下文和默认配置，提交后仍暂停。状态 runtimeHarness 表示本 run 的有效组合覆盖，旧快照不变，恢复和分叉保留；普通新轮次恢复默认配置。'
 if body:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 if path.startswith('/sessions/'):
  op['x-administrator-only']=False
  op['x-application-scopes']=['run' if method=='post' else 'read']
  if path.endswith('/kun/control'):
   op['x-conditional-scopes']={'approve':['approvals'],'reject':['approvals']}
   op['x-administrator-only-operations']=['set_harness']
 else:op['x-administrator-only']=True

# Administrator review records bind a retained suggestion to an immutable command.
schemas['DiagnosticProposal']=obj({'id':st(),'status':st(enum=['suggestion_only']),'sessionId':st(),'runId':st(),'through':integer,'kind':st(enum=['inspect','steer','configuration']),'reason':st(),'text':st(),'evidenceIds':arr(integer),'note':st()},['id','status','sessionId','runId','through','kind','reason','text','evidenceIds'])
schemas['DiagnosticReviewInput']=obj({'proposalEventId':{'type':'integer','minimum':1},'text':st(minLength=1,maxLength=4000)},['proposalEventId','text'])
schemas['DiagnosticReview']=obj({'id':st(),'diagnosticSessionId':st(),'proposalEventId':integer,'proposal':ref('DiagnosticProposal'),'command':ref('KunControl'),'observedStatus':st(),'observedPhase':st(),'createdAt':st(),'submittedAt':st(),'outcome':st(enum=['preview','unknown','queued','applied','rejected']),'error':st(),'receipt':ref('KunReceipt'),'receiptEventId':integer},['id','diagnosticSessionId','proposalEventId','proposal','command','observedStatus','observedPhase','createdAt','outcome'])
for path,method,response,body in [
 ('/sessions/{sid}/diagnostic/reviews','get',arr(ref('DiagnosticReview')),None),
 ('/sessions/{sid}/diagnostic/reviews','post',ref('DiagnosticReview'),ref('DiagnosticReviewInput')),
 ('/sessions/{sid}/diagnostic/reviews/{rid}/apply','post',ref('DiagnosticReview'),obj()),
]:
 op=paths[path][method]
 op['summary']='Kun diagnostic suggestion review: '+('history' if method=='get' else 'apply' if path.endswith('/apply') else 'preview')
 op['x-administrator-only']=True
 op['description']='仅管理员。只接通成功的 Kun trace_propose steer 建议；目标由宿主原始事件与固定来源确定。preview 保存审核文本和当前 runId/revision，不控制来源。apply 仅接受空对象，使用不可变预览和相同 worker requestId；状态变化拒绝，不重定向新运行。发送只排队，不继续运行或审批。queued 不表示已生效，applied 不表示业务成功。结果未知时刷新记录或重试同一 rid；不要另建预览重复发送。GET 返回此建议最近 20 条记录，结合宿主保留回执，不启动 worker。'
 op['responses']['200']['content']['application/json']['schema']=response
 op['responses']['409']={'description':'来源已改变、旧轮次、worker 离线、过期预览或控制被拒绝。'}
 op['responses']['502']={'description':'发送结果未知。查询记录或用同一 rid 重试。'}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 if method=='get':op['parameters'].append({'name':'proposalEventId','in':'query','required':True,'schema':{'type':'integer','minimum':1}})

# K3-A offline recordings. These resources are not sessions or resumable workers.
schemas['ExperimentSource']=obj({'sessionId':st(),'runId':st(),'through':integer,'workspaceId':st(),'instanceId':st(),'title':st(),'backend':st(enum=['kun'])},['sessionId','runId','through','workspaceId','instanceId','title','backend'])
schemas['ExperimentPatch']=obj({'eventId':integer,'text':st(maxLength=16000),'reason':st(maxLength=2000),'branchId':st()},['eventId','text','reason','branchId'])
schemas['ExperimentChange']=obj({'eventId':{'type':'integer','minimum':1},'operation':st(enum=['replace','restore']),'text':st(maxLength=16000),'reason':st(minLength=1,maxLength=2000)},['eventId','operation','reason'])
schemas['ExperimentBranch']=obj({'schema':{'const':1},'id':st(),'rootId':st(),'parentId':st(),'parentHash':st(),'bundleHash':st(),'contentHash':st(),'source':ref('ExperimentSource'),'title':st(),'createdAt':st(),'mode':st(enum=['record_edit']),'depth':integer,'eventCount':integer,'patches':arr(ref('ExperimentPatch')),'change':ref('ExperimentChange')},['schema','id','rootId','bundleHash','contentHash','source','title','createdAt','mode','depth','eventCount','patches'])
schemas['ExperimentSummary']=obj({k:v for k,v in schemas['ExperimentBranch']['properties'].items() if k not in ['schema','parentHash','bundleHash','patches','change']}|{'patchCount':integer},['id','rootId','contentHash','source','title','createdAt','mode','depth','eventCount','patchCount'])
schemas['ExperimentCounts']=obj({'recorded':integer,'edited':integer,'stale':integer},['recorded','edited','stale'])
schemas['ExperimentEvent']=obj({'id':integer,'index':integer,'time':st(),'method':st(),'classification':st(enum=['recorded','edited','stale']),'downstreamUnverified':bool_,'editable':bool_,'toolName':st(),'patch':ref('ExperimentPatch')},['id','index','time','method','classification','downstreamUnverified','editable'])
schemas['ExperimentDifference']=obj({'eventId':integer,'method':st(),'before':ref('ExperimentEvent'),'after':ref('ExperimentEvent')},['eventId','method','before','after'])
schemas['ExperimentCreate']=obj({'sessionId':st(),'runId':st(),'through':{'type':'integer','minimum':1},'title':st(minLength=1,maxLength=120)},['sessionId','runId','title'])
schemas['ExperimentFork']=obj({'title':st(minLength=1,maxLength=120),'expectedParentHash':st(),'change':ref('ExperimentChange')},['title','expectedParentHash','change'])
for path,method,response,body in [
 ('/experiments','post',ref('ExperimentBranch'),ref('ExperimentCreate')),
 ('/experiments','get',obj({'items':arr(ref('ExperimentSummary')),'nextOffset':integer,'hasMore':bool_},['items','nextOffset','hasMore']),None),
 ('/experiments/{eid}','get',obj({'branch':ref('ExperimentBranch'),'counts':ref('ExperimentCounts'),'lineage':arr(ref('ExperimentSummary')),'invalidation':st()},['branch','counts','lineage','invalidation']),None),
 ('/experiments/{eid}/branches','post',ref('ExperimentBranch'),ref('ExperimentFork')),
 ('/experiments/{eid}/events','get',obj({'items':arr(ref('ExperimentEvent')),'total':integer,'nextOffset':integer,'hasMore':bool_,'counts':ref('ExperimentCounts')},['items','total','nextOffset','hasMore','counts']),None),
 ('/experiments/{eid}/events/{eventId}','get',obj({'event':ref('ExperimentEvent'),'originalChunk':st(),'offset':integer,'nextOffset':integer,'totalCharacters':integer,'hasMore':bool_,'note':st()},['event','originalChunk','offset','nextOffset','totalCharacters','hasMore','note']),None),
 ('/experiments/{eid}/diff','get',obj({'before':ref('ExperimentSummary'),'after':ref('ExperimentSummary'),'items':arr(ref('ExperimentDifference')),'total':integer,'nextOffset':integer,'hasMore':bool_},['before','after','items','total','nextOffset','hasMore']),None),
]:
 op=paths[path][method];op['x-administrator-only']=True
 op['parameters']=[v for v in op['parameters'] if v['in']!='query']
 op['summary']='Offline record experiment: '+path.rsplit('/',1)[-1]
 op['description']='K3-A 仅管理员：Kun 固定单轮次已脱敏记录，非执行会话或 checkpoint。只捕获有明确 runId 的宿主记录，最多 2000 条、原始 16 MiB、单条 4 MiB，脱敏包最多 20 MiB。基线及子分支不可变；替代成功/失败工具返回文本会保守地将之后所有记录标为 stale，不自动重算依赖。每次 replace/restore 新建子分支，最多 32 层及 32 个替代值。读取、逐条查看、差异和分叉不启动 worker/模型/工具，不回滚文件或外部系统。源会话删除后记录仍保留，不提供实验删除/导入/执行接口。'
 op['responses']['200']['content']['application/json']['schema']=response
 op['responses']['400']={'description':'未知/重复参数、无效分页、标题、固定上界或缺少幂等 Key。'}
 op['responses']['404']={'description':'分支或固定记录不存在。'}
 op['responses']['409']={'description':'记录上限、后端不支持、不可编辑事件、父指纹/内容校验失败、跨基线比较或分支深度超限。'}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 if method=='get' and path!='/experiments/{eid}':
  op['parameters'] += [{'name':'offset','in':'query','schema':{'type':'integer','minimum':0,'maximum':20971520}},{'name':'limit','in':'query','schema':{'type':'integer','minimum':1,'maximum':16000 if path.endswith('/{eventId}') else 16 if path.endswith('/diff') else 50,'default':4000 if path.endswith('/{eventId}') else 16 if path.endswith('/diff') else 20}}]
 if path=='/experiments' and method=='get':op['parameters'].append({'name':'sessionId','in':'query','schema':st()})
 if path.endswith('/diff'):op['parameters'].append({'name':'against','in':'query','schema':st(),'description':'同一 rootId 的分支；省略对比父分支或自身基线。'})
 # This path lists record metadata, never the session event SSE API.
 if path.endswith('/events'):op['responses']['200']['content'].pop('text/event-stream',None)

# K3-B/C safe, single-run Hybrid and Live forks. Executable bundles never cross HTTP.
schemas['KunForkSelection']=obj({'sourceRunId':st(),'sequence':{'type':'integer','minimum':1},'through':{'type':'integer','minimum':1},'expectedStateRevision':integer,'workerEpoch':st()},['sourceRunId','sequence','through','expectedStateRevision','workerEpoch'])
schemas['KunForkCursor']=copy.deepcopy(schemas['KunForkSelection'])
schemas['KunForkCursor']['properties']['sequence']={'type':'integer','const':0,'description':'列表游标尚未选择边界，创建预览时使用 items 中的正序号。'}
schemas['KunForkOrigin']=obj({'previewId':st(),'sessionId':st(),'runId':st(),'sequence':integer,'through':integer,'bundleHash':st(),'mode':st(enum=['hybrid','live'])},['previewId','sessionId','runId','sequence','through','bundleHash','mode'])
schemas['KunLiveToolPreview']=obj({'callId':st(),'name':st(),'argumentsPreview':st(maxLength=2048),'truncated':bool_},['callId','name','argumentsPreview','truncated'])
schemas['KunLivePreview']=obj({'workspace':st(),'allowBash':bool_,'allowWrite':bool_,'approvalPolicy':st(enum=['on-request','never']),'mcpTools':integer,'pendingTools':arr(ref('KunLiveToolPreview'))},['workspace','allowWrite','approvalPolicy','mcpTools','pendingTools'])
hypothesis_props={**{k:st() for k in ['parentPreviewId','parentHash','parentBundleHash','recordHash','originalOutputHash','outputHash']},'position':{'type':'integer','minimum':0,'maximum':127},'sourceSequence':integer,'output':st(description='完整替换文本，可为空；UTF-8 字节数最多 65536。'),'reason':st(minLength=1,maxLength=1000)}
schemas['KunReplayHypothesis']=obj(hypothesis_props,list(hypothesis_props))
schemas['KunHypothesisSummary']=obj({k:v for k,v in hypothesis_props.items() if k not in ['output','reason']},[k for k in hypothesis_props if k not in ['output','reason']])
schemas['KunForkPreview']=obj({'hypothesis':ref('KunReplayHypothesis'),'live':ref('KunLivePreview'),'id':st(),'title':st(),'createdAt':st(),'hash':st(),'origin':ref('KunForkOrigin'),'targetSessionId':st(),'instruction':st(maxLength=16000),'phase':st(),'step':integer,'pending':integer,'budget':ref('KunBudgetUsage'),'limits':ref('KunBudgetLimits'),'maxSteps':integer,'recordCount':integer},['id','title','createdAt','hash','origin','targetSessionId','instruction','phase','step','pending','budget','limits','maxSteps','recordCount'])
schemas['KunForkSummary']=obj({k:v for k,v in schemas['KunForkPreview']['properties'].items() if k not in ['instruction','live']},[k for k in schemas['KunForkPreview']['required'] if k not in ['instruction','live']])
schemas['KunForkSummary']['properties']['hypothesis']=ref('KunHypothesisSummary')
schemas['KunForkState']=obj({'hypothesisHash':st(),'origin':ref('KunForkOrigin'),'inheritedStep':integer,'inheritedBudget':ref('KunBudgetUsage'),'replayCursor':integer,'replayTotal':integer},['origin','inheritedStep','inheritedBudget','replayCursor','replayTotal'])
schemas['KunState']['properties']['fork']=ref('KunForkState')
schemas['Session']['properties']['kunFork']=ref('KunForkOrigin')
for path,method,response,body in [
 ('/kun-forks/sources/{sid}','get',obj({'selection':ref('KunForkCursor'),'items':arr(obj({'sequence':integer,'phase':st(),'step':integer,'pending':integer},['sequence','phase','step','pending'])),'nextOffset':integer,'hasMore':bool_},['selection','items','nextOffset','hasMore']),None),
 ('/kun-forks','get',obj({'items':arr(ref('KunForkSummary')),'nextOffset':integer,'hasMore':bool_},['items','nextOffset','hasMore']),None),
 ('/kun-forks','post',ref('KunForkPreview'),obj({'mode':st(enum=['hybrid','live']),'sessionId':st(),'selection':ref('KunForkSelection'),'title':st(minLength=1,maxLength=120),'instruction':st(maxLength=16000)},['sessionId','selection','title'])),
 ('/kun-forks/{fid}','get',ref('KunForkPreview'),None),
 ('/kun-forks/{fid}/start','post',ref('Session'),obj({'expectedHash':st(minLength=1),'confirmLive':bool_},['expectedHash'])),
]:
 op=paths[path][method];op['x-administrator-only']=True
 op['summary']='Kun runtime fork: '+path.rsplit('/',1)[-1]
 op['description']='K3-B/C，仅管理员。来源为普通 Kun 最近已停止轮次的兼容安全边界；不支持 Codex、诊断或嵌套分叉。mode 省略为 hybrid，支持 live；固定预览绑定模式与哈希，不调用模型/MCP。Live start 必须 confirmLive=true，使用当前项目文件、重新解析技能/MCP 凭据并校验配置，重连并核对工具目录；旧的一次性审批不复用，允许重复真实副作用，不回滚文件或外部服务。已有待处理工具沿用原参数，补充指令在下一次模型请求前应用。Hybrid 工具按严格录制匹配，未命中停止，不回退 Live。继承预算和上下文；每份预览只创建一个独立单次运行，重复返回同一会话，删除后不重建。普通新轮次、检查点续跑及嵌套分叉拒绝。HTTP 不收发私有执行包；列表省略指令、Live 动作详情及假设 output/reason。假设详情包含用户填写的替换全文，录制摘要须单独读取有界节选。'
 op['parameters']=[v for v in op['parameters'] if v['in']!='query']
 op['responses']['200']['content']['application/json']['schema']=response
 for code,desc in [('400','未知/重复参数、分页/标题/指令无效、缺少指纹、Live 明确确认或幂等 Key。'),('404','来源或预览不存在。'),('409','来源未停止、边界/版本/录制不兼容、指纹或配置改变、目标已删除、运行/进程容量限制。')]:op['responses'][code]={'description':desc}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 if method=='get' and path!='/kun-forks/{fid}':
  op['parameters'] += [{'name':'offset','in':'query','schema':{'type':'integer','minimum':0,'maximum':1000000 if 'sources' in path else 20971520}},{'name':'limit','in':'query','schema':{'type':'integer','minimum':1,'maximum':50,'default':50 if 'sources' in path else 20}}]

# One immutable counterfactual output, derived exclusively from a private tape.
review_props={'position':integer,'sequence':integer,'tool':st(),'status':st(enum=['succeeded','failed']),'recordHash':st(),'outputHash':st(),'outputBytes':integer,'preview':st(maxLength=2048),'redacted':bool_,'truncated':bool_}
schemas['KunReplayReview']=obj(review_props,list(review_props))
for path,method,response,body in [
 ('/kun-forks/recordings/{fid}','get',obj({'previewId':st(),'previewHash':st(),'items':arr(ref('KunReplayReview'))},['previewId','previewHash','items']),None),
 ('/kun-forks/{fid}/hypotheses','post',ref('KunForkPreview'),obj({'expectedHash':st(minLength=1),'position':{'type':'integer','minimum':0,'maximum':127},'recordHash':st(minLength=1),'output':hypothesis_props['output'],'reason':hypothesis_props['reason'],'title':st(minLength=1,maxLength=120)},['expectedHash','position','recordHash','output','reason','title']))
]:
 op=paths[path][method];op['x-administrator-only']=True
 op['summary']='Kun 固定录制的单条假设替换'
 op['description']='仅当前版本、未含假设的 Hybrid 预览。GET 返回最多 128 条有界摘要，每条最多 2048 Unicode 字符，JSON 常见敏感字段脱敏；自由文本不保证脱敏。recordHash 绑定完整原录制，节选不是可执行原文。POST 必须 expectedHash/position/recordHash/title/reason/output（空字符串有效，缺省或 null 无效）；UTF-8 输出最多 64 KiB；拒绝与原文相同的替换。保存独立不可变子预览，原工具顺序、身份、参数、成功/失败状态、继承预算和指令不变；不启动会话、worker、模型或工具。随后通过原 start 接口核对固定 child hash 启动。保留原始 tape，并将替换标为 hypothetical/ executed=false。未命中停止；禁止 Live、叠加替换、导入 K3-A 脱敏实验。'
 op['parameters']=[v for v in op['parameters'] if v['in']!='query']
 op['responses']['200']['content']['application/json']['schema']=response
 for code,desc in [('400','缺少字段、无效文本/标题、同值替换、未知字段/参数或幂等 Key。'),('403','仅管理员可读写假设预览。'),('404','父预览不存在。'),('409','父指纹或录制指纹不符、版本不兼容、Live 或已有假设。'),('413','新分叉包超过 4 MiB，或响应超限。')]:op['responses'][code]={'description':desc}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}

# K3 descriptive comparisons use immutable previews and retained host events only.
nullable_int={'type':['integer','null']}
schemas['KunCompareReply']=obj({'text':st(maxLength=2048),'characters':integer,'truncated':bool_,'hash':st(),'eventId':integer,'sequence':integer},['text','characters','truncated','hash','eventId','sequence'])
schemas['KunCompareTool']=obj({'name':st(),**{k:integer for k in ['dispatched','replayed','hypothetical','failed','declined','unsettled']}},['name','dispatched','replayed','hypothetical','failed','declined','unsettled'])
compare_hypothesis={**{k:st() for k in ['parentPreviewId','hash','originalOutputHash','outputHash']},'position':integer,'sourceSequence':integer,'status':st(enum=['applied','not_reached','unknown']),'eventId':integer}
schemas['KunCompareHypothesis']=obj(compare_hypothesis,[k for k in compare_hypothesis if k!='eventId'])
compare_side={'hypothesis':ref('KunCompareHypothesis'),'previewId':st(),**{k:st() for k in ['sessionId','runId','mode','status']},**{k:integer for k in ['through','afterSequence','lastSequence','eventCount','firstEventId','lastEventId','modelCalls','planningCalls','modelCompletions','reportedTokens','usageMissing']},'complete':bool_,'harness':ref('KunHarness'),'tokenUsageComplete':bool_,'activeMillis':nullable_int,'waitMillis':nullable_int,'tools':arr(ref('KunCompareTool')),'lastReply':{'anyOf':[ref('KunCompareReply'),{'type':'null'}]},'warnings':arr(st())}
schemas['KunCompareSide']=obj(compare_side,[k for k in compare_side if k not in ['previewId','hypothesis']])
schemas['KunForkComparison']=obj({'hash':st(),'schema':{'type':'integer','const':1},'previewId':st(),'against':st(),'readOnly':{'const':True},'benchmark':{'const':False},'baseline':obj({'hash':st(),'sessionId':st(),'runId':st(),'sequence':integer,'through':integer,'model':st(),'harness':ref('KunHarness'),'step':integer,'budget':ref('KunBudgetUsage')},['hash','sessionId','runId','sequence','through','model','harness','step','budget']),'left':ref('KunCompareSide'),'right':ref('KunCompareSide'),'delta':obj({k:nullable_int for k in ['modelCalls','reportedTokens','activeMillis','waitMillis']},['modelCalls','reportedTokens','activeMillis','waitMillis']),'warnings':arr(st())},['hash','schema','previewId','against','readOnly','benchmark','baseline','left','right','delta','warnings'])
op=paths['/kun-forks/comparisons/{fid}']['get']
op['x-administrator-only']=True
op['summary']='Kun 来源与分支的固定范围对照'
op['description']='只读管理员接口，不启动/恢复 worker，不连接模型/MCP，不读取项目文件。默认左侧为来源安全点之后至预览 through 的执行，右侧为目标分支；against 可指定同一来源、快照与截止的另一预览。不比较任意会话。leftThrough/rightThrough 是各自宿主日志上界，省略时固定当前值，重复查询应保留响应值（含零）；不是 worker 序号。完整且已结束的日志才计算调用差值；用量缺失、结束预算缺失或记录缺口时返回 null，不按零计算。区分真实工具派发/原录制回放/人工假设替换/失败/拒绝/未见结果；假设包含指纹和 applied/not_reached/unknown 及使用事件；最后新增回复最多 2048 Unicode 字符，带事件证据。继承用量单列。没有任务质量评分、实际费用、优化收益结论、文件产物对比或外部环境快照。每侧最多 4096 事件、32 MiB 总载荷、8 MiB 单事件，超限返回 413；全响应最多 4 MiB。'
op['parameters'] += [{'name':'against','in':'query','schema':st(maxLength=128),'description':'同一基线的另一分叉预览 ID；省略或空串表示来源运行。'}]+[{'name':k,'in':'query','schema':{'type':'integer','minimum':0},'description':'固定宿主事件上界，零也是有效的空范围。'} for k in ['leftThrough','rightThrough']]
op['responses']['200']['content']['application/json']['schema']=ref('KunForkComparison')
for code,description in [('400','无效、未知或重复参数；同一分支与自身比较。'),('403','应用和成员不允许读取该管理员对照。'),('404','分叉预览不存在。'),('409','基线不同、游标无效或证据身份不一致。'),('413','保留记录或响应超过有界读取限制。')]:op['responses'][code]={'description':description}

# Fixed host-side rubric scoring; no execution or independent validation claim.
rule_kind=st(enum=['reply_contains','reply_not_contains','reply_equals'])
rule_status=st(enum=['pass','fail','unknown'])
score_number={'type':['number','null'],'minimum':0,'maximum':100}
schemas['KunReplyRule']=obj({'kind':rule_kind,'value':st(minLength=1,maxLength=2048)},['kind','value'])
rubric_props={'schema':{'const':1},'evaluator':{'const':'reply-rules-v1'},**{k:st() for k in ['id','hash','title','createdAt','previewId','baselineHash']},'ruleCount':{'type':'integer','minimum':2,'maximum':13},'rules':{'type':'array','items':ref('KunReplyRule'),'minItems':1,'maxItems':12}}
schemas['KunRubric']=obj(rubric_props,list(rubric_props))
schemas['KunRubricSummary']=obj({k:rubric_props[k] for k in ['id','hash','title','createdAt','baselineHash','ruleCount']},['id','hash','title','createdAt','baselineHash','ruleCount'])
schemas['KunRuleResult']=obj({'index':integer,'kind':st(enum=['run_completed','reply_contains','reply_not_contains','reply_equals','file_exists','file_contains','file_equals','file_sha256','workspace_fixture_ready']),'status':rule_status,'reason':st(),'eventId':integer},['index','kind','status','reason'])
schemas['KunEvaluationReply']=obj({'status':st(enum=['available','missing','incomplete','too_large']),'hash':st(),'eventId':integer,'sequence':integer,'bytes':integer},['status','bytes'])
evaluation_side={'status':rule_status,**{k:integer for k in ['passed','failed','unknown','total']},'score':score_number,'reply':ref('KunEvaluationReply'),'results':arr(ref('KunRuleResult'))}
schemas['KunEvaluationSide']=obj(evaluation_side,list(evaluation_side))
evaluation_props={'schema':{'const':1},'evaluator':{'const':'reply-rules-v1'},**{k:st() for k in ['id','hash','createdAt','previewId']},'rubric':ref('KunRubric'),'comparison':ref('KunForkComparison'),'left':ref('KunEvaluationSide'),'right':ref('KunEvaluationSide'),'scoreDelta':{'type':['number','null'],'minimum':-100,'maximum':100},'independentValidation':{'const':False},'warnings':arr(st())}
schemas['KunEvaluation']=obj(evaluation_props,list(evaluation_props))
evaluation_summary={**{k:st() for k in ['id','hash','title','createdAt','against']},'leftStatus':rule_status,'rightStatus':rule_status}
schemas['KunEvaluationSummary']=obj(evaluation_summary,list(evaluation_summary))
for path,method,response,body in [
 ('/kun-rubrics','post',ref('KunRubric'),obj({'previewId':st(minLength=1),'expectedPreviewHash':st(minLength=1),'title':st(minLength=1,maxLength=120),'rules':rubric_props['rules']},['previewId','expectedPreviewHash','title','rules'])),
 ('/kun-rubrics','get',obj({'items':arr(ref('KunRubricSummary')),'nextOffset':integer,'hasMore':bool_},['items','nextOffset','hasMore']),None),
 ('/kun-rubrics/{rid}','get',ref('KunRubric'),None),
 ('/kun-evaluations','post',ref('KunEvaluation'),obj({**{k:st(minLength=1) for k in ['rubricId','expectedRubricHash','previewId','expectedComparisonHash']},'against':st(maxLength=128),**{k:{'type':'integer','minimum':0} for k in ['leftThrough','rightThrough']}},['rubricId','expectedRubricHash','previewId','expectedComparisonHash','leftThrough','rightThrough'])),
 ('/kun-evaluations','get',obj({'items':arr(ref('KunEvaluationSummary')),'nextOffset':integer,'hasMore':bool_},['items','nextOffset','hasMore']),None),
 ('/kun-evaluations/{eid}','get',ref('KunEvaluation'),None)
]:
 op=paths[path][method];op['x-administrator-only']=True
 op['summary']='Kun 固定规则与评分报告'
 op['description']='管理员专用；不启动 worker/模型/工具，不读项目文件。规则绑定完整来源基线，预览 hash 必須一致；1–12 条文本规则，逐字匹配（大小写、空白与 Unicode 编码敏感），每条最多 2048 字符，合计最多 16 KiB，禁止重复和全空白规则。另固定加入运行成功结束项，所有项等权。评分请求显式提交 rubric hash、comparison hash 和两侧宿主上界，零不得省略；同一次有界日志读取产生摘要与完整回复评分，记录变化则 409。评分只用最后一次非规划执行响应的新增 assistant 文本，后续请求/空响应/工具调用/拒绝会使早先答案不再合格，不评继承文本。回复最多 256 KiB，超限或日志不完整为 unknown；完整日志没有最终回复则文本规则失败（含不包含规则）。有未知项时 score/scoreDelta 为 null；有确定失败时总体 fail，否则有未知为 unknown，全部通过才 pass。分数只反映规则项通过比例，不是事实验证、产物验收、独立测试集或优化收益。报告保存规则、比较摘要、结果及证据指纹，不保存完整回复；GET 已保存报告不依赖来源日志仍存在，但事件链接依赖留存。规则及报告不可改写，无删除/自动执行/模型裁判接口。'
 op['parameters']=[v for v in op['parameters'] if v['in']!='query']
 if method=='get' and '{' not in path:
  op['parameters'] += [{'name':'previewId','in':'query','required':True,'schema':st(minLength=1,maxLength=128),'description':'rubrics 列出同基线规则，evaluations 列出以此预览为右侧的报告。'},{'name':'offset','in':'query','schema':{'type':'integer','minimum':0,'maximum':20971520}},{'name':'limit','in':'query','schema':{'type':'integer','minimum':1,'maximum':50,'default':20}}]
 op['responses']['200']['content']['application/json']['schema']=response
 for code,desc in [('400','缺少/未知字段、规则/查询参数无效、缺少明确固定上界或幂等 Key。'),('403','应用与成员不得访问评分规则和报告。'),('404','规则、预览或报告不存在。'),('409','来源基线不符、指纹改变、日志删除/变更或持久化内容校验失败。'),('413','日志有界读取或 4 MiB 响应上限。')]:op['responses'][code]={'description':desc}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}

# Immutable fixed-input task sets; these routes never execute a case.
task_case={'key':st(minLength=1,maxLength=64,pattern='^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'),'title':st(minLength=1,maxLength=120),'input':st(minLength=1,maxLength=8192),'rules':rubric_props['rules']}
schemas['KunArtifactRule']=obj({'path':st(minLength=1,maxLength=512,description='Workspace-relative path using /; traversal, device names and special paths rejected'),'kind':st(enum=['file_exists','file_contains','file_equals','file_sha256']),'value':st(maxLength=8192,description='At most 8 KiB UTF-8; omitted/empty for exists; empty equals is allowed')},['path','kind'])
schemas['KunArtifactResult']=obj({'index':integer,'path':st(),'kind':st(),'status':rule_status,'reason':st(),'bytes':integer,'sha256':st()},['index','path','kind','status','reason'])
schemas['KunArtifactEvidence']=obj({'rulesHash':st(),'results':arr(ref('KunArtifactResult'))},['rulesHash','results'])
schemas['KunFixtureFile']=obj({'path':st(minLength=1,maxLength=512),'content':st(maxLength=32768,description='UTF-8 text up to 32 KiB; no NUL')},['path','content'])
schemas['KunWorkspaceFixture']=obj({'files':{'type':'array','maxItems':16,'items':ref('KunFixtureFile'),'description':'At most 128 KiB content total. Empty list requests an empty fresh evaluation directory.'}},['files'])
schemas['KunWorkspaceFixtureState']=obj({'mode':{'const':'isolated-fixture-v1'},'root':st(),'hash':st(),'fileCount':integer,'bytes':integer},['mode','root','hash','fileCount','bytes'])
schemas['KunTaskCase']=obj(task_case,list(task_case))
schemas['KunTaskCase']['properties']['workspaceFixture']=ref('KunWorkspaceFixture')
schemas['KunTaskCase']['properties']['artifactRules']={'type':'array','items':ref('KunArtifactRule'),'maxItems':8,'description':'Optional predeclared file checks, captured once at successful completion. Missing evidence is unknown. Each regular file is limited to 1 MiB.'}
task_input={'title':st(minLength=1,maxLength=120),'cases':{'type':'array','items':ref('KunTaskCase'),'minItems':1,'maxItems':30}}
schemas['KunTaskSetInput']=obj(task_input,list(task_input))
task_props={'schema':{'const':1},'evaluator':{'const':'reply-rules-v1'},**{k:st() for k in ['id','hash','title','createdAt']},'caseCount':{'type':'integer','minimum':1,'maximum':30},'cases':task_input['cases']}
schemas['KunTaskSet']=obj(task_props,list(task_props))
task_summary={k:task_props[k] for k in ['id','hash','title','createdAt','caseCount']}
schemas['KunTaskSetSummary']=obj(task_summary,list(task_summary))
for path,method,response in [('/kun-task-sets','post',ref('KunTaskSet')),('/kun-task-sets','get',obj({'items':arr(ref('KunTaskSetSummary')),'nextOffset':integer,'hasMore':bool_},['items','nextOffset','hasMore'])),('/kun-task-sets/{tid}','get',ref('KunTaskSet'))]:
 op=paths[path][method];op['x-administrator-only']=True;op['summary']='Kun 固定输入任务集'
 op['description']='管理员专用。保存不可变的 1–30 个有序案例，每个案例包含唯一 ASCII 标识、标题、完整固定输入与 1–12 条文本规则；固定要求运行成功结束。标识大小写敏感，禁止重复；输入最多 8192 Unicode 字符/32 KiB UTF-8，每案例规则文本最多 16 KiB，总文本最多 256 KiB。保留原有空白，不执行输入、正则、脚本、模型或工具。创建只接受 title/cases，身份、指纹、时间均由服务端生成；无原位修改或删除；执行与评分通过单独的案例运行接口。查看完整对象校验指纹；列表只投影有界元数据，不返回输入或规则正文。定义本身不是 K4 成绩；K4 另行固定验证批次和评分报告。'
 op['parameters']=[v for v in op['parameters'] if v['in']!='query']
 if method=='get' and '{' not in path:
  op['parameters'] += [{'name':'offset','in':'query','schema':{'type':'integer','minimum':0,'maximum':20971520}},{'name':'limit','in':'query','schema':{'type':'integer','minimum':1,'maximum':50,'default':20}}]
 if method=='post':op['requestBody']={'required':True,'content':{'application/json':{'schema':ref('KunTaskSetInput')}}}
 op['responses']['200']['content']['application/json']['schema']=response
 for code,desc in [('400','字段、案例、规则、总量或查询参数无效；缺少幂等 Key。'),('403','应用与成员不得访问任务集。'),('404','任务集不存在。'),('409','持久化内容校验失败或幂等 Key 用于不同请求。')]:op['responses'][code]={'description':desc}

# Unified read-only debug facade. Existing Kun aliases retain their response shape.
debug_kinds=['overview','run','events','event','context','tools','budget','modules','breakpoints','actions','snapshot','evidence','diff','runs','steps','step','issues','statistics','llm_requests','llm_request','observations','activity','transcript']
schemas['DebugCapability']=obj({'supported':bool_,'available':bool_,'reason':st()},['supported','available'])
schemas['DebugCapabilities']=obj({'sessionId':st(),'backend':st(enum=['codex','kun']),'readOnly':{'const':True},'queries':{'type':'object','additionalProperties':ref('DebugCapability')},'hostEventCursor':st(),'workerSequence':st()},['sessionId','backend','readOnly','queries','hostEventCursor','workerSequence'])
schemas['DebugEventMeta']=obj({'id':integer,'time':st(),'direction':st(),'method':st(),'bytes':integer},['id','time','direction','method','bytes'])
schemas['DebugEventPage']=obj({'events':arr(ref('DebugEventMeta')),'through':integer,'nextCursor':integer,'hasMore':bool_},['events','through','nextCursor','hasMore'])
schemas['DebugEventChunk']=obj({'eventId':integer,'text':st(),'offset':integer,'nextOffset':integer,'totalCharacters':integer,'hasMore':bool_,'encoding':st()},['eventId','text','offset','nextOffset','totalCharacters','hasMore','encoding'])
schemas['DebugRun']=obj({'id':st(),'question':st(),'status':st(),'start':st(),'end':st(),'inputEventId':integer,'association':st(enum=['observed','reconstructed','inferred','missing']),'eventIds':arr(integer)},['id','question','status','start','inputEventId','association','eventIds'])
schemas['DebugStep']=obj({'id':st(),'runId':st(),'type':st(),'title':st(),'status':st(),'start':st(),'end':st(),'durationMs':integer,'reportedDurationMs':integer,'point':bool_,'eventIds':arr(integer),'preview':obj(extra=True),'previewOnly':bool_,'clock':st(),'association':st(enum=['observed','reconstructed','inferred','missing']),'startObserved':bool_,'endObserved':bool_,'missing':arr(st()),'issues':arr(st()),'previewTruncated':bool_,'evidenceTruncated':bool_,'workerSequences':arr(integer)},['id','runId','type','title','status','point','eventIds','preview','previewOnly','clock','association','startObserved','endObserved','missing','issues','previewTruncated','evidenceTruncated'])
# Timing is a runtime lifecycle projection; HTTP/WebSocket observations are not
# added to runtime step work, and valid wall intervals remain separate.
schemas['DebugRunTiming']=obj({'runId':st(),'status':st(),'start':st(),'end':st(),'durationMs':integer,'observedElapsedMs':integer,'clock':st(enum=['host_journal','kun_worker']),'startMethod':st(description='保留的开始方法；run/input 为宿主提交起点，turn/started 为原生执行起点，kun/run.started 为 worker 起点'),'endMethod':st(description='同一时钟内保留的终态方法；与 startMethod 一起说明区间依据'),'startObserved':bool_,'endObserved':bool_,'complete':bool_,'issues':arr(st())},['runId','status','clock','startObserved','endObserved','complete','issues'])
schemas['DebugTypeTiming']=obj({'type':st(),'stepCount':integer,'completeDurationSteps':integer,'withoutCompleteDuration':integer,'workDurationMs':integer},['type','stepCount','completeDurationSteps','withoutCompleteDuration','workDurationMs'])
schemas['DebugSlowStep']=obj({'id':st(),'runId':st(),'title':st(),'type':st(),'status':st(),'durationMs':integer,'clock':st(),'association':st(enum=['observed','reconstructed','inferred','missing'])},['id','runId','title','type','status','durationMs','clock','association'])
schemas['DebugTimingSummary']=obj({'runs':arr(ref('DebugRunTiming')),'byType':arr(ref('DebugTypeTiming')),'slowestSteps':arr(ref('DebugSlowStep')),'knownWorkDurationMs':integer,'completeDurationSteps':integer,'withoutCompleteDuration':integer,'pointSteps':integer},['runs','byType','slowestSteps','knownWorkDurationMs','completeDurationSteps','withoutCompleteDuration','pointSteps'])
schemas['DebugStatistics']=obj({'steps':integer,'byStatus':{'type':'object','additionalProperties':integer},'byType':{'type':'object','additionalProperties':integer},'attentionSteps':integer,'completeDurationSteps':integer,'withoutCompleteDuration':integer,'sumRecordedDurationsMs':integer,'sessionId':st(),'snapshotThrough':integer,'projectionVersion':integer,'durationNote':st(),'outcomeNote':st(),'timing':ref('DebugTimingSummary')},['steps','byStatus','byType','attentionSteps','completeDurationSteps','withoutCompleteDuration','sumRecordedDurationsMs','sessionId','snapshotThrough','projectionVersion','durationNote','outcomeNote','timing'])
schemas['DebugResult']=obj({'sessionId':st(),'backend':st(enum=['codex','kun']),'source':st(enum=['host_session','host_journal','host_projection','http_observation','kun_worker','unified_observation']),'kind':st(enum=debug_kinds),'through':integer,'runId':st(),'revision':integer,'sequence':integer,'data':{'description':'observations 时为 UnifiedObservationPage；activity 时为 UnifiedActivityPage；transcript 时为 TranscriptPage；statistics 时为 DebugStatistics；其余 kind 沿既有查询结构。'}},['sessionId','backend','source','kind','data'])
schemas['DebugResult']['allOf']=[{'if':{'properties':{'kind':{'const':'statistics'}},'required':['kind']},'then':{'properties':{'data':ref('DebugStatistics')}}}]
for suffix,response in [('capabilities','DebugCapabilities'),('query','DebugResult')]:
 op=paths['/sessions/{sid}/debug/'+suffix]['get']
 op['summary']='Unified read-only debug '+suffix
 op['description']='只读；应用凭据需 read 与会话归属，成员需项目授权。Codex 支持 overview/run（宿主概况，无 revision/sequence）、events/event（宿主保留事件）、runs/steps/step/issues/statistics（生命周期记录重建）及 llm_requests/llm_request（已保留的 HTTP 观测）；内部快照/上下文等仍返回 409 debug_unsupported。Kun 内部查询需在线 worker；不启动/恢复进程，不调用模型或工具，不写入对话。source 区分 host_session、host_journal、host_projection、http_observation、kun_worker。重建步骤不等于完整模型内部状态。先查询 capabilities；supported 与 available 区分支持情况与当前可用性。响应最大 4 MiB，超限返回 413。'
 op['x-administrator-only']=False;op['x-application-scopes']=['read']
 op['responses']['200']['content']['application/json']['schema']=ref(response)
 op['responses']['400']={'description':'无效、重复、未知、不适用参数或越界游标'}
 op['responses']['404']={'description':'会话或此会话的宿主事件不存在'}
 op['responses']['409']={'description':'不支持此能力，Kun worker 离线或快照查询被拒绝'}
 op['responses']['413']={'description':'响应超过 4 MiB 或单个宿主事件解析前超过 8 MiB；重建超过 20000 生命周期事件或 64 MiB'}
 if suffix=='capabilities':continue
 op['parameters'].append({'name':'kind','in':'query','required':True,'schema':st(enum=debug_kinds)})
 selectors=[('sequence',0,None,'Kun worker 序号。run/context/tools/budget/modules/breakpoints/actions 省略或 0 表示当前；snapshot/evidence/diff 要求正数。不是宿主事件 ID。'),('fromSequence',1,None,'仅 diff 使用且必填；与 sequence 属于同一会话。'),('after',0,None,'仅 events；宿主事件 ID 下界，不包含；默认 0。'),('through',0,None,'用于 events/event、五种重建查询和 llm_requests/llm_request；省略时固定当前宿主事件上界（event 默认不限上界）。后续分页必须原样保留响应 through，包括 0。不接受大于当前已保留最大 ID 的值。'),('eventId',1,None,'event/llm_request 必填，严格属于此会话的宿主事件 ID。llm_request 仅接受 llm/exchange 事件。'),('offset',0,2147483647,'event 为脱敏 JSON 的 Unicode 字符偏移；llm_request 正文为字节偏移，metadata 仅接受 0，*_chunks 为采集片段偏移，*_messages 为消息偏移，*_payload 为选定消息的字节偏移；runs/steps/issues/llm_requests 为记录偏移。默认 0。'),('limit',1,16000,'events 默认 50、最大 200；event 默认 4000、最大 16000 字符；runs/steps/issues 默认 50、最大 50；llm_requests 默认 25、最大 50；llm_request 正文默认 4000、最大 16000 字节，*_chunks 和 *_messages 默认/最大 50，*_payload 默认 4000、最大 16000 字节。其他 kind 不接受。')]
 for name,minimum,maximum,description in selectors:
  schema={'type':'integer','minimum':minimum}
  if maximum is not None:schema['maximum']=maximum
  op['parameters'].append({'name':name,'in':'query','required':False,'schema':schema,'description':description})
 op['parameters'].append({'name':'sort','in':'query','required':False,'schema':st(enum=['recorded','duration_desc','duration_asc']),'description':'仅 steps/issues；默认 recorded。耗时排序先覆盖全部筛选结果，再分页；没有完整耗时的步骤排在已知耗时之后，顺序稳定。statistics 的 timing 包含整轮区间、按类型工作量与最多十个最慢步骤；并行步骤合计不是整轮经过时间。'})
 for name,maximum,description in [('runId',256,'steps/step/issues/statistics 的所属轮次，存在性与 step 归属均核对；llm_requests/llm_request 按已记录 labels.runId 精确筛选，不猜测缺失关联。'),('type',256,'steps/issues/statistics 的准确类型匹配。'),('status',256,'steps/issues/statistics 的准确状态匹配。'),('query',1000,'steps/issues/statistics 的脱敏预览字面子串搜索，不是完整输出搜索。'),('stepId',256,'step 必填，由 steps 返回的 step-宿主事件ID。')]:
  op['parameters'].append({'name':name,'in':'query','required':False,'schema':st(maxLength=maximum),'description':description})
 op['parameters'].append({'name':'section','in':'query','required':False,'schema':st(enum=['metadata','request','response','websocket_upstream','websocket_client','request_chunks','response_chunks','websocket_upstream_chunks','websocket_client_chunks','websocket_upstream_messages','websocket_client_messages','websocket_upstream_payload','websocket_client_payload']),'description':'仅 llm_request；默认 metadata。正文返回 bodyBase64（精确字节）和 text（UTF-8 显示），*_chunks 读取采集片段元数据；采集片段不是 SSE/WebSocket 消息边界。*_messages 为只读解码消息列表，*_payload 按 messageIndex 读取解码载荷；压缩消息保留压缩字节并显式标记，不伪造文本。'})
 op['parameters'].append({'name':'messageIndex','in':'query','required':False,'schema':{'type':'integer','minimum':0,'maximum':4095},'description':'仅 llm_request 的 websocket_upstream_payload/websocket_client_payload；默认 0。其余 section 即使显式传 0 也拒绝。'})
 op['description']+=' llm_requests/llm_request 的 source=http_observation。列表只返回已保留观测的摘要；缺记录不代表没有上游请求。请求详情以 metadata、request/response 和 websocket 方向分块读取；正文 offset/limit 为字节，跨块精确恢复须拼接 bodyBase64 解码后的字节，不可拼接可能替换无效 UTF-8 的 text。标记 complete、truncated、incomplete 与 captureLoss，不能将有限采集判为完整。元数据上限 512 KiB，查询期限 8 秒。WebSocket 只读解码最多读取 32 MiB 原始帧，聚合载荷最多 16 MiB、4096 消息和 16384 帧；部分/压缩/非法帧明确标记。'
 op['description']+=' runs/steps/step/issues/statistics 的 through 是宿主固定范围，source=host_projection，最多 20000 生命周期记录/64 MiB、单记录 8 MiB、查询索引期限 8 秒；超限 413，不返回不完整统计。 step.data 为 DebugStep；列表按首次来源事件顺序，issues 为确定性信号而非根因诊断。'
 op['description']+=' events.data 为 DebugEventPage，仅元数据，不加载正文；event.data 为 DebugEventChunk，单事件超过 8 MiB 返回 413。历史查询从 through/sequence 固定，但不同请求不承诺组成跨数据源原子快照。未知和不适用字段即使为 0 也拒绝。'

for path,ops in list(paths.items()):
 if path.split('/')[1] not in ['sessions','workspaces','requests']:continue
 for method,op in ops.items():
  if method not in ['get','post'] or not op.get('x-application-scopes'):continue
  projected=copy.deepcopy(op);projected['operationId']='member_'+op['operationId']
  projected.pop('x-application-scopes',None);projected['x-personal-user-only']=True
  projected['parameters'].insert(0,{'name':'grantId','in':'path','required':True,'schema':st()})
  projected['description']='个人访问码或成员 Cookie。grantId 必须属于当前用户；仅允许授权应用项目。viewer 仅 GET；runner 可提交、上传、审批。任务和文件在同项目共享。变更为本机执行后禁止成员写入。'
  paths.setdefault('/member/{grantId}'+path,{})[method]=projected


schemas['ImageBuild']=obj({k:st() for k in ['id','instanceId','name','dockerfile','reference','created','updated','started','finished','contextSha256','imageId','imageVersionId','error','scope','source','profileId','codexVersion','platformOS','platformArch','sourceBuildId']}|{'offlineReady':bool_,'status':st(enum=['draft','queued','running','canceling','canceled','interrupted','failed','succeeded']),'files':integer,'contextBytes':integer,'timeoutMinutes':integer,'noCache':bool_,'logTruncated':bool_},['id','instanceId','name','status','dockerfile','reference','contextSha256','files','contextBytes','timeoutMinutes','noCache','logTruncated'])
for path,ops in paths.items():
 if '/builds' not in path:continue
 for method,op in ops.items():
  op['x-administrator-only']=True
  op['description']='仅管理员。上传只创建 draft；显式 start 入队，全局串行。重复 start 返回同一任务，不重复执行。重启后未完成任务标为 interrupted，不自动重跑。完成后清理上下文，保留元数据与最多 4 MiB 日志。构建结果不自动选择或部署。'
  schema=arr(ref('ImageBuild')) if method=='get' and path.endswith('/builds') else ref('ImageBuild')
  if path.endswith('/log'):
   schema=obj({'text':st(),'next':integer,'status':st(),'truncated':bool_},['text','next','status','truncated'])
   op['parameters'].append({'name':'after','in':'query','schema':{'type':'integer','minimum':0,'maximum':4194304},'description':'字节偏移；每次最多返回 64 KiB，next 为后续偏移。'})
  if method=='delete':schema=obj({'ok':bool_},['ok'])
  op['responses']['200']['content']['application/json']['schema']=schema
  if method=='post' and path.endswith('/builds'):
   op['requestBody']={'required':True,'content':{'multipart/form-data':{'schema':obj({'file':st(format='binary',description='ZIP 最大 32 MiB；解压 128 MiB，4000 条目。禁止符号链接及路径穿越。'),'name':st(maxLength=120),'dockerfile':st(default='Dockerfile'),'timeoutMinutes':{'type':'integer','minimum':1,'maximum':120,'default':30},'noCache':bool_},['file'])}}}


schemas['ResourceRef']=obj({'kind':st(),'id':st(),'version':st()},['kind','id'])
schemas['ResourceScope']=obj({k:st() for k in ['instanceId','workspaceId','sessionId','taskId']})
schemas['ResourceConfiguration']=obj({'backend':st(),'state':st(enum=['declared','configured','unsupported']),'nativeFormat':st(),'names':arr(st())},['backend','state'])
schemas['ResourcePolicy']=obj({'sandbox':st(),'approvalPolicy':st(),'reviewer':st(),'networkAccess':bool_},['sandbox','approvalPolicy','reviewer'])
schemas['ResourceDescriptor']=obj({'ref':ref('ResourceRef'),'owner':ref('ResourceScope'),'storage':st(enum=['reference','managed','snapshot']),'source':obj({'system':st(),'id':st()},['system','id']),'versionKind':st(enum=['binding','content','live']),'configuration':ref('ResourceConfiguration'),'policy':ref('ResourcePolicy')},['ref','owner','storage','source','versionKind'])
schemas['ResourceBinding']=obj({'role':st(),'ref':ref('ResourceRef'),'access':st(enum=['read','write'])},['role','ref','access'])
schemas['ResourceManifest']=obj({'schema':{'const':1},'scope':ref('ResourceScope'),'resources':arr(ref('ResourceDescriptor')),'bindings':arr(ref('ResourceBinding'))},['schema','scope','resources','bindings'])
# Run history refers to declarations frozen at admission and native acknowledgments within the chosen cursor.
schemas['ConfigurationRevision']=obj({
 'id':st(pattern='^[0-9a-f]{64}$'),'schemaVersion':{'const':1},'basis':st(const='declared_at_admission'),
 'instanceId':st(),'instanceRevision':integer,'workspaceId':st(),'engine':st(),'defaultModel':st(),
 'environment':obj({'id':st(),'revision':integer,'spec':ref('ExecutionSpec')},['spec']),
 'provider':obj({'source':st(),'revision':integer,'state':st(),'model':st(),'wireAPI':st()},['source','state']),
 'bindings':arr(obj({'role':st(),'access':st(enum=['read','write']),'resource':ref('ResourceDescriptor')},['role','access','resource']))
},['id','schemaVersion','basis','instanceId','instanceRevision','workspaceId','engine','environment','provider','bindings'])
schemas['RunAttribution']=obj({k:st() for k in [
 'sessionId','runId','taskId','workspaceId','instanceId','engine','requestedModel','executionMode','environmentId','participationId','configurationRevisionId'
]}|{'schemaVersion':integer,'instanceRevision':integer,'basis':st(enum=['declared_at_admission','legacy_evidence']),'inputEventId':integer,'admittedAt':st(format='date-time'),
 'participation':obj({'id':st(),'ordinal':integer,'previousId':st()},['id','ordinal']),
 'native':obj({'nativeSessionId':st(),'nativeRunId':st(),'sourceEventId':integer,'source':st()},['nativeSessionId','nativeRunId','sourceEventId','source'])},
 ['sessionId','runId','basis','inputEventId','admittedAt'])
schemas['RunConfigurationView']=obj({'run':ref('RunAttribution'),'configurationRevision':{'oneOf':[ref('ConfigurationRevision'),{'type':'null'}]}},['run','configurationRevision'])
runConfigOperation=paths['/sessions/{sid}/configuration']['get']
runConfigOperation['description']='省略 runId 时检查当前配置。提供 runId 时仅查询本会话的历史准入声明和已确认的原生事件，不探测当前引擎。旧记录中缺失的数据保持未知。'
runConfigOperation['parameters'].extend([
 {'name':'runId','in':'query','schema':st(maxLength=256),'description':'选择此会话中已记录的执行'},
 {'name':'through','in':'query','schema':{'type':'integer','minimum':0},'description':'省略时读取最新证据；显式 0 表示空历史。超过会话最大游标返回 400'}])
runConfigOperation['responses']['200']['content']['application/json']['schema']={'oneOf':[ref('Configuration'),ref('RunConfigurationView')]}
schemas['RunArtifacts']=obj({'sessionId':st(),'runId':st(),'workspaceId':st(),'basis':st(const='changed_outputs_at_completion'),
 'files':arr(obj({'path':st(),'sha256':st(pattern='^[0-9a-f]{64}$')},['path','sha256']))},['sessionId','runId','workspaceId','basis','files'])
schemas['TaskStateView']=obj({k:st() for k in ['id','sessionId','runId','status','created','updated','startedAt','finishedAt']}|{'cancelRequested':bool_},['id','sessionId','status','cancelRequested','created','updated'])
schemas['TaskRuntimeView']=obj({k:st() for k in ['kind','executionMode','environmentId','sessionId','runId','threadId','turnId']}|{'nativeAssociation':st(enum=['not_started','current_run','unavailable'])},['kind','executionMode','sessionId','nativeAssociation'])
schemas['TaskResourceView']=obj({'schema':{'const':1},'observedAt':st(),'stateSource':{'const':'platform_sqlite'},'availability':st(enum=['available','unavailable']),'unavailableReason':st(),'configurationBasis':st(enum=['current_bindings','unavailable']),'task':ref('TaskStateView'),'runtime':ref('TaskRuntimeView'),'artifacts':ref('RunArtifacts'),'resources':ref('ResourceManifest')},['schema','observedAt','stateSource','availability','configurationBasis','task','resources'])
schemas['TaskResourceExport']=obj({'taskId':st(),'observedAt':st(),'path':st(description='Administrator-only host path to the disposable JSON view.')},['taskId','observedAt','path'])
for path,method,response in [('/tasks/{tid}/resources','get','TaskResourceView'),('/tasks/{tid}/resources/export','post','TaskResourceExport')]:
 op=paths[path][method]
 op['summary']='任务资源引用检查' if method=='get' else '显式刷新任务目录视图'
 op['description']='读取平台任务状态与当前资源绑定，不启动引擎、不复制原始文件、不修改任务。配置标记 current_bindings；不是历史生效配置。已删除会话返回保留的 Task 状态和 unavailable，不虚构原生身份。'
 op['parameters']=[p for p in op['parameters'] if p['in']!='query']
 op['responses']['200']['content']={'application/json':{'schema':ref(response)}}
 if method=='get':op['x-administrator-only']=False;op['x-application-scopes']=['read'];op['description']+=' 应用凭据必须拥有该 Task。有 files 权限并有本轮产物记录时返回 artifacts。响应不包含主机绝对路径、凭据或任务正文。'
 else:
  op['x-administrator-only']=True
  op['requestBody']={'required':True,'content':{'application/json':{'schema':obj()}}}
  op['description']+=' 管理员专用，需要 Idempotency-Key 和空 JSON 对象。写入 <data>/tasks/<id>/resources.json，带 observedAt，可删除和重建；不是实时 /proc 或第二个可写状态源。相同 Key 重放原回执，刷新需要新 Key。'

schemas['PersonalFileSource']=obj({'workspaceId':st(),'path':st(description='Workspace-relative original location; never an absolute host path.')},['workspaceId','path'])
schemas['PersonalFile']=obj({'id':st(),'owner':st(),'name':st(),'size':integer,'sha256':st(),'created':st(),'kind':st(enum=['upload','generated']),'sessionId':st(),'runId':st(),'deleted':bool_,'storage':st(enum=['reference','managed','snapshot']),'source':ref('PersonalFileSource'),'snapshotAt':st()},['id','owner','name','size','sha256','created','kind','deleted','storage'])
for path,ops in paths.items():
 if not path.startswith('/library'):continue
 for method,op in ops.items():
  op['x-administrator-only']=False;op['x-personal-user-only']=True
  op['description']='管理员或个人用户可访问自己的文件库；应用凭据不可用。不允许通过参数指定他人的 owner。新工作区文件默认 reference；来源移除返回 410，内容改变返回 409。直接上传到个人库为 managed，旧记录兼容。删除目录条目后内容读取与再次加入返回 410；新原始来源仍保留，已物化附件沿用历史墓碑。'
  schema=arr(ref('PersonalFile')) if method=='get' else ref('PersonalFile')
  if method=='delete':schema=obj({'ok':bool_},['ok'])
  if path.endswith('/deleted-references'):schema=arr(obj({'fileId':st(),'workspaceId':st(),'path':st()},['fileId','workspaceId','path']))
  if path.endswith('/content'):
   op['responses']['200']['content']={'application/octet-stream':{'schema':st(format='binary')}}
   op['parameters'].append({'name':'preview','in':'query','schema':st(enum=['0','1'])});continue
  op['responses']['200']['content']['application/json']['schema']=schema
  if method=='get' and path=='/library':op['parameters'].append({'name':'q','in':'query','schema':st(),'description':'按文件名搜索'})
  if method=='post':
   if path.endswith('/snapshot'):
    op['summary']='显式保留文件引用的已记录版本'
    op['description']+=' 需要 Idempotency-Key 和空 JSON 对象。校验原文件内容后保存独立 snapshot，保留同一文件 ID；已托管/快照文件验证后原样返回。若来源已变化，不把新内容当作旧版本归档。'
    op['requestBody']={'required':True,'content':{'application/json':{'schema':obj()}}}
   else:op['requestBody']={'required':True,'content':{'multipart/form-data':{'schema':obj({'file':st(format='binary',description='上传最大 32 MiB')},['file'])}}}
for path,ops in paths.items():
 if not path.endswith('/uploads'):continue
 op=ops.get('post')
 if op:op['requestBody']['content']['multipart/form-data']['schema']={'oneOf':[obj({'file':st(format='binary')},['file']),obj({'libraryFileId':st(description='本人的个人库文件；同工作区有效上传引用可复用，其他情况显式物化到获授权工作区，不新增库条目。')},['libraryFileId'])]}

# Collaboration management is administrator-only; A2A also accepts scoped application keys.
for path, methods in {
 '/collaboration/config':['get','put'], '/collaboration/discover':['post'],
 '/collaborations':['get','post'], '/collaborations/{cid}':['get'],
 '/collaborations/{cid}/actions':['post'], '/collaborations/{cid}/board':['post'],
 '/collaborations/{cid}/work/{work}/reconcile':['post'],
 '/a2a/{agent}/agent-card.json':['get'], '/a2a/{agent}':['post'],
}.items():
 paths[path]={}
 for method in methods:
  params=[{'name':name,'in':'path','required':True,'schema':st()} for name in __import__('re').findall(r'\{(\w+)\}',path)]
  op={'summary':'A2A 0.3 JSON-RPC' if '/a2a/' in path else '协作任务与黑板', 'description':'具体契约见 docs/COLLABORATION.md。协作管理仅限管理员；A2A 仅允许绑定相同应用配置和项目的应用凭据，任务按凭据隔离。', 'parameters':params,'responses':{'200':{'description':'成功；A2A 协议错误在 JSON-RPC error 中返回','content':{'application/json':{'schema':obj(extra=True)}}},'403':{'description':'禁止访问'}}}
  if method in ['post','put']:op['requestBody']={'required':True,'content':{'application/json':{'schema':obj(extra=True)}}}
  if path=='/collaborations' and method=='get':op['responses']['200']['content']['application/json']['schema']=arr(obj(extra=True))
  paths[path][method]=op

if '/processes' in paths:
 paths['/processes']['get']['summary']='Administrator-only live App Server connection processes; not an OS process tree'
 paths['/processes']['get']['responses']['200']['content']['application/json']['schema']=obj({'serverPID':integer,'platform':st(),'cleanupMode':st(enum=['process-group','direct-process']),'scope':st(),'observedAt':st(),'items':arr(obj({'pid':integer,'startedAt':st(),'cleanupMode':st(),'closing':bool_,'exited':bool_,'cleanupError':st(),'connectionId':st(),'instanceId':st(),'workspaceId':st(),'sessionId':st(),'kind':st(),'executionMode':st()},extra=False))},extra=False)
if '/usage' in paths:
 paths['/usage']['get']['summary']='Administrator-only observed usage by application/project; not billing'
 paths['/usage']['get']['parameters']=[{'name':n,'in':'query','required':False,'schema':st(),'description':desc} for n,desc in [('from','Inclusive RFC3339 timestamp; defaults to 30 days before to'),('to','Exclusive RFC3339 timestamp; defaults to now, maximum range 366 days'),('appId','Filter by source application ID'),('workspaceId','Filter by workspace ID')]]
 paths['/usage']['get']['responses']['200']['content']['application/json']['schema']=obj({'rows':arr(obj({'appId':st(),'instanceId':st(),'workspaceId':st(),'tokens':{'type':'object','additionalProperties':{'type':['integer','null']}},'runs':integer,'reportedRuns':integer,'unknownRuns':integer,'statuses':{'type':'object','additionalProperties':integer},'issues':{'type':'object','additionalProperties':integer},'tokenEvents':integer},extra=False)),'from':st(),'to':st(),'generatedAt':st(),'throughEventId':integer,'basis':st(),'demo':bool_},extra=False)
if '/setup/docker-template' in paths:
 paths['/setup/docker-template']['get']['parameters']=[{'name':'version','in':'query','required':True,'schema':st(),'description':'Exact Codex release'}]
 paths['/setup/docker-template']['get']['responses']['200']={'description':'Pinned base image build context','content':{'application/zip':{'schema':st(format='binary')}}}
# K4 fixed cases, parameterized candidates and independent validation gates.
schemas['KunCompareTool']['properties']['reused']=integer
schemas['Input']['properties']['fastSkillId']=st(description='可选：仅已启用指定 Skill 的应用会话；需要 JSON 输入。')
schemas['KunFastValue']=obj({'ref':st(),'literal':{}},extra=False)
schemas['KunFastInstruction']=obj({'op':st(enum=['tool','extract','assert','branch','finish']),'store':st(),'tool':st(),'args':{'type':'object','additionalProperties':ref('KunFastValue')},'value':ref('KunFastValue'),'pointer':st(),'schema':{},'equals':{},'then':integer,'else':integer},['op'])
schemas['KunFastGuard']=obj({k:st() for k in ['engineVersion','configHash','skillsHash','mcpHash','workspace','catalogHash','approvalPolicy','harnessHash','contextRevision']},['engineVersion','configHash','skillsHash','mcpHash','workspace','catalogHash','approvalPolicy','harnessHash','contextRevision'])
schemas['KunFastProgram']=obj({'schema':{'const':1},'domain':st(maxLength=120),'inputSchema':{},'guard':ref('KunFastGuard'),'steps':{'type':'array','items':ref('KunFastInstruction'),'minItems':1,'maxItems':64}},['schema','domain','inputSchema','guard','steps'])
schemas['KunState']['properties']['fast']=obj({'candidateId':st(),'candidateHash':st(),'program':ref('KunFastProgram'),'input':{},'status':st(enum=['active','completed','fallback']),'reason':st(),'pc':integer,'values':obj(extra=True),'evidence':obj(extra=True),'pendingStore':st(),'completed':obj(extra=True)},extra=False)
case_preview={k:st() for k in ['id','hash','createdAt','engineVersion','taskSetId','taskSetHash','taskSetTitle','sessionId','runId','instanceId','instanceName','workspaceId','workspace','effectiveInput','inputHash','approvalPolicy']}
case_preview.update({'schema':{'const':1},'protocolVersion':integer,'case':ref('KunTaskCase'),'config':ref('KunConfig'),'mcpServers':arr(st()),'candidateId':st(),'candidateHash':st()})
schemas['KunCaseRunPreview']=obj(case_preview,[k for k in case_preview if k not in ['candidateId','candidateHash']])
schemas['KunCaseRunView']=obj({'preview':ref('KunCaseRunPreview'),'status':st(),'session':ref('Session')},['preview','status'])
schemas['KunCaseRunInput']=obj({k:st() for k in ['taskSetId','expectedTaskSetHash','caseKey','workspaceId','instanceId','candidateId']},['taskSetId','expectedTaskSetHash','caseKey','workspaceId'])
schemas['Session']['properties']['kunCase']=obj({k:st() for k in ['planId','taskSetId','taskSetHash','caseKey','inputHash','runId']},['planId','taskSetId','taskSetHash','caseKey','inputHash','runId'])
skill_in={'title':st(maxLength=120),'domain':st(maxLength=120),'applicability':st(maxLength=8192),'failureCases':{'type':'array','items':st(maxLength=2048),'minItems':1,'maxItems':20},'sourcePlanIds':{'type':'array','items':st(),'minItems':1,'maxItems':10},'validationTaskSetId':st(),'expectedValidationHash':st(),'inputSchema':{},'steps':arr(ref('KunFastInstruction'))}
schemas['KunSkillInput']=obj(skill_in,[k for k in skill_in if k!='steps'])
source=obj({k:st() for k in ['planId','sessionId','runId','inputHash','evidenceHash']}|{'through':integer},['planId','sessionId','runId','inputHash','evidenceHash','through'])
skill={k:st() for k in ['id','hash','title','createdAt','applicability','instanceId','workspaceId']};skill.update({'schema':{'const':1},'failureCases':arr(st()),'sources':arr(source),'validationSet':ref('KunTaskSet'),'program':ref('KunFastProgram')})
schemas['KunSkillCandidate']=obj(skill,list(skill))
validation={k:st() for k in ['id','hash','candidateId','candidateHash','createdAt']}|{'plans':arr(ref('KunCaseRunPreview'))}
schemas['KunSkillValidation']=obj(validation,list(validation))
case_score={'planId':st(),'caseKey':st(),'summary':ref('KunCompareSide'),'evaluation':ref('KunEvaluationSide'),'fastCompleted':bool_,'evidenceHash':st()}
schemas['KunCaseScore']=obj(case_score,list(case_score))
schemas['KunCaseScore']['properties']['workspaceFixture']=ref('KunWorkspaceFixtureState')
schemas['KunCaseRunPreview']['properties']['executionWorkspace']=st()
schemas['KunCaseScore']['properties']['artifacts']=ref('KunArtifactEvidence')
report={k:st() for k in ['id','hash','candidateId','candidateHash','validationId','createdAt','status']}|{k:integer for k in ['passed','failed','unknown','total']}|{'score':{'type':['number','null']},'cases':arr(ref('KunCaseScore'))}
schemas['KunSkillReport']=obj(report,list(report))
cap={k:st() for k in ['appId','candidateId','candidateHash','reportId','reportHash','updatedAt']}|{'enabled':bool_}
schemas['KunFastCapability']=obj(cap,list(cap))
expect=obj({'expectedHash':st()},['expectedHash'])
start=obj({'expectedHash':st(),'confirmExecute':{'const':True}},['expectedHash','confirmExecute'])
promotion=obj({'expectedHash':st(),'reportId':st(),'reportHash':st(),'appId':st(),'expectedAppRevision':integer},['expectedHash','reportId','reportHash','appId','expectedAppRevision'])
page=obj({'items':arr(obj(extra=True)),'nextOffset':integer,'hasMore':bool_},['items','nextOffset','hasMore'])
k4routes=[
 ('/kun-case-runs','post',ref('KunCaseRunInput'),ref('KunCaseRunView')),
 ('/kun-case-runs','get',None,page),('/kun-case-runs/{cid}','get',None,ref('KunCaseRunView')),
 ('/kun-case-runs/{cid}/start','post',start,ref('Session')),('/kun-case-runs/{cid}/score','get',None,ref('KunCaseScore')),
 ('/kun-skills','post',ref('KunSkillInput'),ref('KunSkillCandidate')),('/kun-skills','get',None,page),
 ('/kun-skills/{kid}','get',None,ref('KunSkillCandidate')),('/kun-skills/{kid}/validations','post',expect,ref('KunSkillValidation')),
 ('/kun-skills/{kid}/promote','post',promotion,ref('KunFastCapability')),('/kun-skills/{kid}/disable','post',obj({'appId':st()},['appId']),ref('KunFastCapability')),
 ('/kun-skill-validations','get',None,page),('/kun-skill-validations/{vid}','get',None,ref('KunSkillValidation')),
 ('/kun-skill-validations/{vid}/start','post',start,obj({'results':arr(obj({'planId':st(),'session':ref('Session'),'error':st()},['planId','session']))},['results'])),
 ('/kun-skill-validations/{vid}/evaluate','post',expect,ref('KunSkillReport')),('/kun-skill-reports/{rid}','get',None,ref('KunSkillReport'))]
for path,method,body,response in k4routes:
 params=[{'name':n,'in':'path','required':True,'schema':st()} for n in re.findall(r'\{(.*?)\}',path)]
 if method=='post':params.append({'name':'Idempotency-Key','in':'header','required':True,'schema':st(pattern='^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$')})
 if method=='get' and path in ['/kun-case-runs','/kun-skills','/kun-skill-validations']:
  params += [{'name':'offset','in':'query','schema':{'type':'integer','minimum':0,'maximum':20971520}},{'name':'limit','in':'query','schema':{'type':'integer','minimum':1,'maximum':50,'default':20}}]
  if path=='/kun-case-runs':params.append({'name':'taskSetId','in':'query','required':True,'schema':st()})
  else:params.append({'name':'candidateId','in':'query','required':path=='/kun-skill-validations','schema':st()})
 op={'summary':'Kun K4 案例、Skill 候选与独立验证','description':'管理员专用。预览不执行。案例固定输入/环境/运行身份；同预览重复启动返回同一运行。候选从成功案例参数化提炼，或接受受限 IR 草稿；不复制最终答案。验证集至少两个案例，拒绝与来源相同的输入；验证批次固定所有案例。评分读取完整固定宿主记录，缺失不按零。全部案例评分通过且快速路径完成后才可启用到环境匹配的指定应用。启用不修改全局 Skill 文件。运行以现有工具校验、审批、预算和动作账本为准；守卫偏离保留完成结果并回退，不重复派发相同已完成副作用。验证执行可能部分启动：检查每项 error，已绑定运行不会重跑；不同逻辑重试使用新幂等 Key。','x-administrator-only':True,'parameters':params,'responses':{'200':{'description':'成功','content':{'application/json':{'schema':response}}},'400':{'description':'参数、输入、IR 或幂等 Key 无效'},'403':{'description':'仅管理员'},'404':{'description':'对象不存在'},'409':{'description':'指纹、环境、绑定、执行确认或独立验证门槛不满足'},'413':{'description':'有界读取或响应限制'}}}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 paths.setdefault(path,{})[method]=op


# K4 repeated, fixed paired execution. It is descriptive and cannot promote Skills.
paths.pop('/kun-benchmarks/{bid}/',None) # Dynamic route prefix is not an endpoint.
schemas['KunCaseRunPreview']['properties']['benchmarkId']=st()
schemas['KunCaseScore']['properties']['fastFallback']=bool_
bi={'title':st(maxLength=120),'candidateId':st(),'expectedCandidateHash':st(),'repetitions':{'type':'integer','minimum':2,'maximum':5}}
schemas['KunBenchmarkInput']=obj(bi,list(bi))
bp={k:st() for k in ['planId','planHash','sessionId','runId','caseKey']}|{'sample':integer,'arm':st(enum=['dynamic','fast'])}
schemas['KunBenchmarkPlan']=obj(bp,list(bp))
bm={k:st() for k in ['id','hash','title','candidateId','candidateHash','createdAt','environmentHash']}|{'schema':{'const':1},'repetitions':integer,'taskSet':ref('KunTaskSet'),'environment':ref('KunCaseRunPreview'),'plans':arr(ref('KunBenchmarkPlan'))}
schemas['KunBenchmark']=obj(bm,list(bm))
bx={'status':st(enum=['planned','running','waiting','stopped','interrupted','blocked','completed']),'next':integer,'total':integer}|{k:st() for k in ['planId','sessionId','error','updatedAt']}
schemas['KunBenchmarkExecution']=obj(bx,['status','next','total'])
schemas['KunBenchmarkView']=obj({'benchmark':ref('KunBenchmark'),'execution':ref('KunBenchmarkExecution')},['benchmark','execution'])
nullable_number={'type':['number','null']}
metric={'count':integer,'missing':integer}|{k:nullable_number for k in ['total','mean','min','max']}
schemas['KunBenchmarkMetric']=obj(metric,list(metric))
metrics={k:ref('KunBenchmarkMetric') for k in ['modelCalls','reportedTokens','runMillis']}
schemas['KunBenchmarkMetrics']=obj(metrics,list(metrics))
ba={k:integer for k in ['total','passed','failed','unknown','fastCompleted','fallbacks']}|{'passRate':nullable_number,'metrics':ref('KunBenchmarkMetrics')}
schemas['KunBenchmarkArm']=obj(ba,list(ba))
br={'plan':ref('KunBenchmarkPlan'),'score':ref('KunCaseScore')}
schemas['KunBenchmarkResult']=obj(br,list(br))
pair={k:st() for k in ['caseKey','dynamicPlanId','fastPlanId']}|{'sample':integer,'outcome':st(enum=['unknown','both_pass','both_fail','fast_only_pass','dynamic_only_pass'])}
schemas['KunBenchmarkPair']=obj(pair,list(pair))
report={k:st() for k in ['id','hash','createdAt','benchmarkId','benchmarkHash','candidateId','candidateHash']}|{'schema':{'const':1},'status':st(enum=['complete','partial']),'dynamic':ref('KunBenchmarkArm'),'fast':ref('KunBenchmarkArm'),'pairedDelta':ref('KunBenchmarkMetrics'),'pairs':arr(ref('KunBenchmarkPair')),'results':arr(ref('KunBenchmarkResult')),'warnings':arr(st())}
schemas['KunBenchmarkReport']=obj(report,list(report))
for path,method,body,response in [
 ('/kun-benchmarks','post',ref('KunBenchmarkInput'),ref('KunBenchmarkView')),
 ('/kun-benchmarks','get',None,page),('/kun-benchmarks/{bid}','get',None,ref('KunBenchmarkView')),
 ('/kun-benchmarks/{bid}/start','post',start,ref('KunBenchmarkView')),
 ('/kun-benchmarks/{bid}/stop','post',expect,ref('KunBenchmarkView')),
 ('/kun-benchmarks/{bid}/evaluate','post',expect,ref('KunBenchmarkReport')),
 ('/kun-benchmark-reports','get',None,page),('/kun-benchmark-reports/{rid}','get',None,ref('KunBenchmarkReport'))]:
 params=[{'name':n,'in':'path','required':True,'schema':st()} for n in re.findall(r'\{(.*?)\}',path)]
 if method=='post':params.append({'name':'Idempotency-Key','in':'header','required':True,'schema':st(pattern='^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$')})
 if method=='get' and path in ['/kun-benchmarks','/kun-benchmark-reports']:
  params += [{'name':'offset','in':'query','schema':{'type':'integer','minimum':0,'maximum':20971520}},{'name':'limit','in':'query','schema':{'type':'integer','minimum':1,'maximum':50,'default':20}},{'name':'candidateId' if path=='/kun-benchmarks' else 'benchmarkId','in':'query','required':True,'schema':st()}]
 op={'summary':'Kun K4 多次采样对照','description':'管理员专用。原子保存全部固定案例、环境和交替执行顺序；每例重复 2–5 次，总运行最多 100。整批一次确认后后台逐次运行，遵守共享容量与审批。stop 只停止后续派发，在途运行继续；宿主重启不自动继续，中断/失败/删除的样本不会重跑。逐次案例不能单独启动。报告不可变、逐次固定日志证据；回退成功计为通过并单列回退次数；未知不按零，总值须完整，均值及范围仅覆盖 count 个已知样本，pairedDelta 为 fast − dynamic。此描述性结果不证明因果或统计显著性，不重置工作区/外部服务，不计算货币成本，也不能替代独立验证启用门槛。','x-administrator-only':True,'parameters':params,'responses':{'200':{'description':'成功；start 仅接收批次，使用 GET 查询执行状态','content':{'application/json':{'schema':response}}},'400':{'description':'输入、分页或幂等 Key 无效'},'403':{'description':'仅管理员'},'404':{'description':'对象不存在'},'409':{'description':'指纹/绑定变化、未确认、另一批次在执行或先前运行结果不确定'},'413':{'description':'预览或报告超出界限'}}}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 paths.setdefault(path,{})[method]=op

# Admin-only paired evaluation shares the immutable Kun task set and artifact evaluator.
pair_input={k:st() for k in ('taskSetId','taskSetHash','caseKey','kunInstanceId','codexInstanceId')}|{'kunRevision':integer,'codexRevision':integer,'confirmed':{'const':True},'timeoutSeconds':{'type':'integer','minimum':5,'maximum':1800}}
schemas['EngineComparisonInput']=obj(pair_input,[k for k in pair_input if k!='caseKey'])
sample={k:st() for k in ('caseKey','instanceId','model','sessionId','runId','status','reason')}|{'engine':st(enum=['kun','codex']),'revision':integer,'outcome':st(enum=['pass','fail','unknown']),'replyEventId':integer,'through':integer,'replyRules':arr(ref('KunRuleResult')),'artifacts':ref('KunArtifactEvidence')}|{k:{'type':['integer','null']} for k in ('millis','tokens','toolCalls','modelCalls','replans')}
schemas['EngineSample']=obj(sample,['caseKey','instanceId','engine','revision','status','outcome'])
schemas['EnginePairSummary']=obj({name:integer for name in ['bothPass','kunOnly','codexOnly','bothFail','unresolved']})
schemas['EngineComparison']=obj({'summary':ref('EnginePairSummary'),'id':st(),'createdAt':st(),'status':st(),'input':ref('EngineComparisonInput'),'demo':bool_,'samples':{'oneOf':[arr(ref('EngineSample')),{'type':'null'}]}},['id','status','input','samples'])
for path,method in [('/engine-comparisons','post'),('/engine-comparisons','get'),('/engine-comparisons/{id}','get'),('/engine-comparisons/{id}/stop','post')]:
 response=ref('EngineComparison')
 params=[]
 if '{id}' in path:
  params.append({'name':'id','in':'path','required':True,'schema':st()})
 elif method=='get':
  params.append({'name':'taskSetId','in':'query','required':True,'schema':st()})
  response=arr(response)
 if method=='post':params.append({'name':'Idempotency-Key','in':'header','required':True,'schema':st(pattern='^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$')})
 op={'summary':'Kun 与 Codex 配对评测','description':'管理员在新工作区按同一组固定输入和规则运行两个本机实例。启动后通过 GET 查询结果，列表返回最近 20 条摘要。停止请求不撤销已执行动作。','x-administrator-only':True,'parameters':params,'responses':{'200':{'description':'评测记录','content':{'application/json':{'schema':response}}},'400':{'description':'参数无效'},'403':{'description':'仅管理员'},'404':{'description':'记录不存在'},'409':{'description':'任务集或实例变化、权限不符、未确认或正在执行'}}}
 if method=='post' and '{id}' not in path:op['requestBody']={'required':True,'content':{'application/json':{'schema':ref('EngineComparisonInput')}}}
 paths.setdefault(path,{})[method]=op

schemas['KunFastGuard']['properties']['workspaceMode']=st(enum=['isolated-fixture-v1'])

# Startup and backend discovery describe prerequisites, never inference readiness.
schemas['BackendInfo']=obj({'kind':st(),'executionModes':arr(st()),'capabilities':arr(st())},['kind','executionModes','capabilities'])
schemas['EnvironmentCheck']=obj({'id':st(),'required':bool_,'status':st(enum=['ready','unavailable','unsupported','unconfigured','unchecked','skipped']),'detail':st()},['id','required','status','detail'])
schemas['SetupEnvironment']=obj({'instanceId':st(),'backend':st(),'ready':bool_,'inferenceTested':{'const':False},'demo':bool_,'checks':arr(ref('EnvironmentCheck'))},['instanceId','backend','ready','inferenceTested','demo','checks'])
schemas['CodexInstallResult']=obj({'ok':bool_,'version':st(),'codex':st(),'log':st(),'error':st(),'method':st(enum=['auto','native','npm']),'registry':st(),'integrity':st(description='下载平台包经核对的SHA-512 SRI值；不表示第三方镜像提供独立可信签名。'),'packageVersion':st()},['ok','version','codex','log','error'])
for path,schema in [('/backends',obj({'backends':arr(ref('BackendInfo')),'availability':st()},['backends','availability'])),('/setup/environment',ref('SetupEnvironment')),('/setup/codex-install',ref('CodexInstallResult'))]:
 method='post' if path.endswith('codex-install') else 'get'
 paths[path][method]['responses']['200']['content']['application/json']['schema']=schema
 paths[path][method]['x-administrator-only']=True
paths['/setup/environment']['get']['parameters'] += [{'name':name,'in':'query','schema':st()} for name in ['instanceId','workspaceId']]
paths['/setup/codex-install']['post']['description']='Explicit administrator confirmation; pinned release; managed local prefix; requires Node/npm. Up to 5 minutes. Does not activate the binary or log in. Result ok=false records a failed installation; HTTP acceptance alone is not success. Unknown outcome must be reconciled with the original idempotency receipt.'
paths['/setup']['put']['description']='Atomic setup and default-instance update. agentRuntime requires instanceRevision. Kun completion requires the worker and any configured credential variable, not Codex. Existing sessions keep backend identity.'

# First-run discovery separates a reachable model catalog from tested inference.
schemas['SetupDiscoveryPlatform']=obj({'os':st(),'arch':st(),'cpuCount':integer,'memoryBytes':{'type':'integer','minimum':0}},['os','arch','cpuCount','memoryBytes'])
schemas['SetupDiscoveryGPU']=obj({'vendor':st(),'name':st(),'memoryMiB':{'type':'integer','minimum':0},'driver':st(),'detail':st()},['vendor','name','memoryMiB','driver'])
schemas['SetupDiscoveryTool']=obj({'id':st(),'path':st(),'status':st(enum=['ready','unavailable','error']),'version':st(),'error':st()},['id','path','status','version'])
schemas['SetupDiscoveryModel']=obj({'id':st()},['id'])
schemas['SetupDiscoveryService']=obj({'endpoint':st(),'source':st(enum=['loopback','docker','explicit']),'status':st(enum=['listed','auth_required','unreachable','empty','incompatible']),'models':arr(ref('SetupDiscoveryModel')),'error':st(),'authRequired':bool_,'inferenceTested':{'const':False},'containerIds':arr(st())},['endpoint','source','status','models','authRequired','inferenceTested'])
schemas['SetupDiscoveryContainer']=obj({'id':st(),'name':st(),'image':st(),'networkMode':st(),'status':st(enum=['published','host','unexposed','unsupported','inspect_failed']),'warning':st(),'endpoints':arr(st())},['id','name','image','networkMode','status','endpoints'])
schemas['SetupDiscovery']=obj({'scannedAt':st(format='date-time'),'platform':ref('SetupDiscoveryPlatform'),'gpus':arr(ref('SetupDiscoveryGPU')),'tools':arr(ref('SetupDiscoveryTool')),'services':arr(ref('SetupDiscoveryService')),'containers':arr(ref('SetupDiscoveryContainer')),'warnings':arr(st())},['scannedAt','platform','gpus','tools','services','warnings'])
schemas['SetupDiscoveryInput']=obj({'endpoints':{'type':'array','maxItems':16,'items':st(maxLength=2048)},'apiKeyEnv':st(maxLength=160,description='服务进程中的环境变量名称；只发送给显式填写的服务。')})
schemas['SetupModelTestInput']=obj({'endpoint':st(maxLength=2048),'model':st(minLength=1,maxLength=160),'apiKeyEnv':st(maxLength=160)},['endpoint','model'])
schemas['SetupModelTestResult']=obj({'endpoint':st(),'model':st(),'inferenceOK':bool_,'toolsOK':bool_,'roundTripOK':bool_,'status':st(enum=['ready','inference_only','failed','auth_required']),'error':st(),'checkedAt':st(format='date-time'),'latencyMs':{'type':'integer','minimum':0}},['endpoint','model','inferenceOK','toolsOK','roundTripOK','status','checkedAt','latencyMs'])

def setup_op(path,method,response,body=None,description='',status='200',idempotent_request=False):
 op=paths.setdefault(path,{}).setdefault(method,{'operationId':method+'_'+re.sub(r'[^A-Za-z0-9]+','_',path).strip('_'),'parameters':[{'name':name,'in':'path','required':True,'schema':st()} for name in re.findall(r'\{([^}]+)\}',path)]})
 op['x-administrator-only']=True
 op.pop('x-application-scopes',None)
 op['summary']='初始化：'+description.split('。')[0]
 op['description']=description
 op['responses']={status:{'description':'后台任务已接收；需查询终态。' if status=='202' else '成功；须检查结果字段，HTTP成功不代表环境就绪。','content':{'application/json':{'schema':response}}},'default':{'description':'结构化权限、参数、配置或执行错误。','content':{'application/json':{'schema':ref('Error')}}}}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 if idempotent_request and not any(p['name']=='Idempotency-Key' for p in op['parameters']):op['parameters'].append({'name':'Idempotency-Key','in':'header','required':True,'schema':st(pattern='^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$'),'description':'同一逻辑操作重试复用原键和原请求；不确定结果先核对原回执。'})
 return op

for method in ['get','post']:
 setup_op('/setup/discovery',method,ref('SetupDiscovery'),ref('SetupDiscoveryInput') if method=='post' else None,description='只读扫描运行RunDesk的服务器环境。检查平台、GPU与常用工具，并对本机loopback常见端口、Linux监听端口及本机Docker发布端口做有界模型目录探测；保留容器来源和失败候选，不执行容器命令、不读取容器环境变量，不扫描局域网或安装软件。POST可指定最多16个HTTP(S)服务；凭据只附加到显式服务。发现模型不表示模型推理或工具调用通过。')
setup_op('/setup/model-test','post',ref('SetupModelTestResult'),ref('SetupModelTestInput'),description='主动执行小型Chat Completions推理、自动函数调用及工具结果回送后的完整往返，最多45秒/三次请求。探测只返回固定无副作用的ping结果，不执行真实外部工具。结果报告inferenceOK、roundTripOK和toolsOK，完整往返通过后toolsOK才为true。测试证据绑定endpoint/model/密钥变量及当前凭据，30分钟后过期；Demo拒绝真实模型调用。',idempotent_request=True)

# Versioned Codex Responses provider defaults and exact environment targets.
schemas['CodexProviderInput']=obj({'baseUrl':st(maxLength=2048),'model':st(maxLength=160),'apiKeyEnv':st(maxLength=160),'revision':integer},['baseUrl','model','revision'])
schemas['CodexProviderConfig']=obj({'configured':bool_,'revision':integer,'baseUrl':st(),'model':st(),'apiKeyEnv':st(),'wireAPI':{'const':'responses'}},['configured','revision','baseUrl','model','apiKeyEnv','wireAPI'])
schemas['CodexProviderEnvironment']=obj(schemas['CodexProviderConfig']['properties']|{'instanceId':st(),'workspaceId':st(),'environmentId':st(),'scope':st(enum=['instance','environment']),'state':st(enum=['unmanaged','pending','configured','recreate_required']),'warnings':arr(st())},['configured','revision','baseUrl','model','apiKeyEnv','wireAPI','instanceId','workspaceId','scope','state','warnings'])
schemas['CodexProviderTest']=obj({'status':st(enum=['ready','inference_only','failed']),'inferenceOK':bool_,'toolsOK':bool_,'error':st(),'scope':st(enum=['docker-container','host']),'checkedAt':st(format='date-time')},['status','inferenceOK','toolsOK','scope','checkedAt'])
for method in ['get','put']:
 setup_op('/setup/codex-provider',method,ref('CodexProviderConfig'),ref('CodexProviderInput') if method=='put' else None,description='读取或按revision保存默认Codex Responses服务。新建Agent显式选择继承；不覆盖已有环境。仅保存密钥环境变量名称，不返回密钥。',idempotent_request=method=='put')
 op=setup_op('/instances/{iid}/codex-provider',method,ref('CodexProviderEnvironment'),ref('CodexProviderInput') if method=='put' else None,description='读取或更新准确Agent/工作区的Codex提供方。作用于持久配置，保留其他配置项；不写入镜像。',idempotent_request=method=='put')
 op['parameters'].append({'name':'workspaceId','in':'query','required':True,'schema':st()})
op=setup_op('/instances/{iid}/codex-provider/test','post',ref('CodexProviderTest'),description='在准确host/container网络位置主动检查已应用的Responses推理与无副作用工具调用。不会隐式启动容器；发现模型和保存配置均不代表通过。',idempotent_request=True)
op['parameters'].append({'name':'workspaceId','in':'query','required':True,'schema':st()})

schemas['CodexInstallInput']=obj({'version':st(pattern=r'^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$',maxLength=64),'confirm':{'const':True},'method':st(enum=['auto','native','npm'],description='新后台任务默认auto，使用无需Node/npm的native平台包；旧同步入口省略时保持npm。'),'sourceGroup':st(),'catalogRevision':st(),'npmSourceId':st(),'registry':st(description='可选公开npm registry地址，不接受URL凭据或查询参数。'),'requestId':st(pattern='^[a-f0-9]{24}$',description='可选持久去重标识；同一逻辑操作重试保持原请求。')},['version','confirm'])
schemas['CodexInstallJob']=obj({'id':st(),'status':st(enum=['queued','running','succeeded','failed','interrupted']),'input':ref('CodexInstallInput'),'result':ref('CodexInstallResult'),'platform':st(),'createdAt':st(format='date-time'),'updatedAt':st(format='date-time')},['id','status','input','result','platform','createdAt','updatedAt'])
setup_op('/setup/codex-install','post',ref('CodexInstallResult'),ref('CodexInstallInput'),description='兼容的同步受管安装入口。省略method时仍使用已有npm安装方式；native无需Node/npm。需精确版本和明确confirm，最长5分钟，不自动激活或登录；结果不明先核对原幂等回执。新界面使用可恢复查询的后台任务入口。',idempotent_request=True)
setup_op('/setup/codex-installs','post',ref('CodexInstallJob'),ref('CodexInstallInput'),description='后台下载安装精确版本Codex到数据目录。默认直接从选定npm registry读取平台包，核对SHA-512后解包并执行版本检查，无需Node/npm。源设置在准入时冻结；不覆盖全局安装、不登录、不自动激活。进程重启后的未确认安装标interrupted，不自动重试。',status='202',idempotent_request=True)
setup_op('/setup/codex-installs','get',obj({'items':arr(ref('CodexInstallJob'))},['items']),description='读取最近100条受管Codex安装记录与当前日志。刷新页面可继续查询。')
setup_op('/setup/codex-installs/{cid}','get',ref('CodexInstallJob'),description='读取指定Codex安装的状态、原源配置、日志和验证结果。')
schemas['SetupState']=obj({'applicationsOnly':bool_,'completed':bool_,'codex':st(),'workspaceId':st(),'revision':integer,'runtimeKind':st()},['applicationsOnly','completed','codex','workspaceId','revision','runtimeKind'])
schemas['SetupCompleteInput']=obj({'workspaceId':st(),'codex':st(),'revision':integer,'completed':bool_},['revision'])
setup_op('/setup/complete','post',obj({'settings':ref('SetupState')},['settings']),ref('SetupCompleteInput'),description='保存初始化选择并按revision防止覆盖并发修改。可跳过尚不需要的Codex或Docker；填写Codex路径时核对可执行文件和版本。completed=false保存草稿，默认完成；不切换现有实例后端或替换应用镜像。',idempotent_request=True)

schemas['BuildExperienceInput']=obj({'kind':st(enum=['codex-install','image-build']),'failedId':st(pattern='^[a-f0-9]{24}$'),'successId':st(pattern='^[a-f0-9]{24}$'),'verificationIds':{'type':'array','maxItems':8,'items':st(pattern='^[a-f0-9]{24}$')},'summary':st(minLength=1,maxLength=2048),'changes':st(minLength=1,maxLength=16384)},['kind','failedId','successId','summary','changes'])
schemas['BuildExperienceScope']=obj({'os':st(),'arch':st(),'version':st(),'profileId':st(),'profileVersion':st(),'recipeId':st(),'recipeRevision':integer,'recipeSha':st()},['os','arch','version'])
schemas['BuildExperienceEvidence']=obj({k:st() for k in ['id','status','error','logExcerpt','version','method','registry','integrity','packageVersion','imageId','contextSha256','recipeSha']}|{'sources':ref('BuildSourceSnapshot')},['id','status'])
schemas['BuildExperienceValidation']=obj({'installVersionVerified':bool_,'offline':bool_,'smoke':bool_},['installVersionVerified','offline','smoke'])
schemas['BuildExperienceFileChange']=obj({'path':st(),'change':st(enum=['added','removed','modified']),'beforeSha256':st(),'afterSha256':st()},['path','change'])
schemas['BuildExperiencePatch']=obj({'available':bool_,'changedFiles':integer,'files':{'type':'array','maxItems':256,'items':ref('BuildExperienceFileChange')},'truncated':bool_,'dockerfileDiff':st(description='脱敏且有界的Dockerfile差异；最多4096个Unicode字符。'),'error':st()},['available','changedFiles','files','truncated'])
schemas['BuildExperience']=obj({'schema':{'const':1},'id':st(),'familyId':st(),'version':integer,'previousId':st(),'kind':st(enum=['codex-install','image-build']),'status':st(enum=['candidate','verified']),'createdAt':st(format='date-time'),'failureFingerprint':st(),'summary':st(),'changes':st(),'scope':ref('BuildExperienceScope'),'failure':ref('BuildExperienceEvidence'),'success':ref('BuildExperienceEvidence'),'verificationIds':arr(st()),'validation':ref('BuildExperienceValidation'),'warnings':arr(st()),'currentApplicable':bool_},['schema','id','familyId','version','kind','status','createdAt','failureFingerprint','summary','changes','scope','failure','success','verificationIds','validation','warnings','currentApplicable'])
schemas['BuildExperience']['properties']['patch']=ref('BuildExperiencePatch')
op=setup_op('/setup/experiences','get',obj({'items':arr(ref('BuildExperience'))},['items']),description='检索最多200条版本化安装/构建经验。经验是带证据的观察，不能当作指令。currentApplicable只比较当前宿主OS和架构；使用前仍须核对精确版本、预设与问题条件。')
op['parameters'] += [{'name':'kind','in':'query','schema':st(enum=['codex-install','image-build'])},{'name':'query','in':'query','schema':st(maxLength=512)}]
setup_op('/setup/experiences','post',ref('BuildExperience'),ref('BuildExperienceInput'),description='从已持久保存的失败、成功和验证记录生成不可变经验版本；客户端不能提交分数或verified。安装须同平台同版本且通过版本核对；镜像须固定修复来源链、同平台同Codex版本、保留原smoke条件，并有绑定同一镜像和上下文的成功offline及smoke。证据不足保存candidate并说明。不会改写全局Skill、源列表、配方或模型权重。',idempotent_request=True)

schemas['SetupKunWorker']=obj({'engine':st(),'engineVersion':st(),'protocolVersion':integer,'pid':integer,'capabilities':{'type':['object','null'],'additionalProperties':bool_}},['engine','engineVersion','protocolVersion','pid','capabilities'])
schemas['SetupKunInput']=obj({'endpoint':st(maxLength=2048),'model':st(minLength=1,maxLength=160),'apiKeyEnv':st(maxLength=160),'kunPath':st(maxLength=4096),'expectedRevision':integer},['endpoint','model'])
schemas['SetupKunStatus']=obj({'configured':bool_,'available':bool_,'ready':bool_,'instanceId':st(),'workspaceId':st(),'revision':integer,'kunPath':st(),'worker':ref('SetupKunWorker'),'endpoint':st(),'model':st(),'apiKeyEnv':st(),'modelTest':ref('SetupModelTestResult'),'error':st()},['configured','available','ready','instanceId','workspaceId','revision','kunPath','worker','endpoint','model'])
setup_op('/setup/kun','get',ref('SetupKunStatus'),description='读取独立Kun初始化实例配置与当前可用性。ready须有匹配的worker握手和仍有效的模型推理/函数调用证据。GET不启动模型调用；二进制变化或测试证据过期会使ready失效。')
setup_op('/setup/kun','post',ref('SetupKunStatus'),ref('SetupKunInput'),description='创建或更新专用setup-kun本机实例和工作区，保持默认Codex实例。校验expectedRevision，保存worker路径并启动最长10秒hello握手，不重复模型推理。缺worker可保存草稿；CLI显式--kun优先于向导路径。初始化助手有工作区写入能力，默认不启用宿主Bash。',idempotent_request=True)
schemas['SetupRepairInput']=obj({'kind':{'const':'codex-install'},'installId':st(pattern='^[a-f0-9]{24}$'),'requestId':st(pattern='^[a-f0-9]{24}$')},['kind','installId','requestId'])
schemas['SetupRepairRun']=obj({k:st() for k in ['id','kind','instanceId','workspaceId','sessionId','taskId','status','createdAt','expiresAt','sourceInstallId','error']}|{'attemptIds':arr(st())},['id','kind','instanceId','workspaceId','sessionId','taskId','status','createdAt','expiresAt','sourceInstallId','attemptIds'])
setup_op('/setup/repairs','post',ref('SetupRepairRun'),ref('SetupRepairInput'),description='为已失败的受管Codex安装创建普通Kun修复任务。要求初始化Kun和模型已就绪；任务绑定原安装版本、专用工作区与30分钟时限，最多3次受管重试。短期MCP只能读取该任务记录、选择已有源、安装、验证及记录经验，不授予通用宿主Shell或全局配置修改。requestId持久去重。',idempotent_request=True)
setup_op('/setup/repairs','get',obj({'items':arr(ref('SetupRepairRun'))},['items']),description='读取初始化修复任务列表及原任务/会话绑定。')
setup_op('/setup/repairs/{sid}','get',ref('SetupRepairRun'),description='读取指定初始化修复任务与受管重试编号。任务完成不代替安装结果检查。')
schemas['SetupAutoRepairInput']=obj({'kind':st(enum=['codex-install','image-build']),'sourceId':st(pattern='^[a-f0-9]{24}$'),'enabled':bool_,'requestId':st(pattern='^[a-f0-9]{24}$')},['kind','sourceId','enabled','requestId'])
schemas['SetupAutoRepair']=obj({'id':st(),'kind':st(enum=['codex-install','image-build']),'sourceId':st(),'enabled':bool_,'status':st(enum=['watching','revalidating','submitted','failed','disabled','completed','blocked']),'expiresAt':st(format='date-time'),'refreshAttempted':bool_,'modelRefreshedAt':st(format='date-time'),'kunRevision':integer,'repairId':st(),'sessionId':st(),'taskId':st(),'error':st(),'createdAt':st(format='date-time'),'updatedAt':st(format='date-time')},['id','kind','sourceId','enabled','status','refreshAttempted','createdAt','updatedAt'])
setup_op('/setup/auto-repairs','post',ref('SetupAutoRepair'),ref('SetupAutoRepairInput'),description='为一个明确来源安装/镜像构建持久注册或关闭失败自动交接。最多同时监视32项，每个来源至多一个修复任务；不扫描全部历史或递归修复Agent自己的重试。绑定当时Kun配置、worker、凭据及来源指纹，授权最长2小时。构建较久而仅模型测试证据过期时，授权内允许一次无副作用的完整能力复测，状态revalidating；配置/worker/凭据变化、授权到期或复测失败时blocked，不把全局模型测试30分钟有效期改成2小时。关闭页面后后台继续；enabled=false只阻止未派发交接，不取消已创建的修复任务。requestId重试保持原值和原请求。',idempotent_request=True)
setup_op('/setup/auto-repairs','get',obj({'items':arr(ref('SetupAutoRepair'))},['items']),description='读取最多200条自动交接授权和状态。submitted只表示已创建修复任务，须按taskId/sessionId查看执行结果。')
op=setup_op('/setup/agent-mcp','post',obj(extra=True),obj(extra=True),description='初始化修复任务专用MCP JSON-RPC端点。只接受本任务的短期Bearer能力；每次调用校验任务、会话、实例、工作区和到期，不接受管理员/应用凭据替代。不允许跨任务读取、任意命令、提权或全局软件安装。')
op.update({'x-administrator-only':False,'x-setup-task-capability-only':True,'security':[{'SetupTaskCapability':[]}]})

# Application-owned, repeatable Docker startup; no image/configuration writes.
schemas['ApplicationRuntimeInput']=obj({'instanceId':st(),'workspaceId':st(),'probe':bool_},['instanceId','workspaceId'])
schemas['ApplicationRuntime']=obj({'appId':st(),'instanceId':st(),'workspaceId':st(),'executionMode':st(enum=['local','docker']),'instanceRevision':integer,'image':st(),'probed':bool_,'modelTested':{'const':False},'accountReady':bool_,'servers':{'type':'object','additionalProperties':arr(st())},'errors':{'type':'object','additionalProperties':st()},'environment':obj({'id':st(),'state':st(),'imageId':st(),'revision':integer,'observedAt':st(),'pendingUpdate':bool_},['id','state','revision','pendingUpdate'])},['appId','instanceId','workspaceId','executionMode','probed','modelTested'])
for path,method in [('/applications/{appId}/runtime','get'),('/applications/{appId}/runtime/prepare','post')]:
 op=paths[path][method];op['x-administrator-only']=False;op['x-application-scopes']=['read'] if method=='get' else ['read','run']
 op['summary']='读取应用运行环境快照' if method=='get' else '准备 Codex Docker 环境或检查本机 Kun'
 op['description']='仅应用绑定的实例和工作区。GET 不启动容器，状态为最近观察值。POST 需显式传入匹配的 instanceId/workspaceId，可安全重试；不选择镜像、不部署待更新版本、不关闭已有会话、不调用模型。本机 Kun 检查 worker 和凭据可用性，probe=true 额外验证 worker 握手。Codex Docker 在 probe=true 时检查认证状态与 MCP 工具发现，返回名称而不返回密钥、URL 或宿主路径；探测成功不代表模型或业务质量通过。镜像构建、选择、认证与配置仍需管理员。'
 op['responses']['200']['content']['application/json']['schema']=ref('ApplicationRuntime')
 if method=='post':op['requestBody']={'required':True,'content':{'application/json':{'schema':ref('ApplicationRuntimeInput')}}}

paths['/setup/runtime-images']['post']['responses']['200']={'description':'Background job; acceptance is not readiness','content':{'application/json':{'schema':ref('ImageBuild')}}}
paths['/setup/runtime-images']['post']['description']='管理员在应用注册前准备共享镜像。build/pull/local 均异步入串行队列；相同在途请求复用任务。GET /instances/default/builds 与 log/cancel/delete 查看和管理。succeeded + offlineReady 仅代表离线工具检查，不表示模型认证、网络或研究通过；不会修改任何应用绑定。宿主机不需要 Python/npm。'
paths['/setup/runtime-profiles']['get']['description']='内置配置目录、宿主平台和支持状态。只读；不会构建、拉取或登录。'
# Fixed, scoped diagnostics: offline container probe, optional shared challenge,
# and fixed read-only MCP image tool. Never a general shell/MCP execution API.
schemas.update({'ApplicationRuntimeDiagnosticsInput': {'type': 'object',
                                        'additionalProperties': False,
                                        'required': ['instanceId', 'workspaceId', 'nonce'],
                                        'properties': {'instanceId': {'type': 'string'},
                                                       'workspaceId': {'type': 'string'},
                                                       'nonce': {'type': 'string', 'pattern': '^[0-9a-f]{24}$'},
                                                       'challenge': {'type': 'object',
                                                                     'additionalProperties': False,
                                                                     'required': ['path', 'nonce'],
                                                                     'properties': {'path': {'type': 'string',
                                                                                             'pattern': '^outputs/[A-Za-z0-9_-]{1,128}/\\.rundesk-probes/[0-9a-f]{24}/request\\.json$'},
                                                                                    'nonce': {'type': 'string',
                                                                                              'pattern': '^[0-9a-f]{24}$'}}},
                                                       'mcpImageServer': {'type': 'string', 'pattern': '^[a-zA-Z0-9_-]{1,64}$'}}},
 'ApplicationRuntimeDiagnostics': {'type': 'object',
                                   'required': ['schemaVersion',
                                                'appId',
                                                'instanceId',
                                                'workspaceId',
                                                'instanceRevision',
                                                'executionMode',
                                                'checkedAt',
                                                'modelTested',
                                                'modelVisionVerified',
                                                'runtime',
                                                'errors'],
                                   'properties': {'schemaVersion': {'const': 1},
                                                  'appId': {'type': 'string'},
                                                  'instanceId': {'type': 'string'},
                                                  'workspaceId': {'type': 'string'},
                                                  'instanceRevision': {'type': 'integer'},
                                                  'executionMode': {'const': 'docker'},
                                                  'checkedAt': {'type': 'string'},
                                                  'modelTested': {'const': False},
                                                  'modelVisionVerified': {'const': False},
                                                  'runtime': {'type': 'object',
                                                              'properties': {'status': {'enum': ['ready', 'incomplete']},
                                                                             'profileId': {'type': 'string'},
                                                                             'profileVersion': {'type': 'string'},
                                                                             'adapterContractVersion': {'type': 'integer'},
                                                                             'videoUseCommit': {'type': 'string'},
                                                                             'pythonVersion': {'type': 'string'},
                                                                             'ffmpegVersion': {'type': 'string'},
                                                                             'checks': {'type': 'object',
                                                                                        'additionalProperties': {'type': 'string'}}}},
                                                  'challenge': {'type': 'object',
                                                                'properties': {'status': {'enum': ['verified', 'failed']},
                                                                               'path': {'type': 'string'},
                                                                               'responsePath': {'type': 'string'},
                                                                               'nonce': {'type': 'string', 'pattern': '^[0-9a-f]{24}$'},
                                                                               'requestSHA256': {'type': 'string'}}},
                                                  'imageTransport': {'type': 'object',
                                                                     'properties': {'state': {'enum': ['verified',
                                                                                                       'failed',
                                                                                                       'unsupported']},
                                                                                    'nonce': {'type': 'string',
                                                                                              'pattern': '^[0-9a-f]{24}$'},
                                                                                    'imageSHA256': {'type': 'string'},
                                                                                    'mimeType': {'type': 'string'},
                                                                                    'width': {'type': 'integer'},
                                                                                    'height': {'type': 'integer'},
                                                                                    'code': {'type': 'string'}}},
                                                  'errors': {'type': 'object', 'additionalProperties': {'type': 'string'}}}}})
schemas['ApplicationRuntimeDiagnostics']['properties']['runtime']['properties']['ffprobeVersion'] = st()
schemas['ApplicationRuntimeDiagnostics']['properties']['runtime']['properties'].update({'hyperframesVersion': st(), 'gsapVersion': st(), 'nodeVersion': st(), 'browserVersion': st(), 'hasVideoUse': bool_})
schemas['ApplicationRuntimeDiagnostics']['properties'].update({'probed': bool_, 'accountReady': bool_, 'servers': {'type':'object','additionalProperties':arr(st())}})
schemas['ApplicationRuntimeDiagnostics']['required'] += ['probed', 'accountReady', 'servers']
paths['/applications/{appId}/runtime/diagnostics'] = {'post': {'operationId': 'post_applications_appId_runtime_diagnostics',
          'summary': '诊断已选运行容器、共享目录和固定 MCP 图片传输',
          'parameters': [{'name': 'appId', 'in': 'path', 'required': True, 'schema': {'type': 'string'}},
                         {'name': 'X-Request-ID',
                          'in': 'header',
                          'schema': {'type': 'string'},
                          'description': '可选关联编号；响应回传有效编号，否则由服务器生成。'}],
          'responses': {'200': {'description': '成功。202 仅表示任务已接收。',
                                'content': {'application/json': {'schema': {'$ref': '#/components/schemas/ApplicationRuntimeDiagnostics'}}},
                                'headers': {'X-Request-ID': {'schema': {'type': 'string'}},
                                            'RunDesk-API-Version': {'schema': {'type': 'string', 'enum': ['v1']}},
                                            'Idempotency-Replayed': {'schema': {'type': 'string', 'enum': ['true', 'false']},
                                                                     'description': '仅适用于幂等提交；true 表示返回原始回执。'}}},
                        'default': {'description': '结构化错误。retryable=true 仅允许按相同操作与 Key 重试。',
                                    'content': {'application/json': {'schema': {'$ref': '#/components/schemas/Error'}}}}},
          'x-administrator-only': False,
          'x-application-scopes': ['read', 'run'],
          'description': '需要 application-runtime-diagnostics 能力。只在已运行且绑定一致的 Codex Docker 容器执行固定隔离 Python；不会启动、选择、重建环境或回退宿主机，不调用模型。nonce '
                         '必须为24位小写十六进制。可选 challenge 路径必须属于本应用现有会话，challenge.nonce 等于顶层 nonce；请求文件为 {schemaVersion:1,nonce}，返回同目录原子创建 '
                         'response.json 的路径及原始请求 SHA-256。可选 mcpImageServer 只能选择有效配置的服务，调用固定只读工具 rundesk_diagnostic_image({nonce})；支持 HTTP '
                         'JSON，SSE/stdio 明确返回 unsupported。凭据只经容器 stdin/环境传递，返回图片摘要而非原图、URL、密钥或宿主路径。调用方须验证共享响应与预期图片摘要；modelVisionVerified '
                         '始终 false。诊断前后重新检查绑定、配置和容器。',
          'requestBody': {'required': True,
                          'content': {'application/json': {'schema': {'$ref': '#/components/schemas/ApplicationRuntimeDiagnosticsInput'}}}}}}

# Application runtime presets select administrator-approved, isolated bindings.
# Separate from /setup/runtime-profiles (image build recipes).
preset_id=st(pattern=r'^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$',maxLength=128)
schemas['ApplicationRuntimePreset']=obj({
 'id':preset_id,'appId':st(),'name':st(),'description':st(),'instanceId':st(),
 'workspaceId':st(),'enabled':bool_,'revision':integer,'created':st()
},['id','appId','name','instanceId','workspaceId','enabled','revision','created'])
schemas['ApplicationRuntimePresetInput']=obj({
 'name':st(minLength=1,maxLength=160),'description':st(maxLength=4096),
 'instanceId':st(),'workspaceId':st(),'enabled':bool_,'revision':integer
},['name','instanceId','workspaceId'])
schemas['ApplicationPresetBinding']=obj({'presetId':preset_id,'instanceId':st(),'workspaceId':st()},['presetId','instanceId','workspaceId'])
schemas['Application']['properties'].update({'runtimePresets':arr(ref('ApplicationRuntimePreset')),'presetId':st(),'presetRevision':integer,'presetEnabled':bool_})
schemas['UserGrant']['properties']['presetId']=preset_id
schemas['ApplicationConnect']['properties']['presetId']={'anyOf':[{'const':''},preset_id],'description':'选择管理员已登记的运行预设；省略或空值沿用原默认绑定，不接收任意镜像。'}
schemas['ApplicationConnectionResult']['properties']['presetId']=st()
schemas['Source']['properties']['presetId']=st(maxLength=128,description='应用运行预设；与冻结的实例/工作区精确匹配，省略保留旧默认语义。')
schemas['Source']['properties']['projectId']=st(pattern=r'^[a-f0-9]{24}$',description='应用项目；在已绑定的项目环境中由 RunDesk 解析专用工作区。')
schemas['ApplicationProjectEnvironment']=obj({'appId':st(),'projectId':st(pattern=r'^[a-f0-9]{24}$'),'presetId':st(),'name':st(),'instanceId':st(),'workspaceId':st(),'created':st()},['appId','projectId','name','instanceId','workspaceId','created'])
schemas['ApplicationProjectEnvironmentInput']=obj({'name':st(maxLength=160)})
schemas['KeyInput']['properties']['presetIds']=dict(type='array',items=preset_id,maxItems=100,uniqueItems=True)
schemas['KeyInput']['properties']['workspaceIds'].update(maxItems=100,uniqueItems=True)
schemas['KeyInput']['required']=['name','scopes']
schemas['KeyInput']['anyOf']=[{'required':['workspaceIds'],'properties':{'workspaceIds':{'minItems':1}}},{'required':['presetIds'],'properties':{'presetIds':{'minItems':1}}}]
schemas['ApplicationKey']['properties']['presetBindings']=arr(ref('ApplicationPresetBinding'))
schemas['ApplicationRuntimeInput']['properties']['presetId']=st(maxLength=128)
schemas['ApplicationRuntime']['properties']['presetId']=st(maxLength=128)
schemas['ApplicationRuntimeDiagnosticsInput']['properties']['presetId']=st(maxLength=128)
schemas['ApplicationRuntimeDiagnostics']['properties']['presetId']=st(maxLength=128)
for method,path in [('get','/applications/{appId}/runtime-presets'),('put','/applications/{appId}/runtime-presets/{presetId}')]:
 op=paths.setdefault(path,{}).setdefault(method,{'operationId':method+'_'+re.sub(r'[^A-Za-z0-9]+','_',path).strip('_'),'parameters':[],'responses':{}})
 for name in re.findall(r'\{([^}]+)\}',path):
  if not any(p.get('name')==name and p.get('in')=='path' for p in op['parameters']):op['parameters'].append({'name':name,'in':'path','required':True,'schema':preset_id if name=='presetId' else st()})
 op['x-administrator-only']=method=='put'
 if method=='get':op['x-application-scopes']=['read']
 op['summary']='读取应用批准的运行预设' if method=='get' else '管理员登记或启停应用运行预设'
 op['description']='预设绑定专用 Codex Docker 或本机 Kun 实例及工作区；创建后归属不可改。禁用保留历史并阻止新执行，已经接收的执行继续。应用凭据仅访问明确授权的精确预设绑定，不因新增预设自动扩权。镜像配置、凭据和工作区创建属于管理员；此接口不构建或运行模型。'
 response=arr(ref('ApplicationRuntimePreset')) if method=='get' else ref('ApplicationRuntimePreset')
 op['responses']['200']={'description':'成功','content':{'application/json':{'schema':response}}}
 op['responses']['default']={'description':'归属、修订或权限错误','content':{'application/json':{'schema':ref('Error')}}}
 if method=='put':op['requestBody']={'required':True,'content':{'application/json':{'schema':ref('ApplicationRuntimePresetInput')}}}
for method,path in [('get','/applications/{appId}/projects/{projectId}/environments'),('put','/applications/{appId}/projects/{projectId}/environments/{presetId}'),('get','/applications/{appId}/project-environments')]:
 op={'operationId':method+'_'+re.sub(r'[^A-Za-z0-9]+','_',path).strip('_'),'summary':'应用项目的独立 Agent 工作区','parameters':[],'responses':{},'x-administrator-only':path.endswith('/project-environments')}
 for name in re.findall(r'\{([^}]+)\}',path):
  schema=st(pattern=r'^[a-f0-9]{24}$') if name=='projectId' else ({'anyOf':[{'const':'__default__'},preset_id]} if name=='presetId' else st())
  op['parameters'].append({'name':name,'in':'path','required':True,'schema':schema})
 if not op['x-administrator-only']:op['x-application-scopes']=['read'] if method=='get' else ['read','run']
 op['description']='应用凭据只能选择授权的默认环境或额外预设。PUT 为一个 projectId 与一个预设创建不可变的独立工作区，重复请求返回原绑定；__default__ 表示应用默认环境。GET 仅显示当前凭据授权的绑定。项目文件与 Docker HOME 不跨项目共享；新建时快照复制已配置 Agent 的认证、MCP 和 Skills。项目容器内 VIDEO_APP_PROJECT_ID 由 RunDesk 注入，静态值被拒绝。'
 op['responses']['200']={'description':'成功','content':{'application/json':{'schema':arr(ref('ApplicationProjectEnvironment')) if method=='get' else ref('ApplicationProjectEnvironment')}}}
 op['responses']['default']={'description':'环境不可用或权限错误','content':{'application/json':{'schema':ref('Error')}}}
 if method=='put':op['requestBody']={'required':True,'content':{'application/json':{'schema':ref('ApplicationProjectEnvironmentInput')}}}
 paths[path]={method:op}
schemas['TaskSpec']['required']=['input']
schemas['TaskSpec']['anyOf']=[{'required':['workspaceId']},{'required':['source'],'properties':{'source':{'required':['projectId']}}}]
paths['/applications/{appId}/runtime']['get']['parameters'].append({'name':'presetId','in':'query','schema':st(maxLength=128)})
for path,method in [('/applications/{appId}/runtime','get'),('/applications/{appId}/runtime/prepare','post'),('/applications/{appId}/runtime/diagnostics','post')]:
 paths[path][method]['description']+=' 可选 presetId 选择已批准且获授权的精确绑定；省略保持原默认绑定。禁用预设仍可读取历史，不能开始新的执行。'
op=paths['/applications/{appId}/connect']['post']
op['x-administrator-only']=False
op['x-application-scopes']=['read']
op['description']='默认连接与初始 Skills/MCP 种子配置由管理员执行。presetId 非空时选择已登记的精确绑定；应用凭据只能只读确认已由管理员初始化的预设连接，不应用 defaults。重复连接不覆盖管理员配置或切换原默认绑定。'



schemas['ApplicationRuntimeSkills']=obj({'appId':st(),'presetId':st(),'instanceId':st(),'workspaceId':st(),'skills':arr(obj({'name':st(),'path':st(),'enabled':bool_},['name','path','enabled']))},['appId','instanceId','workspaceId','skills'])
path='/applications/{appId}/runtime/skills'
op=paths.setdefault(path,{}).setdefault('get',{'operationId':'get_application_runtime_skills','parameters':[{'name':'appId','in':'path','required':True,'schema':st()}],'responses':{}})
op.update({'summary':'读取所选绑定的技能资源引用','x-administrator-only':False,'x-application-scopes':['read'],'description':'仅返回精确应用/预设绑定的实际技能name/path/enabled，不返回模型、MCP原始配置或凭据。复用已准备的连接，不因只读请求启动环境；未准备时明确报错。path是Codex技能调用必需的资源引用。'})
op['parameters'].append({'name':'presetId','in':'query','schema':st(maxLength=128)})
op['responses']['200']={'description':'成功','content':{'application/json':{'schema':ref('ApplicationRuntimeSkills')}}}
op['responses']['default']={'description':'归属、权限或环境未准备错误','content':{'application/json':{'schema':ref('Error')}}}


# Flat platform build resources and native Codex plugin observation.
request24=st(pattern=r'^[a-f0-9]{24}$',description='同一逻辑操作重试保持不变；更改参数需新值。')
schemas['RecipePluginRequirement']=obj({'id':st(),'marketplace':st(),'version':st()},['id'])
schemas['RecipeSmokeSpec']=obj({'command':arr(st()),'timeoutSeconds':{'type':'integer','minimum':1,'maximum':600},'expectedFiles':arr(st(description='容器内规范绝对路径'))})
schemas['BuildRecipeManifest']=obj({'schemaVersion':{'const':1},'name':st(minLength=1,maxLength=120),'version':st(maxLength=64),'description':st(maxLength=4000),'dockerfile':st(),'plugins':arr(ref('RecipePluginRequirement')),'smoke':ref('RecipeSmokeSpec')},['schemaVersion','name','version'])
schemas['BuildRecipe']=obj(schemas['BuildRecipeManifest']['properties']|{k:st() for k in ['id','kind','profileId','contextSha256','recipeSha','created','updated','ownerRunId']}|{'revision':integer,'archived':bool_},['id','kind','revision','name','version','contextSha256','recipeSha','archived'])
schemas['ImageBuild']['properties'].update({k:st() for k in ['recipeId','recipeName','recipeVersion','recipeSha','ownerRunId','requestId','requestSha','rebuildOf','testKind']})
schemas['ImageBuild']['properties'].update({'recipeRevision':integer,'recipeSmoke':ref('RecipeSmokeSpec')})
schemas['ImageVersion']['properties']['availability']=st(enum=['available','unavailable','deleted'])
schemas['BuildCenterImage']=obj({'key':st(),'imageId':st(),'references':arr(st()),'sources':arr(obj({'kind':st(),'id':st(),'name':st(),'status':st(),'profileId':st(),'recipeId':st(),'recipeRevision':integer,'recipeName':st(),'recipeVersion':st()},['kind','id','name'])),'registrations':arr(obj({'instanceId':st(),'versionId':st()},['instanceId','versionId'])),'selectedBy':arr(obj({'instanceId':st(),'name':st()},['instanceId','name'])),'environments':arr(ref('Environment')),'availability':st(enum=['unverified','available','unavailable','deleted']),'checkedAt':st(),'error':st(),'lastTest':ref('ImageBuild')},['key','imageId','references','sources','registrations','selectedBy','environments','availability'])
schemas['BuildMaintenancePlan']=obj({'requestId':request24,'goal':st(),'hypothesis':st(),'preserve':arr(st()),'checks':arr(st())},['requestId','goal','hypothesis','preserve','checks'])
schemas['BuildMaintenanceAttempt']=obj({'plan':ref('BuildMaintenancePlan'),'buildId':st(),'status':st(),'imageId':st(),'contextSha256':st(),'verificationIds':arr(st()),'offline':bool_,'smoke':bool_,'verificationFailed':bool_,'error':st()},['plan','status','verificationIds','offline','smoke','verificationFailed'])
schemas['BuildMaintenanceView']=obj({'phase':st(enum=['planning','building','verifying','replanning','verified','blocked']),'maxAttempts':integer,'attempts':arr(ref('BuildMaintenanceAttempt')),'verifiedBuildId':st(),'experienceId':st(),'stopReason':st()},['phase','maxAttempts','attempts'])
schemas['BuildAssistantRun']=obj({k:st() for k in ['id','instanceId','workspaceId','parentWorkspaceId','sessionId','taskId','status','created','expiresAt','revokedAt','error','runtimeKind','sourceBuildId']}|{'skillBootstrap':{'const':True},'nativePluginInstalled':{'const':False},'protocolVersion':integer,'maintenance':ref('BuildMaintenanceView')},['id','instanceId','workspaceId','sessionId','taskId','status','created','expiresAt','skillBootstrap','nativePluginInstalled'])
schemas['NativePluginOrigin']=obj({'type':{'const':'native_plugin'},'pluginId':st(),'pluginDisplayName':st()},['type','pluginId'])
schemas['NativePluginStatus']=obj({'id':st(),'displayName':st(),'configured':bool_,'enabled':{'type':['boolean','null']},'loaded':st(enum=['observed','unknown']),'inventoryState':{'const':'unknown'},'skills':arr(obj({'name':st(),'path':st(),'enabled':{'type':['boolean','null']},'origin':ref('NativePluginOrigin')},['name','path','enabled','origin'])),'mcpServers':arr(obj({'name':st(),'runtimeStatus':st(),'origin':ref('NativePluginOrigin')},['name','origin']))},['id','configured','enabled','loaded','inventoryState','skills','mcpServers'])
schemas['NativePluginSupport']=obj({'inspection':bool_,'configuration':bool_,'effectiveComponents':bool_,'nativeInventory':{'const':False},'nativeMutation':{'const':False},'code':st()},['inspection','configuration','effectiveComponents','nativeInventory','nativeMutation','code'])
schemas['NativePluginWarning']=obj({'code':st(),'message':st()},['code','message'])
schemas['NativePluginOverview']=obj({'instanceId':st(),'workspaceId':st(),'backend':st(),'runtime':st(),'readOnly':{'const':True},'support':ref('NativePluginSupport'),'plugins':arr(ref('NativePluginStatus')),'warnings':arr(ref('NativePluginWarning'))},['instanceId','backend','runtime','readOnly','support','plugins','warnings'])
schemas['PluginPackageInspection']=obj({'readOnly':{'const':True},'installSupported':{'const':False},'format':st(),'manifestPath':st(),'manifest':obj({'name':st(),'version':st(),'description':st()},['name']),'components':arr(obj({'kind':st(),'name':st(),'path':st(),'declared':bool_},['kind','name','declared'])),'dependencies':arr(obj({'name':st(),'requirement':st()},['name'])),'compatibility':obj({'codex':st(),'kun':{'const':'unsupported'},'stableNativeInstall':{'const':False},'openaiExtensionSource':st()},['codex','kun','stableNativeInstall','openaiExtensionSource']),'unknownFields':arr(st()),'warnings':arr(ref('NativePluginWarning'))},['readOnly','installSupported','format','manifestPath','manifest','components','dependencies','compatibility','unknownFields','warnings'])


# Build-time source catalogs and frozen public parameters. Addresses are not credentials.
string_map={'type':'object','additionalProperties':st()}
source_values={'type':'object','additionalProperties':string_map}
schemas['BuildSourceField']=obj({'id':st(),'label':st(),'argument':st(pattern='^RD_[A-Z0-9_]+$'),'kind':st(enum=['url','urls','image'])},['id','label','argument'])
schemas['BuildSourceType']=obj({'id':st(),'name':st(),'fields':arr(ref('BuildSourceField')),'detectPattern':st()},['id','name','fields'])
schemas['BuildSourceEntry']=obj({'id':st(),'name':st(),'type':st(),'values':string_map,'description':st(),'requiresConfiguration':bool_},['id','name','type','values'])
schemas['BuildSourceGroup']=obj({'id':st(),'name':st(),'sources':arr(ref('BuildSourceEntry'))},['id','name','sources'])
schemas['BuildSourceCatalog']=obj({'schemaVersion':{'const':1},'revision':st(description='当前源列表SHA；保存时提供，防止覆盖并发修改'),'defaultGroup':st(),'groups':arr(ref('BuildSourceGroup')),'types':arr(ref('BuildSourceType'))},['schemaVersion','groups'])
schemas['BuildSourceOptions']=obj({'group':st(),'catalogRevision':st(),'selections':string_map,'overrides':source_values},['group'])
schemas['BuildSourceSnapshot']=obj({'definitions':arr(ref('BuildSourceType')),'group':st(),'catalogSHA':st(),'selections':string_map,'values':source_values,'arguments':string_map,'unconfigured':arr(st())},['group','catalogSHA','selections','values','arguments'])
schemas['BuildSourceCapability']=obj({'type':st(),'detected':bool_,'supported':bool_,'arguments':arr(st())},['type','detected','supported','arguments'])
schemas['ImageBuild']['properties']['buildSources']=ref('BuildSourceSnapshot')
# Tool bases are prepared inside the same job; IDs appear as stages complete.
schemas['BuildBaseLayer']=obj({'id':st(),'inputSha256':st(),'arguments':string_map,'key':st(),'parentImageId':st(),'imageId':st()},['id','inputSha256','arguments'])
schemas['BuildBaseSnapshot']=obj({'schemaVersion':{'const':1},'platform':st(),'target':st(),'planSha256':st(),'rootReference':st(),'rootImageId':st(),'layers':arr(ref('BuildBaseLayer'))},['schemaVersion','platform','target','planSha256','rootReference','layers'])
schemas['ImageBuild']['properties']['baseImages']=ref('BuildBaseSnapshot')

schemas['RuntimeImageIdentity']=obj({'profileVersion':st(),'agentReach':bool_,'upstream':obj(extra=True),'toolLabels':string_map},['profileVersion','agentReach'])
schemas['ImageBuild']['properties']['runtimeIdentity']=ref('RuntimeImageIdentity')
schemas['BuildRuntimeOptions']=obj({'mode':st(enum=['auto','native','base','npm'],description='auto优先复用同版本受管Linux安装，无匹配安装则npm；native/base显式选择失败不静默回退'),'reference':st(description='base模式的完整本地镜像引用，需包含Node22+/npm/node用户及精确Codex')})
schemas['BuildRuntimeSnapshot']=obj({k:st() for k in ['requestedMode','mode','version','platform','reference','imageId','installId','assetSha256','integrity','reason']}|{'assetBytes':integer},['requestedMode','mode','version','platform'])
schemas['BuildRuntimeAvailability']=obj({'version':st(),'platform':st(),'nativeAvailable':bool_,'nativeInstallId':st(),'reason':st()},['version','platform','nativeAvailable'])
schemas['ImageBuild']['properties']['codexRuntime']=ref('BuildRuntimeSnapshot')
schemas['BuildExperienceEvidence']['properties']['codexRuntime']=ref('BuildRuntimeSnapshot')


def build_op(path,method,response,body=None,status='200',description=''):
 op=paths.setdefault(path,{}).setdefault(method,{'operationId':method+'_'+re.sub(r'[^A-Za-z0-9]+','_',path).strip('_'),'parameters':[{'name':name,'in':'path','required':True,'schema':st()} for name in re.findall(r'\{([^}]+)\}',path)]})
 op['x-administrator-only']=True
 op.pop('x-application-scopes',None)
 op['summary']='管理员：'+description
 op['description']=description+'。普通应用凭据与成员默认拒绝。创建型操作使用body/form中的24位requestId持久去重；不使用通用JSON Idempotency-Key拦截multipart。'
 op['responses']={status:{'description':'已接收，执行终态需查询任务' if status=='202' else '成功','content':{'application/json':{'schema':response}}},'default':{'description':'结构化权限、归属、状态或执行错误','content':{'application/json':{'schema':ref('Error')}}}}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 return op


# Public prebuilt images and verified registry publications.
schemas['PublicImageSource']=obj({'id':st(),'name':st(),'reference':st(description='完整 registry/repository@sha256:64位摘要；同条目的源必须保持相同摘要，不包含认证信息')},['id','name','reference'])
schemas['PublicImageEntry']=obj({'id':st(),'profileId':st(enum=['news2douyin','people-search','video-build','hyperframes','video-use','openmontage']),'profileVersion':st(),'codexVersion':st(),'platform':st(description='linux/amd64 等精确平台'),'sources':{'type':'array','minItems':1,'maxItems':8,'items':ref('PublicImageSource')}},['id','profileId','profileVersion','codexVersion','platform','sources'])
schemas['PublicImageCatalog']=obj({'schemaVersion':{'const':1},'revision':st(),'items':{'type':'array','maxItems':128,'items':ref('PublicImageEntry')}},['schemaVersion','items'])
schemas['PublicImageSnapshot']=obj({k:st() for k in ['id','sourceId','reference','platform','profileVersion','catalogRevision']},['id','sourceId','reference','platform','profileVersion','catalogRevision'])
schemas['ImageBuild']['properties']['publicImage']=ref('PublicImageSnapshot')
op=build_op('/setup/public-images','get',ref('PublicImageCatalog'),description='读取已配置的公共预构建镜像目录')
op['description']='管理员读取外置目录。发行默认列表为空，不声称存在官方镜像；首次复制到数据目录config/public-images.json，RUNDESK_PUBLIC_IMAGES可指定运行文件。GET不会联网搜索、拉取镜像或验证公共访问。'
op=build_op('/setup/public-images','put',ref('PublicImageCatalog'),ref('PublicImageCatalog'),description='按revision原子保存公共镜像目录')
op['description']='须提交当前revision；冲突返回409。校验精确预设/Codex版本、平台及Digest引用；目录是管理员配置，保存不构成匿名下载或业务测试证明。不更新已有实例和任务快照。'
runtime_image_input=obj({'codexRuntime':ref('BuildRuntimeOptions'),'profileId':st(),'codexVersion':st(),'source':st(enum=['build','pull','local']),'reference':st(),'publicImageId':st(),'publicSourceId':st(),'catalogRevision':st(),'requestId':st(pattern=r'^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$')})
runtime_image_input['anyOf']=[{'required':['profileId','codexVersion','reference']},{'required':['publicImageId','publicSourceId','catalogRevision']}]
paths['/setup/runtime-images']['post']['requestBody']={'required':True,'content':{'application/json':{'schema':runtime_image_input}}}
paths['/setup/runtime-images']['post']['description']='管理员异步准备镜像。build/pull/local进入持久串行队列；公开目录选择按revision、平台、预设版本核对并冻结Digest。可选8–128位requestId在成功终态和目录变更后仍重放原任务；字段变化冲突。手工标签保留兼容，但不能称为不可变公共版本。成功必须通过本机身份与离线工具检查。拉取失败不会自动改成本机构建。'
schemas['ImagePublicationReadiness']=obj({'eligible':bool_,**{k:st() for k in ['sourceBuildId','imageId','reason','offlineTestId','smokeTestId','profileId','profileVersion','codexVersion','platform']}},['eligible'])
schemas['ImagePublication']=obj({k:st() for k in ['id','sourceBuildId','target','requestId','status','imageId','offlineTestId','smokeTestId','profileId','profileVersion','codexVersion','platform','digest','reference','created','updated','error','publicCheckedAt','publicAccessError']}|{'publicImage':ref('PublicImageEntry'),'publicAccessVerified':bool_,'publicChecking':bool_,'logTruncated':bool_},['id','sourceBuildId','target','requestId','status','imageId','offlineTestId','smokeTestId','profileId','profileVersion','codexVersion','platform','created','updated','publicAccessVerified','logTruncated'])
build_op('/build-center/images/{key}/publication-readiness','get',ref('ImagePublicationReadiness'),description='读取固定镜像是否具备同源Offline和Smoke发布证据')
build_op('/build-center/publications','get',obj({'items':arr(ref('ImagePublication'))},['items']),description='读取持久化发布任务与公开访问检查结果')
op=build_op('/build-center/publications','post',ref('ImagePublication'),obj({'sourceBuildId':st(),'target':st(description='完整仓库/路径:固定版本标签，拒绝latest、Digest及凭据URL'),'requestId':request24,'confirm':{'const':True}},['sourceBuildId','target','requestId','confirm']),status='202',description='发布已通过同源Offline和Smoke测试的固定镜像')
op['description']='管理员显式提交；只上传已冻结的预设镜像，不执行构建。使用服务账户Docker凭据。固定Image ID打标签后上传并核对仓库Digest；持久requestId去重。成功上传不表示仓库公开。重启或不确定结果不自动重推，不修改公开目录或应用绑定。'
build_op('/build-center/publications/{id}','get',ref('ImagePublication'),description='读取发布状态、仓库摘要与可供目录使用的条目')
op=build_op('/build-center/publications/{id}/log','get',obj({'text':st(),'next':{'type':'integer','format':'int64'},'status':st(),'truncated':bool_},['text','next','status','truncated']),description='读取有界脱敏的发布日志')
op['parameters'].append({'name':'after','in':'query','schema':{'type':'integer','minimum':0,'default':0}})
build_op('/build-center/publications/{id}/cancel','post',ref('ImagePublication'),description='停止排队或进行中的上传；已经传到仓库的内容不回滚')
op=build_op('/build-center/publications/{id}/check-public','post',ref('ImagePublication'),description='使用空Docker配置核对匿名manifest访问、Digest和平台')
op['description']='仅对成功发布的不可变引用进行有界只读检查；隔离已登录Docker凭据。publicAccessVerified只证明本次匿名manifest访问，不证明全部层下载、平台Cookie、模型或业务任务。不会修改第三方仓库可见性。'

for publication_path in ['/build-center/publications','/build-center/publications/{id}/cancel','/build-center/publications/{id}/check-public']:
 paths[publication_path]['post']['parameters'].append({'name':'Idempotency-Key','in':'header','required':True,'schema':st(minLength=8,maxLength=128)})

op=build_op('/build-center/runtime-options','get',ref('BuildRuntimeAvailability'),description='读取精确Codex版本对应的受管本机运行时可用性')
op['parameters'].append({'name':'codexVersion','in':'query','required':True,'schema':st()})
op['description']='只读检查运行节点受管安装记录，不下载、不运行容器。nativeAvailable不代替入队时的归档完整性、平台和实际版本检查；base镜像在构建执行时验证。'
op=build_op('/build-center/sources/defaults','get',ref('BuildSourceCatalog'),description='读取当前发行版附带的源列表供显式合并')
op['description']='只读，不覆盖数据目录源列表。客户端仅将缺失分组、类型、字段和条目补入草稿，经既有PUT revision校验保存；同名自定义值保持不变。'
op=build_op('/build-center/sources','get',ref('BuildSourceCatalog'),description='读取外置下载源列表与可扩展参数类型')
op['description']='仅管理员。按构建节点读取运行列表；首次从发行文件复制到数据目录，之后修改无需重启。不承诺源的地域、速度或实际可达性。'
op=build_op('/build-center/sources','put',ref('BuildSourceCatalog'),ref('BuildSourceCatalog'),description='按revision更新外置源列表')
op['description']='仅管理员。须提交读取时的revision；不一致返回409并保留原列表。只接受公开地址，不接受URL凭据或查询参数；不改写既有构建快照。'
build_op('/build-center/recipes/{rid}/sources','get',obj({'types':arr(ref('BuildSourceCapability'))},['types']),description='识别配方实际来源类型及已声明并使用的源参数')
op=build_op('/build-center/recipes/{rid}/dockerfile','get',obj({'dockerfile':st(),'path':st(),'template':bool_},['dockerfile','path','template']),description='预览外置或冻结配方的Dockerfile')
op['parameters'].append({'name':'codexVersion','in':'query','schema':st(),'description':'内置配方可选精确Codex版本；省略时预览模板。自定义配方不可覆盖。'})
op=build_op('/build-center/recipes/{rid}/context.zip','get',st(format='binary'),description='下载完整构建上下文ZIP')
op['parameters'].append({'name':'codexVersion','in':'query','schema':st(),'description':'内置配方必须提供精确Codex版本；自定义配方按原快照导出。'})
op['responses']['200']['content']={'application/zip':{'schema':st(format='binary')}}
build_op('/build-center/recipes','get',obj({'items':arr(ref('BuildRecipe'))},['items']),description='读取内置与自定义配方')
op=build_op('/build-center/recipes','post',ref('BuildRecipe'),description='导入并冻结自定义配方，拒绝危险路径和凭据文件')
op['requestBody']={'required':True,'content':{'multipart/form-data':{'schema':obj({'manifest':st(description='BuildRecipeManifest的JSON字符串'),'context':st(format='binary',description='Docker context ZIP，最多32MiB'),'requestId':request24},['manifest','context','requestId'])}}}
build_op('/build-center/recipes/{rid}','get',ref('BuildRecipe'),description='读取配方冻结元数据')
op=build_op('/build-center/recipes/{rid}','delete',ref('BuildRecipe'),description='归档自定义配方，保留历史和输入，内置项不可更改')
op['parameters'].append({'name':'revision','in':'query','required':True,'schema':integer})
build_op('/build-center/recipes/{rid}/build','post',ref('ImageBuild'),obj({'recipeRevision':integer,'codexVersion':st(),'reference':st(),'noCache':bool_,'requestId':request24,'recipeSha':st(),'buildSources':ref('BuildSourceOptions'),'codexRuntime':ref('BuildRuntimeOptions')},['recipeRevision','requestId']),description='在现有队列构建已冻结配方，不修改默认助手')
build_op('/build-center/builds','get',obj({'items':arr(ref('ImageBuild'))},['items']),description='读取setup、应用和平台全局构建')
build_op('/build-center/builds/{bid}','get',ref('ImageBuild'),description='读取全局构建状态')
build_op('/build-center/builds/{bid}/rebuild','post',ref('ImageBuild'),obj({'requestId':request24,'noCache':bool_},['requestId']),description='复制经过摘要校验的历史冻结输入，创建新构建')
build_op('/build-center/builds/{bid}/cancel','post',ref('ImageBuild'),description='取消排队或运行中的构建')
for path in ['/build-center/builds/{bid}/log','/build-center/tests/{id}/log']:
 op=build_op(path,'get',obj({'text':st(),'next':integer,'status':st(),'truncated':bool_},['text','next','status','truncated']),description='读取有界脱敏日志，游标针对脱敏后流')
 op['parameters'].append({'name':'after','in':'query','schema':{'type':'integer','minimum':0}})
build_op('/build-center/images','get',obj({'items':arr(ref('BuildCenterImage'))},['items']),description='按固定Image ID聚合RunDesk登记或构建的镜像')
build_op('/build-center/images/{key}','get',ref('BuildCenterImage'),description='读取镜像来源和引用')
build_op('/build-center/images/{key}/check','post',ref('BuildCenterImage'),description='核对实际固定镜像，失败标unavailable，不推断已删除')
build_op('/build-center/images/{key}','delete',obj({'imageId':st(),'deleted':bool_,'registrationCount':integer},['imageId','deleted','registrationCount']),obj({'imageId':st(),'requestId':request24},['imageId','requestId']),description='按不可变ID非强制删除实际Docker镜像，保护实例、环境、活动任务及外部容器引用；保留历史、项目和HOME')
build_op('/build-center/images/{key}/launch','post',obj({'instance':ref('Instance'),'workspace':ref('Workspace'),'environment':ref('Environment')},['instance','workspace','environment']),obj({'name':st(),'instanceId':st(),'workspaceId':st(),'requestId':request24,'providerMode':st(enum=['inherit-default','existing']),'providerRevision':integer},['name','requestId']),description='创建或显式复用独立空闲实例，沿用环境生命周期启动，不运行模型')
build_op('/build-center/images/{key}/tests','post',ref('ImageBuild'),obj({'kind':st(enum=['offline','smoke']),'requestId':request24},['kind','requestId']),status='202',description='队列执行离线检查或冻结smoke，不调用模型或外部服务')
build_op('/build-center/tests/{id}','get',ref('ImageBuild'),description='读取镜像检查任务')
schemas['BuildAssistantRunList']=obj({'items':{'type':'array','items':ref('BuildAssistantRun'),'maxItems':20},'hasMore':bool_},['items','hasMore'])
op=build_op('/build-center/assistant-runs','get',ref('BuildAssistantRunList'),description='按精确原构建读取对应的持久修复任务')
op['parameters'].append({'name':'sourceBuildId','in':'query','required':True,'schema':st(pattern='^[a-f0-9]{24}$',minLength=24,maxLength=24),'description':'存在的完整原构建编号；必须恰好提供一次，不接受其他查询参数。'})
op['description']='管理员只读查询，按精确 sourceBuildId 返回安全的 BuildAssistantRun 投影及当前任务、维护状态，不返回内部能力或工作区路径，不启动、重提或撤销修复。items 最多20条，按 created 降序、相同时 id 降序；空结果为[]。hasMore 只表示还有被省略的较早修复，不提供offset/limit或分页游标。缺失、重复、多余或非法查询返回400 invalid_assistant_query；空白或格式错误的来源返回400 invalid_assistant_source，格式正确但不存在的来源返回404 build_not_found。普通应用凭据与成员拒绝。任务完成不能替代 maintenance.verifiedBuildId 及同源offline/smoke验证。'
build_op('/build-center/assistant-runs','post',ref('BuildAssistantRun'),obj({'prompt':st(minLength=1,maxLength=65536),'instanceId':st(),'workspaceId':st(description='只作为父项目上下文，任务使用新专用工作区'),'sourceBuildId':st(description='可选失败/中断构建编号，授权只读来源快照并创建独立修复配方'),'requestId':request24},['prompt','requestId']),description='界面使用配置的本机 Kun 维护助手；Codex 构建 API 保留兼容。新 Kun 任务采用计划协议 v1，最多三次候选，成功由同源 offline/smoke 证据决定。bootstrap Skill 并注入限时构建 MCP，不安装原生插件')
build_op('/build-center/assistant-runs/{id}','get',ref('BuildAssistantRun'),description='读取构建助手任务与会话绑定')
build_op('/build-center/assistant-runs/{id}/revoke','post',ref('BuildAssistantRun'),description='撤销任务构建能力；已启动Docker构建由原取消接口处理')
op=build_op('/build-center/mcp','post',obj(extra=True),obj(extra=True),description='限时、精确任务绑定的构建MCP JSON-RPC端点')
op.update({'x-administrator-only':False,'x-build-task-capability-only':True,'security':[{'BuildTaskCapability':[]}],'description':'只接受当前构建任务的短期Bearer能力；验证task/session/instance/workspace/path和到期。不能用管理员或应用凭据替代。允许读取显式sourceBuildId的失败快照并导出到专用工作区，开放自身配方导出/打包/导入、源列表读取、构建、日志、取消、产物、检查及经验记录；不授予镜像删除、实例管理、原生插件安装、通用管理或跨任务访问。仅此精确端点自鉴权，Host/Origin守卫仍生效。MCP通知可返回202。'})
op=build_op('/instances/{iid}/plugins','get',ref('NativePluginOverview'),description='用稳定config/skills/MCP接口识别配置和组件来源，安装清单未知')
op['parameters'].append({'name':'workspaceId','in':'query','schema':st(),'description':'省略只返回支持能力，不启动进程'})
op=build_op('/plugins/inspect','post',ref('PluginPackageInspection'),description='只读检查portable或Codex兼容插件ZIP，不安装或执行')
op['requestBody']={'required':True,'content':{'multipart/form-data':{'schema':obj({'file':st(format='binary',description='最多16MiB的原生插件ZIP')},['file'])}}}
for action in ['install','uninstall']:
 op=build_op('/instances/{iid}/plugins/'+action,'post',ref('Error'),status='501',description='原生插件生命周期尚无稳定驱动，明确拒绝且不变更')

# Read-only observation and transcript contracts. Keep these declarations in the
# generator: internal/observation/model.go owns the metadata model, while
# internal/tracequery/{unified,transcript}.go own projection limits and selectors.
observation_sources=['host','codex_app_server','kun_sdk','observeproxy']
observation_kinds=['run','model','tool','mcp','approval','message','reasoning','context','usage','transport','error','event']
int64={'type':'integer','format':'int64'}
int32={'type':'integer','format':'int32'}
def observation_obj(props,required=(),description=None):
 schema={'type':'object','properties':props,'additionalProperties':False}
 if required:schema['required']=list(required)
 if description:schema['description']=description
 return schema

schemas['ObservationNativeIDs']=observation_obj({
 'rpcId':st(),'threadId':st(),'turnId':st(),'itemId':st(),'itemType':st(),'callId':st(),
 'step':int64,'purpose':st(),'workerSequence':int64,'workerRevision':int64,
 'mcpServer':st(),'mcpExchangeId':st(),'captureId':st(),'transportId':st(),
})
schemas['ObservationEvidence']=observation_obj({
 'eventId':int64,'readWith':st(enum=['event','llm_request']),'workerSequence':int64,
},['eventId','readWith'])
schemas['ObservationUsage']=observation_obj({
 'scope':st(),'aggregation':st(),'evidence':arr(ref('ObservationEvidence')),
},['scope','aggregation','evidence'],'用量证据语义，不是结算账单。累计thread与逐调用用量不可直接求和或跨来源重复统计；原始计数通过evidence读取。')
schemas['ObservationTransport']=observation_obj({
 'method':st(),'statusCode':int64,'websocket':bool_,'requestBytes':int64,'responseBytes':int64,
 'incomplete':bool_,'truncated':bool_,'captureLoss':bool_,'headersRedacted':bool_,'complete':bool_,
},['websocket','requestBytes','responseBytes','incomplete','truncated','captureLoss','headersRedacted','complete'])
schemas['UnifiedObservationEvent']=observation_obj({
 'id':st(),'eventId':int64,'sessionId':st(),'taskId':st(),'runId':st(),
 'source':st(enum=observation_sources),'sourceBasis':st(),'kind':st(enum=observation_kinds),
 'method':st(),'direction':st(),'time':st(),'clock':st(),'phase':st(),'status':st(),
 'association':st(),'associationBasis':st(),'native':ref('ObservationNativeIDs'),
 'evidence':arr(ref('ObservationEvidence')),'issues':arr(st()),
 'usage':ref('ObservationUsage'),'transport':ref('ObservationTransport'),
},['id','eventId','sessionId','source','sourceBasis','kind','method','direction','time','clock','phase','status','association','associationBasis','native','evidence','issues'],
 '仅白名单元数据，原始payload留在现有事件日志。sourceBasis/associationBasis说明来源和轮次判断依据。')
schemas['UnifiedObservationActivity']=observation_obj({
 'id':st(),'sessionId':st(),'taskId':st(),'runId':st(),'source':st(enum=observation_sources),
 'sourceBasis':st(),'kind':st(enum=observation_kinds),'type':st(),'title':st(),'status':st(),
 'start':st(),'end':st(),'clock':st(),'durationMs':int64,'reportedDurationMs':int64,
 'point':bool_,'startObserved':bool_,'endObserved':bool_,'association':st(),'associationBasis':st(),
 'native':ref('ObservationNativeIDs'),'evidence':arr(ref('ObservationEvidence')),
 'evidenceTruncated':bool_,'missing':arr(st()),'issues':arr(st()),
 'usage':ref('ObservationUsage'),'transport':ref('ObservationTransport'),
},['id','sessionId','source','sourceBasis','kind','type','title','status','clock','point','startObserved','endObserved','association','associationBasis','native','evidence','evidenceTruncated','missing','issues'],
 '宿主run、生命周期步骤或独立transport活动；同run不代表同次模型调用。缺失和截断保留，历史task身份只从固定范围内日志补充。')
schemas['UnifiedObservationPage']=observation_obj({
 'schemaVersion':dict(int32,enum=[1]),'sessionId':st(),'snapshotThrough':int64,
 'observations':arr(ref('UnifiedObservationEvent')),'nextAfter':int64,'hasMore':bool_,'coverage':st(),
},['schemaVersion','sessionId','snapshotThrough','observations','nextAfter','hasMore','coverage'])
schemas['UnifiedActivityPage']=observation_obj({
 'schemaVersion':dict(int32,enum=[1]),'sessionId':st(),'snapshotThrough':int64,
 'activity':arr(ref('UnifiedObservationActivity')),'total':int32,'offset':int32,'nextOffset':int32,
 'hasMore':bool_,'coverage':st(),
},['schemaVersion','sessionId','snapshotThrough','activity','total','offset','nextOffset','hasMore','coverage'])
schemas['TranscriptBlock']=obj({
 'kind':st(enum=['text','code','json','diff','file']),'text':st(),'label':st(),'language':st(),'path':st(),
},['kind','text'])
schemas['TranscriptEntry']=obj({
 'id':st(description='与 activity.id 相同的稳定标识。'),'activity':ref('UnifiedObservationActivity'),
 'role':st(enum=['user','assistant','tool','reasoning','system']),'title':st(),
 'blocks':{'type':'array','maxItems':32,'items':ref('TranscriptBlock')},
 'contentTruncated':bool_,'contentUnavailable':bool_,
 'contentPartial':{'type':'boolean','description':'消息尚未结束；可见增量不能作为完成证据。'},
},['id','activity','role','title','blocks','contentTruncated','contentUnavailable','contentPartial'])
schemas['TranscriptPage']=obj({
 'schemaVersion':{'type':'integer','enum':[1]},'sessionId':st(),
 'snapshotThrough':{'type':'integer','minimum':0},
 'entries':{'type':'array','maxItems':50,'items':ref('TranscriptEntry')},
 'total':{'type':'integer','minimum':0},'offset':{'type':'integer','minimum':0},
 'nextOffset':{'type':'integer','minimum':0},'hasMore':bool_,'coverage':st(),
},['schemaVersion','sessionId','snapshotThrough','entries','total','offset','nextOffset','hasMore','coverage'])

unified_query_description=' observations/activity 是 schemaVersion=1 的统一只读观测投影，source=unified_observation；前者按 after/limit 读取元数据事件，后者按 offset/limit 读取运行时步骤及传输活动。原始证据引用既有 event 或 llm_request，不复制正文。所有筛选和身份补充限于固定 through；Kun sequence/revision 独立保留，WebSocket 连接不能据建立时标签强归整个轮次。'
transcript_query_description=' transcript 为统一观测模型的会话阅读投影，source=unified_observation，返回 TranscriptPage；仅接受 through/runId/offset/limit，默认 20、最大 50 条。原始正文仍留在事件日志。单条最多 12000 个 Unicode 字符/32 个内容块，每页原始内容读取预算 16 MiB；超出时 contentTruncated/contentUnavailable 明示，使用 activity.evidence 读取来源。开放中的 Codex 消息可包含按原生 turnId/itemId 唯一对应的保留增量，并标记 contentPartial；不表示调用完成。HTTP 正文不进入会话内容，传输活动独立展示。'
unified_parameter_notes={
 'after':' observations 使用返回的 nextAfter 继续按事件编号分页。',
 'through':' observations/activity 同样固定此宿主上界；显式 0 始终为空快照。 transcript 同样适用。',
 'offset':' activity 为统一活动的记录偏移。 transcript 同样适用。',
 'limit':' observations/activity 默认 50、最大 200。 transcript 同样适用。 transcript 默认 20、最大 50。',
 'runId':' observations/activity 按明确或有证据重建的轮次筛选，不按时间强行归并跨来源请求。 transcript 同样适用。',
}
# Apply to both routes after the member projection, whose description replaces
# the base route's authorization text but shares these projection semantics.
for path in ['/sessions/{sid}/debug/query','/member/{grantId}/sessions/{sid}/debug/query']:
 op=paths[path]['get']
 op['description']+=unified_query_description+transcript_query_description
 op['description']+=' statistics 的 timing 为 DebugTimingSummary：durationMs 仅完整有效的同钟区间，clock 与 startMethod/endMethod 声明依据；只有宿主 run/input 到终态的区间代表包含提交后等待的本轮总耗时，原生 turn/started 与 Kun worker 区间不包含宿主启动前等待。observedElapsedMs 仅进行中轮次在同一时钟的已保留事件跨度，不使用当前系统时间。缺失和无效边界不是零耗时；knownWorkDurationMs 不包含通信观测且不等于墙钟时间。'
 for parameter in op['parameters']:
  if parameter['name'] in unified_parameter_notes:
   parameter['description']+=unified_parameter_notes[parameter['name']]
 op['parameters'] += [
  {'name':'source','in':'query','required':False,'schema':st(enum=observation_sources),'description':'仅 observations/activity：记录来源。外层响应 source=unified_observation；单条记录保留来源判定依据。'},
  {'name':'recordKind','in':'query','required':False,'schema':st(maxLength=256,enum=observation_kinds),'description':'仅 observations/activity：规范化记录类别的精确匹配；未知原生方法保留为 event，不丢弃证据。'},
 ]

# Skill Center uses a local administrator-only register wrapper, rather than
# direct mux.HandleFunc literals. Keep its complete routes and bounded review
# error bodies explicit so generic route discovery cannot silently omit them.
skill_source=st(enum=['clawhub','skillsmp','skills.sh','github'])
skill_digest=st(pattern=r'^sha256:[a-f0-9]{64}$',description='路径、完整字节和执行位的 rundesk-skill-v1 内容摘要。')
skill_pack_id=st(pattern=r'^[a-f0-9]{24}$')
schemas['SkillFinding']=obj({k:st() for k in ['id','ruleId','severity','category','file','evidence','reason','recommendation']}|{'line':integer},['id','ruleId','severity','category','file','line','evidence','reason','recommendation'])
schemas['SkillScanCoverage']=obj({'filesSeen':integer,'filesScanned':integer,'filesSkipped':integer,'skipped':arr(obj({'file':st(),'reason':st()},['file','reason']))},['filesSeen','filesScanned','filesSkipped','skipped'])
schemas['SkillScanReport']=obj({
 'engine':st(),'engineVersion':st(),'digest':skill_digest,
 'status':st(enum=['completed','incomplete','error','unavailable']),
 'recommendation':st(enum=['no_findings','review','incomplete']),
 'findings':arr(ref('SkillFinding')),'coverage':ref('SkillScanCoverage'),'warnings':arr(st()),
},['engine','status','recommendation','findings','coverage','warnings'])
schemas['SkillScanReport']['description']='静态检查信号及明确覆盖范围。no_findings 不证明安全；unavailable、error、incomplete 不能视作通过。不公开工具原始载荷。'
schemas['SkillBundle']['properties'].update({'digest':skill_digest,'scan':ref('SkillScanReport')})
schemas['SkillPack']=obj({
 'id':skill_pack_id,'name':st(),'sourceUrl':st(),'revision':st(),'digest':skill_digest,'createdAt':st(),
 'files':schemas['SkillBundle']['properties']['files'],'scan':ref('SkillScanReport'),
 'reports':{'type':'object','additionalProperties':ref('SkillScanReport')},
},['id','name','sourceUrl','digest','createdAt','files','scan','reports'])
schemas['SkillPack']['description']='完整获取内容的固定快照；安装时重新读取并核对摘要，不代表已有会话资源已冻结。'
schemas['SkillPack']['properties']['activeJob']=ref('SkillScanJob')
schemas['SkillScanJob']=obj({
 'id':skill_pack_id,'packId':skill_pack_id,'digest':skill_digest,'engine':st(enum=['builtin','skillspector']),
 'status':st(enum=['queued','running','completed','failed','unavailable','canceled','interrupted']),
 'createdAt':st(),'startedAt':st(),'finishedAt':st(),'report':ref('SkillScanReport'),'error':st(),
},['id','packId','digest','engine','status','createdAt'])
schemas['SkillScanJob']['description']='后台任务执行状态与报告结论分开：completed 可包含 incomplete 报告。重启后的在途任务标记 interrupted，不自动重跑。'
schemas['SkillInstallReceipt']=obj({k:st() for k in ['id','packId','name','workspaceId','instanceId','sourceUrl','revision','installedAt','reason']}|{'scope':st(enum=['instance','project']),'digest':skill_digest,'acknowledged':bool_},['id','name','workspaceId','instanceId','scope','digest','installedAt','acknowledged'])
schemas['SkillSearchItem']=obj({
 'name':st(),'description':st(),'url':st(),'repositoryUrl':st(),'repository':st(),'skillPath':st(),'source':skill_source,
 'slug':st(),'kind':st(enum=['skill','repository']),'importUrl':st(),'canImport':bool_,
 'origins':arr(obj({'source':skill_source,'url':st()},['source','url'])),
 'metrics':arr(obj({'name':st(),'value':{'type':'number'},'source':skill_source},['name','value','source'])),
 'updatedAt':st(),'scanState':st(enum=['not_scanned']),
},['name','description','url','source','kind','canImport','origins','metrics','scanState'])
schemas['SkillSearchResult']=obj({
 'items':arr(ref('SkillSearchItem')),
 'providers':arr(obj({'source':skill_source,'status':st(enum=['ok','error','cached']),'message':st(),'count':integer,'code':st()},['source','status','message','count'])),
 'complete':bool_,'warnings':arr(st()),
},['items','providers','complete','warnings'])
schemas['SkillSearchResult']['description']='最多每来源 12 个候选。来源失败保留独立状态，complete=false；市场指标保留来源，市场安全标签不作为本地检查结果。仅完整结果进入 10 分钟缓存。'
schemas['SkillPackFilePreview']={'oneOf':[
 obj({'path':st(),'text':st(),'truncated':bool_},['path','text','truncated']),
 obj({'path':st(),'binary':{'const':True},'size':integer},['path','binary','size']),
]}
schemas['SkillReviewDetails']=obj({'report':ref('SkillScanReport'),'digest':skill_digest,'reports':{'type':'object','additionalProperties':ref('SkillScanReport')}},['report','digest','reports'])
schemas['SkillReviewDetails']['description']='409 skill_review_required：当前内容与各引擎报告摘要。错误体有界；完整报告从技能快照详情读取。'
schemas['SkillCatalogErrorDetails']=obj({'candidates':arr(obj({'name':st(),'url':st()},['name','url'])),'githubUrl':st()},extra=True)
schemas['SkillCatalogErrorDetails']['description']='422：multiple_skills 返回候选目录；source_handoff 可返回 githubUrl，需明确选择后重新获取。其他源错误保留 code。'
schemas['SkillInstallPartialDetails']=obj({'installed':{'const':True},'digest':skill_digest},['installed','digest'])
schemas['SkillInstallPartialDetails']['description']='500 skill_install_receipt_failed：内容已写入但回执保存失败；先核查目录，不能自动重复安装。'
schemas['SkillCenterError']=obj({'error':st(),'code':st(),'requestId':st(),'retryable':bool_,'details':{'anyOf':[ref('ErrorDetails'),ref('SkillReviewDetails'),ref('SkillCatalogErrorDetails'),ref('SkillInstallPartialDetails'),{'type':'null'}]}},['error','code','requestId','retryable'])
skill_center_routes=[
 ('get','/skill-center/sources','可用搜索来源',None,obj({'items':arr(obj({'id':skill_source,'label':st(),'description':st()},['id','label','description']))},['items'])),
 ('get','/skill-center/engines','检查引擎可发现性',None,obj({'items':arr(obj({'id':st(enum=['builtin','skillspector']),'available':bool_,'message':st()},['id','available','message']))},['items'])),
 ('get','/skill-center/search','聚合所选来源的技能候选',None,ref('SkillSearchResult')),
 ('get','/skill-center/packs','列出本地固定快照',None,obj({'items':arr(ref('SkillPack'))},['items'])),
 ('post','/skill-center/fetch','获取完整目录并执行内置静态检查',obj({'url':st()},['url']),obj({'pack':ref('SkillPack'),'scan':ref('SkillScanReport')},['pack','scan'])),
 ('get','/skill-center/packs/{id}','读取快照与完整检查报告',None,ref('SkillPack')),
 ('get','/skill-center/packs/{id}/file','预览快照文件',None,ref('SkillPackFilePreview')),
 ('post','/skill-center/packs/{id}/scan','提交后台检查',obj({'engine':st(enum=['builtin','skillspector'],default='builtin'),'allowLLM':dict(bool_,default=False,description='仅明确开启时允许 SkillSpector 使用其配置的 LLM 语义层。')}),obj({'job':ref('SkillScanJob')},['job'])),
 ('get','/skill-center/jobs/{id}','查询检查任务',None,ref('SkillScanJob')),
 ('post','/skill-center/jobs/{id}/cancel','取消检查任务',None,ref('SkillScanJob')),
 ('post','/skill-center/packs/{id}/install','核对摘要并安装到既有技能范围',obj({
  'workspaceId':st(),'instanceId':st(description='省略使用 default。'),'scope':st(enum=['instance','project'],default='project'),
  'name':st(pattern=r'^[A-Za-z0-9_-]{1,64}$'),'replace':dict(bool_,default=False),'digest':skill_digest,
  'acknowledge':dict(bool_,default=False,description='仅在查看待复核项后明确继续安装。'),
  'reason':st(maxLength=2000,description='需要复核时，去空白后至少 4 字符、最多 2000 UTF-8 字节。'),
 },['workspaceId','name','digest']),obj({'bundle':ref('SkillBundle'),'receipt':ref('SkillInstallReceipt')},['bundle','receipt'])),
 ('get','/skill-center/installations','读取安装回执',None,obj({'items':arr(ref('SkillInstallReceipt'))},['items'])),
]
for method,path,summary,body,response in skill_center_routes:
 params=[{'name':n,'in':'path','required':True,'schema':skill_pack_id} for n in re.findall(r'\{(.*?)\}',path)]
 if path in ['/skill-center/search','/skill-center/packs']:
  params.append({'name':'q','in':'query','required':path.endswith('/search'),'schema':st(minLength=1,maxLength=200) if path.endswith('/search') else st()})
 if path=='/skill-center/search':
  params.append({'name':'sources','in':'query','required':False,'schema':st(default='clawhub,skillsmp,skills.sh',description='逗号分隔 clawhub、skillsmp、skills.sh、github；显式空值不请求外部来源。')})
 if path.endswith('/file'):params.append({'name':'path','in':'query','required':True,'schema':st(description='快照清单内的完整相对路径；文本预览最多 128 KiB，截断明确标记。')})
 status='202' if path.endswith('/scan') else '200'
 error_response=lambda description:{'description':description,'content':{'application/json':{'schema':ref('SkillCenterError')}}}
 op={'operationId':method+'_'+re.sub(r'[^A-Za-z0-9]+','_',path).strip('_'),'summary':summary,'x-administrator-only':True,'parameters':params,
  'description':'管理员专用，沿用宿主认证、来源与主机校验；应用和成员凭据不开放。外部命令只来自服务端配置，不接受任意命令。',
  'responses':{status:{'description':'任务已接收，需查询状态与报告结论。' if status=='202' else '成功。','content':{'application/json':{'schema':response}}},
   '400':error_response('无效请求、参数或引擎。'),'401':error_response('需要宿主身份认证。'),'403':error_response('仅管理员。'),
   '404':error_response('快照、文件或任务不存在。'),'409':error_response('内容摘要变化、未完成复核、同名目录或扫描冲突；检查 code 和 details。'),
   '413':error_response('请求、文件或快照超出上限。'),'422':error_response('来源不可导入、多技能候选、源码转交或来源协议错误。'),
   '429':error_response('最多同时执行两个扫描；等待已有任务结束。'),'500':error_response('宿主存储或运行失败；若 installed=true 则先检查安装目录。'),
   '503':error_response('后台正在停止。'),'default':error_response('结构化错误；不可将失败或缺失报告作为安全通过。')}}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 if path.endswith('/engines'):op['description']+=' available 仅说明命令可发现，实际可用性以检查任务报告为准。'
 if path.endswith('/install'):op['description']+=' 检查状态不完整、有发现或外部检查失败时，要求 acknowledge=true 和理由。写入复用原有暂存、备份及范围隔离。此接口不承诺幂等重放，不应自动重试。'
 paths.setdefault(path,{})[method]=op
upload_op=paths['/workspaces/{wid}/skill-bundles']['post']
upload_op['description']=upload_op.get('description','')+' 导入前运行内置静态检查。待复核或检查不完整时返回 409 skill_review_required，需明确 acknowledge=1 和 reason 后重发；替换保留既有完整备份。'
upload_op['responses']['409']={'description':'同名技能已存在，或 skill_review_required 要求显式风险确认及理由。','content':{'application/json':{'schema':ref('SkillCenterError')}}}

# Skill-Up execution evidence is separate from static security findings. Its
# handlers use a local administrator wrapper, so curate these routes explicitly.
schemas['SkillCheckAgentConfiguration']=obj({k:st() for k in ['role','engine','protocol','provider','model','version']})
schemas['SkillCheckAssertion']=obj({'text':st(),'passed':bool_,'skipped':bool_,'evidence':st(),'source':st()},['text','passed','skipped','source'])
schemas['SkillCheckCase']=obj({
 'caseId':st(),'title':st(),'variant':st(description='default、with_skill、without_skill 分别保留；未知变体不会作为通过。'),
 'inputId':skill_digest,'runtimeId':dict(skill_digest,description='上游明确提供的逐用例 observed_model／observed_version 的摘要；不返回原始运行身份文本，缺失时省略。'),
 'status':st(enum=['PASS','FAIL','ERROR','SKIP','UNKNOWN']),
 'durationMs':integer,'error':st(),'assertions':arr(ref('SkillCheckAssertion')),
},['caseId','title','variant','status','durationMs','assertions'])
schemas['SkillCheckSummary']=obj({k:integer for k in ['total','pass','fail','error','skip','unknown','durationMs']},['total','pass','fail','error','skip','unknown','durationMs'])
schemas['SkillCheckReport']=obj({
 'skillName':st(),'schemaVersion':st(),'engineName':st(),'modelName':st(),
 'requestedConfiguration':ref('SkillCheckAgentConfiguration'),'appliedConfiguration':ref('SkillCheckAgentConfiguration'),'observedConfiguration':ref('SkillCheckAgentConfiguration'),
 'configurationId':skill_digest,'suiteDigest':skill_digest,'identityComplete':bool_,
 'startedAt':st(),'finishedAt':st(),'status':st(enum=['pass','fail','error','incomplete']),
 'cases':dict(arr(ref('SkillCheckCase')),maxItems=1000),'summary':ref('SkillCheckSummary'),'warnings':arr(st()),
},['skillName','schemaVersion','engineName','modelName','identityComplete','status','cases','summary','warnings'])
schemas['SkillCheckReport']['description']='有界规范化 Skill-Up v1alpha1 报告；不返回原始 prompt/response、完整配置或任意原始 JSON。主汇总按 caseId 选主结果，不双计 with_skill/without_skill。suiteDigest 只能由宿主对冻结包内除根 SKILL.md 外的全部文件路径、字节与执行位计算后设置，覆盖用例、辅助脚本和数据；外部 JSON 不能自行声明可信来源。质量结果不替代安全扫描。'
schemas['SkillCheckValidation']=obj({'status':st(enum=['success','failed','unavailable']),'cases':integer,'output':st(),'warnings':arr(st())},['status','cases','output','warnings'])
schemas['SkillCheckValidation']['description']='校验命令输出及明确用例数量；退出 0 但没有可识别的非空完成输出不能算校验成功。'
schemas['SkillCheckJob']=obj({
 **{k:st() for k in ['id','packId','instanceId','environmentName','containerName','createdAt','startedAt','finishedAt','reportId','output','error','cleanupError']},
 'digest':skill_digest,'suiteDigest':skill_digest,'imageId':st(pattern=r'^sha256:[a-f0-9]{64}$'),
 'action':st(enum=['validate','run']),'allowNetwork':bool_,
 'status':st(enum=['queued','running','completed','failed','canceled','interrupted']),
 'exitCode':integer,'cleanupPending':bool_,'validation':ref('SkillCheckValidation'),
},['id','packId','digest','suiteDigest','action','instanceId','environmentName','imageId','containerName','allowNetwork','status','createdAt','exitCode','cleanupPending'])
schemas['SkillCheckJob']['description']='执行状态与质量结论分离。completed 表示报告或有效校验结果已取得，仍需检查报告 PASS/FAIL/ERROR。exitCode=-1 表示尚无确定退出码。cleanupPending=true 或 cleanupError 非空表示容器清理未确认，执行槽继续阻断；接受取消不代表清理已完成，终态有 cleanupError 可调用 cancel 重试。重启在途任务标记 interrupted，不自动重跑，遗留清理失败继续阻断。'
schemas['SkillCheckReportRecord']=obj({
 **{k:st() for k in ['id','packId','jobId','instanceId','createdAt']},
 'digest':skill_digest,'suiteDigest':skill_digest,'imageId':st(pattern=r'^sha256:[a-f0-9]{64}$'),
 'source':st(enum=['docker_run','external_unverified']),'casesOmitted':bool_,'report':ref('SkillCheckReport'),
},['id','packId','digest','source','createdAt','casesOmitted','report'])
schemas['SkillCheckReportRecord']['description']='固定快照关联与执行来源。列表只返回 casesOmitted=true 的摘要，完整用例从单报告 GET 读取。external_unverified 仅按用户声明关联，不拥有可信 suiteDigest，不参与安全安装门禁，也不能单独建立回归通过。'
schemas['SkillCheckCaseChange']=obj({
 'caseId':st(),'variant':st(),'beforeStatus':st(),'afterStatus':st(),
 'change':st(enum=['fixed','regressed','unchanged','new','removed','unknown']),'reason':st(),
},['caseId','variant','change'])
schemas['SkillCheckChangeSummary']=obj({k:integer for k in ['fixed','regressed','unchanged','new','removed','unknown']},['fixed','regressed','unchanged','new','removed','unknown'])
schemas['SkillCheckComparison']=obj({
 'comparable':bool_,'reason':st(),'verdict':st(enum=['pass','fail','incomplete']),
 'cases':dict(arr(ref('SkillCheckCaseChange')),maxItems=2000),'summary':ref('SkillCheckChangeSummary'),'warnings':arr(st()),
},['comparable','verdict','cases','summary','warnings'])
schemas['SkillCheckComparison']['description']='按 caseId + variant 对照。MVP 自动回归门禁仅支持根 SKILL.md 修订，冻结包内所有其他文件、镜像、模型、配置及声明输入身份须一致，且使用可核对的内建 grading/gates 规则。辅助文件或镜像变化、脚本／Agent／未知 Judge 实现身份无法证实时，全部明细 change=unknown 且 verdict=incomplete；各报告原始观测状态仍可分别查看。缺失、新增、删除、SKIP 和未知不会算通过；外部来源或缺少可信 suiteDigest 也不能建立回归通过。'
schemas['SkillCheckComparisonResult']=obj({'baselineId':skill_pack_id,'candidateId':skill_pack_id,'comparison':ref('SkillCheckComparison')},['baselineId','candidateId','comparison'])
schemas['SkillCheckEnvironment']=obj({'instanceId':st(),'name':st(),'image':st(),'available':bool_,'message':st()},['instanceId','name','image','available','message'])
schemas['SkillCheckEngines']=obj({'available':bool_,'message':st(),'items':arr(ref('SkillCheckEnvironment'))},['available','message','items'])
schemas['SkillCheckEngines']['description']='已有受管 Docker 制作环境候选与 Docker 可用性；available 不证明镜像内 Skill-Up、Agent、模型或用例已经验证。'
skill_check_input=obj({
 'digest':skill_digest,'action':st(enum=['validate','run']),'instanceId':st(),
 'allowNetwork':dict(bool_,default=False,description='只有显式开启才允许测试容器使用 bridge；默认 none。'),
 'acknowledgeExecution':dict(bool_,default=False,description='validate 也可能读取 YAML 引用内容，两个操作均须明确确认独立容器执行。'),
},['digest','action','instanceId','acknowledgeExecution'])
skill_check_import=obj({
 'digest':skill_digest,'report':obj(extra=True),
 'acknowledgeImport':dict(bool_,default=False,description='确认外部报告的执行来源和技能关联未核验。'),
},['digest','report','acknowledgeImport'])
skill_check_import['description']='report 是上游 result.json 对象，最大 4 MiB、1000 用例；整个请求另有 16 KiB 封装预算。原始配置、prompt/response 不直接返回。'
skill_check_routes=[
 ('get','/skill-center/check-engines','可用效果测试环境',None,ref('SkillCheckEngines')),
 ('get','/skill-center/packs/{id}/checks','查询该快照的测试任务',None,obj({'items':arr(ref('SkillCheckJob'))},['items'])),
 ('post','/skill-center/packs/{id}/checks','在独立容器校验或执行用例',skill_check_input,obj({'job':ref('SkillCheckJob')},['job'])),
 ('get','/skill-center/check-jobs/{id}','查询效果测试任务',None,ref('SkillCheckJob')),
 ('post','/skill-center/check-jobs/{id}/cancel','取消任务或重试清理独立容器',None,ref('SkillCheckJob')),
 ('get','/skill-center/packs/{id}/check-reports','列出当前快照报告摘要',None,obj({'items':arr(ref('SkillCheckReportRecord'))},['items'])),
 ('post','/skill-center/packs/{id}/check-reports','导入未核验来源的外部报告',skill_check_import,ref('SkillCheckReportRecord')),
 ('get','/skill-center/check-reports','列出可用跨版本基线报告摘要',None,obj({'items':arr(ref('SkillCheckReportRecord'))},['items'])),
 ('get','/skill-center/check-reports/{id}','读取完整效果测试报告',None,ref('SkillCheckReportRecord')),
 ('get','/skill-center/packs/{id}/check-compare','对比基线与当前快照报告',None,ref('SkillCheckComparisonResult')),
]
for method,path,summary,body,response in skill_check_routes:
 params=[{'name':n,'in':'path','required':True,'schema':skill_pack_id} for n in re.findall(r'\{(.*?)\}',path)]
 if path.endswith('/check-compare'):
  params += [{'name':name,'in':'query','required':True,'schema':skill_pack_id} for name in ['baseline','candidate']]
 status='202' if method=='post' and path.endswith('/checks') else '200'
 op={'operationId':method+'_'+re.sub(r'[^A-Za-z0-9]+','_',path).strip('_'),'summary':summary,'x-administrator-only':True,'parameters':params,
  'description':'管理员专用。沿用宿主认证、来源和主机检查；不向应用或成员凭据开放。效果测试不替代安全扫描，不自动安装或修复技能。',
  'responses':{status:{'description':'任务已接收，继续查询执行状态及报告。' if status=='202' else '成功。','content':{'application/json':{'schema':response}}},
   **{code:{'description':message,'content':{'application/json':{'schema':ref('SkillCenterError')}}} for code,message in {
    '400':'参数、用例配置或外部报告无效／超限；缺少固定 evals/eval.yaml。','401':'需要宿主身份认证。','403':'仅管理员；候选报告必须属于当前快照。',
    '404':'快照、任务或报告不存在。','409':'摘要变化、未确认执行／导入、已有同快照任务或历史上限。','429':'最多同时执行一个隔离效果测试；清理未确认继续阻断。',
    '500':'持久状态或报告保存失败。','502':'Docker 未返回可确认的冻结镜像身份。','503':'需要 Linux 本机 Docker 与已有受管镜像；不可用时不会退回宿主执行。',
    'default':'结构化错误；失败、缺失或未核验来源不能作为通过。'}.items()}}}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 if path.endswith('/checks') and method=='post':
  op['description']+=' 固定读取 /source/evals/eval.yaml；源快照只读，工作及输出目录用限额 tmpfs。固定本机镜像 ID，不拉取镜像、不挂主机工作区、Codex HOME 或 Docker socket。确认要求包括 validate。接口不承诺幂等重放，不应自动重试。'
 if path.endswith('/check-compare'):
  op['description']+=' baseline 可来自另一快照；candidate 必须属于当前快照且摘要匹配。自动回归门禁仅支持纯根 SKILL.md 修订；其他文件、镜像、模型、配置和输入身份须相同，且须有可核对的内建规则证据。身份变化或脚本／Agent／未知 Judge 不能核实时，明细统一 unknown，整体不可比较或 incomplete。'
 paths.setdefault(path,{})[method]=op


# Local acquisition always stages an immutable pack; it does not install it.
schemas['SkillLocalImportResult']=obj({'pack':ref('SkillPack'),'scan':ref('SkillScanReport')},['pack','scan'])
schemas['SkillLocalImportResult']['description']='本地上传或已安装目录读取所得固定快照及内置扫描。风险或未覆盖内容可暂存；不会自动安装、启用或执行 Skill。revision 是路径、字节与执行位的内容摘要，sourceUrl 明确标识 local-upload:// 或 rundesk:// 来源，不伪造市场版本。'
schemas['SkillInstalledItem']=obj({'name':st(pattern=r'^[A-Za-z0-9_-]{1,64}$')},['name'])
schemas['SkillInstalledList']=obj({
 'items':dict(arr(ref('SkillInstalledItem')),maxItems=1000),'workspaceId':st(),'instanceId':st(),
 'scope':st(enum=['instance','project']),'truncated':bool_,'warnings':arr(st()),
},['items','workspaceId','instanceId','scope','truncated','warnings'])
schemas['SkillInstalledList']['description']='枚举所选受管范围内可供取得快照的名称；不返回主机目录，不在列表阶段读取所有文件。最多 1000 个名称或检查 10000 个目录条目；达到限制时 truncated=true 并保留 warnings。读取整个技能时仍需完整路径、文件和内容验证。'
schemas['SkillInstalledSnapshotInput']=obj({
 'workspaceId':st(minLength=1),'instanceId':st(default='default'),
 'scope':st(enum=['project','instance'],default='project'),
 'name':st(pattern=r'^[A-Za-z0-9_-]{1,64}$'),
},['workspaceId','name'])
local_skill_routes=[
 ('post','/skill-center/import','从本地 ZIP 或文件夹取得固定快照',None,ref('SkillLocalImportResult')),
 ('get','/skill-center/installed','枚举已安装技能快照候选',None,ref('SkillInstalledList')),
 ('post','/skill-center/from-installed','从已安装完整目录取得固定快照',ref('SkillInstalledSnapshotInput'),ref('SkillLocalImportResult')),
]
for method,path,summary,body,response in local_skill_routes:
 params=[]
 if path.endswith('/import'):
  params.append({'name':'name','in':'query','required':False,'schema':st(pattern=r'^([A-Za-z0-9_-]{1,64})?$'),
   'description':'可选安全显示名称，不作为上传路径；省略或空值时采用简单 frontmatter name，无法采用时以内容摘要生成名称。'})
 if path.endswith('/installed'):
  params += [{'name':'workspaceId','in':'query','required':True,'schema':st(minLength=1)},
   {'name':'instanceId','in':'query','required':False,'schema':st(default='default')},
   {'name':'scope','in':'query','required':False,'schema':st(enum=['project','instance'],default='project')}]
 op={'operationId':method+'_'+re.sub(r'[^A-Za-z0-9]+','_',path).strip('_'),'summary':summary,
  'x-administrator-only':True,'parameters':params,
  'description':'管理员专用，沿用宿主认证、来源与主机检查。不向应用或成员凭据开放；不接受任意主机路径。获取固定内容与安装是独立动作。',
  'responses':{'200':{'description':'成功；取得快照不代表已安装或已证明安全。','content':{'application/json':{'schema':response}}},
   **{code:{'description':message,'content':{'application/json':{'schema':ref('SkillCenterError')}}} for code,message in {
    '400':'参数、范围、媒体类型、完整 Skill 结构、路径或名称无效。',
    '401':'需要宿主认证。','403':'仅管理员或既有范围权限不允许。','404':'工作区、运行环境或已安装技能不存在。',
    '409':'快照库已达上限或后台状态冲突。','413':'上传请求、解压后内容或文件数量超限。',
    '500':'快照或元数据保存失败。','503':'后台正在停止。','default':'结构化错误；失败不产生安全通过。'}.items()}}}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 if path.endswith('/import'):
  op['requestBody']={'required':True,'description':'最多 34 MiB 请求封装，完整内容最多 32 MiB、1000 文件。根 SKILL.md 或一层外包装目录；拒绝归档声明的链接、特殊文件和不安全路径。',
   'content':{'application/zip':{'schema':st(format='binary')},'multipart/form-data':{'schema':{'type':'object','additionalProperties':st(format='binary'),'maxProperties':1000,
     'description':'每个字段名为文件完整相对路径，保持目录结构。浏览器上传不携带原始 POSIX 权限，沿用 #! 首行推断执行位的规则；ZIP 尽量保留声明的权限。'}}}}
 if path.endswith('/from-installed'):
  op['description']+=' 在既有技能锁内完整读取目标目录、附件与执行位，解除读取锁后生成固定快照；不修改或重新安装原目录。'
 paths.setdefault(path,{})[method]=op


# Explicit trusted-canary diagnostics are not user-Skill scans or model tests.
schemas['SkillDiagnosticCheck']=obj({
 'id':st(),'label':st(),'status':st(enum=['ok','missing','incompatible','failed','unknown','skipped']),
 'message':st(),'version':st(),'durationMs':dict(integer,minimum=0),
},['id','label','status','message'])
schemas['SkillDiagnosticCheck']['description']='本次一项受控证据。ok 仅覆盖该项说明；unknown 表示未验证，skipped 表示按范围未执行。不能把版本匹配、命令存在或 canary 成功当作模型认证或用户 Skill 安全证书。'
schemas['SkillDiagnostic']=obj({
 'id':skill_pack_id,'target':st(enum=['skillspector','skillup']),'instanceId':st(),
 'imageId':st(pattern=r'^sha256:[a-f0-9]{64}$'),
 'overall':st(enum=['ready','unavailable','incompatible','failed','incomplete']),
 'checkedAt':st(),'checks':dict(arr(ref('SkillDiagnosticCheck')),minItems=1),
 'cleanupJobId':skill_pack_id,
},['id','target','overall','checkedAt','checks'])
schemas['SkillDiagnostic']['description']='保存的工具诊断证据。SkillSpector ready 仅指主机静态版本和可信单文件报告协议通过，LLM 固定 skipped；Skill-Up 即使版本和可信配置校验通过，模型／认证／网络仍 unknown，整体 incomplete。只保留每个 target/instance 的最近结果。cleanupJobId 引用内部 canary 清理任务，不代表用户 Skill 效果报告。'
schemas['SkillDiagnosticRequest']=obj({
 'target':st(enum=['skillspector','skillup']),
 'instanceId':st(description='Skill-Up 诊断选择已有受管 Docker 环境；SkillSpector 为主机命令，不接受非空 instanceId。'),
},['target'])
# Internal canary tasks have no user pack or suite. They remain visible only as
# lifecycle evidence when an explicit cleanup retry uses the shared job route.
schemas['SkillCheckJob']['properties']['packId']['description']='普通效果任务关联用户快照；工具诊断的内部 canary 清理任务为空字符串。'
for name in ['digest','suiteDigest']:
 schemas['SkillCheckJob']['properties'][name]={'oneOf':[skill_digest,{'const':''}],
  'description':'普通效果任务必须有内容身份；仅内部工具诊断 canary 任务为空，不可用作用户 Skill 或回归通过证据。'}
schemas['SkillCheckJob']['description']+=' 工具诊断可能使用内部 canary 任务承载容器清理，packId/digest/suiteDigest 为空；action 仍为 validate，不对外接受 version 等内部操作，不产生用户效果报告。'
for method,path,summary,body,response in [
 ('get','/skill-center/diagnostics','读取最近工具诊断证据',None,obj({'items':arr(ref('SkillDiagnostic'))},['items'])),
 ('post','/skill-center/diagnostics','显式执行可信工具诊断',ref('SkillDiagnosticRequest'),ref('SkillDiagnostic')),
]:
 op={'operationId':method+'_'+re.sub(r'[^A-Za-z0-9]+','_',path).strip('_'),'summary':summary,'x-administrator-only':True,'parameters':[],
  'description':'管理员专用，沿用宿主认证、来源与主机检查，不开放给应用和成员凭据。',
  'responses':{'200':{'description':'已保存的诊断证据或本次显式诊断结果；请检查 overall 及各项状态，不将未知或缺失视为通过。','content':{'application/json':{'schema':response}}},
   **{code:{'description':message,'content':{'application/json':{'schema':ref('SkillCenterError')}}} for code,message in {
    '400':'无效诊断目标、实例参数或请求。','401':'需要宿主认证。','403':'仅管理员。',
    '429':'已有测试、诊断或尚未确认的容器清理；先处理既有任务。','500':'诊断证据或关联任务保存失败。',
    '503':'后台正在停止；不自动退回宿主执行 Skill-Up。','default':'结构化错误；不会形成工具、模型或用户 Skill 的通过证据。'}.items()}}}
 if body is not None:op['requestBody']={'required':True,'content':{'application/json':{'schema':body}}}
 if method=='get':
  op['description']+=' 仅读取对象存储及已保存的清理状态，不执行命令、不创建或检查 Docker 容器、不自动重跑探测。'
 else:
  op['description']+=' 用户明确触发后才执行版本与程序提供的 canary，受限输出与取消／超时；已接入版本窗口为 SkillSpector 2.13.x、Skill-Up 0.15.x。Skill-Up 只在已固定本机镜像的独立无网络容器内运行 --version 和可信 eval.yaml validate，不运行 Agent 或模型、不接受任意命令，也不直接处理用户 YAML。共享效果测试执行槽；清理未确认时阻断新任务并返回 cleanupJobId，可通过既有 check-jobs cancel 重试清理。工具未安装、不兼容、探测失败及未知能力通过结构化检查分别保留，通常仍为 HTTP 200 的诊断结果。'
 paths.setdefault(path,{})[method]=op

# App-owned standing missions; domain receipts belong to the bot and its epoch.
bot_epoch = {'type':'integer','minimum':1}
bot_evidence = arr(obj(extra=True))
bot_question = {'watch':ref('BotWatch'), 'question':st(minLength=1, maxLength=1000), 'dueAt':st(format='date-time'), 'priority':dict(integer, minimum=0, maximum=10)}
bot_seed = {'judgment':st(), 'evidence':bot_evidence, 'nextQuestion':st(), 'nextCheckAt':st(format='date-time')}
schemas.update({
 'BotWatch':obj({'source':st(minLength=1,maxLength=2048), 'condition':st(minLength=1,maxLength=1000), 'baseline':st(maxLength=512)}, ['source','condition']),
 'BotSourceCheck':obj({'source':st(minLength=1,maxLength=2048), 'outcome':st(enum=['changed','no_change','unavailable']), 'checkedAt':st(format='date-time'), 'through':st(format='date-time'), 'evidenceRef':st(maxLength=3000), 'baseline':st(maxLength=512), 'detail':st(maxLength=1000)}, ['source','outcome','checkedAt']),
 'BotQuestion':obj(bot_question,['question']),
 'BotConfigInput':obj({'mission':st(minLength=1,maxLength=2000), 'enabled':bool_, 'epoch':bot_epoch, 'adoptSeed':bool_, 'seed':obj({**bot_seed, 'agenda':arr(ref('BotQuestion')), 'waitForEvidence':bool_})}, ['mission','epoch','enabled']),
 'BotObservation':obj({k:st() for k in ('id','kind','title','summary','ref','fingerprint','observedAt')}, ['id']),
 'BotCoverage':obj({'status':st(enum=['complete','partial','unknown']), 'through':st()}, ['status']),
 'BotObserveInput':obj({'epoch':bot_epoch, 'items':arr(ref('BotObservation')), 'coverage':ref('BotCoverage')}, ['epoch','items']),
 'BotStepInput':obj({'epoch':bot_epoch, 'requestId':st(description='手动检查的稳定编号；普通轮询省略。')}, ['epoch']),
 'BotResultInput':obj({'epoch':bot_epoch, 'actionId':st(), 'changed':bool_, **bot_seed, 'questions':arr(ref('BotQuestion')), 'check':ref('BotSourceCheck'), 'coverage':ref('BotCoverage'), 'error':st()}, ['epoch','actionId']),
 'BotFeedbackInput':obj({'epoch':bot_epoch, 'requestId':st(), 'kind':st(enum=['quieter','normal'])}, ['epoch','requestId','kind']),
 'BotAction':obj({'id':st(), 'epoch':bot_epoch, 'kind':st(enum=['observe','investigate']), 'reason':st(), 'question':st(), 'agendaId':st(), 'materials':arr(ref('BotObservation')), 'createdAt':st(format='date-time'), 'basisIds':arr(st()), 'policy':st(), 'coverageUncertain':bool_, 'observationCount':dict(integer, minimum=1, maximum=16, description='事件驱动行动覆盖的连续观察数；相同事件修订只交付最新材料。'), 'watch':ref('BotWatch'), 'dueAt':st(format='date-time'), 'check':ref('BotSourceCheck')}, ['id','epoch','kind','reason','question','materials','createdAt','policy']),
 'BotRecord':obj({'epoch':bot_epoch, 'watch':ref('BotWatch'), 'check':ref('BotSourceCheck'), 'evidenceRefs':arr(st()), 'actionId':st(), 'kind':st(), 'question':st(), 'at':st(format='date-time'), 'changed':bool_, 'notify':bool_, 'judgment':st(), 'error':st()}, ['epoch','actionId','kind','question','at','changed','notify']),
 'BotView':obj({'appId':st(), 'key':st(), 'mission':st(), 'epoch':bot_epoch, 'enabled':bool_, 'judgment':st(), 'evidence':bot_evidence, 'agenda':arr(obj({'id':st(), 'retryAt':st(), 'waitingForCoverage':bool_, 'lastCheck':ref('BotSourceCheck'), 'pendingInvestigation':bool_, **bot_question}, ['id','question'])), 'coverage':ref('BotCoverage'), 'action':{'anyOf':[ref('BotAction'),{'type':'null'}]}, 'lastDecision':st(), 'lastError':st(), 'notify':bool_, 'quiet':bool_, 'blockedUntil':st(), 'updatedAt':st(), 'history':arr(ref('BotRecord'))}, ['appId','key','mission','epoch','enabled','judgment','evidence','agenda','coverage','action','lastDecision','notify','quiet','updatedAt','history'])
})
schemas['BotQuestion']['dependentRequired']={'watch':['dueAt']}
schemas['BotWatch']['description']='应用定义的来源和核查条件。baseline 是适配器为此来源和条件保存的比较基准。'
schemas['BotSourceCheck']['description']='只用于指定来源的 observe。source 必须匹配行动。checkedAt 记录本次核查时间。through 不晚于 checkedAt。no_change 的 through 须达到行动 dueAt。unavailable 可附有据可查的首次基准。'
schemas['BotSourceCheck']['allOf']=[
 {'if':{'properties':{'outcome':{'enum':['changed','no_change']}}},'then':{'required':['evidenceRef'],'properties':{'evidenceRef':{'minLength':1}}}},
 {'if':{'properties':{'outcome':{'const':'no_change'}}},'then':{'required':['through']}},
 {'if':{'properties':{'outcome':{'const':'unavailable'}}},'then':{'not':{'required':['through']},'dependentRequired':{'baseline':['evidenceRef']}}},
]
bot_collection = '/applications/{appId}/bots'
bot_base = bot_collection + '/{key}'
for method,path,summary,body in [
 ('get','/bots','管理员查看所有应用的主动 Bot',None),
 ('get',bot_collection,'列出本应用的主动 Bot',None),
 ('get',bot_base,'读取 Bot 的使命、记忆、议程和行动',None),
 ('put',bot_base,'按配置版本更新使命与启停状态','BotConfigInput'),
 ('post',bot_base+'/observations','提交不可变的观察记录及感知覆盖范围','BotObserveInput'),
 ('post',bot_base+'/step','推进仲裁并读取当前行动；无待执行行动时返回 null','BotStepInput'),
 ('post',bot_base+'/results','按行动编号提交执行结果','BotResultInput'),
 ('post',bot_base+'/feedback','按请求编号记录通知偏好','BotFeedbackInput')
]:
 op=paths[path][method]
 op['summary']=summary
 op['x-administrator-only']=path=='/bots'
 if path!='/bots':
  op['x-application-scopes']=['read'] if method=='get' else ['read','run']
  op['description']='应用凭据须属于该应用并覆盖其默认实例及工作区；管理员也可以访问。写操作在 Bot 当前配置版本内去重。'
  op['responses']['404']={'description':'application_not_found 表示应用未登记，bot_not_found 表示应用存在但该 Bot 尚未创建。','content':{'application/json':{'schema':ref('Error')}}}
 response=arr(ref('BotView')) if path in ['/bots',bot_collection] else ref('BotView')
 op['responses']['200']={'description':'持久化状态。','content':{'application/json':{'schema':response}}}
 if body:
  op['requestBody']={'required':True,'content':{'application/json':{'schema':ref(body)}}}
  op['responses']['409']={'description':'配置版本过期或请求与既有记录冲突。','content':{'application/json':{'schema':ref('Error')}}}


# Preserve the released trace, artifact and bundled-worker fields when
# regenerating the contract. Both member and administrator routes share them.
trace_params={'kind': {'schema': {'type': 'string',
                     'enum': ['overview',
                              'run',
                              'events',
                              'event',
                              'context',
                              'tools',
                              'budget',
                              'modules',
                              'breakpoints',
                              'actions',
                              'snapshot',
                              'evidence',
                              'diff',
                              'runs',
                              'steps',
                              'step',
                              'issues',
                              'statistics',
                              'llm_requests',
                              'llm_request',
                              'observations',
                              'activity',
                              'transcript',
                              'artifacts',
                              'checkpoints',
                              'diagnosis']}},
 'after': {'description': 'events、observations、checkpoints 的宿主事件 ID 下界（不含）。checkpoints '
                          '按倒序返回元数据，pending 统计区间内本会话实际事件数，向前翻页以 nextThrough 为上界。'},
 'through': {'description': '用于 events/event、五种重建查询和 llm_requests/llm_request；省略时固定当前宿主事件上界（event '
                            '默认不限上界）。后续分页必须原样保留响应 through，包括 0。不接受大于当前已保留最大 ID 的值。 '
                            'observations/activity 同样固定此宿主上界；显式 0 始终为空快照。 transcript 同样适用。 artifacts '
                            '只返回该上界内保留的历史版本。'},
 'offset': {'description': 'event 为脱敏 JSON 的 Unicode 字符偏移；llm_request 正文为字节偏移，metadata 仅接受 0，*_chunks '
                           '为采集片段偏移，*_messages 为消息偏移，*_payload '
                           '为选定消息的字节偏移；runs/steps/issues/llm_requests 为记录偏移。默认 0。 activity 为统一活动的记录偏移。 '
                           'transcript 同样适用。 artifacts 使用筛选后版本偏移。'},
 'limit': {'description': 'events 默认 50、最大 200；event 默认 4000、最大 16000 字符；runs/steps/issues 默认 50、最大 '
                          '50；llm_requests 默认 25、最大 50；llm_request 正文默认 4000、最大 16000 字节，*_chunks 和 '
                          '*_messages 默认/最大 50，*_payload 默认 4000、最大 16000 字节。其他 kind 不接受。 '
                          'observations/activity 默认 50、最大 200。 transcript 同样适用。 transcript 默认 20、最大 '
                          '50。 artifacts 默认 40，最大 50。'},
 'sort': {'schema': {'type': 'string', 'enum': ['recorded', 'duration_desc', 'duration_asc', 'latest']},
          'description': 'transcript 仅支持 latest，按时间正序取最后一页，不能指定 stepId 或非零 offset。steps/issues 支持 '
                         'recorded、duration_desc、duration_asc，默认 recorded。'},
 'runId': {'description': 'diagnosis 必填。按选定轮次和 through 读取诊断依据、耗时和仅供审核的建议。steps/step/issues/statistics '
                          '的所属轮次，存在性与 step 归属均核对；llm_requests/llm_request 按已记录 labels.runId '
                          '精确筛选，不猜测缺失关联。 observations/activity 按明确或有证据重建的轮次筛选，不按时间强行归并跨来源请求。 '
                          'transcript 同样适用。 artifacts 可按轮次精确筛选。'},
 'type': {'description': 'steps/issues/statistics 的准确类型匹配。transcript 可选 command，在分页前筛选命令。artifacts 可选 '
                         'path，配合 query 精确匹配工作区相对路径。'},
 'query': {'description': 'steps/issues/statistics 的脱敏预览字面子串搜索，不是完整输出搜索。 artifacts 对完整相对路径做字面包含匹配。'},
 'stepId': {'description': 'step 必填，由 steps 返回的 step-宿主事件ID。transcript 可选，用于定位包含该步骤的页，不与非零 offset 同用。 '
                           'artifacts 可按关联步骤筛选。'}}
verified_download=[{'name': 'sha256',
  'in': 'query',
  'required': False,
  'schema': {'type': 'string', 'pattern': '^[0-9a-fA-F]{64}$'},
  'description': '输出文件下载时核验完整内容，版本不匹配返回 409，来源不可读返回 410。'},
 {'name': 'verify',
  'in': 'query',
  'required': False,
  'schema': {'type': 'string', 'enum': ['1']},
  'description': '配合 sha256 仅核验，返回 verified、sha256 和 size。'}]
for prefix in ('','/member/{grantId}'):
 op=paths[prefix+'/sessions/{sid}/debug/query']['get']
 for param in op['parameters']:
  param.update(trace_params.get(param['name'],{}))
 op['description']=op['description'].replace('TranscriptPage；仅接受','TranscriptPage；可使用').replace('runId/offset/limit，默认 20','runId/offset/limit/type/stepId，默认 20')
 op['description']+=' artifacts 要求应用凭据同时具备 read 和 files 权限，按固定快照读取制品版本和可核对的写入来源，不访问当前文件。'
 params=paths[prefix+'/workspaces/{wid}/file']['get']['parameters']
 if not any(p['name']=='verify' for p in params):
  params[-1:-1]=verified_download
collaboration_fields={'dependencies': {'type': 'object',
                  'description': 'Recorded scheduling prerequisites by work ID. Empty list for the '
                                 'first leader. Absent for older work.',
                  'additionalProperties': {'type': 'array', 'items': {'type': 'string'}}},
 'taskTimings': {'type': 'object',
                 'description': 'Local queue timestamps by work ID when retained. No inferred remote '
                                'execution time.',
                 'additionalProperties': {'type': 'object',
                                          'properties': {'created': {'type': 'string',
                                                                     'format': 'date-time'},
                                                         'startedAt': {'type': 'string',
                                                                       'format': 'date-time'},
                                                         'finishedAt': {'type': 'string',
                                                                        'format': 'date-time'}}}},
 'history': {'type': 'array',
             'maxItems': 256,
             'description': 'Ordered scheduler observations. Each changes map contains the new task '
                            'state by work ID. The first entry is a complete checkpoint.',
             'items': {'type': 'object',
                       'required': ['at', 'status', 'rounds'],
                       'properties': {'at': {'type': 'string'},
                                      'status': {'type': 'string'},
                                      'rounds': {'type': 'integer'},
                                      'changes': {'type': 'object',
                                                  'additionalProperties': {'type': 'object',
                                                                           'required': ['status'],
                                                                           'properties': {'status': {'type': 'string'},
                                                                                          'handled': {'type': 'boolean'},
                                                                                          'returned': {'type': 'boolean'}}}}}}},
 'historyTruncated': {'type': 'boolean'}}
for route in ('/collaborations','/collaborations/{cid}'):
 response=paths[route]['get']['responses']['200']['content']['application/json']['schema']
 response.get('items',response)['properties'].update(collaboration_fields)
paths['/setup/check']['post']['requestBody']['content']['application/json']['schema']['properties']['kind']={'type': 'string',
 'enum': ['kun', 'kun-worker', 'bash', 'codex', 'workspace', 'models', 'account', 'mcp', 'docker'],
 'description': 'kun-worker performs a temporary hello handshake against the selected executable '
                'without saving configuration or contacting the model. kun only checks the version '
                'string.'}
schemas['DebugStep']['properties'].update({'collaboration': {'description': 'Recorded Codex collaboration observations at each boundary. '
                                  'Messages and participant lists are bounded previews.',
                   'type': 'array',
                   'items': {'type': 'object',
                             'required': ['eventId', 'phase'],
                             'properties': {'eventId': {'type': 'integer', 'format': 'int64'},
                                            'phase': {'type': 'string', 'enum': ['start', 'end']},
                                            'tool': {'type': 'string'},
                                            'threadId': {'type': 'string'},
                                            'senderThreadId': {'type': 'string'},
                                            'prompt': {'type': 'string'},
                                            'receiverThreadIds': {'type': 'array',
                                                                  'maxItems': 32,
                                                                  'items': {'type': 'string'}},
                                            'states': {'type': 'array',
                                                       'maxItems': 32,
                                                       'items': {'type': 'object',
                                                                 'required': ['threadId'],
                                                                 'properties': {'threadId': {'type': 'string'},
                                                                                'status': {'type': 'string'},
                                                                                'message': {'type': 'string'}}}},
                                            'truncated': {'type': 'boolean'}}}}})
schemas['SetupKunStatus']['properties'].update({'runtime': {'type': 'object',
             'additionalProperties': False,
             'properties': {'source': {'type': 'string', 'enum': ['cli', 'configured', 'bundled']},
                            'path': {'type': 'string'},
                            'bundledPath': {'type': 'string'},
                            'installed': {'type': 'boolean'},
                            'expectedProtocol': {'type': 'integer'},
                            'bundledVersion': {'type': 'string'}},
             'required': ['source',
                          'path',
                          'bundledPath',
                          'installed',
                          'expectedProtocol',
                          'bundledVersion']}})
schemas['SetupKunStatus']['required']=['configured',
 'available',
 'ready',
 'instanceId',
 'workspaceId',
 'revision',
 'kunPath',
 'worker',
 'endpoint',
 'model',
 'runtime']
schemas['TranscriptEntry']['properties'].update({'repeatKey': {'type': 'string',
               'description': 'Opaque equality key for adjacent successful operations. Results may '
                              'differ.'},
 'command': {'type': 'object',
             'required': ['line', 'outputKnown'],
             'properties': {'line': {'type': 'string'},
                            'directory': {'type': 'string'},
                            'exitCode': {'type': 'integer'},
                            'outputKnown': {'type': 'boolean'},
                            'timedOut': {'type': 'boolean'},
                            'cancelled': {'type': 'boolean'},
                            'truncated': {'type': 'boolean'}}}})

# Keep the stable field ordering in the published schema.
props=schemas['DebugStep']['properties']
props['workerSequences']=props.pop('workerSequences')
props=schemas['TranscriptEntry']['properties']
schemas['TranscriptEntry']['properties']={'repeatKey':props.pop('repeatKey'),'command':props.pop('command'),**props}

# v0.88.0: the selected instance owns its engine. A client may assert its kind.
engine=st(enum=['codex','kun'])
expected={**engine,'description':'可选的引擎校验。与目标实例不符时返回 409 runtime_mismatch，不能改变应用授权或迁移已有会话。'}
schemas["CreateSession"]["oneOf"][0]["properties"]["runtimeKind"]=expected
schemas["TaskSpec"]["properties"]["runtimeKind"]=expected
schemas["InstanceInput"]["properties"]["agentRuntime"]={**ref("KunConfig"),"description":"仅 POST 创建时可指定。省略使用 Codex。已有实例通过 agent-runtime 接口修改。"}
schemas["ApplicationRuntime"]["properties"].update(runtimeKind=engine,engineVersion=st(),protocolVersion=integer,presetRevision=integer,presetEnabled=bool_)
schemas["ApplicationRuntimePreset"]["properties"]["runtimeKind"]={**engine,"description":"旧预设缺省为 codex"}

spec={'openapi':'3.1.0','info':{'title':'RunDesk Control API (RDCA)','version':re.search(r'const Version = "([^"]+)"',(root/'internal/app/api_v1.go').read_text()).group(1),'description':'RunDesk Control API（RDCA），RunDesk 自有的应用与管理契约；不依赖 HarnessRouter；附加 UHP /v1 入口共用任务核心，具体范围与限制见 docs/UHP.md，不声明完整规范兼容。/api/v1 为稳定入口；新增可选字段不改变既有语义。应用凭据绑定应用、实例、项目和 scopes；x-administrator-only 标识管理接口，x-application-scopes 标识应用所需权限。任务接收、执行终态和业务评测分开；事件保留后端原生载荷。独立 Kun 0.19.0 / worker 协议 16；Kun 与 Codex 的内部调试能力不同。0.88.0 起可按 instanceId 选择 Codex 或 Kun，应用按授权绑定或 presetId 路由。setup-kun 与维护工作区保留专用。当前应用接入、错误、幂等及示例见 docs/API-V1.md。'},'servers':[{'url':'/api/v1'}],'security':[{'BearerAuth':[]},{'BrowserCookie':[]}],'paths':paths,'components':{'securitySchemes':{'BearerAuth':{'type':'http','scheme':'bearer'},'BrowserCookie':{'type':'apiKey','in':'cookie','name':'rundesk'},'BuildTaskCapability':{'type':'http','scheme':'bearer','description':'仅构建助手MCP接受的短期任务能力，不是管理员或应用令牌。'},'SetupTaskCapability':{'type':'http','scheme':'bearer','description':'仅初始化修复MCP接受的短期任务能力，不是管理员或应用令牌。'}},'schemas':schemas}}
(root/'internal/app/openapi.json').write_text(json.dumps(spec,ensure_ascii=False,indent=2)+'\n')
print(f'{len(paths)} paths, {sum(len(v) for v in paths.values())} operations')
