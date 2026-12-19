import sys, time, unittest, json
from pathlib import Path
from unittest.mock import Mock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'api'))
sys.modules['requests']=Mock()
import products as p

def fixture(number='131353',brand='GU'):
    key='E'+number+'-000'
    data={'productId':key,'priceGroup':'00','name':'チェックジャケット','composition':'本体:綿80%・ポリエステル20%',
       'prices':{'base':{'value':5900,'currency':{'code':'JPY'}}},
       'colors':[{'name':'GREEN'}],'breadcrumbs':{'category':{'name':'jacket'}}}
    return json.dumps({'pdpEntity':{key+'-00':{'product':data}}})
class Store(unittest.TestCase):
    def test_retail(self):
        t=p.parse_page(fixture(),'GU','131353','00')
        self.assertEqual(t['retail'],5900)
        self.assertEqual(t['material'],'Body:80% cotton, 20% polyester')
        self.assertIsNone(p.parse_page(fixture(),'GU','131355','00'))
        self.assertIsNone(p.parse_page(fixture(),'GU','131353','01'))
        self.assertIsNone(p.parse_page(fixture().replace('JPY','EUR'),'GU','131353','00')['retail'])
    def test_store(self):
        for brand,number in [('https://example.org','123456'),('UNIQLO','12345'),('GU','１２３４５６'),('GU','123456789')]:
            with self.assertRaises(p.Problem):p.lookup(brand,number)
        p.requests.get.assert_not_called()
    def test_suggestion(self):
        t=p.parse_page(fixture(),'GU','131353','00')
        now=time.monotonic()
        p.cache.clear()
        p.cache['a']=(now+100,t)
        scan={'title':'Green plaid jacket'}
        self.assertEqual(p.suggest(scan),t)
        for title in ['Green Jacket','Plaid Green T-Shirt','Brown plaid jacket']:
            self.assertIsNone(p.suggest({'title':title}))
        self.assertIsNone(p.suggest(dict(scan,brand='Other')))
        p.cache['b']=(now+100,{**t,'id':'121243'})
        self.assertIsNone(p.suggest(scan))
        p.cache.clear()
    def test_retail_url(self):
        self.assertEqual(p.brand_name('ユニクロ'),'UNIQLO')
        self.assertEqual(p.page_url('GU','123456','01'),'https://www.gu-global.com/jp/ja/products/E123456-000/01')
if __name__=='__main__':unittest.main()
