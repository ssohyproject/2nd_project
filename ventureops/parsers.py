from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from io import BytesIO

def parse(path, name):
    ext=Path(name).suffix.lower(); out=[]
    def add(text, location, **extra):
        if text.strip(): out.append(dict(quote=text.strip()[:12000],location=location,**extra))
    if ext in ('.txt','.md'):
        for i,line in enumerate(path.read_text(encoding='utf-8-sig').splitlines(),1): add(line,f'{i}행',line=i)
    elif ext=='.pdf':
        import pymupdf as fitz
        with fitz.open(path) as doc:
            if len(doc)>200: raise ValueError('PDF는 200쪽 이하로 나누어 등록하세요.')
            for i,page in enumerate(doc):
                for block in page.get_text('blocks'):
                    add(block[4],f'{i+1}페이지',page=i+1,bbox=list(block[:4]))
    elif ext in ('.docx','.hwpx','.xlsx'):
        with ZipFile(path) as z:
            if sum(i.file_size for i in z.infolist())>50*1024*1024: raise ValueError('압축 해제 크기가 50MB를 초과합니다.')
            if any(i.flag_bits & 1 for i in z.infolist()): raise ValueError('암호화 파일은 지원하지 않습니다.')
            if ext=='.docx':
                root=ET.fromstring(z.read('word/document.xml')); ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
                for i,p in enumerate(root.findall('.//w:p',ns),1): add(''.join(p.itertext()),f'본문 문단 {i}',paragraph=i)
            elif ext=='.hwpx':
                for name in sorted(z.namelist()):
                    if name.startswith('Contents/section') and name.endswith('.xml'):
                        root=ET.fromstring(z.read(name))
                        for i,p in enumerate([n for n in root.iter() if n.tag.endswith('}p')],1):
                            add(''.join(n.text or '' for n in p.iter() if n.tag.endswith('}t')),f'{name} 문단 {i}')
            else:
                import openpyxl
                book=openpyxl.load_workbook(path,read_only=True,data_only=False)
                for sheet in book:
                    for row in sheet:
                        for cell in row:
                            if cell.value is not None: add(str(cell.value),f'{sheet.title}!{cell.coordinate}'+(' (숨김 시트)' if sheet.sheet_state!='visible' else ''))
                book.close()
    else: raise ValueError('자동 파싱 미지원 형식입니다. 원본을 확인하고 TXT 또는 텍스트 PDF로 변환해 새 버전으로 등록하세요. HWP·이미지 OCR은 후속 PoC 대상입니다.')
    if not out: raise ValueError('텍스트를 찾지 못했습니다. 스캔·빈 파일은 원본 대조와 수동 입력이 필요합니다.')
    if len(out)>10000: raise ValueError('문서 구간이 10,000개를 초과합니다. 파일을 나누어 주세요.')
    return out
