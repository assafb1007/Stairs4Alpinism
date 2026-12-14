"""STEP28 v0.6.9.51 numeric FIT packing decoder (S24/S25/S28).
Canonical FIT parser v1.1.0 is used unchanged for native session/record statistics.
The additional pass reads developer fields which the canonical parser skips.
No inference from old field IDs or legacy exports. No bit reinterpretation.
"""
import argparse
import json
import math
import re
import struct
from pathlib import Path
from collections import Counter
import fit_parser

VERSION = 'S33'


def integer_float(v, max_value=0xFFFFFF):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        raise ValueError('Missing/nonfinite packed value')
    n = int(round(v))
    if v != n or not 0 <= n <= max_value:
        raise ValueError(f'Invalid packed integer: {v!r}')
    return n


def unpack_fields(values, schema='S25'):
    if len(values)!=6: raise ValueError('Expected six packed channels')
    status, errors, result = {}, {}, {}
    def decoded(name, v, limit, missing, overflow=None, scale=1, offset=0):
        if 0 <= v <= limit:
            status[name]='valid'
            return v/scale+offset if scale!=1 or offset else v
        status[name]=('missing_or_out_of_range' if missing==overflow else 'unavailable') if v==missing else ('out_of_range' if v==overflow else 'reserved_code')
        return None
    groups=[['logMoveState','uiBattery','uiRemainSec'],['logRegSlope','uiRemainAlt'],['logOptPace','logLivePace'],['logEfficiency'],['logPredRawSlope','logPredFilteredSlope'] if schema in ('S25','S28') else [],['logUiMoveState'] if schema=='S28' else []]
    for i,v in enumerate(values):
        try:
            a=integer_float(v)
            if a >> [23,23,24,14,22 if schema in ('S25','S28') else 0,2 if schema=='S28' else 0][i]: raise ValueError('Reserved bits nonzero')
        except ValueError as exc:
            errors[str(i+1)]= 'missing_float' if v is None else str(exc)
            for k in groups[i]: result[k]=None;status[k]=errors[str(i+1)]
            continue
        if i==0:
            result['logMoveState']=decoded('logMoveState',a&3,2,3)
            result['uiBattery']=decoded('uiBattery',(a>>2)&127,100,127,126)
            result['uiRemainSec']=decoded('uiRemainSec',(a>>9)&16383,10800,16383,16382)
        elif i==1:
            result['logRegSlope']=decoded('logRegSlope',a&2047,2000,2047,2046,10,-100)
            result['uiRemainAlt']=decoded('uiRemainAlt',(a>>11)&4095,3000,4095,4094)
        elif i==2:
            result['logOptPace']=decoded('logOptPace',a&4095,4094,4095,4095)
            result['logLivePace']=decoded('logLivePace',(a>>12)&4095,4094,4095,4095)
        elif i==3: result['logEfficiency']=decoded('logEfficiency',a&16383,10000,16383,16382,100)
        elif i==4 and schema in ('S25','S28'):
            result['logPredRawSlope']=decoded('logPredRawSlope',a&2047,2000,2047,2046,10,-100)
            result['logPredFilteredSlope']=decoded('logPredFilteredSlope',(a>>11)&2047,2000,2047,2046,10,-100)
        elif i==5 and schema=='S28':
            result['logUiMoveState']=decoded('logUiMoveState',a&3,2,3)
    if schema=='S28':
        ui=result.get('logUiMoveState');result['ui_movement']=['LEVEL','ASC','DESC'][ui] if ui is not None else None
    state=result.get('logMoveState');result['movement']=['LEVEL','ASC','DESC'][state] if state is not None else None
    result['diagnostic_status']=status;result['pack_errors']=errors
    return result

def unpack_s33(values):
    result=unpack_fields(list(values[:3])+[0,0,0],'S24')
    result.pop('logEfficiency',None);result['diagnostic_status'].pop('logEfficiency',None)
    fields=[[("logEfficiency",10,1000,50),("batteryFractional",10,1000,10),("ascentEvent",4,4,1)],[("committedGain",14,16381,10),("provisionalGain",10,1021,10)],[("logUiMoveState",2,2,1),("rawOpt",12,4094,1),("batteryRate",10,1021,100)]]
    for i,group in enumerate(fields,3):
        try: a=integer_float(values[i])
        except ValueError as e:
            result['pack_errors'][str(i+1)]=str(e)
            for name,*_ in group: result[name]=None;result['diagnostic_status'][name]=str(e)
            continue
        for name,bits,limit,scale in group:
            code=a&((1<<bits)-1);a>>=bits
            result[name]=code/scale if code<=limit else None
            result['diagnostic_status'][name]='valid' if code<=limit else 'missing_or_out_of_range'
    state=result.get('logUiMoveState');result['ui_movement']=['LEVEL','ASC','DESC'][int(state)] if state is not None else None
    return result

def pack_index(name):
    # Observed STEP19 FIT uses snake_case internal names (log_reg_slope etc).
    # Accept only explicitly versioned/new packing names, never old field order.
    if not isinstance(name, str):
        return None
    normalized = re.sub(r'[^a-z0-9]', '', name.lower())
    m = re.fullmatch(r'(?:logpack|s24pack)([1-6])', normalized)
    return int(m.group(1)) if m else None


def developer_rows(path, extended=False):
    b = Path(path).read_bytes()
    h = b[0]
    stop = h + struct.unpack_from('<I', b, 4)[0]
    if h not in (12, 14) or b[8:12] != b'.FIT' or len(b) != stop + 2 or fit_parser.crc(b):
        raise ValueError('Unsupported/truncated/corrupt FIT')
    p, last, definitions, descriptions, rows = h, None, {}, {}, []
    def take(n):
        nonlocal p
        if p + n > stop:
            raise ValueError('Truncated FIT message')
        r = b[p:p+n]; p += n
        return r
    while p < stop:
        head = take(1)[0]
        compressed = bool(head & 128)
        local = (head >> 5) & 3 if compressed else head & 15
        if not compressed and head & 64:
            _, arch = take(2)
            end = '>' if arch else '<'
            glob = struct.unpack(end+'H', take(2))[0]
            fields = [tuple(take(3)) for _ in range(take(1)[0])]
            dev = [tuple(take(3)) for _ in range(take(1)[0])] if head & 32 else []
            definitions[local] = (end, glob, fields, dev)
            continue
        end, glob, fields, dev = definitions[local]
        data = {}
        if compressed:
            if last is None:
                raise ValueError('Compressed timestamp without base')
            ts = (last & ~31) + (head & 31)
            if ts < last: ts += 32
            data[253] = ts
        for num, n, t in fields:
            if compressed and num == 253: continue
            data[num] = fit_parser.val(take(n), t, end)
        # Retain raw bytes with architecture; field descriptions can appear later.
        raw = {(idx, num): (take(n), end) for num, n, idx in dev}
        if isinstance(data.get(253), int): last = data[253]
        if glob == 206:
            key = (data.get(0), data.get(1))
            if key in descriptions and descriptions[key] != data:
                raise ValueError(f'Conflicting developer field descriptions: {key}')
            descriptions[key] = data
        elif glob == 20:
            rows.append((data.get(253), raw))
    by_idx = {}
    for key, desc in descriptions.items():
        i = pack_index(desc.get(3))
        if extended and re.sub(r'[^a-z0-9]', '', str(desc.get(3)).lower()) in ('logs25pack5','s25pack5'): i = 5
        if extended and re.sub(r'[^a-z0-9]', '', str(desc.get(3)).lower()) in ('logs28pack6','s28pack6'): i = 6
        if extended:
            m=re.fullmatch(r"(?:logs33pack|s33pack)([456])",re.sub(r"[^a-z0-9]","",str(desc.get(3)).lower()))
            if m: i=int(m.group(1))
        if i is None: continue
        if i in by_idx:
            raise ValueError(f'Ambiguous S24 Pack {i} developer descriptor')
        if not isinstance(desc.get(2), int) or desc[2] & 31 != 8:
            raise ValueError(f'S24 Pack {i} is not FIT float32')
        # A numeric pack must have no scaling/offset; do not decode scaled payloads silently.
        if desc.get(6) not in (None, 1) or desc.get(7) not in (None, 0):
            raise ValueError(f'Unexpected scale/offset for Pack {i}')
        by_idx[i] = key
    if set(by_idx) != set(range(1, 7)):
        found = {str(k): d.get(3) for k, d in descriptions.items()}
        raise ValueError(f'Not a recognized six-channel STEP24 FIT. Found {found}')
    if len({k[0] for k in by_idx.values()}) != 1:
        raise ValueError('S24 fields belong to multiple developer applications')
    result = []
    for ts, raw in rows:
        row = []
        for i in range(1, 7):
            field = raw.get(by_idx[i])
            if field is None:
                row.append(None)
            else:
                value, endian = field
                if len(value) != 4:
                    raise ValueError(f'Pack {i} has non-scalar float32 size')
                row.append(fit_parser.val(value, 8, endian))
        result.append((ts, row))
    return result, {str(i): {'developer_data_index': k[0], 'field_definition_number': k[1], 'name': descriptions[k].get(3)} for i, k in sorted(by_idx.items())}


def decode_fit(path):
    native = fit_parser.decode(path)
    rows, desc = developer_rows(path, extended=True)
    schema = "S25" if "s25" in re.sub(r"[^a-z0-9]", "", desc["5"]["name"].lower()) else "S24"
    if "s28" in re.sub(r"[^a-z0-9]", "", desc["6"]["name"].lower()):
        if schema != "S25": raise ValueError("S28 requires S25 prediction channels")
        schema="S28"
    if "s33" in re.sub(r"[^a-z0-9]", "", desc["6"]["name"].lower()):
        if not all("s33" in re.sub(r"[^a-z0-9]","",desc[str(i)]["name"].lower()) for i in (4,5,6)): raise ValueError("Mixed S33 schema")
        schema="S33"
    if len(rows) != len(native['records']):
        raise ValueError('Native and developer record counts differ')
    errors = Counter(); coverage = Counter(); valid_count=0
    for record,(ts,values) in zip(native['records'],rows):
        if record.get('timestamp')!=ts: raise ValueError('Native and developer record timestamps differ')
        record['raw_packed_floats']=values
        decoded=unpack_s33(values) if schema=="S33" else unpack_fields(values,schema);record.update(decoded)
        for i in range(1,7):
            if str(i) not in decoded['pack_errors']: coverage[str(i)]+=1
        if not decoded['pack_errors']: valid_count+=1
        errors.update(decoded['pack_errors'].values())
    native['packed_diagnostics']={'schema':schema,'descriptors':desc,'complete_records':valid_count,'pack_coverage':dict(coverage),'errors':dict(errors)}
    return native


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('fit', nargs='?')
    p.add_argument('--values', nargs=6, type=float, metavar='PACK')
    p.add_argument('--output', type=Path)
    args = p.parse_args()
    if (args.fit is None) == (args.values is None):
        p.error('provide either FIT or --values PACK1 PACK2 PACK3 PACK4 PACK5 PACK6')
    data = decode_fit(args.fit) if args.fit else unpack_s33(args.values)
    text = json.dumps(data, indent=2, allow_nan=False)
    if args.output: args.output.write_text(text+'\n')
    else: print(text)

if __name__ == '__main__':
    main()
