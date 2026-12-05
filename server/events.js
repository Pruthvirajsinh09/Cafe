const clients = new Set();

function addEventClient(res) {
  clients.add(res);
  res.on('close', () => {
    clients.delete(res);
  });
}

function broadcastEvent(event, data = {}) {
  const payload = `event: ${event}\ndata: ${JSON.stringify({ ...data, timestamp: Date.now() })}\n\n`;
  for (const client of clients) {
    try {
      client.write(payload);
    } catch {
      clients.delete(client);
    }
  }
}

module.exports = {
  addEventClient,
  broadcastEvent
};
