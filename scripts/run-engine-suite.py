#!/usr/bin/env python3
"""Run the immutable v0.91 engine suite through RunDesk's comparison API.

The script records the task-set hash and both instance revisions. It never accepts
API keys as command-line values. Set RUNDESK_TOKEN in the environment.
"""
import argparse,json,os,time,uuid,urllib.request,urllib.error
def call(base,token,path,body=None):
    data=json.dumps(body,ensure_ascii=False).encode() if body is not None else None
    h={'Authorization':'Bearer '+token,'Accept':'application/json'}
    if body is not None:
        h.update({'Content-Type':'application/json','Idempotency-Key':str(uuid.uuid4())})
    r=urllib.request.urlopen(urllib.request.Request(base.rstrip('/')+'/api/v1'+path,data,headers=h),timeout=30)
    return json.load(r)
def main():
    p=argparse.ArgumentParser()
    p.add_argument('--url',required=True,help='RunDesk URL, for example http://127.0.0.1:30001')
    p.add_argument('--kun-instance',required=True);p.add_argument('--kun-revision',type=int,required=True)
    p.add_argument('--codex-instance',default='default');p.add_argument('--codex-revision',type=int,default=0)
    p.add_argument('--timeout',type=int,default=180);p.add_argument('--output',default='engine-suite-report.json')
    p.add_argument('--task-set',help='Existing task-set ID. Without it, load the shipped 30-item JSON and create one.')
    a=p.parse_args(); token=os.environ.get('RUNDESK_TOKEN','')
    if not token: p.error('RUNDESK_TOKEN is required')
    if a.task_set:
        task=call(a.url,token,'/kun-task-sets/'+a.task_set)
    else:
        with open(os.path.join(os.path.dirname(__file__),'..','internal/web/engine-suite.json'),encoding='utf-8') as f: spec=json.load(f)
        task=call(a.url,token,'/kun-task-sets',spec)
    run=call(a.url,token,'/engine-comparisons',{'taskSetId':task['id'],'taskSetHash':task['hash'],'kunInstanceId':a.kun_instance,'kunRevision':a.kun_revision,'codexInstanceId':a.codex_instance,'codexRevision':a.codex_revision,'timeoutSeconds':a.timeout,'confirmed':True})
    while run['status']=='running':
        time.sleep(1);run=call(a.url,token,'/engine-comparisons/'+run['id'])
    report={'suite':task.get('title'),'taskSetId':task['id'],'taskSetHash':task['hash'],'comparison':run}
    with open(a.output,'w',encoding='utf-8') as f: json.dump(report,f,ensure_ascii=False,indent=2);f.write('\\n')
    print(json.dumps({'status':run['status'],'id':run['id'],'cases':len(task['cases']),'summary':run.get('summary',{})},ensure_ascii=False))
    return 0 if run['status']=='completed' else 2
if __name__=='__main__': raise SystemExit(main())
