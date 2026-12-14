# 4163: skriver src/entropi2/kostplan/foedevarer/naeringsdata.data.mjs fra den officielle Frida 5.5-fil.
# Kun standardbiblioteket. Brug:
#   node scripts/kostplan/naeringsdata-ids.mjs > ids.json
#   python -I scripts/kostplan/naeringsdata-fra-frida.py Frida_5.5_Dataset.xlsx ids.json <ud.mjs>
# Filen hentes fra https://ndownloader.figshare.com/files/60901603 (DOI 10.11583/DTU.29500682.v8, CC BY 4.0).
import hashlib, json, re, sys, zipfile
import xml.etree.ElementTree as ET

SHA256 = '6b1952a35df3c0d4d7b2699ae0a3e377add42b231108309329b40256ef600e5e'
M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
# Frida ParameterID -> appens nøgle. Makroerne er de samme parametre som frida55.data.mjs.
PARAMETRE = {
    '359': 'energyKcal', '317': 'proteinG', '318': 'carbohydrateG', '141': 'fatG', '168': 'fibreG',
    '327': 'saltG', '162': 'ironMg', '108': 'calciumMg', '184': 'magnesiumMg', '274': 'zincMg',
    '165': 'potassiumMg', '201': 'sodiumMg', '163': 'iodineUg', '230': 'seleniumUg',
    '12': 'vitaminAUg', '126': 'vitaminDUg', '38': 'vitaminB12Ug', '143': 'folateUg', '47': 'vitaminCMg',
}


def rows(z, strings, target):
    for row in ET.fromstring(z.read(target)).iter(M + 'row'):
        out = {}
        for c in row.findall(M + 'c'):
            col = re.match(r'[A-Z]+', c.get('r')).group()
            v, t = c.find(M + 'v'), c.get('t')
            if t == 'inlineStr':
                out[col] = ''.join(x.text or '' for x in c.iter(M + 't'))
            elif v is not None:
                out[col] = strings[int(v.text)] if t == 's' else v.text
        yield out


def main(xlsx, ids_path, ud):
    data = open(xlsx, 'rb').read()
    if hashlib.sha256(data).hexdigest() != SHA256:
        sys.exit('Frida-filen har ikke den forventede SHA-256')
    z = zipfile.ZipFile(xlsx)
    strings = [''.join(t.text or '' for t in si.iter(M + 't'))
               for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall(M + 'si')]
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    sheets = {s.get('name'): 'xl/' + rels[s.get(R)].lstrip('/').replace('xl/', '')
              for s in ET.fromstring(z.read('xl/workbook.xml')).find(M + 'sheets')}
    table = list(rows(z, strings, sheets['Data_Table']))
    cols = {c: PARAMETRE[p] for c, p in table[3].items() if p in PARAMETRE}
    if len(cols) != len(PARAMETRE):
        sys.exit('Frida-filen mangler en parameter')
    ids = set(json.load(open(ids_path, encoding='utf-8')))
    found = {}
    for row in table[4:]:
        if row.get('C') and int(row['C']) in ids:
            values = {}
            for c, key in sorted(cols.items(), key=lambda kv: list(PARAMETRE.values()).index(kv[1])):
                v = row.get(c)
                values[key] = None if v in (None, '', 'NULL') else float('%.4g' % float(v))
            found[int(row['C'])] = {'name': row['A'], 'values': values}
    missing = sorted(ids - set(found))
    if missing:
        sys.exit('FoodID findes ikke i Frida: %s' % missing)
    body = ',\n'.join('  %d: %s' % (i, json.dumps(found[i], ensure_ascii=False, separators=(',', ':')))
                      for i in sorted(found))
    with open(ud, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// Genereret af scripts/kostplan/naeringsdata-fra-frida.py fra den officielle Frida 5.5-fil\n'
                '// (SHA-256 %s). Pr. 100 g spiselig del. null er ukendt i Frida, aldrig 0.\n'
                '// A-vitamin er retinolækvivalenter (RE). Kilde og licens: plan/4163/KILDE.md.\n'
                'export const FRIDA_NAERING = Object.freeze({\n%s,\n})\n' % (SHA256, body))
    print(len(found), 'fødevarer skrevet')


if __name__ == '__main__':
    main(*sys.argv[1:4])
