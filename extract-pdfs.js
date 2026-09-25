const fs = require('fs');
const http = require('http');

function extractPdf(filePath, fileName) {
  return new Promise((resolve, reject) => {
    const buf = fs.readFileSync(filePath);
    const boundary = '----FormBoundary' + Math.random().toString(36).slice(2);
    const header = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: application/pdf\r\n\r\n`;
    const footer = `\r\n--${boundary}--\r\n`;
    const body = Buffer.concat([Buffer.from(header), buf, Buffer.from(footer)]);
    
    const options = {
      hostname: 'localhost',
      port: 3001,
      path: '/file-extraction/extract-text',
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length,
      },
    };
    
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

(async () => {
  try {
    console.log('=== TOE.pdf ===');
    const toe = await extractPdf('c:\\Users\\Chipu\\Downloads\\TOE.pdf', 'TOE.pdf');
    console.log(toe.substring(0, 6000));
    console.log('\n\n=== sta2300 1st.pdf ===');
    const sta = await extractPdf('c:\\Users\\Chipu\\Downloads\\sta2300 1st.pdf', 'sta2300.pdf');
    console.log(sta.substring(0, 6000));
  } catch (e) {
    console.error('Error:', e.message);
  }
})();