"""FIT activity decoder v1.1.0; Python standard library only.
Preserves session summaries separately from record-derived statistics.
"""
import struct, json, argparse, statistics, hashlib
from pathlib import Path
from datetime import datetime, timezone, timedelta
VERSION='1.1.0'
BASE={0:('B',255),1:('b',127),2:('B',255),3:('h',32767),4:('H',65535),5:('i',2147483647),6:('I',4294967295),8:('f',None),9:('d',None),10:('B',0),11:('H',0),12:('I',0),13:('B',255),14:('q',9223372036854775807),15:('Q',18446744073709551615),16:('Q',0)}
REC={253:('timestamp',1,0),0:('latitude_deg',2**31/180,0),1:('longitude_deg',2**31/180,0),2:('altitude_m',5,500),3:('heart_rate_bpm',1,0),4:('cadence_rpm',1,0),5:('distance_m',100,0),6:('speed_m_s',1000,0),7:('power_w',1,0),13:('temperature_c',1,0),73:('enhanced_speed_m_s',1000,0),78:('enhanced_altitude_m',5,500)}
SES={253:('timestamp',1,0),2:('start_time',1,0),5:('sport',1,0),6:('sub_sport',1,0),7:('elapsed_s',1000,0),8:('timer_s',1000,0),9:('distance_m',100,0),14:('avg_speed_m_s',1000,0),15:('max_speed_m_s',1000,0),16:('avg_hr_bpm',1,0),17:('max_hr_bpm',1,0),22:('ascent_m',1,0),23:('descent_m',1,0)}
def crc(data):
    c=0
    for b in data:
        c^=b
        for _ in range(8): c=(c>>1)^ (0xA001 if c&1 else 0)
    return c

def val(raw,t,end):
    t &=31
    if t==7:return raw.split(b'\0',1)[0].decode('utf8','replace')
    if t not in BASE:return raw.hex()
    fmt,invalid=BASE[t]; n=struct.calcsize(fmt)
    if len(raw)%n:raise ValueError('Invalid field size')
    values=[]
    for i in range(0,len(raw),n):
        r=raw[i:i+n]; v=struct.unpack(end+fmt,r)[0]
        values.append(None if v==invalid or (t in (8,9) and not __import__('math').isfinite(v)) else v)
    return values[0] if len(values)==1 else values

def hr_statistics(records, max_gap_s=2):
    """Time weighting uses left-hold over intervals <= max_gap_s; no extrapolation."""
    from collections import Counter
    samples=[(r['timestamp'],r['heart_rate_bpm']) for r in records if 'timestamp' in r and 0<r.get('heart_rate_bpm',0)<255]
    gaps=Counter(); durations=Counter(); weighted=0; covered=0; excluded=0
    for (t,h),(u,_) in zip(samples,samples[1:]):
        dt=u-t
        if dt<=0: raise ValueError('Non-increasing HR timestamps')
        gaps[dt]+=1
        if dt>max_gap_s: excluded+=dt; continue
        durations[h]+=dt; weighted+=h*dt; covered+=dt
    return {'hr_interval_counts':dict(sorted(gaps.items())), 'weighted_hr_bpm':weighted/covered if covered else None,'weighted_coverage_s':covered,'excluded_gap_s':excluded,'max_gap_s':max_gap_s,'duration_by_hr_bpm':dict(sorted(durations.items())), 'first_hr_timestamp':samples[0][0] if samples else None,'last_hr_timestamp':samples[-1][0] if samples else None}

def decode(path):
    b=Path(path).read_bytes(); h=b[0]; size=struct.unpack_from('<I',b,4)[0]; stop=h+size
    if h not in (12,14) or b[8:12]!=b'.FIT' or len(b)!=stop+2:raise ValueError('Unsupported or truncated FIT file')
    if h==14 and b[12:14]!=b'\0\0' and crc(b[:h]):raise ValueError('Header CRC mismatch')
    if crc(b):raise ValueError('File CRC mismatch')
    p=h; defs={}; last=None; records=[]; sessions=[]; counts={}
    def take(n):
        nonlocal p
        if p+n>stop:raise ValueError('Truncated message')
        r=b[p:p+n];p+=n;return r
    while p<stop:
        head=take(1)[0]; compressed=bool(head&128); local=(head>>5)&3 if compressed else head&15
        if not compressed and head&64:
            _,arch=take(2); end='>' if arch else '<'; glob=struct.unpack(end+'H',take(2))[0]; fields=[tuple(take(3)) for _ in range(take(1)[0])]; dev=[tuple(take(3)) for _ in range(take(1)[0])] if head&32 else [];defs[local]=(end,glob,fields,dev);continue
        end,glob,fields,dev=defs[local]; d={}
        if compressed:
            if last is None:raise ValueError('Compressed timestamp without base')
            offset=head&31; ts=(last&~31)+offset
            if ts<last:ts+=32
            d[253]=ts
        for num,n,t in fields:
            if compressed and num==253:continue
            d[num]=val(take(n),t,end)
        for _,n,_ in dev:take(n)
        if isinstance(d.get(253),int):last=d[253]
        counts[glob]=counts.get(glob,0)+1
        if glob not in (18,20):continue
        mapped={}
        for num,(name,scale,offset) in (REC if glob==20 else SES).items():
            v=d.get(num)
            if isinstance(v,(int,float)):mapped[name]=v if scale==1 and offset==0 else v/scale-offset
        for key in ('timestamp','start_time'):
            if key in mapped:mapped[key+'_utc']=(datetime(1989,12,31,tzinfo=timezone.utc)+timedelta(seconds=mapped[key])).isoformat()
        (records if glob==20 else sessions).append(mapped)
    hr=[r['heart_rate_bpm'] for r in records if 0<r.get('heart_rate_bpm',0)<255]
    stats={'valid_hr_samples':len(hr),'record_count':len(records),'sample_avg_hr_bpm':statistics.mean(hr) if hr else None,'sample_max_hr_bpm':max(hr) if hr else None}
    stats.update(hr_statistics(records))
    warnings=[]
    if len(sessions)==1 and hr:
        s=sessions[0]
        for k,v in [('avg_hr_bpm',stats['weighted_hr_bpm'] if stats['weighted_hr_bpm'] is not None else stats['sample_avg_hr_bpm']),('max_hr_bpm',max(hr))]:
            if k in s and s[k]!=round(v):warnings.append(f'Session {k}={s[k]} differs from record statistic {v:.3f}; preserve both')
    return {'version':VERSION,'sha256':hashlib.sha256(b).hexdigest(),'crc_verified':True,'sessions':sessions,'record_statistics':stats,'warnings':warnings,'message_counts':counts,'records':records}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('fit');p.add_argument('--output');a=p.parse_args();s=json.dumps(decode(a.fit),indent=2,allow_nan=False);Path(a.output).write_text(s) if a.output else print(s)
