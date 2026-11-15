"""Offline ingestion of locally supplied, source-attributed PDFs, text and figure captions.

This is an *honest lexical baseline*, not yet BGE-M3/SigLIP multimodal embeddings.
Manifest format: data/research/manifest.json; see docs/RAG_INGESTION.md.
"""
from __future__ import annotations
import json
import re
import sqlite3
from pathlib import Path
from backend.config import BASE_DIR

DEFAULT_MANIFEST=BASE_DIR / 'data' / 'research' / 'manifest.json'
DEFAULT_INDEX=BASE_DIR / 'artifacts' / 'research.sqlite'

def _chunks(text: str, length: int = 1900, overlap: int = 150):
    text=' '.join(text.split())
    if not text: return []
    chunks=[]; start=0
    while start < len(text):
        end=min(len(text),start+length)
        if end < len(text):
            split=text.rfind('. ',start+length//2,end)
            if split > start: end=split+1
        chunks.append(text[start:end])
        if end==len(text): break
        start=max(start+1,end-overlap)
    return chunks

def _safe_local(base: Path, relative: str) -> Path:
    path=(base / relative).resolve()
    if not path.is_relative_to(base.resolve()): raise ValueError(f'Unsafe corpus path: {relative}')
    return path

def _read_pages(path: Path):
    suffix=path.suffix.lower()
    if suffix in ('.txt','.md'):
        yield 1,path.read_text(encoding='utf-8')
    elif suffix=='.pdf':
        try: import fitz
        except ImportError as exc: raise RuntimeError('Install pymupdf to ingest PDFs.') from exc
        with fitz.open(path) as pdf:
            for idx,page in enumerate(pdf): yield idx+1,page.get_text('text')
    else: raise ValueError('Only PDF, .txt, and .md files are supported')

def build_index(manifest: Path = DEFAULT_MANIFEST, target: Path = DEFAULT_INDEX) -> dict:
    manifest=Path(manifest).resolve(); target=Path(target).resolve()
    docs=json.loads(manifest.read_text(encoding='utf-8'))
    if not isinstance(docs,dict) or not isinstance(docs.get('documents',[]),list) or not isinstance(docs.get('figures',[]),list):
        raise ValueError('Manifest must contain documents[] and figures[] lists')
    target.parent.mkdir(parents=True,exist_ok=True)
    # Atomic replacement, so a partially indexed corpus is never exposed.
    temp=target.with_suffix('.building.sqlite')
    if temp.exists(): temp.unlink()
    conn=sqlite3.connect(temp)
    try:
        conn.execute('CREATE TABLE passages (id TEXT PRIMARY KEY, document_id TEXT NOT NULL, title TEXT NOT NULL, source_ref TEXT NOT NULL, page INTEGER, text TEXT NOT NULL, metadata TEXT NOT NULL)')
        conn.execute('CREATE TABLE figures (figure_id TEXT PRIMARY KEY, document_id TEXT NOT NULL, source_ref TEXT NOT NULL, page INTEGER, image_path TEXT NOT NULL, original_caption TEXT NOT NULL, metadata TEXT NOT NULL)')
        n=0
        for doc in docs.get('documents',[]):
            if not all(doc.get(k) for k in ('document_id','path','source_ref')):
                raise ValueError('Every document requires document_id, path and source_ref')
            src=_safe_local(manifest.parent,doc['path'])
            if not src.is_file(): raise FileNotFoundError(src)
            for page,content in _read_pages(src):
                for idx,chunk in enumerate(_chunks(content)):
                    conn.execute('INSERT INTO passages VALUES (?,?,?,?,?,?,?)',
                                 (f"{doc['document_id']}:{page}:{idx}",doc['document_id'],doc.get('title',doc['document_id']),doc['source_ref'],page,chunk,json.dumps(doc.get('metadata',{}))))
                    n+=1
        f=0
        for fig in docs.get('figures',[]):
            if not all(fig.get(k) for k in ('figure_id','document_id','source_ref','image_path','original_caption')):
                raise ValueError('Every figure needs id, document_id, source_ref, image_path and original_caption')
            src=_safe_local(manifest.parent,fig['image_path'])
            if not src.is_file(): raise FileNotFoundError(src)
            conn.execute('INSERT INTO figures VALUES (?,?,?,?,?,?,?)',
                         (fig['figure_id'],fig['document_id'],fig['source_ref'],fig.get('page'),fig['image_path'],fig['original_caption'],json.dumps(fig.get('metadata',{}))))
            f+=1
        conn.commit()
    finally: conn.close()
    temp.replace(target)
    return {'status':'ok','n_passages':n,'n_figures':f,'index_path':str(target)}

def _matches(data: dict, filters: dict | None) -> bool:
    if not filters: return True
    # Known metadata filters only; unknown keys fail closed, never silently ignored.
    known={'investigation_id','test_id','family','fuel_name','oxygen_location','gravity_g','x_o2','pressure_kpa'}
    if not set(filters).issubset(known): return False
    for key,value in filters.items():
        if key not in data: return False
        if isinstance(value,(float,int)) and isinstance(data[key],(float,int)):
            if abs(data[key]-value)>1e-6: return False
        elif str(data[key]).casefold()!=str(value).casefold(): return False
    return True

def search(query: str, *, kind: str='passages', limit: int=5, metadata_filters: dict | None = None, index_path: Path = DEFAULT_INDEX) -> list[dict]:
    if not Path(index_path).is_file(): return []
    qterms=set(re.findall(r'[a-z0-9]+',query.casefold()))
    if not qterms: return []
    if kind not in ('passages','figures'): raise ValueError('Unknown index kind')
    conn=sqlite3.connect(f'file:{Path(index_path).resolve()}?mode=ro',uri=True)
    conn.row_factory=sqlite3.Row
    try:
        rows=conn.execute(f'SELECT * FROM {kind}').fetchall()  # small-corpus fallback; not a production-scale vector search
    finally: conn.close()
    results=[]
    for row in rows:
        data=dict(row); meta=json.loads(data.pop('metadata') or '{}')
        if not _matches(meta,metadata_filters): continue
        s=(data.get('text') or data.get('original_caption') or '').casefold()
        terms=set(re.findall(r'[a-z0-9]+',s))
        overlap=len(qterms & terms)
        if not overlap: continue
        data['metadata']=meta; data['score']=overlap / max(1,len(qterms));data['source_id']=data['source_ref']
        data['is_mock']=False
        results.append(data)
    results.sort(key=lambda x:(-x['score'],str(x.get('page'))))
    return results[:max(1,min(limit,50))]

if __name__=='__main__':
    print(json.dumps(build_index(),indent=2))
