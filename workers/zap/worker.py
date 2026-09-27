import http.server,json,subprocess,os,urllib.parse
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self): self.send_response(200);self.end_headers();self.wfile.write(b'{"status":"ok","scanner":"zap","contract":"v1"}')
 def do_POST(self):
  if self.headers.get('Authorization')!='Bearer '+os.environ.get('INTERNAL_TOKEN',''): self.send_error(401);return
  body=json.loads(self.rfile.read(int(self.headers.get('content-length','0')))); target=body.get('target',''); host=urllib.parse.urlparse(target).hostname
  if host not in os.environ.get('ZAP_TARGET_ALLOWLIST','').split(','): self.send_error(400,'target not authorized');return
  report='/zap/wrk/report.json'
  try: os.remove(report)
  except FileNotFoundError: pass
  p=subprocess.run(['/zap/zap-baseline.py','-t',target,'-J','report.json','-I','-m','1'],cwd='/zap/wrk',capture_output=True,text=True,timeout=240)
  try: data=json.load(open(report)); sites=data.get('site',[]); alerts=[a for s in sites for a in s.get('alerts',[])]
  except Exception: alerts=[]
  out={'outcome':'SUCCEEDED' if p.returncode in (0,1,2) else 'FAILED','scanner':'zap','parserVersion':'1','findings':[{'ruleId':str(a.get('pluginid')),'title':a.get('name'),'severity':a.get('riskdesc','').split(' ')[0].upper(),'location':target,'evidence':{'description':a.get('desc','')[:2000]}} for a in alerts]}
  raw=json.dumps(out).encode();self.send_response(200);self.end_headers();self.wfile.write(raw)
http.server.ThreadingHTTPServer(('0.0.0.0',8000),H).serve_forever()
