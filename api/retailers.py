"""Strict additional retailer lookups. Search is discovery, never proof by rank."""
import html
import json
import os
import re
import threading
import time
import unicodedata
from pathlib import Path
from collections import OrderedDict
from datetime import datetime, timezone, timedelta
from urllib.parse import urlsplit, unquote, quote
import requests
from garment import Problem
from products import fabric, short

STORES={
 'H&M':('www2.hm.com',r'/ja_jp/productpage\.([0-9]{10})\.html',r'[0-9]{10}'),
 'MUJI':('www.muji.com',r'/jp/ja/store/cmdty/detail/([0-9]{13})',r'[0-9]{8}|[0-9]{13}'),
 'GAP':('www.gap.co.jp',r'/gap/[\w-]{1,180}/([0-9]{6}(?:[0-9]{3})?)\.html',r'[0-9]{6}|[0-9]{9}'),
 'ZARA':('www.zara.com',r'/jp/ja/[\w\u0300-\u036f-]{1,180}-p0([0-9]{7})\.html',r'[0-9]{4}/[0-9]{3}/[0-9]{3}|[0-9]{7}')
}
cache=OrderedDict()
lock=threading.Lock()
def code(brand,value):
    if brand=='GAP':return value[:6]
    if brand=='MUJI':return value[-8:]
    return value.replace('/','')[:7] if brand=='ZARA' else value

def verified_url(brand,number,raw):
    if not isinstance(raw,str) or len(raw)>1300:return ''
    host,pattern,_=STORES[brand]
    try: link=urlsplit(raw)
    except ValueError:return ''
    if link.scheme!='https' or link.netloc.lower()!=host:return ''
    path=unicodedata.normalize('NFC',unquote(link.path))
    m=re.fullmatch(pattern,path)
    if not m or code(brand,m[1])!=code(brand,number):return ''
    if (brand=='MUJI' and len(number)==13 or brand=='GAP' and len(number)==9) and m[1]!=number:return ''
    return 'https://'+host+quote(path,safe='/-.')

def request(action,payload,reserve):
    key=os.environ.get('TAVILY_API_KEY','').strip()
    if not key:
        try:
            key=Path('/var/run/rewear-store/tavily').read_text().strip()
        except OSError:
            pass
    if not key:raise Problem('Store search is unavailable.',503)
    try:
        reserve()
        r=requests.post('https://api.tavily.com/'+action,headers={'Authorization':'Bearer '+key},
                        json=payload,timeout=(3,9),allow_redirects=False)
        if r.status_code!=200:raise Problem('Store search is unavailable. Try again later.',503)
        return r.json().get('results',[])[:15]
    except (requests.RequestException,ValueError,AttributeError,TypeError):
        raise Problem('Could not read the official store. Try again later.',502)

def structured(url,number):
    # A public Gap detail page can provide a structured JPY offer independently of search snippets.
    if not verified_url('GAP',number,url):return None
    try:
        with requests.get(url,timeout=(3,5),stream=True,allow_redirects=False,headers={'Accept-Language':'ja-JP'}) as r:
            if r.status_code!=200:return None
            raw=bytearray()
            for chunk in r.iter_content(65536):
                raw.extend(chunk)
                if len(raw)>2500000:return None
        text=raw.decode('utf-8')
        if not re.search(r'商品番号\s*'+number[:6]+r'(?![0-9])',text):return None
        for entry in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>',text,re.S):
            item=json.loads(entry)
            if not isinstance(item,dict) or item.get('@type')!='Product':continue
            price=item.get('offers') or {}
            amount=price.get('price') if price.get('priceCurrency')=='JPY' else None
            material=re.search(r'>\s*((?:コットン|綿|ポリエステル|ウール|ナイロン)\s*100%)\s*</li>',text)
            return short(item.get('name'),110),amount,material[1] if material else ''
    except (requests.RequestException,ValueError,AttributeError,TypeError,RecursionError):return None

def read_page(brand,number,url,row):
    content=unicodedata.normalize('NFKC',str(row.get('raw_content') or row.get('content') or '')[:150000])
    if brand=='ZARA' and '/' in number and number not in content:return None
    # Only fields within the product block, not recommended items, reviews or navigation.
    heading=re.search(r'(?m)^#\s+([^#\n]{2,110})\s*$',content)
    title=short(heading[1] if heading else row.get('title'),130)
    title=title.split(' | ')[0].strip()
    if not title or title.lower().startswith(('https:', 'http:')) or re.search(r'(Access Denied|Forbidden|Not Found|Just a moment|エラー|お探しのページ|ページが見つかりません)',title,re.I):return None
    text=content[heading.start():] if heading else content
    text=re.split(r'(?m)^#{1,3}\s+(?:Customer Reviews|レビュー|おすすめ|関連商品|You may also like)',text)[0][:2500]
    if brand=='MUJI' and not re.search('商品番号\\s*'+re.escape(number[-8:]),text):return None
    prices=re.findall(r'(?m)^(?:価格[:：]\s*)?¥\s*([1-9][0-9,]{1,8})',text[:500])
    if brand=='MUJI':prices=re.findall(r'消費税込みで\s*([1-9][0-9,]{1,8})\s*円',text[:750])
    amount=int(prices[0].replace(',','')) if len(set(prices))==1 else None
    parts=re.findall(r'(?m)^[ *:-]*(?:素材[:：]\s*)?((?:コットン|綿|アクリル|ポリエステル|ナイロン|ウール)\s*100%|100%\s*(?:コットン|綿|アクリル|ポリエステル|ナイロン|ウール))\s*$',text)
    return title,amount,parts[0] if len(set(parts))==1 else ''

def discover(brand,number,path,reserve):
    host=STORES[brand][0]
    if not path and brand=='H&M':path='/ja_jp/productpage.'+number+'.html'
    if not path and brand=='MUJI' and len(number)==13:path='/jp/ja/store/cmdty/detail/'+number
    if path:
        url=verified_url(brand,number,'https://'+host+path)
        if not url:raise Problem('Check the official Japanese product link.')
        rows=request('extract',{'urls':[url],'extract_depth':'basic','format':'markdown','timeout':7},reserve)
    else:
        if brand=='ZARA' and '/' not in number:raise Problem('Enter the full style code including the color.')
        term={'GAP':'商品番号 ','MUJI':'商品番号'}.get(brand,'')+number
        rows=request('search',{'query':'"'+term+'"','include_domains':[host],'include_domains_mode':'restrict',
              'country':'japan','exact_match':True,'search_depth':'basic','max_results':15,'include_raw_content':'markdown',
              'include_answer':False,'include_images':False},reserve)
    checked=set()
    if path and brand=='GAP' and not rows:rows=[{'url':url}]
    for r in rows:
        if not isinstance(r,dict):continue
        link=verified_url(brand,number,r.get('url'))
        if not link or (path and link!=url) or link in checked:continue
        checked.add(link)
        fields=structured(link,number) if brand=='GAP' else None
        if not fields:fields=read_page(brand,number,link,r)
        if not fields:continue
        title,amount,material=fields
        if not title:continue
        if type(amount) not in (int,float) or not 0<amount<1000000 or int(amount)!=amount:amount=None
        return dict(id=number,brand=brand,storeTitle=title,retail=int(amount) if amount else None,
                    material=fabric(material.replace('コットン','綿')),care='',category='',colors=[],url=link,
                    checked=datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%d'))

def lookup(brand,number,path,reserve):
    if brand not in STORES or not isinstance(number,str) or not re.fullmatch(STORES[brand][2],number) or not isinstance(path,str):
        raise Problem('Check the brand and printed item number.')
    key=(brand,number,path)
    with lock:
        if key in cache and cache[key][0]>time.monotonic():return cache[key][1]
    result=discover(brand,number,path,reserve)
    with lock:
        cache[key]=(time.monotonic()+(3600 if result else 180),result)
        while len(cache)>100:cache.popitem(last=False)
    return result
