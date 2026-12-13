const QUIZ_VERSION = 'ncd-v2';
const CONSENT_VERSION = 'ncd-consent-v1';
const QUIZ = [
  { question: 'NCDs หมายถึงโรคกลุ่มใด?', choices: ['โรคติดเชื้อ', 'โรคไม่ติดต่อเรื้อรัง', 'โรคจากอุบัติเหตุ', 'โรคที่ติดต่อทางอากาศ'], correct: 1, explanation: 'หน้าแรกอธิบายว่า NCDs คือกลุ่มโรคไม่ติดต่อเรื้อรัง', section: 'home' },
  { question: 'ตามเนื้อหาในเว็บ ควรลดอาหารลักษณะใดเพื่อดูแลสุขภาพ?', choices: ['ผักหลากสี', 'ธัญพืชไม่ขัดสี', 'อาหารหวาน มัน เค็ม', 'อาหารครบ 5 หมู่'], correct: 2, explanation: 'หัวข้อการป้องกันแนะนำให้ลดหวาน มัน เค็ม และเพิ่มผักผลไม้กับธัญพืชไม่ขัดสี', section: 'prevention' },
  { question: 'ผู้ที่เป็นเบาหวานควรเลือกกินผลไม้แบบใดมากที่สุด?', choices: ['น้ำผลไม้เติมน้ำตาล', 'ผลไม้เชื่อม', 'ผลไม้กระป๋องในน้ำเชื่อม', 'ผลไม้สดเป็นชิ้น ไม่เติมน้ำตาล ในปริมาณที่เหมาะสม'], correct: 3, explanation: 'ควรเลือกผลไม้สดเป็นชิ้นแทนน้ำผลไม้หรือผลไม้ที่เติมน้ำตาล ผลไม้ยังมีคาร์โบไฮเดรต จึงควรควบคุมปริมาณตามแผนอาหาร ไม่ใช่กินได้ไม่จำกัด', section: 'diabetes' },
  { question: 'ผู้ชายไทยวัยผู้ใหญ่ที่มีรอบเอวตั้งแต่กี่เซนติเมตรขึ้นไป เข้าเกณฑ์อ้วนลงพุง?', choices: ['90 เซนติเมตร', '75 เซนติเมตร', '80 เซนติเมตร', '85 เซนติเมตร'], correct: 0, explanation: 'เกณฑ์อ้วนลงพุงสำหรับผู้ใหญ่ไทยคือ รอบเอวผู้ชายตั้งแต่ 90 เซนติเมตร และผู้หญิงตั้งแต่ 80 เซนติเมตร ส่วนการประเมินว่าน้ำหนักเกินหรืออ้วนต้องดูน้ำหนักร่วมกับส่วนสูง ไม่ใช้ตัวเลขน้ำหนักเดียวกันตัดสินทุกคน', section: 'obesity' },
  { question: 'ผู้ป่วยเบาหวานจำเป็นต้องมีอาการชัดเจนทุกรายหรือไม่?', choices: ['ต้องมีอาการทุกราย', 'ไม่จำเป็น บางรายไม่มีอาการแต่ตรวจเลือดพบ', 'ไม่ต้องตรวจเลือดหากไม่มีอาการ', 'ดูจากรูปร่างอย่างเดียวได้'], correct: 1, explanation: 'หัวข้อเบาหวานระบุว่าผู้ป่วยจำนวนมากไม่มีอาการแต่ตรวจเลือดพบ', section: 'diabetes' },
  { question: 'ตามเนื้อหาในเว็บ การตรวจใดช่วยให้ทราบว่าไขมันในเลือดสูง?', choices: ['วัดส่วนสูง', 'ชั่งน้ำหนักอย่างเดียว', 'ตรวจเลือด', 'วัดอุณหภูมิ'], correct: 2, explanation: 'หัวข้อไขมันในเลือดสูงระบุว่าทราบได้จากการเจาะเลือดตรวจ', section: 'lipid' },
  { question: 'ผู้ที่มีความดันโลหิตสูงจำเป็นต้องมีอาการผิดปกติเสมอหรือไม่?', choices: ['ต้องปวดศีรษะเสมอ', 'ถ้าไม่มีอาการ แสดงว่าความดันปกติ', 'ต้องมีเลือดกำเดาไหลเสมอ', 'ไม่จำเป็น ผู้ป่วยจำนวนมากไม่มีอาการ จึงต้องวัดความดัน'], correct: 3, explanation: 'ผู้ที่มีความดันโลหิตสูงส่วนใหญ่ไม่มีอาการ จึงไม่ควรใช้ความรู้สึกปกติตัดสินว่าความดันไม่สูง ต้องอาศัยการวัดความดัน', section: 'hypertension' },
  { question: 'เว็บแนะนำกิจกรรมทางกายระดับปานกลางอย่างน้อยกี่นาทีต่อสัปดาห์?', choices: ['150 นาที', '15 นาที', '30 นาที', '60 นาที'], correct: 0, explanation: 'เนื้อหาแนะนำกิจกรรมทางกายระดับปานกลางอย่างน้อย 150 นาทีต่อสัปดาห์', section: 'prevention' },
  { question: 'หากควบคุมความดัน เบาหวาน และไขมันในเลือดไม่ได้ เช่น หยุดยาที่แพทย์สั่งเอง จะเพิ่มความเสี่ยงต่อโรคใด?', choices: ['ไข้หวัดและไข้หวัดใหญ่', 'โรคหัวใจขาดเลือด โรคหลอดเลือดสมอง และโรคไตเรื้อรัง', 'โรคภูมิแพ้และลมพิษ', 'กระดูกหักจากอุบัติเหตุ'], correct: 1, explanation: 'เมื่อควบคุมโรคเหล่านี้ไม่ได้ ความเสี่ยงต่อโรคหัวใจและหลอดเลือดจะเพิ่มขึ้น ความดันสูงและเบาหวานยังทำลายไตได้ ควรใช้ยาตามแพทย์สั่งแม้ไม่มีอาการ และปรึกษาแพทย์ก่อนหยุดหรือปรับยา', section: 'hypertension' },
  { question: 'กิจกรรมใดเป็นตัวอย่างการบริหารร่างกายที่เหมาะสมกับสมณเพศในเว็บ?', choices: ['นั่งนิ่งตลอดวัน', 'อดนอนเพื่อทำกิจกรรม', 'เดินจงกรม', 'งดกิจวัตรทุกชนิด'], correct: 2, explanation: 'เว็บยกตัวอย่างการเดินจงกรม การเดินบิณฑบาต และการกวาดลานวัด', section: 'prevention' },
];

function doGet() {
  const template = HtmlService.createTemplateFromFile('Index');
  template.quizJson = JSON.stringify({ version: QUIZ_VERSION, consentVersion: CONSENT_VERSION, questions: QUIZ.map(q => ({ question: q.question, choices: q.choices })) }).replace(/</g, '\\u003c');
  return template.evaluate().setTitle('แบบทดสอบ NCDs 10 ข้อ').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(event) {
  let response;
  try {
    if (!event || !event.postData || event.postData.contents.length > 8000) throw new Error('Invalid request');
    response = { ok: true, result: submitQuiz(JSON.parse(event.postData.contents)) };
  } catch (_) {
    response = { ok: false, error: 'ยังบันทึกไม่ได้ กรุณาตรวจข้อมูลหรือติดต่อผู้จัดทำ' };
  }
  return ContentService.createTextOutput(JSON.stringify(response)).setMimeType(ContentService.MimeType.JSON);
}

// Run once in the editor of a script bound to the destination Google Sheet.
function setup_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error('กรุณาเปิด Apps Script จาก Google Sheet ที่ต้องการเก็บข้อมูล');
  PropertiesService.getScriptProperties().setProperty('NCD_SHEET_ID', spreadsheet.getId());
  responseSheet_();
}

function responseSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('NCD_SHEET_ID');
  if (!id) throw new Error('ผู้ดูแลยังไม่ได้ตั้งค่า Google Sheet');
  const spreadsheet = SpreadsheetApp.openById(id);
  const sheet = spreadsheet.getSheetByName('NCD_Quiz_v2') || spreadsheet.insertSheet('NCD_Quiz_v2');
  const headers = ['วันเวลา', 'รหัสการส่ง', 'รุ่นแบบทดสอบ', 'อายุ (ปี)', 'ชื่อวัด', 'คะแนน', 'คะแนนเต็ม', 'ระดับผลคะแนน', ...QUIZ.map((_, i) => 'ข้อ ' + (i + 1))];
  if (!sheet.getLastRow()) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  } else if (JSON.stringify(sheet.getRange(1, 1, 1, headers.length).getValues()[0]) !== JSON.stringify(headers)) {
    throw new Error('หัวตารางไม่ตรงกับแบบทดสอบ กรุณาให้ผู้ดูแลตรวจสอบ');
  }
  summarySheet_(spreadsheet);
  return sheet;
}

function summarySheet_(spreadsheet) {
  const existing = spreadsheet.getSheetByName('NCD_Summary_v2');
  if (existing && existing.getLastRow()) return;
  const sheet = existing || spreadsheet.insertSheet('NCD_Summary_v2');
  const scores = "'NCD_Quiz_v2'!F2:F";
  const levels = "'NCD_Quiz_v2'!H2:H";
  const rows = [
    ['สถิติแบบทดสอบ NCDs', '', '', ''],
    ['จำนวนครั้งที่ส่ง', `=COUNT(${scores})`, '', ''],
    ['คะแนนเฉลี่ย (เต็ม 10)', `=IFERROR(AVERAGE(${scores}),0)`, '', ''],
    ['คะแนนสูงสุด', `=IFERROR(MAX(${scores}),0)`, '', ''],
    ['คะแนนต่ำสุด', `=IF(COUNT(${scores})=0,0,MIN(${scores}))`, '', ''],
    ['', '', '', ''],
    ['ระดับผลคะแนน', 'ช่วงคะแนน', 'จำนวนครั้ง', 'ร้อยละ'],
    ...[['ดีเยี่ยม', '9–10'], ['ดี', '7–8'], ['พอใช้', '5–6'], ['ควรทบทวน', '0–4']].map(([level, range], i) =>
      [level, range, `=COUNTIF(${levels},"${level}")`, `=IFERROR(C${i + 8}/$B$2,0)`]),
    ['นับตามจำนวนครั้งที่ส่ง คนเดิมทำซ้ำนับเพิ่ม', '', '', ''],
  ];
  sheet.getRange(1, 1, rows.length, 4).setValues(rows);
  sheet.getRange(3, 2).setNumberFormat('0.00');
  sheet.getRange(8, 4, 4, 1).setNumberFormat('0.0%');
  sheet.setFrozenRows(1);
  sheet.autoResizeColumns(1, 4);
}

function grade_(answers) {
  const details = QUIZ.map((q, i) => ({
    question: q.question, selected: q.choices[answers[i]], answer: q.choices[q.correct],
    correct: answers[i] === q.correct, explanation: q.explanation, section: q.section,
  }));
  const score = details.filter(q => q.correct).length;
  const level = score >= 9 ? 'ดีเยี่ยม' : score >= 7 ? 'ดี' : score >= 5 ? 'พอใช้' : 'ควรทบทวน';
  return { score, total: QUIZ.length, level, details };
}

function validate_(payload) {
  const temple = payload && typeof payload.temple === 'string' ? payload.temple.trim() : '';
  if (!payload || payload.version !== QUIZ_VERSION || typeof payload.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.id) ||
      !Number.isInteger(payload.age) || payload.age < 1 || payload.age > 120 ||
      !temple || temple.length > 120 || /[\u0000-\u001f\u007f]/.test(temple) ||
      !Array.isArray(payload.answers) || payload.answers.length !== QUIZ.length ||
      !QUIZ.every((question, i) => Number.isInteger(payload.answers[i]) && payload.answers[i] >= 0 && payload.answers[i] < question.choices.length)) {
    throw new Error('กรุณากรอกอายุ 1–120 ปี ชื่อวัดไม่เกิน 120 ตัวอักษร และตอบให้ครบทั้ง 10 ข้อ');
  }
  return temple;
}

function submitQuiz(payload) {
  const temple = validate_(payload);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = responseSheet_();
    if (sheet.getLastRow() > 1) {
      const previous = sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).createTextFinder(payload.id).matchEntireCell(true).findNext();
      if (previous) {
        const storedAnswers = sheet.getRange(previous.getRow(), 9, 1, QUIZ.length).getValues()[0].map(answer => 'ABCD'.indexOf(answer));
        return grade_(storedAnswers);
      }
    }
    const result = grade_(payload.answers);
    const safeTemple = /^[=+\-@]/.test(temple) ? "'" + temple : temple;
    sheet.appendRow([new Date(), payload.id, QUIZ_VERSION, payload.age, safeTemple, result.score, result.total, result.level, ...payload.answers.map(answer => 'ABCD'[answer])]);
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}
