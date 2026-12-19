"""ReWear campus photo analysis. One deployment per event. No media storage."""
import base64
import io
import json
import os
import threading
import time
from collections import deque

import google.auth
from google.auth.transport.requests import Request as GoogleRequest
from flask import Flask, request, jsonify
import requests
from PIL import Image, ImageStat, ImageChops
import fallback
import products
import retailers
from garment import MODEL, GOOGLE_ALTERNATE, TEXT, EXPIRES, Problem, input_parts, normalize, schema, vertex_body

app = Flask(__name__)
app.config.update(MAX_CONTENT_LENGTH=12_000_000)
ORIGIN = os.environ['APP_ORIGIN'].rstrip('/')
MAX_CALLS = 800
MAX_SEARCHES = 800
PROJECT = os.environ['SCAN_PROJECT']
BUCKET = os.environ['QUOTA_BUCKET']
if not PROJECT or not BUCKET or not ORIGIN:
    raise RuntimeError('Set SCAN_PROJECT, QUOTA_BUCKET and APP_ORIGIN')
MODEL_ROOT = f'https://aiplatform.googleapis.com/v1/projects/{PROJECT}/locations/global/publishers/google/models/'
credentials, _ = google.auth.default(scopes=['https://www.googleapis.com/auth/cloud-platform'])
lock = threading.Lock()
recent = {'count':deque(), 'store-searches':deque()}
last_count = 0
CHECK = """First, classify the FRONT image independently of all other views. It may be a random object, a screenshot, blank, a person, a label, a close-up or a non-clothing scene. Set garmentVisible true only if you can point to a recognizable garment outline and specific construction details such as sleeves, a waistband, leg openings, a collar, buttons or seams. Give a short reason in shapeEvidence. Never assume a plain surface is fabric. If unsure, set garmentVisible false, score null, and retake to a request for the full garment. Only if the front passes should you assess its condition. Do not infer a garment from the label alone. """
EXTRA = """Only extract a production date if a label image is supplied. Read explicit production dates in any language including Japanese 製造年月, Korean 제조년월, Chinese 生产日期 and English MFG. Transcribe the production marker together with the date as printed. Never treat a patent date, RN number, care symbol, copyright year, style code or product number as a date. Never fill in a missing year or month. Only evaluate this request's images. Return null score and a retake message for any non-clothing object or collage of multiple garments. Never score or identify a person. Base the visual score only on the actual visible garment evidence. Report the specific surfaces and edges you inspected and visible damage. Do not claim durability, cleanliness or hidden properties. """
def check_front(image):
    # Check the whole garment view only. Labels, fabric and damage are natural close-ups.
    preview=image.convert('RGB').resize((160,160),Image.Resampling.BILINEAR)
    spread=max(ImageStat.Stat(preview).stddev)
    a=preview.crop((0,0,159,159))
    b=preview.crop((1,0,160,159))
    c=preview.crop((0,1,159,160))
    edges=ImageChops.lighter(ImageChops.difference(a,b),ImageChops.difference(a,c))
    counts=edges.histogram()
    detail=max(sum(counts[i+10:i+256]) for i in (0,256,512))
    if spread<5 or detail<85:
        raise Problem('No clear garment outline. Retake the front with the whole piece in focus against a contrasting background.',422)

@app.after_request
def protect(response):
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Vary'] = 'Origin'
    if request.headers.get('Origin') == ORIGIN:
        response.headers['Access-Control-Allow-Origin'] = ORIGIN
        response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
        response.headers['Access-Control-Allow-Headers'] = 'Content-Type'
        response.headers['Access-Control-Max-Age'] = '600'
    return response

@app.before_request
def check_origin():
    if request.headers.get('Origin') != ORIGIN:
        return jsonify(error='Open ReWear to scan your garment.'), 403

@app.errorhandler(413)
def too_large(_):
    return jsonify(error='Photos too large. Try fewer images.'), 413

@app.get('/api/status')
def status():
    live = (time.time() < EXPIRES or fallback.enabled()) and last_count < MAX_CALLS
    return jsonify(live=live, fallback=fallback.enabled(), scanLimit=MAX_CALLS,searchLimit=MAX_SEARCHES,
                   remaining=MAX_CALLS-last_count if live else 0,
                   reason='' if live else 'The live test has ended.' if time.time()>=EXPIRES else 'All test scans have been used.')

def reserve(search=False):
    """Separate durable counters for image analysis and storefront discovery."""
    name="store-searches" if search else "count"
    global last_count
    with lock:
        now = time.time()
        if now >= EXPIRES and (search or not fallback.enabled()):
            raise Problem('The live test has ended.', 410)
        window=recent[name]
        while window and window[0] < now-60:
            window.popleft()
        if len(window) >= 12:
            raise Problem('The scanner is busy. Try again in one minute.', 429)
        if not credentials.valid:
            credentials.refresh(GoogleRequest())
        headers={'Authorization':'Bearer '+credentials.token}
        url=f'https://storage.googleapis.com/storage/v1/b/{BUCKET}/o/{name}'
        dest=f'https://storage.googleapis.com/upload/storage/v1/b/{BUCKET}/o'
        for attempt in range(3):
            r=requests.get(url,headers=headers,params={'fields':'generation,metadata'},timeout=4)
            if r.status_code==404:
                gen, used='0',0
            else:
                r.raise_for_status()
                item=r.json()
                gen, used=item['generation'],int(item['metadata']['used'])
            if not search:last_count=used
            if search and used>=MAX_SEARCHES:
                raise Problem('The store search test limit has been reached.',429)
            if not search and used>=MAX_CALLS:
                raise Problem('All live test scans have been used.', 410)
            # A fixed-size, non-personal counter. Never store a photo, its text or its result.
            body=(b'--rwcounter\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+
                  json.dumps({'name':name,'metadata':{'used':str(used+1)}}).encode()+
                  b'\r\n--rwcounter\r\nContent-Type: text/plain\r\n\r\n1\r\n--rwcounter--\r\n')
            w=requests.post(dest,headers={**headers,'Content-Type':'multipart/related; boundary=rwcounter'},
                            params={'uploadType':'multipart','ifGenerationMatch':gen},data=body,timeout=5)
            if w.status_code in (412,429):
                time.sleep(.5)
                continue
            w.raise_for_status()
            if not search:last_count=used+1
            window.append(time.time())
            return headers
        raise Problem('Busy right now. Please try again shortly.', 429)

def infer(parts,shape,headers):
    # One reservation per user action, before any of the possible model calls.
    def invoke(model):
        response=requests.post(MODEL_ROOT+model+':generateContent',
            headers={**headers,'X-Goog-User-Project':PROJECT},json=vertex_body(parts,shape,model),
            timeout=(4,29),allow_redirects=False)
        print('Vertex',model,response.status_code,flush=True)
        return response
    return fallback.analyze(parts,lambda:invoke(MODEL),shape,lambda:invoke(GOOGLE_ALTERNATE))

def store_lookup(brand,number,variant='00',path=''):
    brand=products.brand_name(brand)
    if brand in products.HOSTS:return products.lookup(brand,number,variant)
    return retailers.lookup(brand,number,path,lambda:reserve(search=True))

@app.post('/api/item')
def reference():
    if time.time()>=EXPIRES:
        return jsonify(error='The live test has ended.'),410
    if not request.content_length or request.content_length>1500:return jsonify(error='Check the item number.'),400
    args=request.get_json(silent=True)
    if not isinstance(args,dict):return jsonify(error='Check the item number.'),400
    try:
        result=store_lookup(args.get('brand'),args.get('number'),args.get('variant','00'),args.get('path',''))
        if not result:return jsonify(error='No exact store page found. Check the number or paste the product link.'),404
        return jsonify(product=result)
    except Problem as exc:
        return jsonify(error=str(exc)),exc.status

@app.post('/api/scan')
def scan():
    phase='input'
    try:
        if request.mimetype!='application/json':
            raise Problem('Select a garment photo.',415)
        if not request.content_length or request.content_length > app.config['MAX_CONTENT_LENGTH']:
            raise Problem('Try fewer photos.',413)
        data=request.get_json(silent=True)
        parts=input_parts(data)
        parts[0]={'text':CHECK+TEXT+' '+EXTRA}
        for image_data,part in zip(data['images'],parts[2::2]):
            raw=base64.b64decode(part['inlineData']['data'],validate=True)
            try:
                with Image.open(io.BytesIO(raw),formats=['JPEG']) as image:
                    if max(image.size)>1280 or min(image.size)<48:
                        raise Problem('Use a clear garment photo up to 1280 pixels.')
                    image.load()
                    if image_data['kind']=='front':
                        check_front(image)
            except (OSError,ValueError,Image.DecompressionBombError):
                raise Problem('This JPEG cannot be read. Take another photo.')
        phase='limit'
        headers=reserve()
        phase='inference'
        detected,provider=infer(parts,schema,headers)
        phase='result'
        if detected.get('garmentVisible') is not True or not str(detected.get('shapeEvidence') or '').strip():
            detected={'retake':'A single garment could not be identified. Retake the front in even light with all edges visible.'}
        views=[p['kind'] for p in data['images']]
        output=normalize(detected,views)
        output['provider']=provider
        output['views']=views
        if not output.get('retake'):
            try:
                brand=products.brand_name(output.get('brand'))
                if brand in retailers.STORES and output.get('itemNumber'):
                    output['product']=store_lookup(brand,output['itemNumber'])
                else:
                    output['product']=products.suggest(output)
            except Exception:
                # A missing/offline retail page must never block the photo result.
                output['product']=None
        return jsonify(output)
    except Problem as exc:
        return jsonify(error=str(exc)),exc.status
    except Exception as exc:
        # Do not log user media, content, credentials or provider responses.
        code=getattr(getattr(exc,'response',None),'status_code',None)
        print('Scan failed',phase,type(exc).__name__,code,flush=True)
        return jsonify(error='Could not analyze your photo. Keep it here and retry, or enter details manually.'),502

import closet

@app.post('/api/wardrobe')
@app.post('/api/stylist')
def wardrobe_ai():
    detect=request.path=='/api/wardrobe'
    try:
        if request.mimetype!='application/json' or not request.content_length or request.content_length>(4100000 if detect else 48000):
            raise Problem('Check your outfit selection.')
        data=request.get_json(silent=True)
        if detect:
            parts=closet.prepare_detect(data)
            try:
                with Image.open(io.BytesIO(base64.b64decode(parts[-1]['inlineData']['data'])),formats=['JPEG']) as image:
                    if max(image.size)>1280 or min(image.size)<48:
                        raise Problem('Choose a clear photo of your outfit.')
                    image.load()
                    check_front(image)
            except (OSError,ValueError,Image.DecompressionBombError):
                raise Problem('This photo cannot be read. Try a JPEG.')
            shape=closet.detect_schema
        else:
            parts=closet.prepare_style(data)
            shape=closet.look_schema
        headers=reserve()
        result,_=infer(parts,shape,headers)
        return jsonify(closet.detections(result) if detect else closet.looks(result,data))
    except Problem as exc:
        return jsonify(error=str(exc)),exc.status
    except Exception as exc:
        print('Outfit request failed',request.path,type(exc).__name__,getattr(getattr(exc,'response',None),'status_code',None),flush=True)
        return jsonify(error='Could not read this outfit. Please try again.' if detect else 'Styling is unavailable right now. Please retry.'),502
