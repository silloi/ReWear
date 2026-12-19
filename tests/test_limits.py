import ast
import sys
import unittest
import time
import threading
import json
from collections import deque
from pathlib import Path
from unittest.mock import Mock, patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'api'))
from garment import Problem, EXPIRES

# Test the actual reservation logic with simulated GCS generation counters and no network.
tree=ast.parse((Path(__file__).resolve().parents[1]/'api'/'main.py').read_text())
tree.body=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='reserve' or isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None) in ('MAX_SEARCHES','MAX_CALLS','recent','last_count','lock')]
exec(compile(tree,'main.py','exec'))
BUCKET='counters'
credentials=Mock(valid=True,token='test')
fallback=Mock()
requests=Mock()
EXPIRES=time.time()+3600
class Limits(unittest.TestCase):
    def setUp(self):
        self.counts={'count':799,'store-searches':799}
        for w in recent.values():w.clear()
        def get(url,**kw):
            return Mock(status_code=200,json=lambda:dict(generation='42',metadata={'used':str(self.counts[url.split('/')[-1]])}))
        def post(url,data,**kw):
            value=json.loads(data.split(b'\r\n')[3])
            self.counts[value['name']]=int(value['metadata']['used'])
            return Mock(status_code=200)
        requests.get.side_effect=get
        requests.post.side_effect=post
    def test_boundary(self):
        for search in (True,False):
            reserve(search)
            with self.assertRaises(Problem) as error:reserve(search)
            self.assertEqual(error.exception.status,429 if search else 410)
        self.assertEqual(self.counts,{'count':800,'store-searches':800})
    def test_backup_does_not_reset_limits_or_extend_search(self):
        with patch(__name__+'.EXPIRES',0):
            fallback.enabled.return_value=True
            reserve()
            with self.assertRaises(Problem) as e:reserve()
            self.assertEqual(e.exception.status,410)
            with self.assertRaises(Problem):reserve(True)
            self.assertEqual(self.counts,{'count':800,'store-searches':799})
            fallback.enabled.return_value=False
            with self.assertRaises(Problem):reserve()
    def test_previous_limits(self):
        self.counts={'count':120,'store-searches':100}
        reserve(True)
        reserve()
        self.assertEqual(self.counts,{'count':121,'store-searches':101})
    def test_independent_burst(self):
        self.counts={'count':0,'store-searches':0}
        for i in range(12):reserve(True)
        with self.assertRaises(Problem):reserve(True)
        reserve()
        self.assertEqual(self.counts,{'count':1,'store-searches':12})
if __name__=='__main__':unittest.main()
