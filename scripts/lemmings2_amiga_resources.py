#!/usr/bin/env python3
"""Read-only, bounded OFS extraction of the supplied Amiga disks, with source hashes."""
import hashlib
import json
from pathlib import Path
import struct


def digest(data):
    return hashlib.sha256(data).hexdigest()

class Disk:
    def __init__(self, path):
        self.path = path
        self.data = path.read_bytes()
        assert len(self.data)==901120 and self.data[:4]==b'DOS\0',path.name
        self.seen=set()
        self.records=[]
    def block(self, number):
        assert 0<number<1760,(self.path.name,number)
        data=self.data[number*512:(number+1)*512]
        assert sum(struct.unpack('>128I',data))&0xffffffff==0,(self.path.name,number,'checksum')
        return data
    def entries(self, number=880, parent=Path()):
        while number:
            assert number not in self.seen,(self.path.name,number,'cycle')
            self.seen.add(number)
            b=self.block(number)
            u=lambda off:struct.unpack_from('>I',b,off)[0]
            assert u(0)==2,(number,'header type')
            kind=struct.unpack_from('>i',b,508)[0]
            name=b[433:433+b[432]].decode('latin1')
            assert '/'not in name and name not in ('.','..')
            relative=parent/name if number!=880 else parent
            if kind in (1,2):
                for off in range(24,312,4):
                    if u(off):yield from self.entries(u(off),relative)
            else:
                assert kind==-3,(relative,kind)
                content=bytearray();sectors=[];data_sector=u(16)
                while data_sector:
                    assert data_sector not in sectors,(relative,'data cycle')
                    sectors.append(data_sector)
                    d=self.block(data_sector)
                    words=struct.unpack_from('>6I',d)
                    assert words[:3]==(8,number,len(sectors)),(relative,data_sector,'OFS header')
                    assert words[3]<=488
                    content.extend(d[24:24+words[3]])
                    data_sector=words[4]
                assert len(content)==u(324),(relative,len(content),u(324))
                self.records.append(dict(path=str(relative),header=number,size=len(content),
                                         sha256=digest(content),dataSectors=sectors))
                yield relative,bytes(content)
            number=u(496)


"""Bounded RNC method-1 reader; format reference: ScummVM common/compression/rnc_deco.cpp.

This independent Python analysis reader uses canonical Huffman codes and verifies both CRCs.
This decoder is used offline; the browser reads expanded music and PCM resources.
"""
import struct

def crc16(data):
    crc=0
    for byte in data:
        crc^=byte
        for _ in range(8):crc=(crc>>1)^(0xa001 if crc&1 else 0)
    return crc

class Bits:
    def __init__(self,data):
        self.data=data
        self.position=0
        self.count=0
        self.low=self.word(0)
        self.high=0
        self.read(2)
    def word(self,position):
        return int.from_bytes(self.data[position:position+2],'little')
    def read(self,amount):
        value=self.low&((1<<amount)-1)
        low,high,count=self.low,self.high,self.count
        if count-amount<0:
            low=(low>>count)|((high<<(16-count))&65535)
            high>>=count
            self.position+=2
            high=self.word(self.position)
            amount-=count
            count=16
        self.low=(low>>amount)|((high<<(16-amount))&65535)
        self.high=high>>amount
        self.count=count-amount
        return value
    def literals(self,length):
        if not length:return b''
        end=self.position+length
        assert end<=len(self.data),'RNC literals out of bounds'
        output=self.data[self.position:end]
        self.position=end
        a,b=self.word(end),self.word(end+2)
        self.low=(self.low&((1<<self.count)-1))|((a<<self.count)&65535)
        self.high=((a>>(16-self.count))|(b<<self.count))&65535
        return output
    def table(self):
        n=self.read(5)
        assert 0<n<=16,('RNC Huffman count',n)
        lengths=[self.read(4) for _ in range(n)]
        table=[];code=0
        for length in range(1,17):
            for symbol,size in enumerate(lengths):
                if size!=length:continue
                canonical=code>>(16-length)
                reverse=int(f'{canonical:0{length}b}'[::-1],2)
                table.append((length,reverse,symbol))
                code+=1<<(16-length)
        return table
    def value(self,table):
        for length,code,symbol in table:
            if self.low&((1<<length)-1)==code:
                self.read(length)
                return symbol if symbol<2 else (1<<(symbol-1))|self.read(symbol-1)
        raise ValueError('Invalid RNC Huffman code')

def unpack(data):
    if data[:3]!=b'RNC':return data
    assert data[3]==1,('RNC method',data[3])
    size,packed,rawcrc,packcrc=struct.unpack_from('>IIHH',data,4)
    assert 18+packed==len(data),(len(data),packed)
    assert crc16(data[18:])==packcrc,'RNC packed CRC'
    bits=Bits(data[18:]);out=bytearray()
    for _ in range(data[17]):
        raw,pos,length=bits.table(),bits.table(),bits.table()
        count=bits.read(16)
        assert count>0
        for index in range(count):
            out.extend(bits.literals(bits.value(raw)))
            if index+1<count:
                offset=bits.value(pos)+1
                amount=bits.value(length)+2
                assert offset<=len(out) and len(out)+amount<=size
                for _ in range(amount):out.append(out[-offset])
    assert len(out)==size,(len(out),size)
    assert crc16(out)==rawcrc,'RNC unpacked CRC'
    return bytes(out)
