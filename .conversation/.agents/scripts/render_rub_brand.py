import fitz
from pathlib import Path
src = Path('attached_assets/Farben_–_Markenportal_der_Ruhr-Universität_Bochum_1793710704127.pdf')
out = Path('.agents/outputs/rub-brand')
doc = fitz.open(src)
for idx in [0, 1, 2, 3, 8, 11, 12, 17, 18, 19, 20, 21]:
    if idx < len(doc):
        pix = doc[idx].get_pixmap(matrix=fitz.Matrix(1.5, 1.5), alpha=False)
        pix.save(out / f'page-{idx+1:02d}.png')
print(f'pages={len(doc)}; rendered={len(list(out.glob("*.png")))}')
