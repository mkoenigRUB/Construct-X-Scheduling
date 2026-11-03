import fitz
from pathlib import Path
files = [Path('attached_assets/Icons_und_Illustrationen_–_Markenportal_der_Ruhr-Universität_B_1793710734985.pdf'), Path('attached_assets/Logo_–_Markenportal_der_Ruhr-Universität_Bochum_1793710734985.pdf')]
out = Path('.agents/outputs/rub-brand')
for src in files:
    doc = fitz.open(src)
    stem = 'icons' if 'Icons' in src.name else 'logo'
    print(f'{stem}: pages={len(doc)}')
    chosen = sorted(set([0, 1, 2, len(doc)//2, len(doc)-1])) if len(doc) else []
    for idx in chosen:
        if idx >= 0:
            doc[idx].get_pixmap(matrix=fitz.Matrix(1.5, 1.5), alpha=False).save(out / f'{stem}-page-{idx+1:02d}.png')
