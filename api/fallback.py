"""Optional secondary inference. Activated only through a server secret."""
import json
import os
import time
from pathlib import Path
import requests
from garment import schema, EXPIRES, BACKUP_EXPIRES, Problem

MODEL = 'gpt-4.1-mini'
ENDPOINT = 'https://api.openai.com/v1/responses'
SECRET_FILE = Path('/var/run/rewear-backup/openai')

def enabled():
    if time.time()>=BACKUP_EXPIRES:
        return False
    try:
        return bool(os.environ.get('OPENAI_API_KEY','').strip()) or SECRET_FILE.is_file()
    except OSError:
        return False

def api_key():
    if time.time()>=BACKUP_EXPIRES:
        raise Problem('The live test has ended.',410)
    key=os.environ.get('OPENAI_API_KEY','').strip()
    if not key:
        try:
            key=SECRET_FILE.read_text().strip()
        except OSError:
            pass
    if not key:
        raise Problem('The live scan quota is unavailable. Please retry later.',429)
    return key

def to_schema(source):
    node = {'type': source['type'].lower()}
    if 'enum' in source:
        node['enum']=list(source['enum'])
    if 'items' in source:
        node['items']=to_schema(source['items'])
    if 'properties' in source:
        node['properties']={key:to_schema(value) for key,value in source['properties'].items()}
        node['required']=list(node['properties'])
        node['additionalProperties']=False
    if source.get('nullable'):
        node['type']=[node['type'],'null']
    return node

def quota_error(response):
    if response.status_code in (402,429):
        return True
    if response.status_code not in (400,403):
        return False
    try:
        issue=response.json()['error']
        reasons={record.get('reason') for record in issue.get('details',[]) if isinstance(record,dict)}
        return issue.get('status')=='RESOURCE_EXHAUSTED' or bool(reasons & {
            'BILLING_DISABLED','BILLING_NOT_ACTIVE','QUOTA_EXCEEDED','RATE_LIMIT_EXCEEDED',
            'PROJECT_BILLING_DISABLED','BILLING_ACCOUNT_DISABLED','CREDIT_EXHAUSTED'})
    except (TypeError,ValueError,KeyError,AttributeError):
        return False

def secondary(parts,shape=schema):
    key=api_key()
    content=[]
    for part in parts:
        if 'text' in part:
            content.append({'type':'input_text','text':part['text']})
        else:
            content.append({'type':'input_image','detail':'high',
                            'image_url':'data:image/jpeg;base64,'+part['inlineData']['data']})
    body={'model':MODEL,'store':False,'max_output_tokens':1200,
          'input':[{'role':'user','content':content}],
          'text':{'format':{'type':'json_schema','name':'garment','strict':True,'schema':to_schema(shape)}}}
    r=requests.post(ENDPOINT,json=body,headers={'Authorization':'Bearer '+key},
                    timeout=(4,25),allow_redirects=False)
    r.raise_for_status()
    response=r.json()
    if response.get('status')!='completed':
        raise Problem('Could not complete this scan. Try a clearer garment photo.',502)
    text=''.join(piece.get('text','') for item in response.get('output',[]) if item.get('type')=='message'
                 for piece in item.get('content',[]) if piece.get('type')=='output_text')
    return json.loads(text),'openai'

def analyze(parts, vertex_request, shape=schema, alternate_request=None):
    if time.time() >= EXPIRES:
        return secondary(parts,shape)
    r=vertex_request()
    # Capacity can be specific to Neon. Stay on Google while Flash-Lite has room.
    if r.status_code==429 and alternate_request is not None and time.time()<EXPIRES:
        r=alternate_request()
    if quota_error(r):
        return secondary(parts,shape)
    r.raise_for_status()
    payload=r.json()['candidates'][0]['content']['parts']
    text=''.join(p.get('text','') for p in payload if not p.get('thought'))
    return json.loads(text),'vertex'
