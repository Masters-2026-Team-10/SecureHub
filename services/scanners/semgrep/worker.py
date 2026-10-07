import http.server,json,subprocess,tempfile,os,urllib.parse
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self): self.send_response(200);self.end_headers();self.wfile.write(b'{"status":"ok","scanner":"semgrep","contract":"v1"}')
 def do_POST(self):
  if self.headers.get('Authorization')!='Bearer '+os.environ.get('INTERNAL_TOKEN',''): self.send_error(401);return
  n=int(self.headers.get('content-length','0')); body=json.loads(self.rfile.read(n)); path=body.get('path','/fixtures/source'); work=None
  if body.get('repoUrl'):
   parsed=urllib.parse.urlparse(body['repoUrl'])
   if parsed.scheme!='https' or parsed.hostname not in ('github.com','www.github.com') or not parsed.path.endswith('.git'): self.send_error(400,'repository not authorized');return
   branch=body.get('branch','main')
   if not all(c.isalnum() or c in '._/-' for c in branch): self.send_error(400,'invalid branch');return
   work=tempfile.TemporaryDirectory(); path=work.name
   clone=subprocess.run(['git','clone','--depth','1','--single-branch','--branch',branch,'--',body['repoUrl'],path],capture_output=True,text=True,timeout=120)
   if clone.returncode: self.send_error(422,'repository clone failed');work.cleanup();return
  p=subprocess.run(['semgrep','scan','--config','/rules','--json','--metrics=off',path],capture_output=True,text=True,timeout=300)
  out={'outcome':'FAILED','scanner':'semgrep','parserVersion':'2','findings':[]}
  if not p.stdout.strip():
   out['error']=f'Semgrep returned no JSON report (exit code {p.returncode})'
  else:
   try:
    data=json.loads(p.stdout)
    if not isinstance(data,dict) or not isinstance(data.get('results'),list) or not isinstance(data.get('errors'),list) or not isinstance(data.get('paths'),dict) or not isinstance(data['paths'].get('scanned'),list):
     out['error']='Semgrep returned an invalid report'
    elif p.returncode!=0:
     out['error']=f'Semgrep exited with code {p.returncode}'
    else:
     out['findings']=[{'ruleId':x['check_id'],'title':x['extra']['message'],'severity':x['extra']['severity'],'location':f"{x['path']}:{x['start']['line']}",'evidence':{'lines':x['extra'].get('lines','')[:4000],'cwe':x['extra'].get('metadata',{}).get('cwe',[]),'owasp':x['extra'].get('metadata',{}).get('owasp',[]),'references':x['extra'].get('metadata',{}).get('references',[]),'confidence':x['extra'].get('metadata',{}).get('confidence'),'impact':x['extra'].get('metadata',{}).get('impact'),'likelihood':x['extra'].get('metadata',{}).get('likelihood')}} for x in data['results']]
     out['outcome']='INCOMPLETE' if data['errors'] or not data['paths']['scanned'] else 'SUCCEEDED'
     if data['errors']: out['error']='Semgrep reported scan errors'
     elif not data['paths']['scanned']: out['error']='No supported files were scanned'
   except (ValueError,TypeError,KeyError,AttributeError):
    out['error']='Semgrep returned invalid JSON or finding data'
  if work: work.cleanup()
  raw=json.dumps(out).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
http.server.ThreadingHTTPServer(('0.0.0.0',8000),H).serve_forever()
