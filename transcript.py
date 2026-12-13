# Optional external offline speech-to-text utility
from faster_whisper import WhisperModel
from framecut import project,file
model=WhisperModel('small',device='cpu',compute_type='int8')
def stamp(x):
    m,ms=divmod(round(x*1000),1000)
    h,m=divmod(m,3600)
    m,s=divmod(m,60)
    return f'{h:02}:{m:02}:{s:02},{ms:03}'
for s in project()['sources']:
    path=file(s['src'])
    dest=file(path.name+'.srt')
    if dest.exists() or s['type']=='image': continue
    print('Transcribing',path.name)
    try:
        segments,_=model.transcribe(str(path),word_timestamps=True,vad_filter=True)
        rows=[]
        for segment in segments:
            words=segment.words or []
            for i in range(0,len(words),5):
                group=words[i:i+5]
                rows.append(f"{len(rows)+1}\n{stamp(group[0].start)} --> {stamp(group[-1].end)}\n{''.join(w.word for w in group).strip()}\n\n")
        if rows:dest.write_text(''.join(rows),encoding='utf8')
    except Exception as e: print(e)
print('Reopen the project folder in Framecut.')
