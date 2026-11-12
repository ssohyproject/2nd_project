from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from io import BytesIO

def parse(path, name):
    ext = Path(name).suffix.lower()
    out = []
    seq_counter = 0

    def add(text, location, **extra):
        nonlocal seq_counter
        clean = text.strip()
        if clean:
            seq_counter += 1
            out.append(dict(quote=clean[:12000], location=location, seq=seq_counter, **extra))

    if ext in ('.txt', '.md'):
        raw = path.read_text(encoding='utf-8-sig')
        # 문단 단위 그룹핑 (빈 줄 기준 또는 최대 10행 단위)
        lines = raw.splitlines()
        buf = []
        start_line = 1
        for i, line in enumerate(lines, 1):
            if not line.strip():
                if buf:
                    loc = f'{start_line}행' if start_line == i - 1 else f'{start_line}~{i-1}행'
                    add('\n'.join(buf), loc, line_start=start_line, line_end=i-1)
                    buf = []
                start_line = i + 1
            else:
                if not buf:
                    start_line = i
                buf.append(line)
                if len(buf) >= 15:  # 너무 길어지지 않게 분할
                    add('\n'.join(buf), f'{start_line}~{i}행', line_start=start_line, line_end=i)
                    buf = []
                    start_line = i + 1
        if buf:
            loc = f'{start_line}행' if start_line == len(lines) else f'{start_line}~{len(lines)}행'
            add('\n'.join(buf), loc, line_start=start_line, line_end=len(lines))

    elif ext == '.pdf':
        import pymupdf as fitz
        with fitz.open(path) as doc:
            if len(doc) > 200:
                raise ValueError('PDF는 200쪽 이하로 나누어 등록하세요.')
            for page_idx, page in enumerate(doc, 1):
                blocks = page.get_text('blocks')
                # Y축, X축 순으로 자연스러운 독해 순서 정렬
                blocks.sort(key=lambda b: (round(b[1], -1), b[0]))
                
                chunk_lines = []
                chunk_chars = 0
                first_bbox = None
                
                for b in blocks:
                    t = b[4].strip()
                    if not t:
                        continue
                    if not first_bbox:
                        first_bbox = list(b[:4])
                    
                    chunk_lines.append(t)
                    chunk_chars += len(t)
                    
                    # 문단 결합: 한 청크에 약 600~900자 수준으로 의미 있는 단락 형성
                    if chunk_chars >= 650:
                        combined = '\n\n'.join(chunk_lines)
                        add(combined, f'{page_idx}페이지', page=page_idx, bbox=first_bbox)
                        chunk_lines = []
                        chunk_chars = 0
                        first_bbox = None
                
                if chunk_lines:
                    combined = '\n\n'.join(chunk_lines)
                    add(combined, f'{page_idx}페이지', page=page_idx, bbox=first_bbox or [0, 0, 0, 0])

    elif ext in ('.docx', '.hwpx', '.xlsx'):
        with ZipFile(path) as z:
            if sum(i.file_size for i in z.infolist()) > 50 * 1024 * 1024:
                raise ValueError('압축 해제 크기가 50MB를 초과합니다.')
            if any(i.flag_bits & 1 for i in z.infolist()):
                raise ValueError('암호화 파일은 지원하지 않습니다.')

            if ext == '.docx':
                root = ET.fromstring(z.read('word/document.xml'))
                ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
                para_buf = []
                p_start = 1
                for i, p in enumerate(root.findall('.//w:p', ns), 1):
                    p_text = ''.join(p.itertext()).strip()
                    if p_text:
                        if not para_buf:
                            p_start = i
                        para_buf.append(p_text)
                        # 자연스러운 문단 흐름 형성 (650자 내외 또는 8개 단락 단위 결합)
                        if len('\n'.join(para_buf)) > 650 or len(para_buf) >= 8:
                            loc = f'문단 {p_start}' if p_start == i else f'문단 {p_start}~{i}'
                            add('\n'.join(para_buf), loc, paragraph_start=p_start, paragraph_end=i)
                            para_buf = []
                if para_buf:
                    loc = f'문단 {p_start}' if p_start == i else f'문단 {p_start}~{i}'
                    add('\n'.join(para_buf), loc, paragraph_start=p_start, paragraph_end=i)

            elif ext == '.hwpx':
                p_buf = []
                p_start = 1
                total_p = 0
                for sec_name in sorted(z.namelist()):
                    if sec_name.startswith('Contents/section') and sec_name.endswith('.xml'):
                        root = ET.fromstring(z.read(sec_name))
                        for p in [n for n in root.iter() if n.tag.endswith('}p')]:
                            total_p += 1
                            text = ''.join(n.text or '' for n in p.iter() if n.tag.endswith('}t')).strip()
                            if text:
                                if not p_buf:
                                    p_start = total_p
                                p_buf.append(text)
                                if len('\n'.join(p_buf)) > 650 or len(p_buf) >= 8:
                                    loc = f'본문 문단 {p_start}' if p_start == total_p else f'본문 문단 {p_start}~{total_p}'
                                    add('\n'.join(p_buf), loc, paragraph=p_start)
                                    p_buf = []
                if p_buf:
                    loc = f'본문 문단 {p_start}' if p_start == total_p else f'본문 문단 {p_start}~{total_p}'
                    add('\n'.join(p_buf), loc, paragraph=p_start)

            else:
                import openpyxl
                book = openpyxl.load_workbook(path, read_only=True, data_only=False)
                for sheet in book:
                    hidden = ' (숨김)' if sheet.sheet_state != 'visible' else ''
                    for r_idx, row in enumerate(sheet.iter_rows(values_only=True), 1):
                        row_vals = [str(v).strip() for v in row if v is not None and str(v).strip()]
                        if row_vals:
                            row_text = ' | '.join(row_vals)
                            add(row_text, f'{sheet.title}!행 {r_idx}{hidden}', sheet=sheet.title, row=r_idx)
                book.close()

    else:
        raise ValueError('자동 파싱 미지원 형식입니다. 원본을 확인하고 TXT 또는 텍스트 PDF로 변환해 새 버전으로 등록하세요. HWP·이미지 OCR은 후속 PoC 대상입니다.')

    if not out:
        raise ValueError('텍스트를 찾지 못했습니다. 스캔·빈 파일은 원본 대조와 수동 입력이 필요합니다.')
    if len(out) > 10000:
        raise ValueError('문서 구간이 10,000개를 초과합니다. 파일을 나누어 주세요.')
    return out
