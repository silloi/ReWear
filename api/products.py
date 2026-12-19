"""On-demand references from two Japanese storefronts. Never accepts a caller-supplied URL."""
import html
import json
import re
import threading
import time
from collections import OrderedDict, deque
from datetime import datetime, timedelta, timezone
import requests
from garment import Problem

HOSTS={'GU':'www.gu-global.com','UNIQLO':'www.uniqlo.com'}
CACHE_LIMIT=100
TTL=6*3600
cache=OrderedDict()
recent=deque()
guard=threading.Lock()
pattern_names={'アーガイル':'argyle|diamond|rhombus','ストライプ':'stripe','ボーダー':'stripe',
               'ドット':'polka dot','ギンガム':'gingham','チェック':'plaid|checkered|tartan',
               'フラワー':'floral|flower','花柄':'floral|flower','千鳥':'houndstooth','ペイズリー':'paisley',
               'カモフラージュ':'camouflage|camo','ケーブル':'cable','フェアアイル':'fair isle'}
fibers={'ポリウレタン':'elastane','アクリル':'acrylic','ポリエステル':'polyester','ナイロン':'nylon',
        '綿':'cotton','レーヨン':'rayon','毛':'wool','ウール':'wool','麻':'linen','ポリプロピレン':'polypropylene',
        'シルク':'silk','絹':'silk','カシミヤ':'cashmere','複合繊維':'composite fiber','リネン':'linen',
        '再生繊維':'regenerated fiber','本体':'Body','リブ部分':'Rib','表地':'Shell','裏地':'Lining',
        '中わた':'Filling','袖部分':'Sleeves','布帛部分':'Woven section','ポケット布':'Pocket','別布':'Other fabric'}
washing={'手洗い':'Hand wash','洗濯機':'Machine wash','洗濯機可':'Machine wash','乾燥機不可':'Do not tumble dry',
         'ドライクリーニング可':'Dry clean allowed','水洗い不可':'Do not wash','ドライクリーニング不可':'Do not dry clean'}

def short(raw,limit=220):
    if not isinstance(raw,str):return ''
    text=' '.join(re.sub(r'<[^>]{0,150}>',' ',html.unescape(raw)).split())
    return text if len(text)<=limit else ''
def fabric(raw):
    if not raw:return ''
    # Keep complex and color-specific composition in the store's original language.
    text=re.sub(r'リサイクル(ポリエステル|ナイロン|綿)繊維を(\d+%)使用',lambda m:m[2]+' recycled '+fibers[m[1]],raw)
    text=re.sub(r'(\d+%)\s*リサイクル(ポリエステル|ナイロン|綿)繊維を使用',lambda m:m[1]+' recycled '+fibers[m[2]],text)
    text=re.sub(r'([ァ-ヶー一-龠]+)\s*(\d+%)',r'\2 \1',text).replace('・',', ')
    text=re.sub(r'[ァ-ヶー一-龠]+',lambda m:fibers.get(m[0],m[0]),text)
    return raw if re.search('[ぁ-んァ-ヶ一-龠]',text) else text
def brand_name(value):
    if not isinstance(value,str):return ''
    text=value.strip().upper().replace(' ','')
    return {'ユニクロ':'UNIQLO','ジーユー':'GU','無印良品':'MUJI','エイチアンドエム':'H&M','ザラ':'ZARA','ギャップ':'GAP','HENNES&MAURITZ':'H&M'}.get(text,text)
def page_url(brand,number,variant):
    return f'https://{HOSTS[brand]}/jp/ja/products/E{number}-000/{variant}'

def parse_page(text,brand,number,variant):
    # Only the public record for this exact item. Never read prices from ads or page navigation.
    marker=re.search(r'"pdpEntity"\s*:\s*(?=\{)',text)
    if not marker:return None
    entries,_=json.JSONDecoder().raw_decode(text,marker.end())
    id_='E'+number+'-000'
    record=entries.get(id_+'-'+variant,{}).get('product',{})
    if record.get('productId')!=id_ or record.get('priceGroup')!=variant:return None
    name=short(record.get('name'),110)
    if not name:return None
    prices=record.get('prices') or {}
    base=prices.get('base') or {}
    retail=base.get('value')
    if (base.get('currency') or {}).get('code')!='JPY' or type(retail) is not int or not 0<retail<10000000:
        retail=None
    composition=short(record.get('composition'),350)
    wash=short(record.get('washingInformation'),85)
    care=', '.join(washing.get(s.strip(),s.strip()) for s in wash.split(','))
    category=short(((record.get('breadcrumbs') or {}).get('category') or {}).get('name'),58)
    colors=[short(c.get('name'),24).lower() for c in record.get('colors',[]) if isinstance(c,dict)]
    return dict(id=number,brand=brand,storeTitle=name,retail=retail,material=fabric(composition),
                care=care,category=category,colors=colors[:25],url=page_url(brand,number,variant),
                checked=datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%d'))

def lookup(brand,number,variant='00'):
    brand=brand_name(brand)
    if brand not in HOSTS or not isinstance(number,str) or not re.fullmatch('[0-9]{6}',number) or not isinstance(variant,str) or not re.fullmatch('[0-9]{2}',variant):
        raise Problem('Use a GU or UNIQLO Japan item number (6 digits).')
    key=(brand,number,variant)
    with guard:
        now=time.monotonic()
        if key in cache and cache[key][0]>now:
            return cache[key][1]
        while recent and recent[0]<now-60:recent.popleft()
        if len(recent)>=20:raise Problem('Too many store lookups. Try again in a minute.',429)
        recent.append(now)
    url=page_url(*key)
    try:
        # One bounded request to a known public product page. No user headers, photos, identifiers or redirects.
        with requests.get(url,timeout=(3,6),allow_redirects=False,stream=True,
                          headers={'Accept-Language':'ja-JP,ja','Accept':'text/html','User-Agent':'ReWear-Campus/1.0'}) as response:
            if response.status_code==404:return None
            if response.status_code!=200 or 'text/html' not in response.headers.get('Content-Type',''):
                raise Problem('The store page is unavailable. Try the product link later.',502)
            data=bytearray()
            for chunk in response.iter_content(65536):
                data.extend(chunk)
                if len(data)>4500000 or time.monotonic()-now>10:raise Problem('Could not read the store page.',502)
        product=parse_page(data.decode('utf-8'),*key)
    except (requests.RequestException,ValueError,AttributeError,KeyError,TypeError,RecursionError):
        raise Problem('Could not verify the official item. Try again later.',502)
    with guard:
        cache[key]=(now+(TTL if product else 60),product)
        cache.move_to_end(key)
        while len(cache)>CACHE_LIMIT:cache.popitem(last=False)
    return product

def suggest(scan):
    """Only suggest a cached reference for a distinctive type, motif and color. Never infer the SKU."""
    number=scan.get('itemNumber')
    brand=brand_name(scan.get('brand'))
    if brand and brand not in HOSTS:return None
    if number and brand:return lookup(brand,number)
    if number:return None
    features=' '.join([scan.get(k) or '' for k in ('visualFeatures','title','description','color')]).lower().replace('grey','gray')
    with guard:
        known=[p for expiry,p in cache.values() if expiry>time.monotonic() and p]
    matches=[]
    for p in known:
        if brand and p['brand']!=brand:continue
        kind=p['category'].lower().replace('-',' ').rstrip('s')
        if not kind or kind not in features.replace('-',' '):continue
        if not any(jp in p['storeTitle'] and re.search(terms,features) for jp,terms in pattern_names.items()):continue
        if not any(color and re.search(r'\b'+re.escape(color)+r'\b',features) for color in p['colors']):continue
        matches.append(p)
    return matches[0] if len(matches)==1 else None
