"""Supply SourceHanSansSC-Regular.otf and LXGWWenKai-Regular.ttf in the input directory. Requires fonttools and brotli."""
from pathlib import Path
import sys
from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1]
chars = set(range(32, 127))
for path in (root / 'src').rglob('*'):
    if path.suffix in {'.ts', '.json', '.vue', '.css'}:
        chars.update(map(ord, path.read_text(encoding='utf8')))
chars.update(map(ord, '，。！？、：；“”‘’《》…—（）【】「」～％＋－×÷'))
weight = 'Regular'
for kind, source in [('Kai', 'LXGWWenKai-Regular.ttf'), ('Sans', 'SourceHanSansSC-Regular.otf')]:
    if len(sys.argv) > 2 and kind != sys.argv[2]:
        continue
    font = TTFont(Path(sys.argv[1]) / source)
    missing = [chr(n) for n in chars if 0x4e00 <= n <= 0x9fff and n not in font.getBestCmap()]
    if missing:
        raise ValueError(f'Missing Chinese glyphs: {missing}')
    options = subset.Options()
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    worker = subset.Subsetter(options=options)
    worker.populate(unicodes=chars)
    worker.subset(font)
    # Use independent family names for modified fonts under the OFL.
    family = f'Ember {kind}'
    ps = f'Ember{kind}-{weight}'
    for record in font['name'].names:
        value = {1: family, 2: weight, 3: ps, 4: family + ' ' + weight, 6: ps}.get(record.nameID)
        if value:
            record.string = value.encode(record.getEncoding())
    if 'CFF ' in font:
        cff = font['CFF '].cff
        cff.fontNames[0] = ps
        top = cff.topDictIndex[0]
        top.FamilyName, top.FullName = family, family + ' ' + weight
        for i, fd in enumerate(top.FDArray):
            fd.FontName = f'{ps}-FD{i}'
    font.flavor = 'woff2'
    output = root / 'public' / 'fonts' / f'ember-{kind.lower()}.woff2'
    font.save(output)
    print(output.name, len(TTFont(output).getBestCmap()), output.stat().st_size)
