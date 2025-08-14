const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const os = require('os');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// serve static files
app.use(express.static('public'));

const rooms = new Map(); // roomId -> Set of socket ids

io.on('connection', (socket) => {
  socket.on('join-room', ({ roomId, username }) => {
    socket.join(roomId);
    if (!rooms.has(roomId)) rooms.set(roomId, new Set());
    rooms.get(roomId).add(socket.id);
    socket.to(roomId).emit('peer-connected', username);
  });

  socket.on('signal-offer', ({ roomId, offer }) => {
    socket.to(roomId).emit('signal-offer', { offer });
  });

  socket.on('signal-answer', ({ roomId, answer }) => {
    socket.to(roomId).emit('signal-answer', { answer });
  });

  socket.on('signal-ice', ({ roomId, candidate }) => {
    socket.to(roomId).emit('signal-ice', { candidate });
  });

  socket.on('disconnecting', () => {
    for (const roomId of socket.rooms) {
      if (rooms.has(roomId)) {
        rooms.get(roomId).delete(socket.id);
        socket.to(roomId).emit('peer-disconnected');
        if (rooms.get(roomId).size === 0) rooms.delete(roomId);
      }
    }
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => {
  const nets = os.networkInterfaces();
  const results = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) results.push(net.address);
    }
  }
  console.log(`Server running on:`);
  results.forEach((ip) => console.log(`  http://${ip}:${port}`));
});
