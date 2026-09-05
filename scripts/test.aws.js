const { io } = require('socket.io-client');

const API_BASE_URL = 'http://users.local';
const WS_URL = 'http://chat.local';

const NUM_USERS = 10;
const MESSAGES_PER_USER = 10;

async function createUser(name, email) {
  const response = await fetch(`${API_BASE_URL}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email }),
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(`Failed to create user ${email}: ${JSON.stringify(payload)}`);
  }

  const userId = payload.id || payload.data?.id || payload.user?.id || payload.userId;
  if (!userId) {
    throw new Error(`Could not find user ID in create response for ${email}`);
  }

  return { id: userId, name, email };
}

async function deleteUser(userId) {
  const response = await fetch(`${API_BASE_URL}/${userId}`, {
    method: 'DELETE',
  });

  const payload = await response.json();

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

// Sends are awaited one at a time (not fired concurrently). socket.io emits
// 'message_received' to every listener currently attached, so if two sends
// targeting the same receiver were in flight at once, both waitForEvent
// calls would resolve off the same single event instead of their own.
// Staying sequential keeps the sender/receiver pairing for each message correct.
async function sendMessageAndObserve(senderSocket, receiverSocket, message, label) {
  const receivedMessage = waitForEvent(receiverSocket, 'message_received');
  const senderError = waitForEvent(senderSocket, 'error');

  senderSocket.emit('sendMessage', message);

  const result = await Promise.race([
    receivedMessage.then((payload) => ({ type: 'message_received', payload })),
    senderError.then((payload) => ({ type: 'error', payload })),
  ]);

  console.log(`   ${label}: ${result.type}`);
  return result;
}

function randomOtherIndex(currentIndex, total) {
  let index;
  do {
    index = Math.floor(Math.random() * total);
  } while (index === currentIndex);
  return index;
}

async function runLoadTest() {
  const users = [];
  const sockets = [];
  let successCount = 0;
  let failureCount = 0;

  try {
    console.log(`1. Creating ${NUM_USERS} users...`);
    for (let i = 0; i < NUM_USERS; i++) {
      const user = await createUser(`load-test-user-${i}`, `loadtest-${i}-${Date.now()}@example.com`);
      users.push(user);
      console.log(`   Created user ${i}: ${user.id}`);
    }

    console.log(`2. Connecting ${NUM_USERS} sockets to ${WS_URL}...`);
    for (const user of users) {
      const socket = await connectUserSocket(user.id);
      sockets.push(socket);
      console.log(`   Socket connected for user ${user.id}: ${socket.id}`);
    }

    console.log(`3. Each user sending ${MESSAGES_PER_USER} messages to random other users...`);
    for (let senderIndex = 0; senderIndex < NUM_USERS; senderIndex++) {
      for (let msgNum = 1; msgNum <= MESSAGES_PER_USER; msgNum++) {
        const receiverIndex = randomOtherIndex(senderIndex, NUM_USERS);
        const message = {
          content: `Message ${msgNum} from user ${senderIndex} to user ${receiverIndex}`,
          receiverId: users[receiverIndex].id,
        };

        const label = `user ${senderIndex} -> user ${receiverIndex} (msg ${msgNum}/${MESSAGES_PER_USER})`;
        try {
          const result = await sendMessageAndObserve(
            sockets[senderIndex],
            sockets[receiverIndex],
            message,
            label
          );
          if (result.type === 'message_received') {
            successCount++;
          } else {
            failureCount++;
          }
        } catch (err) {
          failureCount++;
          console.error(`   ${label}: FAILED - ${err.message || err}`);
        }
      }
    }

    console.log(`4. Done sending. Success: ${successCount}, Failed: ${failureCount}`);

    console.log(`5. Deleting all ${NUM_USERS} users...`);
    for (const user of users) {
      await deleteUser(user.id);
      console.log(`   Deleted user ${user.id}`);
    }
  } catch (error) {
    console.error('❌ Error executing load test:', error.message || error);
  } finally {
    for (const socket of sockets) {
      socket.close();
    }
    console.log('Load test completed & sockets closed.');
  }
}

runLoadTest();