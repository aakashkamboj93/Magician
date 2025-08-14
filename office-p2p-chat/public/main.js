const socket = io();
let pc;
let dataChannel;
let fileMeta = null;
let receivedBuffers = [];

const loginDiv = document.getElementById('login');
const chatDiv = document.getElementById('chat');
const statusDiv = document.getElementById('status');
const messagesDiv = document.getElementById('messages');

const usernameInput = document.getElementById('username');
const roomInput = document.getElementById('room');

document.getElementById('join').onclick = () => {
  const username = usernameInput.value.trim();
  const roomId = roomInput.value.trim();
  if (!username || !roomId) return alert('Enter username and room');
  initConnection();
  socket.emit('join-room', { roomId, username });
  loginDiv.classList.add('hidden');
  chatDiv.classList.remove('hidden');
};

function initConnection() {
  pc = new RTCPeerConnection();
  pc.onicecandidate = (e) => {
    if (e.candidate) socket.emit('signal-ice', { roomId: roomInput.value, candidate: e.candidate });
  };
  pc.ondatachannel = (e) => {
    dataChannel = e.channel;
    setupDataChannel();
  };
}

socket.on('peer-connected', () => {
  dataChannel = pc.createDataChannel('chat');
  setupDataChannel();
  pc.createOffer().then((offer) => {
    pc.setLocalDescription(offer);
    socket.emit('signal-offer', { roomId: roomInput.value, offer });
  });
});

socket.on('signal-offer', async ({ offer }) => {
  await pc.setRemoteDescription(offer);
  dataChannel = pc.createDataChannel('chat');
  setupDataChannel();
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket.emit('signal-answer', { roomId: roomInput.value, answer });
});

socket.on('signal-answer', async ({ answer }) => {
  await pc.setRemoteDescription(answer);
});

socket.on('signal-ice', ({ candidate }) => {
  pc.addIceCandidate(candidate);
});

socket.on('peer-disconnected', () => {
  statusDiv.textContent = 'Peer disconnected';
});

function setupDataChannel() {
  dataChannel.onopen = () => (statusDiv.textContent = 'Connected');
  dataChannel.onclose = () => (statusDiv.textContent = 'Disconnected');
  dataChannel.onmessage = handleMessage;
}

document.getElementById('send').onclick = () => {
  const msgInput = document.getElementById('messageBox');
  const message = msgInput.value;
  if (message && dataChannel?.readyState === 'open') {
    dataChannel.send(JSON.stringify({ type: 'text', message }));
    appendMessage(`Me: ${message}`);
    msgInput.value = '';
  }
};

function appendMessage(msg) {
  const p = document.createElement('p');
  p.textContent = msg;
  messagesDiv.appendChild(p);
}

function handleMessage(event) {
  if (typeof event.data === 'string') {
    const data = JSON.parse(event.data);
    if (data.type === 'text') {
      appendMessage(`Peer: ${data.message}`);
    } else if (data.type === 'file-meta') {
      fileMeta = data;
      receivedBuffers = [];
      appendMessage(`Receiving file ${data.name} (${data.size} bytes)`);
    }
  } else if (event.data instanceof ArrayBuffer) {
    receivedBuffers.push(event.data);
    const receivedSize = receivedBuffers.reduce((acc, b) => acc + b.byteLength, 0);
    if (fileMeta && receivedSize >= fileMeta.size) {
      const blob = new Blob(receivedBuffers, { type: fileMeta.mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileMeta.name;
      a.textContent = `Download ${fileMeta.name}`;
      messagesDiv.appendChild(a);
      fileMeta = null;
      receivedBuffers = [];
    }
  }
}

document.getElementById('fileBtn').onclick = () => document.getElementById('fileInput').click();

document.getElementById('fileInput').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file || dataChannel?.readyState !== 'open') return;
  dataChannel.send(JSON.stringify({ type: 'file-meta', name: file.name, size: file.size, mime: file.type }));
  const chunkSize = 16384;
  const buffer = await file.arrayBuffer();
  for (let i = 0; i < buffer.byteLength; i += chunkSize) {
    const chunk = buffer.slice(i, i + chunkSize);
    dataChannel.send(chunk);
  }
  appendMessage(`Sent file ${file.name}`);
};
