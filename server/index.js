const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { initDatabase } = require('./db');
const routes = require('./routes');

initDatabase();

const app = express();
const PORT = Number(process.env.PORT || 4000);
app.set('port', PORT);

app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.use('/api', routes);

// Serve built React app in production if client/dist exists
const distPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Cafe ERP API listening on http://0.0.0.0:${PORT}`);
});
