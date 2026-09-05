const { io } = require('socket.io-client');

const API_BASE_URL = 'http://localhost:3001';
const WS_URL = 'http://localhost:3000';

async function createUser(name, email) {
  const response = await fetch(`${API_BASE_URL}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email }),
  });

  const payload = await response.json();
  console.log(`   Created user response for ${email}:`, payload);

  if (!response.ok) {
    throw new Error(`Failed to create user ${email}: ${JSON.stringify(payload)}`);
  }

  const userId = payload.id || payload.data?.id || payload.user?.id || payload.userId;
  if (!userId) {
    throw new Error(`Could not find user ID in create response for ${email}`);
  }

  return payload;
}

async function deleteUser(userId) {
  const response = await fetch(`${API_BASE_URL}/${userId}`, {
    method: 'DELETE',
  });

  const payload = await response.json();
  console.log(`   Delete response for ${userId}:`, payload);

  if (!response.ok) {
    throw new Error(`Failed to delete user ${userId}: ${JSON.stringify(payload)}`);
  }

  return payload;
}

function connectUserSocket(userId) {
  return new Promise((resolve, reject) => {
    const socket = io(WS_URL, {
      transports: ['websocket'],
      extraHeaders: {
        auth: userId,
      },
    });

    const timeout = setTimeout(() => {
      socket.close();
      reject(new Error(`Timed out connecting socket for user ${userId}`));
    }, 10000);

    socket.on('connect', () => {
      clearTimeout(timeout);
      console.log(`   Socket connected for user ${userId}: ${socket.id}`);
      resolve(socket);
    });

    socket.on('connect_error', (error) => {
      clearTimeout(timeout);
      socket.close();
      reject(error);
    });
  });
}

function waitForEvent(socket, eventName, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, onEvent);
      reject(new Error(`Timed out waiting for ${eventName}`));
    }, timeoutMs);

    const onEvent = (payload) => {
      clearTimeout(timeout);
      socket.off(eventName, onEvent);
      resolve(payload);
    };

    socket.on(eventName, onEvent);
  });
}

async function sendMessageAndObserve(senderSocket, receiverSocket, message, label) {
  const receivedMessage = waitForEvent(receiverSocket, 'message_received');
  const senderError = waitForEvent(senderSocket, 'error');

  console.log(`   ${label}: sending`, message);
  senderSocket.emit('sendMessage', message);

  const result = await Promise.race([
    receivedMessage.then((payload) => ({ type: 'message_received', payload })),
    senderError.then((payload) => ({ type: 'error', payload })),
  ]);

  console.log(`   ${label}: first socket event`, result);
  return result;
}

async function runTestFlow() {
  const sockets = [];

  try {
    console.log('1. Creating two users via HTTP POST...');
    const senderUser = await createUser('sender-user', `sender-${Date.now()}@example.com`);
    const receiverUser = await createUser('receiver-user', `receiver-${Date.now()}@example.com`);

    const senderId = senderUser.id;
    const receiverId = receiverUser.id;

    console.log(`   Sender ID: ${senderId}`);
    console.log(`   Receiver ID: ${receiverId}`);

    console.log(`2. Connecting both users to ${WS_URL}...`);
    const senderSocket = await connectUserSocket(senderId);
    const receiverSocket = await connectUserSocket(receiverId);
    sockets.push(senderSocket, receiverSocket);

    console.log('3. Sending the first message before deletion...');
    const initialMessage = {
      content: 'Hello from the sender before deletion',
      receiverId,
    };
    const initialResult = await sendMessageAndObserve(
      senderSocket,
      receiverSocket,
      initialMessage,
      'Initial send'
    );

    if (initialResult.type !== 'message_received') {
      throw new Error(`Expected the first send to succeed, got: ${JSON.stringify(initialResult)}`);
    }

    console.log('4. Deleting both users via HTTP DELETE...');
    await deleteUser(senderId);
    await deleteUser(receiverId);

    console.log('5. Trying to send again after both users were deleted...');
    const postDeleteMessage = {
      content: 'This message should not be delivered',
      receiverId,
    };
    const postDeleteResult = await sendMessageAndObserve(
      senderSocket,
      receiverSocket,
      postDeleteMessage,
      'Post-delete send'
    );

    if (postDeleteResult.type !== 'error') {
      console.warn('   Post-delete send did not fail as expected.');
    }
  } catch (error) {
    console.error('❌ Error executing test flow:', error.message || error);
  } finally {
    for (const socket of sockets) {
      socket.close();
    }

    console.log('Flow completed & sockets closed.');
  }
}

runTestFlow();