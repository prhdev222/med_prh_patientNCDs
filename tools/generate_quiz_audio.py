"""Generate public quiz narration using the existing private MSI TTS service."""
import json
from pathlib import Path
import shlex
import subprocess

ROOT = Path(__file__).resolve().parents[1]
quiz = json.loads(subprocess.check_output([
    'node', '-e', "const fs=require('fs'),vm=require('vm');const c=vm.createContext({});vm.runInContext(fs.readFileSync('apps-script/Code.gs','utf8'),c);process.stdout.write(vm.runInContext('JSON.stringify({version:QUIZ_VERSION,questions:QUIZ})',c));"
], cwd=ROOT, text=True))
destination = ROOT / 'assets' / 'audio' / quiz['version']
destination.mkdir(parents=True, exist_ok=True)
remote = '''import json,sys,urllib.request
payload=json.load(sys.stdin)
request=urllib.request.Request('http://127.0.0.1:8170/v1/audio/speech',json.dumps(payload,ensure_ascii=False).encode(),{'Content-Type':'application/json'})
with urllib.request.urlopen(request,timeout=300) as response:
 sys.stdout.buffer.write(response.read())
'''
letters = ['กอ ไก่', 'ขอ ไข่', 'คอ ควาย', 'งอ งู']
jobs = []
jobs.append(('intro.mp3', 'ก่อนกรอกข้อมูล โปรดอ่านความยินยอม ระบบจะเก็บวันเวลา อายุ ชื่อวัด คำตอบ และคะแนน เพื่อสรุปผลการเรียนรู้และสถิติของโครงการ ไม่เก็บชื่อบุคคลหรืออีเมล ข้อมูลรายบุคคลเปิดดูได้เฉพาะผู้ดูแล หากไม่ยินยอม สามารถกลับไปอ่านความรู้โดยไม่ส่งแบบทดสอบ หากยินยอม ให้ติ๊กช่องยินยอม แล้วกรอกอายุและชื่อวัด กดเริ่มทำแบบทดสอบ ฟังและตอบทีละข้อ หรือกดพูดตอบ จากนั้นกดข้อถัดไป ย้อนกลับเพื่อแก้คำตอบได้ เมื่อครบสิบข้อจึงกดส่งคำตอบและดูคะแนน'))
for i, question in enumerate(quiz['questions'], 1):
    text = f"ข้อที่ {i} {question['question']} " + ' '.join(f"ตัวเลือก {letters[n]} {choice}." for n, choice in enumerate(question['choices']))
    jobs.append((f'q{i}.mp3', text.replace('NCDs', 'เอ็น ซี ดี').replace('BMI', 'บี เอ็ม ไอ').replace('โรคไตเรื้อรัง', 'โรค ไต เรื้อรัง')))
for i, letter in enumerate(letters):
    jobs.append((f'answer-{i}.mp3', f'เลือกข้อ {letter} แล้ว หากต้องการเปลี่ยนคำตอบ สามารถกดพูดตอบอีกครั้งได้ ยังไม่ได้ส่งแบบทดสอบ'))
for score in range(11):
    level = 'ดีเยี่ยม' if score >= 9 else 'ดี' if score >= 7 else 'พอใช้' if score >= 5 else 'ควรทบทวน'
    jobs.append((f'score-{score}.mp3', f'ได้ {score} คะแนน จากคะแนนเต็ม 10 คะแนน อยู่ในระดับ {level}'))
jobs.append(('answer-unclear.mp3', 'ยังฟังคำตอบไม่ชัด กรุณากดพูดตอบ แล้วพูดว่า ข้อ กอ ไก่ ข้อ ขอ ไข่ ข้อ คอ ควาย หรือ ข้อ งอ งู อีกครั้ง'))
jobs.append(('microphone-error.mp3', 'ยังรับคำตอบเสียงไม่ได้ กรุณาเปิดสิทธิ์ไมโครโฟน หรือลองเปิดด้วยโครม หรือให้ผู้ช่วยกดเลือกคำตอบบนหน้าจอ'))
manifest = {}
manifest_path = destination / 'transcripts.json'
previous = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
for name, text in jobs:
    output = destination / name
    if not output.exists() or previous.get(name) != text:
        data = subprocess.check_output(['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', 'edgexpert', 'python3 -c ' + shlex.quote(remote)], input=json.dumps({'input': text, 'response_format': 'mp3'}, ensure_ascii=False).encode(), timeout=330)
        assert len(data) > 1000 and (data.startswith(b'ID3') or data[0] == 255), f'Invalid audio: {name}'
        output.write_bytes(data)
    manifest[name] = text
    print(f'{name}: {output.stat().st_size} bytes', flush=True)
(destination / 'transcripts.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
assert len(manifest) == 28
print('Generated and checked 28 quiz audio files.', flush=True)
