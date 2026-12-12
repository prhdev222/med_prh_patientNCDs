# แบบทดสอบ Pages + D1

หน้าใช้งาน: https://ncd-prh-quiz.pages.dev/ — เก็บวันเวลา UTC อายุ ชื่อวัด คำตอบ คะแนน และระดับผลคะแนนใน D1 ชื่อ `ncd-prh-quiz` หนึ่งครั้งต่อการส่งใหม่ คนเดิมทำซ้ำให้นับเพิ่ม กดส่งซ้ำในครั้งเดิมไม่เพิ่มแถว

## ดูคำตอบและสถิติ

เข้าบัญชี [Cloudflare Dashboard](https://dash.cloudflare.com/) → Storage & databases → D1 → `ncd-prh-quiz` → Console แล้วเรียกทีละคำสั่ง:

```sql
-- จำนวนครั้งที่ส่ง คะแนนเฉลี่ย คะแนนต่ำสุด และสูงสุด
SELECT * FROM quiz_summary;

-- จำนวนและร้อยละของดีเยี่ยม / ดี / พอใช้ / ควรทบทวน
SELECT * FROM quiz_levels;

-- คำตอบล่าสุด เวลาประเทศไทย และตัวเลือกที่ตอบเป็นเลข 0–3 = ก–ง
SELECT datetime(created_at, '+7 hours') AS เวลาไทย,
       age AS อายุ, temple AS ชื่อวัด, score AS คะแนน, level AS ระดับ, answers AS คำตอบ
FROM submissions ORDER BY created_at DESC LIMIT 100;
```

ไม่มี API สาธารณะสำหรับอ่านอายุ ชื่อวัด คำตอบ หรือสถิติ `/api/quiz` รับเฉพาะการส่งคำตอบและคืนคะแนนของการส่งนั้น `/api/health` ตรวจความพร้อมฐานข้อมูลโดยไม่แสดงคำตอบ

## เผยแพร่

ใช้ Node.js 24+ และบัญชี Cloudflare ที่มีสิทธิ์ D1/Pages:

```sh
node tools/build_quiz.cjs
node tests/d1.cjs
node tests/voice.cjs
npx --yes wrangler@4.53.0 d1 migrations apply ncd-prh-quiz --remote
npx --yes wrangler@4.53.0 pages deploy pages-dist --project-name ncd-prh-quiz --branch main
```

`wrangler.jsonc` ผูก `DB` เข้ากับฐานข้อมูล ข้อมูลคำถาม เฉลย การตรวจข้อมูล และการคิดคะแนนมาจาก `apps-script/Code.gs` build สร้าง `_worker.js` สำหรับเซิร์ฟเวอร์เท่านั้น ส่วน HTML ได้เฉพาะคำถามและตัวเลือก การเปลี่ยนเฉลย/คำถามต้องอัปเดตรุ่นแบบทดสอบและสร้างเสียงให้ตรงก่อนเผยแพร่

ทดสอบการส่งจริงโดยไม่เพิ่มสถิติ production: ใช้ `npx --yes wrangler@4.53.0 d1 migrations apply ncd-prh-quiz --local` แล้วเปิด `npx --yes wrangler@4.53.0 pages dev pages-dist --port 8789 --d1 DB=6d20cfd0-4053-45f7-aa66-44aade165599` จากนั้นรัน `node tests/d1-browser.cjs` ในอีก terminal ทดสอบนี้ใช้ D1 ภายในเครื่องเท่านั้น จำลองการบันทึกสำเร็จแต่ไม่ได้รับคำตอบแล้วกดส่งซ้ำ

ผลเดิมใน Google Sheet เก็บอยู่ที่เดิม ยังไม่ได้ย้ายข้อมูลเข้ามา D1 และยังไม่ได้ปิด deployment เก่า คำตอบใหม่จากหน้า Pages และสำเนา GitHub ไป D1 เท่านั้น

## พูดกรอกข้อมูล

ปุ่ม “พูดอายุ” รับเลข 1–120 ทั้งตัวเลขและคำไทย เช่น “อายุเจ็ดสิบปี” ปุ่ม “พูดชื่อวัด” ใส่ชื่อที่ได้ยินลงช่อง ระบบอ่านทวนด้วยเสียงภาษาไทยของอุปกรณ์ ผู้ตอบตรวจแก้ก่อนเริ่มข้อสอบ เสียงอาจส่งให้ผู้ให้บริการรู้จำเสียงของเบราว์เซอร์ประมวลผล D1 เก็บเฉพาะค่าช่องอายุ/ชื่อวัดและตัวเลือก ไม่เก็บไฟล์เสียง

หากไม่รองรับไมโครโฟนยังพิมพ์และกดเลือกได้ ต้องเปิดหน้า HTTPS โดยตรงและอนุญาตไมโครโฟน ชื่อวัดอาจสะกดคลาดเคลื่อน ควรตรวจค่าที่กรอกก่อนเริ่ม
