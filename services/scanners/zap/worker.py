import http.server,json,subprocess,os,urllib.parse,socket,ipaddress
def authorized_target(target):
 parsed=urllib.parse.urlparse(target); host=parsed.hostname
 if target=='http://vulnerable-web:3000': return True
 if parsed.scheme!='https' or not host or parsed.username or parsed.password or parsed.port not in (None,443) or parsed.fragment: return False
 try: addresses={x[4][0] for x in socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)}
 except socket.gaierror: return False
 return bool(addresses) and all(ipaddress.ip_address(x).is_global for x in addresses)
class H(http.server.BaseHTTPRequestHandler):
 def do_GET(self): self.send_response(200);self.end_headers();self.wfile.write(b'{"status":"ok","scanner":"zap","contract":"v1"}')
 def do_POST(self):
  if self.headers.get('Authorization')!='Bearer '+os.environ.get('INTERNAL_TOKEN',''): self.send_error(401);return
  body=json.loads(self.rfile.read(int(self.headers.get('content-length','0')))); target=body.get('target','')
  if not authorized_target(target): self.send_error(400,'target not authorized');return
  report='/zap/wrk/report.json'
  try: os.remove(report)
  except FileNotFoundError: pass
  p=subprocess.run(['/zap/zap-baseline.py','-t',target,'-J','report.json','-I','-m','1'],cwd='/zap/wrk',capture_output=True,text=True,timeout=240)
  try: data=json.load(open(report)); sites=data.get('site',[]); alerts=[a for s in sites for a in s.get('alerts',[])]
  except Exception: alerts=[]
  out={'outcome':'SUCCEEDED' if p.returncode in (0,1,2) else 'FAILED','scanner':'zap','parserVersion':'2','findings':[{'ruleId':str(a.get('pluginid')),'title':a.get('name'),'severity':a.get('riskdesc','').split(' ')[0].upper(),'location':target,'evidence':{'description':a.get('desc','')[:4000],'solution':a.get('solution','')[:4000],'reference':a.get('reference','')[:4000],'confidence':a.get('confidence'),'cweId':str(a.get('cweid')) if a.get('cweid') not in (None,'','0',0) else None,'wascId':str(a.get('wascid')) if a.get('wascid') not in (None,'','0',0) else None,'instances':len(a.get('instances',[]))}} for a in alerts]}
  raw=json.dumps(out).encode();self.send_response(200);self.end_headers();self.wfile.write(raw)
http.server.ThreadingHTTPServer(('0.0.0.0',8000),H).serve_forever()
