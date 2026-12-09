import sys,json,time,concurrent.futures
from pathlib import Path
import httpx,pymupdf as fitz
import subprocess,atexit
server=subprocess.Popen([sys.executable,'-m','uvicorn','backend.main:app','--host','127.0.0.1','--port','8000'],cwd='/workspace/scratch/81839befd4ee/Bifolio',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
atexit.register(server.terminate)
for _ in range(100):
 try:
  httpx.get('http://127.0.0.1:8000/api/papers',trust_env=False,timeout=1);break
 except Exception:time.sleep(.1)
P=Path(__file__).resolve().parent;out=[]
with httpx.Client(base_url='http://127.0.0.1:8000',timeout=90,trust_env=False) as c:
 def rec(name,expected,fn):
  t=time.perf_counter()
  try:a,ok=fn();status='通过' if ok else '失败'
  except Exception as e:a=repr(e);status='失败'
  out.append(dict(name=name,expected=expected,actual=str(a),status=status,seconds=round(time.perf_counter()-t,3)))
 def upload():
  r=c.post('/api/papers/upload',files={'file':('test.pdf',(P/'samples/two_column.pdf').read_bytes(),'application/pdf')});r.raise_for_status();return r.json()['paper_id']
 pid=upload();base=f'/api/papers/{pid}'
 rec('真实HTTP服务读取论文','HTTP 200',lambda:((r:=c.get(base)).status_code,r.status_code==200))
 def create():
  r=c.post(base+'/annotations',json={'page':1,'kind':'text','quote':'Left column first','comment':'最终复核批注','rects':[{'x':.08,'y':.14,'w':.3,'h':.03}]});r.raise_for_status();return r.json()['id']
 ann=create()
 rec('批注创建后重读','存在最终复核批注',lambda:((r:=c.get(base)).json()['annotations'],any(a['id']==ann and a['comment']=='最终复核批注' for a in r.json()['annotations'])))
 def exported():
  r=c.get(base+'/export/pdf');r.raise_for_status();(P/'evidence/final_native_annotation.pdf').write_bytes(r.content)
  with fitz.open(stream=r.content,filetype='pdf') as d:
   n=sum(1 for page in d for a in page.annots() or []);return f'{len(d)}页，{n}个原生批注',n>=1
 rec('批注PDF导出并重读','至少一个原生批注',exported)
 rec('批注删除','HTTP 204且重读不存在',lambda:((r:=c.delete(base+'/annotations/'+ann)).status_code,r.status_code==204 and all(a['id']!=ann for a in c.get(base).json()['annotations'])))
 rec('越界高亮矩形','HTTP 422',lambda:((r:=c.post(base+'/annotations',json={'page':1,'rects':[{'x':.9,'y':.1,'w':.5,'h':.1}]})).status_code,r.status_code==422))
 def concurrent_reads():
  def req(_):
   r=httpx.get('http://127.0.0.1:8000'+base,timeout=60,trust_env=False);return r.status_code
  with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:s=list(ex.map(req,range(20)))
  return str(s),all(v==200 for v in s)
 rec('5并发共20次只读请求','全部HTTP 200',concurrent_reads)
 def limit():
  r=c.post('/api/papers/upload',files={'file':('over_limit.pdf',b'0'*(100*1024*1024+1),'application/pdf')});return f'HTTP {r.status_code}: {r.text}',r.status_code==413
 rec('100MiB加1字节上传边界','HTTP 413',limit)
 rec('无密钥翻译降级','missing_api_key',lambda:((r:=c.post(base+'/pdf/translate/page',json={'page':1,'lang':'zh'})).json(),r.status_code==200 and r.json().get('reason')=='missing_api_key'))
(P/'evidence/final_checks.json').write_text(json.dumps(out,ensure_ascii=False,indent=2));print(json.dumps(out,ensure_ascii=False,indent=2))
