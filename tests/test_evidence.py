from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'api'))
from garment import normalize, production_date, code_on_label

class Evidence(unittest.TestCase):
    hoodie={'title':'Black Zip Hoodie','category':'Sweater','score':85,
            'reasons':['Soft cotton blend fabric','Functional front zipper and pockets','Light lint visible on surface'],
            'wear':'Light lint accumulation visible on front fabric.'}
    def test_hoodie(self):
        value=normalize(self.hoodie,['front'])
        self.assertEqual(value['reasons'],['Light lint visible on surface'])
        self.assertEqual((value['priceLow'],value['priceHigh']),(500,900))
        self.assertIsNone(value['manufactured'])
        self.assertIsNone(value['brand'])
        self.assertEqual(value['score'],85)
    def test_code(self):
        self.assertEqual(code_on_label('Uniqlo','３２１-４５６７８９（４２-０１）'),'321-456789 (42-01)')
        self.assertIsNone(code_on_label('Other','321-456789(42-01)'))
        self.assertIsNone(code_on_label('UNIQLO','321-456789(47-01)'))
        self.assertIsNone(production_date('321-456789 (42-01)'))
        self.assertIsNone(production_date('Copyright 2024'))
    def test_dates(self):
        for month,label in [('2024-06','製造年月 2024年6月'),('2024-06','MFG 06/2024'),('2024-06','Manufactured June 2024'),('2024','製造年2024年'),('2024-04','生产日期 2024.04'),('2024-03','제조년월 202403')]:
            self.assertEqual(production_date(label),month)
        for month,label in [('2024-06','裾 2024年06月'),('2024-03','MFG 2024-00'),('2024-04','製造年 24年'),('2099-02','MFG 2099-02'),('2024-13','MFG 2024-13')]:
            self.assertIsNone(production_date(label))
    def test_tag(self):
        case=dict(self.hoodie,brand='UNIQLO',styleCode='321-456789(42-01)',productionLine='製造年月 2024年6月')
        for key in ('manufactured','styleCode'):
            self.assertIsNone(normalize(case,['front'])[key])
            self.assertTrue(normalize(case,['front','label'])[key])
    def test_detail(self):
        great=dict(self.hoodie,score=95,reasons=['Hem lies flat with even stitching'],wear=None)
        for views,num in [(['front'],89),(['front','label'],89),(['front','back','fabric'],95)]:
            self.assertEqual(normalize(great,views)['score'],num)
        self.assertIsNone(normalize(dict(great,reasons=['Soft blend']))['score'])
    def test_item(self):
        tag=dict(self.hoodie,brand='GU',itemNumber='３６１３７９')
        self.assertEqual(normalize(tag,['front','label'])['itemNumber'],'361379')
        self.assertIsNone(normalize(tag,['front'])['itemNumber'])
        tag.update(styleCode='321-456789(42-01)')
        self.assertIsNone(normalize(tag,['front','label'])['itemNumber'])
        tag.update(itemNumber=None)
        self.assertEqual(normalize(tag,['front','label'])['itemNumber'],'456789')

if __name__=='__main__':
    unittest.main()
