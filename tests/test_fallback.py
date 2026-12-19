import os,sys,json,unittest,time
from unittest.mock import patch,Mock
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'api'))
# No network and no credentials used during fallback tests.
sys.modules['requests']=Mock()
import fallback as fb
from garment import normalize, Problem, vertex_body, GOOGLE_ALTERNATE, MODEL, schema
case={'category':'Jeans','score':81,'reasons':['Mild fading'],'title':'Blue jeans','description':'Relaxed jeans','manufactured':'2024-04'}
def response(code,body):
    r=Mock(status_code=code)
    r.json.return_value=body
    if code>=400:r.raise_for_status.side_effect=RuntimeError('provider failed')
    return r
def vertex(code,body=None):
    return lambda:response(code,body if body else {'candidates':[{'content':{'parts':[{'text':json.dumps(case)}]}}]})
parts=[{'text':'inspect this garment'}, {'text':'Garment view: front'},{'inlineData':{'data':'AAA='}}, {'text':'Garment view: label'}, {'inlineData':{'data':'BBB='}}]
class Test(unittest.TestCase):
 def setUp(self):
    self.enterContext(patch.object(fb,'EXPIRES',time.time()+3600))
    end=patch.object(fb,'BACKUP_EXPIRES',time.time()+7200)
    end.start()
    self.addCleanup(end.stop)
    fb.requests.reset_mock()
    fb.requests.post.return_value=response(200,{'status':'completed','output':[{'type':'message','content':[{'type':'output_text','text':json.dumps(case)}]}]})
 @patch.dict(os.environ,{'OPENAI_API_KEY':'test-only'})
 def test_google(self):
    self.assertEqual(fb.analyze(parts,vertex(200)),(case,'vertex'));fb.requests.post.assert_not_called()
 def test_google_capacity(self):
    self.assertEqual(MODEL,'gemini-4-neon')
    self.assertEqual(vertex_body(parts,schema)['generationConfig']['thinkingConfig']['thinkingLevel'],'LOW')
    self.assertNotIn('thinkingConfig',vertex_body(parts,schema,GOOGLE_ALTERNATE)['generationConfig'])
    flash=Mock(side_effect=vertex(200))
    fb.analyze(parts,vertex(200),alternate_request=flash)
    flash.assert_not_called()
    self.assertEqual(fb.analyze(parts,vertex(429),alternate_request=flash),(case,'vertex'))
    flash.assert_called_once()
    fb.requests.post.assert_not_called()
 @patch.dict(os.environ,{'OPENAI_API_KEY':'test-only'})
 def test_double_quota(self):
    self.assertEqual(fb.analyze(parts,vertex(429),alternate_request=vertex(429)),(case,'openai'))
    fb.requests.post.assert_called_once()
    self.assertNotIn('test-only',str(fb.requests.post.call_args.kwargs['json']))
 @patch.dict(os.environ,{'OPENAI_API_KEY':'test-only'})
 def test_end_of_backup(self):
    with patch.object(fb,'EXPIRES',0),patch.object(fb,'BACKUP_EXPIRES',0):
        self.assertFalse(fb.enabled())
        with self.assertRaises(Problem) as e:fb.analyze(parts,None)
        self.assertEqual(e.exception.status,410)
    fb.requests.post.assert_not_called()
 @patch.dict(os.environ,{'OPENAI_API_KEY':''})
 def test_mounted_key(self):
    with patch.object(fb,'SECRET_FILE') as mount,patch.object(fb,'EXPIRES',0):
        mount.is_file.return_value=True
        mount.read_text.return_value='test-only'
        self.assertTrue(fb.enabled())
        self.assertEqual(fb.analyze(parts,None),(case,'openai'))
        mount.read_text.side_effect=OSError
        with self.assertRaises(Problem):fb.analyze(parts,None)
 @patch.dict(os.environ,{'OPENAI_API_KEY':'test-only'})
 def test_quota(self):
    for code,body in [(429,None),(402,None),(403,{'error':{'details':[{'reason':'BILLING_DISABLED'}]}})]:
        result,provider=fb.analyze(parts,vertex(code,body))
        self.assertEqual(provider,'openai')
        self.assertEqual(normalize(result),normalize(case))
        payload=fb.requests.post.call_args.kwargs['json']
        self.assertFalse(payload['store'])
        self.assertEqual(payload['input'][0]['content'][-1]['image_url'],'data:image/jpeg;base64,BBB=')
        self.assertFalse(payload['text']['format']['schema']['additionalProperties'])
 @patch.dict(os.environ,{'OPENAI_API_KEY':''})
 def test_no_key(self):
    with self.assertRaises(Problem):fb.analyze(parts,vertex(429))
    fb.requests.post.assert_not_called()
 @patch.dict(os.environ,{'OPENAI_API_KEY':'test-only'})
 def test_invalid(self):
    for code in [400,401,403,500]:
        with self.assertRaises(RuntimeError):fb.analyze(parts,vertex(code,{'error':{'status':'INVALID_ARGUMENT'}}))
    fb.requests.post.assert_not_called()
 @patch.dict(os.environ,{'OPENAI_API_KEY':'test-only'})
 def test_end(self):
    with patch.object(fb,'EXPIRES',0):
        self.assertEqual(fb.analyze(parts,None),(case,'openai'))
if __name__=='__main__':
 with patch.object(fb,'EXPIRES',time.time()+1000):
    unittest.main()
