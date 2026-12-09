import os,sys,json,time,tempfile
from pathlib import Path
ROOT=Path(sys.argv[1]).resolve();sys.path.insert(0,str(ROOT))
OUT=Path(__file__).resolve().parent
os.environ['PAPERLENS_DATA_DIR']=tempfile.mkdtemp(prefix='bifolio_qa_')
os.environ['LLM_API_KEY']=''
import pymupdf as fitz
from fastapi.testclient import TestClient
from backend import main
from backend.tests.test_parser import make_fixture,make_multipage_edge_fixture
samples=OUT/'samples';samples.mkdir(exist_ok=True)
make_fixture(samples/'two_column.pdf');make_multipage_edge_fixture(samples/'multipage.pdf')
for name,kwargs in [('blank.pdf',{}),('encrypted.pdf',dict(encryption=fitz.PDF_ENCRYPT_AES_256,user_pw='1234',owner_pw='5678'))]:
 with fitz.open() as d:
  p=d.new_page()
  if kwargs:p.insert_text((50,50),'Password protected content')
  d.save(samples/name,**kwargs)
(samples/'corrupted.pdf').write_bytes(b'not-a-pdf');(samples/'not_pdf.txt').write_text('hello')
rows=[]
def check(name,fn,expected):
 t=time.perf_counter()
 try:
  detail,ok=fn();status='通过' if ok else '失败'
 except Exception as e:detail=repr(e);status='失败'
 rows.append(dict(id=f'QA-{len(rows)+1:02}',name=name,expected=expected,actual=str(detail),status=status,seconds=round(time.perf_counter()-t,3)))
with TestClient(main.app,raise_server_exceptions=False) as c:
 for f in ['two_column.pdf','multipage.pdf','blank.pdf','encrypted.pdf','corrupted.pdf','not_pdf.txt']:
  expected=200 if f in ['two_column.pdf','multipage.pdf'] else 422
  def op(f=f,expected=expected):
   r=c.post('/api/papers/upload',files={'file':(f,(samples/f).read_bytes(),'application/pdf')});return f'HTTP {r.status_code}; '+r.text[:180],r.status_code==expected
  check('导入样例 '+f,op,f'HTTP {expected}')
 real=next(ROOT.glob('docs/showcase/2*/06*/*.pdf'));(samples/'Attention_test.pdf').write_bytes(real.read_bytes())
 t=time.perf_counter();r=c.post('/api/papers/upload',files={'file':('Attention_test.pdf',real.read_bytes(),'application/pdf')})
 pid=r.json().get('paper_id')
 rows.append(dict(id='QA-07',name='真实论文测试版导入',expected='HTTP 200且页数大于0',actual=f'HTTP {r.status_code}; pages={r.json().get("page_count")}; paper_id={pid}',status='通过' if r.status_code==200 and r.json().get('page_count',0)>0 else '失败',seconds=round(time.perf_counter()-t,3)))
 route=f'/api/papers/{pid}'
 check('重复导入去重',lambda:((rr:=c.post('/api/papers/upload',files={'file':('renamed.pdf',real.read_bytes(),'application/pdf')})).json().get('paper_id'),rr.json().get('paper_id')==pid),'相同内容paper_id相同')
 check('笔记保存',lambda:((rr:=c.post(route+'/notes',json={'notes':'金佳圆测试笔记'})).text,rr.status_code==200),'HTTP 200')
 check('笔记重新读取',lambda:((rr:=c.get(route)).json().get('notes'),rr.json().get('notes')=='金佳圆测试笔记'),'与保存内容一致')
 check('离线导图',lambda:((rr:=c.post(route+'/mindmap',json={})).json().get('mindmap_source'),rr.status_code==200 and rr.json().get('mindmap_source')=='offline'),'offline')
 def page():
  rr=c.get(route+'/page/1');(OUT/'evidence/page_1.png').write_bytes(rr.content);return f'HTTP {rr.status_code}; {len(rr.content)} bytes',rr.status_code==200 and rr.content.startswith(b'\x89PNG')
 check('首页面渲染',page,'有效PNG')
 check('越界页访问',lambda:((rr:=c.get(route+'/page/99999')).status_code,rr.status_code==404),'HTTP 404')
 check('不存在论文',lambda:((rr:=c.get('/api/papers/'+'0'*24)).status_code,rr.status_code==404),'HTTP 404')
 def export():
  rr=c.get(route+'/export');(OUT/'evidence/export_notes.md').write_text(rr.text);return f'HTTP {rr.status_code}; 笔记已包含={"金佳圆测试笔记" in rr.text}',rr.status_code==200 and '金佳圆测试笔记' in rr.text
 check('Markdown导出',export,'成功且包含测试笔记')
 def pdf():
  rr=c.get(route+'/export/pdf');(OUT/'evidence/export_original.pdf').write_bytes(rr.content)
  with fitz.open(stream=rr.content,filetype='pdf') as d:return f'HTTP {rr.status_code}; pages={len(d)}',rr.status_code==200 and len(d)>0
 check('原版PDF导出并重新解析',pdf,'有效PDF且页数大于0')
(OUT/'evidence/results.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
print(json.dumps(rows,ensure_ascii=False,indent=2))
