#!/usr/bin/env python3
"""Run the immutable 30-case engine suite as a resumable case-by-case batch.

Each case is a separate comparison record. A timeout or provider failure is
stored for that case and does not discard the remaining 29 cases. Set
RUNDESK_TOKEN in the environment. The report contains no credentials.
"""
import argparse, json, os, time, uuid, urllib.error, urllib.request

def call(base, token, path, body=None, timeout=30):
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json'}
    if body is not None:
        headers.update({'Content-Type': 'application/json', 'Idempotency-Key': str(uuid.uuid4())})
    req = urllib.request.Request(base.rstrip('/') + '/api/v1' + path, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.load(response)

def poll(base, token, comparison_id, timeout):
    deadline = time.monotonic() + timeout + 30
    while True:
        result = call(base, token, '/engine-comparisons/' + comparison_id, timeout=30)
        if result.get('status') != 'running' or time.monotonic() >= deadline:
            return result
        time.sleep(1)

def summarize(rows):
    summary = {'cases': len(rows), 'completed': 0, 'failedOrTimedOut': 0,
               'kunPass': 0, 'codexPass': 0, 'bothPass': 0,
               'kunOnly': 0, 'codexOnly': 0, 'bothFail': 0, 'unknown': 0}
    for row in rows:
        comparison = row.get('comparison') or {}
        samples = comparison.get('samples', [])
        if comparison.get('status') == 'completed': summary['completed'] += 1
        else: summary['failedOrTimedOut'] += 1
        outcomes = {s.get('engine'): s.get('outcome') for s in samples}
        kp, cp = outcomes.get('kun') == 'pass', outcomes.get('codex') == 'pass'
        known_k, known_c = outcomes.get('kun') in ('pass', 'fail'), outcomes.get('codex') in ('pass', 'fail')
        summary['kunPass'] += int(kp); summary['codexPass'] += int(cp)
        if kp and cp: summary['bothPass'] += 1
        elif kp and known_c: summary['kunOnly'] += 1
        elif cp and known_k: summary['codexOnly'] += 1
        elif known_k and known_c: summary['bothFail'] += 1
        else: summary['unknown'] += 1
    return summary

def save(path, report):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2); f.write('\n')
    os.replace(tmp, path)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', required=True)
    parser.add_argument('--kun-instance', required=True); parser.add_argument('--kun-revision', type=int, required=True)
    parser.add_argument('--codex-instance', default='default'); parser.add_argument('--codex-revision', type=int, default=0)
    parser.add_argument('--timeout', type=int, default=120)
    parser.add_argument('--output', default='engine-suite-report.json')
    parser.add_argument('--task-set', help='Existing immutable task-set ID')
    parser.add_argument('--case-key', action='append', help='Run only this case. May be repeated.')
    parser.add_argument('--from-case', help='Start at this case key in suite order')
    parser.add_argument('--max-cases', type=int, help='Stop after this many selected cases')
    parser.add_argument('--resume', action='store_true', help='Skip completed case keys already in --output')
    args = parser.parse_args()
    token = os.environ.get('RUNDESK_TOKEN', '')
    if not token: parser.error('RUNDESK_TOKEN is required')
    if args.timeout < 5 or args.timeout > 1800: parser.error('--timeout must be 5..1800')
    if args.task_set:
        task = call(args.url, token, '/kun-task-sets/' + args.task_set)
    else:
        source = os.path.join(os.path.dirname(__file__), '..', 'internal', 'web', 'engine-suite.json')
        with open(source, encoding='utf-8') as f: spec = json.load(f)
        task = call(args.url, token, '/kun-task-sets', spec)
    cases = task['cases']
    if args.case_key:
        wanted = set(args.case_key); cases = [c for c in cases if c['key'] in wanted]
    if args.from_case:
        keys = [c['key'] for c in cases]
        if args.from_case not in keys: parser.error('--from-case is not in the task set')
        cases = cases[keys.index(args.from_case):]
    if args.max_cases is not None: cases = cases[:max(0, args.max_cases)]
    report = {'schema': 2, 'suite': task.get('title'), 'taskSetId': task['id'], 'taskSetHash': task['hash'],
              'modelConfig': {'kunInstanceId': args.kun_instance, 'kunRevision': args.kun_revision,
                              'codexInstanceId': args.codex_instance, 'codexRevision': args.codex_revision,
                              'timeoutSeconds': args.timeout}, 'cases': []}
    if args.resume and os.path.exists(args.output):
        with open(args.output, encoding='utf-8') as f: old = json.load(f)
        if old.get('taskSetHash') != task['hash']: parser.error('--resume output belongs to another task-set hash')
        report['cases'] = old.get('cases', [])
    finished = {r.get('caseKey') for r in report['cases'] if r.get('comparison', {}).get('status') in ('completed', 'stopped', 'interrupted', 'blocked') or r.get('error')}
    for case in cases:
        if args.resume and case['key'] in finished: continue
        payload = {'taskSetId': task['id'], 'taskSetHash': task['hash'], 'caseKey': case['key'],
                   'kunInstanceId': args.kun_instance, 'kunRevision': args.kun_revision,
                   'codexInstanceId': args.codex_instance, 'codexRevision': args.codex_revision,
                   'timeoutSeconds': args.timeout, 'confirmed': True}
        row = {'caseKey': case['key'], 'title': case['title'], 'startedAt': time.time()}
        try:
            comparison = call(args.url, token, '/engine-comparisons', payload, timeout=30)
            row['comparison'] = poll(args.url, token, comparison['id'], args.timeout)
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as exc:
            row['error'] = type(exc).__name__ + ': ' + str(exc)[:500]
        row['finishedAt'] = time.time()
        report['cases'] = [r for r in report['cases'] if r.get('caseKey') != case['key']] + [row]
        report['cases'].sort(key=lambda r: next((i for i,c in enumerate(task['cases']) if c['key'] == r.get('caseKey')), 999))
        report['summary'] = summarize(report['cases']); save(args.output, report)
        print(json.dumps({'caseKey': case['key'], 'summary': report['summary'],
                          'status': (row.get('comparison') or {}).get('status', 'error')}, ensure_ascii=False), flush=True)
    report['summary'] = summarize(report['cases']); save(args.output, report)
    print(json.dumps({'status': 'completed', 'cases': len(report['cases']), 'summary': report['summary']}, ensure_ascii=False))
    return 0

if __name__ == '__main__': raise SystemExit(main())
