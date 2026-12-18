// سرور لوکال پلتفرم کدنویسی همزمان + API کامپایلر (JavaScript / Python / C++)
// برای اجرا: npm init -y && npm install ws express && node server.js

const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile, exec } = require('child_process');
const os = require('os');
const WebSocket = require('ws');

const PORT = 8080;
let doc = {
  code: '// به پلتفرم کدنویسی همزمان + کامپایلر خوش آمدید\nconsole.log("Hello Live Coding!");',
  language: 'javascript',
  revision: 1
};
const clients = new Map();
const colors = ['#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa'];

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
      if (err) {
        res.writeHead(500);
        return res.end('Error loading index.html');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
  } else if (req.method === 'POST' && req.url === '/api/compile') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const { language, code } = JSON.parse(body);
        const tmpDir = os.tmpdir();
        if (language === 'python') {
          const tmpFile = path.join(tmpDir, `run_${Date.now()}.py`);
          fs.writeFileSync(tmpFile, code);
          execFile('python3', [tmpFile], { timeout: 5000 }, (err, stdout, stderr) => {
            fs.unlink(tmpFile, () => {});
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: !err, output: (stdout + stderr).trim() || (err ? err.message : '') }));
          });
        } else if (language === 'cpp') {
          const srcFile = path.join(tmpDir, `run_${Date.now()}.cpp`);
          const binFile = path.join(tmpDir, `run_${Date.now()}.out`);
          fs.writeFileSync(srcFile, code);
          exec(`g++ "${srcFile}" -o "${binFile}" && "${binFile}"`, { timeout: 7000 }, (err, stdout, stderr) => {
            fs.unlink(srcFile, () => {});
            fs.unlink(binFile, () => {});
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: !err, output: (stdout + stderr).trim() || (err ? err.message : '') }));
          });
        } else {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, output: 'زبان پشتیبانی نمی‌شود.' }));
        }
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, output: e.message }));
      }
    });
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

const wss = new WebSocket.Server({ server });

function broadcast(data, exceptWs = null) {
  const payload = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client !== exceptWs && client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function getUsersList() {
  return Array.from(clients.values());
}

wss.on('connection', (ws) => {
  const id = Date.now() + Math.floor(Math.random() * 1000);
  const user = {
    id,
    name: `کاربر-${id % 100}`,
    color: colors[clients.size % colors.length],
    cursor: { line: 1, ch: 1 }
  };
  clients.set(ws, user);

  ws.send(JSON.stringify({ type: 'init', document: doc, selfName: user.name, users: getUsersList() }));
  broadcast({ type: 'presence', users: getUsersList(), eventText: `${user.name} وارد جلسه شد.` }, ws);

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.type === 'code_update') {
      doc.code = msg.code;
      if (msg.language) doc.language = msg.language;
      doc.revision += 1;
      user.cursor = msg.cursor;
      broadcast({ type: 'code_update', code: doc.code, language: doc.language, revision: doc.revision, authorName: user.name, cursor: msg.cursor }, ws);
    } else if (msg.type === 'set_name') {
      user.name = msg.name;
      broadcast({ type: 'presence', users: getUsersList(), eventText: `نام کاربر تغییر کرد به: ${user.name}` });
    } else if (msg.type === 'compile_broadcast') {
      broadcast({ type: 'compile_result', authorName: user.name, language: msg.language, success: msg.success, output: msg.output }, ws);
    }
  });

  ws.on('close', () => {
    const leftUser = clients.get(ws);
    clients.delete(ws);
    broadcast({ type: 'presence', users: getUsersList(), eventText: `${leftUser ? leftUser.name : 'کاربر'} خارج شد.` });
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
