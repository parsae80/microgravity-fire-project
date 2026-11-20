"""Offline ingestion of local research documents (Markdown, text, PDF) and figure captions.

This is an *honest lexical baseline*, not yet BGE-M3/SigLIP multimodal embeddings.

Every .md/.txt/.pdf file under data/research/ and data/nasa_psi/documents/ (NASA PSI PDFs, page text and
metadata, one folder per PSI ID) is indexed automatically. Markdown files are
split into one passage per heading section, so a single file can hold many topics. A manifest
(data/research/manifest.json) is optional: use it to add figures or to override a document's
title, source or metadata. See backend/docs/RAG_INGESTION.md for the Markdown format.
"""
from __future__ import annotations
import json
import math
import re
import sqlite3
from pathlib import Path
from backend.config import BASE_DIR
from backend.data.registry import psi_source_links

CORPUS_DIR=BASE_DIR / 'data' / 'research'
DEFAULT_MANIFEST=CORPUS_DIR / 'manifest.json'
DEFAULT_INDEX=BASE_DIR / 'artifacts' / 'research.sqlite'
# Extra document folders indexed with the default corpus, keyed by the prefix used in their indexed paths.
EXTRA_CORPUS_DIRS={'nasa_psi/documents': BASE_DIR / 'data' / 'nasa_psi' / 'documents'}

SUPPORTED_SUFFIXES=('.md','.txt','.pdf')
# Files that describe the corpus rather than belong to it.
SKIPPED_NAMES={'readme.md','manifest.json'}
# Metadata keys the search accepts as filters. Unknown filter keys fail closed.
FILTER_KEYS={'investigation_id','test_id','family','fuel_name','oxygen_location','gravity_g','x_o2',
             'pressure_kpa','status','kind','facility','document_id'}

_STOPWORDS={'a','an','and','are','as','at','be','by','do','does','for','from','how','in','is','it','its',
            'of','on','or','that','the','this','to','was','what','when','where','which','who','why',
            'with','about','can','there','their','these','those','into','than','then','them'}
_SUFFIXES=('ments','ment','ations','ation','ions','ion','ants','ant','ings','ing','ers','er','es','ed','s')


def _stem(word: str) -> str:
    """Crude suffix stripping so 'suppression' and 'suppressants' match each other."""
    for suffix in _SUFFIXES:
        if word.endswith(suffix) and len(word)-len(suffix)>=4:
            return word[:-len(suffix)]
    return word


def _tokens(text: str) -> list[str]:
    return [_stem(w) for w in re.findall(r'[a-z0-9]+',text.casefold()) if w not in _STOPWORDS]


def _terms(text: str) -> set[str]:
    return set(_tokens(text))


def _chunks(text: str, length: int = 800, overlap: int = 100):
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


_FRONT_MATTER=re.compile(r'\A---\s*\n(.*?)\n---\s*\n',re.S)
_HEADING=re.compile(r'^(#{1,6})\s+(.+?)\s*#*\s*$')
_META_COMMENT=re.compile(r'^\s*<!--\s*(.*?)\s*-->\s*$')


def _parse_pairs(text: str, sep: str) -> dict[str,str]:
    pairs={}
    for part in text.split(sep):
        if ':' in part:
            key,value=part.split(':',1)
            key=key.strip(); value=value.strip().strip('"\'')
            if key and value: pairs[key]=value
    return pairs


def _markdown_sections(text: str):
    """Yield (front_matter, [(heading_path, section_metadata, body)]) for a Markdown file.

    Front matter is simple `key: value` lines between `---` fences. A line such as
    `<!-- investigation_id: FLEX | status: archived -->` directly under a heading attaches
    metadata to that section and to its subsections.
    """
    front={}
    match=_FRONT_MATTER.match(text)
    if match:
        front=_parse_pairs(match.group(1),'\n')
        text=text[match.end():]
    sections=[]; stack=[]  # stack of (level, title, metadata)
    body=[]; current_meta={}

    def flush():
        content='\n'.join(body).strip()
        if content:
            sections.append((' > '.join(t for _,t,_ in stack),dict(current_meta),content))
        body.clear()

    in_code=False
    for line in text.splitlines():
        if line.strip().startswith('```'): in_code=not in_code
        heading=None if in_code else _HEADING.match(line)
        if heading:
            flush()
            level=len(heading.group(1))
            while stack and stack[-1][0]>=level: stack.pop()
            stack.append((level,heading.group(2).strip(),{}))
            current_meta={k:v for _,_,m in stack for k,v in m.items()}
            continue
        comment=None if in_code else _META_COMMENT.match(line)
        if comment:
            meta=_parse_pairs(comment.group(1),'|')
            if stack: stack[-1][2].update(meta)
            current_meta.update(meta)
            continue
        body.append(line)
    flush()
    return front,sections


def _passages(path: Path):
    """Yield (section, page, text, section_metadata, front_matter) for one corpus file."""
    suffix=path.suffix.lower()
    if suffix=='.md':
        front,sections=_markdown_sections(path.read_text(encoding='utf-8'))
        for heading_path,meta,body in sections:
            for chunk in _chunks(body):
                # The heading path is part of the text so lexical search can match section titles.
                yield heading_path or None,None,(f'{heading_path}\n\n{chunk}' if heading_path else chunk),meta,front
    elif suffix=='.txt':
        for chunk in _chunks(path.read_text(encoding='utf-8')):
            yield None,None,chunk,{},{}
    elif suffix=='.pdf':
        try: import pymupdf
        except ImportError as exc: raise RuntimeError('Install pymupdf to ingest PDFs.') from exc
        with pymupdf.open(path) as pdf:
            for idx,page in enumerate(pdf):
                for chunk in _chunks(page.get_text('text')):
                    yield f'page {idx+1}',idx+1,chunk,{},{}
    else: raise ValueError('Only PDF, .txt, and .md files are supported')


def _discover(corpus_dir: Path) -> list[Path]:
    if not corpus_dir.is_dir(): return []
    return sorted(p for p in corpus_dir.rglob('*')
                  if p.is_file() and p.suffix.lower() in SUPPORTED_SUFFIXES
                  and p.name.lower() not in SKIPPED_NAMES
                  # Raw PSI ISA-Tab metadata is indexed through its generated Markdown page instead.
                  and not re.fullmatch(r'.*_i_investigation\.txt|s_psi-\d+\.txt', p.name.lower())
                  and not any(part.startswith(('.','_')) for part in p.relative_to(corpus_dir).parts))


def _discover_all(corpus_dir: Path) -> dict[Path, str]:
    """Every indexable file mapped to its indexed path. The default corpus also includes EXTRA_CORPUS_DIRS,
    whose files are indexed as '<prefix>/<path inside that folder>'."""
    found={p: p.relative_to(corpus_dir).as_posix() for p in _discover(corpus_dir)}
    if corpus_dir.resolve()==CORPUS_DIR.resolve():
        for prefix,folder in EXTRA_CORPUS_DIRS.items():
            found.update({p: f'{prefix}/{p.relative_to(folder).as_posix()}' for p in _discover(folder)})
    return found


def _load_manifest(manifest: Path) -> dict:
    if not manifest.is_file(): return {'documents':[],'figures':[]}
    docs=json.loads(manifest.read_text(encoding='utf-8'))
    if not isinstance(docs,dict) or not isinstance(docs.get('documents',[]),list) or not isinstance(docs.get('figures',[]),list):
        raise ValueError('Manifest must contain documents[] and figures[] lists')
    return docs


def build_index(manifest: Path = DEFAULT_MANIFEST, target: Path = DEFAULT_INDEX, corpus_dir: Path | None = None) -> dict:
    manifest=Path(manifest).resolve(); target=Path(target).resolve()
    corpus_dir=Path(corpus_dir).resolve() if corpus_dir else manifest.parent
    docs=_load_manifest(manifest)
    by_path={}
    for doc in docs.get('documents',[]):
        if not all(doc.get(k) for k in ('document_id','path')):
            raise ValueError('Every manifest document requires document_id and path')
        by_path[_safe_local(corpus_dir,doc['path'])]=doc
    discovered=_discover_all(corpus_dir)
    files=sorted(set(discovered) | set(by_path))
    def relative(path: Path) -> str:
        return discovered.get(path) or path.relative_to(corpus_dir).as_posix()
    # Answers cite the source file by name; fall back to the indexed path if two files share a name.
    names=[f.name for f in files]
    def source_file(path: Path) -> str:
        return path.name if names.count(path.name)==1 else relative(path)
    target.parent.mkdir(parents=True,exist_ok=True)
    # Atomic replacement, so a partially indexed corpus is never exposed.
    temp=target.with_suffix('.building.sqlite')
    if temp.exists(): temp.unlink()
    conn=sqlite3.connect(temp)
    try:
        conn.execute('CREATE TABLE passages (id TEXT PRIMARY KEY, document_id TEXT NOT NULL, title TEXT NOT NULL, source_ref TEXT NOT NULL, source_file TEXT NOT NULL, url TEXT, section TEXT, page INTEGER, text TEXT NOT NULL, metadata TEXT NOT NULL)')
        conn.execute('CREATE TABLE files (path TEXT PRIMARY KEY)')
        conn.execute('CREATE TABLE figures (figure_id TEXT PRIMARY KEY, document_id TEXT NOT NULL, source_ref TEXT NOT NULL, page INTEGER, image_path TEXT NOT NULL, original_caption TEXT NOT NULL, metadata TEXT NOT NULL)')
        n=0; seen_ids=set()
        for src in files:
            if not src.is_file(): raise FileNotFoundError(src)
            entry=by_path.get(src,{})
            rel=relative(src)
            conn.execute('INSERT INTO files VALUES (?)',(rel,))
            idx=0
            for section,page,text,section_meta,front in _passages(src):
                if idx==0:
                    doc_id=entry.get('document_id') or front.get('document_id') or src.stem
                    if doc_id in seen_ids: raise ValueError(f'Duplicate document_id {doc_id!r} ({rel})')
                    seen_ids.add(doc_id)
                    title=entry.get('title') or front.get('title') or doc_id
                    source_ref=entry.get('source_ref') or front.get('source') or rel
                    url=entry.get('url') or front.get('url')
                    doc_meta={k:v for k,v in front.items() if k not in ('title','document_id','source','url')}
                    doc_meta.update(entry.get('metadata',{}))
                    psi_match=re.match(r'(PSI-\d+)',src.name,re.I)
                    if psi_match:
                        psi_id=psi_match.group(1).upper()
                        links=psi_source_links(psi_id)
                        url=url or links.get('url')
                        doc_meta.setdefault('psi_id',psi_id)
                        doc_meta.setdefault('psi_record_url',links.get('psi_record_url',''))
                        if links.get('doi'):
                            doc_meta.setdefault('doi',links['doi'])
                    doc_meta.setdefault('source_file',src.name)
                meta={**doc_meta,**section_meta,'document_id':doc_id}
                conn.execute('INSERT INTO passages VALUES (?,?,?,?,?,?,?,?,?,?)',
                             (f'{doc_id}:{idx}',doc_id,title,source_ref,source_file(src),url,section,page,text,json.dumps(meta)))
                idx+=1; n+=1
        f=0
        for fig in docs.get('figures',[]):
            if not all(fig.get(k) for k in ('figure_id','document_id','source_ref','image_path','original_caption')):
                raise ValueError('Every figure needs id, document_id, source_ref, image_path and original_caption')
            src=_safe_local(corpus_dir,fig['image_path'])
            if not src.is_file(): raise FileNotFoundError(src)
            conn.execute('INSERT INTO figures VALUES (?,?,?,?,?,?,?)',
                         (fig['figure_id'],fig['document_id'],fig['source_ref'],fig.get('page'),fig['image_path'],fig['original_caption'],json.dumps(fig.get('metadata',{}))))
            f+=1
        conn.commit()
    finally: conn.close()
    temp.replace(target)
    return {'status':'ok','n_documents':len(seen_ids),'n_passages':n,'n_figures':f,'index_path':str(target)}


def index_is_stale(manifest: Path = DEFAULT_MANIFEST, target: Path = DEFAULT_INDEX, corpus_dir: Path | None = None) -> bool:
    """True when the index is missing or older than any corpus file, or a file was removed."""
    target=Path(target); manifest=Path(manifest)
    corpus_dir=Path(corpus_dir) if corpus_dir else manifest.parent
    discovered=_discover_all(corpus_dir)
    if not target.is_file(): return bool(discovered) or manifest.is_file()
    built=target.stat().st_mtime
    sources=list(discovered) + ([manifest] if manifest.is_file() else [])
    if any(p.stat().st_mtime>built for p in sources): return True
    # A deleted or renamed file does not change any mtime; compare the indexed file list instead.
    try:
        conn=sqlite3.connect(f'file:{target.resolve()}?mode=ro',uri=True)
        try: indexed={row[0] for row in conn.execute('SELECT path FROM files')}
        finally: conn.close()
    except sqlite3.Error:
        return True
    expected=set(discovered.values())
    try: listed={_safe_local(corpus_dir,d['path']) for d in _load_manifest(manifest).get('documents',[]) if d.get('path')}
    except (ValueError,OSError): return True
    expected|={p.relative_to(corpus_dir.resolve()).as_posix() for p in listed}
    return indexed!=expected


def ensure_index(manifest: Path = DEFAULT_MANIFEST, target: Path = DEFAULT_INDEX, corpus_dir: Path | None = None) -> dict | None:
    """Rebuild the index when the corpus changed. Returns the build summary, or None if current."""
    if index_is_stale(manifest,target,corpus_dir):
        return build_index(manifest,target,corpus_dir)
    return None


def _matches(data: dict, filters: dict | None) -> bool:
    if not filters: return True
    if not set(filters).issubset(FILTER_KEYS): return False
    for key,value in filters.items():
        if key not in data: return False
        if isinstance(value,(float,int)) and isinstance(data[key],(float,int)):
            if abs(data[key]-value)>1e-6: return False
        elif str(data[key]).casefold()!=str(value).casefold(): return False
    return True


# BM25 parameters: K1 limits how much repeating a word helps; B controls length normalization.
BM25_K1=1.5
BM25_B=0.75
_cache: dict[tuple, tuple] = {}


def _load(index_path: Path, kind: str):
    """Rows plus BM25 statistics for one table, cached until the index file changes."""
    path=Path(index_path).resolve(); stat=path.stat()
    key=(str(path),stat.st_mtime_ns,stat.st_size,kind)
    if key not in _cache:
        conn=sqlite3.connect(f'file:{path}?mode=ro',uri=True)
        conn.row_factory=sqlite3.Row
        try:
            rows=[dict(r) for r in conn.execute(f'SELECT * FROM {kind}').fetchall()]  # small-corpus search, not a vector index
        finally: conn.close()
        counts=[]; df={}
        for row in rows:
            tf={}
            for tok in _tokens(row.get('text') or row.get('original_caption') or ''):
                tf[tok]=tf.get(tok,0)+1
            counts.append((tf,sum(tf.values())))
            for tok in tf: df[tok]=df.get(tok,0)+1
        avg_len=sum(n for _,n in counts)/max(1,len(counts))
        _cache.clear()  # keep only the current index in memory
        _cache[key]=(rows,counts,df,avg_len)
    return _cache[key]


def search(query: str, *, kind: str='passages', limit: int=5, metadata_filters: dict | None = None, index_path: Path = DEFAULT_INDEX) -> list[dict]:
    """Top-k BM25 keyword search: rare query words weigh more than common ones, and long
    passages are length-normalized so they do not win just by repeating words."""
    if not Path(index_path).is_file(): return []
    qterms=_terms(query)
    if not qterms: return []
    if kind not in ('passages','figures'): raise ValueError('Unknown index kind')
    rows,counts,df,avg_len=_load(Path(index_path),kind)
    n_docs=len(rows)
    idf={t:math.log(1+(n_docs-df.get(t,0)+0.5)/(df.get(t,0)+0.5)) for t in qterms}
    results=[]
    for row,(tf,length) in zip(rows,counts):
        matched=[t for t in qterms if t in tf]
        if not matched: continue
        meta=json.loads(row.get('metadata') or '{}')
        if not _matches(meta,metadata_filters): continue
        norm=BM25_K1*(1-BM25_B+BM25_B*length/max(avg_len,1e-9))
        score=sum(idf[t]*tf[t]*(BM25_K1+1)/(tf[t]+norm) for t in matched)
        data={k:v for k,v in row.items() if k!='metadata'}
        data['metadata']=meta; data['score']=round(score,4)
        # Answers cite the source file name; section/page are kept for later, finer citations.
        data['source_id']=data.get('source_file') or data['document_id']
        data['is_mock']=False
        results.append(data)
    results.sort(key=lambda x:(-x['score'],str(x.get('page'))))
    return results[:max(1,min(limit,50))]

if __name__=='__main__':
    print(json.dumps(build_index(),indent=2))
