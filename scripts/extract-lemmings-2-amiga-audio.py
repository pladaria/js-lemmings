#!/usr/bin/env python3
"""Extract only music/PCM data from the verified original Amiga disks; preserve sources."""
from pathlib import Path
import hashlib
import json
import struct
import sys
sys.dont_write_bytecode = True
from lemmings2_amiga_resources import Disk, unpack

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'amiga/lemmings-2'
OUTPUT=ROOT/'assets/lemmings-2/audio'
HASHES=[
 '0a634a5a8b36206a6478fda5218653acf6523e534372c670c56f78b607163508',
 '2c7bd93ed2c1bad612e83c5e2c749861419673139b32d1d7b2e2013c6e0007a0',
 'de1a9ef4aef4e46b5dd5f9899aaa84d0f6a9f00b72da1b9bafc0c724afcb917b',
]
TRIBES=['classic','beach','cavelem','circus','egyptian','highland','medieval','outdoor',
        'polar','shadow','space','sports']
disks={}
for path in SOURCE.glob('*.adf'):
 digest=hashlib.sha256(path.read_bytes()).hexdigest()
 if digest in HASHES:disks[HASHES.index(digest)]={str(p).lower():b for p,b in Disk(path).entries()}
assert len(disks)==3,'Missing original three-disk Amiga set (source SHA-256 mismatch)'
OUTPUT.mkdir(parents=True,exist_ok=True)
manifest=[]
def save(disk,source,name):
 packed=disks[disk][source];data=unpack(packed)
 (OUTPUT/name).write_bytes(data)
 manifest.append(dict(file=name,source=source,disk=disk+1,sourceSha256=HASHES[disk],
                      sha256=hashlib.sha256(data).hexdigest(),bytes=len(data)))
for name in TRIBES:save(2,name+'/tune',name+'.med')
save(1,'maintune','main.med');save(0,'endtune','ending.med')
for disk,source,name in [(1,'soundfx/l2basicfx','basic.8svx'),
                         (1,'soundfx/l2extendedfx','extended.8svx'),
                         (2,'l2extendedfx2','awards.8svx')]:save(disk,source,name)
(OUTPUT/'sources.json').write_text(json.dumps(manifest,indent=4)+'\n')
# These are original numeric data tables, never executable instructions or relocated pointers.
exe=unpack(disks[1]['lemmings2'])
assert hashlib.sha256(exe).hexdigest()=='a849dd49a3b059e45617480979733dc7a1f4832e477d9f7304e182d978b2d31a'
assert exe[40:44]==struct.pack('>I',312484//4)
def table(address,count):return list(struct.unpack_from('>'+str(count)+'H',exe,address-0x10000+44))
data=dict(musicPeriods=table(0x25cc0,63),legacyTempos=table(0x259da,10),
          effectPeriods=table(0x24432,39),effectNotes=list(exe[0x48690-0x10000+44:0x48690-0x10000+44+58]))
path=ROOT/'src/games/lemmings-2/audio-data.generated.mjs'
path.write_text('// Original Amiga numeric audio tables; regenerate with the audio extraction script.\n'
                +'export default '+json.dumps(data,indent=4)+';\n')
print('Extracted',len(manifest),'audio data files; original ADF files unchanged')
